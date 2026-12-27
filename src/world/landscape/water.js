// Water: the Hirschsee, the mill pond and the river Wildbach. One shader: Fresnel reflection of a cube map captured
// on the spot (sky, far shore, mountains, the bridge overhead), rippled by scrolling normals; the bed shows through
// where the water is shallow (depth is a vertex attribute taken from the height field). The lake's reflection is
// parallax-corrected against a cylinder at its shore line, so the far shore sits where it should from the line.
// The river's ripples run with the current, with foam where it is steep or runs round the stones.
import * as THREE from 'three'
import { LAKE, POND, FOREST_POND, groundHeight, riverInfo, riverNodes, lakeEast, lakeR } from './height.js'
import { hash2 } from './noise.js'

function rippleNormals(size = 256) {
  // tileable height field from a few random lattices, then its slope as a normal map
  let seed = 4242
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const h = new Float32Array(size * size)
  let amp = 1
  for (const G of [16, 32, 64, 128]) {
    const g = new Float32Array(G * G); for (let i = 0; i < G * G; i++) g[i] = rnd()
    const s = G / size
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x * s, fy = y * s, ix = Math.floor(fx), iy = Math.floor(fy)
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
      const x1 = (ix + 1) % G, y1 = (iy + 1) % G
      h[y * size + x] += amp * (g[iy * G + ix] * (1 - u) * (1 - v) + g[iy * G + x1] * u * (1 - v) + g[y1 * G + ix] * (1 - u) * v + g[y1 * G + x1] * u * v)
    }
    amp *= 0.55
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = h[y * size + (x + 1) % size] - h[y * size + (x + size - 1) % size], dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]
    const nx = -dx * 6, ny = -dy * 6, il = 1 / Math.hypot(nx, ny, 1), o = (y * size + x) * 4
    data[o] = 127.5 + 127.5 * nx * il; data[o + 1] = 127.5 + 127.5 * ny * il; data[o + 2] = 127.5 + 127.5 * il
    data[o + 3] = Math.min(255, h[y * size + x] / 2.2 * 255)          // the height itself: foam breaks on the crests
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true
  return t
}

