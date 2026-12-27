// Small geometry helpers for the cab builder: matrices, a per-material geometry batch, box-projected UVs.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z)

/** A rigid transform: translate (x,y,z), rotate (rx,ry,rz) in the given Euler order. */
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
  return new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, order)), V3(1, 1, 1))
}
export const mul = (...ms) => ms.reduce((a, b) => a.clone().multiply(b))

/**
 * The canonical "panel frame" used for everything mounted on the desk: local +X = the viewer's right,
 * +Y = up the panel (on the horizontal desk top: away from the driver), +Z = out of the surface towards the viewer.
 */
const FLAT = new THREE.Matrix4().makeBasis(V3(-1, 0, 0), V3(0, 0, 1), V3(0, 1, 0))
/** Frame on a horizontal surface at (x, y, z), turned by `yaw` (rad, + = the viewer stands further to the right). */
export const frameFlat = (x, y, z, yaw = 0) => mul(M(x, y, z, 0, yaw, 0), FLAT)
/** Frame on a surface facing a viewer who looks along heading `yaw` (0 = looking +Z), leaning back by `tilt`. */
export const frameFacing = (x, y, z, yaw = 0, tilt = 0) => M(x, y, z, -tilt, Math.PI + yaw, 0, 'YXZ')

export function rbox(w, h, d, r = 0.004, seg = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)
  return new RoundedBoxGeometry(w, h, d, seg, r)
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
/** Cylinder with its axis along local +Z (out of a panel), base at z = 0. */
export function cylZ(r0, r1, h, seg = 20) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg)
  g.rotateX(Math.PI / 2); g.translate(0, 0, h / 2)
  return g
}
/** Lathe profile [[r, z], ...] around local +Z. */
export function latheZ(profile, seg = 24) {
  const g = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg)
  g.rotateX(Math.PI / 2)
  return g
}

/** A plan polygon [[x, z], ...] with rounded corners (radius r, or per-point third element), as a THREE.Shape in (x, -z). */
export function planShape(pts, r = 0) {
  const s = new THREE.Shape(), n = pts.length
  const P = pts.map(p => ({ x: p[0], y: -p[1], r: p[2] ?? r }))
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n]
    const l1 = Math.hypot(a.x - b.x, a.y - b.y), l2 = Math.hypot(c.x - b.x, c.y - b.y)
    const rr = Math.min(b.r, l1 / 2.01, l2 / 2.01)
    if (rr < 1e-4) { i === 0 ? s.moveTo(b.x, b.y) : s.lineTo(b.x, b.y); continue }
    const p1 = { x: b.x + (a.x - b.x) / l1 * rr, y: b.y + (a.y - b.y) / l1 * rr }
    const p2 = { x: b.x + (c.x - b.x) / l2 * rr, y: b.y + (c.y - b.y) / l2 * rr }
    i === 0 ? s.moveTo(p1.x, p1.y) : s.lineTo(p1.x, p1.y)
    s.quadraticCurveTo(b.x, b.y, p2.x, p2.y)
  }
  s.closePath()
  return s
}
/** Extrude a plan polygon vertically from y0 to y1; `bevel` rounds the top and bottom edges. Result in loco axes. */
export function extrudePlan(pts, y0, y1, { r = 0, bevel = 0, holes = null, curveSegments = 6 } = {}) {
  const shape = pts instanceof THREE.Shape ? pts : planShape(pts, r)
  if (holes) for (const h of holes) shape.holes.push(planShape(h.pts ?? h, h.r ?? 0))
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
    bevelSegments: 3, curveSegments,
  })
  g.rotateX(-Math.PI / 2)        // shape (x, -z) + depth  ->  (x, depth, z)
  g.translate(0, y0 + bevel, 0)
  return g
}
/** Extrude a shape drawn in the (z, y) side view across X from x0 to x1. */
export function extrudeSide(shape, x0, x1, holes) {
  if (Array.isArray(shape)) { const s = new THREE.Shape(); shape.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); shape = s }
  if (holes) for (const h of holes) { const p = new THREE.Path(); h.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); shape.holes.push(p) }
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.abs(x1 - x0), bevelEnabled: false })
  g.rotateY(-Math.PI / 2)        // (z, y, depth) -> x = -depth, z = z
  g.translate(Math.max(x0, x1), 0, 0)
  return g
}
/** Extrude a shape drawn in the (x, y) front view along Z from z0 to z1. */
export function extrudeFront(pts, z0, z1, holes) {
  const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath()
  if (holes) for (const h of holes) { const p = new THREE.Path(); h.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); s.holes.push(p) }
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.abs(z1 - z0), bevelEnabled: false })
  g.translate(0, 0, Math.min(z0, z1))
  return g
}

function boxUV(g, s) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s)
    else if (ax >= az) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s)
    else uv.setXY(i, p.getX(i) * s, p.getY(i) * s)
  }
}

function clean(geo, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone()
  if (matrix) g.applyMatrix4(matrix)
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k)
  if (!g.attributes.normal) g.computeVertexNormals()
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  g.morphAttributes = {}
  return g
}
/** Merge a list of [geometry, matrix?] into one non-indexed geometry. */
export function merged(list) {
  return mergeGeometries(list.map(e => Array.isArray(e) ? clean(e[0], e[1]) : clean(e)))
}

/**
 * Collects static geometry per "tag/material" key and builds one mesh per key.
 * tag: 'shell' (linings, fade in a system view), 'aux' (desk and cab equipment), 'air' (brake valves).
 */
export class Batch {
  constructor() { this.map = new Map() }
  add(key, geo, matrix) {
    let l = this.map.get(key)
    if (!l) this.map.set(key, l = [])
    l.push(clean(geo, matrix))
    return this
  }
  build(groups, mats, cabNo) {
    let tris = 0
    for (const [key, list] of this.map) {
      const [tag, mname] = key.split('/'), mat = mats[mname]
      if (!mat) throw new Error('cab: no material ' + mname)
      const g = mergeGeometries(list)
      if (mat.userData.boxUV) boxUV(g, mat.userData.boxUV)
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = `cab${cabNo}-${tag}-${mname}`
      if (tag === 'shell') mesh.userData.shell = true
      else { mesh.userData.system = tag; mesh.userData.part = tag === 'air' ? `brakeValves${cabNo}` : `desk${cabNo}` }
      mesh.castShadow = false; mesh.receiveShadow = true
      groups[tag].add(mesh)
      tris += g.attributes.position.count / 3
    }
    this.map.clear()
    return tris
  }
}

/** A flat four-cornered panel a-b-c-d (loco coordinates), wound so its normal points along `facing`. */
export function quad(a, b, c, d, facing) {
  const A = V3(...a), B = V3(...b), C = V3(...c), D = V3(...d)
  const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(D, A))
  const order = n.dot(V3(...facing)) >= 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(order.flatMap(v => [v.x, v.y, v.z])), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2))
  g.computeVertexNormals()
  return g
}

/** A surface through rows of points (each row the same length, [x, y, z]); wound so its normals point along `facing`. */
export function loft(rows, facing) {
  const nr = rows.length, nc = rows[0].length, pos = [], idx = []
  for (const r of rows) for (const q of r) pos.push(q[0], q[1], q[2])
  const a = V3(...rows[0][0]), b = V3(...rows[0][1]), c = V3(...rows[1][0])
  const flip = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).dot(V3(...facing)) < 0
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) {
    const p0 = i * nc + j, p1 = p0 + 1, p2 = p0 + nc, p3 = p2 + 1
    if (flip) idx.push(p0, p2, p1, p1, p2, p3); else idx.push(p0, p1, p2, p1, p3, p2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}
