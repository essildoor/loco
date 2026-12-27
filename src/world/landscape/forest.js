// The forest: a small pool of tree models (threejs-tree-gen), each instanced thousands of times.
//   near    three mesh levels per model, drawn as instanced meshes whose instance lists are refilled from a 16 m grid
//           whenever the camera has moved a few metres (typed-array copies only, nothing allocated)
//   beyond  depth impostors (two triangles each) in static 1 km sectors; the impostor shader itself drops the instances
//           that are inside the mesh radius, so the two sets are complementary without any per-instance bookkeeping
// Shadows of all trees come from the impostors (cheap, and good enough at shadow-map resolution).
import * as THREE from 'three'
import { createForestModel, bakeImpostor, createImpostor } from 'threejs-tree-gen'
import { groundHeight, groundInfo, lineDistance, LAKE, SUN } from './height.js'
import { noise2, hash2, sstep } from './noise.js'
import { AMBIENT_SKY, AMBIENT_GROUND } from './sky.js'

// kind: 0 broadleaf, 1 conifer, 2 shrub.  r = crown radius (m) at scale 1, for the clearance from the track.
const MODELS = [
  { id: 'birch1', kind: 0, r: 3.2, recipe: { species: 'Silver Birch', seed: 11, height: 18, autumn: 0.62, autumnColour: '#d9a21a' } },
  { id: 'birch2', kind: 0, r: 3.0, recipe: { species: 'Silver Birch', seed: 27, height: 15, autumn: 0.74, autumnColour: '#e0a50f' } },
  { id: 'beech1', kind: 0, r: 6.5, recipe: { species: 'European Beech', seed: 5, height: 24, autumn: 0.72, autumnColour: '#b5521a' } },
  { id: 'beech2', kind: 0, r: 6.0, recipe: { species: 'European Beech', seed: 19, height: 21, autumn: 0.58, autumnColour: '#c7791c' } },
  { id: 'maple', kind: 0, r: 6.0, recipe: { species: 'Norway Maple', seed: 8, height: 20, autumn: 0.8, autumnColour: '#c8341a' } },
  { id: 'aspen', kind: 0, r: 3.6, recipe: { species: 'European Aspen', seed: 3, height: 19, autumn: 0.7, autumnColour: '#e2b616' } },
  { id: 'larch', kind: 1, r: 4.2, recipe: { species: 'European Larch', seed: 14, height: 25, leaf: '#b98a1c', tips: '#dcae2e' } },
  { id: 'spruce1', kind: 1, r: 4.6, recipe: { species: 'Norway Spruce', seed: 4, height: 29 } },
  { id: 'spruce2', kind: 1, r: 4.0, recipe: { species: 'Norway Spruce', seed: 31, height: 23 } },
  { id: 'pine', kind: 1, r: 5.0, recipe: { species: 'Scots Pine', seed: 9, height: 21 } },
]
const R0 = 15, R1 = 32, R2 = 62            // mesh level radii (m); impostors beyond R2
const CAP = [28, 72, 200]                  // instances per model per level
const SECTOR = 1024, CELL = 16
const CAST_R = 190                         // trees further than this from the camera cast no shadow
const CAST_EDGE = 42                      // nor do trees deeper than this inside the forest (the ground there is shaded anyway)
const SPACING = 6.2                        // one candidate site per 6.2 m square

