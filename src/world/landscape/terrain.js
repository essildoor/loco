// The terrain mesh: one quadtree over 65 km, leaf size chosen by the distance to the railway (2 m quads on the
// formation, 512 m quads in the far ranges), every leaf a 16 x 16 grid whose edge vertices are snapped onto its coarser
// neighbour's edge, so there are no cracks and no skirts. The leaves are merged into ~512 m batches (one draw each).
// The vertices never change. The batches along the line carry three index lists over the same vertices (every vertex,
// every second, every fourth): update() picks one by the camera's distance to the batch (beyond 900 m and 2,400 m), which
// is a change of draw range and nothing else, so there is still no hitch at 160 km/h; it keeps a view down a long
// straight (all 4 m quads otherwise) to about half the triangles.
import * as THREE from 'three'
import { groundHeight, railDistance, forestDensity, detailDistance, fineGround, finestGround, rockiness, openCountry, PORTALS, LAKE, POND, FOREST_POND } from './height.js'

const N = 16
const ROOT = { x0: -30720, z0: -32768, size: 65536 }
// 2 m quads only where the player walks or the ground is seen close (depot, stations, the rock passage); 4 m along the rest of the line
const walkable = (x0, z0, size) => fineGround(x0 + size / 2, z0 + size / 2)
const LEVELS = [[38, 64], [150, 128], [400, 256], [1500, 512], [4500, 1024], [9000, 2048], [18000, 4096]]
const targetSize = (d, fine, finest) => { if (d < 9 && finest) return 16; if (d < 10 && fine) return 32; for (const [lim, s] of LEVELS) if (d < lim) return s; return 8192 }
// Does a node need splitting? The distance from the node to the nearest thing that wants detail, from a 5 x 5 lattice of
// probes (so a 4 m band is 40 - 60 m wide, not 130), remembered: leafSizeAt() asks again for every leaf's neighbours.
const wantCache = new Map()
function wants(x0, z0, size) {
  const key = (((x0 - ROOT.x0) / 16) * 4096 + (z0 - ROOT.z0) / 16) * 16 + Math.log2(size / 16)
  let w = wantCache.get(key)
  if (w === undefined) {
    let d = 1e9
    const q = size / 4
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const e = detailDistance(x0 + i * q, z0 + j * q); if (e < d) d = e }
    w = size > targetSize(Math.max(0, d - q * 0.7072), walkable(x0, z0, size), size <= 64 && finestGround(x0 + size / 2, z0 + size / 2))
    wantCache.set(key, w)
  }
  return w
}

function collectLeaves() {
  const leaves = []
  const walk = (x0, z0, size) => {
    if (size > 16 && wants(x0, z0, size)) { const h = size / 2; walk(x0, z0, h); walk(x0 + h, z0, h); walk(x0, z0 + h, h); walk(x0 + h, z0 + h, h) }
    else leaves.push({ x0, z0, size })
  }
  walk(ROOT.x0, ROOT.z0, ROOT.size)
  return leaves
}
/** Size of the leaf that contains a point (the same descent as collectLeaves). */
function leafSizeAt(x, z) {
  let x0 = ROOT.x0, z0 = ROOT.z0, size = ROOT.size
  if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) return 0
  while (size > 16 && wants(x0, z0, size)) { size /= 2; if (x >= x0 + size) x0 += size; if (z >= z0 + size) z0 += size }
  return size
}