const vert = /* glsl */`
attribute float aDepth;
#ifdef RIVER
attribute vec3 aFlow;
varying vec3 vFlow;
#endif
varying vec3 vW; varying float vDepth;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vDepth = aDepth;
  #ifdef RIVER
  vFlow = aFlow;
  #endif
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
const frag = /* glsl */`
uniform samplerCube tRefl; uniform sampler2D tRipple;
uniform vec4 uCyl; uniform vec3 uDeep; uniform float uTime, uAbsorb, uRipple, uReflH, uDay;
varying vec3 vW; varying float vDepth;
#ifdef RIVER
varying vec3 vFlow;
uniform samplerCube tRefl2; uniform float uSplit;
#endif
#include <fog_pars_fragment>
void main() {
  vec3 toEye = cameraPosition - vW; float dist = length(toEye); vec3 V = toEye / dist;
  vec2 nn; float foam = 0.0;
  #ifdef RIVER
    // ripples carried by the current: two copies of the pattern half a cycle apart, each reset as it has run its length
    float sp = vFlow.z, ph = uTime * 0.33;
    float p1 = fract(ph), p2 = fract(ph + 0.5), w1 = 1.0 - abs(2.0 * p1 - 1.0);
    vec2 base = vW.xz / 4.6, adv = vFlow.xy * sp * 0.65;
    vec4 a1 = texture2D(tRipple, base - adv * p1), a2 = texture2D(tRipple, base + 0.37 - adv * p2);
    vec4 b1 = texture2D(tRipple, base * 0.31 - adv * p1 * 0.4), b2 = texture2D(tRipple, base * 0.31 + 0.61 - adv * p2 * 0.4);
    vec4 fa = mix(a2, a1, w1), fb = mix(b2, b1, w1);
    nn = (fa.xy * 2.0 - 1.0) * 0.75 + (fb.xy * 2.0 - 1.0) * 0.6;
    nn *= uRipple * (0.5 + 0.5 * sp);
    float rough = smoothstep(1.25, 2.0, sp) * 0.8 + (1.0 - smoothstep(0.02, 0.3, vDepth)) * 0.3 * smoothstep(0.7, 1.4, sp);
    foam = smoothstep(0.80 - 0.34 * rough, 0.98 - 0.3 * rough, fa.a * 0.6 + fb.a * 0.4) * smoothstep(0.0, 0.25, rough);
  #else
    vec2 n1 = texture2D(tRipple, vW.xz / 6.3 + uTime * vec2(0.031, 0.012)).xy * 2.0 - 1.0;
    vec2 n2 = texture2D(tRipple, vW.xz / 19.0 - uTime * vec2(0.009, 0.017)).xy * 2.0 - 1.0;
    float gust = texture2D(tRipple, vW.xz / 310.0 + uTime * vec2(0.0021, 0.0008)).a;      // cat's paws: patches of ruffled and of still water
    nn = (n1 * 0.55 + n2 * 0.6) * uRipple * (0.25 + 1.5 * smoothstep(0.3, 0.75, gust));
  #endif
  nn /= 1.0 + dist * 0.0035;                                             // far ripples average out
  vec3 n = normalize(vec3(nn.x, 1.0, nn.y));
  vec3 R = reflect(-V, n); R.y = abs(R.y) + 0.002;
  #ifdef RIVER
  R.y += 0.16 * (1.0 - R.y);                 // seen low, running water shows the faces of its ripples turned to the eye: they mirror what stands higher
  #endif
  vec3 dir = R;
  if (uCyl.z > 0.0) {
    vec2 o = vW.xz - uCyl.xy; float a = max(dot(R.xz, R.xz), 1e-4), b = dot(o, R.xz), c = dot(o, o) - uCyl.z * uCyl.z;
    float t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
    dir = vec3(o.x + R.x * t, R.y * t - uReflH, o.y + R.z * t);
  }
  #ifdef RIVER
  vec3 refl = mix(textureCube(tRefl, dir, 0.6).rgb, textureCube(tRefl2, dir, 0.6).rgb, smoothstep(uSplit - 170.0, uSplit + 170.0, vW.z));   // one reach fades into the other
  #else
  vec3 refl = textureCube(tRefl, dir, 0.6).rgb;
  #endif
  float cosT = max(dot(n, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  float T = exp(-max(vDepth, 0.0) * uAbsorb) * smoothstep(-0.02, 0.06, vDepth) + (1.0 - smoothstep(-0.02, 0.06, vDepth));
  vec3 body = uDeep * uDay;
  vec3 col = refl * F + (1.0 - F) * (1.0 - T) * body;
  float alpha = 1.0 - (1.0 - F) * T;
  alpha *= smoothstep(-0.03, 0.03, vDepth);
  #ifdef RIVER
    vec3 white = vec3(0.80, 0.84, 0.86) * uDay;
    col = mix(col, white * max(alpha, 1e-3), foam); alpha = max(alpha, foam * 0.92);
  #endif
  gl_FragColor = vec4(col / max(alpha, 1e-3), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

const RIVER_SPLIT = 140          // z where the river's two reaches (and their reflections) meet
function makeMaterial(shared, { river = false, deep, absorb, ripple, cyl = null, reflH = 1.5 }) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      tRefl: { value: null }, ...(river ? { tRefl2: { value: null }, uSplit: { value: RIVER_SPLIT } } : {}), tRipple: shared.tRipple, uTime: shared.uTime, uDay: shared.uDay,
      uCyl: { value: cyl ?? new THREE.Vector4(0, 0, 0, 0) }, uDeep: { value: new THREE.Color(deep) }, uAbsorb: { value: absorb }, uRipple: { value: ripple }, uReflH: { value: reflH },
    },
    defines: river ? { RIVER: 1 } : {},
    vertexShader: vert, fragmentShader: frag, fog: true, transparent: true, depthWrite: false,
  })
  return m
}

