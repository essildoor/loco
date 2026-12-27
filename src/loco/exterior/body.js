// Body shell: both cab ends as a lofted surface (plan contours stacked by height), the prismatic machine-room
// section between them, the roof with its equipment well, glazing, grilles. Hollow, with a dark inner skin.
// Locomotive frame: +Z = cab 1, +X = left side, y = 0 at rail top.
import * as THREE from 'three'
import { Geo, lerp, pl, mat4 } from './geo.js'
import { C } from './materials.js'

export const B = {
  W: 1.505, YB: 1.10, YS: 3.45, YT: 3.86, SH: 0.41, SW: 0.405, XS: 1.10,   // side wall, shoulder, roof top
  XW: 1.05, WELL_Y: 3.55, WELL_Z: 5.8, TRAY_Y: 3.66, TRAY_Z: 7.30,        // roof well, pantograph trays
  CAB_Z: 6.90, T: 0.04,                                                   // cab / machine room joint, wall thickness
  WS_Y0: 2.27, WS_Y1: 3.36, WIN_Y0: 2.35, WIN_Y1: 3.20, WIN_Z0: 7.75, WIN_Z1: 8.55,
  DOOR_Z0: 6.98, DOOR_Z1: 7.62, DOOR_Y0: 1.50, DOOR_Y1: 3.40, SILL_Y: 1.42, MASK_Y: 2.20, BEAM_Y: 1.38,
  GRILLE_Y0: 2.88, GRILLE_Y1: 3.36, GRILLE_ZC: [0.8, 2.4, 4.0, 5.6], GRILLE_HALF: 0.625,
}
const { W, T } = B

