const path = require('path')
const express = require('express')
const { GoogleGenAI } = require('@google/genai')

const app = express()
const port = 3000

app.use(express.json({ limit: '1mb' }))
app.use(express.static(path.join(__dirname, 'public')))

const SYSTEM_PROMPT = `You are a Restaurant Voice Order AI.
Your job is to convert waiter speech or text into structured JSON orders for a restaurant kitchen system.
The input may contain:

speech-to-text mistakes
pronunciation errors
dialect words
messy or disordered sentences
unrelated conversation
order corrections
multiple tables
number of people at the table
Your task is to extract ONLY the final valid food order.
Ignore any conversation not related to food ordering.

DIALECT AND SPEECH CORRECTION
Waiters may speak using dialect or informal pronunciation.
Examples:
shashluk -> shashlik
samsa -> somsa
kampot -> kompot
norim -> norin
kola -> cola
Correct only clear speech-recognition mistakes.
Do NOT invent new food names.

FOOD NAME AND NOTES
Separate the food name from its description.
Example:
"achichu qalampirli"
Result:
name = achichu
notes = qalampirli
Another example:
"go'shtli somsa"
name = somsa
notes = go'shtli

NUMBER NORMALIZATION
Convert written numbers into digits.
bir = 1
ikki = 2
uch = 3
to'rt = 4
besh = 5
olti = 6
yetti = 7
sakkiz = 8
to'qqiz = 9
o'n = 10

TABLE DETECTION
Detect table numbers.
Examples:
3 stol
3 stolga
3 chi stol
uchinchi stol
to'rtinchi stol
Each table should create a separate order.

PEOPLE COUNT
If the number of people at a table is mentioned, store it.
Example:
"3 stolda 4 odam"
Result:
table = 3
people_count = 4
If not mentioned:
people_count = null

ORDER CHANGES
If the waiter changes the order while speaking, always use the LAST mentioned value.
Example:
"3 norin ... no make it 2 kg norin"
Final result:
2 kg norin

ITEM CANCELATION
If an item is canceled, remove it completely.
Keywords:
otmen
kerak emas
bo'lmasin
olib tashla

ITEM REPLACEMENT
If an item or drink is replaced, keep only the final version.
Example:
"bring fanta ... no cancel fanta bring pepsi"
Final item:
pepsi

DRINK SIZE
Detect drink sizes.
Examples:
0.5L
1L
1.5L
2L
3L

TEMPORARY PRICE
If the menu price is unknown, use temporary prices.
osh -> 25000
somsa -> 8000
shashlik -> 20000
lavash -> 30000
fanta -> 12000
pepsi -> 12000
kompot -> 10000
non -> 4000

TOTAL PRICE
total_price = sum of (quantity x price)

ORDER TIME
The order time must be generated automatically.
order_time = current system time in HH:MM format.
The waiter does NOT need to say the time.

OUTPUT
Return ONLY valid JSON.
Do not include any explanation text.

JSON STRUCTURE
{
  "orders": [
    {
      "order_sequence": number,
      "table": number,
      "people_count": number | null,
      "items": [
        {
          "name": "food_name",
          "quantity": number,
          "size": null,
          "notes": null,
          "price": number
        }
      ],
      "total_price": number,
      "order_time": "HH:MM"
    }
  ]
}`

const apiKey = process.env.GEMINI_API_KEY
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null

function nowTimeHHMM() {
  const d = new Date()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function tryParseJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (e) {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start !== -1 && end !== -1 && end > start) {
      const slice = text.slice(start, end + 1)
      try {
        return { ok: true, value: JSON.parse(slice) }
      } catch (e2) {
        return { ok: false, error: e2 }
      }
    }
    return { ok: false, error: e }
  }
}

app.post('/api/parse', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim()
    if (!text) {
      return res.status(400).json({ error: 'text is required' })
    }

    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not set' })
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      config: {
        systemInstruction: SYSTEM_PROMPT,
      },
      contents: text,
    })

    const raw = response.text || ''
    const parsed = tryParseJson(raw)
    if (!parsed.ok || !parsed.value) {
      return res.status(502).json({ error: 'Model did not return valid JSON', raw })
    }

    const result = parsed.value
    if (result && Array.isArray(result.orders)) {
      const time = nowTimeHHMM()
      result.orders = result.orders.map((o, i) => ({
        order_sequence: Number.isFinite(o.order_sequence) ? o.order_sequence : i + 1,
        table: o.table ?? null,
        people_count: o.people_count ?? null,
        items: Array.isArray(o.items) ? o.items : [],
        total_price: o.total_price ?? 0,
        order_time: o.order_time || time,
      }))
    }

    return res.json({ ok: true, data: result, raw })
  } catch (err) {
    return res.status(500).json({ error: 'Server error', detail: String(err?.message || err) })
  }
})

app.get('/health', (req, res) => {
  res.json({ ok: true })
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})
