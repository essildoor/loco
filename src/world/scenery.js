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
import { makeVane } from './scenery/landmarks.js'
import { plantTrees } from './scenery/trees.js'

import { builtDistance } from './scenery/layout.js'
import { sitesInOrder, footprintsOf } from './scenery/built.js'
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
  const stats = { sites: {}, triangles: 0 }
  const built = []                    // the footprints of what is built, to compare with the mask in layout.js
  const vanes = []
  const finish = (S, info) => {
    group.add(S.build(M))
    stats.sites[S.id] = { ...(info || {}), ...(S.info || {}), triangles: S.triangles }; stats.triangles += S.triangles
    for (const c of S.colliders) colliders.push(c)
    for (const f of S.floors) floors.push(f)
    for (const f of footprintsOf(S)) built.push(f)
    for (const kind of Object.keys(S.trees ?? {})) for (const m of plantTrees(kind, S.trees[kind], S.x, S.z)) S.detail.add(m)
    if (S.vane) { const v = makeVane(M.gloss); v.position.set(S.vane[0] - S.x, S.vane[1], S.vane[2] - S.z); S.detail.add(v); vanes.push(v) }
    sites.push(S)
  }
  // the sites, in the order and with the seeds that layout.js used for its footprints (built.js)
  for (const S of sitesInOrder(gh)) {
    if (S.failed) continue
    progress(0.1 + 0.85 * S.step, S.label)
    finish(S, S.buildInfo)
    await null
  }
  // the mask in layout.js comes from a dry run of the same builders; they agree unless a builder lets the height of
  // the ground decide where something stands (a bug: dev/scenery.html shows the count)
  stats.footprints = built.length
  stats.maskMisses = built.filter(f => builtDistance(f.x, f.z) > 0.3).map(f => f.site)
  stats.gpu = gpuReport(group)
  stats.buildMs = Math.round(performance.now() - t0)
  stats.colliders = colliders.length
  if (scene) scene.add(group)
  progress(1, 'scenery done')

  const cam = new THREE.Vector3()
  let lit = -1
  return {
    group, colliders, floors, stats, materials: M, sites,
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
