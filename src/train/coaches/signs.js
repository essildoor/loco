// Interior signs (one small atlas, drawn into the interior meshes through the 'signs' material) and the passenger
// information screens (one canvas with a tile per coach, redrawn from the sim state about once a second).
// Layout of the screen after Railjet_display.jpg (out/coaches/ref/in): blue ground, operator and train number, the
// coach number, the route, date and time, a white band with the speed, then the next stop.
import * as THREE from 'three'
import { BRAND } from './kit.js'

const FONT = `"Helvetica Neue", Helvetica, Arial, sans-serif`
const S = 1024

export function makeSignAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const c = cv.getContext('2d'), items = {}
  const item = (name, x, y, w, h, draw) => { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(w, h); c.restore(); items[name] = { x, y, w, h } }
  const text = (s, x, y, px, col = '#fff', align = 'left', style = 'bold') => { c.font = `${style} ${px}px ${FONT}`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y) }
  const fill = (col, w, h, r = 0) => { c.fillStyle = col; c.beginPath(); c.roundRect(0, 0, w, h, r); c.fill() }
  // digits for the seat numbers (white, tinted by the vertex colour)
  for (let d = 0; d < 10; d++) item('d' + d, d * 44, 0, 40, 60, () => text(String(d), 20, 50, 56, '#fff', 'center', '600'))
  item('win', 440, 0, 60, 60, () => { c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(10, 8, 40, 44); c.beginPath(); c.moveTo(30, 8); c.lineTo(30, 52); c.stroke() })
  item('aisle', 504, 0, 60, 60, () => { c.fillStyle = '#fff'; c.fillRect(10, 8, 9, 44); c.fillRect(41, 8, 9, 44) })
  item('white', 1000, 1000, 20, 20, (w, h) => fill('#fff', w, h))
  // emergency brake
  item('notbremse', 0, 70, 300, 150, (w, h) => {
    fill('#c4161c', w, h, 10); c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(8, 8, w - 16, h - 16)
    text('Notbremse', w / 2, 62, 44, '#fff', 'center'); text('Emergency brake', w / 2, 98, 24, '#fff', 'center', '500'); text('Missbrauch strafbar', w / 2, 128, 18, '#fff', 'center', '400')
  })
  item('wc', 310, 70, 150, 150, (w, h) => { fill('#1b3f94', w, h, 14); text('WC', w / 2, 100, 78, '#fff', 'center') })
  item('exit', 470, 70, 240, 110, (w, h) => {
    fill('#0c8a45', w, h, 8); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(24, 55); c.lineTo(70, 22); c.lineTo(70, 42); c.lineTo(112, 42); c.lineTo(112, 68); c.lineTo(70, 68); c.lineTo(70, 88); c.closePath(); c.fill()
    text('Ausgang', 126, 52, 26, '#fff'); text('Exit', 126, 84, 26, '#fff', 'left', '500')
  })
  item('nosmoke', 720, 70, 150, 150, (w, h) => {
    fill('#fff', w, h, 75); c.strokeStyle = '#c4161c'; c.lineWidth = 14; c.beginPath(); c.arc(75, 75, 62, 0, 7); c.stroke()
    c.fillStyle = '#222'; c.fillRect(34, 66, 70, 14); c.fillRect(108, 66, 8, 14); c.beginPath(); c.moveTo(31, 119); c.lineTo(119, 31); c.stroke()
  })
  item('obb', 0, 230, 420, 90, () => { text(BRAND.initials, 6, 70, 68, '#c4161c', 'left', '900'); text(BRAND.word, 180, 70, 60, '#8d9296', 'left', 'italic 700') })
  item('one', 430, 230, 90, 90, (w, h) => { fill('#5d6166', w, h, 8); text('1', w / 2, 72, 76, '#fff', 'center') })
  item('two', 530, 230, 90, 90, (w, h) => { fill('#5d6166', w, h, 8); text('2', w / 2, 72, 76, '#fff', 'center') })
  item('wheel', 630, 230, 90, 90, (w, h) => {
    fill('#1b3f94', w, h, 8); c.strokeStyle = '#fff'; c.lineWidth = 7; c.beginPath(); c.arc(40, 58, 19, 0.4, 5.2); c.stroke()
    c.beginPath(); c.arc(44, 18, 7, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.moveTo(44, 28); c.lineTo(46, 50); c.lineTo(66, 50); c.lineTo(74, 72); c.stroke()
  })
  item('bike', 730, 230, 90, 90, (w, h) => {
    fill('#1b3f94', w, h, 8); c.strokeStyle = '#fff'; c.lineWidth = 6
    for (const x of [26, 64]) { c.beginPath(); c.arc(x, 58, 15, 0, 7); c.stroke() }
    c.beginPath(); c.moveTo(26, 58); c.lineTo(40, 34); c.lineTo(58, 34); c.lineTo(64, 58); c.moveTo(40, 34); c.lineTo(46, 58); c.lineTo(58, 34); c.stroke()
  })
  item('flush', 830, 230, 120, 90, (w, h) => { fill('#1b3f94', w, h, 8); text('Spülen', w / 2, 44, 28, '#fff', 'center'); text('Flush', w / 2, 74, 24, '#fff', 'center', '400') })
  item('frei', 0, 330, 150, 60, (w, h) => { fill('#0c8a45', w, h, 6); text('frei', w / 2, 44, 40, '#fff', 'center') })
  item('besetzt', 160, 330, 190, 60, (w, h) => { fill('#c4161c', w, h, 6); text('besetzt', w / 2, 44, 40, '#fff', 'center') })
  item('bistro', 360, 330, 300, 90, () => text('bistro', 6, 70, 76, '#c4161c', 'left', 'italic 900'))
  item('quiet', 670, 330, 280, 60, (w, h) => { fill('#5d6166', w, h, 6); text('Türe schließt automatisch', w / 2, 40, 20, '#fff', 'center', '500') })
  // the price board of the bistro
  item('prices', 0, 430, 420, 300, (w, h) => {
    fill('#1d1f22', w, h, 6); text('Speisen & Getränke', 20, 44, 30, '#fff')
    const rows = [['Kaffee, Tee', '3,40'], ['Heiße Schokolade', '3,90'], ['Mineralwasser 0,5 l', '2,90'], ['Apfelsaft gespritzt', '3,60'], ['Wiener Frühstück', '6,90'], ['Gulaschsuppe', '5,90'], ['Schnitzelsemmel', '5,40'], ['Apfelstrudel', '4,20']]
    rows.forEach((r, k) => { text(r[0], 20, 86 + k * 27, 21, '#e8e8e4', 'left', '400'); text(r[1], w - 20, 86 + k * 27, 21, '#e8c96a', 'right', '600') })
  })
  // the photograph on the toilet walls: a mountain side with forest
  item('mural', 430, 430, 512, 512, (w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h * 0.6); sky.addColorStop(0, '#3b6fb8'); sky.addColorStop(1, '#a9c6e2'); c.fillStyle = sky; c.fillRect(0, 0, w, h)
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const ridge = (y0, amp, col, n) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let k = 0; k <= n; k++) c.lineTo(k / n * w, y0 - rnd() * amp - Math.sin(k / n * 5) * amp * 0.4); c.lineTo(w, h); c.fill() }
    ridge(190, 120, '#6f7f9c', 14); ridge(250, 90, '#55687c', 18); ridge(330, 60, '#3d5a3c', 30)
    const g2 = c.createLinearGradient(0, 330, 0, h); g2.addColorStop(0, '#3f6a34'); g2.addColorStop(1, '#6f9a3c'); c.fillStyle = g2; c.fillRect(0, 350, w, h - 350)
    for (let k = 0; k < 150; k++) { const x = rnd() * w, y = 300 + rnd() * 200, s = 12 + (y - 300) * 0.16; c.fillStyle = ['#1f4a26', '#2a5a2b', '#356b2f', '#27522a'][k % 4]; c.beginPath(); c.moveTo(x, y - s * 2.6); c.lineTo(x - s * 0.7, y); c.lineTo(x + s * 0.7, y); c.fill() }
  })
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true
  const uv = name => { const it = items[name]; return [it.x / S, (it.x + it.w) / S, 1 - (it.y + it.h) / S, 1 - it.y / S] }
  return { tex, items, uv }
}

