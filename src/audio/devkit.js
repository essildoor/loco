// Dev-only helpers for dev/audio.html: a tiny fake locomotive (state shaped as the contract says, with an emitter),
// scripted sequences, offline rendering and spectrum measurement. Not used by the game.
import { createAudio } from './audio.js'
import { advance, JUNCTION_S, TUNNEL_S0 } from '../sim/track.js'

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)

export function createFakeSim() {
  const handlers = {}
  const emit = (type, p = {}) => { for (const fn of handlers[type] || []) fn(p) }
  const state = {
    t: 0, batteryOn: false, busVoltage: 0, batteryCharge: 0.9, displaysUp: 0, activeCab: 0, reverser: 0, direction: 0,
    panto: [{ cmd: 0, h: 0, contact: false }, { cmd: 0, h: 0, contact: false }], pantoAir: 0, auxCompressorOn: false,
    lineVoltage: 15, primaryVoltage: 0, mcbClosed: false, mcbTrip: null, transformerOn: false, auxConverterOn: false, batteryCharging: false,
    compressorOn: false, mainRes: 6.5, brakePipe: 0, brakeCyl: 0, parkingBrakeApplied: true,
    tractionReady: false, tractionInhibit: null, te: 0, teMax: 300, power: 0, lineCurrent: 0, brakeForce: 0,
    speed: 0, speedKmh: 0, accel: 0, odometer: 0, pos: { edge: 'spur', s: 120 }, points: 'spur', pointsLocked: false, speedLimit: 25,
    wheelAngle: 0, wheelSlip: 0, sanding: false, temps: { transformerOil: 20, converter: 20, motors: 20 }, fans: { cooling: 0, motorBlowers: 0 },
    sifa: { isolated: false, timer: 0, stage: 0 }, emergency: false, emergencyReason: null, lights: { head: 0, cab: 0, desk: 0 }, wiper: 0,
    horn: { high: false, low: false }, messages: [],
    rake: { coupled: false, pos: { edge: 'spur', s: 100 }, speed: 0, brakeCyl: 0, brakePipe: 0 }, doors: { left: 0, right: 0, closed: true }, buffered: false, station: null, passengerAlarm: false,
  }
  const controls = { battery: 0, deskKey: 0, reverser: 0, panto: 0, mcb: 0, throttle: 0, trainBrake: 1, locoBrake: 0, parkingBrake: 1, headlights: 0, wiper: 0, emergencyStop: 0, sifaIsolate: 0, afbSpeed: 0 }
  let bootAt = 0, mcbT = 0
  const s = state, c = controls
  const sim = {
    state, controls,
    on(type, fn) { (handlers[type] ||= []).push(fn) },
    emit,
    set(id, value, cab = 1) {
      const old = c[id]; c[id] = value
      emit('control', { id, value, cab })
      if (id === 'trainBrake' && value !== old) emit(value > old ? 'brakeApply' : 'brakeRelease', { kind: 'train' })
      if (id === 'locoBrake' && value !== old) emit(value > old ? 'brakeApply' : 'brakeRelease', { kind: 'loco' })
      if (id === 'parkingBrake' && value !== old) { s.parkingBrakeApplied = !!value; emit('parkingBrake', { applied: !!value }) }
      if (id === 'emergencyStop' && value) { s.emergency = true; emit('emergency', { reason: 'button' }) }
      if (id === 'emergencyStop' && !value) s.emergency = false
      if (id === 'wiper') s.wiper = value
      return { ok: true }
    },
    press(id, cab = 1) { emit('control', { id, value: 1, cab }); if (id === 'hornHigh') s.horn.high = true; if (id === 'hornLow') s.horn.low = true; if (id === 'sander') s.sanding = true },
    release(id) { if (id === 'hornHigh') s.horn.high = false; if (id === 'hornLow') s.horn.low = false; if (id === 'sander') s.sanding = false },
    setPoints(to) { s.points = to; emit('points', { to }); return { ok: true } },
    message(level, text) { const m = { t: s.t, level, code: 'DEV', text }; s.messages.unshift(m); s.messages.length = Math.min(8, s.messages.length); emit('message', m) },
    /** Jump to a state: 'cold' | 'ready' (everything up, brakes released, standing on the main line east of the points). */
    preset(name) {
      if (name === 'ready') {
        Object.assign(c, { battery: 1, deskKey: 1, reverser: 1, panto: 1, mcb: 1, throttle: 0, trainBrake: 0, locoBrake: 0, parkingBrake: 0, emergencyStop: 0 })
        Object.assign(s, { batteryOn: true, activeCab: 1, reverser: 1, direction: 1, pantoAir: 7, auxCompressorOn: false, primaryVoltage: 15, mcbClosed: true, transformerOn: true, auxConverterOn: true,
          compressorOn: false, mainRes: 9.6, brakePipe: 5, brakeCyl: 0, parkingBrakeApplied: false, te: 0, speed: 0, speedKmh: 0, emergency: false, pos: { edge: 'main', s: JUNCTION_S + 20 } })
        s.panto[1] = { cmd: 1, h: 1, contact: true }; s.fans.cooling = 0.3; s.fans.motorBlowers = 0.35; mcbT = -10
      } else {
        Object.assign(c, { battery: 0, deskKey: 0, reverser: 0, panto: 0, mcb: 0, throttle: 0, trainBrake: 1, locoBrake: 0, parkingBrake: 1, emergencyStop: 0 })
        Object.assign(s, { batteryOn: false, activeCab: 0, reverser: 0, direction: 0, pantoAir: 0, auxCompressorOn: false, primaryVoltage: 0, mcbClosed: false, transformerOn: false, auxConverterOn: false,
          compressorOn: false, mainRes: 6.5, brakePipe: 0, brakeCyl: 0, parkingBrakeApplied: true, te: 0, speed: 0, speedKmh: 0, emergency: false, pos: { edge: 'spur', s: 120 } })
        s.panto[0] = { cmd: 0, h: 0, contact: false }; s.panto[1] = { cmd: 0, h: 0, contact: false }; s.fans.cooling = 0; s.fans.motorBlowers = 0
      }
    },
    step(dt) {
      s.t += dt
      if (!!c.battery !== s.batteryOn) { s.batteryOn = !!c.battery; emit('relay', { what: 'battery', on: s.batteryOn }); bootAt = s.batteryOn ? s.t + 1.2 : 0 }
      if (bootAt && s.t >= bootAt) { bootAt = 0; emit('displayBoot') }
      const cab = s.batteryOn && c.deskKey ? 1 : 0
      if (cab !== s.activeCab) { s.activeCab = cab; emit('relay', { what: 'desk' }) }
      s.reverser = c.reverser; s.direction = c.reverser
      // pantograph 2 on auxiliary air
      const p = s.panto[1], want = s.batteryOn && c.panto ? 1 : 0
      if (want !== p.cmd) { p.cmd = want; emit('relay', { what: 'pantoValve', on: !!want }); emit(want ? 'pantoUp' : 'pantoDown', { index: 1 }) }
      const auxOn = !!want && !s.auxConverterOn && s.pantoAir < (s.auxCompressorOn ? 7 : 5)
      if (auxOn !== s.auxCompressorOn) { s.auxCompressorOn = auxOn; emit('auxCompressor', { on: auxOn }); emit('relay', { what: 'auxCompressor', on: auxOn }) }
      if (auxOn) s.pantoAir += 0.9 * dt
      if (s.auxConverterOn) s.pantoAir = Math.max(s.pantoAir, Math.min(7, s.mainRes))
      if (p.cmd && s.pantoAir > 4.5) { if (p.h < 1) { p.h = Math.min(1, p.h + dt / 6); if (p.h === 1) { p.contact = true; emit('pantoContact', { index: 1 }) } } }
      else if (!p.cmd) { p.h = Math.max(0, p.h - dt / 3.5); p.contact = false }
      s.primaryVoltage = p.contact ? s.lineVoltage : 0
      // main circuit breaker, transformer, auxiliaries
      const wantM = !!(c.mcb && p.contact && s.batteryOn && !c.emergencyStop)
      if (wantM !== s.mcbClosed) { s.mcbClosed = wantM; mcbT = s.t; emit(wantM ? 'mcbClose' : 'mcbOpen', { reason: 'driver' }); emit('relay', { what: 'mcb', on: wantM }) }
      s.transformerOn = s.mcbClosed; s.auxConverterOn = s.mcbClosed && s.t - mcbT > 1.2
      const load = clamp(Math.abs(s.te) / 300, 0, 1)
      s.fans.cooling += ((s.auxConverterOn ? 0.3 + 0.7 * load : 0) - s.fans.cooling) * Math.min(1, dt / 2.5)
      s.fans.motorBlowers += ((s.auxConverterOn ? 0.35 + 0.65 * load : 0) - s.fans.motorBlowers) * Math.min(1, dt / 2)
      const compOn = s.auxConverterOn && (s.compressorOn ? s.mainRes < 10 : s.mainRes < 8.5)
      if (compOn !== s.compressorOn) { s.compressorOn = compOn; emit('compressor', { on: compOn }); emit('relay', { what: 'compressor', on: compOn }) }
      if (compOn) s.mainRes += 0.12 * dt
      // air brake
      const emerg = s.emergency || c.trainBrake > 1.1
      const bpT = emerg ? 0 : s.activeCab ? Math.min(s.mainRes, 5 - 1.5 * c.trainBrake) : s.brakePipe
      const d = clamp(bpT - s.brakePipe, -(emerg ? 3.5 : 0.35) * dt, 0.6 * dt)
      s.brakePipe += d; if (d > 0) s.mainRes -= d * 0.08
      const bcT = Math.max(c.locoBrake * 3.8, s.brakePipe > 0.2 || emerg ? clamp((5 - s.brakePipe) / 1.5, 0, 1) * 3.8 : 0)
      s.brakeCyl += clamp(bcT - s.brakeCyl, -0.9 * dt, 1.3 * dt)
      // traction and motion
      s.tractionReady = !!(s.auxConverterOn && c.reverser && s.activeCab)
      const va = Math.abs(s.speed), dem = s.tractionReady && !emerg ? c.throttle : 0
      const teT = dem >= 0 ? dem * Math.min(300, 6400 / Math.max(va, 0.1)) : va > 0.6 ? dem * Math.min(240, 6400 / va) : 0
      s.te += clamp(teT - s.te, -120 * dt, 90 * dt); s.teMax = Math.min(300, 6400 / Math.max(va, 0.1))
      const vk = va * 3.6, fr = s.brakeCyl / 3.8 * 130 + (s.parkingBrakeApplied ? 60 : 0), res = 1.2 + 0.012 * vk + 0.00035 * vk * vk
      const dir = c.reverser || Math.sign(s.speed) || 1
      let F = s.te * dir
      if (va < 0.03 && Math.abs(F) <= fr + res) { s.speed = 0; s.accel = 0 } else {
        F -= (va > 0.03 ? Math.sign(s.speed) : Math.sign(F)) * (fr + res)
        const v1 = s.speed + (F / 87) * dt
        s.accel = F / 87; s.speed = s.speed !== 0 && Math.sign(v1) !== Math.sign(s.speed) && Math.abs(s.te) < fr + res ? 0 : v1
      }
      s.speedKmh = Math.abs(s.speed) * 3.6; s.power = s.te * va; s.brakeForce = fr
      const rk = s.rake // a coupled rake trails the loco (its east buffer face at the loco's west buffer face)
      if (rk.coupled) { rk.speed = s.speed; rk.pos.edge = s.pos.edge; rk.pos.s = s.pos.s - 9.49; rk.brakePipe += clamp(s.brakePipe - rk.brakePipe, -0.5 * dt, 0.25 * dt); rk.brakeCyl += clamp(clamp((5 - rk.brakePipe) / 1.5, 0, 1) * 3.8 * (rk.brakePipe > 0.2 || emerg ? 1 : 0) - rk.brakeCyl, -0.6 * dt, 0.9 * dt) }
      if (s.speed) { const n = advance(s.pos, s.speed * dt, s.points); s.pos.edge = n.edge; s.pos.s = n.s; if (n.hit) { emit('buffer', { speed: s.speed }); s.speed = 0 } s.odometer += va * dt; s.wheelAngle += s.speed * dt / 0.625 }
    },
  }
  return sim
}

