import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim, SPEC } from '../src/sim/loco.js'
import { RAKE, STATIONS, JUNCTION_S, SPUR_LENGTH, POINTS_ZONE, MAIN_LENGTH, LIMITS } from '../src/sim/track.js'
import { PROCEDURES, currentStep, stepValue } from '../src/sim/procedures.js'
import { readySim, readyTrain, runUntil, recorder, must, DT } from './_helpers.js'

const HL = 9.49
const MAIN = { start: { edge: 'main', s: 1000 } }
const refused = (r, pattern) => { assert.equal(r.ok, false, 'should be refused'); assert.match(r.reason, pattern) }
const isolate = (sim) => { must(sim.set('sifaIsolate', 1)); return sim }

/** Move the light engine (or the train) at a crawl until pred, then stand. */
function creep(sim, kmh, pred, max = 300) {
  const s = sim.state
  must(sim.set('trainBrake', 0)); must(sim.set('locoBrake', 0))
  runUntil(sim, () => s.brakePipe > 4.8, 60)
  must(sim.set('throttle', 0)); must(sim.set('afbSpeed', kmh)); must(sim.set('throttle', 0.3))
  runUntil(sim, pred, max)
}
function stand(sim) {
  const s = sim.state
  sim.set('throttle', 0); sim.set('afbSpeed', 0)
  sim.set('trainBrake', 1)
  if (s.speed !== 0) runUntil(sim, () => s.speed === 0, 200)
  sim.step(1)
}

test('the train: 347 t, 0 to 100 km/h in a plausible time, inside the power and adhesion limits', () => {
  const sim = isolate(readyTrain(MAIN))
  const s = sim.state
  assert.equal(s.rake.coupled, 'east')
  assert.ok(Math.abs(s.rake.pos.s - (1000 - HL)) < 1e-9)
  const adhesion = SPEC.muDry * SPEC.mass * 9.81 / 1000
  let maxTe = 0, maxP = 0, maxA = 0
  must(sim.set('throttle', 1))
  const t = runUntil(sim, () => s.speedKmh >= 100, 120, DT, () => {
    maxTe = Math.max(maxTe, s.te); maxP = Math.max(maxP, s.power); maxA = Math.max(maxA, s.accel)
    assert.equal(s.rake.speed, s.speed, 'the rake moves with the locomotive')
  })
  assert.ok(t > 36 && t < 50, `0-100 km/h with five coaches in ${t.toFixed(1)} s`)
  assert.ok(maxTe <= adhesion + 1e-6 && maxTe > 250)
  assert.ok(maxP <= 6400 + 1e-6 && maxP > 6300)
  assert.ok(maxA > 0.6 && maxA < 0.85, `acceleration ${maxA.toFixed(2)} m/s2`)
  assert.ok(Math.abs(s.rake.pos.s - (s.pos.s - HL)) < 1e-6, 'and stays coupled behind it')
})

test('the train: full service stop from 120 km/h, coaches on their own distributors, electric brake blended', () => {
  const sim = isolate(readyTrain(MAIN))
  const s = sim.state
  must(sim.set('throttle', 1))
  runUntil(sim, () => s.speedKmh >= 120, 120)
  must(sim.set('throttle', 0))
  sim.step(1)
  must(sim.set('trainBrake', 1))
  const o = s.odometer, t0 = s.t
  let maxD = 0, minTe = 0, cylAt60 = null, rakeAt60 = null, t35 = null
  runUntil(sim, () => s.speed === 0, 120, DT, () => {
    maxD = Math.max(maxD, -s.accel); minTe = Math.min(minTe, s.te)
    if (t35 === null && s.rake.brakeCyl >= 3.5) t35 = s.t - t0
    if (cylAt60 === null && s.speedKmh < 60) { cylAt60 = s.brakeCyl; rakeAt60 = s.rake.brakeCyl }
  })
  const dist = s.odometer - o
  assert.ok(dist > 520 && dist < 800, `stopped in ${dist.toFixed(0)} m`)
  assert.ok(maxD > 0.9 && maxD < 1.15, `deceleration ${maxD.toFixed(2)} m/s2`)
  assert.ok(t35 > 3 && t35 < 6.5, `the coaches' cylinders fill in ${t35.toFixed(1)} s`)
  assert.ok(Math.abs(rakeAt60 - 3.8) < 0.05, "the coaches brake with their own cylinders")
  assert.ok(cylAt60 < 0.3 && minTe < -80, 'the locomotive brakes electrically and holds its own cylinders back')
  sim.step(3)
  assert.ok(s.brakeCyl > 3.7)
  // the direct brake is the locomotive's alone
  must(sim.set('trainBrake', 0))
  runUntil(sim, () => s.rake.brakeCyl === 0 && s.brakeCyl === 0, 60)
  must(sim.set('locoBrake', 1))
  sim.step(4)
  assert.ok(s.brakeCyl > 3.7)
  assert.equal(s.rake.brakeCyl, 0)
})

