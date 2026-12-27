// What each system view shows: the parts to label, the flows along the real cables and pipes, and how they follow
// the sim state. Everything here reads `state` (the contract in CLAUDE.md) and nothing else.
import { ROUTES, AIR, AXLES, PIVOTS, EXT, BAYS, bp } from '../../loco/systems/layout.js'

const HV = 0xff5a36, TR = 0xffae1a, REGEN = 0x3fe07a, DC = 0xd9f04a, AC3 = 0xb58cff
const OIL_HOT = 0xff8a2a, OIL_COOL = 0xffd76a, WATER_HOT = 0xff6fa8, WATER_COOL = 0x4da3ff, AIR_IN = 0x9fd6ff, AIR_OUT = 0xffb37a
const FORCE = 0xffae1a, BRAKE = 0xff4a3a

// ---- state helpers ----
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const live = {
  wire: s => s.lineVoltage > 1,
  panto: (s, i) => s.lineVoltage > 1 && !!s.panto?.[i]?.contact,
  roof: s => live.panto(s, 0) || live.panto(s, 1),
  trafo: s => live.roof(s) && !!s.mcbClosed,
  dc: s => !!s.transformerOn,
}
const hvSpeed = s => (s.lineCurrent < -5 ? -1 : 1) * (0.9 + Math.min(4.5, Math.abs(s.lineCurrent || 0) / 90))
const hvCol = s => (s.lineCurrent < -5 ? REGEN : HV)
const pw = s => clamp(Math.abs(s.power || 0) / 6400, 0, 1)
const trCol = s => (s.power < -20 ? REGEN : TR)
const trSpeed = s => (Math.abs(s.power) < 20 ? 0.5 : Math.sign(s.power) * (1.2 + 5 * pw(s)))
// pressure colour ramp, 0..10 bar
const RAMP = [[0, 0x33485c], [2, 0x2f6fd0], [5, 0x38c6ff], [8, 0xffe08a], [10, 0xff9a3c]]
export function pressureColor(bar) {
  const b = clamp(bar, 0, 10)
  for (let i = 1; i < RAMP.length; i++) if (b <= RAMP[i][0]) {
    const [b0, c0] = RAMP[i - 1], [b1, c1] = RAMP[i], k = (b - b0) / (b1 - b0)
    const r = ((c0 >> 16) & 255) + (((c1 >> 16) & 255) - ((c0 >> 16) & 255)) * k
    const g = ((c0 >> 8) & 255) + (((c1 >> 8) & 255) - ((c0 >> 8) & 255)) * k
    const bl = (c0 & 255) + ((c1 & 255) - (c0 & 255)) * k
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)
  }
  return RAMP[RAMP.length - 1][1]
}
export const RAMP_CSS = 'linear-gradient(90deg,#33485c 0%,#2f6fd0 20%,#38c6ff 50%,#ffe08a 80%,#ff9a3c 100%)'

// ---- formatting ----
const f0 = x => Math.round(x || 0).toLocaleString('en-US')
const f1 = x => (x || 0).toFixed(1)
const bar = x => f1(Math.max(0, x)) + ' bar'
const degC = x => f0(x) + ' °C'
const pct = x => f0((x || 0) * 100) + ' %'
const rpm = s => f0(Math.abs(s.speed || 0) / (Math.PI * 1.25) * 60) + ' rpm'
const pantoTxt = p => (!p ? 'down' : p.contact ? 'up, on the wire' : p.h > 0.02 ? (p.cmd ? 'rising' : 'lowering') : 'down')
const kv = (on, s) => (on ? f1(s.lineVoltage) + ' kV' : '0 kV')

