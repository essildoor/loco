// Loco audio: every sound synthesised with the Web Audio API (no samples). Owner: audio-ui.
//
//   const audio = createAudio()
//   startButton.onclick = () => audio.resume()          // user gesture: creates the context and the fixed graph
//   audio.attach(sim)                                    // subscribes to sim.on(...) events (may be called before resume)
//   audio.update(sim.state, dt, { inside: 'cab'|'machineRoom'|null, distance, side, speedOfListener,     // every frame
//                                 tunnel (0..1, how deep the listener is in a tunnel), bridge ('truss'|'arch'|null, the
//                                 bridge the loco is on), crossing (0..1, nearness to a sounding level crossing) })
//                                 // tunnel and bridge are optional: left out, they are taken from the loco's own position
//   audio.setVolume(0..1); audio.setMuted(bool)
//   audio.door(open); audio.step('gravel'|'metal'|'floor') // extras: the player's own noises (cab door, a footstep)
//   audio.event(type, data)                              // the coaches' own sounds (from rake.onEvent): coachDoor { open, kind },
//                                                        //   toiletLock { locked }, toiletFlush, tap { on }, handDryer { on }, seat { sit }, tableFold
//   audio.fire(type, payload)                            // the same call under its first name (dev page)
//   also the bar and the family (from people.onEvent): pour, glass, freezer, purr { on }, meow, thanks { who: 'mum'|'boy' }
// Inside a coach: update(..., { inside: 'coach', distance (to the loco), coachPos (z in the coach frame, -13.2 .. 13.2) }).
// Announcements (chime + German speechSynthesis voice, "?announce=0" = chime only) play only while the listener is in a coach.
//   createAudio({ context })                             // extra (dev page): build on an OfflineAudioContext to measure
//
// One fixed graph is built once; `update` only steers parameters (setTargetAtTime, no node creation, no allocation).
// One-shot events (clicks, clunks, bird calls) create a few short-lived nodes each.
//
// Buses by where the sound is made, so the listener's place can muffle each one differently:
//   cab   : desk controls, driver's brake valve, Sifa tone, buzzer      under : bogies, motors, gears, rolling, brake gear,
//   mach  : machine room (converters, fans, compressor, contactors)             transformer (under the floor), dryer purge
//   roof  : pantographs, main circuit breaker                           horn  : the air horns (with a hillside echo outdoors)
//   amb   : wind in the trees, birds                                    wind  : air flow past the listener at speed
//
// ASSUMPTION: gear ratio 109:26 (4.19), 4-pole motors: stator frequency 0.593 Hz per km/h, gear mesh 7.71 Hz per km/h.
// ASSUMPTION: inverter pulse patterns: asynchronous 550 Hz carrier below 22 Hz stator frequency, then synchronous
//             21 / 15 / 9 / 7 / 5 pulses per period (the stepped whine of an IGBT drive); the real Vectron figures are
//             not public, these are typical.
// ASSUMPTION: `relay` { what }: 'battery' and anything matching /contactor|traction|converter|line|main/ is a heavy
//             contactor clunk, the rest are small relay clicks; 'mcb', 'compressor', 'auxCompressor' are silent here
//             because their own events (mcbClose / mcbOpen, compressor, auxCompressor) carry the sound. `brakeApply` / `brakeRelease` { kind } matching
//             /loco|direct|indep/ is the direct brake. `inside: 'cab'` means the cab at the nearer end (`side`).
// ASSUMPTION: the rake (state.rake, RAKE in track.js): coach bogie wheelbase 2.5 m; `couple` / `uncouple` happen at the
//             buffer beam (heard close when the listener is outside, muffled from inside); `buffer` { speed } is any
//             buffering up (stop block or rake), above 1.2 m/s it is a hard shunt and the couplings run in down the train.
// ASSUMPTION: coach air conditioning runs when the rake is coupled and the locomotive's auxiliary converter is on (train
//             supply); `passengerAlarm` { state }: any truthy state except 'braking' is "handle just pulled"; the cab
//             buzzer sounds while state.passengerAlarm is truthy and not 'braking'. Without `coachPos` the listener
//             is taken to sit between the bogie and the middle of the coach.
// ASSUMPTION: level crossing warning = the older German electric bell (Laeutewerk, about two strokes a second); modern
//             German crossings with light signals are mostly silent. Truss bridge floor beams every 5.2 m.
// ASSUMPTION: the points are thrown by the hand lever next to the listener (the `points` event has no position);
//             with { forced: true } (run through by the loco) the clank comes from under the loco.

import { JUNCTION_S, SPUR_LENGTH, POINTS_ZONE, TURNOUT, trackPose, tunnelDepth, bridgeAt, RAKE } from '../sim/track.js'

const EVENTS = ['passengerAlarm', 'couple', 'uncouple', 'doorsClosing', 'relay', 'displayBoot', 'auxCompressor', 'pantoUp', 'pantoDown', 'pantoContact', 'mcbClose', 'mcbOpen',
  'compressor', 'brakeApply', 'brakeRelease', 'parkingBrake', 'sifa', 'emergency', 'points', 'buffer', 'message', 'control']
const NOP = Object.freeze({})
const DEFAULT_PERSP = Object.freeze({ inside: null, distance: 8, side: 1, speedOfListener: 0 })

// Rail joints exist only in the turnout (the line is welded): [main s, weight]. Insulated joints at both ends of the
// points zone, the crossing (frog) and the stock-rail joint at the blade tips.
const JOINTS = [[POINTS_ZONE[0] + 2, 0.7], [TURNOUT.toeS - 26, 1.0], [TURNOUT.toeS + 1, 0.6], [POINTS_ZONE[1] - 2, 0.7]]
const AXLES = [-6.45, -3.45, 3.45, 6.45]
// Wheelsets of the rake, metres from its east buffer face (state.rake.pos), towards decreasing s.
const RAKE_AXLES = (() => { const out = [], L = RAKE?.coachLength ?? 26.4, bc = (RAKE?.bogieCentres ?? 19) / 2, n = RAKE?.coaches ?? 5
  for (let i = 0; i < n; i++) for (const b of [-bc, bc]) for (const w of [-1.25, 1.25]) out.push(-(i + 0.5) * L + b + w)
  return out })()
// Inverter pulse patterns: n = pulses per stator period (0 = asynchronous carrier), used up to stator frequency `max`.
const PATTERNS = [{ n: 0, max: 22 }, { n: 21, max: 28.6 }, { n: 15, max: 40 }, { n: 9, max: 66 }, { n: 7, max: 85 }, { n: 5, max: 1e9 }]
const ASYNC_CARRIER = 550, HZ_PER_KMH = 0.593, MESH_PER_KMH = 7.71
const HORN_HIGH = 370, HORN_LOW = 311

export function createAudio(opts = {}) {
  let ctx = opts.context || null
  const offline = !!opts.context
  let eng = null, volume = 1, muted = false, hidden = false
  function out() { if (eng) eng.setOut(muted || hidden ? 0 : volume) }
  function ensure() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC({ latencyHint: 'interactive' }) }
    if (!eng) { eng = buildEngine(ctx, { speech: !offline && typeof window !== 'undefined' && 'speechSynthesis' in window && !/[?&]announce=0/.test(window.location?.search || '') }); out() }
  }
  if (offline) ensure()
  else if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { hidden = document.hidden; out() })
  const live = () => eng !== null && (offline || ctx.state === 'running')
  return {
    /** Call from a user gesture (the Start button). Builds the graph on first call. */
    resume() { ensure(); return !offline && ctx.state !== 'running' ? ctx.resume() : Promise.resolve() },
    attach(sim) { for (const type of EVENTS) sim.on(type, p => { if (live()) eng.event(type, p || NOP) }) },
    fire(type, payload) { if (live()) eng.event(type, payload || NOP) },
    event(type, data) { if (live()) eng.event(type, data || NOP) },
    /** The cab door in the player's hand (latch, and the thud when it shuts). */
    door(open) { if (live()) eng.event('door', { open: !!open }) },
    /** One footstep of the player: 'gravel' | 'metal' (cab steps) | 'floor'. */
    step(surface) { if (live()) eng.event('step', { surface }) },
    update(state, dt, persp) { if (live()) eng.update(state, dt, persp || DEFAULT_PERSP) },
    setVolume(v) { volume = Math.min(1, Math.max(0, +v || 0)); out() },
    setMuted(b) { muted = !!b; out() },
    get context() { return ctx },
    get running() { return live() },
  }
}