// ---- nose centre-line profile (y -> z of the front face), table from CLAUDE.md, corners softened ----------------
function roundPoly(pts, tl, n = 4) {
  const out = [pts[0]]
  for (let k = 1; k < pts.length - 1; k++) {
    const p0 = pts[k - 1], p1 = pts[k], p2 = pts[k + 1]
    const l0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const t0 = Math.min(tl, l0 * 0.45), t1 = Math.min(tl, l1 * 0.45)
    const a = [p1[0] + (p0[0] - p1[0]) * t0 / l0, p1[1] + (p0[1] - p1[1]) * t0 / l0], b = [p1[0] + (p2[0] - p1[0]) * t1 / l1, p1[1] + (p2[1] - p1[1]) * t1 / l1]
    for (let s = 0; s <= n; s++) {
      const t = s / n, u = 1 - t
      out.push([u * u * a[0] + 2 * u * t * p1[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p1[1] + t * t * b[1]])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}
// (y, z): (1.05, 9.18) is the underframe bottom; the skin starts at y = 1.10
const PROF = roundPoly([[1.10, 9.20], [1.35, 9.30], [1.95, 9.30], [2.20, 9.22], [3.42, 8.55], [3.45, 8.5335]], 0.05)
const zfAt = y => pl(y, PROF)

const FEAT_Y = [1.10, 1.14, 1.36, 1.38, 1.42, 1.50, 1.95, 2.20, 2.27, 2.35, 2.88, 3.20, 3.36, 3.40, 3.45]
const NSH = 10          // shoulder steps
function buildRows() {
  let ys = FEAT_Y.map(y => ({ y, f: 1 }))
  for (const p of PROF) if (!ys.some(q => Math.abs(q.y - p[0]) < 0.014)) ys.push({ y: p[0], f: 0 })
  ys.sort((a, b) => a.y - b.y)
  const out = []
  for (let k = 0; k < ys.length; k++) {
    out.push(ys[k].y)
    if (k < ys.length - 1) { const gap = ys[k + 1].y - ys[k].y, n = Math.ceil(gap / 0.17); for (let s = 1; s < n; s++) out.push(ys[k].y + gap * s / n) }
  }
  const rows = out.map(y => rowParams(y, 0))
  for (let k = 1; k <= NSH; k++) rows.push(rowParams(0, k / NSH * Math.PI / 2))
  return rows
}
/** parameters of the plan contour at a height (th = shoulder angle for the rows above the side wall) */
export function rowParams(y, th) {
  if (th > 0) {
    const c = 1 - Math.cos(th)
    return { y: B.YS + B.SH * Math.sin(th), th, w: W - B.SW * c, zf: 8.5335 - 0.585 * c, b: 0.97 - 0.25 * c, a: 0.42 - 0.18 * c, bow: 0.035 + 0.025 * c }
  }
  return {
    y, th: 0, w: W, zf: zfAt(y),
    b: pl(y, [[1.10, 1.22], [1.38, 1.22], [1.95, 1.18], [2.20, 1.12], [3.45, 0.97]]),      // half width of the front face
    a: pl(y, [[1.10, 0.34], [1.95, 0.36], [2.20, 0.44], [3.45, 0.42]]),                    // depth of the corner facet
    bow: pl(y, [[1.10, 0.06], [1.95, 0.06], [2.20, 0.035], [3.45, 0.035]]),                // bow of the front face
  }
}
const SIDE_Z = [6.90, 6.98, 7.05, 7.30, 7.55, 7.62, 7.75, 8.55]
const T1 = 0.10, T2 = 0.08, XW_IN = 0.12
export const NC = 24
export const J = { door0: 1, pocket0: 2, tray: 3, pocket1: 4, door1: 5, win0: 6, win1: 7, facet: 8, front: 17, glass: 18 }
/** plan contour of the left half at a row: NC points [x, z] from the cab joint round the corner to the centre line */
export function contour(rp) {
  const { w, zf, b, a, bow } = rp
  const zfb = zf - bow, zc = zfb - a, zEnd = zc - T1
  let dx = b - w, dz = zfb - zc; const L = Math.hypot(dx, dz); dx /= L; dz /= L
  const pts = [], n = SIDE_Z.length
  for (let k = 0; k < n; k++) pts.push([w, Math.min(SIDE_Z[k], zEnd - (n - k) * 0.03)])
  pts.push([w, zEnd])
  const bez = (p0, p1, p2, t) => { const u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]] }
  const p0 = [w, zEnd], p1 = [w, zc], p2 = [w + dx * T1, zc + dz * T1]
  for (let s = 1; s <= 4; s++) pts.push(bez(p0, p1, p2, s / 4))
  const q0 = [b - dx * T2, zfb - dz * T2], q1 = [b, zfb], xq = b - T2, q2 = [xq, zf - bow * (xq / b) ** 2]
  pts.push(q0)
  for (let s = 1; s <= 4; s++) pts.push(bez(q0, q1, q2, s / 4))
  const xw = b - XW_IN
  for (const f of [1, 0.8, 0.6, 0.4, 0.2, 0]) { const x = xw * f; pts.push([x, zf - bow * (x / b) ** 2]) }
  return pts
}
/** front edge (z) of the cab side window at height y: raked parallel to the windscreen pillar */
export function winFrontAt(y) { const rp = rowParams(y, 0); return Math.min(8.55, rp.zf - rp.bow - rp.a - T1 - 0.03) }
/** half width of the windscreen opening at height y */
export function glassHalfAt(y) { return rowParams(y, 0).b - XW_IN }
/** point on the front face of cab 1 at (x, y), for things mounted on the nose */
export function frontAt(x, y) { const rp = rowParams(y, 0); return rp.zf - rp.bow * (x / rp.b) ** 2 }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const neg = a => [-a[0], -a[1], -a[2]]

/**
 * emit a lofted grid: P[i][j] points, N[i][j] outward normals; kind(i,j): 0 skin, 1 through opening, 2 recess
 * (outer skin open, inner skin kept and black), 3 cut away. Winding assumes cross(dRow, dCol) = outward.
 */
function emitLoft(P, N, kind, color, paint, inner) {
  const nR = P.length, nC = P[0].length
  const Q = P.map((row, i) => row.map((p, j) => [p[0] - N[i][j][0] * T, p[1] - N[i][j][1] * T, p[2] - N[i][j][2] * T]))
  const K = []
  for (let i = 0; i < nR - 1; i++) { K.push([]); for (let j = 0; j < nC - 1; j++) K[i].push(kind(i, j)) }
  for (let i = 0; i < nR - 1; i++) for (let j = 0; j < nC - 1; j++) {
    const k = K[i][j]
    if (k === 0) paint.quadN(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1], color(i, j), 1, 0)
    if (k === 0 || k === 2)
      inner.quadN(Q[i][j], Q[i][j + 1], Q[i + 1][j + 1], Q[i + 1][j], neg(N[i][j]), neg(N[i][j + 1]), neg(N[i + 1][j + 1]), neg(N[i + 1][j]), k === 2 ? C.black : C.inner, 0.9, 0)
    if (k !== 0) {
      const cen = [0, 1, 2].map(d => (P[i][j][d] + P[i + 1][j + 1][d]) / 2)
      const edges = [[i, j, i, j + 1, i - 1, j], [i + 1, j, i + 1, j + 1, i + 1, j], [i, j, i + 1, j, i, j - 1], [i, j + 1, i + 1, j + 1, i, j + 1]]
      for (const [i0, j0, i1, j1, ni, nj] of edges) {
        if (ni < 0 || nj < 0 || ni >= nR - 1 || nj >= nC - 1 || K[ni][nj] !== 0) continue
        const mid = [0, 1, 2].map(d => (P[i0][j0][d] + P[i1][j1][d]) / 2)
        inner.quadTo(P[i0][j0], P[i1][j1], Q[i1][j1], Q[i0][j0], sub(cen, mid), k === 3 ? C.sill : C.black, 0.7, 0)
      }
    }
  }
}

