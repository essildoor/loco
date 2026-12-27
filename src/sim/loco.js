// LocoSim: the behaviour of the locomotive (Siemens Vectron AC type, 15 kV 16.7 Hz, Bo'Bo', 6,400 kW, 300 kN,
// 160 km/h, 87 t), German-style operation. Pure JavaScript: no three.js, no DOM, deterministic, runs in node.
// The contract (control ids, state fields, events) is in CLAUDE.md; this file is the single source of truth.
//
// track.LIMITS are buffer-face positions: the loco's centre stays 9.49 m inside the depot buffer stop. The main line
//   is a closed loop (s wraps at MAIN_LENGTH = 0, inside track.js): the loco always faces the same way round it, cab 1
//   towards increasing s, and nothing here compares main-line s values across the seam (the points are at s = 600).
// ASSUMPTION: both desks share one set of control positions (`sim.controls`); only the driver's key is per cab.
//   `controls.deskKeyCab` (0|1|2) says in which cab the key is turned; `controls.deskKey` is 1 when either is.
// ASSUMPTION: `index` in pantoUp / pantoDown / pantoContact is the index into `state.panto` (0 = panto 1).
//
// Things that are real and worth knowing when reading the code:
//  - The pantograph and its control circuit have their own small air circuit. After a night stabled it is empty, and
//    the main reservoir pipe only feeds it through an overflow valve above 6 bar, so the battery-fed auxiliary
//    compressor has to fill it first.
//  - The distributor (control valve) sets the brake-cylinder pressure from the difference between its control
//    reservoir (charged to the released brake-pipe pressure, 5.0 bar) and the brake pipe: 1.5 bar drop = 3.8 bar.
//    With an empty control reservoir (stabled loco) it gives nothing: the spring parking brake holds the loco.
//  - Blending: on a train-brake application the electric brake does the work and the brake computer holds the
//    cylinders back by the same force; below about 8 km/h the electric brake fades and the friction brake takes over.
//  - After any traction lock the power lever must be returned to 0 before power comes back.
//  - The train: five coaches (track.RAKE) with their own distributors on the brake pipe. Coupled, locomotive and rake
//    are one rigid train; the locomotive's centre (state.pos) is the reference and everything else is placed from it
//    with track.advance, so every vehicle follows the points the same way. The points are locked under any part of the
//    train, so the route cannot change in the middle of it.
//  - The points are a locally operated turnout with a normal position ('main'): set to 'spur', they return by
//    themselves 8 s after a train has passed over them and is clear on the main line, or after 5 minutes.
//
// ASSUMPTION: state.doors.left / right are seen from the active cab (as the `doors` control is); the physical sides
//   are state.doors.trackLeft / trackRight (left / right of increasing s = the coach frame's +X / -X).

import { advance, speedLimitAt, trackPose, tunnelDepth, bridgeAt, stationAt, loopDistance, LIMITS, POINTS_ZONE, JUNCTION_S, SPUR_LENGTH, MAIN_LENGTH, STATIONS, RAKE } from './track.js'

const G = 9.81
const MAX_H = 1 / 60

/** The numbers of the model (SI: N, W, kg, m/s; bar for air). */
export const SPEC = Object.freeze({
  mass: 87000,             // kg
  rotaryFactor: 1.06,      // rotating masses (wheelsets, rotors) as extra inertia
  halfLength: 9.49,        // m, centre to buffer face
  wheelRadius: 0.625,      // m
  powerMax: 6.4e6,         // W at the rail
  teMax: 300e3,            // N starting tractive effort
  ebMax: 150e3,            // N electric (regenerative) brake
  ebFadeFromKmh: 8,        // electric brake full above this ...
  ebFadeToKmh: 3,          // ... and gone below this
  teRamp: 100e3,           // N/s, jerk limit on effort
  vMaxKmh: 160,
  overspeedTripKmh: 165,
  muDry: 0.33, muSand: 0.40,
  davis: [1200, 28, 4.2],  // N, N/(m/s), N/(m/s)^2 : about 5.2 kN at 100 km/h, 10.7 kN at 160 km/h
  // electrical
  lineNominal: 15.0, lineMin: 12.0, lineMax: 17.25, lineResistance: 1.6, // kV, kV, kV, ohm (wire + return)
  batteryKWh: 20, bootTime: 8, auxConverterDelay: 2,
  // pantograph and its air
  pantoRise: 6, pantoDrop: 3, pantoAirMin: 3.5, pantoAirSink: 3.0,
  auxCompCutOut: 5.0, auxCompFillTime: 12,   // 0 -> 5.0 bar in 12 s (3.5 bar after 8.4 s)
  pantoFeedFromMainAbove: 6.0,
  // main air
  mainResStart: 4.0, compCutIn: 8.5, compCutOut: 10.0, compRate: 0.105, mainLeak: 0.0008, // bar, bar/s
  // brake
  pipeReleased: 5.0, pipeFirstStep: 4.6, pipeFullService: 3.5,
  cylMax: 3.8, cylEmergency: 4.9,           // bar: full service / rapid (high-pressure stage of the R brake)
  brakeForcePerBar: 24e3,                    // N per bar of cylinder pressure, whole loco
  parkingForce: 45e3,                        // N, spring brake
  parkingReleaseMin: 4.8, parkingReapply: 4.3,
  tractionPipeMin: 4.7,
  // Sifa
  sifaInterval: 30, sifaLamp: 2.5, sifaHorn: 2.5, sifaMinKmh: 3,
  ambient: 12,
  // the rake of coaches (lengths and masses: track.RAKE)
  coachDavis: [612, 8, 0.65],                // per coach: N, N/(m/s), N/(m/s)^2
  coachRotary: 1.04,
  coachBrakePerBar: 14.3e3,                  // N per bar and coach: full service about 1.0 m/s2 for the whole train
  rakePipeVolume: 2.5,                       // the rake's pipe and reservoirs, in units of the locomotive's
  bufferTouch: 0.15,                         // m: buffers count as touching
  softContactKmh: 5, hardShuntKmh: 12,
  doorOpenTime: 3, doorCloseTime: 4, doorReleaseMaxKmh: 3,
  pointsReturnAfter: 8, pointsHold: 300,     // s
  alarmDirectBelowKmh: 10, alarmOverrideTime: 10,   // passenger emergency brake: no override below; s to acknowledge
})
/** Where the locomotive stands at the start: coupled to the east end of the rake on the depot road. */
export const DEFAULT_START = Object.freeze({ edge: 'spur', s: 215 })