test('the train: the brake pipe empties and fills more slowly than the light engine, the coaches let go slowly', () => {
  const times = (sim) => {
    const s = sim.state
    must(sim.set('trainBrake', 1))
    const tA = runUntil(sim, () => s.brakePipe <= 3.6, 30)
    sim.step(8)
    must(sim.set('trainBrake', 0))
    const tR = runUntil(sim, () => s.brakePipe >= 4.9, 60)
    return { tA, tR }
  }
  const light = times(readySim(MAIN)), train = times(readyTrain(MAIN))
  assert.ok(light.tR > 1.5 && light.tR < 4, `light engine recharge ${light.tR.toFixed(1)} s`)
  assert.ok(train.tR > 5 && train.tR < 12, `train recharge ${train.tR.toFixed(1)} s`)
  assert.ok(train.tR > 2 * light.tR && train.tA > 1.3 * light.tA)
  const sim = readyTrain(MAIN), s = sim.state
  must(sim.set('trainBrake', 1)); sim.step(8)
  assert.ok(Math.abs(s.rake.brakeCyl - 3.8) < 0.02 && Math.abs(s.rake.brakePipe - 3.5) < 0.02)
  const before = s.mainRes
  must(sim.set('trainBrake', 0))
  const tOff = runUntil(sim, () => s.rake.brakeCyl <= 0.2, 60)
  assert.ok(tOff > 9 && tOff < 20, `coach brakes released after ${tOff.toFixed(1)} s`)
  assert.ok(before - s.mainRes > 0.3, 'filling the train takes a good deal of main reservoir air')
})

