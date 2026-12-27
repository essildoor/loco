// Materials and painted textures of the people module.
// One patched MeshStandardMaterial per figure: vertex colour x colour atlas, per-vertex roughness / bump strength /
// skin warmth / fuzz rim (aMat), bump heights from one shared RGBA texture (aSel picks the channel: 0 knit, 1 twill,
// 2 strands of hair and fur, 3 fine grain). The light of a coach interior is not made of real lights (see
// src/train/coaches/kit.js makeInterior): the same lamp band + daylight fill are computed here, so the figures sit in
// the room like the seats do; the fill leans towards the window (uWin) to model the faces.
import * as THREE from 'three'
import { noise3, lerp } from './sculpt.js'

export const LIGHT = { uLit: { value: 0.28 }, uFill: { value: 0.32 }, uAmb: { value: 0.32 } }

export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  return [c, c.getContext('2d', { willReadFrequently: true })]
}
export function canvasTexture(c, { srgb = true, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

let bump = null
/** heights, tiling: R knit (16 columns x 20 rows of stitches), G twill, B strands (run along v), A fine grain */
export function bumpTexture() {
  if (bump) return bump
  const N = 512, d = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4
    // knit: columns of V-shaped stitches
    const fx = (x / 32) % 1, fy = y * 20 / 512
    const dd = Math.abs(((fx < 0.5 ? fy - fx * 1.1 : fy + fx * 1.1 - 1.1) % 1 + 1) % 1 - 0.5)
    const strand = Math.max(0, 1 - dd * 3.2), col = 0.55 + 0.45 * Math.abs(Math.sin(fx * Math.PI * 2))
    d[k] = 255 * Math.min(1, (strand * strand * (3 - 2 * strand)) * col * 0.9 + 0.1 * noise3(x * 0.25, y * 0.25, 1, 128, 128))
    // twill: diagonal ribs crossed by the weft
    const rib = 0.5 + 0.5 * Math.sin((x + y) * Math.PI * 2 / 8), weft = 0.5 + 0.5 * Math.sin((x - y) * Math.PI * 2 / 16)
    d[k + 1] = 255 * (0.55 * rib + 0.2 * weft + 0.25 * noise3(x * 0.5, y * 0.5, 2, 256, 256))
    // strands: fine across (x), long along (y)
    d[k + 2] = 255 * (0.5 * noise3(x * 0.5, y / 64, 3, 256, 8) + 0.3 * noise3(x * 0.25, y / 128, 4, 128, 4) + 0.2 * noise3(x, y / 32, 5, 512, 16))
    d[k + 3] = 255 * (0.6 * noise3(x * 0.5, y * 0.5, 6, 256, 256) + 0.4 * noise3(x * 0.125, y * 0.125, 7, 64, 64))
  }
  bump = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); bump.wrapS = bump.wrapT = THREE.RepeatWrapping
  bump.magFilter = THREE.LinearFilter; bump.minFilter = THREE.LinearMipmapLinearFilter; bump.generateMipmaps = true; bump.anisotropy = 4
  bump.channel = 1; bump.needsUpdate = true
  return bump
}

/**
 * kind 'figure': aMat = (roughness, bump, skin warmth, fuzz rim); kind 'prop': aMat = (roughness, bump, metalness, glow).
 * opt: { map, side, transparent, ... } -> material with userData.u (uniforms; uWin = world direction to the window)
 */