const CONTROLS = {
  battery: { kind: 'toggle', desk: false },
  deskKey: { kind: 'toggle', desk: false },
  reverser: { kind: 'multi', min: -1, max: 1, desk: true },
  panto: { kind: 'toggle', desk: true },
  mcb: { kind: 'toggle', desk: true },
  throttle: { kind: 'lever', min: -1, max: 1, desk: true },
  trainBrake: { kind: 'lever', min: 0, max: 1.25, desk: true },
  locoBrake: { kind: 'lever', min: 0, max: 1, desk: true },
  parkingBrake: { kind: 'toggle', desk: true },
  sifaPedal: { kind: 'momentary', desk: true },
  sifaIsolate: { kind: 'toggle', desk: false },
  headlights: { kind: 'multi', min: 0, max: 2, desk: true },
  cabLight: { kind: 'toggle', desk: false },
  deskLight: { kind: 'toggle', desk: true },
  hornHigh: { kind: 'momentary', desk: true },
  hornLow: { kind: 'momentary', desk: true },
  sander: { kind: 'momentary', desk: true },
  wiper: { kind: 'multi', min: 0, max: 2, desk: true },
  emergencyStop: { kind: 'toggle', desk: false },
  afbSpeed: { kind: 'lever', min: 0, max: 160, desk: true },
  coupling: { kind: 'toggle', desk: false },
  doors: { kind: 'multi', min: -1, max: 1, desk: true },
  passengerAlarm: { kind: 'toggle', desk: false },
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
const OK = Object.freeze({ ok: true, reason: null })
const WHY_PIPE = `Brake pipe below ${SPEC.tractionPipeMin} bar`
const WHY_OVERSPEED = `Overspeed: above ${SPEC.overspeedTripKmh} km/h`
const WHY_DOORS = 'Doors not closed'
const WHY_ZERO = 'Power lever must be returned to 0'
const wrapL = (x) => ((x % MAIN_LENGTH) + MAIN_LENGTH) % MAIN_LENGTH
const eqOf = (p) => (p.edge === 'spur' ? JUNCTION_S - (SPUR_LENGTH - p.s) : p.s)

/** Distance from a to b going in direction dir (+1 = increasing s) along the route the points give; Infinity if not that way. */
function along(a, b, dir, points) {
  let d
  if (dir > 0) {
    if (b.edge === 'spur') d = a.edge === 'spur' ? b.s - a.s : Infinity
    else if (a.edge === 'spur') d = SPUR_LENGTH - a.s + wrapL(b.s - JUNCTION_S)
    else { d = wrapL(b.s - a.s); if (d > MAIN_LENGTH - 1) d -= MAIN_LENGTH }
  } else {
    if (a.edge === 'spur') d = b.edge === 'spur' ? a.s - b.s : Infinity
    else if (b.edge === 'spur') d = points === 'spur' && a.s >= JUNCTION_S ? a.s - JUNCTION_S + SPUR_LENGTH - b.s : Infinity
    else {
      d = wrapL(a.s - b.s)
      if (d > MAIN_LENGTH - 1) d -= MAIN_LENGTH
      else if (points === 'spur' && a.s >= JUNCTION_S && d > a.s - JUNCTION_S) d = Infinity // it would turn into the depot first
    }
  }
  return d > -1 ? d : Infinity
}

export class LocoSim {
  /**
   * @param {object} [opts]
   * @param {{edge: string, s: number}} [opts.start]  the locomotive's centre (default: DEFAULT_START)
   * @param {'main'|'spur'} [opts.points]
   * @param {'coupled'|'none'|{edge: string, s: number}} [opts.rake]  the five coaches: coupled behind (west of) the
   *   locomotive (default), absent, or standing uncoupled with their east buffer face at the given position
   * @param {number} [opts.trainMass]  extra hauled mass, kg (default 0)
   */
  constructor(opts = {}) {
    this.spec = SPEC
    this.trainMass = opts.trainMass ?? 0
    const start = opts.start ?? DEFAULT_START
    const points = opts.points ?? 'main'
    const rakeOpt = opts.rake ?? 'coupled'
    this._hasRake = rakeOpt !== 'none' && rakeOpt !== false
    const coupled = rakeOpt === 'coupled' ? 'east' : false
    this.controls = {
      battery: 0, deskKey: 0, deskKeyCab: 0, reverser: 0, panto: 0, mcb: 0, throttle: 0, trainBrake: 0, locoBrake: 0,
      parkingBrake: 1, sifaPedal: 0, sifaIsolate: 0, headlights: 0, cabLight: 0, deskLight: 0, hornHigh: 0, hornLow: 0,
      sander: 0, wiper: 0, emergencyStop: 0, afbSpeed: 0, points, coupling: coupled ? 1 : 0, doors: 0, passengerAlarm: 0,
    }
    this.state = {
      t: 0, batteryOn: false, busVoltage: 0, batteryCharge: 0.82, displaysUp: 0, activeCab: 0,
      reverser: 0, direction: 0,
      panto: [{ cmd: 0, h: 0, contact: false }, { cmd: 0, h: 0, contact: false }],
      pantoAir: 0, auxCompressorOn: false,
      lineVoltage: SPEC.lineNominal, primaryVoltage: 0, mcbClosed: false, mcbTrip: null,
      transformerOn: false, auxConverterOn: false, batteryCharging: false,
      compressorOn: false, mainRes: SPEC.mainResStart, brakePipe: 0, brakeCyl: 0, parkingBrakeApplied: true,
      tractionReady: false, tractionInhibit: 'Battery off',
      te: 0, teMax: 0, power: 0, lineCurrent: 0, brakeForce: SPEC.parkingForce / 1000,
      speed: 0, speedKmh: 0, accel: 0, odometer: 0,
      pos: { edge: start.edge, s: start.s }, points, pointsLocked: false, speedLimit: 0,
      tunnel: 0, onBridge: null,   // metres to the nearer portal while inside a tunnel (else 0); bridge id or null
      // the rake: pos = its east buffer face (null when there is no rake); gap = m between the locomotive's buffers and
      // the nearer rake end (0 coupled or touching, null when more than 500 m away or not on the way)
      rake: { coupled, pos: this._hasRake ? { edge: start.edge, s: start.s } : null, speed: 0, brakeCyl: 0, brakePipe: 0, gap: coupled ? 0 : null },
      buffered: coupled !== false,
      doors: { left: 0, right: 0, closed: true, trackLeft: 0, trackRight: 0, openFor: 0 },
      station: null,
      passengerAlarm: false,       // false | 'pulled' (the driver is warned and may override) | 'braking'
      wheelAngle: 0, wheelSlip: 0, sanding: false,
      temps: { transformerOil: SPEC.ambient, converter: SPEC.ambient, motors: SPEC.ambient },
      fans: { cooling: 0, motorBlowers: 0 },
      sifa: { isolated: false, timer: 0, stage: 0 },
      emergency: false, emergencyReason: null,
      lights: { head: 0, cab: 0, desk: 0 }, wiper: 0, horn: { high: false, low: false },
      messages: [],
    }
    // internals (not part of the contract)
    this._listeners = new Map()
    this._keyCab = 0
    this._pantoUp = [false, false]     // effective "valve open" per pantograph
    this._pantoAirOk = false
    this._pantoSinkWarned = false
    this._auxTimer = 0
    this._ctrlRes = 0                  // distributor control reservoir, bar
    this._cylAuto = 0                  // distributor output, bar
    this._cylDirect = 0                // direct brake output, bar
    this._pbFrac = 1                   // parking brake: 1 = springs fully applied
    this._pbTarget = 1
    this._pbAirOk = false
    this._teCmd = 0                    // N: + traction, - electric brake (before the adhesion limit)
    this._adhCap = SPEC.teMax          // N: wheel-slip controller's cap
    this._slipBurst = 0
    this._zeroLock = false             // power lever must go back to 0
    this._zeroLockCause = null         // what locked traction while the lever was forward
    this._zeroLockTold = false
    this._paT = 0                      // passenger emergency brake: seconds since the handle was pulled
    this._paAck = false                // ... and the driver has acknowledged (power off, brake applied)
    this._tractionOn = false
    this._emg = null                   // latched emergency brake reason
    this._emgText = null
    this._overLimit = false
    this._overMax = false
    this._curveAt = -1
    this._battLowWarned = false
    // train
    this._gap = 0                      // m between the buffers when coupled (at most SPEC.bufferTouch)
    this._westExt = SPEC.halfLength    // from the locomotive's centre to the west / east end of the train
    this._eastExt = SPEC.halfLength
    this._rakeW = { edge: start.edge, s: start.s }   // the rake's west buffer face
    this._gapE = Infinity              // uncoupled: locomotive's east buffers to the rake's west face, going east
    this._gapW = Infinity              // and its west buffers to the rake's east face, going west
    this._rakeCtrl = 0                 // the coaches' distributor control reservoirs, bar
    this._curveR = 0                   // curve resistance of the whole train, N
    this._doorSide = 0                 // released side, physical: -1 = left of increasing s, +1 = right, 0 = none
    this._lastCab = 1
    this._doorsRollWarned = false
    this._station = { id: null, name: null, side: 0, distance: 0, atPlatform: false }
    this._stDir = 1
    this._wasMoving = false
    // points: normal position 'main'
    this._ptAge = 0
    this._ptPassed = false
    this._ptClear = 0
    if (this._hasRake) {
      if (coupled) { this._extents(); this._placeRake() }
      else {
        const e = rakeOpt
        this.state.rake.pos.edge = e.edge; this.state.rake.pos.s = e.s
        const w = advance(e, -RAKE.length, points)
        this._rakeW.edge = w.edge; this._rakeW.s = w.s
        this._gaps()
      }
    }
    this.state.pointsLocked = this._overPoints()
    this._whereAmI()
    this._updateStation()
  }

  // ---- events ------------------------------------------------------------------------------------------------------
  /** Subscribe. type '*' receives (type, payload). Returns an unsubscribe function. */
  on(type, fn) {
    let l = this._listeners.get(type)
    if (!l) this._listeners.set(type, (l = []))
    l.push(fn)
    return () => this.off(type, fn)
  }

  off(type, fn) {
    const l = this._listeners.get(type)
    if (!l) return
    const i = l.indexOf(fn)
    if (i >= 0) l.splice(i, 1)
  }

  _emit(type, payload) {
    const l = this._listeners.get(type)
    if (l) for (let i = 0; i < l.length; i++) l[i](payload)
    const all = this._listeners.get('*')
    if (all) for (let i = 0; i < all.length; i++) all[i](type, payload)
  }

  _msg(level, code, text) {
    const m = this.state.messages
    if (m.length && m[0].code === code && this.state.t - m[0].t < 2) return // one line while a lever is dragged
    m.unshift({ t: this.state.t, level, code, text })
    if (m.length > 8) m.pop()
    this._emit('message', { level, code, text })
  }

  _refuse(code, reason) {
    this._msg('warn', code, reason)
    return { ok: false, reason }
  }

  // ---- controls ----------------------------------------------------------------------------------------------------
  /** Move a control. cab = 1|2: the cab the hand is in (omitted = the active cab). Returns { ok, reason }. */
  set(id, value, cab) {
    if (id === 'points') return this.setPoints(value === 'toggle' || value === undefined ? (this.state.points === 'main' ? 'spur' : 'main') : value)
    const def = CONTROLS[id]
    if (!def) return { ok: false, reason: `Unknown control '${id}'` }
    if (def.kind === 'momentary') return value ? this.press(id, cab) : this.release(id, cab)
    const s = this.state, c = this.controls
    cab = cab === 1 || cab === 2 ? cab : undefined

    // normalise the value
    let v = Number(value)
    if (value === true) v = 1
    if (value === false) v = 0
    if (!Number.isFinite(v)) return { ok: false, reason: `Bad value for '${id}'` }
    if (def.kind === 'toggle') v = v ? 1 : 0
    else if (def.kind === 'multi') v = clamp(Math.round(v), def.min, def.max)
    else {
      v = clamp(Math.round(v * 1000) / 1000, def.min, def.max)
      if (id === 'trainBrake' && v > 1) v = c.trainBrake > 1 && v < 1.25 ? 1 : 1.25 // the emergency notch
      if (id === 'afbSpeed') v = Math.round(v)
    }

    if (id === 'deskKey') return this._setDeskKey(v, cab)

    if (def.desk) {
      const why = this._deskRefusal(cab)
      if (why) return this._refuse('DESK_INACTIVE', why)
    }
    if (v === c[id]) return OK
    const moving = Math.abs(s.speed) > 0.03

    switch (id) {
      case 'reverser':
        if (c.throttle !== 0) return this._refuse('REV_LOCK_POWER', 'Reverser locked: power lever not at 0')
        if (moving) return this._refuse('REV_LOCK_MOVING', 'Reverser locked: locomotive is moving')
        break
      case 'panto':
        if (v === 1) {
          const sel = s.activeCab === 2 ? 0 : 1          // the rear one seen from the occupied cab
          s.panto[sel].cmd = 1; s.panto[1 - sel].cmd = 0
          if (s.pantoAir < SPEC.pantoAirMin) this._msg('info', 'PANTO_AIR_LOW', `Pantograph air ${s.pantoAir.toFixed(1)} bar: auxiliary compressor fills to ${SPEC.pantoAirMin} bar first`)
        } else {
          if (s.mcbClosed) this._openMcb('pantograph lowered', false)
          s.panto[0].cmd = 0; s.panto[1].cmd = 0
        }
        this._emit('relay', { what: 'pantoValve', on: v === 1 })
        break
      case 'mcb':
        if (v === 1) {
          if (c.emergencyStop) return this._refuse('MCB_EMERGENCY', 'Main circuit breaker blocked: emergency stop is pressed')
          if (!s.panto[0].contact && !s.panto[1].contact) {
            return this._refuse('MCB_NO_PANTO', s.panto[0].cmd || s.panto[1].cmd
              ? 'Main circuit breaker blocked: pantograph not yet on the wire'
              : 'Main circuit breaker blocked: no pantograph raised')
          }
          if (s.primaryVoltage < SPEC.lineMin || s.primaryVoltage > SPEC.lineMax) return this._refuse('MCB_VOLTAGE', 'Main circuit breaker blocked: line voltage out of range')
          if (c.throttle !== 0) return this._refuse('MCB_POWER', 'Main circuit breaker blocked: power lever not at 0')
          c.mcb = 1
          s.mcbClosed = true; s.mcbTrip = null; s.transformerOn = true; this._auxTimer = 0
          this._emit('mcbClose', {})
          this._emit('relay', { what: 'mcb', on: true })
          this._msg('info', 'MCB_CLOSED', 'Main circuit breaker closed: transformer energised')
        } else {
          this._openMcb('switched off by the driver', false)
        }
        break
      case 'parkingBrake':
        if (v === 0 && s.mainRes < SPEC.parkingReleaseMin) {
          return this._refuse('PB_NO_AIR', `Parking brake cannot release: main reservoir below ${SPEC.parkingReleaseMin} bar`)
        }
        break
      case 'trainBrake':
        if (v > c.trainBrake) this._emit('brakeApply', { kind: v > 1 ? 'emergency' : 'train' })
        else this._emit('brakeRelease', { kind: 'train' })
        break
      case 'locoBrake':
        this._emit(v > c.locoBrake ? 'brakeApply' : 'brakeRelease', { kind: 'loco' })
        break
      case 'emergencyStop':
        if (v === 1) {
          c.emergencyStop = 1
          this._openMcb('emergency stop', true)
          this._emergency('Emergency stop button')
        }
        break
      case 'coupling': {
        const r = v === 1 ? this._couple() : this._uncouple()
        if (!r.ok) return r
        break
      }
      case 'doors':
        if (v !== 0) {
          if (!s.rake.coupled) return this._refuse('DOORS_NO_TRAIN', 'Doors: no train coupled')
          if (s.speedKmh >= SPEC.doorReleaseMaxKmh) return this._refuse('DOORS_MOVING', `Doors can only be released below ${SPEC.doorReleaseMaxKmh} km/h`)
          const side = v * (s.activeCab === 2 ? -1 : 1)
          this._doorSide = side
          s.doors.closed = false
          const mid = advance(s.rake.pos, -RAKE.length / 2, s.points)
          const st = Math.abs(s.speed) < 0.03 ? stationAt(mid.edge, mid.s) : null
          if (!st || st.side !== side) this._msg('warn', 'DOORS_NO_PLATFORM', `No platform on the ${v < 0 ? 'left' : 'right'}!`)
          else this._msg('info', 'DOORS_RELEASED', `Doors released on the ${v < 0 ? 'left' : 'right'}`)
          this._emit('doorsRelease', { side: v })
        } else {
          this._doorSide = 0
          this._emit('doorsClosing', {})
        }
        break
      case 'passengerAlarm':
        if (v === 1) {
          if (!this._hasRake) return this._refuse('ALARM_NO_TRAIN', 'Passenger emergency brake: there are no coaches')
          if (!s.rake.coupled) {
            this._passengerAlarm('braking')
            this._msg('info', 'PASSENGER_ALARM', 'Passenger emergency brake pulled in the standing coaches')
          } else if (s.speedKmh < SPEC.alarmDirectBelowKmh || this._alongsidePlatform()) {
            this._passengerAlarm('braking')          // at a platform or at walking pace: it brakes at once
            this._emergency('Passenger emergency brake')
          } else {
            this._paT = 0
            this._paAck = false
            this._passengerAlarm('pulled')
            this._msg('warn', 'PASSENGER_ALARM', 'Passenger emergency brake pulled in the train: stop at a suitable place')
          }
        } else {
          if (moving) return this._refuse('ALARM_RESET_MOVING', 'Passenger emergency brake: the handle can only be reset at standstill')
          this._passengerAlarm(false)
          this._msg('info', 'PASSENGER_ALARM_RESET', 'Passenger emergency brake handle reset')
        }
        break
      case 'battery':
        break
      default:
        break
    }
    c[id] = v
    this._emit('control', { id, value: v, cab: cab ?? s.activeCab })
    this._derive()
    this._updateStation()
    return OK
  }

  /** Momentary controls: press. On a switch it steps to the next position. */
  press(id, cab) {
    const def = CONTROLS[id]
    if (!def) return { ok: false, reason: `Unknown control '${id}'` }
    const c = this.controls, s = this.state
    if (def.kind !== 'momentary') {
      if (def.kind === 'toggle') return this.set(id, c[id] ? 0 : 1, cab)
      if (def.kind === 'multi') return this.set(id, c[id] >= def.max ? def.min : c[id] + 1, cab)
      return { ok: false, reason: `'${id}' is a lever: use set` }
    }
    cab = cab === 1 || cab === 2 ? cab : undefined
    const why = this._deskRefusal(cab)
    if (why) return this._refuse('DESK_INACTIVE', why)
    if (c[id] === 1) return OK
    c[id] = 1
    if (id === 'sifaPedal') {
      const sf = s.sifa
      if (sf.stage === 3) {
        if (Math.abs(s.speed) > 0.03) this._msg('warn', 'SIFA_ACK_MOVING', 'Sifa penalty brake: acknowledge at standstill')
        else { sf.timer = 0; this._sifaStage(0); this._msg('info', 'SIFA_ACK', 'Sifa penalty brake acknowledged') }
      } else {
        sf.timer = 0
        if (sf.stage) this._sifaStage(0)
      }
    }
    this._emit('control', { id, value: 1, cab: cab ?? s.activeCab })
    this._derive()
    return OK
  }

  release(id, cab) {
    const def = CONTROLS[id]
    if (!def) return { ok: false, reason: `Unknown control '${id}'` }
    if (def.kind !== 'momentary') return OK
    const c = this.controls
    if (c[id] === 0) return OK
    c[id] = 0
    this._emit('control', { id, value: 0, cab: (cab === 1 || cab === 2) ? cab : this.state.activeCab })
    this._derive()
    return OK
  }

  /** Throw the points: what a westbound move on the main line takes at the junction. */
  setPoints(to) {
    const s = this.state
    if (to !== 'main' && to !== 'spur') return { ok: false, reason: `Points: unknown position '${to}'` }
    if (to === s.points) return OK
    s.pointsLocked = this._overPoints()
    if (s.pointsLocked) return this._refuse('POINTS_LOCKED', 'Points locked: a vehicle is standing on them')
    this._setPoints(to)
    this._emit('points', { to })
    this._msg('info', 'POINTS', to === 'spur' ? 'Points set for the depot road' : 'Points set for the main line')
    return OK
  }

  _setPoints(to) {
    this.state.points = to
    this.controls.points = to
    this._ptAge = 0
    this._ptPassed = false
    this._ptClear = 0
  }

  // ---- coupling ------------------------------------------------------------------------------------------------
  _couple() {
    const s = this.state, rk = s.rake
    if (rk.coupled) return OK
    if (!this._hasRake) return this._refuse('COUPLE_NO_TRAIN', 'Coupling: there is no train here')
    if (Math.abs(s.speed) > 0.03) return this._refuse('COUPLE_MOVING', 'Coupling: only at standstill')
    if (!s.buffered) return this._refuse('COUPLE_NOT_BUFFERED', "Coupling: the locomotive's buffers are not against the train")
    const end = this._gapE <= this._gapW ? 'west' : 'east'    // which end of the rake the locomotive is on
    this._gap = Math.max(0, Math.min(this._gapE, this._gapW))
    rk.coupled = end
    this._extents()
    this._placeRake()
    // hoses connected, cocks opened: the locomotive's pipe empties into the train's
    const p = (s.brakePipe + SPEC.rakePipeVolume * rk.brakePipe) / (1 + SPEC.rakePipeVolume)
    s.brakePipe = p
    rk.brakePipe = p
    rk.gap = 0
    s.buffered = true
    s.pointsLocked = this._overPoints()
    this._emit('couple', { end })
    this._msg('info', 'COUPLED', `Coupled to the ${end} end of the train: brake pipe recharging, brake test due`)
    return OK
  }

  _uncouple() {
    const s = this.state, c = this.controls, rk = s.rake
    if (!rk.coupled) return OK
    if (Math.abs(s.speed) > 0.03) return this._refuse('UNCOUPLE_MOVING', 'Uncoupling: only at standstill')
    if (!s.doors.closed) return this._refuse('UNCOUPLE_DOORS', 'Uncoupling: close the doors first')
    if (!(c.trainBrake >= 1 || s.parkingBrakeApplied)) {
      return this._refuse('UNCOUPLE_UNSECURED', 'Uncoupling: secure the train first (brake valve at full service or parking brake on)')
    }
    rk.coupled = false
    rk.speed = 0
    this._extents()
    this._gaps()
    s.buffered = true
    this._emit('uncouple', {})
    this._msg('info', 'UNCOUPLED', 'Uncoupled: the coaches stand with their brakes applied')
    return OK
  }

  _extents() {
    const HL = SPEC.halfLength, c = this.state.rake.coupled
    this._westExt = c === 'east' ? HL + this._gap + RAKE.length : HL
    this._eastExt = c === 'west' ? HL + this._gap + RAKE.length : HL
  }

  /** Coupled: put the rake where the locomotive is. */
  _placeRake() {
    const s = this.state, rk = s.rake
    const e = advance(s.pos, rk.coupled === 'east' ? -(SPEC.halfLength + this._gap) : this._eastExt, s.points)
    rk.pos.edge = e.edge; rk.pos.s = e.s
    const w = advance(e, -RAKE.length, s.points)
    this._rakeW.edge = w.edge; this._rakeW.s = w.s
    rk.speed = s.speed
  }

  /** Uncoupled: how far the locomotive's buffers are from each end of the standing rake. */
  _gaps() {
    const s = this.state, rk = s.rake
    const fe = advance(s.pos, SPEC.halfLength, s.points), fw = advance(s.pos, -SPEC.halfLength, s.points)
    this._gapE = along(fe, this._rakeW, 1, s.points)
    this._gapW = along(fw, rk.pos, -1, s.points)
    // coaches standing foul of the junction: coming up the other road from the west, the locomotive meets their side
    // where the two tracks run together (from 45 m before the junction)
    const ef = eqOf(fe), ew = eqOf(this._rakeW), FOUL = JUNCTION_S - 45
    if (ef < JUNCTION_S && ew < JUNCTION_S && eqOf(rk.pos) > FOUL && fe.edge !== this._rakeW.edge && ef <= Math.max(ew, FOUL) + 1) {
      this._gapE = Math.min(this._gapE, Math.max(0, Math.max(ew, FOUL) - ef))
    }
    const g = Math.min(this._gapE, this._gapW)
    rk.gap = g < 500 ? Math.max(0, g) : null
  }

  _deskRefusal(cab) {
    const s = this.state
    if (!s.batteryOn) return 'No control voltage: battery is off'
    if (s.activeCab === 0) return "Desk not active: turn the driver's key"
    if (cab !== undefined && cab !== s.activeCab) return `Desk of cab ${cab} is not active (cab ${s.activeCab} is)`
    return null
  }

  _setDeskKey(v, cab) {
    const s = this.state, c = this.controls
    const here = cab ?? (this._keyCab || 1)
    if (this._keyCab && this._keyCab !== here) {
      return this._refuse('KEY_OTHER_CAB', `Desk of cab ${this._keyCab} is active: switch that one off first`)
    }
    if ((v === 1) === (this._keyCab === here)) return OK
    if (Math.abs(s.speed) > 0.03) return this._refuse('KEY_MOVING', "Driver's key: only at standstill")
    if (v === 0) {
      if (c.throttle !== 0) return this._refuse('KEY_POWER', "Driver's key locked: power lever not at 0")
      if (c.reverser !== 0) return this._refuse('KEY_REVERSER', "Driver's key locked: reverser not at 0")
    }
    this._keyCab = v ? here : 0
    c.deskKey = v
    c.deskKeyCab = this._keyCab
    this._emit('control', { id: 'deskKey', value: v, cab: here })
    this._derive()
    this._updateStation()
    return OK
  }

  // ---- instantaneous derivations (after a control moves and in every tick) --------------------------------------
  _derive() {
    const s = this.state, c = this.controls
    const on = c.battery === 1
    if (on !== s.batteryOn) {
      s.batteryOn = on
      this._emit('relay', { what: 'battery', on })
      if (on) {
        this._emit('displayBoot', {})
        this._msg('info', 'BATTERY_ON', 'Battery on: 110 V control voltage')
      } else {
        s.displaysUp = 0
        s.busVoltage = 0
        s.batteryCharging = false
        if (c.panto) { c.panto = 0; s.panto[0].cmd = 0; s.panto[1].cmd = 0 }
        this._openMcb('control voltage lost', true)
        if (s.auxCompressorOn) { s.auxCompressorOn = false; this._emit('auxCompressor', { on: false }) }
        if (Math.abs(s.speed) > 0.03) this._emergency('Control voltage lost')
      }
    }
    const cab = on ? this._keyCab : 0
    if (cab !== s.activeCab) {
      s.activeCab = cab
      this._emit('relay', { what: 'desk', on: cab !== 0 })
      this._msg('info', 'DESK', cab ? `Desk of cab ${cab} active` : 'Desk switched off')
    }
    if (cab) this._lastCab = cab
    s.reverser = cab ? c.reverser : 0
    s.direction = s.reverser * (cab === 2 ? -1 : 1)
    s.lights.head = on ? c.headlights : 0
    s.lights.cab = on ? c.cabLight : 0
    s.lights.desk = on && cab ? c.deskLight : 0
    s.wiper = on && cab ? c.wiper : 0
    s.horn.high = on && c.hornHigh === 1 && s.mainRes > 2.5
    s.horn.low = on && c.hornLow === 1 && s.mainRes > 2.5
    s.sanding = on && c.sander === 1 && s.mainRes > 3
    s.sifa.isolated = c.sifaIsolate === 1
    this._updateInhibit()
  }

  _updateInhibit() {
    const s = this.state, c = this.controls
    let why = null
    if (!s.batteryOn) why = 'Battery off'
    else if (s.activeCab === 0) why = 'No desk active'
    else if (this._emg) why = this._emgText
    else if (!s.mcbClosed) why = 'Main circuit breaker open'
    else if (!s.auxConverterOn) why = 'Auxiliary converter starting'
    else if (s.reverser === 0) why = 'Reverser in 0'
    else if (s.parkingBrakeApplied) why = 'Parking brake applied'
    else if (!s.doors.closed) why = WHY_DOORS
    else if (s.brakePipe < SPEC.tractionPipeMin) why = WHY_PIPE
    else if (this._overMax) why = WHY_OVERSPEED
    if (why && c.throttle > 0) { this._zeroLock = true; this._zeroLockCause = why }
    if (c.throttle <= 0) { this._zeroLock = false; this._zeroLockTold = false }
    if (!why && this._zeroLock) {
      why = WHY_ZERO
      if (!this._zeroLockTold) {                                 // once per lock: say what to do
        this._zeroLockTold = true
        this._msg('warn', 'ZERO_LOCK', this._zeroLockCause === WHY_PIPE
          ? 'Traction locked while the brake pipe refilled: power lever to 0, then forward again'
          : `Traction was locked (${this._zeroLockCause}): power lever to 0, then forward again`)
      }
    }
    s.tractionInhibit = why
    s.tractionReady = why === null
  }

  _passengerAlarm(state) {
    if (this.state.passengerAlarm === state) return
    this.state.passengerAlarm = state
    this._emit('passengerAlarm', { state })
  }

  /** Any part of the train alongside a station platform. */
  _alongsidePlatform() {
    const s = this.state
    if (s.pos.edge !== 'main') return false
    const a = wrapL(s.pos.s - this._westExt), len = this._westExt + this._eastExt
    for (let i = 0; i < STATIONS.length; i++) {
      const q = STATIONS[i]
      if (wrapL(q.s0 - a) <= len || wrapL(a - q.s0) <= q.s1 - q.s0) return true
    }
    return false
  }

  _emergency(reason) {
    if (this._emg) return
    this._emg = reason
    this._emgText = `Emergency brake: ${reason}`
    const s = this.state
    s.emergency = true
    s.emergencyReason = reason
    this._emit('emergency', { reason })
    this._emit('brakeApply', { kind: 'emergency' })
    this._msg('fault', 'EMERGENCY', `Emergency brake: ${reason}`)
  }

  _openMcb(reason, trip) {
    const s = this.state, c = this.controls
    c.mcb = 0
    if (!s.mcbClosed) return
    s.mcbClosed = false
    s.mcbTrip = trip ? reason : null
    s.transformerOn = false
    s.auxConverterOn = false
    s.batteryCharging = false
    this._auxTimer = 0
    if (s.compressorOn) { s.compressorOn = false; this._emit('compressor', { on: false }) }
    this._emit('mcbOpen', { reason })
    this._emit('relay', { what: 'mcb', on: false })
    if (trip) this._msg('fault', 'MCB_TRIP', `Main circuit breaker tripped: ${reason}`)
    else this._msg('info', 'MCB_OPEN', `Main circuit breaker open: ${reason}`)
  }

  _sifaStage(stage) {
    const sf = this.state.sifa
    if (sf.stage === stage) return
    sf.stage = stage
    this._emit('sifa', { stage })
    if (stage === 3) this._msg('fault', 'SIFA', 'Sifa: no reaction from the driver, penalty brake')
  }

  /** Loco centre as a main-line chainage (the spur continues the main line's s westwards from the junction). */
  _eqS() {
    const p = this.state.pos
    return p.edge === 'spur' ? JUNCTION_S - (SPUR_LENGTH - p.s) : p.s
  }

  /** Any part of the train (or of the standing rake) over the points. */
  _overPoints() {
    const e = this._eqS(), rk = this.state.rake
    if (e + this._eastExt + 0.01 >= POINTS_ZONE[0] && e - this._westExt - 0.01 <= POINTS_ZONE[1]) return true
    if (this._hasRake && !rk.coupled) {
      const r = eqOf(rk.pos)
      if (r >= POINTS_ZONE[0] && r - RAKE.length <= POINTS_ZONE[1]) return true
    }
    return false
  }

  // ---- time --------------------------------------------------------------------------------------------------------
  /** Advance by dt seconds (any size: substeps of at most 1/60 s). */
  step(dt) {
    if (!(dt > 0)) return
    if (dt > 3600) dt = 3600
    const n = Math.max(1, Math.ceil(dt / MAX_H - 1e-9)), h = dt / n
    for (let i = 0; i < n; i++) this._tick(h)
  }

  _tick(h) {
    const s = this.state, c = this.controls, rk = s.rake
    s.t += h
    this._derive()
    const av = Math.abs(s.speed)
    const moving = av > 0.03
    const coupled = rk.coupled !== false

    // ---- doors of the coaches ----
    {
      const D = s.doors
      if (coupled || D.trackLeft > 0 || D.trackRight > 0) {
        const tl = this._doorSide < 0 ? 1 : 0, tr = this._doorSide > 0 ? 1 : 0
        if (D.trackLeft !== tl) D.trackLeft = tl ? Math.min(1, D.trackLeft + h / SPEC.doorOpenTime) : Math.max(0, D.trackLeft - h / SPEC.doorCloseTime)
        if (D.trackRight !== tr) D.trackRight = tr ? Math.min(1, D.trackRight + h / SPEC.doorOpenTime) : Math.max(0, D.trackRight - h / SPEC.doorCloseTime)
        const closed = this._doorSide === 0 && D.trackLeft === 0 && D.trackRight === 0
        if (closed !== D.closed) {
          D.closed = closed
          if (closed) { this._emit('doorsClosed', {}); this._msg('info', 'DOORS_CLOSED', 'Doors closed and locked') }
        }
        D.openFor = (tl && D.trackLeft === 1) || (tr && D.trackRight === 1) ? D.openFor + h : 0
        if (!closed && av * 3.6 > SPEC.doorReleaseMaxKmh) {
          if (!this._doorsRollWarned) { this._doorsRollWarned = true; this._msg('fault', 'DOORS_MOVING_OPEN', 'Train moving with the doors not closed!') }
        } else this._doorsRollWarned = false
      }
      const east = (s.activeCab || this._lastCab) !== 2          // cab 1 looks towards increasing s
      D.left = east ? D.trackLeft : D.trackRight
      D.right = east ? D.trackRight : D.trackLeft
    }

    // ---- points: back to the normal position by themselves ----
    if (s.points === 'spur') {
      this._ptAge += h
      if (s.pointsLocked) { this._ptPassed = true; this._ptClear = 0 }
      else {
        if (this._ptPassed && s.pos.edge === 'main') this._ptClear += h
        if (this._ptClear >= SPEC.pointsReturnAfter || this._ptAge >= SPEC.pointsHold) {
          this._setPoints('main')
          this._emit('points', { to: 'main', auto: true })
          this._msg('info', 'POINTS_NORMAL', 'Points returned to the normal position')
        }
      }
    }

    // ---- 110 V battery and displays ----
    if (s.batteryOn) {
      if (s.displaysUp < 1) {
        s.displaysUp = Math.min(1, s.displaysUp + h / SPEC.bootTime)
        if (s.displaysUp >= 1) this._msg('info', 'DISPLAYS', 'Displays ready')
      }
      const load = 0.5 + 0.4 * s.displaysUp + (s.activeCab ? 0.4 : 0) + 0.15 * s.lights.head + 0.05 * s.lights.cab + (s.auxCompressorOn ? 1.6 : 0) // kW
      if (s.batteryCharging) s.batteryCharge = Math.min(1, s.batteryCharge + h * 0.0004)
      else s.batteryCharge = Math.max(0, s.batteryCharge - h * load / (SPEC.batteryKWh * 3600))
      const target = s.batteryCharging ? 122 : 99 + 13 * s.batteryCharge - 0.7 * load
      s.busVoltage += (target - s.busVoltage) * Math.min(1, h * 4)
      if (s.batteryCharge < 0.2 && !this._battLowWarned) { this._battLowWarned = true; this._msg('warn', 'BATTERY_LOW', 'Battery charge low: close the main circuit breaker to charge') }
      if (s.batteryCharge > 0.3) this._battLowWarned = false
    }

    // ---- Sifa (vigilance) ----
    const sf = s.sifa
    if (!s.batteryOn || sf.isolated) {
      sf.timer = 0
      if (sf.stage) this._sifaStage(0)
    } else if (sf.stage < 3) {
      if (av * 3.6 > SPEC.sifaMinKmh) {
        sf.timer += h
        const t1 = SPEC.sifaInterval, t2 = t1 + SPEC.sifaLamp, t3 = t2 + SPEC.sifaHorn
        this._sifaStage(sf.timer >= t3 ? 3 : sf.timer >= t2 ? 2 : sf.timer >= t1 ? 1 : 0)
      } else {
        sf.timer = 0
        if (sf.stage) this._sifaStage(0)
      }
    }

    // ---- emergency brake sources and the latch (released only at standstill) ----
    // passenger emergency brake with override: on the open line the driver is warned and chooses where to stop
    if (s.passengerAlarm === 'pulled') {
      this._paT += h
      if (!this._paAck && c.throttle <= 0 && c.trainBrake > 0) {
        this._paAck = true
        this._msg('info', 'PASSENGER_ALARM_ACK', 'Passenger emergency brake acknowledged: stop at a suitable place')
      }
      if (av * 3.6 < SPEC.alarmDirectBelowKmh || (!this._paAck && this._paT >= SPEC.alarmOverrideTime) || this._alongsidePlatform()) this._passengerAlarm('braking')
    }
    const src = c.emergencyStop ? 'Emergency stop button'
      : s.passengerAlarm === 'braking' && coupled ? 'Passenger emergency brake'
      : sf.stage === 3 ? 'Sifa penalty brake' : c.trainBrake > 1 ? "Driver's brake valve in emergency" : null
    if (src) this._emergency(src)
    else if (this._emg && !moving) {
      this._emg = null
      s.emergency = false
      s.emergencyReason = null
      this._msg('info', 'EMERGENCY_RESET', 'Emergency brake reset')
    }
    const emg = this._emg !== null

    // ---- pantographs and their air ----
    if (s.pantoAir >= SPEC.pantoAirMin) { this._pantoAirOk = true; this._pantoSinkWarned = false } else if (s.pantoAir < SPEC.pantoAirSink) this._pantoAirOk = false
    let contact = false
    for (let i = 0; i < 2; i++) {
      const p = s.panto[i]
      const up = p.cmd === 1 && s.batteryOn && this._pantoAirOk
      if (up !== this._pantoUp[i]) {
        this._pantoUp[i] = up
        if (up) this._emit('pantoUp', { index: i })
        else if (p.h > 0) {
          this._emit('pantoDown', { index: i })
          if (p.cmd === 1 && s.batteryOn && !this._pantoSinkWarned) { this._pantoSinkWarned = true; this._msg('warn', 'PANTO_SINK', 'Pantograph sinking: air pressure too low') }
        }
      }
      if (up) {
        if (p.h < 1) {
          p.h = Math.min(1, p.h + h / SPEC.pantoRise)
          s.pantoAir = Math.max(0, s.pantoAir - 0.4 * h / SPEC.pantoRise)
          if (p.h >= 1) {
            p.contact = true
            this._emit('pantoContact', { index: i })
            this._msg('info', 'PANTO_UP', `Pantograph ${i + 1} on the wire`)
          }
        }
      } else {
        p.contact = false
        if (p.h > 0) p.h = Math.max(0, p.h - h / SPEC.pantoDrop)
      }
      if (p.contact) contact = true
    }
    const wantPantoAir = s.batteryOn && c.panto === 1
    if (s.auxCompressorOn) {
      if (!wantPantoAir || s.pantoAir >= SPEC.auxCompCutOut || s.mainRes >= SPEC.pantoFeedFromMainAbove) {
        s.auxCompressorOn = false
        this._emit('auxCompressor', { on: false })
      }
    } else if (wantPantoAir && s.pantoAir < SPEC.pantoAirMin && s.mainRes < SPEC.pantoFeedFromMainAbove) {
      s.auxCompressorOn = true
      this._emit('auxCompressor', { on: true })
      this._emit('relay', { what: 'auxCompressor', on: true })
    }
    if (s.auxCompressorOn) s.pantoAir += SPEC.auxCompCutOut / SPEC.auxCompFillTime * h
    if (s.mainRes >= SPEC.pantoFeedFromMainAbove) {     // overflow valve open: fed from the main reservoir pipe
      const top = Math.min(s.mainRes, 8)
      if (s.pantoAir < top) {
        const dp = Math.min(0.4 * h, top - s.pantoAir)
        s.pantoAir += dp
        s.mainRes -= dp * 0.03
      }
    }
    s.pantoAir = Math.max(0, s.pantoAir - 0.0003 * h)

    // ---- line, main circuit breaker, transformer, auxiliary converter ----
    s.lineVoltage = SPEC.lineNominal + 0.10 * Math.sin(0.13 * s.t) + 0.05 * Math.sin(0.9 * s.t + 1.3) - SPEC.lineResistance * s.lineCurrent / 1000
    s.primaryVoltage = contact ? s.lineVoltage : 0
    if (s.mcbClosed) {
      if (!contact) this._openMcb('pantograph off the wire', true)
      else if (s.primaryVoltage < SPEC.lineMin - 1 || s.primaryVoltage > SPEC.lineMax + 0.25) this._openMcb('line voltage out of range', true)
    }
    if (s.mcbClosed) {
      this._auxTimer += h
      if (!s.auxConverterOn && this._auxTimer >= SPEC.auxConverterDelay) {
        s.auxConverterOn = true
        this._emit('relay', { what: 'auxConverter', on: true })
        this._msg('info', 'AUX_ON', 'Auxiliary converter running: battery charging')
      }
    }
    s.transformerOn = s.mcbClosed
    s.batteryCharging = s.auxConverterOn && s.batteryOn

    // ---- main compressor and main reservoir ----
    if (s.auxConverterOn) {
      if (!s.compressorOn && s.mainRes < SPEC.compCutIn) {
        s.compressorOn = true
        this._emit('compressor', { on: true })
        this._emit('relay', { what: 'compressor', on: true })
      } else if (s.compressorOn && s.mainRes >= SPEC.compCutOut) {
        s.compressorOn = false
        this._emit('compressor', { on: false })
        this._emit('relay', { what: 'compressor', on: false })
      }
    }
    let mr = s.mainRes
    if (s.compressorOn) mr += SPEC.compRate * h
    mr -= SPEC.mainLeak * h * (mr / 10)
    if (s.horn.high) mr -= 0.02 * h
    if (s.horn.low) mr -= 0.02 * h
    if (s.sanding) mr -= 0.03 * h

    // ---- brake pipe (driver's brake valve) ----
    let bp = s.brakePipe
    if (emg) bp = Math.max(0, bp - 5 * h)                       // vented through the emergency valve
    else if (s.activeCab === 0) bp = Math.max(0, bp - 0.002 * h) // brake valve shut off: the pipe just holds
    else {
      const tb = c.trainBrake
      let target = tb < 0.03 ? SPEC.pipeReleased : SPEC.pipeFirstStep - (SPEC.pipeFirstStep - SPEC.pipeFullService) * Math.min(tb, 1)
      if (target > mr) target = mr
      // with the train on, the same valve has three and a half times the volume to empty and to fill
      const d = (coupled ? clamp((target - bp) * 1.5, -0.45, 0.22) : clamp((target - bp) * 3, -0.7, 0.6)) * h
      if (d > 0) mr -= d * (coupled ? 0.275 : 0.075)              // pipe and reservoirs filled from the main reservoir
      bp += d
    }
    if (bp > this._ctrlRes) this._ctrlRes = Math.min(bp, this._ctrlRes + 0.6 * h)
    s.brakePipe = bp
    if (this._hasRake) {                                          // the coaches: pipe, distributors, cylinders
      let rbp = rk.brakePipe
      if (coupled) rbp += clamp((bp - rbp) * 2, emg ? -3 : -1.2, 0.5) * h
      else rbp = Math.max(0, rbp - 3 * h)                         // hoses parted: vented
      if (rbp > this._rakeCtrl) this._rakeCtrl = Math.min(rbp, this._rakeCtrl + 0.3 * h)
      rk.brakePipe = rbp
      const rd = this._rakeCtrl - rbp
      const req = rd > 0.15 ? Math.min(SPEC.cylMax, rd * SPEC.cylMax / 1.5) : 0
      let rc = rk.brakeCyl + clamp((req - rk.brakeCyl) * 3, -0.3, 1.0) * h   // P brake: on in about 4 s, off in about 13 s
      if (rc < 0.005 && req === 0) rc = 0
      rk.brakeCyl = rc
    }

    // ---- parking brake (spring applied, air released) ----
    if (mr >= SPEC.parkingReleaseMin) this._pbAirOk = true
    else if (mr < SPEC.parkingReapply) this._pbAirOk = false
    const pbTarget = c.parkingBrake === 1 || !this._pbAirOk ? 1 : 0
    if (pbTarget !== this._pbTarget) {
      this._pbTarget = pbTarget
      this._emit('parkingBrake', { applied: pbTarget === 1 })
      this._emit('relay', { what: 'parkingBrakeValve', on: pbTarget === 0 })
      if (pbTarget === 0) mr -= 0.05
      else if (c.parkingBrake === 0) this._msg('warn', 'PB_AIR_LOST', 'Parking brake applied by its springs: main reservoir pressure lost')
    }
    if (this._pbFrac !== pbTarget) this._pbFrac = pbTarget > this._pbFrac ? Math.min(1, this._pbFrac + h / 1.5) : Math.max(0, this._pbFrac - h / 1.5)
    s.parkingBrakeApplied = this._pbFrac > 0.02

    this._updateInhibit()

    // ---- traction and electric brake ----
    const dropBp = this._ctrlRes - bp
    let cylReq = dropBp > 0.15 ? Math.min(SPEC.cylMax, dropBp * SPEC.cylMax / 1.5) : 0
    if (emg && dropBp > 1.6) cylReq = SPEC.cylEmergency
    const vKmh = av * 3.6
    let tracDemand = c.throttle > 0 ? c.throttle : 0
    let ebDemand = c.throttle < 0 ? -c.throttle : 0
    // the speed 1.5 s ahead: effort only changes at 100 kN/s, so the speed controllers have to look ahead
    const accAlong = s.accel * (Math.sign(s.speed) || s.direction)
    const vAhead = vKmh + Math.max(0, accAlong) * 3.6 * 1.5
    if (c.afbSpeed > 0 && s.activeCab) {                        // AFB: the lever sets the maximum effort
      tracDemand = Math.min(tracDemand, clamp((c.afbSpeed - vAhead) / 2, 0, 1))
      const over = vKmh - c.afbSpeed
      if (over > 0.5 && moving) ebDemand = Math.max(ebDemand, clamp((over - 0.5) / 3, 0, 1))
    }
    const pLimit = SPEC.powerMax / Math.max(av + Math.max(0, accAlong) * h, 0.5)
    let tracTarget = 0
    if (s.tractionReady && tracDemand > 0) {
      tracTarget = Math.min(SPEC.teMax * tracDemand, pLimit) * clamp((SPEC.vMaxKmh - vAhead) / 2, 0, 1)
    }
    const fade = clamp((vKmh - SPEC.ebFadeToKmh) / (SPEC.ebFadeFromKmh - SPEC.ebFadeToKmh), 0, 1)
    const ebAvail = s.mcbClosed && s.auxConverterOn && s.activeCab && !emg ? Math.min(SPEC.ebMax, pLimit) * fade : 0
    const blendReq = !emg && moving ? cylReq * SPEC.brakeForcePerBar : 0
    const ebTarget = Math.min(ebAvail, Math.max(ebDemand * SPEC.ebMax, blendReq))
    const teTarget = ebTarget > 0 ? -ebTarget : tracTarget
    let te = this._teCmd
    if (te > 0 && !s.tractionReady) te = 0                       // traction lock: effort cut at once
    else te += clamp(teTarget - te, -SPEC.teRamp * h, SPEC.teRamp * h)
    if (te > pLimit) te = pLimit
    if (te < -ebAvail) te = -ebAvail

    // adhesion and wheel slip
    const adh = (s.sanding ? SPEC.muSand : SPEC.muDry) * SPEC.mass * G
    this._adhCap = Math.min(SPEC.teMax, this._adhCap + 8e3 * h)
    if (Math.abs(te) > adh) {
      this._slipBurst = 0.45                                     // the wheels break away ...
      this._adhCap = 0.93 * adh                                  // ... and the slip controller takes effort off
    }
    if (this._slipBurst > 0) { this._slipBurst -= h; s.wheelSlip = Math.min(1, s.wheelSlip + 5 * h) } else s.wheelSlip = Math.max(0, s.wheelSlip - 2.5 * h)
    if (Math.abs(te) > this._adhCap) te = Math.sign(te) * Math.max(this._adhCap, Math.abs(te) - 300e3 * h)
    this._teCmd = te
    const teRail = Math.sign(te) * Math.min(Math.abs(te), adh * (1 - 0.15 * s.wheelSlip))
    const tractionOn = te !== 0
    if (tractionOn !== this._tractionOn) { this._tractionOn = tractionOn; this._emit('relay', { what: 'traction', on: tractionOn }) }

    // ---- brake cylinders ----
    const ebNow = teRail < 0 ? -teRail : 0
    let autoTarget = Math.max(0, cylReq - Math.min(ebNow, blendReq) / SPEC.brakeForcePerBar)
    if (autoTarget > mr) autoTarget = Math.max(0, mr)
    let ca = this._cylAuto
    ca += clamp((autoTarget - ca) * 4, emg ? -1.0 : -1.0, emg ? 2.6 : 1.6) * h
    if (ca < 0.005 && autoTarget === 0) ca = 0
    this._cylAuto = ca
    let directTarget = c.locoBrake * SPEC.cylMax
    if (directTarget > mr) directTarget = Math.max(0, mr)
    let cd = this._cylDirect
    cd += clamp((directTarget - cd) * 5, -2.0, 2.5) * h
    if (cd < 0.005 && directTarget === 0) cd = 0
    this._cylDirect = cd
    const cyl = Math.max(ca, cd)
    if (cyl > s.brakeCyl) mr -= (cyl - s.brakeCyl) * 0.0375
    s.brakeCyl = cyl
    s.mainRes = Math.max(0, mr)

    // ---- forces and motion ----
    const v = s.speed
    const nCoach = coupled ? RAKE.coaches : 0
    const mEff = SPEC.mass * SPEC.rotaryFactor + nCoach * RAKE.coachMass * SPEC.coachRotary + this.trainMass * 1.04
    if (Math.abs(s.odometer - this._curveAt) > 2 || this._curveAt < 0) { this._curveAt = s.odometer; this._curveR = this._curveResistance() }
    const cv = SPEC.coachDavis
    const resist = SPEC.davis[0] + SPEC.davis[1] * av + SPEC.davis[2] * av * av + nCoach * (cv[0] + cv[1] * av + cv[2] * av * av)
      + this.trainMass * G * 0.0012 + this._curveR
    const friction = SPEC.brakeForcePerBar * cyl + SPEC.parkingForce * this._pbFrac
      + nCoach * SPEC.coachBrakePerBar * rk.brakeCyl
      + this.trainMass * 0.9 * Math.min(1, cylReq / SPEC.cylMax)   // any extra hauled mass brakes from the pipe
    const drive = teRail > 0 ? teRail * s.direction : 0
    let a, vNew
    if (v === 0) {
      const hold = friction + resist
      if (Math.abs(drive) <= hold) { a = 0; vNew = 0 } else { a = (drive - Math.sign(drive) * hold) / mEff; vNew = a * h }
    } else {
      const sg = Math.sign(v)
      a = (drive - sg * (resist + friction + ebNow)) / mEff
      vNew = v + a * h
      if (vNew * v <= 0 && Math.abs(drive) <= friction + resist) { vNew = 0; a = -v / h }
    }
    s.accel += (a - s.accel) * Math.min(1, h * 12)
    if (vNew === 0 && Math.abs(s.accel) < 0.01) s.accel = 0
    s.speed = vNew
    s.speedKmh = Math.abs(vNew) * 3.6
    s.te = teRail / 1000
    s.teMax = s.tractionReady ? Math.min(SPEC.teMax, pLimit, adh) / 1000 : 0
    s.power = clamp(teRail * Math.abs(vNew), -SPEC.powerMax, SPEC.powerMax) / 1000
    s.brakeForce = friction / 1000
    {
      const aux = (s.mcbClosed ? 15 : 0) + (s.auxConverterOn ? 40 + (s.compressorOn ? 35 : 0) + 60 * s.fans.cooling + 30 * s.fans.motorBlowers + (s.batteryCharge < 1 ? 5 : 0) : 0) // kW
      const pEl = (s.power >= 0 ? s.power / 0.87 : s.power * 0.85) + aux
      s.lineCurrent = s.mcbClosed && s.primaryVoltage > 1 ? pEl / s.primaryVoltage : 0
    }

    const ds = (v + vNew) * 0.5 * h
    if (ds !== 0) this._move(ds, vNew)
    if (coupled) rk.speed = s.speed
    else if (this._hasRake) s.buffered = !moving && Math.min(this._gapE, this._gapW) <= SPEC.bufferTouch
    this._updateStation()
    s.wheelAngle += (vNew + (teRail > 0 ? s.direction : -Math.sign(vNew)) * 3 * s.wheelSlip) / SPEC.wheelRadius * h

    // ---- overspeed ----
    if (s.speedKmh > s.speedLimit + 10) {
      if (!this._overLimit) { this._overLimit = true; this._msg('warn', 'OVERSPEED', `Overspeed: ${Math.round(s.speedKmh)} km/h, limit ${s.speedLimit} km/h`) }
    } else if (s.speedKmh < s.speedLimit + 5) this._overLimit = false
    if (s.speedKmh > SPEC.overspeedTripKmh) {
      if (!this._overMax) { this._overMax = true; this._msg('fault', 'OVERSPEED_MAX', `Maximum speed exceeded: traction cut above ${SPEC.overspeedTripKmh} km/h`) }
    } else if (s.speedKmh < SPEC.vMaxKmh) this._overMax = false

    // ---- temperatures and fans ----
    const teFrac = Math.abs(teRail) / SPEC.teMax, pFrac = Math.abs(s.power) * 1000 / SPEC.powerMax
    const iFrac = Math.abs(s.lineCurrent) / 470
    const T = s.temps, F = s.fans
    T.transformerOil = heat(T.transformerOil, s.mcbClosed ? 0.02 + iFrac * iFrac : 0, F.cooling, 60, 150, h)
    T.converter = heat(T.converter, Math.max(teFrac, pFrac), F.cooling, 45, 45, h)
    T.motors = heat(T.motors, 0.7 * teFrac * teFrac + 0.3 * pFrac, F.motorBlowers, 110, 100, h)
    let coolTarget = 0, blowTarget = 0
    if (s.auxConverterOn) {
      coolTarget = clamp(Math.max((T.transformerOil - 45) / 25, (T.converter - 35) / 20), 0.2, 1)
      blowTarget = clamp(Math.max((T.motors - 40) / 60, teFrac * 0.6), 0.2, 1)
    }
    F.cooling += clamp(coolTarget - F.cooling, -0.25 * h, 0.25 * h)
    F.motorBlowers += clamp(blowTarget - F.motorBlowers, -0.25 * h, 0.25 * h)
  }

  _move(ds, vNew) {
    const s = this.state, rk = s.rake
    const coupled = rk.coupled !== false
    const eqPrev = this._eqS()

    // the standing rake in the way
    if (this._hasRake && !coupled) {
      const g = ds > 0 ? this._gapE : this._gapW
      if (Math.abs(ds) >= g) {
        const sp = Math.abs(vNew), kmh = sp * 3.6
        ds = Math.sign(ds) * Math.max(0, g)
        s.speed = 0; s.speedKmh = 0; this._teCmd = 0
        if (g > 1e-6) {                                           // arriving (not just leaning on it)
          this._emit('buffer', { speed: sp, on: 'train' })
          if (kmh < SPEC.softContactKmh) this._msg('info', 'BUFFERED', 'Buffers against the train: ready to couple')
          else {
            if (kmh < SPEC.hardShuntKmh) this._msg('fault', 'HARD_SHUNT', `Hard shunt: hit the train at ${Math.round(kmh)} km/h (buffer up below ${SPEC.softContactKmh} km/h)`)
            else this._msg('fault', 'COLLISION', `Collision with the train at ${Math.round(kmh)} km/h`)
            this._emergency(kmh < SPEC.hardShuntKmh ? 'Hard shunt' : 'Collision with the train')
          }
        }
      }
    }
    if (ds !== 0) {
      const np = advance(s.pos, ds, s.points)
      s.pos.edge = np.edge
      s.pos.s = np.s
      s.odometer += Math.abs(ds)
    }

    // the only end of track is the depot buffer stop (the main line is a loop): the west end of the train meets it
    if (s.pos.edge === 'spur' && s.pos.s - this._westExt < LIMITS.spur[0]) {
      s.pos.s = LIMITS.spur[0] + this._westExt
      const sp = Math.abs(vNew)
      s.speed = 0; s.speedKmh = 0; this._teCmd = 0
      this._emit('buffer', { speed: sp, on: 'bufferStop' })
      if (sp > 1.4) {
        this._msg('fault', 'BUFFER_HIT', `Collision with the buffer stop at ${Math.round(sp * 3.6)} km/h`)
        this._emergency('Buffer stop collision')
      } else this._msg(sp > 0.4 ? 'warn' : 'info', 'BUFFER', 'Stopped against the buffer stop')
    }

    // trailing move through points set against it: a run-through (the east end of the train leads)
    const eq = this._eqS(), E = this._eastExt
    if (ds > 0 && eqPrev + E < JUNCTION_S && eq + E >= JUNCTION_S) {
      const need = s.pos.edge === 'spur' ? 'spur' : 'main'
      if (s.points !== need) {
        this._setPoints(need)
        this._emit('points', { to: need, forced: true })
        this._msg('fault', 'POINTS_RUN_THROUGH', 'Points run through: they were set against this move and have been forced open')
        this._emergency('Points run through')
      }
    }
    if (coupled) this._placeRake()
    else if (this._hasRake) this._gaps()
    s.pointsLocked = this._overPoints()
    this._whereAmI()
  }

  /** Curve resistance of the whole train, N (Roeckl), from the curvature under each vehicle. */
  _curveResistance() {
    const s = this.state, rk = s.rake
    const f = (k, m) => { const r = k !== 0 ? 1 / Math.abs(k) : 0; return r > 100 ? m * G * 0.65 / (r - 55) : 0 }
    let R = f(trackPose(s.pos.edge, s.pos.s).k, SPEC.mass + this.trainMass)
    if (rk.coupled) {
      for (let i = 0; i < RAKE.coaches; i++) {
        const p = advance(rk.pos, -(i + 0.5) * RAKE.coachLength, s.points)
        R += f(trackPose(p.edge, p.s).k, RAKE.coachMass)
      }
    }
    return R
  }

  /** state.station: the next station ahead of the train's front, and whether the train stands at its platform. */
  _updateStation() {
    const s = this.state
    const moving = Math.abs(s.speed) > 0.03
    const dir = moving ? Math.sign(s.speed) : s.direction || (s.activeCab === 2 ? -1 : s.activeCab === 1 ? 1 : this._stDir)
    this._stDir = dir
    // the front, as a main-line s (with the way still to go on the depot road, if it stands there)
    const ext = dir > 0 ? this._eastExt : this._westExt
    let front = null, extra = 0
    if (s.pos.edge === 'main') {
      if (!(dir < 0 && s.points === 'spur' && s.pos.s >= JUNCTION_S && s.pos.s - ext < JUNCTION_S)) front = wrapL(s.pos.s + dir * ext)
    } else if (dir > 0) {
      const f = s.pos.s + ext
      if (f > SPUR_LENGTH) front = JUNCTION_S + f - SPUR_LENGTH
      else { front = JUNCTION_S; extra = SPUR_LENGTH - f }
    }
    const st = this._station
    if (front === null) { s.station = null; st.id = null }
    else {
      let best = null, bd = Infinity
      for (let i = 0; i < STATIONS.length; i++) {
        const q = STATIONS[i]
        let d = loopDistance(front, dir > 0 ? q.s1 - 5 : q.s0 + 5, dir)
        if (d > MAIN_LENGTH - 30 && extra === 0) d -= MAIN_LENGTH   // up to 30 m past the board it is still this station
        if (d < bd) { bd = d; best = q }
      }
      const facing = (s.activeCab || this._lastCab) === 2 ? -1 : 1
      st.id = best.id
      st.name = best.name
      st.side = best.side * facing
      st.distance = bd + extra
      st.atPlatform = !moving && s.pos.edge === 'main' && extra === 0
        && wrapL(s.pos.s - this._westExt) >= best.s0 && wrapL(s.pos.s + this._eastExt) <= best.s1 && wrapL(s.pos.s + this._eastExt) > best.s0
      s.station = st
    }
    // coming to a stand with the train: say where
    if (this._wasMoving && !moving && s.rake.coupled && s.station) {
      const d = st.distance, where = `platform on the ${st.side < 0 ? 'left' : 'right'}`
      if (st.atPlatform) {
        if (d > 10) this._msg('warn', 'STATION_SHORT', `${st.name}: ${where}, stopped ${Math.round(d)} m short of the stop board`)
        else this._msg('info', 'STATION', `${st.name}: ${where}`)
      } else if (d > 10 && d <= 80) this._msg('warn', 'STATION_SHORT', `${st.name}: stopped ${Math.round(d)} m short of the stop board, not all doors at the platform`)
      else if (d < -10) this._msg('warn', 'STATION_OVERRUN', `${st.name}: stop board overrun by ${Math.round(-d)} m`)
    }
    this._wasMoving = moving
  }

  _whereAmI() {
    const s = this.state
    s.speedLimit = speedLimitAt(s.pos)
    s.tunnel = tunnelDepth(s.pos.edge, s.pos.s)
    const b = bridgeAt(s.pos.edge, s.pos.s)
    s.onBridge = b ? b.id : null
  }
}

/** One thermal mass: heated by q (0..1 = full load), cooled to ambient by the fan (0..1). */
function heat(T, q, fan, dTfull, tau, h) {
  return T + (dTfull * 1.1 * q - (0.1 + fan) * (T - SPEC.ambient)) / (tau * 1.1) * h
}
