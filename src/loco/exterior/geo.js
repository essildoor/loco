// Geometry accumulator for the exterior: everything static is merged into a few big meshes.
// Vertex attributes: position, normal, color (linear rgb), pbr (roughness, metalness), optional uv.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _m = new THREE.Matrix4()
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion()
const _col = new THREE.Color(), colCache = new Map()

export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
/** piecewise linear: keys [[x, y], ...] ascending in x */
export function pl(x, keys) {
  if (x <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]) { const a = keys[i - 1], b = keys[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) }
  return keys[keys.length - 1][1]
}
/** hex (sRGB) or [r,g,b] linear -> [r,g,b] linear */
export function rgb(c) {
  if (Array.isArray(c)) return c
  let r = colCache.get(c)
  if (!r) { _col.setHex(c); r = [_col.r, _col.g, _col.b]; colCache.set(c, r) }
  return r
}
export const mat4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz))

export class Geo {
  constructor(withUv = false) {
    this.p = []; this.n = []; this.c = []; this.q = []; this.i = []; this.uv = withUv ? [] : null
    this.m = new THREE.Matrix4(); this.stack = []
  }
  get vcount() { return this.p.length / 3 }
  get tris() { return this.i.length / 3 }
  push(m) { this.stack.push(this.m.clone()); this.m.multiply(m); return this }
  pop() { this.m.copy(this.stack.pop()); return this }
  /** run fn with an extra local transform */
  with(m, fn) { this.push(m); fn(this); this.pop(); return this }

  /** append a three BufferGeometry (consumed). lm: local matrix applied first. */
  add(geom, col, rough = 0.6, metal = 0, lm) {
    const M = lm ? _m.multiplyMatrices(this.m, lm) : _m.copy(this.m)
    const flip = M.determinant() < 0
    _nm.getNormalMatrix(M)
    const pos = geom.attributes.position, nor = geom.attributes.normal, idx = geom.index
    const base = this.vcount, c = rgb(col)
    for (let k = 0; k < pos.count; k++) {
      _v.fromBufferAttribute(pos, k).applyMatrix4(M); this.p.push(_v.x, _v.y, _v.z)
      _n.fromBufferAttribute(nor, k).applyMatrix3(_nm).normalize(); this.n.push(_n.x, _n.y, _n.z)
      this.c.push(c[0], c[1], c[2]); this.q.push(rough, metal)
      if (this.uv) this.uv.push(0, 0)
    }
    const nI = idx ? idx.count : pos.count
    for (let k = 0; k < nI; k += 3) {
      const a = idx ? idx.getX(k) : k, b = idx ? idx.getX(k + 1) : k + 1, d = idx ? idx.getX(k + 2) : k + 2
      if (flip) this.i.push(base + a, base + d, base + b); else this.i.push(base + a, base + b, base + d)
    }
    geom.dispose()
    return this
  }

