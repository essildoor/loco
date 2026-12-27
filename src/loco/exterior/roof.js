// Roof equipment: two single-arm pantographs (real four-bar linkage), roof line on post insulators, vacuum circuit
// breaker with earthing switch, voltage transformer, surge arrester, HV roof bushing, cooling tower fan outlets,
// hatches, cable duct, antennas.
import * as THREE from 'three'
import { Geo, mat4, tag, shell, lerp, clamp } from './geo.js'
import { C } from './materials.js'
import { B } from './body.js'

// ---- pantograph linkage (plane z-y of the pantograph frame: +z towards the knuckle, y up) -----------------------
// Found by search so that the head pivot rises within +-2 cm of a vertical line over the whole working range.
export const PANTO = {
  Z: 6.60,                    // head centre line (loco z, +- for 1 / 2)
  A: [0.14, 0.30],            // lower arm pivot (z, y above the tray floor)
  B: [0.14 - 0.19773, 0.30 + 0.12908],   // coupling rod pivot on the base
  L1: 1.6, L2: 1.78, T: 0.122256, D: -2.897873, LR: 1.677772,
  HEAD_TOP: 0.12,             // contact strip top above the head pivot
}
const _s = { Kz: 0, Ky: 0, Cz: 0, Cy: 0, Hz: 0, Hy: 0 }
function solve(al, o = _s) {
  const P = PANTO
  const Kz = P.A[0] + P.L1 * Math.cos(al), Ky = P.A[1] + P.L1 * Math.sin(al)
  const dx = Kz - P.B[0], dy = Ky - P.B[1], D = Math.hypot(dx, dy)
  const a = (P.LR * P.LR - P.T * P.T + D * D) / (2 * D), h = Math.sqrt(Math.max(0, P.LR * P.LR - a * a))
  const Cz = P.B[0] + a * dx / D - h * dy / D, Cy = P.B[1] + a * dy / D + h * dx / D
  const ux = (Kz - Cz) / P.T, uy = (Ky - Cy) / P.T, cd = Math.cos(P.D), sd = Math.sin(P.D)
  const vx = ux * cd - uy * sd, vy = ux * sd + uy * cd
  o.Kz = Kz; o.Ky = Ky; o.Cz = Cz; o.Cy = Cy; o.Hz = Kz + vx * P.L2; o.Hy = Ky + vy * P.L2
  return o
}
const NT = 256, AL0 = 0.03, AL1 = 1.15, HY = new Float32Array(NT + 1)
for (let k = 0; k <= NT; k++) HY[k] = solve(lerp(AL0, AL1, k / NT)).Hy
/** lower arm angle for a head pivot height (above the tray floor) */
function angleFor(hy) {
  let lo = 0, hi = NT
  if (hy <= HY[0]) return AL0
  if (hy >= HY[NT]) return AL1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (HY[m] <= hy) lo = m; else hi = m }
  return lerp(AL0, AL1, (lo + (hy - HY[lo]) / (HY[hi] - HY[lo])) / NT)
}

/** ribbed insulator standing on y0, height h. core radius rc, shed radius rs */
export function insulator(g, x, y0, z, h, rc = 0.028, rs = 0.058, col = C.insul, sheds) {
  const n = sheds ?? Math.max(2, Math.round((h - 0.05) / 0.045)), prof = [[rc + 0.018, 0], [rc + 0.018, 0.02], [rc, 0.024]]
  const span = h - 0.05
  for (let k = 0; k < n; k++) {
    const y = 0.026 + span * (k + 0.15) / n
    prof.push([rc, y], [rs, y + span / n * 0.28], [rs, y + span / n * 0.38], [rc + 0.004, y + span / n * 0.78])
  }
  prof.push([rc, h - 0.024], [rc + 0.014, h - 0.02], [rc + 0.014, h], [0.001, h])
  // metal end fittings take a metal look by per-point override
  prof[0][2] = prof[1][2] = C.steel; prof[0][3] = prof[1][3] = 0.4; prof[0][4] = prof[1][4] = 1
  const k2 = prof.length - 3; for (let k = k2; k < prof.length; k++) { prof[k][2] = C.steel; prof[k][3] = 0.4; prof[k][4] = 1 }
  g.lathe(prof, 16, col, 0.45, 0, mat4(x, y0, z))
}
function insulatorAlong(g, from, to, rc, rs, col) {
  // ribbed insulator between two points (any direction)
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a), len = d.length()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
  g.with(new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)), s => insulator(s, 0, 0, 0, len, rc, rs, col))
}

