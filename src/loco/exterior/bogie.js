// Two-axle motor bogies. Built once in bogie coordinates (origin: pivot on the track centre at rail top, +Z = the
// outer end of the bogie) and instanced twice; the second one is turned by 180 degrees inside its pivot group.
import * as THREE from 'three'
import { Geo, mat4, tag, lerp } from './geo.js'
import { C } from './materials.js'

const ZA = 1.5, RW = 0.625, YA = RW          // axle offset from the pivot, wheel radius, axle height
const XB = 0.680                              // wheel back face (back-to-back 1.360 m)
const MOT = { dz: 0.52, y: 0.66, r: 0.325 }   // motor axis: 0.52 m inboard of the axle
const toX = (x, y, z) => mat4(x, y, z, 0, 0, -Math.PI / 2)                      // lathe axis (local +Y) -> +X
const ZY = x => new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(x, 0, 0)  // extrude: shape (z, y), thickness towards -x from x

// ---- rotating parts (axle frame: origin on the axle centre) ------------------------------------------------------
function wheelsetGeo() {
  const g = new Geo(), web = 0x2a2420, rim = 0x3b3531, tread = C.tread
  const prof = [
    [0.10, -0.03, web, 0.75, 0.3], [0.16, -0.03, web, 0.75, 0.3], [0.16, 0.05, web, 0.75, 0.3], [0.50, 0.05, web, 0.75, 0.3], [0.535, 0.02, rim, 0.7, 0.5], [0.545, 0.0, rim, 0.6, 0.7],
    [0.640, 0.0, 0x8d8f92, 0.3, 1], [0.6515, 0.005, 0x9ea1a4, 0.25, 1], [0.653, 0.013, tread, 0.2, 1], [0.648, 0.022, tread, 0.16, 1], [0.636, 0.034, tread, 0.14, 1], [0.6275, 0.045, tread, 0.12, 1],
    [0.6255, 0.058, tread, 0.12, 1], [0.625, 0.07, tread, 0.12, 1], [0.6238, 0.105, 0x6f6c69, 0.45, 0.9], [0.6232, 0.127, rim, 0.6, 0.7], [0.617, 0.135, rim, 0.6, 0.7],
    [0.545, 0.135, rim, 0.7, 0.5], [0.535, 0.115, web, 0.75, 0.3], [0.50, 0.085, web, 0.75, 0.3], [0.16, 0.085, web, 0.75, 0.3], [0.16, 0.165, web, 0.75, 0.3], [0.10, 0.165, web, 0.75, 0.3],
  ]
  for (const s of [1, -1]) g.with(mat4(0, 0, 0, 0, 0, 0, s, 1, 1), q => {
    q.lathe(prof, 56, web, 0.7, 0.4, toX(XB, 0, 0), 0.5)
    // axle end with its cap inside the axle box
    q.lathe([[0.065, 0], [0.065, 0.20], [0.001, 0.20]], 16, 0x35312e, 0.6, 0.6, toX(XB + 0.165, 0, 0))
  })
  g.cyl(0.095, 2 * XB + 0.1, 'x', 0, 0, 0, 0x3a332e, 0.6, 0.7, 24)
  // gear wheel (inside the gear case), hollow cardan shaft round the axle and its link coupling at the far wheel
  g.lathe([[0.16, 0], [0.40, 0], [0.43, 0.01], [0.43, 0.10], [0.40, 0.11], [0.16, 0.11]], 60, 0x6f7275, 0.35, 1, toX(0.325, 0, 0))
  g.lathe([[0.15, 0], [0.15, 0.84], [0.13, 0.84]], 24, 0x34373a, 0.55, 0.6, toX(-0.56, 0, 0))
  g.lathe([[0.15, 0], [0.27, 0], [0.27, 0.035], [0.15, 0.035]], 28, 0x34373a, 0.55, 0.6, toX(-0.60, 0, 0))
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.cyl(0.035, 0.07, 'x', -0.635, Math.cos(a) * 0.21, Math.sin(a) * 0.21, C.rubber, 0.7, 0, 10) }
  return g
}
/** the two friction rings bolted to the web of one wheel. s: +1 for the wheel at +x */
function discGeo(s) {
  const g = new Geo(), f = 0x6c6d6f
  g.push(mat4(0, 0, 0, 0, 0, 0, s, 1, 1))
  g.lathe([[0.478, 0.085, 0x4a4541, 0.6, 0.6], [0.478, 0.119, f, 0.36, 1], [0.212, 0.119, 0x4a4541, 0.6, 0.6], [0.212, 0.085]], 56, f, 0.36, 1, toX(XB, 0, 0), 0.3)
  g.lathe([[0.212, 0.05, 0x4a4541, 0.6, 0.6], [0.212, 0.016, f, 0.36, 1], [0.478, 0.016, 0x4a4541, 0.6, 0.6], [0.478, 0.05]], 56, f, 0.36, 1, toX(XB, 0, 0), 0.3)
  for (let k = 0; k < 12; k++) {
    const a = (k + 0.5) / 12 * Math.PI * 2
    g.cyl(0.017, 0.006, 'x', XB + 0.1195, Math.cos(a) * 0.345, Math.sin(a) * 0.345, 0x2b2927, 0.5, 0.8, 8)
    g.cyl(0.017, 0.006, 'x', XB + 0.0155, Math.cos(a) * 0.345, Math.sin(a) * 0.345, 0x2b2927, 0.5, 0.8, 8)
  }
  g.pop()
  return g
}