const hg = new Float64Array((N + 3) * (N + 3))
function fillLeaf(leaf, pos, nrm, mat, o) {
  const { x0, z0, size } = leaf, q = size / N, W = N + 3
  for (let j = -1; j <= N + 1; j++) for (let i = -1; i <= N + 1; i++) hg[(j + 1) * W + i + 1] = groundHeight(x0 + i * q, z0 + j * q)
  // coarser neighbours: west, east, north (z-), south (z+)
  const nb = [leafSizeAt(x0 - 1, z0 + size / 2), leafSizeAt(x0 + size + 1, z0 + size / 2), leafSizeAt(x0 + size / 2, z0 - 1), leafSizeAt(x0 + size / 2, z0 + size + 1)]
  const snap = (c, fixed, alongX, qn) => {      // height of the coarse edge at coordinate c along it
    const a = Math.floor(c / qn) * qn
    if (c - a < 1e-6) return NaN
    const ha = alongX ? groundHeight(a, fixed) : groundHeight(fixed, a), hb = alongX ? groundHeight(a + qn, fixed) : groundHeight(fixed, a + qn)
    return ha + (hb - ha) * (c - a) / qn
  }
  let minY = 1e9, maxY = -1e9
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = x0 + i * q, z = z0 + j * q, k = (j + 1) * W + i + 1
    let h = hg[k]
    if (i === 0 && nb[0] > size) { const s = snap(z, x, false, nb[0] / N); if (s === s) h = s }
    else if (i === N && nb[1] > size) { const s = snap(z, x, false, nb[1] / N); if (s === s) h = s }
    if (j === 0 && nb[2] > size) { const s = snap(x, z, true, nb[2] / N); if (s === s) h = s }
    else if (j === N && nb[3] > size) { const s = snap(x, z, true, nb[3] / N); if (s === s) h = s }
    pos[o * 3] = x; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z
    const nx = -(hg[k + 1] - hg[k - 1]) / (2 * q), nz = -(hg[k + W] - hg[k - W]) / (2 * q), il = 1 / Math.sqrt(nx * nx + 1 + nz * nz)
    nrm[o * 3] = nx * il; nrm[o * 3 + 1] = il; nrm[o * 3 + 2] = nz * il
    const D = size <= 256 ? railDistance(x, z) : 1e9
    mat[o * 4] = Math.min(64, D); mat[o * 4 + 1] = forestDensity(x, z, h, D)
    if (size <= 512) { mat[o * 4 + 2] = rockiness(x, z); mat[o * 4 + 3] = openCountry(x, z) }
    if (h < minY) minY = h; if (h > maxY) maxY = h
    o++
  }
  leaf.minY = minY; leaf.maxY = maxY
}

/** Tileable smooth noise texture, three independent channels (macro colour variation, blend break-up, canopy). */
export function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4)
  let seed = 9001
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(size * size)
    let amp = 0.5, tot = 0
    for (const G of [8, 16, 32, 64]) {
      const g = new Float32Array(G * G); for (let i = 0; i < G * G; i++) g[i] = rnd()
      const s = G / size
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = x * s, fy = y * s, ix = Math.floor(fx), iy = Math.floor(fy)
        let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
        const x1 = (ix + 1) % G, y1 = (iy + 1) % G
        const a = g[iy * G + ix], b = g[iy * G + x1], cc = g[y1 * G + ix], d = g[y1 * G + x1]
        acc[y * size + x] += amp * (a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v)
      }
      tot += amp; amp *= 0.5
    }
    // stretch to the full range: the shaders threshold these
    let mn = 1e9, mx = -1e9
    for (let i = 0; i < acc.length; i++) { mn = Math.min(mn, acc[i]); mx = Math.max(mx, acc[i]) }
    for (let i = 0; i < acc.length; i++) data[i * 4 + c] = Math.round(255 * (acc[i] - mn) / (mx - mn))
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true; t.needsUpdate = true
  return t
}

