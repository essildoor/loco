// The on-screen layer: start screen, crosshair and target label, the driver's checklist card, status strip,
// system-view menu, help card and message toasts. Plain DOM, no dependencies. Styles: hud-style.js (injected once).
//
//   const hud = createHud({ sim, procedures, onSystemView(id|null), onAction(name), systems: [{ id, name, desc? }] })
//   parent.append(hud.dom)
//   hud.update(sim.state, dt, { mode: 'walk'|'seated'|'xray', target: { label, hint } | null, prompt: string | null,
//                               guide: { text, key?, distance? } | null })
//   guide = the tutorial hint for right now (one line; `key` shown as a key cap; `distance` in metres shown when far):
//   it sits under the current step of the checklist card, or alone at the bottom centre when the card is folded.
//   Key J (and the button on the card) turns hints off and on: `hud.hintsOn`, onAction('hints').
//   Steps may also carry `where` (a small secondary line) and `watch(state, controls) -> string | null` (a live reading
//   under the current step, refreshed 5 times a second).
//   `hud.procedure` = the name of the checklist the card is on (live getter); onAction('procedure') when it changes.
//
// ASSUMPTION: `procedures` is the module namespace of src/sim/procedures.js ({ PROCEDURES, currentStep }) or the
//   PROCEDURES table itself; PROCEDURES is an object keyed by name ({ title?, steps, next? } or a bare steps array) or
//   an array of { id | name, title?, steps, next? }. Steps: { id, title, detail, control, done(state, controls) }.
//   Titles and order also come from the module's PROCEDURE_TITLES / PROCEDURE_ORDER when it has them; a step's
//   `where` is a place code (TEXT.where) or plain text.
//   `currentStep(name, state, controls)` may return the step object, its index, or null / undefined when all are done.
// ASSUMPTION: steps are stateless (`done` reflects the sim now), so a tick can come off again (battery switched off).
// ASSUMPTION: `onAction(name)` is told what the HUD did on its own: 'checklist:<name>' (the user changed checklist),
//   'menu:open' | 'menu:close', 'help:open' | 'help:close' (so the coordinator can free / re-take the pointer),
//   'hints' (hints switched on or off: read `hud.hintsOn`), 'procedure' (the card shows another checklist: read
//   `hud.procedure`; fired for every change, also by `setChecklist`, but not for the first one set in `createHud`).
// ASSUMPTION: Esc never reaches the page while the pointer is locked (the browser uses it to unlock), so every panel
//   also closes with its own key (Tab / V, F1 / ?). While the system menu is open, the arrow keys, Enter and the
//   digits are the HUD's (captured before other listeners); nothing else is taken from the coordinator.
// ASSUMPTION: `state.tractionInhibit` is a short reason, either a code (looked up in TEXT.inhibit) or plain text.
// The line map (minimap.js) sits at the top right, key O: small / large / off (`hud.mapSize`, onAction('map')); under
//   it the next-stop strip, from `state.station = { id, name, side (+1 right | -1 left, or 'right' | 'left'), distance
//   (m to the stop board), atPlatform }` and `state.doors = { left, right (0..1 open), closed }`. While the sim has no
//   `state.station` the HUD works it out itself from `state.pos` and the direction of travel.
// ASSUMPTION: `state.rake = { coupled: false | 'east' | 'west', pos: { edge, s }, brakeCyl (bar) }`; the status strip
//   shows the train's length and mass (locomotive 19 m / 87 t + RAKE) and the coaches' brake cylinders when coupled.
// `ctx.inside` ('cab' | 'machineRoom' | 'coach' | null) and `ctx.coachLabel` are optional. Inside a coach the HUD shows
//   the coach label under the next-stop strip and drops a guide line whose key is a driving key: a key from a
//   `setKeys` entry with `driving: true` or a group named like "Driving ..." / "Desk ..."; while no such entry is
//   known, any guide key other than the walking keys (W A S D E F, Click, Mouse, Space, Shift).
// HUD keys (fixed, listed in the help card): H checklist, N next checklist, J hints, I status strip, Tab / V systems,
// F1 / ? help.

import { HUD_CSS } from './hud-style.js'
import { createMiniMap } from './minimap.js'
import { STATIONS, RAKE, JUNCTION_S, SPUR_LENGTH, loopDistance } from '../sim/track.js'

