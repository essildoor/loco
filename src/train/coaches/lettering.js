// Lettering of the coaches: one canvas atlas (word marks as plain text, numbers, pictograms, the LED destination
// displays), the decal quads laid on the skin, and the geometry of the lamp mesh (door-release rings, tail lamps,
// lit displays). Positions after d_bmpz_stvalentin, f_poertschach, h_ampz_zurich, l_westbf (out/coaches/ref).
import * as THREE from 'three'
import { Geo, D, TYPES, BRAND, xAt } from './kit.js'
import { TAIL } from './ends.js'

const S = 2048
const FONT = `"Helvetica Neue", Helvetica, Arial, sans-serif`, RJ = `"Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif`
const W = '#ecece8', RED = '#c8170f'

/** 11 digits -> "73 81 22-90 524-3" with the UIC self-check digit */
export function uicNumber(d) {
  let sum = 0
  for (let k = 0; k < 11; k++) { const v = +d[k] * (k % 2 ? 1 : 2); sum += v > 9 ? v - 9 : v }
  return `${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, 6)}-${d.slice(6, 8)} ${d.slice(8, 11)}-${(10 - sum % 10) % 10}`
}

// the operator's squared slanted lettering as strokes: [advance, ...polylines]; x in units of `wide` x-heights, y in x-heights
const DOT = [[0.1, 1.2], [0.1, 1.4]]
const GLYPH = {
  r: [0.66, [[0.1, 0], [0.1, 0.9], [0.52, 0.9]]],
  a: [0.90, [[0.08, 0.9], [0.65, 0.9], [0.65, 0]], [[0.65, 0.5], [0.1, 0.5], [0.1, 0.1], [0.65, 0.1]]],
  i: [0.30, [[0.1, 0], [0.1, 1]], DOT], l: [0.30, [[0.1, 0], [0.1, 1.4]]], j: [0.30, [[0.1, 1], [0.1, -0.3], [-0.14, -0.3]], DOT],
  e: [0.90, [[0.67, 0.1], [0.1, 0.1], [0.1, 0.9], [0.65, 0.9], [0.65, 0.5], [0.1, 0.5]]],
  t: [0.62, [[0.1, 1.4], [0.1, 0.1], [0.46, 0.1]], [[0.1, 0.9], [0.48, 0.9]]],
  c: [0.82, [[0.6, 0.9], [0.1, 0.9], [0.1, 0.1], [0.6, 0.1]]],
  o: [0.90, [[0.1, 0.5], [0.1, 0.9], [0.65, 0.9], [0.65, 0.1], [0.1, 0.1], [0.1, 0.5]]],
  n: [0.90, [[0.1, 0], [0.1, 0.9], [0.65, 0.9], [0.65, 0]]],
  m: [1.32, [[0.1, 0], [0.1, 0.9], [1.07, 0.9], [1.07, 0]], [[0.585, 0.9], [0.585, 0]]],
  y: [0.90, [[0.1, 1], [0.1, 0.1], [0.65, 0.1]], [[0.65, 1], [0.65, -0.3], [0.16, -0.3]]],
  f: [0.60, [[0.1, 0], [0.1, 1.3], [0.5, 1.3]], [[0.1, 0.9], [0.46, 0.9]]],
  s: [0.86, [[0.62, 0.9], [0.1, 0.9], [0.1, 0.5], [0.62, 0.5], [0.62, 0.1], [0.08, 0.1]]],
  b: [0.90, [[0.1, 1.4], [0.1, 0.1], [0.65, 0.1], [0.65, 0.9], [0.1, 0.9]]],
}
/** a word in that lettering; X = x-height in px, wide = how far the letters are stretched. -> { cv, base (y of the baseline) } */
function wordMask(X, word = BRAND.word, wide = 2, col = W) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), sk = 0.2
  let adv = 0; for (const ch of word) adv += GLYPH[ch][0]
  cv.width = Math.ceil((adv * wide + 0.9) * X); cv.height = Math.ceil(2.1 * X)
  const base = 1.55 * X
  c.setTransform(wide * X, 0, sk * X, -X, 0.3 * X, base)
  c.lineWidth = 0.2; c.lineJoin = 'round'; c.lineCap = 'butt'; c.strokeStyle = col
  let x = 0
  for (const ch of word) {
    const [a, ...paths] = GLYPH[ch]
    for (const p of paths) { c.beginPath(); p.forEach((q, k) => k ? c.lineTo(x + q[0], q[1]) : c.moveTo(x + q[0], q[1])); c.stroke() }
    x += a
  }
  return { cv, base }
}

