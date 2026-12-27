// The builder behind every scenery part: a Batch collects triangles per material straight into growing typed arrays
// (no intermediate BufferGeometry per part), under a yaw + translation transform stack, and turns each bucket into
// one mesh at the end. Texture coordinates are in METRES (the materials set the repeat), colours are linear RGB
// multipliers of the texture (they may exceed 1).
import * as THREE from 'three'

const _c = new THREE.Color(), _cache = new Map()
/** Linear RGB triple of an sRGB hex colour, times k. */
export function rgb(hex, k = 1) {
  let a = _cache.get(hex)
  if (!a) { _c.set(hex); a = [_c.r, _c.g, _c.b]; _cache.set(hex, a) }
  return k === 1 ? a : [a[0] * k, a[1] * k, a[2] * k]
}
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k]
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const C = (c) => (typeof c === 'number' ? rgb(c) : c)

/** Small deterministic random generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0
  const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  r.range = (lo, hi) => lo + (hi - lo) * r()
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r())
  r.pick = (arr) => arr[Math.floor(r() * arr.length)]
  r.chance = (p) => r() < p
  return r
}

class Buf {
  constructor() {
    this.n = 0; this.ni = 0; this.cap = 2048; this.capI = 4096
    this.p = new Float32Array(this.cap * 3); this.nr = new Float32Array(this.cap * 3)
    this.uv = new Float32Array(this.cap * 2); this.c = new Float32Array(this.cap * 3); this.i = new Uint32Array(this.capI)
  }
  need(nv, ni) {
    if (this.n + nv > this.cap) {
      while (this.n + nv > this.cap) this.cap *= 2
      const g = (a, k) => { const b = new Float32Array(this.cap * k); b.set(a.subarray(0, this.n * k)); return b }
      this.p = g(this.p, 3); this.nr = g(this.nr, 3); this.uv = g(this.uv, 2); this.c = g(this.c, 3)
    }
    if (this.ni + ni > this.capI) { while (this.ni + ni > this.capI) this.capI *= 2; const b = new Uint32Array(this.capI); b.set(this.i.subarray(0, this.ni)); this.i = b }
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const V = { sub, add, cross, len, norm, dot, scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k] }

/** A buffer that keeps nothing: every reservation starts again at 0. For a dry run (layout.js: what stands where). */
class DryBuf extends Buf { need(nv, ni) { this.n = 0; this.ni = 0; super.need(nv, ni) } }
const DRY = new DryBuf()

export class Batch {
  /** ox, oz: world origin of the batch (its group sits there), so the vertex numbers stay small. dry: keep no geometry. */
  constructor(ox = 0, oz = 0, dry = false) {
    this.ox = ox; this.oz = oz; this.dry = dry
    this.bufs = new Map()
    this.cs = 1; this.sn = 0; this.tx = 0; this.ty = 0; this.tz = 0   // local -> batch: yaw (cs, sn) then translate
    this.stack = []
  }
  buf(key) { if (this.dry) return DRY; let b = this.bufs.get(key); if (!b) { b = new Buf(); this.bufs.set(key, b) } return b }

  /**
   * Run fn with a local frame at world (wx, y, wz) whose +X points along heading h (world dir (cos h, sin h)) and
   * whose +Z is to the right of it. Not nested: use `sub` for frames inside a frame.
   */
  at(wx, y, wz, h, fn) {
    const s = [this.cs, this.sn, this.tx, this.ty, this.tz]
    this.cs = Math.cos(h); this.sn = Math.sin(h); this.tx = wx - this.ox; this.ty = y; this.tz = wz - this.oz
    try { return fn() } finally { [this.cs, this.sn, this.tx, this.ty, this.tz] = s }
  }
  /** A frame inside the current one: translate (x, y, z) then yaw a (radians, +X towards +Z). */
  sub(x, y, z, a, fn) {
    const s = [this.cs, this.sn, this.tx, this.ty, this.tz]
    const tx = this.tx + this.cs * x - this.sn * z, tz = this.tz + this.sn * x + this.cs * z
    const c = Math.cos(a), n = Math.sin(a)
    const cs = this.cs * c - this.sn * n, sn = this.sn * c + this.cs * n
    this.cs = cs; this.sn = sn; this.tx = tx; this.ty += y; this.tz = tz
    try { return fn() } finally { [this.cs, this.sn, this.tx, this.ty, this.tz] = s }
  }
  /** Local point -> world [x, y, z]. */
  world(x, y, z) { return [this.ox + this.tx + this.cs * x - this.sn * z, this.ty + y, this.oz + this.tz + this.sn * x + this.cs * z] }
  /** Current heading of the frame (world). */
  get heading() { return Math.atan2(this.sn, this.cs) }

