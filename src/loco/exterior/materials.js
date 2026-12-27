// Materials of the exterior. A handful of shared materials; per-part looks come from vertex colours and the
// per-vertex `pbr` attribute (roughness, metalness), plus procedural grime computed in object space.
import * as THREE from 'three'

const NOISE = /* glsl */`
float lhash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lhash(i), lhash(i + vec3(1,0,0)), f.x), mix(lhash(i + vec3(0,1,0)), lhash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(lhash(i + vec3(0,0,1)), lhash(i + vec3(1,0,1)), f.x), mix(lhash(i + vec3(0,1,1)), lhash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float lfbm(vec3 p){ return 0.55 * lnoise(p) + 0.3 * lnoise(p * 2.7 + 3.1) + 0.15 * lnoise(p * 7.3 + 1.7); }
`
const VARY_V = `#include <common>\nattribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec3 vLp;\nvarying vec3 vLn;`
const VARY_F = `#include <common>\nvarying vec2 vPbr;\nvarying vec3 vLp;\nvarying vec3 vLn;\nfloat lDirt;\n${NOISE}`
const BEGIN_V = `#include <begin_vertex>\nvPbr = pbr; vLp = position; vLn = normal;`

/** body paint: clear-coated, dusty low down and on upward faces, rain streaks */
export function makePaint() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 0.85 })
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VARY_V).replace('#include <begin_vertex>', BEGIN_V)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', VARY_F)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          float n1 = lfbm(vLp * vec3(2.2, 1.1, 2.2));
          float streak = lnoise(vec3(vLp.x * 3.0, vLp.y * 0.9, vLp.z * 26.0));
          float low = smoothstep(2.0, 1.12, vLp.y);
          float up = smoothstep(0.55, 0.97, vLn.y);
          float wall = (1.0 - up) * smoothstep(1.4, 3.6, vLp.y) * smoothstep(0.66, 0.9, streak) * 0.10;
          lDirt = clamp(low * low * (0.14 + 0.42 * n1) + low * 0.10 * streak + up * (0.18 + 0.34 * n1) + wall, 0.0, 1.0);
          vec3 dust = mix(vec3(0.075, 0.062, 0.048), vec3(0.05, 0.046, 0.043), up);
          diffuseColor.rgb = mix(diffuseColor.rgb, dust, lDirt * 0.5);
          diffuseColor.rgb *= 0.96 + 0.07 * n1;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * vPbr.x, 0.92, lDirt);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = vPbr.y;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= (1.0 - 0.9 * lDirt) * step(vPbr.x, 1.5);\nmaterial.clearcoatRoughness = mix(material.clearcoatRoughness, 0.45, lDirt);\n#endif`)
      // the sky of a game scene is far brighter against its sun than the real one: hold the sky sheen down so the
      // colour stays saturated (sun highlights are untouched)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.3;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= 0.3;\n#endif`)
  }
  m.customProgramCacheKey = () => 'loco-paint'
  return m
}

/**
 * general material for equipment: vertex colour + per-vertex roughness / metalness + grime.
 * dust: [r,g,b] linear dust colour, amt: overall amount, low: extra amount near the rail (falls off by 1.2 m)
 */
export function makeMulti({ dust = [0.09, 0.075, 0.06], amt = 0.18, low = 0.25, side = THREE.FrontSide, polygonOffset = false, env = 1.0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side, envMapIntensity: env })
  if (polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2 }
  m.onBeforeCompile = sh => {
    sh.uniforms.uDust = { value: new THREE.Color(dust[0], dust[1], dust[2]) }
    sh.uniforms.uDustAmt = { value: new THREE.Vector2(amt, low) }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VARY_V).replace('#include <begin_vertex>', BEGIN_V)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `uniform vec3 uDust;\nuniform vec2 uDustAmt;\n${VARY_F}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          float g = lfbm(vLp * 11.0);
          float g2 = lnoise(vLp * 41.0);
          float lowF = smoothstep(1.2, 0.0, vLp.y);
          lDirt = clamp((uDustAmt.x + uDustAmt.y * lowF) * (0.6 + 0.75 * g) * smoothstep(0.12, 0.5, vPbr.x), 0.0, 0.92);
          diffuseColor.rgb *= 0.90 + 0.14 * g + 0.05 * g2;
          diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.8 + 0.5 * g2), lDirt);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(vPbr.x * (0.85 + 0.3 * lnoise(vLp * 23.0)), 0.95, lDirt), 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = vPbr.y * (1.0 - lDirt);`)
  }
  m.customProgramCacheKey = () => 'loco-multi'
  return m
}

