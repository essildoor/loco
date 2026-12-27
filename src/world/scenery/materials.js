// Materials of the scenery: a handful of tiling photo textures (Poly Haven, CC0) tinted through vertex colours, two
// plain vertex-coloured paints, window glass, one canvas atlas for everything with writing or a pattern on it, smoke.
import * as THREE from 'three'
import { rgb } from './kit.js'

const TEX = (import.meta.env?.BASE_URL ?? '/') + 'tex/'
const NORMAL_SIZE = 512
/** asset, tile size in metres, mean linear colour of the diffuse map (so a vertex tint gives a chosen average colour).
 *  All maps are 1k files; the normal maps go to the graphics card at 512 px (4 mm a pixel at worst: enough for relief). */
const PHOTO = {
  plaster: { asset: 'painted_plaster_wall', tile: 2.6, mean: [0.401, 0.366, 0.346], rough: 0.92, nScale: 0.6 },
  wood: { asset: 'weathered_planks', tile: 1.5, mean: [0.080, 0.058, 0.043], rough: 0.86, nScale: 1.0 },
  roof: { asset: 'roof_09', tile: 1.9, mean: [0.251, 0.184, 0.128], rough: 0.8, nScale: 1.3 },
  shingle: { asset: 'roof_slates_02', tile: 2.6, mean: [0.285, 0.244, 0.184], rough: 0.9, nScale: 1.2 },
  stone: { asset: 'stone_wall_04', tile: 2.0, mean: [0.169, 0.148, 0.125], rough: 0.93, nScale: 1.2 },
  cobble: { asset: 'cobblestone_floor_08', tile: 1.5, mean: [0.297, 0.271, 0.226], rough: 0.85, nScale: 1.2 },
  asphalt: { asset: 'asphalt_02', tile: 5.0, mean: [0.104, 0.102, 0.090], rough: 0.9, nScale: 0.8, ground: true },
  gravel: { file: 'rocky_trail', tile: 3.0, mean: [0.291, 0.220, 0.146], rough: 0.95, nScale: 1.0, ground: true },
}

/** Vertex tint that makes the material `name` come out with the average colour `hex` (times k). */
export function tint(name, hex, k = 1) {
  const m = PHOTO[name].mean, c = rgb(hex)
  return [c[0] / m[0] * k, c[1] / m[1] * k, c[2] / m[2] * k]
}

function load(loader, path, srgb, aniso, size = 0) {
  return new Promise((res) => {
    loader.load(TEX + path, (t) => {
      if (size && t.image.width > size) {
        // a map that does not need its full size on the graphics card (normal maps of roofs and road surfaces)
        const c = document.createElement('canvas'); c.width = c.height = size
        c.getContext('2d', { willReadFrequently: true }).drawImage(t.image, 0, 0, size, size)
        t.dispose(); t = new THREE.CanvasTexture(c); t.name = path
      }
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.anisotropy = aniso
      res(t)
    }, undefined, () => { console.warn('scenery: texture missing', path); res(null) })
  })
}

// ---- the atlas ---------------------------------------------------------------------------------------------------
const AW = 2048, AH = 1536
const regions = {}
/** uv rectangle [u0, v0, u1, v1] of an atlas region (v0 = bottom). */
export const decalUV = (name) => regions[name]

