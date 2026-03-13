const liveText = document.getElementById('liveText')
const jsonOutput = document.getElementById('jsonOutput')
const historyList = document.getElementById('historyList')
const micState = document.getElementById('micState')
const apiState = document.getElementById('apiState')

const startBtn = document.getElementById('startBtn')
const stopBtn = document.getElementById('stopBtn')
const clearBtn = document.getElementById('clearBtn')
const clearOrdersBtn = document.getElementById('clearOrdersBtn')
const sendBtn = document.getElementById('sendBtn')
const copyBtn = document.getElementById('copyBtn')

let recognition = null
let listening = false
let orderIdSeq = 1
const ordersState = []

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
if (SpeechRecognition) {
  recognition = new SpeechRecognition()
  recognition.lang = 'uz-UZ'
  recognition.interimResults = true
  recognition.continuous = true

  recognition.onstart = () => {
    listening = true
    micState.textContent = 'Mic: tinglayapti'
    micState.style.background = '#ffe9d1'
  }

  recognition.onend = () => {
    listening = false
    micState.textContent = 'Mic: toxtadi'
    micState.style.background = '#fff'
  }

  recognition.onresult = (event) => {
    let finalText = ''
    let interimText = ''
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i]
      const text = result[0].transcript
      if (result.isFinal) finalText += text + ' '
      else interimText += text + ' '
    }
    liveText.value = (finalText + interimText).trim()
  }
} else {
  micState.textContent = 'Mic: mavjud emas'
  micState.style.background = '#ffd7d7'
}

function formatSum(num) {
  const n = Number(num || 0)
  return n.toLocaleString('uz-UZ') + ' so`m'
}

function renderOrders() {
  historyList.innerHTML = ''
  if (!ordersState.length) {
    historyList.innerHTML = '<div class="empty">Buyurtma yo\'q</div>'
    return
  }

  ordersState.forEach((o, idx) => {
    const card = document.createElement('div')
    card.className = 'order-card'
    card.dataset.orderId = String(o._id)

    const header = document.createElement('div')
    header.className = 'order-header'
    header.innerHTML = `
      <div>
        <div class="order-title">Stol ${o.table ?? '-'} • #${o.order_sequence ?? idx + 1}</div>
        <div class="order-meta">Odam: ${o.people_count ?? '-'} • Vaqt: ${o.order_time || '-'} </div>
      </div>
      <div class="order-actions">
        <div class="order-total">${formatSum(o.total_price)}</div>
        <button class="btn tiny" data-action="edit">Edit</button>
        <button class="btn tiny ghost" data-action="delete">O'chirish</button>
      </div>
    `

    const list = document.createElement('div')
    list.className = 'order-items'

    const items = Array.isArray(o.items) ? o.items : []
    items.forEach((it) => {
      const row = document.createElement('div')
      row.className = 'order-item'
      const size = it.size ? `, ${it.size}` : ''
      const notes = it.notes ? ` (${it.notes})` : ''
      row.innerHTML = `
        <div class="item-name">${it.name || 'noma\'lum'}${notes}${size}</div>
        <div class="item-qty">x${it.quantity || 1}</div>
        <div class="item-price">${formatSum(it.price)}</div>
      `
      list.appendChild(row)
    })

    card.appendChild(header)
    card.appendChild(list)
    historyList.appendChild(card)
  })
}

function clearOrders() {
  ordersState.length = 0
  renderOrders()
}

function addOrdersFromResponse(data) {
  const orders = Array.isArray(data?.orders) ? data.orders : []
  if (!orders.length) return

  orders.forEach((o) => {
    ordersState.unshift({ _id: orderIdSeq++, ...o })
  })
  renderOrders()
}

startBtn.addEventListener('click', () => {
  if (recognition && !listening) recognition.start()
})

stopBtn.addEventListener('click', () => {
  if (recognition && listening) recognition.stop()
})

clearBtn.addEventListener('click', () => {
  liveText.value = ''
  jsonOutput.textContent = '{}'
})

clearOrdersBtn.addEventListener('click', () => {
  clearOrders()
})

historyList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]')
  if (!btn) return

  const card = btn.closest('.order-card')
  if (!card) return

  const id = Number(card.dataset.orderId)
  const index = ordersState.findIndex((o) => o._id === id)
  if (index === -1) return

  const action = btn.dataset.action
  if (action === 'delete') {
    ordersState.splice(index, 1)
    renderOrders()
  }

  if (action === 'edit') {
    const current = { ...ordersState[index] }
    delete current._id
    const edited = window.prompt('Buyurtmani tahrir qiling (JSON):', JSON.stringify(current, null, 2))
    if (!edited) return
    try {
      const parsed = JSON.parse(edited)
      ordersState[index] = { _id: id, ...parsed }
      renderOrders()
    } catch (err) {
      window.alert('JSON noto\'gri formatda')
    }
  }
})

sendBtn.addEventListener('click', async () => {
  const text = liveText.value.trim()
  if (!text) return

  apiState.textContent = 'API: ishlayapti'
  apiState.style.background = '#ffe9d1'

  try {
    const res = await fetch('/api/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const data = await res.json()

    if (!res.ok) {
      jsonOutput.textContent = JSON.stringify(data, null, 2)
      apiState.textContent = 'API: xato'
      apiState.style.background = '#ffd7d7'
      return
    }

    jsonOutput.textContent = JSON.stringify(data.data, null, 2)
    addOrdersFromResponse(data.data)
    apiState.textContent = 'API: tayyor'
    apiState.style.background = '#dff6e3'
  } catch (err) {
    jsonOutput.textContent = JSON.stringify({ error: String(err) }, null, 2)
    apiState.textContent = 'API: xato'
    apiState.style.background = '#ffd7d7'
  }
})

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(jsonOutput.textContent)
    copyBtn.textContent = 'Nusxalandi'
    setTimeout(() => { copyBtn.textContent = 'Nusxa olish' }, 1200)
  } catch (e) {
    copyBtn.textContent = 'Xato'
  }
})
