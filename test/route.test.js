import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim } from '../src/sim/loco.js'
import { PLACES, LIMITS, POINTS_ZONE, JUNCTION_S, SPUR_LENGTH, MAIN_LENGTH } from '../src/sim/track.js'
import { readySim, runUntil, recorder, tapSifa, must, DT } from './_helpers.js'

/** Drive in the set direction at up to `kmh` until pred, then stop with the train brake. */
function run(sim, kmh, pred, max = 300) {
  const s = sim.state
  must(sim.set('trainBrake', 0))
  runUntil(sim, () => s.brakePipe > 4.8, 30)
  must(sim.set('throttle', 0))
  must(sim.set('afbSpeed', kmh))
  must(sim.set('throttle', 0.3))
  runUntil(sim, pred, max, DT, () => { if (s.sifa.timer > 20) tapSifa(sim) })
}
function stop(sim) {
  const s = sim.state
  sim.set('throttle', 0)
  sim.set('trainBrake', 1)
  if (s.speed !== 0) runUntil(sim, () => s.speed === 0, 120)
  sim.step(0.5)
}

test('starts on the spur at the depot, cab 1 facing east', () => {
  const sim = new LocoSim()
  const s = sim.state
  assert.deepEqual(s.pos, PLACES.locoStart)
  assert.equal(s.points, 'main')
  assert.equal(s.speedLimit, 20)
  assert.equal(s.pointsLocked, false)
  assert.equal(s.speed, 0)
})

test('out of the depot onto the main line, and back to the depot road with the points set to spur', () => {
  const sim = readySim()
  const s = sim.state
  const rec = recorder(sim)
  must(sim.setPoints('spur'))
  assert.equal(rec.first('points')[1].to, 'spur')

  run(sim, 25, () => s.pos.edge === 'main' && s.pos.s > POINTS_ZONE[1] + 40)
  assert.ok(s.speed > 0, 'speed is positive towards cab 1 (east)')
  stop(sim)
  assert.equal(s.pos.edge, 'main')
  assert.ok(s.pos.s > JUNCTION_S)
  assert.equal(s.emergency, false, 'no run-through: the points lay right')
  assert.equal(s.pointsLocked, false)
  assert.equal(s.speedLimit, 120)
  const out = s.odometer
  assert.ok(Math.abs(out - (SPUR_LENGTH - PLACES.locoStart.s + s.pos.s - JUNCTION_S)) < 0.01, 'odometer = distance along the track')

  // back: reverse from cab 1 (points still towards the depot)
  must(sim.set('reverser', -1))
  assert.equal(s.direction, -1)
  run(sim, 25, () => s.pos.edge === 'spur' && s.pos.s < 150)
  assert.ok(s.speed < 0)
  stop(sim)
  assert.equal(s.pos.edge, 'spur')
  assert.ok(s.pos.s > 60 && s.pos.s < 150, `back on the depot road at s = ${s.pos.s.toFixed(0)}`)
  assert.equal(s.emergency, false)
  assert.equal(rec.count('buffer'), 0)
})

test('with the points set to main a westbound move stays on the main line', () => {
  const sim = readySim({ start: { edge: 'main', s: JUNCTION_S + 150 }, points: 'main' })
  const s = sim.state
  must(sim.set('reverser', -1))
  run(sim, 30, () => s.pos.s < JUNCTION_S - 120)
  stop(sim)
  assert.equal(s.pos.edge, 'main')
  assert.ok(s.pos.s < JUNCTION_S - 120)
})

