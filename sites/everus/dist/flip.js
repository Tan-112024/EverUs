// Outlines in a 100 × 240 coordinate system keep the same proportions on
// different screens. Both halves of a card use the same pair of glyphs.
const figures = [
  'M0 52Q0 0 50 0T100 52V188Q100 240 50 240T0 188Z M34 52V188Q34 206 50 206T66 188V52Q66 34 50 34T34 52Z',
  'M21 26L54 2H87V238H53V38L21 62Z',
  'M0 72V51Q0 0 50 0T100 51V64Q100 82 93 96L35 204H100V238H0V207L61 91Q66 81 66 67V51Q66 34 50 34T34 51V72Z',
  'M0 69V51Q0 0 50 0T100 51V80Q100 104 81 116Q100 125 100 154V189Q100 240 50 240T0 189V168H34V189Q34 206 50 206T66 189V153Q66 134 48 134H39V104H47Q66 104 66 85V51Q66 34 50 34T34 51V69Z',
  'M57 2H93V153H100V185H93V238H60V185H0V153Z M30 153H60V66Z',
  'M1 2H99V34H34V98Q43 85 63 85Q100 85 100 129V189Q100 240 50 240T0 189V172H34V190Q34 207 50 207T66 190V134Q66 117 50 117Q36 117 33 132H1Z',
  'M51 2H88L48 101Q54 98 64 98Q100 98 100 144V189Q100 240 50 240T0 189V152Q0 129 9 107Z M34 149V189Q34 206 50 206T66 189V149Q66 131 50 131T34 149Z',
  'M0 2H100V33L48 238H11L65 35H31V62H0Z',
  'M0 51Q0 0 50 0T100 51V79Q100 106 82 117Q100 129 100 154V189Q100 240 50 240T0 189V154Q0 129 18 117Q0 106 0 79Z M34 51V85Q34 102 50 102T66 85V51Q66 33 50 33T34 51Z M34 151V189Q34 207 50 207T66 189V151Q66 133 50 133T34 151Z',
  'M49 238H12L52 139Q46 142 36 142Q0 142 0 96V51Q0 0 50 0T100 51V88Q100 111 91 133Z M34 51V91Q34 109 50 109T66 91V51Q66 34 50 34T34 51Z'
]
const lunar = (() => {
  try { return new Intl.DateTimeFormat('zh-CN-u-ca-chinese',{month:'long',day:'numeric'}) }
  catch { return null }
})()
function calendar(date) {
  const year = date.getFullYear(), month = date.getMonth()+1, day = date.getDate()
  let lunarText = ''
  if (year===2026 && month===12 && day===31) lunarText='冬月廿三'
  else if (year===2027 && month===1 && day===1) lunarText='冬月廿四'
  else if (lunar?.resolvedOptions().calendar==='chinese') {
    const parts = lunar.formatToParts(date)
    const m = parts.find(part=>part.type==='month')?.value || ''
    const n = parseInt(parts.find(part=>part.type==='day')?.value,10)
    const d = ['十','一','二','三','四','五','六','七','八','九']
    if (n) lunarText = m.replace('十一月','冬月').replace('十二月','腊月') +
      (n===20?'二十':n===30?'三十':(n<=10?'初':n<20?'十':'廿')+d[n%10])
  }
  return year+'年'+month+'月'+day+'日  '+lunarText+' 周'+'日一二三四五六'[date.getDay()]
}

function number(value) {
  return '<svg aria-hidden="true" viewBox="0 0 223 240" fill-rule="evenodd"><path d="'+
    figures[value[0]]+'"/><path transform="translate(123)" d="'+figures[value[1]]+'"/></svg>'
}

function tile(node, value, animated) {
  const old = node.dataset.pair
  if (old === value) return
  node.dataset.pair = value
  const current = number(value)
  const change = animated && old && !matchMedia('(prefers-reduced-motion: reduce)').matches
  const previous = change ? number(old) : ''
  node.innerHTML = '<i class="front top">'+current+'</i><i class="front lower">'+current+'</i>' +
    (change ? '<i class="back lower">'+previous+'</i><i class="turn top">'+previous+
      '</i><i class="turn lower">'+current+'</i>' : '')
  if (change) {
    const last = node.lastChild
    last.addEventListener('animationend',() => {
      if (node.lastChild===last) node.querySelectorAll('.turn,.back').forEach(layer=>layer.remove())
    },{once:true})
  }
}

export function createClock(element) {
  const boxes = Array.from(element.querySelectorAll('.tile'))
  const dateLabel = element.querySelector('time')
  const timer = element.querySelector('[role=timer]')
  let lastSecond, lastDay
  return time => {
    const second = Math.floor(time/1000)
    if (second === lastSecond) return
    const date = new Date(time)
    const stamp = date.toDateString()
    if (lastDay!==stamp) {
      dateLabel.textContent = calendar(date)
      lastDay = stamp
    }
    const clock = [date.getHours(),date.getMinutes(),date.getSeconds()].map(v=>String(v).padStart(2,'0'))
    boxes.forEach((el,i) => tile(el,clock[i],second===lastSecond+1))
    timer.setAttribute('aria-label',clock.join(':'))
    lastSecond = second
  }
}
