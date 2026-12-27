// Where everything sits (locomotive frame, metres) and how it is connected.
// One table for the equipment builder and for the system views, so the flow overlays follow the real pipes and cables.
//
// Machine room: a centre aisle (x = +-0.36) with equipment bays either side. Traction converter 1 and the brake and
// air equipment on the left, high-voltage and auxiliary cabinets and traction converter 2 on the right, a motor blower
// in each corner over its motor, and the two cooling towers on the left under the exterior's roof fan outlets.
//
// Positions of the exterior agent's parts are read from src/loco/exterior/* as of 2026-12-27 (see EXT): if the
// exterior moves them, change EXT and the bays below, nothing else.

export const AISLE = 0.36, FRONT = 0.38, WALL = 1.44, FLOOR = 1.5, DEPTH = WALL - FRONT, HEIGHT = 1.92
export const AXLES = [6.45, 3.45, -3.45, -6.45]
export const PIVOTS = [4.95, -4.95]
export const WHEEL_X = 0.7525, WHEEL_R = 0.625

// The exterior agent's parts that our cables, pipes and ducts connect to (loco frame).
export const EXT = {
  motorZ: [5.93, 3.97, -3.97, -5.93], motorY: 0.66,
  motorCable: [[-0.12, 1.29, 5.79], [0.12, 1.29, 4.11], [-0.12, 1.29, -4.11], [0.12, 1.29, -5.79]],   // top of the motor's cable tails
  bellows: [[-0.30, 1.23, 5.88], [0.30, 1.23, 4.02], [-0.30, 1.23, -4.02], [0.30, 1.23, -5.88]],      // top of the cooling-air bellows
  brushCable: [[-1.02, 1.0, 6.27], [1.02, 1.0, 3.63], [-1.02, 1.0, -3.63], [1.02, 1.0, -6.27]],       // end of the earth brush cable
  hoseZ: 0.83,                          // brake cylinder hose end: |z| further out than its axle, at x = +-0.88, y = 0.865
  vcb: [-0.05, 4.05, 2.2],
  hvBushing: [0.22, 3.56, 1.62],        // roof bushing: the HV cable leaves the roof here
  pantoBase: [[0, 3.8, 6.6], [0, 3.8, -6.6]],
  roofFan: [-1.35, -3.75],              // cooling tower outlets on the centre line of the roof well (z)
  rodBody: [3.06, -3.06], rodBogie: [4.75, -4.75], rodY: 0.27,   // traction rods: body pin, bogie pin
  // air intakes: louvred panels in the inclined cant rail above the side wall, both sides, |z| in these ranges;
  // behind them the cant rail is an air duct along the whole machine room
  cantGrilles: [[3.74, 5.06], [5.14, 6.46]], cantMid: [1.385, 3.625], cantDuct: [1.26, 3.56],
}

// side: +1 = left (+X), -1 = right. z0 > z1 (front to rear).
export const BAYS = {
  etcs:         { side: +1, z0: 6.86, z1: 6.27 },
  blower1:      { side: +1, z0: 6.25, z1: 5.27 },
  converter1:   { side: +1, z0: 5.25, z1: 2.87 },
  brakeRack:    { side: +1, z0: 2.85, z1: 0.97 },
  compressor:   { side: +1, z0: 0.95, z1: -0.54 },
  tower1:       { side: +1, z0: -0.56, z1: -2.14 },
  dryer:        { side: +1, z0: -2.16, z1: -2.94 },
  tower2:       { side: +1, z0: -2.96, z1: -4.54 },
  lv:           { side: +1, z0: -4.56, z1: -5.23 },
  blower3:      { side: +1, z0: -5.25, z1: -6.23 },
  radio:        { side: +1, z0: -6.25, z1: -6.86 },
  ext1:         { side: -1, z0: 6.86, z1: 6.27 },
  blower2:      { side: -1, z0: 6.25, z1: 5.27 },
  vcu:          { side: -1, z0: 5.25, z1: 4.27 },
  pzb:          { side: -1, z0: 4.25, z1: 3.07 },
  hvCabinet:    { side: -1, z0: 3.05, z1: 1.27 },
  auxConverter: { side: -1, z0: 1.25, z1: -0.23 },
  auxComp:      { side: -1, z0: -0.25, z1: -1.23 },
  charger:      { side: -1, z0: -1.25, z1: -2.83 },
  converter2:   { side: -1, z0: -2.85, z1: -5.23 },
  blower4:      { side: -1, z0: -5.25, z1: -6.23 },
  ext2:         { side: -1, z0: -6.25, z1: -6.86 },
}
for (const k in BAYS) { const b = BAYS[k]; b.id = k; b.zc = (b.z0 + b.z1) / 2; b.len = b.z0 - b.z1 }

