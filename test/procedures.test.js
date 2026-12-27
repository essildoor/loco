import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim } from '../src/sim/loco.js'
import { PROCEDURES, PROCEDURE_ORDER, PROCEDURE_TITLES, PROCEDURE_NEXT, currentStep, procedureProgress, restartProcedure, stepValue } from '../src/sim/procedures.js'
import { readySim, runUntil, tapSifa, must, DT, LIGHT } from './_helpers.js'

const CONTROL_IDS = ['battery', 'deskKey', 'reverser', 'panto', 'mcb', 'throttle', 'trainBrake', 'locoBrake', 'parkingBrake',
  'sifaPedal', 'sifaIsolate', 'headlights', 'cabLight', 'deskLight', 'hornHigh', 'hornLow', 'sander', 'wiper', 'emergencyStop',
  'afbSpeed', 'points', 'coupling', 'doors']

/** Do what the steps say until the procedure is complete (or `stopBefore`); returns the ids met, in order. */
function follow(sim, name, { cab = () => 1, lever = {}, stopBefore, each } = {}) {
  const s = sim.state
  const met = []
  let last = null
  const t0 = s.t
  for (;;) {
    const step = currentStep(name, s, sim.controls)
    if (!step || step.id === stopBefore) return met
    if (step !== last) {
      met.push(step.id)
      last = step
      if (step.control) {
        const r = lever[step.id] ? lever[step.id](sim) : sim.set(step.control, stepValue(step, s, sim.controls), cab(step))
        assert.ok(r.ok, `${name}.${step.id}: ${r.reason}`)
      }
    }
    sim.step(DT)
    if (each) each()
    assert.ok(s.t - t0 < 400, `${name} stuck at ${step.id}: ${step.watch(s, sim.controls)}`)
  }
}

test('every step has the agreed shape', () => {
  assert.deepEqual([...PROCEDURE_ORDER].sort(), Object.keys(PROCEDURES).sort())
  assert.deepEqual(PROCEDURE_ORDER, ['startup', 'depart', 'stationStop', 'stop', 'changeEnds', 'coupleTrain', 'shutdown'])
  for (const name of PROCEDURE_ORDER) assert.ok(PROCEDURE_TITLES[name])
  for (const [a, b] of Object.entries(PROCEDURE_NEXT)) assert.ok(PROCEDURES[a] && PROCEDURES[b])
  const fresh = new LocoSim(), ready = readySim()
  for (const [name, steps] of Object.entries(PROCEDURES)) {
    assert.ok(steps.length >= 4, name)
    assert.equal(new Set(steps.map((st) => st.id)).size, steps.length, `${name}: unique ids`)
    for (const st of steps) {
      const at = `${name}.${st.id}`
      assert.equal(typeof st.id, 'string', at)
      assert.ok(st.title.length > 3 && st.title.length <= 48, `${at}: title '${st.title}'`)
      assert.ok(st.detail.length > 30 && st.detail.length < 330, `${at}: detail`)
      assert.ok(st.control === null || CONTROL_IDS.includes(st.control), `${at}: control ${st.control}`)
      assert.ok([null, 'cab1RearWall', 'desk', 'outside'].includes(st.where), `${at}: where ${st.where}`)
      assert.equal(st.where === null, st.control === null, `${at}: where goes with control`)
      if (st.control === null) assert.equal(st.value, undefined, at)
      if (typeof st.value === 'function') for (const sim of [fresh, ready]) assert.ok([-1, 1].includes(stepValue(st, sim.state, sim.controls)), `${at}: value function`)
      else assert.equal(stepValue(st, fresh.state, fresh.controls), st.value)
      assert.equal(typeof st.done, 'function', at)
      assert.equal(typeof st.watch, 'function', at)
      for (const sim of [fresh, ready]) {
        assert.equal(typeof st.done(sim.state, sim.controls), 'boolean', at)
        assert.equal(typeof st.done(sim.state), 'boolean', `${at}: done works without controls`)
        const w = st.watch(sim.state, sim.controls)
        assert.ok(w === null || (typeof w === 'string' && w.length > 0 && w.length <= 72), `${at}: watch '${w}'`)
      }
      if (st.control === null) assert.notEqual(st.watch(ready.state, ready.controls), null, `${at}: a waiting step shows a reading`)
    }
  }
  assert.equal(PROCEDURES.startup[0].where, 'cab1RearWall')
  assert.equal(PROCEDURES.depart[0].where, 'outside')
  assert.equal(PROCEDURES.depart[0].control, 'points')
  assert.equal(PROCEDURES.depart[0].value, 'spur')
})