/** specs: [{ type, order, serial }] of the rake; route: { train, from, to } */
export function makeAtlas(specs, route) {
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const c = cv.getContext('2d'), items = {}
  const item = (name, x, y, w, h, draw) => { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(w, h); c.restore(); items[name] = { x, y, w, h } }
  const text = (s, x, y, px, col = W, align = 'left', style = 'bold', font = FONT) => { c.font = `${style} ${px}px ${font}`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y) }
  // the word mark, drawn as strokes (upright stems twice as heavy as the bars, slanted): outline on the side wall,
  // filled beside the operator's initials
  item('logo', 0, 0, 1400, 430, () => {
    const X = 148, m = wordMask(X), x = 22, y = 300 - m.base, o = 5
    for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; c.drawImage(m.cv, x + Math.cos(a) * o, y + Math.sin(a) * o) }
    c.globalCompositeOperation = 'destination-out'; c.drawImage(m.cv, x, y); c.drawImage(m.cv, x, y); c.globalCompositeOperation = 'source-over'
  })
  item('obb', 0, 440, 560, 110, () => {
    text(BRAND.initials, 6, 88, 80, RED, 'left', '900'); const x = 6 + c.measureText(BRAND.initials).width + 14, m = wordMask(41)
    c.drawImage(m.cv, x, 88 - m.base)
  })
  // class words: the same lettering, less stretched; the item is the word's own box (105 px = 2.1 x-heights)
  let wx = 0
  for (const w of ['economy', 'first', 'bistro']) { const m = wordMask(50, w, 1.5, RED); item(w, wx, 560, m.cv.width, m.cv.height, () => c.drawImage(m.cv, 0, 0)); wx += m.cv.width + 12 }
  specs.forEach((sp, k) => item('uic' + k, 0, 690 + k * 62, 1000, 58, () => text(`A-${BRAND.initials} ${uicNumber(sp.serial)}   ${TYPES[sp.type].code}`, 4, 44, 44, W, 'left', '500')))
  item('tech', 0, 1010, 2000, 100, (w, h) => {
    c.strokeStyle = W; c.lineWidth = 3
    const box = (x, s, col = '#e8c500') => { c.strokeStyle = col; c.strokeRect(x, 26, 52, 52); text(s, x + 26, 64, 30, col, 'center'); c.strokeStyle = W }
    box(10, 'D'); box(74, 'ep'); box(138, 'Mg')
    text('R+Mg', 220, 62, 34); text('119 t', 322, 62, 34, RED); text('R', 440, 44, 30); text('87 t', 474, 44, 30, RED); text('P', 440, 84, 30); text('59 t', 474, 84, 30)
    text('52 t', 590, 62, 34)
    text('\u2190 26,40 m \u2192', 700, 44, 32); text('\u2192 19,00 m \u2190', 700, 86, 32)
    c.strokeRect(920, 24, 300, 54); text('REV  Sm  27.12.26', 932, 62, 28, W, 'left', '500')
    c.strokeRect(1250, 24, 120, 54)
    text('230 km/h', 1400, 62, 34); text('Lhz 1 (Klima)', 1580, 60, 24, W, 'left', '500')
    c.strokeRect(1770, 22, 170, 58); text('R 150 m', 1855, 62, 34, W, 'center')
  })
  item('hv', 1450, 0, 150, 135, (w, h) => {
    c.fillStyle = '#f2c200'; c.strokeStyle = '#111'; c.lineWidth = 9; c.lineJoin = 'round'
    c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w - 10, h - 10); c.lineTo(10, h - 10); c.closePath(); c.fill(); c.stroke()
    c.fillStyle = '#111'; c.beginPath(); c.moveTo(82, 40); c.lineTo(58, 84); c.lineTo(74, 84); c.lineTo(60, 118); c.lineTo(96, 72); c.lineTo(78, 72); c.lineTo(92, 40); c.closePath(); c.fill()
  })
  const sign = (name, x, y, draw) => item(name, x, y, 130, 130, (w, h) => { c.strokeStyle = W; c.lineWidth = 6; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); c.roundRect(6, 6, w - 12, h - 12, 14); c.stroke(); draw(w, h) })
  sign('bike', 1610, 0, () => {
    c.lineWidth = 5; for (const x of [40, 92]) { c.beginPath(); c.arc(x, 84, 20, 0, 7); c.stroke() }
    c.beginPath(); c.moveTo(40, 84); c.lineTo(58, 52); c.lineTo(84, 52); c.lineTo(92, 84); c.moveTo(58, 52); c.lineTo(68, 84); c.lineTo(84, 52); c.moveTo(52, 44); c.lineTo(64, 44); c.moveTo(80, 42); c.lineTo(92, 40); c.stroke()
  })
  sign('wheel', 1750, 0, () => {
    c.lineWidth = 6; c.beginPath(); c.arc(62, 86, 22, 0.4, 5.2); c.stroke()
    c.beginPath(); c.moveTo(58, 44); c.lineTo(60, 76); c.lineTo(88, 76); c.lineTo(98, 100); c.moveTo(60, 58); c.lineTo(82, 58); c.stroke()
    c.fillStyle = W; c.beginPath(); c.arc(56, 32, 9, 0, 7); c.fill()
  })
  item('lift', 1890, 0, 60, 60, () => { c.strokeStyle = W; c.lineWidth = 5; c.beginPath(); c.moveTo(8, 12); c.lineTo(52, 12); c.moveTo(14, 22); c.lineTo(46, 22); c.lineTo(30, 50); c.closePath(); c.stroke() })
  // LED destination displays: train, coach order number, the two ends of the run
  const AMB = '#ffb21c'
  specs.forEach((sp, k) => item('disp' + k, k * 400, 1130, 380, 360, (w, h) => {
    text(route.train, 8, 84, 50, AMB, 'left', '700')
    c.strokeStyle = AMB; c.lineWidth = 7; c.lineJoin = 'round'; c.beginPath(); c.roundRect(222, 40, 66, 40, 8); c.stroke()
    c.fillStyle = AMB; c.fillRect(232, 84, 12, 8); c.fillRect(266, 84, 12, 8)
    text(String(sp.order), w - 8, 90, 74, AMB, 'right', '800')
    c.fillRect(8, 116, w - 16, 7)
    c.save(); const fit = s => Math.min(1, (w - 20) / c.measureText(s).width)
    c.font = `700 70px ${FONT}`; c.fillStyle = AMB; c.textAlign = 'left'
    for (const [s, y] of [[route.from, 208], [route.to, 320]]) { const f = fit(s); c.save(); c.translate(10, y); c.scale(f, 1); c.fillText(s, 0, 0); c.restore() }
    c.font = `600 34px ${FONT}`; c.fillText('\u2013', 10, 258)
    c.restore()
    // dot matrix
    c.globalCompositeOperation = 'destination-out'; c.lineWidth = 1.6; c.strokeStyle = '#000'; c.beginPath()
    for (let x = 0; x <= w; x += 5.5) { c.moveTo(x, 0); c.lineTo(x, h) } for (let y = 0; y <= h; y += 5.5) { c.moveTo(0, y); c.lineTo(w, y) }
    c.stroke(); c.globalCompositeOperation = 'source-over'
  }))
  item('white', 2024, 2024, 20, 20, (w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h) })
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  return { tex, items }
}
const uvOf = it => [it.x / S, (it.x + it.w) / S, 1 - (it.y + it.h) / S, 1 - it.y / S]

