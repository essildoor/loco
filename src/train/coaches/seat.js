// The seats, after the photographs (out/coaches/ref/in: economy = anthracite velour with a light headrest cloth and
// a grey shell on the back; first class = black leather with a red headrest cloth). Seat frame: origin on the floor
// at the foot of the backrest, +Z = the way the passenger looks, X across. One geometry per class, instanced.
import * as THREE from 'three'
import { Geo, mat4, ZY, bx, gridSurface } from './kit.js'

export const SEATLOOK = {
  2: { w: 0.445, sc: 1, fab: 0x36423e, fr: 0.95, cover: 0xa9a89c, shell: 0x54585d, arm: 0x151617, tray: 0x787d82 },
  1: { w: 0.52, sc: 1.07, fab: 0x141516, fr: 0.42, cover: 0xb81d1a, shell: 0x34373b, arm: 0x1a1b1d, tray: 0x5b5f64 },
}
/** the backrest leans back: every point above the cushion is sheared by 14 degrees on top of the 6 the profile has */
const LEAN = Math.tan(14 * Math.PI / 180)
/** where a sitter's seat reference is (seat frame): the cushion top where it meets the backrest */
export const SEATREF = { y: 0.445, z: 0.07 }

const CUSH = [[0.0, 0.29], [0.46, 0.30], [0.495, 0.34], [0.50, 0.40], [0.47, 0.445], [0.40, 0.455], [0.10, 0.435], [0.0, 0.42]]
// the backrest by height, upright: [y, front z, back z]; the top is a round-cornered arch (radius ARCH) seen from the front
const ROWS = [[0.36, 0.020, -0.030], [0.42, 0.045, -0.035], [0.50, 0.078, -0.042], [0.62, 0.088, -0.052], [0.80, 0.064, -0.068], [0.96, 0.040, -0.080],
  [1.06, 0.046, -0.084], [1.15, 0.038, -0.083], [1.19, 0.028, -0.080], [1.22, 0.014, -0.074], [1.24, -0.004, -0.062], [1.25, -0.020, -0.048]]
const XI = [-1, -0.93, -0.75, -0.55, 0, 0.55, 0.75, 0.93, 1], ARCH = 0.10, TOP = 1.25
const hump = xi => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(xi), 3.2)), 1 / 3.2)
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** the backrest as a surface: at height y -> half width, front, back and the z of the side edge */
function backAt(y, W) {
  let k = 0; while (k < ROWS.length - 2 && y > ROWS[k + 1][0]) k++
  const A = ROWS[k], B = ROWS[k + 1], t = Math.min(1, Math.max(0, (y - A[0]) / (B[0] - A[0]))), front = A[1] + (B[1] - A[1]) * t, back = A[2] + (B[2] - A[2]) * t
  const dy = y - (TOP - ARCH), a = (dy > 0 ? W - ARCH + Math.sqrt(Math.max(0, ARCH * ARCH - dy * dy)) : W) - 0.02 * (1 - ss(0.36, 0.5, y))
  return { a, front, back, zc: (front + back) / 2 - 0.012, wing: ss(0.46, 0.6, y) * (1 - ss(1.0, 1.2, y)) }
}
const frontZ = (b, xi) => b.zc + (b.front - b.zc + 0.024 * Math.pow(Math.abs(xi), 2.5) * b.wing) * hump(xi)
const backZ = (b, xi) => b.zc - (b.zc - b.back) * hump(xi)
/** upright point -> leaning, and deeper in first class */
const put = (x, y, z, sc) => [x, y, (z - Math.max(0, y - 0.42) * LEAN) * sc]

/** where the tray hinges on the back of a seat (seat frame) and its two angles about X, per class */
export const TRAY = {}
for (const cls of [1, 2]) {
  const L = SEATLOOK[cls], W = L.w / 2 - 0.012, y0 = 0.665, y1 = 0.93
  const a = put(0, y0, backZ(backAt(y0, W), 0) - 0.017, L.sc), b = put(0, y1, backZ(backAt(y1, W), 0) - 0.017, L.sc)
  TRAY[cls] = { y: y0, z: a[2], stow: Math.atan2(b[2] - a[2], y1 - y0), open: -Math.PI / 2 }
}

