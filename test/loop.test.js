import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim } from '../src/sim/loco.js'
import { MAIN_LENGTH, MAIN_CLOSED, JUNCTION_S, SPUR_LENGTH, POINTS_ZONE, SPEED_LIMITS, TUNNELS, BRIDGES, TUNNEL_S0, PLACES, speedLimitAt } from '../src/sim/track.js'
import { readySim, runUntil, recorder, must, DT } from './_helpers.js'

const L = MAIN_LENGTH
const wrap = (x) => ((x % L) + L) % L
/** Shortest distance between two main-line positions round the loop. */
const gap = (a, b) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, L - d) }

/** Ready, Sifa isolated (as the game starts it), on the main line at s. */
function onMain(s, points = 'main', cab = 1) {
  const sim = readySim({ start: { edge: 'main', s }, points }, cab)
  must(sim.set('sifaIsolate', 1))
  return sim
}
function cruise(sim, kmh, lever = 1) {
  must(sim.set('trainBrake', 0))
  if (sim.state.brakePipe < 4.8) runUntil(sim, () => sim.state.brakePipe > 4.8, 30)
  must(sim.set('throttle', 0))
  must(sim.set('afbSpeed', kmh))
  must(sim.set('throttle', lever))
}
function stop(sim) {
  const s = sim.state
  sim.set('throttle', 0)
  sim.set('trainBrake', 1)
  if (s.speed !== 0) runUntil(sim, () => s.speed === 0, 200)
  sim.step(0.5)
}

test('the main line is a loop: no ends', () => {
  assert.equal(MAIN_CLOSED, true)
  assert.ok(L > 15000 && L < 15500)
  assert.equal(TUNNELS.at(-1).s1, L)
  assert.equal(TUNNELS.at(-1).s0, TUNNEL_S0)
})

test('a full lap eastbound comes back to the same place, the odometer has counted one loop', () => {
  const s0 = 700
  const sim = onMain(s0)
  const s = sim.state
  const rec = recorder(sim)
  cruise(sim, 120)
  let wraps = 0, last = s.pos.s, maxTunnel = 0
  const limits = [s.speedLimit], bridges = [], tunnelsIn = new Set()
  runUntil(sim, () => s.odometer >= L, 900, DT, () => {
    assert.ok(s.pos.s >= 0 && s.pos.s < L, `s = ${s.pos.s} stays within the loop`)
    if (s.pos.s < last - L / 2) wraps++
    else assert.ok(s.pos.s >= last, 'eastbound: s only grows')
    last = s.pos.s
    if (s.speedLimit !== limits.at(-1)) limits.push(s.speedLimit)
    if (s.onBridge && s.onBridge !== bridges.at(-1)) bridges.push(s.onBridge)
    if (s.tunnel > 0) { maxTunnel = Math.max(maxTunnel, s.tunnel); tunnelsIn.add(TUNNELS.find((t) => s.pos.s >= t.s0 && s.pos.s <= t.s1).id) }
  })
  assert.equal(wraps, 1)
  assert.equal(s.pos.edge, 'main')
  assert.ok(Math.abs(s.pos.s - wrap(s0 + s.odometer)) < 1e-6, 'position = start + distance run, round the loop')
  assert.ok(gap(s.pos.s, s0) < 1, `back at s = ${s.pos.s.toFixed(2)}`)
  assert.ok(Math.abs(s.speedKmh - 120) < 1.5, 'still cruising')
  assert.equal(s.emergency, false)
  assert.equal(rec.count('buffer'), 0)
  assert.equal(rec.count('emergency'), 0)
  assert.equal(rec.count('points'), 0, 'through the points from the west with the points set to main: nothing')
  // what it met on the way, in order
  const order = SPEED_LIMITS.main.map((q) => q[2])
  const i0 = SPEED_LIMITS.main.findIndex(([f, t]) => s0 >= f && s0 <= t)
  const expected = [...order.slice(i0), ...order.slice(0, i0 + 1)].filter((v, i, a) => i === 0 || v !== a[i - 1])
  assert.deepEqual(limits, expected, 'every speed limit of the loop, in order')
  assert.deepEqual(bridges, BRIDGES.map((b) => b.id))
  assert.deepEqual([...tunnelsIn], TUNNELS.map((t) => t.id))
  const longest = Math.max(...TUNNELS.map((t) => (t.s1 - t.s0) / 2))
  assert.ok(Math.abs(maxTunnel - longest) < 1, `deepest point ${maxTunnel.toFixed(0)} m from a portal`)
  assert.equal(s.tunnel, 0)
  assert.equal(s.onBridge, null)
})

test('a full lap westbound too (reverser back from cab 1, points set to main)', () => {
  const s0 = 700
  const sim = onMain(s0, 'main')
  const s = sim.state
  must(sim.set('reverser', -1))
  cruise(sim, 100)
  let wraps = 0, last = s.pos.s
  runUntil(sim, () => s.odometer >= L, 900, DT, () => {
    assert.ok(s.pos.s >= 0 && s.pos.s < L)
    if (s.pos.s > last + L / 2) wraps++
    else assert.ok(s.pos.s <= last, 'westbound: s only falls')
    last = s.pos.s
  })
  assert.equal(wraps, 1)
  assert.equal(s.pos.edge, 'main', 'straight on at the junction')
  assert.ok(s.speed < -25)
  assert.ok(Math.abs(s.pos.s - wrap(s0 - s.odometer)) < 1e-6)
  assert.ok(gap(s.pos.s, s0) < 1)
  assert.equal(s.emergency, false)
})

