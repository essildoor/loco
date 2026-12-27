// Trailer bogie of the coach (Siemens SF400 type): outside H-frame cranked down between the axles, axle boxes with a
// pair of coil springs each and a vertical damper, air springs, yaw dampers, three brake discs on every axle,
// magnetic track brakes between the wheels. After q_poertschach1108 / crop_h_bogie (out/coaches/ref).
// Bogie frame: origin on the pivot at rail top, +Z = the outer end (towards the coach end).
import { Geo, mat4, D, K, damper, ZY, toX, bx } from './kit.js'

const ZA = D.AX, RW = D.RW, XB = D.XB, FR = K.frame

/** wheelset with its brake discs (axle frame: origin on the axle centre, axis along X) */
export function wheelsetGeo() {
  const g = new Geo(), web = [0x2b2623, 0.75, 0.3], rim = [0x3b3531, 0.6, 0.7], tr = 0xc9ccd0
  const prof = [
    [0.085, -0.02, ...web], [0.13, -0.02, ...web], [0.13, 0.045, ...web], [0.20, 0.05, ...web], [0.37, 0.035, ...web], [0.395, 0.012, ...rim], [0.405, 0.0, ...rim],
    [0.474, 0.0, 0x8d8f92, 0.3, 1], [0.4865, 0.006, 0x9ea1a4, 0.25, 1], [0.488, 0.014, tr, 0.2, 1], [0.482, 0.024, tr, 0.16, 1], [0.470, 0.036, tr, 0.14, 1], [0.4615, 0.048, tr, 0.12, 1],
    [0.46, 0.07, tr, 0.12, 1], [0.4588, 0.105, 0x6f6c69, 0.45, 0.9], [0.458, 0.127, ...rim], [0.452, 0.135, ...rim], [0.405, 0.135, ...web], [0.395, 0.118, ...web], [0.37, 0.085, ...web],
    [0.20, 0.09, ...web], [0.13, 0.10, ...web], [0.13, 0.16, ...web], [0.085, 0.16, ...web],
  ]
  for (const s of [1, -1]) g.with(mat4(0, 0, 0, 0, 0, 0, s, 1, 1), q => {
    q.lathe(prof, 36, web[0], 0.7, 0.4, toX(XB, 0, 0), 0.5)
    q.lathe([[0.062, 0], [0.062, 0.19], [0.001, 0.19]], 12, 0x35312e, 0.6, 0.6, toX(XB + 0.16, 0, 0))
  })
  g.cyl(0.082, 2 * XB + 0.1, 'x', 0, 0, 0, 0x3a332e, 0.6, 0.7, 16)
  // axle-mounted brake discs: two friction rings on a hub, vented between
  const f = [0x6b5f55, 0.42, 0.8], e = [0x3f3a36, 0.65, 0.6]
  const disc = [[0.11, -0.055, ...e], [0.305, -0.055, ...e], [0.305, -0.03, ...e], [0.288, -0.03, ...e], [0.288, 0.03, ...e], [0.305, 0.03, ...e], [0.305, 0.055, ...f], [0.11, 0.055, ...e]]
  disc[0][2] = f[0]; disc[0][3] = f[1]; disc[0][4] = f[2]
  for (const x of [-0.40, 0, 0.40]) g.lathe(disc, 28, e[0], 0.6, 0.6, toX(x, 0, 0), 0.4)
  return g
}