  _vert(p, n, c, rough, metal, u, v) {
    _v.set(p[0], p[1], p[2]).applyMatrix4(this.m); this.p.push(_v.x, _v.y, _v.z)
    _n.set(n[0], n[1], n[2]).transformDirection(this.m); this.n.push(_n.x, _n.y, _n.z)
    this.c.push(c[0], c[1], c[2]); this.q.push(rough, metal)
    if (this.uv) this.uv.push(u || 0, v || 0)
  }
  /** quad with per-vertex normals; a,b,c,d counter-clockwise seen from the front. uvs optional [[u,v] x4] */
  quadN(a, b, c, d, na, nb, nc, nd, col, rough = 0.6, metal = 0, uvs) {
    const k = this.vcount, cc = rgb(col), flip = this.m.determinant() < 0
    this._vert(a, na, cc, rough, metal, uvs?.[0][0], uvs?.[0][1]); this._vert(b, nb, cc, rough, metal, uvs?.[1][0], uvs?.[1][1])
    this._vert(c, nc, cc, rough, metal, uvs?.[2][0], uvs?.[2][1]); this._vert(d, nd, cc, rough, metal, uvs?.[3][0], uvs?.[3][1])
    if (flip) this.i.push(k, k + 2, k + 1, k, k + 3, k + 2); else this.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    return this
  }
  /** flat quad, normal from winding */
  quad(a, b, c, d, col, rough, metal, uvs) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); _c.crossVectors(_a, _b)
    if (_c.lengthSq() < 1e-14) { _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _c.crossVectors(_a, _b) }
    _c.normalize(); const n = [_c.x, _c.y, _c.z]
    return this.quadN(a, b, c, d, n, n, n, n, col, rough, metal, uvs)
  }
  /** flat quad wound so that its normal points along `want` */
  quadTo(a, b, c, d, want, col, rough, metal) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); _c.crossVectors(_a, _b)
    if (_c.x * want[0] + _c.y * want[1] + _c.z * want[2] < 0) return this.quad(a, d, c, b, col, rough, metal)
    return this.quad(a, b, c, d, col, rough, metal)
  }
  tri(a, b, c, col, rough = 0.6, metal = 0) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _c.crossVectors(_a, _b).normalize()
    const n = [_c.x, _c.y, _c.z], k = this.vcount, cc = rgb(col), flip = this.m.determinant() < 0
    this._vert(a, n, cc, rough, metal); this._vert(b, n, cc, rough, metal); this._vert(c, n, cc, rough, metal)
    if (flip) this.i.push(k, k + 2, k + 1); else this.i.push(k, k + 1, k + 2)
    return this
  }

  /** box centred at x,y,z. o: { r: edge radius, rx, ry, rz } */
  box(sx, sy, sz, x, y, z, col, rough, metal, o = {}) {
    const r = o.r ?? Math.min(0.006, Math.min(sx, sy, sz) * 0.2)
    const g = r > 0 ? new RoundedBoxGeometry(sx, sy, sz, o.seg ?? 1, r) : new THREE.BoxGeometry(sx, sy, sz)
    return this.add(g, col, rough, metal, mat4(x, y, z, o.rx, o.ry, o.rz))
  }
  /** cylinder / cone from point a to point b */
  cylAB(a, b, r0, r1, col, rough, metal, seg = 16, open = false) {
    _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]); _c.subVectors(_b, _a); const len = _c.length(); _c.divideScalar(len)
    _q.setFromUnitVectors(_v.set(0, 1, 0), _c)
    const lm = new THREE.Matrix4().compose(_a.clone().addScaledVector(_c, len / 2), _q.clone(), new THREE.Vector3(1, 1, 1))
    return this.add(new THREE.CylinderGeometry(r1, r0, len, seg, 1, open), col, rough, metal, lm)
  }
  /** cylinder centred at x,y,z along an axis */
  cyl(r, len, axis, x, y, z, col, rough, metal, seg = 20, open = false) {
    const h = len / 2
    const a = axis === 'x' ? [x - h, y, z] : axis === 'y' ? [x, y - h, z] : [x, y, z - h]
    const b = axis === 'x' ? [x + h, y, z] : axis === 'y' ? [x, y + h, z] : [x, y, z + h]
    return this.cylAB(a, b, r, r, col, rough, metal, seg, open)
  }
  sphere(r, x, y, z, col, rough, metal, seg = 12) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), col, rough, metal, mat4(x, y, z)) }
  /** smooth tube through points [[x,y,z],...] */
  tube(pts, r, col, rough, metal, o = {}) {
    const vs = pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))
    const curve = o.straight ? polyCurve(vs) : new THREE.CatmullRomCurve3(vs, !!o.closed, 'centripetal')
    const g = new THREE.TubeGeometry(curve, o.seg ?? Math.max(8, pts.length * 6), r, o.radial ?? 8, !!o.closed)
    this.add(g, col, rough, metal)
    if (o.caps !== false && !o.closed) { this.sphere(r, ...pts[0], col, rough, metal, 8); this.sphere(r, ...pts[pts.length - 1], col, rough, metal, 8) }
    return this
  }
  /** helical coil spring along +Y from y0 to y1, centred at x,z */
  spring(x, z, y0, y1, R, wire, turns, col, rough, metal, radial = 7, segPerTurn = 18) {
    const pts = [], n = Math.round(turns * segPerTurn), h = y1 - y0 - 2 * wire
    for (let k = 0; k <= n; k++) {
      const t = k / n, a = t * turns * Math.PI * 2
      // closed (flattened) end coils
      const e = Math.min(1, Math.min(t, 1 - t) * turns), tt = t + (e < 1 ? (t < 0.5 ? -1 : 1) * 0 : 0)
      const yy = y0 + wire + h * smoothEnds(tt, turns)
      pts.push(new THREE.Vector3(x + Math.cos(a) * R, yy, z + Math.sin(a) * R))
    }
    const g = new THREE.TubeGeometry(polyCurve(pts), n, wire, radial, false)
    return this.add(g, col, rough, metal)
  }
  /**
   * surface of revolution about the local Y axis. profile [[r, y], ...]; corners sharper than `crease` rad stay hard.
   * lm: local matrix (e.g. to lay the axis along X). The profile should run so that the outside is on its left
   * when walking it with +Y up and r to the right, i.e. bottom-outside-top order gives outward normals.
   */
  lathe(profile, seg, col, rough, metal, lm, crease = 0.6) {
    if (lm) this.push(lm)
    const n = profile.length, cc = rgb(col), flip = this.m.determinant() < 0
    // segment normals (in the r-y plane): for direction (dr, dy) outward normal = (dy, -dr)
    const sn = []
    for (let k = 0; k < n - 1; k++) { const dr = profile[k + 1][0] - profile[k][0], dy = profile[k + 1][1] - profile[k][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]) }
    for (let k = 0; k < n - 1; k++) {
      // vertex normals at both ends of this segment: averaged with the neighbour when the corner is soft
      const nn = [sn[k], sn[k]]
      for (let e = 0; e < 2; e++) {
        const o = e === 0 ? k - 1 : k + 1
        if (o >= 0 && o < n - 1) {
          const d = sn[k][0] * sn[o][0] + sn[k][1] * sn[o][1]
          if (d > Math.cos(crease)) { const ax = sn[k][0] + sn[o][0], ay = sn[k][1] + sn[o][1], l = Math.hypot(ax, ay); nn[e] = [ax / l, ay / l] }
        }
      }
      const col2 = profile[k][2] !== undefined ? rgb(profile[k][2]) : cc
      const r2 = profile[k][3] ?? rough, m2 = profile[k][4] ?? metal
      const base = this.vcount
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a)
        for (let e = 0; e < 2; e++) {
          const pr = profile[k + e]
          this._vert([pr[0] * ca, pr[1], pr[0] * sa], [nn[e][0] * ca, nn[e][1], nn[e][0] * sa], col2, r2, m2)
        }
      }
      for (let s = 0; s < seg; s++) {
        const a = base + s * 2, b = a + 1, c = a + 3, d = a + 2
        if (flip) this.i.push(a, c, b, a, d, c); else this.i.push(a, b, c, a, c, d)
      }
    }
    if (lm) this.pop()
    return this
  }
  /** extruded polygon: pts [[x,y],...] in the local XY plane, extruded along +Z by depth (from z = 0) */
  extrude(pts, depth, col, rough, metal, lm, o = {}) {
    const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])))
    if (o.holes) for (const h of o.holes) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))
    const bev = o.bevel ?? 0.004
    let g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bev, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 1, bevelOffset: -bev, curveSegments: 8 })
    g.translate(0, 0, bev)
    g.deleteAttribute('uv')
    const g2 = toCreasedNormals(g, o.crease ?? 0.5); if (g2 !== g) g.dispose(); g = g2
    return this.add(g, col, rough, metal, lm)
  }
  /** torus (ring) about an axis */
  torus(R, r, axis, x, y, z, col, rough, metal, seg = 24, radial = 8) {
    const lm = mat4(x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0)
    return this.add(new THREE.TorusGeometry(R, r, radial, seg), col, rough, metal, lm)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.q, 2))
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.vcount > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1))
    g.computeBoundingSphere(); g.computeBoundingBox()
    return g
  }
  mesh(material, name, tags) {
    const m = new THREE.Mesh(this.geometry(), material)
    m.castShadow = m.receiveShadow = true
    if (name) m.name = name
    if (tags) Object.assign(m.userData, tags)
    return m
  }
}

function smoothEnds(t, turns) {
  // pitch goes to zero over the first and last 3/4 turn (closed and ground ends)
  const e = 0.75 / turns
  const f = x => x < e ? x * x / (2 * e) : x > 1 - e ? 1 - e - (1 - x) * (1 - x) / (2 * e) + (0) : x - e / 2
  return f(t) / (1 - e)
}
function polyCurve(vs) {
  const c = new THREE.CurvePath()
  for (let k = 0; k < vs.length - 1; k++) c.add(new THREE.LineCurve3(vs[k], vs[k + 1]))
  return c
}

/** tag an object for the systems contract */
export function tag(obj, system, part) { obj.userData.system = system; obj.userData.part = part; obj.name = part; return obj }
export function shell(obj, name) { obj.userData.shell = true; if (name) obj.name = name; return obj }
