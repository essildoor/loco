// A site: one place with buildings. It owns a detail Batch, a far stand-in Batch, colliders, floors, smoke sources.
import * as THREE from 'three'
import { Batch, rng } from './kit.js'

export class Site {
  constructor(id, x, z, radius, gh, seed = 1, dry = false) {
    this.id = id; this.x = x; this.z = z; this.radius = radius; this.gh = gh; this.dry = dry
    this.b = new Batch(x, z, dry); this.lod = new Batch(x, z, dry)
    this.colliders = []; this.floors = []; this.smoke = []; this.wires = []
    this.trees = {}              // kind -> [[x, y, z, yaw, scale]]: planted trees (see trees.js)
    this.rnd = rng(seed)
    this.reach = radius          // grows with what is built (roads lead out of the pad)
  }
  /** Ground under a rotated footprint: { max, min } over its corners and centre. */
  groundUnder(wx, wz, h, hx, hz) {
    const c = Math.cos(h), s = Math.sin(h)
    let max = -1e9, min = 1e9
    for (const [lx, lz] of [[0, 0], [-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [0, -hz], [0, hz], [-hx, 0], [hx, 0]]) {
      const y = this.gh(wx + c * lx - s * lz, wz + s * lx + c * lz)
      if (y > max) max = y; if (y < min) min = y
    }
    return { max, min }
  }
  /**
   * Stand something with a w x d footprint at world (wx, wz), heading h, its floor `plinth` above the highest ground
   * under it. fn(drop, yFloor) runs inside the frame; drop = how far the lowest ground lies below the floor.
   */
  place(wx, wz, h, w, d, plinth, fn) {
    const g = this.groundUnder(wx, wz, h, w / 2, d / 2), y = g.max + plinth
    this.touch(wx, wz, Math.hypot(w, d) / 2)
    return this.b.at(wx, y, wz, h, () => fn(y - g.min + 0.5, y))
  }
  /** Something small standing on the ground at (wx, wz). */
  put(wx, wz, h, fn, dy = 0) {
    this.touch(wx, wz, 2)
    return this.b.at(wx, this.gh(wx, wz) + dy, wz, h, () => fn())
  }
  /** Plant a tree (kind: 'apple' | 'lime') at world (wx, wz); a slim collider for its trunk. */
  tree(kind, wx, wz, scale = 1, yaw = 0) {
    const y = this.gh(wx, wz);
    (this.trees[kind] ||= []).push([wx, y, wz, yaw, scale])
    const r = kind === 'lime' ? 0.45 : 0.2
    this.colliders.push({ min: [wx - r, y - 1, wz - r], max: [wx + r, y + 3, wz + r] })
    this.touch(wx, wz, kind === 'lime' ? 8 : 3)
  }
  touch(wx, wz, r = 0) { const d = Math.hypot(wx - this.x, wz - this.z) + r; if (d > this.reach) this.reach = d }

  /** Turn the batches into a group: { group, detail, far, smoke }. */
  build(M) {
    const group = new THREE.Group(); group.name = 'scenery-' + this.id
    group.position.set(this.x, 0, this.z)
    group.matrixAutoUpdate = false; group.updateMatrix()
    const detail = new THREE.Group(), far = new THREE.Group()
    detail.matrixAutoUpdate = far.matrixAutoUpdate = false
    this.triangles = this.b.triangles
    this.b.build(M, detail)
    this.lod.build(M, far, { cast: false })
    if (this.smoke.length) detail.add(smokeMesh(this, M.smoke))
    if (this.wires.length) {
      const g = new THREE.BufferGeometry()
      const a = new Float32Array(this.wires.length)
      for (let i = 0; i < a.length; i += 3) { a[i] = this.wires[i] - this.x; a[i + 1] = this.wires[i + 1]; a[i + 2] = this.wires[i + 2] - this.z }
      g.setAttribute('position', new THREE.BufferAttribute(a, 3))
      const l = new THREE.LineSegments(g, M.wire); l.name = 'scenery-wires'; l.matrixAutoUpdate = false
      detail.add(l)
    }
    far.visible = false
    group.add(detail, far)
    this.group = group; this.detail = detail; this.far = far
    return group
  }
}

function smokeMesh(site, mat) {
  const N = 9, n = site.smoke.length * N
  const pos = new Float32Array(n * 4 * 3), uv = new Float32Array(n * 4 * 2), puff = new Float32Array(n * 4 * 4), idx = new Uint16Array(n * 6)
  let q = 0
  for (const [k, p] of site.smoke.entries()) for (let j = 0; j < N; j++, q++) {
    const rate = 0.085 + 0.02 * ((k * 7 + j * 3) % 5) / 5, size = 0.8 + 0.35 * ((k * 5 + j) % 4) / 4
    for (let c = 0; c < 4; c++) {
      const o = q * 4 + c
      pos[o * 3] = p[0] - site.x; pos[o * 3 + 1] = p[1]; pos[o * 3 + 2] = p[2] - site.z
      uv[o * 2] = c & 1; uv[o * 2 + 1] = c >> 1
      puff[o * 4] = j / N + k * 0.37; puff[o * 4 + 1] = rate; puff[o * 4 + 2] = size; puff[o * 4 + 3] = k * 1.7 + j * 0.61
    }
    idx.set([q * 4, q * 4 + 1, q * 4 + 3, q * 4, q * 4 + 3, q * 4 + 2], q * 6)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aPuff', new THREE.BufferAttribute(puff, 4))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere(); g.boundingSphere.radius += 30
  const m = new THREE.Mesh(g, mat); m.name = 'scenery-smoke'; m.matrixAutoUpdate = false; m.renderOrder = 5
  return m
}
