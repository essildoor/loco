// The four desk displays: live canvas textures redrawn at about 10 Hz, and only when what they show has changed.
// From the left: timetable (EBuLa), diagnostics, main driving display, train protection / brakes.
import * as THREE from 'three'
import { SPEED_LIMITS, MAIN_LENGTH, JUNCTION_S } from '../../sim/track.js'

const W = 640, H = 480
const F = '"Helvetica Neue", Arial, sans-serif'
const C = {
  bg: '#04070b', panel: '#0b1118', line: '#39424e', text: '#e8eaec', dim: '#8c98a6', yellow: '#f6c62e', green: '#3fd070',
  red: '#f03c2c', cyan: '#5ccbee', magenta: '#ec5fd4', orange: '#f29226', blue: '#16324f',
}
const CLOCK0 = 15 * 3600 + 42 * 60 + 10
const p2 = n => (n < 10 ? '0' : '') + n
const clock = t => { const s = Math.floor(CLOCK0 + t) % 86400; return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}` }
const hmix = (h, v) => Math.imul(h ^ (v | 0), 16777619)
const hstr = (h, s) => { if (s) for (let i = 0; i < s.length; i++) h = hmix(h, s.charCodeAt(i)); return h }

function txt(g, s, x, y, px, col = C.text, align = 'left', weight = 500) {
  g.font = `${weight} ${px}px ${F}`; g.fillStyle = col; g.textAlign = align; g.fillText(s, x, y)
}
function header(g, title, s, right) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H)
  g.fillStyle = C.blue; g.fillRect(0, 0, W, 34)
  txt(g, title, 12, 24, 19, C.text, 'left', 600)
  txt(g, clock(s.t), W - 12, 24, 19, C.text, 'right', 500)
  if (right) txt(g, right, W - 120, 24, 16, C.dim, 'right')
}
function tile(g, x, y, w, h, label, col, on) {
  g.fillStyle = on ? col : C.panel; g.fillRect(x, y, w, h)
  g.strokeStyle = on ? col : C.line; g.lineWidth = 1.5; g.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5)
  txt(g, label, x + w / 2, y + h / 2 + 6, 16, on ? '#05080b' : C.dim, 'center', 700)
}
function vbar(g, x, y0, y1, w, frac, col) {   // y0 = top, y1 = bottom; fills from the bottom
  g.fillStyle = C.panel; g.fillRect(x, y0, w, y1 - y0)
  g.fillStyle = col; const hh = (y1 - y0) * Math.max(0, Math.min(1, frac)); g.fillRect(x, y1 - hh, w, hh)
  g.strokeStyle = C.dim; g.lineWidth = 1.5; g.strokeRect(x, y0, w, y1 - y0)
}
function hbar(g, x, y, w, h, frac, col) {
  g.fillStyle = C.panel; g.fillRect(x, y, w, h)
  g.fillStyle = col; g.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h)
  g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
}

function drawBoot(g, p, name) {
  g.fillStyle = '#02040a'; g.fillRect(0, 0, W, H)
  if (p <= 0.04) return
  txt(g, name, W / 2, 150, 30, C.text, 'center', 600)
  txt(g, 'System start', W / 2, 186, 18, C.dim, 'center')
  g.strokeStyle = C.dim; g.lineWidth = 2; g.strokeRect(170, 220, 300, 18)
  g.fillStyle = C.cyan; g.fillRect(173, 223, 294 * Math.min(1, p), 12)
  const steps = ['Vehicle bus MVB', 'Brake control unit', 'Traction control unit', 'Train protection', 'Displays']
  for (let i = 0; i < steps.length; i++) {
    const done = p > (i + 1) / (steps.length + 0.5)
    if (p > i / (steps.length + 0.5)) { txt(g, steps[i], 190, 282 + i * 26, 16, C.dim); txt(g, done ? 'OK' : '...', 450, 282 + i * 26, 16, done ? C.green : C.yellow, 'right', 700) }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Timetable (EBuLa): the line with its speed limits, read from the bottom up; a marker shows where we are.
const ROWS = (() => {
  const named = [[0, 'Tunnel portal'], [JUNCTION_S, 'Abzw  Junction / depot spur'], [MAIN_LENGTH - 130, 'Hp  Halt platform'], [MAIN_LENGTH, 'End of line  (buffer stop)']]
  const rows = SPEED_LIMITS.main.map(([f, , v]) => ({ s: f, v, name: '' }))
  for (const [s, name] of named) { const r = rows.find(q => Math.abs(q.s - s) < 1); if (r) r.name = name; else rows.push({ s, v: 0, name }) }
  rows.sort((a, b) => a.s - b.s)
  return rows
})()
function sigTimetable(s) { return hmix(hmix(hstr(7, s.pos?.edge), Math.round((s.pos?.s ?? 0) / 8)), Math.floor(s.t)) }
function drawTimetable(g, s) {
  header(g, 'EBuLa   Lz 91827', s, 'Timetable')
  const top = 62, rh = 34, n = ROWS.length, yOf = i => top + (n - 1 - i) * rh + rh / 2
  g.fillStyle = C.panel; g.fillRect(0, 36, W, 24)
  txt(g, 'km/h', 46, 53, 14, C.dim, 'center'); txt(g, 'km', 140, 53, 14, C.dim, 'center'); txt(g, 'Location', 200, 53, 14, C.dim)
  g.strokeStyle = C.line; g.lineWidth = 1
  for (let i = 0; i < n; i++) {
    const r = ROWS[i], y = yOf(i)
    g.beginPath(); g.moveTo(0, y + rh / 2); g.lineTo(W, y + rh / 2); g.stroke()
    if (r.v) txt(g, String(r.v), 46, y + 8, 24, C.text, 'center', 700)
    txt(g, (r.s / 1000).toFixed(1).replace('.', ','), 140, y + 7, 19, C.text, 'center')
    if (r.name) txt(g, r.name, 200, y + 7, 18, C.text)
  }
  const yd = top + n * rh + rh / 2
  txt(g, '25', 46, yd + 8, 24, C.dim, 'center', 700); txt(g, 'Bw  Depot road (spur)', 200, yd + 7, 18, C.dim)
  g.beginPath(); g.moveTo(92, 36); g.lineTo(92, H); g.moveTo(186, 36); g.lineTo(186, H); g.stroke()
  // position marker
  let y = yd
  if (s.pos && s.pos.edge === 'main') {
    const ps = s.pos.s; let i = 0
    while (i < n - 2 && ROWS[i + 1].s <= ps) i++
    const a = ROWS[i], b = ROWS[i + 1], f = Math.max(0, Math.min(1, (ps - a.s) / Math.max(1, b.s - a.s)))
    y = yOf(i) + (yOf(i + 1) - yOf(i)) * f
  }
  g.fillStyle = C.yellow; g.fillRect(94, y - 1.5, W - 94, 3)
  g.beginPath(); g.moveTo(94, y - 9); g.lineTo(110, y); g.lineTo(94, y + 9); g.closePath(); g.fill()
  txt(g, `limit ${Math.round(s.speedLimit ?? 0)} km/h`, W - 12, H - 10, 15, C.dim, 'right')
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Diagnostics: messages, temperatures, battery, fans, auxiliaries.
function sigDiag(s) {
  let h = hmix(11, Math.floor(s.t))
  const m = s.messages
  if (m) { h = hmix(h, m.length); if (m[0]) h = hstr(hmix(h, Math.round(m[0].t * 10)), m[0].code) }
  return h
}
function drawDiag(g, s) {
  header(g, 'Diagnose   Diagnostics', s)
  txt(g, 'Messages', 12, 56, 15, C.dim)
  const m = s.messages || []
  g.save(); g.beginPath(); g.rect(0, 60, 396, 420); g.clip()
  for (let i = 0; i < Math.min(8, m.length); i++) {
    const e = m[i], y = 66 + i * 50, col = e.level === 'fault' ? C.red : e.level === 'warn' ? C.yellow : C.cyan
    g.fillStyle = i ? C.panel : '#101a26'; g.fillRect(8, y, 386, 46)
    g.fillStyle = col; g.fillRect(8, y, 6, 46)
    const mm = Math.floor(e.t / 60), ss = Math.floor(e.t % 60)
    txt(g, `${p2(mm)}:${p2(ss)}  ${e.code ?? ''}`, 22, y + 17, 13, col, 'left', 700)
    const t = String(e.text ?? '')
    g.font = `500 15px ${F}`
    if (g.measureText(t).width > 366) {
      let k = t.length; while (k > 10 && g.measureText(t.slice(0, k)).width > 366) k = t.lastIndexOf(' ', k - 1)
      if (k < 10) k = 46
      txt(g, t.slice(0, k), 22, y + 31, 13.5); txt(g, t.slice(k + 1), 22, y + 43, 13.5)
    } else txt(g, t, 22, y + 37, 15)
  }
  if (!m.length) txt(g, 'No messages', 22, 90, 15, C.dim)
  g.restore()
  g.strokeStyle = C.line; g.beginPath(); g.moveTo(402.5, 40); g.lineTo(402.5, H - 6); g.stroke()
  const x = 412, T = s.temps || {}, fn = s.fans || {}
  const temp = (y, label, v, max) => {
    txt(g, label, x, y, 14, C.dim); txt(g, `${Math.round(v ?? 0)} °C`, W - 10, y, 15, C.text, 'right', 600)
    hbar(g, x, y + 6, 218, 9, (v ?? 0) / max, (v ?? 0) > max * 0.85 ? C.red : (v ?? 0) > max * 0.7 ? C.yellow : C.green)
  }
  temp(58, 'Transformer oil', T.transformerOil, 110); temp(98, 'Traction converter', T.converter, 90); temp(138, 'Traction motors', T.motors, 180)
  txt(g, 'Battery', x, 188, 14, C.dim); txt(g, `${Math.round(s.busVoltage ?? 0)} V`, W - 10, 188, 15, C.text, 'right', 600)
  hbar(g, x, 194, 218, 9, s.batteryCharge ?? 0, (s.batteryCharge ?? 0) < 0.3 ? C.red : C.green)
  txt(g, s.batteryCharging ? 'charging' : 'on battery', x, 220, 13, s.batteryCharging ? C.green : C.yellow)
  txt(g, 'Cooling fans', x, 250, 14, C.dim); txt(g, `${Math.round((fn.cooling ?? 0) * 100)} %`, W - 10, 250, 15, C.text, 'right', 600)
  hbar(g, x, 256, 218, 9, fn.cooling ?? 0, C.cyan)
  txt(g, 'Motor blowers', x, 288, 14, C.dim); txt(g, `${Math.round((fn.motorBlowers ?? 0) * 100)} %`, W - 10, 288, 15, C.text, 'right', 600)
  hbar(g, x, 294, 218, 9, fn.motorBlowers ?? 0, C.cyan)
  const st = (y, label, on) => { txt(g, label, x, y, 14, C.dim); txt(g, on ? 'ON' : 'off', W - 10, y, 15, on ? C.green : C.dim, 'right', 700) }
  st(336, 'Transformer', s.transformerOn); st(360, 'Aux. converter', s.auxConverterOn); st(384, 'Main compressor', s.compressorOn)
  st(408, 'Aux. compressor', s.auxCompressorOn)
  txt(g, 'Panto air', x, 432, 14, C.dim); txt(g, `${(s.pantoAir ?? 0).toFixed(1)} bar`, W - 10, 432, 15, C.text, 'right', 600)
  txt(g, 'Odometer', x, 456, 14, C.dim); txt(g, `${((s.odometer ?? 0) / 1000).toFixed(2)} km`, W - 10, 456, 15, C.text, 'right', 600)
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Main driving display: speedometer, AFB marker, tractive / braking effort, line voltage and current, status.
const SP = { x: 228, y: 252, r: 168 }
const spA = v => (135 + Math.max(0, Math.min(200, v)) / 200 * 270) * Math.PI / 180
function sigMain(s, c) {
  let h = hmix(13, Math.round((s.speedKmh ?? 0) * 5))
  h = hmix(h, Math.round(c.afbSpeed ?? 0)); h = hmix(h, Math.round(s.te ?? 0)); h = hmix(h, Math.round((s.teMax ?? 0) / 4))
  h = hmix(h, Math.round((s.primaryVoltage ?? 0) * 10)); h = hmix(h, Math.round((s.lineCurrent ?? 0) / 2)); h = hmix(h, Math.round((c.throttle ?? 0) * 50))
  h = hmix(h, (s.mcbClosed ? 1 : 0) | (s.tractionReady ? 2 : 0) | ((s.reverser ?? 0) + 1) << 2 | (s.panto?.[0]?.contact ? 16 : 0) | (s.panto?.[1]?.contact ? 32 : 0) | (s.panto?.[0]?.cmd ? 64 : 0) | (s.panto?.[1]?.cmd ? 128 : 0))
  h = hmix(h, s.speedLimit ?? 0); h = hstr(h, s.tractionInhibit); h = hstr(h, s.mcbTrip)
  return hmix(h, Math.floor(s.t))
}
function drawMain(g, s, c, cabNo) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H)
  g.fillStyle = C.blue; g.fillRect(0, 0, W, 34)
  txt(g, clock(s.t), 12, 24, 19)
  const rv = s.reverser ?? 0
  txt(g, rv > 0 ? 'V  forward' : rv < 0 ? 'R  reverse' : '0  neutral', 228, 24, 18, rv ? C.green : C.dim, 'center', 700)
  txt(g, `Fst ${cabNo}`, W - 12, 24, 17, C.dim, 'right')
  const { x, y, r } = SP, v = s.speedKmh ?? 0
  // dial
  g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, spA(0), spA(200)); g.stroke()
  for (let k = 0; k <= 200; k += 5) {
    const a = spA(k), big = k % 20 === 0, mid = k % 10 === 0, r0 = r - (big ? 18 : mid ? 12 : 6)
    g.strokeStyle = C.text; g.lineWidth = big ? 3 : 1.5
    g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke()
    if (big) txt(g, String(k), x + Math.cos(a) * (r - 38), y + Math.sin(a) * (r - 38) + 7, 19, C.text, 'center', 600)
  }
  const lim = s.speedLimit ?? 0
  if (lim > 0 && lim < 200) { g.strokeStyle = C.red; g.lineWidth = 5; g.beginPath(); g.arc(x, y, r + 6, spA(lim), spA(200)); g.stroke() }
  const afb = c.afbSpeed ?? 0
  if (afb > 0) {
    const a = spA(afb)
    g.save(); g.translate(x + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2)); g.rotate(a)
    g.fillStyle = C.magenta; g.beginPath(); g.moveTo(-14, 0); g.lineTo(6, -9); g.lineTo(6, 9); g.closePath(); g.fill(); g.restore()
  }
  txt(g, 'km/h', x, y - 56, 17, C.dim, 'center')
  txt(g, afb > 0 ? `AFB ${Math.round(afb)}` : 'AFB off', x, y + 124, 17, afb > 0 ? C.magenta : C.dim, 'center', 600)
  // needle
  const a = spA(v)
  g.save(); g.translate(x, y); g.rotate(a)
  g.fillStyle = v > lim + 2 && lim > 0 ? C.red : C.text
  g.beginPath(); g.moveTo(-26, -5); g.lineTo(r - 24, -2); g.lineTo(r - 16, 0); g.lineTo(r - 24, 2); g.lineTo(-26, 5); g.closePath(); g.fill(); g.restore()
  g.fillStyle = '#1b2530'; g.beginPath(); g.arc(x, y, 17, 0, 6.2832); g.fill(); g.strokeStyle = C.text; g.lineWidth = 2; g.stroke()
  g.fillStyle = '#000'; g.fillRect(x - 56, y + 46, 112, 48); g.strokeStyle = C.dim; g.lineWidth = 1.5; g.strokeRect(x - 56, y + 46, 112, 48)
  txt(g, String(Math.round(v)), x, y + 84, 40, C.text, 'center', 700)
  // effort bar, kN: traction up, braking down
  const bx = 452, bw = 42, y0 = 60, y1 = 388, ym = (y0 + y1) / 2, k = (y1 - y0) / 600, te = s.te ?? 0, tm = s.teMax ?? 0
  g.fillStyle = C.panel; g.fillRect(bx, y0, bw, y1 - y0)
  if (te > 0) { g.fillStyle = C.green; g.fillRect(bx, ym - te * k, bw, te * k) } else if (te < 0) { g.fillStyle = C.orange; g.fillRect(bx, ym, bw, -te * k) }
  g.strokeStyle = C.dim; g.lineWidth = 1.5; g.strokeRect(bx, y0, bw, y1 - y0)
  g.strokeStyle = C.text; g.lineWidth = 2; g.beginPath(); g.moveTo(bx - 6, ym); g.lineTo(bx + bw + 6, ym); g.stroke()
  for (let q = -300; q <= 300; q += 100) { const yy = ym - q * k; g.strokeStyle = C.dim; g.lineWidth = 1; g.beginPath(); g.moveTo(bx + bw, yy); g.lineTo(bx + bw + 6, yy); g.stroke(); txt(g, String(Math.abs(q)), bx + bw + 10, yy + 5, 13, C.dim) }
  if (tm > 0) { g.strokeStyle = C.text; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(bx, ym - tm * k); g.lineTo(bx + bw, ym - tm * k); g.stroke(); g.setLineDash([]) }
  const dem = (c.throttle ?? 0) * (c.throttle > 0 ? 300 : 240), yd = ym - dem * k
  g.fillStyle = C.cyan; g.beginPath(); g.moveTo(bx - 2, yd); g.lineTo(bx - 14, yd - 7); g.lineTo(bx - 14, yd + 7); g.closePath(); g.fill()
  txt(g, 'Z', bx + bw / 2, y0 - 8, 15, C.green, 'center', 700); txt(g, 'kN', bx + bw + 24, y0 - 8, 13, C.dim, 'center')
  txt(g, 'B', bx + bw / 2, y1 + 18, 15, C.orange, 'center', 700)
  txt(g, `${te >= 0 ? '+' : '−'}${Math.abs(Math.round(te))}`, bx + bw / 2 + 6, y1 + 44, 22, te < 0 ? C.orange : C.text, 'center', 700)
  txt(g, 'kN', bx + bw / 2 + 6, y1 + 60, 12, C.dim, 'center')
  // line voltage and current
  const vx = 560, vw = 30, kv = s.primaryVoltage ?? 0
  vbar(g, vx, y0, y1, vw, kv / 20, kv > 12 && kv < 17.6 ? C.cyan : C.yellow)
  g.fillStyle = C.green; g.fillRect(vx + vw + 3, y1 - (y1 - y0) * 17.25 / 20, 3, (y1 - y0) * 5.25 / 20)
  for (let q = 0; q <= 20; q += 5) txt(g, String(q), vx + vw + 10, y1 - (y1 - y0) * q / 20 + 5, 13, C.dim)
  txt(g, 'kV', vx + vw / 2, y0 - 8, 15, C.cyan, 'center', 700)
  txt(g, kv.toFixed(1), vx + vw / 2 + 4, y1 + 22, 19, C.text, 'center', 700)
  txt(g, `${Math.round(s.lineCurrent ?? 0)} A`, vx + vw / 2 + 4, y1 + 46, 17, (s.lineCurrent ?? 0) < 0 ? C.green : C.text, 'center', 600)
  txt(g, 'line', vx + vw / 2 + 4, y1 + 60, 12, C.dim, 'center')
  // status tiles
  const pa = s.panto || [], up = !!(pa[0]?.contact || pa[1]?.contact), moving = !up && !!(pa[0]?.cmd || pa[1]?.cmd)
  tile(g, 8, 440, 104, 32, up ? 'SA  up' : moving ? 'SA  rising' : 'SA  down', moving ? C.yellow : C.green, up || moving)
  tile(g, 118, 440, 104, 32, s.mcbClosed ? 'HS  on' : 'HS  off', C.green, !!s.mcbClosed)
  tile(g, 228, 440, 196, 32, s.tractionReady ? 'Traction ready' : 'Traction blocked', s.tractionReady ? C.green : C.yellow, true)
  const why = s.tractionInhibit || (s.mcbTrip ? 'MCB tripped: ' + s.mcbTrip : '')
  if (why && !s.tractionReady) { g.save(); g.beginPath(); g.rect(4, 408, 424, 28); g.clip(); txt(g, String(why), 10, 430, 15, C.yellow, 'left', 600); g.restore() }
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Train protection and brakes: Sifa, permitted speed, emergency brake, brake pressures.
function sigProt(s) {
  let h = hmix(17, Math.round((s.sifa?.timer ?? 0) * 4)); h = hmix(h, (s.sifa?.stage ?? 0) | (s.sifa?.isolated ? 8 : 0) | (s.emergency ? 16 : 0) | (s.parkingBrakeApplied ? 32 : 0) | (s.sanding ? 64 : 0) | ((s.wheelSlip ?? 0) > 0.05 ? 128 : 0))
  h = hmix(h, Math.round((s.mainRes ?? 0) * 20)); h = hmix(h, Math.round((s.brakePipe ?? 0) * 20)); h = hmix(h, Math.round((s.brakeCyl ?? 0) * 20))
  h = hmix(h, s.speedLimit ?? 0); h = hmix(h, (s.speedKmh ?? 0) > (s.speedLimit ?? 999) + 2 ? 1 : 0); h = hstr(h, s.emergencyReason)
  return hmix(h, Math.floor(s.t * 2))
}
function drawProt(g, s) {
  header(g, 'Zugsicherung   Train protection / brakes', s)
  const sf = s.sifa || {}, st = sf.stage ?? 0
  // Sifa
  const cx = 104, cy = 150, R = 64, col = sf.isolated ? C.dim : st >= 3 ? C.red : st >= 1 ? C.yellow : C.green
  g.lineWidth = 12; g.strokeStyle = C.panel; g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.stroke()
  g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.2832 * Math.max(0.002, Math.min(1, (sf.timer ?? 0) / 30))); g.stroke()
  const blink = Math.floor(s.t * 2) % 2 === 0
  if (st >= 1 && blink) { g.fillStyle = st >= 3 ? C.red : C.yellow; g.beginPath(); g.arc(cx, cy, R - 12, 0, 6.2832); g.fill() }
  txt(g, 'SIFA', cx, cy - 4, 24, st >= 1 && blink ? '#05080b' : C.text, 'center', 700)
  txt(g, sf.isolated ? 'isolated' : `${Math.round(sf.timer ?? 0)} s`, cx, cy + 22, 16, st >= 1 && blink ? '#05080b' : C.dim, 'center')
  txt(g, sf.isolated ? 'Sifa isolated' : st >= 3 ? 'Penalty brake!' : st === 2 ? 'Press the pedal!  (horn)' : st === 1 ? 'Press the pedal!' : 'Vigilance OK', cx, cy + R + 34, 16, col, 'center', 600)
  // permitted speed
  const lim = s.speedLimit ?? 0, over = (s.speedKmh ?? 0) > lim + 2 && lim > 0
  g.fillStyle = over && blink ? C.red : '#f2f2ee'; g.beginPath(); g.arc(252, cy, 52, 0, 6.2832); g.fill()
  g.strokeStyle = C.red; g.lineWidth = 11; g.beginPath(); g.arc(252, cy, 46, 0, 6.2832); g.stroke()
  txt(g, String(Math.round(lim)), 252, cy + 13, 36, '#0a0a0a', 'center', 700)
  txt(g, over ? 'Too fast!' : 'Permitted speed', 252, cy + R + 34, 16, over ? C.red : C.dim, 'center', 600)
  // emergency / brake state
  if (s.emergency) {
    g.fillStyle = blink ? C.red : '#7a1a12'; g.fillRect(8, 276, 316, 74)
    txt(g, 'SCHNELLBREMSUNG', 166, 304, 22, '#fff', 'center', 700); txt(g, 'Emergency brake', 166, 324, 16, '#fff', 'center')
    g.save(); g.beginPath(); g.rect(8, 326, 316, 24); g.clip(); txt(g, String(s.emergencyReason ?? ''), 166, 343, 14, '#fff', 'center'); g.restore()
  } else {
    g.strokeStyle = C.line; g.lineWidth = 1.5; g.strokeRect(8.75, 276.75, 314.5, 72.5)
    const bc = s.brakeCyl ?? 0
    txt(g, bc > 0.15 ? 'Brakes applied' : 'Brakes released', 166, 308, 20, bc > 0.15 ? C.yellow : C.green, 'center', 700)
    txt(g, `friction brake force ${Math.round(s.brakeForce ?? 0)} kN`, 166, 332, 14, C.dim, 'center')
  }
  tile(g, 8, 366, 152, 34, s.parkingBrakeApplied ? 'Parking brake ON' : 'Parking brake off', C.red, !!s.parkingBrakeApplied)
  tile(g, 172, 366, 152, 34, s.sanding ? 'Sanding' : 'Sander off', C.yellow, !!s.sanding)
  tile(g, 8, 410, 152, 34, (s.wheelSlip ?? 0) > 0.05 ? 'Wheel slip' : 'Adhesion OK', C.yellow, (s.wheelSlip ?? 0) > 0.05)
  tile(g, 172, 410, 152, 34, s.compressorOn ? 'Compressor ON' : 'Compressor off', C.green, !!s.compressorOn)
  // pressures
  const bars = [['HBL', 'Main res.', s.mainRes ?? 0, 12, C.red, 8.5, 10], ['HL', 'Brake pipe', s.brakePipe ?? 0, 6, C.yellow, 4.9, 5.1], ['C', 'Brake cyl.', s.brakeCyl ?? 0, 6, C.cyan, 0, 3.8]]
  for (let i = 0; i < 3; i++) {
    const [ab, name, val, max, cl, n0, n1] = bars[i], x = 356 + i * 96, y0 = 84, y1 = 384
    txt(g, ab, x + 20, y0 - 30, 20, cl, 'center', 700); txt(g, name, x + 20, y0 - 12, 12.5, C.dim, 'center')
    vbar(g, x, y0, y1, 40, val / max, cl)
    g.fillStyle = C.green; g.fillRect(x - 6, y1 - (y1 - y0) * n1 / max, 3, (y1 - y0) * (n1 - n0) / max)
    for (let q = 0; q <= max; q += max / 6) txt(g, String(q), x + 46, y1 - (y1 - y0) * q / max + 5, 12.5, C.dim)
    txt(g, val.toFixed(1), x + 20, y1 + 30, 24, C.text, 'center', 700); txt(g, 'bar', x + 20, y1 + 48, 13, C.dim, 'center')
  }
}

const NAMES = ['Timetable display', 'Diagnostic display', 'Driving display', 'Train protection display']

export function createDisplays(cabNo) {
  const screens = NAMES.map((name, i) => {
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
    const ctx = canvas.getContext('2d'); ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#010203'; ctx.fillRect(0, 0, W, H)
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8
    return { name, i, canvas, ctx, texture, sig: 0, mode: 0 }
  })
  let acc = 1
  return {
    textures: screens.map(s => s.texture),
    /** power: false = dark. Redraws at 10 Hz at most, and only screens whose content changed. */
    update(sim, power, dt) {
      acc += dt
      if (acc < 0.1) return
      acc = 0
      const s = sim.state, c = sim.controls, up = s.displaysUp ?? 1
      for (const sc of screens) {
        const mode = !power ? 0 : up < 1 ? 1 : 2
        let sig = mode
        if (mode === 1) sig = hmix(3, Math.floor(up * 50))
        else if (mode === 2) sig = sc.i === 0 ? sigTimetable(s) : sc.i === 1 ? sigDiag(s) : sc.i === 2 ? sigMain(s, c) : sigProt(s)
        if (sig === sc.sig && mode === sc.mode) continue
        sc.sig = sig; sc.mode = mode
        const g = sc.ctx
        if (mode === 0) { g.fillStyle = '#010203'; g.fillRect(0, 0, W, H) }
        else if (mode === 1) drawBoot(g, Math.max(0, up * 1.25 - sc.i * 0.07), sc.name)
        else if (sc.i === 0) drawTimetable(g, s)
        else if (sc.i === 1) drawDiag(g, s)
        else if (sc.i === 2) drawMain(g, s, c, cabNo)
        else drawProt(g, s)
        sc.texture.needsUpdate = true
      }
    },
  }
}