  /** One vertex (local coordinates, local normal). Returns its index. Call buf.need() first. */
  vert(b, x, y, z, nx, ny, nz, u, v, r, g, bl) {
    const k = b.n, k3 = k * 3, k2 = k * 2
    b.p[k3] = this.tx + this.cs * x - this.sn * z; b.p[k3 + 1] = this.ty + y; b.p[k3 + 2] = this.tz + this.sn * x + this.cs * z
    b.nr[k3] = this.cs * nx - this.sn * nz; b.nr[k3 + 1] = ny; b.nr[k3 + 2] = this.sn * nx + this.cs * nz
    b.uv[k2] = u; b.uv[k2 + 1] = v
    b.c[k3] = r; b.c[k3 + 1] = g; b.c[k3 + 2] = bl
    b.n++
    return k
  }

  /**
   * Quad a, b, c, d (counter-clockwise seen from the front). col: one colour or [ca, cb, cc, cd].
   * uv: [u0, v0, u1, v1] for a..c, or null = metres along a->b (u) and a->d (v), plus the offsets uo, vo.
   * swap: exchange u and v (turns the texture's grain by 90 degrees).
   */
  quad(key, a, b, c, d, col = 0xffffff, { uv = null, uo = 0, vo = 0, swap = false, n = null } = {}) {
    const B = this.buf(key); B.need(4, 6)
    const N = n || norm(cross(sub(b, a), sub(d, a)))
    let u0, v0, u1, v1
    if (uv) [u0, v0, u1, v1] = uv; else { u0 = uo; v0 = vo; u1 = uo + len(sub(b, a)); v1 = vo + len(sub(d, a)) }
    const cs = Array.isArray(col) && Array.isArray(col[0]) ? col : null, c1 = cs ? null : C(col)
    const P = [a, b, c, d], U = [u0, u1, u1, u0], W = [v0, v0, v1, v1]
    const i0 = B.n
    for (let k = 0; k < 4; k++) {
      const cc = cs ? C(cs[k]) : c1
      this.vert(B, P[k][0], P[k][1], P[k][2], N[0], N[1], N[2], swap ? W[k] : U[k], swap ? U[k] : W[k], cc[0], cc[1], cc[2])
    }
    const I = B.i, o = B.ni
    I[o] = i0; I[o + 1] = i0 + 1; I[o + 2] = i0 + 2; I[o + 3] = i0; I[o + 4] = i0 + 2; I[o + 5] = i0 + 3
    B.ni += 6
  }
  /** Both faces of a quad. */
  quad2(key, a, b, c, d, col, o) { this.quad(key, a, b, c, d, col, o); this.quad(key, b, a, d, c, col, o) }

  tri(key, a, b, c, col = 0xffffff, uvs = null) {
    const B = this.buf(key); B.need(3, 3)
    const N = norm(cross(sub(b, a), sub(c, a))), cc = C(col)
    // planar metres: u along a->b
    const e = norm(sub(b, a)), f = cross(N, e)
    const i0 = B.n
    for (const [k, p] of [a, b, c].entries()) {
      const q = sub(p, a)
      const u = uvs ? uvs[k][0] : dot(q, e), v = uvs ? uvs[k][1] : dot(q, f)
      this.vert(B, p[0], p[1], p[2], N[0], N[1], N[2], u, v, cc[0], cc[1], cc[2])
    }
    B.i[B.ni++] = i0; B.i[B.ni++] = i0 + 1; B.i[B.ni++] = i0 + 2
  }