test('start-up is in the real order', () => {
  assert.deepEqual(PROCEDURES.startup.map((st) => st.id), ['battery', 'deskKey', 'displays', 'panto', 'mcb', 'mainAir',
    'brakeTestApply', 'brakeTestCylinders', 'brakeTestRelease', 'brakeTestPipe', 'lights'])
  assert.deepEqual(PROCEDURES.depart.map((st) => st.id), ['points', 'reverser', 'parkingBrake', 'releaseTrainBrake', 'doorsClosed', 'releaseLocoBrake', 'power'])
  assert.deepEqual(PROCEDURES.coupleTrain.map((st) => st.id), ['bufferUp', 'couple', 'chargeValve', 'chargePipe', 'brakeTestApply', 'brakeTestCylinders', 'brakeTestRelease', 'brakeTestReleased'])
  assert.deepEqual(PROCEDURES.stationStop.map((st) => st.id), ['brakeToStand', 'releaseDoors', 'boarding', 'closeDoors', 'doorsShut', 'releaseBrake', 'power'])
})

test('currentStep walks the start-up; the live readings change while waiting', () => {
  const sim = new LocoSim(LIGHT)
  const s = sim.state, c = sim.controls
  const cur = () => currentStep('startup', s, c)
  assert.equal(cur().id, 'battery')
  assert.equal(procedureProgress('startup', s, c).index, 0)
  sim.set('battery', 1, 1)
  assert.equal(cur().id, 'deskKey')
  sim.set('deskKey', 1, 1)
  assert.equal(cur().id, 'displays')
  sim.step(4.8)
  assert.equal(cur().watch(s, c), 'Displays starting 60 %')
  sim.step(3.5)
  assert.equal(cur().id, 'panto')
  assert.equal(cur().watch(s, c), null)
  sim.set('panto', 1, 1)
  sim.step(5)
  assert.equal(cur().watch(s, c), 'Pantograph air 2.1 / 3.5 bar')
  sim.step(6)
  assert.match(cur().watch(s, c), /^Pantograph rising \d+ %$/)
  runUntil(sim, () => s.panto[1].contact, 20)
  assert.equal(cur().id, 'mcb')
  assert.match(cur().watch(s, c), /^Line voltage 1[45]\.\d kV$/)
  sim.set('mcb', 1, 1)
  assert.equal(cur().id, 'mainAir')
  sim.step(20)
  assert.match(cur().watch(s, c), /^Main reservoir \d\.\d \/ 8\.5 bar$/)
  // braking too early does not count as the brake test
  sim.set('trainBrake', 1, 1)
  sim.step(5)
  sim.set('trainBrake', 0, 1)
  assert.equal(cur().id, 'mainAir')
  runUntil(sim, () => s.mainRes >= 8.5, 100)
  assert.equal(cur().id, 'brakeTestApply')
  assert.equal(cur().control, 'trainBrake')
  assert.equal(cur().value, 1)
  sim.set('trainBrake', 1, 1)
  assert.equal(cur().id, 'brakeTestCylinders')
  assert.equal(cur().control, null)
  sim.step(1)
  assert.match(cur().watch(s, c), /^Brake pipe \d\.\d bar, brake cylinder \d\.\d \/ 3\.8 bar$/)
  sim.step(4)
  assert.equal(cur().id, 'brakeTestRelease')
  assert.equal(cur().value, 0)
  sim.set('trainBrake', 0, 1)
  assert.equal(cur().id, 'brakeTestPipe')
  sim.step(6)
  assert.equal(cur().id, 'lights')
  // the main reservoir may dip below 8.5 again and the brakes may be used: the latched steps are not asked again
  sim.set('trainBrake', 1, 1)
  sim.step(4)
  assert.equal(cur().id, 'lights')
  sim.set('trainBrake', 0, 1)
  sim.set('headlights', 1, 1)
  assert.equal(cur(), null)
  assert.deepEqual(procedureProgress('startup', s, c), { name: 'startup', index: 11, total: 11, step: null, complete: true })
  // but a live condition that is lost is pointed at again
  sim.set('mcb', 0, 1)
  assert.equal(cur().id, 'mcb')
  sim.set('mcb', 1, 1)
  assert.equal(cur(), null)
  // battery off starts the procedure again from the top, brake test included
  sim.set('panto', 0, 1)
  sim.set('deskKey', 0, 1)
  sim.set('battery', 0, 1)
  assert.equal(cur().id, 'battery')
  sim.set('battery', 1, 1)
  sim.set('deskKey', 1, 1)
  sim.step(9)
  sim.set('panto', 1, 1)
  runUntil(sim, () => s.panto[1].contact, 30)
  sim.set('mcb', 1, 1)
  assert.equal(cur().id, 'brakeTestApply', 'the air is still there, the brake test is due again')
})

