// Sculpting kit of the people module: smooth organic forms as parametric grids (lofted tubes, deformed balls) written
// into one vertex stream with skin weights, so that a whole figure is one SkinnedMesh and one draw call.
// Every vertex carries: position, normal, uv (colour atlas), uv1 (bump heights, tiling), colour (linear), aMat =
// (roughness, bump strength, skin warmth, fuzz rim), aSel = which channel of the bump texture, 4 bones + weights.
import * as THREE from 'three'

export const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b] }
export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const gauss = (d2, r) => Math.exp(-d2 / (r * r))
/** the seat cushion under a SEAT-ANCHOR (y of its top at z in front of the backrest; src/train/coaches/seat.js CUSH with the
 * anchor at SEATREF): 1 cm under the anchor at the back, 1 cm over it near the front, then it rolls off */
export const cushionY = z => -0.01 + 0.02 * sstep(0.0, 0.36, z) - 0.07 * sstep(0.40, 0.48, z)
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
/** value noise 0..1; px, py, pz > 0 make it periodic in that axis */
export function noise3(x, y, z, px = 0, py = 0, pz = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf)
  const X = i => px ? ((i % px) + px) % px : i, Y = i => py ? ((i % py) + py) % py : i, Z = i => pz ? ((i % pz) + pz) % pz : i
  const x0 = X(xi), x1 = X(xi + 1), y0 = Y(yi), y1 = Y(yi + 1), z0 = Z(zi), z1 = Z(zi + 1)
  const a = lerp(lerp(h3(x0, y0, z0), h3(x1, y0, z0), u), lerp(h3(x0, y1, z0), h3(x1, y1, z0), u), v)
  const b = lerp(lerp(h3(x0, y0, z1), h3(x1, y0, z1), u), lerp(h3(x0, y1, z1), h3(x1, y1, z1), u), v)
  return lerp(a, b, w)
}
export function fbm(x, y, z, oct = 3) { let s = 0, a = 0.5, n = 0; for (let o = 0; o < oct; o++) { s += a * noise3(x, y, z); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5 } return s / n }
export const rnd = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/**
 * a smooth curve through rows [param, a, b, c, ...] (cubic Hermite, finite-difference tangents).
 * -> f(t, out) fills out[k] = value of column k + 1 and returns out
 */
export function curve(rows) {
  const n = rows.length, m = rows[0].length - 1
  const tan = rows.map((r, i) => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(n - 1, i + 1)], d = b[0] - a[0] || 1; return r.slice(1).map((_, k) => (b[k + 1] - a[k + 1]) / d) })
  return (t, out = []) => {
    let i = 0
    if (t <= rows[0][0]) { for (let k = 0; k < m; k++) out[k] = rows[0][k + 1]; return out }
    if (t >= rows[n - 1][0]) { for (let k = 0; k < m; k++) out[k] = rows[n - 1][k + 1]; return out }
    while (i < n - 2 && t > rows[i + 1][0]) i++
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0], s = (t - a[0]) / h, s2 = s * s, s3 = s2 * s
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2
    for (let k = 0; k < m; k++) out[k] = h00 * a[k + 1] + h10 * h * tan[i][k] + h01 * b[k + 1] + h11 * h * tan[i + 1][k]
    return out
  }
}

/** the skeleton: bones at joints, bind pose without rotations (so a bone's rotation is a rotation in the figure's axes) */
export class Rig {
  constructor() { this.bones = []; this.at = []; this.ix = {} }
  add(name, parent, p) {
    const b = new THREE.Bone(); b.name = name
    const i = this.bones.length; this.bones.push(b); this.at.push(p.slice()); this.ix[name] = i; this[name] = b
    if (parent != null) { const q = this.at[this.ix[parent]]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.bones[this.ix[parent]].add(b) } else b.position.set(p[0], p[1], p[2])
    b.userData.rest = b.position.clone()
    return i
  }
  pos(name) { return this.at[this.ix[name]] }
  skeleton() { this.bones[0].updateMatrixWorld(true); return new THREE.Skeleton(this.bones) }
}

