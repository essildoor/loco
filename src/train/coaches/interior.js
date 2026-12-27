// Coach interiors, built to be walked through (owner, 2026-12-27): a closed shell of linings, floor and ceiling with
// the light band, luggage racks with glass shelves, partitions, vestibules with their steps, the toilet, the bistro,
// and the descriptions of everything that moves or is operated. After the photographs in out/coaches/ref/in
// (16-02-14-Railjet-innen RR25730 / 31 / 32 / 33, the economy saloon, the toilet 20241102 ... wc, Railjet_display).
// Three geometries per plan, all in the body frame: `solid` (vertex colours; pbr.y = 2 marks a lamp panel), `glass`
// (pbr.y = opacity) and `signs` (with uv into the sign atlas). Seats are instanced by the caller from plan.seats.
import * as THREE from 'three'
import { Geo, mat4, D, TYPES, winZ, xAt, skin, bx } from './kit.js'
import { plan, F, ZV, ZI, XW } from './layout.js'
import { GANGWAY } from './ends.js'

const S = (sx, ez) => new THREE.Matrix4().makeScale(sx, 1, ez)
export const C = {
  wall: 0xd0d2d0, ceil: 0xd6d8d6, cove: 0xe8f4f0, panel: 0xc9cccb, reveal: 0x2c2e30, carpet: 0x4b4c4e, rubber: 0x303236, heater: 0x45484d,
  part: 0xdcdddb, frame: 0xa9adb0, alu: 0xb3b7ba, dark: 0x1b1c1e, strip: 0x1a1c1f, housing: 0xcccfce, lamp: 0xfff2dc,
  glass: 0x9cc9b6, frostWin: 0xb9c1c1, table: 0xb7babb, rim: 0x8e9295, bistroTop: 0x4c4f53, bench: 0xa81f1b, benchBase: 0x2b2d30,
  tread: 0x2a2b2e, yellow: 0xd9a90a, steel: 0xa7abaf, stainless: 0x9a9fa3, white: 0xe9eae8, lam: 0xcfd1d0, counter: 0xe6e6e3, red: 0xb5140f,
}
const look = (c, r = 0.85, m = 0) => ({ c, r, m })
const box = (g, x0, x1, y0, y1, z0, z1, c, r = 0.8, m = 0) => bx(g, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, c, r, m)
const UP = [0, 1, 0], DN = [0, -1, 0]
const NRM = { 'x+': [1, 0, 0], 'x-': [-1, 0, 0], 'z+': [0, 0, 1], 'z-': [0, 0, -1], 'y-': [0, -1, 0], 'y+': [0, 1, 0] }

export const DOORH = 2.02            // clear height of the inner doors above the floor