test('uncouple, run light, come back, buffer up, couple, recharge the pipe', () => {
  const sim = isolate(readyTrain())
  const s = sim.state
  const rec = recorder(sim)
  // interlocks first
  refused(sim.set('coupling', 0), /secure the train/i)
  must(sim.set('doors', 1))
  must(sim.set('trainBrake', 1)); sim.step(6)
  refused(sim.set('coupling', 0, 2), /doors/i)
  must(sim.set('doors', 0)); sim.step(5)
  assert.equal(s.doors.closed, true)
  // uncouple (no cab needed)
  assert.equal(sim.set('coupling', 0, undefined).ok, true)
  assert.equal(s.rake.coupled, false)
  assert.equal(sim.controls.coupling, 0)
  assert.equal(s.buffered, true, 'still buffer to buffer')
  assert.ok(rec.first('uncouple'))
  sim.step(4)
  assert.ok(s.rake.brakePipe < 0.01, "the rake's pipe is vented when the hoses part")
  assert.ok(Math.abs(s.rake.brakeCyl - 3.8) < 0.05, 'so its brakes are on')
  assert.ok(Math.abs(s.brakePipe - 3.5) < 0.05, "the locomotive's pipe is shut off from it")
  refused(sim.set('doors', 1), /no train/i)
  // away, light
  const rake0 = { ...s.rake.pos }
  creep(sim, 20, () => s.pos.s > 290)
  assert.equal(s.buffered, false)
  assert.ok(s.rake.gap > 70 && Math.abs(s.rake.gap - (s.pos.s - 215)) < 1e-6, `gap ${s.rake.gap}`)
  assert.deepEqual(s.rake.pos, rake0, 'the rake stays where it is')
  assert.equal(s.rake.speed, 0)
  stand(sim)
  refused(sim.set('coupling', 1), /not against the train/i)
  // back, buffering up at walking pace
  must(sim.set('reverser', -1))
  creep(sim, 15, () => s.rake.gap < 12)
  must(sim.set('afbSpeed', 3))
  runUntil(sim, () => rec.count('buffer') > 0, 120)
  const hit = rec.first('buffer')[1]
  assert.equal(hit.on, 'train')
  assert.ok(hit.speed * 3.6 < 5 && hit.speed > 0.2, `contact at ${(hit.speed * 3.6).toFixed(1)} km/h`)
  assert.equal(s.speed, 0)
  assert.equal(s.emergency, false)
  assert.ok(Math.abs(s.pos.s - 215) < 1e-6, 'buffers on buffers')
  sim.step(0.5)                                  // still leaning on it with a little power: nothing more happens
  assert.equal(rec.count('buffer'), 1)
  must(sim.set('throttle', 0)); must(sim.set('locoBrake', 1))
  sim.step(1)
  assert.equal(s.buffered, true)
  assert.equal(s.rake.gap, 0)
  // couple
  must(sim.set('trainBrake', 0)); sim.step(8)
  assert.ok(s.brakePipe > 4.95)
  must(sim.set('coupling', 1))
  assert.equal(s.rake.coupled, 'east')
  assert.deepEqual(rec.first('couple')[1], { end: 'east' })
  assert.ok(s.brakePipe < 1.6 && Math.abs(s.brakePipe - s.rake.brakePipe) < 1e-9, 'the pipe air spreads into the empty train')
  sim.step(1)
  assert.equal(s.tractionInhibit, 'Brake pipe below 4.7 bar')
  const t = runUntil(sim, () => s.brakePipe >= 4.9 && s.rake.brakePipe >= 4.9, 90)
  assert.ok(t > 12 && t < 40, `recharged through the train in ${t.toFixed(0)} s`)
  runUntil(sim, () => s.rake.brakeCyl === 0, 60)
  // and it is one train again
  must(sim.set('locoBrake', 0)); must(sim.set('reverser', 1))
  creep(sim, 20, () => s.pos.s > 230)
  assert.ok(Math.abs(s.rake.pos.s - (s.pos.s - HL)) < 1e-6)
})

test('the coupleTrain procedure leads through buffering up, coupling, charging and the brake test', () => {
  const sim = isolate(readySim({ start: { edge: 'main', s: 3200 }, rake: { edge: 'main', s: 3150 } }))
  const s = sim.state
  assert.equal(s.rake.coupled, false)
  assert.ok(Math.abs(s.rake.gap - (3200 - HL - 3150)) < 1e-9)
  must(sim.set('reverser', -1))
  const met = []
  let last = null
  for (let guard = 0; ; guard++) {
    const step = currentStep('coupleTrain', s, sim.controls)
    if (!step) break
    if (step !== last) {
      last = step; met.push(step.id)
      if (step.id === 'bufferUp') { must(sim.set('afbSpeed', 4)); must(sim.set('throttle', 0.2)) }
      else if (step.id === 'couple') { must(sim.set('throttle', 0)); must(sim.set(step.control, stepValue(step, s), undefined)) }
      else if (step.control) must(sim.set(step.control, stepValue(step, s)))
    }
    sim.step(DT)
    assert.ok(guard < 60 * 400, `stuck at ${step.id}: ${step.watch(s, sim.controls)}`)
  }
  // ('chargeValve' is not met: the brake valve already stood at release)
  assert.deepEqual(met, PROCEDURES.coupleTrain.map((st) => st.id).filter((id) => id !== 'chargeValve'))
  assert.equal(s.rake.coupled, 'east')
  assert.ok(s.brakePipe >= 4.9 && s.rake.brakeCyl <= 0.2)
  must(sim.set('throttle', 0))
  sim.step(0.1)
  assert.equal(s.tractionReady, true)
})

