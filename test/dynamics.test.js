import test from 'node:test'
import assert from 'node:assert/strict'
import { SPEC } from '../src/sim/loco.js'
import { readySim, runUntil, tapSifa, DT } from './_helpers.js'

const G = 9.81
const START = { start: { edge: 'main', s: 700 } }   // on the main line, clear of the points, a long run ahead

/** Run with full attention (Sifa tapped) until pred; calls each() after every step. */
function drive(sim, pred, max, each) {
  return runUntil(sim, pred, max, DT, () => {
    if (sim.state.sifa.timer > 20) tapSifa(sim)
    if (each) each()
  })
}

test('0 to 100 km/h, light engine, full power: plausible time, inside the power and adhesion limits', () => {
  const sim = readySim(START)
  const s = sim.state
  const adhesion = SPEC.muDry * SPEC.mass * G / 1000 // kN
  let maxTe = 0, maxP = 0, maxA = 0, slipped = false, maxJerk = 0, lastTe = 0
  sim.set('throttle', 1, 1)
  const t = drive(sim, () => s.speedKmh >= 100, 60, () => {
    maxTe = Math.max(maxTe, s.te)
    maxP = Math.max(maxP, s.power)
    maxA = Math.max(maxA, s.accel)
    if (s.wheelSlip === 0) maxJerk = Math.max(maxJerk, (s.te - lastTe) / DT)
    lastTe = s.te
    if (s.wheelSlip > 0.3) slipped = true
    assert.ok(s.te <= s.teMax + 1e-6 || s.te <= adhesion, 'effort within what is available')
  })
  assert.ok(t > 8 && t < 20, `0-100 km/h in ${t.toFixed(1)} s`)
  assert.ok(maxTe <= 300 + 1e-6, `effort ${maxTe.toFixed(0)} kN <= 300 kN`)
  assert.ok(maxTe <= adhesion + 1e-6, `effort ${maxTe.toFixed(0)} kN <= adhesion ${adhesion.toFixed(0)} kN`)
  assert.ok(maxTe > 250, 'and close to it')
  assert.ok(maxP <= 6400 + 1e-6, `power ${maxP.toFixed(0)} kW <= 6400 kW`)
  assert.ok(maxP > 6300, 'full power is reached')
  assert.ok(maxA < 3.3, `acceleration ${maxA.toFixed(2)} m/s2`)
  assert.ok(maxJerk <= 101, `effort ramps at no more than 100 kN/s (${maxJerk.toFixed(0)})`)
  assert.ok(slipped, '300 kN is more than 87 t can put down on dry rail: the wheels slip')
  assert.ok(s.lineCurrent > 400 && s.lineCurrent < 600, `line current ${s.lineCurrent.toFixed(0)} A`)
  assert.ok(s.primaryVoltage < 14.8 && s.primaryVoltage > 13.5, 'the line voltage sags under load')
})

test('sanding raises adhesion: no slip at full effort', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.press('sander', 1)
  sim.set('throttle', 1, 1)
  let slip = 0, maxTe = 0
  drive(sim, () => s.speedKmh >= 50, 30, () => { slip = Math.max(slip, s.wheelSlip); maxTe = Math.max(maxTe, s.te) })
  assert.equal(s.sanding, true)
  assert.equal(slip, 0)
  assert.ok(Math.abs(maxTe - 300) < 0.5, `full 300 kN (${maxTe.toFixed(1)})`)
})

