// The human landscape beside the line: the village of Hirschbach, the farms, the sawmill, the chapel, the forester's
// lodge, the boathouse, the roads between them and the solitary things along the way.
//
//   createScenery({ scene, renderer, groundHeight, onProgress })
//     -> { group, colliders, floors, update(state, dt, { camera, time, daylight }), stats }
//
// Each site is one group: its static geometry merged per material (a dozen draw calls), a plain far stand-in, shown
// by distance from the camera. Everything stands on groundHeight() as it is at build time.
import * as THREE from 'three'
import { createMaterials } from './scenery/materials.js'
import { Site } from './scenery/site.js'
import { PLAN } from './plan.js'
import { buildVillage } from './scenery/village.js'
import { buildLindenhof, buildSonnhof, buildSawmill, buildChapel, buildForsthaus, buildBoathouse } from './scenery/country.js'
import { makeVane } from './scenery/landmarks.js'
import { buildLineside, powerLine } from './scenery/lineside.js'
import { plantTrees } from './scenery/trees.js'

import { builtDistance, footKey, footFrame } from './scenery/layout.js'
export { roadDistance, builtDistance, FOOTPRINTS, ROADS, CLEARINGS } from './scenery/layout.js'

const NEAR = 1300, FAR = 7000        // full detail inside NEAR (+ the site's reach), stand-in out to FAR, then nothing

export async function createScenery({ scene, renderer, groundHeight, onProgress } = {}) {
  const t0 = performance.now()
  const progress = (f, l) => onProgress?.(f, l)
  const gh = groundHeight ?? (() => -0.6)
  progress(0, 'scenery textures')
  const M = await createMaterials(renderer)
  const group = new THREE.Group(); group.name = 'scenery'
  const colliders = [], floors = [], sites = []
  const plan = (id) => PLAN.sites.find(s => s.id === id)
  const builders = [
    ['hirschbach', 'village', (S, p) => buildVillage(S, p)],
    ['boathouse', 'lake shore', (S) => buildBoathouse(S)],
    ['lindenhof', 'Lindenhof', (S) => buildLindenhof(S)],
    ['sonnhof', 'Sonnhof', (S) => buildSonnhof(S)],
    ['saegewerk', 'sawmill', (S) => buildSawmill(S)],
    ['chapel', 'chapel', (S) => buildChapel(S)],
    ['forsthaus', "forester's lodge", (S) => buildForsthaus(S)],
  ]
  const stats = { sites: {}, triangles: 0 }
  const rects = []                    // [site id, site x, site z, x, z, heading, hx, hz] of every solid footprint built
  const vanes = []
  const finish = (S, info) => {
    group.add(S.build(M))
    stats.sites[S.id] = { ...(info || {}), ...(S.info || {}), triangles: S.triangles }; stats.triangles += S.triangles
    for (const c of S.colliders) colliders.push(c)
    for (const f of S.floors) floors.push(f)
    for (const r of S.colliders.rects ?? []) if (Math.min(r[3], r[4]) >= 0.45) rects.push([S.id, S.x, S.z, ...r])
    for (const kind of Object.keys(S.trees ?? {})) for (const m of plantTrees(kind, S.trees[kind], S.x, S.z)) S.detail.add(m)
    if (S.vane) { const v = makeVane(M.gloss); v.position.set(S.vane[0] - S.x, S.vane[1], S.vane[2] - S.z); S.detail.add(v); vanes.push(v) }
    sites.push(S)
  }
  for (const [k, [id, label, fn]] of builders.entries()) {
    const p = plan(id); if (!p) continue
    progress(0.1 + 0.8 * k / builders.length, label)
    const S = new Site(id, p.x, p.z, p.radius, gh, 1000 + k * 77)
    let info = null
    try { info = fn(S, p); if (id === 'hirschbach') powerLine(S) } catch (e) { console.error('scenery: site failed', id, e); continue }
    finish(S, info)
    await null
  }
  progress(0.92, 'along the line')
  try {
    const minis = []
    buildLineside((id, x, z, r) => { const S = new Site(id, x, z, r, gh, 5000 + minis.length * 31); minis.push(S); return S }, gh)
    for (const S of minis) finish(S)
  } catch (e) { console.error('scenery: lineside failed', e) }
  // the pure mask (layout.js: FOOTPRINTS, builtDistance) is a generated table: check it against what was built
  stats.footprints = rects.length
  stats.maskMisses = rects.filter(r => builtDistance(r[3], r[4]) > 0.5).map(r => r[0])
  if (stats.maskMisses.length) console.warn(`scenery: ${stats.maskMisses.length} of ${rects.length} footprints are not in the built mask (${[...new Set(stats.maskMisses)].join(', ')}): run node out/scenery/genfoot.mjs`)
  stats.gpu = gpuReport(group)
  stats.buildMs = Math.round(performance.now() - t0)
  stats.colliders = colliders.length
  if (scene) scene.add(group)
  progress(1, 'scenery done')

  const cam = new THREE.Vector3()
  let lit = -1
  return {
    group, colliders, floors, stats, materials: M, sites,
    /** The footprints as built, in their site frames: the content of footprints.gen.js. */
    footprintTable() {
      const out = {}, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000
      for (const [id, sx, sz, x, z, h, hx, hz] of rects) {
        const key = footKey(id, sx, sz), F = footFrame(key), p = F.inv(x, z), q = F.inv(x + Math.cos(h), z + Math.sin(h));
        (out[key] ||= []).push([r2(p[0]), r2(p[1]), r3(q[0] - p[0]), r3(q[1] - p[1]), r2(hx), r2(hz)])
      }
      return out
    },
    update(state, dt, ctx) {
      const camera = ctx?.camera
      M.smoke.uniforms.uTime.value = ctx?.time ?? 0
      const day = ctx?.daylight ?? 1, want = day < 0.45 ? Math.min(1, (0.45 - day) / 0.25) : 0
      if (want !== lit) { lit = want; M.glassLit.emissiveIntensity = 2.2 * want }
      if (!camera) return
      camera.getWorldPosition(cam)
      const t = ctx?.time ?? 0
      for (let i = 0; i < vanes.length; i++) vanes[i].rotation.y = 0.9 + 0.35 * Math.sin(t * 0.23) + 0.12 * Math.sin(t * 1.1 + 1.3)
      for (let i = 0; i < sites.length; i++) {
        const S = sites[i], d = Math.hypot(cam.x - S.x, cam.z - S.z) - S.reach
        const near = d < NEAR, far = !near && d < FAR
        if (S.detail.visible !== near) S.detail.visible = near
        if (S.far.visible !== far) S.far.visible = far
      }
    },
  }
}