/** decals of one coach, in the body frame. spec: { type, index, picto? } */
export function buildDecals(atlas, spec) {
  const g = new Geo(true), T = TYPES[spec.type]
  /** on side sx: centre (z, y), height h; the width follows the item. Reads left to right from outside. */
  const put = (name, sx, zc, yc, h, off = 0.0022) => {
    const it = atlas.items[name], w = h * it.w / it.h, [u0, u1, v0, v1] = uvOf(it), n = [sx, 0, 0]
    const y0 = yc - h / 2, y1 = yc + h / 2, ys = [y0, ...[1.0, 1.15, 1.30, 1.95].filter(y => y > y0 + 1e-3 && y < y1 - 1e-3), y1]
    const P = (u, y) => [sx * (xAt(y) + off), y, zc - sx * u]
    for (let k = 0; k < ys.length - 1; k++) {
      const a = ys[k], b = ys[k + 1], va = v0 + (v1 - v0) * (a - y0) / h, vb = v0 + (v1 - v0) * (b - y0) / h
      g.quadN(P(-w / 2, a), P(w / 2, a), P(w / 2, b), P(-w / 2, b), n, n, n, n, 0xffffff, 1, 0, [[u0, va], [u1, va], [u1, vb], [u0, vb]])
    }
    return w
  }
  // class word: x-height 0.13 m, baseline 1.51 m; it starts (or ends) under the outer edge of the end window
  const wordH = 0.273, wordY = 1.575, wordW = wordH * atlas.items[T.word].w / atlas.items[T.word].h
  const zEnd = { 1: T.wz, [-1]: T.wz - (T.n - 1) * D.WIN.pitch - D.WIN.w }
  for (const sx of [1, -1]) {
    put('obb', sx, (D.DISP.z0 + D.DISP.z1) / 2 - sx * 0.1, 3.03, 0.17)
    put('logo', sx, 4.5, 1.459, 1.156)
    put('uic' + spec.index, sx, 4.5 - sx * 0.95, 0.945, 0.082)
    put('tech', sx, 4.5 - sx * 2.75, 0.945, 0.10)
    for (const ez of [1, -1]) {
      put(T.word, sx, zEnd[ez] - ez * (wordW / 2 - 0.055), wordY, wordH)
      put('hv', sx, ez * 12.755, 1.10, 0.10)
      for (const z of [9.08, 7.95]) put('lift', sx, ez * z, 0.915, 0.035)
    }
    if (spec.type === 'AR') put('bistro', sx, -6.2, wordY, wordH)
    if (spec.picto) { put(spec.picto, sx, -10.4, 1.50, 0.20); put('wheel', sx, -10.97, 1.50, 0.20) }
  }
  return g
}