export function seatGeo(cls, lod = false) {
  const L = SEATLOOK[cls], g = new Geo(), w = L.w, sc = L.sc, W = w / 2 - 0.012
  if (lod) {
    bx(g, w - 0.03, 0.15, 0.48, 0, 0.37, 0.25, L.fab, L.fr); bx(g, w - 0.03, 0.82, 0.11, 0, 0.80, -0.14, L.fab, L.fr, 0, { rx: -0.35 })
    bx(g, w - 0.20, 0.24, 0.02, 0, 1.10, -0.185, L.cover, 0.9, 0, { rx: -0.35 }); bx(g, w - 0.12, 0.66, 0.02, 0, 0.78, -0.21, L.shell, 0.6, 0, { rx: -0.35 })
    bx(g, 0.10, 0.28, 0.30, 0, 0.14, 0.22, 0x2a2c2f, 0.6)
    return g
  }
  g.extrude(CUSH.map(q => [q[0] * sc, q[1]]), w - 0.05, L.fab, L.fr, 0, ZY((w - 0.05) / 2), { bevel: 0.014 })
  // ---- backrest: rings lofted from the cushion to the arched top ----
  const nr = ROWS.length, nj = 2 * (XI.length - 1), P = [], Cn = []
  const ringXi = j => j < XI.length ? XI[j] : XI[nj - j], isFront = j => j < XI.length
  for (let i = 0; i < nr; i++) {
    const y = ROWS[i][0], b = backAt(y, W), row = []
    for (let j = 0; j < nj; j++) { const xi = ringXi(j); row.push(put(xi * b.a, y, isFront(j) ? frontZ(b, xi) : backZ(b, xi), sc)) }
    P.push(row); Cn.push(put(0, y, b.zc, sc))
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const N = P.map((row, i) => row.map((p, j) => {
    let n = cross(sub(P[Math.min(nr - 1, i + 1)][j], P[Math.max(0, i - 1)][j]), sub(row[(j + 1) % nj], row[(j + nj - 1) % nj]))
    const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l]
    if (dot(n, sub(p, Cn[i])) < 0) n = [-n[0], -n[1], -n[2]]
    if (i === nr - 1) { n = [n[0] * 0.6, n[1] * 0.6 + 0.8, n[2] * 0.6]; const m = Math.hypot(...n); n = [n[0] / m, n[1] / m, n[2] / m] }
    return n
  }))
  const quad = (a, b, c, d, na, nb, nc, nd, col, rough) => {
    const gn = cross(sub(b, a), sub(c, a)), mean = [na[0] + nc[0], na[1] + nc[1], na[2] + nc[2]]
    if (dot(gn, mean) >= 0) g.quadN(a, b, c, d, na, nb, nc, nd, col, rough, 0); else g.quadN(a, d, c, b, na, nd, nc, nb, col, rough, 0)
  }
  // the headrest cloth: the middle of the front from shoulder height, over the top and a hand's breadth down the back
  const cloth = (i, j) => { const mid = (j >= 3 && j <= 4) || (j >= 11 && j <= 12); return mid && (j < 8 ? i >= 5 : i >= 8) }
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nj; j++) {
    const k = (j + 1) % nj, c = cloth(i, j)
    quad(P[i][j], P[i][k], P[i + 1][k], P[i + 1][j], N[i][j], N[i][k], N[i + 1][k], N[i + 1][j], c ? L.cover : L.fab, c ? 0.9 : L.fr)
  }
  { // the top
    const T = P[nr - 1], Nt = N[nr - 1], bk = k => k === 0 ? 0 : k === XI.length - 1 ? k : nj - k
    for (let k = 0; k < XI.length - 1; k++) { const c = k >= 3 && k <= 4; quad(T[k], T[k + 1], T[bk(k + 1)], T[bk(k)], Nt[k], Nt[k + 1], Nt[bk(k + 1)], Nt[bk(k)], c ? L.cover : L.fab, c ? 0.9 : L.fr) }
  }
  // ---- the hard shell on the back (narrower towards the top), the net pocket under the table, the table catch ----
  const panel = (ys, hw, off, col, rough, xis = [-1, -0.86, 0, 0.86, 1], edge = true) => {
    const grid = ys.map((y, r) => { const b = backAt(y, W), h = hw(y), ey = edge && (r === 0 || r === ys.length - 1) ? 0.1 : 1
      return xis.map((x, c) => { const ex = edge && (c === 0 || c === xis.length - 1) ? 0.1 : 1; return put(x * h, y, backZ(b, x * h / b.a) - off * Math.min(ex, ey), sc) }) })
    gridSurface(g, grid, [0, 0, -1], col, rough, 0)
  }
  const k = w / 0.445
  panel([0.43, 0.455, 0.62, 0.80, 0.96, 1.085, 1.11], y => k * (0.178 - 0.07 * ss(0.5, 1.1, y)), 0.013, L.shell, 0.5)
  panel([0.455, 0.47, 0.60, 0.635], () => k * 0.15, 0.021, 0x1b1c1e, 0.95)
  { const b = backAt(1.0, W), c = put(0, 1.0, backZ(b, 0) - 0.016, sc); g.cyl(0.022, 0.008, 'z', c[0], c[1], c[2], 0x44484c, 0.4, 0, 8) }
  // armrests, their posts, the pedestal with its beam and the foot bar
  const aw = cls === 1 ? 0.062 : 0.042
  for (const s of [1, -1]) {
    const ax = s * (w / 2 - aw / 2 + 0.004)
    bx(g, aw, 0.05, 0.33, ax, 0.645, 0.20, L.arm, 0.55); g.cyl(0.025, aw, 'x', ax, 0.645, 0.365, L.arm, 0.55, 0, 8)
    bx(g, aw * 0.6, 0.22, 0.07, s * (w / 2 - aw / 2 + 0.004), 0.52, 0.06, cls === 1 ? L.shell : L.arm, 0.6)
  }
  bx(g, w - 0.04, 0.05, 0.36, 0, 0.275, 0.22, 0x3a3d40, 0.5)
  bx(g, 0.07, 0.25, 0.26, 0, 0.125, 0.22, 0x8f9498, 0.45)
  bx(g, 0.30, 0.02, 0.34, 0, 0.012, 0.22, 0x8f9498, 0.45)
  return g
}

/** the fold-down table on a seat back: hinge along X through the origin, stowed = standing up along +Y */
export function trayGeo(cls) {
  const L = SEATLOOK[cls], g = new Geo(), w = cls === 1 ? 0.40 : 0.345
  bx(g, w, 0.265, 0.016, 0, 0.14, -0.008, L.tray, 0.5)
  bx(g, w - 0.05, 0.19, 0.003, 0, 0.14, 0.0015, 0x8d9296, 0.6)
  g.cyl(0.035, 0.004, 'z', w / 2 - 0.07, 0.20, 0.002, 0x70757a, 0.5, 0, 10)
  bx(g, 0.05, 0.016, 0.012, 0, 0.262, -0.02, 0x4b4f53, 0.5)
  return g
}
export const seatMatrix = (s, F) => mat4(s.x, F, s.z, 0, s.f > 0 ? 0 : Math.PI, 0)
const _h = new THREE.Matrix4()
/** matrix of a tray: seat matrix M, opened by t (0 stowed .. 1 flat) */
export function trayMatrix(out, M, t, cls) {
  const T = TRAY[cls]
  _h.makeRotationX(T.stow + (T.open - T.stow) * t).setPosition(0, T.y, T.z)
  return out.multiplyMatrices(M, _h)
}
