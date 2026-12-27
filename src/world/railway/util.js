// Geometry helpers for the railway builders: coloured primitive parts that merge into one BufferGeometry,
// and a profile sweep (rails, ballast, wires) along arbitrary station lists.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3()
const _c = new THREE.Color()

/** Give a geometry a constant vertex colour (keeps it mergeable with the others). */
export function paint(geo, color) {
  _c.set(color)
  const n = geo.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return geo
}

/** Transform helper: position [x,y,z], rotation [rx,ry,rz] (XYZ euler), scale. */
export function place(geo, pos = [0, 0, 0], rot = null, scale = null) {
  _p.set(pos[0], pos[1], pos[2])
  if (rot) _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')); else _q.identity()
  if (scale) _s.set(scale[0], scale[1], scale[2]); else _s.set(1, 1, 1)
  geo.applyMatrix4(_m.compose(_p, _q, _s))
  return geo
}

/** Box with centre at pos. uv: scale the uvs to metres / uvScale (so textures keep their real size). */
export function box(w, h, d, pos, color = 0xffffff, rot = null, uvScale = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  if (uvScale) {
    // faces in BoxGeometry order: +x, -x, +y, -y, +z, -z (4 verts each)
    const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / uvScale, uv.getY(k) * dims[f][1] / uvScale) }
  }
  paint(g, color)
  return place(g, pos, rot)
}

/** Vertical cylinder (axis Y) centred at pos. */
export function cyl(r, h, pos, color = 0xffffff, sides = 10, rot = null, rTop = null) {
  const g = new THREE.CylinderGeometry(rTop ?? r, r, h, sides, 1, false)
  paint(g, color)
  return place(g, pos, rot)
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0)
/** Tube (closed cylinder) between two points. */
export function rod(a, b, r, color = 0xffffff, sides = 6, open = false) {
  _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]); _d.subVectors(_b, _a)
  const len = _d.length()
  const g = new THREE.CylinderGeometry(r, r, len, sides, 1, open)
  paint(g, color)
  _q.setFromUnitVectors(_up, _d.normalize())
  _p.addVectors(_a, _b).multiplyScalar(0.5)
  g.applyMatrix4(_m.compose(_p, _q, _s.set(1, 1, 1)))
  return g
}

/** A polyline of rods (bent bar). */
export function bar(points, r, color, sides = 5) {
  const out = []
  for (let i = 0; i < points.length - 1; i++) out.push(rod(points[i], points[i + 1], r, color, sides, false))
  return out
}

/** Flat quad from 4 corners (a,b,c,d counter-clockwise seen from the front), uv in metres / uvScale along its sides. */
export function quad(a, b, c, d, color = 0xffffff, uv = [0, 0, 1, 1]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...a, ...b, ...c, ...d]), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]]), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.computeVertexNormals()
  return paint(g, color)
}

/** Prism: extrude a 2D polygon [[x,y]...] (counter-clockwise in x/y) along z from z0 to z1. */
export function prism(poly, z0, z1, color = 0xffffff, uvScale = 1) {
  const sh = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1])))
  const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false })
  g.translate(0, 0, z0)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / uvScale, uv.getY(i) / uvScale)
  return paint(g, color)
}

/** Merge parts (arrays may be nested) into one geometry. All parts must come from the helpers above. */
export function merge(parts) {
  const all = parts.flat(Infinity).filter(Boolean)
  const extra = ['day', 'lamp'].filter(k => all.some(g => g.attributes[k]))   // per-vertex light of tunnel geometry survives the merge
  const flat = all.map(g => {
    for (const k of extra) if (!g.attributes[k]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
    if (!g.attributes.color) paint(g, 0xffffff)
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    if (!g.attributes.normal) g.computeVertexNormals()
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'day', 'lamp'].includes(k)) g.deleteAttribute(k)
    return g.index ? g : toIndexed(g)
  })
  const out = mergeGeometries(flat, false)
  for (const g of flat) g.dispose()
  return out
}
function toIndexed(g) { const n = g.attributes.position.count, idx = new Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(idx); return g }

export function mesh(geo, mat, { cast = true, receive = true, name = '' } = {}) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = cast; m.receiveShadow = receive; m.name = name
  m.matrixAutoUpdate = false; m.updateMatrix()
  return m
}

// ---------------------------------------------------------------------------------------------------------------
// Profile sweep.
// A profile is a list of strips. A strip is a polyline in the cross-section plane (x = to the right of the direction
// of travel, y = up), listed COUNTER-CLOCKWISE around the solid when looking along the direction of travel, with
// smooth shading inside the strip and a hard edge between strips. Point: [x, y, u] (u = texture coordinate across).
// A station: { x, y, z, rx, rz, v }  = position of the profile origin, the unit "right" vector (horizontal), and the
// texture coordinate along. Optional per-station colour {r,g,b} and scale `w` (multiplies profile x; for tapers).