test('full service stop from 100 km/h: plausible distance, electric brake blended with the friction brake', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.set('throttle', 1, 1)
  drive(sim, () => s.speedKmh >= 100, 60)
  sim.set('throttle', 0, 1)
  sim.step(1.5)
  const v0 = s.speedKmh
  assert.ok(v0 > 98, 'it hardly loses speed coasting')
  sim.set('trainBrake', 1, 1)
  const o = s.odometer
  let maxDecel = 0, minTe = 0, cylAt50 = null, minU = 99, maxU = 0, minI = 0
  const t = drive(sim, () => s.speed === 0, 90, () => {
    maxDecel = Math.max(maxDecel, -s.accel)
    minTe = Math.min(minTe, s.te)
    if (cylAt50 === null && s.speedKmh < 50) cylAt50 = s.brakeCyl
    maxU = Math.max(maxU, s.primaryVoltage)
    minI = Math.min(minI, s.lineCurrent)
  })
  const dist = s.odometer - o
  assert.ok(dist > 350 && dist < 550, `stopped in ${dist.toFixed(0)} m`)
  assert.ok(t > 25 && t < 40, `in ${t.toFixed(1)} s`)
  assert.ok(maxDecel > 0.9 && maxDecel < 1.15, `deceleration ${maxDecel.toFixed(2)} m/s2`)
  assert.ok(minTe < -80 && minTe >= -150, `electric brake ${minTe.toFixed(0)} kN`)
  assert.ok(cylAt50 < 0.3, 'the friction brake is held back while the electric brake works')
  assert.ok(minI < -50, 'current is fed back into the wire')
  assert.ok(maxU > 15.2, 'and the line voltage rises a little')
  sim.step(3)
  assert.ok(s.brakeCyl > 3.7, 'at a stand the cylinders are at full pressure')
  assert.ok(Math.abs(s.brakePipe - 3.5) < 0.02)
  assert.equal(s.te, 0, 'the electric brake has faded out')
})

test('friction brake alone: full service about 1.0 m/s2, emergency about 1.3 m/s2', () => {
  const decel = (emergency) => {
    const sim = readySim(START)
    const s = sim.state
    sim.set('throttle', 1, 1)
    drive(sim, () => s.speedKmh >= 80, 60)
    sim.set('throttle', 0, 1)
    sim.set('mcb', 0, 1)                         // no electric brake
    sim.set('trainBrake', emergency ? 1.25 : 1, 1)
    sim.step(4)
    assert.equal(s.te, 0)
    return { a: -s.accel, cyl: s.brakeCyl, pipe: s.brakePipe, force: s.brakeForce }
  }
  const fs = decel(false), em = decel(true)
  assert.ok(Math.abs(fs.a - 1.0) < 0.08, `full service ${fs.a.toFixed(2)} m/s2`)
  assert.ok(Math.abs(fs.cyl - 3.8) < 0.05 && Math.abs(fs.pipe - 3.5) < 0.05)
  assert.ok(Math.abs(em.a - 1.3) < 0.08, `emergency ${em.a.toFixed(2)} m/s2`)
  assert.ok(em.pipe < 0.05)
  assert.ok(em.force > fs.force)
})

test('direct brake fills the cylinders straight to 3.8 bar; cylinder = max of both brakes', () => {
  const sim = readySim()
  const s = sim.state
  sim.set('locoBrake', 1, 1)
  sim.step(3)
  assert.ok(Math.abs(s.brakeCyl - 3.8) < 0.05)
  assert.ok(Math.abs(s.brakePipe - 5.0) < 0.02, 'the brake pipe is not touched')
  assert.equal(s.tractionReady, true)
  sim.set('locoBrake', 0.5, 1)
  sim.step(3)
  assert.ok(Math.abs(s.brakeCyl - 1.9) < 0.05)
  sim.set('trainBrake', 1, 1)
  sim.step(5)
  assert.ok(Math.abs(s.brakeCyl - 3.8) < 0.05)
  sim.set('trainBrake', 0, 1)
  sim.step(8)
  assert.ok(Math.abs(s.brakeCyl - 1.9) < 0.05)
  // the first brake step
  sim.set('locoBrake', 0, 1)
  sim.set('trainBrake', 0.05, 1)
  sim.step(5)
  assert.ok(s.brakePipe > 4.4 && s.brakePipe < 4.6, `first step: pipe ${s.brakePipe.toFixed(2)} bar`)
  assert.ok(s.brakeCyl > 0.8 && s.brakeCyl < 1.4)
})

