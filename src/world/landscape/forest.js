// The forest: a small pool of tree, shrub and boulder models (threejs-tree-gen), each instanced thousands of times.
//   near    three mesh levels per model, drawn as instanced meshes whose instance lists are refilled from a 16 m grid
//           whenever the camera moves or turns (typed-array copies only, nothing allocated; culled to the view cone)
//   beyond  depth impostors (two triangles each) in static 2 km sectors; the impostor shader itself drops the instances
//           that are inside the mesh radius, so the two sets are complementary without any per-instance bookkeeping
// The switch distances scale with the height of each plant, so a shrub becomes an impostor a few metres away and a
// tall spruce stays a mesh for 70 m. Shadows of all plants come from the impostors (cheap, and good enough at
// shadow-map resolution), and only from those that stand near open ground and near the camera.
import * as THREE from 'three'
import { createForestModel, bakeImpostor, createImpostor } from 'threejs-tree-gen'
import { groundHeight, groundInfo, lineDistance, bridgeDistance, rockiness, lakeR, pondE, fpondE, builtDistance, clearing, riverInfo, LAKE, POND, RIVER_HALF, SUN, FORMATION_HALF } from './height.js'
import { noise2, hash2, sstep } from './noise.js'
import { AMBIENT_SKY, AMBIENT_GROUND } from './sky.js'

// kind: 0 broadleaf, 1 conifer, 2 shrub, 3 rock.  r = crown radius (m) at scale 1, for the clearance from the track.
const MODELS = [
  { id: 'birch1', kind: 0, r: 3.2, recipe: { species: 'Silver Birch', seed: 11, height: 19, autumn: 0.52, autumnColour: '#d2a31c' } },
  { id: 'birch2', kind: 0, r: 3.0, recipe: { species: 'Silver Birch', seed: 27, height: 16, autumn: 0.68, autumnColour: '#d9a514' } },
  { id: 'beech1', kind: 0, r: 6.5, recipe: { species: 'European Beech', seed: 5, height: 25, autumn: 0.6, autumnColour: '#a8601c' } },
  { id: 'beech2', kind: 0, r: 6.0, recipe: { species: 'European Beech', seed: 19, height: 22, autumn: 0.46, autumnColour: '#b88a22' } },
  { id: 'maple', kind: 0, r: 6.0, recipe: { species: 'Norway Maple', seed: 8, height: 20, autumn: 0.66, autumnColour: '#bf4a1c' } },
  { id: 'aspen', kind: 0, r: 3.6, recipe: { species: 'European Aspen', seed: 3, height: 20, autumn: 0.62, autumnColour: '#dcb21a' } },
  { id: 'larch', kind: 1, r: 4.2, recipe: { species: 'European Larch', seed: 14, height: 26, leaf: '#a98522', tips: '#cfa430' } },
  { id: 'spruce1', kind: 1, r: 4.6, recipe: { species: 'Norway Spruce', seed: 4, height: 30 } },
  { id: 'spruce2', kind: 1, r: 4.0, recipe: { species: 'Norway Spruce', seed: 31, height: 24 } },
  { id: 'pine', kind: 1, r: 5.0, recipe: { species: 'Scots Pine', seed: 9, height: 22 } },
  { id: 'hazel', kind: 2, r: 1.8, recipe: { species: 'Common Hazel', seed: 2, autumn: 0.3, autumnColour: '#8f7a2c' }, dim: 0.72 },
  { id: 'boulder', kind: 3, r: 1.0, recipe: { species: 'Granite Boulder', seed: 3 }, rock: true, dim: 0.62 },
  { id: 'erratic', kind: 3, r: 1.0, recipe: { species: 'Glacial Erratic', seed: 7 }, rock: true, dim: 0.66 },
]
const M = Object.fromEntries(MODELS.map((m, i) => [m.id, i]))
const FAR_MODEL = [0, 0, 2, 2, 2, 0, 6, 7, 7, 7]   // fewer kinds far from the line: fewer draw calls
const REF_H = 22                             // a plant this tall switches levels at R0 / R1 / R2 metres
const R0 = 19, R1 = 36, R2 = 64
const CAP = [40, 110, 260]                   // instances per model per level
const SECTOR = 2048, CELL = 16
const CAST_R = 190                           // plants further than this from the camera cast no shadow
const CAST_EDGE = 42                         // nor do trees deeper than this inside the forest (the ground there is shaded anyway)
const SPACING = 7.0                          // one tree site per 7 m square
const CLEAR = 10.0                           // no nominal crown (the table's r) closer than this to a track centre line (masts stand at 3.2 m)
const EDGE = 9.0                             // and no leaf or twig at all (the model's real reach) closer than this: the vegetation line a railway keeps
const DBG = globalThis.__LANDSCAPE_DEBUG ?? {}

