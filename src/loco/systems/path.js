// Pipe and cable geometry: a polyline with rounded bends, swept into a tube.
// Shared by the equipment builder (real pipes and cables) and the system views (flow overlays on the same routes).
import * as THREE from 'three'

// pts: [[x,y,z], ...]  ->  { P: Vector3[], T: Vector3[] (unit tangents), S: number[] (arc length), length }
export function samplePath(pts, bendR = 0.08, bendN = 5) {
  const V = pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))
  const P = [], T = []
  const push = (p, t) => { P.push(p); T.push(t.normalize()) }
  for (let i = 0; i < V.length; i++) {
    if (i === 0) { push(V[0].clone(), V[1].clone().sub(V[0])); continue }
    if (i === V.length - 1) { push(V[i].clone(), V[i].clone().sub(V[i - 1])); continue }
    const b = V[i]
    const d1 = b.clone().sub(V[i - 1]), d2 = V[i + 1].clone().sub(b)
    const l1 = d1.length(), l2 = d2.length()
    d1.normalize(); d2.normalize()
    const r = Math.min(bendR, l1 * 0.45, l2 * 0.45)
    if (d1.dot(d2) > 0.9995 || r < 1e-4) { push(b.clone(), d1.clone().add(d2)); continue }
    const s = b.clone().addScaledVector(d1, -r), e = b.clone().addScaledVector(d2, r)
    for (let k = 0; k <= bendN; k++) {
      const u = k / bendN
      const p = s.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(e, u * u)
      const t = b.clone().sub(s).multiplyScalar(1 - u).addScaledVector(e.clone().sub(b), u)
      push(p, t)
    }
  }
  const S = [0]
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + P[i].distanceTo(P[i - 1]))
  return { P, T, S, length: S[S.length - 1] }
}

// Sweep a circle along a sampled path (parallel-transport frames). uv.x = arc length in metres, uv.y = 0..1 around.
// ox, oy: offset of the tube centre in the cross-section frame (for cable bundles).
export function sweepTube(path, radius, radial = 8, ox = 0, oy = 0) {
  const { P, T, S } = path
  const n = P.length, ring = radial + 1
  const pos = new Float32Array(n * ring * 3), nor = new Float32Array(n * ring * 3), uv = new Float32Array(n * ring * 2)
  const N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Vector3(), d = new THREE.Vector3()
  // a stable start normal: prefer "up" so bundle offsets are predictable
  N.set(0, 1, 0)
  if (Math.abs(T[0].y) > 0.9) N.set(1, 0, 0)
  N.addScaledVector(T[0], -N.dot(T[0])).normalize()
  for (let i = 0; i < n; i++) {
    if (i > 0) { q.setFromUnitVectors(T[i - 1], T[i]); N.applyQuaternion(q); N.addScaledVector(T[i], -N.dot(T[i])).normalize() }
    B.crossVectors(T[i], N)
    c.copy(P[i]).addScaledVector(N, oy).addScaledVector(B, ox)
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a)
      d.set(0, 0, 0).addScaledVector(N, cs).addScaledVector(B, sn)
      const k = (i * ring + j) * 3
      pos[k] = c.x + d.x * radius; pos[k + 1] = c.y + d.y * radius; pos[k + 2] = c.z + d.z * radius
      nor[k] = d.x; nor[k + 1] = d.y; nor[k + 2] = d.z
      const m = (i * ring + j) * 2
      uv[m] = S[i]; uv[m + 1] = j / radial
    }
  }
  const idx = []
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * ring + j, b = a + ring
    idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// point at arc length s along a sampled path (allocates: use at build time only)
export function pointAt(path, s) {
  const { P, S } = path
  if (s <= 0) return P[0].clone()
  for (let i = 1; i < P.length; i++) if (S[i] >= s) return P[i - 1].clone().lerp(P[i], (s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]))
  return P[P.length - 1].clone()
}