function gridNormals(P, centreSym) {
  const nR = P.length, nC = P[0].length, N = []
  for (let i = 0; i < nR; i++) {
    N.push([])
    for (let j = 0; j < nC; j++) {
      const dRow = sub(P[Math.min(nR - 1, i + 1)][j], P[Math.max(0, i - 1)][j])
      let dCol
      if (j === nC - 1 && centreSym) dCol = [-2 * P[i][j - 1][0], 0, 0]
      else dCol = sub(P[i][Math.min(nC - 1, j + 1)], P[i][Math.max(0, j - 1)])
      N[i].push(norm(cross(dRow, dCol)))
    }
  }
  return N
}

/**
 * a glazed opening. ev(u, v) -> point on the outer surface, n: outward normal (constant or fn(u,v)).
 * Adds the glass grid, and a black frit border whose inner edge has rounded corners (both faces).
 * b: border width, r: inner corner radius (metres), wu / wv: approximate size of the pane in metres
 */
function pane(glass, trim, ev, nrm, { nu = 6, nv = 6, wu, wv, b = 0.055, r = 0.09, mullions = [] }) {
  const nf = typeof nrm === 'function' ? nrm : () => nrm
  const off = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d]
  const o = ev(0, 0), gx = sub(ev(1, 0), o), gy = sub(ev(0, 1), o), gn = cross(gx, gy), n0 = nf(0.5, 0.5)
  const ccw = gn[0] * n0[0] + gn[1] * n0[1] + gn[2] * n0[2] > 0
  // glass
  for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
    const u0 = i / nu, u1 = (i + 1) / nu, v0 = k / nv, v1 = (k + 1) / nv
    const pa = off(ev(u0, v0), nf(u0, v0), -0.004), pb = off(ev(u1, v0), nf(u1, v0), -0.004), pc = off(ev(u1, v1), nf(u1, v1), -0.004), pd = off(ev(u0, v1), nf(u0, v1), -0.004)
    if (ccw) glass.quadN(pa, pb, pc, pd, nf(u0, v0), nf(u1, v0), nf(u1, v1), nf(u0, v1), C.black, 0.05, 0)
    else glass.quadN(pa, pd, pc, pb, nf(u0, v0), nf(u0, v1), nf(u1, v1), nf(u1, v0), C.black, 0.05, 0)
  }
  // frit ring: pairs (inner point on the rounded rectangle, outer point on the opening edge)
  const bu = b / wu, bv = b / wv, ru = r / wu, rv = r / wv, pairs = [], NA = 6
  const corners = [[1, 0, -90], [1, 1, 0], [0, 1, 90], [0, 0, 180]]
  for (const [cu, cv, a0] of corners) {
    const ccu = cu ? 1 - bu - ru : bu + ru, ccv = cv ? 1 - bv - rv : bv + rv
    for (let s = 0; s <= NA; s++) {
      const a = (a0 + 90 * s / NA) * Math.PI / 180, iu = ccu + ru * Math.cos(a), iv = ccv + rv * Math.sin(a)
      if (s === 0) pairs.push([iu, iv, a0 === -90 || a0 === 90 ? iu : cu, a0 === -90 || a0 === 90 ? cv : iv])
      pairs.push([iu, iv, cu, cv])
      if (s === NA) pairs.push([iu, iv, a0 === -90 || a0 === 90 ? cu : iu, a0 === -90 || a0 === 90 ? iv : cv])
    }
  }
  const strip = (list, closed) => {
    const n = list.length
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const A = list[k], Bq = list[(k + 1) % n]
      for (const face of [1, -1]) {
        const d = face > 0 ? 0.0015 : -0.0065
        const nA = nf(A[0], A[1]), nB = nf(Bq[0], Bq[1]), mA = face > 0 ? nA : neg(nA), mB = face > 0 ? nB : neg(nB)
        const i0 = off(ev(A[0], A[1]), nA, d), o0 = off(ev(A[2], A[3]), nf(A[2], A[3]), d), i1 = off(ev(Bq[0], Bq[1]), nB, d), o1 = off(ev(Bq[2], Bq[3]), nf(Bq[2], Bq[3]), d)
        // going round counter-clockwise in (u,v) with the outer edge on the right: (i0, o0, o1, i1) is ccw in uv
        if (ccw === (face > 0)) trim.quadN(i0, o0, o1, i1, mA, mA, mB, mB, C.black, 0.22, 0)
        else trim.quadN(i0, i1, o1, o0, mA, mB, mB, mA, C.black, 0.22, 0)
      }
    }
  }
  strip(pairs, true)
  for (const mu of mullions) strip([[mu - 0.022 / wu, bv * 0.5, mu + 0.022 / wu, bv * 0.5], [mu - 0.022 / wu, 1 - bv * 0.5, mu + 0.022 / wu, 1 - bv * 0.5]], false)
}