function patchImpostor(mesh, shared, height) {
  const m = mesh.material, dm = mesh.customDepthMaterial
  Object.assign(m.uniforms, shared, { uTreeH: { value: height / REF_H } })
  const cull = (test) => `uniform vec3 uLodEye; uniform float uLodR, uCastR, uTreeH; attribute float aCast;
void main(){
 #ifdef USE_INSTANCING
 { vec4 lp = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float ld = distance(lp.xz, uLodEye.xz);
   float lr = uLodR * clamp(uTreeH * length(instanceMatrix[1].xyz), .12, 1.6);
   if (${test}) { gl_Position = vec4(2., 2., 2., 1.); return; } }
 #endif`
  // colour pass: the instances inside the mesh radius are drawn as meshes instead
  m.vertexShader = m.vertexShader.replace('void main(){', cull('ld < lr'))
  // the impostor shader knows ambient and hemisphere lights only: give it the sky's share of the light, and shade the
  // lower part of the crowns and the trunks, which stand in each other's shadow (no shadow map out there)
  m.fragmentShader = m.fragmentShader
    .replace('uniform int diagnostic;', 'uniform int diagnostic; uniform vec3 uAmbS, uAmbG;')
    .replace('vec3 light=ambientLightColor,spec=vec3(0);', `float tgUp=dot(n,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz));
 float tgOcc=mix(.3,1.,smoothstep(-.8,.1,point.y+.35*tgUp));
 vec3 light=ambientLightColor+mix(uAmbG,uAmbS,.5+.5*tgUp)*mix(.5,1.,tgOcc),spec=vec3(0);`)
    .replace('illuminate(l.color*sh,l.direction,n,V,rough,light,spec);', 'illuminate(l.color*sh*tgOcc,l.direction,n,V,rough,light,spec);')
    .replace('gl_FragDepth=gl_FragCoord.z;', '')
  // shadow pass: one view, no parallax, flat depth; only the plants near open ground and near the camera cast
  dm.defines = { ...dm.defines, FAST_VIEW: 1, PLANE_DEPTH: 1, PARALLAX_STEPS: 0 }
  delete dm.defines.ADAPTIVE_VIEW; delete dm.defines.TG_RECEIVE_SHADOW; delete dm.defines.BILINEAR_VIEW
  dm.vertexShader = dm.vertexShader.replace('void main(){', cull('aCast < .5 || ld > uCastR'))
  dm.fragmentShader = dm.fragmentShader.replace('gl_FragDepth=gl_FragCoord.z;', '').replace('gl_FragColor=vec4(vec3(gl_FragDepth),1.);', 'gl_FragColor=vec4(vec3(gl_FragCoord.z),1.);')
  m.needsUpdate = dm.needsUpdate = true
}