const DBG = globalThis.__LANDSCAPE_DEBUG ?? {}
function patchImpostor(mesh, shared) {
  const m = mesh.material, dm = mesh.customDepthMaterial
  Object.assign(m.uniforms, shared)
  const cull = (test) => `uniform vec3 uLodEye; uniform float uLodR, uCastR; attribute float aCast;
void main(){
 #ifdef USE_INSTANCING
 { vec4 lp = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float ld = distance(lp.xz, uLodEye.xz); if (${test}) { gl_Position = vec4(2., 2., 2., 1.); return; } }
 #endif`
  // colour pass: the instances inside the mesh radius are drawn as meshes instead
  m.vertexShader = m.vertexShader.replace('void main(){', cull('ld < uLodR'))
  // the impostor shader knows ambient and hemisphere lights only: give it the sky's share of the light, and shade the
  // lower part of the crowns and the trunks, which stand in each other's shadow (no shadow map out there)
  m.fragmentShader = m.fragmentShader
    .replace('uniform int diagnostic;', 'uniform int diagnostic; uniform vec3 uAmbS, uAmbG;')
    .replace('vec3 light=ambientLightColor,spec=vec3(0);', `float tgUp=dot(n,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz));
 float tgOcc=mix(.28,1.,smoothstep(-.75,.15,point.y+.35*tgUp));
 vec3 light=ambientLightColor+mix(uAmbG,uAmbS,.5+.5*tgUp)*mix(.45,1.,tgOcc),spec=vec3(0);`)
    .replace('illuminate(l.color*sh,l.direction,n,V,rough,light,spec);', 'illuminate(l.color*sh*tgOcc,l.direction,n,V,rough,light,spec);')
    .replace('gl_FragDepth=gl_FragCoord.z;', '')
  // shadow pass: one view, no parallax, flat depth; only the trees near open ground and near the camera cast
  dm.defines = { ...dm.defines, FAST_VIEW: 1, PLANE_DEPTH: 1, PARALLAX_STEPS: 0 }
  delete dm.defines.ADAPTIVE_VIEW; delete dm.defines.TG_RECEIVE_SHADOW; delete dm.defines.BILINEAR_VIEW
  dm.vertexShader = dm.vertexShader.replace('void main(){', cull('aCast < .5 || ld > uCastR'))
  dm.fragmentShader = dm.fragmentShader.replace('gl_FragDepth=gl_FragCoord.z;', '').replace('gl_FragColor=vec4(vec3(gl_FragDepth),1.);', 'gl_FragColor=vec4(vec3(gl_FragCoord.z),1.);')
  m.needsUpdate = dm.needsUpdate = true
}

/** The wind uniforms of a tree model, taken out once so update() can set them without calling into the library. */
function windState(tree) {
  const fake = { onBeforeCompile() {}, customProgramCacheKey() { return '' }, needsUpdate: false }
  tree.bindImpostorWind({ material: fake, customDepthMaterial: { onBeforeCompile() {}, customProgramCacheKey() { return '' } } })
  const sh = { uniforms: {}, vertexShader: '' }
  fake.onBeforeCompile(sh, null)
  return { clock: sh.uniforms.tgTime, force: sh.uniforms.tgStrength, breeze: sh.uniforms.tgBreeze, flutter: sh.uniforms.tgFlutter }
}

const yieldNow = () => new Promise(r => setTimeout(r, 0))