export function figureMaterial(kind = 'figure', opt = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, bumpMap: bumpTexture(), bumpScale: 1, ...opt })
  const u = { uLit: LIGHT.uLit, uFill: LIGHT.uFill, uAmb: LIGHT.uAmb, uWin: { value: new THREE.Vector3(1, 0, 0) } }
  m.userData.u = u
  const alpha = !!opt.transparent
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nattribute float aSel;\nvarying vec4 vMat;\nvarying vec4 vSel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vSel = vec4(step(aSel, 0.5), step(0.5, aSel) * step(aSel, 1.5), step(1.5, aSel) * step(aSel, 2.5), step(2.5, aSel));')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMat;\nvarying vec4 vSel;\nuniform float uLit;\nuniform float uFill;\nuniform float uAmb;\nuniform vec3 uWin;')
      .replace('#include <bumpmap_pars_fragment>', /* glsl */`
        uniform sampler2D bumpMap; uniform float bumpScale;
        vec2 dHdxy_fwd() {
          vec2 dSTdx = dFdx( vBumpMapUv ), dSTdy = dFdy( vBumpMapUv );
          float k = bumpScale * vMat.y;
          float Hll = k * dot( texture2D( bumpMap, vBumpMapUv ), vSel );
          return vec2( k * dot( texture2D( bumpMap, vBumpMapUv + dSTdx ), vSel ) - Hll, k * dot( texture2D( bumpMap, vBumpMapUv + dSTdy ), vSel ) - Hll );
        }
        vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
          vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) ), vSigmaY = normalize( dFdy( surf_pos.xyz ) ), vN = surf_norm;
          vec3 R1 = cross( vSigmaY, vN ), R2 = cross( vN, vSigmaX );
          float fDet = dot( vSigmaX, R1 ) * faceDirection;
          vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
          return normalize( abs( fDet ) * surf_norm - vGrad );
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vMat.x, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = ${kind === 'prop' ? 'vMat.z' : '0.0'};`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          vec3 wn = inverseTransformDirection( normal, viewMatrix );
          float up = wn.y * 0.5 + 0.5, win = dot( wn, uWin );
          vec3 lampLight = uLit * ( 0.5 + 0.5 * up ) * vec3( 1.0, 0.93, 0.82 );
          float shape = ( 0.6 + 0.4 * up ) * ( 0.80 + 0.46 * win );
          vec3 L = lampLight + uFill * 1.05 * shape * vec3( 0.94, 0.97, 1.0 );
          ${kind === 'figure' ? /* glsl */`
          float fres = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.6 );
          vec3 warm = mix( vec3( 1.0 ), vec3( 1.22, 0.86, 0.74 ), vMat.z * ( 1.0 - clamp( shape, 0.0, 1.0 ) ) );
          warm += vMat.z * fres * vec3( 0.10, 0.03, 0.02 );
          totalEmissiveRadiance += diffuseColor.rgb * L * warm + vMat.w * fres * L * mix( diffuseColor.rgb, vec3( 0.55 ), 0.65 );`
        : /* glsl */`
          totalEmissiveRadiance += diffuseColor.rgb * L * ( 1.0 - metalnessFactor )${alpha ? '' : ' + diffuseColor.rgb * vMat.w'};
          ${alpha ? `float gfr = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 2.2 );
          diffuseColor.a = mix( diffuseColor.a, min( 1.0, diffuseColor.a * 2.5 + 0.2 ), gfr * step( diffuseColor.a, 0.95 ) );
          totalEmissiveRadiance += gfr * L * 0.22 * step( diffuseColor.a, 0.95 );` : ''}`}
        }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= uAmb; reflectedLight.indirectSpecular *= ' + (kind === 'prop' ? 'mix(uAmb, 0.42, metalnessFactor)' : 'uAmb') + ';')
    if (alpha) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vMat.w; ')
  }
  m.customProgramCacheKey = () => 'people-' + kind + (alpha ? '-a' : '')
  return m
}

// ---- the colour atlas of a person (512 x 512) -------------------------------------------------------------------------
// face: px 0..256 x 0..384, 1600 px per metre, head-local x right-to-left as seen from the front, eye line at y = 0
// iris: 96 x 96 at (272, 16); plain white at (400, 16) 64 x 64; print: 240 x 128 at (264, 120); hair: 256 x 256 at (256, 256)
export const ATLAS = {
  face: (x, y) => [(128 + x * 1600) / 512, 1 - ((0.12 - y) * 1600) / 512],
  iris: (dx, dy) => [(320 + dx * 45) / 512, 1 - (64 - dy * 45) / 512],
  white: [432 / 512, 1 - 48 / 512],
  print: (fx, fy) => [(266 + 236 * fx) / 512, 1 - (246 - 124 * fy) / 512],
  hair: (u, v) => [(259 + 250 * u) / 512, 1 - (259 + 250 * v) / 512],
}