test('the points are locked while the locomotive stands on them', () => {
  const sim = readySim()
  const s = sim.state
  must(sim.setPoints('spur'))
  let locked = null
  run(sim, 25, () => {
    if (s.pointsLocked && locked === null) locked = s.pos.s
    return s.pos.edge === 'main' && s.pos.s > JUNCTION_S + 5
  })
  stop(sim)
  assert.ok(Math.abs(locked - (SPUR_LENGTH - 30 - 9.5)) < 0.2, 'locked from 9.5 m before the zone')
  assert.equal(s.pointsLocked, true)
  const r = sim.setPoints('main')
  assert.equal(r.ok, false)
  assert.match(r.reason, /locked/i)
  assert.equal(s.points, 'spur')
  assert.equal(sim.set('points', 'main').ok, false, 'the same through set()')
  run(sim, 25, () => s.pos.s > POINTS_ZONE[1] + 12)
  stop(sim)
  assert.equal(s.pointsLocked, false)
  assert.equal(sim.setPoints('main').ok, true)
  assert.equal(s.points, 'main')
  assert.equal(sim.controls.points, 'main')
})

test('a run-through is detected: trailing move from the spur with the points set to main', () => {
  const sim = readySim()
  const s = sim.state
  const rec = recorder(sim)
  assert.equal(s.points, 'main')
  run(sim, 25, () => s.emergency || s.pos.edge === 'main', 200)
  assert.equal(s.emergency, true)
  assert.match(s.emergencyReason, /run through/i)
  assert.ok(Math.abs(s.pos.s + 9.49 - SPUR_LENGTH) < 0.5, 'when the leading end reaches the points')
  const m = rec.first('message', (p) => p.code === 'POINTS_RUN_THROUGH')
  assert.equal(m[1].level, 'fault')
  const forced = rec.first('points', (p) => p.forced)
  assert.equal(forced[1].to, 'spur')
  assert.equal(s.points, 'spur', 'the blades were forced over')
  runUntil(sim, () => s.speed === 0, 60)
  assert.ok(s.odometer < SPUR_LENGTH, 'the emergency brake stopped it')
})

test('a run-through is detected from the main line west with the points set to spur', () => {
  const sim = readySim({ start: { edge: 'main', s: JUNCTION_S - 150 }, points: 'spur' })
  const s = sim.state
  run(sim, 30, () => s.emergency || s.pos.s > JUNCTION_S, 200)
  assert.match(s.emergencyReason, /run through/i)
  assert.equal(s.points, 'main')
})

test('hitting the buffer stop is an event and stops the locomotive', () => {
  const sim = readySim()
  const s = sim.state
  const rec = recorder(sim)
  must(sim.set('reverser', -1))
  must(sim.set('throttle', 0.5))
  runUntil(sim, () => rec.count('buffer') > 0, 120)
  const ev = rec.first('buffer')[1]
  assert.ok(ev.speed > 3, `hit at ${(ev.speed * 3.6).toFixed(0)} km/h`)
  assert.equal(s.speed, 0)
  assert.ok(Math.abs(s.pos.s - (LIMITS.spur[0] + 9.49)) < 1e-9, 'the buffers stand against the buffer stop')
  assert.ok(rec.first('message', (p) => p.code === 'BUFFER_HIT' && p.level === 'fault'))
  assert.equal(s.emergency, true)
  sim.step(5)
  assert.equal(s.speed, 0)
  assert.equal(s.pos.edge, 'spur')
})

test('the east end of the line has a buffer stop too, and the west end cannot be passed', () => {
  const east = readySim({ start: { edge: 'main', s: MAIN_LENGTH - 80 } })
  const rec = recorder(east)
  east.set('throttle', 0.2, 1)
  runUntil(east, () => rec.count('buffer') > 0, 120)
  assert.ok(Math.abs(east.state.pos.s - (LIMITS.main[1] - 9.49)) < 1e-9)

  const west = readySim({ start: { edge: 'main', s: 400 } })
  const s = west.state
  west.set('reverser', -1, 1)
  west.set('sifaIsolate', 1, 1)
  west.set('throttle', 0.5, 1)
  runUntil(west, () => s.emergency, 120)
  assert.match(s.emergencyReason, /End of the line/)
  runUntil(west, () => s.speed === 0, 60)
  assert.ok(s.pos.s > LIMITS.main[0] + 9.49, 'stopped before the limit')
})