// Bay-local frame: x = depth from the aisle face (0) to the side wall (DEPTH), y = height above the floor,
// z = along the loco. left side: local = loco shifted; right side: rotated half a turn about the vertical.
export function bp(id, lx, ly, lz) { const b = BAYS[id]; return [b.side * (FRONT + lx), FLOOR + ly, b.zc + b.side * lz] }
const rot = p => [-p[0], p[1], -p[2]]                 // the loco's half-turn symmetry
const rotAll = pts => pts.map(rot)

// ---- underfloor ----
export const UNDER = {
  transformer: { x: 1.1, z: 1.4, y0: 0.26, y1: 1.0 },          // half extents in x and z
  battery: { z0: 1.78, z1: 2.86, x0: 0.52, x1: 1.4, y0: 0.36, y1: 0.98 },   // one box each side
  mainRes: [{ z: -1.98 }, { z: -2.56 }], resR: 0.24, resLen: 2.3, resY: 0.62,
  oilPump: [[0.78, 0.6, -1.56], [-0.3, 0.6, -1.56]],            // both at the rear end of the tank
}

// ---- routes: real pipes and cables ----
// r = radius of one conductor, n = conductors in the bundle, col = key in build.js C
const R = {}
const T = UNDER.transformer
const [m1, m2, m3, m4] = EXT.motorZ

// High voltage: breaker on the roof -> roof bushing -> down through the HV cabinet -> transformer bushing
R.hvCable = { sys: 'hv', part: 'hvCable', r: 0.036, col: 'hvCable', mat: 'r', bend: 0.06,
  pts: [EXT.hvBushing, [EXT.hvBushing[0], 3.485, EXT.hvBushing[2]], [-0.9, 3.485, EXT.hvBushing[2]], [-0.9, 1.28, EXT.hvBushing[2]], [-0.9, 1.28, 0.9], [-0.9, T.y1 + 0.04, 0.9]] }
// Return current: transformer earth end -> return bus bar in the underframe -> earth brushes on the four axles
const BC = EXT.brushCable
R.returnFront = { sys: 'hv', part: 'returnCable', r: 0.016, col: 'black', mat: 'r',
  pts: [[0.3, T.y1 + 0.02, -0.9], [0.3, 1.08, -0.9], [0.3, 1.08, BC[0][2]]] }
R.returnRear = { sys: 'hv', part: 'returnCable', r: 0.016, col: 'black', mat: 'r',
  pts: [[0.3, 1.08, -0.9], [0.3, 1.08, BC[3][2]]] }
BC.forEach((e, i) => {             // up over the wheel, across, down onto the brush cable
  R['return' + (i + 1)] = { sys: 'hv', part: 'returnCable', r: 0.016, col: 'black', mat: 'r', bend: 0.06,
    pts: [[0.3, 1.08, e[2]], [0.3, 1.3, e[2]], [e[0], 1.3, e[2]], e] }
})