test('a hard shunt and a collision with the standing train', () => {
  const hit = (kmh) => {
    const sim = isolate(readySim({ start: { edge: 'main', s: 3300 }, rake: { edge: 'main', s: 3150 } }))
    const s = sim.state, rec = recorder(sim)
    must(sim.set('reverser', -1)); must(sim.set('afbSpeed', kmh)); must(sim.set('throttle', 0.5))
    runUntil(sim, () => rec.count('buffer') > 0, 120)
    return { s, rec, speed: rec.first('buffer')[1].speed * 3.6 }
  }
  const hard = hit(9)
  assert.ok(hard.speed > 5 && hard.speed < 12, `${hard.speed.toFixed(1)} km/h`)
  assert.equal(hard.s.speed, 0)
  assert.equal(hard.s.emergency, true)
  assert.match(hard.s.emergencyReason, /hard shunt/i)
  assert.ok(hard.rec.first('message', (m) => m.code === 'HARD_SHUNT' && m.level === 'fault'))
  assert.ok(Math.abs(hard.s.pos.s - (3150 + HL)) < 1e-6, 'it stops at the buffers, it does not go through the coaches')
  const crash = hit(40)
  assert.ok(crash.speed > 30)
  assert.match(crash.s.emergencyReason, /collision/i)
  assert.ok(crash.rec.first('message', (m) => m.code === 'COLLISION' && m.level === 'fault'))
  assert.ok(Math.abs(crash.s.pos.s - (3150 + HL)) < 1e-6)
})

test('coupling to the west end of the rake, with cab 1 leading: then it pushes east and pulls west', () => {
  const west = 3150 - RAKE.length                       // the rake's west face
  const sim = isolate(readySim({ start: { edge: 'main', s: west - 40 }, rake: { edge: 'main', s: 3150 } }))
  const s = sim.state, rec = recorder(sim)
  assert.ok(Math.abs(s.rake.gap - (40 - HL)) < 1e-9)
  must(sim.set('afbSpeed', 4)); must(sim.set('throttle', 0.2))
  runUntil(sim, () => rec.count('buffer') > 0, 120)
  must(sim.set('throttle', 0)); sim.step(1)
  assert.equal(s.buffered, true)
  must(sim.set('coupling', 1))
  assert.equal(s.rake.coupled, 'west')
  assert.deepEqual(rec.first('couple')[1], { end: 'west' })
  assert.ok(Math.abs(s.rake.pos.s - 3150) < 1e-6, 'the rake has not moved')
  runUntil(sim, () => s.brakePipe >= 4.9 && s.rake.brakeCyl === 0, 120)
  creep(sim, 30, () => s.odometer > 150)                // pushing east
  assert.ok(s.speed > 0)
  assert.ok(Math.abs(s.rake.pos.s - (s.pos.s + HL + RAKE.length)) < 1e-6)
  assert.equal(s.rake.speed, s.speed)
  // the front of the train is now the far end of the rake
  const board = STATIONS[1].s1 - 5
  assert.equal(s.station.id, 'hirschbach')
  assert.ok(Math.abs(s.station.distance - (board - s.rake.pos.s)) < 1e-6, 'distance is measured from the leading coach')
  stand(sim)
  must(sim.set('reverser', -1))
  creep(sim, 30, () => s.speed < -5)                    // pulling west
  assert.ok(Math.abs(s.rake.pos.s - (s.pos.s + HL + RAKE.length)) < 1e-6)
})

