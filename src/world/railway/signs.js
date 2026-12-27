// One texture atlas for every sign face of the railway (German signals and boards), drawn on a canvas.
import * as THREE from 'three'

const FONT = '"DIN Alternate", "DIN Condensed", "Helvetica Neue", Arial, sans-serif'

export function createSigns(renderer) {
  const W = 2048, H = 2048
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')
  g.fillStyle = '#777'; g.fillRect(0, 0, W, H)
  const cells = {}
  let cx = 0, cy = 0, rowH = 0
  /** Reserve a cell and draw into it (origin translated; 2 px gutter). */
  function cell(name, w, h, draw) {
    if (cx + w + 4 > W) { cx = 0; cy += rowH + 4; rowH = 0 }
    g.save(); g.translate(cx + 2, cy + 2); g.beginPath(); g.rect(0, 0, w, h); g.clip()
    draw(g, w, h)
    g.restore()
    cells[name] = [(cx + 2) / W, 1 - (cy + 2 + h) / H, (cx + 2 + w) / W, 1 - (cy + 2) / H]
    cx += w + 4; rowH = Math.max(rowH, h)
  }
  const text = (g, s, x, y, px, color = '#111', weight = 'bold', align = 'center') => { g.fillStyle = color; g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y) }
  const grime = (g, w, h, a = 0.10) => { for (let i = 0; i < w * h / 260; i++) { g.fillStyle = `rgba(${60 + Math.random() * 40 | 0},${50 + Math.random() * 30 | 0},${35},${Math.random() * a})`; const s = 2 + Math.random() * 9; g.fillRect(Math.random() * w, Math.random() * h, s * 0.5, s * 2) } }

  // Lf 7: speed board, white upright rectangle, black rim, black figure (limit / 10)
  for (const n of [2, 3, 4, 6, 9, 12]) cell('lf7_' + n, 160, 224, (g, w, h) => {
    g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeRect(6, 6, w - 12, h - 12)
    text(g, String(n), w / 2, h / 2 + 6, n > 9 ? 132 : 168); grime(g, w, h)
  })
  // Lf 6: warning board, yellow triangle point down, black and white rim, black figure
  for (const n of [2, 3, 4, 6, 9]) cell('lf6_' + n, 256, 224, (g, w, h) => {
    g.fillStyle = '#f2f1ea'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w / 2, h); g.closePath(); g.fill()
    g.fillStyle = '#111'; g.beginPath(); g.moveTo(14, 8); g.lineTo(w - 14, 8); g.lineTo(w / 2, h - 16); g.closePath(); g.fill()
    g.fillStyle = '#f0b90a'; g.beginPath(); g.moveTo(40, 24); g.lineTo(w - 40, 24); g.lineTo(w / 2, h - 46); g.closePath(); g.fill()
    text(g, String(n), w / 2, 82, 104); grime(g, w, h, 0.06)
  })
  cell('ne5', 160, 224, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'H', w / 2, h / 2 + 6, 190); grime(g, w, h) })
  cell('bue4', 160, 224, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeRect(6, 6, w - 12, h - 12); text(g, 'P', w / 2, h / 2 + 6, 168); grime(g, w, h) })
  cell('sh2', 256, 128, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01818'; g.fillRect(16, 16, w - 32, h - 32); grime(g, w, h) })
  // Wn 1 / Wn 2 points lantern faces (white on black)
  cell('wn1', 128, 160, (g, w, h) => { g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4ee'; g.fillRect(w / 2 - 20, 14, 40, h - 28) })
  cell('wn2', 128, 160, (g, w, h) => { // arrow strip pointing up-left (diverging to the left seen from the toe)
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4ee'
    g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 4.2); g.fillRect(-19, -62, 38, 124)
    g.beginPath(); g.moveTo(-34, -52); g.lineTo(0, -92); g.lineTo(34, -52); g.closePath(); g.fill(); g.restore()
  })
  cell('wn2disc', 128, 160, (g, w, h) => { g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4ee'; g.beginPath(); g.arc(w / 2, h / 2, 44, 0, 7); g.fill() })
  cell('black', 32, 32, (g, w, h) => { g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h) })
  // El 6: stop for vehicles with raised pantograph (end of the contact wire): blue square on its corner, white frame
  cell('el6', 160, 160, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b3f9c'; g.fillRect(10, 10, w - 20, h - 20); g.lineWidth = 12; g.strokeStyle = '#f2f1ea'; g.strokeRect(42, 42, w - 84, h - 84) })
  // Mast plate of a main signal: white - red - white
  cell('mast', 64, 192, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01818'; g.fillRect(0, h / 3, w, h / 3) })
  cell('signum', 96, 64, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'A', w / 2, h / 2 + 3, 54) })
  cell('stripes', 512, 64, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01818'; for (let x = -h; x < w; x += 128) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 64, 0); g.lineTo(x + 64, h); g.closePath(); g.fill() } grime(g, w, h, 0.12) })
  cell('andreas', 384, 48, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01818'; g.fillRect(0, 0, 96, h); g.fillRect(w - 96, 0, 96, h) })
  cell('hv', 128, 160, (g, w, h) => { // high voltage warning
    g.fillStyle = '#f2c40c'; g.fillRect(0, 0, w, h); g.lineWidth = 6; g.strokeStyle = '#111'; g.strokeRect(3, 3, w - 6, h - 6)
    g.beginPath(); g.moveTo(w / 2, 14); g.lineTo(w - 18, 96); g.lineTo(18, 96); g.closePath(); g.stroke()
    g.fillStyle = '#111'; g.beginPath(); g.moveTo(68, 34); g.lineTo(52, 62); g.lineTo(64, 62); g.lineTo(56, 88); g.lineTo(78, 54); g.lineTo(66, 54); g.closePath(); g.fill()
    text(g, 'Hochspannung', w / 2, 116, 17); text(g, 'Lebensgefahr', w / 2, 138, 17)
  })
  cell('name', 1024, 176, (g, w, h) => { g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#13235b'; g.fillRect(6, 6, w - 12, h - 12); text(g, 'Hirschbach (Wald)', w / 2, h / 2 + 6, 112, '#f4f3ee') })
  cell('verbot', 512, 160, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 8; g.strokeStyle = '#c01818'; g.strokeRect(4, 4, w - 8, h - 8); text(g, 'Betreten der Bahnanlagen', w / 2, 52, 40); text(g, 'verboten!', w / 2, 108, 52, '#c01818') })
  cell('bw', 512, 128, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Lokschuppen Hirschbach', w / 2, 44, 40); text(g, 'Einfahrt nur mit Rangierauftrag · Vmax 20 km/h', w / 2, 94, 22, '#222', 'normal') })
  cell('eow', 160, 112, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 5; g.strokeStyle = '#111'; g.strokeRect(3, 3, w - 6, h - 6); text(g, 'Weiche 1', w / 2, 36, 32); text(g, 'EOW', w / 2, 80, 30, '#333', 'normal') })
  cell('gleis1', 128, 128, (g, w, h) => { g.fillStyle = '#13235b'; g.fillRect(0, 0, w, h); text(g, '1', w / 2, h / 2 + 6, 104, '#f4f3ee') })
  cell('fahrplan', 192, 256, (g, w, h) => { g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c80a'; g.fillRect(8, 8, w - 16, 34); text(g, 'Abfahrt', w / 2, 26, 24); g.fillStyle = '#444'; for (let i = 0; i < 12; i++) g.fillRect(16, 58 + i * 15, 60 + (i * 37 % 90), 5) })
  cell('sand', 256, 96, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Bremssand', w / 2, h / 2 + 4, 50) })
  cell('buero', 256, 96, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Lokleitung', w / 2, h / 2 + 4, 50) })
  cell('haz', 128, 128, (g, w, h) => { g.fillStyle = '#f2c40c'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; for (let x = -h; x < w; x += 48) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 24, 0); g.lineTo(x + 24, h); g.closePath(); g.fill() } })
  // hectometre boards: line km 20.0 at main s = 0
  for (let i = 0; i <= 31; i++) cell('hm' + i, 64, 96, (g, w, h) => {
    const km = 20 + Math.floor(i / 5), hm = (i % 5) * 2
    g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 3; g.strokeStyle = '#111'; g.strokeRect(2, 2, w - 4, h - 4)
    text(g, String(km), w / 2, 30, 40); text(g, String(hm), w / 2, 70, 40)
  })

  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(16, renderer?.capabilities?.getMaxAnisotropy?.() ?? 8)
  const material = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.10, roughness: 0.55, metalness: 0 })

  /** Rectangle w x h in the XY plane facing +Z, centred on the origin. flipU mirrors the picture. */
  function face(name, w, h, { flipU = false } = {}) {
    const c = cells[name]; if (!c) throw new Error('no sign ' + name)
    const [u0, v0, u1, v1] = flipU ? [c[2], c[1], c[0], c[3]] : c
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    return geo
  }
  /** Triangle point down (Lf 6), side length w, in the XY plane facing +Z, centred on its bounding box. */
  function triDown(name, w) {
    const c = cells[name], h = w * 0.875
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, h / 2, 0, 0, -h / 2, 0, w / 2, h / 2, 0], 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([c[0], c[3], (c[0] + c[2]) / 2, c[1], c[2], c[3]], 2))
    geo.setIndex([0, 1, 2])
    return geo
  }
  return { material, face, triDown, cells }
}