// Traction: transformer secondaries -> line converters; inverters -> motors (three-phase)
const b4 = [[-0.075, 0], [-0.025, 0], [0.025, 0], [0.075, 0]], b3 = [[-0.07, 0], [0, 0], [0.07, 0]]
const cIn = bp('converter1', 0.55, 0.22, -0.95), cM1 = bp('converter1', 0.55, 0.2, 0.94), cM2 = bp('converter1', 0.55, 0.2, 0.5)
const [k1, k2] = EXT.motorCable
const sec1 = [[0.5, T.y1 + 0.03, 1.15], [0.5, 1.3, 1.15], [0.5, 1.3, cIn[2]], [cIn[0], 1.3, cIn[2]], cIn]
const mc1 = [cM1, [cM1[0], k1[1], cM1[2]], [k1[0], k1[1], cM1[2]], k1]
const mc2 = [cM2, [cM2[0], k2[1], cM2[2]], [k2[0], k2[1], cM2[2]], k2]
R.secondary1 = { sys: 'traction', part: 'secondaryCables', r: 0.02, col: 'orange', mat: 'r', bundle: b4, pts: sec1 }
R.secondary2 = { sys: 'traction', part: 'secondaryCables', r: 0.02, col: 'orange', mat: 'r', bundle: b4, pts: rotAll(sec1) }
R.motorCable1 = { sys: 'traction', part: 'motorCables1', r: 0.019, col: 'orange', mat: 'r', bundle: b3, pts: mc1 }
R.motorCable2 = { sys: 'traction', part: 'motorCables1', r: 0.019, col: 'orange', mat: 'r', bundle: b3, pts: mc2 }
R.motorCable3 = { sys: 'traction', part: 'motorCables2', r: 0.019, col: 'orange', mat: 'r', bundle: b3, pts: rotAll(mc2) }
R.motorCable4 = { sys: 'traction', part: 'motorCables2', r: 0.019, col: 'orange', mat: 'r', bundle: b3, pts: rotAll(mc1) }

// Air: compressor -> dryer -> main reservoirs -> main reservoir pipe; brake rack; brake pipe; brake cylinder lines
const MRX = 1.3, PY = 1.12
const cOut = bp('compressor', 0.72, 0.37, -0.6), dIn = bp('dryer', 0.72, 0.37, 0.3), dOut = bp('dryer', 0.72, 0.3, -0.25)
const [res1, res2] = UNDER.mainRes, resTop = UNDER.resY + UNDER.resR
R.compToDryer = { sys: 'air', part: 'supplyPipe', r: 0.017, col: 'steel', mat: 'm',      // under the floor, past cooling tower 1
  pts: [cOut, [cOut[0], 1.26, cOut[2]], [dIn[0], 1.26, dIn[2]], dIn] }
R.feedRes2 = { sys: 'air', part: 'supplyPipe', r: 0.017, col: 'steel', mat: 'm',
  pts: [dOut, [dOut[0], 1.22, dOut[2]], [0.85, 1.22, dOut[2]], [0.85, 1.22, res2.z], [0.85, resTop, res2.z]] }
R.feedRes1 = { sys: 'air', part: 'supplyPipe', r: 0.017, col: 'steel', mat: 'm',
  pts: [[0.85, 1.22, res2.z], [0.85, 1.22, res1.z], [0.85, resTop, res1.z]] }
R.resOut1 = { sys: 'air', part: 'mrPipe', r: 0.017, col: 'steel', mat: 'm', pts: [[1.05, resTop - 0.03, res1.z], [1.05, PY, res1.z], [MRX, PY, res1.z]] }
R.resOut2 = { sys: 'air', part: 'mrPipe', r: 0.017, col: 'steel', mat: 'm', pts: [[1.05, resTop - 0.03, res2.z], [1.05, PY, res2.z], [MRX, PY, res2.z]] }
const endRun = (x, z0, s) => [[x, PY, z0], [x, PY, s * 8.55], [Math.sign(x) * 0.62, PY, s * 8.9], [Math.sign(x) * 0.62, PY, s * 9.12]]
R.mrFront = { sys: 'air', part: 'mrPipe', r: 0.017, col: 'steel', mat: 'm', bend: 0.15, pts: endRun(MRX, res1.z, 1) }
R.mrRear = { sys: 'air', part: 'mrPipe', r: 0.017, col: 'steel', mat: 'm', bend: 0.15, pts: endRun(MRX, res1.z, -1) }
const rkMr = bp('brakeRack', 0.52, 0.32, -0.21), rkBp = bp('brakeRack', 0.52, 0.32, -0.66), rkC = bp('brakeRack', 0.52, 0.32, 0.54)
R.rackMr = { sys: 'air', part: 'mrPipe', r: 0.014, col: 'steel', mat: 'm', pts: [[MRX, PY, rkMr[2]], [rkMr[0], PY, rkMr[2]], rkMr] }
R.rackBp = { sys: 'air', part: 'brakePipe', r: 0.014, col: 'steel', mat: 'm',
  pts: [rkBp, [rkBp[0], 1.16, rkBp[2]], [-1.2, 1.16, rkBp[2]], [-MRX, PY, rkBp[2]]] }
