// The two people: their measures, faces, hair and clothes (specs for human.js), in the SEAT-ANCHOR frame.
// T = the table as seen from the seat anchor: { edge: z of the near edge, top: y of the top }.
import * as THREE from 'three'
import { lin, lerp, clamp, sstep, curve, noise3, fbm, rnd, tint, paint } from './sculpt.js'
import { figureMaterial, personAtlas, ATLAS } from './materials.js'
import { buildHuman } from './human.js'

const DEG = Math.PI / 180

// ---- mum: 1.68 m, leaning on the table on both forearms ----------------------------------------------------------------
function mumHair(S, prof, spec, B, hairShell) {
  const xp = 0.017, K = -0.036
  for (const layer of [1, 0]) for (const sg of [1, -1]) {
    hairShell(S, prof, spec, {
      nu: spec.lod ? 14 : layer ? 26 : 44, nv: spec.lod ? 10 : layer ? 18 : 30, U0: sg > 0 ? 0 : 1, U1: 0.5, bone: B.head, seed: layer * 3 + 1, shade: layer ? 0.8 : 1, lift: layer ? -0.0045 : 0,
      strand: u => {
        const st = { phr: 100 * DEG, tuck: 0.013, amp: layer ? 0.003 : 0.0035, tipIn: 0 }
        if (u < 0.42) {
          const pu = u / 0.42, g = lerp(11, 6, pu) * DEG
          st.ox = xp; st.oz = lerp(0.073, K, pu); st.dx = sg * Math.cos(g); st.dz = -Math.sin(g)
          st.yEnd = lerp(-0.12, -0.166, sstep(0, 0.75, pu)); st.th = lerp(0.0115, 0.013, sstep(0, 0.4, pu)) * (0.12 + 0.88 * sstep(0, 0.07, u)); st.back = 0.03 * (1 - pu)
        } else {
          const pu = (u - 0.42) / 0.58, b = lerp(6, 90, pu) * DEG
          st.ox = xp * (1 - pu); st.oz = K; st.dx = sg * Math.cos(b); st.dz = -Math.sin(b)
          st.yEnd = lerp(-0.166, -0.19, sstep(0.3, 1, pu)); st.th = 0.0125
        }
        st.yEnd += 0.008 * (noise3(u * 9 + layer * 7, sg * 3.3, 0.5) - 0.5) * (u > 0.97 ? 0 : 1) + (layer ? 0.006 : 0)
        return st
      },
    })
  }
}
function mumExtras(S, { sp, B, neckB }) {
  // a light scarf: one soft loop lying on the shoulders and the top of the chest
  const c = lin('#a9b8c2'), c2 = lin('#93a5b1'), st = []
  for (let k = 0; k <= 24; k++) {
    const a = k / 24 * Math.PI * 2 + Math.PI, dip = 0.5 + 0.5 * Math.cos(a)        // lowest at the front (a = 0)
    st.push({ p: [neckB[0] + Math.sin(a) * 0.082, neckB[1] + 0.006 - 0.05 * dip ** 1.5, neckB[2] - 0.022 + Math.cos(a) * 0.078 + 0.03 * dip], rx: 0.026 + 0.008 * dip, ry: 0.015 + 0.004 * dip })
  }
  S.set({ c, rough: 0.92, bump: 0.5, sel: 1, warm: 0, rim: 0.5, bone: B.chest, u: ATLAS.white[0], v: ATLAS.white[1] })
  S.tube(st, { side: [0, 1, 0], nu: 12, nv: 48, cap0: 'open', cap1: 'open', radial: (v, ang) => 1 + 0.16 * Math.sin(ang * 3 + v * 31) * (0.4 + 0.6 * fbm(v * 9, ang, 2.2, 2)) + 0.12 * Math.sin(v * 75 + ang * 2), fn: (P, v, ang) => { tint(P, c2, 0.5 + 0.5 * Math.sin(ang * 3 + v * 31)); P.s = v * 9; P.t = ang / 6.283 * 2 } })
}
export function makeMum(T = { edge: 0.775, top: 0.271 }, lod = false) {
  // she sits forward on the seat and leans on the table: the pelvis 0.475 m from its edge
  const pz = Math.max(0.13, T.edge - 0.475), dz = pz - 0.155, wz = T.edge - 0.58
  const spec = {
    name: 'mum', lod, headScale: 0.955, seatY: -0.008, cushionZ: 0.42,
    c: { skin: lin('#e7c0a4'), hair: lin('#edcf92'), hairRoot: lin('#b8985e'), lash: lin('#6b4f38') },
    lashLen: 0.0022, lashTint: 0.55,
    browCss: 'rgba(146,112,74,A)', lipCss: 'rgba(232,142,144,0.82)', mouthCss: 'rgba(158,84,86,0.7)',
    iris: ['#a4c6de', '#75a3c9', '#5283b0', '#284a6e'], irisR: 0.6,
    profile: [
      [0.00, 0.118, 0.000, -0.012, -0.012], [0.05, 0.114, 0.028, 0.022, -0.050], [0.12, 0.101, 0.050, 0.052, -0.080], [0.20, 0.078, 0.065, 0.074, -0.097],
      [0.30, 0.046, 0.0725, 0.085, -0.103], [0.38, 0.018, 0.074, 0.088, -0.102], [0.44, 0.000, 0.0730, 0.0865, -0.098], [0.53, -0.024, 0.0705, 0.0885, -0.088],
      [0.62, -0.0465, 0.0655, 0.090, -0.072], [0.71, -0.067, 0.0585, 0.088, -0.056], [0.80, -0.0855, 0.0475, 0.084, -0.036], [0.88, -0.0975, 0.033, 0.075, -0.015],
      [0.95, -0.103, 0.012, 0.050, 0.008], [1.00, -0.104, 0.000, 0.030, 0.030],
    ],
    face: { eyeX: 0.0318, eyeY: 0, eyeR: 0.0148, socket: 0.008, proud: 0.0036, lidUp: 27, lidLow: 16, tilt: 4, noseY: -0.036, noseOut: 0.013, noseW: 0.0096, ala: 0.0036, cheekX: 0.041, cheekY: -0.031, cheek: 0.005,
      mouthY: -0.0655, mouthW: 0.047, lipUp: 0.0068, lipLow: 0.0092, lipOut: 0.0034, chinY: -0.091, chinOut: 0.0045, browX0: 0.0115, browX1: 0.048, browY: 0.0205, browArch: 0.003, blush: 0.2 },
    ear: { y: -0.012, z: -0.014, h: 0.029, d: 0.016, flare: 20 },
    hairline: a => lerp(lerp(0.064, 0.03, sstep(15 * DEG, 50 * DEG, a)), -0.07, sstep(70 * DEG, 125 * DEG, a)),
    hairdo: mumHair, hairTiles: 10, extras: mumExtras,
    // body
    pelvis: [0, 0.095, 0.155 + dz], lean: 22, round: -0.012, neckD: 0.515, shoulderD: 0.447, shoulderX: 0.155, headOff: [0, 0.148, 0.03], neckR: 0.046,
    torso: [[-0.075, 0.150, 0.105, 2.6], [0, 0.186, 0.128, 2.6], [0.09, 0.172, 0.118, 2.5], [0.18, 0.152, 0.108, 2.4], [0.26, 0.153, 0.108, 2.4], [0.335, 0.160, 0.116, 2.4], [0.40, 0.162, 0.106, 2.5], [0.455, 0.158, 0.092, 2.6], [0.49, 0.118, 0.078, 2.3], [0.515, 0.075, 0.066, 2.0]],
    bust: { x: 0.074, d: 0.335, r: 0.058, out: 0.022 }, hemD: 0.03,
    top: { c: lin('#ecdfc6'), rough: 0.95, bump: 0.75, sel: 0, rim: 0.6, tile: 0.085 },
    bottom: { c: lin('#3f4d66'), rough: 0.85, bump: 0.5, sel: 1, rim: 0.25, tile: 0.03 },
    upperArm: 0.29, foreArm: 0.245, armR: [0.05, 0.047, 0.044, 0.041, 0.032], handScale: 1,
    arm: {
      R: { wrist: [-0.13, T.top + 0.043, 0.64 + wz], pole: [-0.7, -1, -0.4], fingers: [0.22, -0.03, 0.97], back: [-1, 0.05, 0.2], pose: 'grip' },
      L: { wrist: [0.115, T.top + 0.03, 0.625 + wz], pole: [0.7, -1, -0.4], fingers: [-0.36, -0.1, 0.93], back: [0, 1, 0.08], pose: 'open' },
    },
    legR: [0.09, 0.08, 0.06, 0.054, 0.043], cuffDrop: 0.03, cuffFolds: 0.4,
    leg: {
      L: { hip: [0.085, 0.085, 0.165 + dz], knee: [0.105, 0.065, 0.585 + dz], ankle: [0.10, -0.362, 0.635 + dz], toe: [0.12, 0, 1] },
      R: { hip: [-0.085, 0.085, 0.165 + dz], knee: [-0.105, 0.065, 0.585 + dz], ankle: [-0.115, -0.362, 0.545 + dz], toe: [-0.16, 0, 1] },
    },
    shoe: { len: 0.25, c: lin('#8c5d3c'), rough: 0.55, sock: lin('#3b3f46'), sole: 0.045, soleC: lin('#2a2420'), shaft: 0.075, shaftR: 1.12 },
  }
  spec.material = figureMaterial('figure', { map: personAtlas(spec), side: THREE.DoubleSide })
  return buildHuman(spec)
}

