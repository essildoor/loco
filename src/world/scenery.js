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

export { roadDistance, ROADS, CLEARINGS } from './scenery/layout.js'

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
  ]
  const stats = { sites: {}, triangles: 0 }
  for (const [k, [id, label, fn]] of builders.entries()) {
    const p = plan(id); if (!p) continue
    progress(0.1 + 0.85 * k / builders.length, label)
    const S = new Site(id, p.x, p.z, p.radius, gh, 1000 + k * 77)
    try { stats.sites[id] = fn(S, p) || {} } catch (e) { console.error('scenery: site failed', id, e); continue }
    group.add(S.build(M))
    stats.sites[id].triangles = S.triangles; stats.triangles += S.triangles
    for (const c of S.colliders) colliders.push(c)
    for (const f of S.floors) floors.push(f)
    sites.push(S)
    await null
  }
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
      for (let i = 0; i < sites.length; i++) {
        const S = sites[i], d = Math.hypot(cam.x - S.x, cam.z - S.z) - S.reach
        const near = d < NEAR, far = !near && d < FAR
        if (S.detail.visible !== near) S.detail.visible = near
        if (S.far.visible !== far) S.far.visible = far
      }
    },
  }
}