R.bpFront = { sys: 'air', part: 'brakePipe', r: 0.017, col: 'steel', mat: 'm', bend: 0.15, pts: endRun(-MRX, rkBp[2], 1) }
R.bpRear = { sys: 'air', part: 'brakePipe', r: 0.017, col: 'steel', mat: 'm', bend: 0.15, pts: endRun(-MRX, rkBp[2], -1) }
const CX = 1.18, CY = 1.2
R.rackC = { sys: 'air', part: 'cylPipes', r: 0.011, col: 'steel', mat: 'm', pts: [rkC, [rkC[0], CY, rkC[2]], [CX, CY, rkC[2]]] }
R.cylFront = { sys: 'air', part: 'cylPipes', r: 0.011, col: 'steel', mat: 'm', pts: [[CX, CY, rkC[2]], [CX, CY, PIVOTS[0]], [-CX, CY, PIVOTS[0]]] }
R.cylRear = { sys: 'air', part: 'cylPipes', r: 0.011, col: 'steel', mat: 'm', pts: [[CX, CY, rkC[2]], [CX, CY, PIVOTS[1]], [-CX, CY, PIVOTS[1]]] }
// hoses down to the exterior's eight brake calliper units (numbered like the brake discs: 1 = wheelset 1 left, ...)
AXLES.forEach((za, i) => {
  const piv = PIVOTS[i < 2 ? 0 : 1], zh = za + Math.sign(za) * EXT.hoseZ
  for (const sx of [1, -1]) {
    R['cylHose' + (i * 2 + (sx > 0 ? 1 : 2))] = { sys: 'air', part: 'cylPipes', r: 0.011, col: 'black', mat: 'r', bend: 0.1,
      pts: [[sx * CX, CY, piv], [sx * CX, CY, zh], [sx * 1.0, 1.0, zh], [sx * 0.88, 0.875, zh]] }
  }
})
// Pantograph air: auxiliary compressor panel -> along the cant rail -> both pantographs and the breaker drive
const pa = bp('auxComp', 0.8, 1.55, 0), PAX = -1.37, PAY = 3.43
R.pantoAirRise = { sys: 'air', part: 'pantoAirPipe', r: 0.008, col: 'copper', mat: 'm', pts: [pa, [pa[0], PAY, pa[2]], [PAX, PAY, pa[2]]] }
R.pantoAir1 = { sys: 'air', part: 'pantoAirPipe', r: 0.008, col: 'copper', mat: 'm', bend: 0.05,
  pts: [[PAX, PAY, pa[2]], [PAX, PAY, 6.6], [-0.4, PAY, 6.6], [-0.4, 3.72, 6.6]] }
R.pantoAir2 = { sys: 'air', part: 'pantoAirPipe', r: 0.008, col: 'copper', mat: 'm', bend: 0.05,
  pts: [[PAX, PAY, pa[2]], [PAX, PAY, -6.6], [-0.4, PAY, -6.6], [-0.4, 3.72, -6.6]] }
R.vcbAir = { sys: 'air', part: 'pantoAirPipe', r: 0.008, col: 'copper', mat: 'm', bend: 0.05,
  pts: [[PAX, PAY, 2.2], [-0.37, PAY, 2.2], [-0.37, 3.6, 2.2]] }