function pantoBase() {
  const g = new Geo(), P = PANTO, fy = 0.215
  for (const x of [-0.42, 0.42]) for (const z of [-0.45, 0.62]) insulator(g, x, 0, z, 0.185, 0.03, 0.062)
  for (const x of [-0.42, 0.42]) g.box(0.06, 0.06, 1.32, x, fy, 0.085, 0x45484b, 0.5, 0.6, { r: 0.006 })
  for (const z of [-0.45, 0.62, P.A[0]]) g.box(0.90, 0.06, 0.06, 0, fy, z, 0x45484b, 0.5, 0.6, { r: 0.006 })
  // bearing pedestals of the lower arm axle, coupling rod pedestal
  for (const x of [-0.31, 0.31]) { g.box(0.05, 0.11, 0.10, x, 0.27, P.A[0], 0x45484b, 0.5, 0.6, { r: 0.008 }); g.cyl(0.045, 0.06, 'x', x, P.A[1], P.A[0], C.steelDark, 0.4, 0.9, 12) }
  g.box(0.03, P.B[1] - fy + 0.03, 0.07, 0.12, (P.B[1] + fy) / 2, P.B[0], 0x45484b, 0.5, 0.6, { r: 0.006 })
  g.box(0.36, 0.04, 0.05, 0.02, fy, P.B[0], 0x45484b, 0.5, 0.6, { r: 0.006 })
  g.cyl(0.02, 0.06, 'x', 0.12, P.B[1], P.B[0], C.steel, 0.4, 1, 10)
  // raising drive: air bellows acting on the arm lever, lowering springs, air pipe
  g.lathe([[0.03, 0], [0.085, 0.005], [0.085, 0.02], [0.07, 0.035], [0.092, 0.06], [0.07, 0.085], [0.092, 0.11], [0.07, 0.135], [0.092, 0.16], [0.07, 0.185], [0.085, 0.20], [0.085, 0.215], [0.03, 0.22]], 18, C.rubber, 0.7, 0, mat4(-0.14, 0.27, 0.36, Math.PI / 2, 0, 0))
  g.box(0.20, 0.16, 0.02, -0.14, 0.27, 0.59, 0x45484b, 0.5, 0.6, { r: 0.004 })
  g.cylAB([-0.14, 0.27, 0.36], [-0.14, 0.27, P.A[0] + 0.02], 0.014, 0.014, C.steel, 0.35, 1, 8)
  for (const x of [0.16, 0.25]) g.with(mat4(x, 0.265, -0.42, Math.PI / 2, 0, 0), q => { q.spring(0, 0, 0, 0.50, 0.026, 0.0055, 16, C.steelDark, 0.4, 0.9, 5, 10); q.cylAB([0, 0.50, 0], [0, 0.56, 0], 0.008, 0.008, C.steel, 0.4, 1, 6) })
  g.tube([[-0.14, 0.27, 0.60], [-0.14, 0.20, 0.68], [-0.30, 0.10, 0.72], [-0.30, 0.01, 0.72]], 0.012, C.copper, 0.4, 1, { radial: 6, seg: 12 })
  // current shunts (braided copper) from the frame to the arm axle
  g.tube([[0.26, 0.24, P.A[0] - 0.03], [0.25, 0.30, P.A[0] - 0.09], [0.22, 0.33, P.A[0] - 0.03]], 0.012, C.copper, 0.55, 0.9, { radial: 6, seg: 8 })
  return g
}
function pantoLower() {
  // origin on the pivot A, +Z along the arm
  const g = new Geo(), P = PANTO, col = C.pantoRed
  g.cyl(0.036, 0.68, 'x', 0, 0, 0, col, 0.5, 0.2, 14)
  g.box(0.095, 0.085, P.L1 - 0.02, 0, 0, P.L1 / 2, col, 0.5, 0.2, { r: 0.012 })
  for (const s of [1, -1]) {
    g.cylAB([s * 0.30, 0, 0], [s * 0.04, 0, 0.55], 0.02, 0.02, col, 0.5, 0.2, 8)
    g.cylAB([s * 0.30, 0, P.L1], [s * 0.04, 0, P.L1 - 0.45], 0.02, 0.02, col, 0.5, 0.2, 8)
  }
  g.cyl(0.026, 0.66, 'x', 0, 0, P.L1, C.steel, 0.4, 0.9, 12)
  // lever for the raising drive, lug of the head guide rod
  g.box(0.03, 0.14, 0.05, -0.14, -0.055, 0.0, col, 0.5, 0.2, { r: 0.006 })
  g.box(0.02, 0.09, 0.05, -0.22, -0.04, P.L1 + 0.02, col, 0.5, 0.2, { r: 0.005 })
  return g
}
function pantoUpper() {
  // origin on the knuckle K, +Z towards the head pivot
  const g = new Geo(), P = PANTO, col = C.alu, r = 0.4, m = 0.85
  for (const s of [1, -1]) g.cylAB([s * 0.285, 0, 0], [s * 0.075, 0, P.L2], 0.021, 0.017, col, r, m, 10)
  const xAt = z => lerp(0.285, 0.075, z / P.L2)
  for (const z of [0.119, 0.62, 1.2]) g.cyl(0.015, 2 * xAt(z), 'x', 0, 0, z, col, r, m, 8)
  g.cylAB([xAt(0.62), 0, 0.62], [-xAt(1.2), 0, 1.2], 0.012, 0.012, col, r, m, 8)
  g.cylAB([-xAt(0.119), 0, 0.119], [xAt(0.62), 0, 0.62], 0.012, 0.012, col, r, m, 8)
  for (const s of [1, -1]) g.cyl(0.034, 0.05, 'x', s * 0.30, 0, 0, C.steelDark, 0.4, 0.9, 12)
  g.cyl(0.02, 0.24, 'x', 0, 0, P.L2, C.steel, 0.4, 0.9, 10)
  // lug of the coupling rod: point C in arm coordinates
  const cz = -P.T * Math.cos(P.D), cy = P.T * Math.sin(P.D)
  g.box(0.02, 0.06, 0.05, 0.12, cy / 2, cz, col, r, m, { r: 0.005 })
  // flexible shunt across the knuckle
  g.tube([[0.20, 0.02, 0.10], [0.21, 0.07, 0.0], [0.20, 0.03, -0.07]], 0.011, C.copper, 0.55, 0.9, { radial: 6, seg: 8 })
  return g
}
function pantoHead() {
  // origin on the head pivot, level. Two carbon strips, horns, spring boxes
  const g = new Geo(), top = PANTO.HEAD_TOP
  for (const z of [-0.17, 0.17]) {
    g.box(1.06, 0.03, 0.05, 0, top - 0.037, z, C.alu, 0.4, 0.85, { r: 0.005 })
    g.box(1.03, 0.022, 0.036, 0, top - 0.011, z, C.carbon, 0.55, 0.3, { r: 0.006 })
    for (const s of [1, -1]) g.tube([[s * 0.50, top - 0.035, z], [s * 0.66, top - 0.03, z], [s * 0.82, top - 0.075, z], [s * 0.93, top - 0.18, z], [s * 0.975, top - 0.30, z]], 0.014, C.alu, 0.4, 0.85, { radial: 8, seg: 18 })
  }
  for (const s of [1, -1]) {
    g.box(0.024, 0.024, 0.36, s * 0.34, top - 0.06, 0, C.alu, 0.4, 0.85, { r: 0.004 })
    g.cylAB([s * 0.975, top - 0.30, -0.17], [s * 0.975, top - 0.30, 0.17], 0.012, 0.012, C.alu, 0.4, 0.85, 8)
    for (const z of [-0.17, 0.17]) { g.cylAB([s * 0.12, 0, 0], [s * 0.30, top - 0.06, z * 0.9], 0.009, 0.009, C.steel, 0.4, 0.9, 6); g.spring(s * 0.30, z * 0.9, top - 0.10, top - 0.045, 0.018, 0.004, 5, C.steelDark, 0.4, 0.9, 5, 8) }
  }
  g.box(0.26, 0.05, 0.06, 0, 0, 0, C.alu, 0.4, 0.85, { r: 0.008 })
  g.box(0.03, 0.10, 0.03, -0.10, -0.045, 0.02, C.alu, 0.4, 0.85, { r: 0.005 })   // lever of the head guide rod
  return g
}
function rodGeo(len, r, col) {
  const g = new Geo()
  g.cylAB([0, 0, 0], [0, 0, len], r, r, col, 0.4, 0.9, 8)
  for (const z of [0, len]) g.cyl(r * 1.9, r * 2.6, 'x', 0, 0, z, C.steelDark, 0.4, 0.9, 10)
  return g
}