/** louvred ventilation grille in a recess of the side wall. s: side (+1 left), z0..z1 */
function grille(trim, s, z0, z1) {
  const y0 = B.GRILLE_Y0, y1 = B.GRILLE_Y1, pitch = 0.0365, n = Math.floor((y1 - y0 - 0.008) / pitch)
  const xo = s * (W - 0.004), xi = s * (W - 0.034)
  for (let k = 0; k < n; k++) {
    const ya = y0 + 0.006 + k * pitch
    trim.quadTo([xo, ya, z0], [xo, ya, z1], [xi, ya + 0.031, z1], [xi, ya + 0.031, z0], [s, 0.4, 0], 0x6c7074, 0.42, 0.75)
    trim.quadTo([xo, ya, z0], [xo, ya, z1], [xo, ya - 0.006, z1], [xo, ya - 0.006, z0], [s, 0, 0], 0x7a7e82, 0.4, 0.75)
  }
  for (const f of [1 / 3, 2 / 3]) trim.box(0.012, y1 - y0, 0.016, s * (W - 0.005), (y0 + y1) / 2, lerp(z0, z1, f), 0x5a5e62, 0.45, 0.7, { r: 0.002 })
  // frame
  const fx = s * (W + 0.001), fc = 0x4b4f53
  trim.box(0.008, 0.022, z1 - z0 + 0.044, fx, y0 - 0.011, (z0 + z1) / 2, fc, 0.45, 0.6, { r: 0.002 })
  trim.box(0.008, 0.022, z1 - z0 + 0.044, fx, y1 + 0.011, (z0 + z1) / 2, fc, 0.45, 0.6, { r: 0.002 })
  trim.box(0.008, y1 - y0, 0.022, fx, (y0 + y1) / 2, z0 - 0.011, fc, 0.45, 0.6, { r: 0.002 })
  trim.box(0.008, y1 - y0, 0.022, fx, (y0 + y1) / 2, z1 + 0.011, fc, 0.45, 0.6, { r: 0.002 })
}