// ---- live values per part: [[label, value], ...]; the first one is shown on the leader label ----
const motorLive = s => [['Force', f0((s.te || 0) / 4) + ' kN'], ['Speed', rpm(s)], ['Power', f0((s.power || 0) / 4) + ' kW'], ['Temperature', degC(s.temps?.motors)]]
const convLive = s => [['Power', f0((s.power || 0) / 2) + ' kW'], ['DC link', live.dc(s) ? 'charged' : 'discharged'], ['Coolant', degC(s.temps?.converter)]]
const brakeLive = s => [['Cylinder', bar(s.brakeCyl)], ['Brake force', f0(s.brakeForce) + ' kN'], ['Parking brake', s.parkingBrakeApplied ? 'applied' : 'released']]
const towerLive = s => [['Fan', pct(s.fans?.cooling)], ['Oil', degC(s.temps?.transformerOil)], ['Coolant', degC(s.temps?.converter)]]
const blowerLive = s => [['Fan', pct(s.fans?.motorBlowers)], ['Motors', degC(s.temps?.motors)]]
const supply = s => [['Supply', s.batteryOn ? f0(s.busVoltage) + ' V' : 'off']]
export const LIVE = {
  wire: s => [['Voltage', kv(live.wire(s), s)], ['Frequency', '16.7 Hz']],
  rail: s => [['Return current', f0(live.trafo(s) ? Math.abs(s.lineCurrent) : 0) + ' A']],
  panto1: s => [['State', pantoTxt(s.panto?.[0])], ['Air', bar(s.pantoAir)]],
  panto2: s => [['State', pantoTxt(s.panto?.[1])], ['Air', bar(s.pantoAir)]],
  roofLine: s => [['Voltage', kv(live.roof(s), s)]],
  voltageTransformer: s => [['Cab voltmeter', f1(s.primaryVoltage) + ' kV']],
  surgeArrester: s => [['Voltage', kv(live.trafo(s), s)]],
  hvBushing: s => [['Voltage', kv(live.trafo(s), s)]],
  earthingSwitch: () => [['State', 'open (not earthed)']],
  underframe: s => [['Force', f0(s.te) + ' kN'], ['Acceleration', (s.accel || 0).toFixed(2) + ' m/s²']],
  vcb: s => [['State', s.mcbClosed ? '━━━━ CLOSED' : '━╱ ━ OPEN'], ['Line side', kv(live.roof(s), s)], ['Last trip', s.mcbTrip || 'none']],
  hvCabinet: s => [['Current', f0(live.trafo(s) ? Math.abs(s.lineCurrent) : 0) + ' A']],
  hvCable: s => [['Voltage', kv(live.trafo(s), s)], ['Current', f0(live.trafo(s) ? Math.abs(s.lineCurrent) : 0) + ' A']],
  transformer: s => [['Primary', kv(live.trafo(s), s)], ['Current', f0(live.trafo(s) ? Math.abs(s.lineCurrent) : 0) + ' A'], ['Oil', degC(s.temps?.transformerOil)]],
  returnCable: s => [['Current', f0(live.trafo(s) ? Math.abs(s.lineCurrent) : 0) + ' A']],
  secondaryCables: s => [['Power', f0(s.power) + ' kW']],
  converter1: convLive, converter2: convLive, lineConverter1: convLive, lineConverter2: convLive,
  dcLink1: s => [['DC link', live.dc(s) ? 'charged' : 'discharged']], dcLink2: s => [['DC link', live.dc(s) ? 'charged' : 'discharged']],
  motorCables1: s => [['Power', f0((s.power || 0) / 2) + ' kW']], motorCables2: s => [['Power', f0((s.power || 0) / 2) + ' kW']],
  compressor: s => [['State', s.compressorOn ? 'running' : 'off'], ['Main reservoir', bar(s.mainRes)]],
  airDryer: s => [['State', s.compressorOn ? 'drying' : 'idle']],
  supplyPipe: s => [['Pressure', bar(s.mainRes)]],
  mainRes1: s => [['Pressure', bar(s.mainRes)]], mainRes2: s => [['Pressure', bar(s.mainRes)]],
  mrPipe: s => [['Pressure', bar(s.mainRes)]],
  brakePipe: s => [['Pressure', bar(s.brakePipe)], ['Brakes', s.brakePipe >= 4.8 ? 'released' : s.brakePipe < 0.3 ? 'emergency / empty' : 'applied']],
  brakeRack: s => [['Brake pipe', bar(s.brakePipe)], ['Cylinders', bar(s.brakeCyl)], ['Main reservoir', bar(s.mainRes)], ['Parking brake', s.parkingBrakeApplied ? 'applied' : 'released']],
  cylPipes: brakeLive,
  auxCompressor: s => [['State', s.auxCompressorOn ? 'running' : 'off'], ['Pressure', bar(s.pantoAir)]],
  pantoAirPipe: s => [['Pressure', bar(s.pantoAir)]],
  coolingTower1: towerLive, coolingTower2: towerLive,
  oilPump1: s => [['Pump', live.dc(s) ? 'running' : 'off'], ['Oil', degC(s.temps?.transformerOil)]],
  oilPump2: s => [['Pump', live.dc(s) ? 'running' : 'off'], ['Oil', degC(s.temps?.transformerOil)]],
  oilPipes: s => [['Oil', degC(s.temps?.transformerOil)]],
  coolantPump1: s => [['Coolant', degC(s.temps?.converter)]], coolantPump2: s => [['Coolant', degC(s.temps?.converter)]],
  coolantPipes: s => [['Coolant', degC(s.temps?.converter)]],
  battery: s => [['Voltage', s.batteryOn ? f0(s.busVoltage) + ' V' : 'switched off'], ['Charge', pct(s.batteryCharge)], ['Now', !s.batteryOn ? 'isolated' : s.batteryCharging ? 'being charged' : 'supplying the locomotive']],
  batteryCharger: s => [['State', s.batteryCharging ? 'charging' : 'off']],
  auxConverter: s => [['Output', s.auxConverterOn ? '3 × 400 V' : 'off']],
  auxBus: s => [['Voltage', s.auxConverterOn ? '3 × 400 V' : '0 V']],
  bus110: supply, lvCabinet: supply, vcu: supply, trainProtection: supply, etcsCabinet: supply, radioCabinet: supply, aisleLights: supply,
  cab1: supply, cab2: supply,
  coupler: () => [['Draw-hook force', '0 kN (no train coupled)']],
  body: s => [['Force', f0(s.te) + ' kN'], ['Acceleration', (s.accel || 0).toFixed(2) + ' m/s²']],
}
for (let n = 1; n <= 4; n++) {
  LIVE['motor' + n] = motorLive
  LIVE['inverter' + n] = s => [['Power', f0((s.power || 0) / 4) + ' kW']]
  LIVE['gearbox' + n] = s => [['Axle speed', rpm(s)]]
  LIVE['wheelset' + n] = s => [['Speed', rpm(s)], ['Force at the rail', f0((s.te || 0) / 4) + ' kN']]
  LIVE['earthBrush' + n] = LIVE.returnCable
  LIVE['motorBlower' + n] = blowerLive
  LIVE['bogieFrame' + n] = LIVE['tractionRod' + n] = s => [['Force to the body', f0((s.te || 0) / 2) + ' kN']]
  LIVE['roofFan' + n] = s => [['Fan', pct(s.fans?.cooling)]]
}
for (let n = 1; n <= 8; n++) { LIVE['brakeDisc' + n] = brakeLive; LIVE['brakeCaliper' + n] = brakeLive; LIVE['sandbox' + n] = s => [['Sanding', s.sanding ? 'on' : 'off']] }

