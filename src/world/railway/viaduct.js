// Hirschbach viaduct: seven semicircular stone arches carrying the 600 m curve across the valley of the Wildbach.
// Polygonal in plan: each span is straight between pier centres, the piers are wedges. Rail top y = 0.
import * as THREE from 'three'
import { BRIDGES } from '../../sim/track.js'
import { mesh, stripFloors, rng } from './util.js'
import { pose } from './trackwork.js'

// ---- a triangle soup with flat faces, world-projected texture coordinates and vertex colours ----------------------
const WHITE = [1, 1, 1]
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export class Soup {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = [] }
  _v(p, nx, ny, nz, u, v, c) { this.p.push(p[0], p[1], p[2]); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1 }
  /**
   * Planar polygon (convex). Faces away from the point `from`, or along `want`, else as wound (counter-clockwise).
   * uv: metres per texture repeat, projected from the world (courses stay level); uvf(p, k) -> [u, v] overrides.
   * col: [r, g, b] or a function of the point.
   */
  face(pts, o = {}) {
    const { col = WHITE, uv = 2.5, from = null, want = null, uvf = null } = o
    const m = pts.length
    let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0
    for (let k = 0; k < m; k++) {
      const a = pts[k], b = pts[(k + 1) % m]
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1])
      cx += a[0]; cy += a[1]; cz += a[2]
    }
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) return this
    nx /= l; ny /= l; nz /= l; cx /= m; cy /= m; cz /= m
    let flip = false
    if (from) flip = (cx - from[0]) * nx + (cy - from[1]) * ny + (cz - from[2]) * nz < 0
    else if (want) flip = want[0] * nx + want[1] * ny + want[2] * nz < 0
    if (flip) { nx = -nx; ny = -ny; nz = -nz }
    const flat = Math.abs(ny) > 0.7
    let tx = 1, tz = 0
    if (!flat) { const h = Math.hypot(nx, nz); tx = nz / h; tz = -nx / h }
    const base = this.p.length / 3
    for (let k = 0; k < m; k++) {
      const p = pts[k]
      let u, v
      if (uvf) { const q = uvf(p, k); u = q[0]; v = q[1] } else if (flat) { u = p[0] / uv; v = p[2] / uv } else { u = (p[0] * tx + p[2] * tz) / uv; v = p[1] / uv }
      this._v(p, nx, ny, nz, u, v, typeof col === 'function' ? col(p, k) : col)
    }
    for (let k = 1; k < m - 1; k++) { if (flip) this.i.push(base, base + k + 1, base + k); else this.i.push(base, base + k, base + k + 1) }
    return this
  }
  /** Flat quad a-b-c-d cut into nu x nv cells (so that vertex colours can vary over it). */
  quadSub(a, b, c, d, nu, nv, o) {
    const P = (u, v) => lerp3(lerp3(a, b, u), lerp3(d, c, u), v)
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.face([P(i / nu, j / nv), P((i + 1) / nu, j / nv), P((i + 1) / nu, (j + 1) / nv), P(i / nu, (j + 1) / nv)], o)
    return this
  }
  /** Quads between two polylines of equal length. */
  strip(A, B, o) { for (let k = 0; k < A.length - 1; k++) this.face([A[k], A[k + 1], B[k + 1], B[k]], o); return this }
  /** Quads between successive sections (each a polyline of the same number of points). o.from may be a function of the section index. */
  loft(sections, o = {}) {
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i], b = sections[i + 1], oo = typeof o.from === 'function' ? { ...o, from: o.from(i) } : o
      for (let j = 0; j < a.length - 1; j++) this.face([a[j], b[j], b[j + 1], a[j + 1]], oo)
    }
    return this
  }
  /** Smooth grid: rows of { p, n, uv, c }. The winding follows the given normals. */
  grid(rows) {
    const nr = rows.length, nc = rows[0].length, base = this.p.length / 3
    for (const r of rows) for (const q of r) this._v(q.p, q.n[0], q.n[1], q.n[2], q.uv[0], q.uv[1], q.c ?? WHITE)
    const a = rows[0][0].p, b = rows[1][0].p, c = rows[0][1].p, n = rows[0][0].n
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) {
      const k = base + i * nc + j, k2 = k + nc
      if (flip) this.i.push(k, k + 1, k2, k + 1, k2 + 1, k2); else this.i.push(k, k2, k + 1, k + 1, k2, k2 + 1)
    }
    return this
  }
  /** Solid between a bottom and a top ring of 4 corners (same order round the solid). o: bands, cap, base, skip [side indices]. */
  hexa(bot, top, o = {}) {
    const { bands = 1, cols = 1, cap = true, base = false, skip = null } = o
    const ctr = [0, 0, 0]
    for (const q of [...bot, ...top]) { ctr[0] += q[0] / 8; ctr[1] += q[1] / 8; ctr[2] += q[2] / 8 }
    const oo = { ...o, from: ctr }
    for (let k = 0; k < 4; k++) {
      if (skip && skip.includes(k)) continue
      const k2 = (k + 1) % 4
      if (bands * cols === 1) this.face([bot[k], bot[k2], top[k2], top[k]], oo); else this.quadSub(bot[k], bot[k2], top[k2], top[k], cols, bands, oo)
    }
    if (cap) this.face(top, oo)
    if (base) this.face(bot, oo)
    return this
  }
  /** Box in a frame F(X, y, Z) -> [x, y, z]. Sides in the order -Z, +X, +Z, -X for `skip`. */
  box(F, x0, x1, y0, y1, z0, z1, o) {
    return this.hexa([F(x0, y0, z0), F(x1, y0, z0), F(x1, y0, z1), F(x0, y0, z1)], [F(x0, y1, z0), F(x1, y1, z0), F(x1, y1, z1), F(x0, y1, z1)], o)
  }
  get triangles() { return this.i.length / 3 }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.i)
    return g
  }
}
/** Frame standing at (ox, oz) with heading h: X along h, Z to the right of it. */
export function frame(ox, oz, h) {
  const c = Math.cos(h), s = Math.sin(h)
  const F = (X, y, Z) => [ox + c * X - s * Z, y, oz + s * X + c * Z]
  F.ex = [c, 0, s]; F.ez = [-s, 0, c]; F.h = h; F.ox = ox; F.oz = oz
  return F
}
/** Blocking line as a chain of axis-aligned boxes of half-thickness r every `step` metres. */
export function chainBoxes(colliders, ax, az, bx, bz, y0, y1, r = 0.25, step = 1.5) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / step))
  for (let i = 0; i < n; i++) {
    const x0 = ax + (bx - ax) * i / n, x1 = ax + (bx - ax) * (i + 1) / n, z0 = az + (bz - az) * i / n, z1 = az + (bz - az) * (i + 1) / n
    colliders.push({ min: [Math.min(x0, x1) - r, y0, Math.min(z0, z1) - r], max: [Math.max(x0, x1) + r, y1, Math.max(z0, z1) + r] })
  }
}
const hash3 = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const sm = (t) => t * t * (3 - 2 * t)
/** Value noise 0..1 on a lattice of `cell` metres. */
export function vnoise(x, y, z, cell = 1) {
  x /= cell; y /= cell; z /= cell
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k)
  const l = (a, b, t) => a + (b - a) * t
  return l(l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v), w)
}
/** Patchy weathering 0..1: metre-sized patches on top of slow drifts. */
export const wobble = (x, y, z) => {
  const n = 0.45 * vnoise(x, y, z, 2.3) + 0.35 * vnoise(x + 31, y + 7, z - 13, 6.5) + 0.2 * vnoise(x - 5, y + 3, z + 9, 0.9)
  return sm(Math.min(1, Math.max(0, 0.5 + (n - 0.5) * 2.6)))
}