// Cooling: transformer oil <-> oil coolers; converter coolant <-> water coolers. Both towers stand on the left, their
// radiators high up behind the side grilles; the pipes come up inside the tower casing.
const [op1, op2] = UNDER.oilPump, t1 = BAYS.tower1.zc, t2 = BAYS.tower2.zc, RY = FLOOR + 1.42     // RY: cooler header height
export const TOWER = { oilX: 0.66, waterX: 0.84 }        // bay-local depth of the two radiator cores
const OX = FRONT + TOWER.oilX, OY = FLOOR + 1.36            // oil pipes come up under the oil cooler
const OIL = { sys: 'cooling', part: 'oilPipes', r: 0.04, col: 'graphite', mat: 'p', bend: 0.1 }
R.oilSupply1 = { ...OIL, pts: [op1, [OX, op1[1], op1[2]], [OX, OY, op1[2]]] }
R.oilReturn1 = { ...OIL, pts: [[OX, OY, t1 + 0.3], [OX, 1.14, t1 + 0.3], [0.6, 1.14, t1 + 0.3], [0.6, T.y1 + 0.02, t1 + 0.3]] }
R.oilSupply2 = { ...OIL, pts: [op2, [op2[0], 1.26, op2[2]], [op2[0], 1.26, t2 + 0.55], [OX, 1.26, t2 + 0.55], [OX, OY, t2 + 0.55]] }
R.oilReturn2 = { ...OIL, pts: [[OX, OY, t2 + 0.25], [OX, 1.36, t2 + 0.25], [0.45, 1.36, t2 + 0.25], [0.45, 1.36, -1.2], [0.45, T.y1 + 0.02, -1.2]] }
const COOL = { sys: 'cooling', part: 'coolantPipes', r: 0.026, col: 'steel', mat: 'm' }
const cs1 = bp('converter1', 0.92, 1.72, -0.7), cr1 = bp('converter1', 0.84, 1.6, -0.7), h1 = t1 + 0.71
R.coolantS1 = { ...COOL, pts: [cs1, [cs1[0], cs1[1], h1], [cs1[0], RY, h1]] }
R.coolantR1 = { ...COOL, pts: [[cr1[0], RY, h1], [cr1[0], cr1[1], h1], cr1] }
const cs2 = bp('converter2', 0.92, 1.72, -0.85), cr2 = bp('converter2', 0.84, 1.6, -0.75), h2 = t2 + 0.71, XZ = -2.84   // XZ: where they cross the aisle
R.coolantS2 = { ...COOL, pts: [cs2, [cs2[0], cs2[1], XZ], [cs2[0], 3.43, XZ], [1.3, 3.43, XZ], [1.3, 3.43, h2], [1.3, RY, h2]] }
R.coolantR2 = { ...COOL, pts: [[1.22, RY, h2], [1.22, 3.37, h2], [1.22, 3.37, XZ], [cr2[0], 3.37, XZ], [cr2[0], 3.37, cr2[2]], cr2] }

// Auxiliaries: 110 V battery bus (cable tray under the aisle floor) and the three-phase 400 V auxiliary bus
const BX = -0.12, AX = 0.12, TY = 1.42
const B = UNDER.battery, bz = (B.z0 + B.z1) / 2
R.batFeedL = { sys: 'aux', part: 'bus110', r: 0.014, col: 'black', mat: 'r', pts: [[0.7, B.y1, bz], [0.7, TY, bz], [BX, TY, bz]] }
R.batFeedR = { sys: 'aux', part: 'bus110', r: 0.014, col: 'black', mat: 'r', pts: [[-0.7, B.y1, bz], [-0.7, TY, bz], [BX, TY, bz]] }
R.bus110Front = { sys: 'aux', part: 'bus110', r: 0.014, col: 'black', mat: 'r', pts: [[BX, TY, bz], [BX, TY, 8.25], [BX, 1.78, 8.25]] }
const chz = BAYS.charger.zc
R.bus110Mid = { sys: 'aux', part: 'bus110', r: 0.014, col: 'black', mat: 'r', pts: [[BX, TY, bz], [BX, TY, chz]] }
R.bus110Rear = { sys: 'aux', part: 'bus110', r: 0.014, col: 'black', mat: 'r', pts: [[BX, TY, chz], [BX, TY, -8.25], [BX, 1.78, -8.25]] }
export const BUS110_TAPS = ['lv', 'charger', 'vcu', 'pzb', 'etcs', 'radio']
for (const id of BUS110_TAPS) {
  const e = bp(id, 0.5, 0.2, 0)
  R['tap110_' + id] = { sys: 'aux', part: 'bus110', r: 0.011, col: 'black', mat: 'r', pts: [[BX, TY, e[2]], [e[0], TY, e[2]], e] }
}
const af0 = bp('converter2', 0.3, 0.2, -0.1), af1 = bp('auxConverter', 0.55, 0.25, 0.3)
R.auxFeed = { sys: 'aux', part: 'auxBus', r: 0.016, col: 'orange', mat: 'r',
  pts: [af0, [af0[0], TY, af0[2]], [af0[0], TY, af1[2]], [af1[0], TY, af1[2]], af1] }