// Scripted sequences: steps of { wait: seconds since the previous step | until: state => bool, do: sim => void }.
export const SCRIPTS = {
  startup: [
    { wait: 0.5, do: m => m.set('battery', 1) },
    { wait: 2.8, do: m => m.set('deskKey', 1) },
    { wait: 1.5, do: m => m.set('reverser', 1) },
    { wait: 1.5, do: m => m.set('panto', 1) },
    { until: s => s.panto[1].contact, do: () => {} },
    { wait: 1.5, do: m => m.set('mcb', 1) },
    { wait: 5, do: m => m.set('parkingBrake', 0) },
    { wait: 3, do: m => m.set('trainBrake', 0) },
    { until: s => s.brakePipe > 4.95, do: m => m.set('headlights', 1) },
    { wait: 1, do: m => m.press('hornHigh') }, { wait: 0.9, do: m => m.release('hornHigh') },
    { wait: 0.25, do: m => m.press('hornLow') }, { wait: 1.1, do: m => m.release('hornLow') },
    { wait: 2.5, do: () => {} },
  ],
  run: [
    { wait: 1, do: m => m.set('throttle', 1) },
    { until: s => s.speedKmh >= 120, do: m => m.set('throttle', 0) },
    { wait: 4, do: m => m.set('throttle', -1) },
    { until: s => s.speedKmh <= 45, do: m => { m.set('throttle', 0); m.set('trainBrake', 0.7) } },
    { until: s => s.speedKmh <= 0.05, do: () => {} },
    { wait: 2, do: m => { m.set('locoBrake', 1); m.set('trainBrake', 0) } },
    { wait: 4, do: () => {} },
  ],
}
/** A player for a script: call tick(dt) after each sim.step; returns true when finished. */
export function scriptPlayer(sim, steps) {
  let i = 0, t = 0
  return dt => {
    t += dt
    while (i < steps.length) {
      const st = steps[i]
      if (st.wait !== undefined ? t < st.wait : !st.until(sim.state)) break
      st.do(sim); i++; t = 0
    }
    return i >= steps.length
  }
}