test('the whole train locks the points, follows them, and is checked for a run-through', () => {
  // out of the depot with the points set right
  const sim = isolate(readyTrain())
  const s = sim.state, rec = recorder(sim)
  must(sim.setPoints('spur'))
  creep(sim, 20, () => s.pos.edge === 'main' && s.pos.s > POINTS_ZONE[1] + HL + 40)
  // the locomotive is 40 m clear, but the coaches are still on the points
  assert.equal(s.pointsLocked, true)
  refused(sim.setPoints('main'), /locked/i)
  assert.equal(s.rake.pos.edge, 'main')
  sim.step(12)
  assert.equal(s.points, 'spur', 'no return to normal under the train')
  runUntil(sim, () => !s.pointsLocked, 120)
  assert.ok(Math.abs(s.pos.s - HL - RAKE.length - POINTS_ZONE[1]) < 0.3, 'released when the last coach is clear')
  const t = runUntil(sim, () => s.points === 'main', 20)
  assert.ok(Math.abs(t - 8) < 0.1, 'and back to normal 8 s later')
  assert.equal(rec.first('points', (p) => p.auto)[1].to, 'main')
  assert.equal(rec.count('emergency'), 0)
  stand(sim)
  // propelling back into the depot: the rake leads through the points set to the depot road
  must(sim.setPoints('spur'))
  must(sim.set('reverser', -1))
  creep(sim, 20, () => s.pos.edge === 'spur' && s.pos.s < 300)
  stand(sim)
  assert.equal(s.rake.pos.edge, 'spur')
  assert.ok(Math.abs(s.rake.pos.s - (s.pos.s - HL)) < 1e-6)
  assert.equal(s.emergency, false)
  // on against the buffer stop: it is the last coach that meets it
  creep(sim, 10, () => rec.count('buffer') > 0, 400)
  assert.equal(rec.first('buffer')[1].on, 'bufferStop')
  assert.ok(Math.abs(s.rake.pos.s - RAKE.length - LIMITS.spur[0]) < 1e-6)
  assert.ok(Math.abs(s.pos.s - (LIMITS.spur[0] + RAKE.length + HL)) < 1e-6)

  // and leaving with the points against it: detected when the locomotive (leading) reaches them
  const bad = isolate(readyTrain())
  creep(bad, 20, () => bad.state.emergency, 200)
  assert.match(bad.state.emergencyReason, /run through/i)
  assert.ok(Math.abs(bad.state.pos.s + HL - SPUR_LENGTH) < 0.5)
  // a train propelled from the west (rake leading) is caught at the leading coach
  const push = isolate(readySim({ start: { edge: 'main', s: 200 }, rake: { edge: 'main', s: 200 + HL + RAKE.length }, points: 'main' }))
  must(push.set('coupling', 1))
  assert.equal(push.state.rake.coupled, 'west')
  runUntil(push, () => push.state.brakePipe >= 4.9 && push.state.rake.brakeCyl === 0, 120)
  must(push.setPoints('spur'))
  creep(push, 30, () => push.state.emergency, 200)
  assert.match(push.state.emergencyReason, /run through/i)
  assert.ok(Math.abs(push.state.rake.pos.s - JUNCTION_S) < 0.6, 'when the leading coach reaches the points')
  assert.equal(push.state.points, 'main')
})

test('coaches left standing across the junction are met from the other road too', () => {
  // the rake stands on the depot road with its east end through the points; the light engine comes from the tunnel
  const sim = isolate(readySim({ start: { edge: 'main', s: 300 }, rake: { edge: 'main', s: JUNCTION_S + 20 }, points: 'spur' }))
  const s = sim.state, rec = recorder(sim)
  assert.equal(s.pointsLocked, true, 'the standing coaches lock the points')
  refused(sim.setPoints('main'), /locked/i)
  sim.step(400)
  assert.equal(s.points, 'spur', 'and the points do not move under them')
  assert.ok(Math.abs(s.rake.gap - (JUNCTION_S - 45 - 300 - HL)) < 1e-6, 'the fouling point is 45 m before the junction')
  must(sim.set('afbSpeed', 30)); must(sim.set('throttle', 0.5))
  runUntil(sim, () => rec.count('buffer') > 0, 120)
  assert.ok(Math.abs(s.pos.s + HL - (JUNCTION_S - 45)) < 1e-6)
  assert.match(s.emergencyReason, /collision/i)
  assert.equal(s.speed, 0)
})

