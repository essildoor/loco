// Materials of the system views: glassy ghosts for what is faded, flow overlays on cables and pipes, glow overlays
// on energised parts. All unlit, additive, no depth write; they work on any mesh (instanced too).
import * as THREE from 'three'

const VERT = /* glsl */`
varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vL;
uniform mat4 uLocoInv;
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vec4 w = modelMatrix * p;
  vL = (uLocoInv * w).xyz;
  vec4 mv = viewMatrix * w;
  vN = normalMatrix * n; vV = -mv.xyz; vUv = uv;
  gl_Position = projectionMatrix * mv;
}`
const TAIL = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
// shared across every material of one view instance
export function makeShared() { return { uLocoInv: { value: new THREE.Matrix4() }, uTime: { value: 0 } } }

// faded shell / other equipment: faint fill + stronger rim where the surface turns away (reads as glass with edges).
// Plain alpha blending with one colour: many layers saturate to that colour instead of burning out to white.
export function ghostMaterial(shared, color, base, rim, pow = 2.2) {
  return new THREE.ShaderMaterial({
    name: 'xray-ghost',
    uniforms: { uLocoInv: shared.uLocoInv, uColor: { value: new THREE.Color(color) }, uBase: { value: base }, uRim: { value: rim }, uPow: { value: pow }, uFade: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; uniform vec3 uColor; uniform float uBase, uRim, uPow, uFade;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = clamp((uBase + uRim * pow(f, uPow)) * uFade, 0.0, 1.0);
        gl_FragColor = vec4(uColor, a);
        ${TAIL}
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
  })
}

// flow along a tube: uv.x = metres along the route. Steady glow = "there is voltage / pressure", moving dashes = flow.
export function flowMaterial(shared, chevron = false) {
  return new THREE.ShaderMaterial({
    name: 'xray-flow',
    uniforms: {
      uLocoInv: shared.uLocoInv, uColor: { value: new THREE.Color(0xffffff) }, uLevel: { value: 0 }, uPhase: { value: 0 },
      uDash: { value: chevron ? 0.9 : 0.62 }, uMove: { value: 0 }, uChev: { value: chevron ? 1 : 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      uniform vec3 uColor; uniform float uLevel, uPhase, uDash, uMove, uChev;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));
        float x = fract(vUv.x / uDash - uPhase);
        float dash = smoothstep(0.0, 0.12, x) * (1.0 - smoothstep(0.5, 0.62, x));
        float body = mix(0.7, 0.16 + 1.25 * dash, uMove);
        float a = uLevel * mix(body * (0.55 + 0.45 * f), dash * (0.12 + 0.6 * pow(1.0 - f, 1.5)), uChev);
        gl_FragColor = vec4(uColor * a, 1.0);
        ${TAIL}
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: chevron ? THREE.DoubleSide : THREE.FrontSide, toneMapped: false, fog: false,
  })
}

// glow laid over a part's own geometry: rim light plus pulses running towards `uSink` (loco frame)
export function glowMaterial(shared) {
  return new THREE.ShaderMaterial({
    name: 'xray-glow',
    uniforms: {
      uLocoInv: shared.uLocoInv, uColor: { value: new THREE.Color(0xffffff) }, uLevel: { value: 0 }, uPhase: { value: 0 },
      uSink: { value: new THREE.Vector3() }, uMove: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vL;
      uniform vec3 uColor, uSink; uniform float uLevel, uPhase, uMove;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float x = fract(distance(vL, uSink) / 0.5 + uPhase);
        float dash = smoothstep(0.0, 0.15, x) * (1.0 - smoothstep(0.5, 0.65, x));
        float a = uLevel * (0.12 + 0.5 * pow(f, 1.5) + uMove * 0.5 * dash);
        gl_FragColor = vec4(uColor * a, 1.0);
        ${TAIL}
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  })
}

// dark studio backdrop with a faint horizon glow, drawn first
export function backdropMaterial() {
  return new THREE.ShaderMaterial({
    name: 'xray-backdrop',
    vertexShader: /* glsl */`varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vP;
      void main() {
        float h = vP.y;
        vec3 top = vec3(0.016, 0.022, 0.03), hor = vec3(0.05, 0.065, 0.085), bot = vec3(0.012, 0.015, 0.02);
        vec3 c = h > 0.0 ? mix(hor, top, smoothstep(0.0, 0.5, h)) : mix(hor, bot, smoothstep(0.0, 0.25, -h));
        gl_FragColor = vec4(c, 1.0);
        ${TAIL}
      }`,
    side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  })
}

// ground grid fading out with distance from the locomotive
export function gridMaterial() {
  return new THREE.ShaderMaterial({
    name: 'xray-grid',
    vertexShader: /* glsl */`varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec2 vP;
      float line(float x, float w) { float d = abs(fract(x - 0.5) - 0.5) / fwidth(x); return 1.0 - min(d / w, 1.0); }
      void main() {
        float g = max(line(vP.x, 1.0), line(vP.y, 1.0)) * 0.5 + max(line(vP.x / 5.0, 1.2), line(vP.y / 5.0, 1.2));
        float fade = 1.0 - smoothstep(8.0, 30.0, length(vP * vec2(1.6, 1.0)));
        gl_FragColor = vec4(vec3(0.35, 0.5, 0.65) * g * fade * 0.07, 1.0);
        ${TAIL}
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  })
}