export function buildBody() {
  const paint = new Geo(), inner = new Geo(), glass = new Geo(), trim = new Geo()
  const rows = buildRows(), nR = rows.length
  const rowIdx = y => rows.findIndex(r => r.th === 0 && Math.abs(r.y - y) < 1e-6)
  const ymid = i => (rows[i].y + rows[i + 1].y) / 2
  const isRoof = i => rows[i + 1].th > 0.95                      // upper part of the shoulder is roof-coloured
  const up = [0, 1, 0]

  // ---- cab ends ------------------------------------------------------------------------------------------------
  const P = rows.map(r => contour(r).map(([x, z]) => [x, r.y, z]))
  const N = gridNormals(P, true)
  const kind = (i, j) => {
    if (rows[i + 1].th > 0) return 0
    const y = ymid(i)
    if (j >= J.door0 && j < J.door1 && y > B.DOOR_Y0 && y < B.DOOR_Y1) return 1
    if (j === J.win0 && y > B.WIN_Y0 && y < B.WIN_Y1) return 1
    if (j >= J.glass && y > B.WS_Y0 && y < B.WS_Y1) return 1
    if (j >= J.pocket0 && j < J.pocket1 && y > 1.14 && y < 1.36) return 2
    if (j >= J.front && y < B.BEAM_Y) return 3
    return 0
  }
  const color = (i, j) => {
    if (isRoof(i)) return C.roof
    const y = ymid(i)
    if (j >= J.facet && y < B.MASK_Y) return C.graphite
    if (y < B.SILL_Y) return C.sill
    return C.red
  }
  const top = P[nR - 1]
  for (const end of [0, Math.PI]) {
    const R = mat4(0, 0, 0, 0, end, 0)
    for (const g of [paint, inner, glass, trim]) g.push(R)
    for (const mir of [1, -1]) {
      const M = mat4(0, 0, 0, 0, 0, 0, mir, 1, 1)
      paint.push(M); inner.push(M); glass.push(M); trim.push(M)
      emitLoft(P, N, kind, color, paint, inner)
      // step pocket under the door
      const px = W - 0.17
      inner.quadTo([px, 1.14, 7.05], [px, 1.14, 7.55], [px, 1.36, 7.55], [px, 1.36, 7.05], [1, 0, 0], C.sill, 0.8, 0)
      inner.quadTo([px, 1.14, 7.05], [W, 1.14, 7.05], [W, 1.14, 7.55], [px, 1.14, 7.55], up, 0x55585b, 0.7, 0.4)
      inner.quadTo([px, 1.36, 7.05], [W, 1.36, 7.05], [W, 1.36, 7.55], [px, 1.36, 7.55], [0, -1, 0], C.sill, 0.8, 0)
      inner.quadTo([px, 1.14, 7.05], [W, 1.14, 7.05], [W, 1.36, 7.05], [px, 1.36, 7.05], [0, 0, 1], C.sill, 0.8, 0)
      inner.quadTo([px, 1.14, 7.55], [W, 1.14, 7.55], [W, 1.36, 7.55], [px, 1.36, 7.55], [0, 0, -1], C.sill, 0.8, 0)
      // side window: fixed pane with a central mullion (sliding half), raked front edge
      pane(glass, trim, (u, v) => { const y = lerp(B.WIN_Y0, B.WIN_Y1, v); return [W, y, lerp(B.WIN_Z0, winFrontAt(y), u)] }, [1, 0, 0],
        { nu: 2, nv: 2, wu: 0.6, wv: 0.85, b: 0.045, r: 0.07, mullions: [0.5] })
      // roof skirt top beside the pantograph tray
      paint.quadTo([B.XW, B.YT, B.CAB_Z], [B.XS, B.YT, B.CAB_Z], [B.XS, B.YT, B.TRAY_Z], [B.XW, B.YT, B.TRAY_Z], up, C.roof, 1, 0)
      paint.quadTo([B.XW, B.TRAY_Y, B.CAB_Z], [B.XW, B.YT, B.CAB_Z], [B.XW, B.YT, B.TRAY_Z], [B.XW, B.TRAY_Y, B.TRAY_Z], [-1, 0, 0], C.roof, 1, 0)
      paint.pop(); inner.pop(); glass.pop(); trim.pop()
    }
    // cab roof cap ahead of the tray, tray floor and its front riser
    for (let j = J.tray; j < NC - 1; j++) {
      const a = top[j], b = top[j + 1]
      paint.quadTo([a[0], B.YT, a[2]], [b[0], B.YT, b[2]], [-b[0], B.YT, b[2]], [-a[0], B.YT, a[2]], up, C.roof, 1, 0)
    }
    paint.quadTo([-B.XW, B.TRAY_Y, B.CAB_Z], [B.XW, B.TRAY_Y, B.CAB_Z], [B.XW, B.TRAY_Y, B.TRAY_Z], [-B.XW, B.TRAY_Y, B.TRAY_Z], up, C.well, 1.9, 0)
    paint.quadTo([-B.XW, B.TRAY_Y, B.TRAY_Z], [B.XW, B.TRAY_Y, B.TRAY_Z], [B.XW, B.YT, B.TRAY_Z], [-B.XW, B.YT, B.TRAY_Z], [0, 0, -1], C.roof, 1, 0)
    inner.quadTo([-1.02, B.YT - T, B.TRAY_Z], [1.02, B.YT - T, B.TRAY_Z], [0.8, B.YT - T, 7.86], [-0.8, B.YT - T, 7.86], [0, -1, 0], C.inner, 0.9, 0)
    inner.quadTo([-B.XW, B.TRAY_Y - T, B.CAB_Z], [B.XW, B.TRAY_Y - T, B.CAB_Z], [B.XW, B.TRAY_Y - T, B.TRAY_Z], [-B.XW, B.TRAY_Y - T, B.TRAY_Z], [0, -1, 0], C.inner, 0.9, 0)
    // windscreen: one large pane, slightly bowed, trapezoidal
    const rake = Math.atan2(0.67, 1.22)
    pane(glass, trim, (u, v) => { const y = lerp(B.WS_Y0, B.WS_Y1, v), x = (2 * u - 1) * glassHalfAt(y); return [x, y, frontAt(x, y)] },
      (u, v) => { const y = lerp(B.WS_Y0, B.WS_Y1, v), rp = rowParams(y, 0), x = (2 * u - 1) * (rp.b - XW_IN); return norm([2 * rp.bow * x / (rp.b * rp.b), Math.sin(rake), Math.cos(rake)]) },
      { nu: 10, nv: 6, wu: 1.9, wv: 1.25, b: 0.07, r: 0.12 })
    for (const g of [paint, inner, glass, trim]) g.pop()
  }

  // ---- machine room section ------------------------------------------------------------------------------------
  const zs = new Set([-B.CAB_Z, B.CAB_Z])
  const grilles = []
  for (const zc of B.GRILLE_ZC) for (const sg of [1, -1]) { const z0 = sg * zc - B.GRILLE_HALF, z1 = sg * zc + B.GRILLE_HALF; zs.add(z0); zs.add(z1); grilles.push([z0, z1]) }
  const zc = [...zs].sort((a, b) => a - b)
  const Pm = rows.map(r => zc.map(z => [r.w, r.y, z]))
  const Nm = rows.map(r => { const n = r.th > 0 ? norm([B.SH * Math.cos(r.th), B.SW * Math.sin(r.th), 0]) : [1, 0, 0]; return zc.map(() => n) })
  const inGrille = k => grilles.some(g => zc[k] >= g[0] - 1e-6 && zc[k + 1] <= g[1] + 1e-6)
  const kindM = (i, k) => (rows[i + 1].th === 0 && ymid(i) > B.GRILLE_Y0 && ymid(i) < B.GRILLE_Y1 && inGrille(k)) ? 2 : 0
  const colorM = i => isRoof(i) ? C.roof : ymid(i) < B.SILL_Y ? C.sill : C.red
  for (const mir of [1, -1]) {
    const M = mat4(0, 0, 0, 0, 0, 0, mir, 1, 1)
    paint.push(M); inner.push(M)
    emitLoft(Pm, Nm, kindM, colorM, paint, inner)
    // skirt top and inner skirt wall along the well and the trays
    paint.quadTo([B.XW, B.YT, -B.CAB_Z], [B.XS, B.YT, -B.CAB_Z], [B.XS, B.YT, B.CAB_Z], [B.XW, B.YT, B.CAB_Z], up, C.roof, 1, 0)
    paint.quadTo([B.XW, B.WELL_Y, -B.WELL_Z], [B.XW, B.YT, -B.WELL_Z], [B.XW, B.YT, B.WELL_Z], [B.XW, B.WELL_Y, B.WELL_Z], [-1, 0, 0], C.roof, 1, 0)
    for (const e of [1, -1]) paint.quadTo([B.XW, B.TRAY_Y, e * B.WELL_Z], [B.XW, B.YT, e * B.WELL_Z], [B.XW, B.YT, e * B.CAB_Z], [B.XW, B.TRAY_Y, e * B.CAB_Z], [-1, 0, 0], C.roof, 1, 0)
    paint.pop(); inner.pop()
  }
  for (const s of [1, -1]) for (const g of grilles) grille(trim, s, g[0], g[1])
  // well floor, tray floors over the machine room ends, risers
  paint.quadTo([-B.XW, B.WELL_Y, -B.WELL_Z], [B.XW, B.WELL_Y, -B.WELL_Z], [B.XW, B.WELL_Y, B.WELL_Z], [-B.XW, B.WELL_Y, B.WELL_Z], up, C.well, 1.9, 0)
  inner.quadTo([-B.XW, B.WELL_Y - T, -B.WELL_Z], [B.XW, B.WELL_Y - T, -B.WELL_Z], [B.XW, B.WELL_Y - T, B.WELL_Z], [-B.XW, B.WELL_Y - T, B.WELL_Z], [0, -1, 0], C.inner, 0.9, 0)
  for (const e of [1, -1]) {
    paint.quadTo([-B.XW, B.TRAY_Y, e * B.WELL_Z], [B.XW, B.TRAY_Y, e * B.WELL_Z], [B.XW, B.TRAY_Y, e * B.CAB_Z], [-B.XW, B.TRAY_Y, e * B.CAB_Z], up, C.well, 1.9, 0)
    paint.quadTo([-B.XW, B.WELL_Y, e * B.WELL_Z], [B.XW, B.WELL_Y, e * B.WELL_Z], [B.XW, B.TRAY_Y, e * B.WELL_Z], [-B.XW, B.TRAY_Y, e * B.WELL_Z], [0, 0, -e], C.roof, 1, 0)
    inner.quadTo([-B.XW, B.TRAY_Y - T, e * B.WELL_Z], [B.XW, B.TRAY_Y - T, e * B.WELL_Z], [B.XW, B.TRAY_Y - T, e * B.CAB_Z], [-B.XW, B.TRAY_Y - T, e * B.CAB_Z], [0, -1, 0], C.inner, 0.9, 0)
  }
  // panel joints: cab / machine room, roof sections (thin dark lines just proud of the skin)
  const seam = (z, fromY, hw = 0.004) => {
    for (const s of [1, -1]) for (let i = 0; i < nR - 1; i++) {
      if (rows[i].y < fromY - 1e-6) continue
      const a = rows[i], b = rows[i + 1], na = Nm[i][0], nb = Nm[i + 1][0], e = 0.0012
      const pa = [s * (a.w + na[0] * e), a.y + na[1] * e], pb = [s * (b.w + nb[0] * e), b.y + nb[1] * e]
      trim.quadTo([pa[0], pa[1], z - hw], [pa[0], pa[1], z + hw], [pb[0], pb[1], z + hw], [pb[0], pb[1], z - hw], [s * na[0], na[1], 0], C.black, 0.8, 0)
    }
  }
  seam(B.CAB_Z, B.YB); seam(-B.CAB_Z, B.YB)
  // joint between the frame sill and the side wall
  for (const s of [1, -1]) trim.quadTo([s * (W + 0.0012), B.SILL_Y - 0.004, -B.CAB_Z], [s * (W + 0.0012), B.SILL_Y - 0.004, B.CAB_Z], [s * (W + 0.0012), B.SILL_Y + 0.004, B.CAB_Z], [s * (W + 0.0012), B.SILL_Y + 0.004, -B.CAB_Z], [s, 0, 0], C.black, 0.8, 0)
  for (const z of [-4.8, -1.6, 1.6, 4.8]) seam(z, B.YS, 0.003)

  return { paint, inner, glass, trim, rows }
}