const LAYERS = ['rocky_trail', 'forest_leaves_02', 'leaves_forest_ground', 'forest_ground_04', 'rock_face_03', 'gray_rocks']
async function loadArrays(renderer, base = (import.meta.env?.BASE_URL ?? '/') + 'tex/') {
  const R = 1024, n = LAYERS.length
  const diff = new Uint8Array(R * R * 4 * n), nor = new Uint8Array(R * R * 4 * n)
  const cv = document.createElement('canvas'); cv.width = cv.height = R
  const cx = cv.getContext('2d', { willReadFrequently: true })
  const load = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('texture ' + url)); im.src = url })
  const imgs = await Promise.all(LAYERS.flatMap(a => [load(`${base}${a}/diff_1k.jpg`), load(`${base}${a}/nor_gl_1k.jpg`)]))
  const avg = []
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    cx.drawImage(imgs[i * 2 + k], 0, 0, R, R)
    const px = cx.getImageData(0, 0, R, R).data
    ;(k ? nor : diff).set(px, i * R * R * 4)
    if (!k) {                                                   // mean colour (linear) of the layer, for the far field
      let r = 0, g = 0, b = 0, c = 0
      for (let q = 0; q < px.length; q += 4 * 97) { r += (px[q] / 255) ** 2.2; g += (px[q + 1] / 255) ** 2.2; b += (px[q + 2] / 255) ** 2.2; c++ }
      avg.push(new THREE.Vector3(r / c, g / c, b / c))
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, R, R, n)
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
    t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true
    return t
  }
  return { diff: mk(diff, true), nor: mk(nor, false), avg }
}