const TEXT = {
  en: {
    eyebrow: 'Interactive model',
    title: 'Electric locomotive',
    subtitle: 'A working model of a modern four-axle AC locomotive of the Vectron type. It stands cold and dark in the depot: switch it on step by step the way a driver does, then drive it out onto the line.',
    specs: [['Axles', "Bo'Bo'"], ['Supply', '15 kV 16.7 Hz'], ['Power', '6,400 kW'], ['Effort', '300 kN'], ['Top speed', '160 km/h'], ['Mass', '87 t']],
    controls: 'Controls',
    start: 'Start',
    startHint: 'After Start the mouse looks around. Esc gives the mouse pointer back and opens the menu.',
    pauseTitle: 'Menu',
    resume: 'Resume',
    restart: 'Restart',
    restartHint: 'Restart puts the train back in the depot, cold and dark.',
    defaultKeys: [
      { key: 'W A S D', what: 'Walk' },
      { key: 'Mouse', what: 'Look around' },
      { key: 'Click', what: 'Operate the control you aim at' },
      { key: 'Shift + click', what: 'Move it the other way' },
      { key: 'Wheel', what: 'Move a lever in small steps' },
      { key: 'E', what: 'Climb in, sit down, stand up' },
    ],
    hudGroup: 'Display',
    hudKeys: [
      { key: 'H', what: 'Checklist card: fold / unfold' },
      { key: 'N', what: 'Next checklist' },
      { key: 'J', what: 'Hints: on / off' },
      { key: 'I', what: 'Status strip: on / off' },
      { key: 'O', what: 'Line map: small / large / off' },
      { key: 'Tab or V', what: 'See-through system views' },
      { key: 'F1 or ?', what: 'This list of keys' },
    ],
    legend: [['F1', 'Keys']],
    checklist: 'Checklist',
    complete: 'Checklist complete',
    completeOf: title => title + ': complete',
    next: 'Next:',
    hintsOn: 'Hints on', hintsOff: 'Hints off',
    where: { cab1RearWall: 'Rear wall of cab 1', cab2RearWall: 'Rear wall of cab 2', desk: "Driver's desk", outside: 'Outside, beside the track', machineRoom: 'Machine room', roof: 'Roof' },
    metres: 'm',
    earlier: n => (n === 1 ? '1 earlier step done' : n + ' earlier steps done'),
    later: n => (n === 1 ? '1 more step' : n + ' more steps'),
    procTitles: { startup: 'Start-up from cold', depart: 'Departure', stop: 'Stopping', changeEnds: 'Changing ends', shutdown: 'Shutting down' },
    speed: 'Speed', limit: 'limit', brakePipe: 'Brake pipe', mainRes: 'Main reservoir', brakeCyl: 'Brake cylinder',
    line: 'Line voltage', effort: 'Tractive effort', elBrake: 'Electric brake',
    inhibitLabel: 'Traction locked',
    inhibit: {
      battery: 'battery is off', noDesk: 'no desk is switched on', deskKey: 'no desk is switched on', noCab: 'no desk is switched on',
      reverser: 'direction switch is at 0', noDirection: 'direction switch is at 0', panto: 'pantograph is down',
      mcb: 'main circuit breaker is open', mcbOpen: 'main circuit breaker is open', noLine: 'no line voltage',
      parkingBrake: 'parking brake is applied', brakePipe: 'brake pipe pressure is low', lowAir: 'air pressure is low',
      mainRes: 'main reservoir pressure is low', emergency: 'emergency brake', sifa: 'Sifa penalty brake',
      brake: 'brakes are applied', notReady: 'traction is not ready', throttle: 'power lever is not at 0',
    },
    systemsTitle: 'System views',
    systemsEyebrow: 'See-through',
    shown: 'shown',
    menuKeys: [['↑ ↓', 'choose'], ['Enter', 'show'], ['Tab', 'leave']],
    systemDesc: {
      hv: 'Pantographs, roof line, main circuit breaker, main transformer, earth return.',
      traction: 'Traction converters, DC link, four motors, gearboxes, wheelsets.',
      air: 'Compressor, dryer, reservoirs, brake rack, brake cylinders, sanders, horns.',
      cooling: 'Cooling towers, radiators, fans, motor blowers, oil and coolant pumps.',
      aux: 'Auxiliary converter, battery, charger, 110 V cabinet, air conditioning.',
      mech: 'Bogie frames, suspension, traction links, couplers, buffers.',
    },
    map: { eyebrow: 'Map', title: 'The line', hint: 'small / off', depot: 'Depot', crossing: 'Crossing', pointsMain: 'Points: main line', pointsSpur: 'Points: depot', scale: '1 km', north: 'N' },
    nextStop: 'Next stop', atPlatform: 'At platform', stopBoard: 'H', past: m => m + ' m past',
    platformSide: side => (side > 0 ? 'Platform on the right' : 'Platform on the left'),
    doorsRelease: side => 'Doors closed. Release: ' + (side > 0 ? 'right' : 'left') + ' side',
    doorsOpen: side => 'Doors open on the ' + (side > 0 ? 'right' : 'left'),
    doorsMoving: side => 'Doors moving on the ' + (side > 0 ? 'right' : 'left'),
    train: 'Train', trainCyl: 'Coach brake cyl.', tonnes: 't',
    helpTitle: 'Keys',
    helpClose: 'F1 or Esc: close',
    level: { info: 'Info', warn: 'Warning', fault: 'Fault' },
    units: { kmh: 'km/h', bar: 'bar', kV: 'kV', kN: 'kN', m: 'm', km: 'km' },
  },
}

const NEXT = { startup: ['depart'], depart: ['stop'], stop: ['changeEnds', 'shutdown'], changeEnds: ['depart'], shutdown: ['startup'] }
const TOAST_LIFE = { info: 5, warn: 7, fault: 10 }
const MAX_TOASTS = 4
const LOCO = { length: 18.98, mass: 87 } // m, t (for the train length and mass in the status strip)
const WINDOW = 8 // steps shown at once when a checklist is longer than WINDOW + 1

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined && text !== null) e.textContent = text
  return e
}
function show(e, on) { on = !!on; if (e._on !== on) { e._on = on; e.hidden = !on } }
function setText(e, s) { if (e._t !== s) { e._t = s; e.textContent = s } }
function humanise(s) {
  s = String(s)
  return /^[a-z][A-Za-z0-9]*$/.test(s) || s.includes('_') ? s.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase() : s
}
// "Shift + click" -> key caps for the words, plain text for the joiners
function keyCaps(parent, key) {
  for (const tok of String(key).split(/\s+/)) {
    if (!tok) continue
    if (tok === '+' || tok === '/' || tok === 'or' || tok === ',') parent.append(el('span', null, tok))
    else parent.append(el('kbd', null, tok))
  }
}
function keyList(keys, groupTitles) {
  const box = el('div', 'lh-keys')
  let group
  for (const k of keys) {
    if (groupTitles && k.group && k.group !== group) { group = k.group; box.append(el('div', 'lh-keys-group', group)) }
    const row = el('div', 'lh-key'), kk = el('div', 'lh-key-k')
    keyCaps(kk, k.key)
    row.append(kk, el('div', null, k.what))
    box.append(row)
  }
  return box
}