/**
 * one cab side door, in its own frame: hinge line at the origin (x = outer skin, z = 0), the leaf extends +z.
 * side: +1 = left side of the loco (outer face looks +x). Returns { paint, detail, glass } Geos.
 */
export function buildDoor(side) {
  const paint = new Geo(), detail = new Geo(), glass = new Geo()
  const M = mat4(0, 0, 0, 0, 0, 0, side, 1, 1)
  const gap = 0.006, z0 = gap, z1 = B.DOOR_Z1 - B.DOOR_Z0 - gap, y0 = B.DOOR_Y0 + gap, y1 = B.DOOR_Y1 - gap, th = 0.045
  const wz0 = 0.10, wz1 = z1 - 0.09, wy0 = B.WIN_Y0, wy1 = B.WIN_Y1
  const grey = 0xb9bcbd
  for (const g of [paint, detail, glass]) g.push(M)
  // outer and inner leaf: frame of four quads round the window
  const leaf = (x, want, G, col, rough) => {
    G.quadTo([x, y0, z0], [x, y0, z1], [x, wy0, z1], [x, wy0, z0], want, col, rough, 0)
    G.quadTo([x, wy1, z0], [x, wy1, z1], [x, y1, z1], [x, y1, z0], want, col, rough, 0)
    G.quadTo([x, wy0, z0], [x, wy0, wz0], [x, wy1, wz0], [x, wy1, z0], want, col, rough, 0)
    G.quadTo([x, wy0, wz1], [x, wy0, z1], [x, wy1, z1], [x, wy1, wz1], want, col, rough, 0)
  }
  leaf(0, [1, 0, 0], paint, C.red, 1)
  leaf(-th, [-1, 0, 0], detail, grey, 0.6)
  // edges of the leaf and the window reveal
  const rim = (za, zb, ya, yb, out) => {
    const q = (a, b, w) => detail.quadTo([0, a[0], a[1]], [0, b[0], b[1]], [-th, b[0], b[1]], [-th, a[0], a[1]], w, C.black, 0.6, 0)
    q([ya, za], [ya, zb], [0, -out, 0]); q([yb, za], [yb, zb], [0, out, 0]); q([ya, za], [yb, za], [0, 0, -out]); q([ya, zb], [yb, zb], [0, 0, out])
  }
  rim(z0, z1, y0, y1, 1); rim(wz0, wz1, wy0, wy1, -1)
  pane(glass, detail, (u, v) => [-0.004, lerp(wy0, wy1, v), lerp(wz0, wz1, u)], [1, 0, 0], { nu: 1, nv: 1, wu: wz1 - wz0, wv: wy1 - wy0, b: 0.04, r: 0.06 })
  // kick strip and inner grab bar
  detail.box(0.004, 0.22, z1 - z0 - 0.06, -th - 0.002, y0 + 0.14, (z0 + z1) / 2, 0x8c8f92, 0.4, 0.8, { r: 0.001 })
  detail.tube([[-th - 0.05, 2.05, z1 - 0.07], [-th - 0.05, 2.95, z1 - 0.07]], 0.014, C.stainless, 0.3, 1, { straight: true, radial: 8 })
  for (const y of [2.07, 2.93]) detail.cylAB([-th, y, z1 - 0.07], [-th - 0.05, y, z1 - 0.07], 0.009, 0.009, C.stainless, 0.3, 1, 8)
  for (const g of [paint, detail, glass]) g.pop()
  // handles (separate meshes: they are the controls). Outside: low, reachable from the ground; inside: at hand height
  const handle = (inside) => {
    const h = new Geo(); h.push(M)
    const x = inside ? -th : 0, d = inside ? -1 : 1, y = inside ? 2.55 : 1.66, zc = z1 - 0.075
    h.box(0.012, 0.17, 0.062, x + d * 0.005, y, zc, C.stainless, 0.35, 1, { r: 0.004 })
    h.cylAB([x, y + 0.03, zc], [x + d * 0.05, y + 0.03, zc], 0.012, 0.012, C.stainless, 0.3, 1, 10)
    h.tube([[x + d * 0.05, y + 0.03, zc + 0.008], [x + d * 0.052, y + 0.03, zc - 0.07], [x + d * 0.045, y + 0.03, zc - 0.13]], 0.011, C.stainless, 0.28, 1, { radial: 8, seg: 10 })
    h.cyl(0.011, 0.012, 'x', x + d * 0.008, y - 0.05, zc, C.black, 0.4, 0.5, 10)
    h.pop()
    return h
  }
  return { paint, detail, glass, handleOut: handle(false), handleIn: handle(true) }
}
