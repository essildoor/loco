// One texture atlas for every sign face of the railway (German signals and boards), drawn on a canvas.
import * as THREE from 'three'
import { TUNNELS, STATIONS } from '../../sim/track.js'

const FONT = '"DIN Alternate", "DIN Condensed", "Helvetica Neue", Arial, sans-serif'

export function createSigns(renderer) {
  const W = 2048, H = 2048
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')
  g.fillStyle = '#777'; g.fillRect(0, 0, W, H)
  const cells = {}
  let cx = 0, cy = 0, rowH = 0
  /** Reserve a cell and draw into it (origin translated; 2 px gutter). */
  function cell(name, w0, h0, draw, k = 1) {   // k: draw at this scale (the drawing code keeps its own pixel sizes)
    const w = Math.round(w0 * k), h = Math.round(h0 * k)
    if (cx + w + 4 > W) { cx = 0; cy += rowH + 4; rowH = 0 }
    g.save(); g.translate(cx + 2, cy + 2); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.scale(w / w0, h / h0)
    draw(g, w0, h0)
    g.restore()
    cells[name] = [(cx + 2) / W, 1 - (cy + 2 + h) / H, (cx + 2 + w) / W, 1 - (cy + 2) / H]
    cx += w + 4; rowH = Math.max(rowH, h)
  }
  const text = (g, s, x, y, px, color = '#111', weight = 'bold', align = 'center') => { g.fillStyle = color; g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y) }
  const grime = (g, w, h, a = 0.10) => { for (let i = 0; i < w * h / 260; i++) { g.fillStyle = `rgba(${60 + Math.random() * 40 | 0},${50 + Math.random() * 30 | 0},${35},${Math.random() * a})`; const s = 2 + Math.random() * 9; g.fillRect(Math.random() * w, Math.random() * h, s * 0.5, s * 2) } }

  // Lf 7: speed board, white upright rectangle, black rim, black figure (limit / 10)
  for (const n of [2, 3, 4, 6, 7, 8, 9, 10, 12]) cell('lf7_' + n, 160, 224, (g, w, h) => {
    g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeRect(6, 6, w - 12, h - 12)
    text(g, String(n), w / 2, h / 2 + 6, n > 9 ? 132 : 168); grime(g, w, h)
  }, 0.8)
  // Lf 6: warning board, yellow triangle point down, black and white rim, black figure
  for (const n of [2, 3, 4, 6, 7, 8, 9, 10]) cell('lf6_' + n, 256, 224, (g, w, h) => {
    g.fillStyle = '#f2f1ea'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w / 2, h); g.closePath(); g.fill()
    g.fillStyle = '#111'; g.beginPath(); g.moveTo(14, 8); g.lineTo(w - 14, 8); g.lineTo(w / 2, h - 16); g.closePath(); g.fill()
    g.fillStyle = '#f0b90a'; g.beginPath(); g.moveTo(40, 24); g.lineTo(w - 40, 24); g.lineTo(w / 2, h - 46); g.closePath(); g.fill()
    text(g, String(n), w / 2, 82, n > 9 ? 84 : 104); grime(g, w, h, 0.06)
  }, 0.8)
  cell('ne5', 160, 224, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'H', w / 2, h / 2 + 6, 190); grime(g, w, h) }, 0.8)
  cell('bue4', 160, 224, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeRect(6, 6, w - 12, h - 12); text(g, 'P', w / 2, h / 2 + 6, 168); grime(g, w, h) }, 0.8)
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
  // station name boards (white on dark blue), one per station: 'name_<id>'
  for (const st of STATIONS) cell('name_' + st.id, 800, 138, (g, w, h) => { g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#13235b'; g.fillRect(5, 5, w - 10, h - 10); text(g, st.name, w / 2, h / 2 + 5, 96, '#f4f3ee') }, 0.9)
  // tunnel name boards with the length: 'tn_<id>'
  for (const t of TUNNELS) cell('tn_' + t.id, 1024, 128, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 6; g.strokeStyle = '#111'; g.strokeRect(5, 5, w - 10, h - 10); text(g, `${t.name}   ${Math.round(t.s1 - t.s0)} m`, w / 2, h / 2 + 5, 76); grime(g, w, h, 0.05) })
  // escape route signs in the tunnels, one at every niche (every 50 m from 25 m in): distance to both portals
  for (const t of TUNNELS) { const len = t.s1 - t.s0; for (let i = 0; 25 + 50 * i < len - 20; i++) cell(`esc_${t.id}_${i}`, 224, 96, (g, w, h) => {
    const a = Math.round(25 + 50 * i), b = Math.round(len - 25 - 50 * i)
    g.fillStyle = '#0c8a4a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4f4ee'; g.lineWidth = 3; g.strokeRect(3, 3, w - 6, h - 6)
    const arrow = (x, y, d) => { g.fillStyle = '#f4f4ee'; g.beginPath(); g.moveTo(x - 16 * d, y - 5); g.lineTo(x + 4 * d, y - 5); g.lineTo(x + 4 * d, y - 13); g.lineTo(x + 20 * d, y); g.lineTo(x + 4 * d, y + 13); g.lineTo(x + 4 * d, y + 5); g.lineTo(x - 16 * d, y + 5); g.closePath(); g.fill() }
    arrow(28, 28, -1); text(g, a + ' m', 52, 30, 34, '#f4f4ee', 'bold', 'left')
    arrow(w - 28, 68, 1); text(g, b + ' m', w - 52, 70, 34, '#f4f4ee', 'bold', 'right')
  }, 0.72) }
  cell('bedarf', 448, 128, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 5; g.strokeStyle = '#111'; g.strokeRect(4, 4, w - 8, h - 8); text(g, 'Bedarfshalt', w / 2, 42, 50); text(g, 'Bitte dem Zug rechtzeitig Zeichen geben', w / 2, 94, 23, '#222', 'normal') })
  cell('wander', 384, 80, (g, w, h) => { g.fillStyle = '#f0c50c'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w - 34, 0); g.lineTo(w, h / 2); g.lineTo(w - 34, h); g.lineTo(0, h); g.closePath(); g.fill(); text(g, 'Hirschsee-Rundweg  1 h 15', 14, h / 2 + 3, 30, '#111', 'bold', 'left') })
  cell('rad', 128, 128, (g, w, h) => { g.fillStyle = '#1b4fa8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4f4ee'; g.lineWidth = 6; g.beginPath(); g.arc(36, 84, 22, 0, 7); g.stroke(); g.beginPath(); g.arc(92, 84, 22, 0, 7); g.stroke(); g.beginPath(); g.moveTo(36, 84); g.lineTo(56, 46); g.lineTo(86, 46); g.lineTo(92, 84); g.moveTo(56, 46); g.lineTo(66, 84); g.lineTo(36, 84); g.moveTo(50, 36); g.lineTo(64, 36); g.stroke() })
  cell('blitz', 64, 64, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01818'; g.beginPath(); g.moveTo(38, 4); g.lineTo(16, 34); g.lineTo(30, 34); g.lineTo(22, 60); g.lineTo(48, 26); g.lineTo(34, 26); g.closePath(); g.fill() })
  cell('clock', 192, 192, (g, w, h) => { g.fillStyle = '#20242a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6f6f0'; g.beginPath(); g.arc(w / 2, h / 2, 88, 0, 7); g.fill(); g.fillStyle = '#111'
    for (let i = 0; i < 60; i++) { g.save(); g.translate(w / 2, h / 2); g.rotate(i * Math.PI / 30); if (i % 5 === 0) g.fillRect(-4, -84, 8, 22); else g.fillRect(-1.5, -84, 3, 8); g.restore() } })
  cell('map', 512, 384, (g, w, h) => { // walkers' map of the lake at Hirschsee
    g.fillStyle = '#efe9d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f5d34'; g.fillRect(0, 0, w, 46); text(g, 'Hirschsee · Wanderwege', w / 2, 25, 30, '#f4f3ee')
    g.fillStyle = '#c9d8a8'; g.fillRect(12, 58, w - 24, h - 70)
    g.fillStyle = '#7fb0cf'; g.beginPath(); g.ellipse(w * 0.46, h * 0.52, 120, 82, -0.2, 0, 7); g.fill()
    g.strokeStyle = '#b3402c'; g.lineWidth = 4; g.setLineDash([10, 7]); g.beginPath(); g.ellipse(w * 0.46, h * 0.52, 150, 108, -0.2, 0, 7); g.stroke(); g.setLineDash([])
    g.strokeStyle = '#222'; g.lineWidth = 5; g.beginPath(); g.moveTo(20, h - 40); g.quadraticCurveTo(w * 0.5, h - 10, w - 20, h - 90); g.stroke()
    g.fillStyle = '#c01818'; g.beginPath(); g.arc(w * 0.52, h - 34, 9, 0, 7); g.fill(); text(g, 'Standort', w * 0.52 + 16, h - 50, 20, '#111', 'bold', 'left')
    g.fillStyle = '#3d6b3a'; for (let i = 0; i < 60; i++) { const x = 20 + (i * 97 % (w - 40)), y = 66 + (i * 53 % (h - 120)); g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 6, y + 6); g.lineTo(x - 6, y + 6); g.closePath(); g.fill() }
  }, 0.75)
  cell('verbot', 512, 160, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 8; g.strokeStyle = '#c01818'; g.strokeRect(4, 4, w - 8, h - 8); text(g, 'Betreten der Bahnanlagen', w / 2, 52, 40); text(g, 'verboten!', w / 2, 108, 52, '#c01818') })
  cell('bw', 512, 128, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Lokschuppen Hirschbach', w / 2, 44, 40); text(g, 'Einfahrt nur mit Rangierauftrag · Vmax 20 km/h', w / 2, 94, 22, '#222', 'normal') })
  cell('haltzug', 320, 160, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 8; g.strokeStyle = '#c01818'; g.strokeRect(4, 4, w - 8, h - 8); text(g, 'Halt!', w / 2, 50, 62, '#c01818'); text(g, 'Auf Züge achten', w / 2, 114, 34) }, 0.8)
  cell('eow', 160, 112, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 5; g.strokeStyle = '#111'; g.strokeRect(3, 3, w - 6, h - 6); text(g, 'Weiche 1', w / 2, 36, 32); text(g, 'EOW', w / 2, 80, 30, '#333', 'normal') })
  cell('gleis1', 128, 128, (g, w, h) => { g.fillStyle = '#13235b'; g.fillRect(0, 0, w, h); text(g, '1', w / 2, h / 2 + 6, 104, '#f4f3ee') })
  cell('fahrplan', 192, 256, (g, w, h) => { g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c80a'; g.fillRect(8, 8, w - 16, 34); text(g, 'Abfahrt', w / 2, 26, 24); g.fillStyle = '#444'; for (let i = 0; i < 12; i++) g.fillRect(16, 58 + i * 15, 60 + (i * 37 % 90), 5) })
  cell('sand', 256, 96, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Bremssand', w / 2, h / 2 + 4, 50) })
  cell('buero', 256, 96, (g, w, h) => { g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); text(g, 'Lokleitung', w / 2, h / 2 + 4, 50) })
  cell('haz', 128, 128, (g, w, h) => { g.fillStyle = '#f2c40c'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; for (let x = -h; x < w; x += 48) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 24, 0); g.lineTo(x + 24, h); g.closePath(); g.fill() } })
  // hectometre boards every 200 m round the loop: km 0.0 at main s = 0
  for (let i = 0; i <= 75; i++) cell('hm' + i, 64, 96, (g, w, h) => {
    const km = Math.floor(i / 5), hm = (i % 5) * 2
    g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, w, h); g.lineWidth = 3; g.strokeStyle = '#111'; g.strokeRect(2, 2, w - 4, h - 4)
    text(g, String(km), w / 2, 30, km > 9 ? 36 : 40); text(g, String(hm), w / 2, 70, 40)
  }, 0.75)
  cells.name = cells.name_hirschbach
  if (cy + rowH > H) console.warn('railway: sign atlas overflow', cy + rowH)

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
  // self-lit copy for signs inside the tunnels (escape route signs are illuminated)
  const lit = new THREE.MeshBasicMaterial({ map: tex, color: 0xb8b8b8 })
  return { material, lit, face, triDown, cells }
}