  /** Convex planar polygon (points counter-clockwise seen from the front). uv = metres in the plane; uAxis optional. */
  poly(key, pts, col = 0xffffff, { uAxis = null, uo = 0, vo = 0, swap = false, flip = false } = {}) {
    const n = pts.length, B = this.buf(key); B.need(n, (n - 2) * 3)
    let N = norm(cross(sub(pts[1], pts[0]), sub(pts[n - 1], pts[0])))
    if (flip) N = [-N[0], -N[1], -N[2]]
    const e = uAxis ? norm(uAxis) : norm(sub(pts[1], pts[0])), f = cross(N, e), cc = C(col), i0 = B.n
    for (const p of pts) {
      const q = sub(p, pts[0]), u = dot(q, e) + uo, v = dot(q, f) + vo
      this.vert(B, p[0], p[1], p[2], N[0], N[1], N[2], swap ? v : u, swap ? u : v, cc[0], cc[1], cc[2])
    }
    for (let k = 1; k < n - 1; k++) { if (flip) { B.i[B.ni++] = i0; B.i[B.ni++] = i0 + k + 1; B.i[B.ni++] = i0 + k } else { B.i[B.ni++] = i0; B.i[B.ni++] = i0 + k; B.i[B.ni++] = i0 + k + 1 } }
  }