function buildPanto(index, mats) {
  const P = PANTO, root = new THREE.Group()
  tag(root, 'hv', `panto${index}`)
  root.position.set(0, B.TRAY_Y, index === 1 ? P.Z : -P.Z); root.rotation.y = index === 1 ? Math.PI : 0
  const mk = (geo, name) => { const m = geo.mesh(mats.multi, name); root.add(m); return m }
  mk(pantoBase(), 'base')
  const lower = mk(pantoLower(), 'lowerArm'), upper = mk(pantoUpper(), 'upperArm'), head = mk(pantoHead(), 'head')
  const rod = mk(rodGeo(P.LR, 0.013, C.steel), 'couplingRod'), GL = 1.80, guide = mk(rodGeo(GL, 0.009, C.steel), 'headGuideRod')
  lower.position.set(0, P.A[1], P.A[0]); rod.position.set(0.12, P.B[1], P.B[0]); guide.position.x = -0.22
  const s = { Kz: 0, Ky: 0, Cz: 0, Cy: 0, Hz: 0, Hy: 0 }
  root.userData.set = (h, wireHeight) => {
    const topY = lerp(4.25, wireHeight, clamp(h, 0, 1.6)) - B.TRAY_Y            // contact strip top above the tray floor
    const al = angleFor(topY - P.HEAD_TOP)
    solve(al, s)
    lower.rotation.x = -al
    upper.position.set(0, s.Ky, s.Kz); upper.rotation.x = -Math.atan2(s.Hy - s.Ky, s.Hz - s.Kz)
    rod.rotation.x = -Math.atan2(s.Cy - P.B[1], s.Cz - P.B[0])
    head.position.set(0, s.Hy, s.Hz)
    // head guide rod: from its lug on the lower arm (just beyond the knuckle) to the lever under the head
    const ca = Math.cos(al), sa = Math.sin(al)
    const dz = P.A[0] + (P.L1 + 0.02) * ca + 0.07 * sa, dy = P.A[1] + (P.L1 + 0.02) * sa - 0.07 * ca
    const ez = s.Hz + 0.02, ey = s.Hy - 0.085
    guide.position.set(-0.22, dy, dz); guide.rotation.x = -Math.atan2(ey - dy, ez - dz); guide.scale.z = Math.hypot(ey - dy, ez - dz) / GL
    // the rod's head-end lug sits at x = -0.10: lean it over
    guide.rotation.y = Math.atan2(0.12, GL)
  }
  root.userData.set(0, 5.5)
  return root
}