// ---- dimensions ---------------------------------------------------------------------------------------------------
const NS = 7                    // arches
const OFF = 0.069               // the pier centres stand this far outside the track centre line, so the chords straddle the curve
const W = 4.45                  // spandrel face (and parapet outer face) from the structure centre line
const PIN = 4.05                // parapet inner face
const DECK = -0.62
const PAR_TOP = 0.30, COPE_TOP = 0.42
const SC_TOP = DECK, SC_BOT = -0.92, FIL_BOT = -1.02    // string course and the fillet under it
const CROWN = -2.6              // soffit at the crown
const PIER_T = 3.0              // pier thickness at the springing (on the centre line)
const RING = 0.85, RING_OUT = 0.05
const BASE_Y = -30, PLINTH_TOP = -22.6
const NV = 41                   // voussoirs per ring
const MAS = [1.15, 1.1, 1.0], ASH = [0.68, 0.63, 0.54]

export function buildViaduct(ctx) {
  const { M } = ctx
  const B = BRIDGES.find(b => b.id === 'viaduct'), s0 = B.s0, s1 = B.s1, P = (s1 - s0) / NS
  const group = new THREE.Group(); group.name = 'viaduct'
  const mas = new Soup(), ash = new Soup(), deck = new Soup()
  const R = rng(977)

  // masonry colour: mottled, damp and a little green towards the valley floor, sooty under the string course
  const stone = (k = 1) => (p) => {
    const n = wobble(p[0], p[1], p[2]), hue = vnoise(p[0] + 50, p[1], p[2] + 50, 4.2) - 0.5, damp = Math.min(1, Math.max(0, (-13 - p[1]) / 9))
    // rain streaks running down from the string course
    const run = p[1] < -1 ? Math.pow(vnoise(p[0], 0, p[2], 0.7), 2.2) * Math.min(1, Math.max(0, 1 - (FIL_BOT - p[1]) / 5)) : 0
    const m = k * (0.46 + 0.66 * n) * (1 - 0.3 * damp) * (1 - 0.62 * run)
    return [MAS[0] * m * (1 - 0.07 * damp) * (1 + 0.1 * hue), MAS[1] * m, MAS[2] * m * (1 - 0.1 * damp) * (1 - 0.14 * hue)]
  }
  const ashlar = (k = 1) => (p) => { const m = k * (0.6 + 0.55 * wobble(p[0] * 2, p[1] * 2, p[2] * 2)); return [ASH[0] * m, ASH[1] * m, ASH[2] * m] }
  const A = { uv: 2.7 }

  // pier centres and span frames
  const C = []
  for (let i = 0; i <= NS; i++) { const s = s0 + P * i, q = pose('main', s); C.push({ s, x: q.x - Math.sin(q.h) * OFF, z: q.z + Math.cos(q.h) * OFF, h: q.h }) }
  const spans = []
  for (let i = 0; i < NS; i++) {
    const a = C[i], b = C[i + 1], hd = Math.atan2(b.z - a.z, b.x - a.x), Lh = Math.hypot(b.x - a.x, b.z - a.z) / 2
    spans.push({ hd, Lh, F: frame((a.x + b.x) / 2, (a.z + b.z) / 2, hd) })
  }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const beta = [0]                                              // half the angle between the spans meeting at pier i
  for (let i = 1; i < NS; i++) beta.push(wrapA(spans[i].hd - spans[i - 1].hd) / 2)
  beta.push(0)
  const Lh = spans[0].Lh, a = Lh - PIER_T / 2, r = a, R2 = r + RING, ySpr = CROWN - r
  // refuges: on the inside of the curve at every pier, on the outside only where no catenary mast stands (odd piers)
  const refuge = (i, sgn) => i >= 1 && i < NS && (sgn < 0 || i % 2 === 1)

  // ---- spans ----------------------------------------------------------------------------------------------------
  for (let i = 0; i < NS; i++) {
    const { F, hd } = spans[i]
    const t0 = Math.tan(beta[i]), t1 = Math.tan(beta[i + 1])
    const xa = (Z) => -Lh + Z * t0, xb = (Z) => Lh - Z * t1     // mitred ends on the pier axes
    const arc = (rho, phi, Z) => F(-rho * Math.cos(phi), ySpr + rho * Math.sin(phi), Z)
    const band = (soup, za, ya, zb, yb, o, ca = null, cb = null) => soup.quadSub(F(ca ?? xa(za), ya, za), F(cb ?? xb(za), ya, za), F(cb ?? xb(zb), yb, zb), F(ca ?? xa(zb), yb, zb), 12, 1, o)

    // barrel
    const zs = [-(W + RING_OUT), -3.2, -1.6, 0, 1.6, 3.2, W + RING_OUT], rows = []
    for (let k = 0; k <= NV; k++) {
      const phi = Math.PI * k / NV, cn = Math.cos(phi), sn = Math.sin(phi), row = []
      for (const Z of zs) {
        const p = F(-r * cn, ySpr + r * sn, Z), edge = Math.abs(Z) / W
        const m = (0.5 + 0.3 * edge * edge) * (0.86 + 0.28 * wobble(p[0] * 2.3, p[1], p[2] * 2.3)) * (1 - 0.18 * sn)
        row.push({ p, n: [cn * F.ex[0], -sn, cn * F.ex[2]], uv: [Z / 2.5, r * phi / 2.5], c: [MAS[0] * m, MAS[1] * m * 0.99, MAS[2] * m * 0.97] })
      }
      rows.push(row)
    }
    mas.grid(rows)

    for (const sgn of [-1, 1]) {
      const Zs = sgn * W, out = [F.ez[0] * sgn, 0, F.ez[2] * sgn], inw = [-out[0], 0, -out[2]], up = [0, 1, 0], dn = [0, -1, 0]
      // spandrel wall, with the ring zone behind the voussoirs dark (it shows in the joints)
      const sp = { col: stone(1), want: out }, dark = { col: [0.2, 0.19, 0.17], want: out }
      for (let k = 0; k < NV; k++) {
        const p0 = Math.PI * k / NV, p1 = Math.PI * (k + 1) / NV
        const b0 = arc(r, p0, Zs), b1 = arc(r, p1, Zs), m0 = arc(R2, p0, Zs), m1 = arc(R2, p1, Zs)
        mas.face([b0, b1, m1, m0], dark)
        mas.quadSub(m0, m1, [m1[0], FIL_BOT, m1[2]], [m0[0], FIL_BOT, m0[2]], 1, Math.ceil((FIL_BOT - Math.min(m0[1], m1[1])) / 1.3), sp)
      }
      mas.quadSub(F(xa(Zs), ySpr, Zs), F(-R2, ySpr, Zs), F(-R2, FIL_BOT, Zs), F(xa(Zs), FIL_BOT, Zs), 1, 10, sp)
      mas.quadSub(F(R2, ySpr, Zs), F(xb(Zs), ySpr, Zs), F(xb(Zs), FIL_BOT, Zs), F(R2, FIL_BOT, Zs), 1, 10, sp)
      // voussoirs
      const Zr = sgn * (W + RING_OUT), ctr = F(0, ySpr, Zs), g = 0.011 / r, key = (NV - 1) / 2
      for (let k = 0; k < NV; k++) {
        const p0 = Math.PI * k / NV + g, p1 = Math.PI * (k + 1) / NV - g, isKey = k === key
        const rho = isKey ? R2 + 0.16 : R2, Zk = isKey ? sgn * (W + 0.12) : Zr
        const tone = 0.5 + 0.62 * R(), warm = 0.97 + 0.06 * R(), uo = R() * 3, vo = R() * 3, wt = r * (p1 - p0) / 2.7, hr = (rho - r) / 2.7
        const col = [ASH[0] * tone * warm, ASH[1] * tone, ASH[2] * tone / warm]
        const q = [arc(r, p0, Zk), arc(r, p1, Zk), arc(rho, p1, Zk), arc(rho, p0, Zk)]
        ash.face(q, { col, want: out, uvf: (p, j) => [uo + (j === 1 || j === 2 ? wt : 0), vo + (j >= 2 ? hr : 0)] })
        if (isKey) {
          const b = [arc(r, p0, Zs), arc(r, p1, Zs), arc(rho, p1, Zs), arc(rho, p0, Zs)]
          ash.face([q[3], q[2], b[2], b[3]], { col, from: ctr, ...A }).face([q[0], q[3], b[3], b[0]], { col, from: F(0, ySpr + r + 0.4, Zs), ...A })
            .face([q[1], q[2], b[2], b[1]], { col, from: F(0, ySpr + r + 0.4, Zs), ...A })
        }
      }
      // the step of the ring in front of the spandrel
      const e0 = [], e1 = []
      for (let k = 0; k <= NV; k++) { const phi = Math.PI * k / NV; e0.push(arc(R2, phi, Zs)); e1.push(arc(R2, phi, Zr)) }
      ash.strip(e0, e1, { col: ashlar(0.8), from: ctr, ...A })
      // string course with a fillet under it
      const so = { col: ashlar(1), ...A }
      band(ash, sgn * W, FIL_BOT, sgn * (W + 0.07), FIL_BOT, { ...so, want: dn })
      band(ash, sgn * (W + 0.07), FIL_BOT, sgn * (W + 0.07), SC_BOT, { ...so, want: out })
      band(ash, sgn * (W + 0.07), SC_BOT, sgn * (W + 0.15), SC_BOT, { ...so, want: dn })
      band(ash, sgn * (W + 0.15), SC_BOT, sgn * (W + 0.15), SC_TOP - 0.03, { ...so, want: out })
      band(ash, sgn * (W + 0.15), SC_TOP - 0.03, sgn * W, SC_TOP, { ...so, want: up })
      // parapet and coping (cut where a refuge opens)
      const ca = refuge(i, sgn) ? -Lh + 0.8 : null, cb = refuge(i + 1, sgn) ? Lh - 0.8 : null
      band(mas, sgn * PIN, DECK, sgn * PIN, PAR_TOP, { col: stone(1.02), want: inw }, ca, cb)
      band(mas, sgn * W, DECK, sgn * W, PAR_TOP, { col: stone(1.02), want: out }, ca, cb)
      band(ash, sgn * (PIN - 0.05), PAR_TOP, sgn * (PIN - 0.05), COPE_TOP, { ...so, want: inw }, ca, cb)
      band(ash, sgn * (W + 0.05), PAR_TOP, sgn * (W + 0.05), COPE_TOP, { ...so, want: out }, ca, cb)
      band(ash, sgn * (PIN - 0.05), COPE_TOP, sgn * (W + 0.05), COPE_TOP, { ...so, want: up }, ca, cb)
      // blocking
      const xs = ca ?? xa(sgn * W), xe = cb ?? xb(sgn * W), p0 = F(xs, 0, sgn * (W + 0.02)), p1 = F(xe, 0, sgn * (W + 0.02))
      chainBoxes(ctx.colliders, p0[0], p0[2], p1[0], p1[2], DECK, 1.5, 0.27, 1.6)
    }
    // deck: ballast between the parapets
    const dc = (p) => { const m = 0.9 + 0.12 * wobble(p[0], 0, p[2]); return [1.04 * m, 0.95 * m, 0.84 * m] }
    deck.face([F(xa(-PIN), DECK, -PIN), F(xb(-PIN), DECK, -PIN), F(xb(-0), DECK, 0), F(xa(0), DECK, 0)], { col: dc, uv: 2.6, want: [0, 1, 0] })
    deck.face([F(xa(0), DECK, 0), F(xb(0), DECK, 0), F(xb(PIN), DECK, PIN), F(xa(PIN), DECK, PIN)], { col: dc, uv: 2.6, want: [0, 1, 0] })
    const f0 = F(-Lh, 0, 0), f1 = F(Lh, 0, 0)
    stripFloors(ctx.floors, f0[0], f0[2], f1[0], f1[2], 2 * PIN - 0.1, DECK)
    stripFloors(ctx.floors, f0[0], f0[2], f1[0], f1[2], 3.0, -0.2)          // the track bed (sleeper tops)
  }

  // ---- piers ----------------------------------------------------------------------------------------------------
  const piers = []
  for (let i = 1; i < NS; i++) {
    const Fa = spans[i - 1].F, Fb = spans[i].F, hb = spans[i - 1].hd + beta[i], Fp = frame(C[i].x, C[i].z, hb)
    const top = [Fa(a, ySpr, -W), Fa(a, ySpr, W), Fb(-a, ySpr, W), Fb(-a, ySpr, -W)]
    // outward directions of each corner: along the track (its own span axis) and across (the pier axis)
    const al = [[-Fa.ex[0], -Fa.ex[2]], [-Fa.ex[0], -Fa.ex[2]], [Fb.ex[0], Fb.ex[2]], [Fb.ex[0], Fb.ex[2]]]
    const ac = [[-Fp.ez[0], -Fp.ez[2]], [Fp.ez[0], Fp.ez[2]], [Fp.ez[0], Fp.ez[2]], [-Fp.ez[0], -Fp.ez[2]]]
    const ring = (y, extra = 0) => top.map((q, k) => { const d = ySpr - y, e1 = d / 40 + extra, e2 = d / 30 + extra; return [q[0] + al[k][0] * e1 + ac[k][0] * e2, y, q[2] + al[k][1] * e1 + ac[k][1] * e2] })
    mas.hexa(ring(BASE_Y), ring(ySpr - 0.4), { col: stone(1), bands: 12, cols: 5, cap: false })
    ash.hexa(ring(ySpr - 0.4, 0.13), ring(ySpr, 0.13), { col: ashlar(1), base: true, ...A })                                  // impost
    ash.hexa(ring(ySpr - 0.52, 0.06), ring(ySpr - 0.4, 0.06), { col: ashlar(0.92), cap: false, base: true, ...A })
    mas.hexa(ring(BASE_Y, 0.45), ring(PLINTH_TOP - 0.35, 0.45), { col: stone(0.92), bands: 4, cols: 5, cap: false })        // plinth
    ash.hexa(ring(PLINTH_TOP - 0.35, 0.5), ring(PLINTH_TOP, 0.12), { col: ashlar(0.82), ...A })                    // its weathered top course
    piers.push({ i, s: C[i].s, x: C[i].x, z: C[i].z, h: hb, lengthAtSpringing: PIER_T, widthAtSpringing: 2 * W })

    for (const sgn of [-1, 1]) {
      const ref = refuge(i, sgn), z = (v) => sgn * v
      const bx = (soup, x0, x1, y0, y1, za, zb, o) => soup.box(Fp, x0, x1, y0, y1, Math.min(z(za), z(zb)), Math.max(z(za), z(zb)), o)
      // pilaster strip between the rings
      { // dressed stone in courses
        const yt = ref ? -1.82 : -1.32, nc = Math.round((yt - ySpr) / 0.48)
        for (let k = 0; k < nc; k++) bx(ash, -0.5, 0.5, ySpr + (yt - ySpr) * k / nc, ySpr + (yt - ySpr) * (k + 1) / nc - 0.012, W - 0.05, W + 0.2 + (k % 2) * 0.02, { col: ashlar(0.6 + 0.5 * R()), skip: [sgn > 0 ? 0 : 2], ...A })
      }
      if (ref) {
        for (let k = 0; k < 3; k++) bx(ash, -(0.6 + 0.2 * k), 0.6 + 0.2 * k, -1.82 + 0.3 * k, -1.52 + 0.3 * k, W - 0.05, W + 0.36 + 0.22 * k, { col: ashlar(0.95 + 0.04 * k), base: true, ...A })
        bx(ash, -1.16, 1.16, SC_BOT, SC_TOP, W - 0.05, W + 1.02, { col: ashlar(1), base: true, ...A })
        bx(mas, -1.1, 1.1, DECK, PAR_TOP, W + 0.62, W + 0.95, { col: stone(1.02), cap: false })
        bx(mas, -1.1, -0.8, DECK, PAR_TOP, PIN, W + 0.62, { col: stone(1.02), cap: false })
        bx(mas, 0.8, 1.1, DECK, PAR_TOP, PIN, W + 0.62, { col: stone(1.02), cap: false })
        bx(ash, -1.15, 1.15, PAR_TOP, COPE_TOP, W + 0.57, W + 1.0, { col: ashlar(1), ...A })
        bx(ash, -1.15, -0.75, PAR_TOP, COPE_TOP, PIN - 0.05, W + 0.57, { col: ashlar(1), ...A })
        bx(ash, 0.75, 1.15, PAR_TOP, COPE_TOP, PIN - 0.05, W + 0.57, { col: ashlar(1), ...A })
        const q0 = Fp(-1.1, 0, z(W + 0.8)), q1 = Fp(1.1, 0, z(W + 0.8)), q2 = Fp(-0.95, 0, z(W)), q3 = Fp(0.95, 0, z(W)), fc = Fp(0, 0, z(W + 0.1))
        chainBoxes(ctx.colliders, q0[0], q0[2], q1[0], q1[2], DECK, 1.5, 0.2, 1.2)
        chainBoxes(ctx.colliders, q2[0], q2[2], q0[0], q0[2], DECK, 1.5, 0.16, 0.5)
        chainBoxes(ctx.colliders, q3[0], q3[2], q1[0], q1[2], DECK, 1.5, 0.16, 0.5)
        ctx.floors.push({ min: [fc[0] - 0.6, fc[2] - 0.6], max: [fc[0] + 0.6, fc[2] + 0.6], y: DECK })
      } else {
        // weathered head of the pilaster, and a parapet pillar where the spans meet
        ash.hexa([Fp(-0.5, -1.32, z(W - 0.05)), Fp(0.5, -1.32, z(W - 0.05)), Fp(0.5, -1.32, z(W + 0.22)), Fp(-0.5, -1.32, z(W + 0.22))],
          [Fp(-0.5, -1.04, z(W - 0.05)), Fp(0.5, -1.04, z(W - 0.05)), Fp(0.5, -1.04, z(W + 0.02)), Fp(-0.5, -1.04, z(W + 0.02))], { col: ashlar(0.95), ...A })
        bx(mas, -0.36, 0.36, DECK, COPE_TOP + 0.02, PIN - 0.06, W + 0.07, { col: stone(1.02), cap: false })
        bx(ash, -0.43, 0.43, COPE_TOP + 0.02, COPE_TOP + 0.13, PIN - 0.12, W + 0.13, { col: ashlar(1), base: true, ...A })
      }
      // drain spouts beside the pilaster, with the stain they leave
      for (const x of [-0.95, 0.95]) {
        bx(ash, x - 0.055, x + 0.055, -1.5, -1.39, W - 0.02, W + 0.42, { col: [0.3, 0.24, 0.2], base: true, ...A })
        const st = (p) => { const t = (-1.45 - p[1]) / 5.2, c = stone(1)(p), m = 0.5 + 0.5 * t; return [c[0] * m, c[1] * m, c[2] * (m - 0.03)] }
        mas.face([Fp(x - 0.2, -6.6, z(W + 0.006)), Fp(x + 0.2, -6.6, z(W + 0.006)), Fp(x + 0.11, -1.45, z(W + 0.006)), Fp(x - 0.11, -1.45, z(W + 0.006))], { col: st, want: [Fp.ez[0] * sgn, 0, Fp.ez[2] * sgn] })
      }
    }
  }

  // ---- abutments --------------------------------------------------------------------------------------------------
  const AB_BACK = 7, abutments = []
  for (const end of [0, 1]) {
    const c = C[end ? NS : 0], hd = end ? spans[NS - 1].hd + Math.PI : spans[0].hd, F = frame(c.x, c.z, hd)
    const body = { col: stone(1), bands: 12, cols: 5, cap: false }
    mas.box(F, -AB_BACK, 0, BASE_Y, FIL_BOT, -W, W, { ...body, skip: [1] })
    mas.box(F, 0, PIER_T / 2, BASE_Y, ySpr - 0.4, -W, W, { ...body, skip: [3] })
    ash.box(F, -0.2, PIER_T / 2 + 0.13, ySpr - 0.4, ySpr, -W - 0.13, W + 0.13, { col: ashlar(1), base: true, ...A })
    ash.box(F, -0.14, PIER_T / 2 + 0.06, ySpr - 0.52, ySpr - 0.4, -W - 0.06, W + 0.06, { col: ashlar(0.92), cap: false, base: true, ...A })
    const dc = (p) => { const m = 0.9 + 0.12 * wobble(p[0], 0, p[2]); return [1.04 * m, 0.95 * m, 0.84 * m] }
    deck.face([F(-AB_BACK, DECK, -PIN), F(0, DECK, -PIN), F(0, DECK, PIN), F(-AB_BACK, DECK, PIN)], { col: dc, uv: 2.6, want: [0, 1, 0] })
    const f0 = F(-AB_BACK, 0, 0), f1 = F(0, 0, 0)
    stripFloors(ctx.floors, f0[0], f0[2], f1[0], f1[2], 2 * PIN - 0.1, DECK)
    stripFloors(ctx.floors, f0[0], f0[2], f1[0], f1[2], 3.0, -0.2)
    const wingEnds = []
    for (const sgn of [-1, 1]) {
      const z = (v) => sgn * v, out = [F.ez[0] * sgn, 0, F.ez[2] * sgn], inw = [-out[0], 0, -out[2]], up = [0, 1, 0], dn = [0, -1, 0], so = { col: ashlar(1), ...A }
      const bx = (soup, x0, x1, y0, y1, za, zb, o) => soup.box(F, x0, x1, y0, y1, Math.min(z(za), z(zb)), Math.max(z(za), z(zb)), o)
      const band = (soup, za, ya, zb, yb, o) => soup.quadSub(F(-AB_BACK, ya, z(za)), F(0, ya, z(za)), F(0, yb, z(zb)), F(-AB_BACK, yb, z(zb)), 4, 1, o)
      band(ash, W, FIL_BOT, W + 0.07, FIL_BOT, { ...so, want: dn }); band(ash, W + 0.07, FIL_BOT, W + 0.07, SC_BOT, { ...so, want: out })
      band(ash, W + 0.07, SC_BOT, W + 0.15, SC_BOT, { ...so, want: dn }); band(ash, W + 0.15, SC_BOT, W + 0.15, SC_TOP - 0.03, { ...so, want: out })
      band(ash, W + 0.15, SC_TOP - 0.03, W, SC_TOP, { ...so, want: up })
      band(mas, PIN, DECK, PIN, PAR_TOP, { col: stone(1.02), want: inw }); band(mas, W, DECK, W, PAR_TOP, { col: stone(1.02), want: out })
      band(ash, PIN - 0.05, PAR_TOP, PIN - 0.05, COPE_TOP, { ...so, want: inw }); band(ash, W + 0.05, PAR_TOP, W + 0.05, COPE_TOP, { ...so, want: out })
      band(ash, PIN - 0.05, COPE_TOP, W + 0.05, COPE_TOP, { ...so, want: up })
      // corner pilaster of the abutment, pillars on the parapet over it and at its landward end
      { const nc = Math.round((-1.32 - BASE_Y) / 0.48)
        for (let k = 0; k < nc; k++) bx(ash, -2.4, 0.45, BASE_Y + (-1.32 - BASE_Y) * k / nc, BASE_Y + (-1.32 - BASE_Y) * (k + 1) / nc - 0.012, W - 0.05, W + 0.2 + (k % 2) * 0.02, { col: ashlar(0.6 + 0.5 * R()), skip: [sgn > 0 ? 0 : 2], ...A }) }
      ash.hexa([F(-2.4, -1.32, z(W - 0.05)), F(0.45, -1.32, z(W - 0.05)), F(0.45, -1.32, z(W + 0.22)), F(-2.4, -1.32, z(W + 0.22))],
        [F(-2.4, -1.04, z(W - 0.05)), F(0.45, -1.04, z(W - 0.05)), F(0.45, -1.04, z(W + 0.02)), F(-2.4, -1.04, z(W + 0.02))], { col: ashlar(0.95), ...A })
      for (const x of [0, -AB_BACK + 0.45]) {
        const big = x < 0 ? 0.1 : 0
        bx(mas, x - 0.36 - big, x + 0.36 + big, DECK, COPE_TOP + 0.02 + big, PIN - 0.06 - big, W + 0.07 + big, { col: stone(1.02), cap: false })
        bx(ash, x - 0.43 - big, x + 0.43 + big, COPE_TOP + 0.02 + big, COPE_TOP + 0.14 + big, PIN - 0.12 - big, W + 0.13 + big, { col: ashlar(1), base: true, ...A })
      }
      const p0 = F(-AB_BACK - 0.4, 0, z(W + 0.02)), p1 = F(0, 0, z(W + 0.02))
      chainBoxes(ctx.colliders, p0[0], p0[2], p1[0], p1[2], DECK, 1.5, 0.27, 1.6)
      // wing wall: flares out and back at 35 degrees, its top falling with the embankment
      const ang = 35 * Math.PI / 180, ux = -Math.cos(ang), uz = sgn * Math.sin(ang), nx = Math.sin(ang), nz = sgn * Math.cos(ang), LEN = 12, TH = 0.9
      const a0 = [-AB_BACK, z(W)], a1 = [a0[0] + ux * LEN, a0[1] + uz * LEN], b0 = [a0[0] - nx * TH, a0[1] - nz * TH], b1 = [a1[0] - nx * TH, a1[1] - nz * TH]
      const yT0 = DECK - 0.2, yT1 = -7.2, yB = -18
      mas.hexa([F(a0[0], yB, a0[1]), F(a1[0], yB, a1[1]), F(b1[0], yB, b1[1]), F(b0[0], yB, b0[1])],
        [F(a0[0], yT0, a0[1]), F(a1[0], yT1, a1[1]), F(b1[0], yT1, b1[1]), F(b0[0], yT0, b0[1])], { col: stone(0.98), bands: 6, cols: 6, cap: false })
      const e = 0.07
      ash.hexa([F(a0[0] + nx * e, yT0, a0[1] + nz * e), F(a1[0] + nx * e + ux * e, yT1, a1[1] + nz * e + uz * e), F(b1[0] - nx * e + ux * e, yT1, b1[1] - nz * e + uz * e), F(b0[0] - nx * e, yT0, b0[1] - nz * e)],
        [F(a0[0] + nx * e, yT0 + 0.2, a0[1] + nz * e), F(a1[0] + nx * e + ux * e, yT1 + 0.2, a1[1] + nz * e + uz * e), F(b1[0] - nx * e + ux * e, yT1 + 0.2, b1[1] - nz * e + uz * e), F(b0[0] - nx * e, yT0 + 0.2, b0[1] - nz * e)],
        { col: ashlar(1), base: true, ...A })
      const we = F(a1[0], 0, a1[1]); wingEnds.push({ x: we[0], z: we[2], topY: yT1 + 0.2 })
    }
    const face = F(PIER_T / 2, 0, 0), back = F(-AB_BACK, 0, 0)
    abutments.push({ s: c.s, x: c.x, z: c.z, headingIntoViaduct: hd, springingFace: { x: face[0], z: face[2] }, landwardEnd: { x: back[0], z: back[2] }, halfWidth: W + 0.22, wingEnds })
  }

  // ---- pads for the catenary masts on the outside of the curve (the parent stands the masts) ---------------------------
  const mastPads = []
  for (let i = 0; i < 4; i++) {
    const s = s0 + 2 * P * i, q = pose('main', s), F = frame(q.x, q.z, q.h)
    ash.box(F, -0.62, 0.62, DECK, DECK + 0.1, 2.58, 3.82, { col: ashlar(0.9), ...A })
    const c = F(0, 0, 3.2); mastPads.push({ s, x: c[0], z: c[2] })
  }

  const mid = pose('main', (s0 + s1) / 2), cull = (m, d) => { group.add(m); ctx.cull(m, mid.x, mid.z, 110, d) }
  cull(mesh(mas.geometry(), M.masonry, { name: 'viaduct-masonry' }), 3500)
  cull(mesh(ash.geometry(), M.wall, { name: 'viaduct-ashlar' }), 3500)
  cull(mesh(deck.geometry(), M.ballast, { name: 'viaduct-deck', cast: false }), 1500)

  const info = {
    s0, s1, arches: NS, pitch: P, centreLineOffset: OFF,
    deckY: DECK, parapetTopY: COPE_TOP, parapetInner: PIN, halfWidth: W + 0.15, refugeHalfWidth: W + 1.02,
    crownSoffitY: CROWN, springingY: ySpr, archRadius: r, pierBaseY: BASE_Y, plinthTopY: PLINTH_TOP, pierBatter: { along: 1 / 40, across: 1 / 30 },
    piers, abutments, mastPads, triangles: mas.triangles + ash.triangles + deck.triangles,
  }
  return { group, info }
}