const _v = new THREE.Vector3(), _n = new THREE.Vector3()
export class Sculpt {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.uv1 = []; this.col = []; this.mat = []; this.sel = []; this.si = []; this.sw = []; this.idx = []
    this.M = null
    this.P = { x: 0, y: 0, z: 0, u: 0, v: 0, s: 0, t: 0, r: 1, g: 1, b: 1, rough: 0.8, bump: 0, warm: 0, rim: 0, sel: 0, b0: 0, b1: 0, b2: 0, b3: 0, w0: 1, w1: 0, w2: 0, w3: 0 }
    this.def = { ...this.P }
  }
  get count() { return this.pos.length / 3 }
  get triangles() { return this.idx.length / 3 }
  /** defaults of the vertex record for what follows (colour as [r, g, b] linear under `c`, a single bone under `bone`) */
  set(d) { for (const k in d) { if (k === 'c') { this.def.r = d.c[0]; this.def.g = d.c[1]; this.def.b = d.c[2] } else if (k === 'bone') { this.def.b0 = d.bone; this.def.w0 = 1; this.def.b1 = this.def.b2 = this.def.b3 = 0; this.def.w1 = this.def.w2 = this.def.w3 = 0 } else this.def[k] = d[k] } return this }
  with(m, fn) { const o = this.M; this.M = o ? o.clone().multiply(m) : m; fn(); this.M = o }

  /**
   * a grid of (nu + 1) x (nv + 1) vertices: fn(u, v, P, i, j) fills the record P (u, v in 0..1).
   * closeU: column nu coincides with column 0. orient: the normals point away from this point (default: the centroid).
   */
  grid(nu, nv, fn, { closeU = false, orient = null, inward = false } = {}) {
    const P = this.P, W = nu + 1, H = nv + 1, base = this.count, pts = new Float32Array(W * H * 3)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      Object.assign(P, this.def); P.s = P.t = 0
      fn(i / nu, j / nv, P, i, j)
      if (closeU && i === nu) { const k = (j * W) * 3; P.x = pts[k]; P.y = pts[k + 1]; P.z = pts[k + 2] }
      const k = (j * W + i) * 3; pts[k] = P.x; pts[k + 1] = P.y; pts[k + 2] = P.z
      this.uv.push(P.u, P.v); this.uv1.push(P.s, P.t); this.col.push(P.r, P.g, P.b); this.mat.push(P.rough, P.bump, P.warm, P.rim); this.sel.push(P.sel)
      const ws = (P.w0 + P.w1 + P.w2 + P.w3) || 1
      this.si.push(P.b0, P.b1, P.b2, P.b3); this.sw.push(P.w0 / ws, P.w1 / ws, P.w2 / ws, P.w3 / ws)
    }
    // normals from the grid's own tangents; poles (a row collapsed to a point) take the mean of the next ring
    const nrm = new Float32Array(W * H * 3), bad = new Uint8Array(W * H)
    const at = (i, j) => (j * W + i) * 3
    let cx = 0, cy = 0, cz = 0
    for (let k = 0; k < W * H; k++) { cx += pts[k * 3]; cy += pts[k * 3 + 1]; cz += pts[k * 3 + 2] }
    cx /= W * H; cy /= W * H; cz /= W * H
    if (orient) { cx = orient[0]; cy = orient[1]; cz = orient[2] }
    let vote = 0
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const il = closeU ? (i === 0 ? nu - 1 : i - 1) : Math.max(0, i - 1), ir = closeU ? (i === nu ? 1 : i + 1) : Math.min(nu, i + 1)
      const a = at(il, j), b = at(ir, j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(nv, j + 1))
      const ux = pts[b] - pts[a], uy = pts[b + 1] - pts[a + 1], uz = pts[b + 2] - pts[a + 2], vx = pts[d] - pts[c], vy = pts[d + 1] - pts[c + 1], vz = pts[d + 2] - pts[c + 2]
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      const l = Math.hypot(x, y, z), k = at(i, j)
      if (l < 1e-11) { bad[j * W + i] = 1; continue }
      x /= l; y /= l; z /= l; nrm[k] = x; nrm[k + 1] = y; nrm[k + 2] = z
      vote += x * (pts[k] - cx) + y * (pts[k + 1] - cy) + z * (pts[k + 2] - cz)
    }
    for (let j = 0; j < H; j++) {
      let any = false; for (let i = 0; i < W; i++) if (bad[j * W + i]) any = true
      if (!any) continue
      let x = 0, y = 0, z = 0
      for (const jj of [j - 1, j + 1]) if (jj >= 0 && jj < H) for (let i = 0; i < W; i++) if (!bad[jj * W + i]) { const k = at(i, jj); x += nrm[k]; y += nrm[k + 1]; z += nrm[k + 2] }
      const l = Math.hypot(x, y, z) || 1
      for (let i = 0; i < W; i++) if (bad[j * W + i]) { const k = at(i, j); nrm[k] = x / l; nrm[k + 1] = y / l; nrm[k + 2] = z / l }
    }
    const flip = (vote < 0) !== inward, sg = flip ? -1 : 1, M = this.M
    for (let k = 0; k < W * H; k++) {
      _v.set(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]); _n.set(nrm[k * 3] * sg, nrm[k * 3 + 1] * sg, nrm[k * 3 + 2] * sg)
      if (M) { _v.applyMatrix4(M); _n.transformDirection(M) }
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z)
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1
      if (flip) this.idx.push(a, c, b, b, c, d); else this.idx.push(a, b, c, b, d, c)
    }
    return base
  }

  /**
   * a lofted tube through stations { p: [x, y, z], rx, ry, n? } (n = superellipse exponent, 2 = ellipse).
   * side: about where the frame's first axis points (rx along it); the second axis is side x tangent.
   * caps: 'round' | 'open'; fn(P, v, ang, info) is called for every vertex after its position is set
   * (v = 0..1 along the body, cap rows keep v = 0 or 1; info = { cx, cy, cz, cap: -1|0|1, row }); radial(v, ang) scales the radius.
   */
  tube(st, { side = [1, 0, 0], nu = 16, nv = 12, cap0 = 'round', cap1 = 'round', capLen = 0.7, nc = 4, fn = null, radial = null, orient = null } = {}) {
    // arc-length parametrised centre line
    const acc = [0]; for (let i = 1; i < st.length; i++) acc.push(acc[i - 1] + Math.hypot(st[i].p[0] - st[i - 1].p[0], st[i].p[1] - st[i - 1].p[1], st[i].p[2] - st[i - 1].p[2]))
    const L = acc[acc.length - 1] || 1
    const cv = curve(st.map((s, i) => [acc[i] / L, s.p[0], s.p[1], s.p[2], s.rx, s.ry ?? s.rx, s.n ?? 2]))
    const rows = [], o = [], o2 = []
    const frame = v => { cv(v, o); const e = 0.002; cv(Math.max(0, v - e), o2); const a = o2.slice(); cv(Math.min(1, v + e), o2); const t = new THREE.Vector3(o2[0] - a[0], o2[1] - a[1], o2[2] - a[2]).normalize(); return { c: [o[0], o[1], o[2]], rx: Math.max(1e-5, o[3]), ry: Math.max(1e-5, o[4]), n: o[5], T: t, v } }
    const body = []; for (let j = 0; j <= nv; j++) body.push(frame(j / nv))
    let X = new THREE.Vector3(side[0], side[1], side[2])
    for (const r of body) { X = X.clone().addScaledVector(r.T, -X.dot(r.T)).normalize(); r.X = X; r.Y = new THREE.Vector3().crossVectors(X, r.T) }
    const capRows = (r, sgn) => { const out = []; for (let k = 0; k < nc; k++) { const a = k / nc * Math.PI / 2, d = capLen * Math.min(r.rx, r.ry) * Math.cos(a); out.push({ ...r, c: [r.c[0] + sgn * r.T.x * d, r.c[1] + sgn * r.T.y * d, r.c[2] + sgn * r.T.z * d], k: Math.sin(a), cap: sgn }) } return out }
    if (cap0 === 'round') rows.push(...capRows(body[0], -1))
    rows.push(...body)
    if (cap1 === 'round') rows.push(...capRows(body[nv], 1).reverse())
    const info = { cx: 0, cy: 0, cz: 0, cap: 0, row: null }
    this.lastRows = rows
    return this.grid(nu, rows.length - 1, (u, vv, P, i, j) => {
      const r = rows[j], ang = u * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang), e = 2 / r.n
      const k = (r.k ?? 1) * (radial ? radial(r.v, ang) : 1)
      const ce = Math.sign(c) * Math.abs(c) ** e * r.rx * k, se = Math.sign(s) * Math.abs(s) ** e * r.ry * k
      P.x = r.c[0] + r.X.x * ce + r.Y.x * se; P.y = r.c[1] + r.X.y * ce + r.Y.y * se; P.z = r.c[2] + r.X.z * ce + r.Y.z * se
      P.s = u; P.t = r.v
      if (fn) { info.cx = r.c[0]; info.cy = r.c[1]; info.cz = r.c[2]; info.cap = r.cap ?? 0; info.row = r; fn(P, r.v, ang, info) }
    }, { closeU: true, orient })
  }

  /**
   * a ball about c with radii r = [rx, ry, rz], poles on the local Y axis; fn(P, dx, dy, dz) deforms (dx.. = unit
   * direction from the centre before deformation). u = 0.5 is the +Z meridian (the front).
   */
  ball(c, r, { nu = 24, nv = 16, fn = null, warpU = null, warpV = null, v0 = 0, v1 = 1, orient = null, inward = false } = {}) {
    return this.grid(nu, nv, (u, v, P) => {
      const uu = warpU ? warpU(u) : u, vv = lerp(v0, v1, warpV ? warpV(v) : v)
      const th = (uu - 0.5) * Math.PI * 2, ph = vv * Math.PI, sp = Math.sin(ph)
      const dx = sp * Math.sin(th), dy = Math.cos(ph), dz = sp * Math.cos(th)
      P.x = c[0] + r[0] * dx; P.y = c[1] + r[1] * dy; P.z = c[2] + r[2] * dz; P.s = uu; P.t = vv
      if (fn) fn(P, dx, dy, dz, uu, vv)
    }, { closeU: true, orient: orient ?? c, inward })
  }

  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n)
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('uv1', f(this.uv1, 2))
    g.setAttribute('color', f(this.col, 3)); g.setAttribute('aMat', f(this.mat, 4)); g.setAttribute('aSel', f(this.sel, 1))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4))
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1))
    g.computeBoundingSphere(); g.boundingSphere.radius *= 1.35; g.computeBoundingBox()
    return g
  }
}