/** paint = false: only lay the regions out (decalUV works without a canvas, e.g. for layout.js's dry run). */
function buildAtlas(paint = true) {
  const cv = paint ? document.createElement('canvas') : null
  const g = paint ? (cv.width = AW, cv.height = AH, cv.getContext('2d', { willReadFrequently: true })) : null    // kept in main memory: it is only a texture source
  if (paint) { g.fillStyle = '#777'; g.fillRect(0, 0, AW, AH) }
  let sx = 0, sy = 0, rowH = 0
  // regions are queued and packed tallest first (shelves), which keeps the atlas 2048 x 1536
  const queue = [], region = (name, w, h, draw) => queue.push({ name, w, h, draw })
  const pack = ({ name, w, h, draw }) => {
    if (sx + w > AW) { sx = 0; sy += rowH + 4; rowH = 0 }
    const x = sx, y = sy
    sx += w + 4; rowH = Math.max(rowH, h)
    if (paint) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h); g.restore() }
    const e = 1.0   // keep a pixel away from the neighbours
    regions[name] = [(x + e) / AW, 1 - (y + h - e) / AH, (x + w - e) / AW, 1 - (y + e) / AH]
  }
  let seed = 1234
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const SANS = '"DIN Alternate", "Helvetica Neue", Helvetica, Arial, sans-serif'

  // clock faces: 14:50 (the sun stands low in the south-west)
  const clock = (dark) => (c, w) => {
    const r = w / 2
    c.fillStyle = dark ? '#15233a' : '#f1efe8'; c.fillRect(0, 0, w, w)
    c.translate(r, r)
    c.strokeStyle = dark ? '#c9a646' : '#111'; c.fillStyle = dark ? '#c9a646' : '#111'
    c.lineWidth = w * 0.02; c.beginPath(); c.arc(0, 0, r * 0.95, 0, 7); c.stroke()
    if (dark) { c.lineWidth = w * 0.008; c.beginPath(); c.arc(0, 0, r * 0.62, 0, 7); c.stroke() }
    for (let i = 0; i < 60; i++) {
      const a = i * Math.PI / 30, big = i % 5 === 0
      if (dark && !big) continue
      c.save(); c.rotate(a); c.fillRect(-(big ? 0.028 : 0.008) * w, -r * 0.9, (big ? 0.056 : 0.016) * w, r * (big ? (dark ? 0.24 : 0.2) : 0.07)); c.restore()
    }
    const hand = (a, len, wd) => { c.save(); c.rotate(a); c.beginPath(); c.moveTo(-wd * w, r * 0.16); c.lineTo(-wd * w * 0.6, -r * len); c.lineTo(wd * w * 0.6, -r * len); c.lineTo(wd * w, r * 0.16); c.closePath(); c.fill(); c.restore() }
    const hh = 14, mm = 50
    hand((hh % 12 + mm / 60) * Math.PI / 6, 0.5, 0.034); hand(mm * Math.PI / 30, 0.8, 0.024)
    c.beginPath(); c.arc(0, 0, r * 0.06, 0, 7); c.fill()
  }
  region('clockChurch', 384, 384, clock(true))
  region('clock', 384, 384, clock(false))

  // end grain: a stack of round logs, and split firewood
  region('logs', 512, 512, (c, w, h) => {
    c.fillStyle = '#1c130c'; c.fillRect(0, 0, w, h)
    const R = w / 9
    for (let j = 0; j < 6; j++) for (let i = -1; i < 6; i++) {
      const r = R * (0.78 + rnd() * 0.22), x = (i + (j % 2 ? 1 : 0.5)) * R * 2 + (rnd() - 0.5) * 6, y = h - R - j * R * 1.74 + (rnd() - 0.5) * 6
      const gr = c.createRadialGradient(x, y, r * 0.1, x, y, r)
      const t = rnd()
      gr.addColorStop(0, t < 0.5 ? '#c79a62' : '#b98a55'); gr.addColorStop(0.75, t < 0.5 ? '#c9a06a' : '#a97c4c'); gr.addColorStop(0.93, '#8a5f3a'); gr.addColorStop(1, '#3d2a1b')
      c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill()
      c.strokeStyle = 'rgba(90,58,30,0.35)'; c.lineWidth = 1
      for (let k = 1; k < 6; k++) { c.beginPath(); c.arc(x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2, r * k / 6.5, 0, 7); c.stroke() }
      c.strokeStyle = 'rgba(50,30,15,0.5)'; c.beginPath(); c.moveTo(x, y); const a = rnd() * 7; c.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); c.stroke()
    }
  })
  region('firewood', 512, 512, (c, w, h) => {
    c.fillStyle = '#17100a'; c.fillRect(0, 0, w, h)
    const n = 15, s = w / n
    for (let j = 0; j < n + 1; j++) for (let i = -1; i < n + 1; i++) {
      const x = (i + (j % 2) * 0.5) * s + (rnd() - 0.5) * 6, y = j * s * 0.92 + (rnd() - 0.5) * 5, t = rnd()
      const col = t < 0.4 ? [205, 165, 110] : t < 0.8 ? [186, 142, 92] : [150, 112, 74], k = 0.8 + rnd() * 0.3
      c.fillStyle = `rgb(${col[0] * k | 0},${col[1] * k | 0},${col[2] * k | 0})`
      c.save(); c.translate(x, y); c.rotate(rnd() * 7)
      c.beginPath()
      if (rnd() < 0.6) { c.moveTo(0, 0); c.arc(0, 0, s * 0.62, 0, Math.PI * (0.45 + rnd() * 0.25)); c.closePath() }   // a split quarter
      else { c.moveTo(-s * 0.5, -s * 0.3); c.lineTo(s * 0.5, -s * 0.36); c.lineTo(s * 0.4, s * 0.3); c.lineTo(-s * 0.45, s * 0.34); c.closePath() }
      c.fill(); c.strokeStyle = 'rgba(40,25,12,0.7)'; c.lineWidth = 1.5; c.stroke()
      c.restore()
    }
  })
  // cattle hide: Simmental (red-brown and white patches); the cow geometry maps head and legs into the white band
  region('hide', 512, 512, (c, w, h) => {
    c.fillStyle = '#ddd5c2'; c.fillRect(0, 0, w, h)
    // v runs round the body from the belly (top and bottom of this tile) over the flanks and the back (the middle)
    for (let k = 0; k < 16; k++) {
      const x = rnd() * w, y = h * (0.2 + rnd() * 0.6), r = w * (0.1 + rnd() * 0.14)
      c.fillStyle = k % 3 === 0 ? '#7a3f1e' : '#8c4a22'
      for (const ox of [0, -w, w]) {
        c.beginPath()
        let sd = k * 97 + 13
        const rr = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296)
        for (let a = 0; a < 6.3; a += 0.4) { const q = r * (0.7 + rr() * 0.6); c.lineTo(x + ox + Math.cos(a) * q * 1.5, y + Math.sin(a) * q) }
        c.closePath(); c.fill()
      }
    }
    // short hair grain
    for (let i = 0; i < 9000; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'; c.fillRect(rnd() * w, rnd() * h, 1, 3 + rnd() * 4) }
  })
  region('hideBrown', 128, 128, (c, w, h) => {
    c.fillStyle = '#8f7a62'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 1500; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'; c.fillRect(rnd() * w, rnd() * h, 1, 2 + rnd() * 3) }
  })

  const board = (text, { bg = '#f4f2ea', fg = '#111', border = null, font = SANS, weight = 'bold', size = 0.62, radius = 0 } = {}) => (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h)
    if (border) { c.strokeStyle = border; c.lineWidth = h * 0.07; c.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14) }
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'
    let px = h * size
    c.font = `${weight} ${px}px ${font}`
    const m = c.measureText(text).width
    if (m > w * 0.88) { px *= w * 0.88 / m; c.font = `${weight} ${px}px ${font}` }
    c.fillText(text, w / 2, h * 0.54)
  }
  region('station', 768, 128, board('Hirschbach', { bg: '#f3f1ea', fg: '#16181c', border: '#16181c' }))
  region('place', 640, 256, board('Hirschbach', { bg: '#f2c61a', fg: '#111', border: '#111', size: 0.42 }))
  region('inn', 768, 128, board('Gasthof Hirschen', { bg: '#efe6cf', fg: '#4a1d14', font: 'Georgia, "Times New Roman", serif', size: 0.6, border: '#4a1d14' }))
  region('sawmill', 640, 128, board('S\u00e4gewerk  Holzhandel', { bg: '#e7e0cc', fg: '#2b3a2a', size: 0.5, border: '#2b3a2a' }))
  const blades = ['Hirschsee 15 min', 'Seekapelle 1 h 10 min', 'Sonnhof 2 h 15 min', 'Bahnhof Hirschbach 5 min', 'Rabenstein 1 h 40 min', 'Lindenhof 45 min', 'Forsthaus 50 min', 'S\u00e4gewerk 30 min']
  blades.forEach((t, i) => region('blade' + i, 448, 72, (c, w, h) => {
    c.fillStyle = '#f5c400'; c.fillRect(0, 0, w, h)
    c.fillStyle = '#fff'; c.fillRect(w - 64, 0, 64, h); c.fillStyle = '#d5231b'; c.fillRect(w - 44, 0, 22, h)       // white-red-white tip
    c.fillStyle = '#111'; c.textBaseline = 'middle'; c.font = `bold ${h * 0.5}px ${SANS}`; c.fillText(t, 14, h * 0.55, w - 90)
  }))
  // warning triangle: level crossing (a locomotive pictogram), red border
  region('warnRail', 384, 340, (c, w, h) => {
    c.fillStyle = '#d0d0cc'; c.fillRect(0, 0, w, h)
    const tri = (m) => { c.beginPath(); c.moveTo(w / 2, m * 1.6); c.lineTo(w - m * 1.5, h - m); c.lineTo(m * 1.5, h - m); c.closePath() }
    c.lineJoin = 'round'
    c.fillStyle = '#cf1f1a'; c.strokeStyle = '#cf1f1a'; c.lineWidth = 26; tri(16); c.fill(); c.stroke()
    c.fillStyle = '#f5f3ec'; c.strokeStyle = '#f5f3ec'; c.lineWidth = 6; tri(62); c.fill(); c.stroke()
    // side view of a locomotive: body, cab, chimney, wheels, a rail
    c.fillStyle = '#111'
    const x0 = w * 0.3, y0 = h * 0.6
    c.fillRect(x0, y0, w * 0.4, h * 0.11)                      // frame and boiler
    c.fillRect(x0 + w * 0.02, y0 - h * 0.08, w * 0.24, h * 0.09)
    c.fillRect(x0 + w * 0.26, y0 - h * 0.17, w * 0.13, h * 0.2) // cab
    c.fillRect(x0 + w * 0.05, y0 - h * 0.16, w * 0.045, h * 0.09) // chimney
    c.fillRect(x0 + w * 0.15, y0 - h * 0.12, w * 0.05, h * 0.05)
    for (const k of [0.05, 0.16, 0.27, 0.36]) { c.beginPath(); c.arc(x0 + w * k, y0 + h * 0.13, h * 0.05, 0, 7); c.fill() }
    c.fillRect(x0 - w * 0.03, y0 + h * 0.185, w * 0.46, h * 0.018)
    c.fillStyle = '#f5f3ec'; c.fillRect(x0 + w * 0.29, y0 - h * 0.13, w * 0.07, h * 0.06)
  })
  // countdown beacons: three, two, one red bars rising to the right
  for (let n = 1; n <= 3; n++) region('beacon' + n, 96, 320, (c, w, h) => {
    c.fillStyle = '#f5f3ec'; c.fillRect(0, 0, w, h)
    c.fillStyle = '#cf1f1a'
    for (let k = 0; k < n; k++) { const y = h * (0.5 + (k - (n - 1) / 2) * 0.24); c.beginPath(); c.moveTo(0, y + 46); c.lineTo(w, y - 6); c.lineTo(w, y - 46); c.lineTo(0, y + 6); c.closePath(); c.fill() }
  })
  // bus stop: green H on yellow, green ring
  region('busStop', 192, 192, (c, w) => {
    c.fillStyle = '#d0d0cc'; c.fillRect(0, 0, w, w)
    c.fillStyle = '#0c7a3d'; c.beginPath(); c.arc(w / 2, w / 2, w * 0.49, 0, 7); c.fill()
    c.fillStyle = '#f7d117'; c.beginPath(); c.arc(w / 2, w / 2, w * 0.4, 0, 7); c.fill()
    c.fillStyle = '#0c7a3d'; c.font = `bold ${w * 0.6}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', w / 2, w * 0.54)
  })
  // the inn's hanging sign: a gilt stag's head on dark green
  region('stag', 256, 256, (c, w) => {
    c.fillStyle = '#1d3a2a'; c.fillRect(0, 0, w, w)
    c.strokeStyle = '#c9a646'; c.lineWidth = 8; c.beginPath(); c.arc(w / 2, w / 2, w * 0.45, 0, 7); c.stroke()
    c.fillStyle = '#c9a646'; c.strokeStyle = '#c9a646'; c.lineCap = 'round'
    c.beginPath(); c.ellipse(w / 2, w * 0.66, w * 0.075, w * 0.13, 0, 0, 7); c.fill()                       // head
    c.beginPath(); c.ellipse(w * 0.41, w * 0.55, w * 0.05, w * 0.022, -0.5, 0, 7); c.fill(); c.beginPath(); c.ellipse(w * 0.59, w * 0.55, w * 0.05, w * 0.022, 0.5, 0, 7); c.fill()   // ears
    for (const s of [-1, 1]) {                                                                               // antlers
      const x = (k) => w / 2 + s * w * k
      c.lineWidth = 7; c.beginPath(); c.moveTo(x(0.04), w * 0.54); c.quadraticCurveTo(x(0.2), w * 0.44, x(0.18), w * 0.2); c.stroke()
      c.lineWidth = 5
      for (const [a, bq, cq, d] of [[0.115, 0.44, 0.06, 0.36], [0.185, 0.36, 0.28, 0.27], [0.19, 0.28, 0.1, 0.19]]) { c.beginPath(); c.moveTo(x(a), w * bq); c.lineTo(x(cq), w * d); c.stroke() }
    }
  })
  // a timetable case, a notice board
  region('timetable', 256, 320, (c, w, h) => {
    c.fillStyle = '#f0e9a8'; c.fillRect(0, 0, w, h)
    c.fillStyle = '#222'; c.font = `bold 22px ${SANS}`; c.fillText('Abfahrt', 14, 30)
    for (let r = 0; r < 16; r++) { c.fillStyle = r % 4 === 0 ? '#444' : '#777'; c.fillRect(14, 48 + r * 16, 30, 6); c.fillRect(56, 48 + r * 16, 70 + rnd() * 90, 6); c.fillRect(214, 48 + r * 16, 24, 6) }
  })
  region('white', 16, 16, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 16, 16) })
  queue.sort((a, b) => b.h - a.h); queue.forEach(pack)
  if (sy + rowH > AH) console.warn('scenery: the decal atlas is full', sy + rowH, AH)
  if (!paint) return null
  const tex = new THREE.CanvasTexture(cv); tex.name = 'scenery-decal'; tex.userData.used = sy + rowH
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true
  return tex
}

function smokeMaterial() {
  // camera-facing puffs that rise, drift down-wind, grow and fade; all in the vertex shader (no work per frame)
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uLight: { value: new THREE.Color(0.75, 0.75, 0.78) }, uWind: { value: new THREE.Vector2(0.9, 0.35) } }]),
    vertexShader: /* glsl */`
      attribute vec4 aPuff;   // phase, rate, size, seed
      uniform float uTime; uniform vec2 uWind;
      varying vec2 vUv; varying float vA;
      #include <fog_pars_vertex>
      void main() {
        float age = fract(uTime * aPuff.y + aPuff.x);
        vec3 p = position;
        float rise = 1.0 - exp(-age * 2.2);
        p.y += 0.3 + rise * 5.5 * aPuff.z;
        p.xz += uWind * (age * age * 7.0 + age * 1.5) * aPuff.z + 0.35 * vec2(sin(aPuff.w * 37.0 + age * 5.0), cos(aPuff.w * 51.0 + age * 4.0)) * age;
        float s = aPuff.z * (0.28 + 1.9 * age);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        mvPosition.xy += (uv - 0.5) * s;
        gl_Position = projectionMatrix * mvPosition;
        vUv = uv; vA = smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age) * 0.5;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uLight; varying vec2 vUv; varying float vA;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 q = vUv - 0.5; float r = dot(q, q) * 4.0;
        float a = vA * smoothstep(1.0, 0.1, r);
        if (a < 0.004) discard;
        gl_FragColor = vec4(uLight * (0.85 + 0.25 * q.y), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  })
  mat.userData.cast = false; mat.userData.receive = false
  return mat
}