// ------------------------------------------------------------------------------------------------ offline rendering
/** Render `dur` seconds. setup(audio) returns step(t, dt), called 60 times per rendered second. */
export async function renderOffline(dur, setup, sr = 48000) {
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr)
  const audio = createAudio({ context: ctx })
  const step = await setup(audio), dt = 1 / 60
  let t = 0
  const next = () => { t += dt; if (t < dur - dt) ctx.suspend(t).then(() => { step(t, dt); next(); ctx.resume() }) }
  step(0, dt); next()
  return ctx.startRendering()
}

function fft(re, im) { // in-place radix-2
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0
      for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t } }
  }
}
const db = x => (x > 1e-9 ? Math.round(200 * Math.log10(x)) / 10 : -180)

/** Measure a window [t0, t1] of a rendered buffer: RMS, peak, strongest spectral peaks, centroid. */
export function measure(buf, t0, t1, nPeaks = 6) {
  const sr = buf.sampleRate, a = Math.floor(t0 * sr), b = Math.min(buf.length, Math.floor(t1 * sr)), L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L
  let sum = 0, peak = 0, clipped = 0
  for (let i = a; i < b; i++) { const x = L[i], y = R[i]; sum += (x * x + y * y) / 2; const m = Math.max(Math.abs(x), Math.abs(y)); if (m > peak) peak = m; if (m >= 0.999) clipped++ }
  const rms = Math.sqrt(sum / Math.max(1, b - a))
  let n = 1; while (n * 2 <= b - a && n < 65536) n *= 2
  const re = new Float64Array(n), im = new Float64Array(n), start = a + Math.floor((b - a - n) / 2)
  for (let i = 0; i < n; i++) re[i] = (L[start + i] + R[start + i]) * 0.5 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)))
  fft(re, im)
  const mag = new Float64Array(n / 2); let cs = 0, ms = 0
  for (let i = 1; i < n / 2; i++) { mag[i] = Math.hypot(re[i], im[i]) * 4 / n; cs += mag[i] * mag[i] * i; ms += mag[i] * mag[i] }
  const cand = []
  for (let i = 3; i < n / 2 - 2; i++) if (mag[i] > mag[i - 1] && mag[i] >= mag[i + 1] && mag[i] > mag[i - 2] && mag[i] > mag[i + 2]) {
    const al = mag[i - 1], be = mag[i], ga = mag[i + 1], p = 0.5 * (al - ga) / (al - 2 * be + ga) // parabolic refinement
    cand.push([(i + p) * sr / n, be])
  }
  cand.sort((x, y) => y[1] - x[1])
  const peaks = []
  for (const cnd of cand) { if (peaks.length >= nPeaks) break; if (peaks.every(q => Math.abs(q[0] - cnd[0]) > Math.max(6, cnd[0] * 0.03))) peaks.push(cnd) }
  let hf = 0; for (let i = Math.floor(2500 * n / sr); i < n / 2; i++) hf += mag[i] * mag[i]
  return { rmsDb: db(rms), peakDb: db(peak), hfDb: db(Math.sqrt(hf * 0.5 / 1.5)), clipped, silent: rms < 3e-4, centroidHz: Math.round(cs / Math.max(ms, 1e-12) * sr / n),
    peaks: peaks.map(q => [Math.round(q[0] * 10) / 10, db(q[1])]) }
}

