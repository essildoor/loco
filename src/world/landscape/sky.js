// Sky, sun, clouds, fog colour and the environment map.
// The sky is an analytic clear-sky gradient (Rayleigh blue overhead, pale haze at the horizon, warm on the sun's side,
// a Mie glow and the disc) with a layer of fair-weather cloud; radiances are in the same units as the lights, so the
// environment map made from it lights the scene consistently with the sun (sun : sky about 4 : 1 on a sunward face).
import * as THREE from 'three'
import { SUN } from './height.js'

const az = SUN.azimuth * Math.PI / 180, el = SUN.elevation * Math.PI / 180
/** Unit vector towards the sun (world). South-west: -x is west, +z is south. */
export const SUN_DIR = new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
export const SUN_COLOR = new THREE.Color(1.0, 0.86, 0.68)
export const SUN_INTENSITY = 6.0
/** Haze colour at the horizon away from the sun: also the scene fog colour. */
export const HAZE = new THREE.Color(0.60, 0.70, 0.83)
export const FOG_DENSITY = 0.000085
/** Ambient light the sky gives, for the shaders that cannot read the environment map (tree impostors, grass). */
export const AMBIENT_SKY = new THREE.Color(0.38, 0.48, 0.66).multiplyScalar(Math.PI * 0.85)
export const AMBIENT_GROUND = new THREE.Color(0.17, 0.135, 0.08).multiplyScalar(Math.PI * 0.85)