buildAtlas(false)          // the regions are known from the start

export async function createMaterials(renderer) {
  const loader = new THREE.TextureLoader()
  const aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 8)
  const M = {}
  await Promise.all(Object.entries(PHOTO).map(async ([name, d]) => {
    const [map, normalMap] = await Promise.all([
      load(loader, d.file ? `${d.file}/diff_1k.jpg` : `${d.asset}/${d.asset}_diff_1k.jpg`, true, aniso),
      load(loader, d.file ? `${d.file}/nor_gl_1k.jpg` : `${d.asset}/${d.asset}_nor_gl_1k.jpg`, false, aniso, NORMAL_SIZE),
    ])
    for (const t of [map, normalMap]) if (t) t.repeat.set(1 / d.tile, 1 / d.tile)
    const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: d.rough, metalness: 0, vertexColors: true })
    if (normalMap) m.normalScale.set(d.nScale, d.nScale)
    if (!map) m.color.setRGB(d.mean[0], d.mean[1], d.mean[2])
    if (d.ground) { m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -6; m.userData.cast = false }
    m.name = 'scenery-' + name
    M[name] = m
  }))
  // paving laid on the terrain
  M.cobbleG = M.cobble.clone(); M.cobbleG.polygonOffset = true; M.cobbleG.polygonOffsetFactor = -2; M.cobbleG.polygonOffsetUnits = -10; M.cobbleG.userData.cast = false; M.cobbleG.name = 'scenery-cobbleG'
  M.matte = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, vertexColors: true }); M.matte.name = 'scenery-matte'
  M.gloss = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25, vertexColors: true }); M.gloss.name = 'scenery-gloss'
  // paint on a road: always wins over the road under it
  M.mark = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -14 })
  M.mark.userData.cast = false; M.mark.name = 'scenery-mark'
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d10, roughness: 0.05, metalness: 0, ior: 2.0, vertexColors: false })
  M.glass.name = 'scenery-glass'          // (glass casts a shadow: the houses are empty, the sun must not shine through them)
  M.glassLit = M.glass.clone(); M.glassLit.emissive = new THREE.Color(1.0, 0.62, 0.28); M.glassLit.emissiveIntensity = 0
  M.glassLit.name = 'scenery-glassLit'
  M.decal = new THREE.MeshStandardMaterial({ map: buildAtlas(), roughness: 0.75, metalness: 0, vertexColors: true }); M.decal.name = 'scenery-decal'
  // far stand-ins: plain colours, no shadows
  M.proxy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }); M.proxy.userData.cast = false; M.proxy.name = 'scenery-proxy'
  // roads and paving in the far stand-in (on the ground: wins the depth test against the terrain)
  M.proxyG = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 }); M.proxyG.userData.cast = false; M.proxyG.name = 'scenery-proxy-ground'
  M.smoke = smokeMaterial(); M.smoke.name = 'scenery-smoke'
  M.wire = new THREE.LineBasicMaterial({ color: 0x15171a }); M.wire.name = 'scenery-wire'
  return M
}