function buildEngine(ctx, opts = {}) {
  const sr = ctx.sampleRate, TOP = Math.min(16000, sr * 0.45) // an open bus filter
  let now = ctx.currentTime
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
  /** A parameter holder that remembers its last target, so `to` is free when nothing changed. */
  const H = p => ({ p, v: p.value })
  const to = (h, v, tc = 0.06) => {
    if (v === h.v) return
    if (v !== 0 && Math.abs(v - h.v) < 1e-4 + 1e-3 * Math.abs(h.v)) return
    h.v = v; h.p.setTargetAtTime(v, now, tc)
  }

  // ---------------------------------------------------------------------------------------------- building blocks
  function noiseBuf(seconds, pink, channels = 1) {
    const n = Math.floor(seconds * sr), b = ctx.createBuffer(channels, n, sr)
    for (let c = 0; c < channels; c++) {
      const d = b.getChannelData(c)
      if (!pink) { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; continue }
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < n; i++) { // Paul Kellet's pink filter
        const w = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.16; b6 = w * 0.115926
      }
      const F = 2048; for (let i = 0; i < F; i++) { const w = i / F; d[n - F + i] = d[n - F + i] * (1 - w) + d[0] * w } // seamless loop
    }
    return b
  }
  const WHITE = noiseBuf(4.3, false), PINK = noiseBuf(5.7, true), PINK2 = noiseBuf(6.1, true, 2), WHITE2 = noiseBuf(3.7, false, 2)
  const LFOBUF = (() => { const b = ctx.createBuffer(1, 2048, sr), d = b.getChannelData(0); for (let i = 0; i < 2048; i++) d[i] = Math.random() * 2 - 1; d[2047] = d[0]; return b })()

  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g }
  const biq = (type, f, q = 0.7, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b }
  const osc = (type, f) => { const o = ctx.createOscillator(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.value = f; o.start(); return o }
  const noise = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); return s }
  /** A smooth random signal in -1..1 wandering at about `hz` (a tiny buffer played very slowly). */
  const lfoNoise = hz => noise(LFOBUF, hz / sr)
  const wave = amps => { const n = amps.length + 1, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) im[i] = amps[i - 1]; return ctx.createPeriodicWave(re, im) }
  /** A periodic wave from a shape f(phase 0..1) by its Fourier series (exact scale). Returns { wave, mean }: the oscillator gives f - mean. */
  const shapeWave = (f, harmonics) => {
    const N = 2048, re = new Float32Array(harmonics + 1), im = new Float32Array(harmonics + 1); let mean = 0
    for (let n = 0; n < N; n++) { const y = f(n / N); mean += y / N; for (let k = 1; k <= harmonics; k++) { const a = 2 * Math.PI * k * n / N; re[k] += 2 * y * Math.cos(a) / N; im[k] += 2 * y * Math.sin(a) / N } }
    return { wave: ctx.createPeriodicWave(re, im, { disableNormalization: true }), mean }
  }
  const chain = (...nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1] }

  // ---------------------------------------------------------------------------------------------- master and buses
  const pre = gain(0.9)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -7; limiter.knee.value = 6; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.2
  const soft = ctx.createWaveShaper() // last safety net: a gentle curve that can never exceed +-1
  { const n = 1025, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(1.6 * x) / Math.tanh(1.6) * 0.98 } soft.curve = c }
  const outGain = gain(1), outH = H(outGain.gain)
  // 30 Hz high-pass first: nothing below it is audible, it would only eat the limiter's headroom
  chain(pre, biq('highpass', 30, 0.7), limiter, gain(0.72), soft, outGain, ctx.destination)

  function makeBus() { const f = biq('lowpass', TOP, 0.5), g = gain(0); chain(f, g, pre); return { in: f, out: g, f: H(f.frequency), g: H(g.gain) } }
  const bus = { cab: makeBus(), mach: makeBus(), under: makeBus(), roof: makeBus(), horn: makeBus(), amb: makeBus(), wind: makeBus(), self: makeBus(), train: makeBus(), door: makeBus(), saloon: makeBus() }
  bus.self.g.p.value = 1; bus.self.g.v = 1 // the player's own noises (footsteps, the door in the hand): never muffled
  // Hillside echo for the horns (and a little of the birds): one delay with a damped feedback, no convolution.
  const echoIn = gain(1), echoDelay = ctx.createDelay(1.5), echoLP = biq('lowpass', 1500, 0.5), echoFb = gain(0.34), echoOut = gain(0), echoH = H(echoOut.gain)
  echoDelay.delayTime.value = 0.63
  chain(echoIn, echoDelay, echoLP, echoOut, pre); chain(echoLP, echoFb, echoDelay)
  bus.horn.in.connect(echoIn)
  // Tunnel: one generated impulse response (dense, about 3 s, the highs dying first, a few early wall reflections) in a
  // convolver. It is fed with what the listener already hears of the loco (after each bus's muffling), so in the cab the
  // tunnel is a muffled roar and on foot in the bore it is the full clatter.
  const tunnel = (() => {
    const len = Math.floor(4.2 * sr), ir = ctx.createBuffer(2, len, sr)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0, lo = 0
      for (let i = 0; i < len; i++) {
        const t = i / sr, w = Math.random() * 2 - 1, fc = 500 + 6500 * Math.exp(-t / 0.7), a = 1 - Math.exp(-2 * Math.PI * fc / sr)
        lp += (w - lp) * a; lo += (w - lo) * 0.02                                  // lo: below about 150 Hz, the boom that lingers
        d[i] = (lp * Math.exp(-t / 0.58) + lo * 0.7 * Math.exp(-t / 0.7)) * Math.min(1, t / 0.012)
      }
      for (const [ms, g] of [[9, 0.9], [16 + c * 3, 0.7], [27 - c * 2, 0.6], [41 + c * 5, 0.45], [63, 0.35]]) d[Math.floor(ms * sr / 1000)] += g * 0.5
    }
    const send = gain(0), conv = ctx.createConvolver(), wet = gain(1.45)
    conv.buffer = ir
    for (const b of [bus.under, bus.mach, bus.roof, bus.horn, bus.self, bus.train]) b.out.connect(send)
    chain(send, conv, biq('lowshelf', 200, 0.7, 2), wet, pre)
    // the bore's pressure rumble at speed
    const n = noise(PINK, 0.6), g = gain(0); chain(n, biq('highpass', 30, 0.7), biq('lowpass', 115, 0.7), g, bus.under.in)
    return { send: H(send.gain), rumble: H(g.gain), k: 0 }
  })()

  // ---------------------------------------------------------------------------------------------- one-shot voices
  /** Filtered noise burst. o: { t delay, f, f2 end frequency, q, type, a attack, hold, d decay, g, pink } */
  function burst(b, o) {
    const t0 = ctx.currentTime + (o.t || 0), a = o.a ?? 0.002, hold = o.hold || 0, d = o.d ?? 0.08
    const s = ctx.createBufferSource(); s.buffer = o.pink ? PINK : WHITE; s.loop = true
    const f = biq(o.type || 'bandpass', o.f, o.q ?? 1), g = gain(0), end = t0 + a + hold + d * 1.6 + 0.03
    if (o.f2) { f.frequency.setValueAtTime(o.f, t0); f.frequency.exponentialRampToValueAtTime(o.f2, t0 + a + hold + d) }
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(o.g, t0 + a)
    if (hold) g.gain.setValueAtTime(o.g, t0 + a + hold)
    g.gain.setTargetAtTime(0, t0 + a + hold, d / 4)
    chain(s, f, g, b.in); s.start(t0, Math.random() * 3.5); s.stop(end); s.onended = () => g.disconnect()
  }
  /** Decaying tone. o: { t, f, f2, type, a, hold, d, g } */
  function tone(b, o) {
    const t0 = ctx.currentTime + (o.t || 0), a = o.a ?? 0.002, hold = o.hold || 0, d = o.d ?? 0.1
    const s = ctx.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t0)
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t0 + a + hold + d)
    const g = gain(0), end = t0 + a + hold + d * 1.6 + 0.03
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(o.g, t0 + a)
    if (hold) g.gain.setValueAtTime(o.g, t0 + a + hold)
    g.gain.setTargetAtTime(0, t0 + a + hold, d / 4)
    chain(s, g, b.in); s.start(t0); s.stop(end); s.onended = () => g.disconnect()
  }
  /** Struck metal: a few inharmonic partials ringing down. */
  function ring(b, t, freqs, d, g) { for (let i = 0; i < freqs.length; i++) tone(b, { t, f: freqs[i], d: d / (1 + i * 0.35), g: g / (1 + i * 0.5), a: 0.001 }) }

  const V = { // the vocabulary of short sounds
    switchClick(b, g = 1, t = 0) { burst(b, { t, f: 3400, q: 1.6, d: 0.012, g: 0.2 * g, a: 0.001 }); tone(b, { t, f: 1300, f2: 700, d: 0.02, g: 0.06 * g, type: 'triangle', a: 0.001 }) },
    leverTick(b, g = 1) { burst(b, { f: 1900, q: 2.2, d: 0.009, g: 0.07 * g, a: 0.001 }) },
    relay(b, g = 1, t = 0) { // armature pulls in, bounces once
      burst(b, { t, f: 2600, q: 2, d: 0.016, g: 0.22 * g, a: 0.001 }); tone(b, { t, f: 430, f2: 250, d: 0.035, g: 0.14 * g, type: 'triangle', a: 0.001 })
      burst(b, { t: t + 0.019, f: 3100, q: 2, d: 0.01, g: 0.08 * g, a: 0.001 })
    },
    contactor(b, g = 1, t = 0) { // a big power contactor: heavy armature against its magnet, in a steel cabinet
      tone(b, { t, f: 120, f2: 62, d: 0.13, g: 0.5 * g, a: 0.002 }); burst(b, { t, f: 850, q: 0.8, d: 0.05, g: 0.34 * g })
      burst(b, { t, f: 3000, q: 1.2, d: 0.012, g: 0.2 * g, a: 0.001 }); burst(b, { t: t + 0.031, f: 1250, q: 1.2, d: 0.03, g: 0.12 * g })
      ring(b, t, [612, 1043], 0.12, 0.03 * g)
    },
    vcb(b, closing) { // vacuum breaker: the spring drive lets go (clack), 45 ms later the contacts and the drive rod land (thump)
      const t = 0.045
      burst(b, { f: 1800, q: 2.5, d: 0.035, g: 0.4, a: 0.001 }); ring(b, 0, [1260, 2110, 3370], 0.16, 0.07)
      tone(b, { t, f: closing ? 74 : 92, f2: closing ? 36 : 50, d: closing ? 0.3 : 0.2, g: 0.95, a: 0.003 })
      burst(b, { t, type: 'lowpass', f: 520, q: 0.6, d: 0.13, g: 0.75, pink: true }); burst(b, { t, f: 2400, q: 0.8, d: 0.03, g: 0.3, a: 0.001 })
      ring(b, t, [233, 388, 647, 931], 0.5, 0.06)                      // the roof plating answers
      if (!closing) burst(b, { t: t + 0.07, f: 1500, q: 1.5, d: 0.03, g: 0.16 }) // the drive latches open
    },
    padClunk(b, g = 1) { for (let i = 0; i < 2; i++) { const t = i * 0.07; tone(b, { t, f: 150, f2: 80, d: 0.07, g: 0.2 * g }); burst(b, { t, f: 700, q: 1, d: 0.04, g: 0.16 * g }) } },
    padRelease(b, g = 1) { for (let i = 0; i < 2; i++) { const t = i * 0.09; burst(b, { t, f: 1100, q: 1.4, d: 0.03, g: 0.1 * g }); tone(b, { t, f: 220, f2: 150, d: 0.04, g: 0.07 * g }) } },
    hiss(b, g, d, f = 3000, t = 0) { burst(b, { t, f, f2: f * 0.6, q: 0.6, a: 0.012, hold: d * 0.35, d: d * 0.65, g }) },
    purge(b, g = 1, t = 0) { // air dryer regeneration blast: "pshhht"
      burst(b, { t, type: 'highpass', f: 1800, q: 0.5, a: 0.006, hold: 0.22, d: 0.9, g: 0.3 * g }); burst(b, { t, f: 4200, f2: 1600, q: 0.7, a: 0.006, hold: 0.2, d: 0.7, g: 0.3 * g })
      tone(b, { t, f: 180, f2: 90, d: 0.05, g: 0.15 * g })
    },
    railJoint(b, g, heavy) { // one wheelset over a joint
      tone(b, { f: heavy ? 82 : 98, f2: 50, d: 0.1, g: 0.5 * g, a: 0.002 }); burst(b, { f: 520, q: 1.1, d: 0.05, g: 0.4 * g, a: 0.001 })
      burst(b, { f: 2300, q: 3, d: 0.025, g: 0.12 * g, a: 0.001 }); if (heavy) ring(b, 0, [318, 517], 0.14, 0.05 * g)
    },
    wireClack(b, t = 0, g = 1) { // the carbon strip meets the contact wire: a dry clack, the wire sings, the head bounces once
      burst(b, { t, f: 2900, q: 1.5, d: 0.014, g: 0.36 * g, a: 0.001 }); tone(b, { t, f: 520, f2: 330, d: 0.05, g: 0.16 * g, type: 'triangle' })
      ring(b, t, [176, 311, 468, 742], 0.9, 0.05 * g)
    },
    buffers(b, speed) { // two buffer pairs meet a moment apart; the harder, the higher and longer they ring
      const sp = Math.abs(speed) || 0.3, g = clamp(0.25 + sp / 1.6, 0.25, 1.2), k = 1 + 0.22 * Math.min(sp, 2.5)
      for (let i = 0; i < 2; i++) { const t = i * (0.05 + 0.03 / k)
        tone(b, { t, f: 78 * k, f2: 36, d: 0.3, g: 0.6 * g }); burst(b, { t, pink: true, type: 'lowpass', f: 800 * k, q: 0.6, d: 0.12, g: 0.55 * g }); burst(b, { t, f: 2500 * k, q: 1, d: 0.025, g: 0.25 * g, a: 0.001 })
        ring(b, t, [233 * k, 371 * k, 588 * k, 964 * k, 1510 * k], 0.5 + 0.3 * g, 0.09 * g) }
    },
    chain(b, t, g = 1) { // links of the screw coupling knocking together
      for (let i = 0; i < 5; i++) { const tt = t + i * (0.07 + Math.random() * 0.06); burst(b, { t: tt, f: 3200 + Math.random() * 1800, q: 3, d: 0.02, g: 0.1 * g, a: 0.001 }); ring(b, tt, [1320 + Math.random() * 300, 2240, 3610], 0.09, 0.025 * g) }
    },
    shackle(b, t, g = 1) { tone(b, { t, f: 135, f2: 80, d: 0.12, g: 0.3 * g }); burst(b, { t, f: 950, q: 1, d: 0.05, g: 0.3 * g }); ring(b, t, [421, 733, 1180, 1934], 0.35, 0.06 * g) },
    doorThud(b, t, g = 1) { tone(b, { t, f: 105, f2: 60, d: 0.14, g: 0.2 * g }); burst(b, { t, pink: true, type: 'lowpass', f: 650, q: 0.6, d: 0.07, g: 0.2 * g }); burst(b, { t: t + 0.05, f: 1900, q: 1.5, d: 0.02, g: 0.07 * g }) },
    crow(b, g) {
      const n = 2 + Math.floor(Math.random() * 3), base = 430 + Math.random() * 90
      for (let i = 0; i < n; i++) {
        const t0 = ctx.currentTime + i * (0.36 + Math.random() * 0.06), d = 0.24
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 1.12, t0); o.frequency.exponentialRampToValueAtTime(base * 0.86, t0 + d)
        const rasp = ctx.createOscillator(); rasp.type = 'square'; rasp.frequency.value = 58 + Math.random() * 10
        const rg = gain(g * 0.55), f1 = biq('bandpass', 1450, 2.2), f2 = biq('peaking', 2900, 2, 8), e = gain(0)
        e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g, t0 + 0.03); e.gain.setValueAtTime(g, t0 + d * 0.6); e.gain.setTargetAtTime(0, t0 + d * 0.6, 0.035)
        chain(o, f1, f2, e, b.in); chain(rasp, rg, e.gain); o.start(t0); rasp.start(t0); o.stop(t0 + d + 0.25); rasp.stop(t0 + d + 0.25); o.onended = () => e.disconnect()
      }
    },
    woodpecker(b, g) {
      const n = 11 + Math.floor(Math.random() * 7), iv = 0.046 + Math.random() * 0.006, f = 1050 + Math.random() * 400
      for (let i = 0; i < n; i++) { const env = Math.sin(Math.PI * (i + 1.5) / (n + 2)); burst(b, { t: i * iv, f, q: 7, d: 0.02, g: g * 2.2 * env, a: 0.001 }); tone(b, { t: i * iv, f: f * 0.5, d: 0.015, g: g * 0.5 * env, a: 0.001 }) }
    },
    tit(b, g) { const f = 3700 + Math.random() * 700, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { tone(b, { t: i * 0.19, f, f2: f * 0.97, a: 0.01, hold: 0.04, d: 0.05, g }); tone(b, { t: i * 0.19 + 0.09, f: f * 0.78, a: 0.01, hold: 0.03, d: 0.05, g: g * 0.8 }) } },
  }

  // ---------------------------------------------------------------------------------------------- the fixed graph
  // Transformer: magnetostriction at twice the supply frequency (2 x 16.7 = 33.3 Hz) with its harmonics; the core
  // growls a little (slow random amplitude wander) and louder under load.
  const hum = (() => {
    const o = osc(wave([1.0, 0.85, 0.72, 0.5, 0.3, 0.26, 0.14, 0.12, 0.07, 0.06, 0.03, 0.03]), 100 / 3)
    const o2 = osc(wave([0, 0.5, 0.2, 0.4, 0, 0.2]), 100 / 3 * 1.004) // the second winding half, a hair off: slow beating
    const am = gain(1), g = gain(0), lp = biq('lowpass', 700, 0.5)
    chain(lfoNoise(19), gain(0.22), am.gain); chain(o, am, lp, g, bus.under.in); o2.connect(am)
    return { g: H(g.gain) }
  })()
  // Auxiliary converter: the steady high note of its IGBT bridge with 100 Hz sidebands from the 50 Hz output.
  const conv = (() => {
    const g = gain(0), m = osc('sine', 100), c1 = osc('sine', 1800), c2 = osc('sine', 3600), c3 = osc('triangle', 150)
    chain(m, gain(55), c1.frequency); chain(m, gain(110), c2.frequency)
    chain(c1, gain(1), g); chain(c2, gain(0.35), g); chain(c3, gain(0.5), g); g.connect(bus.mach.in)
    return { g: H(g.gain) }
  })()
  // Cooling towers: two big axial fans (12 blades, 1450 rpm at full speed: 290 Hz blade pass), a hair apart in speed.
  const fans = (() => {
    const nA = noise(PINK), bp = biq('bandpass', 300, 0.55), gA = gain(0)
    const nB = noise(WHITE, 0.9), hp = biq('highpass', 1400, 0.5), lp = biq('lowpass', 5500, 0.5), gB = gain(0)
    const t1 = osc('triangle', 20), t2 = osc('triangle', 20), t3 = osc('sine', 40), gT = gain(0)
    chain(nA, bp, gA, bus.mach.in); chain(nB, hp, lp, gB, bus.mach.in); t1.connect(gT); t2.connect(gT); chain(t3, gain(0.4), gT); gT.connect(bus.mach.in)
    return { bp: H(bp.frequency), gA: H(gA.gain), gB: H(gB.gain), gT: H(gT.gain), f1: H(t1.frequency), f2: H(t2.frequency), f3: H(t3.frequency) }
  })()
  // Traction motor blowers: smaller, faster radial fans.
  const blow = (() => {
    const n = noise(WHITE, 1.1), bp = biq('bandpass', 500, 0.8), gN = gain(0), t = osc('sawtooth', 30), lp = biq('lowpass', 2400, 0.6), gT = gain(0)
    chain(n, bp, gN, bus.mach.in); chain(t, lp, gT, bus.mach.in)
    return { bp: H(bp.frequency), gN: H(gN.gain), gT: H(gT.gain), f: H(t.frequency) }
  })()
  // Main compressor: an oil-free piston machine at 1470 rpm (24.5 Hz): thump of the strokes, pulsing intake rush, motor.
  const comp = (() => {
    const pulse = wave([0.35, 0.55, 0.8, 0.85, 0.7, 0.6, 0.5, 0.4, 0.3, 0.24, 0.18, 0.12, 0.08])
    const o = osc(pulse, 3), lp = biq('lowpass', 340, 0.7), am = gain(1), half = osc('sine', 1.5), g = gain(0)
    chain(half, gain(0.4), am.gain); chain(o, lp, am, g)
    const n = noise(WHITE, 0.8), bp = biq('bandpass', 950, 0.6), rush = gain(0.5); chain(o, gain(0.45), rush.gain); chain(n, bp, rush, gain(0.9), g)
    const mot = osc('triangle', 6), whirr = osc('sine', 90); chain(mot, gain(0.25), g); chain(whirr, gain(0.05), g)
    g.connect(bus.mach.in); chain(g, gain(0.35), bus.under.in)
    return { g: H(g.gain), f: H(o.frequency), fh: H(half.frequency), fm: H(mot.frequency), fw: H(whirr.frequency), rate: 0 }
  })()
  // Auxiliary (pantograph) compressor: a small battery-fed piston compressor, fast and buzzy.
  const auxc = (() => {
    const o = osc('sawtooth', 10), bp = biq('bandpass', 340, 0.8), g = gain(0)
    const n = noise(WHITE, 1.2), nb = biq('bandpass', 1500, 0.9), ng = gain(0.4); chain(o, gain(0.4), ng.gain)
    const w = osc('triangle', 100)
    chain(o, bp, g); chain(n, nb, ng, g); chain(w, gain(0.12), g); g.connect(bus.mach.in); chain(g, gain(0.5), bus.cab.in) // it sits in the cabinet behind cab 1
    return { g: H(g.gain), f: H(o.frequency), fw: H(w.frequency), rate: 0 }
  })()
  // Traction: inverter pulse-pattern tones around the carrier and twice the carrier, 6th-harmonic torque growl, gear mesh.
  const trac = (() => {
    const sum = gain(0), lp = biq('lowpass', 4200, 0.5)
    const types = ['triangle', 'triangle', 'sine', 'sine', 'sine', 'sine']
    const o = [], g = []
    for (let i = 0; i < 6; i++) { const oo = osc(types[i], 400 + i * 50), gg = gain(0); chain(oo, gg, sum); o.push(H(oo.frequency)); g.push(H(gg.gain)) }
    const gr = osc('sawtooth', 6), grl = biq('lowpass', 200, 0.7), grg = gain(0); chain(gr, grl, grg, sum)
    chain(sum, lp, bus.under.in); chain(lp, gain(0.7), bus.mach.in)
    const ge = osc('triangle', 10), ge2 = osc('sine', 20), geg = gain(0); ge.connect(geg); chain(ge2, gain(0.45), geg); geg.connect(bus.under.in)
    return { sum: H(sum.gain), o, g, gr: H(gr.frequency), grl: H(grl.frequency), grg: H(grg.gain), ge: H(ge.frequency), ge2: H(ge2.frequency), geg: H(geg.gain), pat: 0, brake: 0 }
  })()
  const TR_W = [1.0, 0.9, 0.55, 0.5, 0.3, 0.3], BR_W = [0.55, 0.5, 1.0, 0.9, 0.18, 0.5]
  // Rolling: wheel-rail roar, low rumble, rail hiss, the faint sleeper-passing note (0.6 m spacing).
  const roll = (() => {
    const n = noise(PINK2), bp = biq('bandpass', 200, 0.5), g = gain(0); chain(n, bp, g, bus.under.in)
    const n2 = noise(PINK, 0.7), lp = biq('lowpass', 90, 0.6), g2 = gain(0); chain(n2, biq('highpass', 38, 0.7), lp, g2, bus.under.in)
    const n3 = noise(WHITE, 1.3), bp3 = biq('bandpass', 2600, 0.7), g3 = gain(0); chain(n3, bp3, g3, bus.under.in)
    const sl = osc('triangle', 5), g4 = gain(0); chain(sl, g4, bus.under.in)
    const fl = noise(WHITE, 0.77), flb = biq('bandpass', 3100, 55), flb2 = biq('bandpass', 4350, 60), flg = gain(0); chain(fl, flb, flg, bus.under.in); chain(fl, flb2, gain(0.6), flg); chain(flg, gain(0.03), bus.saloon.in) // flange squeal (faint inside a coach)
    const sa = noise(WHITE, 1.05), sab = biq('bandpass', 3600, 1.1), sam = gain(1), sag = gain(0); chain(lfoNoise(45), gain(0.5), sam.gain); chain(sa, sab, sam, sag, bus.under.in) // sanders
    return { bp: H(bp.frequency), g: H(g.gain), lp: H(lp.frequency), g2: H(g2.gain), g3: H(g3.gain), sl: H(sl.frequency), g4: H(g4.gain),
      flf: H(flb.frequency), flf2: H(flb2.frequency), flg: H(flg.gain), sag: H(sag.gain) }
  })()
  const wind = (() => { const n = noise(PINK2, 0.8), lp = biq('lowpass', 300, 0.6), g = gain(0); chain(n, lp, g, bus.wind.in); return { lp: H(lp.frequency), g: H(g.gain) } })()
  // Air: brake pipe exhaust and feed at the driver's brake valve (cab), cylinder fill and exhaust under the frame.
  const air = (() => {
    const mk = (b, type, f, q, rate) => { const n = noise(WHITE, rate), hp = biq('highpass', f * 0.3, 0.5), bp = biq(type, f, q), g = gain(0); chain(n, hp, bp, biq('lowpass', 7500, 0.5), g, b.in); return { g: H(g.gain), f: H(bp.frequency), node: g } }
    const bpEx = mk(bus.cab, 'bandpass', 2800, 0.5, 1), bpFill = mk(bus.cab, 'bandpass', 1300, 0.8, 0.9), bcIn = mk(bus.under, 'bandpass', 1700, 0.7, 1.15), bcEx = mk(bus.under, 'bandpass', 3400, 0.6, 0.95)
    chain(bpEx.node, gain(0.35), bus.under.in); chain(bpFill.node, gain(0.5), bus.mach.in)
    return { bpEx, bpFill, bcIn, bcEx, dBp: 0, dBc: 0 }
  })()
  // Friction brake: disc and pad. Grinding with the wheel's rotation, narrow squeal bands just before the stand.
  const fric = (() => {
    const n = noise(PINK, 1.2), bp = biq('bandpass', 620, 1.1), am = gain(1), g = gain(0); chain(lfoNoise(14), gain(0.45), am.gain); chain(n, bp, am, g, bus.under.in)
    const w = noise(WHITE, 0.83), s1 = biq('bandpass', 2150, 45), s2 = biq('bandpass', 3320, 55), sam = gain(0.6), sg = gain(0)
    chain(lfoNoise(2.2), gain(0.4), sam.gain); chain(w, s1, sam, sg, bus.under.in); chain(w, s2, gain(0.5), sam)
    const r = noise(PINK, 0.9), rb = biq('bandpass', 950, 0.6), rg = gain(0); chain(r, rb, rg, bus.under.in)
    return { g: H(g.gain), sg: H(sg.gain), s1: H(s1.frequency), s2: H(s2.frequency), rg: H(rg.gain) }
  })()
  // Horns: two diaphragm air horns. Each: two slightly detuned reedy oscillators through the bell's resonance, plus breath.
  const hornWave = wave([1.5, 1.05, 0.85, 0.72, 0.76, 0.6, 0.46, 0.36, 0.3, 0.22, 0.16, 0.12, 0.09, 0.07, 0.05, 0.04])
  function makeHorn(f) {
    const o1 = osc(hornWave, f * 0.9985), o2 = osc(hornWave, f * 1.0025), mix = gain(0.5), pk = biq('peaking', f * 3.4, 0.8, 5), lp = biq('lowpass', 5200, 0.6), env = gain(0)
    o1.connect(mix); o2.connect(mix); chain(mix, pk, lp, env, bus.horn.in)
    const n = noise(WHITE, 0.9 + f / 3000), nb = biq('bandpass', f * 3, 1.5), ng = gain(0); chain(n, nb, ng, bus.horn.in)
    return { f, o1: o1.frequency, o2: o2.frequency, env: env.gain, ng: ng.gain, on: false }
  }
  const horns = [makeHorn(HORN_HIGH), makeHorn(HORN_LOW)]
  function setHorn(h, on) {
    if (h.on === on) return
    h.on = on
    const t = now
    for (const p of [h.o1, h.o2, h.env, h.ng]) p.cancelScheduledValues(t)
    if (on) { // the diaphragm starts flat and breathy, then locks on to its note
      h.o1.setValueAtTime(h.f * 0.9985 * 0.94, t); h.o1.setTargetAtTime(h.f * 0.9985, t, 0.035)
      h.o2.setValueAtTime(h.f * 1.0025 * 0.94, t); h.o2.setTargetAtTime(h.f * 1.0025, t, 0.045)
      h.env.setTargetAtTime(0.42, t, 0.03)
      h.ng.setTargetAtTime(0.5, t, 0.008); h.ng.setTargetAtTime(0.05, t + 0.06, 0.07)
    } else {
      h.env.setTargetAtTime(0, t, 0.05); h.ng.setTargetAtTime(0, t, 0.09)
      h.o1.setTargetAtTime(h.f * 0.955, t, 0.09); h.o2.setTargetAtTime(h.f * 0.955, t, 0.09)
    }
  }
  // Sifa warning tone (cab).
  const sifa = (() => { const o = osc('triangle', 990), o2 = osc('sine', 1980), g = gain(0); o.connect(g); chain(o2, gain(0.35), g); g.connect(bus.cab.in); return { g: H(g.gain) } })()
  // Pantograph: air to the lifting bellows, the joints of the arm moving, the strip sliding along the wire at speed.
  const panto = (() => {
    const n = noise(WHITE, 1.07), bp = biq('bandpass', 4200, 0.9), g = gain(0); chain(n, bp, g, bus.roof.in)
    const m = noise(PINK, 1.4), mb = biq('bandpass', 330, 2), am = gain(1), mg = gain(0); chain(lfoNoise(9), gain(0.6), am.gain); chain(m, mb, am, mg, bus.roof.in)
    const cr = osc('sawtooth', 61), crl = biq('bandpass', 760, 3); chain(cr, crl, gain(0.25), am) // the knuckle bearing creaks
    const s = noise(WHITE, 0.71), sb = biq('bandpass', 6200, 0.8), sg = gain(0); chain(s, sb, sg, bus.roof.in)
    return { g: H(g.gain), f: H(bp.frequency), mg: H(mg.gain), sg: H(sg.gain), prevH: [0, 0], init: false }
  })()
  // Ambience: wind in the autumn trees (body + dry-leaf rustle, in slow gusts).
  const amb = (() => {
    const n = noise(PINK2, 0.9), bp = biq('bandpass', 650, 0.4), g = gain(0); chain(n, bp, g, bus.amb.in)
    const l = noise(WHITE2, 1), lb = biq('bandpass', 5200, 0.7), lam = gain(0.7), lg = gain(0); chain(lfoNoise(6), gain(0.3), lam.gain); chain(l, lb, lam, lg, bus.amb.in)
    const birdLP = biq('lowpass', 3600, 0.5), birdG = gain(1); chain(birdLP, birdG, bus.amb.in); chain(birdG, gain(0.5), echoIn)
    return { g: H(g.gain), bp: H(bp.frequency), lg: H(lg.gain), bird: { in: birdLP }, t: Math.random() * 100, next: 2.5 }
  })()

  // Steel truss bridge, open deck: the girders ring under the wheels. Noise gated by the wheelsets' passage over the floor
  // beams (two bogies: da-dum ... da-dum per 5.2 m) drives a bank of girder resonances, plus the dry clatter of the deck.
  const truss = (() => {
    const beats = [0.24, 0.337, 0.663, 0.76] // phases at which the four wheelsets meet a floor beam
    const P = shapeWave(ph => { let y = 0; for (const b of beats) { let d = Math.abs(ph - b); if (d > 0.5) d = 1 - d; y += Math.exp(-d * d / (2 * 0.016 * 0.016)) } return y }, 48)
    const beat = osc(P.wave, 1), gate = gain(P.mean + 0.2), ex = noise(WHITE, 0.93), sum = gain(0)
    beat.connect(gate.gain); ex.connect(gate)
    for (const [f, q, w] of [[72, 4, 1], [118, 5, 0.9], [187, 6, 0.8], [296, 7, 0.7], [455, 6, 0.5], [720, 5, 0.3], [1180, 4, 0.18]]) chain(gate, biq('bandpass', f, q), gain(w * 7), sum)
    chain(gate, biq('bandpass', 2700, 0.8), gain(0.25), sum)
    sum.connect(bus.under.in); chain(sum, gain(0.5), bus.train.in)
    return { g: H(sum.gain), f: H(beat.frequency), mix: 0, arch: 0 }
  })()
  // The rake: rolling of five coaches, brake air along the train, the plug-door drives.
  const rake = (() => {
    const n = noise(PINK2, 1.1), bp = biq('bandpass', 220, 0.5), g = gain(0); chain(n, bp, g, bus.train.in)
    const n2 = noise(PINK, 0.85), lp = biq('lowpass', 100, 0.6), g2 = gain(0); chain(n2, biq('highpass', 38, 0.7), lp, g2, bus.train.in)
    const a = noise(WHITE, 1.02), ab = biq('bandpass', 2600, 0.6), ag = gain(0); chain(a, biq('highpass', 800, 0.5), ab, biq('lowpass', 7000, 0.5), ag, bus.train.in)
    const m = osc('sawtooth', 168), mg = gain(0); chain(m, biq('bandpass', 900, 2), mg, bus.door.in); chain(noise(WHITE, 0.8), biq('bandpass', 2300, 1), gain(0.3), mg)
    return { bp: H(bp.frequency), g: H(g.gain), lp: H(lp.frequency), g2: H(g2.gain), af: H(ab.frequency), ag: H(ag.gain), mg: H(mg.gain), mf: H(m.frequency), dBc: 0, dBp: 0 }
  })()
  // Coach interior: air conditioning (duct rush, a little hiss, the fan motor's hum).
  const hvac = (() => {
    const g = gain(0), hum = gain(0)
    chain(noise(PINK2, 1.3), biq('bandpass', 620, 0.35), g, bus.saloon.in); chain(noise(WHITE, 0.6), biq('bandpass', 3400, 0.5), gain(0.04), g)
    chain(osc('sine', 100), hum); chain(osc('sine', 200), gain(0.4), hum); chain(osc('triangle', 49.4), gain(0.7), hum); chain(osc('sine', 296), gain(0.25), hum); hum.connect(bus.saloon.in)
    return { g: H(g.gain), hum: H(hum.gain) }
  })()
  // Washroom: water into the steel basin, the hand dryer.
  const wash = (() => {
    const n = noise(WHITE, 1.17), g = gain(0), ringG = gain(0.6)
    chain(n, biq('highpass', 1200, 0.5), biq('bandpass', 3200, 0.5), g, bus.self.in); chain(lfoNoise(11), gain(0.4), ringG.gain); chain(n, biq('bandpass', 640, 7), ringG, gain(3), g)
    const dg = gain(0), dm = osc('sawtooth', 150)
    chain(noise(WHITE, 0.87), biq('bandpass', 1900, 0.5), dg, bus.self.in); chain(dm, biq('lowpass', 2600, 0.7), gain(0.1), dg)
    return { tap: H(g.gain), dry: H(dg.gain), dryF: H(dm.frequency), tapT: 0, dryT: 0 }
  })()
  // Passenger alarm in the cab: a loud intermittent buzzer.
  // A cat purring close by: about 25 pulses a second through the chest, louder and a little faster breathing in.
  const purr = (() => {
    const pulse = wave([1, 0.9, 0.85, 0.8, 0.7, 0.62, 0.55, 0.5, 0.42, 0.36, 0.3, 0.25, 0.2, 0.16, 0.12, 0.1, 0.08, 0.06])
    const B = shapeWave(ph => (ph < 0.42 ? 0.55 + 0.45 * Math.sin(Math.PI * ph / 0.42) : ph < 0.5 ? 0.3 : ph < 0.94 ? 0.3 + 0.4 * Math.sin(Math.PI * (ph - 0.5) / 0.44) : 0.3), 10)
    const o = osc(pulse, 25), breath = osc(B.wave, 0.42), am = gain(B.mean), g = gain(0)
    breath.connect(am.gain); chain(breath, gain(4), o.frequency)
    chain(o, biq('bandpass', 230, 0.7), am, g, bus.self.in); chain(o, biq('bandpass', 620, 1.5), gain(0.25), am)
    const air = gain(0.5); chain(o, gain(0.5), air.gain); chain(noise(PINK, 1.3), biq('bandpass', 800, 0.8), air, gain(0.12), am) // breath roughened by the pulses
    return { g: H(g.gain), on: false }
  })()
  const palarm = (() => {
    const lp = biq('lowpass', 2800, 0.7), am = gain(0.5), g = gain(0)
    chain(osc('square', 2.6), biq('lowpass', 45, 0.5), gain(0.5), am.gain); osc('square', 640).connect(lp); osc('square', 644.5).connect(lp); chain(lp, am, g, bus.cab.in)
    return { g: H(g.gain) }
  })()
  // Level crossing: an electric warning bell, a steel gong struck about twice a second.
  const bell = (() => {
    const E = shapeWave(ph => (ph < 0.012 ? ph / 0.012 : Math.exp(-(ph - 0.012) / 0.17)), 64)
    const strike = osc(E.wave, 2.05), env = gain(E.mean), out = gain(0)
    strike.connect(env.gain)
    for (const [f, w] of [[1174, 1], [2362, 0.5], [3248, 0.34], [588, 0.3], [4705, 0.14]]) chain(osc('sine', f), gain(w), env)
    chain(env, out, bus.amb.in)
    return { g: H(out.gain) }
  })()

  // ---------------------------------------------------------------------------------------------- state memory
  const mem = {
    init: false, bp: 5, bc: 0, battery: false, compOn: false, mcb: false, sEq: 0, lastRelay: -1, lastTick: -1, wiperT: 0,
    annId: null, annDone: true, pa: false, outV: 1, wasCoach: false, vest: 0, rbc: 0, rbp: 0, rsEq: -1e6, rakeInit: false, door: 0, lastWave: -9, coupled: false, curv: 0, curvT: 0, ownTunnel: 0, ownBridge: null, tun: 0, listenerCab: 1, inside: null, t: 0, cabHere: 1, hornZ: 0, squealWob: 0,
  }

  // ---------------------------------------------------------------------------------------------- events
  function cabAudible(cab) { return !cab || cab === mem.listenerCab }
  function event(type, p) {
    now = ctx.currentTime
    switch (type) {
      case 'relay': {
        mem.lastRelay = now
        const what = String(p.what || '')
        if (what === 'mcb' || what === 'compressor' || what === 'auxCompressor') break // their own events carry the sound
        if (/batt/i.test(what)) { V.contactor(bus.mach, 1); V.contactor(bus.cab, 0.35) } // in the cabinet on the cab's rear wall
        else if (/contactor|traction|converter|line|main/i.test(what)) { V.contactor(bus.mach, 0.7); V.relay(bus.cab, 0.2) }
        else { V.relay(bus.mach, 1); V.relay(bus.cab, 0.3) }
        break
      }
      case 'displayBoot': tone(bus.cab, { f: 1568, a: 0.004, hold: 0.05, d: 0.03, g: 0.05 }); tone(bus.cab, { t: 0.1, f: 2093, a: 0.004, hold: 0.07, d: 0.05, g: 0.05 }); break
      case 'auxCompressor': V.relay(bus.mach, 0.8); V.relay(bus.cab, 0.25); break
      case 'pantoUp': V.hiss(bus.roof, 0.05, 0.5, 4500); break                 // the panto valve opens
      case 'pantoDown': V.hiss(bus.roof, 0.16, 0.7, 3000); burst(bus.roof, { f: 900, q: 1, d: 0.03, g: 0.1 }); break // quick-drop exhaust
      case 'pantoContact': V.wireClack(bus.roof, 0, 1); V.wireClack(bus.roof, 0.11, 0.4); break
      case 'mcbClose': V.vcb(bus.roof, true); inrush(); break
      case 'mcbOpen': V.vcb(bus.roof, false); break
      case 'compressor': V.contactor(bus.mach, 0.7); break
      case 'brakeApply': case 'brakeRelease': {
        V.leverTick(bus.cab, 1.2)
        if (mem.coupled && !/loco|direct|indep/i.test(String(p.kind || '')) && now - mem.lastWave > 1.5) { // the distributors answer one after another down the train
          mem.lastWave = now; const ap = type === 'brakeApply'
          for (let i = 0; i < 5; i++) burst(bus.train, { t: 0.15 + i * 0.2, f: (ap ? 2200 : 3300) * Math.pow(0.9, i), f2: (ap ? 1500 : 2000) * Math.pow(0.9, i), q: 0.7, a: 0.01, hold: 0.08, d: 0.3, g: (ap ? 0.09 : 0.13) * Math.pow(0.78, i) })
        }
        if (/loco|direct|indep/i.test(String(p.kind || ''))) V.hiss(bus.cab, type === 'brakeApply' ? 0.05 : 0.09, type === 'brakeApply' ? 0.35 : 0.5, type === 'brakeApply' ? 2000 : 3200)
        break
      }
      case 'parkingBrake':
        if (p.applied) { V.hiss(bus.under, 0.16, 0.9, 2800); V.padClunk(bus.under, 1.1) }   // springs take over as their cylinders vent
        else { V.hiss(bus.under, 0.08, 1.1, 1700); burst(bus.under, { t: 0.9, f: 1000, q: 1.3, d: 0.04, g: 0.12 }); tone(bus.under, { t: 0.9, f: 200, f2: 130, d: 0.05, g: 0.1 }) }
        break
      case 'sifa': if (p.stage === 3) { V.relay(bus.cab, 0.8); V.switchClick(bus.cab, 0.8, 0.05) } break
      case 'emergency': // the pipe is dumped: loud and fast
        burst(bus.cab, { f: 2400, f2: 1300, q: 0.45, a: 0.008, hold: 0.5, d: 1.4, g: 0.5 }); burst(bus.under, { f: 2200, f2: 900, q: 0.5, a: 0.008, hold: 0.5, d: 1.6, g: 0.32 })
        V.relay(bus.cab, 1)
        break
      case 'points': { // hand lever thrown over: the blades slide across and the weight lands
        const b = p.forced ? bus.under : amb.bird // by hand: beside the listener (ambience path); forced: under the wheels
        burst(b, { pink: true, type: 'lowpass', f: 500, q: 0.7, a: 0.05, hold: 0.25, d: 0.2, g: 0.25 }); tone(b, { t: 0.36, f: 105, f2: 60, d: 0.14, g: 0.5 })
        burst(b, { t: 0.36, f: 900, q: 1, d: 0.05, g: 0.35 }); ring(b, 0.36, [287, 466, 803], 0.3, 0.06); burst(b, { t: 0.5, f: 1700, q: 2, d: 0.025, g: 0.14 })
        break
      }
      case 'message':
        if (p.level === 'fault') for (let i = 0; i < 3; i++) tone(bus.cab, { t: i * 0.24, f: 2300, type: 'square', a: 0.004, hold: 0.13, d: 0.03, g: 0.085 })
        break
      case 'buffer': {
        const sp = Math.abs(p.speed) || 0.3, b = mem.inside ? bus.under : bus.self
        V.buffers(bus.under, sp)
        if (sp > 1.2) for (let i = 1; i <= 4; i++) { // a hard shunt: the couplings and buffers run in down the train
          const t = i * 0.13, g = 0.7 / i; tone(bus.train, { t, f: 95, f2: 45, d: 0.2, g: 0.5 * g }); burst(bus.train, { t, pink: true, type: 'lowpass', f: 900, q: 0.6, d: 0.1, g: 0.45 * g }); ring(bus.train, t, [262, 431, 705, 1130], 0.4, 0.07 * g) }
        if (sp > 0.8) V.chain(b, 0.12, 0.6)
        break
      }
      case 'couple': { // the shackle over the hook, the screw wound up, then the hoses: two cocks opened, two sharp "pfft"
        const b = mem.inside ? bus.under : bus.self
        V.chain(b, 0, 1); V.shackle(b, 0.75, 1)
        for (let i = 0; i < 4; i++) { burst(b, { t: 1.25 + i * 0.3, pink: true, f: 700, f2: 1100, q: 2.5, a: 0.04, hold: 0.06, d: 0.1, g: 0.09 }); burst(b, { t: 1.25 + i * 0.3, f: 2600, q: 2, d: 0.015, g: 0.05 }) } // the screw
        V.chain(b, 2.5, 0.5)
        for (let i = 0; i < 2; i++) { const t = 3.2 + i * 0.7; burst(b, { t, f: 2300, q: 2, d: 0.012, g: 0.1 }); burst(b, { t: t + 0.02, f: 3600, f2: 2000, q: 0.6, a: 0.004, hold: 0.05, d: 0.28, g: 0.3 - i * 0.08 }) }
        mem.coupled = true
        break
      }
      case 'uncouple': { // cocks shut, the hoses parted (each vents with a bang), the screw slackened, the shackle lifted off
        const b = mem.inside ? bus.under : bus.self
        for (let i = 0; i < 2; i++) { const t = i * 0.6; burst(b, { t, f: 3000, f2: 1500, q: 0.5, a: 0.002, hold: 0.02, d: 0.16, g: 0.38 }); tone(b, { t, f: 210, f2: 120, d: 0.04, g: 0.12 }) }
        for (let i = 0; i < 3; i++) burst(b, { t: 1.3 + i * 0.3, pink: true, f: 1000, f2: 650, q: 2.5, a: 0.04, hold: 0.06, d: 0.1, g: 0.08 })
        V.chain(b, 2.2, 1); V.shackle(b, 2.75, 0.8)
        mem.coupled = false
        break
      }
      case 'doorsClosing': // the closing warning: quick beeps at every door
        for (let i = 0; i < 9; i++) { tone(bus.door, { t: i * 0.28, f: 1900, type: 'triangle', a: 0.004, hold: 0.11, d: 0.02, g: 0.08 }); tone(bus.door, { t: i * 0.28, f: 2850, a: 0.004, hold: 0.11, d: 0.02, g: 0.03 }) }
        break
      case 'passengerAlarm': { // the red handle: a hard clack, and the brake pipe venting right there in the vestibule
        const on = !!p.state && p.state !== 'braking', b = bus.self
        if (on && !mem.pa && mem.inside === 'coach') {
          tone(b, { f: 210, f2: 120, d: 0.06, g: 0.3 }); burst(b, { f: 1700, q: 1.2, d: 0.03, g: 0.3, a: 0.001 }); ring(b, 0, [690, 1130, 1870], 0.2, 0.04)
          burst(b, { t: 0.08, f: 2600, f2: 1300, q: 0.45, a: 0.01, hold: 0.7, d: 1.6, g: 0.26 })
        } else if (!p.state && mem.pa && mem.inside === 'coach') { burst(b, { f: 1500, q: 1.5, d: 0.03, g: 0.2 }); tone(b, { f: 260, f2: 170, d: 0.04, g: 0.12 }) } // reset with the key
        if (p.state !== 'braking') mem.pa = on
        break
      }
      case 'coachDoor': {
        const b = bus.self, op = !!p.open
        if (p.kind === 'gangway') { // heavy sliding door between the coaches: rollers, the leaf landing in its rubber, the gangway's noise beyond
          burst(b, { f: 2200, q: 1.5, d: 0.02, g: 0.12, a: 0.001 }); burst(b, { pink: true, f: 380, f2: op ? 520 : 300, q: 0.9, a: 0.08, hold: 0.45, d: 0.25, g: 0.16 })
          tone(b, { t: 0.72, f: 115, f2: 65, d: 0.14, g: 0.24 }); burst(b, { t: 0.72, pink: true, type: 'lowpass', f: 700, q: 0.6, d: 0.07, g: 0.2 }); if (!op) burst(b, { t: 0.8, f: 1700, q: 2, d: 0.02, g: 0.08 })
        } else if (p.kind === 'toilet') { // light door: handle, hinge, the leaf against its frame
          burst(b, { f: 2600, q: 1.8, d: 0.015, g: 0.1, a: 0.001 }); tone(b, { f: 420, f2: 300, d: 0.03, g: 0.05, type: 'triangle' })
          burst(b, { t: 0.1, pink: true, f: 900, f2: 600, q: 2, a: 0.05, hold: 0.15, d: 0.15, g: 0.03 }); if (!op) { tone(b, { t: 0.42, f: 150, f2: 95, d: 0.08, g: 0.14 }); burst(b, { t: 0.42, f: 1200, q: 1, d: 0.03, g: 0.1 }) }
        } else { // glass saloon door: the valve's sigh, the leaf gliding, a soft stop
          burst(b, { f: 3800, f2: 2200, q: 0.7, a: 0.01, hold: 0.04, d: 0.18, g: 0.035 }); burst(b, { pink: true, f: op ? 480 : 760, f2: op ? 820 : 430, q: 1.1, a: 0.12, hold: 0.4, d: 0.25, g: 0.07 })
          tone(b, { t: 0.75, f: 135, f2: 85, d: 0.07, g: 0.07 }); burst(b, { t: 0.75, pink: true, type: 'lowpass', f: 500, q: 0.6, d: 0.05, g: 0.06 })
        }
        break
      }
      case 'toiletLock': burst(bus.self, { f: 2400, q: 2, d: 0.014, g: 0.14, a: 0.001 }); tone(bus.self, { f: 520, f2: 380, d: 0.03, g: 0.07, type: 'triangle' }); if (p.locked) { burst(bus.self, { t: 0.09, f: 1800, q: 2, d: 0.02, g: 0.16, a: 0.001 }); tone(bus.self, { t: 0.09, f: 300, f2: 210, d: 0.04, g: 0.09 }) } break
      case 'toiletFlush': { // vacuum toilet: button, the valve snaps open and the bowl is sucked empty, rinse water gurgles, the valve shuts
        const b = bus.self
        V.switchClick(b, 0.8); tone(b, { t: 0.25, f: 130, f2: 55, a: 0.004, d: 0.18, g: 0.2 })
        burst(b, { t: 0.25, f: 700, f2: 2600, q: 0.8, a: 0.012, hold: 0.45, d: 0.5, g: 0.24 }); burst(b, { t: 0.25, type: 'highpass', f: 3000, q: 0.5, a: 0.01, hold: 0.3, d: 0.5, g: 0.08 })
        for (let i = 0; i < 14; i++) burst(b, { t: 0.55 + i * 0.075 + Math.random() * 0.03, f: 900 + Math.random() * 1500, q: 4, a: 0.008, d: 0.05, g: 0.07 * (1 - i / 18) }) // gurgle
        tone(b, { t: 1.55, f: 180, f2: 110, d: 0.05, g: 0.2 }); burst(b, { t: 1.55, f: 1500, q: 1.2, d: 0.03, g: 0.16 }); burst(b, { t: 1.6, f: 4200, f2: 2500, q: 0.6, a: 0.02, hold: 0.2, d: 0.7, g: 0.05 })
        break
      }
      case 'tap': wash.tapT = p.on === false ? 0 : 25; if (p.on !== false) V.switchClick(bus.self, 0.4); break
      case 'handDryer': wash.dryT = p.on === false ? 0 : 14; if (p.on !== false) V.switchClick(bus.self, 0.5); break
      case 'seat': // fabric, and the seat frame taking (or giving up) the weight
        burst(bus.self, { pink: true, f: 1300, f2: 800, q: 0.6, a: 0.05, hold: 0.08, d: 0.2, g: p.sit === false ? 0.03 : 0.045 })
        tone(bus.self, { t: p.sit === false ? 0.02 : 0.12, f: p.sit === false ? 210 : 170, f2: p.sit === false ? 250 : 140, type: 'sawtooth', a: 0.02, d: 0.1, g: 0.012 }); burst(bus.self, { t: 0.12, type: 'lowpass', f: 260, q: 0.7, d: 0.06, g: 0.06, pink: true })
        break
      case 'pour': { // white wine into a glass: glugs from the bottle neck, the stream's note rising as the glass fills
        const b = bus.self
        burst(b, { f: 1400, f2: 3600, q: 1.6, a: 0.08, hold: 1.5, d: 0.3, g: 0.06 }); burst(b, { f: 4500, q: 0.8, a: 0.1, hold: 1.4, d: 0.3, g: 0.02 })
        for (let i = 0; i < 12; i++) { const t = 0.08 + i * 0.145 + Math.random() * 0.03, f = 330 + i * 26 + Math.random() * 30; tone(b, { t, f, f2: f * 1.45, a: 0.012, d: 0.07, g: 0.075 * (1 - i / 30) }) }
        burst(b, { t: 1.95, f: 2600, q: 3, d: 0.03, g: 0.02 })
        break
      }
      case 'glass': { const k = 0.96 + Math.random() * 0.08; burst(bus.self, { f: 5200, q: 2, d: 0.006, g: 0.03, a: 0.001 }); ring(bus.self, 0, [1870 * k, 4020 * k, 6890 * k], 0.7, 0.035); break } // one soft clean clink
      case 'freezer': { // the lid slides back, the compressor hums underneath, cold air falls out
        const b = bus.self
        burst(b, { pink: true, f: 520, f2: 760, q: 1.4, a: 0.08, hold: 0.3, d: 0.2, g: 0.07 }); burst(b, { t: 0.5, f: 1300, q: 1.5, d: 0.025, g: 0.06 }); tone(b, { t: 0.5, f: 140, f2: 90, d: 0.06, g: 0.07 })
        tone(b, { t: 0.1, f: 100, a: 0.25, hold: 1.2, d: 0.6, g: 0.02 }); tone(b, { t: 0.1, f: 200, a: 0.25, hold: 1.2, d: 0.6, g: 0.008 }); tone(b, { t: 0.1, f: 49.6, a: 0.25, hold: 1.2, d: 0.6, g: 0.02, type: 'triangle' })
        burst(b, { t: 0.2, pink: true, type: 'lowpass', f: 900, q: 0.5, a: 0.4, hold: 0.5, d: 0.8, g: 0.03 })
        break
      }
      case 'purr': purr.on = p.on !== false; break
      case 'meow': { // a small female cat: "mi-a-ow", the pitch up and over, the mouth opening and closing (two formants)
        const t0 = ctx.currentTime, k = 0.9 + Math.random() * 0.22, d = 0.42 + Math.random() * 0.22, f0 = 640 * k
        const o = ctx.createOscillator(), f1 = biq('bandpass', 1000, 3.5), f2 = biq('bandpass', 2500, 5), e = gain(0), mix = gain(1)
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 0.82, t0); o.frequency.linearRampToValueAtTime(f0 * 1.22, t0 + d * 0.35); o.frequency.linearRampToValueAtTime(f0 * 1.1, t0 + d * 0.6); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t0 + d)
        f1.frequency.setValueAtTime(700, t0); f1.frequency.linearRampToValueAtTime(1500 * k, t0 + d * 0.45); f1.frequency.linearRampToValueAtTime(800, t0 + d)
        f2.frequency.setValueAtTime(2900 * k, t0); f2.frequency.linearRampToValueAtTime(3300 * k, t0 + d * 0.3); f2.frequency.linearRampToValueAtTime(1900, t0 + d)
        e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(0.25, t0 + 0.06); e.gain.setValueAtTime(0.25, t0 + d * 0.55); e.gain.setTargetAtTime(0, t0 + d * 0.55, d * 0.16)
        chain(o, f1, mix); chain(o, f2, gain(0.55), mix); chain(o, biq('lowpass', 900, 0.7), gain(0.12), mix); chain(mix, e, bus.self.in)
        o.start(t0); o.stop(t0 + d + 0.5); o.onended = () => e.disconnect()
        break
      }
      case 'thanks': {
        const boy = p.who === 'boy'
        if (!say(boy ? ['Danke!', 'Thanks!'] : ['Danke sch\u00f6n!', 'Thank you!'], { pitch: boy ? 1.7 : 1.1, rate: boy ? 1.08 : 0.98, female: true, volume: 0.75 }) && boy) {
          tone(bus.self, { f: 784, a: 0.01, hold: 0.06, d: 0.2, g: 0.04 }); tone(bus.self, { t: 0.16, f: 1046.5, a: 0.01, hold: 0.1, d: 0.4, g: 0.045 }) // no voice: a soft "ta-da"
        }
        break
      }
      case 'tableFold': burst(bus.self, { f: 2300, q: 2, d: 0.012, g: 0.12, a: 0.001 }); tone(bus.self, { f: 900, f2: 600, d: 0.025, g: 0.05, type: 'triangle' }); burst(bus.self, { t: 0.07, f: 1500, q: 1.5, d: 0.02, g: 0.07 }); break
      case 'step': {
        const g = 0.5 + Math.random() * 0.5
        if (p.surface === 'metal') { tone(bus.self, { f: 170, f2: 110, d: 0.06, g: 0.07 * g }); burst(bus.self, { f: 1500, q: 1.2, d: 0.03, g: 0.05 * g }); ring(bus.self, 0, [540 + Math.random() * 60, 912], 0.12, 0.012 * g) }
        else if (p.surface === 'floor') { tone(bus.self, { f: 130, f2: 80, d: 0.06, g: 0.06 * g }); burst(bus.self, { type: 'lowpass', f: 700, q: 0.6, d: 0.04, g: 0.05 * g, pink: true }) }
        else { burst(bus.self, { f: 1700 + Math.random() * 600, q: 0.7, a: 0.004, d: 0.07, g: 0.05 * g }); burst(bus.self, { t: 0.05 + Math.random() * 0.03, f: 2600, q: 0.8, a: 0.004, d: 0.06, g: 0.035 * g }); burst(bus.self, { type: 'lowpass', f: 300, q: 0.6, d: 0.05, g: 0.06 * g, pink: true }) }
        break
      }
      case 'door': // the cab door: latch, then the leaf against its seal (closing) or the handle springing back (opening)
        burst(bus.self, { f: 2300, q: 1.5, d: 0.018, g: 0.14, a: 0.001 }); tone(bus.self, { f: 380, f2: 240, d: 0.04, g: 0.08, type: 'triangle' })
        if (p.open) burst(bus.self, { t: 0.12, f: 1500, q: 1.5, d: 0.02, g: 0.06 })
        else { tone(bus.self, { t: 0.02, f: 95, f2: 55, d: 0.16, g: 0.18 }); burst(bus.self, { t: 0.02, type: 'lowpass', f: 600, q: 0.6, d: 0.08, g: 0.2, pink: true }) }
        break
      case 'control': {
        if (!cabAudible(p.cab) && p.id !== 'battery') break
        const b = bus.cab
        switch (p.id) {
          case 'throttle': case 'trainBrake': case 'locoBrake': case 'afbSpeed':
            if (now - mem.lastTick > 0.07) { mem.lastTick = now; V.leverTick(b, p.id === 'trainBrake' ? 1.3 : 1) } break
          case 'battery': tone(b, { f: 190, f2: 95, d: 0.06, g: 0.22 }); burst(b, { f: 2100, q: 1.2, d: 0.02, g: 0.2 }); break
          case 'deskKey': V.switchClick(b, 0.7); V.switchClick(b, 0.9, 0.09); break
          case 'reverser': burst(b, { f: 1500, q: 1.5, d: 0.02, g: 0.16 }); tone(b, { f: 300, f2: 200, d: 0.03, g: 0.1 }); break
          case 'emergencyStop': tone(b, { f: 150, f2: 75, d: 0.08, g: 0.3 }); burst(b, { f: 1100, q: 0.9, d: 0.04, g: 0.3 }); V.switchClick(b, 1, 0.03); break
          case 'sifaPedal': case 'hornHigh': case 'hornLow': case 'sander': burst(b, { type: 'lowpass', f: 650, q: 0.7, d: 0.03, g: 0.1 }); break
          default: V.switchClick(b, 1)
        }
        break
      }
    }
  }
  /** Coach public address: a three-tone chime, then (if the browser has a German voice) the next stop. */
  function announce(name, left, level) {
    const notes = [587.3, 740, 880]
    for (let i = 0; i < 3; i++) { const t = i * 0.34; tone(bus.saloon, { t, f: notes[i], a: 0.008, hold: 0.05, d: 0.9, g: 0.1 * level }); tone(bus.saloon, { t, f: notes[i] * 2, a: 0.006, d: 0.4, g: 0.024 * level }); tone(bus.saloon, { t, f: notes[i] * 3.01, a: 0.004, d: 0.2, g: 0.01 * level }) }
    say([`N\u00e4chster Halt: ${name}. Ausstieg in Fahrtrichtung ${left ? 'links' : 'rechts'}.`, null], { rate: 0.92, volume: 0.6 * level, delay: 1700, coachOnly: true, austrian: true })
  }
  /** Speak with the browser's voice: texts = [German, English or null]. Returns false when there is no voice (or speech is off). */
  function say(texts, o) {
    if (!opts.speech || mem.outV <= 0.01) return false
    const synth = window.speechSynthesis, voices = synth.getVoices()
    const fem = q => !/male|markus|martin|yannick|viktor|stefan|hans|daniel|reed|eddy|rocko|grandpa|ralph|fred|albert|bruce|junior|tom|alex|aaron|arthur|gordon/i.test(q.name) || /female/i.test(q.name)
    const pick = re => { const l = voices.filter(q => re.test(q.lang)); return (o.female && l.find(fem)) || l[0] }
    let voice = (o.austrian && pick(/^de[-_]AT/i)) || pick(/^de/i), text = texts[0]
    if (!voice && texts[1]) { voice = pick(/^en/i); text = texts[1] }
    if (!voice) return false
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice; u.lang = voice.lang; u.rate = o.rate || 1; u.pitch = o.pitch || 1; u.volume = clamp((o.volume ?? 0.7) * mem.outV, 0, 1)
    if (o.delay) setTimeout(() => { if (!o.coachOnly || mem.wasCoach) synth.speak(u) }, o.delay); else synth.speak(u)
    return true
  }
  if (opts.speech) { try { window.speechSynthesis.getVoices() } catch (e) { opts.speech = false } } // voices load lazily: ask once now
  /** Transformer inrush: for a few supply periods the core saturates one way round: a strong 16.7 Hz-based buzz dying away. */
  function inrush() {
    const t0 = ctx.currentTime + 0.05, o = ctx.createOscillator(), g = gain(0), lp = biq('lowpass', 520, 0.6)
    o.setPeriodicWave(inrushWave); o.frequency.value = 50 / 3
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.5, t0 + 0.02); g.gain.setTargetAtTime(0, t0 + 0.04, 0.16)
    chain(o, lp, g, bus.under.in); o.start(t0); o.stop(t0 + 1.2); o.onended = () => g.disconnect()
  }
  const inrushWave = wave([0.5, 1, 0.75, 0.85, 0.55, 0.6, 0.45, 0.4, 0.3, 0.3, 0.2, 0.2, 0.14, 0.12, 0.1, 0.08])

  // ---------------------------------------------------------------------------------------------- per-frame steering
  function update(state, dt, persp) {
    now = ctx.currentTime
    if (!(dt > 0)) dt = 1 / 60
    if (dt > 0.25) dt = 0.25
    mem.t += dt
    const v = state.speedKmh || 0, vms = Math.abs(state.speed ?? v / 3.6), te = state.te || 0
    const load = clamp(Math.abs(te) / 300, 0, 1)
    const bpNow = state.brakePipe ?? 5, bcNow = state.brakeCyl ?? 0
    if (!mem.init) { mem.init = true; mem.bp = bpNow; mem.bc = bcNow; mem.battery = !!state.batteryOn; mem.compOn = !!state.compressorOn; mem.sEq = sEquivalent(state.pos) }

    // ---- where the listener is
    const inside = persp.inside || null, dist = Math.max(0, persp.distance ?? 8), side = persp.side < 0 ? -1 : 1
    mem.listenerCab = side > 0 ? 1 : 2; mem.inside = inside
    const act = state.activeCab || 0
    const deskHere = inside === 'cab' && (act === 0 || act === mem.listenerCab)
    // where the loco is (4 times a second): curvature for the flange squeal, tunnel and bridge when the caller gives none
    mem.curvT -= dt
    if (mem.curvT <= 0) {
      mem.curvT = 0.25
      const pos = state.pos
      mem.curv = pos && vms > 0.5 ? Math.abs(trackPose(pos.edge, pos.s).k) : 0
      if (persp.tunnel === undefined) mem.ownTunnel = pos ? clamp(tunnelDepth(pos.edge, pos.s) / 60, 0, 1) : 0
      if (persp.bridge === undefined) { const b = pos ? bridgeAt(pos.edge, pos.s) : null; mem.ownBridge = b ? b.kind : null }
    }
    const tun = clamp(persp.tunnel !== undefined ? +persp.tunnel || 0 : inside ? mem.ownTunnel : 0, 0, 1)
    const bridge = persp.bridge !== undefined ? persp.bridge : mem.ownBridge
    const open = 1 - tun
    let att = 1, airLp = TOP
    if (!inside) { att = Math.pow(5 / Math.max(5, dist), 1 - 0.45 * tun); airLp = clamp(20000 / (1 + dist / 110), 700, TOP) } // a bore carries sound far
    const TP = 0.12, boom = 1 + 0.25 * tun
    if (inside === 'cab') {
      to(bus.cab.g, deskHere ? 1 : 0.04, TP); to(bus.cab.f, deskHere ? TOP : 700, TP)
      to(bus.mach.g, 0.2, TP); to(bus.mach.f, 650, TP); to(bus.under.g, 0.33 * boom, TP); to(bus.under.f, 480, TP)
      to(bus.roof.g, 0.28, TP); to(bus.roof.f, 900, TP); to(bus.horn.g, 0.4, TP); to(bus.horn.f, 1800, TP)
      to(bus.door.g, 0.04, TP); to(bus.door.f, 600, TP); to(bus.saloon.g, 0, TP); to(bus.train.g, 0.14 * boom, TP); to(bus.train.f, 420, TP); to(bus.amb.g, 0.09 * open, 0.3); to(bus.amb.f, 700, TP); to(bus.wind.g, 0.5, TP); to(bus.wind.f, 420, TP); to(echoH, 0.06 * open, TP)
    } else if (inside === 'coach') {
      // a modern long-distance coach: hushed. The rake's rolling comes up through the floor (more over a bogie), the
      // locomotive is a faint whine from the next coach only, and through an open door in a vestibule the outside comes in.
      const cz = persp.coachPos, az = cz === undefined || cz === null ? 6 : Math.abs(cz)
      const bog = Math.exp(-((az - 9.5) / 3.2) * ((az - 9.5) / 3.2)), vest = sm(9.2, 11.6, az)
      const D = state.doors, o = D ? Math.max(D.left || 0, D.right || 0, D.trackLeft || 0, D.trackRight || 0) : 0
      const out = o * (0.2 + 0.8 * vest), near = 30 / Math.max(30, dist), far = 12 / Math.max(12, dist)
      mem.vest = vest
      to(bus.cab.g, 0, TP)
      to(bus.mach.g, 0.012 * near + 0.5 * out * far, TP); to(bus.mach.f, 500 + 5000 * out, TP)
      to(bus.under.g, 0.05 * near * boom + 0.35 * out * far, TP); to(bus.under.f, 900 + 5000 * out, TP)
      to(bus.roof.g, 0.02 * near + 0.3 * out * far, TP); to(bus.roof.f, 800 + 4000 * out, TP); to(bus.horn.g, 0.14 * near + 0.5 * out * near, TP); to(bus.horn.f, 1200 + 3000 * out, TP)
      to(bus.train.g, (0.09 + 0.07 * bog + 0.04 * vest) * boom + 0.3 * out, TP); to(bus.train.f, 240 + 140 * bog + 250 * vest + 2500 * out, TP)
      to(bus.door.g, 0.25 + 0.75 * vest, TP); to(bus.door.f, 3000 + (TOP - 3000) * vest, TP); to(bus.saloon.g, 1, TP)
      to(bus.amb.g, (0.03 + 0.75 * out) * open, 0.3); to(bus.amb.f, 600 + (TOP - 600) * out, 0.3)
      to(bus.wind.g, 0.06 + 0.22 * sm(90, 175, v), 0.3); to(bus.wind.f, 600, TP); to(echoH, (0.03 + 0.3 * out) * open, TP)
    } else if (inside === 'machineRoom') {
      to(bus.cab.g, 0.05, TP); to(bus.cab.f, 900, TP)
      to(bus.mach.g, 1, TP); to(bus.mach.f, TOP, TP); to(bus.under.g, 0.42 * boom, TP); to(bus.under.f, 800, TP)
      to(bus.roof.g, 0.32, TP); to(bus.roof.f, 1200, TP); to(bus.horn.g, 0.25, TP); to(bus.horn.f, 1100, TP)
      to(bus.door.g, 0, TP); to(bus.saloon.g, 0, TP); to(bus.train.g, 0.2 * boom, TP); to(bus.train.f, 600, TP); to(bus.amb.g, 0.01 * open, 0.3); to(bus.amb.f, 400, TP); to(bus.wind.g, 0.15, TP); to(bus.wind.f, 300, TP); to(echoH, 0.02 * open, TP)
    } else {
      // an end-on listener is nearer to the horns and the pantograph of that end
      const hz = (state.direction || (act === 2 ? -1 : 1)) * 8.6, dh = Math.max(3, Math.sqrt(dist * dist + hz * hz - 1.4 * dist * hz * side))
      const attH = Math.min(1, 6 / dh)
      to(bus.cab.g, 0.06 * att, TP); to(bus.cab.f, Math.min(1600, airLp), TP)
      to(bus.mach.g, 0.5 * att, TP); to(bus.mach.f, Math.min(6000, airLp), TP); to(bus.under.g, att * (1 + 0.15 * tun), TP); to(bus.under.f, airLp, TP)
      to(bus.roof.g, att, TP); to(bus.roof.f, airLp, TP); to(bus.horn.g, attH, TP); to(bus.horn.f, airLp, TP)
      to(bus.door.g, 0.9 * att, TP); to(bus.door.f, airLp, TP); to(bus.saloon.g, 0, TP); to(bus.train.g, 0.9 * att, TP); to(bus.train.f, airLp, TP); to(bus.amb.g, open, 0.3); to(bus.amb.f, TOP, TP); to(bus.wind.g, 1, TP); to(bus.wind.f, Math.min(8000, TOP), TP); to(echoH, (0.5 * Math.min(1, 40 / Math.max(40, dh)) + 0.12 * attH) * open, TP)
    }
    // ---- tunnel, bridge, level crossing
    to(tunnel.send, inside === 'cab' ? 0.6 * tun : inside === 'coach' ? 0.35 * tun : tun, 0.25)
    to(tunnel.rumble, 0.4 * tun * Math.pow(clamp(v / 160, 0, 1.2), 1.2), 0.3)
    if (inside && v > 25 && (mem.tun <= 0.02) !== (tun <= 0.02)) { // the pressure wave at the portal: "whoomp"
      const g = clamp(v / 120, 0.3, 1.1) * (inside === 'coach' ? 0.55 : 1)
      tone(bus.self, { f: 58, f2: 30, a: 0.07, d: 0.55, g: 0.22 * g }); burst(bus.self, { pink: true, type: 'lowpass', f: 320, f2: 110, q: 0.7, a: 0.09, hold: 0.08, d: 0.6, g: 0.3 * g })
    }
    mem.tun = tun
    truss.mix += ((bridge === 'truss' ? 1 : 0) - truss.mix) * Math.min(1, dt / 0.35); truss.arch += ((bridge === 'arch' ? 1 : 0) - truss.arch) * Math.min(1, dt / 0.5)
    to(truss.f, Math.max(0.2, vms / 5.2), 0.05); to(truss.g, truss.mix > 0.01 ? 1.9 * truss.mix * Math.pow(clamp(v / 160, 0, 1.2), 0.9) * sm(0.5, 6, v) : 0, 0.1)
    to(bell.g, inside === 'machineRoom' ? 0 : 0.16 * clamp(+persp.crossing || 0, 0, 1), 0.2)

    // ---- 110 V side
    if (!!state.batteryOn !== mem.battery) { mem.battery = !!state.batteryOn; if (now - mem.lastRelay > 0.25) { V.contactor(bus.mach, 1); V.contactor(bus.cab, 0.35) } }
    { const on = state.auxCompressorOn ? 1 : 0; auxc.rate += (on - auxc.rate) * Math.min(1, dt / (on ? 0.18 : 0.3))
      to(auxc.f, 8 + 40 * auxc.rate, 0.03); to(auxc.fw, 80 + 520 * auxc.rate, 0.03); to(auxc.g, auxc.rate > 0.02 ? 0.22 * auxc.rate : 0, 0.04) }

    // ---- high voltage side
    const trOn = state.transformerOn ?? state.mcbClosed
    to(hum.g, trOn ? 0.085 * (0.75 + 0.5 * load) : 0, trOn ? 0.08 : 0.05)
    to(conv.g, state.auxConverterOn ? 0.016 : 0, 0.25)
    { const x = state.fans ? state.fans.cooling || 0 : 0, x2 = x * x, f = 18 + 272 * x
      to(fans.bp, 240 + 640 * x); to(fans.gA, 0.55 * x2); to(fans.gB, 0.11 * x2 * x); to(fans.gT, 0.035 * x2)
      to(fans.f1, f); to(fans.f2, f * 1.017); to(fans.f3, f * 2) }
    { const x = state.fans ? state.fans.motorBlowers || 0 : 0, x2 = x * x
      to(blow.bp, 380 + 1500 * x); to(blow.gN, 0.2 * x2); to(blow.gT, 0.016 * x2); to(blow.f, 30 + 490 * x) }
    { const on = !!state.compressorOn
      if (on !== mem.compOn) { mem.compOn = on; if (!on) { V.purge(bus.under, 0.7, 0.9); V.purge(bus.mach, 0.4, 0.9) } }
      comp.rate += ((on ? 1 : 0) - comp.rate) * Math.min(1, dt / (on ? 0.45 : 0.6))
      const f = 2 + 22.5 * comp.rate
      to(comp.f, f, 0.03); to(comp.fh, f / 2, 0.03); to(comp.fm, f * 2, 0.03); to(comp.fw, f * 30, 0.03); to(comp.g, comp.rate > 0.02 ? 0.15 * Math.min(1, comp.rate * 1.5) : 0, 0.05) }

    // ---- pantographs
    { let move = 0, up = 0, dn = 0, contact = false
      const ps = state.panto
      if (ps) for (let i = 0; i < 2; i++) {
        const h = ps[i] ? ps[i].h || 0 : 0, was = panto.init ? panto.prevH[i] : h, d = (h - was) / dt
        if (Math.abs(d) > move) move = Math.abs(d)
        if (d > 0.005) up = 1; else if (d < -0.005) dn = 1
        if (was > 0.03 && h <= 0.03 && d < 0) { tone(bus.roof, { f: 140, f2: 70, d: 0.1, g: 0.3 }); burst(bus.roof, { f: 800, q: 1, d: 0.05, g: 0.25 }); ring(bus.roof, 0, [410, 690], 0.2, 0.04) } // back on its rests
        panto.prevH[i] = h; if (ps[i] && ps[i].contact) contact = true
      }
      panto.init = true
      const m = clamp(move / 0.12, 0, 1)
      to(panto.mg, 0.23 * m, 0.08); to(panto.g, up ? 0.045 : dn ? 0.09 * m : 0, 0.1); to(panto.f, dn ? 2800 : 4300, 0.1)
      to(panto.sg, contact ? 0.03 * Math.pow(v / 160, 1.6) : 0, 0.2) }

    // ---- traction
    const slip = clamp(state.wheelSlip || 0, 0, 1)
    { const f1 = Math.max(0.4, v * HZ_PER_KMH * (1 + 0.35 * slip) + 0.9 * te / 300 + 6 * slip)
      if (trac.pat < PATTERNS.length - 1 && f1 > PATTERNS[trac.pat].max) trac.pat++
      else if (trac.pat > 0 && f1 < PATTERNS[trac.pat - 1].max * 0.94) trac.pat--
      const n = PATTERNS[trac.pat].n, fc = n ? n * f1 : ASYNC_CARRIER
      trac.brake += ((te < -1 ? 1 : 0) - trac.brake) * Math.min(1, dt / 0.2)
      const bm = trac.brake, A = load > 0.004 ? Math.pow(load, 0.55) : 0, FT = 0.018
      to(trac.o[0], Math.max(20, fc - 2 * f1), FT); to(trac.o[1], fc + 2 * f1, FT); to(trac.o[2], 2 * fc - f1, FT); to(trac.o[3], 2 * fc + f1, FT)
      to(trac.o[4], Math.max(20, fc - 4 * f1), FT); to(trac.o[5], fc + 4 * f1, FT)
      for (let i = 0; i < 6; i++) to(trac.g[i], 0.32 * (TR_W[i] + (BR_W[i] - TR_W[i]) * bm), 0.1)
      to(trac.sum, 0.17 * A, 0.07)
      to(trac.gr, Math.max(8, 6 * f1), FT); to(trac.grl, clamp(30 * f1, 120, 1500), 0.05); to(trac.grg, 0.7 * (1 - 0.6 * bm) * (1 - sm(18, 55, f1)), 0.1)
      const fg = Math.max(10, v * MESH_PER_KMH)
      to(trac.ge, fg, 0.03); to(trac.ge2, fg * 2, 0.03); to(trac.geg, v > 1 ? 0.05 * Math.pow(v / 160, 0.8) * (0.3 + 0.7 * load) : 0, 0.1) }

    // ---- rolling
    { const x = clamp(v / 160, 0, 1.2)
      const ar = truss.arch // on the stone viaduct: harder (no soft formation under the ballast) and more open
      to(roll.bp, (170 + 5.2 * v) * (1 + 0.3 * ar)); to(roll.g, 0.75 * Math.pow(x, 1.4) * (1 + 0.2 * ar), 0.1); to(roll.lp, 70 + 0.9 * v); to(roll.g2, 0.7 * x * (1 - 0.25 * ar), 0.1)
      to(roll.g3, 0.1 * x * x * (1 + 0.9 * ar) + 0.12 * slip, 0.1); to(roll.sl, Math.max(4, vms / 0.6), 0.05); to(roll.g4, vms > 2 ? 0.03 * Math.min(1, x * 2) : 0, 0.15)
      to(roll.sag, state.sanding ? 0.12 : 0, 0.05)
      // rail joints of the turnout: every wheelset over every joint
      const sEq = sEquivalent(state.pos), prev = mem.sEq
      if (sEq !== prev && Math.abs(sEq - prev) < 20 && vms > 0.3 && sEq > POINTS_ZONE[0] - 12 && sEq < POINTS_ZONE[1] + 12) {
        const g = clamp(vms / 11, 0.25, 0.85)
        for (let j = 0; j < JOINTS.length; j++) for (let a = 0; a < 4; a++) {
          const x0 = prev + AXLES[a] - JOINTS[j][0], x1 = sEq + AXLES[a] - JOINTS[j][0]
          if ((x0 < 0) !== (x1 < 0)) V.railJoint(bus.under, g * JOINTS[j][1], j === 1)
        }
      }
      mem.sEq = sEq
      // flange squeal in the 300 m curves (turnout, spur, the turning tunnel) at low and medium speed: it comes and goes
      const sq = mem.curv > 1 / 340 ? sm(3, 9, v) * (1 - sm(60, 85, v)) : 0
      mem.squealWob = Math.sin(mem.t * 0.9) * Math.sin(mem.t * 0.37 + 1)
      to(roll.flg, sq * (0.25 + 1.1 * Math.max(0, mem.squealWob * 1.5 - 0.3)), 0.15); to(roll.flf, 3100 + 60 * Math.sin(mem.t * 2.3), 0.1); to(roll.flf2, 4350 + 80 * Math.sin(mem.t * 1.7), 0.1) }
    { const va = inside ? vms : Math.abs(persp.speedOfListener || 0), x = clamp(va / 45, 0, 1.2); to(wind.lp, 250 + 14 * va, 0.2); to(wind.g, 0.5 * x * x, 0.2) }

    // ---- air and friction brake
    { const k = Math.min(1, dt / 0.12)
      air.dBp += ((bpNow - mem.bp) / dt - air.dBp) * k; air.dBc += ((bcNow - mem.bc) / dt - air.dBc) * k
      const ex = air.dBp < -0.012 ? -air.dBp : 0, fill = air.dBp > 0.012 ? air.dBp : 0
      to(air.bpEx.g, Math.min(0.42, 0.13 * Math.sqrt(ex / 0.3)), 0.05); to(air.bpEx.f, ex > 1.2 ? 1900 : 2800, 0.08)
      to(air.bpFill.g, Math.min(0.16, 0.09 * Math.sqrt(fill / 0.3)), 0.07)
      const bin = air.dBc > 0.02 ? air.dBc : 0, bex = air.dBc < -0.02 ? -air.dBc : 0
      to(air.bcIn.g, Math.min(0.14, 0.07 * Math.sqrt(bin)), 0.05); to(air.bcEx.g, Math.min(0.2, 0.11 * Math.sqrt(bex)), 0.05)
      if (mem.bc < 0.25 && bcNow >= 0.25) V.padClunk(bus.under, 1)
      else if (mem.bc > 0.12 && bcNow <= 0.12) V.padRelease(bus.under, 1)
      mem.bp = bpNow; mem.bc = bcNow
      const rk = state.rake // a coupled train's blocks add to the loco's own grinding and squeal
      const p = clamp(bcNow / 3.8, 0, 1) + (state.parkingBrakeApplied && vms > 0.05 ? 0.5 : 0) + (rk && rk.coupled ? 0.6 * clamp((rk.brakeCyl || 0) / 3.8, 0, 1) : 0)
      const low = sm(0.15, 1.5, v) * (1 - sm(7, 18, v))
      to(fric.g, 0.22 * p * low, 0.08); to(fric.sg, 1.6 * p * sm(0.2, 1.2, v) * (1 - sm(4, 9, v)), 0.12)
      to(fric.s1, 2150 + 50 * Math.sin(mem.t * 3.1), 0.1); to(fric.s2, 3320 + 70 * Math.sin(mem.t * 2.2 + 1), 0.1)
      to(fric.rg, 0.16 * p * clamp(v / 60, 0, 1), 0.1) }

    // ---- the rake and its doors
    { const rk = state.rake
      if (rk) {
        const coupled = !!rk.coupled; mem.coupled = coupled
        const rbc = rk.brakeCyl || 0, rbp = rk.brakePipe ?? 5, rv = Math.abs(rk.speed ?? (coupled ? state.speed || 0 : 0)), rkm = rv * 3.6, x = clamp(rkm / 160, 0, 1.2)
        const rs = sEquivalent(rk.pos)
        if (!mem.rakeInit) { mem.rakeInit = true; mem.rbc = rbc; mem.rbp = rbp; mem.rsEq = rs }
        to(rake.bp, 190 + 5 * rkm); to(rake.g, 1.1 * Math.pow(x, 1.4), 0.1); to(rake.lp, 75 + 0.9 * rkm); to(rake.g2, 0.9 * x, 0.1)
        const k = Math.min(1, dt / 0.15)
        rake.dBc += ((rbc - mem.rbc) / dt - rake.dBc) * k; rake.dBp += ((rbp - mem.rbp) / dt - rake.dBp) * k
        const mv = Math.abs(rake.dBc) > 0.02 ? Math.abs(rake.dBc) : 0, fill = rake.dBp > 0.012 ? rake.dBp : 0
        to(rake.ag, Math.min(0.22, 0.1 * Math.sqrt(mv) + 0.1 * Math.sqrt(fill / 0.3)), 0.06); to(rake.af, rake.dBc < -0.02 ? 3300 : fill && !mv ? 1400 : 2000, 0.1)
        if (mem.rbc < 0.25 && rbc >= 0.25) V.padClunk(bus.train, 0.8); else if (mem.rbc > 0.12 && rbc <= 0.12) V.padRelease(bus.train, 0.8)
        mem.rbc = rbc; mem.rbp = rbp
        // the coaches' wheelsets over the turnout's joints: five more pairs of double clacks
        if (rs !== mem.rsEq && Math.abs(rs - mem.rsEq) < 20 && rv > 0.3 && rs > POINTS_ZONE[0] - 6 && rs < POINTS_ZONE[1] + 140) {
          const g = clamp(rv / 11, 0.25, 0.85) * 0.6
          for (let j = 0; j < JOINTS.length; j++) for (let a = 0; a < RAKE_AXLES.length; a++) {
            const x0 = mem.rsEq + RAKE_AXLES[a] - JOINTS[j][0], x1 = rs + RAKE_AXLES[a] - JOINTS[j][0]
            if ((x0 < 0) !== (x1 < 0)) V.railJoint(bus.train, g * JOINTS[j][1], j === 1)
          }
        }
        mem.rsEq = rs
      } else { to(rake.g, 0, 0.2); to(rake.g2, 0, 0.2); to(rake.ag, 0, 0.1) }
      const d = state.doors
      if (d) { const o = Math.max(d.left || 0, d.right || 0), sp = Math.abs(o - mem.door) / dt
        to(rake.mg, 0.05 * clamp(sp / 0.2, 0, 1), 0.06); to(rake.mf, o > mem.door ? 176 : 158, 0.1)
        if (mem.door <= 0.002 && o > 0.002) { tone(bus.door, { f: 988, a: 0.01, hold: 0.12, d: 0.25, g: 0.05 }); tone(bus.door, { t: 0.22, f: 784, a: 0.01, hold: 0.16, d: 0.4, g: 0.05 }); V.hiss(bus.door, 0.05, 0.3, 3000, 0.3) } // release chime, the plug doors unseal
        else if (mem.door > 0.02 && o <= 0.02) for (let i = 0; i < 3; i++) V.doorThud(bus.door, i * 0.09 + Math.random() * 0.04, 1 - i * 0.25)
        mem.door = o } }

    // ---- coach interior, washroom, passenger alarm, announcements
    { const rk = state.rake, on = rk ? !!rk.coupled && !!state.auxConverterOn : !!state.auxConverterOn
      to(hvac.g, on ? 0.055 : 0, 0.9); to(hvac.hum, on ? 0.0045 : 0, 0.9)
      if (wash.tapT > 0) wash.tapT -= dt; if (wash.dryT > 0) wash.dryT -= dt
      to(wash.tap, wash.tapT > 0 ? 0.08 : 0, 0.05); to(wash.dry, wash.dryT > 0 ? 0.2 : 0, wash.dryT > 0 ? 0.12 : 0.25); to(wash.dryF, wash.dryT > 0 ? 430 : 120, wash.dryT > 0 ? 0.15 : 0.4)
      to(purr.g, purr.on && inside === 'coach' ? 0.13 : 0, 0.1)
      const pa = state.passengerAlarm; to(palarm.g, pa && pa !== 'braking' ? 0.075 : 0, 0.02)
      const stn = state.station, coach = inside === 'coach'
      if (stn && stn.id) {
        if (stn.id !== mem.annId) { mem.annId = stn.id; mem.annDone = false }
        if (stn.atPlatform) mem.annDone = true
        else if (!mem.annDone && v > 10 && stn.distance < 900 && stn.distance > 150) {
          mem.annDone = true
          if (coach) { // "Naechster Halt": towards which side, as the passengers face the direction of travel
            const side = (+stn.side || (stn.side === 'left' ? -1 : 1)) * (state.activeCab === 2 ? -1 : 1) * (state.speed < 0 ? -1 : 1)
            announce(stn.name, side < 0, 1 - 0.65 * mem.vest)
          }
        }
      }
      if (mem.wasCoach && !coach && opts.speech) window.speechSynthesis.cancel()
      mem.wasCoach = coach }

    // ---- horns, Sifa, wiper
    const hs = state.horn
    setHorn(horns[0], !!(hs && hs.high)); setHorn(horns[1], !!(hs && hs.low))
    { const s = state.sifa; to(sifa.g, s && s.stage >= 2 && !s.isolated ? 0.085 : 0, 0.012) }
    if (state.wiper) {
      mem.wiperT -= dt
      if (mem.wiperT <= 0 && deskHere) { mem.wiperT = state.wiper === 2 ? 1.35 : 4.5
        burst(bus.cab, { pink: true, f: 520, f2: 1500, q: 1.3, a: 0.12, hold: 0.1, d: 0.25, g: 0.035 }); burst(bus.cab, { t: 0.62, pink: true, f: 1500, f2: 520, q: 1.3, a: 0.12, hold: 0.1, d: 0.25, g: 0.035 })
        tone(bus.cab, { f: 96, a: 0.05, hold: 1.0, d: 0.1, g: 0.012, type: 'triangle' }) }
    } else mem.wiperT = 0

    // ---- ambience
    amb.t += dt
    { const gust = 0.5 + 0.3 * Math.sin(amb.t * 0.21) + 0.2 * Math.sin(amb.t * 0.083 + 1.3) + 0.12 * Math.sin(amb.t * 0.57 + 0.4), g2 = gust * gust
      to(amb.g, 0.028 + 0.1 * g2, 0.5); to(amb.bp, 480 + 500 * gust, 0.5); to(amb.lg, 0.005 + 0.038 * g2 * gust, 0.4)
      amb.next -= dt
      if (amb.next <= 0) { amb.next = 7 + Math.random() * 16
        if (inside !== 'machineRoom') { const r = Math.random(), far = 0.35 + Math.random() * 0.65
          if (r < 0.45) V.crow(amb.bird, 0.028 * far); else if (r < 0.75) V.woodpecker(amb.bird, 0.016 * far); else V.tit(amb.bird, 0.008 * far) } } }
  }
  function sEquivalent(pos) { if (!pos) return -1e6; return pos.edge === 'spur' ? JUNCTION_S - (SPUR_LENGTH - pos.s) : pos.s }

  return { update, event, setOut(v) { now = ctx.currentTime; mem.outV = v; to(outH, v, 0.03) } }
}