/** skin weights of a vertex: one bone, or a blend of two */
export const one = (P, a) => { P.b0 = a; P.w0 = 1; P.b1 = P.b2 = P.b3 = 0; P.w1 = P.w2 = P.w3 = 0 }
export const two = (P, a, b, t) => { P.b0 = a; P.w0 = 1 - t; P.b1 = b; P.w1 = t; P.b2 = P.b3 = 0; P.w2 = P.w3 = 0 }
export const paint = (P, c) => { P.r = c[0]; P.g = c[1]; P.b = c[2] }
export const tint = (P, c, t) => { P.r += (c[0] - P.r) * t; P.g += (c[1] - P.g) * t; P.b += (c[2] - P.b) * t }

/**
 * two-bone reach: joint S, target W, lengths a, b, pole = the way the middle joint bends. Fills E (the middle joint)
 * and returns the reachable end point in W (clamped to the chain's length).
 */
const _d = new THREE.Vector3(), _p = new THREE.Vector3()
export function reach(S, W, a, b, pole, E) {
  _d.subVectors(W, S); let d = _d.length()
  const max = (a + b) * 0.999; if (d > max) { _d.multiplyScalar(max / d); d = max; W.copy(S).add(_d) }
  _d.divideScalar(d || 1)
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x))
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize()
  E.copy(S).addScaledVector(_d, x).addScaledVector(_p, h)
  return W
}
