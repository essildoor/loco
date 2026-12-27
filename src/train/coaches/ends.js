// Coach ends, in the end frame: +Z out of the end, body end wall at z = D.ZE, coupling plane at z = D.HB.
// Inner ends (between two coaches of the set): wide corrugated bellows, short coupler, jumper cables; no buffers, as on
// the real train (c_2290_amstetten, q_poertschach1108). Outer ends of the rake: buffers, draw hook with screw coupling,
// brake pipe and main reservoir hoses, UIC cable, rubber-tube gangway with its door shut (u_westbf4411), tail lamps.
import * as THREE from 'three'
import { Geo, mat4, D, K, xAt, SIDE_Y, cantAt, CANT_L, skin, rrOutline, gridSurface, bx, ZY, MIRX } from './kit.js'

const ID = new THREE.Matrix4()

const B = D.ZE
export const TAIL = { x: 1.13, y: 2.25, z: B + 0.042, r: 0.082 }
/** places on the locomotive's buffer beam, seen from the coach end (the locomotive's beam is symmetric) */
const LOCO = { hook: D.HB + 0.19, hoseHead: D.HB + 0.308, bp: 0.457, mr: 0.667, headY: 0.80, uic: [0.60, 1.27, D.HB + 0.28] }

/** the gangway opening in every end wall (end frame): half width, bottom = the floor, top */
export const GANGWAY = { hw: 0.47, y0: D.FLOOR, y1: D.FLOOR + 2.02 }
/** flat wall in the plane z, facing +Z, outline [[x, y], ...] (closed by itself), with the gangway opening cut out */
export function wallWithDoorway(g, outline, z, col, rough, metal, open = true) {
  const sh = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1])))
  const G = GANGWAY
  if (open) sh.holes.push(new THREE.Path([[-G.hw, G.y0], [-G.hw, G.y1], [G.hw, G.y1], [G.hw, G.y0]].map(p => new THREE.Vector2(p[0], p[1]))))
  const geo = new THREE.ShapeGeometry(sh); geo.deleteAttribute('uv')
  g.add(geo, col, rough, metal, new THREE.Matrix4().makeTranslation(0, 0, z))
}
/** collar: this end carries the dark fairing that covers most of the gap; the plain end carries the cables */
export function endInner(g, collar) {
  const c = 0x1c1d1f
  // short coupler (half of it)
  g.cyl(0.07, 0.24, 'z', 0, 1.02, B + 0.10, K.steelDark, 0.5, 0.8, 12); g.cyl(0.11, 0.07, 'z', 0, 1.02, D.HB - 0.035, 0x2b2c2e, 0.5, 0.8, 14)
  if (collar) {
    // the outer bellows: folds standing upright all round the section, just inside the body skin
    const zc = B + 0.235, col = 0x101112, ins = 0.03, nf = 5, fw = (zc - B) / nf
    const pts = [...SIDE_Y.map(y => ({ x: xAt(y) - ins, y, nx: 1, ny: 0 })), ...[0.12, 0.25, 0.38, 0.5, 0.75, 1.1, CANT_L].map(s => { const p = cantAt(s); return { x: Math.max(0, p.x - p.nx * ins), y: p.y - p.ny * ins, nx: p.nx, ny: p.ny } })]
    const st = [[B, 0]]
    for (let k = 0; k < nf; k++) st.push([B + (k + 0.5) * fw, 0.024], [B + (k + 1) * fw, 0])
    for (const sx of [1, -1]) gridSurface(g, st.map(([z, off]) => pts.map(q => [sx * (q.x + q.nx * off), q.y + q.ny * off, z])), [sx, 0, 0], col, 0.9, 0)
    wallWithDoorway(g, [...pts.map(p => [p.x, p.y]), ...pts.slice(0, -1).reverse().map(p => [-p.x, p.y])], zc, 0x17181a, 0.8, 0.1)
    g.quadTo([-pts[0].x, 0.88, B], [pts[0].x, 0.88, B], [pts[0].x, 0.88, zc], [-pts[0].x, 0.88, zc], [0, -1, 0], col, 0.9, 0)
    for (const s of [1, -1]) {
      for (const y of [2.72, 2.10]) bx(g, 0.10, 0.16, 0.05, s * 1.29, y, zc + 0.02, 0x121314, 0.6, 0.3)
      bx(g, 0.05, 0.42, 0.05, s * 1.345, 0.93 + 0.25, B + 0.12, K.stainless, 0.35, 1)
      bx(g, 0.07, 0.10, 0.05, s * 1.36, 1.72, B + 0.12, K.stainless, 0.35, 1)
    }
    return
  }
  for (const s of [1, -1]) bx(g, 0.10, 2.80, 0.07, s * 1.17, 1.98, B + 0.035, c, 0.7, 0.2)
  bx(g, 2.44, 0.10, 0.07, 0, 3.40, B + 0.035, c, 0.7, 0.2); bx(g, 2.44, 0.10, 0.07, 0, 0.59, B + 0.035, c, 0.7, 0.2)
  const far = B + 0.325                       // the face of the neighbour's collar
  for (const s of [1, -1]) {
    // jumper cables beside the bellows, hanging across to the neighbour's collar
    for (const y0 of [2.86, 2.24]) {
      bx(g, 0.12, 0.16, 0.06, s * 1.29, y0, B + 0.03, 0x1a1b1c, 0.6, 0.3)
      for (const dx of [-0.03, 0.03]) g.tube([[s * 1.29 + dx, y0 - 0.06, B + 0.05], [s * 1.29 + dx, y0 - 0.24 - dx, B + 0.14], [s * 1.29 + dx, y0 - 0.34 - dx, B + 0.25], [s * 1.29 + dx, y0 - 0.14, far]], 0.022, K.rubber, 0.7, 0, { radial: 6, seg: 10, caps: false })
    }
    // under the gangway: air pipes and the train line cable
    g.tube([[s * 0.42, 0.74, B], [s * 0.42, 0.56, B + 0.10], [s * 0.42, 0.50, B + 0.24], [s * 0.42, 0.70, far]], 0.03, K.rubber, 0.7, 0, { radial: 6, seg: 10, caps: false })
    g.tube([[s * 0.95, 0.66, B], [s * 0.95, 0.44, B + 0.11], [s * 0.95, 0.40, B + 0.25], [s * 0.95, 0.62, far]], 0.042, K.rubber, 0.7, 0, { radial: 7, seg: 10, caps: false })
    bx(g, 0.05, 0.42, 0.05, s * 1.33, 0.93, B + 0.03, K.stainless, 0.35, 1)
  }
}