// ------------------------------------------------------------------------------------------------ the measurement set
const OUT5 = { inside: null, distance: 5, side: 1, speedOfListener: 0 }
const CAB = { inside: 'cab', distance: 8, side: 1, speedOfListener: 0 }
const ROOM = { inside: 'machineRoom', distance: 0, side: 1, speedOfListener: 0 }
const COACH = { inside: 'coach', distance: 70, side: -1, speedOfListener: 0, coachPos: 0, tunnel: 0, bridge: null }
/** A sim parked in a preset, with state overrides, not stepping: for one sound alone. */
function held(preset, over = {}, deep = {}) { const m = createFakeSim(); m.preset(preset); Object.assign(m.state, over); for (const k in deep) Object.assign(m.state[k], deep[k]); return m }
const quiet = { transformerOn: false, auxConverterOn: false, mcbClosed: false }
const noFans = { fans: { cooling: 0, motorBlowers: 0 } }

/** name, duration, window, perspective, make(audio) -> step(t, dt) */
export const TESTS = [
  ['transformer hum (outside 5 m)', 4, [1.5, 3.5], OUT5, () => held('ready', { auxConverterOn: false }, noFans), null],
  ['aux converter tone (machine room)', 3, [1, 2.8], ROOM, () => held('ready', { transformerOn: false }, noFans), null],
  ['cooling fans 100 % (machine room)', 4, [2, 3.8], ROOM, () => held('ready', quiet, { fans: { cooling: 1, motorBlowers: 0 } }), null],
  ['motor blowers 100 % (machine room)', 3, [1.5, 2.8], ROOM, () => held('ready', quiet, { fans: { cooling: 0, motorBlowers: 1 } }), null],
  ['main compressor (machine room)', 5, [2.5, 4.5], ROOM, () => held('ready', { ...quiet, compressorOn: true }, noFans), null],
  ['aux compressor (cab)', 3, [1.2, 2.8], CAB, () => held('cold', { batteryOn: true, auxCompressorOn: true }), null],
  ['traction 20 km/h, 300 kN (outside)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 20, speed: 5.56, te: 300 }, noFans), null, { bare: true }],
  ['traction 100 km/h, 150 kN (outside)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 100, speed: 27.8, te: 150 }, noFans), null, { bare: true }],
  ['electric brake 100 km/h, -150 kN (outside)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 100, speed: 27.8, te: -150 }, noFans), null, { bare: true }],
  ['rolling 120 km/h, coasting (outside 5 m)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 120, speed: 33.3 }, noFans), null],
  ['rolling 120 km/h, coasting (cab)', 3, [1.2, 2.8], CAB, () => held('ready', { ...quiet, speedKmh: 120, speed: 33.3 }, noFans), null],
  ['horn high (outside 5 m)', 2.5, [0.6, 1.9], OUT5, () => held('ready', quiet, { ...noFans, horn: { high: true, low: false } }), null],
  ['horn low (outside 5 m)', 2.5, [0.6, 1.9], OUT5, () => held('ready', quiet, { ...noFans, horn: { high: false, low: true } }), null],
  ['both horns (outside 5 m)', 2.5, [0.6, 1.9], OUT5, () => held('ready', quiet, { ...noFans, horn: { high: true, low: true } }), null],
  ['both horns (cab)', 2.5, [0.6, 1.9], CAB, () => held('ready', quiet, { ...noFans, horn: { high: true, low: true } }), null],
  ['both horns (outside 600 m)', 2.5, [0.6, 1.9], { ...OUT5, distance: 600 }, () => held('ready', quiet, { ...noFans, horn: { high: true, low: true } }), null],
  ['service brake application: pipe exhaust (cab)', 5, [1, 3], CAB, () => held('ready', quiet, noFans), (m, t) => { if (t > 0.5 && m.state.brakePipe > 3.5) { m.state.brakePipe -= 0.35 / 60; m.state.brakeCyl = Math.min(3.8, m.state.brakeCyl + 1.2 / 60) } }],
  ['brake release: pipe feed (cab)', 5, [1, 3], CAB, () => held('ready', { ...quiet, brakePipe: 3.5, brakeCyl: 3.8 }, noFans), (m, t) => { if (t > 0.5 && m.state.brakePipe < 5) { m.state.brakePipe += 0.5 / 60; m.state.brakeCyl = Math.max(0, m.state.brakeCyl - 0.9 / 60) } }],
  ['emergency venting (cab)', 4, [0.55, 1.6], CAB, () => held('ready', quiet, noFans), (m, t, a) => { if (t > 0.5 && !m.state.emergency) { m.state.emergency = true; a.fire('emergency', { reason: 'test' }) } if (m.state.emergency) m.state.brakePipe = Math.max(0, m.state.brakePipe - 3.5 / 60) }],
  ['brake squeal 3 km/h, 2.5 bar (outside)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 3, speed: 0.83, brakeCyl: 2.5 }, noFans), null, { bare: true }],
  ['sander (outside)', 2.5, [1, 2.3], OUT5, () => held('ready', { ...quiet, sanding: true }, noFans), null, { bare: true }],
  ['Sifa warning tone (cab)', 2, [0.8, 1.8], CAB, () => held('ready', quiet, { ...noFans, sifa: { isolated: false, timer: 30, stage: 2 } }), null],
  ['fault buzzer (cab)', 1.5, [0.3, 1.1], CAB, () => held('ready', quiet, noFans), (m, t, a, once) => once(0.3, () => a.fire('message', { level: 'fault', code: 'X', text: 'x' }))],
  ['battery contactor clunk (cab)', 1.2, [0.3, 0.6], CAB, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('relay', { what: 'battery contactor' }))],
  ['relay click (machine room)', 1.2, [0.3, 0.45], ROOM, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('relay', { what: 'aux' }))],
  ['display boot chirp (cab)', 1.2, [0.3, 0.6], CAB, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('displayBoot'))],
  ['pantograph rising (outside 5 m)', 4, [1, 3], OUT5, () => held('cold', { batteryOn: true, pantoAir: 7 }), (m, t, a, once) => { once(0.3, () => a.fire('pantoUp', { index: 1 })); if (t > 0.3) m.state.panto[1].h = Math.min(1, m.state.panto[1].h + 1 / 360) }],
  ['pantograph touches the wire (outside 5 m)', 2, [0.3, 1.0], OUT5, () => held('cold', { batteryOn: true }), (m, t, a, once) => once(0.3, () => a.fire('pantoContact', { index: 1 }))],
  ['MCB closing + inrush (outside 5 m)', 2.5, [0.3, 1.0], OUT5, () => held('cold', { batteryOn: true }), (m, t, a, once) => once(0.3, () => { a.fire('mcbClose'); m.state.mcbClosed = m.state.transformerOn = true })],
  ['MCB closing (cab)', 2.5, [0.3, 1.0], CAB, () => held('cold', { batteryOn: true }), (m, t, a, once) => once(0.3, () => { a.fire('mcbClose'); m.state.mcbClosed = m.state.transformerOn = true })],
  ['compressor stops: dryer purge (outside 5 m)', 4, [1.3, 2.6], OUT5, () => held('ready', { ...quiet, compressorOn: true }, noFans), (m, t) => { if (t > 0.4) m.state.compressorOn = false }],
  ['rail joints over the points, 40 km/h (outside)', 5, [0.2, 4.5], OUT5, () => held('ready', { ...quiet, speedKmh: 40, speed: -11.1, pos: { edge: 'main', s: JUNCTION_S + 60 } }, noFans), (m, t) => { m.state.pos.s -= 11.1 / 60 }, { bare: true }],
  ['buffer stop hit at 1 m/s (outside)', 2, [0.3, 1.2], OUT5, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('buffer', { speed: 1 }))],
  ['player: footsteps on gravel (outside)', 1.6, [0.25, 1.4], OUT5, () => held('cold'), (m, t, a, once) => { once(0.3, () => a.fire('step', { surface: 'gravel' })); once(0.8, () => a.fire('step', { surface: 'gravel' })) }],
  ['player: cab door shuts (cab)', 1.2, [0.3, 0.7], CAB, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('door', { open: false }))],
  ['wheel slip 30 km/h, 300 kN, slip 0.6 (outside)', 3, [1.2, 2.8], OUT5, () => held('ready', { ...quiet, speedKmh: 30, speed: 8.3, te: 300, wheelSlip: 0.6 }, noFans), null],
  ['80 km/h 100 kN, open line (outside 5 m)', 5, [2.5, 4.5], { ...OUT5, tunnel: 0, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, in the tunnel (outside 5 m)', 5, [2.5, 4.5], { ...OUT5, tunnel: 1, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, open line (cab)', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, in the tunnel (cab)', 5, [2.5, 4.5], { ...CAB, tunnel: 1, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, on the truss bridge (outside 5 m)', 5, [2.5, 4.5], { ...OUT5, tunnel: 0, bridge: 'truss' }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, on the truss bridge (cab)', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: 'truss' }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['80 km/h 100 kN, on the stone viaduct (outside 5 m)', 5, [2.5, 4.5], { ...OUT5, tunnel: 0, bridge: 'arch' }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['horn tail 0.3-1.3 s after it stops, open (outside 5 m)', 4, [1.8, 2.8], { ...OUT5, tunnel: 0, bridge: null }, () => held('ready', quiet, noFans), (m, t) => { m.state.horn.high = t > 0.3 && t < 1.5 }],
  ['horn tail 0.3-1.3 s after it stops, tunnel (outside 5 m)', 4, [1.8, 2.8], { ...OUT5, tunnel: 1, bridge: null }, () => held('ready', quiet, noFans), (m, t) => { m.state.horn.high = t > 0.3 && t < 1.5 }],
  ['tunnel portal whoomp at 100 km/h (cab)', 3, [1.0, 1.8], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { ...quiet, speedKmh: 100, speed: 27.8, pos: { edge: 'main', s: 1500 } }, noFans), (m, t, a, once, pp) => { pp.tunnel = clamp((t - 1) / 0.8, 0, 1) }],
  ['flange squeal, turning tunnel R 300, 40 km/h (outside 5 m, 12 s)', 12, [1, 11.5], { ...OUT5, tunnel: 1, bridge: null }, () => held('ready', { ...quiet, speedKmh: 40, speed: 11.1, pos: { edge: 'main', s: TUNNEL_S0 + 500 } }, noFans), null],
  ['level crossing bell (outside, at the crossing)', 4, [1, 3.9], { ...OUT5, distance: 300, tunnel: 0, bridge: null, crossing: 1 }, () => held('cold'), null],
  ['flange squeal reference: same, straight track', 12, [1, 11.5], { ...OUT5, tunnel: 1, bridge: null }, () => held('ready', { ...quiet, speedKmh: 40, speed: 11.1, pos: { edge: 'main', s: 1500 } }, noFans), null],
  ['train of six vehicles, 80 km/h 100 kN, open line (outside 5 m)', 5, [2.5, 4.5], { ...OUT5, tunnel: 0, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.2, brakeCyl: 0, brakePipe: 5 } }, noFans), null],
  ['train of six vehicles, 80 km/h 100 kN, open line (cab)', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { ...quiet, speedKmh: 80, speed: 22.2, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.2, brakeCyl: 0, brakePipe: 5 } }, noFans), null],
  ['buffering up at 0.3 m/s (outside)', 2, [0.3, 1.2], OUT5, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('buffer', { speed: 0.3 }))],
  ['hard shunt at 2 m/s (outside)', 2.5, [0.3, 1.5], OUT5, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('buffer', { speed: 2 }))],
  ['coupling: chain, shackle, screw, two hoses (outside)', 5.5, [0.3, 4.8], OUT5, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('couple', {}))],
  ['uncoupling: hoses vent, chain off (outside)', 4.5, [0.3, 3.8], OUT5, () => held('cold'), (m, t, a, once) => once(0.3, () => a.fire('uncouple', {}))],
  ['train brake wave along the rake (outside)', 5, [0.4, 3.5], OUT5, () => held('ready', { ...quiet, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }, noFans), (m, t, a, once) => { once(0.4, () => a.fire('brakeApply', { kind: 'train' })); if (t > 0.4) m.state.rake.brakeCyl = Math.min(3.8, m.state.rake.brakeCyl + 0.9 / 60) }],
  ['coach doors: chime, open, warning beeps, shut (outside)', 9, [0.3, 8.5], OUT5, () => held('ready', { ...quiet, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 3.8, brakePipe: 3.5 } }, noFans), (m, t, a, once) => { const d = m.state.doors; if (t > 0.3 && t < 4) d.right = Math.min(1, d.right + 1 / 150); once(4, () => a.fire('doorsClosing', {})); if (t > 6) d.right = Math.max(0, d.right - 1 / 120) }],
  ['coaches over the points at 40 km/h (outside)', 14, [0.5, 13.5], OUT5, () => held('ready', { ...quiet, speedKmh: 40, speed: -11.1, pos: { edge: 'main', s: JUNCTION_S + 60 }, rake: { coupled: 'west', pos: { edge: 'main', s: JUNCTION_S + 60 + 9.49 + 132 }, speed: -11.1, brakeCyl: 0, brakePipe: 5 } }, noFans), (m) => { m.state.pos.s -= 11.1 / 60; m.state.rake.pos.s -= 11.1 / 60 }],
  ['train 0 km/h: cab', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 0 km/h: coach, mid-saloon', 5, [2.5, 4.5], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: cab', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: coach, mid-saloon', 5, [2.5, 4.5], { ...COACH }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: coach, over a bogie', 5, [2.5, 4.5], { ...COACH, coachPos: 9.5 }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 160 km/h: cab', 5, [2.5, 4.5], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { speedKmh: 160, speed: 44.44, te: 60, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 44.44, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 160 km/h: coach, mid-saloon', 5, [2.5, 4.5], { ...COACH }, () => held('ready', { speedKmh: 160, speed: 44.44, te: 60, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 44.44, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 160 km/h: coach, over a bogie', 5, [2.5, 4.5], { ...COACH, coachPos: 9.5 }, () => held('ready', { speedKmh: 160, speed: 44.44, te: 60, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 44.44, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: coach in the tunnel', 5, [2.5, 4.5], { ...COACH, tunnel: 1 }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: coach on the truss bridge', 5, [2.5, 4.5], { ...COACH, bridge: 'truss' }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 100, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['train 80 km/h: first coach (loco 22 m away)', 5, [2.5, 4.5], { ...COACH, distance: 22 }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 300, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), null],
  ['standing at a platform: vestibule, doors open', 5, [2.5, 4.5], { ...COACH, coachPos: 12 }, () => { const m = held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }); m.state.doors.right = 1; m.state.doors.trackRight = 1; return m }, null],
  ['coach: next-stop chime at 900 m', 5, [0.9, 3], { ...COACH }, () => { const m = held('ready', { speedKmh: 80, speed: 22.22, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }); m.state.station = { id: 'hirschbach', name: 'Hirschbach', side: -1, distance: 1000, atPlatform: false }; return m }, (m, t) => { m.state.station.distance = 1000 - t * 150 }],
  ['coach: vacuum toilet flush', 4, [0.3, 3], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('toiletFlush', {}))],
  ['coach: tap running', 3, [1, 2.8], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('tap', { on: true }))],
  ['coach: hand dryer', 3, [1, 2.8], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('handDryer', { on: true }))],
  ['coach: saloon door, gangway door, toilet door + lock, seat, table', 6, [0.3, 5.6], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0.00, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0.00, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => { once(0.3, () => a.event('coachDoor', { open: true, kind: 'saloon' })); once(1.5, () => a.event('coachDoor', { open: true, kind: 'gangway' })); once(2.8, () => a.event('coachDoor', { open: false, kind: 'toilet' })); once(3.5, () => a.event('toiletLock', { locked: true })); once(4.2, () => a.event('seat', { sit: true })); once(5, () => a.event('tableFold', {})) }],
  ['coach: passenger alarm handle and vent', 3.5, [0.3, 2.5], { ...COACH }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => { m.state.passengerAlarm = 'pulled'; a.fire('passengerAlarm', { state: 'pulled' }) })],
  ['cab: passenger alarm buzzer', 3, [0.8, 2.8], { ...CAB, tunnel: 0, bridge: null }, () => held('ready', { speedKmh: 80, speed: 22.22, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 22.22, brakeCyl: 0, brakePipe: 5 } }), (m, t) => { m.state.passengerAlarm = t > 0.3 ? 'pulled' : false }],
  ['family: wine poured (coach)', 3.5, [0.3, 2.5], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('pour', {}))],
  ['family: glass set down (coach)', 2, [0.3, 1.0], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('glass', {}))],
  ['family: freezer lid (coach)', 3.5, [0.3, 2.5], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('freezer', {}))],
  ['family: cat purring (coach)', 6, [1.5, 5.5], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('purr', { on: true }))],
  ['family: purr 0.5 s after off (coach, hvac off)', 4, [2.5, 3.5], { ...COACH }, () => { const m = held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }); m.state.auxConverterOn = false; m.state.transformerOn = false; m.state.fans.cooling = 0; m.state.fans.motorBlowers = 0; return m }, (m, t, a, once) => { once(0.3, () => a.event('purr', { on: true })); once(2.0, () => a.event('purr', { on: false })) }],
  ['family: meow (coach)', 2, [0.3, 1.1], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('meow', {}))],
  ['family: thanks, boy, no voice: ta-da (coach)', 2, [0.3, 1.1], { ...COACH }, () => held('ready', { speedKmh: 0, speed: 0, te: 0, pos: { edge: 'main', s: 1500 }, rake: { coupled: 'east', pos: { edge: 'main', s: 1490 }, speed: 0, brakeCyl: 0, brakePipe: 5 } }), (m, t, a, once) => once(0.3, () => a.event('thanks', { who: 'boy' }))],
  ['ambience only (outside, 30 s)', 30, [2, 29], { ...OUT5, distance: 60 }, () => held('cold'), null],
  ['standing, all auxiliaries (outside 5 m)', 4, [2, 3.8], OUT5, () => held('ready', { compressorOn: true }), null],
  ['standing, all auxiliaries (cab)', 4, [2, 3.8], CAB, () => held('ready', { compressorOn: true }), null],
  ['standing, all auxiliaries (machine room)', 4, [2, 3.8], ROOM, () => held('ready', { compressorOn: true }), null],
  ['standing, all auxiliaries (outside 200 m)', 4, [2, 3.8], { ...OUT5, distance: 200 }, () => held('ready', { compressorOn: true }), null],
]

