// DOM of the system views: title panel, system buttons, leader-line labels, info card. Everything under one root.
const CSS = `
.xr{position:fixed;inset:0;pointer-events:none;z-index:40;display:none;color:#dfe6ec;
  font:13px/1.45 "Inter","Helvetica Neue",Helvetica,Arial,system-ui,sans-serif;-webkit-font-smoothing:antialiased;user-select:none}
.xr.on{display:block}
.xr *{box-sizing:border-box}
.xr-panel{position:absolute;background:rgba(10,14,19,.93);border:1px solid rgba(160,185,210,.2);border-radius:3px;
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:auto}
.xr-main{left:16px;top:16px;width:318px;padding:14px 16px 12px}
.xr-kicker{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#8b9aa8}
.xr-title{font-size:20px;font-weight:600;letter-spacing:.01em;margin:2px 0 0;display:flex;align-items:center;gap:9px}
.xr-dot{width:10px;height:10px;border-radius:50%;flex:none}
.xr-sub{font:11px ui-monospace,"SF Mono",Menlo,monospace;color:#9fb0bf;margin:2px 0 9px}
.xr-blurb{font-size:12.5px;color:#c3cdd6;margin:0 0 10px}
.xr-status{border-left:2px solid var(--c,#fff);padding:5px 0 5px 10px;margin:0 0 10px;font-size:12.5px;color:#f1f4f7;background:linear-gradient(90deg,rgba(255,255,255,.06),transparent)}
.xr-read{display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:12px;border-top:1px solid rgba(160,185,210,.16);padding-top:8px}
.xr-read span:nth-child(odd){color:#93a3b2}
.xr-read span:nth-child(even){font:12px ui-monospace,"SF Mono",Menlo,monospace;color:#f1f4f7;text-align:right}
.xr-legend{margin-top:9px;border-top:1px solid rgba(160,185,210,.16);padding-top:8px;font-size:11.5px;color:#aebbc7}
.xr-legend i{display:inline-block;width:18px;height:3px;border-radius:2px;vertical-align:middle;margin-right:7px}
.xr-ramp{height:6px;border-radius:3px;margin:16px 0 3px;position:relative}
.xr-ramp b{position:absolute;top:-14px;transform:translateX(-50%);font:10px ui-monospace,Menlo,monospace;color:#f1f4f7;white-space:nowrap}
.xr-ramp b:after{content:"";position:absolute;left:50%;top:12px;width:1px;height:10px;background:#f1f4f7}
.xr-scale{display:flex;justify-content:space-between;font:10px ui-monospace,Menlo,monospace;color:#8b9aa8}
.xr-bar{left:346px;top:16px;display:flex;flex-wrap:wrap;gap:1px;padding:3px;max-width:calc(100% - 362px)}
.xr-bar button{all:unset;cursor:pointer;padding:6px 11px;font-size:12px;color:#aebbc7;border-radius:2px;display:flex;align-items:center;gap:7px;white-space:nowrap}
.xr-bar button:hover{background:rgba(255,255,255,.08);color:#fff}
.xr-bar button.on{background:rgba(255,255,255,.13);color:#fff}
.xr-bar button i{width:8px;height:8px;border-radius:50%}
.xr-bar .xr-leave{margin-left:8px;border-left:1px solid rgba(160,185,210,.2);border-radius:0;padding-left:16px;color:#dfe6ec}
.xr-hint{margin-top:9px;font-size:10.5px;color:#73828f}
.xr-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.xr-svg line{stroke:rgba(215,228,240,.55);stroke-width:1}
.xr-svg circle{fill:#0a0e13;stroke:rgba(235,242,248,.95);stroke-width:1.3}
.xr-label{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;background:rgba(10,14,19,.82);border:1px solid rgba(160,185,210,.26);
  border-radius:2px;padding:3px 8px 3px;white-space:nowrap;font-size:11.5px;line-height:1.3;will-change:transform}
.xr-label:hover,.xr-label.sel{border-color:var(--c,#fff);background:rgba(18,25,33,.95)}
.xr-label b{font-weight:500;color:#eef2f5;display:block}
.xr-label span{font:11px ui-monospace,"SF Mono",Menlo,monospace;color:var(--c,#9fb0bf);display:block}
.xr-card{right:16px;top:64px;width:300px;padding:13px 15px 12px;display:none}
.xr-card.on{display:block}
.xr-card h3{margin:1px 0 6px;font-size:15px;font-weight:600;padding-right:18px}
.xr-card p{margin:0 0 9px;font-size:12.5px;color:#c9d2da}
.xr-card .xr-x{all:unset;position:absolute;right:9px;top:7px;cursor:pointer;font-size:17px;color:#8b9aa8;padding:2px 6px}
.xr-card .xr-x:hover{color:#fff}
`
const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.append(e); return e }
const hex = c => '#' + c.toString(16).padStart(6, '0')