/** half of the bellows between two coaches (root hidden in the end wall so that it can shear on curves) */
export function bellowsGeo() {
  const g = new Geo(), hw = 1.07, y0 = 0.66, y1 = 3.33, cy = (y0 + y1) / 2
  const out = rrOutline(0, cy, 2 * hw, y1 - y0, 0.16, 4); out.push(out[0])
  const st = [[B - 0.12, 0], [B + 0.01, 0]]; let z = B + 0.01
  for (let k = 0; k < 4; k++) { st.push([z + 0.034, 0.042], [z + 0.0675, 0]); z += 0.0675 }
  const grid = st.map(([zz, off]) => out.map(p => { const dy = p[1] - cy, l = Math.hypot(p[0], dy); return [p[0] + p[0] / l * off, p[1] + dy / l * off, zz] }))
  gridSurface(g, grid, [1, 0, 0], K.rubber, 0.82, 0)
  // the passage inside: folded lining round the opening, and the bridge plate one walks on
  const G = GANGWAY, w = G.hw + 0.012, yb = G.y0 - 0.03, yt = G.y1 + 0.012
  const inn = [[-w, yb], [-w, yt], [w, yt], [w, yb]], ist = [[B - 0.065, 0]]
  for (let k = 0; k < 4; k++) { const za = B - 0.065 + k * 0.08625; ist.push([za + 0.043, 0.02], [za + 0.08625, 0]) }
  const pin = (p, off) => [p[0] + Math.sign(p[0]) * off, p[1] + (p[1] > 2 ? off : 0)]
  for (let e = 0; e < 3; e++) {
    const a = inn[e], b = inn[e + 1]
    gridSurface(g, ist.map(([zz, off]) => [[...pin(a, off), zz], [...pin(b, off), zz]]), e === 1 ? [0, -1, 0] : [e ? -1 : 1, 0, 0], 0x1d1e20, 0.85, 0)
  }
  g.quadTo([-w, G.y0 - 0.004, B - 0.065], [w, G.y0 - 0.004, B - 0.065], [w, G.y0 - 0.004, D.HB + 0.01], [-w, G.y0 - 0.004, D.HB + 0.01], [0, 1, 0], 0x4a4d50, 0.55, 0.6)
  for (const zz of [B + 0.06, B + 0.17]) bx(g, 2 * w - 0.06, 0.004, 0.012, 0, G.y0, zz, 0x8d9092, 0.4, 0.8)
  return g
}