const vert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const frag = /* glsl */`
uniform vec3 uSun; uniform vec3 uHaze; uniform float uTime; uniform float uEnv; uniform sampler2D tNoise;
varying vec3 vDir;
float fbmC(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * texture2D(tNoise, p).r; p = p * 2.03 + vec2(0.37, 0.11); a *= 0.5; }
  return s / 0.9375;
}
void main() {
  vec3 d = normalize(vDir);
  float mu = dot(d, uSun), mu0 = max(mu, 0.0);
  float y = max(d.y, 0.0);
  float hz = pow(1.0 - y, 5.5);
  vec3 zen = vec3(0.105, 0.215, 0.50), mid = vec3(0.27, 0.44, 0.76);
  vec3 c = mix(zen, mid, pow(1.0 - y, 2.4));
  c = mix(c, uHaze * 1.12, hz);
  c *= 0.80 + 0.14 * mu * mu + 0.14 * mu0;
  c = mix(c, vec3(1.0, 0.80, 0.56) * 0.95, hz * mu0 * mu0 * 0.6);          // warm haze under the sun
  float g = 0.80, hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  c += vec3(1.0, 0.86, 0.66) * hg * 0.011;                                  // Mie glow
  if (uEnv < 0.5) c += vec3(1.0, 0.93, 0.82) * (smoothstep(0.999975, 0.99999, mu) * 55.0 + pow(mu0, 2500.0) * 1.6);
  if (d.y > 0.0) {
    // fair-weather cloud on a plane; the horizon compresses it as it should
    vec2 cp = d.xz / (d.y + 0.085);
    vec2 w = vec2(uTime * 0.0030, uTime * 0.0011);
    float n2 = fbmC(cp * 0.27 + w * 2.0 + 3.7);
    float n1 = fbmC(cp * 0.071 + w);
    float dens = smoothstep(0.545, 0.80, n1 * 0.74 + n2 * 0.26);
    if (dens > 0.0) {
      vec2 sd = normalize(uSun.xz) * 0.9;
      float ns = fbmC((cp + sd) * 0.071 + w) * 0.74 + n2 * 0.26;
      float shade = smoothstep(0.48, 0.80, ns) * 0.55 + dens * 0.45;
      vec3 lit = vec3(1.0, 0.955, 0.89) * 1.05, dark = vec3(0.47, 0.53, 0.66) * 0.85;
      vec3 cc = mix(lit, dark, shade * 0.85);
      cc += vec3(1.0, 0.84, 0.6) * pow(mu0, 8.0) * 0.6 * (1.0 - shade);
      float fade = smoothstep(0.015, 0.20, d.y);
      cc = mix(uHaze * 1.15 + vec3(0.25, 0.17, 0.08) * mu0 * mu0, cc, fade);
      c = mix(c, cc, dens * mix(0.45, 0.96, fade));
    }
  } else {
    c = mix(c, vec3(0.17, 0.135, 0.08), smoothstep(0.0, -0.22, d.y));        // what lies below the horizon
  }
  if (uEnv > 0.5) {
    // for reflections only: a band of autumn forest and hills around the horizon, lit from the sun's side
    float a = atan(d.z, d.x);
    float top = 0.075 + 0.05 * texture2D(tNoise, vec2(a * 0.35, 0.3)).g + 0.025 * texture2D(tNoise, vec2(a * 2.1, 0.7)).b;
    float patchy = texture2D(tNoise, vec2(a * 1.3, d.y * 3.0)).r;
    vec3 trees = mix(vec3(0.33, 0.20, 0.045), vec3(0.045, 0.075, 0.035), smoothstep(0.35, 0.65, patchy));
    trees *= mix(1.5, 0.35, smoothstep(-0.2, 0.8, mu));                     // front lit opposite the sun, dark against it
    c = mix(c, trees, smoothstep(top + 0.012, top - 0.012, d.y) * step(0.0, d.y + 0.03));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function createSky({ renderer, noiseTex }) {
  const uniforms = {
    uSun: { value: SUN_DIR }, uHaze: { value: HAZE }, uTime: { value: 0 }, uEnv: { value: 0 }, tNoise: { value: noiseTex },
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material)
  dome.name = 'sky'; dome.frustumCulled = false; dome.renderOrder = 1000; dome.matrixAutoUpdate = false
  // The dome rides with the camera, just inside its far plane.
  dome.onBeforeRender = (r, s, camera) => {
    const e = camera.matrixWorld.elements, k = (camera.far || 40000) * 0.92, m = dome.matrixWorld.elements
    m[0] = m[5] = m[10] = k; m[12] = e[12]; m[13] = e[13]; m[14] = e[14]
    dome.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, dome.matrixWorld)
  }

  // Environment map: the same sky (no disc: the sun is a light already) plus a forest band, prefiltered once.
  const envScene = new THREE.Scene()
  const envMat = material.clone()
  envMat.uniforms.uSun.value = SUN_DIR; envMat.uniforms.uHaze.value = HAZE; envMat.uniforms.tNoise.value = noiseTex
  envMat.uniforms.uEnv.value = 1; envMat.uniforms.uTime.value = 0
  const envDome = new THREE.Mesh(dome.geometry, envMat); envDome.scale.setScalar(50)
  envScene.add(envDome)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envMap = pmrem.fromScene(envScene, 0, 0.1, 200).texture
  pmrem.dispose(); envMat.dispose()

  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY)
  sun.name = 'sun'
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  const HALF = 110, DEPTH = 700
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: DEPTH })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.2
  sun.position.copy(SUN_DIR).multiplyScalar(DEPTH * 0.6)

  // light-space axes for texel snapping
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize()
  const up = new THREE.Vector3().crossVectors(SUN_DIR, right).normalize()
  const c = new THREE.Vector3(), f = new THREE.Vector3()
  const texel = (2 * HALF) / sun.shadow.mapSize.x
  /** Keep the shadow frustum around what the camera looks at, moving in whole texels so shadow edges do not crawl. */
  function follow(camera) {
    camera.getWorldDirection(f); f.y = 0
    const l = f.length(); if (l > 1e-4) f.multiplyScalar(1 / l)
    camera.getWorldPosition(c).addScaledVector(f, HALF * 0.62)
    const dx = c.dot(right), dy = c.dot(up)
    c.addScaledVector(right, Math.round(dx / texel) * texel - dx).addScaledVector(up, Math.round(dy / texel) * texel - dy)
    sun.target.position.copy(c)
    sun.position.copy(c).addScaledVector(SUN_DIR, DEPTH * 0.6)
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld()
  }
  return { dome, sun, envMap, uniforms, follow }
}