const ac = bp('auxConverter', 0.55, 0.25, -0.3)
R.auxOut = { sys: 'aux', part: 'auxBus', r: 0.014, col: 'black', mat: 'r', pts: [ac, [ac[0], TY, ac[2]], [AX, TY, ac[2]]] }
R.auxBusFront = { sys: 'aux', part: 'auxBus', r: 0.014, col: 'black', mat: 'r', pts: [[AX, TY, ac[2]], [AX, TY, 6.05]] }
R.auxBusRear = { sys: 'aux', part: 'auxBus', r: 0.014, col: 'black', mat: 'r', pts: [[AX, TY, ac[2]], [AX, TY, -6.05]] }
export const AUX_TAPS = ['compressor', 'tower1', 'tower2', 'blower1', 'blower2', 'blower3', 'blower4', 'charger']
for (const id of AUX_TAPS) {
  const e = bp(id, 0.3, 0.2, -0.25)
  R['tap400_' + id] = { sys: 'aux', part: 'auxBus', r: 0.011, col: 'black', mat: 'r', pts: [[AX, TY, e[2]], [e[0], TY, e[2]], e] }
}

for (const k in R) R[k].id = k
export const ROUTES = R

// Air streams (system view only, no geometry): cooling towers and motor blowers
export const AIR = {}
// outside air comes in through the cant-rail grilles (rear pair on the left), runs along the cant duct to each tower,
// down behind the radiators, through them, and out through the roof fan
EXT.roofFan.forEach((z, i) => {
  const [gx, gy] = EXT.cantMid, [dx, dy] = EXT.cantDuct, zg = -(i ? 4.1 : 4.75)
  AIR['towerIn' + (i + 1)] = [[gx + 1.0, gy + 0.9, zg], [gx, gy, zg], [dx, dy, zg + 0.25], [dx, dy, z + 0.2], [1.36, 3.3, z], [1.3, 3.1, z]]
  AIR['towerOut' + (i + 1)] = [[1.3, 3.1, z], [0.6, 3.14, z], [0.05, 3.36, z], [0, 3.8, z], [0, 5.1, z]]
})
// blower n -> duct -> motor n: the duct's centre line (also built as real ducting by the blower)
export function blowerDuct(n) {
  const id = 'blower' + n, e = EXT.bellows[n - 1], DY = 1.385
  const o = bp(id, 0.55, 0.2, n === 1 || n === 4 ? 0.12 : -0.12)
  if (n === 1 || n === 4) return [o, [o[0], DY, o[2]], [e[0], DY, o[2]], [e[0], e[1], e[2]]]
  return [o, [o[0], DY, o[2]], [o[0], DY, e[2]], [e[0], DY, e[2]], [e[0], e[1], e[2]]]
}
for (let n = 1; n <= 4; n++) {
  const id = 'blower' + n, b = BAYS[id], top = bp(id, 0.55, 1.5, 0)
  AIR['blowerIn' + n] = [[b.side * (EXT.cantMid[0] + 0.9), EXT.cantMid[1] + 0.8, b.zc], [b.side * EXT.cantMid[0], EXT.cantMid[1], b.zc], [b.side * 1.22, 3.38, b.zc], [top[0], 3.2, b.zc], [top[0], 2.45, b.zc]]
  const d = blowerDuct(n), e = d[d.length - 1]
  AIR['blowerOut' + n] = d.concat([[e[0], 0.5, e[2]]])
}
