// Part builder: collects primitives into a few merged meshes per part (vertex-coloured, three shared PBR materials),
// so a whole cabinet with its internals is 2-4 draw calls.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { samplePath, sweepTube } from './path.js'

// Real colours: RAL 7035 light grey cabinets, RAL 7024 graphite underfloor, galvanised ducts, copper bus bars.
export const C = {
  cab: 0xb9bdba,        // RAL 7035 light grey (cabinets, racks)
  cabDark: 0x858a89,    // door seams, plinth shadow
  frame: 0x5f6467,      // equipment frames
  graphite: 0x3f4347,   // RAL 7024 (underfloor equipment)
  black: 0x17181a,      // rubber, cable sheath, cast housings
  cast: 0x55595c,       // cast iron / grey primer
  galv: 0x8c9195,       // galvanised sheet
  alu: 0xa4a8ac,        // aluminium
  steel: 0x8d9296,      // bare / stainless steel pipe
  copper: 0xb5652a,     // copper bus bar
  brass: 0xb59a4a,
  orange: 0xe26a12,     // power cable sheath
  hvCable: 0x6b2a22,    // red-brown silicone HV cable
  cream: 0xd9d2bd,      // resin insulators, terminal blocks
  ceramic: 0x7a4a34,    // brown glazed ceramic
  capBlue: 0x5d7c9e,    // film capacitor cans
  pcb: 0x1f5a3a,
  red: 0xb3161b,        // fire red RAL 3000, cock handles
  yellow: 0xe0b000,     // guard rails RAL 1023
  blue: 0x2d5f9a,
  motor: 0x4a6a8c,      // motor housings (blue-grey)
  floor: 0x585b5e,
  white: 0xd2d3cf,
  filter: 0xa9a48f,     // filter mat
}

// One PBR material for everything: colour, metalness and roughness are per vertex (attribute `mr`), so a part is one
// draw call. Surface kinds: p = paint, m = bare metal, r = rubber / matt, e = enclosure sheet metal (own mesh).
const KIND = { p: [0, 0.55], m: [1, 0.46], r: [0, 0.9], e: [0, 0.55] }
export function makeMaterials() {
  const make = (name, env) => {
    const pbr = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, name, envMapIntensity: env })
    pbr.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr;\nvarying vec2 vMr;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMr = mr;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMr;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vMr.y;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vMr.x;')
    }
    return pbr
  }
  // inside: the room is closed, so little sky light (systems.js dims it at run time); outside: full sky light
  return { pbr: make('sys-pbr-inside', 1), outside: make('sys-pbr-outside', 1) }
}

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion()
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1)

function paintGeo(g, col, kind) {
  _c.set(col)
  const n = g.attributes.position.count, a = new Float32Array(n * 3), m = new Float32Array(n * 2), k = KIND[kind]
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; m[i * 2] = k[0]; m[i * 2 + 1] = k[1] }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  g.setAttribute('mr', new THREE.BufferAttribute(m, 2))
  return g
}

export class PB {
  constructor(mats) { this.mats = mats; this.b = { a: [], e: [] }; this.tris = 0 }
  // any indexed geometry with position / normal / uv
  geo(k, col, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz || x || y || z) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); g.applyMatrix4(_m) }
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n)
    this.b[k === 'e' ? 'e' : 'a'].push(paintGeo(g, col, k)); this.tris += g.index.count / 3
    return this
  }
  box(k, col, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.geo(k, col, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz) }
  // cylinder along 'x' | 'y' | 'z', centred at x,y,z
  cyl(k, col, r, len, axis, x, y, z, seg = 14, r2 = r, open = false) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg, 1, open)
    return this.geo(k, col, g, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0)
  }
  sphere(k, col, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 12) {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)); g.scale(sx, sy, sz)
    return this.geo(k, col, g, x, y, z)
  }
  torus(k, col, R, r, axis, x, y, z, seg = 16) {
    const g = new THREE.TorusGeometry(R, r, 6, seg)
    return this.geo(k, col, g, x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0)
  }
  // pressure vessel along axis with dished ends
  vessel(k, col, r, len, axis, x, y, z, seg = 18) {
    const cl = len - r * 0.7
    this.cyl(k, col, r, cl, axis, x, y, z, seg, r, true)
    for (const s of [-1, 1]) {
      const g = new THREE.SphereGeometry(r, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.35, 1)
      if (s < 0) g.rotateX(Math.PI)
      g.translate(0, s * cl / 2, 0)
      this.geo(k, col, g, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0)
    }
    return this
  }
  // pipe / cable along points with rounded bends. bundle: [[ox,oy],...] offsets for several parallel conductors
  tube(k, col, pts, r, bend = 0.08, radial = 8, bundle = null) {
    const path = samplePath(pts, bend)
    if (!bundle) return this.geo(k, col, sweepTube(path, r, radial))
    for (const o of bundle) this.geo(k, col, sweepTube(path, r, radial, o[0], o[1]))
    return this
  }
  // finned block (radiator core, heat sink): a core with thin fins across `axis`
  fins(k, col, w, h, d, x, y, z, axis, n) {
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n - 0.5
      if (axis === 'x') this.box(k, col, w / n * 0.45, h, d, x + f * w, y, z)
      else if (axis === 'y') this.box(k, col, w, h / n * 0.45, d, x, y + f * h, z)
      else this.box(k, col, w, h, d / n * 0.45, x, y, z + f * d)
    }
    return this
  }
  // -> Group (or adds into `into`) with one mesh, plus one for the enclosure sheet metal
  build(id, system, into = null) {
    const g = into || new THREE.Group()
    if (id) { g.name = id; g.userData.part = id }
    if (system) g.userData.system = system
    for (const k of ['a', 'e']) {
      if (!this.b[k].length) continue
      const geo = mergeGeometries(this.b[k], false)
      for (const s of this.b[k]) s.dispose()
      const mesh = new THREE.Mesh(geo, this.mats.pbr)
      mesh.receiveShadow = true
      mesh.name = (id || 'part') + ':' + k
      if (k === 'e') mesh.userData.enclosure = true
      g.add(mesh)
      this.b[k] = []
    }
    g.userData.tris = (g.userData.tris || 0) + this.tris
    return g
  }
}

export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