export function personAtlas(spec) {
  const [c, g] = canvas(512, 512)
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512)
  const X = x => 128 + x * 1600, Y = y => (0.12 - y) * 1600, f = spec.face
  const blob = (x, y, rx, ry, col, a) => {
    g.save(); g.translate(X(x), Y(y)); g.scale(rx * 1600, ry * 1600)
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(0.5, col.replace('A', a * 0.55)); gr.addColorStop(1, col.replace('A', 0))
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore()
  }
  g.save(); g.beginPath(); g.rect(0, 0, 256, 384); g.clip()
  for (const s of [1, -1]) {
    blob(s * f.eyeX, f.eyeY + 0.001, 0.027, 0.019, 'rgba(182,128,112,A)', 0.2)            // the eye socket, warmer and darker
    blob(s * f.cheekX, f.cheekY, 0.030, 0.024, 'rgba(226,120,112,A)', f.blush)             // cheeks
    blob(s * f.noseW * 0.82, f.noseY - 0.0038, 0.0034, 0.0021, 'rgba(110,62,52,A)', 0.42)              // nostrils
    blob(s * 0.014, f.noseY + 0.002, 0.008, 0.008, 'rgba(210,130,115,A)', 0.14)
    // brows: a soft tapering shape, then fine hairs over it
    const bp = t => [s * lerp(f.browX0, f.browX1, t), f.browY + f.browArch * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.0032 * t * t]
    g.filter = 'blur(1.4px)'; g.fillStyle = spec.browCss.replace('A', 0.42); g.beginPath()
    for (let k = 0; k <= 20; k++) { const p = bp(k / 20), w = lerp(0.0021, 0.0005, (k / 20) ** 0.8); k ? g.lineTo(X(p[0]), Y(p[1] + w)) : g.moveTo(X(p[0]), Y(p[1] + w)) }
    for (let k = 20; k >= 0; k--) { const p = bp(k / 20), w = lerp(0.0021, 0.0005, (k / 20) ** 0.8); g.lineTo(X(p[0]), Y(p[1] - w)) }
    g.fill(); g.filter = 'none'; g.lineCap = 'round'
    for (let k = 0; k < 40; k++) {
      const t = k / 39, p = bp(t), w = lerp(0.0026, 0.0008, t), ang = lerp(1.0, 0.12, Math.min(1, t * 2))
      g.strokeStyle = spec.browCss.replace('A', 0.3 - 0.12 * t); g.lineWidth = 1.2
      g.beginPath(); g.moveTo(X(p[0] - s * 0.002 * Math.cos(ang)), Y(p[1] - w * Math.sin(ang))); g.lineTo(X(p[0] + s * 0.0025 * Math.cos(ang)), Y(p[1] + w * Math.sin(ang))); g.stroke()
    }
  }
  blob(0, f.noseY - 0.0085, 0.013, 0.0045, 'rgba(150,92,80,A)', 0.2)                         // under the nose, under the lip
  blob(0, f.mouthY - f.lipLow * 1.95, 0.014, 0.0042, 'rgba(150,92,80,A)', 0.16)
  blob(0, f.noseY + 0.006, 0.012, 0.01, 'rgba(225,140,125,A)', 0.10)
  // lips: a soft rose shape, the line between them darker, corners a little up
  const my = f.mouthY, mw = f.mouthW / 2, ul = f.lipUp, ll = f.lipLow
  g.filter = 'blur(1.6px)'; g.fillStyle = spec.lipCss
  g.beginPath(); g.moveTo(X(-mw), Y(my + 0.0008))
  g.bezierCurveTo(X(-mw * 0.55), Y(my + ul * 0.9), X(-mw * 0.22), Y(my + ul * 1.15), X(0), Y(my + ul * 0.82))
  g.bezierCurveTo(X(mw * 0.22), Y(my + ul * 1.15), X(mw * 0.55), Y(my + ul * 0.9), X(mw), Y(my + 0.0008))
  g.bezierCurveTo(X(mw * 0.6), Y(my - ll * 1.05), X(-mw * 0.6), Y(my - ll * 1.05), X(-mw), Y(my + 0.0008)); g.fill()
  g.filter = 'blur(0.7px)'; g.strokeStyle = spec.mouthCss; g.lineWidth = 1.7
  g.beginPath(); g.moveTo(X(-mw - 0.001), Y(my + 0.002)); g.bezierCurveTo(X(-mw * 0.5), Y(my - 0.0014), X(mw * 0.5), Y(my - 0.0014), X(mw + 0.001), Y(my + 0.002)); g.stroke()
  g.filter = 'none'
  blob(0, my - ll * 0.55, mw * 0.5, ll * 0.4, 'rgba(255,235,230,A)', 0.20)                   // a soft light on the lower lip
  if (spec.freckles) { const r = spec.freckles; for (let k = 0; k < 46; k++) { const x = (r() - 0.5) * 0.085, y = f.noseY + 0.012 + (r() - 0.5) * 0.026 - Math.abs(x) * 0.12; g.fillStyle = `rgba(178,120,88,${0.10 + 0.14 * r()})`; g.beginPath(); g.arc(X(x), Y(y), 0.7 + r() * 0.8, 0, 7); g.fill() } }
  g.restore()

  // iris: sclera with a shaded rim, limbal ring, fibres, pupil, one catchlight
  {
    const cx = 320, cy = 64, R = 45, ri = R * spec.irisR
    let gr = g.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.06); gr.addColorStop(0, '#f3efea'); gr.addColorStop(0.7, '#ebe4de'); gr.addColorStop(1, '#cfb8b0')
    g.fillStyle = gr; g.fillRect(272, 16, 96, 96)
    gr = g.createLinearGradient(0, cy - R, 0, cy + R * 0.2); gr.addColorStop(0, 'rgba(70,50,50,0.2)'); gr.addColorStop(1, 'rgba(70,50,50,0)'); g.fillStyle = gr; g.fillRect(272, 16, 96, 96)
    gr = g.createRadialGradient(cx, cy, 0, cx, cy, ri); gr.addColorStop(0, spec.iris[0]); gr.addColorStop(0.45, spec.iris[1]); gr.addColorStop(0.86, spec.iris[2]); gr.addColorStop(1, spec.iris[3])
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, ri, 0, 7); g.fill()
    for (let k = 0; k < 70; k++) { const a = k / 70 * Math.PI * 2 + (k % 3) * 0.02, r0 = ri * (0.36 + 0.1 * ((k * 7) % 5) / 5), r1 = ri * (0.78 + 0.16 * ((k * 3) % 4) / 4); g.strokeStyle = k % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(10,20,30,0.16)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke() }
    g.strokeStyle = 'rgba(20,24,30,0.55)'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, ri - 0.4, 0, 7); g.stroke()
    g.fillStyle = '#07080a'; g.beginPath(); g.arc(cx, cy, ri * 0.4, 0, 7); g.fill()
    gr = g.createLinearGradient(0, cy - ri, 0, cy); gr.addColorStop(0, 'rgba(0,0,0,0.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, ri, 0, 7); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(cx - ri * 0.34, cy - ri * 0.34, ri * 0.15, ri * 0.11, -0.5, 0, 7); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(cx + ri * 0.36, cy + ri * 0.4, ri * 0.08, 0, 7); g.fill()
  }
  // hair: strands running down, lighter and darker, wrapping left to right
  {
    const x0 = 256, y0 = 256, W = 256
    const img = g.getImageData(x0, y0, W, W), d = img.data
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const a = noise3(x * 0.5, y / 90, 11, 128, 0), b = noise3(x * 0.125, y / 160, 12, 32, 0), e = noise3(x, y / 40, 13, 256, 0)
      const v = 0.70 + 0.22 * a + 0.16 * b + 0.08 * e - 0.08 * Math.max(0, 1 - y / 26), k = (y * W + x) * 4
      d[k] = Math.min(255, 255 * v * 1.0); d[k + 1] = Math.min(255, 255 * v * 0.985); d[k + 2] = Math.min(255, 255 * v * (0.94 + 0.05 * b)); d[k + 3] = 255
    }
    g.putImageData(img, x0, y0)
  }
  if (spec.print) spec.print(g, 264, 120, 240, 128)
  if (spec.paintExtra) spec.paintExtra(g, 0, 384, 256, 128)
  return canvasTexture(c)
}

/** give a stock geometry the attributes of the people materials (one colour, one surface) */
export function dress(geo, c, rough = 0.6, z = 0, w = 0, bump = 0, sel = 3) {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3), mat = new Float32Array(n * 4), sl = new Float32Array(n)
  for (let i = 0; i < n; i++) { col.set(c, i * 3); mat.set([rough, bump, z, w], i * 4); sl[i] = sel }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); geo.setAttribute('aSel', new THREE.BufferAttribute(sl, 1))
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  if (!geo.attributes.uv1) geo.setAttribute('uv1', geo.attributes.uv.clone())
  return geo
}
