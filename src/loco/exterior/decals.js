// Lettering and signs: one canvas atlas, quads laid just proud of the skin. No operator names or logos.
import * as THREE from 'three'
import { Geo } from './geo.js'
import { B, frontAt } from './body.js'

const S = 2048
const FONT = `'DIN Alternate','DIN Condensed','Helvetica Neue',Arial,sans-serif`
export const FLEET = '193 827', UIC = '91 80 6193 827-3'

function atlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const c = cv.getContext('2d'), items = {}
  const item = (name, x, y, w, h, draw) => { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(w, h); c.restore(); items[name] = { x, y, w, h } }
  const text = (s, x, y, px, col = '#e9e9e6', align = 'left', weight = 'bold') => { c.font = `${weight} ${px}px ${FONT}`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y) }
  const W = '#e9e9e6'
  item('num', 0, 0, 760, 190, (w, h) => text(FLEET, w / 2, h / 2 + 6, 170, W, 'center'))
  item('uic', 0, 200, 760, 80, (w, h) => text(UIC, w / 2, h / 2 + 2, 62, W, 'center'))
  item('data', 0, 300, 900, 460, (w) => {
    c.strokeStyle = W; c.lineWidth = 3
    text(`Bo'Bo'`, 14, 40, 54); text('87 t', 300, 40, 54); text('6400 kW', 520, 40, 54)
    text('LüP 18,98 m', 14, 112, 46); text('Vmax 160 km/h', 420, 112, 46)
    text('15 kV ~ 16,7 Hz', 14, 180, 46); text('300 kN', 520, 180, 46)
    // brake weight table
    c.strokeRect(14, 222, 860, 118)
    for (const x of [229, 444, 659]) { c.beginPath(); c.moveTo(x, 222); c.lineTo(x, 340); c.stroke() }
    c.beginPath(); c.moveTo(14, 278); c.lineTo(874, 278); c.stroke()
    ;[['R+E', '195 t'], ['R', '145 t'], ['P', '100 t'], ['G', '82 t']].forEach((r, k) => { text(r[0], 14 + 215 * k + 107, 252, 40, W, 'center'); text(r[1], 14 + 215 * k + 107, 311, 40, W, 'center') })
    text('KE-GPR-E mZ (D) [ep]', 14, 378, 40)
    text('REV  27.12.26', 14, 432, 40); text('Unt  6 J', 420, 432, 40)
  })
  item('hv', 920, 0, 300, 380, (w, h) => {
    c.fillStyle = '#f2c200'; c.strokeStyle = '#111'; c.lineWidth = 14; c.lineJoin = 'round'
    c.beginPath(); c.moveTo(w / 2, 16); c.lineTo(w - 16, 262); c.lineTo(16, 262); c.closePath(); c.fill(); c.stroke()
    c.fillStyle = '#111'; c.beginPath()
    c.moveTo(165, 70); c.lineTo(118, 160); c.lineTo(150, 160); c.lineTo(122, 238); c.lineTo(190, 136); c.lineTo(156, 136); c.lineTo(182, 70); c.closePath(); c.fill()
    c.fillStyle = '#f2c200'; c.fillRect(6, 282, w - 12, 92); c.strokeStyle = '#111'; c.lineWidth = 4; c.strokeRect(6, 282, w - 12, 92)
    text('Hochspannung', w / 2, 308, 36, '#111', 'center'); text('Lebensgefahr', w / 2, 350, 36, '#111', 'center')
  })
  item('lift', 1240, 0, 120, 120, (w, h) => {
    c.strokeStyle = W; c.lineWidth = 9; c.lineCap = 'butt'
    c.beginPath(); c.moveTo(20, 28); c.lineTo(100, 28); c.moveTo(60, 28); c.lineTo(60, 96); c.moveTo(34, 70); c.lineTo(60, 98); c.lineTo(86, 70); c.stroke()
  })
  for (const n of [1, 2]) item('cab' + n, 1240 + (n - 1) * 130, 140, 120, 120, (w, h) => { c.strokeStyle = W; c.lineWidth = 5; c.strokeRect(10, 10, w - 20, h - 20); text(String(n), w / 2, h / 2 + 4, 84, W, 'center') })
  item('sand', 1240, 280, 300, 210, (w, h) => {
    c.strokeStyle = '#08090a'; c.lineWidth = 5; c.beginPath(); c.roundRect(8, 8, w - 16, h - 60, 14); c.stroke()
    c.fillStyle = '#9a9da0'; c.beginPath(); c.arc(w - 40, (h - 60) / 2 + 8, 11, 0, 7); c.fill(); c.fillStyle = '#08090a'; c.fillRect(w - 46, (h - 60) / 2 + 6, 12, 4)
    text('Sand', w / 2, h - 26, 40, W, 'center')
  })
  item('plate', 920, 400, 300, 180, (w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b9bbbd'); gr.addColorStop(1, '#8e9093'); c.fillStyle = gr; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 10); c.fill()
    c.strokeStyle = '#5a5c5e'; c.lineWidth = 3; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 6); c.stroke()
    for (const [x, y] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) { c.fillStyle = '#55575a'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill() }
    text('ELEKTROLOKOMOTIVE', w / 2, 46, 24, '#2b2c2e', 'center'); text(`Bo'Bo'  15 kV 16,7 Hz`, w / 2, 82, 22, '#2b2c2e', 'center', 'normal')
    text('6400 kW   160 km/h', w / 2, 112, 22, '#2b2c2e', 'center', 'normal'); text('Bj. 2026   Nr. 23 827', w / 2, 144, 22, '#2b2c2e', 'center', 'normal')
  })
  item('earth', 1500, 0, 100, 120, (w, h) => {
    c.strokeStyle = W; c.lineWidth = 8; c.beginPath(); c.moveTo(50, 12); c.lineTo(50, 60); c.moveTo(14, 60); c.lineTo(86, 60); c.moveTo(28, 80); c.lineTo(72, 80); c.moveTo(40, 100); c.lineTo(60, 100); c.stroke()
  })
  item('flap', 1560, 280, 260, 200, (w, h) => {
    c.strokeStyle = '#08090a'; c.lineWidth = 5; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 12); c.stroke()
    for (const y of [50, h - 50]) { c.fillStyle = '#9a9da0'; c.beginPath(); c.arc(w - 34, y, 10, 0, 7); c.fill(); c.fillStyle = '#08090a'; c.fillRect(w - 40, y - 2, 12, 4) }
  })
  item('hatch', 920, 600, 620, 300, (w, h) => {
    c.strokeStyle = 'rgba(0,0,0,0.9)'; c.lineWidth = 5; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 26); c.stroke()
    c.strokeStyle = 'rgba(120,124,128,0.35)'; c.lineWidth = 2; c.beginPath(); c.roundRect(12, 12, w - 24, h - 24, 23); c.stroke()
    for (const x of [70, w - 70]) { c.fillStyle = '#8f9295'; c.beginPath(); c.arc(x, h - 34, 9, 0, 7); c.fill(); c.fillStyle = '#08090a'; c.fillRect(x - 7, h - 36, 14, 4) }
  })
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  return { tex, items }
}

