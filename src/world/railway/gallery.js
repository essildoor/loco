// Felsenenge: the rock passage on the 450 m curve (a ledge: rock on the right, the valley on the left) and the
// rockfall gallery in the middle of it. Cross-sections are given as (l, y): l = metres to the right of the track
// centre when running towards increasing s, y above rail top.
import * as THREE from 'three'
import { GALLERIES } from '../../sim/track.js'
import { PLAN } from '../plan.js'
import { mesh, merge, sweep, rod, canvasTexture, rng } from './util.js'
import { pose, sList, stations } from './trackwork.js'
import { Soup, frame, vnoise, wobble } from './viaduct.js'

const CON = [1.0, 0.95, 0.88], MAS = [1.12, 1.08, 1.0], COPE = [0.74, 0.7, 0.62]
// gallery section
const WALL_IN = 4.3, WALL_OUT = 5.0           // solid wall on the rock side
const COL_IN = -3.3, COL_OUT = -3.9           // columns on the valley side
const SOFFIT = 7.05, SLOPE = 0.06, SLAB = 0.55 // roof slab: soffit over the track centre, falling towards the valley
const EDGE_L = -4.75, ROCK_L = 5.2            // roof edges
const UPSTAND = 7.8                           // top of the upstand on the valley edge
const CUSHION_ROCK = 8.85, CUSHION_VALLEY = 7.66
const sof = (l) => SOFFIT + SLOPE * l
const BEAM_BOT = sof(-3.6) - 0.8              // underside of the edge beam
// passage
const RW_FOOT = 4.6, RW_BATTER = 0.1, RW_TOP = 5.2, RW_BASE = -0.9
const LEDGE_IN = -3.0, LEDGE_OUT = -3.97, LEDGE_Y = -0.55, KERB_OUT = -4.27, KERB_Y = -0.40, RAIL_L = -4.12, RAIL_TOP = 0.70