/** kind: 'B' | 'Bacc' | 'A' | 'AR'; atlas: the sign atlas. */
export function buildInterior(kind, atlas) {
  const P = plan(kind), T = TYPES[P.type], W = D.WIN, Dr = D.DOOR
  const g = new Geo(), gl = new Geo(), sg = new Geo(true)
  const out = { plan: P, solid: g, glass: gl, signs: sg, screens: [], hits: [], alarms: [], lampsFirst: [] }
  const wall = y => xAt(y) - 0.09
  /** a sign from the atlas: centre, size, the way it faces; `up` only for signs lying flat */
  const sign = (name, cx, cy, cz, w, h, face, col = 0xffffff, rot = 0) => {
    const n = NRM[face], u = Math.abs(n[1]) > 0.5 ? [0, 0, 1] : [0, 1, 0]
    let r = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]]
    const [u0, u1, v0, v1] = atlas.uv(name), e = 0.004, c = [cx + n[0] * e, cy + n[1] * e, cz + n[2] * e]
    const pt = (a, b) => [c[0] + r[0] * a * w / 2 + u[0] * b * h / 2, c[1] + r[1] * a * w / 2 + u[1] * b * h / 2, c[2] + r[2] * a * w / 2 + u[2] * b * h / 2]
    sg.quadN(pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1), n, n, n, n, col, 0.6, 0, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
  }
  const number = (no, cx, cy, cz, h, face, col) => { const s = String(no), w = h * 0.62; for (let k = 0; k < s.length; k++) { const o = (k - (s.length - 1) / 2) * w * (face === 'x-' ? -1 : face === 'x+' ? 1 : 0); sign('d' + s[k], cx, cy, cz - o, w, h, face, col) } }

  // the saloon proper lies between the two outer saloon doors
  const zHi = Math.max(...P.sdoors.filter(d => !d.mid).map(d => d.z)), zLo = Math.min(...P.sdoors.filter(d => !d.mid).map(d => d.z))

  // ---- floor -------------------------------------------------------------------------------------------------------
  g.quadTo([-1.33, F, zLo], [1.33, F, zLo], [1.33, F, zHi], [-1.33, F, zHi], UP, C.carpet, 0.98, 0)
  if (zHi < Dr.z0) g.quadTo([-1.33, F, zHi], [1.33, F, zHi], [1.33, F, Dr.z0], [-1.33, F, Dr.z0], UP, C.rubber, 0.8, 0)
  if (zLo > -Dr.z0) g.quadTo([-1.33, F, -Dr.z0], [1.33, F, -Dr.z0], [1.33, F, zLo], [-1.33, F, zLo], UP, C.rubber, 0.8, 0)
  if (P.bar) g.quadTo([-1.33, F + 0.002, -11.25], [1.33, F + 0.002, -11.25], [1.33, F + 0.002, 2.72], [-1.33, F + 0.002, 2.72], UP, 0x4a4d52, 0.6, 0)
  for (const ez of [1, -1]) {
    g.quadTo([-0.85, F, ez * Dr.z0], [0.85, F, ez * Dr.z0], [0.85, F, ez * Dr.z1], [-0.85, F, ez * Dr.z1], UP, C.rubber, 0.8, 0)
    g.quadTo([-1.33, F, ez * Dr.z1], [1.33, F, ez * Dr.z1], [1.33, F, ez * ZI], [-1.33, F, ez * ZI], UP, C.rubber, 0.8, 0)
    // end wall with the gangway opening through its thickness, the vestibule lamp
    const G = GANGWAY, za = ez * ZI, zb = ez * (D.ZE - 0.002)
    box(g, G.hw, 1.34, F, 3.47, za, zb, C.wall); box(g, -1.34, -G.hw, F, 3.47, za, zb, C.wall); box(g, -G.hw, G.hw, G.y1, 3.47, za, zb, C.wall)
    for (const s of [1, -1]) box(g, s * G.hw, s * (G.hw + 0.035), F, G.y1 + 0.035, za - ez * 0.012, za, C.frame, 0.5)
    box(g, -G.hw - 0.035, G.hw + 0.035, G.y1, G.y1 + 0.035, za - ez * 0.012, za, C.frame, 0.5)
    g.quadTo([-0.2, 3.398, ez * 11.86], [0.2, 3.398, ez * 11.86], [0.2, 3.398, ez * 12.22], [-0.2, 3.398, ez * 12.22], DN, C.lamp, 0.5, 2)
    sign('exit', 0, G.y1 + 0.13, za - ez * 0.001, 0.30, 0.14, ez > 0 ? 'z-' : 'z+')
  }

  // ---- side linings with the window openings, reveals, heater duct ---------------------------------------------------
  const lin = [F, W.y0, W.y1, 3.02].map(y => ({ x: wall(y), y }))
  const winAt = z => { for (let j = 0; j < T.n; j++) { const [a, b] = winZ(T, j); if (z > a && z < b) return true } return false }
  const ceil = [[1.2725, 3.02], [1.262, 3.14], [1.20, 3.26], [1.06, 3.345], [0.84, 3.395], [0.66, 3.412], [0.43, 3.44], [0.43, 3.40], [0, 3.40]].map(p => ({ x: p[0], y: p[1] }))
  const ceilTags = [0, 0, 0, 0, 0, 1, 2, 2].map(k => look([C.ceil, C.cove, C.panel][k], 0.75, k === 1 ? 3 : 0))   // the two light bands glow
  for (const sx of [1, -1]) {
    const frost = P.frost.filter(f => f.sx === sx), frosted = z => frost.some(f => z > f.za && z < f.zb)
    const zset = new Set([-ZI, -Dr.z1, -Dr.z0, Dr.z0, Dr.z1, ZI]); for (let j = 0; j < T.n; j++) winZ(T, j).forEach(z => zset.add(z))
    for (const f of frost) { zset.add(f.za); zset.add(f.zb) }
    const zs = [...zset].sort((a, b) => a - b)
    const cell = (y, z) => { const az = Math.abs(z); if (az > Dr.z0 && az < Dr.z1) return null; if (y > W.y0 && y < W.y1 && winAt(z) && !frosted(z)) return null; return look(C.wall) }
    g.push(S(sx, 1))
    skin(g, lin, null, zs, cell, true)
    skin(g, ceil, ceilTags, [-ZI, ZI], null, true)
    for (let j = 0; j < T.n; j++) {
      let [z0, z1] = winZ(T, j)
      for (const f of frost) {
        if (f.za < z1 && f.zb > z0) {
          // the covered part of a window: a frosted pane behind the glass, the wall end standing on it
          const a = Math.max(z0, f.za), b = Math.min(z1, f.zb)
          g.quadTo([xAt(W.y0) - 0.02, W.y0, a], [xAt(W.y0) - 0.02, W.y0, b], [xAt(W.y1) - 0.02, W.y1, b], [xAt(W.y1) - 0.02, W.y1, a], [1, 0, 0], C.frostWin, 0.9, 0)
          if (a > z0 + 0.01) z1 = a; else z0 = b
        }
      }
      if (z1 - z0 < 0.05) continue
      const xi = y => wall(y), xo = y => xAt(y) - 0.004
      g.quadTo([xi(W.y0), W.y0, z0], [xi(W.y0), W.y0, z1], [xo(W.y0), W.y0, z1], [xo(W.y0), W.y0, z0], UP, C.reveal, 0.7, 0)
      g.quadTo([xi(W.y1), W.y1, z0], [xi(W.y1), W.y1, z1], [xo(W.y1), W.y1, z1], [xo(W.y1), W.y1, z0], DN, C.reveal, 0.7, 0)
      g.quadTo([xi(W.y0), W.y0, z0], [xi(W.y1), W.y1, z0], [xo(W.y1), W.y1, z0], [xo(W.y0), W.y0, z0], [0, 0, 1], C.reveal, 0.7, 0)
      g.quadTo([xi(W.y0), W.y0, z1], [xi(W.y1), W.y1, z1], [xo(W.y1), W.y1, z1], [xo(W.y0), W.y0, z1], [0, 0, -1], C.reveal, 0.7, 0)
      // dark gasket line round the pane, a narrow sill
      for (const [y, n] of [[W.y0, 1], [W.y1, -1]]) g.quadTo([xo(y) - 0.012, y + n * 0.0015, z0], [xo(y) - 0.012, y + n * 0.0015, z1], [xo(y), y + n * 0.0015, z1], [xo(y), y + n * 0.0015, z0], [0, n, 0], C.dark, 0.7, 0)
      // the rubber frame on the lining round the opening
      const xf = y => wall(y) - 0.003, fr = 0.028
      for (const [a, b] of [[z0 - fr, z0], [z1, z1 + fr]]) g.quadTo([xf(W.y0 - fr), W.y0 - fr, a], [xf(W.y0 - fr), W.y0 - fr, b], [xf(W.y1 + fr), W.y1 + fr, b], [xf(W.y1 + fr), W.y1 + fr, a], [-1, 0, 0], C.reveal, 0.6, 0)
      for (const [a, b] of [[W.y0 - fr, W.y0], [W.y1, W.y1 + fr]]) g.quadTo([xf(a), a, z0], [xf(a), a, z1], [xf(b), b, z1], [xf(b), b, z0], [-1, 0, 0], C.reveal, 0.6, 0)
    }
    // heater duct along the wall foot, in the seating area
    box(g, wall(F) - 0.085, wall(F) + 0.01, F, F + 0.20, Math.max(zLo, -9.4) + 0.06, Math.min(zHi, 10.1) - 0.06, C.heater, 0.6)
    g.pop()
  }
  // ---- ceiling lamps, racks ------------------------------------------------------------------------------------------
  let nl = 0
  for (let z = zLo + 0.9; z < zHi - 0.5; z += 1.14) { const x = (nl++ % 2 ? -1 : 1) * 0.21; g.quadTo([x - 0.04, 3.3985, z - 0.31], [x + 0.04, 3.3985, z - 0.31], [x + 0.04, 3.3985, z + 0.31], [x - 0.04, 3.3985, z + 0.31], DN, C.lamp, 0.5, 2) }
  const rack = (sx, z0, z1, shelf) => {
    g.push(S(sx, 1)); gl.push(S(sx, 1))
    box(g, 0.99, 1.275, 2.895, 2.99, z0, z1, C.housing, 0.6)
    g.quadTo([0.989, 2.90, z0], [0.989, 2.985, z0], [0.989, 2.985, z1], [0.989, 2.90, z1], [-1, 0, 0], shelf ? C.strip : 0xffd27a, 0.4, shelf ? 0 : 4)   // bistro: a warm light band
    g.quadTo([1.05, 2.8935, z0 + 0.1], [1.13, 2.8935, z0 + 0.1], [1.13, 2.8935, z1 - 0.1], [1.05, 2.8935, z1 - 0.1], DN, shelf ? 0xe9e6dc : C.lamp, 0.5, shelf ? 0 : 2)
    if (shelf) {
      gl.quadTo([1.27, 3.03, z0], [0.80, 3.062, z0], [0.80, 3.062, z1], [1.27, 3.03, z1], UP, C.glass, 0.08, 0.3)
      g.cylAB([0.80, 3.07, z0], [0.80, 3.07, z1], 0.013, 0.013, C.alu, 0.35, 0, 8)
      for (let z = z0 + 0.04; z < z1 + 0.01; z += (z1 - z0 - 0.08) / Math.max(1, Math.round((z1 - z0) / 1.9))) {
        g.quadTo([1.27, 2.99, z], [0.80, 3.055, z], [0.80, 3.085, z], [1.27, 3.12, z], [0, 0, 1], C.housing, 0.6, 0)
        g.quadTo([1.27, 2.99, z + 0.016], [0.80, 3.055, z + 0.016], [0.80, 3.085, z + 0.016], [1.27, 3.12, z + 0.016], [0, 0, -1], C.housing, 0.6, 0)
        g.quadTo([1.27, 2.99, z], [0.80, 3.055, z], [0.80, 3.055, z + 0.016], [1.27, 2.99, z + 0.016], DN, C.housing, 0.6, 0)
      }
    }
    g.pop(); gl.pop()
  }
  const rackHi = P.stacks.length ? Math.min(...P.stacks.map(s => Math.min(s.za, s.zb))) - 0.02 : zHi - 0.05
  if (P.bar) { for (const sx of [1, -1]) { rack(sx, 2.80, zHi - 0.05, true); rack(sx, sx > 0 ? P.bar.zb + 0.05 : zLo + 0.05, 2.70, false) } }
  else for (const sx of [1, -1]) rack(sx, zLo + 0.05, rackHi, true)

  // ---- partitions, saloon door frames --------------------------------------------------------------------------------
  for (const d of P.sdoors) {
    const hw = d.w / 2 + 0.01, part = P.parts.find(p => p.z === d.z)
    if (part) { box(g, d.x + hw, 1.34, F, 3.47, d.z - 0.025, d.z + 0.025, C.part); box(g, -1.34, d.x - hw, F, 3.47, d.z - 0.025, d.z + 0.025, C.part) }
    box(g, d.x - hw, d.x + hw, F + DOORH, 3.47, d.z - 0.025, d.z + 0.025, C.part)
    for (const s of [1, -1]) box(g, d.x + s * hw, d.x + s * (hw + 0.03), F, F + DOORH + 0.03, d.z - 0.032, d.z + 0.032, C.frame, 0.45)
    box(g, d.x - hw - 0.03, d.x + hw + 0.03, F + DOORH, F + DOORH + 0.03, d.z - 0.032, d.z + 0.032, C.frame, 0.45)
    box(g, d.x - hw, d.x + hw, F - 0.001, F + 0.004, d.z - 0.03, d.z + 0.03, C.alu, 0.4)
    // towards the saloon: the operator's mark and the class; towards the vestibule: the class and the exit
    const sal = -d.ez, fs = sal > 0 ? 'z+' : 'z-', fv = sal > 0 ? 'z-' : 'z+'
    if (!d.mid) sign('obb', d.x + (part ? 0.86 : 0), F + (part ? 1.78 : DOORH + 0.2), d.z + sal * 0.026, 0.42, 0.09, fs)
    sign(P.cls === 1 ? 'one' : 'two', d.x, F + DOORH + 0.18, d.z - sal * 0.026, 0.12, 0.12, fv)
    if (!part && P.toilet?.big) { box(g, d.x + hw, P.toilet.x0 + 0.04, F, 3.47, d.z - 0.025, d.z + 0.025, C.part); box(g, -1.34, d.x - hw, F, 3.47, d.z - 0.025, d.z + 0.025, C.part) }
  }
  if (P.bar) { sign('bistro', 0.86, F + 1.78, 2.75 + 0.026, 0.46, 0.14, 'z+'); sign('obb', -0.86, F + 1.78, 2.75 - 0.026, 0.42, 0.09, 'z-') }

  // ---- cabinets, luggage stacks ----------------------------------------------------------------------------------------
  for (const c of P.cabinets) {
    const z0 = Math.min(c.za, c.zb), z1 = Math.max(c.za, c.zb), xa = Math.sign(c.x1) * Math.min(Math.abs(c.x0), Math.abs(c.x1)), sx = Math.sign(xa)
    box(g, xa, sx * 1.34, F, 3.47, z0, z1, C.lam, 0.6)
    for (let z = z0 + (z1 - z0) / 3; z < z1 - 0.1; z += (z1 - z0) / 3) box(g, xa - sx * 0.003, xa, F + 0.1, F + 2.0, z - 0.004, z + 0.004, C.dark)
    for (const y of [F + 0.1, F + 2.0]) box(g, xa - sx * 0.003, xa, y - 0.004, y + 0.004, z0 + 0.06, z1 - 0.06, C.dark)
    for (let k = 0; k < 3; k++) g.cyl(0.012, 0.008, 'x', xa - sx * 0.004, F + 1.05, z0 + (k + 0.5) * (z1 - z0) / 3 + 0.12, C.steel, 0.4, 0, 10)
  }
  for (const s of P.stacks) {
    const z0 = Math.min(s.za, s.zb), z1 = Math.max(s.za, s.zb), sx = Math.sign(s.x1), xa = sx * Math.min(Math.abs(s.x0), Math.abs(s.x1))
    box(g, xa, sx * 1.33, F, F + 2.06, z0, z0 + 0.03, C.part); box(g, xa, sx * 1.33, F + 2.03, F + 2.06, z0, z1, C.part)
    for (const y of [0.30, 0.92, 1.52]) {
      for (let k = 0; k < 5; k++) { const x = xa + sx * (0.06 + k * 0.165); g.cylAB([x, F + y, z0 + 0.03], [x, F + y, z1], 0.014, 0.014, C.dark, 0.5, 0, 6) }
      box(g, xa, sx * 1.30, F + y - 0.02, F + y + 0.012, z1 - 0.03, z1, C.alu, 0.4)
    }
    for (const z of [z0 + 0.045, z1 - 0.015]) g.cylAB([xa + sx * 0.015, F, z], [xa + sx * 0.015, F + 2.03, z], 0.016, 0.016, C.alu, 0.35, 0, 8)
  }

  // ---- vestibules: steps, grab poles, door buttons, the emergency brake ----------------------------------------------
  for (const ez of [1, -1]) for (const sx of [1, -1]) {
    g.push(S(sx, ez))
    const xo = xAt(0.88) - 0.012, z0 = Dr.z0, z1 = Dr.z1
    g.quadTo([1.10, 0.88, z0], [xo, 0.88, z0], [xo, 0.88, z1], [1.10, 0.88, z1], UP, C.tread, 0.8, 0)
    g.quadTo([0.85, 1.065, z0], [1.10, 1.065, z0], [1.10, 1.065, z1], [0.85, 1.065, z1], UP, C.tread, 0.8, 0)
    g.quadTo([1.10, 0.88, z0], [1.10, 0.88, z1], [1.10, 1.065, z1], [1.10, 1.065, z0], [1, 0, 0], C.dark, 0.8, 0)
    g.quadTo([0.85, 1.065, z0], [0.85, 1.065, z1], [0.85, F, z1], [0.85, F, z0], [1, 0, 0], C.dark, 0.8, 0)
    g.quadTo([xAt(0.75) - 0.05, 0.63, z0], [xAt(0.75) - 0.05, 0.63, z1], [xo, 0.88, z1], [xo, 0.88, z0], [1, 0, 0], C.dark, 0.8, 0)
    for (const [x, y] of [[xo - 0.05, 0.882], [1.05, 1.067], [0.80, F + 0.002]]) g.quadTo([x, y, z0], [x + 0.05, y, z0], [x + 0.05, y, z1], [x, y, z1], UP, C.yellow, 0.6, 0)
    for (const [z, n] of [[z0, 1], [z1, -1]]) {
      // the cheeks of the step well up to the lining, the grab pole
      g.quadTo([0.85, 0.86, z], [1.34, 0.86, z], [1.34, F, z], [0.85, F, z], [0, 0, n], C.dark, 0.8, 0)
      g.cylAB([1.17, 1.02, z + n * 0.085], [1.17, 2.72, z + n * 0.085], 0.017, 0.017, C.yellow, 0.4, 0, 8)
      for (const y of [1.02, 2.72]) g.cylAB([1.17, y, z + n * 0.085], [1.30, y, z + n * 0.085], 0.014, 0.014, C.yellow, 0.4, 0, 6)
    }
    // the pillar between the door and the end wall: button housing (its ring is in the lamps mesh)
    box(g, wall(2.35) - 0.026, wall(2.35) + 0.002, 2.26, 2.44, 12.655, 12.775, 0x3c3f43, 0.5)
    g.cyl(0.019, 0.006, 'x', wall(2.35) - 0.027, 2.35, 12.715, C.steel, 0.35, 0, 14)
    g.pop()
  }
  for (const ez of [1, -1]) {
    // one emergency brake per vestibule, on the end wall beside the gangway; a litter bin under it
    const x = -ez * 0.90, z = ez * (ZI - 0.001), face = ez > 0 ? 'z-' : 'z+'
    sign('notbremse', x, F + 1.86, z, 0.30, 0.15, face)
    box(g, x - 0.07, x + 0.07, F + 1.48, F + 1.74, z - ez * 0.03, z, C.red, 0.5)
    out.alarms.push({ x, y: F + 1.66, z: z - ez * 0.034, ez })
    box(g, x - 0.16, x + 0.16, F + 0.55, F + 0.95, z - ez * 0.14, z, C.stainless, 0.35)
    box(g, x - 0.11, x + 0.11, F + 0.86, F + 0.90, z - ez * 0.142, z - ez * 0.14, C.dark)
    sign('nosmoke', -x, F + 1.80, z, 0.12, 0.12, face)
  }

  // ---- fixed tables, benches -----------------------------------------------------------------------------------------
  for (const t of P.tables) {
    const xc = (t.x0 + t.x1) / 2, w = Math.abs(t.x1 - t.x0), sx = Math.sign(t.x1), y = F + (t.bistro ? 0.74 : 0.70)
    g.box(w, 0.032, t.d, xc, y, t.z, t.bistro ? C.bistroTop : C.table, t.bistro ? 0.35 : 0.5, 0, { r: 0.012 })
    box(g, t.x0 + sx * 0.004, t.x1 - sx * 0.02, y - 0.03, y - 0.016, t.z - t.d / 2 + 0.01, t.z + t.d / 2 - 0.01, C.rim, 0.5)
    g.cylAB([t.x0 + sx * 0.12, F, t.z], [t.x0 + sx * 0.12, y - 0.02, t.z], 0.028, 0.028, C.alu, 0.4, 0, 10)
    g.cyl(0.10, 0.012, 'y', t.x0 + sx * 0.12, F + 0.006, t.z, C.alu, 0.4, 0, 14)
    box(g, sx * (wall(y) - 0.02), t.x1, y - 0.05, y - 0.02, t.z - 0.05, t.z + 0.05, C.rim, 0.5)
  }
  for (const b of P.benches) {
    const xc = (b.x0 + b.x1) / 2, w = Math.abs(b.x1 - b.x0), f = b.f
    g.box(w, 0.12, 0.44, xc, F + 0.41, b.z + f * 0.24, C.bench, 0.5, 0, { r: 0.035 })
    g.box(w, 0.56, 0.11, xc, F + 0.74, b.z + f * 0.04, C.bench, 0.5, 0, { r: 0.035 })
    box(g, xc - w / 2 + 0.01, xc + w / 2 - 0.01, F, F + 0.36, b.z + f * 0.04, b.z + f * 0.42, C.benchBase, 0.7)
    box(g, xc - w / 2, xc + w / 2, F, F + 1.05, b.z - f * 0.03, b.z - f * 0.012, C.benchBase, 0.7)
    for (const s of [0.25, 0.75]) out.hits.push({ op: 'bench', pos: [b.x0 + (b.x1 - b.x0) * s, F + 0.62, b.z + f * 0.24], size: [w / 2 - 0.02, 0.5, 0.42], seat: { x: b.x0 + (b.x1 - b.x0) * s, z: b.z, f } })
  }

  // ---- the toilet ----------------------------------------------------------------------------------------------------------
  if (P.toilet) toilet(out, P.toilet, sign)
  if (P.bar) bistro(out, P.bar, sign)
  if (P.open) {
    // wheelchair and bicycle space: signs, a padded rest and two wheel channels on the wall, a call button
    const o = P.open, zc = (o.za + o.zb) / 2, xw = -wall(F + 1)
    // the pictograms on the window pillar nearest the middle of the space
    let zp = zc, best = 9
    for (let j = 0; j < T.n - 1; j++) { const m = (winZ(T, j)[0] + winZ(T, j + 1)[1]) / 2; if (Math.abs(m - zc) < best) { best = Math.abs(m - zc); zp = m } }
    sign('wheel', -wall(F + 1.62), F + 1.62, zp, 0.15, 0.15, 'x+'); sign('bike', -wall(F + 1.42), F + 1.42, zp, 0.15, 0.15, 'x+')
    g.box(0.07, 0.42, 0.50, xw + 0.04, F + 0.95, zc - 0.5, 0x2d3336, 0.8, 0, { r: 0.02 })
    for (const dz of [0.25, 0.75]) { box(g, xw, xw + 0.035, F + 0.2, F + 1.85, zc + dz - 0.03, zc + dz + 0.03, C.alu, 0.4); g.tube([[xw + 0.03, F + 1.8, zc + dz], [xw + 0.14, F + 1.82, zc + dz], [xw + 0.16, F + 1.72, zc + dz]], 0.012, C.dark, 0.5, 0, { radial: 6, seg: 8 }) }
    box(g, xw, xw + 0.5, F, F + 0.012, o.za + 0.1, o.zb - 0.1, 0x45484d, 0.7)
  }

  // ---- seat numbers on the rack, the passenger information screens, reading lamps of first class ------------------------
  for (const s of P.seats) {
    if (!s.win) continue
    const sx = Math.sign(s.x), mates = P.seats.filter(q => q.z === s.z && q.f === s.f && Math.sign(q.x) === sx).sort((a, b) => Math.abs(b.x) - Math.abs(a.x))
    const zc = s.z + s.f * 0.24, face = sx > 0 ? 'x-' : 'x+', x = sx * 0.9885
    mates.forEach((m, k) => {
      const dz = (mates.length === 1 ? 0 : (k ? 1 : -1) * 0.11) * (sx > 0 ? -1 : 1) * 1
      number(m.no, x, 2.944, zc + dz, 0.05, face, 0xf2f2ee)
    })
    sign('win', x, 2.944, zc - (sx > 0 ? -1 : 1) * 0.215, 0.04, 0.04, face, 0x9fa4a8)
  }
  const scr = P.bar ? [6.6] : [5.6, -3.9]
  for (const z of scr) {
    g.box(0.47, 0.345, 0.075, 0, 3.215, z, 0x1f2124, 0.45, 0, { r: 0.012 })
    for (const s of [1, -1]) g.cylAB([s * 0.17, 3.38, z], [s * 0.17, 3.41, z], 0.012, 0.012, 0x2a2c2f, 0.5, 0, 6)
    out.screens.push({ pos: [0, 3.215, z + 0.0385], w: 0.40, h: 0.30, face: 'z+' }, { pos: [0, 3.215, z - 0.0385], w: 0.40, h: 0.30, face: 'z-' })
  }
  if (P.cls === 1) for (const s of P.seats) out.lampsFirst.push({ x: Math.sign(s.x) * 1.09, y: 2.892, z: s.z + s.f * (Math.abs(s.x) > 0.9 ? 0.18 : 0.40), seat: s })
  return out

  // ======================================================================================================================
  function toilet(out, t, sign) {
    const ez = t.ez, zs = Math.min(t.za, t.zb), ze = Math.max(t.za, t.zb), th = 0.04
    const d0 = Math.min(...t.door), d1 = Math.max(...t.door), wx = t.wallX, H = F + 2.12
    // corridor wall with the door opening, the two end walls, the ceiling with its lamp, the floor
    box(g, wx, wx + th, F, 3.47, zs, d0, C.lam, 0.6); box(g, wx, wx + th, F, 3.47, d1, ze, C.lam, 0.6); box(g, wx, wx + th, F + DOORH, 3.47, d0, d1, C.lam, 0.6)
    for (const z of [d0, d1]) box(g, wx - 0.006, wx + th + 0.006, F, F + DOORH + 0.02, z - 0.012, z + 0.012, C.frame, 0.45)
    box(g, wx, 1.34, F, 3.47, zs, zs + th, C.lam, 0.6); box(g, wx, 1.34, F, 3.47, ze - th, ze, C.lam, 0.6)
    g.quadTo([wx, H, zs], [1.33, H, zs], [1.33, H, ze], [wx, H, ze], DN, C.ceil, 0.7, 0)
    const zm = (zs + ze) / 2, xm = (wx + 1.32) / 2
    g.quadTo([xm - 0.14, H - 0.002, zm - 0.22], [xm + 0.14, H - 0.002, zm - 0.22], [xm + 0.14, H - 0.002, zm + 0.22], [xm - 0.14, H - 0.002, zm + 0.22], DN, C.lamp, 0.5, 2)
    g.quadTo([wx + th, F + 0.003, zs + th], [1.33, F + 0.003, zs + th], [1.33, F + 0.003, ze - th], [wx + th, F + 0.003, ze - th], UP, 0x55595e, 0.5, 0)
    // the photograph on the outer wall and behind the bowl
    const xw = wall(F + 1) - 0.002, zb = ez > 0 ? ze - th : zs + th, za = ez > 0 ? zs + th : ze - th       // zb: the vestibule end (bowl), za: the saloon end (basin)
    sign('mural', xw, F + 1.06, zm, ze - zs - 2 * th, 2.12, 'x-')
    sign('mural', xm + th / 2, F + 1.06, zb, 1.32 - wx - th, 2.12, ez > 0 ? 'z-' : 'z+')
    // outside: the WC sign beside the door, towards the corridor
    sign('wc', wx - 0.001, F + 1.62, (ez > 0 ? d0 : d1) - ez * 0.16, 0.13, 0.13, 'x-')
    // bowl: stainless pedestal against the vestibule-end wall, white seat ring; the lid is a moving part
    const bx0 = t.big ? 0.80 : 0.88, bz = zb - ez * 0.34
    g.box(0.36, 0.40, 0.56, bx0, F + 0.20, zb - ez * 0.29, C.stainless, 0.3, 0, { r: 0.05 })
    g.torus(0.165, 0.04, 'y', bx0, F + 0.415, bz, C.white, 0.35, 0, 20, 8)
    g.cyl(0.14, 0.01, 'y', bx0, F + 0.39, bz, 0x2b2e31, 0.3, 0, 16)
    box(g, bx0 - 0.2, bx0 + 0.2, F + 0.40, F + 0.92, zb - ez * 0.10, zb, C.lam, 0.6)
    out.toilet = { lid: { x: bx0, y: F + 0.455, z: bz + ez * 0.17, ez }, t }
    g.cyl(0.035, 0.016, 'z', bx0, F + 1.08, zb - ez * 0.008, 0x1b3f94, 0.4, 0, 16)
    out.hits.push({ op: 'flush', pos: [bx0, F + 1.08, zb - ez * 0.03], size: [0.12, 0.12, 0.08] })
    sign('flush', bx0, F + 1.25, zb - ez * 0.002, 0.13, 0.10, ez > 0 ? 'z-' : 'z+')
    out.hits.push({ op: 'lid', pos: [bx0, F + 0.52, bz], size: [0.40, 0.30, 0.44] })
    // paper, grab rail, coat hook
    g.cyl(0.055, 0.12, 'z', xw - 0.07, F + 0.72, bz - ez * 0.42, C.white, 0.9, 0, 12); g.cyl(0.012, 0.16, 'z', xw - 0.07, F + 0.72, bz - ez * 0.42, C.stainless, 0.3, 0, 8)
    g.tube([[xw - 0.005, F + 0.86, bz - ez * 0.55], [xw - 0.07, F + 0.86, bz - ez * 0.52], [xw - 0.07, F + 0.86, bz + ez * 0.1], [xw - 0.005, F + 0.86, bz + ez * 0.13]], 0.016, C.stainless, 0.3, 0, { radial: 8, seg: 16, straight: true })
    g.cyl(0.012, 0.05, 'x', wx + th + 0.025, F + 1.72, zm, C.stainless, 0.3, 0, 8)
    // wash basin at the saloon end, on the outer wall: trough, cabinet with the bin flap, the panel with the two
    // buttons (blue: water, orange: warm air), mirror, soap
    const z0 = za + ez * 0.06, z1 = za + ez * 0.72, zc = (z0 + z1) / 2
    box(g, xw - 0.34, xw, F, F + 0.80, z0, z1, C.lam, 0.6)
    g.box(0.34, 0.07, Math.abs(z1 - z0), xw - 0.17, F + 0.835, zc, C.stainless, 0.28, 0, { r: 0.012 })
    box(g, xw - 0.30, xw - 0.05, F + 0.868, F + 0.872, zc - 0.2, zc + 0.2, 0x4d5154, 0.25)
    box(g, xw - 0.345, xw - 0.34, F + 0.40, F + 0.62, zc - 0.13, zc + 0.13, C.stainless, 0.35)
    box(g, xw - 0.10, xw, F + 0.87, F + 1.14, z0, z1, 0xb9bdbf, 0.5)
    g.tube([[xw - 0.10, F + 0.98, zc], [xw - 0.17, F + 0.985, zc], [xw - 0.19, F + 0.95, zc]], 0.013, C.stainless, 0.25, 0, { radial: 8, seg: 8 })
    g.cyl(0.032, 0.012, 'x', xw - 0.105, F + 1.07, zc - 0.11, 0x1f5fb8, 0.4, 0, 16); g.cyl(0.032, 0.012, 'x', xw - 0.105, F + 1.07, zc + 0.11, 0xd96a1c, 0.4, 0, 16)
    g.quadTo([xw - 0.012, F + 1.18, z0 + ez * 0.03], [xw - 0.012, F + 1.18, z1 - ez * 0.03], [xw - 0.012, F + 1.86, z1 - ez * 0.03], [xw - 0.012, F + 1.86, z0 + ez * 0.03], [-1, 0, 0], 0x93a3a8, 0.06, 0)
    box(g, xw - 0.008, xw, F + 1.16, F + 1.88, Math.min(z0, z1) + 0.01, Math.max(z0, z1) - 0.01, 0xb9bdbf, 0.4)
    g.box(0.07, 0.16, 0.09, xw - 0.04, F + 1.22, z1 + ez * 0.14, C.stainless, 0.3, 0, { r: 0.01 })
    out.toilet.tap = { x: xw - 0.19, y: F + 0.94, z: zc }
    out.toilet.mirror = { x: xw - 0.016, y0: F + 1.2, y1: F + 1.84, z0, z1 }
    out.hits.push({ op: 'tap', pos: [xw - 0.11, F + 1.07, zc - 0.11], size: [0.08, 0.1, 0.1] }, { op: 'dryer', pos: [xw - 0.11, F + 1.07, zc + 0.11], size: [0.08, 0.1, 0.1] },
      { op: 'soap', pos: [xw - 0.04, F + 1.22, z1 + ez * 0.14], size: [0.1, 0.18, 0.12] })
    if (t.big) {
      for (const s of [1, -1]) g.tube([[bx0 + s * 0.34, F + 0.80, zb - ez * 0.02], [bx0 + s * 0.34, F + 0.80, zb - ez * 0.62], [bx0 + s * 0.34, F + 0.62, zb - ez * 0.62], [bx0 + s * 0.34, F + 0.62, zb - ez * 0.02]], 0.016, 0x1f5fb8, 0.4, 0, { radial: 8, seg: 12, straight: true })
    }
  }

  function bistro(out, b, sign) {
    // after Railjet_Speisewagen_Innen and RR25733: a white counter with a rounded end and a dark worktop, the galley
    // wall behind the staff aisle (base units, coffee machine, open shelves, a glass-door fridge, the menu board),
    // standing tables with a foot rail on the other wall
    const z0 = b.za, z1 = b.zb, yc = F + b.top, top = 0x2f3236, xm = (b.xf + b.xc) / 2
    const cf = 0x353c47, yb = yc - 0.36
    box(g, b.xf, b.xc, F, yb, z0, z1 - 0.23, cf, 0.45); box(g, b.xf, b.xc, yb, yc - 0.04, z0, z1 - 0.23, C.counter, 0.5)
    g.cyl(0.23, yb - F, 'y', b.xf + 0.23, F + (yb - F) / 2, z1 - 0.23, cf, 0.45, 0, 22); g.cyl(0.23, yc - 0.04 - yb, 'y', b.xf + 0.23, (yb + yc - 0.04) / 2, z1 - 0.23, C.counter, 0.5, 0, 22)
    g.box(b.xc - b.xf + 0.06, 0.04, z1 - z0 - 0.23, xm - 0.01, yc - 0.02, (z0 + z1 - 0.23) / 2, top, 0.3, 0, { r: 0.012 })
    g.cyl(0.26, 0.04, 'y', b.xf + 0.23, yc - 0.02, z1 - 0.23, top, 0.3, 0, 22)
    box(g, b.xf - 0.006, b.xf, F, F + 0.10, z0, z1 - 0.3, 0x55585c, 0.4)
    g.tube([[b.xf - 0.10, F + 0.17, z0 + 0.15], [b.xf - 0.10, F + 0.17, z1 - 0.4]], 0.017, C.steel, 0.3, 0, { radial: 8, seg: 2, straight: true })
    for (const z of [z0 + 0.3, (z0 + z1) / 2, z1 - 0.55]) g.cylAB([b.xf - 0.10, F + 0.17, z], [b.xf, F + 0.12, z], 0.011, 0.011, C.steel, 0.3, 0, 6)
    sign('bistro', b.xf, yc - 0.20, (z0 + z1) / 2 - 0.2, 0.62, 0.19, 'x-')
    // glass display with cakes and rolls at the far end of the counter; the till; the bell; the two clear places
    const dz0 = z0 + 0.12, dz1 = Math.min(b.wine[1], b.iceCream[1]) - 0.32
    box(g, b.xf + 0.05, b.xc - 0.03, yc, yc + 0.02, dz0, dz1, 0xd9d6cc, 0.5); box(g, b.xf + 0.05, b.xc - 0.03, yc + 0.19, yc + 0.20, dz0, dz1, C.alu, 0.4)
    for (const x of [b.xf + 0.05, b.xc - 0.03]) gl.quadTo([x, yc, dz0], [x, yc, dz1], [x, yc + 0.36, dz1], [x, yc + 0.36, dz0], [1, 0, 0], C.glass, 0.06, 0.14)
    gl.quadTo([b.xf + 0.05, yc + 0.36, dz0], [b.xc - 0.03, yc + 0.36, dz0], [b.xc - 0.03, yc + 0.36, dz1], [b.xf + 0.05, yc + 0.36, dz1], UP, C.glass, 0.06, 0.14)
    for (const z of [dz0, dz1]) gl.quadTo([b.xf + 0.05, yc, z], [b.xc - 0.03, yc, z], [b.xc - 0.03, yc + 0.36, z], [b.xf + 0.05, yc + 0.36, z], [0, 0, 1], C.glass, 0.06, 0.2)
    for (let k = 0; k < 5; k++) {
      const z = dz0 + 0.12 + k * (dz1 - dz0 - 0.24) / 4
      g.cyl(0.07, 0.035, 'y', xm - 0.07, yc + 0.04, z, [0x7a4a22, 0xd9c79a, 0x9a3a2a][k % 3], 0.8, 0, 14); g.box(0.10, 0.045, 0.07, xm + 0.09, yc + 0.045, z, 0xc79a52, 0.8, 0, { r: 0.02 })
      g.box(0.11, 0.04, 0.08, xm, yc + 0.225, z, [0xcaa45a, 0x8a5a2a][k % 2], 0.8, 0, { r: 0.018 })
    }
    g.box(0.24, 0.10, 0.28, xm + 0.04, yc + 0.05, z1 - 1.05, 0x2a2c2f, 0.4, 0, { r: 0.01 })
    g.box(0.02, 0.19, 0.24, xm + 0.10, yc + 0.20, z1 - 1.05, 0x1b1c1e, 0.2, 0, { r: 0.004, rz: 0.25 })
    const bell = [b.xf + 0.16, yc + 0.03, z1 - 0.62]
    g.sphere(0.04, bell[0], yc, bell[2], 0xb9a24a, 0.25, 0, 12); g.cyl(0.008, 0.03, 'y', bell[0], yc + 0.045, bell[2], 0x2a2c2f, 0.4, 0, 8)
    out.hits.push({ op: 'bell', pos: bell, size: [0.12, 0.12, 0.12] })
    out.bar = { wine: [b.wine[0], yc, b.wine[1]], iceCream: [b.iceCream[0], yc, b.iceCream[1]] }
    // the galley wall: base units with a steel worktop, the fridge, the coffee machine, shelves, upper cupboards
    const fr = z0 + 0.64, gy = F + 0.92
    box(g, b.xs, 1.34, F, gy - 0.03, fr, z1, C.lam, 0.5); g.box(1.34 - b.xs + 0.03, 0.03, z1 - fr, (b.xs + 1.34) / 2 - 0.015, gy - 0.015, (fr + z1) / 2, C.stainless, 0.28, 0, { r: 0.006 })
    for (let k = 1; k < 5; k++) { const z = fr + k * (z1 - fr) / 5; box(g, b.xs - 0.003, b.xs, F + 0.08, gy - 0.06, z - 0.003, z + 0.003, C.dark); box(g, b.xs - 0.02, b.xs, gy - 0.16, gy - 0.14, z - 0.26, z - 0.06, C.steel, 0.3) }
    box(g, b.xs, 1.34, F, F + 2.05, z0, fr, 0x2c2e31, 0.5)
    box(g, b.xs - 0.012, b.xs, F + 0.08, F + 1.98, z0 + 0.03, fr - 0.03, 0x101113, 0.3)
    gl.quadTo([b.xs - 0.016, F + 0.10, z0 + 0.05], [b.xs - 0.016, F + 0.10, fr - 0.05], [b.xs - 0.016, F + 1.96, fr - 0.05], [b.xs - 0.016, F + 1.96, z0 + 0.05], [-1, 0, 0], C.glass, 0.05, 0.22)
    g.cylAB([b.xs - 0.04, F + 0.9, fr - 0.07], [b.xs - 0.04, F + 1.3, fr - 0.07], 0.01, 0.01, C.steel, 0.3, 0, 6)
    const bottle = (x, y, z, c, h = 0.27) => { g.cyl(0.033, h * 0.6, 'y', x, y + h * 0.3, z, c, 0.2, 0, 8); g.cylAB([x, y + h * 0.6, z], [x, y + h * 0.76, z], 0.033, 0.012, c, 0.2, 0, 8); g.cyl(0.012, h * 0.24, 'y', x, y + h * 0.88, z, c, 0.2, 0, 6) }
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) bottle(b.xs + 0.05, F + 0.20 + r * 0.44, z0 + 0.14 + k * 0.12, [0x2e5b33, 0xb9c4c8, 0x7a2a1c, 0xc9b25a][(r + k) % 4])
    const zc = fr + 0.55
    g.box(0.26, 0.44, 0.40, b.xs + 0.17, gy + 0.22, zc, 0x9da2a6, 0.3, 0, { r: 0.015 }); box(g, b.xs + 0.035, b.xs + 0.04, gy + 0.26, gy + 0.38, zc - 0.14, zc + 0.14, C.dark, 0.2)
    for (const dz of [-0.08, 0.08]) { g.cyl(0.012, 0.07, 'y', b.xs + 0.02, gy + 0.17, zc + dz, C.steel, 0.3, 0, 8); g.cyl(0.034, 0.06, 'y', b.xs + 0.02, gy + 0.03, zc + dz, C.white, 0.4, 0, 10) }
    box(g, b.xs + 0.0, b.xs + 0.20, gy, gy + 0.012, zc - 0.2, zc + 0.2, 0x3a3d40, 0.4)
    for (let k = 0; k < 6; k++) g.cyl(0.034, 0.085, 'y', b.xs + 0.14, gy + 0.043, zc + 0.44 + k * 0.085, C.white, 0.4, 0, 10)
    for (const y of [1.42, 1.72]) {
      box(g, b.xs + 0.06, 1.34, F + y, F + y + 0.02, fr, z1, C.lam, 0.5)
      for (let k = 0; k < 14; k++) { const z = fr + 0.12 + k * (z1 - fr - 0.24) / 13; if (y < 1.5) bottle(b.xs + 0.17, F + y + 0.02, z, [0x2e5b33, 0x6b3a1c, 0x8fa3a8, 0xc9b25a][k % 4], 0.26); else g.cyl(0.03, 0.10, 'y', b.xs + 0.17, F + y + 0.07, z, 0xcfd6d8, 0.15, 0, 8) }
    }
    box(g, b.xs + 0.06, 1.34, F + 2.0, 3.47, z0, z1, C.lam, 0.5); box(g, 1.30, 1.34, gy, F + 2.0, fr, z1, 0xbfc3c4, 0.4)
    g.quadTo([b.xs + 0.10, F + 1.995, fr + 0.1], [1.25, F + 1.995, fr + 0.1], [1.25, F + 1.995, z1 - 0.1], [b.xs + 0.10, F + 1.995, z1 - 0.1], DN, C.lamp, 0.5, 2)
    box(g, b.xf, 1.34, F, 3.47, z0 - 0.04, z0, C.part)
    sign('prices', b.xs + 0.058, F + 2.24, (fr + z1) / 2, 0.60, 0.43, 'x-')
    // the other wall: two standing tables on the wall with a rail to lean on and a foot rail
    const xw = -wall(F + 1)
    for (const z of [z0 + 0.95, z1 - 0.85]) {
      g.cyl(0.25, 0.035, 'y', xw + 0.25, F + 1.07, z, top, 0.3, 0, 24)
      g.cylAB([xw + 0.25, F, z], [xw + 0.25, F + 1.05, z], 0.03, 0.03, C.alu, 0.4, 0, 10); g.cyl(0.15, 0.012, 'y', xw + 0.25, F + 0.006, z, C.alu, 0.4, 0, 14)
    }
    g.tube([[xw + 0.06, F + 0.2, z0 + 0.3], [xw + 0.06, F + 0.2, z1 - 0.3]], 0.016, C.steel, 0.3, 0, { radial: 8, seg: 2, straight: true })
    g.tube([[xw + 0.05, F + 0.95, z0 + 0.3], [xw + 0.05, F + 0.95, z1 - 0.3]], 0.016, C.steel, 0.3, 0, { radial: 8, seg: 2, straight: true })
    for (const z of [z0 + 0.3, (z0 + z1) / 2, z1 - 0.3]) for (const y of [0.2, 0.95]) g.cylAB([xw, F + y, z], [xw + 0.06, F + y, z], 0.011, 0.011, C.steel, 0.3, 0, 6)
  }
}