/** everything of the bogie that does not turn */
export function bogieGeo() {
  const g = new Geo(), ab = 0x2a2c2f, sp = 0x30343a
  const side = [[-1.80, 0.66], [-0.98, 0.66], [-0.62, 0.22], [0.62, 0.22], [0.98, 0.66], [1.80, 0.66], [1.80, 0.84], [0.90, 0.84], [0.56, 0.50], [-0.56, 0.50], [-0.90, 0.84], [-1.80, 0.84]]
  for (const s of [1, -1]) {
    g.extrude(side, 0.17, FR, 0.62, 0.3, ZY(s > 0 ? 1.10 : -0.93), { bevel: 0.012 })
    for (const e of [1, -1]) {
      const za = e * ZA
      // axle box with its cover, the wings carrying two coil springs, the guide arm to the frame, the damper
      g.lathe([[0.10, 0], [0.135, 0.01], [0.135, 0.17], [0.115, 0.195], [0.115, 0.21], [0.001, 0.215]], 20, ab, 0.55, 0.5, mat4(s * 0.90, RW, za, 0, 0, -s * Math.PI / 2), 0.6)
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.cyl(0.011, 0.012, 'x', s * 1.113, RW + Math.cos(a) * 0.085, za + Math.sin(a) * 0.085, K.steelDark, 0.4, 0.9, 6) }
      g.box(0.17, 0.045, 0.62, s * 1.0, 0.415, za, ab, 0.55, 0.5, { r: 0.01 })
      for (const d of [1, -1]) {
        g.cyl(0.085, 0.018, 'y', s * 1.0, 0.445, za + d * 0.235, ab, 0.55, 0.5, 12)
        g.spring(s * 1.0, za + d * 0.235, 0.452, 0.665, 0.068, 0.0135, 3.6, sp, 0.5, 0.7, 5, 10)
      }
      bx(g, 0.06, 0.085, 0.44, s * 0.97, 0.52, za - e * 0.37, ab, 0.55, 0.5)
      g.cyl(0.05, 0.10, 'x', s * 0.97, 0.52, za - e * 0.60, K.rubber, 0.7, 0, 10)
      damper(g, [s * 1.15, 0.41, za + e * 0.30], [s * 1.15, 0.80, za + e * 0.36], 0.028)
      bx(g, 0.07, 0.05, 0.06, s * 1.12, 0.82, za + e * 0.36, FR, 0.62, 0.3)
    }
    // air spring on the cranked centre of the frame
    g.lathe([[0.20, 0.50], [0.30, 0.52], [0.335, 0.58], [0.335, 0.66], [0.30, 0.72], [0.24, 0.74], [0.24, 0.79], [0.31, 0.80], [0.31, 0.86]], 22, K.rubber, 0.75, 0, mat4(s * 1.0, 0, 0), 0.7)
    // magnetic track brake: magnet above the rail, lifting cylinders
    g.box(0.075, 0.085, 1.12, s * 0.7535, 0.145, 0, 0x3b2f27, 0.8, 0.5, { r: 0.008 })
    for (const d of [1, -1]) {
      bx(g, 0.075, 0.11, 0.07, s * 0.7535, 0.165, d * 0.59, 0x33302d, 0.75, 0.5)
      g.cyl(0.042, 0.24, 'y', s * 0.7535, 0.30, d * 0.36, 0x2d2f32, 0.55, 0.5, 10)
      bx(g, 0.22, 0.04, 0.07, s * 0.85, 0.42, d * 0.36, FR, 0.62, 0.3)
    }
    // yaw damper: bogie frame near the inner axle to the bracket under the body; anti-roll bar link
    bx(g, 0.10, 0.12, 0.10, s * 1.17, 0.50, -0.87, FR, 0.62, 0.3)
    damper(g, [s * 1.26, 0.33, 0.54], [s * 1.26, 0.50, -0.87], 0.047)
    bx(g, 0.012, 0.05, 0.16, s * 1.305, 0.38, 0.12, 0xc9cbcc, 0.6, 0)
    g.cylAB([s * 1.20, 0.30, 0.42], [s * 1.20, 0.78, 0.42], 0.018, 0.018, K.steelDark, 0.5, 0.8, 6)
    // axle-end sensor with its cable
    g.cyl(0.045, 0.04, 'x', s * 1.13, RW, s * ZA, 0x45484b, 0.5, 0.7, 10)
    g.tube([[s * 1.15, RW, s * ZA], [s * 1.16, RW + 0.12, s * ZA - s * 0.04], [s * 1.10, 0.70, s * ZA - s * 0.12]], 0.008, 0x121212, 0.7, 0, { radial: 5, seg: 6 })
  }
  // transoms, anti-roll bar, lateral damper, centre pivot
  for (const d of [1, -1]) g.cyl(0.085, 1.90, 'x', 0, 0.36, d * 0.34, FR, 0.62, 0.3, 12)
  g.cyl(0.03, 2.40, 'x', 0, 0.30, 0.42, K.steelDark, 0.5, 0.8, 8)
  damper(g, [-0.5, 0.56, 0.12], [0.45, 0.60, 0.12], 0.03)
  g.cyl(0.10, 0.50, 'y', 0, 0.60, 0, FR, 0.62, 0.3, 12)
  // disc brake units: caliper over each disc, brake cylinder, the carrier beam
  for (const e of [1, -1]) {
    bx(g, 1.12, 0.08, 0.09, 0, 0.60, e * 0.80, FR, 0.62, 0.3)
    for (const x of [-0.40, 0, 0.40]) {
      const zc = e * (ZA - 0.30)
      bx(g, 0.19, 0.22, 0.16, x, RW + 0.02, zc, 0x2c2e31, 0.6, 0.6, { r: 0.01 })
      for (const d of [-1, 1]) bx(g, 0.024, 0.16, 0.13, x + d * 0.068, RW, zc + e * 0.08, 0x5d5347, 0.8, 0.1)
      g.cyl(0.062, 0.17, 'x', x, RW + 0.16, zc - e * 0.02, 0x2c2e31, 0.6, 0.6, 10)
      bx(g, 0.05, 0.16, 0.05, x, 0.60, zc - e * 0.10, FR, 0.62, 0.3)
    }
  }
  return g
}