export function buildDecals() {
  const { tex, items } = atlas()
  const g = new Geo(true)
  const uvOf = it => { const u0 = it.x / S, u1 = (it.x + it.w) / S, v1 = 1 - it.y / S, v0 = 1 - (it.y + it.h) / S; return [u0, u1, v0, v1] }
  /** flat decal: centre c, outward normal n (unit), height h in metres (width from the aspect) */
  const put = (name, c, n, h, off = 0.002) => {
    const it = items[name], w = h * it.w / it.h, [u0, u1, v0, v1] = uvOf(it)
    const up = [0, 1, 0], r = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]]
    const P = (a, b) => [c[0] + r[0] * a * w / 2 + n[0] * off, c[1] + b * h / 2 + n[1] * off, c[2] + r[2] * a * w / 2 + n[2] * off]
    g.quadN(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), n, n, n, n, 0xffffff, 1, 0, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
  }
  /** decal on the bowed front face of cab 1 (caller pushes the end rotation) */
  const putFront = (name, y, h, x0 = 0) => {
    const it = items[name], w = h * it.w / it.h, [u0, u1, v0, v1] = uvOf(it), n = [0, 0, 1], NS = 8
    for (let k = 0; k < NS; k++) {
      const xa = x0 - w / 2 + w * k / NS, xb = x0 - w / 2 + w * (k + 1) / NS, ua = u0 + (u1 - u0) * k / NS, ub = u0 + (u1 - u0) * (k + 1) / NS
      const z = (x, yy) => frontAt(x, yy) + 0.002
      g.quadN([xa, y - h / 2, z(xa, y - h / 2)], [xb, y - h / 2, z(xb, y - h / 2)], [xb, y + h / 2, z(xb, y + h / 2)], [xa, y + h / 2, z(xa, y + h / 2)], n, n, n, n, 0xffffff, 1, 0, [[ua, v0], [ub, v0], [ub, v1], [ua, v1]])
    }
  }
  const W = B.W
  for (const [ei, ry] of [[1, 0], [2, Math.PI]]) {
    g.push(new THREE.Matrix4().makeRotationY(ry))
    putFront('num', 1.875, 0.105); putFront('hatch', 1.625, 0.36)
    for (const s of [1, -1]) {
      const n = [s, 0, 0]
      put('num', [s * W, 1.98, 6.18], n, 0.125); put('uic', [s * W, 1.84, 6.18], n, 0.05)
      put('cab' + ei, [s * W, 1.62, 6.72], n, 0.085)
      put('hv', [s * W, 2.52, 6.45], n, 0.24)
      put('lift', [s * W, 1.27, 6.76], n, 0.10); put('lift', [s * W, 1.27, 3.02], n, 0.10)
      put('sand', [s * W, 1.265, 6.50], n, 0.15); put('sand', [s * W, 1.265, 3.30], n, 0.15)
      put('earth', [s * W, 1.27, 5.3], n, 0.09)
      put('flap', [s * W, 1.27, 4.3], n, 0.17)
    }
    g.pop()
  }
  for (const s of [1, -1]) {
    put('data', [s * W, 1.70, -s * 0.6], [s, 0, 0], 0.34)
    put('plate', [s * W, 1.265, s * 0.9], [s, 0, 0], 0.13)
    put('flap', [s * W, 1.27, -s * 1.9], [s, 0, 0], 0.19)
  }
  return { geo: g, tex }
}