function normaliseProcedures(p, T) {
  if (!p) return { list: [], currentStep: null }
  let P = p.PROCEDURES ?? p.default?.PROCEDURES ?? p.procedures ?? null
  if (!P && typeof p.currentStep !== 'function') P = p
  const list = []
  const add = (name, q) => {
    const steps = Array.isArray(q) ? q : q?.steps
    if (!name || !Array.isArray(steps) || !steps.length) return
    list.push({ name, title: (!Array.isArray(q) && (q.title || q.label)) || titles[name] || T.procTitles[name] || humanise(name), steps, next: Array.isArray(q) ? null : q.next })
  }
  const titles = p.PROCEDURE_TITLES || {}
  if (Array.isArray(P)) for (const q of P) add(q?.id ?? q?.name, q)
  else if (P && typeof P === 'object') {
    const order = Array.isArray(p.PROCEDURE_ORDER) ? p.PROCEDURE_ORDER.filter(k => P[k]) : []
    for (const k of [...order, ...Object.keys(P).filter(k => !order.includes(k))]) add(k, P[k])
  }
  return { list, currentStep: typeof p.currentStep === 'function' ? p.currentStep : (typeof p.default?.currentStep === 'function' ? p.default.currentStep : null) }
}

export function createHud({ sim = null, procedures = null, onSystemView = null, onAction = null, systems = [], lang = 'en' } = {}) {
  const T = TEXT[lang] || TEXT.en

  if (!document.getElementById('loco-hud-style')) {
    const st = el('style'); st.id = 'loco-hud-style'; st.textContent = HUD_CSS; document.head.append(st)
  }
  const root = el('div', 'lh')
  const act = name => { if (onAction) { try { onAction(name) } catch (e) { console.error(e) } } }

  // ---- crosshair, target, prompt -----------------------------------------------------------------------------------
  const cross = el('div', 'lh-cross')
  const targetBox = el('div', 'lh-target lh-panel'), targetLabel = el('div', 'lh-target-label'), targetHint = el('div', 'lh-target-hint')
  targetBox.append(targetLabel, targetHint)
  const promptBox = el('div', 'lh-prompt lh-panel'), promptKey = el('kbd'), promptText = el('span')
  promptBox.append(promptKey, promptText)
  let lastPrompt = null
  function setPrompt(s) {
    if (s === lastPrompt) return
    lastPrompt = s
    if (!s) return
    const m = /^\s*([A-Za-z0-9]{1,2}|F\d{1,2}|Space|Shift|Enter|Tab|Esc|Click|Wheel)\s*:\s*(.+)$/.exec(s)
    promptKey.hidden = !m
    if (m) { promptKey.textContent = m[1]; promptText.textContent = m[2].charAt(0).toUpperCase() + m[2].slice(1) } else promptText.textContent = s
  }

  // ---- checklist card ----------------------------------------------------------------------------------------------
  const procs = normaliseProcedures(procedures, T)
  const check = el('section', 'lh-check lh-panel')
  const checkTitle = el('div', 'lh-check-title'), checkCount = el('div', 'lh-check-count'), barFill = el('i')
  const stepsBox = el('ol', 'lh-steps'), moreUp = el('div', 'lh-more'), moreDown = el('div', 'lh-more')
  const checkMini = el('div', 'lh-check-mini'), checkFoot = el('div', 'lh-check-foot'), offersBox = el('div', 'lh-offers')
  const doneLine = el('div', 'lh-done-line', T.complete), tools = el('div', 'lh-check-tools')
  const hintsBtn = el('button', 'lh-hints'), hintsLabel = el('span', null, T.hintsOn)
  {
    const head = el('header', 'lh-check-head'), bar = el('div', 'lh-bar'), hk = el('kbd', null, 'H')
    head.append(el('span', 'lh-eyebrow', T.checklist), checkTitle, checkCount, hk)
    bar.append(barFill)
    checkFoot.append(doneLine, offersBox)
    hintsBtn.type = 'button'
    hintsBtn.append(el('kbd', null, 'J'), hintsLabel)
    hintsBtn.addEventListener('click', () => setHints(!hintsOn))
    tools.append(hintsBtn)
    check.append(head, bar, checkMini, moreUp, stepsBox, moreDown, checkFoot, tools)
  }
  // the live reading and the hint of the current step: one element each, moved to the current step when it changes
  const watchEl = el('div', 'lh-watch')
  function guideParts(cls) {
    const box = el('div', cls), key = el('kbd'), text = el('span', 'lh-guide-t'), dist = el('span', 'lh-guide-d')
    box.append(key, text, dist)
    return { box, key, text, dist, q: -1 }
  }
  const guideIn = guideParts('lh-guide'), guideLine = guideParts('lh-guide-line lh-panel')
  let hintsOn = true
  function setHints(on) {
    on = !!on
    if (on === hintsOn) return
    hintsOn = on
    setText(hintsLabel, on ? T.hintsOn : T.hintsOff)
    hintsBtn.classList.toggle('off', !on)
    act('hints')
  }
  function paintGuide(p, g) {
    setText(p.text, g.text ?? '')
    const k = g.key || ''
    if (p.key._t !== k) { p.key._t = k; p.key.textContent = k; p.key.hidden = !k }
    const d = typeof g.distance === 'number' && g.distance > 2.5 ? Math.round(g.distance) : 0
    if (d !== p.q) { p.q = d; p.dist.textContent = d ? d + ' ' + T.metres : ''; p.dist.hidden = !d }
  }
  let proc = null          // the normalised procedure shown
  let stepEls = []         // <li> per step
  let stepBodies = []      // the text column of each step
  let watchTimer = 0, built = false, fitDirty = true
  let done = new Uint8Array(0), cur = -2, doneCount = -1, offers = []
  let collapsed = false, checkTimer = 0

  function setChecklist(name) {
    const was = proc
    proc = procs.list.find(p => p.name === name) || null
    watchEl.remove(); guideIn.box.remove()
    stepsBox.textContent = ''
    stepEls = []; stepBodies = []
    cur = -2; doneCount = -1; checkTimer = 0
    if (built && proc !== was) act('procedure')
    if (!proc) return
    setText(checkTitle, proc.title)
    setText(doneLine, T.completeOf(proc.title))
    done = new Uint8Array(proc.steps.length)
    proc.steps.forEach((s, i) => {
      const li = el('li', 'lh-step todo'), body = el('div')
      body.append(el('div', 'lh-st', s.title ?? s.id ?? ''))
      if (s.where) body.append(el('div', 'lh-sw', T.where[s.where] || humanise(s.where)))
      if (s.detail) body.append(el('div', 'lh-sd', s.detail))
      li.append(el('span', 'lh-box'), el('span', 'lh-n', String(i + 1)), body)
      stepsBox.append(li); stepEls.push(li); stepBodies.push(body)
    })
    // what to offer when this one is complete
    const names = (proc.next ? [].concat(proc.next) : NEXT[proc.name] || []).filter(n => procs.list.some(p => p.name === n))
    if (!names.length && procs.list.length > 1) names.push(procs.list[(procs.list.indexOf(proc) + 1) % procs.list.length].name)
    offers = names.map(n => procs.list.find(p => p.name === n))
    offersBox.textContent = ''
    offers.forEach((p, i) => {
      const b = el('button', 'lh-offer'), k = el('kbd', null, i === 0 ? 'N' : 'Shift N')
      b.type = 'button'
      b.append(k, el('span', null, T.next), document.createTextNode(p.title))
      b.addEventListener('click', () => chooseChecklist(p.name))
      offersBox.append(b)
    })
  }
  function chooseChecklist(name) { setChecklist(name); act('checklist:' + name) }
  function nextChecklist(alt) {
    if (!proc) return
    if (cur === -1 && offers.length) return chooseChecklist(offers[Math.min(alt ? 1 : 0, offers.length - 1)].name)
    if (procs.list.length > 1) chooseChecklist(procs.list[(procs.list.indexOf(proc) + (alt ? procs.list.length - 1 : 1)) % procs.list.length].name)
  }

  function refreshChecklist(state) {
    const steps = proc.steps, n = steps.length, controls = sim?.controls
    // the current step: the module's own answer if it has one, else the first step not done
    let c = -1, known = false
    if (procs.currentStep) {
      try {
        const r = procs.currentStep(proc.name, state, controls)
        if (typeof r === 'number') { c = r >= 0 && r < n ? r : -1; known = true } else if (r) {
          c = steps.indexOf(r)
          if (c < 0 && r.id !== undefined) c = steps.findIndex(s => s.id === r.id)
          known = c >= 0
        } else if (r === null || r === undefined) known = true
      } catch { known = false }
    }
    let changed = false, count = 0
    for (let i = 0; i < n; i++) {
      let d = 0
      if (known && c >= 0 && i < c) d = 1
      else if (known && c === i) d = 0
      else if (known && steps[i].latch) d = 0 // a latched step ahead of the current one has not been passed yet
      else { try { d = steps[i].done?.(state, controls) ? 1 : 0 } catch { d = 0 } }
      if (!known && c < 0 && !d) c = i
      if (done[i] !== d) { done[i] = d; changed = true }
      count += d
    }
    if (known && c < 0) count = n
    if (!changed && c === cur && count === doneCount) return
    if (c !== cur) {
      if (c >= 0) stepBodies[c].append(watchEl, guideIn.box); else { watchEl.remove(); guideIn.box.remove() }
      show(watchEl, false); watchTimer = 0
    }
    cur = c; doneCount = count
    for (let i = 0; i < n; i++) {
      const cls = i === c ? 'lh-step cur' : (done[i] || c < 0) ? 'lh-step done' : 'lh-step todo'
      if (stepEls[i].className !== cls) stepEls[i].className = cls
    }
    layoutWindow()
    setText(checkCount, (c < 0 ? n : count) + ' / ' + n)
    barFill.style.width = (100 * (c < 0 ? 1 : count / n)).toFixed(1) + '%'
    show(checkFoot, c < 0)
    setText(checkMini, c < 0 ? T.complete + (offers[0] ? '.  N: ' + offers[0].title : '') : (c + 1) + '.  ' + (steps[c].title ?? ''))
  }
  // A window of steps around the current one when the list is long, shrunk further until the card fits the screen
  // (the current step with its detail, reading and hint can be tall). Runs only when something changed.
  function setMore(a, b, n) {
    show(moreUp, a > 0); if (a > 0) setText(moreUp, T.earlier(a))
    show(moreDown, b < n); if (b < n) setText(moreDown, T.later(n - b))
  }
  function layoutWindow() {
    const n = stepEls.length, c = cur < 0 ? n : cur
    let a = 0, b = n
    if (n > WINDOW + 1) { a = Math.max(0, Math.min(c - 2, n - WINDOW)); b = a + WINDOW }
    for (let i = 0; i < n; i++) show(stepEls[i], i >= a && i < b)
    setMore(a, b, n)
    fitDirty = !check._on || collapsed
    if (fitDirty) return // measured when the card is next on screen
    for (let guard = n; guard > 0 && stepsBox.scrollHeight > stepsBox.clientHeight + 1; guard--) {
      if (b - 1 > Math.max(c, a)) show(stepEls[--b], false)
      else if (a < Math.min(c, b - 1)) show(stepEls[a++], false)
      else break
      setMore(a, b, n)
    }
  }
  function refreshWatch(state) {
    const step = cur >= 0 ? proc.steps[cur] : null
    let w = null
    if (step && typeof step.watch === 'function') { try { w = step.watch(state, sim?.controls) || null } catch { w = null } }
    if (!!w !== watchEl._on) fitDirty = true
    show(watchEl, !!w)
    if (w) setText(watchEl, String(w))
  }
  function setCollapsed(v) { collapsed = !!v; check.classList.toggle('collapsed', collapsed); fitDirty = true }

  // ---- status strip ------------------------------------------------------------------------------------------------
  const status = el('div', 'lh-status lh-panel'), statusRow = el('div', 'lh-status-row')
  function cell(label, unit) {
    const c = el('div', 'lh-cell'), l = el('div', 'lh-cell-l', label), v = el('div', 'lh-cell-v'), num = el('span', null, '0')
    const small = el('small', null, unit)
    v.append(num, small); c.append(l, v); statusRow.append(c)
    return { box: c, l, num, small, q: NaN }
  }
  const U = T.units
  const cSpeed = cell(T.speed, U.kmh), cPipe = cell(T.brakePipe, U.bar), cRes = cell(T.mainRes, U.bar), cCyl = cell(T.brakeCyl, U.bar)
  const cLine = cell(T.line, U.kV), cTe = cell(T.effort, U.kN)
  const cTrain = cell(T.train, U.m), cTrainCyl = cell(T.trainCyl, U.bar)
  cTrain.num.textContent = String(Math.round(LOCO.length + RAKE.length))
  cTrain.small.textContent = U.m + ' · ' + Math.round(LOCO.mass + RAKE.coaches * RAKE.coachMass / 1000) + ' ' + T.tonnes
  show(cTrain.box, false); show(cTrainCyl.box, false)
  const inhibit = el('div', 'lh-inhibit'), inhibitText = el('span')
  inhibit.append(el('b', null, T.inhibitLabel), inhibitText)
  status.append(statusRow, inhibit)
  const bottom = el('div', 'lh-bottom')
  bottom.append(guideLine.box, status)
  let statusPref = null, statusOn = false, lastMode = null, lastLimit = -1, lastTeNeg = null, lastInhibit
  function setNum(c, v, dec) {
    v = +v || 0
    const q = Math.round(dec ? v * 10 : v)
    if (q !== c.q) { c.q = q; c.num.textContent = dec ? (q / 10).toFixed(1) : String(q) }
  }
  function refreshStatus(s) {
    setNum(cSpeed, s.speedKmh, 0)
    const lim = Math.round(+s.speedLimit || 0)
    if (lim !== lastLimit) { lastLimit = lim; cSpeed.l.textContent = lim > 0 ? T.speed + ' · ' + T.limit + ' ' + lim : T.speed }
    setNum(cPipe, s.brakePipe, 1); setNum(cRes, s.mainRes, 1); setNum(cCyl, s.brakeCyl, 1)
    setNum(cLine, s.primaryVoltage ?? s.lineVoltage, 1)
    const te = +s.te || 0, neg = te < -0.5
    if (neg !== lastTeNeg) { lastTeNeg = neg; cTe.l.textContent = neg ? T.elBrake : T.effort }
    setNum(cTe, Math.abs(te), 0)
    const coupled = !!s.rake?.coupled
    show(cTrain.box, coupled); show(cTrainCyl.box, coupled)
    if (coupled) setNum(cTrainCyl, s.rake.brakeCyl, 1)
    const inh = s.tractionInhibit || null
    if (inh !== lastInhibit) {
      lastInhibit = inh
      show(inhibit, !!inh)
      if (inh) inhibitText.textContent = T.inhibit[inh] || humanise(inh)
    }
  }

  // ---- line map and next stop ---------------------------------------------------------------------------------------
  const map = createMiniMap({ text: T.map })
  import('../world/plan.js').then(m => { if (m?.PLAN) map.setPlan(m.PLAN) }).catch(() => {}) // lake, river, places: optional
  let mapMode = 'small' // 'small' | 'large' | 'off'
  const stopBox = el('div', 'lh-stop lh-panel'), stopEyebrow = el('span', 'lh-eyebrow', T.nextStop), stopName = el('span', 'lh-stop-name')
  const stopDist = el('span', 'lh-stop-dist'), stopLine = el('div', 'lh-stop-line'), stopBar = el('div', 'lh-stop-bar'), stopFill = el('i')
  {
    const row = el('div', 'lh-stop-row'), track = el('div', 'lh-stop-track')
    row.append(stopEyebrow, stopName, stopDist)
    track.append(stopFill)
    stopBar.append(track, el('b', null, T.stopBoard))
    stopBox.append(row, stopLine, stopBar)
  }
  let stopMode = '', stopQ = NaN, stopFillQ = -1, stopLineKey = 0
  const ownStation = { id: '', name: '', side: 1, distance: 0, atPlatform: false }
  const sideSign = v => (v === 'left' || v < 0 ? -1 : 1)
  /** The next station ahead: the sim's own answer, or (while it has none) worked out from the position. */
  function stationOf(state) {
    if (!state) return null
    if (state.station !== undefined) return state.station
    const pos = state.pos
    if (!pos) return null
    const sp = +state.speed || 0, dir = Math.abs(sp) > 0.05 ? Math.sign(sp) : (state.direction || 1)
    if (pos.edge !== 'main' && dir < 0) return null
    const front = (pos.edge === 'main' ? pos.s : JUNCTION_S - (SPUR_LENGTH - pos.s)) + dir * LOCO.length / 2
    let best = null, bd = Infinity
    for (const t of STATIONS) { const d = loopDistance(front, dir > 0 ? t.s1 - 5 : t.s0 + 5, dir); if (d < bd) { bd = d; best = t } }
    if (!best) return null
    ownStation.id = best.id; ownStation.name = best.name; ownStation.side = best.side * dir; ownStation.distance = bd
    ownStation.atPlatform = bd < 3
    return ownStation
  }
  function refreshStop(state, st) {
    // distance: metres from the train's front to the stop board, negative once the board is passed
    const d = +st.distance || 0, standing = (+state.speedKmh || 0) < 0.5, side = sideSign(st.side)
    const mode = st.atPlatform && standing ? 'platform' : d < 200 ? 'bar' : 'far'
    if (mode !== stopMode) {
      stopMode = mode; stopQ = NaN
      setText(stopEyebrow, mode === 'platform' ? T.atPlatform : T.nextStop)
      show(stopBar, mode === 'bar')
    }
    setText(stopName, st.name ?? '')
    {
      // 1.8 km, then 640 m in tens, then single metres, then decimetres in the last ten; "3 m past" beyond the board
      const q = d >= 1000 ? 1e6 + Math.round(d / 100) : d >= 200 ? 1e5 + Math.round(d / 10) : d >= 10 ? 1e4 + Math.round(d) : d > -0.05 ? Math.round(d * 10) : -Math.round(-d) - 1
      if (q !== stopQ) {
        stopQ = q
        stopDist.textContent = d >= 1000 ? (Math.round(d / 100) / 10).toFixed(1) + ' ' + U.km : d >= 200 ? Math.round(d / 10) * 10 + ' ' + U.m : d >= 10 ? Math.round(d) + ' ' + U.m
          : d > -0.05 ? (Math.round(Math.max(0, d) * 10) / 10).toFixed(1) + ' ' + U.m : T.past(Math.max(1, Math.round(-d)))
        stopDist.classList.toggle('past', d <= -0.05)
      }
    }
    if (mode === 'bar') {
      const f = Math.round(Math.max(0, Math.min(1, 1 - d / 200)) * 400)
      if (f !== stopFillQ) { stopFillQ = f; stopFill.style.width = (f / 4).toFixed(2) + '%' }
    }
    // the second line: the platform side, or what the doors are doing
    const doors = state.doors, open = doors ? Math.max(+doors.left || 0, +doors.right || 0) : 0
    const doorSide = doors && (+doors.left || 0) > (+doors.right || 0) ? -1 : doors && open > 0 ? 1 : side
    const kind = open >= 0.98 ? 'o' : open > 0.01 || (doors && doors.closed === false) ? 'm' : mode === 'platform' ? 'r' : 'p'
    const key = kind.charCodeAt(0) * 4 + (kind === 'o' || kind === 'm' ? doorSide : side)
    if (key !== stopLineKey) {
      stopLineKey = key
      stopLine.textContent = kind === 'o' ? T.doorsOpen(doorSide) : kind === 'm' ? T.doorsMoving(doorSide) : kind === 'r' ? T.doorsRelease(side) : T.platformSide(side)
      stopLine.classList.toggle('act', kind !== 'p')
    }
  }
  function setMap(mode) {
    mode = mode === 'large' || mode === 'off' ? mode : 'small'
    if (mode === mapMode) return
    mapMode = mode
    if (mode !== 'off') {
      map.setSize(mode)
      if (mode === 'large') root.insertBefore(map.dom, helpVeil); else right.prepend(map.dom)
    }
    act('map')
  }

  // ---- system-view menu --------------------------------------------------------------------------------------------
  const menu = el('nav', 'lh-menu lh-panel'), menuList = el('div', 'lh-menu-list')
  let menuOpen = false, activeSystem = null, hi = 0
  const sysEls = systems.map((s, i) => {
    const b = el('button', 'lh-sys'), k = el('kbd', null, String(i + 1))
    b.type = 'button'
    b.append(k, el('span', null, s.name ?? s.id), el('span', 'lh-sys-tag', T.shown))
    const d = s.desc ?? T.systemDesc[s.id]
    if (d) b.append(el('span', 'lh-sys-desc', d))
    b.addEventListener('click', () => { hi = i; selectSystem(i) })
    b.addEventListener('mouseenter', () => { hi = i; paintMenu() })
    menuList.append(b)
    return b
  })
  {
    const head = el('header', 'lh-menu-head'), foot = el('footer', 'lh-menu-foot')
    head.append(el('span', 'lh-eyebrow', T.systemsEyebrow), el('span', 'lh-menu-title', T.systemsTitle))
    for (const [k, what] of T.menuKeys) { const s = el('span'); keyCaps(s, k); s.append(' ' + what); foot.append(s) }
    menu.append(head, menuList, foot)
  }
  function paintMenu() {
    sysEls.forEach((b, i) => {
      const cls = 'lh-sys' + (i === hi ? ' hi' : '') + (systems[i].id === activeSystem ? ' act' : '')
      if (b.className !== cls) b.className = cls
    })
  }
  function selectSystem(i) {
    if (!systems[i]) return
    activeSystem = systems[i].id
    paintMenu()
    if (onSystemView) onSystemView(activeSystem)
  }
  function openMenu() {
    if (menuOpen || !systems.length) return
    menuOpen = true
    const a = systems.findIndex(s => s.id === activeSystem)
    if (a >= 0) hi = a
    paintMenu(); show(menu, true); act('menu:open')
  }
  function closeMenu() {
    if (!menuOpen) return
    menuOpen = false
    show(menu, false)
    if (activeSystem !== null) { activeSystem = null; if (onSystemView) onSystemView(null) }
    act('menu:close')
  }
  /** For the coordinator, when it enters or leaves a system view by its own means: keeps the menu in step, calls nothing back. */
  function setSystemView(id) {
    activeSystem = id ?? null
    if (activeSystem !== null && !menuOpen) { menuOpen = true; hi = Math.max(0, systems.findIndex(s => s.id === id)); show(menu, true) }
    if (activeSystem === null && menuOpen) { menuOpen = false; show(menu, false) }
    paintMenu()
  }

  // ---- toasts ------------------------------------------------------------------------------------------------------
  const toastBox = el('div', 'lh-toasts'), toasts = []
  function toast(text, level = 'info', code) {
    if (!text) return
    if (!TOAST_LIFE[level]) level = 'info'
    const same = toasts.find(t => t.text === text && t.level === level && !t.out)
    if (same) { same.age = Math.min(same.age, 0.3); return }
    while (toasts.length >= MAX_TOASTS) toasts.shift().el.remove()
    const e = el('div', 'lh-toast lh-panel in ' + level)
    e.append(el('div', 'lh-toast-l', T.level[level]), el('div', 'lh-toast-t', text))
    toastBox.append(e)
    toasts.push({ el: e, text, level, code, age: 0, life: TOAST_LIFE[level], out: false, shown: false })
  }
  function ageToasts(dt) {
    for (let i = toasts.length - 1; i >= 0; i--) {
      const t = toasts[i]
      t.age += dt
      if (!t.shown) { t.shown = true; t.el.offsetWidth; t.el.classList.remove('in') } // one frame late: lets the fade-in run
      if (!t.out && t.age > t.life - 0.5) { t.out = true; t.el.classList.add('out') }
      if (t.age > t.life) { t.el.remove(); toasts.splice(i, 1) }
    }
  }
  sim?.on?.('message', m => { if (m) toast(m.text ?? m.code, m.level, m.code) })

  // ---- key legend, help card, start screen -------------------------------------------------------------------------
  const legend = el('div', 'lh-legend lh-panel')
  for (const [k, what] of T.legend) { const s = el('span'); s.append(el('kbd', null, k), what); legend.append(s) }

  let keys = null, helpOpen = false, startOpen = false
  const drivingKeys = new Set(), JOINERS = new Set(['+', '/', 'or', ','])
  const WALK_KEYS = new Set(['W', 'A', 'S', 'D', 'E', 'F', 'CLICK', 'MOUSE', 'SPACE', 'SHIFT'])
  const isDrivingKey = key => { const k = String(key).toUpperCase(); return drivingKeys.size ? drivingKeys.has(k) : !WALK_KEYS.has(k) }
  const coachBox = el('div', 'lh-coach lh-panel')
  const helpVeil = el('div', 'lh-veil'), help = el('div', 'lh-help lh-panel')
  helpVeil.append(help)
  helpVeil.addEventListener('click', e => { if (e.target === helpVeil) setHelp(false) })
  const ownKeys = () => T.hudKeys.map(k => ({ ...k, group: T.hudGroup }))
  function buildHelp() {
    help.textContent = ''
    const head = el('header', 'lh-help-head')
    head.append(el('span', 'lh-eyebrow', T.controls), el('span', 'lh-help-title', T.helpTitle), el('span', 'lh-help-close', T.helpClose))
    help.append(head, keyList([...(keys || T.defaultKeys), ...ownKeys()], true))
  }
  function setHelp(on) {
    if (helpOpen === on) return
    helpOpen = on
    if (on) buildHelp()
    show(helpVeil, on); act(on ? 'help:open' : 'help:close')
  }
  function setKeys(list) {
    keys = Array.isArray(list) && list.length ? list.filter(k => k && k.key && k.what) : null
    drivingKeys.clear()
    for (const k of keys || []) if (k.driving || /driv|desk/i.test(k.group || '')) for (const tok of String(k.key).split(/\s+/)) if (!JOINERS.has(tok)) drivingKeys.add(tok.toUpperCase())
    if (helpOpen) buildHelp()
    if (startOpen) buildStartKeys()
  }

  const startVeil = el('div', 'lh-veil lh-start'), startCard = el('div', 'lh-start-card lh-panel'), startBtn = el('button', 'lh-start-btn', T.start)
  let startCb = null
  {
    const inner = el('div', 'lh-start-in'), specs = el('dl', 'lh-specs'), go = el('div', 'lh-start-go')
    for (const [k, v] of T.specs) { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); specs.append(d) }
    startBtn.type = 'button'
    go.append(startBtn, el('div', 'lh-start-hint', T.startHint))
    inner.append(el('div', 'lh-eyebrow', T.eyebrow), el('h1', null, T.title), el('p', 'lh-start-sub', T.subtitle), specs, startCard, go)
    startVeil.append(inner)
    startBtn.addEventListener('click', () => {
      if (!startOpen) return
      startOpen = false
      show(startVeil, false)
      const cb = startCb; startCb = null
      if (cb) cb()
    })
  }
  function buildStartKeys() {
    startCard.textContent = ''
    let list = T.defaultKeys
    if (keys) { const basic = keys.filter(k => k.basic); list = basic.length ? basic : keys.slice(0, 8) }
    startCard.append(el('div', 'lh-eyebrow', T.controls), keyList([...list, ...T.hudKeys.filter(k => k.key !== 'N')], false))
  }
  function showStart(onStart) {
    startCb = onStart || null
    startOpen = true
    buildStartKeys()
    show(startVeil, true)
    apply(lastState, lastView)
    startBtn.focus({ preventScroll: true })
  }

  // ---- the Esc menu ------------------------------------------------------------------------------------------------
  // onAction('resume') and onAction('restart'): the coordinator re-takes the pointer / starts afresh.
  let pauseOpen = false
  const pauseVeil = el('div', 'lh-veil lh-pause'), pauseCard = el('div', 'lh-panel lh-pause-card')
  const resumeBtn = el('button', 'lh-start-btn', T.resume), restartBtn = el('button', 'lh-pause-btn', T.restart)
  resumeBtn.type = restartBtn.type = 'button'
  pauseCard.append(el('div', 'lh-pause-title', T.pauseTitle), resumeBtn, restartBtn, el('div', 'lh-start-hint', T.restartHint))
  pauseVeil.append(pauseCard)
  function setPause(on) {
    if (pauseOpen === on) return
    pauseOpen = on; show(pauseVeil, on)
    if (on) resumeBtn.focus({ preventScroll: true }); else document.activeElement?.blur?.()
  }
  resumeBtn.addEventListener('click', () => { setPause(false); act('resume') })
  restartBtn.addEventListener('click', () => { restartBtn.disabled = true; act('restart') })

  // ---- keys --------------------------------------------------------------------------------------------------------
  function onKey(e) {
    if (startOpen || e.ctrlKey || e.metaKey || e.altKey) return
    const tag = e.target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    const take = () => { e.preventDefault(); e.stopImmediatePropagation() }
    if (pauseOpen) {                                          // the keys are the menu's: nothing drives the train meanwhile
      if (e.key === 'Escape') { take(); if (!e.repeat) { setPause(false); act('resume') } } else e.stopImmediatePropagation()
      return
    }
    if (e.key === 'F1' || e.key === '?') { e.preventDefault(); if (!e.repeat) setHelp(!helpOpen); return }
    if (helpOpen) { if (e.key === 'Escape') { take(); setHelp(false) } return }
    if (e.key === 'Tab' || e.code === 'KeyV') { e.preventDefault(); if (!e.repeat) { if (menuOpen) closeMenu(); else openMenu() } return }
    if (menuOpen) {
      if (e.key === 'Escape') { take(); closeMenu(); return }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { take(); hi = (hi + (e.key === 'ArrowDown' ? 1 : systems.length - 1)) % systems.length; paintMenu(); return }
      if (e.key === 'Enter') { take(); if (!e.repeat) selectSystem(hi); return }
      if (e.code.startsWith('Digit')) { const i = +e.code.slice(5) - 1; if (systems[i]) { take(); hi = i; if (!e.repeat) selectSystem(i); return } }
    }
    if (e.repeat) return
    if (e.code === 'KeyH') setCollapsed(!collapsed)
    else if (e.code === 'KeyI') statusPref = !statusOn
    else if (e.code === 'KeyJ') setHints(!hintsOn)
    else if (e.code === 'KeyO') setMap(mapMode === 'small' ? 'large' : mapMode === 'large' ? 'off' : 'small')
    else if (e.code === 'KeyN') nextChecklist(e.shiftKey)
  }
  const onResize = () => { fitDirty = true; map.resize() }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', onResize)

  // ---- assembly and the per-frame update ---------------------------------------------------------------------------
  const right = el('div', 'lh-right')
  right.append(map.dom, stopBox, coachBox, menu)
  root.append(cross, targetBox, promptBox, check, bottom, legend, right, toastBox, helpVeil, pauseVeil, startVeil)
  for (const e of [targetBox, promptBox, check, status, legend, menu, helpVeil, pauseVeil, startVeil, map.dom, stopBox, coachBox, stopBar, moreUp, moreDown, checkFoot, inhibit, watchEl, guideIn.box, guideLine.box]) show(e, false)
  if (procs.list.length) setChecklist((procs.list.find(p => p.name === 'startup') || procs.list[0]).name)
  built = true

  let lastState = null, lastView = null, crossOn = false, station = null
  const NO_VIEW = { mode: 'walk', target: null, prompt: null, guide: null, inside: null, coachLabel: null }

  function apply(state, view) {
    const mode = view?.mode || 'walk', target = view?.target || null, prompt = view?.prompt || null
    const play = !startOpen, clear = play && !helpOpen
    const aim = clear && mode !== 'xray' && mapMode !== 'large'
    show(cross, aim)
    const aimed = aim && !!target
    if (aimed !== crossOn) { crossOn = aimed; cross.classList.toggle('on', aimed) }
    show(targetBox, aim && !!target && !!target.label)
    if (target) { setText(targetLabel, target.label ?? ''); setText(targetHint, target.hint ?? ''); show(targetHint, !!target.hint) }
    show(promptBox, clear && !!prompt)
    setPrompt(prompt)
    show(check, play && !!proc && mapMode !== 'large') // the large map takes the middle of the screen
    const inCoach = view?.inside === 'coach'
    let g = clear && hintsOn && view?.guide && view.guide.text ? view.guide : null
    if (g && inCoach && g.key && isDrivingKey(g.key)) g = null // a desk key is no use to someone in the coaches
    const inCard = !!g && !!proc && !collapsed && cur >= 0
    if (inCard !== guideIn.box._on) fitDirty = true
    show(guideIn.box, inCard)
    show(guideLine.box, !!g && !inCard)
    if (g) paintGuide(inCard ? guideIn : guideLine, g)
    show(legend, play)
    show(map.dom, clear && mapMode !== 'off')
    station = clear ? stationOf(state) : null
    show(stopBox, !!station)
    const coach = clear && inCoach && view.coachLabel ? view.coachLabel : null
    show(coachBox, !!coach)
    if (coach) setText(coachBox, coach)
    show(toastBox, play)
    if (mode !== lastMode) { lastMode = mode; statusPref = null }
    const moving = state ? (+state.speedKmh || 0) > 0.5 : false
    statusOn = play && !!state && (statusPref !== null ? statusPref : mode === 'xray' || (mode === 'walk' && moving && view?.inside !== 'coach'))
    show(status, statusOn)
    if (statusOn) refreshStatus(state)
  }

  function update(state, dt = 0, view = NO_VIEW) {
    lastState = state; lastView = view
    apply(state, view)
    if (proc && state && !startOpen) {
      checkTimer -= dt
      if (checkTimer <= 0 || cur === -2) { checkTimer = 0.12; refreshChecklist(state) }
      watchTimer -= dt
      if (watchTimer <= 0) { watchTimer = 0.2; refreshWatch(state) }
      if (fitDirty && check._on && !collapsed && cur !== -2) layoutWindow()
    }
    if (station) refreshStop(state, station)
    if (map.dom._on) map.update(state, dt, station ? station.id : null)
    if (toasts.length) ageToasts(dt)
  }

  return {
    dom: root,
    update,
    showStart,
    showPause: () => setPause(true),              // the Esc menu
    setChecklist,
    setKeys,
    // extras
    toast,                                        // toast(text, level = 'info'): the coordinator's own notices
    setSystemView,                                // keep the menu in step when the view is changed from outside
    setCollapsed,
    setProcedure(name) { if (proc && proc.name !== name && procs.list.some(p => p.name === name)) chooseChecklist(name) },   // (coordinator) checklists follow one another
    get procedure() { return proc ? proc.name : null },   // the checklist the card is on; onAction('procedure') on change
    get mapSize() { return mapMode },             // 'small' | 'large' | 'off'; onAction('map') on change
    setMap,                                       // setMap('small' | 'large' | 'off')
    get hintsOn() { return hintsOn },             // the coordinator hides its in-world markers when false
    setHints,                                     // setHints(bool); onAction('hints') fires on every change
    isModal: () => startOpen || helpOpen || menuOpen || pauseOpen,   // true while the HUD wants the keyboard / pointer
    getChecklist: () => proc?.name ?? null,
    getCurrentStep: () => (proc && cur >= 0 ? proc.steps[cur] : null),   // e.g. to highlight step.control in 3D
    dispose() { window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize); root.remove() },
  }
}