/** the screens: one tile per coach. -> { tex, uv(i) -> [u0, u1, v0, v1], update(state, lit) } */
export function makeInfoScreens(specs, route) {
  const TW = 320, TH = 240, n = specs.length
  const cv = document.createElement('canvas'); cv.width = TW * n; cv.height = TH
  const c = cv.getContext('2d')
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter
  const text = (s, x, y, px, col = '#fff', align = 'left', style = 'bold') => { c.font = `${style} ${px}px ${FONT}`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y) }
  let lastKey = ''
  const two = v => (v < 10 ? '0' : '') + v
  function update(state) {
    const now = new Date(), kmh = Math.round(state?.speedKmh || 0), st = state?.station
    const dist = st ? Math.max(0, st.distance) : -1
    const dTxt = dist < 0 ? '' : dist >= 1000 ? (dist / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(dist / 10) * 10 + ' m'
    const key = `${kmh}|${st?.name}|${dTxt}|${st?.atPlatform}|${now.getMinutes()}`
    if (key === lastKey) return
    lastKey = key
    const clock = `${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()} ${two(now.getHours())}:${two(now.getMinutes())}`
    for (let i = 0; i < n; i++) {
      c.save(); c.translate(i * TW, 0)
      c.fillStyle = '#16308f'; c.fillRect(0, 0, TW, TH)
      text(BRAND.initials, 8, 26, 24, '#fff', 'left', '900'); text(BRAND.word, 9, 42, 15, '#fff', 'left', 'italic 700')
      text(route.train.replace(/\D/g, ''), 66, 38, 34, '#fff', 'left', 'italic 800')
      c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(196, 12, 46, 20); c.fillStyle = '#fff'; c.fillRect(203, 34, 8, 6); c.fillRect(227, 34, 8, 6)
      text(String(specs[i].order), TW - 8, 40, 40, '#fff', 'right', '800')
      text(`${route.from} - ${route.to}`, 8, 67, 17, '#fff', 'left', '500'); text(clock, TW - 8, 67, 11, '#fff', 'right', '400')
      c.fillStyle = '#fff'; c.fillRect(0, 78, TW, 46)
      if (st?.atPlatform && kmh < 2) text(st.name, TW / 2, 112, 30, '#16308f', 'center', '800')
      else text(`${kmh} km/h`, TW / 2, 114, 36, '#16308f', 'center', '800')
      c.fillStyle = '#fff'; c.fillRect(70, 132, 2, 100)
      text('Next', 10, 150, 13, '#fff', 'left', '500'); text('stop', 10, 166, 13, '#fff', 'left', '500')
      if (st) { text(st.name, 84, 160, 22, '#fff', 'left', '700'); text(st.atPlatform ? 'Bahnsteig' : 'in ' + dTxt, 84, 186, 17, '#f2d24a', 'left', '600') }
      else text('-', 84, 160, 22)
      text('Nächster Halt / Next station', 84, 222, 11, '#c9d2ee', 'left', '400')
      c.restore()
    }
    tex.needsUpdate = true
  }
  update(null)
  return { tex, uv: i => [i / n, (i + 1) / n, 0, 1], update }
}