// ---- synthetic items (not parts of the locomotive) ----
export const EXTRA_INFO = {
  wire: { name: 'Contact wire', info: 'The copper wire above the track, fed from a substation with 15,000 volts alternating current at 16.7 Hz. The pantograph slides along it.' },
  rail: { name: 'Running rail', info: 'The rails are the return conductor: the current that came down from the wire flows back to the substation through them.' },
  cab1: { name: 'Cab 1 desk', info: 'Displays, switches and controls of the driver\'s desk run on 110 V from the battery bus.' },
  cab2: { name: 'Cab 2 desk', info: 'Displays, switches and controls of the driver\'s desk run on 110 V from the battery bus.' },
  body: { name: 'Total force on the locomotive', info: 'The sum of the forces of all four wheelsets. With no train coupled, all of it accelerates the 87-tonne locomotive itself: force = mass x acceleration.' },
}
// where the leader of a label points when the middle of the part is not a good place (loco frame)
export const ANCHOR = {
  wire: [0, 5.5, -3.2], rail: [0.7525, 0, -8.4], cab1: [-0.12, 1.75, 8.25], cab2: [-0.12, 1.75, -8.25], body: [0, 4.75, 0],
  hvCable: [-0.9, 2.5, 1.62], returnCable: [0.3, 1.08, -5.0], hvCabinet: [-0.95, 3.0, 2.6], roofLine: [0.72, 3.98, -2.6],
  secondaryCables: [0.5, 1.3, 2.2], motorCables1: [0.4, 1.27, 4.56], motorCables2: [-0.4, 1.27, -4.56],
  supplyPipe: [1.1, 1.26, -1.3], mrPipe: [1.3, 1.12, 4.3], brakePipe: [-1.3, 1.12, -5.6], cylPipes: [1.18, 1.2, -1.6],
  pantoAirPipe: [-1.37, 3.43, 4.8], oilPipes: [1.0, 2.2, -1.56], coolantPipes: [1.3, 3.22, 1.4],
  bus110: [-0.12, 1.42, 5.6], auxBus: [0.12, 1.42, -2.6], coupler: [0, 1.04, -9.4], buffers: [0.875, 1.06, 9.4],
  transformer: [0.6, 0.55, 0.9], battery: [0.96, 0.67, 2.86], aisleLights: [0, 3.41, 2.75], underframe: [1.2, 1.2, -1.2],
}

// ---- flows: { route | pts, color, level(s) 0..1, speed(s) m/s (+ = along the route), r?, kind? } ----
const all = (ids, f) => ids.map(id => ({ route: id, ...f }))
const routesOf = part => Object.keys(ROUTES).filter(k => ROUTES[k].part === part)
const WIRE = [[0, 5.5, -17], [0, 5.5, 17]]
const pivOf = i => PIVOTS[i < 2 ? 0 : 1]