test('stop, change ends, drive back, shut down: the procedures lead through a whole session', () => {
  const sim = readySim()
  const s = sim.state
  must(sim.setPoints('spur'))
  const sifa = () => { if (s.sifa.timer > 20) tapSifa(sim) }
  const lever = {
    power: (m) => { m.set('afbSpeed', 25); return m.set('throttle', 0.3) },
    brake: (m) => m.set('trainBrake', 0.7),
  }
  // out onto the main line
  assert.deepEqual(follow(sim, 'depart', { lever }), ['power'])
  runUntil(sim, () => s.pos.edge === 'main' && s.pos.s > 700, 300, DT, sifa)
  assert.deepEqual(follow(sim, 'stop', { lever }), ['powerOff', 'brake', 'standstill', 'secure'])
  assert.equal(s.speed, 0)
  assert.ok(s.brakeCyl > 1.5)
  assert.equal(currentStep('stop', s, sim.controls), null)

  // change ends
  const met = follow(sim, 'changeEnds', { cab: (st) => (st.id === 'keyOn' || st.id === 'reverser' || st.id === 'release' ? 2 : 1) })
  assert.deepEqual(met, ['hold', 'reverserZero', 'keyOff', 'keyOn', 'reverser', 'release'])
  assert.equal(s.activeCab, 2)
  assert.equal(s.direction, -1)
  assert.equal(s.points, 'main', 'the points went back to normal behind the locomotive')
  must(sim.setPoints('spur'))                       // the push-button post east of the points
  assert.equal(s.mcbClosed, true)
  assert.ok(s.panto[1].contact, 'the pantograph stayed up')
  assert.equal(currentStep('changeEnds', s, sim.controls), null)

  // back into the depot from cab 2
  assert.deepEqual(follow(sim, 'depart', { cab: () => 2, lever, each: sifa }), ['releaseLocoBrake', 'power'])
  assert.equal(currentStep('changeEnds', s, sim.controls).id, 'standstill', 'moving again: change ends starts from the top')
  runUntil(sim, () => s.pos.edge === 'spur' && s.pos.s < 140, 300, DT, sifa)
  follow(sim, 'stop', { cab: () => 2, lever })
  assert.equal(s.pos.edge, 'spur')
  assert.ok(s.pos.s > 40 && s.pos.s < 140)

  // shut down
  const down = follow(sim, 'shutdown', { cab: () => 2 })
  assert.deepEqual(down, ['parkingBrake', 'reverserZero', 'lightsOff', 'mcbOff', 'pantoDown', 'keyOff', 'batteryOff'])
  assert.equal(s.batteryOn, false)
  assert.equal(s.busVoltage, 0)
  assert.equal(s.parkingBrakeApplied, true)
  assert.equal(s.panto[0].h + s.panto[1].h, 0)
  assert.equal(s.primaryVoltage, 0)
  assert.equal(currentStep('startup', s, sim.controls).id, 'battery')
})

test('change ends does not accept the same cab again', () => {
  const sim = readySim()
  const s = sim.state, c = sim.controls
  sim.set('reverser', 0, 1)
  sim.set('trainBrake', 1, 1)
  sim.step(5)
  assert.equal(currentStep('changeEnds', s, c).id, 'keyOff')
  sim.set('deskKey', 0, 1)
  assert.equal(currentStep('changeEnds', s, c).id, 'keyOn')
  sim.set('deskKey', 1, 1)
  assert.equal(currentStep('changeEnds', s, c).id, 'keyOn', 'cab 1 again is not the other cab')
  sim.set('deskKey', 0, 1)
  sim.set('deskKey', 1, 2)
  assert.equal(currentStep('changeEnds', s, c).id, 'reverser')
  restartProcedure(s, 'changeEnds')
  assert.equal(currentStep('changeEnds', s, c).id, 'keyOff', 'restarted: it asks for the whole change again')
})