function cock(g, x, col) {
  const y = 0.94, dir = Math.sign(x)
  g.cylAB([x, y, B - 0.01], [x, y, B + 0.06], 0.02, 0.02, K.steelDark, 0.5, 0.9, 8)
  g.sphere(0.036, x, y, B + 0.075, K.steelDark, 0.45, 0.9, 10)
  g.box(0.02, 0.13, 0.026, x + dir * 0.04, y + 0.035, B + 0.075, col, 0.5, 0.1, { r: 0.005, rz: -dir * 0.5 })
  g.cylAB([x, y - 0.02, B + 0.09], [x, y - 0.07, B + 0.115], 0.024, 0.024, K.steelDark, 0.5, 0.9, 8)
}

export function endOuter(g) {
  const dark = K.endGrey
  bx(g, 2.50, 0.40, 0.06, 0, 1.06, B + 0.03, 0x232527, 0.7, 0.3, { r: 0.01 })
  for (const s of [1, -1]) {
    const x = s * 0.875, y = 1.06
    // buffer: base plate, casing, plunger, head
    bx(g, 0.34, 0.34, 0.03, x, y, B + 0.075, dark, 0.7, 0.2, { r: 0.006 })
    g.cyl(0.122, 0.10, 'z', x, y, B + 0.13, dark, 0.6, 0.3, 20)
    g.cyl(0.098, 0.09, 'z', x, y, B + 0.215, 0x3b3d3f, 0.32, 1, 20)
    g.extrude(rrOutline(0, 0, 0.52, 0.34, 0.085, 5), 0.034, 0x33353a, 0.34, 0.95, mat4(x, y, D.HB - 0.034))
    // tail lamp housing and lens
    g.cyl(0.108, 0.03, 'z', s * TAIL.x, TAIL.y, B + 0.015, 0x17181a, 0.4, 0.3, 20)
    g.cyl(TAIL.r, 0.012, 'z', s * TAIL.x, TAIL.y, B + 0.035, 0x420a08, 0.15, 0.4, 20)
    // shunter's handrail and step
    g.tube([[s * 1.28, 1.25, B], [s * 1.28, 1.30, B + 0.06], [s * 1.28, 1.88, B + 0.06], [s * 1.28, 1.93, B]], 0.014, K.stainless, 0.3, 1, { radial: 6, seg: 12 })
    bx(g, 0.30, 0.025, 0.17, s * 1.12, 0.50, B + 0.085, 0x5c5f62, 0.6, 0.7)
    bx(g, 0.03, 0.30, 0.03, s * 1.25, 0.64, B + 0.02, dark, 0.7, 0.3)
    // UIC sockets, train line (heating) sockets under the buffers
    g.cyl(0.058, 0.07, 'z', s * 0.62, 1.50, B + 0.035, 0x3f4245, 0.5, 0.8, 14); g.cyl(0.064, 0.014, 'z', s * 0.62, 1.50, B + 0.075, 0x50545a, 0.5, 0.8, 14)
    bx(g, 0.17, 0.17, 0.09, s * 0.80, 0.70, B + 0.045, 0x2b2d30, 0.6, 0.4, { r: 0.012 }); g.cyl(0.062, 0.03, 'z', s * 0.80, 0.70, B + 0.10, 0x55585b, 0.5, 0.8, 14)
    // rubber-tube gangway: mounting posts
    bx(g, 0.16, 2.04, 0.10, s * 0.60, 2.22, B + 0.05, 0x1f2022, 0.7, 0.2)
  }
  bx(g, 1.36, 0.16, 0.10, 0, 3.24, B + 0.05, 0x1f2022, 0.7, 0.2)
  const zt = D.HB - 0.088, ty = [[-0.60, 1.24], [-0.60, 2.2], [-0.60, 3.04], [-0.53, 3.21], [-0.36, 3.265], [0.36, 3.265], [0.53, 3.21], [0.60, 3.04], [0.60, 2.2], [0.60, 1.24]]
  g.tube(ty.map(p => [p[0], p[1], zt]), 0.085, 0x131314, 0.85, 0, { radial: 9, seg: 40 })
  // gangway door (shut): leaf with a window, frame, handle, the bridge plate folded up
  bx(g, 0.90, 2.0, 0.02, 0, 2.26, B + 0.01, 0x191a1c, 0.6, 0.2)
  bx(g, 0.82, 1.92, 0.03, 0, 2.26, B + 0.02, 0x474b50, 0.5, 0.3, { r: 0.006 })
  bx(g, 0.36, 0.62, 0.008, 0, 2.66, B + 0.036, 0x040506, 0.08, 0.2)
  bx(g, 0.74, 0.20, 0.006, 0, 1.44, B + 0.036, K.stainless, 0.4, 1)
  g.tube([[0.30, 2.05, B + 0.035], [0.30, 2.05, B + 0.08], [0.30, 2.25, B + 0.08], [0.30, 2.25, B + 0.035]], 0.012, K.stainless, 0.3, 1, { radial: 6, seg: 10 })
  bx(g, 0.80, 0.56, 0.02, 0, 1.56, B + 0.105, 0x64676a, 0.55, 0.8, { rx: 0.07 })
  // draw hook
  const hook = [[B - 0.17, 0.985], [B + 0.01, 0.985], [B + 0.08, 0.968], [B + 0.135, 0.99], [B + 0.165, 1.045], [B + 0.155, 1.11], [B + 0.12, 1.155], [B + 0.095, 1.135], [B + 0.105, 1.09], [B + 0.09, 1.062], [B + 0.055, 1.058], [B + 0.025, 1.085], [B, 1.118], [B - 0.17, 1.118]]
  g.extrude(hook, 0.06, 0x2b2c2e, 0.5, 0.9, ZY(0.03), { bevel: 0.008 })
  bx(g, 0.24, 0.26, 0.03, 0, 1.05, B + 0.065, dark, 0.7, 0.3, { r: 0.006 })
  // end cocks: brake pipe (red handles), main reservoir pipe (yellow)
  cock(g, 0.33, K.hoseRed); cock(g, -0.33, K.hoseRed); cock(g, 0.54, K.yellow); cock(g, -0.54, K.yellow)
}