function makeMaterial(tex, noiseTex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 })
  m.userData.uniforms = {
    tDiff: { value: tex.diff }, tNor: { value: tex.nor }, tNoise: { value: noiseTex }, uAvg: { value: tex.avg },
    uPortal: { value: PORTALS.map(p => new THREE.Vector4(p.x, p.z, p.dx, p.dz)) },
    uWater: { value: [new THREE.Vector4(LAKE.x, LAKE.z, LAKE.level, LAKE.radius + 185), new THREE.Vector4(POND.x, POND.z, POND.level, POND.rx * 1.3), new THREE.Vector4(FOREST_POND.x, FOREST_POND.z, FOREST_POND.level, FOREST_POND.rx * 1.6)] },
  }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aM;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying vec4 vM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normal;\nvM = aM;')
    sh.fragmentShader = ('#define NPORTAL ' + Math.max(1, PORTALS.length) + '\n' + sh.fragmentShader)
      .replace('#include <common>', `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray tDiff; uniform sampler2DArray tNor; uniform sampler2D tNoise;
uniform vec4 uPortal[NPORTAL]; uniform vec4 uWater[3]; uniform vec3 uAvg[6];
varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vM;
vec3 gNrm; float gRough; float gFlat;
// one ground layer: near tiling (with its normal map) up close, a coarser tiling further out
void layer(float id, float w, vec2 uvN, vec2 uvF, vec2 dxN, vec2 dyN, float fNear, vec3 tint, inout vec3 col, inout vec2 nrm, inout float wsum) {
  if (w < 0.004) return;
  vec3 c = vec3(0.0);
  if (fNear > 0.0) {
    c += fNear * textureGrad(tDiff, vec3(uvN, id), dxN, dyN).rgb;
    nrm += w * fNear * (textureGrad(tNor, vec3(uvN, id), dxN, dyN).xy * 2.0 - 1.0);
  }
  if (fNear < 1.0) c += (1.0 - fNear) * mix(textureGrad(tDiff, vec3(uvF, id), dxN * 0.13, dyN * 0.13).rgb, uAvg[int(id)], gFlat);
  col += w * c * tint; wsum += w;
}`)
      .replace('#include <map_fragment>', `
  for (int i = 0; i < NPORTAL; i++) {                                   // the tunnel bores, behind the portal walls
    vec2 q = vWPos.xz - uPortal[i].xy; float al = dot(q, uPortal[i].zw);
    if (al > 0.05 && al < 9.0 && abs(q.x * uPortal[i].w - q.y * uPortal[i].z) < 6.5 && vWPos.y < 9.2) discard;
  }
  {
    vec3 wp = vWPos; vec3 wn = normalize(vWNrm);
    float dist = length(vViewPosition);
    float slope = 1.0 - wn.y;
    float D = vM.x, forest = vM.y, rockM = vM.z, open = vM.w;
    vec3 nz1 = texture2D(tNoise, wp.xz / 41.0).rgb;
    vec3 nz2 = texture2D(tNoise, wp.xz / 263.0).rgb;
    vec3 nz3 = texture2D(tNoise, wp.xz / 2100.0).rgb;
    vec2 uvN = wp.xz / 3.1, uvF = wp.xz / 23.7;
    vec2 dxN = dFdx(uvN), dyN = dFdy(uvN);
    float fNear = 1.0 - smoothstep(16.0, 60.0, dist);
    gFlat = smoothstep(70.0, 320.0, dist);                             // far away a tiling texture only makes stripes
    float alt = wp.y + (nz2.r - 0.5) * 160.0;
    // weights
    float wSteep = smoothstep(0.30, 0.44, slope + rockM * 0.13 + (nz1.g - 0.5) * 0.10 + (nz2.g - 0.5) * 0.08);       // rock above ~47 deg
    float wEarth = smoothstep(0.10, 0.19, slope + (nz1.r - 0.5) * 0.09) * (1.0 - wSteep);              // bare earth on cut slopes
    float alpine = smoothstep(560.0, 860.0, alt);
    float wScree = max(alpine * smoothstep(0.07, 0.2, slope + (nz1.b - 0.5) * 0.1), smoothstep(0.25, 0.7, rockM + (nz1.b - 0.5) * 0.3)) * (1.0 - wSteep);
    wEarth *= (1.0 - alpine) * (1.0 - rockM);
    float wGravel = (1.0 - smoothstep(3.6, 7.6, D + (nz1.r - 0.5) * 4.5)) * step(D, 63.0);
    float wBase = (1.0 - wSteep) * (1.0 - wEarth) * (1.0 - wScree);
    float lit = smoothstep(0.25, 0.75, forest + (nz1.b - 0.5) * 0.5);
    float wLitter = wBase * lit, wGrass = wBase * (1.0 - lit);
    wGrass *= 1.0 - wGravel; wLitter *= 1.0 - wGravel; wEarth *= 1.0 - wGravel;
    vec3 col = vec3(0.0); vec2 dn = vec2(0.0); float ws = 0.0;
    float mv = 0.78 + 0.44 * nz2.b;                                    // patchiness at 100 m scale
    vec3 dry = mix(vec3(1.0), vec3(0.95, 0.86, 0.58), alpine);          // alpine grass is straw coloured in autumn
    layer(0.0, wGravel, uvN * 1.4, uvF, dxN * 1.4, dyN * 1.4, fNear, vec3(0.80, 0.78, 0.76), col, dn, ws);
    vec3 mown = mix(vec3(0.95, 1.0, 0.80), mix(vec3(0.78, 1.04, 0.52), vec3(1.0, 0.98, 0.62), smoothstep(0.35, 0.7, nz2.r)), open);   // meadows: fresher green, straw patches
    layer(1.0, wGrass, uvN, uvF, dxN, dyN, fNear, mown * mix(mv, 0.9 + 0.2 * nz2.b, open) * dry, col, dn, ws);
    layer(2.0, wLitter, uvN, uvF, dxN, dyN, fNear, vec3(0.86, 0.74, 0.62) * mv, col, dn, ws);
    layer(3.0, wEarth, uvN, uvF, dxN, dyN, fNear, vec3(0.92, 0.84, 0.74) * (0.85 + 0.3 * nz2.b), col, dn, ws);
    float pebble = smoothstep(0.35, 0.65, nz1.g + (nz2.r - 0.5) * 0.6) * rockM * (1.0 - smoothstep(0.12, 0.3, slope));          // gravel bars among the cobbles
    layer(5.0, wScree * (1.0 - pebble), uvN * mix(0.6, 1.9, rockM), uvF * mix(0.35, 2.2, rockM), dxN * mix(0.6, 1.9, rockM), dyN * mix(0.6, 1.9, rockM), fNear, mix(vec3(0.62, 0.60, 0.58), vec3(0.84, 0.82, 0.78), rockM) * mv, col, dn, ws);
    layer(0.0, wScree * pebble, uvN * 1.2, uvF, dxN * 1.2, dyN * 1.2, fNear, vec3(0.88, 0.86, 0.82) * mv, col, dn, ws);
    vec3 rockN = vec3(0.0);
    if (wSteep > 0.004) {                                              // rock: projected from the side it faces
      vec3 bw = wn * wn; float bx = bw.x / max(1e-4, bw.x + bw.z);
      // bedded limestone: the beds dip a few degrees and are not quite level; the texture is stretched along them
      float yb = wp.y + wp.x * 0.07 + wp.z * 0.035 + (nz1.r - 0.5) * 1.6 + (nz2.g - 0.5) * 7.0;
      vec2 ua = vec2(wp.z / 9.5, yb / 5.2), ub = vec2(wp.x / 9.5, yb / 5.2);
      vec2 dax = dFdx(ua), day = dFdy(ua), dbx = dFdx(ub), dby = dFdy(ub);
      vec3 r = textureGrad(tDiff, vec3(ua, 4.0), dax, day).rgb * bx + textureGrad(tDiff, vec3(ub, 4.0), dbx, dby).rgb * (1.0 - bx);
      float fR = 1.0 - smoothstep(60.0, 260.0, dist);
      float bedA = texture2D(tNoise, vec2(0.13, yb / 26.0)).r, bedB = texture2D(tNoise, vec2(0.71, yb / 6.5)).g, bedC = texture2D(tNoise, vec2(0.71, (yb + 0.10) / 6.5)).g;
      float stain = texture2D(tNoise, vec2((wp.x + wp.z) / 14.0, wp.y / 90.0)).b, bedFar = texture2D(tNoise, vec2(0.37, yb / 520.0)).r;
      r *= mix(1.0, mix(0.70, 1.14, smoothstep(0.3, 0.7, bedA)) * (0.84 + 0.32 * bedB), fR);              // (bands this fine would shimmer far away)
      r *= mix(0.82, 1.12, smoothstep(0.3, 0.7, bedFar));
      r *= mix(1.0, 0.82 + 0.18 * smoothstep(0.25, 0.6, stain), fR) * (0.8 + 0.4 * nz2.b);
      r = mix(vec3(dot(r, vec3(0.3, 0.5, 0.2))), r, 0.5) * mix(vec3(0.80, 0.80, 0.84), vec3(0.90, 0.84, 0.74), smoothstep(0.4, 0.8, nz2.r));   // grey limestone, ochre where it weathers
      if (fR > 0.0) {
        vec2 na = textureGrad(tNor, vec3(ua, 4.0), dax, day).xy * 2.0 - 1.0, nb = textureGrad(tNor, vec3(ub, 4.0), dbx, dby).xy * 2.0 - 1.0;
        rockN = (vec3(0.0, na.y, na.x) * bx + vec3(nb.x, nb.y, 0.0) * (1.0 - bx)) * 1.1 + vec3(0.0, (bedB - bedC) * 9.0, 0.0);
        rockN *= fR * wSteep;
      }
      col += wSteep * r; ws += wSteep;
    }
    col /= max(ws, 1e-3); dn /= max(ws, 1e-3);
    // under the trees beyond the shadow map: the ground is in shade
    float shade = smoothstep(0.55, 1.0, forest) * (0.45 + 0.2 * nz1.b) + forest * 0.25 * smoothstep(110.0, 170.0, dist);
    col *= 1.0 - shade * (1.0 - wGravel);
    // far away the forest reads as a canopy: gold and russet broadleaves, dark conifers gaining with height
    float cn = texture2D(tNoise, wp.xz / 97.0).r, cn2 = texture2D(tNoise, wp.xz / 19.0).g;
    float south = smoothstep(470.0, 640.0, wp.z) * (1.0 - smoothstep(4300.0, 4900.0, wp.x));                 // the dark spruce slopes south of the line
    float conif = smoothstep(0.25, 0.8, nz2.g * 0.6 + nz3.r * 0.4 + (wp.y - 150.0) / 900.0 + south * 0.45);
    vec3 broad = mix(vec3(0.34, 0.20, 0.035), vec3(0.24, 0.10, 0.03), smoothstep(0.3, 0.75, cn));
    broad = mix(broad, vec3(0.20, 0.19, 0.04), smoothstep(0.55, 0.95, nz1.g) * 0.6);
    vec3 canopy = mix(broad, vec3(0.035, 0.06, 0.03), conif) * (0.62 + 0.55 * cn2) * (0.8 + 0.4 * nz2.b);
    float wCan = smoothstep(0.2, 0.6, forest) * smoothstep(260.0, 620.0, dist) * (1.0 - wSteep);
    col = mix(col, canopy, wCan);
    // snow on the high ground, less of it on steep faces
    float snow = smoothstep(1650.0, 1900.0, alt + (nz3.g - 0.5) * 500.0 + (nz2.b - 0.5) * 200.0) * (1.0 - smoothstep(0.40, 0.58, slope + (nz1.r - 0.5) * 0.15));
    col = mix(col, vec3(0.86, 0.89, 0.93), snow);
    // the lake and pond beds, and the wet line along their shores
    for (int i = 0; i < 3; i++) {
      float inW = step(distance(wp.xz, uWater[i].xy), uWater[i].w);
      float under = uWater[i].z - wp.y;
      col = mix(col, vec3(0.30, 0.27, 0.19) * (0.8 + 0.4 * nz1.r), smoothstep(-0.35, 0.05, under) * inW * 0.8);                  // wet sand and silt at the water's edge
      col = mix(col, vec3(0.07, 0.075, 0.05), smoothstep(0.3, 2.2, under) * inW * 0.8);
    }
    diffuseColor.rgb = col;
    gRough = mix(mix(0.93, 0.82, wSteep), 0.55, snow);
    float nStr = fNear * (1.0 - wCan) * 0.9;
    // beyond the reach of the normal maps: crags from noise, so far slopes are not smooth
    float fFar = smoothstep(300.0, 1500.0, dist) * (1.0 - wCan);
    vec2 crag = (texture2D(tNoise, wp.xz / 310.0).rg - 0.5) * 0.9 + (texture2D(tNoise, wp.xz / 83.0).gb - 0.5) * 0.6;
    vec3 nW = normalize(wn + rockN + vec3(dn.x, 0.0, dn.y) * nStr * (1.0 - wSteep) + vec3(cn2 - 0.5, 0.0, cn - 0.5) * wCan * 0.9 + vec3(crag.x, 0.0, crag.y) * fFar * (0.35 + slope));
    gNrm = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = gNrm;')
  }
  m.customProgramCacheKey = () => 'loco-terrain'
  return m
}

/**
 * Build the terrain. Returns { group, material, stats }. Heavy (about a second): yields to the event loop between
 * batches and reports progress.
 */
export async function createTerrain({ renderer, onProgress, noiseTex }) {
  const tex = await loadArrays(renderer)
  const leaves = collectLeaves()                            // (this also builds the track tables: PORTALS is filled now)
  const material = makeMaterial(tex, noiseTex)
  const batches = new Map()
  for (const l of leaves) {
    // (small batches near the line: the frustum and the shadow camera cull them well; only they cast shadows)
    const g = l.size <= 128 ? 512 : l.size <= 512 ? 2048 : l.size <= 4096 ? 8192 : 16384
    const key = g + ':' + Math.floor(l.x0 / g) + ':' + Math.floor(l.z0 / g)
    let b = batches.get(key); if (!b) batches.set(key, b = { leaves: [], near: g === 512 })
    b.leaves.push(l)
  }
  const group = new THREE.Group(); group.name = 'terrain'
  const V = (N + 1) * (N + 1)
  let done = 0, tris = 0, last = performance.now()
  const lod = []                 // the batches along the line: geometry, box, index ranges of the three levels, level in use
  const OUT = [900, 2400], IN = [800, 2200]
  for (const b of batches.values()) {
    const n = b.leaves.length
    const pos = new Float32Array(n * V * 3), nrm = new Float32Array(n * V * 3), mat = new Float32Array(n * V * 4)
    const idx = new (n * V > 65535 ? Uint32Array : Uint16Array)(n * N * N * 6 * (b.near ? 1 + 1 / 4 + 1 / 16 : 1))
    let minY = 1e9, maxY = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
    b.leaves.forEach((l, li) => {
      fillLeaf(l, pos, nrm, mat, li * V)
      let o = li * N * N * 6
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = li * V + j * (N + 1) + i, c = a + N + 1
        idx[o++] = a; idx[o++] = c; idx[o++] = a + 1; idx[o++] = a + 1; idx[o++] = c; idx[o++] = c + 1
      }
      minY = Math.min(minY, l.minY); maxY = Math.max(maxY, l.maxY)
      x0 = Math.min(x0, l.x0); x1 = Math.max(x1, l.x0 + l.size); z0 = Math.min(z0, l.z0); z1 = Math.max(z1, l.z0 + l.size)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    g.setAttribute('aM', new THREE.BufferAttribute(mat, 4))
    if (b.near) {
      // the same leaves with every second and every fourth vertex
      let o = n * N * N * 6
      b.ranges = [0, o]
      for (const st of [2, 4]) {
        for (let li = 0; li < n; li++) for (let j = 0; j < N; j += st) for (let i = 0; i < N; i += st) {
          const a = li * V + j * (N + 1) + i, c = a + st * (N + 1)
          idx[o++] = a; idx[o++] = c; idx[o++] = a + st; idx[o++] = a + st; idx[o++] = c; idx[o++] = c + st
        }
        b.ranges.push(o)
      }
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    if (b.near) { g.setDrawRange(0, b.ranges[1]); lod.push({ g, box: null, ranges: b.ranges, level: 0 }) }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY, z0), new THREE.Vector3(x1, maxY, z1))
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere())
    if (b.near) lod[lod.length - 1].box = g.boundingBox
    const mesh = new THREE.Mesh(g, material)
    mesh.receiveShadow = true; mesh.castShadow = b.near; mesh.matrixAutoUpdate = false
    mesh.name = 'terrain-batch'
    mesh.renderOrder = 9          // after the trains, the buildings and the forest: most of the ground is behind something
    group.add(mesh)
    tris += n * N * N * 2; done += n
    if (performance.now() - last > 40) { onProgress?.(done / leaves.length, 'terrain'); await new Promise(r => setTimeout(r, 0)); last = performance.now() }
  }
  wantCache.clear()
  return {
    group, material, stats: { leaves: leaves.length, batches: batches.size, triangles: tris },
    /** Pick each near batch's index list by its distance from the camera (with hysteresis). No allocation. */
    update(camPos) {
      for (let i = 0; i < lod.length; i++) {
        const b = lod[i], d = b.box.distanceToPoint(camPos)
        let L = b.level
        if (L < 2 && d > OUT[L]) L++; else if (L > 0 && d < IN[L - 1]) L--
        if (L !== b.level) { b.level = L; b.g.setDrawRange(b.ranges[L], b.ranges[L + 1] - b.ranges[L]) }
      }
    },
    /** All near batches at one level (0 fine ... 2), e.g. for a capture from somewhere else; the next update() puts them back step by step. */
    setLevel(L) { for (const b of lod) { b.level = L; b.g.setDrawRange(b.ranges[L], b.ranges[L + 1] - b.ranges[L]) } },
  }
}