/** A disc of water with rings close together at the shore; depth from the height field. */
function discGeometry(cx, cz, level, rIn, rOut, sx = 1, sz = 1, SEG = 128, NR = 12, keep = null) {
  const q = rIn / rOut, rings = [0, 0.45 * q, 0.8 * q, 0.93 * q]
  for (let k = 0; k <= NR; k++) rings.push(q + (1 - q) * k / NR)
  const pos = [], dep = [], idx = [], ok = []
  for (let k = 0; k < rings.length; k++) for (let i = 0; i < SEG; i++) {
    const a = i / SEG * Math.PI * 2, x = cx + Math.cos(a) * rings[k] * rOut * sx, z = cz + Math.sin(a) * rings[k] * rOut * sz
    pos.push(x, level, z); dep.push(Math.min(8, level - groundHeight(x, z))); ok.push(!keep || keep(x, z))
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < SEG; i++) {
    const a = k * SEG + i, b = k * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG
    if (!(ok[a] || ok[b] || ok[c] || ok[d])) continue                    // (no water where the disc reaches past the shore into other low ground)
    if (k === 0) idx.push(a, d, c); else idx.push(a, b, c, b, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx)
  g.computeBoundingSphere(); g.computeBoundingBox()
  return g
}

/** The river between z0 and z1: a 3 m grid of quads wherever the channel is, at the water level there. */
function riverGeometry(z0, z1) {
  const Q = 3, nodes = riverNodes(), ri = { r: 0, level: 0, rim: 0, half: 0 }
  const pos = [], dep = [], flow = [], idx = [], ids = new Map()
  const dirAt = (x, z) => {                                              // direction and gradient of the nearest reach
    let best = 1e18, bx = 0, bz = 1, grad = 0
    for (let i = 0; i + 1 < nodes.length; i++) {
      const [ax, az, al] = nodes[i], [cx, cz, cl] = nodes[i + 1], vx = cx - ax, vz = cz - az, l2 = vx * vx + vz * vz
      let t = ((x - ax) * vx + (z - az) * vz) / l2; t = Math.max(0, Math.min(1, t))
      const d2 = (x - ax - vx * t) ** 2 + (z - az - vz * t) ** 2
      if (d2 < best) { best = d2; const l = Math.sqrt(l2); bx = vx / l; bz = vz / l; grad = (al - cl) / l }
    }
    return [bx, bz, grad]
  }
  const vertex = (i, j) => {
    const key = i * 65536 + j
    let id = ids.get(key)
    if (id === undefined) {
      const x = i * Q, z = j * Q
      riverInfo(x, z, ri)
      const [dx, dz, grad] = dirAt(x, z)
      // faster in mid-stream and on the steeper reaches; a patchwork of riffles and pools along the way
      const riffle = 0.5 + 0.5 * Math.sin(z * 0.045 + Math.sin(z * 0.013) * 3)
      const sp = (0.8 + 25 * grad) * (0.35 + 0.65 * Math.max(0, 1 - (ri.r / ri.half) ** 2)) * (0.5 + 1.0 * riffle * riffle)
      id = pos.length / 3
      pos.push(x, ri.level, z); dep.push(Math.min(4, ri.level - groundHeight(x, z))); flow.push(dx, dz, sp)
      ids.set(key, id)
    }
    return id
  }
  let x0 = 1e9, x1 = -1e9
  for (const n of nodes) if (n[1] > z0 - 400 && n[1] < z1 + 400) { x0 = Math.min(x0, n[0]); x1 = Math.max(x1, n[0]) }
  for (let j = Math.floor(z0 / Q); j < Math.ceil(z1 / Q); j++) for (let i = Math.floor((x0 - 130) / Q); i < Math.ceil((x1 + 130) / Q); i++) {
    riverInfo((i + 0.5) * Q, (j + 0.5) * Q, ri)
    if (ri.r > ri.half + 7) continue
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1)
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1))
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3)); g.setIndex(idx)
  g.computeBoundingSphere(); g.computeBoundingBox()
  return g
}

function reedTexture() {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  let seed = 311
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < 260; i++) {
    const x0 = rnd() * W, len = (0.45 + 0.55 * rnd()) * H, lean = (rnd() - 0.5) * 0.35, w = 1.2 + rnd() * 1.8, k = rnd()
    const col = k < 0.55 ? [196 + rnd() * 30, 168 + rnd() * 26, 96 + rnd() * 24] : k < 0.85 ? [150 + rnd() * 30, 140 + rnd() * 24, 70 + rnd() * 20] : [112 + rnd() * 24, 118 + rnd() * 22, 58 + rnd() * 16]
    const g = c.createLinearGradient(0, H, 0, H - len)
    g.addColorStop(0, `rgb(${col[0] * 0.55 | 0},${col[1] * 0.55 | 0},${col[2] * 0.5 | 0})`); g.addColorStop(1, `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`)
    c.fillStyle = g
    const x2 = x0 + lean * len
    c.beginPath(); c.moveTo(x0 - w, H); c.quadraticCurveTo(x0 + lean * len * 0.4 - w * 0.5, H - len * 0.55, x2, H - len); c.quadraticCurveTo(x0 + lean * len * 0.4 + w * 0.5, H - len * 0.55, x0 + w, H); c.closePath(); c.fill()
    if (rnd() < 0.3) { c.fillStyle = `rgb(${70 + rnd() * 30 | 0},${48 + rnd() * 20 | 0},${30 + rnd() * 14 | 0})`; c.beginPath(); c.ellipse(x2, H - len + 9, 2.6, 11, lean, 0, 6.3); c.fill() }
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = THREE.RepeatWrapping
  return tex
}

