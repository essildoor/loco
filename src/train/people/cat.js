// The two cats, each one skinned mesh with a painted coat.
// A cat is sculpted in its own frame (origin on what it sits on, under the middle of the body, +Z = the way it faces,
// +Y up) at "medium cat" size and scaled; pose 'sit' (upright, tail round the feet) or 'loaf' (paws tucked under).
// Coat atlas (fractions of the texture): body 0..0.625 square (u round the body: belly 0, right flank 0.25, spine 0.5,
// left flank 0.75; v from the tail to the neck), head 0.625..1 x 0..0.375 (a fisheye of the face, see headProj),
// tail and legs below it, then the iris, plain patches and the name tag.
import * as THREE from 'three'
import { Sculpt, Rig, lin, lerp, clamp, sstep, mixc, noise3, fbm, one, two, paint, tint, rnd, cushionY } from './sculpt.js'
import { figureMaterial, canvas, canvasTexture } from './materials.js'

const DEG = Math.PI / 180
const HR = [0.046, 0.038, 0.042]                       // head radii of the medium cat
const AX = new THREE.Vector3(0, 0.30, 0.954).normalize(), E2 = new THREE.Vector3(0, 0.954, -0.30).normalize()
/** fisheye of the head: unit direction (head frame, before the sculpting) -> [0..1, 0..1] in the head rectangle */
export function headProj(dx, dy, dz) {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
  const c = clamp(dx * AX.x + dy * AX.y + dz * AX.z, -1, 1), th = Math.acos(c), ex = dx, ey = dy * E2.y + dz * E2.z, m = Math.hypot(ex, ey) || 1
  const r = Math.min(1, th / 2.75) * 0.485
  return [0.5 + r * ex / m, 0.5 + r * ey / m]
}
const A = {
  body: (U, V) => [U * 0.625, 1 - (1 - V) * 0.625],
  head: (dx, dy, dz) => { const q = headProj(dx, dy, dz); return [0.625 + q[0] * 0.375, 1 - (1 - q[1]) * 0.375] },
  tail: (U, V) => [0.627 + U * 0.183, 1 - (0.377 + (1 - V) * 0.371)],
  leg: (U, V) => [0.8145 + U * 0.183, 1 - (0.377 + (1 - V) * 0.371)],
  iris: (ix, iy) => [0.6875 + ix * 0.058, 1 - (0.8125 - iy * 0.058)],
  white: [0.78, 1 - 0.78], earIn: [0.84, 1 - 0.78], ground: [0.90, 1 - 0.78], dark: [0.96, 1 - 0.78], collar: [0.78, 1 - 0.84], brass: [0.84, 1 - 0.84], pale: [0.90, 1 - 0.84],
  tag: (fx, fy) => [0.629 + fx * 0.117, 1 - (0.996 - fy * 0.117)],
}