/** Mesh trees stand in each other's shade too: darken trunks and lower crowns by height. */
function shadeByHeight(material, height) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material), uH = { value: height * 0.5 }
  material.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r)
    sh.uniforms.uAOH = uH
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAOy;').replace('#include <project_vertex>', 'vAOy = position.y;\n#include <project_vertex>')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAOy; uniform float uAOH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, uAOH, vAOy));')
      // autumn leaves glow when the sun is behind them: more of the library's transmitted light
      .replace('(.098 * max(0.,-dot(geometryNormal,directLight.direction))', '(.42 * max(0.,-dot(geometryNormal,directLight.direction))')
  }
  material.customProgramCacheKey = () => key() + '-ao'
  material.needsUpdate = true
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
  const shared = { uLodEye: { value: new THREE.Vector3(1e9, 0, 1e9) }, uLodR: { value: R2 }, uCastR: { value: CAST_R }, uAmbS: { value: AMBIENT_SKY.clone() }, uAmbG: { value: AMBIENT_GROUND.clone() } }

  // ---- models: three mesh levels and an impostor atlas each -------------------------------------------------------
  const models = []
  for (const [i, def] of MODELS.entries()) {
    const tree = createForestModel(def.recipe, def.rock ? { detail: 0.25, resolution: 256, meshlets: false, levels: [0.3, 0.08] } : def.kind === 0 ? { detail: 0.26, resolution: 256, meshlets: false, levels: [0.092, 0.028] } : { detail: 0.12, resolution: 256, meshlets: false, levels: [0.2, 0.06] })
    const height = tree.bounds.max.y
    if (!def.rock) tree.updateWind(0, 0.4)
    const atlas = bakeImpostor(renderer, tree, { system: 'depth', grid: 5, tile: def.kind >= 2 ? 96 : 192, leafMask: !def.rock, backlight: def.rock ? 0 : 0.5, depthMode: 'plane', parallax: 'none' })
    const levels = [tree, tree.reductions[0], tree.reductions[1]]
    for (const part of tree.children) { part.material.envMapIntensity = 0.8; if (!def.rock) shadeByHeight(part.material, height) }
    const near = levels.map((lv, L) => {
      const im = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 16), 16); im.setUsage(THREE.DynamicDrawUsage)
      const ic = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 3), 3); ic.setUsage(THREE.DynamicDrawUsage)
      const meshes = []
      for (const part of lv.children) {
        if (!part.geometry.index.count) continue
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, CAP[L])
        mesh.instanceMatrix = im
        if (part.name === 'leaf' || def.rock) mesh.instanceColor = ic
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false
        mesh.castShadow = false; mesh.receiveShadow = true
        mesh.name = `${def.id}-L${L}-${part.name}`
        group.add(mesh); meshes.push(mesh)
      }
      return { im, ic, meshes, n: 0, tris: lv.stats?.triangles ?? tree.stats.triangles }
    })
    // the real reach of the crown from the trunk axis (the table's r is only the nominal one), for the clearances
    let crownR = 0
    for (const part of tree.children) { const p = part.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const d = Math.hypot(p.getX(k), p.getZ(k)); if (d > crownR) crownR = d } }
    models.push({ def, tree, atlas, near, wind: def.rock ? null : windState(tree), height, crownR })
    onProgress?.((i + 1) / MODELS.length * 0.6, 'trees')
    await yieldNow()
  }

  // ---- placement -------------------------------------------------------------------------------------------------
  const X0 = -2500, X1 = 7400, Z0 = -1900, Z1 = 2250
  const info = { h: 0, D: 0, forest: 0, s: 0, side: 1 }, river = { r: 0, level: 0, rim: 0 }
  const P = [], F = 11                        // x, y, z, yaw, sxz, sy, model, tint (r, g, b), casts a shadow
  // how deep in the forest a tree stands: the first open ground found down-sun of it tells whether its shadow matters
  const sunX = -Math.sin(SUN.azimuth * Math.PI / 180), sunZ = Math.cos(SUN.azimuth * Math.PI / 180), probe = { h: 0, D: 0, forest: 0, s: 0, side: 1 }
  const edgeDepth = (x, z, here) => {
    if (here.forest < 0.8 || here.D < 40) return 0
    for (let d = 14; d <= 56; d += 14) { groundInfo(x - sunX * d, z - sunZ * d, probe); if (probe.forest < 0.5) return d - 14 }
    return 99
  }
  const slopeAt = (x, z) => { const e = 0.6; return Math.hypot(groundHeight(x + e, z) - groundHeight(x - e, z), groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e) }
  let minClear = 1e9
  const put = (x, z, m, s, i, j, cast, sink) => {
    if (info.D < minClear) minClear = info.D
    const b = (0.80 + 0.34 * hash2(i, j, 6)) * (MODELS[m].dim ?? 1), hue = (hash2(i, j, 7) - 0.5) * 0.2
    // (stones are not balls: each lies flatter or stands taller than the model, and wider one way than the other does not matter at their size)
    const sy = MODELS[m].rock ? s * (0.45 + 0.6 * hash2(i, j, 12)) : s
    P.push(x, info.h - sink * (MODELS[m].rock ? sy / s : 1), z, hash2(i, j, 8) * 6.2832, s * (0.88 + 0.24 * hash2(i, j, 9)), sy, m, b * (1 + hue), b, b * (1 - hue * 0.6), cast)
  }
  let last = performance.now()
  // 1. the trees
  let nx = Math.ceil((X1 - X0) / SPACING), nz = Math.ceil((Z1 - Z0) / SPACING)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const h1 = hash2(i, j, 1)
      const x = X0 + (i + hash2(i, j, 2)) * SPACING, z = Z0 + (j + hash2(i, j, 3)) * SPACING
      const dF = lineDistance(x, z)
      // thinner stands far from the line: there the ground itself is coloured as canopy
      const keep = dF < 110 ? 1 : dF < 260 ? 0.62 : dF < 560 ? 0.34 : dF < 1400 ? 0.15 : 0
      if (h1 >= keep) continue
      groundInfo(x, z, info)
      if (h1 >= keep * info.forest) continue
      if (info.h < POND.level + 0.6 && pondE(x, z) < 1.6) continue
      // species: conifers gain with height and stand in their own groves; birch and aspen at the edges
      // (and by stretch: dark spruce on the north-facing slopes south of the line, beech in the valley by the depot,
      // pine and larch about the rock passage, golden birch and larch round the lake)
      const south = sstep(470, 640, z) * (1 - sstep(4300, 4900, x)), valley = (1 - sstep(80, 320, z)) * (1 - sstep(1800, 2300, x))
      const crag = sstep(2150, 2300, x) * (1 - sstep(2750, 2950, x)) * (1 - sstep(60, 200, z))
      const conif = noise2(x / 330 + 17.1, z / 330 - 4.2) * 0.9 + noise2(x / 90, z / 90) * 0.35 + (info.h - 120) / 450 + 0.8 * south - 0.3 * valley + 0.35 * crag
      const grove = noise2(x / 150 - 8.8, z / 150 + 2.6) + noise2(x / 45 + 1.1, z / 45) * 0.5
      const edge = info.forest < 0.7 || info.D < 28
      const r = hash2(i, j, 4), r2 = hash2(i, j, 10)
      let m
      if (conif + (r2 - 0.5) * 0.7 > 0.12) m = grove > 0.3 ? M.larch : r < 0.42 ? M.spruce1 : r < 0.78 ? M.spruce2 : M.pine
      else if (edge && r < 0.5) m = r < 0.26 ? M.birch1 : r < 0.4 ? M.birch2 : M.aspen
      else m = grove > 0.3 ? (r < 0.55 ? M.beech1 : r < 0.9 ? M.beech2 : M.maple) : grove < -0.3 ? (r < 0.45 ? M.birch1 : r < 0.75 ? M.birch2 : M.aspen)
        : r < 0.26 ? M.beech1 : r < 0.5 ? M.beech2 : r < 0.6 ? M.maple : r < 0.8 ? M.birch1 : r < 0.9 ? M.larch : M.aspen
      if (x > LAKE.x - 760 && x < LAKE.x + 760 && z > LAKE.z - 760 && z < LAKE.z + 760) {
        const rl = lakeR(x, z)
        if (rl < 700 && r2 < 1 - sstep(520, 700, rl) * 0.8) m = r < 0.36 ? M.birch1 : r < 0.62 ? M.birch2 : r < 0.86 ? M.larch : M.aspen
      }
      if (crag > 0.5 && m === M.spruce1 && r2 < 0.5) m = M.pine
      let small = 1
      riverInfo(x, z, river)
      if (river.r < river.rim) { m = r < 0.5 ? M.birch2 : r < 0.8 ? M.aspen : M.birch1; small = 0.42 + 0.25 * r2 }   // on the gravel: young growth only
      if (dF > 450) m = FAR_MODEL[m]
      const def = MODELS[m]
      const s = (0.8 + 0.42 * hash2(i, j, 5)) * (keep < 1 ? 1.15 : 1) * small
      if (info.D - def.r * s < CLEAR) continue
      // the railway's cut edge: the real reach of this tree's crown (put() scales it the same way) stays EDGE clear of
      // every track centre line, unless the tree stands wholly above the wire (over a portal, on top of the rock wall)
      const cr = models[m].crownR * s * (0.88 + 0.24 * hash2(i, j, 9))
      if (info.D - cr < EDGE && info.h < 9) continue
      if (bridgeDistance(x, z) < EDGE + cr) continue                      // and of a bridge's centre line, wherever the tree's foot is
      if (builtDistance(x, z) < Math.max(3.5, 0.6 * cr)) continue         // off roads, yards and roofs (a crown may hang over a lane)
      const sl = slopeAt(x, z)
      if (sl > 0.95) continue
      put(x, z, m, s, i, j, edgeDepth(x, z, info) < CAST_EDGE ? 1 : 0, 0.12 + sl * 0.4)
    }
    if (performance.now() - last > 40) { onProgress?.(0.6 + 0.2 * j / nz, 'forest'); await yieldNow(); last = performance.now() }
  }
  const trees = P.length / F
  // 2. the understorey near the line: hazel, saplings, young spruce, thickest along the forest edge; boulders
  const US = 3.6, UX0 = -760, UX1 = 6130, UZ0 = -640, UZ1 = 980
  nx = Math.ceil((UX1 - UX0) / US); nz = Math.ceil((UZ1 - UZ0) / US)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const h1 = hash2(i, j, 21)
      if (h1 > 0.6) continue
      const x = UX0 + (i + hash2(i, j, 22)) * US, z = UZ0 + (j + hash2(i, j, 23)) * US
      if (lineDistance(x, z) > 210) continue
      groundInfo(x, z, info)
      if (info.D < FORMATION_HALF + 0.6 || (info.h < POND.level + 0.4 && pondE(x, z) < 1.6)) continue
      const bd = builtDistance(x, z)
      if (bd < 1.5 || fpondE(x, z) < 1.12) continue
      const r = hash2(i, j, 24)
      // the river bed and its gravel bars: stones, the bigger ones standing in the stream
      riverInfo(x, z, river)
      if (river.r < river.rim + 6) {
        const inStream = river.r < RIVER_HALF + 1
        if (h1 < (inStream ? 0.035 : 0.06) && slopeAt(x, z) < 1.1) {
          const big = hash2(i, j, 25)
          put(x, z, r < 0.5 ? M.boulder : M.erratic, inStream ? 0.7 + 1.5 * big : 0.3 + 1.6 * big * big, i, j, 1, inStream ? 0.5 : 0.1 + 0.3 * big)
        }
        if (river.r < RIVER_HALF + 8 || h1 > 0.1) continue
      }
      const edgeZone = info.forest > 0.03 && (info.forest < 0.93 || info.D < 30)
      const sl = slopeAt(x, z)
      // boulders: on cut slopes, in the open, and here and there in the forest
      const scree = rockiness(x, z)
      if (h1 < (scree > 0.3 ? 0.03 : sl > 0.25 && info.D < 60 ? 0.05 : 0.004) && sl < 1.3 && info.D > (scree > 0.3 ? 7.2 : FORMATION_HALF + 2.5)) {
        const big = hash2(i, j, 25)
        // now and then a rock the size of a hut: an outcrop
        const s = hash2(i, j, 26) < 0.06 && info.D > 20 ? 2.4 + 2.6 * big : 0.35 + 1.5 * big * big
        if (info.D - s * 1.2 > 6.2 && bd > 1.5 + 1.2 * s) put(x, z, r < 0.5 ? M.boulder : M.erratic, s, i, j, 1, 0.1 + 0.25 * big + (s > 2 ? 0.5 : 0))
        continue
      }
      if (scree > 0.5) continue
      if (sl > 0.8) continue
      let p = info.forest < 0.03 ? 0.004 : edgeZone ? 0.42 : info.forest > 0.9 ? 0.07 : 0.012 + 0.05 * info.forest
      const cl = clearing(x, z); if (cl < 0.9) p = Math.min(p, 0.004 + 0.4 * Math.max(0, cl - 0.5))     // a clearing is kept open: no thicket round its edge
      if (h1 >= p) continue
      let m, s
      if (r < 0.3) { m = M.hazel; s = 0.5 + 0.6 * hash2(i, j, 5) }
      else if (r < 0.62) { m = M.spruce2; s = 0.09 + 0.2 * hash2(i, j, 5) }
      else if (r < 0.84) { m = M.birch2; s = 0.18 + 0.28 * hash2(i, j, 5) }
      else { m = M.beech2; s = 0.13 + 0.2 * hash2(i, j, 5) }
      if (info.D - models[m].crownR * s * 1.12 < FORMATION_HALF || bd < 1.5 + models[m].crownR * s) continue
      put(x, z, m, s, i, j, edgeZone ? 1 : 0, 0.05)
    }
    if (performance.now() - last > 40) { onProgress?.(0.8 + 0.12 * j / nz, 'undergrowth'); await yieldNow(); last = performance.now() }
  }
  // 3. rocks on the shore of the lake
  for (let k = 0; k < 54; k++) {
    const a = (hash2(Math.floor(k / 3), 3, 61) + 0.012 * (k % 3) * hash2(k, 3, 64)) * 6.2832        // in twos and threes
    let r = LAKE.radius
    for (let it = 0; it < 5; it++) r -= lakeR(LAKE.x + Math.cos(a) * r, LAKE.z + Math.sin(a) * r) - LAKE.radius
    r += (hash2(k, 3, 62) - 0.6) * 9
    const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r, big = hash2(k, 3, 63)
    groundInfo(x, z, info)
    if (builtDistance(x, z) < 4) continue
    put(x, z, k % 2 ? M.boulder : M.erratic, 0.4 + 1.9 * big * big, k, 977, 1, 0.3 + 0.4 * big)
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
  const MAT = new Float32Array(count * 16), TINT = new Float32Array(count * 3), MODEL = new Uint8Array(count), CASTER = new Uint8Array(count)
  const PX = new Float32Array(count), PY = new Float32Array(count), PZ = new Float32Array(count), HS = new Float32Array(count)
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0)
  for (let k = 0; k < count; k++) {
    const o = k * F, t = fill[cellOf[k]]++
    mtx.compose(v3.set(P[o], P[o + 1], P[o + 2]), qt.setFromAxisAngle(yAxis, P[o + 3]), sc.set(P[o + 4], P[o + 5], P[o + 4]))
    mtx.toArray(MAT, t * 16)
    TINT[t * 3] = P[o + 7]; TINT[t * 3 + 1] = P[o + 8]; TINT[t * 3 + 2] = P[o + 9]
    MODEL[t] = P[o + 6]; PX[t] = P[o]; PY[t] = P[o + 1]; PZ[t] = P[o + 2]; CASTER[t] = P[o + 10]
    HS[t] = Math.min(1.6, Math.max(0.12, models[P[o + 6]].height * P[o + 5] / REF_H))
  }

  // ---- impostor sectors --------------------------------------------------------------------------------------------
  const buckets = new Map()
  for (let t = 0; t < count; t++) {
    const key = MODEL[t] + ':' + Math.floor(PX[t] / SECTOR) + ':' + Math.floor(PZ[t] / SECTOR)
    let b = buckets.get(key); if (!b) buckets.set(key, b = { model: MODEL[t], ids: [] })
    b.ids.push(t)
  }
  const col = new THREE.Color(), sectors = []
  let impostors = 0
  for (const b of buckets.values()) {
    const n = b.ids.length, mats = new Float32Array(n * 16), cast = new Float32Array(n)
    for (let i = 0; i < n; i++) { mats.set(MAT.subarray(b.ids[i] * 16, b.ids[i] * 16 + 16), i * 16); cast[i] = CASTER[b.ids[i]] }
    const md = models[b.model]
    const mesh = createImpostor(md.atlas, { matrices: mats, castShadow: true, receiveShadow: false, adaptive: !DBG.impFast, fast: !!DBG.impFast })
    mesh.geometry.setAttribute('aCast', new THREE.InstancedBufferAttribute(cast, 1))
    for (let i = 0; i < n; i++) mesh.setColorAt(i, col.fromArray(TINT, b.ids[i] * 3))
    patchImpostor(mesh, shared, md.height)
    if (md.wind) md.tree.bindImpostorWind(mesh)
    mesh.computeBoundingBox(); mesh.computeBoundingSphere()
    mesh.matrixAutoUpdate = false
    mesh.name = 'impostors-' + md.def.id
    group.add(mesh); impostors++; sectors.push(mesh)
  }
  onProgress?.(1, 'forest')

  // ---- run time ----------------------------------------------------------------------------------------------------
  const eye = shared.uLodEye.value
  const camPos = new THREE.Vector3(), fwd = new THREE.Vector3(), lastPos = new THREE.Vector3(1e9, 0, 0), lastFwd = new THREE.Vector3()
  const r0 = R0 * R0, r1 = R1 * R1, r2 = R2 * R2, RMAX = R2 * 1.6
  let lastTan = 0
  function refill(camera) {
    const cx = camPos.x, cy = camPos.y, cz = camPos.z
    lastPos.copy(camPos); lastFwd.copy(fwd); eye.set(cx, 0, cz)
    // only the sectors within shadow-casting range of the camera go into the shadow pass
    for (let k = 0; k < sectors.length; k++) {
      const bb = sectors[k].boundingBox, dx = Math.max(bb.min.x - cx, 0, cx - bb.max.x), dz = Math.max(bb.min.z - cz, 0, cz - bb.max.z)
      sectors[k].castShadow = dx * dx + dz * dz < (CAST_R + 30) * (CAST_R + 30)
    }
    // the view cone, a little wider than the frustum's diagonal
    const pe = camera.projectionMatrix.elements, tanH = Math.hypot(1 / pe[0], 1 / pe[5])
    lastTan = tanH
    const ang = Math.atan(tanH) + 0.1, cosA = Math.cos(ang)
    for (const md of models) for (const lv of md.near) lv.n = 0
    const i0 = Math.max(0, Math.floor((cx - RMAX - X0) / CELL)), i1 = Math.min(gnx - 1, Math.floor((cx + RMAX - X0) / CELL))
    const j0 = Math.max(0, Math.floor((cz - RMAX - Z0) / CELL)), j1 = Math.min(gnz - 1, Math.floor((cz + RMAX - Z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * gnx + i
      for (let t = cellStart[c], e = cellStart[c + 1]; t < e; t++) {
        const dx = PX[t] - cx, dz = PZ[t] - cz, hs = HS[t], d2 = (dx * dx + dz * dz) / (hs * hs)
        if (d2 >= r2) continue
        // outside the view cone? (the plant as a sphere about its middle)
        const rad = hs * REF_H * 0.62, dy = PY[t] + rad - cy
        const along = dx * fwd.x + dy * fwd.y + dz * fwd.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (along < dist * cosA - rad * 1.2 && dist > rad) continue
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
  const WIND_DIR = 35 * Math.PI / 180
  for (const md of models) md.wind?.breeze.value.set(Math.cos(WIND_DIR), Math.sin(WIND_DIR))
  const stats = {
    plants: count, trees, models: models.length, impostorBatches: impostors, nearestToTrack: +minClear.toFixed(2),
    levelTriangles: models.map(md => md.def.id + ' ' + md.near.map(lv => lv.tris).join('/')).join(', '),
    near: () => models.reduce((a, md) => a + md.near.reduce((b, lv) => b + lv.n, 0), 0),
    nearTriangles: () => models.reduce((a, md) => a + md.near.reduce((b, lv) => b + lv.n * lv.tris, 0), 0),
  }
  return {
    group, stats, models,
    /** Every plant as placed (for checks): position of the foot, model index, horizontal scale; models[m].crownR, .height at scale 1. */
    plants: { count, x: PX, y: PY, z: PZ, model: MODEL, scale: (t) => Math.hypot(MAT[t * 16], MAT[t * 16 + 2]), scaleY: (t) => MAT[t * 16 + 5] },
    /** For a view from anywhere (the reflection captures): every plant as an impostor; undone by the next update(). */
    allImpostors(on) {
      if (on) { eye.set(1e9, 0, 1e9); lastPos.set(1e9, 0, 0) }
      for (const md of models) for (const lv of md.near) for (const mesh of lv.meshes) mesh.visible = !on && lv.n > 0
    },
    setDaylight(k) { shared.uAmbS.value.copy(AMBIENT_SKY).multiplyScalar(k); shared.uAmbG.value.copy(AMBIENT_GROUND).multiplyScalar(k) },
    update(camera, time) {
      camera.getWorldPosition(camPos); camera.getWorldDirection(fwd)
      const pe = camera.projectionMatrix.elements
      if (camPos.distanceToSquared(lastPos) > 0.09 || fwd.dot(lastFwd) < 0.9997 || Math.hypot(1 / pe[0], 1 / pe[5]) !== lastTan) refill(camera)
      // a light, gusty breeze
      const gust = 0.34 + 0.12 * Math.sin(time * 0.31) + 0.07 * Math.sin(time * 0.83 + 1.3)
      for (let i = 0; i < models.length; i++) { const w = models[i].wind; if (w) { w.clock.value = time; w.force.value = gust } }
    },
    /** Compile the mesh-level programs now (behind the loading screen) instead of on first approach. */
    prewarm(camera, scene) {
      const saved = []
      for (const md of models) for (const lv of md.near) for (const mesh of lv.meshes) { saved.push([mesh, mesh.visible, mesh.count]); mesh.visible = true; mesh.count = 1 }
      try { renderer.compile(scene, camera) } finally { for (const [mesh, v, c] of saved) { mesh.visible = v; mesh.count = c } }
    },
  }
}