// ---- the boy: 7 years, 1.25 m, sitting up with his hands on his knees, feet clear of the floor --------------------------
const yEndBoy = curve([[0, 0.037], [30, 0.036], [52, 0.016], [72, 0.004], [92, 0.022], [118, -0.03], [150, -0.066], [180, -0.07]])
function boyHair(S, prof, spec, B, hairShell) {
  const o = []
  for (const layer of [1, 0]) hairShell(S, prof, spec, {
    nu: spec.lod ? 24 : layer ? 44 : 72, nv: spec.lod ? 8 : layer ? 12 : 20, bone: B.head, seed: 11 + layer * 5, shade: layer ? 0.82 : 1, lift: layer ? -0.004 : 0, closeU: true,
    strand: u => {
      const az = (u - 0.5) * Math.PI * 2, deg = Math.abs(az) / DEG
      const tooth = 0.012 * (noise3(u * 21 + layer * 9, 1.7, 0.3) - 0.5) + 0.009 * (noise3(u * 90 + layer * 3, 2.7, 0.3) - 0.5) + 0.006 * Math.sin(az * 2 + 0.8)
      return { ox: 0, oz: -0.03, dx: Math.sin(az), dz: Math.cos(az), yEnd: yEndBoy(deg, o)[0] + tooth - 0.004 * Math.sin(az) * sstep(60, 0, deg) + (layer ? 0.009 : 0),
        th: 0.0115 + 0.006 * (fbm(u * 11, layer, 4.4, 2) - 0.5), phr: 165 * DEG, tuck: 0, amp: 0.0052, tipIn: 0.93 }
    },
  })
}
function boyExtras(S, { sp, B, neckB, spec, hp, prof }) {
  const c = lin(HOODIE), wh = ATLAS.white
  // a dab of ice cream on the tip of his nose (bone `dab`: grown from nothing once he has licked a few times)
  {
    const f = spec.face, tip = hp(0.003, f.noseY + 0.004, prof.frontZ(0, f.noseY) + f.noseOut)
    S.set({ c: lin('#f7eed8'), rough: 0.35, bump: 0, sel: 3, warm: 0, rim: 0.1, bone: B.dab, u: wh[0], v: wh[1] })
    S.ball([tip[0], tip[1], tip[2] - 0.0012], [0.0045, 0.0036, 0.003], { nu: 8, nv: 6 })
  }
  S.set({ c, rough: 0.95, bump: 0.6, sel: 3, warm: 0, rim: 0.5, bone: B.chest, u: wh[0], v: wh[1] })
  // the hood lying behind the neck, and its edge coming round to the front
  S.ball([neckB[0], neckB[1] - 0.012, neckB[2] - 0.068], [0.092, 0.05, 0.05], { nu: 20, nv: 12, fn: (P, dx, dy, dz) => {
    const k = 1 + 0.12 * Math.sin(dx * 9 + dy * 4) * (0.5 + 0.5 * dz * dz) + 0.1 * (fbm(dx * 3, dy * 3, dz * 3, 2) - 0.5)
    P.x = neckB[0] + (P.x - neckB[0]) * k; P.z = neckB[2] - 0.068 + (P.z - neckB[2] + 0.068) * k; P.y -= 0.02 * dx * dx
    P.s = dx * 3; P.t = dy * 3
  } })
  const st = []
  for (let k = 0; k <= 20; k++) { const a = k / 20 * Math.PI * 2 + Math.PI, dip = 0.5 + 0.5 * Math.cos(a); st.push({ p: [neckB[0] + Math.sin(a) * 0.062, neckB[1] + 0.012 - 0.03 * dip ** 1.4, neckB[2] - 0.012 + Math.cos(a) * 0.06 + 0.012 * dip], rx: 0.016, ry: 0.012 }) }
  S.tube(st, { side: [0, 1, 0], nu: 8, nv: 36, cap0: 'open', cap1: 'open', radial: (v, ang) => 1 + 0.1 * Math.sin(v * 40 + ang * 2), fn: (P, v, ang) => { P.s = v * 8; P.t = ang } })
  // on the table in front of him: his drawing of a red locomotive, signed, and three crayons
  {
    const T = spec.table, pz = T.edge + 0.13, px = -0.015, yaw = 0.14, cs = Math.cos(yaw), sn = Math.sin(yaw)
    S.set({ c: [1, 1, 1], rough: 0.85, bump: 0.25, sel: 3, warm: 0, rim: 0, bone: B.table })
    S.grid(6, 4, (u, v, P) => {
      const a = (0.5 - u) * 0.21, b = (v - 0.5) * 0.105, lift = 0.0022 + 0.004 * Math.max(0, u - 0.8) ** 2 * 25 * v
      P.x = px + a * cs + b * sn; P.z = pz - a * sn + b * cs; P.y = T.top + lift
      P.u = (2 + 252 * u) / 512; P.v = 1 - (510 - 124 * v) / 512; P.s = u * 3; P.t = v * 2
    }, { orient: [px, -1, pz] })
    const cr = [['#c8372d', 0.135, 0.02, 0.5], ['#2f6db5', 0.148, 0.055, -0.3], ['#3f8f4a', 0.12, -0.02, 1.2]]
    for (const [col, dx, dzz, rot] of cr) {
      const c = lin(col), x = px - dx, z = pz + dzz, ex = Math.cos(rot) * 0.036, ez = Math.sin(rot) * 0.036
      S.set({ c, rough: 0.6, bump: 0, warm: 0, rim: 0, u: wh[0], v: wh[1] })
      S.tube([{ p: [x - ex, T.top + 0.0045, z - ez], rx: 0.0042 }, { p: [x + ex * 0.72, T.top + 0.0045, z + ez * 0.72], rx: 0.0042 }, { p: [x + ex, T.top + 0.0045, z + ez], rx: 0.0012 }], { side: [0, 1, 0], nu: 7, nv: 5, nc: 1, capLen: 0.4 })
    }
  }
  // the two cords
  S.set({ c: lin('#e9e6dc'), rough: 0.8, bump: 0.3, sel: 0 })
  for (const s of [1, -1]) {
    const x = neckB[0] + s * 0.028, y = neckB[1] - 0.018, z = neckB[2] + 0.058
    S.tube([{ p: [x, y, z], rx: 0.0028 }, { p: [x + s * 0.004, y - 0.03, z + 0.016], rx: 0.0028 }, { p: [x + s * 0.006, y - 0.062, z + 0.021], rx: 0.0028 }, { p: [x + s * 0.005, y - 0.085 - s * 0.008, z + 0.022], rx: 0.0036 }], { side: [1, 0, 0], nu: 6, nv: 8, nc: 2 })
  }
}
const HOODIE = '#cf9f3a'
/** his drawing: a red locomotive in wax crayon, signed */
function crayonDrawing(g, x0, y0, w, h) {
  const r = rnd(21), name = (NAMES_BOY.name || '').toUpperCase()
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip()
  g.fillStyle = '#f6f3ea'; g.fillRect(x0, y0, w, h)
  g.translate(x0, y0); g.lineCap = 'round'; g.lineJoin = 'round'
  // a wax line: several thin wobbly passes
  const wax = (pts, col, wd = 3, close = false) => { for (let k = 0; k < 4; k++) { g.strokeStyle = col; g.globalAlpha = 0.42; g.lineWidth = wd * (0.6 + 0.5 * r()); g.beginPath(); pts.forEach((p, i) => { const x = p[0] + (r() - 0.5) * 2.2, y = p[1] + (r() - 0.5) * 2.2; i ? g.lineTo(x, y) : g.moveTo(x, y) }); if (close) g.closePath(); g.stroke() } g.globalAlpha = 1 }
  const fill = (x, y, ww, hh, col) => { for (let i = 0; i < hh; i += 2.4) wax([[x + r() * 2, y + i], [x + ww - r() * 2, y + i + (r() - 0.5) * 2]], col, 2.8) }
  wax([[8, 104], [248, 102]], '#4c8f45', 3.5); wax([[10, 109], [246, 108]], '#4c8f45', 3)
  fill(62, 50, 118, 36, '#d0342a')
  wax([[60, 88], [56, 62], [70, 46], [172, 46], [184, 62], [182, 88]], '#b3261e', 3.2, true)
  fill(70, 53, 20, 14, '#3a78c2'); fill(152, 53, 20, 14, '#3a78c2'); for (const x of [102, 122]) fill(x, 55, 12, 11, '#3a78c2')
  for (const x of [80, 104, 138, 162]) { const c = []; for (let a = 0; a <= 6.4; a += 0.5) c.push([x + Math.cos(a) * 8, 94 + Math.sin(a) * 8]); wax(c, '#26262a', 3) }
  wax([[104, 46], [118, 32], [104, 20]], '#55585e', 2.6); wax([[94, 20], [116, 19]], '#55585e', 2.8); wax([[6, 15], [250, 13]], '#55585e', 2)
  { const c = []; for (let a = 0; a <= 6.4; a += 0.5) c.push([222 + Math.cos(a) * 12, 34 + Math.sin(a) * 12]); wax(c, '#e6b422', 4); for (let a = 0; a < 6.2; a += 0.8) wax([[222 + Math.cos(a) * 16, 34 + Math.sin(a) * 16], [222 + Math.cos(a) * 23, 34 + Math.sin(a) * 23]], '#e6b422', 2.6) }
  wax([[186, 60], [196, 52], [204, 58], [214, 50]], '#9aa0a6', 2.4)
  // the signature, in capitals as a child writes them
  if (name) { g.font = '700 21px "Comic Sans MS", "Marker Felt", "Chalkboard SE", sans-serif'; g.textBaseline = 'alphabetic'; let x = 150; for (const ch of name) { g.save(); g.translate(x, 124 + (r() - 0.5) * 3); g.rotate((r() - 0.5) * 0.16); for (let k = 0; k < 3; k++) { g.globalAlpha = 0.5; g.fillStyle = '#2f55a8'; g.fillText(ch, (r() - 0.5) * 1.2, (r() - 0.5) * 1.2) } g.restore(); x += g.measureText(ch).width + 2.5 } }
  g.restore()
}
export const NAMES_BOY = { name: '' }
/** the print on his hoodie: a small red electric locomotive (no real livery) */
function locoPrint(g, x0, y0, w, h) {
  g.save(); g.fillStyle = HOODIE; g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4)
  g.translate(x0 + w / 2, y0 + h / 2 + 4)
  const k = 1.0
  g.lineJoin = 'round'
  // rail
  g.fillStyle = '#e9e4d6'; g.fillRect(-62 * k, 33, 124 * k, 3)
  // body
  g.fillStyle = '#d2362b'
  g.beginPath(); g.moveTo(-52, 22); g.lineTo(-56, 6); g.lineTo(-48, -14); g.quadraticCurveTo(-46, -20, -38, -20); g.lineTo(38, -20); g.quadraticCurveTo(46, -20, 48, -14); g.lineTo(56, 6); g.lineTo(52, 22); g.closePath(); g.fill()
  g.fillStyle = '#9d231c'; g.fillRect(-52, 16, 104, 6)
  g.fillStyle = '#e9e4d6'; g.fillRect(-50, 4, 100, 3)
  // windows
  g.fillStyle = '#20303f'
  g.beginPath(); g.moveTo(-50, -1); g.lineTo(-45, -14); g.lineTo(-33, -14); g.lineTo(-33, -1); g.closePath(); g.fill()
  g.beginPath(); g.moveTo(50, -1); g.lineTo(45, -14); g.lineTo(33, -14); g.lineTo(33, -1); g.closePath(); g.fill()
  for (const x of [-18, -4, 10]) { g.fillStyle = '#b02a22'; g.fillRect(x, -13, 9, 12) }
  // wheels
  for (const x of [-38, -22, 22, 38]) { g.fillStyle = '#23262b'; g.beginPath(); g.arc(x, 26, 7.5, 0, 7); g.fill(); g.fillStyle = '#c9c9c4'; g.beginPath(); g.arc(x, 26, 2.6, 0, 7); g.fill() }
  // pantograph and the wire
  g.strokeStyle = '#e9e4d6'; g.lineWidth = 2.2
  g.beginPath(); g.moveTo(-14, -20); g.lineTo(-2, -31); g.lineTo(-14, -42); g.stroke(); g.beginPath(); g.moveTo(-22, -42); g.lineTo(-6, -42); g.stroke()
  g.lineWidth = 1.4; g.beginPath(); g.moveTo(-70, -45); g.lineTo(70, -45); g.stroke()
  // lamps
  g.fillStyle = '#ffe9a6'; g.beginPath(); g.arc(-53, 10, 2.2, 0, 7); g.arc(53, 10, 2.2, 0, 7); g.fill()
  g.restore()
}
export function makeBoy(T = { edge: 0.775, top: 0.271 }, lod = false) {
  const spec = {
    name: 'boy', lod, headScale: 0.90, seatY: -0.007, cushionZ: 0.42,
    c: { skin: lin('#eac4a8'), hair: lin('#cdab70'), hairRoot: lin('#9c7f4c'), lash: lin('#5c452f') },
    lashLen: 0.0018, lashTint: 0.45,
    browCss: 'rgba(150,118,80,A)', lipCss: 'rgba(236,150,146,0.7)', mouthCss: 'rgba(160,90,88,0.65)',
    iris: ['#b6c0c6', '#909da6', '#6c7a84', '#3d4850'], irisR: 0.55, freckles: rnd(7),
    profile: [
      [0.00, 0.116, 0.000, -0.012, -0.012], [0.05, 0.112, 0.028, 0.022, -0.050], [0.12, 0.099, 0.050, 0.052, -0.080], [0.20, 0.077, 0.064, 0.073, -0.095],
      [0.30, 0.046, 0.071, 0.083, -0.100], [0.38, 0.018, 0.0725, 0.085, -0.099], [0.45, 0.000, 0.0715, 0.0835, -0.095], [0.55, -0.024, 0.0695, 0.085, -0.084],
      [0.65, -0.046, 0.064, 0.086, -0.068], [0.74, -0.064, 0.055, 0.083, -0.052], [0.83, -0.079, 0.042, 0.076, -0.034], [0.90, -0.088, 0.027, 0.064, -0.014],
      [0.96, -0.092, 0.012, 0.046, 0.006], [1.00, -0.093, 0.000, 0.028, 0.028],
    ],
    face: { eyeX: 0.0315, eyeY: 0, eyeR: 0.014, socket: 0.0075, proud: 0.0034, lidUp: 28, lidLow: 17, tilt: 3, noseY: -0.031, noseOut: 0.0125, noseW: 0.0095, ala: 0.0032, cheekX: 0.042, cheekY: -0.032, cheek: 0.006,
      mouthY: -0.0565, mouthW: 0.04, lipUp: 0.005, lipLow: 0.007, lipOut: 0.003, chinY: -0.081, chinOut: 0.0025, browX0: 0.014, browX1: 0.046, browY: 0.0225, browArch: 0.003, blush: 0.22 },
    ear: { y: -0.01, z: -0.012, h: 0.026, d: 0.015, flare: 17 },
    hairline: a => yEndBoy(a / DEG, [])[0] + 0.004,
    hairdo: boyHair, hairTiles: 12, extras: boyExtras, print: locoPrint, paintExtra: crayonDrawing, table: T,
    pelvis: [0, 0.07, 0.235], lean: 6, round: -0.006, neckD: 0.315, shoulderD: 0.268, shoulderX: 0.12, headOff: [0, 0.114, 0.022], neckR: 0.0365,
    torso: [[-0.055, 0.095, 0.075, 2.6], [0, 0.118, 0.092, 2.6], [0.07, 0.116, 0.09, 2.5], [0.14, 0.113, 0.087, 2.4], [0.21, 0.118, 0.086, 2.4], [0.268, 0.124, 0.078, 2.5], [0.295, 0.09, 0.064, 2.3], [0.315, 0.058, 0.052, 2.0]],
    hemD: 0.02, printRect: { x0: -0.085, x1: 0.085, d0: 0.15, d1: 0.24 },
    top: { c: [1, 1, 1], rough: 0.95, bump: 0.9, sel: 3, rim: 0.5, tile: 0.035 },
    sleeve: lin(HOODIE),
    bottom: { c: lin('#4b4f58'), rough: 0.92, bump: 0.5, sel: 3, rim: 0.4, tile: 0.05 },
    upperArm: 0.185, foreArm: 0.15, armR: [0.042, 0.04, 0.037, 0.034, 0.03], handScale: 0.72,
    arm: {
      R: { wrist: [-0.078, 0.142, 0.445], pole: [-0.6, -0.2, -1], fingers: [0.12, -0.2, 0.97], back: [-1, 0.25, 0.1], pose: 'grip' },
      L: { wrist: [0.082, 0.128, 0.45], pole: [0.6, -0.2, -1], fingers: [-0.1, -0.1, 0.98], back: [0, 1, 0.1], pose: 'open' },
    },
    legR: [0.062, 0.056, 0.045, 0.04, 0.034], cuffDrop: 0.02, cuffFolds: 0.25,
    leg: {
      L: { hip: [0.058, 0.062, 0.24], knee: [0.072, 0.058, 0.535], ankle: [0.07, -0.2, 0.61], toe: [0.1, -0.22, 1] },
      R: { hip: [-0.058, 0.062, 0.24], knee: [-0.072, 0.058, 0.535], ankle: [-0.074, -0.205, 0.585], toe: [-0.12, -0.3, 1] },
    },
    shoe: { len: 0.19, c: lin('#b5332b'), rough: 0.6, sock: lin('#d9d9d4'), sole: 0.06, soleC: lin('#ecebe6'), shaft: 0.03, shaftR: 1.06 },
  }
  spec.material = figureMaterial('figure', { map: personAtlas(spec), side: THREE.DoubleSide })
  return buildHuman(spec)
}