// ---- coats ----------------------------------------------------------------------------------------------------------
function coatCanvas(N, look, name) {
  const [c, g] = canvas(N, N), k = N / 1024
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N)
  const patch = (fx, fy, col) => { g.fillStyle = col; g.fillRect((fx - 0.028) * N, (fy - 0.028) * N, 0.056 * N, 0.056 * N) }
  patch(0.78, 0.78, '#f4f1ea'); patch(0.84, 0.78, look.earIn); patch(0.90, 0.78, look.ground); patch(0.96, 0.78, look.dark); patch(0.78, 0.84, look.collar); patch(0.84, 0.84, '#c9a24a'); patch(0.90, 0.84, look.pale)
  // iris: almost the whole of the eye that shows; an upright pupil
  {
    const cx = 0.6875 * N, cy = 0.8125 * N, R = 0.058 * N
    g.fillStyle = look.iris[3]; g.fillRect(cx - R * 1.08, cy - R * 1.08, R * 2.16, R * 2.16)
    const gr = g.createRadialGradient(cx, cy, R * 0.12, cx, cy, R * 0.97); gr.addColorStop(0, look.iris[0]); gr.addColorStop(0.5, look.iris[1]); gr.addColorStop(0.85, look.iris[2]); gr.addColorStop(1, look.iris[3])
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * 0.97, 0, 7); g.fill()
    for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283, r0 = R * 0.3, r1 = R * (0.7 + 0.2 * ((i * 7) % 5) / 5); g.strokeStyle = i % 2 ? 'rgba(255,255,220,0.12)' : 'rgba(30,30,0,0.12)'; g.lineWidth = Math.max(0.6, 1.2 * k); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke() }
    g.fillStyle = '#050505'; g.beginPath(); g.ellipse(cx, cy, R * look.pupil, R * 0.62, 0, 0, 7); g.fill()
    let sh = g.createLinearGradient(0, cy - R, 0, cy); sh.addColorStop(0, 'rgba(0,0,0,0.5)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.beginPath(); g.arc(cx, cy, R * 0.97, 0, 7); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.ellipse(cx - R * 0.3, cy - R * 0.36, R * 0.13, R * 0.1, -0.5, 0, 7); g.fill()
  }
  // the name tag: a brass disc with the name stamped in
  {
    const x0 = 0.629 * N, y0 = 0.879 * N, S = 0.117 * N, cx = x0 + S / 2, cy = y0 + S / 2
    g.fillStyle = '#c9a24a'; g.fillRect(x0 - 2, y0 - 2, S + 4, S + 4)
    const gr = g.createRadialGradient(cx - S * 0.15, cy - S * 0.2, S * 0.05, cx, cy, S * 0.6); gr.addColorStop(0, '#f0d27c'); gr.addColorStop(1, '#b58a36'); g.fillStyle = gr; g.fillRect(x0, y0, S, S)
    g.strokeStyle = 'rgba(90,60,10,0.6)'; g.lineWidth = S * 0.02; g.beginPath(); g.arc(cx, cy, S * 0.44, 0, 7); g.stroke()
    g.fillStyle = '#4a3208'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(S * 0.24)}px Georgia, serif`; g.fillText(name, cx, cy + S * 0.02)
  }
  return [c, g, k]
}

/** The black cat: solid black. The texture only breaks the coat up a little; the colour is in the vertices. */
function blackCoat(look, name) {
  const N = 512, [c, g] = coatCanvas(N, look, name)
  const img = g.getImageData(0, 0, N, N), d = img.data
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const inBody = x < 0.625 * N && y < 0.625 * N, inHead = x >= 0.625 * N && y < 0.375 * N, inRest = x >= 0.625 * N && y >= 0.375 * N && y < 0.75 * N
    if (!(inBody || inHead || inRest)) continue
    const v = 0.74 + 0.2 * noise3(x * 0.9, y * 0.11, 3) + 0.1 * noise3(x * 0.2, y * 0.05, 9), k = (y * N + x) * 4
    d[k] = 255 * Math.min(1, v * 1.02); d[k + 1] = 255 * Math.min(1, v * 0.99); d[k + 2] = 255 * Math.min(1, v * 0.97)
  }
  g.putImageData(img, 0, 0)
  // nose leather and the line of the mouth, a shade off the coat
  const H = (dx, dy, dz) => { const q = headProj(dx, dy, dz); return [(0.625 + q[0] * 0.375) * N, (1 - q[1]) * 0.375 * N] }
  g.fillStyle = 'rgba(60,52,50,0.9)'; g.beginPath(); let p = H(-0.085, -0.2, 0.97); g.moveTo(p[0], p[1]); p = H(0.085, -0.2, 0.97); g.lineTo(p[0], p[1]); p = H(0, -0.33, 0.95); g.lineTo(p[0], p[1]); g.closePath(); g.fill()
  return canvasTexture(c)
}

/** The tabby cat: classic (blotched) brown tabby: bullseye on each flank, butterfly over the shoulders, three lines down the spine */
function tabbyCoat(look, name) {
  const N = 1024, [c, g] = coatCanvas(N, look, name)
  const G = lin(look.ground), P = lin(look.pale), D = lin(look.dark), W = lin(look.white)
  const toS = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  // a mask of the markings, drawn with wide soft strokes
  const [mc, m] = canvas(N, N)
  m.fillStyle = '#000'; m.fillRect(0, 0, N, N); m.strokeStyle = '#fff'; m.fillStyle = '#fff'; m.lineCap = 'round'; m.lineJoin = 'round'
  // -- body (640 x 640): x = round the body, y = 640 (tail) .. 0 (neck)
  const B = 640
  m.save(); m.beginPath(); m.rect(0, 0, B, B); m.clip(); m.filter = 'blur(2.5px)'
  const path = (pts, w) => { for (const ox of [-B, 0, B]) { m.lineWidth = w; m.beginPath(); pts.forEach((q, i) => i ? m.lineTo(q[0] + ox, q[1]) : m.moveTo(q[0] + ox, q[1])); m.stroke() } }
  const smooth = (pts, w) => { for (const ox of [-B, 0, B]) { m.lineWidth = w; m.beginPath(); m.moveTo(pts[0][0] + ox, pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; m.quadraticCurveTo(a[0] + ox, a[1], (a[0] + b[0]) / 2 + ox, (a[1] + b[1]) / 2) } const e = pts[pts.length - 1]; m.lineTo(e[0] + ox, e[1]); m.stroke() } }
  const ell = (cx, cy, rx, ry, rot, w, a0 = 0, a1 = 6.2832) => { for (const ox of [-B, 0, B]) { m.beginPath(); m.ellipse(cx + ox, cy, rx, ry, rot, a0, a1); if (w) { m.lineWidth = w; m.stroke() } else m.fill() } }
  const V = v => (1 - v) * B
  // three lines down the spine, from the tail to the shoulders
  { const pts = [], l = [], r = []; for (let v = 0; v <= 0.69; v += 0.03) { const y = V(v), wob = 3 * Math.sin(v * 21), off = lerp(29, 40, sstep(0, 0.6, v)); pts.push([320 + wob, y]); l.push([320 - off + wob, y]); r.push([320 + off + wob, y]) } smooth(pts, 16); smooth(l, 19); smooth(r, 19) }
  // the butterfly over the shoulders, and the lines that run on up the neck
  smooth([[320, V(0.69)], [320, V(0.80)], [320, V(1.0)]], 18)
  for (const s of [1, -1]) {
    ell(320 + s * 72, V(0.815), 50, 36, -s * 0.35, 21); ell(320 + s * 72, V(0.815), 13, 10, 0, 0)        // upper wing with its spot
    ell(320 + s * 62, V(0.712), 36, 21, s * 0.3, 17)                                                    // lower wing
    smooth([[320 + s * 30, V(0.9)], [320 + s * 34, V(0.95)], [320 + s * 34, V(1.0)]], 15)
    smooth([[320 + s * 104, V(0.93)], [320 + s * 86, V(0.97)], [320 + s * 76, V(1.0)]], 15)
    // the bullseye on the flank: a blotch, a ring round it, and the broad swirl outside
    const fx = 320 + s * 160, fy = V(0.36)
    ell(fx, fy, 37, 28, 0, 0)
    ell(fx, fy, 84, 64, 0, 27)
    for (const ox of [0]) {
      m.lineWidth = 22; m.beginPath()
      // from the shoulder down, under the ring, up over the hip and back towards the spine lines
      const a = [[fx - s * 70, V(0.635)], [fx + s * 24, V(0.625)], [fx + s * 112, V(0.52)], [fx + s * 138, V(0.36)], [fx + s * 116, V(0.19)], [fx + s * 24, V(0.105)], [fx - s * 76, V(0.115)], [fx - s * 112, V(0.19)]]
      smooth(a, 30)
    }
    // bars on the shoulder and the foreleg side
    smooth([[320 + s * 118, V(0.725)], [320 + s * 160, V(0.70)], [320 + s * 225, V(0.73)], [320 + s * 270, V(0.79)]], 23)
    smooth([[320 + s * 140, V(0.815)], [320 + s * 190, V(0.82)], [320 + s * 245, V(0.86)]], 19)
    // bars over the hip and thigh
    smooth([[320 + s * 70, V(0.03)], [320 + s * 140, V(0.02)], [320 + s * 225, V(0.04)], [320 + s * 285, V(0.09)]], 24)
    // buttons on the belly
    for (let i = 0; i < 6; i++) { ell(320 + s * (288 + (i % 2) * 20), V(0.2 + i * 0.105), 13, 9, 0, 0) }
    // necklaces round the front of the neck and the chest
    smooth([[320 + s * 128, V(0.90)], [320 + s * 200, V(0.885)], [320 + s * 270, V(0.905)], [320 + s * 330, V(0.90)]], 18)
    smooth([[320 + s * 215, V(0.61)], [320 + s * 265, V(0.64)], [320 + s * 330, V(0.63)]], 17)
  }
  m.restore()
  // -- head (384 x 384 at 640, 0)
  const H = (dx, dy, dz) => { const q = headProj(dx, dy, dz); return [640 + q[0] * 384, (1 - q[1]) * 384] }
  const hl = (pts, w) => {
    const out = []
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 10; k++) { const t = k / 10, a = pts[i], b = pts[i + 1]; out.push(H(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))) }
    out.push(H(...pts[pts.length - 1]))
    m.lineWidth = w; m.beginPath(); out.forEach((q, i) => i ? m.lineTo(q[0], q[1]) : m.moveTo(q[0], q[1])); m.stroke()
  }
  m.save(); m.beginPath(); m.rect(640, 0, 384, 384); m.clip(); m.filter = 'blur(1.6px)'
  for (const s of [1, -1]) {
    // the M: a leg above each eye, the V between them, and the lines running back over the skull to the neck
    hl([[s * 0.30, 0.36, 0.88], [s * 0.29, 0.56, 0.78], [s * 0.26, 0.76, 0.6], [s * 0.25, 0.95, 0.15], [s * 0.24, 0.85, -0.45], [s * 0.2, 0.5, -0.85]], 10.5)
    hl([[s * 0.26, 0.76, 0.6], [s * 0.13, 0.62, 0.77], [0, 0.47, 0.88]], 9)
    hl([[s * 0.085, 0.70, 0.7], [s * 0.09, 0.93, 0.3], [s * 0.085, 0.95, -0.25], [s * 0.07, 0.6, -0.8]], 9)
    hl([[s * 0.47, 0.50, 0.72], [s * 0.5, 0.74, 0.44], [s * 0.5, 0.8, 0.1]], 8)
    // from the corner of the eye across the cheek, and a second one below it
    hl([[s * 0.67, 0.16, 0.72], [s * 0.86, 0.06, 0.48], [s * 0.97, -0.08, 0.1], [s * 0.9, -0.25, -0.3]], 10)
    hl([[s * 0.62, -0.12, 0.77], [s * 0.84, -0.3, 0.44], [s * 0.86, -0.5, 0.05], [s * 0.7, -0.62, -0.3]], 9)
    hl([[s * 0.5, -0.68, 0.5], [s * 0.66, -0.7, 0.2]], 5)
    // liner round the eye
    for (let a = 0; a < 6.3; a += 0.3) { const p0 = [s * 0.49 + 0.2 * Math.cos(a), 0.16 + 0.17 * Math.sin(a), 0.86], p1 = [s * 0.49 + 0.2 * Math.cos(a + 0.3), 0.16 + 0.17 * Math.sin(a + 0.3), 0.86]; hl([p0, p1], 5.5) }
    // whisker spots
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const p = H(s * (0.16 + i * 0.075), -0.30 - r * 0.075 - i * 0.012, 0.93); m.beginPath(); m.arc(p[0], p[1], 1.7, 0, 7); m.fill() }
  }
  hl([[0, 0.47, 0.88], [0, 0.72, 0.68], [0, 0.97, 0.2], [0, 0.9, -0.4]], 4)
  m.restore()
  // -- tail rings (192 x 384 at 640, 384) and leg bars (at 832, 384): y down = towards the tip / the paw
  m.save(); m.filter = 'blur(2px)'
  for (let i = 0; i < 9; i++) { const y = 384 + 14 + i * 40 + (i > 6 ? (i - 6) * 6 : 0), w = i > 6 ? 60 : 17; m.fillRect(640, y, 192, w) }
  for (let i = 0; i < 6; i++) { m.lineWidth = 15; m.beginPath(); m.moveTo(826, 384 + 26 + i * 52); m.quadraticCurveTo(928, 384 + 50 + i * 52, 1030, 384 + 26 + i * 52); m.stroke() }
  m.restore()

  // ground colour with ticking, paler underneath; then the markings laid in with hairy edges
  const img = g.getImageData(0, 0, N, N), d = img.data, mk = m.getImageData(0, 0, N, N).data
  // pale parts of the face: muzzle, chin, round the eyes
  const [pc, pg] = canvas(384, 384); pg.fillStyle = '#000'; pg.fillRect(0, 0, 384, 384); pg.filter = 'blur(7px)'; pg.fillStyle = '#fff'
  const HP = (dx, dy, dz) => { const q = headProj(dx, dy, dz); return [q[0] * 384, (1 - q[1]) * 384] }
  const dot = (dx, dy, dz, r, a = 1) => { const p = HP(dx, dy, dz); pg.globalAlpha = a; pg.beginPath(); pg.arc(p[0], p[1], r, 0, 7); pg.fill(); pg.globalAlpha = 1 }
  for (const s of [1, -1]) { dot(s * 0.24, -0.4, 0.89, 21); dot(s * 0.49, 0.16, 0.86, 25, 0.55); dot(s * 0.3, -0.62, 0.72, 16); dot(s * 0.12, -0.2, 0.97, 9, 0.4) }
  dot(0, -0.62, 0.78, 22); dot(0, -0.8, 0.5, 26); dot(0, -0.46, 0.89, 12)
  const pale = pg.getImageData(0, 0, 384, 384).data
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const inBody = x < 640 && y < 640, inHead = x >= 640 && y < 384, inTail = x >= 640 && x < 832 && y >= 384 && y < 768, inLeg = x >= 832 && y >= 384 && y < 768
    if (!(inBody || inHead || inTail || inLeg)) continue
    const k = (y * N + x) * 4
    let pl = 0
    if (inBody) { const u = x / 640, du = Math.min(u, 1 - u), v = 1 - y / 640; pl = sstep(0.17, 0.02, du) * 0.85 * sstep(0.02, 0.2, v) + sstep(0.12, 0.0, du) * sstep(0.8, 1, v) * 0.3 }
    else if (inHead) pl = pale[((y) * 384 + (x - 640)) * 4] / 255 * 0.95
    else if (inLeg) pl = 0.25 + 0.5 * sstep(300, 384, y - 384)
    const tick = noise3(x * 1.1, y * 0.16, 1) * 0.6 + noise3(x * 0.33, y * 0.07, 2) * 0.4, warm = noise3(x * 0.02, y * 0.02, 5)
    let r = lerp(G[0], P[0], pl), gg = lerp(G[1], P[1], pl), b = lerp(G[2], P[2], pl)
    if (pl > 0.8) { const t = (pl - 0.8) * 5 * 0.55; r = lerp(r, W[0], t); gg = lerp(gg, W[1], t); b = lerp(b, W[2], t) }
    const tk = 0.64 + 0.72 * tick; r *= tk * (0.95 + 0.12 * warm); gg *= tk; b *= tk * (1.02 - 0.1 * warm)
    // markings: ragged at the edge as hairs are
    const mm = sstep(0.36, 0.64, mk[k] / 255 + (noise3(x * 0.8, y * 0.14, 7) - 0.5) * 0.34)
    const dk = mm * (0.93 - 0.3 * pl)
    r = lerp(r, D[0] * (0.8 + 0.5 * tick), dk); gg = lerp(gg, D[1] * (0.8 + 0.5 * tick), dk); b = lerp(b, D[2] * (0.8 + 0.5 * tick), dk)
    d[k] = toS(r); d[k + 1] = toS(gg); d[k + 2] = toS(b)
  }
  g.putImageData(img, 0, 0)
  // nose leather: brick red with a dark rim; the mouth
  {
    const q = (dx, dy, dz) => H(dx, dy, dz)
    g.lineJoin = 'round'; g.fillStyle = '#b06250'; g.strokeStyle = '#2a1a14'; g.lineWidth = 2.4
    g.beginPath(); let p = q(-0.095, -0.2, 0.97); g.moveTo(p[0], p[1]); p = q(0.095, -0.2, 0.97); g.lineTo(p[0], p[1]); p = q(0, -0.34, 0.94); g.lineTo(p[0], p[1]); g.closePath(); g.fill(); g.stroke()
    g.lineWidth = 2; g.beginPath(); p = q(0, -0.34, 0.94); g.moveTo(p[0], p[1]); p = q(0, -0.46, 0.89); g.lineTo(p[0], p[1])
    for (const s of [1, -1]) { p = q(0, -0.46, 0.89); g.moveTo(p[0], p[1]); const a = q(s * 0.12, -0.54, 0.84), b = q(s * 0.24, -0.5, 0.83); g.quadraticCurveTo(a[0], a[1], b[0], b[1]) }
    g.stroke()
  }
  const t = canvasTexture(c); return t
}

// ---- sculpting ------------------------------------------------------------------------------------------------------
const press = (P, y0, soft = 0.012) => { const a = y0 + soft; if (P.y < a) P.y = a - soft * (1 - Math.exp(-(a - P.y) / soft)) }

const POSE = {
  sit: {
    body: [{ p: [0, 0.060, -0.084], rx: 0.074, ry: 0.062 }, { p: [0, 0.094, -0.056], rx: 0.09, ry: 0.082 }, { p: [0, 0.140, -0.022], rx: 0.083, ry: 0.08 }, { p: [0, 0.186, 0.012], rx: 0.071, ry: 0.073 },
      { p: [0, 0.224, 0.036], rx: 0.059, ry: 0.061 }, { p: [0, 0.254, 0.052], rx: 0.049, ry: 0.05 }, { p: [0, 0.278, 0.062], rx: 0.042, ry: 0.042 }],
    head: [0, 0.298, 0.08], headPitch: 6, neckV: 0.8,
    tail: [[0, 0.03, -0.13], [-0.06, 0.024, -0.137], [-0.113, 0.022, -0.085], [-0.126, 0.022, 0.0], [-0.108, 0.022, 0.072], [-0.062, 0.022, 0.118], [-0.008, 0.022, 0.134]],
    bumps: [],
  },
  loaf: {
    body: [{ p: [0, 0.070, -0.165], rx: 0.07, ry: 0.058 }, { p: [0, 0.084, -0.11], rx: 0.1, ry: 0.084 }, { p: [0, 0.090, -0.02], rx: 0.104, ry: 0.09 }, { p: [0, 0.092, 0.07], rx: 0.096, ry: 0.09 },
      { p: [0, 0.096, 0.125], rx: 0.08, ry: 0.078 }, { p: [0, 0.118, 0.158], rx: 0.058, ry: 0.058 }, { p: [0, 0.142, 0.178], rx: 0.046, ry: 0.046 }],
    head: [0, 0.166, 0.2], headPitch: 4, neckV: 0.8,
    tail: [[0, 0.035, -0.2], [0.07, 0.028, -0.208], [0.127, 0.025, -0.15], [0.142, 0.024, -0.06], [0.136, 0.024, 0.03], [0.116, 0.024, 0.1], [0.09, 0.024, 0.15]],
    bumps: [[0.045, 0.165, 0.075, 0.045, 0.012], [-0.045, 0.165, 0.075, 0.045, 0.012], [0.072, 0.13, -0.1, 0.055, 0.012], [-0.072, 0.13, -0.1, 0.055, 0.012]],
  },
}

export function buildCat(spec) {
  const S = new Sculpt(), R = new Rig(), pose = POSE[spec.pose], k = spec.scale, tabby = spec.coat === 'tabby'
  const base = tabby ? [1, 1, 1] : lin(spec.look.fur), wh = A.white
  const fur = { c: base, rough: spec.rough, bump: 0.8, sel: 2, warm: 0, rim: spec.rim }
  const hc = pose.head, hp = (x, y, z) => { const c = Math.cos(pose.headPitch * DEG), s = Math.sin(pose.headPitch * DEG); return [hc[0] + x, hc[1] + y * c - z * s, hc[2] + y * s + z * c] }
  // ---- bones
  const bd = pose.body, nb = bd.length
  R.add('root', null, bd[1].p); R.add('breath', 'root', bd[2].p); R.add('chest', 'root', bd[nb - 3].p); R.add('neck', 'chest', bd[nb - 2].p); R.add('head', 'neck', hp(0, -0.012, -0.018))
  const eyeC = sg => hp(sg * 0.0205, 0.0055, 0.0232)
  for (const [n, sg] of [['L', 1], ['R', -1]]) { R.add('ear' + n, 'head', hp(sg * 0.027, 0.03, -0.004)); R.add('eye' + n, 'head', eyeC(sg)); R.add('lid' + n, 'head', eyeC(sg)) }
  const tl = pose.tail; R.add('tail1', 'root', tl[0]); R.add('tail2', 'tail1', tl[2]); R.add('tail3', 'tail2', tl[4]); R.add('tail4', 'tail3', tl[5])
  const B = R.ix

  // ---- body
  S.set({ ...fur, u: A.ground[0], v: A.ground[1] })
  const loaf = spec.pose === 'loaf'
  S.tube(bd, { side: [1, 0, 0], nu: spec.lod ? 16 : 36, nv: spec.lod ? 12 : 28, nc: 5, capLen: 0.8, fn: (P, v, ang, info) => {
    const U = ((ang / (2 * Math.PI) - 0.25) % 1 + 1) % 1, a = A.body(U, info.cap < 0 ? 0.0 : info.cap > 0 ? 1 : v); P.u = a[0]; P.v = a[1]
    P.s = U * 14; P.t = v * 5
    for (const b of pose.bumps) { const g = Math.exp(-(((P.x - b[0]) ** 2 + (P.y - b[1]) ** 2 + (P.z - b[2]) ** 2) / (b[3] * b[3]))); P.y += b[4] * g; P.x += Math.sign(b[0]) * b[4] * 0.5 * g }
    if (loaf) { const low = sstep(0.07, 0.0, P.y); P.x *= 1 + 0.1 * low }       // the loaf spreads where it lies
    press(P, 0.004)
    const nk = sstep(pose.neckV - 0.16, pose.neckV + 0.1, v), ch = sstep(0.42, 0.66, v)
    P.b0 = B.root; P.w0 = 1 - ch; P.b1 = B.chest; P.w1 = ch * (1 - nk * 0.75); P.b2 = B.neck; P.w2 = ch * nk * 0.75
    const br = Math.exp(-(((v - 0.36) / 0.22) ** 2)) * 0.55 * (info.cap ? 0 : 1); P.b3 = B.breath; P.w3 = br; const r = 1 - br; P.w0 *= r; P.w1 *= r; P.w2 *= r
    if (!tabby) tint(P, lin(spec.look.furLight), 0.25 * fbm(U * 9, v * 6, 1.3, 2))
  } })
  const rows = S.lastRows.filter(r => !r.cap)
  const bodyUV = (P) => {
    let best = 0, bd2 = 1e9
    for (let i = 0; i < rows.length; i++) { const r = rows[i], t = (P.x - r.c[0]) * r.T.x + (P.y - r.c[1]) * r.T.y + (P.z - r.c[2]) * r.T.z; if (Math.abs(t) < bd2) { bd2 = Math.abs(t); best = i } }
    const r = rows[best], lx = (P.x - r.c[0]) * r.X.x + (P.y - r.c[1]) * r.X.y + (P.z - r.c[2]) * r.X.z, ly = (P.x - r.c[0]) * r.Y.x + (P.y - r.c[1]) * r.Y.y + (P.z - r.c[2]) * r.Y.z
    const U = ((Math.atan2(ly, lx) / (2 * Math.PI) - 0.25) % 1 + 1) % 1, a = A.body(U, r.v); P.u = a[0]; P.v = a[1]; P.s = U * 14; P.t = r.v * 5
  }

  // ---- legs, paws
  const legUV = (P, v, ang) => { const a = A.leg(ang / (2 * Math.PI), v); P.u = a[0]; P.v = a[1]; P.s = ang / (2 * Math.PI) * 5; P.t = v * 3 }
  const pawUV = P => { const a = A.leg(0.5, 0.02); P.u = a[0]; P.v = a[1] }
  if (spec.pose === 'sit') {
    S.set({ ...fur, bone: B.chest })
    for (const sg of [1, -1]) {
      S.tube([{ p: [sg * 0.032, 0.2, 0.048], rx: 0.027 }, { p: [sg * 0.033, 0.13, 0.066], rx: 0.0225 }, { p: [sg * 0.034, 0.05, 0.08], rx: 0.018 }, { p: [sg * 0.034, 0.016, 0.083], rx: 0.0175 }], { side: [1, 0, 0], nu: spec.lod ? 8 : 12, nv: spec.lod ? 5 : 10, nc: 3, fn: (P, v, ang) => { legUV(P, 1 - v, ang); press(P, 0.002, 0.006) } })
      S.ball([sg * 0.034, 0.014, 0.096], [0.021, 0.0145, 0.027], { nu: spec.lod ? 8 : 12, nv: spec.lod ? 5 : 8, fn: (P, dx, dy, dz) => { pawUV(P); P.y += 0.0025 * Math.cos(dx * 7) * sstep(0.2, 0.9, dz); press(P, 0.002, 0.006) } })
      // haunch and hind foot
      S.set({ ...fur, bone: B.root })
      S.ball([sg * 0.066, 0.074, -0.034], [0.046, 0.072, 0.078], { nu: spec.lod ? 10 : 18, nv: spec.lod ? 6 : 12, fn: (P) => { press(P, 0.003); bodyUV(P) } })
      S.tube([{ p: [sg * 0.078, 0.02, -0.04], rx: 0.02, ry: 0.016 }, { p: [sg * 0.074, 0.016, 0.03], rx: 0.0165, ry: 0.014 }, { p: [sg * 0.07, 0.015, 0.078], rx: 0.017, ry: 0.014 }], { side: [1, 0, 0], nu: spec.lod ? 8 : 10, nv: spec.lod ? 4 : 6, nc: 3, fn: (P, v, ang) => { legUV(P, 1 - v * 0.6, ang); press(P, 0.002, 0.006) } })
      S.ball([sg * 0.069, 0.0135, 0.09], [0.019, 0.0135, 0.025], { nu: spec.lod ? 8 : 12, nv: spec.lod ? 5 : 8, fn: (P, dx, dy, dz) => { pawUV(P); P.y += 0.002 * Math.cos(dx * 7) * sstep(0.2, 0.9, dz); press(P, 0.002, 0.006) } })
      S.set({ ...fur, bone: B.chest })
    }
  } else {
    S.set({ ...fur, bone: B.root })
    for (const sg of [1, -1]) S.ball([sg * 0.042, 0.017, 0.152], [0.026, 0.017, 0.032], { nu: 12, nv: 8, fn: (P, dx, dy, dz) => { pawUV(P); P.y += 0.0025 * Math.cos(dx * 7) * sstep(0.2, 0.9, dz); press(P, 0.003, 0.006) } })
  }

  // ---- tail
  S.set({ ...fur })
  {
    const n = tl.length, vb = [0, 2 / (n - 1), 4 / (n - 1), 5 / (n - 1)]
    S.tube(tl.map((p, i) => ({ p, rx: lerp(0.021, 0.0135, i / (n - 1)) * (spec.tailK || 1) })), { side: [0, 1, 0], nu: spec.lod ? 8 : 12, nv: spec.lod ? 14 : 30, nc: 4, capLen: 1.1, fn: (P, v, ang) => {
      const a = A.tail(ang / (2 * Math.PI), 1 - v); P.u = a[0]; P.v = a[1]; P.s = ang / (2 * Math.PI) * 5; P.t = v * 8
      const t2 = sstep(vb[1] - 0.12, vb[1] + 0.12, v), t3 = sstep(vb[2] - 0.1, vb[2] + 0.1, v), t4 = sstep(vb[3] - 0.07, vb[3] + 0.07, v)
      P.b0 = B.tail1; P.w0 = 1 - t2; P.b1 = B.tail2; P.w1 = t2 * (1 - t3); P.b2 = B.tail3; P.w2 = t3 * (1 - t4); P.b3 = B.tail4; P.w3 = t4
      press(P, 0.003, 0.006)
    } })
  }

  // ---- head (medium-cat units about its centre, pitched a little down)
  const HM = new THREE.Matrix4().makeTranslation(hc[0], hc[1], hc[2]).multiply(new THREE.Matrix4().makeRotationX(pose.headPitch * DEG))
  const jowl = spec.jowl
  S.with(HM, () => {
    S.set({ ...fur, bone: B.head })
    S.ball([0, 0, 0], HR, { nu: spec.lod ? 22 : 44, nv: spec.lod ? 14 : 30, fn: (P, dx, dy, dz) => {
      const a = A.head(dx, dy, dz); P.u = a[0]; P.v = a[1]; P.s = dx * 5; P.t = dy * 5
      const G = (ax, rx, ay, ry) => Math.exp(-((ax / rx) ** 2) - (ay / ry) ** 2), fr = sstep(0.25, 0.75, dz)
      if (dy > 0) P.y *= 0.95
      for (const s of [1, -1]) {
        P.x += s * jowl * G(dx - s * 0.86, 0.34, dy + 0.3, 0.36) * sstep(-0.5, 0.2, dz)
        P.z += 0.0065 * G(dx - s * 0.26, 0.2, dy + 0.37, 0.17) * fr; P.x += s * 0.0025 * G(dx - s * 0.3, 0.2, dy + 0.37, 0.17) * fr
        P.z -= 0.0042 * G(dx - s * 0.47, 0.2, dy - 0.15, 0.17) * fr
        P.y += 0.0025 * G(dx - s * 0.42, 0.25, dy - 0.42, 0.14) * fr
      }
      P.z += (0.0135 * G(dx, 0.45, dy + 0.3, 0.3) + 0.004 * G(dx, 0.15, dy - 0.05, 0.3) + 0.0035 * G(dx, 0.25, dy + 0.63, 0.13)) * fr
      P.z -= 0.0026 * G(dx, 0.05, dy + 0.44, 0.1) * fr
      P.y -= 0.003 * G(dx, 0.3, dy + 0.8, 0.3)
      // the neck takes the back of the skull along
      const nk = sstep(0.1, -0.7, dz) * sstep(0.5, -0.5, dy) * 0.5; if (nk > 0.01) { P.b1 = B.neck; P.w1 = nk; P.w0 = 1 - nk }
      if (!tabby) { const nose = G(dx, 0.1, dy + 0.26, 0.09) * fr; P.rough = lerp(P.rough, 0.35, nose); P.bump *= 1 - nose }
    } })
    // ears: thin cupped shells, darker outside, pale inside
    for (const sg of [1, -1]) {
      S.set({ ...fur, bone: sg > 0 ? B.earL : B.earR, rim: spec.rim * 0.6 })
      const e0 = [sg * 0.027, 0.026, -0.004], tip = [sg * 0.04, 0.074, -0.012]
      S.grid(spec.lod ? 6 : 10, spec.lod ? 4 : 8, (u, v, P) => {
        // u across the ear (back edge .. front edge), v from the base to the tip, both faces in one sheet folded at the edges
        const w = lerp(0.021, 0.0012, v ** 1.25), t = u * 2 - 1, cup = (1 - t * t) * lerp(0.009, 0.001, v)
        const ax = [sg * 0.82, -0.12, 0.56]   // the ear's width runs from the back-inside to the front-outside
        P.x = lerp(e0[0], tip[0], v) + ax[0] * t * w - sg * 0.25 * cup; P.y = lerp(e0[1], tip[1], v) + ax[1] * t * w - 0.003 * (1 - v) * t * t; P.z = lerp(e0[2], tip[2], v) + ax[2] * t * w - 0.9 * cup
        const a = A.ground; P.u = a[0]; P.v = a[1]; if (tabby) { tint(P, [0.25, 0.2, 0.16], 0.55 + 0.3 * v) }
      }, { orient: [sg * 0.2, 0.05, 0.5], inward: true })
      S.set({ c: [1, 1, 1], rough: 0.7, bump: 0.3, sel: 2, warm: 0.6, rim: 0.2, bone: sg > 0 ? B.earL : B.earR })
      S.grid(spec.lod ? 6 : 10, spec.lod ? 4 : 8, (u, v, P) => {
        const w = lerp(0.0185, 0.0006, v ** 1.2), t = u * 2 - 1, cup = (1 - t * t) * lerp(0.0095, 0.001, v)
        const ax = [sg * 0.82, -0.12, 0.56]
        P.x = lerp(e0[0], tip[0], v * 0.95) + ax[0] * t * w - sg * 0.25 * cup - sg * 0.0006; P.y = lerp(e0[1], tip[1], v * 0.95) + ax[1] * t * w + 0.001; P.z = lerp(e0[2], tip[2], v * 0.95) + ax[2] * t * w - 0.9 * cup + 0.0012
        const a = A.earIn; P.u = a[0]; P.v = a[1]; const sh = 0.55 + 0.45 * Math.abs(t); P.r = P.g = P.b = lerp(0.45, 1, sh * (0.4 + 0.6 * v))
      }, { orient: [sg * 0.2, 0.05, 0.5], inward: false })
    }
    // eyes and lids
    for (const sg of [1, -1]) {
      const ec = [sg * 0.0205, 0.0055, 0.0232], r = 0.0118, eb = sg > 0 ? B.eyeL : B.eyeR, lb = sg > 0 ? B.lidL : B.lidR
      S.set({ c: [1, 1, 1], rough: 0.06, bump: 0, warm: 0, rim: 0, bone: eb })
      S.with(new THREE.Matrix4().makeTranslation(ec[0], ec[1], ec[2]).multiply(new THREE.Matrix4().makeRotationY(sg * 13 * DEG)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), () => {
        S.ball([0, 0, 0], [r, r, r], { nu: spec.lod ? 8 : 14, nv: spec.lod ? 4 : 7, v1: 0.55, fn: (P, dx, dy, dz) => { let ix = dx, iy = -dz; if (dy < 0.05) { const l = Math.hypot(ix, iy) || 1; ix /= l; iy /= l } const q = A.iris(ix, iy); P.u = q[0]; P.v = q[1] } })
      })
      const rl = r * 1.11, azc = 62 * DEG, up0 = spec.lidUp * DEG, low0 = spec.lidLow * DEG
      const edge = (az, up) => { const kk = Math.max(0, 1 - (az / azc) ** 2) ** 0.6, tilt = 9 * DEG * (sg * az / azc); return up ? up0 * kk + tilt : -low0 * kk + tilt }
      for (const up of [true, false]) {
        S.set({ ...fur, c: tabby ? [1, 1, 1] : base, bump: 0.3, rim: 0.1, bone: up ? lb : B.head, u: A.ground[0], v: A.ground[1] })
        S.grid(spec.lod ? 6 : 12, spec.lod ? 3 : 6, (u, v, P, i, j) => {
          const az = lerp(-82, 82, u) * DEG + sg * 13 * DEG, e0 = edge(az - sg * 13 * DEG, up), el = up ? lerp(e0, 150 * DEG, v ** 1.5) : lerp(e0, -130 * DEG, v ** 1.5), rr = rl * (up ? 1.03 : 1)
          P.x = ec[0] + rr * Math.cos(el) * Math.sin(az); P.y = ec[1] + rr * Math.sin(el); P.z = ec[2] + rr * Math.cos(el) * Math.cos(az)
          if (j <= 1) tint(P, [0.012, 0.01, 0.009], j === 0 ? 0.95 : 0.5)
          else if (tabby) tint(P, [0.75, 0.68, 0.55], 0.4)
        }, { orient: ec })
      }
    }
    // whiskers: fine white strips from the pads, and a few over the eyes
    S.set({ c: spec.whisker || [1, 1, 1], rough: 0.5, bump: 0, warm: 0, rim: 0.3, bone: B.head, u: wh[0], v: wh[1] })
    const rr = rnd(spec.seed || 3)
    const strip = (p0, dir, len, droop) => {
      const d = new THREE.Vector3(...dir).normalize(), up = new THREE.Vector3(0, 1, 0), wv = new THREE.Vector3().crossVectors(d, up).normalize()
      S.grid(4, 1, (u, v, P) => {
        const w = lerp(0.00042, 0.00012, u) * (v - 0.5) * 2, l = u * len
        P.x = p0[0] + d.x * l + wv.x * w; P.y = p0[1] + d.y * l - droop * u * u + w * 0.6; P.z = p0[2] + d.z * l + wv.z * w - 0.012 * u * u
      }, { orient: [0, -1, 0] })
    }
    for (const sg of [1, -1]) {
      for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < 4; i++) strip([sg * (0.011 + i * 0.0034), -0.0125 - r2 * 0.003 - i * 0.0004, 0.046 - i * 0.0022], [sg * 1, 0.16 - r2 * 0.2 + (rr() - 0.5) * 0.12, 0.22 - i * 0.1], 0.058 + 0.018 * rr() + i * 0.003, 0.004 + 0.008 * rr())
      for (let i = 0; i < 3; i++) strip([sg * (0.014 + i * 0.004), 0.021, 0.034 - i * 0.002], [sg * (0.3 + i * 0.15), 1, 0.45], 0.03 + 0.008 * rr(), -0.002)
    }
  })

  // ---- collar and name tag
  {
    const r0 = rows[Math.round((rows.length - 1) * (pose.neckV + 0.045))], nr = Math.max(r0.rx, r0.ry) * 1.0 + 0.0035, st = []
    for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; st.push({ p: [r0.c[0] + (r0.X.x * Math.cos(a) + r0.Y.x * Math.sin(a)) * nr, r0.c[1] + (r0.X.y * Math.cos(a) + r0.Y.y * Math.sin(a)) * nr, r0.c[2] + (r0.X.z * Math.cos(a) + r0.Y.z * Math.sin(a)) * nr], rx: 0.0052, ry: 0.0022 }) }
    S.set({ c: [1, 1, 1], rough: 0.7, bump: 0.5, sel: 1, warm: 0, rim: 0.2, bone: B.neck, u: A.collar[0], v: A.collar[1] })
    S.tube(st, { side: arrOf(r0.T), nu: 6, nv: 40, cap0: 'open', cap1: 'open', orient: r0.c })
    // the tag hangs at the front (the belly side of the ring), facing forward
    const f = [r0.c[0] + r0.Y.x * (nr + 0.002), r0.c[1] + r0.Y.y * (nr + 0.002) - 0.012, r0.c[2] + r0.Y.z * (nr + 0.002) + 0.003]
    S.set({ c: [1, 1, 1], rough: 0.28, bump: 0, warm: 0, rim: 0, bone: B.neck })
    spec.tag0 = S.count
    S.ball(f, [0.0105, 0.0105, 0.0016], { nu: 16, nv: 8, fn: (P, dx, dy, dz) => { const a = dz > 0 ? A.tag(0.5 + dx * 0.5, 0.5 + dy * 0.5) : A.brass; P.u = a[0]; P.v = a[1] } })
    S.set({ c: [1, 1, 1], rough: 0.3, u: A.brass[0], v: A.brass[1] })
    S.tube([{ p: [f[0], f[1] + 0.0095, f[2]], rx: 0.0011 }, { p: [f[0], f[1] + 0.0135, f[2] - 0.001], rx: 0.0011 }], { side: [1, 0, 0], nu: 5, nv: 1, nc: 1 })
    spec.tagAt = f; spec.tag1 = S.count
  }
  spec.extras?.(S, { B, R, A })

  const geo = S.geometry(), mesh = new THREE.SkinnedMesh(geo, spec.material)
  const body = new THREE.Group(); body.add(R.bones[0]); body.add(mesh)
  body.scale.setScalar(k)
  const group = new THREE.Group(); group.name = spec.name; group.add(body)
  group.updateMatrixWorld(true); mesh.bind(R.skeleton())
  mesh.castShadow = true; mesh.receiveShadow = true
  // a cat turned over for a window on the other side (group.scale.x = -1) would wear its name in mirror writing
  let flipped = false
  const mirrorTag = on => {
    if (on === flipped) return
    flipped = on; const uv = geo.attributes.uv
    for (let i = spec.tag0; i < spec.tag1; i++) { const u = uv.getX(i); if (uv.getY(i) < 0.125 && u > 0.628 && u < 0.747) uv.setX(i, 1.375 - u) }
    uv.needsUpdate = true
  }
  return { group, body, mesh, rig: R, spec, pose, triangles: S.triangles, hp, mirrorTag }
}
const arrOf = v => [v.x, v.y, v.z]

export function makeTabby(lod = false) {
  const look = { ground: '#8d7253', pale: '#cbb28c', white: '#efe6d2', dark: '#17110c', earIn: '#d8b9ac', collar: '#1f8f8a', iris: ['#c9b55a', '#a9ad55', '#7f9648', '#3f4f26'], pupil: 0.2 }
  const spec = { name: 'catTabby', pose: 'sit', coat: 'tabby', scale: 0.92, look, lod, rough: 0.62, rim: 0.45, jowl: 0.003, lidUp: 40, lidLow: 30, seed: 5, tailK: 0.95 }
  spec.material = figureMaterial('figure', { map: tabbyCoat(look, 'CAT'), side: THREE.DoubleSide })
  return buildCat(spec)
}
export function makeBlack(lod = false, extras) {
  const look = { fur: '#17161a', furLight: '#2a2624', ground: '#ffffff', pale: '#ffffff', dark: '#ffffff', earIn: '#55403f', collar: '#b3261e', iris: ['#d6cf48', '#bcc23a', '#8f9c2a', '#4d5a18'], pupil: 0.17 }
  const spec = { name: 'catBlack', pose: 'loaf', coat: 'black', scale: 1.1, look, lod, rough: 0.4, rim: 0.3, jowl: 0.008, lidUp: 38, lidLow: 28, seed: 9, tailK: 1.1, extras, whisker: [0.05, 0.05, 0.055] }
  spec.material = figureMaterial('figure', { map: blackCoat(look, 'CAT'), side: THREE.DoubleSide })
  return buildCat(spec)
}

/** a folded travel blanket on the seat cushion (SEAT-ANCHOR frame): what the black cat lies on, so that he shows */
export function blanket(S, bone) {
  const c0 = lin('#d9cdb4'), c1 = lin('#b3a488'), c2 = lin('#8f5a45')
  S.set({ c: c0, rough: 0.95, bump: 0.9, sel: 0, warm: 0, rim: 0.7, bone, u: A.white[0], v: A.white[1] })
  S.grid(30, 34, (u, v, P) => {
    const x = lerp(-0.192, 0.192, u), z = lerp(0.015, 0.50, v)
    const over = Math.max(0, z - 0.43), edge = Math.min(u, 1 - u, v) * 12
    P.x = x * (1 + 0.02 * Math.sin(z * 31)); P.z = z - over * 0.45
    P.y = cushionY(z) + 0.006 + 0.005 * fbm(x * 11 + 3, z * 11, 0.7, 2) + 0.0035 * Math.sin(x * 38 + z * 9) * sstep(0.1, 0.3, z) - over * 0.5 - 0.004 * Math.max(0, 1 - edge)
    // broad stripes and a thin rust line, woven in
    const sx = ((x + 0.2) / 0.096) % 1, st = sstep(0.0, 0.06, sx) * sstep(0.42, 0.36, sx), ln = sstep(0.68, 0.7, sx) * sstep(0.76, 0.74, sx)
    tint(P, c1, st * 0.8); tint(P, c2, ln * 0.85)
    P.s = x / 0.07; P.t = z / 0.07
  }, { orient: [0, -1, 0.25] })
}