export function buildGallery(ctx) {
  const { M } = ctx
  const G = GALLERIES[0], RP = { s0: PLAN.rockPassage?.s0 ?? 3040, s1: PLAN.rockPassage?.s1 ?? 3530 }
  const group = new THREE.Group(); group.name = 'gallery'
  const con = new Soup(), mas = new Soup(), stl = new Soup(), net = new Soup(), bal = new Soup()
  const conParts = [], stlParts = [], balParts = []
  const R = rng(4711)

  const cc = (k) => [CON[0] * k, CON[1] * k, CON[2] * k]
  const concrete = (k = 1) => (p) => { const m = k * (0.56 + 0.6 * wobble(p[0], p[1], p[2])); return [CON[0] * m, CON[1] * m, CON[2] * m * (0.94 + 0.06 * m)] }
  const coping = (k = 1) => (p) => { const m = k * (0.7 + 0.45 * wobble(p[0] * 2, p[1] * 2, p[2] * 2)); return [COPE[0] * m, COPE[1] * m, COPE[2] * m] }
  const stone = (k = 1) => (p) => {
    const n = wobble(p[0], p[1], p[2]), hue = vnoise(p[0] + 50, p[1], p[2] + 50, 4.2) - 0.5, low = Math.min(1, Math.max(0, (0.6 - p[1]) / 1.6))
    const m = k * (0.5 + 0.62 * n) * (1 - 0.25 * low)
    return [MAS[0] * m * (1 + 0.1 * hue), MAS[1] * m, MAS[2] * m * (1 - 0.14 * hue) * (1 - 0.08 * low)]
  }
  const sts = (a, b, l = 0, step = 3) => { const st = stations('main', sList('main', a, b, step, step), l); for (const q of st) q.v = q.s / 2.7; return st }
  const Wp = (s, l, y) => { const q = pose('main', s); return [q.x - Math.sin(q.h) * l, y, q.z + Math.cos(q.h) * l] }
  const Fs = (s) => { const q = pose('main', s); return frame(q.x, q.z, q.h) }
  const pt = (l, y, c) => [l, y, (Math.abs(l) + y) / 2.7, c]

  // ================================================================================================================
  // The gallery: wall, roof slab with edge beam and upstand, kerb wall and foundation as one profile along the curve
  // ================================================================================================================
  const shell = [
    // wall, inner face (dark under the roof, damp at the foot)
    [pt(WALL_IN, sof(WALL_IN), cc(0.46)), pt(WALL_IN, 6.2, cc(0.58)), pt(WALL_IN, 4.2, cc(0.8)), pt(WALL_IN, 1.6, cc(0.9)), pt(WALL_IN, 0.3, cc(0.74)), pt(WALL_IN, -0.32, cc(0.56))],
    // cable trough along the foot of the wall
    [pt(WALL_IN, -0.32, cc(0.8)), pt(3.84, -0.32, cc(0.9))],
    [pt(3.84, -0.32, cc(0.7)), pt(3.84, -0.62, cc(0.5))],
    // soffit
    [pt(COL_IN + 0.05, sof(COL_IN + 0.05), cc(0.56)), pt(-1, sof(-1), cc(0.56)), pt(2, sof(2), cc(0.5)), pt(WALL_IN, sof(WALL_IN), cc(0.42))],
    // edge beam: inner face, underside, outer face
    [pt(COL_IN + 0.05, BEAM_BOT, cc(0.56)), pt(COL_IN + 0.05, sof(COL_IN + 0.05), cc(0.5))],
    [pt(COL_OUT - 0.05, BEAM_BOT, cc(0.56)), pt(COL_IN + 0.05, BEAM_BOT, cc(0.54))],
    [pt(COL_OUT - 0.05, sof(COL_OUT - 0.05), cc(0.6)), pt(COL_OUT - 0.05, BEAM_BOT, cc(0.74))],
    // roof overhang, slab edge with its upstand
    [pt(EDGE_L, sof(EDGE_L), cc(0.62)), pt(COL_OUT - 0.05, sof(COL_OUT - 0.05), cc(0.56))],
    [pt(EDGE_L, UPSTAND, cc(1.05)), pt(EDGE_L, UPSTAND - 0.35, cc(0.9)), pt(EDGE_L, sof(EDGE_L), cc(0.66))],
    [pt(EDGE_L + 0.3, UPSTAND, cc(1.0)), pt(EDGE_L, UPSTAND, cc(1.05))],
    [pt(EDGE_L + 0.3, UPSTAND - 0.5, cc(0.8)), pt(EDGE_L + 0.3, UPSTAND, cc(1.0))],
    // rock side (buried, but closed): back of the wall, slab edge
    [pt(WALL_OUT, -0.9, cc(0.6)), pt(WALL_OUT, sof(WALL_OUT), cc(0.7))],
    [pt(WALL_OUT, sof(WALL_OUT), cc(0.6)), pt(ROCK_L, sof(ROCK_L), cc(0.6))],
    [pt(ROCK_L, sof(ROCK_L), cc(0.7)), pt(ROCK_L, CUSHION_ROCK + 0.15, cc(0.8))],
    // kerb wall between the columns
    [pt(COL_OUT + 0.04, 0.45, cc(0.95)), pt(COL_OUT + 0.04, -0.6, cc(0.7))],
    [pt(COL_OUT + 0.28, 0.45, cc(1.0)), pt(COL_OUT + 0.04, 0.45, cc(1.0))],
    [pt(COL_OUT + 0.28, -0.6, cc(0.6)), pt(COL_OUT + 0.28, 0.45, cc(0.85))],
    // foundation on the valley side
    [pt(-3.2, -0.6, cc(0.8)), pt(-4.06, -0.6, cc(0.85))],
    [pt(-4.06, -0.6, cc(0.9)), pt(-4.06, -1.05, cc(0.7))],
    [pt(-4.0, -1.05, cc(0.4)), pt(-4.06, -1.05, cc(0.4))],
  ]
  const gst = sts(G.s0, G.s1)
  for (const q of gst) q.c = 0.8 + 0.32 * vnoise(q.s, 0, 0, 1.6) - 0.12 * Math.pow(vnoise(q.s + 40, 0, 0, 0.9), 3)
  conParts.push(sweep(shell, gst))
  // the cushion of scree on the roof
  const E = (k) => [0.98 * k, 0.86 * k, 0.7 * k]
  const gst2 = sts(G.s0 + 0.25, G.s1 - 0.25)
  for (const q of gst2) q.c = 0.8 + 0.3 * vnoise(q.s, 3, 0, 2.2)
  balParts.push(sweep([[[ROCK_L, CUSHION_ROCK, 0, E(0.85)], [2.0, 8.47, 0, E(1)], [-2.0, 7.99, 0, E(0.9)], [EDGE_L + 0.3, CUSHION_VALLEY, 0, E(1.05)]]], gst2, { worldUV: 2.6 }))

  // ---- portal ends: the section shows, with a head wall holding the cushion ----------------------------------------
  for (const end of [0, 1]) {
    const s = end ? G.s1 : G.s0, F = Fs(s), dir = end ? 1 : -1, want = [F.ex[0] * dir, 0, F.ex[2] * dir], o = { col: concrete(1), want, uv: 2.7 }
    const P = (l, y, x = 0) => F(x, y, l)
    con.face([P(WALL_IN, -0.9), P(WALL_OUT, -0.9), P(WALL_OUT, sof(WALL_OUT)), P(WALL_IN, sof(WALL_IN))], o)
    con.face([P(COL_OUT - 0.05, BEAM_BOT), P(COL_IN + 0.05, BEAM_BOT), P(COL_IN + 0.05, sof(COL_IN + 0.05)), P(COL_OUT - 0.05, sof(COL_OUT - 0.05))], o)
    con.face([P(COL_OUT + 0.04, -0.6), P(COL_OUT + 0.28, -0.6), P(COL_OUT + 0.28, 0.45), P(COL_OUT + 0.04, 0.45)], o)
    mas.face([P(-4.3, -4.2), P(-3.2, -4.2), P(-3.2, -0.6), P(-4.0, -0.6)], { col: stone(0.9), want })
    // slab end and head wall as one face, 0.25 m thick
    const head = [[EDGE_L, UPSTAND], [-2.0, 8.14], [2.0, 8.62], [ROCK_L, CUSHION_ROCK + 0.15]]
    con.face([P(EDGE_L, sof(EDGE_L)), P(ROCK_L, sof(ROCK_L)), ...head.slice().reverse().map(q => P(q[0], q[1]))], o)
    const xi = -dir * 0.25
    for (let k = 0; k < head.length - 1; k++) con.face([P(head[k][0], head[k][1]), P(head[k + 1][0], head[k + 1][1]), P(head[k + 1][0], head[k + 1][1], xi), P(head[k][0], head[k][1], xi)], { col: concrete(1.05), want: [0, 1, 0], uv: 2.7 })
    con.face([P(EDGE_L + 0.3, UPSTAND - 0.5, xi), P(ROCK_L, sof(ROCK_L) + SLAB, xi), ...head.slice().reverse().map(q => P(q[0], q[1], xi))], { col: concrete(0.8), want: [-want[0], 0, -want[2]], uv: 2.7 })
  }

  // stone-faced foundation on the valley side, a handrail along the wall, spouts through the upstand
  {
    const n = Math.ceil((G.s1 - G.s0) / 3), fw = [], fi = []
    for (let i = 0; i <= n; i++) { const s = G.s0 + (G.s1 - G.s0) * i / n; fw.push([Wp(s, -4.0, -1.05), Wp(s, -4.14, -2.6), Wp(s, -4.3, -4.2)]); fi.push(Wp(s, -3.4, -2.5)) }
    mas.loft(fw, { col: stone(0.92), from: (i) => fi[i] })
    const hst = sts(G.s0 + 1, G.s1 - 1, WALL_IN - 0.09, 3), HR = [0.62, 0.6, 0.3]
    stlParts.push(sweep([[[0.02, 0.88, 0, HR], [0.02, 0.92, 0, HR]], [[0.02, 0.92, 0, HR], [-0.02, 0.92, 0, HR]], [[-0.02, 0.92, 0, HR], [-0.02, 0.88, 0, HR]], [[-0.02, 0.88, 0, HR], [0.02, 0.88, 0, HR]]], hst))
    for (let s = G.s0 + 1; s < G.s1; s += 2.36) { const F = Fs(s); stl.box(F, -0.015, 0.015, 0.885, 0.915, WALL_IN - 0.09, WALL_IN, { col: HR }) }
    for (let s = G.s0 + 7.8; s < G.s1; s += 10.38) stlParts.push(rod(Wp(s, EDGE_L + 0.1, UPSTAND - 0.42), Wp(s, EDGE_L - 0.4, UPSTAND - 0.5), 0.045, 0x3a3532, 6))
  }

  // ---- columns and haunched roof beams ------------------------------------------------------------------------------
  const NCOL = 24, pitch = (G.s1 - G.s0 - 0.6) / (NCOL - 1), columns = []
  const bz = [COL_IN + 0.05, -1.9, 2.9, WALL_IN], bd = [0.8, 0.42, 0.42, 1.05]
  for (let j = 0; j < NCOL; j++) {
    const s = G.s0 + 0.3 + j * pitch, F = Fs(s), endCol = j === 0 || j === NCOL - 1, hl = endCol ? 0.3 : 0.25
    const colc = (p) => { const c = concrete(1)(p), foot = Math.min(1, Math.max(0, (0.4 - p[1]) / 1.2)), head = Math.min(1, Math.max(0, (p[1] - 4.6) / 1.4)); const m = (1 - 0.3 * foot) * (1 - 0.28 * head); return [c[0] * m, c[1] * m, c[2] * m] }
    con.box(F, -hl, hl, -0.6, BEAM_BOT + 0.01, COL_OUT, COL_IN, { col: colc, cap: false, bands: 6, uv: 2.7 })
    const bw = endCol ? 0.3 : 0.2, dark = concrete(0.54)
    for (let k = 0; k < bz.length - 1; k++) {
      const z0 = bz[k], z1 = bz[k + 1], t0 = sof(z0), t1 = sof(z1), b0 = t0 - bd[k], b1 = t1 - bd[k + 1]
      con.face([F(-bw, b0, z0), F(-bw, b1, z1), F(-bw, t1, z1), F(-bw, t0, z0)], { col: dark, want: [-F.ex[0], 0, -F.ex[2]], uv: 2.7 })
      con.face([F(bw, b0, z0), F(bw, b1, z1), F(bw, t1, z1), F(bw, t0, z0)], { col: dark, want: F.ex, uv: 2.7 })
      con.face([F(-bw, b0, z0), F(bw, b0, z0), F(bw, b1, z1), F(-bw, b1, z1)], { col: concrete(0.5), want: [0, -1, 0], uv: 2.7 })
    }
    const c = F(0, 0, (COL_IN + COL_OUT) / 2); columns.push({ s, x: c[0], z: c[2] })
    // construction joint in the wall at every second frame
    if (j % 2 === 0 && !endCol) con.face([F(-0.012, -0.9, WALL_IN - 0.004), F(0.012, -0.9, WALL_IN - 0.004), F(0.012, sof(WALL_IN), WALL_IN - 0.004), F(-0.012, sof(WALL_IN), WALL_IN - 0.004)], { col: cc(0.22), want: [-F.ez[0], 0, -F.ez[2]], uv: 2.7 })
  }

  // ================================================================================================================
  // The rest of the passage
  // ================================================================================================================
  const wallTop = (s) => Math.min(RW_TOP, 1.0 + 0.105 * (s - RP.s0), 1.0 + 0.105 * (RP.s1 - s))
  const ranges = [[RP.s0, G.s0], [G.s1, RP.s1]]
  const fenceRanges = [[G.s0 - 114, G.s0 - 6], [G.s1 + 8, G.s1 + 164]]
  const GALV = [0.6, 0.62, 0.64], RUSTY = [0.4, 0.36, 0.33]
  const tube = (y, h, c) => [[[h, y - h, 0, c], [h, y + h, 0, c]], [[h, y + h, 0, c], [-h, y + h, 0, c]], [[-h, y + h, 0, c], [-h, y - h, 0, c]], [[-h, y - h, 0, c], [h, y - h, 0, c]]]

  for (const [a, b] of ranges) {
    // ---- retaining wall on the rock side: battered coursed stone with a coping ------------------------------------
    const n = Math.ceil((b - a) / 3), front = [], back = [], cope = [], inner = []
    for (let i = 0; i <= n; i++) {
      const s = a + (b - a) * i / n, T = wallTop(s), xT = RW_FOOT + (T - RW_BASE) * RW_BATTER
      front.push([0, 0.25, 0.5, 0.75, 1].map(t => Wp(s, RW_FOOT + (T - RW_BASE) * RW_BATTER * t, RW_BASE + (T - RW_BASE) * t)))
      cope.push([Wp(s, xT - 0.07, T - 0.02), Wp(s, xT - 0.07, T + 0.22), Wp(s, xT + 0.72, T + 0.22), Wp(s, xT + 0.72, T - 0.02)])
      back.push([Wp(s, xT + 0.66, T), Wp(s, xT + 0.66, RW_BASE)])
      inner.push(Wp(s, xT + 0.3, T * 0.5))
    }
    const from = (i) => inner[i]
    mas.loft(front, { col: stone(1), from }).loft(back, { col: stone(0.75), from })
    con.loft(cope, { col: coping(1), from, uv: 2.7 })
    for (const i of [0, n]) {
      if ((i === 0 && a !== RP.s0) || (i === n && b !== RP.s1)) continue
      const io = i === 0 ? 1 : n - 1
      mas.face([front[i][0], front[i][4], back[i][0], back[i][1]], { col: stone(0.95), from: inner[io] })
      con.face(cope[i], { col: coping(1), from: inner[io], uv: 2.7 })
    }
    // buttresses
    for (let s = a + 10; s < b - 5; s += 18) {
      const T = wallTop(s); if (T < 3.2) continue
      const F = Fs(s), yt = T - 0.55, dz = (yt - RW_BASE) * RW_BATTER, zf = RW_FOOT + (T - 0.2 - RW_BASE) * RW_BATTER
      const top = [F(-0.55, yt, 4.28 + dz), F(0.55, yt, 4.28 + dz), F(0.55, yt, 4.66 + dz), F(-0.55, yt, 4.66 + dz)]
      mas.hexa([F(-0.55, RW_BASE, 4.28), F(0.55, RW_BASE, 4.28), F(0.55, RW_BASE, 4.66), F(-0.55, RW_BASE, 4.66)], top, { col: stone(1.04), bands: 4, cap: false, skip: [2] })
      con.hexa(top, [F(-0.55, T - 0.2, zf - 0.02), F(0.55, T - 0.2, zf - 0.02), F(0.55, T - 0.2, zf + 0.04), F(-0.55, T - 0.2, zf + 0.04)], { col: coping(0.95), uv: 2.7 })
    }
    // weep holes with the stain they leave
    for (let s = a + 4; s < b - 2; s += 6) {
      const T = wallTop(s); if (T < 1.6) continue
      const F = Fs(s), zf = (y) => RW_FOOT + (y - RW_BASE) * RW_BATTER - 0.006, want = [-F.ez[0], 0.1, -F.ez[2]], y = 0.42 + 0.2 * R()
      const st = (p) => { const c = stone(1)(p), m = 0.42 + 0.58 * Math.min(1, (y - p[1]) / 1.3); return [c[0] * m, c[1] * m, c[2] * m * 0.96] }
      mas.face([F(-0.17, RW_BASE + 0.3, zf(RW_BASE + 0.3)), F(0.17, RW_BASE + 0.3, zf(RW_BASE + 0.3)), F(0.07, y, zf(y)), F(-0.07, y, zf(y))], { col: st, want })
      mas.face([F(-0.055, y - 0.02, zf(y) - 0.004), F(0.055, y - 0.02, zf(y) - 0.004), F(0.055, y + 0.09, zf(y + 0.09) - 0.004), F(-0.055, y + 0.09, zf(y + 0.09) - 0.004)], { col: [0.05, 0.05, 0.05], want })
    }
    for (let s = a + 1.2; s < b; s += 2.4) { const p = Wp(s, 6.2, 0), T = wallTop(s); ctx.colliders.push({ min: [p[0] - 1.5, -1, p[2] - 1.5], max: [p[0] + 1.5, T + 1.2, p[2] + 1.5] }) }

    // ---- the ledge on the valley side: walkway, kerb, edge wall, railing ---------------------------------------------
    const lst = sts(a, b)
    for (const q of lst) q.c = 0.86 + 0.24 * vnoise(q.s, 7, 0, 2.1)
    conParts.push(sweep([
      [pt(LEDGE_IN, -0.64, cc(0.8)), pt(LEDGE_IN, LEDGE_Y, cc(0.95))],
      [pt(LEDGE_IN, LEDGE_Y, cc(1.0)), pt(-3.5, LEDGE_Y, cc(0.9)), pt(LEDGE_OUT, LEDGE_Y, cc(0.98))],
      [pt(LEDGE_OUT, LEDGE_Y, cc(0.8)), pt(LEDGE_OUT, KERB_Y, cc(0.92))],
      [pt(LEDGE_OUT, KERB_Y, cc(1.0)), pt(KERB_OUT, KERB_Y, cc(1.0))],
      [pt(KERB_OUT, KERB_Y, cc(0.95)), pt(KERB_OUT, -0.62, cc(0.75))],
    ], lst))
    const ew = [], ei = []
    for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n; ew.push([Wp(s, -4.22, -0.6), Wp(s, -4.4, -2.1), Wp(s, -4.6, -3.6)]); ei.push(Wp(s, -3.4, -2)) }
    mas.loft(ew, { col: stone(0.92), from: (i) => ei[i] })
    for (const [s, io] of [[a, 1], [b, n - 1]]) {       // closed ends of the ledge
      const F = Fs(s), o = { from: ei[io], uv: 2.7 }
      mas.face([F(0, -0.6, -4.22), F(0, -3.6, -4.6), F(0, -3.6, -3.3), F(0, -0.6, -3.3)], { col: stone(0.9), from: ei[io] })
      con.face([F(0, -0.64, KERB_OUT), F(0, -0.64, LEDGE_OUT), F(0, KERB_Y, LEDGE_OUT), F(0, KERB_Y, KERB_OUT)], { col: concrete(0.95), ...o })
      con.face([F(0, -0.64, LEDGE_OUT), F(0, -0.64, LEDGE_IN), F(0, LEDGE_Y, LEDGE_IN), F(0, LEDGE_Y, LEDGE_OUT)], { col: concrete(0.95), ...o })
    }
    const rst = sts(a + 0.3, b - 0.3, RAIL_L, 3)
    stlParts.push(sweep(tube(RAIL_TOP, 0.022, GALV), rst), sweep(tube(0.14, 0.017, GALV), rst))
    for (let s = a + 0.4; s < b - 0.3; s += 2) { const F = Fs(s); stl.box(F, -0.022, 0.022, KERB_Y, RAIL_TOP, RAIL_L - 0.022, RAIL_L + 0.022, { col: GALV, cap: false }); stl.box(F, -0.06, 0.06, KERB_Y, KERB_Y + 0.012, RAIL_L - 0.06, RAIL_L + 0.06, { col: GALV }) }
    for (let s = a + 0.6; s < b; s += 1.2) {
      const p = Wp(s, -3.5, 0), q = Wp(s, -4.74, 0)
      ctx.floors.push({ min: [p[0] - 0.6, p[2] - 0.6], max: [p[0] + 0.6, p[2] + 0.6], y: LEDGE_Y })
      ctx.colliders.push({ min: [q[0] - 0.6, -1.5, q[2] - 0.6], max: [q[0] + 0.6, 1.1, q[2] + 0.6] })
    }
  }

  // ---- rockfall catch fences on the wall top: posts leaning out over the wall, ring net, ropes -------------------------
  const POST_H = 3.0, LEAN = 0.62
  for (const [a, b] of fenceRanges) {
    const posts = []
    for (let s = a; s <= b + 0.01; s += 6) {
      const T = wallTop(s), lB = RW_FOOT + (T - RW_BASE) * RW_BATTER + 0.33, yB = T + 0.22, F = Fs(s)
      const base = F(0, yB, lB), top = F(0, yB + POST_H, lB - LEAN), anchor = F(0, yB + 0.3, lB + 3.0)
      const h = 0.075
      stl.hexa([F(-h, yB, lB - h), F(h, yB, lB - h), F(h, yB, lB + h), F(-h, yB, lB + h)], [F(-h, yB + POST_H, lB - LEAN - h), F(h, yB + POST_H, lB - LEAN - h), F(h, yB + POST_H, lB - LEAN + h), F(-h, yB + POST_H, lB - LEAN + h)], { col: (p) => { const m = 0.8 + 0.3 * R(); return [RUSTY[0] * m * 1.15, RUSTY[1] * m, RUSTY[2] * m] } })
      stl.box(F, -0.17, 0.17, yB, yB + 0.02, lB - 0.17, lB + 0.17, { col: RUSTY })
      stlParts.push(rod(top, anchor, 0.011, 0x6b6660, 4, true))
      posts.push({ base, top, low: [base[0] + (top[0] - base[0]) * 0.05, yB + 0.15, base[2] + (top[2] - base[2]) * 0.05], mid: [(base[0] + top[0]) / 2, yB + POST_H / 2, (base[2] + top[2]) / 2] })
    }
    for (let k = 0; k < posts.length - 1; k++) {
      const p = posts[k], q = posts[k + 1], len = Math.hypot(q.base[0] - p.base[0], q.base[2] - p.base[2])
      net.face([p.low, q.low, q.top, p.top], { uvf: (v, j) => [(j === 1 || j === 2) ? len / 0.8 : 0, j >= 2 ? (POST_H - 0.15) / 0.8 : 0] })
      stlParts.push(rod(p.top, q.top, 0.012, 0x6b6660, 4, true), rod(p.low, q.low, 0.012, 0x6b6660, 4, true), rod(p.mid, q.mid, 0.008, 0x6b6660, 4, true))
    }
    // end stays along the wall top
    for (const [p, s, d] of [[posts[0], a, -4.5], [posts[posts.length - 1], b, 4.5]]) { const T = wallTop(s + d); stlParts.push(rod(p.top, Wp(s + d, RW_FOOT + (T - RW_BASE) * RW_BATTER + 0.33, T + 0.3), 0.011, 0x6b6660, 4, true)) }
  }

  // ---- blocking in the gallery: the wall, and the kerb wall with its columns ---------------------------------------------
  for (let s = G.s0 + 1; s < G.s1; s += 2) { const p = Wp(s, 5.6, 0); ctx.colliders.push({ min: [p[0] - 1.2, -1, p[2] - 1.2], max: [p[0] + 1.2, 9, p[2] + 1.2] }) }
  for (let s = G.s0 + 0.35; s < G.s1; s += 0.7) { const p = Wp(s, -3.74, 0); ctx.colliders.push({ min: [p[0] - 0.36, -1, p[2] - 0.36], max: [p[0] + 0.36, 7, p[2] + 0.36] }) }

  // ---- meshes ---------------------------------------------------------------------------------------------------------
  const ringNet = canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.lineWidth = 5
    for (let j = -1; j <= 4; j++) for (let i = -1; i <= 4; i++) {
      const x = i * 64 + (j & 1 ? 32 : 0), y = j * 64, v = 70 + ((i * 7 + j * 13) & 3) * 9
      g.strokeStyle = `rgb(${v + 12},${v + 4},${v})`
      g.beginPath(); g.arc(x, y, 43, 0, Math.PI * 2); g.stroke()
    }
  }, { repeat: true })
  const netMat = new THREE.MeshStandardMaterial({ map: ringNet, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6, metalness: 0.4 })
  const mid = pose('main', (RP.s0 + RP.s1) / 2), rad = (RP.s1 - RP.s0) / 2 + 20
  const add = (m, d) => { group.add(m); ctx.cull(m, mid.x, mid.z, rad, d); return m }
  const tri = (g) => g.index.count / 3
  const gCon = merge([conParts, con.geometry()]), gMas = mas.geometry(), gStl = merge([stl.geometry(), stlParts]), gBal = merge([balParts]), gNet = net.geometry()
  add(mesh(gCon, M.wall, { name: 'gallery-concrete' }), 3500)
  add(mesh(gMas, M.masonry, { name: 'passage-masonry' }), 3500)
  add(mesh(gBal, M.ballast, { name: 'gallery-cushion', cast: false }), 2500)
  add(mesh(gStl, M.steel, { name: 'passage-steel' }), 700)
  add(mesh(gNet, netMat, { name: 'passage-net', cast: false, receive: false }), 500)

  const info = {
    s0: G.s0, s1: G.s1, openSide: -1,
    wallInner: WALL_IN, wallOuter: WALL_OUT, columnInner: COL_IN, columnOuter: COL_OUT, columnPitch: pitch, columns,
    soffitAtCentre: SOFFIT, soffitSlope: SLOPE, beamSoffitAtCentre: SOFFIT - 0.42, slab: SLAB,
    roofEdgeValley: { l: EDGE_L, y: UPSTAND }, roofEdgeRock: { l: ROCK_L, y: CUSHION_ROCK + 0.15 }, cushion: { valleyY: CUSHION_VALLEY, rockY: CUSHION_ROCK },
    foundationFoot: { l: -4.3, y: -4.2 },
    passage: {
      s0: RP.s0, s1: RP.s1,
      retainingWall: { footL: RW_FOOT, batter: RW_BATTER, baseY: RW_BASE, topY: RW_TOP, rampLength: 40, copingBackL: RW_FOOT + (RW_TOP - RW_BASE) * RW_BATTER + 0.72 },
      fences: fenceRanges.map(([a, b]) => ({ s0: a, s1: b, topY: RW_TOP + 0.22 + POST_H })),
      ledge: { innerL: LEDGE_IN, outerL: KERB_OUT, y: LEDGE_Y, railingL: RAIL_L, railingTopY: RAIL_TOP, wallFoot: { l: -4.6, y: -3.6 } },
    },
    triangles: tri(gCon) + tri(gMas) + tri(gStl) + tri(gBal) + tri(gNet),
  }
  return { group, info }
}