test('electric brake from the lever: up to 150 kN, fading out below 8 km/h', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.set('throttle', 1, 1)
  drive(sim, () => s.speedKmh >= 100, 60)
  sim.set('throttle', -1, 1)
  sim.step(5)
  assert.ok(Math.abs(s.te + 150) < 0.5, `electric brake ${s.te.toFixed(0)} kN`)
  assert.ok(s.power < 0 && s.lineCurrent < 0)
  assert.equal(s.brakeCyl, 0)
  drive(sim, () => s.speedKmh < 5.5, 60)
  assert.ok(s.te > -80 && s.te < -60, `half faded at 5.5 km/h (${s.te.toFixed(0)} kN)`)
  drive(sim, () => s.speedKmh < 2.9, 60)
  sim.step(0.2)
  assert.equal(s.te, 0)
  assert.ok(s.speed > 0, 'the electric brake alone does not stop the loco')
})

test('AFB holds the set speed, limited by the lever', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.set('afbSpeed', 80, 1)
  sim.set('throttle', 0.5, 1)
  let maxTe = 0, maxV = 0
  drive(sim, () => s.odometer > 2500, 300, () => { maxTe = Math.max(maxTe, s.te); maxV = Math.max(maxV, s.speedKmh) })
  assert.ok(Math.abs(s.speedKmh - 80) < 1, `holding ${s.speedKmh.toFixed(1)} km/h`)
  assert.ok(maxV < 81.5, `no overshoot (${maxV.toFixed(1)})`)
  assert.ok(maxTe <= 150 + 1e-6, `the lever at 50 % limits the effort to 150 kN (${maxTe.toFixed(0)})`)
  assert.ok(s.te > 0 && s.te < 20, 'just enough effort to balance the resistance')
  sim.set('afbSpeed', 60, 1)
  sim.step(3)
  assert.ok(s.te < -50, 'a lower set speed: the electric brake works')
  drive(sim, () => s.speedKmh < 61, 60)
  sim.step(15)
  assert.ok(Math.abs(s.speedKmh - 60) < 1.5, `now ${s.speedKmh.toFixed(1)} km/h`)
})

test('top speed: traction is taken off at 160 km/h', () => {
  const sim = readySim({ start: { edge: 'main', s: 30 } })
  const s = sim.state
  sim.set('sifaIsolate', 1, 1)
  sim.set('throttle', 1, 1)
  let maxV = 0
  runUntil(sim, () => s.pos.s > 4000, 200, DT, () => { maxV = Math.max(maxV, s.speedKmh) })
  assert.ok(maxV > 159 && maxV < 163, `top speed ${maxV.toFixed(1)} km/h`)
})

test('rolling resistance: coasting from 100 km/h loses speed slowly', () => {
  const sim = readySim(START)
  const s = sim.state
  sim.set('throttle', 1, 1)
  drive(sim, () => s.speedKmh >= 100, 60)
  sim.set('throttle', 0, 1)
  sim.step(1.5)
  const v0 = s.speed
  sim.step(10)
  const a = (v0 - s.speed) / 10
  assert.ok(a > 0.03 && a < 0.12, `coasting deceleration ${a.toFixed(3)} m/s2`)
})

test('temperatures rise with load and the fans follow; they cool again', () => {
  const sim = readySim({ ...START, trainMass: 1500e3 })
  const s = sim.state
  sim.set('sifaIsolate', 1, 1)
  sim.press('sander', 1)
  sim.set('throttle', 1, 1)
  assert.ok(Math.abs(s.temps.motors - 12) < 3)
  assert.ok(Math.abs(s.fans.cooling - 0.2) < 0.01, 'base ventilation with the auxiliary converter on')
  sim.step(150)
  const hot = { ...s.temps }
  assert.ok(hot.motors > 60 && hot.motors < 140, `motors ${hot.motors.toFixed(0)} C`)
  assert.ok(hot.converter > 45 && hot.converter < 70, `converter ${hot.converter.toFixed(0)} C`)
  assert.ok(hot.transformerOil > 14 && hot.transformerOil < 90)
  assert.ok(s.fans.cooling > 0.6 && s.fans.motorBlowers > 0.4)
  sim.set('throttle', 0, 1)
  sim.set('trainBrake', 1, 1)
  runUntil(sim, () => s.speed === 0, 200)
  sim.step(300)
  assert.ok(s.temps.motors < hot.motors - 20 && s.temps.converter < hot.converter - 15)
  assert.ok(s.fans.cooling < 0.5)
})
