// The four desk displays: live canvas textures redrawn at about 10 Hz, and only when what they show has changed.
// From the left: timetable (EBuLa), diagnostics, main driving display, train protection / brakes.
import * as THREE from 'three'
import { SPEED_LIMITS, MAIN_LENGTH, JUNCTION_S, SPUR_LENGTH, TUNNELS, BRIDGES, GALLERIES, CROSSINGS, STATIONS, RAKE } from '../../sim/track.js'
import { SPEC } from '../../sim/loco.js'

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
// 1. Timetable (EBuLa): the stretch of line ahead in the direction of travel, read from the bottom up. The main line
// is a closed loop, so the list wraps round its seam and never ends. Bottom row = where the locomotive is now.
const wrapS = q => ((q % MAIN_LENGTH) + MAIN_LENGTH) % MAIN_LENGTH
const limitMain = q => { q = wrapS(q); for (const [f, t, v] of SPEED_LIMITS.main) if (q >= f && q < t) return v; return SPEED_LIMITS.main[0][2] }
const byId = (list, id, i) => list.find(e => e.id === id) ?? list[i]
/** Route entries for a direction of travel (+1 = increasing s): places (entered at their near end) and speed-limit steps. */
function routeEntries(dir) {
  const span = (o, name) => o && { s: dir > 0 ? o.s0 : wrapS(o.s1), name }, at = (q, name) => ({ s: wrapS(q), name })
  const kehr = byId(TUNNELS, 'kehr', 1)
  const places = [
    dir > 0 ? at(0, 'Kehrtunnel Hirschbach  (north portal)') : at(0, 'Kehrtunnel Hirschbach'),
    at(JUNCTION_S, 'Abzw  Depot junction'),
    at(byId(CROSSINGS, 'saegewerk', 0).s, 'Bü  Sägewerk level crossing'),
    span(byId(GALLERIES, 'felsenenge', 0), 'Felsenenge gallery'),
    span(byId(BRIDGES, 'wildbach', 0), 'Wildbach bridge'),
    at(byId(CROSSINGS, 'hirschbach', 1).s, 'Bü  Hirschbach level crossing'),
    span(byId(BRIDGES, 'viaduct', 1), 'Hirschbach viaduct'),
    span(byId(TUNNELS, 'rabenstein', 0), 'Rabenstein-Tunnel'),
    dir > 0 ? at(kehr.s0, 'Kehrtunnel Hirschbach') : at(kehr.s0, 'Kehrtunnel Hirschbach  (south portal)'),
    ...STATIONS.map(t => ({ s: (t.s0 + t.s1) / 2, name: `Hp  ${t.name}`, hp: t.id })),      // the four stations, at the platform centre
  ].filter(Boolean)
  const out = places.map(e => ({ s: e.s, name: e.name, v: limitMain(e.s + dir * 0.5), step: false, hp: e.hp ?? null }))
  const segs = SPEED_LIMITS.main, n = segs.length
  for (let i = 0; i < n; i++) {
    // the limit that begins here for this direction of travel, if it differs from the one before
    const q = wrapS(dir > 0 ? segs[i][0] : segs[i][1]), v = segs[i][2], prev = segs[(i + n - dir) % n][2]
    if (v === prev) continue
    const e = out.find(o => Math.abs(o.s - q) < 2)
    if (e) { e.step = true; e.v = v } else out.push({ s: q, name: '', v, step: true, was: prev })
  }
  return out
}
const ROUTE = { 1: routeEntries(1), '-1': routeEntries(-1) }
const travelDir = s => ((s.speed ?? 0) > 0.05 ? 1 : (s.speed ?? 0) < -0.05 ? -1 : (s.direction || 1))
const ahead = []          // reused: the rows ahead of the locomotive, nearest first: { d, s, name, v, step, spur }
/** Fill `ahead` for the current position and direction; returns the direction. */
function lookAhead(s) {
  const dir = travelDir(s), pos = s.pos ?? { edge: 'main', s: 0 }
  ahead.length = 0
  let base = 0, from = pos.s
  if (pos.edge === 'spur') {
    const lim = SPEED_LIMITS.spur
    if (dir > 0) {
      for (const [f, , v] of lim) if (f > pos.s) ahead.push({ d: f - pos.s, s: -1, name: '', v, step: true })
      base = SPUR_LENGTH - pos.s; from = JUNCTION_S
      ahead.push({ d: base, s: JUNCTION_S, name: 'Abzw  Depot junction: on to the main line', v: limitMain(JUNCTION_S + 1), step: false })
    } else {
      for (let i = lim.length - 2; i >= 0; i--) if (lim[i][1] < pos.s) ahead.push({ d: pos.s - lim[i][1], s: -1, name: '', v: lim[i][2], step: true })
      ahead.push({ d: Math.max(0, pos.s - 44), s: -1, name: 'Bw  Locomotive shed', v: lim[0][2], step: false })
      ahead.push({ d: pos.s, s: -1, name: 'Buffer stop: end of the depot road', v: 0, step: false })
      return dir
    }
  }
  const list = ROUTE[dir], n0 = ahead.length
  for (const e of list) {
    const d = dir > 0 ? wrapS(e.s - from) : wrapS(from - e.s)
    if (pos.edge === 'spur' && d < 1) continue
    ahead.push({ d: base + d, s: e.s, name: e.name, v: e.v, step: e.step, hp: e.hp })
  }
  if (n0 === 0) ahead.sort((p, q) => p.d - q.d); else { const head = ahead.splice(0, n0); ahead.sort((p, q) => p.d - q.d); ahead.unshift(...head) }
  return dir
}
/** The next change of the speed limit ahead: { v, d } or null. Recomputed only every 5 m of travel. */
const NL = { v: 0, d: 0 }
let nlKey = NaN, nlHas = false
function nextLimit(s) {
  const now = s.speedLimit ?? 0, key = (s.pos?.edge === 'spur' ? 5e6 : 0) + Math.round((s.pos?.s ?? 0) / 5) * 8 + (travelDir(s) + 1) + now * 1e7
  if (key !== nlKey) {
    nlKey = key; nlHas = false
    lookAhead(s)
    for (const e of ahead) if (e.step && e.v !== now && e.d > 1) { NL.v = e.v; NL.d = e.d; nlHas = true; break }
  }
  return nlHas ? NL : null
}
const km = q => (q / 1000).toFixed(1).replace('.', ',')
const dist = d => (d >= 1000 ? `${km(d)} km` : `${Math.round(d / 10) * 10} m`)
function sigTimetable(s) { return hmix(hstr(hmix(hmix(hstr(7, s.pos?.edge), Math.round((s.pos?.s ?? 0) / 10)), travelDir(s)), s.station?.id), Math.floor(s.t)) }
function drawTimetable(g, s) {
  const dir = lookAhead(s), pos = s.pos ?? { edge: 'main', s: 0 }
  header(g, 'EBuLa   Lz 91827', s, dir > 0 ? 'km rising' : 'km falling')
  const top = 62, rh = 34, rows = 11, yOf = i => top + (rows - 1 - i) * rh + rh / 2      // i = 0 is the bottom row
  g.fillStyle = C.panel; g.fillRect(0, 36, W, 24)
  txt(g, 'km/h', 46, 53, 14, C.dim, 'center'); txt(g, 'km', 140, 53, 14, C.dim, 'center'); txt(g, 'Location', 200, 53, 14, C.dim); txt(g, 'ahead', W - 12, 53, 14, C.dim, 'right')
  g.strokeStyle = C.line; g.lineWidth = 1
  for (let i = 1; i < rows; i++) {
    const e = ahead[i - 1], y = yOf(i)
    g.beginPath(); g.moveTo(0, y + rh / 2); g.lineTo(W, y + rh / 2); g.stroke()
    if (!e) continue
    if (e.step) { g.fillStyle = '#1a2330'; g.fillRect(0, y - rh / 2 + 1, 92, rh - 2) }
    if (e.v) txt(g, String(e.v), 46, y + 8, e.step ? 24 : 19, e.step ? C.text : C.dim, 'center', e.step ? 700 : 500)
    if (e.s >= 0) txt(g, km(e.s), 140, y + 7, 19, C.text, 'center')
    const stop = e.hp && e.hp === s.station?.id                                         // the next booked stop
    if (e.hp) { g.fillStyle = stop ? C.yellow : C.dim; g.fillRect(188, y - rh / 2 + 4, 5, rh - 8) }
    txt(g, e.name || (e.step ? `Speed limit ${e.v} km/h` : ''), 200, y + 7, e.name ? 18 : 16, stop ? C.yellow : e.name ? C.text : C.dim, 'left', e.hp ? 700 : 500)
    txt(g, dist(e.d), W - 12, y + 7, 15, C.dim, 'right')
  }
  g.beginPath(); g.moveTo(92, 36); g.lineTo(92, H); g.moveTo(186, 36); g.lineTo(186, H); g.stroke()
  // the bottom row: where we are
  const y = yOf(0)
  g.fillStyle = '#2a2408'; g.fillRect(0, y - rh / 2, W, rh)
  g.fillStyle = C.yellow; g.fillRect(0, y - rh / 2, W, 3)
  g.beginPath(); g.moveTo(94, y - 6); g.lineTo(110, y + 3); g.lineTo(94, y + 12); g.closePath(); g.fill()
  txt(g, String(Math.round(s.speedLimit ?? 0)), 46, y + 10, 24, C.yellow, 'center', 700)
  if (pos.edge === 'main') txt(g, km(pos.s), 140, y + 9, 19, C.yellow, 'center', 600)
  txt(g, pos.edge === 'main' ? 'Position' : 'Bw  Depot road (spur)', 200, y + 9, 18, C.yellow, 'left', 600)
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
const LOCO_M = 18.98                                             // length over buffers
/** True when the train's doors are not all shut and locked (false while the sim has no door state). */
const doorsOpen = s => !!s.doors && s.doors.closed === false
function sigMain(s, c) {
  let h = hmix(13, Math.round((s.speedKmh ?? 0) * 5))
  h = hmix(h, Math.round(c.afbSpeed ?? 0)); h = hmix(h, Math.round(s.te ?? 0)); h = hmix(h, Math.round((s.teMax ?? 0) / 4))
  h = hmix(h, Math.round((s.primaryVoltage ?? 0) * 10)); h = hmix(h, Math.round((s.lineCurrent ?? 0) / 2)); h = hmix(h, Math.round((c.throttle ?? 0) * 50))
  h = hmix(h, (s.mcbClosed ? 1 : 0) | (s.tractionReady ? 2 : 0) | ((s.reverser ?? 0) + 1) << 2 | (s.panto?.[0]?.contact ? 16 : 0) | (s.panto?.[1]?.contact ? 32 : 0) | (s.panto?.[0]?.cmd ? 64 : 0) | (s.panto?.[1]?.cmd ? 128 : 0))
  h = hmix(h, s.speedLimit ?? 0); h = hstr(h, s.tractionInhibit); h = hstr(h, s.mcbTrip)
  const nl = nextLimit(s); h = hmix(h, nl ? nl.v * 4096 + Math.round(nl.d / 10) : -1)
  const stn = s.station; h = hstr(h, stn?.id); h = hmix(h, stn ? Math.round((stn.distance ?? 0) / 10) * 8 + (stn.atPlatform ? 4 : 0) + (stn.side ?? 0) + 1 : -1)
  h = hmix(h, (s.rake?.coupled ? 1 : 0) | (doorsOpen(s) ? 2 : 0))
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
  // the next change of the speed limit ahead, and how far
  const nl = nextLimit(s)
  txt(g, 'next limit', 10, 58, 13, C.dim)
  if (nl) { txt(g, String(nl.v), 10, 84, 26, nl.v < lim ? C.yellow : C.text, 'left', 700); txt(g, `in ${dist(nl.d)}`, 10, 102, 14, C.dim) } else txt(g, '—', 10, 82, 22, C.dim)
  // the next stop: name, distance to the stop board, platform side (seen from this cab)
  const stn = s.station
  txt(g, 'next stop', 436, 58, 13, C.dim, 'right')
  if (stn) {
    txt(g, String(stn.name ?? stn.id ?? ''), 436, 80, 19, stn.atPlatform ? C.green : C.text, 'right', 700)
    const side = stn.side < 0 ? 'platform left' : stn.side > 0 ? 'platform right' : ''
    txt(g, stn.atPlatform ? `at the platform` : `in ${dist(Math.max(0, stn.distance ?? 0))}`, 436, 99, 14, stn.atPlatform ? C.green : C.dim, 'right')
    if (side) txt(g, side, 436, 116, 13, C.dim, 'right')
  } else txt(g, '—', 436, 82, 22, C.dim, 'right')
  // the train: length and mass with the coaches coupled
  const coupled = !!s.rake?.coupled
  txt(g, coupled ? `Train  ${RAKE.coaches} coaches` : 'Light engine', 8, 384, 13, C.dim)
  txt(g, `${Math.round(LOCO_M + (coupled ? RAKE.length : 0))} m   ${Math.round((SPEC.mass + (coupled ? RAKE.coaches * RAKE.coachMass : 0)) / 1000)} t`, 8, 402, 15, C.text, 'left', 600)
  if (s.doors) tile(g, 304, 376, 132, 28, doorsOpen(s) ? 'Doors not closed' : 'Doors closed', C.yellow, doorsOpen(s))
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
  h = hmix(h, s.rake?.coupled ? 1 + Math.round((s.rake.brakeCyl ?? 0) * 20) : 0); h = hmix(h, doorsOpen(s) ? 1 : 0)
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
    const bc = Math.max(s.brakeCyl ?? 0, s.rake?.coupled ? s.rake.brakeCyl ?? 0 : 0)
    txt(g, bc > 0.15 ? 'Brakes applied' : 'Brakes released', 166, 308, 20, bc > 0.15 ? C.yellow : C.green, 'center', 700)
    txt(g, `friction brake force ${Math.round(s.brakeForce ?? 0)} kN`, 166, 332, 14, C.dim, 'center')
  }
  tile(g, 8, 366, 152, 34, s.parkingBrakeApplied ? 'Parking brake ON' : 'Parking brake off', C.red, !!s.parkingBrakeApplied)
  tile(g, 172, 366, 152, 34, s.sanding ? 'Sanding' : 'Sander off', C.yellow, !!s.sanding)
  tile(g, 8, 410, 152, 34, (s.wheelSlip ?? 0) > 0.05 ? 'Wheel slip' : 'Adhesion OK', C.yellow, (s.wheelSlip ?? 0) > 0.05)
  tile(g, 172, 410, 152, 34, s.compressorOn ? 'Compressor ON' : 'Compressor off', C.green, !!s.compressorOn)
  // pressures
  const train = !!s.rake?.coupled, n = train ? 4 : 3, pitch = train ? 72 : 96, bw = train ? 34 : 40
  for (let i = 0; i < n; i++) {
    const [ab, name, max, cl, n0, n1] = BARS[i === 2 && train ? 4 : i], val = i === 0 ? s.mainRes ?? 0 : i === 1 ? s.brakePipe ?? 0 : i === 2 ? s.brakeCyl ?? 0 : s.rake.brakeCyl ?? 0
    const x = (train ? 350 : 356) + i * pitch, y0 = 84, y1 = 384
    txt(g, ab, x + bw / 2, y0 - 30, 20, cl, 'center', 700); txt(g, name, x + bw / 2, y0 - 12, 12.5, C.dim, 'center')
    vbar(g, x, y0, y1, bw, val / max, cl)
    g.fillStyle = C.green; g.fillRect(x - 6, y1 - (y1 - y0) * n1 / max, 3, (y1 - y0) * (n1 - n0) / max)
    for (let q = 0; q <= max; q += max / 6) txt(g, String(q), x + bw + 5, y1 - (y1 - y0) * q / max + 5, 12.5, C.dim)
    txt(g, val.toFixed(1), x + bw / 2, y1 + 30, train ? 22 : 24, C.text, 'center', 700); txt(g, 'bar', x + bw / 2, y1 + 48, 13, C.dim, 'center')
  }
  if (s.doors) tile(g, 8, 450, 316, 26, doorsOpen(s) ? 'Türen offen   Doors not closed' : 'Türen zu   Doors closed', C.yellow, doorsOpen(s))
}
// pressure bars: abbreviation, name, full scale, colour, normal band. The last two replace 'C' when a train is coupled.
const BARS = [['HBL', 'Main res.', 12, C.red, 8.5, 10], ['HL', 'Brake pipe', 6, C.yellow, 4.9, 5.1], ['C', 'Brake cyl.', 6, C.cyan, 0, 3.8],
  ['C Zug', 'Train cyl.', 6, C.cyan, 0, 3.8], ['C Lok', 'Loco cyl.', 6, C.cyan, 0, 3.8]]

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
    update(s, c, power, dt) {
      acc += dt
      if (acc < 0.1) return
      acc = 0
      const up = s.displaysUp ?? 1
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