export function createUi({ systems, onSystem, onLeave, onPick, insets }) {
  const inset = { top: 62, bottom: 118, ...(insets || {}) }      // top: our own bar; bottom: room for the HUD's instrument strip
  const root = el('div', 'xr')
  el('style', null, root, CSS)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'xr-svg'); root.append(svg)
  const labelLayer = el('div', null, root)

  const main = el('div', 'xr-panel xr-main', root)
  el('div', 'xr-kicker', main, 'System view')
  const title = el('div', 'xr-title', main), dot = el('i', 'xr-dot', title), titleText = el('span', null, title)
  const sub = el('div', 'xr-sub', main), blurb = el('p', 'xr-blurb', main), status = el('div', 'xr-status', main)
  const read = el('div', 'xr-read', main), legend = el('div', 'xr-legend', main)
  el('div', 'xr-hint', main, 'Drag to turn · wheel to zoom · right-drag to move · click a part or a label')

  const bar = el('div', 'xr-panel xr-bar', root), buttons = {}
  systems.forEach((s, i) => {
    const b = el('button', null, bar); const d = el('i', null, b); d.style.background = s.color; b.append(s.name)
    b.title = 'System ' + (i + 1); b.onclick = () => onSystem(s.id); buttons[s.id] = b
  })
  const leave = el('button', 'xr-leave', bar, 'Leave view · Esc'); leave.onclick = onLeave

  const card = el('div', 'xr-panel xr-card', root)
  const cardX = el('button', 'xr-x', card, '×'), cardKick = el('div', 'xr-kicker', card), cardH = el('h3', null, card), cardP = el('p', null, card), cardRead = el('div', 'xr-read', card)
  let cardKey = null
  cardX.onclick = () => showCard(null)

  // pooled label elements
  const pool = []
  let labels = []
  function setLabels(items, color) {            // items: [{ key, name }]
    labels = items.map((it, i) => {
      let p = pool[i]
      if (!p) {
        const e = el('div', 'xr-label', labelLayer), n = el('b', null, e), v = el('span', null, e)
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'), c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
        c.setAttribute('r', 3); svg.append(line, c)
        p = pool[i] = { e, n, v, line, c, x: 0, y: 0, w: 0, h: 0, fresh: true }
        e.onclick = ev => { ev.stopPropagation(); onPick(p.key) }
      }
      p.key = it.key; p.n.textContent = it.name; p.v.textContent = ''; p.val = ''; p.e.style.setProperty('--c', color); p.fresh = true
      p.e.style.display = p.line.style.display = p.c.style.display = ''
      return p
    })
    for (let i = items.length; i < pool.length; i++) pool[i].e.style.display = pool[i].line.style.display = pool[i].c.style.display = 'none'
    for (const p of labels) { p.w = p.e.offsetWidth; p.h = p.e.offsetHeight }
  }
  function setLabelValue(i, text) {
    const p = labels[i]
    if (p.val !== text) { p.val = text; p.v.textContent = text; p.w = p.e.offsetWidth; p.h = p.e.offsetHeight }
  }
  // place labels in rows above and below the locomotive; sx/sy = anchor on screen, vis = in front of the camera
  const rows = [[], [], [], []], order = []
  let cmpAnchors = null
  const byX = (a, b) => cmpAnchors[a].sx - cmpAnchors[b].sx
  function layout(anchors, box, W, H) {
    for (const r of rows) r.length = 0
    const cy = (box.y0 + box.y1) / 2, mainBox = main.getBoundingClientRect(), cardBox = cardKey ? card.getBoundingClientRect() : null
    order.length = 0
    for (let i = 0; i < labels.length; i++) if (anchors[i].vis) order.push(i)
    cmpAnchors = anchors; order.sort(byX)
    let nt = 0, nb = 0
    for (const i of order) { const top = anchors[i].sy < cy; labels[i].top = top; rows[top ? nt++ % 2 : 2 + (nb++ % 2)].push(i) }
    const rowH = 40
    rows.forEach((r, k) => {
      const top = k < 2, sub = k % 2
      const y = top ? Math.max(inset.top + sub * rowH, box.y0 - 46 - (1 - sub) * rowH) : Math.min(H - inset.bottom - (1 - sub) * rowH - 36, box.y1 + 30 + sub * rowH)
      const left = top && y < mainBox.bottom + 8 ? mainBox.right + 12 : 12, gap = 10
      const right = cardBox && y < cardBox.bottom + 8 ? cardBox.left - 12 : W - 12
      let x = left
      for (const i of r) { const p = labels[i]; p.tx = Math.max(x, anchors[i].sx - p.w / 2); x = p.tx + p.w + gap; p.ty = y }
      x = right
      for (let j = r.length - 1; j >= 0; j--) { const p = labels[r[j]]; p.tx = Math.max(left, Math.min(p.tx, x - p.w)); x = p.tx - gap }
    })
    for (let i = 0; i < labels.length; i++) {
      const p = labels[i], a = anchors[i]
      if (!a.vis) { p.e.style.visibility = 'hidden'; p.line.style.visibility = p.c.style.visibility = 'hidden'; continue }
      p.e.style.visibility = p.line.style.visibility = p.c.style.visibility = ''
      if (p.fresh) { p.x = p.tx; p.y = p.ty; p.fresh = false } else { p.x += (p.tx - p.x) * 0.25; p.y += (p.ty - p.y) * 0.25 }
      p.e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`
      const lx = Math.min(p.x + p.w - 8, Math.max(p.x + 8, a.sx)), ly = p.top ? p.y + p.h : p.y
      p.line.setAttribute('x1', lx.toFixed(1)); p.line.setAttribute('y1', ly.toFixed(1)); p.line.setAttribute('x2', a.sx.toFixed(1)); p.line.setAttribute('y2', a.sy.toFixed(1))
      p.c.setAttribute('cx', a.sx.toFixed(1)); p.c.setAttribute('cy', a.sy.toFixed(1))
    }
  }

  function fillRead(node, rows) {
    while (node.children.length < rows.length * 2) el('span', null, node)
    while (node.children.length > rows.length * 2) node.lastChild.remove()
    rows.forEach((r, i) => { const a = node.children[i * 2], b = node.children[i * 2 + 1]; if (a.textContent !== r[0]) a.textContent = r[0]; if (b.textContent !== r[1]) b.textContent = r[1] })
  }
  let rampEl = null, rampMarks = []
  function setSystem(s) {
    root.style.setProperty('--c', s.color); dot.style.background = s.color
    titleText.textContent = s.name; sub.textContent = s.sub; blurb.textContent = s.blurb
    for (const id in buttons) buttons[id].classList.toggle('on', id === s.id)
    legend.textContent = ''; legend.style.display = s.legend || s.ramp ? '' : 'none'; rampEl = null
    if (s.legend) for (const [t, c] of s.legend) { const d = el('div', null, legend); const i = el('i', null, d); i.style.background = hex(c); d.append(t) }
    if (s.ramp) {
      el('div', null, legend, 'Pipe colour = pressure')
      rampEl = el('div', 'xr-ramp', legend); rampEl.style.background = s.rampCss; rampMarks = []
      const sc = el('div', 'xr-scale', legend); for (const t of ['0', '5', '10 bar']) el('span', null, sc, t)
    }
  }
  function setLive(s, state) {
    status.textContent = s.status(state)
    fillRead(read, s.readouts(state))
    if (rampEl && s.ramp) s.ramp(state).forEach(([t, v], i) => {
      const m = rampMarks[i] || (rampMarks[i] = el('b', null, rampEl)); m.textContent = t; m.style.left = Math.min(100, Math.max(0, v * 10)) + '%'
    })
  }
  function showCard(c) {                        // c: { key, kicker, name, info } | null
    cardKey = c ? c.key : null
    card.classList.toggle('on', !!c)
    for (const p of pool) p.e.classList.toggle('sel', !!c && p.key === c.key)
    if (c) { cardKick.textContent = c.kicker; cardH.textContent = c.name; cardP.textContent = c.info || ''; fillRead(cardRead, []) }
  }
  const setCardLive = rows => fillRead(cardRead, rows)
  return { root, setSystem, setLive, setLabels, setLabelValue, layout, showCard, setCardLive, get cardKey() { return cardKey }, show: on => root.classList.toggle('on', on) }
}