  /**
   * Oriented box: centre c, half-extent vectors ax, ay, az (need not be axis aligned, must be right-handed:
   * ax x ay = az direction). grain: 0|1|2 = the axis the texture's V runs along (boards along that axis).
   * skip: string of faces to leave out, from 'x X y Y z Z' (lower = negative side).
   */
  obox(key, c, ax, ay, az, col = 0xffffff, { grain = 1, skip = '', cols = null } = {}) {
    const A = [ax, ay, az], L = [len(ax) * 2, len(ay) * 2, len(az) * 2]
    const corner = (sx, sy, sz) => [c[0] + sx * ax[0] + sy * ay[0] + sz * az[0], c[1] + sx * ax[1] + sy * ay[1] + sz * az[1], c[2] + sx * ax[2] + sy * ay[2] + sz * az[2]]
    // faces: [name, normal axis, sign, u axis, v axis]
    const F = [['X', 0, 1, 2, 1, -1], ['x', 0, -1, 2, 1, 1], ['Y', 1, 1, 0, 2, -1], ['y', 1, -1, 0, 2, 1], ['Z', 2, 1, 0, 1, 1], ['z', 2, -1, 0, 1, -1]]
    for (const [name, na, sg, ua, va, us] of F) {
      if (skip.includes(name)) continue
      const s = [0, 0, 0]
      const pt = (su, sv) => { s[na] = sg; s[ua] = su * us; s[va] = sv; return corner(s[0], s[1], s[2]) }
      const a = pt(-1, -1), b = pt(1, -1), cc = pt(1, 1), d = pt(-1, 1)
      let colr = col
      if (cols && va === 1) colr = [cols[0], cols[0], cols[1], cols[1]]        // bottom / top colours on the upright faces
      else if (cols) colr = na === 1 && sg > 0 ? cols[1] : cols[0]
      const nrm = norm(sg > 0 ? A[na] : [-A[na][0], -A[na][1], -A[na][2]])
      this.quad(key, a, b, cc, d, colr, { uv: [0, 0, L[ua], L[va]], swap: grain === ua, n: nrm })
    }
  }
  /** Axis-aligned box in the local frame, centre (x, y, z), size (w, h, d), optional yaw ry about its centre. */
  box(key, x, y, z, w, h, d, col = 0xffffff, o = {}) {
    const ry = o.ry || 0
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); this.obox(key, [x, y, z], [c * w / 2, 0, s * w / 2], [0, h / 2, 0], [-s * d / 2, 0, c * d / 2], col, o) }
    else this.obox(key, [x, y, z], [w / 2, 0, 0], [0, h / 2, 0], [0, 0, d / 2], col, o)
  }
  /** Beam between two points with a w x h section (h measured in the plane holding the beam and the vertical). */
  beam(key, a, b, w, h, col = 0xffffff, o = {}) {
    const d = sub(b, a), L = len(d), ez = norm(d)
    let ex = cross([0, 1, 0], ez); if (len(ex) < 1e-6) ex = [1, 0, 0]; ex = norm(ex)
    const ey = cross(ez, ex)
    this.obox(key, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], V.scale(ex, w / 2), V.scale(ey, h / 2), V.scale(ez, L / 2), col, { grain: 2, ...o })
  }

  /** Cylinder / cone frustum from a to b, radii r0 (at a) and r1. Smooth sides, optional caps ('a', 'b', 'ab'). */
  cyl(key, a, b, r0, r1 = r0, sides = 8, col = 0xffffff, { caps = 'b', cols = null, arc = Math.PI * 2, a0 = 0 } = {}) {
    const d = sub(b, a), L = len(d), ez = norm(d)
    let ex = cross(Math.abs(ez[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], ez); ex = norm(ex)
    const ey = cross(ez, ex), B = this.buf(key), full = arc >= Math.PI * 2 - 1e-6
    const ca = C(cols ? cols[0] : col), cb = C(cols ? cols[1] : col)
    B.need((sides + 1) * 2 + (caps.length ? (sides + 2) * caps.length : 0), sides * 6 + caps.length * sides * 3)
    const i0 = B.n, slope = (r0 - r1) / (L || 1)
    for (let k = 0; k <= sides; k++) {
      const t = a0 + arc * k / sides, c = Math.cos(t), s = Math.sin(t)
      const rx = ex[0] * c + ey[0] * s, ry = ex[1] * c + ey[1] * s, rz = ex[2] * c + ey[2] * s
      let nx = rx + ez[0] * slope, ny = ry + ez[1] * slope, nz = rz + ez[2] * slope; const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il
      const u = (k / sides) * arc * Math.max(r0, r1)
      this.vert(B, a[0] + rx * r0, a[1] + ry * r0, a[2] + rz * r0, nx, ny, nz, u, 0, ca[0], ca[1], ca[2])
      this.vert(B, b[0] + rx * r1, b[1] + ry * r1, b[2] + rz * r1, nx, ny, nz, u, L, cb[0], cb[1], cb[2])
    }
    for (let k = 0; k < sides; k++) { const q = i0 + k * 2; B.i[B.ni++] = q; B.i[B.ni++] = q + 2; B.i[B.ni++] = q + 1; B.i[B.ni++] = q + 1; B.i[B.ni++] = q + 2; B.i[B.ni++] = q + 3 }
    if (!full) return
    for (const cap of caps) {
      const top = cap === 'b', p = top ? b : a, r = top ? r1 : r0, cc = top ? cb : ca, sg = top ? 1 : -1, j0 = B.n
      if (r < 1e-4) continue
      this.vert(B, p[0], p[1], p[2], ez[0] * sg, ez[1] * sg, ez[2] * sg, 0, 0, cc[0], cc[1], cc[2])
      for (let k = 0; k <= sides; k++) {
        const t = arc * k / sides, c = Math.cos(t), s = Math.sin(t)
        this.vert(B, p[0] + (ex[0] * c + ey[0] * s) * r, p[1] + (ex[1] * c + ey[1] * s) * r, p[2] + (ex[2] * c + ey[2] * s) * r, ez[0] * sg, ez[1] * sg, ez[2] * sg, c * r, s * r, cc[0], cc[1], cc[2])
      }
      for (let k = 0; k < sides; k++) { if (top) { B.i[B.ni++] = j0; B.i[B.ni++] = j0 + 1 + k; B.i[B.ni++] = j0 + 2 + k } else { B.i[B.ni++] = j0; B.i[B.ni++] = j0 + 2 + k; B.i[B.ni++] = j0 + 1 + k } }
    }
  }
  /** Upright cylinder standing at (x, y, z). */
  post(key, x, y, z, r, h, col, sides = 8, o) { this.cyl(key, [x, y, z], [x, y + h, z], r, o?.r1 ?? r, sides, col, o) }

  /** Flat disc facing +Z of the current frame (wall space), centre (x, y, z); uv = an atlas rectangle or null (metres). */
  disc(key, x, y, z, r, sides = 24, col = 0xffffff, uv = null, back = false) {
    const B = this.buf(key); B.need(sides + 2, sides * 3)
    const cc = C(col), i0 = B.n, nz = back ? -1 : 1
    const U = (c) => uv ? uv[0] + (uv[2] - uv[0]) * (0.5 + 0.5 * c * nz) : c * r, W = (s) => uv ? uv[1] + (uv[3] - uv[1]) * (0.5 + 0.5 * s) : s * r
    this.vert(B, x, y, z, 0, 0, nz, U(0), W(0), cc[0], cc[1], cc[2])
    for (let k = 0; k <= sides; k++) { const t = k / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); this.vert(B, x + c * r, y + s * r, z, 0, 0, nz, U(c), W(s), cc[0], cc[1], cc[2]) }
    for (let k = 0; k < sides; k++) { if (back) { B.i[B.ni++] = i0; B.i[B.ni++] = i0 + 2 + k; B.i[B.ni++] = i0 + 1 + k } else { B.i[B.ni++] = i0; B.i[B.ni++] = i0 + 1 + k; B.i[B.ni++] = i0 + 2 + k } }
  }
  /** A rectangle facing +Z of the current frame, mapped to an atlas rectangle. back = true: facing -Z (mirrored). */
  sign(key, x, y, z, w, h, uv, col = 0xffffff, back = false) {
    const a = [x - w / 2, y - h / 2, z], bb = [x + w / 2, y - h / 2, z], c = [x + w / 2, y + h / 2, z], d = [x - w / 2, y + h / 2, z]
    if (back) this.quad(key, bb, a, d, c, col, { uv }); else this.quad(key, a, bb, c, d, col, { uv })
  }

  /**
   * A smooth skin over cross-sections. sections: [{ c: [x, y, z], r: [[px, py]...] ring in the section plane,
   * ax, ay (unit vectors spanning the plane; default Z and Y for a body lying along X) }]. All rings the same length
   * (closed). cap: close the ends with fans. uvs: u = along (0..uLen), v = around (0..vLen).
   */
  loft(key, sections, col = 0xffffff, { cap = true, uv = null, cols = null, colFn = null } = {}) {
    const n = sections.length, m = sections[0].r.length, B = this.buf(key)
    B.need(n * (m + 1) + (cap ? 2 * (m + 1) : 0), (n - 1) * m * 6 + (cap ? 2 * m * 3 : 0))
    const P = sections.map(s => { const ax = s.ax || [0, 0, 1], ay = s.ay || [0, 1, 0]; return s.r.map(q => [s.c[0] + ax[0] * q[0] + ay[0] * q[1], s.c[1] + ax[1] * q[0] + ay[1] * q[1], s.c[2] + ax[2] * q[0] + ay[2] * q[1]]) })
    const i0 = B.n, cc = C(col), u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0, du = uv ? uv[2] - uv[0] : 1, dv = uv ? uv[3] - uv[1] : 1
    for (let i = 0; i < n; i++) for (let j = 0; j <= m; j++) {
      const jj = j % m, p = P[i][jj]
      // normal from neighbours (central differences along and around)
      const pa = P[Math.max(0, i - 1)][jj], pb = P[Math.min(n - 1, i + 1)][jj], pc = P[i][(jj + m - 1) % m], pd = P[i][(jj + 1) % m]
      let N = cross(sub(pb, pa), sub(pd, pc)); const l = len(N); N = l > 1e-9 ? [N[0] / l, N[1] / l, N[2] / l] : [0, 1, 0]
      const k = colFn ? C(colFn(i, jj)) : cols ? C(cols[i]) : cc
      this.vert(B, p[0], p[1], p[2], N[0], N[1], N[2], u0 + du * i / (n - 1), v0 + dv * j / m, k[0], k[1], k[2])
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
      const a = i0 + i * (m + 1) + j, b2 = a + 1, c = a + m + 1, d = c + 1
      B.i[B.ni++] = a; B.i[B.ni++] = c; B.i[B.ni++] = b2; B.i[B.ni++] = b2; B.i[B.ni++] = c; B.i[B.ni++] = d
    }
    if (cap) for (const end of [0, n - 1]) {
      const ring = P[end], ctr = [0, 0, 0], other = sections[end === 0 ? 1 : n - 2].c, j0 = B.n, k = colFn ? C(colFn(end, 0)) : cols ? C(cols[end]) : cc
      for (const q of ring) { ctr[0] += q[0] / m; ctr[1] += q[1] / m; ctr[2] += q[2] / m }
      const N = norm(sub(sections[end].c, other))
      this.vert(B, ctr[0], ctr[1], ctr[2], N[0], N[1], N[2], u0 + du * (end ? 1 : 0), v0 + dv * 0.5, k[0], k[1], k[2])
      for (let j = 0; j < m; j++) this.vert(B, ring[j][0], ring[j][1], ring[j][2], N[0], N[1], N[2], u0 + du * (end ? 1 : 0), v0 + dv * j / m, k[0], k[1], k[2])
      for (let j = 0; j < m; j++) { const a = j0 + 1 + j, b2 = j0 + 1 + (j + 1) % m; if (end === 0) { B.i[B.ni++] = j0; B.i[B.ni++] = a; B.i[B.ni++] = b2 } else { B.i[B.ni++] = j0; B.i[B.ni++] = b2; B.i[B.ni++] = a } }
    }
  }

  /** Any three.js geometry (non-indexed or indexed), given a local Matrix4 and one colour (or keep its colours). */
  geom(key, geo, col = 0xffffff, m = null) {
    const B = this.buf(key), pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, gc = geo.attributes.color
    const idx = geo.index, nv = pos.count, ni = idx ? idx.count : nv
    B.need(nv, ni)
    const cc = C(col), i0 = B.n, e = m ? m.elements : null
    for (let k = 0; k < nv; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k), nx = nor ? nor.getX(k) : 0, ny = nor ? nor.getY(k) : 1, nz = nor ? nor.getZ(k) : 0
      if (e) {
        const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14]
        const NX = e[0] * nx + e[4] * ny + e[8] * nz, NY = e[1] * nx + e[5] * ny + e[9] * nz, NZ = e[2] * nx + e[6] * ny + e[10] * nz, il = 1 / (Math.hypot(NX, NY, NZ) || 1)
        x = X; y = Y; z = Z; nx = NX * il; ny = NY * il; nz = NZ * il
      }
      const r = gc ? gc.getX(k) * cc[0] : cc[0], g = gc ? gc.getY(k) * cc[1] : cc[1], bl = gc ? gc.getZ(k) * cc[2] : cc[2]
      this.vert(B, x, y, z, nx, ny, nz, uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, r, g, bl)
    }
    for (let k = 0; k < ni; k++) B.i[B.ni++] = i0 + (idx ? idx.getX(k) : k)
  }

  /** Triangles in all buckets. */
  get triangles() { let t = 0; for (const b of this.bufs.values()) t += b.ni / 3; return t }

  /**
   * One mesh per bucket into `group` (which should sit at the batch origin). Bucket key = material name, optionally
   * followed by '.nc' (casts no shadow) or '.x<anything>' (a separate mesh of the same material).
   */
  build(mats, group, { cast = true } = {}) {
    const out = []
    for (const [key, b] of this.bufs) {
      if (!b.ni) continue
      const [name, ...flags] = key.split('.')
      const mat = mats[name]
      if (!mat) { console.warn('scenery: no material', name); continue }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(b.p.slice(0, b.n * 3), 3))
      g.setAttribute('normal', new THREE.BufferAttribute(b.nr.slice(0, b.n * 3), 3))
      g.setAttribute('uv', new THREE.BufferAttribute(b.uv.slice(0, b.n * 2), 2))
      g.setAttribute('color', new THREE.BufferAttribute(b.c.slice(0, b.n * 3), 3))
      g.setIndex(new THREE.BufferAttribute(b.n > 65535 ? b.i.slice(0, b.ni) : Uint16Array.from(b.i.subarray(0, b.ni)), 1))
      g.computeBoundingSphere(); g.computeBoundingBox()
      const m = new THREE.Mesh(g, mat)
      m.name = `scenery-${key}`
      m.castShadow = cast && !flags.includes('nc') && mat.userData.cast !== false
      m.receiveShadow = mat.userData.receive !== false
      m.matrixAutoUpdate = false; m.updateMatrix()
      group.add(m); out.push(m)
    }
    this.bufs.clear()
    return out
  }
}