export async function runTest(test) {
  const [name, dur, win, persp, make, drive] = test
  const buf = await renderOffline(dur, audio => {
    const m = make(); audio.attach(m)
    const fired = new Set(), once = (at, fn) => { if (!fired.has(at) && tNow >= at) { fired.add(at); fn() } }
    let tNow = 0
    const pp = { ...persp }
    return (t, dt) => { tNow = t; if (drive) drive(m, t, audio, once, pp); audio.update(m.state, dt, pp) }
  })
  return { name, ...measure(buf, win[0], win[1]), buf }
}

/** Render a list of scripts with the fake sim stepping. Returns the buffer and the per-second level trace. */
export async function renderScripts(names, persp, maxDur = 150, preset = null) {
  let endT = maxDur
  const buf = await renderOffline(maxDur, audio => {
    const m = createFakeSim(); if (preset) m.preset(preset)
    audio.attach(m)
    const players = names.map(n => scriptPlayer(m, SCRIPTS[n])); let i = 0, done = false
    return (t, dt) => { if (!done) { m.step(dt); if (players[i](dt) && ++i >= players.length) { done = true; endT = t } } audio.update(m.state, dt, typeof persp === 'function' ? persp(m.state) : persp) }
  })
  return { buf, endT }
}

export async function runReport(log = () => {}) {
  const rows = []
  for (const tst of TESTS) { const r = await runTest(tst); delete r.buf; rows.push(r); log(r) }
  for (const [label, names, persp, preset] of [['SCRIPT start-up (cab)', ['startup'], CAB, null], ['SCRIPT run to 120 and stop (cab)', ['run'], CAB, 'ready'], ['SCRIPT run to 120 and stop (machine room)', ['run'], ROOM, 'ready']]) {
    const { buf, endT } = await renderScripts(names, persp, 110, preset)
    const r = { name: `${label}, ${endT.toFixed(0)} s`, ...measure(buf, 0, endT, 3) }
    // the loudest and the quietest second
    const sr = buf.sampleRate, L = buf.getChannelData(0); let lo = 0, hi = -200
    for (let sec = 0; sec + 1 <= endT; sec++) { let q = 0; for (let k = sec * sr; k < (sec + 1) * sr; k++) q += L[k] * L[k]; const d = db(Math.sqrt(q / sr)); if (d > hi) hi = d; if (d < lo) lo = d }
    r.loudestSecondDb = hi; r.quietestSecondDb = lo
    rows.push(r); log(r)
  }
  return rows
}
export function formatReport(rows) {
  return rows.map(r => `${r.name.padEnd(48)} rms ${String(r.rmsDb).padStart(6)} dB  peak ${String(r.peakDb).padStart(6)} dB  centroid ${String(r.centroidHz).padStart(5)} Hz  >2.5k ${String(r.hfDb).padStart(6)} dB  ${r.clipped ? 'CLIPPED ' + r.clipped : ''}${r.silent ? 'SILENT' : ''}  ${r.peaks.map(p => `${p[0]}Hz ${p[1]}`).join(', ')}${r.loudestSecondDb !== undefined ? `  [1 s windows: ${r.quietestSecondDb} .. ${r.loudestSecondDb} dB]` : ''}`).join('\n')
}

