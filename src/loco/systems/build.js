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
// draw call. Surface kinds: p = paint, m = bare metal, r = rubber / matt, e = enclosure sheet metal (own mesh),
// f = floor plate. `mr.zw` carries the size of a box face in metres, so the shader knows how far a fragment is from
// the edge of its panel (edge wear, dirt in the seams).
const KIND = { p: [0, 0.6], m: [1, 0.5], r: [0, 0.9], e: [0, 0.6], f: [0.2, 0.5] }

// tiling surface detail: R = fine grain (orange peel of the paint, scuffs), G = soft blotches (hand marks, dust)
function detailTexture() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N
  const c = cv.getContext('2d'), img = c.createImageData(N, N)
  let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const layer = cells => { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => {
    const fx = x / N * cells, fy = y / N * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), at = (i, j) => g[((j + cells) % cells) * cells + ((i + cells) % cells)]
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy } }
  // cell counts that do not divide each other: no visible lattice, and nothing finer than 5 px (it would shimmer)
  const fine = [layer(51), layer(29), layer(17)], soft = [layer(11), layer(7), layer(3)]
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4
    img.data[k] = 255 * (fine[0](x, y) * 0.4 + fine[1](x, y) * 0.35 + fine[2](x, y) * 0.25)
    img.data[k + 1] = 255 * (soft[0](x, y) * 0.25 + soft[1](x, y) * 0.35 + soft[2](x, y) * 0.4)
    img.data[k + 2] = 0; img.data[k + 3] = 255
  }
  c.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4
  return t
}

const VERT_PARS = /* glsl */`
attribute vec4 mr; varying vec4 vMr; varying vec3 vOp; varying vec3 vOn; varying vec2 vFuv;
#ifdef ROOM
  uniform mat4 uLocoInv; varying vec3 vLp;
#endif`
const VERT_MAIN = /* glsl */`
vMr = mr; vOp = position; vOn = normal; vFuv = uv;
#ifdef ROOM
  vLp = (uLocoInv * (modelMatrix * vec4(position, 1.0))).xyz;
#endif`
const FRAG_PARS = /* glsl */`
varying vec4 vMr; varying vec3 vOp; varying vec3 vOn; varying vec2 vFuv;
uniform sampler2D tDetail;
#ifdef ROOM
  uniform mat4 uLocoInv; uniform vec3 uRoom; varying vec3 vLp;
  // the strip lights on the aisle ceiling as five soft sources (no hot spots on the cabinet fronts beside them)
  float inRoom(vec3 p) { return smoothstep(1.38, 1.5, p.y) * step(abs(p.z), 6.95); }
  float roomLight(vec3 p, vec3 n) {
    float e = 0.12;                                // light bounced about between the grey cabinets
    for (int i = 0; i < 5; i++) {
      vec3 L = vec3(0.0, 3.38, -5.5 + 2.75 * float(i)) - p; float d2 = dot(L, L);
      e += (0.4 + 0.6 * max(dot(n, L) * inversesqrt(d2), 0.0)) / (1.0 + d2 / 0.9);
    }
    return e * inRoom(p);                          // nothing of it under the floor
  }
#endif`
const FRAG_COLOR = /* glsl */`
vec3 sAxis = abs(vOn);
vec2 sQ = sAxis.x > sAxis.y && sAxis.x > sAxis.z ? vOp.zy : (sAxis.y > sAxis.z ? vOp.xz : vOp.xy);
vec2 sDet = texture2D(tDetail, sQ * 0.6).rg;
float sEdge = vMr.z > 0.0 ? min(min(vFuv.x, 1.0 - vFuv.x) * vMr.z, min(vFuv.y, 1.0 - vFuv.y) * vMr.w) : 1.0;
float sWear = (1.0 - smoothstep(0.001, 0.006, sEdge)) * smoothstep(0.38, 0.62, sDet.r) * (1.0 - vMr.x);
float sDirt = 1.0 - smoothstep(0.0, 0.045, sEdge);
diffuseColor.rgb *= (0.86 + 0.14 * sDet.r) * (0.8 + 0.4 * sDet.g) * (1.0 - 0.2 * sDirt);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333)) * 0.4 + 0.3), sWear * 0.55);`
const FRAG_ROUGH = /* glsl */`float roughnessFactor = clamp(roughness * vMr.y * (0.7 + 0.35 * sDet.r + 0.3 * sDet.g) - 0.2 * sWear, 0.08, 1.0);`
const FRAG_METAL = /* glsl */`float metalnessFactor = clamp(metalness * vMr.x + 0.6 * sWear, 0.0, 1.0);`
const FRAG_LIGHT = /* glsl */`
#ifdef ROOM
  // the room is closed: no sun in it (the shadow map leaks along the roof edge), only its own lamps
  float sOut = 1.0 - inRoom(vLp);
  reflectedLight.directDiffuse *= sOut; reflectedLight.directSpecular *= sOut;
  vec3 sRoom = uRoom * roomLight(vLp, mat3(uLocoInv) * inverseTransformDirection(normal, viewMatrix));
  reflectedLight.indirectDiffuse += sRoom * BRDF_Lambert(material.diffuseColor);
  reflectedLight.indirectSpecular += sRoom * material.specularColor * 0.05;
#endif`

export function makeMaterials() {
  // shared uniforms: systems.js keeps them current
  const uniforms = { tDetail: { value: detailTexture() }, uLocoInv: { value: new THREE.Matrix4() }, uRoom: { value: new THREE.Color(0, 0, 0) } }
  const make = (name, room, extra = {}) => {
    const pbr = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, name, ...extra })
    if (room) pbr.defines = { ...pbr.defines, ROOM: '' }
    pbr.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_MAIN)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_PARS)
        .replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_COLOR)
        .replace('#include <roughnessmap_fragment>', FRAG_ROUGH).replace('#include <metalnessmap_fragment>', FRAG_METAL)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + FRAG_LIGHT)
    }
    return pbr
  }
  // inside: lit by the room's own lamps, little sky light (systems.js dims it at run time); outside: daylight
  return { pbr: make('sys-pbr-inside', true), outside: make('sys-pbr-outside', false), make, uniforms }
}

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion()
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1)

function paintGeo(g, col, kind, face) {
  _c.set(col)
  const n = g.attributes.position.count, a = new Float32Array(n * 3), m = new Float32Array(n * 4), k = KIND[kind]
  for (let i = 0; i < n; i++) {
    a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b
    m[i * 4] = k[0]; m[i * 4 + 1] = k[1]
    if (face) { const f = (i >> 2) * 2; m[i * 4 + 2] = face[f]; m[i * 4 + 3] = face[f + 1] }
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  g.setAttribute('mr', new THREE.BufferAttribute(m, 4))
  return g
}

export class PB {
  constructor(mats) { this.mats = mats; this.b = { a: [], e: [] }; this.tris = 0 }
  // any indexed geometry with position / normal / uv
  geo(k, col, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, face = null) {
    if (rx || ry || rz || x || y || z) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); g.applyMatrix4(_m) }
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n)
    this.b[k === 'e' ? 'e' : 'a'].push(paintGeo(g, col, k, face)); this.tris += g.index.count / 3
    return this
  }
  // BoxGeometry faces come in the order +x -x +y -y +z -z, four vertices each: their sizes along u and v
  box(k, col, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.geo(k, col, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz, [d, h, d, h, w, d, w, d, w, h, w, h]) }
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