/** Axis-aligned world boxes covering a rotated rectangle (centre wx, wz; half sizes hx along heading h, hz across). */
export function rectColliders(out, wx, wz, h, hx, hz, y0, y1, cell = 3.2) {
  const c = Math.cos(h), s = Math.sin(h);
  (out.rects ||= []).push([wx, wz, h, hx, hz])                // the oriented footprint, for the pure "built" mask (layout.js)
  const ang = Math.abs(((h % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2))
  if (Math.min(ang, Math.PI / 2 - ang) < 0.06) {
    const ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz
    out.push({ min: [wx - ex, y0, wz - ez], max: [wx + ex, y1, wz + ez] }); return
  }
  const nx = Math.max(1, Math.round(2 * hx / cell)), nz = Math.max(1, Math.round(2 * hz / cell)), dx = 2 * hx / nx, dz = 2 * hz / nz
  const ex = (Math.abs(c) * dx + Math.abs(s) * dz) / 2 * 0.86, ez = (Math.abs(s) * dx + Math.abs(c) * dz) / 2 * 0.86
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (i > 0 && i < nx - 1 && j > 0 && j < nz - 1) continue                   // the shell is enough
    const lx = -hx + (i + 0.5) * dx, lz = -hz + (j + 0.5) * dz, x = wx + c * lx - s * lz, z = wz + s * lx + c * lz
    out.push({ min: [x - ex, y0, z - ez], max: [x + ex, y1, z + ez] })
  }
}