export function stripNormals(pts) {
  const n = pts.length, out = []
  for (let i = 0; i < n; i++) {
    let nx = 0, ny = 0
    if (i > 0) { const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], l = Math.hypot(dx, dy) || 1; nx += dy / l; ny += -dx / l }
    if (i < n - 1) { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; nx += dy / l; ny += -dx / l }
    const l = Math.hypot(nx, ny) || 1
    out.push([nx / l, ny / l])
  }
  return out
}

export function sweep(strips, stations, { mirror = false, worldUV = 0, color = null, caps = false } = {}) {
  let nv = 0, nq = 0
  for (const s of strips) { nv += s.length; nq += s.length - 1 }
  const ns = stations.length
  const pos = new Float32Array(nv * ns * 3), nor = new Float32Array(nv * ns * 3), uv = new Float32Array(nv * ns * 2)
  const col = new Float32Array(nv * ns * 3)
  const idx = new Uint32Array(nq * (ns - 1) * 6)
  const sx = mirror ? -1 : 1
  let o = 0, io = 0, base = 0
  const c = color ? _c.set(color) : null
  for (const strip of strips) {
    const nrm = stripNormals(strip), n = strip.length
    for (let i = 0; i < ns; i++) {
      const st = stations[i], w = st.w ?? 1
      for (let j = 0; j < n; j++) {
        const p = strip[j], x = p[0] * sx * w + (st.dx ?? 0), y = p[1]
        const k = o * 3
        pos[k] = st.x + st.rx * x; pos[k + 1] = (st.y ?? 0) + y; pos[k + 2] = st.z + st.rz * x
        const nx = nrm[j][0] * sx, ny = nrm[j][1]
        nor[k] = st.rx * nx; nor[k + 1] = ny; nor[k + 2] = st.rz * nx
        if (worldUV) { uv[o * 2] = pos[k] / worldUV; uv[o * 2 + 1] = pos[k + 2] / worldUV } else { uv[o * 2] = p[2] ?? 0; uv[o * 2 + 1] = st.v ?? 0 }
        const pc = p[3], sc = st.c
        let r = 1, g = 1, b = 1
        if (c) { r = c.r; g = c.g; b = c.b }
        if (pc) { r *= pc[0]; g *= pc[1]; b *= pc[2] }
        if (sc) { r *= sc; g *= sc; b *= sc }
        col[k] = r; col[k + 1] = g; col[k + 2] = b
        o++
      }
    }
    for (let i = 0; i < ns - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = base + i * n + j, b = a + 1, a2 = a + n, b2 = a2 + 1
      if (mirror) { idx[io++] = a; idx[io++] = b; idx[io++] = a2; idx[io++] = b; idx[io++] = b2; idx[io++] = a2 }
      else { idx[io++] = a; idx[io++] = a2; idx[io++] = b; idx[io++] = b; idx[io++] = a2; idx[io++] = b2 }
    }
    base += n * ns
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  if (caps) return merge([g, cap(strips, stations[0], sx, true, color), cap(strips, stations[ns - 1], sx, false, color)])
  return g
}

/** End cap of a swept profile (fan around the centroid; fine for convex-ish profiles like a rail). */
function cap(strips, st, sx, start, color) {
  const pts = []
  for (const s of strips) for (const p of s) pts.push(p)
  const n = pts.length, pos = new Float32Array((n + 1) * 3), w = st.w ?? 1
  let cx = 0, cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= n; cy /= n
  const put = (i, x, y) => { x = x * sx * w + (st.dx ?? 0); pos[i * 3] = st.x + st.rx * x; pos[i * 3 + 1] = (st.y ?? 0) + y; pos[i * 3 + 2] = st.z + st.rz * x }
  put(0, cx, cy)
  for (let i = 0; i < n; i++) put(i + 1, pts[i][0], pts[i][1])
  const idx = []
  for (let i = 0; i < n; i++) { const a = 1 + i, b = 1 + (i + 1) % n; if (start !== (sx < 0)) idx.push(0, a, b); else idx.push(0, b, a) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const uv = new Float32Array((n + 1) * 2).fill(0.8)
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return paint(g, color ?? 0xffffff)
}

/** Instanced mesh from a list of Matrix4. */
export function instanced(geo, mat, matrices, { cast = false, receive = true, name = '' } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, matrices.length)
  for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i])
  im.instanceMatrix.needsUpdate = true
  im.castShadow = cast; im.receiveShadow = receive; im.name = name
  im.matrixAutoUpdate = false
  im.computeBoundingSphere(); im.computeBoundingBox()
  return im
}