test('doors: released only with a train and below 3 km/h, traction locked until closed, sides seen from the cab', () => {
  const sim = isolate(readyTrain({ start: { edge: 'main', s: STATIONS[1].s1 - 5 - HL } }))   // front at the Hirschbach board
  const s = sim.state, rec = recorder(sim)
  assert.equal(s.station.id, 'hirschbach')
  assert.equal(s.station.atPlatform, true)
  assert.equal(s.station.side, -1, 'platform on the left from cab 1')
  refused(sim.set('doors', -1, 2), /not active/i)
  must(sim.set('doors', -1))
  assert.equal(rec.first('doorsRelease')[1].side, -1)
  assert.ok(rec.first('message', (m) => m.code === 'DOORS_RELEASED'))
  assert.equal(s.doors.closed, false)
  assert.equal(s.tractionInhibit, 'Doors not closed')
  sim.step(1.5)
  assert.ok(Math.abs(s.doors.left - 0.5) < 0.02 && s.doors.right === 0 && s.doors.openFor === 0)
  sim.step(1.6)
  assert.equal(s.doors.left, 1)
  assert.equal(s.doors.trackLeft, 1)
  sim.step(10)
  assert.ok(Math.abs(s.doors.openFor - 10) < 0.2)
  must(sim.set('throttle', 0.5)); sim.step(3)
  assert.equal(s.speed, 0, 'no power with the doors open')
  must(sim.set('throttle', 0))
  must(sim.set('doors', 0))
  assert.equal(rec.count('doorsClosing'), 1)
  sim.step(3.9)
  assert.equal(s.doors.closed, false)
  assert.equal(s.tractionInhibit, 'Doors not closed')
  sim.step(0.2)
  assert.equal(s.doors.closed, true)
  assert.equal(s.doors.left, 0)
  assert.equal(rec.count('doorsClosed'), 1)
  assert.equal(s.tractionInhibit, null)
  // the wrong side
  must(sim.set('doors', 1))
  assert.ok(rec.first('message', (m) => m.code === 'DOORS_NO_PLATFORM' && m.level === 'warn' && /No platform on the right!/.test(m.text)))
  sim.step(4)
  assert.equal(s.doors.right, 1)
  must(sim.set('doors', 0)); sim.step(5)
  // not on the move
  must(sim.set('throttle', 0.4))
  runUntil(sim, () => s.speedKmh > 10, 60)
  refused(sim.set('doors', -1), /below 3 km\/h/)
  assert.equal(s.doors.closed, true)

  // from cab 2 the same platform is on the right, and `left` / `right` follow the cab
  const two = isolate(readyTrain({ start: { edge: 'main', s: STATIONS[1].s1 - 5 - HL } }, 2))
  const q = two.state
  assert.equal(q.station.id, 'hirschbach')
  assert.equal(q.station.side, 1)
  must(two.set('doors', 1, 2)); two.step(4)
  assert.equal(q.doors.right, 1)
  assert.equal(q.doors.left, 0)
  assert.equal(q.doors.trackLeft, 1, 'the same physical side as from cab 1')
  assert.equal(two.state.messages.some((m) => m.code === 'DOORS_NO_PLATFORM'), false)
})

