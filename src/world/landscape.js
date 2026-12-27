// The landscape: sky, sun, fog, terrain, lake, forest, undergrowth. See landscape/*.js for the parts.
//
// ASSUMPTION: the caller's camera needs far >= 45,000 m to show the distant ranges (the terrain reaches 30 km out);
//   createLandscape raises camera.far if it is lower. A near plane of 0.1 ... 0.2 m is fine with it.
// ASSUMPTION: the railway builder's portal wall at x = -600 is at least ~1 m thick (towards -x). The formation floor is
//   held to x = -601; from there the ground jumps to >= +9.6 m within 1 m (the wall retains it). Terrain fragments inside
//   the bore volume (x < -600.05, |z| < 6.5, y < 9.2) are discarded so the tunnel tube can be seen into.
// ASSUMPTION: the formation (y = -0.60 exactly) is 9.25 m wide each side of every track centre line (the brief allows
//   -0.6 ... -0.3 between 3.5 m and 9 m; flat is simplest for whoever stands masts and cabinets there).
import * as THREE from 'three'
import { groundHeight, FORMATION_Y, LAKE, SUN } from './landscape/height.js'
import { createSky, HAZE, FOG_DENSITY, SUN_DIR } from './landscape/sky.js'
import { createTerrain, makeNoiseTexture } from './landscape/terrain.js'
import { createForest } from './landscape/forest.js'
import { createGrass } from './landscape/grass.js'
import { createWater } from './landscape/water.js'

export { groundHeight, FORMATION_Y, LAKE, SUN, SUN_DIR }

/** What the renderer should be set to for this sky and sun (the coordinator owns the renderer). */
export const LOOK = { exposure: 0.6, toneMapping: THREE.ACESFilmicToneMapping, envIntensity: 1.0 }

export async function createLandscape({ scene, renderer, camera, onProgress }) {
  const group = new THREE.Group(); group.name = 'landscape'
  scene.add(group)
  const progress = (f, label) => onProgress?.(f, label)
  progress(0, 'sky')
  const noiseTex = makeNoiseTexture(256)
  const sky = createSky({ renderer, noiseTex })
  group.add(sky.dome, sky.sun, sky.sun.target)
  scene.environment = sky.envMap
  scene.environmentIntensity = LOOK.envIntensity
  scene.fog = new THREE.FogExp2(HAZE.getHex(), FOG_DENSITY)
  if (camera && camera.far < 45000) { camera.far = 45000; camera.updateProjectionMatrix() }

  const terrain = await createTerrain({ renderer, noiseTex, onProgress: (f) => progress(0.05 + 0.3 * f, 'terrain') })
  group.add(terrain.group)

  const forest = await createForest({ renderer, onProgress: (f, l) => progress(0.35 + 0.6 * f, l) })
  group.add(forest.group)
  if (camera) forest.prewarm(camera, scene)

  const water = createWater()
  group.add(water.mesh)
  const grass = createGrass()
  group.add(grass.group)
  const grassStats = await grass.build((f) => progress(0.95 + 0.05 * f, 'grass'))

  const stats = { terrain: terrain.stats, forest: forest.stats, grass: grassStats }
  const camPos = new THREE.Vector3()
  progress(1, 'done')
  return {
    group, sun: sky.sun, look: LOOK, stats,
    update(state, dt, ctx) {
      const cam = ctx?.camera ?? camera, time = ctx?.time ?? 0
      sky.uniforms.uTime.value = time
      water.update(time)
      if (cam) { sky.follow(cam); forest.update(cam, time); grass.update(cam.getWorldPosition(camPos), time) }
    },
  }
}