function fanOutlet(group, mats, z, idx) {
  const root = new THREE.Group(); tag(root, 'cooling', `roofFan${idx}`); root.position.set(0, B.WELL_Y, z)
  const g = new Geo(), R = 0.52
  g.lathe([[R + 0.06, 0], [R + 0.06, 0.10], [R + 0.045, 0.125], [R, 0.125], [R, 0.02], [0.001, 0.02]], 48, [0.06, 0.063, 0.066], 0.65, 0.5)
  // guard: concentric rings on radial bars
  for (let k = 1; k <= 7; k++) g.torus(R * k / 7.4, 0.005, 'y', 0, 0.118, 0, 0x8a8d90, 0.4, 0.9, 40, 5)
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.cylAB([Math.cos(a) * 0.05, 0.112, Math.sin(a) * 0.05], [Math.cos(a) * (R + 0.02), 0.112, Math.sin(a) * (R + 0.02)], 0.006, 0.006, 0x8a8d90, 0.4, 0.9, 6) }
  g.cyl(0.06, 0.012, 'y', 0, 0.118, 0, 0x8a8d90, 0.4, 0.9, 16)
  root.add(g.mesh(mats.multi, 'outlet'))
  const r = new Geo()
  r.cyl(0.11, 0.07, 'y', 0, 0.06, 0, 0x2b2d2f, 0.5, 0.7, 16)
  for (let k = 0; k < 9; k++) r.with(mat4(0, 0.06, 0, 0, k / 9 * Math.PI * 2, 0), q => q.box(0.38, 0.006, 0.16, 0.29, 0, 0, 0x33363a, 0.45, 0.7, { r: 0.002, rx: 0.5 }))
  const rotor = r.mesh(mats.multi, 'rotor'); rotor.castShadow = false
  root.add(rotor); group.add(root)
  return rotor
}

