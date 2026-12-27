import test from 'node:test'
import assert from 'node:assert/strict'
import { LocoSim } from '../src/sim/loco.js'

/** A whole session as a list of [time, action]; run with a given frame time. */
const SCRIPT = [
  [0, (m) => m.set('battery', 1, 1)],
  [1, (m) => m.set('deskKey', 1, 1)],
  [9.5, (m) => m.set('panto', 1, 1)],
  [26, (m) => m.set('mcb', 1, 1)],
  [80, (m) => m.set('trainBrake', 1, 1)],
  [88, (m) => m.set('trainBrake', 0, 1)],
  [97, (m) => m.set('headlights', 1, 1)],
  [98, (m) => m.setPoints('spur')],
  [99, (m) => m.set('reverser', 1, 1)],
  [100, (m) => m.set('parkingBrake', 0, 1)],
  [103, (m) => m.set('afbSpeed', 40, 1)],
  [104, (m) => m.set('throttle', 0.7, 1)],
  [120, (m) => { m.release('sifaPedal', 1); m.press('sifaPedal', 1) }],
  [140, (m) => { m.release('sifaPedal', 1); m.press('sifaPedal', 1) }],
  [141, (m) => m.press('hornHigh', 1)],
  [142.5, (m) => m.release('hornHigh', 1)],
  [150, (m) => m.set('afbSpeed', 0, 1)],
  [150, (m) => m.set('throttle', 1, 1)],
  [160, (m) => { m.release('sifaPedal', 1); m.press('sifaPedal', 1) }],
  [165, (m) => m.set('throttle', -0.6, 1)],
  [175, (m) => m.set('trainBrake', 0.6, 1)],
  [200, (m) => m.set('locoBrake', 1, 1)],
]

function session(frame, until = 215) {
  const sim = new LocoSim()
  const events = []
  sim.on('*', (type, p) => events.push(`${sim.state.t.toFixed(4)} ${type} ${JSON.stringify(p)}`))
  let i = 0
  const n = Math.round(until / frame)
  for (let k = 0; k < n; k++) {
    const t = k * frame
    while (i < SCRIPT.length && SCRIPT[i][0] <= t + 1e-9) SCRIPT[i++][1](sim)
    sim.step(frame)
  }
  return { sim, events }
}

test('determinism: the same inputs give exactly the same state and the same events', () => {
  const a = session(1 / 60), b = session(1 / 60)
  assert.equal(JSON.stringify(a.sim.state), JSON.stringify(b.sim.state))
  assert.equal(JSON.stringify(a.sim.controls), JSON.stringify(b.sim.controls))
  assert.deepEqual(a.events, b.events)
  const s = a.sim.state
  assert.ok(s.odometer > 500, `the session really drove (${s.odometer.toFixed(0)} m)`)
  assert.equal(s.speed, 0)
  assert.equal(s.pos.edge, 'main')
})

test('robust to large and uneven steps: a slow frame rate gives nearly the same journey', () => {
  const a = session(1 / 60).sim.state
  const b = session(0.5).sim.state        // 2 frames a second: substepped inside
  const c = session(1 / 24).sim.state
  for (const o of [b, c]) {
    assert.ok(Math.abs(o.t - a.t) < 1e-6)
    assert.ok(Math.abs(o.odometer - a.odometer) < 30, `odometer ${o.odometer.toFixed(1)} vs ${a.odometer.toFixed(1)}`)
    assert.ok(Math.abs(o.mainRes - a.mainRes) < 0.1)
    assert.ok(Math.abs(o.brakeCyl - a.brakeCyl) < 0.05)
    assert.equal(o.pos.edge, a.pos.edge)
    assert.equal(o.speed, 0)
  }
})

test('one huge step is survived: every number stays finite and in range', () => {
  const sim = session(1 / 30, 160).sim     // at speed, under power
  const s = sim.state
  assert.ok(s.speedKmh > 30)
  sim.step(600)                            // ten minutes in one call, nobody at the pedal
  const walk = (o, path) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path}${k} = ${v}`)
      else if (v && typeof v === 'object' && k !== 'messages') walk(v, `${path}${k}.`)
    }
  }
  walk(s, '')
  assert.equal(s.speed, 0, 'the Sifa or the buffer stop has stopped it')
  assert.ok(s.mainRes >= 0 && s.mainRes <= 10.2)
  assert.ok(s.brakePipe >= 0 && s.brakePipe <= 5.01)
  assert.ok(s.brakeCyl >= 0 && s.brakeCyl <= 4.95)
  assert.ok(s.pantoAir >= 0 && s.pantoAir <= 8.01)
  assert.ok(s.batteryCharge > 0 && s.batteryCharge <= 1)
  assert.ok(s.messages.length <= 8)
  sim.step(0)
  sim.step(-1)
  sim.step(NaN)
  assert.ok(Number.isFinite(s.t))
})

test('messages: newest first, at most 8, each also sent as an event', () => {
  const sim = new LocoSim()
  const seen = []
  sim.on('message', (m) => seen.push(m))
  sim.set('battery', 1, 1)
  for (let i = 0; i < 12; i++) {
    sim.step(2.5)
    sim.set(i % 2 ? 'mcb' : 'throttle', 1, 1)   // refused: no desk
    sim.step(2.5)
    sim.set('parkingBrake', 0, 2)
  }
  const m = sim.state.messages
  assert.equal(m.length, 8)
  for (let i = 1; i < m.length; i++) assert.ok(m[i - 1].t >= m[i].t)
  for (const x of m) {
    assert.ok(['info', 'warn', 'fault'].includes(x.level))
    assert.ok(x.code && x.text)
  }
  assert.ok(seen.length > 8)
  assert.equal(seen.at(-1).text, m[0].text)
})

test('events: unsubscribe works, control events carry id, value and cab', () => {
  const sim = new LocoSim()
  const got = []
  const off = sim.on('control', (p) => got.push(p))
  sim.set('battery', 1, 1)
  sim.set('deskKey', 1, 2)
  sim.set('headlights', 2, 2)
  off()
  sim.set('headlights', 0, 2)
  assert.deepEqual(got, [{ id: 'battery', value: 1, cab: 1 }, { id: 'deskKey', value: 1, cab: 2 }, { id: 'headlights', value: 2, cab: 2 }])
  assert.equal(sim.set('nonsense', 1).ok, false)
})