/** Matrix for something standing on the track frame: origin at (x,z), local +X = direction of travel h, +Z = right. */
export function poseMatrix(x, y, z, h, out = new THREE.Matrix4()) {
  const c = Math.cos(h), s = Math.sin(h)
  // columns: X axis = (c,0,s), Y = (0,1,0), Z = (-s,0,c)
  return out.set(c, 0, -s, x, 0, 1, 0, y, s, 0, c, z, 0, 0, 0, 1)
}

/** Deterministic random. */
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

export function canvasTexture(w, h, draw, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = aniso
  return t
}

/** Quad whose winding is chosen so that it faces along `want` ([nx,ny,nz]). uvRect as in quad(). */
export function quadFacing(a, b, c, d, want, color = 0xffffff, uv = [0, 0, 1, 1]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
  return (nx * want[0] + ny * want[1] + nz * want[2] >= 0) ? quad(a, b, c, d, color, uv) : quad(a, d, c, b, color, [uv[0], uv[1], uv[2], uv[3]])
}

/** Grid surface from rows of points [{x,y,z,c:[r,g,b]}] (rows along, columns across), facing up, world-planar uv. */
export function gridSurface(rows, worldUV) {
  const nr = rows.length, nc = rows[0].length
  const pos = new Float32Array(nr * nc * 3), col = new Float32Array(nr * nc * 3), uv = new Float32Array(nr * nc * 2), idx = []
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const p = rows[i][j], k = i * nc + j
    pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z
    const c = p.c ?? [1, 1, 1]; col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2]
    uv[k * 2] = p.x / worldUV; uv[k * 2 + 1] = p.z / worldUV
  }
  // orientation from the first cell
  const a = rows[0][0], b = rows[1][0], c = rows[0][nc - 1]
  const up = ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) >= 0
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) {
    const k = i * nc + j, k2 = k + nc
    if (up) idx.push(k, k2, k + 1, k + 1, k2, k2 + 1); else idx.push(k, k + 1, k2, k + 1, k2 + 1, k2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// ---- walkable strips and blocking lines for rotated things (the contract wants axis-aligned boxes) -----------------
/** Floors for a straight strip: centre line from (ax, az) to (bx, bz), `width` wide, top at y. Overlapping squares. */
export function stripFloors(floors, ax, az, bx, bz, width, y) {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (len || 1), uz = (bz - az) / (len || 1)
  const e = (width / 2) / (Math.abs(ux) + Math.abs(uz))            // half side of a square that stays inside the strip
  if (Math.abs(ux) > 0.9995 || Math.abs(uz) > 0.9995) {             // axis-aligned: one exact box
    const hx = Math.abs(ux) > 0.5 ? 0 : width / 2, hz = Math.abs(ux) > 0.5 ? width / 2 : 0
    floors.push({ min: [Math.min(ax, bx) - hx, Math.min(az, bz) - hz], max: [Math.max(ax, bx) + hx, Math.max(az, bz) + hz], y })
    return
  }
  const n = Math.max(1, Math.ceil((len - 2 * e) / e))
  for (let i = 0; i <= n; i++) { const t = e + (len - 2 * e) * i / n, cx = ax + ux * t, cz = az + uz * t; floors.push({ min: [cx - e, cz - e], max: [cx + e, cz + e], y }) }
}
/** A blocking line (wall, railing, truss) from (ax, az) to (bx, bz) as a chain of small boxes. */
export function lineColliders(colliders, ax, az, bx, bz, y0, y1, r = 0.15) {
  const len = Math.hypot(bx - ax, bz - az)
  if (Math.abs(bx - ax) < 0.01 || Math.abs(bz - az) < 0.01) { colliders.push({ min: [Math.min(ax, bx) - r, y0, Math.min(az, bz) - r], max: [Math.max(ax, bx) + r, y1, Math.max(az, bz) + r] }); return }
  const n = Math.max(1, Math.ceil(len / 0.6))
  for (let i = 0; i < n; i++) {
    const x0 = ax + (bx - ax) * i / n, x1 = ax + (bx - ax) * (i + 1) / n, z0 = az + (bz - az) * i / n, z1 = az + (bz - az) * (i + 1) / n
    colliders.push({ min: [Math.min(x0, x1) - r, y0, Math.min(z0, z1) - r], max: [Math.max(x0, x1) + r, y1, Math.max(z0, z1) + r] })
  }
}
/** Give every vertex the same colour multiplier [r, g, b] (after paint / box, for textured materials). */
export function tint(g, t) { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, t[0], t[1], t[2]); return g }