test('a lap from cab 2 runs westbound with speed negative', () => {
  const sim = onMain(3000, 'main', 2)
  const s = sim.state
  cruise(sim, 120)
  runUntil(sim, () => s.odometer >= 4000, 300)
  assert.ok(s.speed < 0 && s.direction === -1)
  assert.ok(Math.abs(s.pos.s - wrap(3000 - s.odometer)) < 1e-6)
  assert.ok(s.pos.s > L - 1100, 'it has gone through the seam into the turning tunnel')
  assert.ok(s.tunnel > 0)
})

for (const dir of [1, -1]) {
  test(`passing the seam ${dir > 0 ? 'eastbound' : 'westbound'}: speed, wheel angle, brakes and air are continuous`, () => {
    const sim = onMain(dir > 0 ? L - 300 : 300)
    const s = sim.state
    const rec = recorder(sim)
    if (dir < 0) must(sim.set('reverser', -1))
    must(sim.set('throttle', 0.5))
    runUntil(sim, () => gap(s.pos.s, 0) < 150, 60)
    must(sim.set('throttle', 0))
    must(sim.set('trainBrake', 0.05))                // a first brake step as it crosses: a brake state to keep
    sim.step(3)                                      // let the application settle before watching
    assert.ok(gap(s.pos.s, 0) > 40 && s.te < -20, 'still before the seam, electric brake working')
    let crossed = 0, p = snapshot(s)
    runUntil(sim, () => gap(s.pos.s, 0) > 30 && crossed > 0, 60, DT, () => {
      const q = snapshot(s)
      const jump = Math.abs(q.s - p.s) > L / 2
      if (jump) crossed++
      const ds = jump ? gap(q.s, p.s) : Math.abs(q.s - p.s)
      assert.ok(Math.abs(ds - Math.abs(q.v + p.v) / 2 * DT) < 1e-9, 'the step along the track is v dt, seam or not')
      assert.ok(Math.abs(q.v - p.v) < 0.03, `speed is continuous (${p.v} -> ${q.v})`)
      assert.ok(Math.abs((q.wheel - p.wheel) - q.v / 0.625 * DT) < 1e-9, 'the wheels turn with the speed')
      assert.ok(Math.abs(q.cyl - p.cyl) < 0.05 && Math.abs(q.pipe - p.pipe) < 0.02 && Math.abs(q.mr - p.mr) < 0.01)
      assert.ok(Math.abs(q.te - p.te) < 2 && Math.abs(q.acc - p.acc) < 0.25)
      assert.ok(Math.abs(q.odo - p.odo - ds) < 1e-9)
      assert.ok(Math.abs(q.tunnel - p.tunnel) < 1, 'tunnel depth is continuous at the portal')
      p = q
    })
    assert.equal(crossed, 1)
    assert.ok(dir > 0 ? s.speed > 3 : s.speed < -3, 'still rolling')
    assert.equal(s.emergency, false)
    assert.equal(rec.count('buffer') + rec.count('emergency') + rec.count('mcbOpen'), 0)
    assert.ok(Math.abs(s.brakePipe - 4.545) < 0.01, 'the brake application held through the seam')
    if (dir > 0) assert.equal(s.tunnel, 0, 'out of the north portal')
    else assert.ok(Math.abs(s.tunnel - (L - s.pos.s)) < 1e-9, 'in the turning tunnel')
  })
}
function snapshot(s) {
  return { s: s.pos.s, v: s.speed, wheel: s.wheelAngle, cyl: s.brakeCyl, pipe: s.brakePipe, mr: s.mainRes, te: s.te, acc: s.accel, odo: s.odometer, tunnel: s.tunnel }
}