function mechFlows() {
  const out = [], lvl = s => (Math.abs(s.te) > 1 ? 0.35 + 0.65 * Math.abs(s.te) / 300 : 0), spd = s => 0.6 + 2.5 * Math.abs(s.te) / 300, col = s => (s.te < 0 ? REGEN : FORCE)
  AXLES.forEach((za, i) => {       // wheel contact -> axle box -> bogie frame side beam -> transom
    for (const sx of [1, -1]) out.push({ pts: [[sx * 0.7525, 0, za], [sx * 1.06, 0.6, za], [sx * 1.06, 0.72, za + Math.sign(pivOf(i) - za) * 0.5], [sx * 1.06, 0.72, pivOf(i)], [0, 0.6, pivOf(i)]], r: 0.03, bend: 0.12, color: col, level: lvl, speed: spd })
  })
  PIVOTS.forEach((p, b) => {       // transom -> traction rod -> body pin -> underframe -> middle of the loco
    out.push({ pts: [[0, 0.6, p], [0, EXT.rodY, EXT.rodBogie[b]], [0, EXT.rodY, EXT.rodBody[b]], [0, 1.15, EXT.rodBody[b] - Math.sign(p) * 0.3], [0, 1.15, 0]], r: 0.045, bend: 0.1, color: col, level: lvl, speed: spd })
  })
  return out
}