/** What the scenery holds on the graphics card: every texture once (by image), and the geometry bytes. */
function gpuReport(root) {
  const geo = new Set(), tex = new Map()
  let geometryBytes = 0, meshes = 0
  const see = (t, mat) => {
    if (!t?.isTexture || !t.image) return
    const id = t.source?.uuid ?? t.uuid; if (tex.has(id)) { tex.get(id).users++; return }
    const w = t.image.width ?? 0, h = t.image.height ?? 0, mip = t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter
    tex.set(id, { name: t.name || t.image.currentSrc?.split('/tex/')[1] || mat, w, h, mip, bytes: Math.round(w * h * 4 * (mip ? 4 / 3 : 1)), users: 1 })
  }
  root.traverse((o) => {
    const g = o.geometry; if (!g) return
    meshes++
    if (!geo.has(g)) {
      geo.add(g)
      for (const k in g.attributes) geometryBytes += g.attributes[k].array.byteLength
      if (g.index) geometryBytes += g.index.array.byteLength
    }
    if (o.isInstancedMesh) geometryBytes += o.instanceMatrix.array.byteLength
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue
      for (const k in m) see(m[k], m.name)
      if (m.uniforms) for (const k in m.uniforms) see(m.uniforms[k]?.value, m.name)
    }
  })
  const textures = [...tex.values()], textureBytes = textures.reduce((a, t) => a + t.bytes, 0)
  return { meshes, geometries: geo.size, geometryBytes, textures, textureBytes, renderTargets: 0 }
}