/** Encode a rendered buffer as a 16-bit WAV blob (to listen to or keep an offline render). */
export function toWav(buf, t1 = buf.duration) {
  const n = Math.min(buf.length, Math.floor(t1 * buf.sampleRate)), ch = buf.numberOfChannels, dv = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const w = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)) }
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true)
  dv.setUint32(24, buf.sampleRate, true); dv.setUint32(28, buf.sampleRate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * ch * 2, true)
  const d = []; for (let c = 0; c < ch; c++) d.push(buf.getChannelData(c))
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) dv.setInt16(o, Math.max(-1, Math.min(1, d[c][i])) * 32767, true)
  return new Blob([dv], { type: 'audio/wav' })
}

// ------------------------------------------------------------------------------------------------ the real sim
/**
 * The real LocoSim driven through its own procedures (start-up, depart), then a run and a stop. Resolves to
 * { sim, tick(dt) -> done, phase() } or null when src/sim is not there yet.
 */
export async function createRealDriver(topKmh = 100) {
  let LocoSim, proc
  try { ({ LocoSim } = await import('../sim/loco.js')); proc = await import('../sim/procedures.js') } catch (e) { return null }
  const sim = new LocoSim(), s = sim.state, names = ['startup', 'depart']
  let phase = 0, last = null, tp = 0, sifaT = 0, label = 'startup'
  const go = n => { phase = n; tp = 0 }
  return {
    sim, phase: () => label,
    tick(dt) {
      sim.step(dt); tp += dt
      if ((sifaT += dt) > 11 && s.activeCab) { sifaT = 0; sim.release('sifaPedal', 1); sim.press('sifaPedal', 1) }
      if (phase < names.length) {
        label = names[phase]
        const step = proc.currentStep(names[phase], s, sim.controls)
        if (!step || tp > 400) { go(phase + 1); last = null; return false }
        if (step !== last) { last = step; label = names[phase] + ': ' + step.id; if (step.control) { if (step.value !== undefined) sim.set(step.control, step.value, 1); else sim.set('throttle', 0.5, 1) } }
        return false
      }
      switch (phase) {
        case 2: label = 'run: full power'; sim.set('throttle', 1, 1); go(3); break
        case 3: if (s.speedKmh >= topKmh || tp > 70) { label = 'run: coasting'; sim.set('throttle', 0, 1); go(4) } break
        case 4: if (tp > 3) { label = 'run: electric brake'; sim.set('throttle', -1, 1); go(5) } break
        case 5: if (s.speedKmh <= 40 || tp > 60) { label = 'run: service brake'; sim.set('throttle', 0, 1); sim.set('trainBrake', 0.7, 1); go(6) } break
        case 6: if (s.speedKmh <= 0.05 || tp > 90) { label = 'run: standing'; go(7) } break
        case 7: if (tp > 2) { sim.set('locoBrake', 1, 1); sim.set('trainBrake', 0, 1); go(8) } break
        case 8: if (tp > 5) { label = 'done'; return true } break
      }
      return false
    },
  }
}
/** Offline render of the real sim's whole sequence (24 kHz to keep the buffer small). Returns a report row, or null. */
export async function measureReal(persp, maxDur = 330) {
  let endT = maxDur, counts = {}, has = true, topKmh = 0
  const buf = await renderOffline(maxDur, async audio => {
    const d = await createRealDriver()
    if (!d) { has = false; return () => {} }
    audio.attach(d.sim); d.sim.on('*', type => { counts[type] = (counts[type] || 0) + 1 })
    let done = false
    return (t, dt) => { if (!done && d.tick(dt)) { done = true; endT = t } if (d.sim.state.speedKmh > topKmh) topKmh = d.sim.state.speedKmh; audio.update(d.sim.state, dt, persp) }
  }, 24000)
  if (!has) return null
  const r = { name: `REAL LocoSim: procedures start-up, depart, run, stop (cab), ${endT.toFixed(0)} s, top ${topKmh.toFixed(0)} km/h`, ...measure(buf, 0, endT, 3), events: counts }
  const sr = buf.sampleRate, L = buf.getChannelData(0); let lo = 0, hi = -200
  for (let sec = 0; sec + 1 <= endT; sec++) { let q = 0; for (let k = sec * sr; k < (sec + 1) * sr; k++) q += L[k] * L[k]; const x = db(Math.sqrt(q / sr)); if (x > hi) hi = x; if (x < lo) lo = x }
  r.loudestSecondDb = hi; r.quietestSecondDb = lo
  return r
}