export const SYSTEMS = [
  {
    id: 'hv', name: 'High voltage', sub: '15 kV · 16.7 Hz', color: '#ff6a4d', cam: { az: 52, el: 19 },
    blurb: 'Current comes from the contact wire through the raised pantograph and along the roof line to the main circuit breaker. Only when the breaker is closed does it go on: through the roof bushing and down the high-voltage cable to the main transformer under the floor. From the transformer it returns through the earth brushes, the wheels and the rails to the substation.',
    status: s => (!live.wire(s) ? 'No voltage on the contact wire.'
      : !live.roof(s) ? 'Both pantographs are down: the wire is live, the locomotive is not.'
      : !s.mcbClosed ? 'The pantograph is on the wire: 15 kV reaches the main circuit breaker and stops there, because the breaker is open.'
      : s.lineCurrent < -5 ? 'Breaker closed. The locomotive is braking electrically and feeding current back into the wire.'
      : 'Breaker closed: the transformer is energised and the current returns through the wheels to the rails.'),
    readouts: s => [['Line voltage', kv(live.wire(s), s)], ['Pantograph 1', pantoTxt(s.panto?.[0])], ['Pantograph 2', pantoTxt(s.panto?.[1])], ['Main circuit breaker', s.mcbClosed ? 'CLOSED' : 'OPEN'], ['Transformer primary', kv(live.trafo(s), s)], ['Line current', f0(live.trafo(s) ? s.lineCurrent : 0) + ' A']],
    labels: ['wire', 'panto1', 'panto2', 'roofLine', 'voltageTransformer', 'vcb', 'earthingSwitch', 'surgeArrester', 'hvBushing', 'hvCabinet', 'hvCable', 'transformer', 'returnCable', 'earthBrush2', 'rail'],
    also: ['wheelset1', 'wheelset2', 'wheelset3', 'wheelset4'],
    flows: [
      { pts: WIRE, r: 0.02, color: hvCol, level: s => +live.wire(s), speed: () => 0, synthetic: 'wire' },
      { route: 'hvCable', color: hvCol, level: s => +live.trafo(s), speed: hvSpeed },
      ...all(routesOf('returnCable'), { color: hvCol, level: s => +live.trafo(s), speed: hvSpeed }),
      { pts: [[0.7525, -0.02, -17], [0.7525, -0.02, 17]], r: 0.04, color: hvCol, level: s => 0.7 * live.trafo(s), speed: () => 0, synthetic: 'rail' },
      { pts: [[-0.7525, -0.02, -17], [-0.7525, -0.02, 17]], r: 0.04, color: hvCol, level: s => 0.7 * live.trafo(s), speed: () => 0, synthetic: 'rail' },
    ],
    glows: [
      { part: 'panto1', sink: EXT.pantoBase[0], color: hvCol, level: s => +live.panto(s, 0), speed: hvSpeed },
      { part: 'panto2', sink: EXT.pantoBase[1], color: hvCol, level: s => +live.panto(s, 1), speed: hvSpeed },
      { part: 'roofLine', sink: [0, 4, EXT.vcb[2]], color: hvCol, level: s => +live.roof(s), speed: s => (live.trafo(s) ? hvSpeed(s) : 0) },
      { part: 'voltageTransformer', color: hvCol, level: s => 0.8 * live.roof(s) },
      { part: 'surgeArrester', color: hvCol, level: s => 0.8 * live.trafo(s) },
      { part: 'hvBushing', color: hvCol, level: s => +live.trafo(s) },
      { part: 'vcb', color: hvCol, level: s => (live.roof(s) ? (s.mcbClosed ? 1 : 0.4) : 0) },
      { part: 'transformer', color: hvCol, level: s => 0.45 * live.trafo(s) },
      ...[1, 2, 3, 4].map(n => ({ part: 'earthBrush' + n, color: hvCol, level: s => +live.trafo(s) })),
      ...[1, 2, 3, 4].map(n => ({ part: 'wheelset' + n, color: hvCol, level: s => 0.22 * live.trafo(s) })),
    ],
  },
  {
    id: 'traction', name: 'Traction', sub: '6,400 kW · 300 kN', color: '#ffb020', cam: { az: 50, el: 15 },
    blurb: 'The transformer feeds two traction converters, one for each bogie. In each, the line converter makes direct current and holds it in the DC link capacitors; two inverters then make three-phase current of exactly the frequency each motor needs. The motors turn the axles through gearboxes. In electric braking everything runs backwards: the motors generate, and the energy goes back to the wire.',
    status: s => (!live.dc(s) ? 'The main circuit breaker is open: the converters have no supply and the DC link is discharged.'
      : s.power > 20 ? 'Driving: ' + f0(s.power) + ' kW flow from the transformer through the converters to the four motors.'
      : s.power < -20 ? 'Electric braking: the motors work as generators and ' + f0(-s.power) + ' kW flow back towards the wire.'
      : 'Ready: the DC link is charged, the inverters wait for a demand from the power lever.'),
    readouts: s => [['DC link', live.dc(s) ? 'charged' : 'discharged'], ['Power at the rail', f0(s.power) + ' kW'], ['Tractive effort', f0(s.te) + ' kN'], ['Speed', f0(s.speedKmh) + ' km/h'], ['Motor temperature', degC(s.temps?.motors)]],
    labels: ['transformer', 'secondaryCables', 'converter1', 'lineConverter1', 'dcLink1', 'inverter1', 'inverter2', 'motorCables1', 'motor1', 'gearbox1', 'wheelset2', 'converter2', 'motor3', 'motor4'],
    also: ['transformer'],
    flows: [
      ...all(['secondary1', 'secondary2'], { color: trCol, level: s => (live.dc(s) ? 0.45 + 0.55 * pw(s) : 0), speed: trSpeed }),
      ...all(['motorCable1', 'motorCable2', 'motorCable3', 'motorCable4'], { color: trCol, level: s => (live.dc(s) && Math.abs(s.power) > 20 ? 0.4 + 0.6 * pw(s) : 0), speed: trSpeed }),
    ],
    glows: [
      { part: 'transformer', color: trCol, level: s => 0.5 * live.dc(s) },
      ...[1, 2].flatMap(n => ['lineConverter' + n, 'dcLink' + n].map(part => ({ part, color: trCol, level: s => (live.dc(s) ? 0.45 + 0.4 * pw(s) : 0) }))),
      ...[1, 2, 3, 4].map(n => ({ part: 'inverter' + n, color: trCol, level: s => (live.dc(s) ? 0.25 + 0.6 * pw(s) : 0) })),
      ...[1, 2, 3, 4].map(n => ({ part: 'motor' + n, color: trCol, level: s => Math.min(1, Math.abs(s.te || 0) / 250) })),
    ],
  },
  {
    id: 'air', name: 'Compressed air and brakes', sub: '10 bar · 5 bar · 3.8 bar', color: '#4cc3ff', cam: { az: 48, el: 11 },
    blurb: 'The main compressor pumps air through the dryer into the two main reservoirs (10 bar) and the main reservoir pipe. The brake rack fills the brake pipe to 5 bar: that means "brakes released". To brake, air is let out of the brake pipe; the distributor valve senses the drop and sends air from the reservoirs into the brake cylinders, which clamp the pads onto the discs. A small auxiliary compressor makes the first air for the pantograph.',
    status: s => (s.mainRes < 0.3 && !s.compressorOn ? 'No air on the locomotive yet. ' + (s.auxCompressorOn ? 'The auxiliary compressor is making air to raise the pantograph.' : 'The auxiliary compressor has to make the first air for the pantograph.')
      : s.compressorOn ? 'The compressor is running and filling the main reservoirs: ' + bar(s.mainRes) + '.'
      : s.brakeCyl > 0.1 ? 'Brakes applied: ' + bar(s.brakeCyl) + ' in the brake cylinders, the pads grip the discs.'
      : s.brakePipe >= 4.8 ? 'Brake pipe at 5 bar: the brakes are released.' : 'Main reservoirs at ' + bar(s.mainRes) + '.'),
    readouts: s => [['Main reservoir', bar(s.mainRes)], ['Brake pipe', bar(s.brakePipe)], ['Brake cylinders', bar(s.brakeCyl)], ['Pantograph air', bar(s.pantoAir)], ['Compressor', s.compressorOn ? 'running' : 'off'], ['Parking brake', s.parkingBrakeApplied ? 'applied' : 'released']],
    ramp: s => [['MR', s.mainRes], ['BP', s.brakePipe], ['C', s.brakeCyl]],
    labels: ['compressor', 'airDryer', 'supplyPipe', 'mainRes1', 'mainRes2', 'mrPipe', 'brakeRack', 'brakePipe', 'cylPipes', 'brakeCaliper3', 'brakeDisc7', 'auxCompressor', 'pantoAirPipe', 'sandbox1', 'horn'],
    also: [],
    flows: [
      ...all(['compToDryer', 'feedRes2', 'feedRes1'], { color: s => pressureColor(s.mainRes), level: s => (s.mainRes > 0.05 || s.compressorOn ? 1 : 0), speed: s => (s.compressorOn ? 2.2 : 0) }),
      ...all(['resOut1', 'resOut2', 'mrFront', 'mrRear', 'rackMr'], { color: s => pressureColor(s.mainRes), level: s => +(s.mainRes > 0.05), speed: () => 0 }),
      ...all(['rackBp', 'bpFront', 'bpRear'], { color: s => pressureColor(s.brakePipe), level: s => +(s.brakePipe > 0.05), speed: (s, d) => clamp(d.brakePipe * 4, -3, 3) }),
      ...all(routesOf('cylPipes'), { color: s => pressureColor(s.brakeCyl), level: s => +(s.brakeCyl > 0.05), speed: (s, d) => clamp(d.brakeCyl * 4, -3, 3) }),
      ...all(routesOf('pantoAirPipe'), { color: s => pressureColor(s.pantoAir), level: s => +(s.pantoAir > 0.05 || !!s.auxCompressorOn), speed: s => (s.auxCompressorOn ? 1.5 : 0) }),
    ],
    glows: [
      { part: 'mainRes1', color: s => pressureColor(s.mainRes), level: s => 0.6 * clamp(s.mainRes / 6, 0, 1) },
      { part: 'mainRes2', color: s => pressureColor(s.mainRes), level: s => 0.6 * clamp(s.mainRes / 6, 0, 1) },
      { part: 'compressor', color: () => 0x8fd8ff, level: s => 0.5 * !!s.compressorOn },
      { part: 'auxCompressor', color: () => 0x8fd8ff, level: s => 0.6 * !!s.auxCompressorOn },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ part: 'brakeCaliper' + n, color: s => pressureColor(s.brakeCyl), level: s => clamp(s.brakeCyl / 3, 0, 1) })),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ part: 'brakeDisc' + n, color: () => 0xff7a3a, level: s => 0.8 * clamp(s.brakeCyl / 3.8, 0, 1) * clamp(Math.abs(s.speed) / 3, 0, 1) })),
    ],
  },
  {
    id: 'cooling', name: 'Cooling', sub: 'oil · coolant · air', color: '#5fe0c0', cam: { az: 56, el: 22 },
    blurb: 'Losses turn into heat in the transformer, the converters and the motors, and it all has to go outside. Pumps move the hot transformer oil and the converter coolant up to the radiators in the two cooling towers; the roof fans draw outside air in through the grilles in the roof edge, through the radiators, and blow it out upwards. Four blowers push filtered air down ducts through the traction motors.',
    status: s => (!live.dc(s) ? 'Everything is switched off and cold: the pumps and fans start once the main circuit breaker is closed.'
      : 'Oil ' + degC(s.temps?.transformerOil) + ', converter coolant ' + degC(s.temps?.converter) + ', motors ' + degC(s.temps?.motors) + '. Tower fans at ' + pct(s.fans?.cooling) + ', motor blowers at ' + pct(s.fans?.motorBlowers) + '.'),
    readouts: s => [['Transformer oil', degC(s.temps?.transformerOil)], ['Converter coolant', degC(s.temps?.converter)], ['Traction motors', degC(s.temps?.motors)], ['Tower fans', pct(s.fans?.cooling)], ['Motor blowers', pct(s.fans?.motorBlowers)]],
    legend: [['Hot oil to the cooler', OIL_HOT], ['Cooled oil back', OIL_COOL], ['Hot coolant', WATER_HOT], ['Cooled coolant', WATER_COOL], ['Outside air in', AIR_IN], ['Warm air out', AIR_OUT]],
    labels: ['coolingTower1', 'coolingTower2', 'roofFan1', 'roofFan2', 'oilPump1', 'oilPipes', 'coolantPump1', 'coolantPump2', 'coolantPipes', 'motorBlower1', 'motorBlower2', 'motorBlower3', 'motorBlower4', 'transformer', 'motor2'],
    also: ['transformer', 'motor1', 'motor2', 'motor3', 'motor4'],
    labelLive: { transformer: s => 'oil ' + degC(s.temps?.transformerOil), motor2: s => degC(s.temps?.motors) },
    flows: [
      ...all(['oilSupply1', 'oilSupply2'], { color: () => OIL_HOT, level: s => +live.dc(s), speed: () => 1.4 }),
      ...all(['oilReturn1', 'oilReturn2'], { color: () => OIL_COOL, level: s => +live.dc(s), speed: () => 1.4 }),
      ...all(['coolantS1', 'coolantS2'], { color: () => WATER_HOT, level: s => +live.dc(s), speed: () => 1.4 }),
      ...all(['coolantR1', 'coolantR2'], { color: () => WATER_COOL, level: s => +live.dc(s), speed: () => 1.4 }),
      ...[1, 2].flatMap(n => [
        { pts: AIR['towerIn' + n], r: 0.3, kind: 'air', color: () => AIR_IN, level: s => (s.fans?.cooling > 0.02 ? 0.3 + 0.5 * s.fans.cooling : 0), speed: s => 1 + 5 * (s.fans?.cooling || 0) },
        { pts: AIR['towerOut' + n], r: 0.3, kind: 'air', color: () => AIR_OUT, level: s => (s.fans?.cooling > 0.02 ? 0.3 + 0.5 * s.fans.cooling : 0), speed: s => 1 + 5 * (s.fans?.cooling || 0) },
      ]),
      ...[1, 2, 3, 4].flatMap(n => [
        { pts: AIR['blowerIn' + n], r: 0.16, kind: 'air', color: () => AIR_IN, level: s => (s.fans?.motorBlowers > 0.02 ? 0.3 + 0.5 * s.fans.motorBlowers : 0), speed: s => 1 + 5 * (s.fans?.motorBlowers || 0) },
        { pts: AIR['blowerOut' + n], r: 0.13, kind: 'air', color: () => AIR_IN, level: s => (s.fans?.motorBlowers > 0.02 ? 0.3 + 0.5 * s.fans.motorBlowers : 0), speed: s => 1 + 5 * (s.fans?.motorBlowers || 0) },
      ]),
    ],
    glows: [
      { part: 'transformer', color: () => OIL_HOT, level: s => clamp(((s.temps?.transformerOil || 0) - 25) / 70, 0, 0.8) },
      ...[1, 2, 3, 4].map(n => ({ part: 'motor' + n, color: () => OIL_HOT, level: s => clamp(((s.temps?.motors || 0) - 25) / 110, 0, 0.8) })),
    ],
  },
  {
    id: 'aux', name: 'Battery and auxiliaries', sub: '110 V DC · 3 × 400 V AC', color: '#b58cff', cam: { az: 50, el: 17 },
    blurb: 'With the pantograph down the locomotive lives on its 110 V battery: controls, displays, lights and the auxiliary compressor. Once the main circuit breaker is closed, the auxiliary converter takes power from a traction converter and makes three-phase 400 V for the fans, pumps and the main compressor, and the charger takes over the 110 V system and recharges the battery.',
    status: s => (!s.batteryOn ? 'The battery main switch is off: the locomotive is completely dead.'
      : !s.auxConverterOn ? 'Running on the battery alone (' + f0(s.busVoltage) + ' V): only the controls, lights and the auxiliary compressor can work.'
      : 'The auxiliary converter is running: 3 × 400 V for fans, pumps and compressor' + (s.batteryCharging ? ', and the charger is recharging the battery.' : '.')),
    readouts: s => [['Battery switch', s.batteryOn ? 'on' : 'off'], ['110 V bus', s.batteryOn ? f0(s.busVoltage) + ' V' : '0 V'], ['Battery charge', pct(s.batteryCharge)], ['Auxiliary converter', s.auxConverterOn ? 'running' : 'off'], ['Battery', !s.batteryOn ? 'isolated' : s.batteryCharging ? 'charging' : 'discharging']],
    legend: [['110 V DC from the battery', DC], ['3 × 400 V AC auxiliary bus', AC3], ['DC link feed', TR]],
    labels: ['battery', 'bus110', 'lvCabinet', 'batteryCharger', 'auxConverter', 'auxBus', 'vcu', 'trainProtection', 'etcsCabinet', 'radioCabinet', 'cab1', 'cab2', 'aisleLights', 'fireExtinguisher1'],
    also: [],
    flows: [
      ...all(['batFeedL', 'batFeedR'], { color: () => DC, level: s => +!!s.batteryOn, speed: s => (s.batteryCharging ? -1.2 : 1.2) }),
      { route: 'bus110Mid', color: () => DC, level: s => +!!s.batteryOn, speed: s => (s.batteryCharging ? -1.2 : 1.2) },
      ...all(['bus110Front', 'bus110Rear', 'tap110_lv', 'tap110_vcu', 'tap110_pzb', 'tap110_etcs', 'tap110_radio'], { color: () => DC, level: s => +!!s.batteryOn, speed: () => 1.2 }),
      { route: 'tap110_charger', color: () => DC, level: s => +!!s.batteryOn, speed: s => (s.batteryCharging ? -1.6 : 0) },
      { route: 'auxFeed', color: () => TR, level: s => +!!s.auxConverterOn, speed: () => 1.6 },
      ...all(['auxOut', 'auxBusFront', 'auxBusRear'], { color: () => AC3, level: s => +!!s.auxConverterOn, speed: () => 1.6 }),
      { route: 'tap400_compressor', color: () => AC3, level: s => +!!s.auxConverterOn, speed: s => (s.compressorOn ? 1.6 : 0) },
      ...all(['tap400_tower1', 'tap400_tower2'], { color: () => AC3, level: s => +!!s.auxConverterOn, speed: s => (s.fans?.cooling > 0.02 ? 1.6 : 0) }),
      ...all(['tap400_blower1', 'tap400_blower2', 'tap400_blower3', 'tap400_blower4'], { color: () => AC3, level: s => +!!s.auxConverterOn, speed: s => (s.fans?.motorBlowers > 0.02 ? 1.6 : 0) }),
      { route: 'tap400_charger', color: () => AC3, level: s => +!!s.auxConverterOn, speed: s => (s.batteryCharging ? 1.6 : 0) },
    ],
    glows: [
      { part: 'battery', color: () => DC, level: s => 0.5 * !!s.batteryOn },
      { part: 'auxConverter', color: () => AC3, level: s => 0.5 * !!s.auxConverterOn },
      { part: 'batteryCharger', color: () => DC, level: s => 0.5 * !!s.batteryCharging },
      { part: 'aisleLights', color: () => DC, level: s => 0.4 * !!s.batteryOn },
    ],
  },
  {
    id: 'mech', name: 'Running gear and forces', sub: 'Bo\'Bo\' · 87 t', color: '#d2d8de', cam: { az: 62, el: 9 },
    blurb: 'Each motor turns its wheelset through a gearbox. Where the wheel presses on the rail, friction turns the torque into a pulling force. The force goes from the axle box into the bogie frame, from the bogie through a low traction rod into the underframe, and along the underframe to the draw hook. Springs between axle, bogie and body carry the weight and keep the ride smooth.',
    status: s => (Math.abs(s.te) < 1 && (s.brakeForce || 0) < 1 ? 'No force at the wheels.'
      : s.te > 1 ? 'Pulling with ' + f0(s.te) + ' kN: ' + f0(s.te / 4) + ' kN at each wheelset. No train is coupled, so all of it accelerates the locomotive (' + (s.accel || 0).toFixed(2) + ' m/s²).'
      : s.te < -1 ? 'Electric brake: the wheels hold back with ' + f0(-s.te) + ' kN.'
      : 'Friction brake: ' + f0(s.brakeForce) + ' kN at the brake discs.'),
    readouts: s => [['Tractive effort', f0(s.te) + ' kN'], ['Available', f0(s.teMax) + ' kN'], ['Friction brake', f0(s.brakeForce) + ' kN'], ['Speed', f0(s.speedKmh) + ' km/h'], ['Acceleration', (s.accel || 0).toFixed(2) + ' m/s²'], ['Wheel slip', pct(s.wheelSlip)]],
    legend: [['Tractive force', FORCE], ['Electric braking force', REGEN], ['Friction braking force', BRAKE]],
    labels: ['bogieFrame1', 'suspension1', 'tractionRod1', 'tractionRod2', 'underframe', 'wheelset1', 'wheelset4', 'motor2', 'gearbox2', 'body', 'buffers', 'coupler'],
    also: ['wheelset1', 'wheelset2', 'wheelset3', 'wheelset4', 'motor1', 'motor2', 'motor3', 'motor4', 'gearbox1', 'gearbox2', 'gearbox3', 'gearbox4'],
    fade: ['underframe', 'floorPan'],        // ghosted here, or the bogies and the traction rods hide behind the frame
    flows: mechFlows(),
    glows: [],
    arrows: true,
  },
]
export const COLORS = { FORCE, REGEN, BRAKE }
export { ROUTES, AXLES, PIVOTS, BAYS, bp }