/** glazing: full-strength reflections over an absorbing tint (premultiplied: out = spec + (1 - a) * behind) */
export function makeGlass() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0a1210, roughness: 0.02, metalness: 0, ior: 1.52, transparent: true, opacity: 0.3, premultipliedAlpha: true, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.25 })
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <premultiplied_alpha_fragment>', '')
      .replace('#include <opaque_fragment>', /* glsl */`
        float lfres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);
        diffuseColor.a = mix(diffuseColor.a, 0.92, lfres);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'loco-glass'
  return m
}

/** lamp lens: emissive set per frame. Unlit it shows the reflector (white lamps) or a dark red lens (tail lamps) */
export function makeLens(hex, red = false) {
  return new THREE.MeshStandardMaterial(red
    ? { color: 0x5c0c09, roughness: 0.16, metalness: 0.45, emissive: new THREE.Color(hex), emissiveIntensity: 0 }
    : { color: 0xb4b7ba, roughness: 0.17, metalness: 1.0, emissive: new THREE.Color(hex), emissiveIntensity: 0 })
}

/** additive halo quads, billboarded in the vertex shader; attribute `corner` (vec2) and `dir` (lamp axis, object space) */
export function makeGlow() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uPower: { value: 0 }, uSize: { value: 0.5 } },
    vertexShader: /* glsl */`
      attribute vec2 corner; attribute vec3 dir; uniform float uSize; varying vec2 vC; varying float vF;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 vd = normalize(mat3(modelViewMatrix) * dir);
        float facing = dot(vd, normalize(-mv.xyz));
        vF = smoothstep(0.02, 0.75, facing);
        float dist = length(mv.xyz);
        float s = uSize * (0.55 + 0.45 * vF) * (1.0 + 0.02 * dist);
        mv.xy += corner * s; mv.z += 0.04;
        vC = corner; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uPower; varying vec2 vC; varying float vF;
      void main(){
        float r = length(vC);
        float core = exp(-r * r * 26.0), halo = exp(-r * 3.6) * 0.22;
        float streak = exp(-abs(vC.y) * 34.0) * exp(-abs(vC.x) * 2.6) * 0.18;
        float a = (core + halo + streak) * smoothstep(1.0, 0.7, r) * uPower * vF;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  })
  return m
}

/** lettering and signs: one atlas, alpha-blended decals */
export function makeDecalMaterial(texture) {
  return new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.02, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false })
}

// ---- palette (sRGB hex) ----------------------------------------------------------------------------------------
export const C = {
  red: 0x9c060a,          // body: traffic red
  sill: 0x2b2e31,         // frame band, buffer beam fairing (anthracite)
  cant: 0x2b2e31,         // cant rail of the machine room
  roof: 0x9da1a5,         // roof skin (silver grey)
  well: 0x54585c,         // roof well floor (non-slip coating)
  inner: 0x2b2e30,        // inner skin
  black: 0x0b0b0c,
  rubber: 0x101011,
  frame: 0x34373a,        // bogie frame paint (anthracite)
  steel: 0x8c8f93,
  steelDark: 0x4a4d50,
  tread: 0xc9ccd0,        // polished running surface
  alu: 0xa9adb1,
  stainless: 0xb9bcc0,
  copper: 0x9a5f3a,
  brass: 0xa88a3c,
  insul: 0x8d949a,        // silicone insulator sheds
  insulBrown: 0x5b2a1c,
  yellow: 0xd2a40e,
  hoseRed: 0xb31d1d,
  white: 0xdcdcda,
  carbon: 0x18181a,
  pantoRed: 0x8e1b16,
  motor: 0x3a3d40,
  cable: 0x121212,
  orange: 0xc8641a,
}