function hoseHung(g, x) {
  const dir = Math.sign(x)
  g.tube([[x, 0.87, B + 0.115], [x, 0.76, B + 0.16], [x + dir * 0.04, 0.635, B + 0.15], [x + dir * 0.105, 0.70, B + 0.10], [x + dir * 0.125, 0.80, B + 0.07]], 0.026, K.rubber, 0.75, 0, { radial: 8, seg: 18 })
  g.cyl(0.036, 0.05, 'y', x + dir * 0.127, 0.83, B + 0.062, 0x8b2a1a, 0.6, 0.6, 10)
  bx(g, 0.03, 0.05, 0.07, x + dir * 0.127, 0.865, B + 0.03, K.endGrey, 0.7, 0.3)
}
function hoseAcross(g, x, xl) {
  g.tube([[x, 0.87, B + 0.115], [x + 0.01, 0.70, B + 0.21], [(x + xl) / 2, 0.61, B + 0.35], [xl - 0.012, 0.69, B + 0.50], [xl, LOCO.headY, LOCO.hoseHead - 0.02]], 0.026, K.rubber, 0.75, 0, { radial: 8, seg: 22 })
  g.cyl(0.036, 0.06, 'y', xl, LOCO.headY + 0.02, LOCO.hoseHead - 0.02, 0x6f7275, 0.4, 0.9, 10)
}
/** brake pipe and main reservoir hoses and the UIC cable of an outer end. coupled: joined to the locomotive's */
export function pipesGeo(coupled) {
  const g = new Geo()
  hoseHung(g, -0.33); hoseHung(g, -0.54)
  if (coupled) {
    hoseAcross(g, 0.33, LOCO.bp); hoseAcross(g, 0.54, LOCO.mr)
    const u = LOCO.uic
    g.tube([[0.62, 1.50, B + 0.085], [0.61, 1.44, B + 0.19], [0.60, 1.36, D.HB + 0.02], [u[0], 1.30, D.HB + 0.16], [u[0], u[1], u[2]]], 0.018, 0x141414, 0.7, 0, { radial: 7, seg: 18 })
    g.cyl(0.03, 0.06, 'z', 0.62, 1.50, B + 0.10, 0x2a2b2d, 0.5, 0.5, 10); g.cyl(0.03, 0.06, 'z', u[0], u[1], u[2] - 0.02, 0x2a2b2d, 0.5, 0.5, 10)
  } else {
    hoseHung(g, 0.33); hoseHung(g, 0.54)
    // UIC cable stowed: plug in the blind socket beside the live one
    g.tube([[0.62, 1.50, B + 0.085], [0.62, 1.40, B + 0.15], [0.52, 1.32, B + 0.16], [0.42, 1.40, B + 0.12], [0.42, 1.50, B + 0.07]], 0.018, 0x141414, 0.7, 0, { radial: 7, seg: 16 })
    g.cyl(0.03, 0.06, 'z', 0.62, 1.50, B + 0.10, 0x2a2b2d, 0.5, 0.5, 10); g.cyl(0.04, 0.06, 'z', 0.42, 1.50, B + 0.035, 0x3f4245, 0.5, 0.8, 12)
  }
  return g
}
/** the screw coupling of an outer end: hung on its rest hook, or laid over the locomotive's draw hook and tightened */
export function couplingGeo(coupled) {
  const g = new Geo(), st = 0x333537, zp = B + 0.035
  g.cyl(0.024, 0.16, 'x', 0, 1.03, zp, st, 0.45, 0.9, 10)
  if (!coupled) {
    for (const s of [1, -1]) g.box(0.018, 0.25, 0.055, s * 0.055, 0.925, zp + 0.012, st, 0.5, 0.9, { r: 0.006, rx: -0.1 })
    g.cyl(0.034, 0.15, 'x', 0, 0.825, zp + 0.025, st, 0.45, 0.9, 10)
    g.cylAB([0, 0.86, zp + 0.025], [0, 0.60, zp + 0.03], 0.021, 0.021, 0x47494b, 0.38, 1, 10)
    g.cyl(0.034, 0.15, 'x', 0, 0.635, zp + 0.03, st, 0.45, 0.9, 10)
    g.cylAB([0, 0.73, zp + 0.027], [0.19, 0.69, zp + 0.027], 0.012, 0.012, st, 0.45, 0.9, 6); g.sphere(0.03, 0.20, 0.688, zp + 0.027, st, 0.45, 0.9, 8)
    g.tube([[0.075, 0.635, zp + 0.03], [0.085, 0.72, zp + 0.075], [0.07, 0.85, zp + 0.10], [0, 0.895, zp + 0.105], [-0.07, 0.85, zp + 0.10], [-0.085, 0.72, zp + 0.075], [-0.075, 0.635, zp + 0.03]], 0.02, st, 0.45, 0.9, { radial: 6, seg: 20 })
    g.tube([[0, 0.90, zp - 0.03], [0, 0.875, zp + 0.06], [0, 0.865, zp + 0.115], [0, 0.90, zp + 0.125]], 0.014, K.endGrey, 0.6, 0.5, { radial: 6, seg: 8 })
  } else {
    const zn = zp + 0.17, zs = LOCO.hook - 0.13, zb = LOCO.hook + 0.045, y = 1.05
    for (const s of [1, -1]) g.box(0.018, 0.055, zn - zp + 0.05, s * 0.055, 1.04, (zp + zn) / 2, st, 0.5, 0.9, { r: 0.006 })
    g.cyl(0.034, 0.15, 'x', 0, y, zn, st, 0.45, 0.9, 10)
    g.cylAB([0, y, zn], [0, y + 0.01, zs], 0.021, 0.021, 0x47494b, 0.38, 1, 10)
    g.cyl(0.034, 0.15, 'x', 0, y + 0.01, zs, st, 0.45, 0.9, 10)
    const zh = (zn + zs) / 2
    g.cylAB([0, y, zh], [0.03, y - 0.20, zh], 0.012, 0.012, st, 0.45, 0.9, 6); g.sphere(0.03, 0.032, y - 0.21, zh, st, 0.45, 0.9, 8)
    g.tube([[0.075, y + 0.01, zs], [0.082, y + 0.018, zs + 0.07], [0.068, y + 0.026, zb - 0.03], [0, y + 0.03, zb], [-0.068, y + 0.026, zb - 0.03], [-0.082, y + 0.018, zs + 0.07], [-0.075, y + 0.01, zs]], 0.02, st, 0.45, 0.9, { radial: 6, seg: 20 })
  }
  return g
}