test('speed limit, tunnel and bridge state at the right places round the loop', () => {
  for (const [f, t, v] of SPEED_LIMITS.main) {
    for (const at of [f + 1, (f + t) / 2, t - 1]) {
      const s = new LocoSim({ start: { edge: 'main', s: at } }).state
      assert.equal(s.speedLimit, v, `limit ${v} at s = ${at.toFixed(0)}`)
    }
  }
  assert.equal(SPEED_LIMITS.main[0][0], 0)
  assert.equal(SPEED_LIMITS.main.at(-1)[1], L)
  for (let i = 1; i < SPEED_LIMITS.main.length; i++) assert.equal(SPEED_LIMITS.main[i][0], SPEED_LIMITS.main[i - 1][1], 'no gaps')
  for (const t of TUNNELS) {
    const mid = (t.s0 + t.s1) / 2
    assert.ok(Math.abs(new LocoSim({ start: { edge: 'main', s: mid } }).state.tunnel - (t.s1 - t.s0) / 2) < 1e-9)
    assert.ok(Math.abs(new LocoSim({ start: { edge: 'main', s: t.s0 + 25 } }).state.tunnel - 25) < 1e-9)
    assert.equal(new LocoSim({ start: { edge: 'main', s: t.s0 - 5 } }).state.tunnel, 0)
  }
  for (const b of BRIDGES) {
    assert.equal(new LocoSim({ start: { edge: 'main', s: (b.s0 + b.s1) / 2 } }).state.onBridge, b.id)
    assert.equal(new LocoSim({ start: { edge: 'main', s: b.s1 + 5 } }).state.onBridge, null)
  }
  const depot = new LocoSim().state
  assert.equal(depot.tunnel, 0)
  assert.equal(depot.onBridge, null)
  assert.equal(depot.speedLimit, speedLimitAt(PLACES.locoStart))

  // and on the move the limit changes exactly at the board
  const sim = onMain(JUNCTION_S + 20)
  const s = sim.state
  assert.equal(s.speedLimit, 40)
  cruise(sim, 40, 0.4)
  runUntil(sim, () => s.speedLimit !== 40, 60)
  assert.equal(s.speedLimit, 120)
  assert.ok(s.pos.s > JUNCTION_S + 60 && s.pos.s < JUNCTION_S + 60.3)
})

test('out of the depot, once round the loop, and back into the depot road from the east', () => {
  const sim = readySim()
  const s = sim.state
  const rec = recorder(sim)
  must(sim.set('sifaIsolate', 1))
  must(sim.setPoints('spur'))
  cruise(sim, 20, 0.3)
  runUntil(sim, () => s.pos.edge === 'main' && s.pos.s > POINTS_ZONE[1] + 15, 200)
  assert.equal(s.points, 'spur', 'still set for the depot just after clearing them')
  must(sim.set('afbSpeed', 120))
  must(sim.set('throttle', 1))
  runUntil(sim, () => s.pos.s > TUNNEL_S0, 900)
  must(sim.set('afbSpeed', 40))                     // through the tunnel and the points
  runUntil(sim, () => s.pos.s > POINTS_ZONE[1] + 60 && s.pos.s < 2000, 300)
  stop(sim)
  assert.equal(s.pos.edge, 'main')
  assert.equal(s.emergency, false, 'no run-through coming from the west: the points went back to normal by themselves')
  const auto = rec.first('points', (p) => p.auto)
  assert.equal(auto[1].to, 'main')
  assert.ok(rec.first('message', (m) => m.code === 'POINTS_NORMAL'))
  const lap = s.odometer
  assert.ok(lap > L + SPUR_LENGTH - 78 && lap < L + SPUR_LENGTH + 300, `one loop and a bit: ${lap.toFixed(0)} m`)
  // into the depot: points to the depot road, reverse
  assert.equal(s.pointsLocked, false)
  must(sim.setPoints('spur'))
  must(sim.set('reverser', -1))
  cruise(sim, 20, 0.3)
  runUntil(sim, () => s.pos.edge === 'spur' && s.pos.s < 130, 300)
  stop(sim)
  assert.equal(s.pos.edge, 'spur')
  assert.ok(s.pos.s > 40 && s.pos.s < 130, `on the depot road at s = ${s.pos.s.toFixed(0)}`)
  assert.equal(s.emergency, false)
  assert.equal(rec.count('emergency'), 0)
  assert.equal(rec.count('buffer'), 0)
  assert.equal(s.speedLimit, 20)
  assert.equal(s.points, 'spur', 'the train is on the depot side: they stay')
  sim.step(300)
  assert.equal(s.points, 'main', 'but not for more than 5 minutes')
})

test('all the way round, and somebody has set the points towards the depot meanwhile: a run-through from the west', () => {
  const sim = readySim()
  const s = sim.state
  const rec = recorder(sim)
  must(sim.set('sifaIsolate', 1))
  must(sim.setPoints('spur'))
  cruise(sim, 20, 0.3)
  runUntil(sim, () => s.pos.edge === 'main' && s.pos.s > POINTS_ZONE[1] + 15, 200)
  must(sim.set('afbSpeed', 120))
  must(sim.set('throttle', 1))
  runUntil(sim, () => s.pos.s > TUNNEL_S0, 900)
  must(sim.set('afbSpeed', 40))
  assert.equal(s.emergency, false)
  assert.equal(s.points, 'main')
  must(sim.setPoints('spur'))
  runUntil(sim, () => s.emergency, 300)
  assert.match(s.emergencyReason, /run through/i)
  assert.equal(s.pos.edge, 'main')
  assert.ok(Math.abs(s.pos.s + 9.49 - JUNCTION_S) < 0.5, 'when the leading end reaches the points, coming from the west')
  assert.ok(s.odometer > L, 'after a whole loop')
  assert.equal(rec.first('points', (p) => p.forced)[1].to, 'main')
  assert.equal(s.points, 'main')
  assert.ok(rec.first('message', (p) => p.code === 'POINTS_RUN_THROUGH' && p.level === 'fault'))
  runUntil(sim, () => s.speed === 0, 60)
  assert.equal(s.pos.edge, 'main')
})