/**
 * lamp mesh of one coach (body frame). Channels: 0 / 1 door-release ring on the coach's +X / -X side, 2 / 3 tail
 * lamps at the east / west end of the rake, 4 destination display, 5 / 6 lit door windows of the +X / -X side.
 * spec: { index, flip, tail: { p: chan | null, m: chan | null } } (tail by body end).
 */
export function buildLamps(atlas, spec) {
  const pos = [], uv = [], col = [], chan = [], idx = []
  const wu = uvOf(atlas.items.white), wc = [(wu[0] + wu[1]) / 2, (wu[2] + wu[3]) / 2]
  const quad = (p, c, ch, uvs) => {
    const k = pos.length / 3
    for (let i = 0; i < 4; i++) { pos.push(...p[i]); col.push(...c); chan.push(ch); uv.push(...(uvs ? uvs[i] : wc)) }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  const side = sx => (spec.flip ? -sx : sx) > 0 ? 0 : 1
  for (const sx of [1, -1]) {
    for (const ez of [1, -1]) {
      // light ring round the door button
      const x = sx * (xAt(1.39) + 0.0148), zc = ez * 12.755, N = 14
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2, b = (k + 1) / N * Math.PI * 2, P = (r, t) => [x, 1.39 + Math.sin(t) * r, zc - sx * Math.cos(t) * r]
        quad([P(0.029, a), P(0.042, a), P(0.042, b), P(0.029, b)], [0.04, 1.0, 0.16], side(sx))
      }
      // inside: the ring of the door button on the pillar, the door-closing warning lamp over the door
      const xi = sx * (xAt(2.35) - 0.118), zi = ez * 12.715
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2, b = (k + 1) / N * Math.PI * 2, Q = (r, t) => [xi, 2.35 + Math.sin(t) * r, zi + Math.cos(t) * r]
        quad([Q(0.02, a), Q(0.032, a), Q(0.032, b), Q(0.02, b)], [0.04, 1.0, 0.16], side(sx))
      }
      const xw = sx * 1.262, zw = ez * (D.DOOR.z0 + D.DOOR.z1) / 2
      quad([[xw, 3.035, zw - 0.09], [xw, 3.035, zw + 0.09], [xw, 3.075, zw + 0.09], [xw, 3.075, zw - 0.09]], [1.0, 0.16, 0.02], 5 + side(sx))
    }
    // destination display
    const it = atlas.items['disp' + spec.index], [u0, u1, v0, v1] = uvOf(it), h = 0.33, w = h * it.w / it.h, zc = (D.DISP.z0 + D.DISP.z1) / 2, yc = (D.DISP.y0 + D.DISP.y1) / 2
    const P = (u, y) => [sx * (xAt(y) + 0.002), y, zc - sx * u]
    quad([P(-w / 2, yc - h / 2), P(w / 2, yc - h / 2), P(w / 2, yc + h / 2), P(-w / 2, yc + h / 2)], [1, 1, 1], 4, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
  }
  for (const [ez, ch] of [[1, spec.tail?.p], [-1, spec.tail?.m]]) if (ch != null) for (const s of [1, -1]) {
    const N = 16, z = ez * (TAIL.z + 0.002)
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2, b = (k + 1) / N * Math.PI * 2, P = (r, t) => [s * TAIL.x + ez * Math.cos(t) * r, TAIL.y + Math.sin(t) * r, z]
      quad([P(0, a), P(TAIL.r, a), P(TAIL.r, b), P(0, b)], [1.0, 0.02, 0.01], ch)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('chan', new THREE.Float32BufferAttribute(chan, 1))
  g.setIndex(idx); g.computeBoundingSphere()
  return g
}