/** Draw a log-frequency spectrogram of buf[0..t1] on a canvas (30 Hz .. 12 kHz, -95 .. -25 dB). */
export function spectrogram(buf, canvas, t1 = buf.duration, title = '') {
  const W = canvas.width, Hh = canvas.height, g = canvas.getContext('2d'), sr = buf.sampleRate, n = 8192, L = buf.getChannelData(0)
  const img = g.createImageData(W, Hh), re = new Float64Array(n), im = new Float64Array(n), win = new Float64Array(n)
  for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))
  const f0 = 30, f1 = Math.min(12000, sr / 2 - 100), total = Math.floor(t1 * sr)
  for (let x = 0; x < W; x++) {
    const c = Math.floor((x + 0.5) / W * total), a = c - n / 2
    for (let i = 0; i < n; i++) { const k = a + i; re[i] = k >= 0 && k < L.length ? L[k] * win[i] : 0; im[i] = 0 }
    fft(re, im)
    for (let y = 0; y < Hh; y++) {
      const f = f0 * Math.pow(f1 / f0, 1 - y / (Hh - 1)), fb = f * n / sr, b0 = Math.floor(fb), fr = fb - b0
      const m0 = Math.hypot(re[b0], im[b0]), m1 = Math.hypot(re[b0 + 1], im[b0 + 1]), d = 20 * Math.log10((m0 * (1 - fr) + m1 * fr) * 4 / n + 1e-9)
      const v = Math.min(1, Math.max(0, (d + 95) / 70)), o = (y * W + x) * 4
      img.data[o] = 255 * Math.min(1, v * 2.2); img.data[o + 1] = 255 * Math.max(0, Math.min(1, v * 2 - 0.55)); img.data[o + 2] = 255 * (v < 0.4 ? v * 1.6 : Math.max(0, v * 3 - 2)); img.data[o + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  g.font = '12px ui-monospace, Menlo, monospace'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(255,255,255,.25)'
  for (const f of [50, 100, 200, 370, 500, 1000, 2000, 5000, 10000]) { if (f > f1) continue; const y = (1 - Math.log(f / f0) / Math.log(f1 / f0)) * (Hh - 1); g.fillText(f + ' Hz', 4, y - 2); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  for (let t = 0; t < t1; t += t1 > 60 ? 10 : 5) { const x = t / t1 * W; g.fillText(t + ' s', x + 3, Hh - 4); g.beginPath(); g.moveTo(x, Hh - 14); g.lineTo(x, Hh); g.stroke() }
  if (title) g.fillText(title, 70, 14)
}
