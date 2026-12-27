// The frame: scene -> ambient occlusion -> bloom (lamps, sun glints) -> tone mapping and output.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { CopyShader } from 'three/addons/shaders/CopyShader.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

const AO_SCALE = 0.5

/** The scene, multisampled, resolved into the composer's (plain) buffer. */
class ScenePass extends Pass {
  constructor(scene, camera, w, h, samples) {
    super()
    this.scene = scene; this.camera = camera
    this.target = new THREE.WebGLRenderTarget(w, h, { samples, type: THREE.HalfFloatType })
    this.copy = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader, depthTest: false, depthWrite: false })
    this.quad = new FullScreenQuad(this.copy)
    this.needsSwap = true
  }
  setSize(w, h) { this.target.setSize(w, h) }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(this.scene, this.camera)
    this.copy.uniforms.tDiffuse.value = this.target.texture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }
  dispose() { this.target.dispose(); this.copy.dispose(); this.quad.dispose() }
}

export function createPost(renderer, scene, camera, { quality = 'high' } = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  // Only the scene itself is drawn multisampled, into its own target, and resolved once. (With multisampled composer
  // buffers every full-screen pass after it was drawn 4x and resolved again: 8 - 11 ms of a frame at 2560 x 1440.)
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType })
  const composer = new EffectComposer(renderer, target)
  const render = new ScenePass(scene, camera, size.x, size.y, quality === 'low' ? 0 : 4)
  composer.addPass(render)
  let gtao = null
  if (quality !== 'low') {
    // Ambient occlusion is soft by nature: at half resolution it costs a quarter and looks the same after the blend.
    gtao = new GTAOPass(scene, camera, Math.ceil(size.x * AO_SCALE), Math.ceil(size.y * AO_SCALE))
    const full = gtao.setSize.bind(gtao)
    gtao.setSize = (w, h) => full(Math.ceil(w * AO_SCALE), Math.ceil(h * AO_SCALE))
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: quality === 'high' ? 12 : 8 })
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
    gtao.blendIntensity = 0.9
    composer.addPass(gtao)
  }
  // The occlusion pass draws the scene with one override material, which knows nothing of alpha-tested leaves,
  // impostor cards or glass: they would count as solid rectangles. They are left out of that pass instead.
  let aoHidden = []
  if (gtao) gtao._overrideVisibility = function () { for (const o of aoHidden) if (o.visible) { o.visible = false; this._visibilityCache.push(o) } }
  // (Feeding it the scene's own depth instead was tried, 2026-12-27: no faster, and normals rebuilt from depth put
  // ripples on the far mountains.)
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.16, 0.6, 1.0)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  return {
    composer, gtao, bloom,
    /** Re-collect what the occlusion pass must skip (call after the scene changes). */
    scan() {
      aoHidden = []
      scene.traverse(o => {
        if (o.isPoints || o.isLine || o.isLine2 || o.isSprite) return aoHidden.push(o)
        if (!o.isMesh) return
        const ms = Array.isArray(o.material) ? o.material : [o.material]
        if (o.userData.noAO || ms.some(m => m && (m.alphaTest > 0 || m.transparent || m.alphaToCoverage || m.alphaHash || (m.isShaderMaterial && !m.userData?.solid) || m.depthWrite === false || m.colorWrite === false))) aoHidden.push(o)
      })
      return aoHidden.length
    },
    setCamera(cam) { render.camera = cam; if (gtao) gtao.camera = cam },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h) },
    render(dt) { composer.render(dt) },
  }
}
