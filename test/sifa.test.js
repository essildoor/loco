import test from 'node:test'
import assert from 'node:assert/strict'
import { readySim, runUntil, recorder, tapSifa, DT } from './_helpers.js'

const START = { start: { edge: 'main', s: 700 } }

function rolling(extra) {
  const sim = readySim(START)
  if (extra) extra(sim)
  sim.set('afbSpeed', 40, 1)
  sim.set('throttle', 0.4, 1)
  return sim
}

test('Sifa: ignored, it gives 2.5 s lamp, 2.5 s horn, then a penalty brake that is acknowledged at standstill', () => {
  const sim = rolling()
  const s = sim.state
  const rec = recorder(sim)
  runUntil(sim, () => s.sifa.stage === 1, 60)
  const t1 = s.t
  assert.ok(Math.abs(s.sifa.timer - 30) < 0.05, 'lamp after 30 s')
  assert.equal(s.emergency, false)
  runUntil(sim, () => s.sifa.stage === 2, 10)
  assert.ok(Math.abs(s.t - t1 - 2.5) < 0.05, 'horn 2.5 s later')
  runUntil(sim, () => s.sifa.stage === 3, 10)
  assert.ok(Math.abs(s.t - t1 - 5) < 0.05, 'penalty brake 2.5 s after that')
  sim.step(DT)
  assert.equal(s.emergency, true)
  assert.match(s.emergencyReason, /Sifa/)
  assert.deepEqual(rec.log.filter((e) => e[0] === 'sifa').map((e) => e[1].stage), [1, 2, 3])
  assert.ok(rec.first('emergency'))
  assert.ok(rec.first('message', (m) => m.code === 'SIFA' && m.level === 'fault'))
  sim.step(1.5)
  assert.ok(s.brakePipe < 0.1 && s.te === 0)
  assert.equal(s.tractionReady, false)
  assert.equal(s.mcbClosed, true, 'the Sifa brakes, it does not trip the breaker')

  // pressing the pedal on the move does not release it
  tapSifa(sim)
  assert.equal(s.sifa.stage, 3)
  runUntil(sim, () => s.speed === 0, 60)
  sim.step(1)
  assert.equal(s.sifa.stage, 3, 'still applied at a stand until acknowledged')
  assert.equal(s.emergency, true)
  tapSifa(sim)
  assert.equal(s.sifa.stage, 0)
  sim.step(0.1)
  assert.equal(s.emergency, false)
  sim.step(12)
  assert.ok(s.brakePipe > 4.9)
  assert.match(s.tractionInhibit, /returned to 0/, 'and the lever must go back to 0')
})

test('Sifa: no penalty when the pedal is released and pressed again in time', () => {
  const sim = rolling()
  const s = sim.state
  const rec = recorder(sim)
  for (let i = 0; i < 6; i++) {
    sim.step(25)
    tapSifa(sim)
    assert.ok(s.sifa.timer < 0.01)
  }
  assert.equal(rec.count('sifa'), 0)
  assert.equal(s.emergency, false)
  assert.ok(s.speedKmh > 35)
  // reacting to the lamp or the horn is still in time
  sim.step(31)
  assert.equal(s.sifa.stage, 1)
  tapSifa(sim)
  assert.equal(s.sifa.stage, 0)
  sim.step(33)
  assert.equal(s.sifa.stage, 2)
  tapSifa(sim)
  assert.equal(s.sifa.stage, 0)
  assert.equal(s.emergency, false)
})

test('Sifa: holding the pedal down without ever releasing does not satisfy it', () => {
  const sim = rolling((sim) => sim.press('sifaPedal', 1))
  const s = sim.state
  assert.equal(sim.controls.sifaPedal, 1)
  sim.step(20)
  sim.press('sifaPedal', 1)            // pressing an already pressed pedal is nothing
  runUntil(sim, () => s.sifa.stage === 3, 60)
  assert.ok(s.sifa.timer >= 35 && s.sifa.timer < 35.1)
})

test('Sifa: not active at a stand, below 3 km/h, or when isolated', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.step(60)
  assert.equal(s.sifa.stage, 0)
  assert.equal(s.sifa.timer, 0)
  sim.set('sifaIsolate', 1, 1)
  sim.set('afbSpeed', 40, 1)
  sim.set('throttle', 0.4, 1)
  sim.step(60)
  assert.ok(s.speedKmh > 35)
  assert.equal(s.sifa.stage, 0)
  assert.equal(s.sifa.isolated, true)
})