/** The reed belts of lake and pond: rows of upright cards along the shore, one mesh. Seen from the line as an ochre band. */
function reedBelt() {
  const pos = [], uv = [], idx = [], nrm = []
  const card = (x, z, yaw, w, h, y, u0) => {
    const b = pos.length / 3, dx = Math.cos(yaw) * w / 2, dz = Math.sin(yaw) * w / 2
    pos.push(x - dx, y, z - dz, x + dx, y, z + dz, x - dx, y + h, z - dz, x + dx, y + h, z + dz)
    uv.push(u0, 0, u0 + w / 9, 0, u0, 1, u0 + w / 9, 1); nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2)
  }
  // k = size of the cards and their spacing (1 for a lake); open(x, z) = 1 where the view over the water is to stay open
  const belt = (cx, cz, rA, rB, sx, sz, level, salt, k = 1, open = null) => {
    const n = Math.round((rA + rB) * 0.5 * Math.max(sx, sz) * 6.283 / (3.2 * k)), unit = k / Math.max(sx, sz)
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832
      // reeds grow in stands, not all the way round (and only here and there where the line looks out over the water)
      const o = open ? open(cx + Math.cos(a) * rA * sx, cz + Math.sin(a) * rA * sz) : 0
      if (Math.sin(a * 5 + salt) + 0.6 * Math.sin(a * 13 + salt * 2) < -0.15 + 0.85 * o) continue
      for (let row = 0; row < 3; row++) {
        // find the shore along this ray, then step out into the shallows
        let lo = rA, hi = rB
        for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (groundHeight(cx + Math.cos(a) * m * sx, cz + Math.sin(a) * m * sz) < level) lo = m; else hi = m }
        const r = lo + (1.5 - row * 2.6 + (hash2(i, row, 51 + salt) - 0.5) * 2) * unit
        const x = cx + Math.cos(a) * r * sx, z = cz + Math.sin(a) * r * sz, g = groundHeight(x, z)
        if (g < level - 0.9 || g > level + 0.5) continue
        card(x, z, a + 1.5708 + (hash2(i, row, 52) - 0.5) * 1.2, (4.2 + 2 * hash2(i, row, 53)) * k, (1.5 + 1.1 * hash2(i, row, 54)) * (0.6 + 0.4 * k) * (1 - 0.25 * o), Math.max(g, level - 0.25) - 0.1, hash2(i, row, 55))
      }
    }
  }
  belt(LAKE.x, LAKE.z, LAKE.radius - 45, LAKE.radius + 185, 1, 1, LAKE.level, 1, 1, lakeEast)
  belt(POND.x, POND.z, 0.6, 1.5, POND.rx, POND.rz, POND.level, 4)
  belt(FOREST_POND.x, FOREST_POND.z, 0.7, 1.4, FOREST_POND.rx, FOREST_POND.rz, FOREST_POND.level, 2.2, 0.4)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx)
  g.computeBoundingSphere(); g.computeBoundingBox()
  const mat = new THREE.MeshStandardMaterial({ map: reedTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 })
  // lit as the ground is, from whichever side a card is seen (a double-sided material turns the normal of a back face down)
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);') }
  mat.customProgramCacheKey = () => 'loco-reeds'
  const mesh = new THREE.Mesh(g, mat)
  mesh.name = 'reeds'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = false
  return { mesh, cards: pos.length / 12 }
}