// ---- static parts, for the outer axle (z = +ZA); the inner axle gets the same turned by 180 degrees -----------
function motorGeo() {
  const g = new Geo(), z = ZA - MOT.dz, y = MOT.y, col = C.motor
  g.lathe([[0.09, -0.47], [0.11, -0.47], [0.11, -0.43], [0.22, -0.43], [0.30, -0.40], [0.325, -0.35], [0.325, 0.19], [0.30, 0.24], [0.17, 0.26], [0.17, 0.30]], 36, col, 0.6, 0.6, toX(0, y, z), 0.7)
  for (const h of [-0.28, -0.17, -0.06, 0.05, 0.14]) g.torus(0.328, 0.012, 'x', h, y, z, col, 0.6, 0.6, 36, 6)
  // terminal box with the three motor cables, cooling air bellows up to the body
  g.box(0.24, 0.10, 0.22, -0.10, y + 0.36, z, 0x2e3033, 0.55, 0.5, { r: 0.01 })
  for (const dx of [-0.17, -0.10, -0.03]) g.tube([[dx, y + 0.40, z + 0.02], [dx, y + 0.52, z + 0.02], [dx - 0.02, y + 0.60, z - 0.10], [dx - 0.02, 1.29 - 0, z - 0.14]], 0.02, C.orange, 0.6, 0, { radial: 7, seg: 10, caps: false })
  g.lathe([[0.10, 0], [0.12, 0.02], [0.10, 0.05], [0.125, 0.085], [0.10, 0.12], [0.125, 0.155], [0.10, 0.19], [0.125, 0.225], [0.11, 0.26], [0.11, 0.30]], 18, C.rubber, 0.75, 0, mat4(-0.30, y + 0.27, z - 0.05))
  g.cyl(0.11, 0.08, 'y', -0.30, y + 0.28, z - 0.05, col, 0.6, 0.6, 16)
  // suspension arms to the transom
  for (const x of [-0.30, 0.14]) g.box(0.07, 0.12, 0.52, x, y + 0.02, z - 0.50, col, 0.6, 0.5, { r: 0.012 })
  g.box(0.10, 0.10, 0.12, -0.36, y - 0.20, z + 0.22, col, 0.6, 0.5, { r: 0.01 })
  return g
}
function gearboxGeo() {
  const g = new Geo(), col = 0x34373a
  const c1 = [ZA, YA, 0.475], c2 = [ZA - MOT.dz, MOT.y, 0.205], hull = []
  for (let k = 0; k < 56; k++) {
    const a = k / 56 * Math.PI * 2, dz = Math.cos(a), dy = Math.sin(a)
    const c = (c1[0] * dz + c1[1] * dy + c1[2]) >= (c2[0] * dz + c2[1] * dy + c2[2]) ? c1 : c2
    hull.push([c[0] + c[2] * dz, c[1] + c[2] * dy])
  }
  g.extrude(hull, 0.17, col, 0.55, 0.6, ZY(0.465), { bevel: 0.018, crease: 0.7 })
  // bolted joint flange of the two case halves, bearing covers, oil plugs
  const cen = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2]
  g.extrude(hull.map(p => [cen[0] + (p[0] - cen[0]) * 1.035 + (p[0] > ZA ? 0.004 : 0), cen[1] + (p[1] - cen[1]) * 1.035]), 0.022, col, 0.55, 0.6, ZY(0.391), { bevel: 0.004, crease: 0.7 })
  g.lathe([[0.21, 0], [0.21, 0.03], [0.17, 0.05], [0.155, 0.05]], 24, col, 0.55, 0.6, toX(0.465, YA, ZA))
  g.lathe([[0.155, 0], [0.17, 0], [0.21, 0.02], [0.21, 0.05]], 24, col, 0.55, 0.6, toX(0.245, YA, ZA))
  g.cyl(0.03, 0.03, 'x', 0.48, YA - 0.36, ZA + 0.12, C.steel, 0.4, 1, 8); g.cyl(0.03, 0.03, 'x', 0.48, YA + 0.30, ZA - 0.2, C.steel, 0.4, 1, 8)
  // torque reaction link to the bogie frame
  g.cylAB([0.38, YA - 0.30, ZA - 0.42], [0.38, 0.62, 0.30], 0.022, 0.022, col, 0.55, 0.6, 8)
  return g
}
/** brake caliper unit clasping the wheel at +x; dir = +1: on the outer side of the axle, -1: inboard */
function caliperGeo(s, dir) {
  const g = new Geo(), col = 0x2c2e31, zp = ZA + dir * 0.345
  g.push(mat4(0, 0, 0, 0, 0, 0, s, 1, 1))
  for (const [xf, d] of [[XB + 0.119, 1], [XB + 0.016, -1]]) {
    g.box(0.022, 0.22, 0.15, xf + d * 0.012, YA, zp, 0x5d5347, 0.8, 0.1, { r: 0.004 })         // pad
    g.box(0.016, 0.24, 0.17, xf + d * 0.031, YA, zp, col, 0.6, 0.6, { r: 0.004 })            // pad holder
    g.box(0.032, 0.075, 0.50, xf + d * 0.052, YA, zp + dir * 0.205, col, 0.6, 0.6, { r: 0.008 })  // caliper lever
  }
  // brake cylinder across the levers, with the spring-applied parking brake part
  const zc = ZA + dir * 0.76
  g.lathe([[0.03, -0.17], [0.06, -0.17], [0.078, -0.15], [0.078, 0.02], [0.092, 0.03], [0.092, 0.125], [0.07, 0.15], [0.03, 0.15]], 18, col, 0.6, 0.6, toX(XB + 0.0675, YA, zc), 0.6)
  g.tube([[XB + 0.07, YA + 0.08, zc], [XB + 0.07, YA + 0.17, zc + dir * 0.02], [XB + 0.20, YA + 0.24, zc + dir * 0.03]], 0.011, C.rubber, 0.7, 0, { radial: 6, seg: 8 })
  // hanger to the frame
  g.box(0.05, 0.22, 0.05, XB + 0.07, YA + 0.16, zc + dir * 0.045, col, 0.6, 0.6, { r: 0.006 })
  g.box(0.30, 0.05, 0.07, XB + 0.20, YA + 0.25, zc + dir * 0.045, col, 0.6, 0.6, { r: 0.006 })
  g.pop()
  return g
}
/** sandbox with hopper, sanding valve, pipe and nozzle aimed at the rail ahead of the wheel. s: side */
function sandboxGeo(s) {
  const g = new Geo(), col = C.frame, z0 = ZA + 0.19
  g.push(mat4(0, 0, 0, 0, 0, 0, s, 1, 1))
  g.extrude([[z0, 0.64], [z0 + 0.10, 0.50], [z0 + 0.22, 0.50], [z0 + 0.32, 0.64], [z0 + 0.32, 0.95], [z0, 0.95]], 0.25, col, 0.65, 0.3, ZY(1.375), { bevel: 0.012 })
  g.cyl(0.055, 0.03, 'y', 1.25, 0.96, z0 + 0.16, 0x7c7f82, 0.5, 0.8, 14); g.box(0.03, 0.012, 0.06, 1.25, 0.981, z0 + 0.16, C.yellow, 0.5, 0.1, { r: 0.003 })
  g.box(0.07, 0.06, 0.08, 1.25, 0.47, z0 + 0.16, 0x45484b, 0.55, 0.7, { r: 0.008 })
  g.tube([[1.25, 0.44, z0 + 0.16], [1.23, 0.36, z0 + 0.24], [1.05, 0.25, z0 + 0.40], [0.86, 0.15, z0 + 0.37], [0.772, 0.085, z0 + 0.29]], 0.017, 0x55585b, 0.5, 0.8, { radial: 7, seg: 20, caps: false })
  g.cylAB([0.80, 0.105, z0 + 0.317], [0.757, 0.062, z0 + 0.262], 0.024, 0.021, C.rubber, 0.75, 0, 10)
  g.box(0.03, 0.26, 0.04, 0.82, 0.27, z0 + 0.39, col, 0.65, 0.3, { r: 0.004 })
  // brackets to the side beam
  for (const dz of [0.05, 0.27]) g.box(0.06, 0.04, 0.03, 1.10, 0.86, z0 + dz, col, 0.65, 0.3, { r: 0.004 })
  g.pop()
  return g
}
function frameGeo() {
  const g = new Geo(), col = C.frame, r = 0.62
  const side = [[-2.05, 0.80], [-1.05, 0.80], [-0.72, 0.36], [0.72, 0.36], [1.05, 0.80], [2.05, 0.80], [2.05, 0.98], [0.95, 0.98], [0.62, 0.62], [-0.62, 0.62], [-0.95, 0.98], [-2.05, 0.98]]
  for (const s of [1, -1]) {
    g.extrude(side, 0.20, col, r, 0.3, ZY(s > 0 ? 1.10 : -0.90), { bevel: 0.012 })
    for (const e of [1, -1]) {
      const za = e * ZA
      // axle box: housing, cover with bolts, spring seats, guide link to the frame
      g.lathe([[0.12, 0], [0.165, 0.01], [0.165, 0.20], [0.14, 0.225], [0.14, 0.25], [0.001, 0.255]], 24, 0x2a2c2f, 0.55, 0.5, mat4(s * 0.905, YA, za, 0, 0, -s * Math.PI / 2), 0.6)
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.cyl(0.012, 0.012, 'x', s * 1.158, YA + Math.cos(a) * 0.105, za + Math.sin(a) * 0.105, C.steelDark, 0.4, 0.9, 6) }
      g.box(0.19, 0.045, 0.90, s * 1.0, 0.495, za, 0x2a2c2f, 0.55, 0.5, { r: 0.01 })
      for (const d of [1, -1]) { g.cyl(0.10, 0.02, 'y', s * 1.0, 0.527, za + d * 0.33, 0x2a2c2f, 0.55, 0.5, 16); g.cyl(0.10, 0.02, 'y', s * 1.0, 0.79, za + d * 0.33, col, r, 0.3, 16) }
      g.box(0.07, 0.085, 0.46, s * 1.0, 0.61, za - e * 0.36, 0x2a2c2f, 0.55, 0.5, { r: 0.015 })
      g.cyl(0.055, 0.10, 'x', s * 1.0, 0.61, za - e * 0.59, C.rubber, 0.7, 0, 12)
      g.box(0.18, 0.20, 0.10, s * 1.0, 0.64, za - e * 0.64, col, r, 0.3, { r: 0.01, rx: e * 0.9 })
      // damper brackets
      g.box(0.07, 0.06, 0.06, s * 1.14, 0.93, za - e * 0.24, col, r, 0.3, { r: 0.006 }); g.box(0.07, 0.05, 0.06, s * 1.14, 0.46, za - e * 0.20, 0x2a2c2f, 0.55, 0.5, { r: 0.006 })
    }
    // secondary spring seats, vertical damper and yaw damper brackets
    for (const d of [1, -1]) g.cyl(0.155, 0.03, 'y', s * 1.0, 0.635, d * 0.30, col, r, 0.3, 20)
    g.box(0.08, 0.06, 0.07, s * 1.14, 0.50, 0, col, r, 0.3, { r: 0.006 })
    g.box(0.12, 0.30, 0.10, s * 1.16, 0.76, -0.42, col, r, 0.3, { r: 0.008 })
    // guard irons ahead of the leading wheels
    g.box(0.09, 0.46, 0.018, s * 0.752, 0.34, ZA + 0.90, col, r, 0.3, { r: 0.004 })
    g.box(0.26, 0.05, 0.03, s * 0.86, 0.59, ZA + 0.90, col, r, 0.3, { r: 0.004 }); g.box(0.04, 0.26, 0.30, s * 0.97, 0.70, ZA + 0.76, col, r, 0.3, { r: 0.004 })
    // lifting lugs on top of the beam ends
    for (const e of [1, -1]) g.box(0.03, 0.05, 0.10, s * 1.0, 1.0, e * 1.85, col, r, 0.3, { r: 0.004 })
  }
  // transom with the traction rod lug underneath, lateral bump stops
  g.box(1.82, 0.30, 0.40, 0, 0.55, 0, col, r, 0.3, { r: 0.02 })
  for (const s of [1, -1]) g.box(0.05, 0.22, 0.20, s * 0.07, 0.31, -0.14, col, r, 0.3, { r: 0.008 })
  g.cyl(0.03, 0.22, 'x', 0, 0.27, -0.20, C.steel, 0.4, 1, 10)
  // speed sensor covers on the axle ends that carry no earth brush
  g.cyl(0.05, 0.05, 'x', 1.185, YA, ZA, 0x45484b, 0.5, 0.7, 12); g.cyl(0.05, 0.05, 'x', -1.185, YA, -ZA, 0x45484b, 0.5, 0.7, 12)
  g.tube([[1.21, YA, ZA], [1.22, YA + 0.12, ZA + 0.03], [1.14, 0.86, ZA + 0.10]], 0.008, C.cable, 0.7, 0, { radial: 5, seg: 8 })
  g.tube([[-1.21, YA, -ZA], [-1.22, YA + 0.12, -ZA - 0.03], [-1.14, 0.86, -ZA - 0.10]], 0.008, C.cable, 0.7, 0, { radial: 5, seg: 8 })
  return g
}
function suspensionGeo() {
  const g = new Geo(), sp = 0x30343a
  for (const s of [1, -1]) {
    for (const e of [1, -1]) for (const d of [1, -1]) g.spring(s * 1.0, e * ZA + d * 0.33, 0.537, 0.78, 0.078, 0.0165, 4.6, sp, 0.5, 0.7, 7, 16)
    for (const d of [1, -1]) {
      g.spring(s * 1.0, d * 0.30, 0.65, 1.035, 0.118, 0.023, 5.2, sp, 0.5, 0.7, 8, 18)
      g.cyl(0.155, 0.02, 'y', s * 1.0, 1.04, d * 0.30, C.rubber, 0.75, 0, 20)
    }
    // primary dampers (one per axle box), secondary vertical damper, yaw damper
    const damper = (a, b, r) => {
      const m = [lerp(a[0], b[0], 0.52), lerp(a[1], b[1], 0.52), lerp(a[2], b[2], 0.52)]
      g.cylAB(a, m, r, r, 0x23262a, 0.5, 0.5, 12); g.cylAB(m, b, r * 0.78, r * 0.78, 0x7d8083, 0.42, 1, 12)
      g.sphere(r * 0.95, ...a, C.rubber, 0.7, 0, 8); g.sphere(r * 0.95, ...b, C.rubber, 0.7, 0, 8)
    }
    for (const e of [1, -1]) damper([s * 1.175, 0.46, e * ZA - e * 0.20], [s * 1.175, 0.93, e * ZA - e * 0.24], 0.03)
    damper([s * 1.18, 0.50, 0], [s * 1.18, 1.03, 0.03], 0.034)
    damper([s * 1.235, 0.86, -0.42], [s * 1.30, 0.90, -1.50], 0.042)
  }
  // lateral damper between the transom and the body
  g.cylAB([-0.55, 0.74, 0.12], [0.45, 0.80, 0.12], 0.032, 0.032, 0x23262a, 0.5, 0.5, 10)
  return g
}
function lubeGeo() {
  const g = new Geo()
  for (const s of [1, -1]) {
    g.tube([[s * 0.95, 0.80, ZA + 0.52], [s * 0.86, 0.56, ZA + 0.60], [s * 0.74, 0.40, ZA + 0.635], [s * 0.712, 0.365, ZA + 0.605]], 0.008, C.copper, 0.45, 1, { radial: 6, seg: 12 })
    g.cylAB([s * 0.725, 0.385, ZA + 0.622], [s * 0.708, 0.36, ZA + 0.598], 0.014, 0.008, C.brass, 0.4, 1, 8)
    g.box(0.05, 0.06, 0.05, s * 0.95, 0.80, ZA + 0.52, 0x45484b, 0.55, 0.6, { r: 0.006 })
  }
  return g
}
function brushGeo(s) {
  const g = new Geo()
  g.lathe([[0.105, 0], [0.105, 0.07], [0.09, 0.09], [0.001, 0.09]], 18, 0x55585b, 0.5, 0.7, mat4(s * 1.155, YA, ZA, 0, 0, -s * Math.PI / 2))
  g.box(0.05, 0.05, 0.07, s * 1.20, YA + 0.105, ZA, 0x45484b, 0.55, 0.7, { r: 0.006 })
  g.tube([[s * 1.20, YA + 0.13, ZA], [s * 1.21, YA + 0.24, ZA - 0.05], [s * 1.13, 0.90, ZA - 0.14], [s * 1.02, 1.0, ZA - 0.18]], 0.017, C.cable, 0.65, 0, { radial: 7, seg: 12 })
  return g
}
function pzbGeo() {
  const g = new Geo()
  g.box(0.13, 0.085, 0.40, -1.02, 0.20, 0, 0x26282a, 0.6, 0.3, { r: 0.012 })
  g.box(0.11, 0.012, 0.36, -1.02, 0.152, 0, C.yellow, 0.6, 0.1, { r: 0.003 })
  for (const z of [-0.15, 0.15]) g.box(0.05, 0.14, 0.04, -1.02, 0.305, z, C.frame, 0.6, 0.3, { r: 0.006 })
  g.tube([[-1.02, 0.24, 0.20], [-1.04, 0.34, 0.26], [-1.0, 0.44, 0.34]], 0.012, C.cable, 0.65, 0, { radial: 6, seg: 8 })
  return g
}
function rodGeo(len) {
  const g = new Geo()
  g.cylAB([0, 0, 0.07], [0, 0, len - 0.07], 0.042, 0.042, C.frame, 0.55, 0.4, 14)
  for (const z of [0, len]) { g.cyl(0.075, 0.09, 'x', 0, 0, z, C.frame, 0.55, 0.4, 18); g.cyl(0.05, 0.10, 'x', 0, 0, z, C.rubber, 0.7, 0, 14) }
  return g
}

