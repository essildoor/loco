// The landscape: sky, sun, fog, terrain, lake, forest, undergrowth. See landscape/*.js for the parts.
//
// ASSUMPTION: the caller's camera needs far >= 45,000 m to show the distant ranges (the terrain reaches 30 km out);
//   createLandscape raises camera.far if it is lower. A near plane of 0.1 ... 0.2 m is fine with it.
// ASSUMPTION: every portal wall (at each tunnel's s0 and s1, square to the track) is at least ~1 m thick, 14 m wide and
//   9.5 m high. The formation floor is held to 1 m behind the wall plane; from there the ground jumps to natural (>= +13 m
//   by 2 m behind the plane: the wall retains it). Terrain fragments inside the bore mouth (0.05 ... 9 m behind the plane,
//   within 6.5 m of the centre line, below y = 9.2) are discarded so the tunnel tube can be seen into.
// ASSUMPTION: the formation (y = -0.60 exactly) is 9.25 m wide each side of every open track centre line (the brief
//   allows -0.6 ... -0.3 between 3.5 m and 9 m; flat is simplest for whoever stands masts and cabinets there). In the
//   rock passage (s 3,040 ... 3,530) it is 6.9 m on the wall side (the mesh, 1 m quads there, keeps clear of l = 5.4:
//   the railway's fence posts and gallery wall stand to 5.2) and 6.0 m on the valley side.
// ASSUMPTION: bridge abutments are walls at s0 and s1 at least 18.5 m wide reaching down 3.5 m or more: the formation
//   ends at s0 / s1 exactly; 0.6 m inside the span the ground is the valley wall (<= -3.2 m, a shelf at -4.4, then falling at 52 degrees).
// ASSUMPTION: stations get 19.75 m of flat ground on the platform side (the rule asks for 14 m), from 12 m before the
//   platform to 12 m beyond it; trees stand at least 20 m from the track centre there.
// ASSUMPTION: the old lake stays as the mill pond by the sawmill (level -7.0, 75 m or more from the line), moved a little.
import * as THREE from 'three'
import { groundHeight, FORMATION_Y, LAKE, POND, FOREST_POND, SUN, sitePads, riverInfo } from './landscape/height.js'
import { createSky, HAZE, FOG_DENSITY, SUN_DIR } from './landscape/sky.js'
import { createTerrain, makeNoiseTexture } from './landscape/terrain.js'
import { createForest } from './landscape/forest.js'
import { createGrass } from './landscape/grass.js'
import { createWater } from './landscape/water.js'

export { groundHeight, FORMATION_Y, LAKE, POND, FOREST_POND, SUN, SUN_DIR, sitePads, riverInfo }

/** What the renderer should be set to for this sky and sun (the coordinator owns the renderer). */
export const LOOK = { exposure: 0.6, toneMapping: THREE.ACESFilmicToneMapping, envIntensity: 1.0, cameraFar: 45000 }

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

  const T = [performance.now()]
  const terrain = await createTerrain({ renderer, noiseTex, onProgress: (f) => progress(0.05 + 0.3 * f, 'terrain') })
  group.add(terrain.group)

  T.push(performance.now())
  const forest = await createForest({ renderer, onProgress: (f, l) => progress(0.35 + 0.6 * f, l) })
  group.add(forest.group)

  T.push(performance.now())
  const water = createWater({ renderer })
  group.add(water.group)
  T.push(performance.now())
  const grass = createGrass()
  group.add(grass.group)
  const grassStats = await grass.build((f) => progress(0.95 + 0.05 * f, 'grass'))

  T.push(performance.now())
  const stats = { terrain: terrain.stats, forest: forest.stats, grass: grassStats, water: water.stats, buildMs: { terrain: Math.round(T[1] - T[0]), forest: Math.round(T[2] - T[1]), water: Math.round(T[3] - T[2]), grass: Math.round(T[4] - T[3]) } }
  const camPos = new THREE.Vector3()

  // Warm up behind the loading screen: draw everything once with culling off, so every program is compiled, every
  // buffer and texture is on the GPU and the driver has built its pipelines for this kind of target, before the first
  // real frame (no hitch when a terrain batch, a tree level or a grass cell first comes into view at speed).
  // Call it again with the render target you really draw into (an EffectComposer's, say): the pipelines differ.
  const scissor = new THREE.Vector4()
  function warmUp(target = renderer.getRenderTarget(), cam = camera) {
    if (!cam) return
    const touched = []
    group.traverse((o) => {
      if (!o.isMesh) return
      touched.push([o, o.visible, o.frustumCulled, o.count])
      o.visible = true; o.frustumCulled = false
      if (o.isInstancedMesh && o.count === 0) o.count = 1
    })
    const prevRT = renderer.getRenderTarget(), prevTest = renderer.getScissorTest()
    renderer.getScissor(scissor)
    cam.updateMatrixWorld(); sky.follow(cam)
    renderer.setRenderTarget(target); renderer.setScissor(0, 0, 2, 2); renderer.setScissorTest(true)
    renderer.render(scene, cam)
    renderer.setScissor(scissor); renderer.setScissorTest(prevTest); renderer.setRenderTarget(prevRT)
    for (const [o, v, f, c] of touched) { o.visible = v; o.frustumCulled = f; if (o.isInstancedMesh) o.count = c }
  }
  progress(0.99, 'warming up')
  warmUp()
  let warmed = false
  /** The reflections of lake, pond and river, taken from the scene as it stands (bridges, buildings and all). */
  function captureReflections() { water.capture(scene, (on) => { forest.allImpostors(on); grass.group.visible = !on }) }

  // daylight: the sun, the sky's light (environment map and the ambient terms of the plant shaders) and the fog, but not the sky
  const fogBase = HAZE.clone(), sunBase = sky.sun.intensity
  let daylight = 1
  function setDaylight(k) {
    if (k === daylight) return
    daylight = k
    sky.sun.intensity = sunBase * k
    scene.environmentIntensity = LOOK.envIntensity * k
    if (scene.fog) scene.fog.color.copy(fogBase).multiplyScalar(k)
    forest.setDaylight(k); water.setDaylight(k)
  }

  progress(1, 'done')
  return {
    group, sun: sky.sun, sunDirection: SUN_DIR, look: LOOK, stats, setDaylight, captureReflections,
    /** The parts, for checks and measurements (not an API). */
    parts: { sky, terrain, forest, water, grass },
    /** Call once when the whole scene is built (it also takes the water's reflections), with the target you draw into. */
    warmUp(target, cam) { warmed = true; captureReflections(); warmUp(target, cam) },
    update(state, dt, ctx) {
      const cam = ctx?.camera ?? camera, time = ctx?.time ?? 0
      if (!warmed) { warmed = true; captureReflections() }
      sky.uniforms.uTime.value = time
      water.update(time)
      if (cam) { sky.follow(cam); forest.update(cam, time); cam.getWorldPosition(camPos); grass.update(camPos, time); terrain.update(camPos) }
    },
  }
}
