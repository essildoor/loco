// The frame: scene -> ambient occlusion -> bloom (lamps, sun glints) -> tone mapping and output.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

export function createPost(renderer, scene, camera, { quality = 'high' } = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { samples: quality === 'low' ? 0 : 4, type: THREE.HalfFloatType })
  const composer = new EffectComposer(renderer, target)
  const render = new RenderPass(scene, camera)
  composer.addPass(render)
  let gtao = null
  if (quality !== 'low') {
    gtao = new GTAOPass(scene, camera, size.x, size.y)
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: quality === 'high' ? 12 : 8 })
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
    gtao.blendIntensity = 0.9
    composer.addPass(gtao)
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.16, 0.6, 1.0)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  return {
    composer, gtao, bloom,
    setCamera(cam) { render.camera = cam; if (gtao) gtao.camera = cam },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h) },
    render(dt) { composer.render(dt) },
  }
}
