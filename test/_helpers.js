// Shared helpers for the sim tests (not a test file itself).
import { LocoSim } from '../src/sim/loco.js'

export const DT = 1 / 60
/** The light engine alone on the depot road (most tests): no coaches. */
export const LIGHT = { rake: 'none', start: { edge: 'spur', s: 78 } }

/** Step until pred() is true; returns the simulated seconds it took. Throws after `max` seconds. */
export function runUntil(sim, pred, max = 300, dt = DT, each) {
  const t0 = sim.state.t
  while (!pred()) {
    sim.step(dt)
    if (each) each()
    if (sim.state.t - t0 > max) throw new Error(`runUntil: not reached within ${max} s`)
  }
  return sim.state.t - t0
}

/** Tap the Sifa pedal (release and press again), as a driver does. */
export function tapSifa(sim) {
  sim.release('sifaPedal')
  sim.press('sifaPedal')
}

/** A sim brought through the whole start-up by hand, ready to take power, from cab `cab`. */
export function readySim(opts = {}, cab = 1) {
  const sim = new LocoSim({ ...LIGHT, ...opts })
  const s = sim.state
  must(sim.set('battery', 1, cab))
  must(sim.set('deskKey', 1, cab))
  sim.step(8.5)
  must(sim.set('panto', 1, cab))
  runUntil(sim, () => s.panto[0].contact || s.panto[1].contact, 40)
  must(sim.set('mcb', 1, cab))
  runUntil(sim, () => s.mainRes >= 9.5 && s.brakePipe >= 4.95 && (!s.rake.coupled || s.rake.brakePipe >= 4.95), 200)
  must(sim.set('headlights', 1, cab))
  must(sim.set('reverser', 1, cab))
  must(sim.set('parkingBrake', 0, cab))
  sim.step(3)
  if (!s.tractionReady) throw new Error(`readySim: not ready: ${s.tractionInhibit}`)
  return sim
}

export function must(r) {
  if (!r.ok) throw new Error(`refused: ${r.reason}`)
  return r
}

/** Record events by type: { log: [[type, payload]], count(type), first(type) }. */
export function recorder(sim) {
  const log = []
  sim.on('*', (type, payload) => log.push([type, payload, sim.state.t]))
  return {
    log,
    count: (type) => log.filter((e) => e[0] === type).length,
    first: (type, f) => log.find((e) => e[0] === type && (!f || f(e[1]))),
  }
}

/** The whole train (locomotive on the east end of the five coaches), started up and ready to take power. */
export function readyTrain(opts = {}, cab = 1) {
  return readySim({ rake: 'coupled', start: { edge: 'spur', s: 215 }, ...opts }, cab)
}