export async function createForest({ renderer, onProgress }) {
  const group = new THREE.Group(); group.name = 'forest'
  const shared = { uLodEye: { value: new THREE.Vector3(1e9, 0, 1e9) }, uLodR: { value: R2 }, uCastR: { value: CAST_R }, uAmbS: { value: AMBIENT_SKY }, uAmbG: { value: AMBIENT_GROUND } }

  // ---- models: three mesh levels and an impostor atlas each -------------------------------------------------------
  const models = []
  for (const [i, def] of MODELS.entries()) {
    const tree = createForestModel(def.recipe, { detail: 0.12, resolution: 256, meshlets: false, levels: [0.16, 0.05] })
    tree.updateWind(0, 0.4)
    const atlas = bakeImpostor(renderer, tree, { system: 'depth', grid: 5, tile: 192, leafMask: true, backlight: 0.22, depthMode: DBG.impDepth ?? 'plane', parallax: DBG.impParallax ?? 'none' })
    const levels = [tree, tree.reductions[0], tree.reductions[1]]
    const leafMat = tree.children[1].material, barkMat = tree.children[0].material
    leafMat.envMapIntensity = 0.75; barkMat.envMapIntensity = 0.8
    const near = levels.map((lv, L) => {
      const im = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 16), 16); im.setUsage(THREE.DynamicDrawUsage)
      const ic = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 3), 3); ic.setUsage(THREE.DynamicDrawUsage)
      const meshes = []
      for (const part of lv.children) {
        if (!part.geometry.index.count) continue
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, CAP[L])
        mesh.instanceMatrix = im
        if (part.name === 'leaf') mesh.instanceColor = ic
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false
        mesh.castShadow = false; mesh.receiveShadow = true
        mesh.name = `${def.id}-L${L}-${part.name}`
        group.add(mesh); meshes.push(mesh)
      }
      return { im, ic, meshes, n: 0, tris: lv.stats?.triangles ?? tree.stats.triangles }
    })
    models.push({ def, tree, atlas, near, wind: windState(tree), height: tree.bounds.max.y })
    onProgress?.((i + 1) / MODELS.length * 0.6, 'trees')
    await yieldNow()
  }

  // ---- placement -------------------------------------------------------------------------------------------------
  const X0 = -2300, X1 = 6900, Z0 = -2100, Z1 = 1700
  const info = { h: 0, D: 0, forest: 0, s: 0, side: 1 }
  const P = [], F = 11                        // x, y, z, yaw, sxz, sy, model, tint (r, g, b), casts a shadow
  // how deep in the forest a tree stands: the least forest density found 0 / 21 / 42 m down-sun of it tells whether
  // its shadow can reach open ground
  const sunX = -Math.sin(SUN.azimuth * Math.PI / 180), sunZ = Math.cos(SUN.azimuth * Math.PI / 180), probe = { h: 0, D: 0, forest: 0, s: 0, side: 1 }
  const edgeDepth = (x, z, here) => {
    if (here.forest < 0.8 || here.D < 40) return 0
    for (let d = 14; d <= 56; d += 14) { groundInfo(x - sunX * d, z - sunZ * d, probe); if (probe.forest < 0.5) return d - 14 }
    return 99
  }
  const nx = Math.ceil((X1 - X0) / SPACING), nz = Math.ceil((Z1 - Z0) / SPACING)
  let last = performance.now()
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const h1 = hash2(i, j, 1)
      const x = X0 + (i + hash2(i, j, 2)) * SPACING, z = Z0 + (j + hash2(i, j, 3)) * SPACING
      const dF = lineDistance(x, z)
      // thinner stands far from the line: there the ground itself is coloured as canopy
      const keep = dF < 150 ? 1 : dF < 400 ? 0.6 : dF < 800 ? 0.32 : dF < 1600 ? 0.15 : 0
      if (h1 >= keep) continue
      groundInfo(x, z, info)
      if (h1 >= keep * info.forest) continue
      if (info.h < LAKE.level + 0.6 && Math.hypot(x - LAKE.x, z - LAKE.z) < 500) continue
      // species: conifers gain with height and in their own groves; birch and aspen at the edges
      const conif = noise2(x / 330 + 17.1, z / 330 - 4.2) * 0.9 + noise2(x / 90, z / 90) * 0.35 + (info.h - 150) / 500
      const grove = noise2(x / 150 - 8.8, z / 150 + 2.6) + noise2(x / 45 + 1.1, z / 45) * 0.5
      const edge = info.forest < 0.7 || info.D < 26
      const r = hash2(i, j, 4)
      let m
      if (conif + (r - 0.5) * 0.5 > 0.28) m = grove > 0.25 ? 6 : r < 0.45 ? 7 : r < 0.8 ? 8 : 9
      else if (edge && r < 0.55) m = r < 0.3 ? 0 : r < 0.42 ? 1 : 5
      else m = grove > 0.3 ? (r < 0.6 ? 2 : 3) : grove < -0.35 ? (r < 0.5 ? 0 : r < 0.8 ? 1 : 5) : r < 0.3 ? 2 : r < 0.5 ? 3 : r < 0.66 ? 4 : r < 0.84 ? 0 : 5
      const def = MODELS[m]
      const s = (0.82 + 0.4 * hash2(i, j, 5)) * (keep < 1 ? 1.12 : 1)
      if (info.D - def.r * s < 6.8) continue                                   // crowns stay off the wires
      const e = 0.6
      const sl = Math.hypot(groundHeight(x + e, z) - groundHeight(x - e, z), groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e)
      if (sl > 0.95) continue
      const b = 0.84 + 0.3 * hash2(i, j, 6), hue = (hash2(i, j, 7) - 0.5) * 0.16
      P.push(x, info.h - 0.12 - sl * 0.4, z, hash2(i, j, 8) * 6.2832, s * (0.9 + 0.2 * hash2(i, j, 9)), s, m, b * (1 + hue), b, b * (1 - hue), edgeDepth(x, z, info) < CAST_EDGE ? 1 : 0)
    }
    if (performance.now() - last > 40) { onProgress?.(0.6 + 0.3 * j / nz, 'forest'); await yieldNow(); last = performance.now() }
  }
  const count = P.length / F

  // ---- instance matrices, sorted into grid cells -------------------------------------------------------------------
  const gnx = Math.ceil((X1 - X0) / CELL), gnz = Math.ceil((Z1 - Z0) / CELL)
  const cellOf = new Int32Array(count), cellStart = new Uint32Array(gnx * gnz + 1)
  for (let k = 0; k < count; k++) {
    const c = Math.floor((P[k * F + 2] - Z0) / CELL) * gnx + Math.floor((P[k * F] - X0) / CELL)
    cellOf[k] = c; cellStart[c + 1]++
  }
  for (let c = 0; c < gnx * gnz; c++) cellStart[c + 1] += cellStart[c]
  const fill = cellStart.slice(0, gnx * gnz)
  const MAT = new Float32Array(count * 16), TINT = new Float32Array(count * 3), MODEL = new Uint8Array(count), CASTER = new Uint8Array(count), PX = new Float32Array(count), PZ = new Float32Array(count)
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0)
  for (let k = 0; k < count; k++) {
    const o = k * F, t = fill[cellOf[k]]++
    mtx.compose(v3.set(P[o], P[o + 1], P[o + 2]), qt.setFromAxisAngle(yAxis, P[o + 3]), sc.set(P[o + 4], P[o + 5], P[o + 4]))
    mtx.toArray(MAT, t * 16)
    TINT[t * 3] = P[o + 7]; TINT[t * 3 + 1] = P[o + 8]; TINT[t * 3 + 2] = P[o + 9]
    MODEL[t] = P[o + 6]; PX[t] = P[o]; PZ[t] = P[o + 2]; CASTER[t] = P[o + 10]
  }

  // ---- impostor sectors --------------------------------------------------------------------------------------------
  const buckets = new Map()
  for (let t = 0; t < count; t++) {
    const key = MODEL[t] + ':' + Math.floor(PX[t] / SECTOR) + ':' + Math.floor(PZ[t] / SECTOR)
    let b = buckets.get(key); if (!b) buckets.set(key, b = { model: MODEL[t], ids: [] })
    b.ids.push(t)
  }
  const col = new THREE.Color()
  let impostors = 0
  for (const b of buckets.values()) {
    const n = b.ids.length, mats = new Float32Array(n * 16)
    for (let i = 0; i < n; i++) mats.set(MAT.subarray(b.ids[i] * 16, b.ids[i] * 16 + 16), i * 16)
    const md = models[b.model]
    const mesh = createImpostor(md.atlas, { matrices: mats, castShadow: true, receiveShadow: !!DBG.impShadow, adaptive: !DBG.impFast, fast: !!DBG.impFast })
    const cast = new Float32Array(n); for (let i = 0; i < n; i++) cast[i] = CASTER[b.ids[i]]
    mesh.geometry.setAttribute('aCast', new THREE.InstancedBufferAttribute(cast, 1))
    for (let i = 0; i < n; i++) mesh.setColorAt(i, col.fromArray(TINT, b.ids[i] * 3))
    patchImpostor(mesh, shared)
    md.tree.bindImpostorWind(mesh)
    mesh.computeBoundingBox(); mesh.computeBoundingSphere()
    mesh.matrixAutoUpdate = false
    mesh.name = 'impostors-' + md.def.id
    group.add(mesh); impostors++
  }
  onProgress?.(1, 'forest')

  // ---- run time ----------------------------------------------------------------------------------------------------
  const eye = shared.uLodEye.value
  let lastX = 1e9, lastZ = 1e9
  const r0 = R0 * R0, r1 = R1 * R1, r2 = R2 * R2
  function refill(cx, cz) {
    lastX = cx; lastZ = cz; eye.set(cx, 0, cz)
    for (const md of models) for (const lv of md.near) lv.n = 0
    const i0 = Math.max(0, Math.floor((cx - R2 - X0) / CELL)), i1 = Math.min(gnx - 1, Math.floor((cx + R2 - X0) / CELL))
    const j0 = Math.max(0, Math.floor((cz - R2 - Z0) / CELL)), j1 = Math.min(gnz - 1, Math.floor((cz + R2 - Z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * gnx + i
      for (let t = cellStart[c], e = cellStart[c + 1]; t < e; t++) {
        const dx = PX[t] - cx, dz = PZ[t] - cz, d2 = dx * dx + dz * dz
        if (d2 >= r2) continue
        const L = d2 < r0 ? 0 : d2 < r1 ? 1 : 2, lv = models[MODEL[t]].near[L]
        if (lv.n >= CAP[L]) continue
        const a = lv.im.array, o = lv.n * 16, s = t * 16
        for (let q = 0; q < 16; q++) a[o + q] = MAT[s + q]
        const cc = lv.ic.array
        cc[lv.n * 3] = TINT[t * 3]; cc[lv.n * 3 + 1] = TINT[t * 3 + 1]; cc[lv.n * 3 + 2] = TINT[t * 3 + 2]
        lv.n++
      }
    }
    for (const md of models) for (const lv of md.near) {
      for (const mesh of lv.meshes) { mesh.count = lv.n; mesh.visible = lv.n > 0 }
      if (lv.n) { lv.im.needsUpdate = true; lv.ic.needsUpdate = true }
    }
  }
  const camPos = new THREE.Vector3()
  const WIND_DIR = 35 * Math.PI / 180
  for (const md of models) md.wind.breeze.value.set(Math.cos(WIND_DIR), Math.sin(WIND_DIR))
  const stats = { trees: count, models: models.length, impostorBatches: impostors, nearTriangles: () => models.reduce((a, md) => a + md.near.reduce((b, lv) => b + lv.n * lv.tris, 0), 0) }
  return {
    group, stats, models,
    update(camera, time) {
      camera.getWorldPosition(camPos)
      const dx = camPos.x - lastX, dz = camPos.z - lastZ
      if (dx * dx + dz * dz > 16) refill(camPos.x, camPos.z)
      // a light, gusty breeze
      const gust = 0.34 + 0.12 * Math.sin(time * 0.31) + 0.07 * Math.sin(time * 0.83 + 1.3)
      for (let i = 0; i < models.length; i++) { const w = models[i].wind; w.clock.value = time; w.force.value = gust }
    },
    /** Compile the mesh-level programs now (behind the loading screen) instead of on first approach. */
    prewarm(camera, scene) {
      const saved = []
      for (const md of models) for (const lv of md.near) for (const mesh of lv.meshes) { saved.push([mesh, mesh.visible, mesh.count]); mesh.visible = true; mesh.count = 1 }
      try { renderer.compile(scene, camera) } finally { for (const [mesh, v, c] of saved) { mesh.visible = v; mesh.count = c } }
    },
  }
}