/** the inside lining of the four outside door leaves, in one geometry: pbr.y = 1..4 says which leaf a vertex rides with */
export function doorLiningGeo() {
  const g = new Geo(), Dr = D.DOOR, w = Dr.win, th = 0.049
  const ys = [0.63, 0.88, 1.15, w.y0, w.y1, 3.10], z0 = Dr.z0 + 0.006, z1 = Dr.z1 - 0.006
  const zw = (Dr.z0 + Dr.z1) / 2 + 0.06, za = zw - w.w / 2 - 0.012, zb = zw + w.w / 2 + 0.012
  let code = 1
  for (const sx of [1, -1]) for (const ez of [1, -1]) {
    const m = code++, tagc = (c, r = 0.7) => ({ c, r, m })
    g.push(S(sx, ez))
    skin(g, ys.map(y => ({ x: xAt(y) - th, y })), null, [z0, za, zb, z1], (y, z) => (z > za && z < zb && y > w.y0 && y < w.y1) ? null : tagc(y < F + 0.02 ? 0x8f9396 : 0xcfd1cf), true)
    // the frame of the pane, the kick plate, the handle bar across the leaf
    for (const [a, b] of [[za - 0.02, za], [zb, zb + 0.02]]) rectAt(g, xAt(1.9) - th - 0.003, a, b, w.y0 - 0.02, w.y1 + 0.02, tagc(0x2c2e30, 0.6))
    for (const [a, b] of [[w.y0 - 0.02, w.y0], [w.y1, w.y1 + 0.02]]) rectAt(g, xAt(1.9) - th - 0.003, za, zb, a, b, tagc(0x2c2e30, 0.6))
    rectAt(g, xAt(1.4) - th - 0.003, z0 + 0.03, z1 - 0.03, F + 0.03, F + 0.24, tagc(0x9a9fa3, 0.35))
    g.pop()
  }
  return g
}
/** a rectangle facing -X at x (frame of the +X side), z0..z1, y0..y1, with its code in pbr.y */
function rectAt(g, x, z0, z1, y0, y1, t) { g.quadTo([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [-1, 0, 0], t.c, t.r, t.m) }

// ---- moving parts (each its own small mesh, built about its own origin) ---------------------------------------------------
/** sliding glass leaf: origin at the middle of its foot, in the XY plane; pbr.y = opacity */
export function slidingLeafGeo(w, h = DOORH) {
  const g = new Geo()
  g.quadTo([-w / 2, 0.02, 0], [w / 2, 0.02, 0], [w / 2, h, 0], [-w / 2, h, 0], [0, 0, 1], 0xb9d6cc, 0.06, 0.10)
  for (const y of [0.92, 1.10, 1.28, 1.46]) g.quadTo([-w / 2 + 0.02, y, 0.001], [w / 2 - 0.02, y, 0.001], [w / 2 - 0.02, y + 0.09, 0.001], [-w / 2 + 0.02, y + 0.09, 0.001], [0, 0, 1], 0xf2f4f3, 0.6, 0.5)
  for (const [y0, y1] of [[0, 0.07], [h - 0.05, h]]) bx(g, w, y1 - y0, 0.022, 0, (y0 + y1) / 2, 0, C.frame, 0.4, 1)
  for (const s of [1, -1]) bx(g, 0.022, h, 0.022, s * (w / 2 - 0.011), h / 2, 0, C.frame, 0.4, 1)
  for (const s of [1, -1]) g.tube([[-w / 2 + 0.07, 0.95, s * 0.011], [-w / 2 + 0.07, 0.95, s * 0.05], [-w / 2 + 0.07, 1.35, s * 0.05], [-w / 2 + 0.07, 1.35, s * 0.011]], 0.011, C.steel, 0.3, 1, { radial: 6, seg: 10, straight: true })
  return g
}
/** toilet door: laminate leaf in the YZ plane (origin at the middle of its foot), lever handle on both faces, lock knob inside (+X) */
export function toiletLeafGeo(w) {
  const g = new Geo()
  g.box(0.03, DOORH, w, 0, DOORH / 2, 0, 0xc9cccb, 0.55, 0, { r: 0.006 })
  for (const s of [1, -1]) {
    bx(g, 0.006, 0.18, 0.05, s * 0.018, 1.05, -w / 2 + 0.07, C.stainless, 0.3)
    g.tube([[s * 0.02, 1.08, -w / 2 + 0.07], [s * 0.055, 1.08, -w / 2 + 0.07], [s * 0.055, 1.08, -w / 2 + 0.19]], 0.011, C.stainless, 0.3, 0, { radial: 6, seg: 8, straight: true })
  }
  g.cyl(0.022, 0.02, 'x', 0.025, 0.96, -w / 2 + 0.07, C.stainless, 0.3, 0, 12); bx(g, 0.02, 0.012, 0.05, 0.035, 0.96, -w / 2 + 0.07, C.stainless, 0.3)
  bx(g, 0.004, 0.035, 0.07, -0.017, 0.96, -w / 2 + 0.07, 0x26282b, 0.4)
  return g
}
/** toilet lid: hinge along X through the origin, lying forward along +Z when shut */
export function lidGeo() {
  const g = new Geo()
  g.cyl(0.19, 0.018, 'y', 0, 0.012, 0.185, C.white, 0.35, 0, 20)
  bx(g, 0.16, 0.02, 0.03, 0, 0.012, 0.005, C.white, 0.4)
  return g
}
/** emergency brake handle: pivot at the origin, hanging down, pulled towards +Z */
export function alarmHandleGeo() {
  const g = new Geo()
  g.tube([[-0.045, -0.02, 0.012], [-0.045, -0.13, 0.03], [0.045, -0.13, 0.03], [0.045, -0.02, 0.012]], 0.0095, C.red, 0.4, 0, { radial: 8, seg: 12, straight: true })
  g.cyl(0.014, 0.11, 'x', 0, -0.13, 0.03, C.red, 0.45, 0, 10)
  return g
}