export const BOGIE_Z = 4.95
const ROD_BODY_Z = 3.06, ROD_Y = 0.27, ROD_BOGIE = -0.20

export function buildBogies(group, mats) {
  const mat = mats.bogie
  const G = {
    frame: frameGeo().geometry(), susp: suspensionGeo().geometry(), wheelset: wheelsetGeo().geometry(), discL: discGeo(1).geometry(), discR: discGeo(-1).geometry(),
    motor: motorGeo().geometry(), gearbox: gearboxGeo().geometry(), calOutL: caliperGeo(1, 1).geometry(), calOutR: caliperGeo(-1, 1).geometry(), calInL: caliperGeo(1, -1).geometry(), calInR: caliperGeo(-1, -1).geometry(),
    sandL: sandboxGeo(1).geometry(), sandR: sandboxGeo(-1).geometry(), lube: lubeGeo().geometry(), brush: brushGeo(-1).geometry(), pzb: pzbGeo().geometry(), rod: rodGeo(BOGIE_Z + ROD_BOGIE - ROD_BODY_Z).geometry(),
  }
  const mk = (geom, system, part, parent) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; if (system) tag(m, system, part); else m.name = part; parent.add(m); return m }
  const bogies = [], axles = [], rods = []
  for (const b of [1, 2]) {
    const pivot = new THREE.Group(); pivot.name = `bogie${b}`; pivot.position.set(0, 0, b === 1 ? BOGIE_Z : -BOGIE_Z)
    const inner = new THREE.Group(); inner.rotation.y = b === 1 ? 0 : Math.PI; pivot.add(inner)
    const side = builtSide => (b === 1 ? builtSide : -builtSide) > 0 ? 1 : 2      // loco side index: 1 = left, 2 = right
    mk(G.frame, 'mech', `bogieFrame${b}`, inner); mk(G.susp, 'mech', `suspension${b}`, inner)
    mk(G.lube, 'mech', `flangeLube${b}`, inner); mk(G.pzb, 'aux', `pzbMagnet${b}`, inner)
    // the two axles: 0 = outer (as built), 1 = inner (everything turned by 180 degrees about the pivot)
    for (const k of [0, 1]) {
      const ws = b === 1 ? k + 1 : 4 - k
      const half = new THREE.Group(); half.rotation.y = k === 0 ? 0 : Math.PI; inner.add(half)
      const sd = builtSide => side(k === 0 ? builtSide : -builtSide)
      mk(G.motor, 'traction', `motor${ws}`, half); mk(G.gearbox, 'traction', `gearbox${ws}`, half)
      mk(G.sandL, 'air', `sandbox${(ws - 1) * 2 + sd(1)}`, half); mk(G.sandR, 'air', `sandbox${(ws - 1) * 2 + sd(-1)}`, half)
      mk(G.brush, 'hv', `earthBrush${ws}`, half)
      // calipers: outboard of the outer axle, inboard of the inner one (keeps clear of the underfloor equipment)
      mk(k === 0 ? G.calOutL : G.calInL, 'air', `brakeCaliper${(ws - 1) * 2 + sd(1)}`, half); mk(k === 0 ? G.calOutR : G.calInR, 'air', `brakeCaliper${(ws - 1) * 2 + sd(-1)}`, half)
      const axle = new THREE.Group(); axle.position.set(0, YA, ZA); axle.name = `axle${ws}`; half.add(axle)
      mk(G.wheelset, 'traction', `wheelset${ws}`, axle)
      mk(G.discL, 'air', `brakeDisc${(ws - 1) * 2 + sd(1)}`, axle); mk(G.discR, 'air', `brakeDisc${(ws - 1) * 2 + sd(-1)}`, axle)
      // local +X of this axle group points to loco +X for bogie 1 outer / bogie 2 inner, to -X otherwise
      axles.push({ axle, sign: (b === 1) === (k === 0) ? 1 : -1 })
    }
    group.add(pivot); bogies.push(pivot)
    const rod = mk(G.rod, 'mech', `tractionRod${b}`, group)
    rod.position.set(0, ROD_Y, b === 1 ? ROD_BODY_Z : -ROD_BODY_Z)
    rods.push(rod)
  }
  const L0 = BOGIE_Z + ROD_BOGIE - ROD_BODY_Z
  function update(state) {
    const a = state.wheelAngle ?? 0
    for (let k = 0; k < axles.length; k++) axles[k].axle.rotation.x = a * axles[k].sign
    // traction rods follow the bogie's rotation: body pin fixed, bogie pin swings with the pivot
    for (let b = 0; b < 2; b++) {
      const sgn = b === 0 ? 1 : -1, th = bogies[b].rotation.y
      const lz = sgn * ROD_BOGIE                                   // pin in the pivot frame (z), x = 0
      const px = Math.sin(th) * lz, pz = sgn * BOGIE_Z + Math.cos(th) * lz
      const dx = px, dz = pz - sgn * ROD_BODY_Z
      rods[b].rotation.y = Math.atan2(dx, dz); rods[b].scale.z = Math.hypot(dx, dz) / L0
    }
  }
  return { bogies, update }
}