test('stations: the next one ahead, distance from the front of the train to its stop board, in both directions', () => {
  const [tann, hirsch, see, raben] = STATIONS
  const at = (s0, cab = 1, rev = 1, rake = 'coupled') => {
    const sim = new LocoSim({ start: { edge: 'main', s: s0 }, rake })
    sim.set('battery', 1, cab); sim.set('deskKey', 1, cab); sim.set('reverser', rev, cab)
    return sim.state
  }
  // eastbound from cab 1: the locomotive leads, boards are 5 m inside the far end
  let s = at(1000)
  assert.equal(s.station.id, 'hirschbach')
  assert.ok(Math.abs(s.station.distance - (hirsch.s1 - 5 - 1000 - HL)) < 1e-9)
  assert.equal(s.station.side, -1)
  assert.equal(s.station.atPlatform, false)
  s = at(hirsch.s1 + 200)
  assert.equal(s.station.id, 'hirschsee')
  assert.equal(s.station.side, 1, 'Hirschsee has its platform on the right going east')
  s = at(raben.s1 + 100)
  assert.equal(s.station.id, 'tannwald', 'round through the turning tunnel')
  assert.ok(Math.abs(s.station.distance - (MAIN_LENGTH - (raben.s1 + 100 + HL) + tann.s1 - 5)) < 1e-9)
  // westbound from cab 2: the coaches are on the west end, so the last coach leads; boards 5 m inside the west end
  s = at(7000, 2)
  assert.equal(s.direction, -1)
  assert.equal(s.station.id, 'hirschbach')
  assert.ok(Math.abs(s.station.distance - (7000 - HL - RAKE.length - (hirsch.s0 + 5))) < 1e-9)
  assert.equal(s.station.side, 1, 'the same platform is on the right going west')
  // reversing from cab 1 with the coaches behind: the last coach leads
  s = at(7000, 1, -1)
  assert.equal(s.direction, -1)
  assert.equal(s.station.id, 'hirschbach')
  assert.ok(Math.abs(s.station.distance - (7000 - HL - RAKE.length - (hirsch.s0 + 5))) < 1e-9)
  assert.equal(s.station.side, -1, 'side is as seen from the active cab (still cab 1, looking east)')
  // light engine: from its own buffers
  s = at(7000, 2, 1, 'none')
  assert.ok(Math.abs(s.station.distance - (7000 - HL - (hirsch.s0 + 5))) < 1e-9)
  // standing at the board; a little past it is still this station; well past it is the next
  s = at(see.s1 - 5 - HL)
  assert.equal(s.station.id, 'hirschsee'); assert.ok(Math.abs(s.station.distance) < 1e-9); assert.equal(s.station.atPlatform, true)
  s = at(see.s1 - 5 - HL - 20)
  assert.equal(s.station.atPlatform, true, '20 m short: the whole train is still at the platform')
  s = at(see.s1 - 5 - HL - 40)
  assert.equal(s.station.atPlatform, false, '40 m short: the last coach is not')
  s = at(see.s1 - 5 - HL + 15)
  assert.equal(s.station.id, 'hirschsee'); assert.ok(Math.abs(s.station.distance + 15) < 1e-9); assert.equal(s.station.atPlatform, false)
  s = at(see.s1 - 5 - HL + 40)
  assert.equal(s.station.id, 'rabenhalde')
  // from the depot road: out through the junction to Hirschbach; nothing ahead when heading for the buffer stop
  s = new LocoSim().state
  assert.equal(s.station.id, 'hirschbach')
  assert.ok(Math.abs(s.station.distance - (SPUR_LENGTH - 215 - HL + hirsch.s1 - 5 - JUNCTION_S)) < 1e-9)
  const back = new LocoSim()
  back.set('battery', 1, 1); back.set('deskKey', 1, 1); back.set('reverser', -1, 1)
  assert.equal(back.state.station, null)
})

/** A driver who stops the train at the next stop board: brake down to a crawl, roll in, stop. */
function driveToStation(sim, id) {
  const s = sim.state
  must(sim.set('trainBrake', 0)); must(sim.set('throttle', 0)); must(sim.set('throttle', 1))
  let phase = 'run'
  runUntil(sim, () => s.speed === 0 && phase === 'stop', 900, DT, () => {
    const st = s.station
    const v = Math.abs(s.speed), d = st.id === id ? st.distance : 1e9
    if (phase === 'run') {
      sim.set('afbSpeed', Math.min(s.speedLimit, 120))
      if (d < v * v / (2 * 0.6) + v * 4 + 70) { phase = 'slow'; sim.set('throttle', 0); sim.set('trainBrake', 0.5) }
    } else if (phase === 'slow') {
      if (s.speedKmh <= 24) { phase = 'crawl'; sim.set('trainBrake', 0); sim.set('afbSpeed', 15) }
    } else if (phase === 'crawl') {
      // power only once the pipe is back (taking power too early locks traction until the lever is back at 0)
      if (sim.controls.throttle === 0 && s.brakePipe >= 4.75) sim.set('throttle', 0.4)
      if (d <= 24) { phase = 'stop'; sim.set('throttle', 0); sim.set('trainBrake', 0.6) }
    }
  })
  sim.step(1)
}