export function createWater({ renderer }) {
  const group = new THREE.Group(); group.name = 'water'
  const shared = { tRipple: { value: rippleNormals() }, uTime: { value: 0 }, uDay: { value: 1 } }
  const bodies = []
  const add = (name, geometry, opts, capture) => {
    const mesh = new THREE.Mesh(geometry, makeMaterial(shared, opts))
    mesh.name = name; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2
    group.add(mesh); bodies.push({ mesh, capture })
    return mesh
  }
  add('lake', discGeometry(LAKE.x, LAKE.z, LAKE.level, LAKE.radius - 45, LAKE.radius + 180, 1, 1, 256, 40, (x, z) => lakeR(x, z) < LAKE.radius + 6),
    { deep: 0x0a1716, absorb: 1.5, ripple: 0.10, cyl: new THREE.Vector4(LAKE.x, LAKE.z, LAKE.radius + 12, 0), reflH: 1.6 },
    { pos: new THREE.Vector3(LAKE.x, LAKE.level + 1.6, LAKE.z), size: 512 })
  add('pond', discGeometry(POND.x, POND.z, POND.level, 0.8, 1.22, POND.rx, POND.rz),
    { deep: 0x0b1512, absorb: 1.6, ripple: 0.07, cyl: new THREE.Vector4(POND.x, POND.z, 0.5 * (POND.rx + POND.rz), 0), reflH: 1.6 },
    { pos: new THREE.Vector3(POND.x, POND.level + 1.6, POND.z), size: 256 })
  add('forest-pond', discGeometry(FOREST_POND.x, FOREST_POND.z, FOREST_POND.level, 0.7, 1.3, FOREST_POND.rx, FOREST_POND.rz, 48),
    { deep: 0x0d1610, absorb: 2.2, ripple: 0.05, cyl: new THREE.Vector4(FOREST_POND.x, FOREST_POND.z, 1.6 * FOREST_POND.rx, 0), reflH: 1.2 },
    { pos: new THREE.Vector3(FOREST_POND.x, FOREST_POND.level + 1.2, FOREST_POND.z), size: 128 })
  // the river in two reaches, each with the reflection of its own bridge and valley
  const nodes = riverNodes(), split = RIVER_SPLIT
  const nearest = (z) => { let b = nodes[0]; for (let i = 0; i + 1 < nodes.length; i++) { const p = nodes[i], q = nodes[i + 1]; if ((p[1] - z) * (q[1] - z) <= 0) { const t = (z - p[1]) / (q[1] - p[1]); b = [p[0] + (q[0] - p[0]) * t, z, p[2] + (q[2] - p[2]) * t] } } return b }
  for (const [name, z0, z1, zc] of [['river-north', -1400, split, -200], ['river-south', split, 1700, 380]]) {
    const c = nearest(zc)
    add(name, riverGeometry(z0, z1), { river: true, deep: 0x1d3a35, absorb: 1.7, ripple: 0.30 }, { pos: new THREE.Vector3(c[0], c[2] + 1.2, c[1]), size: 256 })
  }
  const reeds = reedBelt()
  group.add(reeds.mesh)

  let captured = false
  /**
   * Take the reflection cube maps from the scene as it is now. `prepare(on)` lets the caller switch the scene into a
   * state fit for a view from anywhere (all trees as impostors) and back.
   */
  function capture(scene, prepare) {
    const auto = renderer.shadowMap.autoUpdate, vis = group.visible
    renderer.shadowMap.autoUpdate = false; group.visible = false
    prepare?.(true)
    const river = bodies.filter(b => b.mesh.material.defines.RIVER)
    try {
      // the river is taken twice, the second time with the water there: low over the stream one sees the reach further
      // up, and without its water that would be a bed of pale gravel
      for (const b of [...bodies, ...river]) {
        group.visible = !!b.target
        const old = b.target
        const rt = new THREE.WebGLCubeRenderTarget(b.capture.size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
        const cam = new THREE.CubeCamera(0.5, 45000, rt)
        cam.position.copy(b.capture.pos)
        cam.update(renderer, scene)
        if (b === river[0]) for (const q of river) q.mesh.material.uniforms.tRefl.value = rt.texture          // both reaches know both pictures
        else if (b === river[1]) for (const q of river) q.mesh.material.uniforms.tRefl2.value = rt.texture
        else b.mesh.material.uniforms.tRefl.value = rt.texture
        b.target = rt
        old?.dispose()
      }
      captured = true
    } finally {
      prepare?.(false)
      renderer.shadowMap.autoUpdate = auto; group.visible = vis
    }
  }
  return {
    group, capture, stats: { reedCards: reeds.cards, triangles: bodies.reduce((a, b) => a + b.mesh.geometry.index.count / 3, 0) + reeds.cards * 2, cubes: bodies.map(b => b.mesh.name + ' ' + b.capture.size).join(', ') },
    get captured() { return captured },
    setDaylight(k) { shared.uDay.value = k },
    update(time) { shared.uTime.value = time },
  }
}
