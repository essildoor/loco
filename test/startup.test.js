import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim } from '../src/sim/loco.js'
import { PROCEDURES, currentStep, procedureProgress, stepValue } from '../src/sim/procedures.js'
import { recorder, LIGHT } from './_helpers.js'

// The "driver" does exactly what each step asks: its control to its value. Lever steps without a value are listed here.
const LEVER = { power: (sim) => sim.set('throttle', 0.3, 1) }

function follow(sim, name, stopBefore) {
  const s = sim.state
  const order = []
  let last = null
  const t0 = s.t
  for (;;) {
    const step = currentStep(name, s, sim.controls)
    if (!step || step.id === stopBefore) break
    if (step !== last) {
      order.push(step.id)
      last = step
      if (step.control) {
        const r = step.value !== undefined ? sim.set(step.control, stepValue(step, s, sim.controls), 1) : LEVER[step.id](sim)
        assert.ok(r.ok, `step ${step.id}: ${r.reason}`)
      }
    }
    sim.step(0.1)
    assert.ok(s.t - t0 < 400, `procedure ${name} stuck at step ${step.id}: ${step.watch?.(s, sim.controls)}`)
  }
  return order
}

test('a full scripted start-up, following the procedures, reaches tractionReady', () => {
  const sim = new LocoSim()
  const s = sim.state
  const rec = recorder(sim)
  assert.equal(s.tractionReady, false)
  assert.equal(s.tractionInhibit, 'Battery off')
  assert.equal(s.parkingBrakeApplied, true)
  assert.ok(Math.abs(s.mainRes - 4.0) < 0.01)

  const a = follow(sim, 'startup')
  assert.deepEqual(a, PROCEDURES.startup.map((st) => st.id), 'every start-up step was met, in order')
  assert.ok(s.mcbClosed && s.auxConverterOn && s.batteryCharging)
  assert.ok(s.mainRes >= 8.5)
  assert.ok(s.brakePipe >= 4.9 && s.brakeCyl <= 0.2)
  assert.equal(s.lights.head, 1)
  assert.equal(s.tractionReady, false, 'not ready yet: reverser and parking brake')

  const b = follow(sim, 'depart', 'power')
  // (the coaches' brakes may still be letting go after the brake test: then 'releaseTrainBrake' is met as a wait)
  assert.deepEqual(b.filter((id) => id !== 'releaseTrainBrake'), ['points', 'reverser', 'parkingBrake'])
  assert.equal(s.rake.coupled, 'east', 'the five coaches are on')
  assert.ok(s.rake.brakeCyl <= 0.3 && s.doors.closed)
  sim.step(2)
  assert.equal(s.tractionInhibit, null)
  assert.equal(s.tractionReady, true)
  assert.equal(s.points, 'spur')
  assert.ok(s.t > 70 && s.t < 200, `start-up took ${s.t.toFixed(0)} s`)

  // the right things happened in the right order
  const at = (type, f) => rec.first(type, f)?.[2]
  assert.ok(at('displayBoot') < at('auxCompressor', (p) => p.on))
  assert.ok(at('auxCompressor', (p) => p.on) < at('pantoUp'))
  assert.ok(at('pantoUp') < at('pantoContact'))
  assert.ok(at('pantoContact') < at('mcbClose'))
  assert.ok(at('mcbClose') < at('compressor', (p) => p.on))
  assert.equal(rec.first('pantoUp')[1].index, 1, 'cab 1 active: pantograph 2 (the rear one) rises')
  assert.ok(at('pantoContact') - at('pantoUp') > 5.5 && at('pantoContact') - at('pantoUp') < 6.5)
  assert.ok(Math.abs(at('compressor', (p) => p.on) - at('mcbClose') - 2) < 0.2, 'auxiliary converter after about 2 s')

  // and then it moves
  follow(sim, 'depart')
  assert.ok(s.speedKmh > 1 && s.speed > 0 && s.te > 0)
  assert.equal(procedureProgress('depart', s, sim.controls).complete, true)
})

test('start-up values: displays 8 s, auxiliary compressor 12 s, main reservoir about a minute', () => {
  const sim = new LocoSim(LIGHT)
  const s = sim.state
  sim.set('battery', 1, 1)
  sim.step(4)
  assert.ok(Math.abs(s.displaysUp - 0.5) < 0.02)
  assert.ok(s.busVoltage > 100 && s.busVoltage < 115)
  sim.step(4.1)
  assert.equal(s.displaysUp, 1)
  sim.set('deskKey', 1, 1)
  assert.equal(s.activeCab, 1)
  sim.set('panto', 1, 1)
  sim.step(0.1)
  assert.equal(s.auxCompressorOn, true)
  assert.equal(s.panto[1].h, 0, 'no air yet: the pantograph waits')
  sim.step(8)
  assert.ok(s.pantoAir > 3.2 && s.pantoAir < 3.6)
  sim.step(5)
  assert.equal(s.auxCompressorOn, false, 'cut out at 5 bar after about 12 s (a little more: the pantograph is using air)')
  sim.step(2.5)
  assert.ok(s.panto[1].contact)
  assert.ok(s.primaryVoltage > 14.5 && s.primaryVoltage < 15.5)
  assert.equal(s.panto[0].h, 0)
  const before = s.batteryCharge
  assert.ok(before < 0.82, 'battery discharges under load')
  sim.set('mcb', 1, 1)
  const t0 = s.t
  while (s.mainRes < 10 && s.t - t0 < 200) sim.step(0.1)
  const fill = s.t - t0
  assert.ok(fill > 50 && fill < 80, `4 -> 10 bar took ${fill.toFixed(0)} s`)
  sim.step(0.2)
  assert.equal(s.compressorOn, false, 'governor cuts out at 10 bar')
  assert.ok(s.batteryCharge > before, 'battery charging from the auxiliary converter')
  assert.ok(s.busVoltage > 118)
  assert.ok(Math.abs(s.brakePipe - 5.0) < 0.02)
})