test('a lap with the train: out of the depot, a stop at every station by the stationStop procedure, no run-through', () => {
  const sim = isolate(readyTrain())
  const s = sim.state, rec = recorder(sim)
  must(sim.setPoints('spur'))
  const stops = []
  for (const id of ['hirschbach', 'hirschsee', 'rabenhalde', 'tannwald']) {
    driveToStation(sim, id)
    assert.equal(s.station.id, id)
    assert.equal(s.station.atPlatform, true, `${id}: stopped ${s.station.distance.toFixed(1)} m before the board`)
    assert.ok(s.station.distance > -5 && s.station.distance < 24)
    stops.push(s.pos.s)
    const arrived = s.messages.find((m) => m.code === 'STATION' || m.code === 'STATION_SHORT')
    assert.match(arrived.text, new RegExp(`^${s.station.name}: platform on the (left|right)`))
    // the station stop, step by step
    const met = []
    let last = null
    const t0 = s.t
    for (;;) {
      const step = currentStep('stationStop', s, sim.controls)
      if (!step) break
      if (step !== last) {
        last = step; met.push(step.id)
        if (step.id === 'power') { must(sim.set('afbSpeed', 40)); must(sim.set('throttle', 0.6)) }
        else if (step.control) must(sim.set(step.control, stepValue(step, s, sim.controls)))
      }
      sim.step(DT)
      assert.ok(s.t - t0 < 200, `${id}: stuck at ${step.id}: ${step.watch(s, sim.controls)}`)
    }
    assert.deepEqual(met, ['releaseDoors', 'boarding', 'closeDoors', 'doorsShut', 'releaseBrake', 'power'], id)
    assert.ok(s.t - t0 > 27, 'three seconds to open, twenty to board, four to close')
    assert.equal(s.doors.closed, true)
    assert.ok(s.speedKmh > 1)
    assert.equal(sim.state.messages.some((m) => m.code === 'DOORS_NO_PLATFORM'), false, 'always the platform side')
  }
  // on from Tannwald past the depot points, which went back to normal long ago
  must(sim.set('afbSpeed', 40))
  runUntil(sim, () => s.pos.s > POINTS_ZONE[1] + 200 && s.pos.s < 2000, 300)
  assert.equal(s.emergency, false)
  assert.equal(rec.count('emergency'), 0)
  assert.equal(rec.log.filter((e) => e[0] === 'points' && e[1].forced).length, 0)
  assert.equal(rec.log.filter((e) => e[0] === 'points' && e[1].auto).length, 1)
  assert.ok(s.odometer > MAIN_LENGTH)
  assert.equal(rec.count('doorsClosing'), 4)
  assert.equal(rec.count('doorsClosed'), 4)
  assert.equal(s.messages.some((m) => m.code === 'DOORS_MOVING_OPEN'), false)
})

test('stopping short of the platform and overrunning the board are told', () => {
  const hirsch = STATIONS[2]                              // Hirschsee: a 180 m platform
  const stopAt = (front) => {
    const sim = isolate(readyTrain({ start: { edge: 'main', s: front - HL - 60 } }))
    const s = sim.state
    creep(sim, 20, () => s.pos.s + HL > front - 14)
    must(sim.set('throttle', 0)); must(sim.set('trainBrake', 1))
    runUntil(sim, () => s.speed === 0, 60)
    sim.step(0.5)
    return sim.state
  }
  let s = stopAt(hirsch.s1 - 5 - 50)
  assert.equal(s.station.atPlatform, false)
  assert.match(s.messages.find((m) => m.code === 'STATION_SHORT').text, /Hirschsee: stopped \d+ m short of the stop board, not all doors at the platform/)
  s = stopAt(hirsch.s1 - 5 + 20)
  assert.equal(s.station.id, 'hirschsee')
  assert.equal(s.station.atPlatform, false)
  assert.match(s.messages.find((m) => m.code === 'STATION_OVERRUN').text, /Hirschsee: stop board overrun by \d+ m/)
})
