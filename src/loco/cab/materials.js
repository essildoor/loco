// Cab materials and their procedural textures (canvas), built once and shared by both cabs.
import * as THREE from 'three'

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const rng = seed => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) }

/** Tiling grey noise: random dots blurred a little, drawn wrapped so the tile repeats. */
function noise(size, seed, dots, rMin, rMax, blur = 0) {
  const c = mk(size), g = c.getContext('2d'), r = rng(seed)
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size)
  if (blur) g.filter = `blur(${blur}px)`
  for (let i = 0; i < dots; i++) {
    const x = r() * size, y = r() * size, rad = rMin + r() * (rMax - rMin), v = Math.floor(r() * 255)
    g.fillStyle = `rgb(${v},${v},${v})`
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -rad * 3 || x + ox > size + rad * 3 || y + oy < -rad * 3 || y + oy > size + rad * 3) continue
      g.beginPath(); g.arc(x + ox, y + oy, rad, 0, 6.2832); g.fill()
    }
  }
  return c
}
function normalFrom(src, strength) {
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data
  const out = mk(w, h), o = out.getContext('2d'), img = o.createImageData(w, h), q = img.data
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = d[(y * w + (x + w - 1) % w) * 4], r = d[(y * w + (x + 1) % w) * 4]
    const u = d[(((y + h - 1) % h) * w + x) * 4], dn = d[(((y + 1) % h) * w + x) * 4]
    const dx = (l - r) / 255 * strength, dy = (dn - u) / 255 * strength, il = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4
    q[i] = (dx * il * 0.5 + 0.5) * 255; q[i + 1] = (dy * il * 0.5 + 0.5) * 255; q[i + 2] = (il * 0.5 + 0.5) * 255; q[i + 3] = 255
  }
  o.putImageData(img, 0, 0)
  return out
}
function tex(canvas, srgb, rep = 1) {
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

let cache = null
export function cabMaterials() {
  if (cache) return cache
  const S = THREE.MeshStandardMaterial
  // fine moulded-plastic grain (desk, linings)
  const grainN = tex(normalFrom(noise(256, 7, 5200, 0.7, 1.7, 0.4), 2.2), false)
  // safety flooring: dark rubber with light and dark flecks and a fine grit
  const floorC = (() => {
    const c = mk(512), g = c.getContext('2d'), r = rng(31)
    g.fillStyle = '#3a3c40'; g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 9000; i++) {
      const v = r(); g.fillStyle = v < 0.45 ? 'rgba(18,19,21,0.55)' : v < 0.85 ? 'rgba(96,99,104,0.55)' : 'rgba(150,150,146,0.5)'
      g.beginPath(); g.arc(r() * 512, r() * 512, 0.5 + r() * 1.3, 0, 6.2832); g.fill()
    }
    return tex(c, true)
  })()
  const floorN = tex(normalFrom(noise(512, 11, 16000, 0.6, 1.6, 0.3), 3.0), false)
  // seat cloth: a woven twill with a small regular fleck
  const clothH = (() => {
    const c = mk(256), g = c.getContext('2d'), d = g.createImageData(256, 256), r = rng(5)
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const wv = Math.sin((x + y) * 0.785) * 0.5 + Math.sin((x - y) * 0.785) * 0.35 + (r() - 0.5) * 0.5, v = 128 + wv * 70, i = (y * 256 + x) * 4
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255
    }
    g.putImageData(d, 0, 0); return c
  })()
  const clothC = (() => {
    const c = mk(256), g = c.getContext('2d'), r = rng(9)
    g.fillStyle = '#27303f'; g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 5000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(12,16,26,0.5)' : 'rgba(64,76,100,0.45)'; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1) }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {   // small woven fleck pattern typical of rail moquette
      g.fillStyle = (x + y) % 2 ? 'rgba(120,132,150,0.55)' : 'rgba(150,120,60,0.5)'
      g.fillRect(x * 32 + (y % 2) * 16 + 6, y * 32 + 8, 5, 3)
    }
    return tex(c, true)
  })()
  const clothN = tex(normalFrom(clothH, 1.6), false)
  // ribbed rubber (footrest, pedal)
  const ribN = (() => {
    const c = mk(64), g = c.getContext('2d')
    for (let y = 0; y < 64; y++) { const v = 128 + Math.sin(y / 64 * Math.PI * 2 * 4) * 110; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 64, 1) }
    return tex(normalFrom(c, 2.5), false)
  })()
  // perforated blind cloth
  const blindA = (() => {
    const c = mk(64), g = c.getContext('2d')
    g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#000'
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * 8 + 4, y * 8 + 4, 1.5, 0, 6.2832); g.fill() }
    return tex(c, false)
  })()

  const bx = (m, s) => { m.userData.boxUV = s; return m }
  const ns = v => new THREE.Vector2(v, v)
  cache = {
    // desk: matte dark grey mouldings, anthracite inset plates, satin black bezels
    deskDark: bx(new S({ color: 0x2c2e31, roughness: 0.78, normalMap: grainN, normalScale: ns(0.35) }), 22),
    deskPanel: bx(new S({ color: 0x1d1e20, roughness: 0.62, normalMap: grainN, normalScale: ns(0.15) }), 30),
    pedestal: bx(new S({ color: 0x2f3134, roughness: 0.7, normalMap: grainN, normalScale: ns(0.3) }), 18),
    bezel: new S({ color: 0x0c0c0d, roughness: 0.36 }),
    rubber: new S({ color: 0x101011, roughness: 0.9 }),
    knob: new S({ color: 0x121213, roughness: 0.48 }),
    anod: new S({ color: 0xaeb3ba, roughness: 0.34, metalness: 1 }),
    steel: new S({ color: 0xc9ccd0, roughness: 0.22, metalness: 1 }),
    darkSteel: new S({ color: 0x4a4d52, roughness: 0.45, metalness: 0.9 }),
    red: new S({ color: 0xb0140e, roughness: 0.42 }),
    yellow: new S({ color: 0xd9a800, roughness: 0.5 }),
    white: new S({ color: 0xd9d9d4, roughness: 0.5 }),
    green: new S({ color: 0x177a3c, roughness: 0.5 }),
    // room
    floor: bx(new S({ map: floorC, color: 0xffffff, roughness: 0.86, normalMap: floorN, normalScale: ns(0.55) }), 3.2),
    lining: bx(new S({ color: 0xc6c8c4, roughness: 0.72, normalMap: grainN, normalScale: ns(0.25) }), 14),
    liningMid: bx(new S({ color: 0x8d9092, roughness: 0.7, normalMap: grainN, normalScale: ns(0.25) }), 14),
    cabinet: bx(new S({ color: 0xb4b7b6, roughness: 0.55, normalMap: grainN, normalScale: ns(0.1) }), 10),
    seam: new S({ color: 0x1a1b1c, roughness: 0.9 }),
    cloth: bx(new THREE.MeshPhysicalMaterial({ map: clothC, roughness: 1, normalMap: clothN, normalScale: ns(0.9), sheen: 0.6, sheenRoughness: 0.55, sheenColor: 0x6c7890 }), 9),
    ribbed: bx(new S({ color: 0x17181a, roughness: 0.88, normalMap: ribN, normalScale: ns(1.2) }), 12),
    blind: bx(new S({ color: 0x55585b, roughness: 0.95, alphaMap: blindA, alphaTest: 0.5, side: THREE.DoubleSide }), 60),
    glass: new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.28, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
  }
  // one place to scale how much the sky environment lights the cab (1 = as the scene has it; the body shell does
  // not occlude image-based light, so the coordinator may want less by day or a fill light instead)
  for (const k in cache) { cache[k].name = 'cab-' + k; if ('envMapIntensity' in cache[k]) cache[k].envMapIntensity = k === 'glass' ? 0.12 : 1 }
  return cache
}