export function buildRoof(group, mats) {
  const y0 = B.WELL_Y
  // ---- roof line: bus bar on post insulators from pantograph to pantograph, along the left side of the well
  const rl = new Geo(), RX = 0.72, RY = y0 + 0.43
  for (const z of [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4]) { insulator(rl, RX, y0, z, 0.38, 0.03, 0.062); rl.box(0.06, 0.035, 0.07, RX, RY - 0.03, z, C.steel, 0.4, 1, { r: 0.006 }) }
  rl.tube([[RX, RY, -5.55], [RX, RY, 5.55]], 0.019, C.copper, 0.38, 1, { straight: true, radial: 10, seg: 2 })
  for (const e of [1, -1]) rl.tube([[RX, RY, e * 5.52], [RX - 0.06, RY + 0.03, e * 5.72], [0.46, y0 + 0.36, e * 5.86], [0.42, y0 + 0.345, e * 5.94]], 0.016, C.copper, 0.55, 0.9, { radial: 8, seg: 16 })
  // branch to the main circuit breaker and the tap of the voltage transformer
  rl.tube([[RX, RY, 2.62], [0.40, RY + 0.02, 2.66], [0.06, y0 + 0.52, 2.62]], 0.016, C.copper, 0.4, 1, { radial: 8, seg: 14 })
  rl.tube([[RX, RY, 3.4], [0.35, RY + 0.05, 3.42], [-0.05, y0 + 0.515, 3.4]], 0.008, C.copper, 0.4, 1, { radial: 6, seg: 12 })
  group.add(tag(rl.mesh(mats.multi), 'hv', 'roofLine'))

  // ---- vacuum circuit breaker (z = 2.2): drive box, two posts, horizontal interrupter; earthing switch beside it
  const vcb = new Geo(), VX = -0.05
  vcb.box(0.44, 0.15, 0.86, VX, y0 + 0.075, 2.2, 0x5f6366, 0.55, 0.5, { r: 0.012 })
  vcb.box(0.20, 0.12, 0.26, VX - 0.32, y0 + 0.06, 2.2, 0x5f6366, 0.55, 0.5, { r: 0.01 })
  for (const z of [1.93, 2.47]) insulator(vcb, VX, y0 + 0.15, z, 0.27, 0.036, 0.07)
  for (const z of [1.93, 2.47]) vcb.box(0.12, 0.05, 0.10, VX, y0 + 0.44, z, C.alu, 0.4, 0.9, { r: 0.008 })
  insulatorAlong(vcb, [VX, y0 + 0.50, 1.90], [VX, y0 + 0.50, 2.50], 0.05, 0.085, C.insul)
  for (const z of [1.86, 2.54]) { vcb.cyl(0.06, 0.08, 'z', VX, y0 + 0.50, z, C.alu, 0.4, 0.9, 16); vcb.box(0.05, 0.022, 0.10, VX + 0.07, y0 + 0.52, z + (z > 2.2 ? 0.05 : -0.05), C.copper, 0.4, 1, { r: 0.004 }) }
  group.add(tag(vcb.mesh(mats.multi), 'hv', 'vcb'))
  const es = new Geo()
  es.box(0.16, 0.10, 0.20, -0.52, y0 + 0.05, 1.78, 0x5f6366, 0.55, 0.5, { r: 0.01 })
  insulator(es, -0.52, y0 + 0.10, 1.78, 0.2, 0.026, 0.05)
  es.box(0.03, 0.012, 0.44, -0.40, y0 + 0.315, 1.80, C.copper, 0.4, 1, { r: 0.003, ry: 0.55, rx: -0.08 })
  es.tube([[-0.52, y0 + 0.02, 1.70], [-0.60, y0 + 0.02, 1.55], [-0.62, y0 + 0.005, 1.40]], 0.012, C.copper, 0.55, 0.9, { radial: 6, seg: 8 })
  group.add(tag(es.mesh(mats.multi), 'hv', 'earthingSwitch'))

  // ---- HV roof bushing to the transformer, surge arrester (z = 1.2), bus between them
  const sa = new Geo()
  sa.box(0.22, 0.05, 0.22, VX, y0 + 0.025, 1.2, 0x5f6366, 0.55, 0.5, { r: 0.008 })
  insulator(sa, VX, y0 + 0.05, 1.2, 0.42, 0.045, 0.082)
  sa.torus(0.075, 0.008, 'y', VX, y0 + 0.45, 1.2, C.alu, 0.35, 1, 24, 6)
  sa.tube([[VX, y0 + 0.50, 1.84], [VX, y0 + 0.53, 1.62], [VX, y0 + 0.50, 1.36], [VX, y0 + 0.475, 1.2]], 0.012, C.copper, 0.4, 1, { radial: 6, seg: 14 })
  group.add(tag(sa.mesh(mats.multi), 'hv', 'surgeArrester'))
  const hb = new Geo()
  hb.cyl(0.11, 0.04, 'y', 0.22, y0 + 0.02, 1.62, 0x5f6366, 0.55, 0.5, 20)
  hb.lathe([[0.085, 0], [0.085, 0.05], [0.06, 0.09], [0.075, 0.12], [0.05, 0.16], [0.066, 0.19], [0.042, 0.23], [0.056, 0.26], [0.035, 0.30], [0.03, 0.36], [0.001, 0.36]], 18, C.insul, 0.45, 0, mat4(0.22, y0 + 0.04, 1.62))
  hb.tube([[0.22, y0 + 0.40, 1.62], [0.12, y0 + 0.50, 1.66], [VX, y0 + 0.515, 1.70]], 0.012, C.copper, 0.4, 1, { radial: 6, seg: 10 })
  group.add(tag(hb.mesh(mats.multi), 'hv', 'hvBushing'))

  // ---- voltage transformer (z = 3.4): cast-resin body with one HV bushing
  const vt = new Geo()
  vt.box(0.40, 0.04, 0.36, VX, y0 + 0.02, 3.4, 0x5f6366, 0.55, 0.5, { r: 0.006 })
  vt.box(0.32, 0.24, 0.28, VX, y0 + 0.16, 3.4, 0x6a2c1c, 0.45, 0, { r: 0.04, seg: 2 })
  vt.box(0.10, 0.08, 0.12, VX - 0.20, y0 + 0.10, 3.4, 0x2b2d2f, 0.5, 0.3, { r: 0.008 })
  insulator(vt, VX, y0 + 0.28, 3.4, 0.22, 0.032, 0.062, 0x6a2c1c)
  group.add(tag(vt.mesh(mats.multi), 'hv', 'voltageTransformer'))

  // ---- cooling tower fan outlets, hatches, cable duct (roof furniture, fades with the shell)
  const rotors = [fanOutlet(group, mats, -1.35, 1), fanOutlet(group, mats, -3.75, 2)]
  const rf = new Geo()
  const hatch = (z, sx, sz) => {
    rf.box(sx, 0.035, sz, 0, y0 + 0.018, z, C.roof, 0.6, 0.2, { r: 0.008 })
    for (const s of [1, -1]) for (const e of [1, -1]) { rf.torus(0.022, 0.006, 'x', s * (sx / 2 - 0.10), y0 + 0.05, z + e * (sz / 2 - 0.08), C.steel, 0.4, 1, 12, 5) }
    const nb = Math.round(sx / 0.16)
    for (let k = 0; k < nb; k++) for (const e of [1, -1]) rf.cyl(0.008, 0.008, 'y', -sx / 2 + (k + 0.5) * sx / nb, y0 + 0.038, z + e * (sz / 2 - 0.025), C.steel, 0.4, 1, 6)
  }
  hatch(4.75, 1.5, 1.2); hatch(-5.1, 1.5, 0.9); hatch(0.15, 1.3, 0.9)
  rf.box(0.14, 0.07, 11.3, -0.90, y0 + 0.035, 0, 0x7b7f83, 0.6, 0.3, { r: 0.008 })
  for (let z = -5.4; z <= 5.4; z += 0.9) rf.box(0.16, 0.012, 0.03, -0.90, y0 + 0.074, z, C.steel, 0.4, 0.9, { r: 0.002 })
  // drain scuppers at the well corners
  for (const s of [1, -1]) for (const e of [1, -1]) rf.cyl(0.03, 0.006, 'y', s * 0.98, y0 + 0.003, e * 5.6, 0x1b1c1d, 0.5, 0.6, 12)
  group.add(shell(rf.mesh(mats.multi, 'roofFurniture')))

  // ---- antennas on the cab roofs
  for (const [e, ry] of [[1, 0], [2, Math.PI]]) {
    const an = new Geo(); an.push(mat4(0, 0, 0, 0, ry, 0))
    an.lathe([[0.075, 0], [0.075, 0.03], [0.06, 0.055], [0.001, 0.06]], 20, 0xd8d8d6, 0.5, 0, mat4(0.26, B.YT, 7.50))
    an.lathe([[0.04, 0], [0.04, 0.02], [0.03, 0.038], [0.001, 0.042]], 14, 0x1b1c1d, 0.5, 0, mat4(0, B.YT, 7.66))
    an.extrude([[-0.09, 0], [0.09, 0], [0.05, 0.12], [-0.01, 0.13], [-0.06, 0.07]], 0.016, 0x1b1c1d, 0.45, 0, new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(-0.25, B.YT, 7.52), { bevel: 0.004 })
    an.pop()
    group.add(tag(an.mesh(mats.multi), 'aux', `antennas${e}`))
  }

  const p1 = buildPanto(1, mats), p2 = buildPanto(2, mats)
  group.add(p1, p2)
  let fanAngle = 0
  function update(state, dt, ctx) {
    const wh = ctx?.wireHeight ?? 5.5
    p1.userData.set(state.panto?.[0]?.h ?? 0, wh); p2.userData.set(state.panto?.[1]?.h ?? 0, wh)
    const f = state.fans?.cooling ?? 0
    if (f > 0) { fanAngle = (fanAngle + f * 55 * dt) % (Math.PI * 2); rotors[0].rotation.y = fanAngle; rotors[1].rotation.y = -fanAngle }
  }
  return { update, pantos: [p1, p2] }
}
