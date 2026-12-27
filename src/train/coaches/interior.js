// Coach interiors, seen through the windows and the open doors only: linings, floor, ceiling with its lamp rows,
// luggage racks, partitions, vestibules with their steps, and the seating (p_economy, s_first, r_bistro in
// out/coaches/ref). The first indices of the geometry are the coarse part that stays drawn at any distance.
// Vertex attribute pbr = (roughness, lamp flag): see makeInterior() in kit.js.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { Geo, mat4, D, TYPES, winZ, xAt, skin, bx } from './kit.js'

const F = D.FLOOR, S = (sx, ez) => new THREE.Matrix4().makeScale(sx, 1, ez)
const C = {
  wall: 0xb7bab8, dado: 0xa3a7a6, ceil: 0xcdcfcc, floor: 0x2f3236, lamp: 0xfff2dc, dark: 0x1b1c1e, rack: 0xaab0b0, part: 0xc0c3c1,
  seat2: 0x24312e, head2: 0xb3b8b1, seat1: 0x5f5c5a, head1: 0xa81717, arm: 0x121213, base: 0x3a3c3f, bench: 0xae2a1c, table: 0x2a2c2f, rim: 0xbfc2c0,
  tread: 0x27282a, yellow: 0xd9a90a, steel: 0xb9bcc0,
}
const look = (c, r = 0.85) => ({ c, r, m: 0 })

// ---- seats ----------------------------------------------------------------------------------------------------------
const PROF = [[0.46, 0.32], [0.48, 0.40], [0.44, 0.45], [0.06, 0.43], [0.03, 0.62], [-0.02, 0.95], [-0.045, 1.18], [-0.10, 1.20], [-0.145, 1.17], [-0.12, 0.90], [-0.06, 0.45], [-0.04, 0.30]]
function seatTemplate(w, sc = 1) {
  const shape = new THREE.Shape(PROF.map(p => new THREE.Vector2(p[0] * sc, p[1])))
  let g = new THREE.ExtrudeGeometry(shape, { depth: w - 0.024, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, bevelOffset: -0.012, curveSegments: 4 })
  g.deleteAttribute('uv')
  const g2 = toCreasedNormals(g, 0.6); if (g2 !== g) g.dispose(); g = g2
  // shape (u forward, v up), extrusion across the width -> seat frame: +Z forward, X across, origin on the floor
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(w / 2 - 0.012, 0, 0))
  return g
}
function seater(g, style) {
  const first = style === 1, w = first ? 0.52 : 0.445, sc = first ? 1.06 : 1, tpl = seatTemplate(w, sc)
  const col = first ? C.seat1 : C.seat2, head = first ? C.head1 : C.head2, rough = first ? 0.55 : 0.95
  /** one seat: centre x, hinge line z, facing f (+1 = towards +Z) */
  return (x, z, f) => {
    const M = mat4(x, F, z, 0, f > 0 ? 0 : Math.PI, 0)
    g.add(tpl.clone(), col, rough, 0, M)
    g.push(M)
    // headrest cover: front and top of the headrest
    const hw = first ? 0.17 : 0.12, y0 = first ? 1.06 : 0.98
    g.quadTo([-hw, y0, (-0.02 - (y0 - 0.95) * 0.109) * sc + 0.006], [hw, y0, (-0.02 - (y0 - 0.95) * 0.109) * sc + 0.006], [hw, 1.185, -0.045 * sc + 0.006], [-hw, 1.185, -0.045 * sc + 0.006], [0, 0, 1], head, 0.9, 0)
    g.quadTo([-hw, 1.186, -0.04 * sc], [hw, 1.186, -0.04 * sc], [hw, 1.206, -0.10 * sc], [-hw, 1.206, -0.10 * sc], [0, 1, 0], head, 0.9, 0)
    g.pop()
  }
}
function seating(g, type) {
  const put2 = seater(g, 2), put1 = seater(g, 1)
  const arm = (x, z, f) => bx(g, 0.05, 0.035, 0.34, x, F + 0.63, z + f * 0.22, C.arm, 0.6)
  const base = (x0, x1, z, f) => bx(g, Math.abs(x1 - x0), 0.27, 0.30, (x0 + x1) / 2, F + 0.165, z + f * 0.22, C.base, 0.7)
  const table = (x0, x1, z, d = 0.46) => {
    bx(g, Math.abs(x1 - x0), 0.03, d, (x0 + x1) / 2, F + 0.735, z, C.table, 0.5)
    bx(g, Math.abs(x1 - x0) + 0.012, 0.022, d + 0.012, (x0 + x1) / 2, F + 0.728, z, C.rim, 0.6)
    bx(g, 0.06, 0.72, 0.06, x0 + Math.sign(x0) * 0.0 + (x1 - x0) * 0.25, F + 0.36, z, C.base, 0.6)
  }
  const row2 = (z, f) => {
    for (const s of [1, -1]) {
      put2(s * 0.57, z, f); put2(s * 1.04, z, f)
      arm(s * 0.335, z, f); arm(s * 0.805, z, f); base(s * 0.36, s * 1.25, z, f)
    }
  }
  const row1 = (z, f) => {
    put1(0.92, z, f); put1(-0.39, z, f); put1(-0.95, z, f)
    for (const x of [0.63, 1.21, -0.10, -0.67]) arm(x, z, f)
    base(0.70, 1.15, z, f); base(-0.17, -1.17, z, f)
  }
  if (type === 'B') {
    const p = 0.94
    for (let k = 0; k < 10; k++) { row2(9.79 - k * p, -1); row2(-8.59 + k * p, 1) }
    const zm = (9.79 - 9 * p + -8.59 + 9 * p) / 2
    table(0.40, 1.26, zm); table(-0.40, -1.26, zm)
    // luggage stack beside the vestibule at the display end
    for (const s of [1, -1]) {
      for (const y of [0.42, 1.0, 1.58]) bx(g, 0.78, 0.03, 1.15, s * 0.89, F + y, 10.66, C.rim, 0.6)
      for (const z of [10.10, 11.22]) g.cylAB([s * 0.52, F, z], [s * 0.52, F + 1.9, z], 0.02, 0.02, C.steel, 0.35, 0, 6)
    }
  } else if (type === 'A') {
    const p = 1.04
    for (let k = 0; k < 10; k++) { row1(9.99 - k * p, -1); row1(-10.39 + k * p, 1) }
    const zm = (9.99 - 9 * p + -10.39 + 9 * p) / 2
    table(0.62, 1.26, zm, 0.5); table(-0.12, -1.26, zm, 0.5)
  } else {
    // first class at the display end, the bistro in the middle, bar and galley at the far end
    const p = 1.04
    for (let k = 0; k < 7; k++) row1(9.99 - k * p, -1)
    for (const s of [1, -1]) bx(g, 0.86, 2.0, 0.04, s * 0.86, F + 1.0, 2.75, C.part, 0.6)
    const bench = (x0, x1, z, f) => {
      const xc = (x0 + x1) / 2, w = Math.abs(x1 - x0)
      g.box(w, 0.13, 0.42, xc, F + 0.42, z + f * 0.23, C.bench, 0.9, 0, { r: 0.03 })
      g.box(w, 0.50, 0.10, xc, F + 0.72, z + f * 0.03, C.bench, 0.9, 0, { r: 0.03 })
      bx(g, w, 0.36, 0.34, xc, F + 0.18, z + f * 0.21, C.table, 0.7)
      bx(g, w + 0.02, 0.62, 0.03, xc, F + 0.64, z - f * 0.035, C.table, 0.7)
    }
    for (let k = 0; k < 4; k++) {
      const zt = 1.55 - k * 1.9
      table(0.36, 1.26, zt, 0.62); bench(0.34, 1.27, zt + 0.78, -1); bench(0.34, 1.27, zt - 0.78, 1)
      table(-0.82, -1.26, zt, 0.50); bench(-0.80, -1.27, zt + 0.72, -1); bench(-0.80, -1.27, zt - 0.72, 1)
    }
    bx(g, 0.72, 1.02, 3.3, 0.92, F + 0.51, -8.35, C.table, 0.6); bx(g, 0.80, 0.04, 3.36, 0.90, F + 1.04, -8.35, C.rim, 0.4)
    bx(g, 0.34, 0.9, 3.3, 1.11, F + 2.0 - 0.35, -8.35, C.part, 0.6)
    bx(g, 0.26, 0.04, 3.3, -1.15, F + 1.05, -8.35, C.rim, 0.5)
    for (let k = 0; k < 4; k++) g.cylAB([-1.10, F, -9.6 + k * 0.85], [-1.10, F + 1.04, -9.6 + k * 0.85], 0.025, 0.025, C.steel, 0.35, 0, 6)
  }
}

/** type: 'B' | 'A' | 'AR'. glass: the type's glazing Geo, gets the vestibule partition doors. -> { geo, coarse } */
export function buildInterior(type, glass) {
  const T = TYPES[type], W = D.WIN, Dr = D.DOOR, g = new Geo(), ZI = D.ZE - 0.06, ZP = 11.30
  const up = [0, 1, 0], dn = [0, -1, 0]
  // floor: full width in the saloon, cut back for the step wells at the doors
  g.quadTo([-1.31, F, -Dr.z0], [1.31, F, -Dr.z0], [1.31, F, Dr.z0], [-1.31, F, Dr.z0], up, C.floor, 0.95, 0)
  for (const ez of [1, -1]) {
    g.quadTo([-0.85, F, ez * Dr.z0], [0.85, F, ez * Dr.z0], [0.85, F, ez * Dr.z1], [-0.85, F, ez * Dr.z1], up, C.tread, 0.8, 0)
    g.quadTo([-1.31, F, ez * Dr.z1], [1.31, F, ez * Dr.z1], [1.31, F, ez * ZI], [-1.31, F, ez * ZI], up, C.tread, 0.8, 0)
    // end wall with the gangway door, vestibule partition (the glazed door goes to the glass mesh)
    g.quadTo([-1.31, F, ez * ZI], [1.31, F, ez * ZI], [1.31, 3.46, ez * ZI], [-1.31, 3.46, ez * ZI], [0, 0, -ez], C.wall, 0.8, 0)
    g.quadTo([-0.45, F, ez * (ZI - 0.004)], [0.45, F, ez * (ZI - 0.004)], [0.45, 3.25, ez * (ZI - 0.004)], [-0.45, 3.25, ez * (ZI - 0.004)], [0, 0, -ez], 0x3b3e42, 0.6, 0)
    for (const s of [1, -1]) bx(g, 0.88, 2.2, 0.05, s * 0.86, F + 1.1, ez * ZP, C.part, 0.7)
    bx(g, 0.86, 0.26, 0.05, 0, 3.32, ez * ZP, C.part, 0.7)
    glass.quadTo([-0.43, F, ez * ZP], [0.43, F, ez * ZP], [0.43, 3.19, ez * ZP], [-0.43, 3.19, ez * ZP], [0, 0, 1], 0xffffff, 1, 0)
    g.quadTo([-0.15, 3.44, ez * 11.89], [0.15, 3.44, ez * 11.89], [0.15, 3.44, ez * 12.19], [-0.15, 3.44, ez * 12.19], dn, C.lamp, 0.5, 2)
  }
  // side linings with the window openings, reveals, ceiling
  const lin = [F, W.y0, W.y1, 3.06].map(y => ({ x: xAt(y) - 0.09, y }))
  const zset = new Set([-ZI, -Dr.z1, -Dr.z0, Dr.z0, Dr.z1, ZI]); for (let j = 0; j < T.n; j++) winZ(T, j).forEach(z => zset.add(z))
  const zs = [...zset].sort((a, b) => a - b)
  const winAt = z => { for (let j = 0; j < T.n; j++) { const [a, b] = winZ(T, j); if (z > a && z < b) return true } return false }
  const cell = (y, z) => { const az = Math.abs(z); if (az > Dr.z0 && az < Dr.z1) return null; if (y > W.y0 && y < W.y1) return winAt(z) ? null : look(C.wall); return look(y < W.y0 ? C.dado : C.wall) }
  const ceil = [[1.2725, 3.06], [1.22, 3.30], [0.80, 3.43], [0, 3.45]].map(p => ({ x: p[0], y: p[1] }))
  for (const sx of [1, -1]) {
    g.push(S(sx, 1))
    skin(g, lin, null, zs, cell, true)
    skin(g, ceil, null, [-ZI, ZI], () => look(C.ceil, 0.7), true)
    for (let j = 0; j < T.n; j++) {
      const [z0, z1] = winZ(T, j), xi = y => xAt(y) - 0.09, xo = y => xAt(y) - 0.004
      g.quadTo([xi(W.y0), W.y0, z0], [xi(W.y0), W.y0, z1], [xo(W.y0), W.y0, z1], [xo(W.y0), W.y0, z0], up, C.dark, 0.7, 0)
      g.quadTo([xi(W.y1), W.y1, z0], [xi(W.y1), W.y1, z1], [xo(W.y1), W.y1, z1], [xo(W.y1), W.y1, z0], dn, C.dark, 0.7, 0)
      g.quadTo([xi(W.y0), W.y0, z0], [xi(W.y1), W.y1, z0], [xo(W.y1), W.y1, z0], [xo(W.y0), W.y0, z0], [0, 0, 1], C.dark, 0.7, 0)
      g.quadTo([xi(W.y0), W.y0, z1], [xi(W.y1), W.y1, z1], [xo(W.y1), W.y1, z1], [xo(W.y0), W.y0, z1], [0, 0, -1], C.dark, 0.7, 0)
    }
    // luggage rack with the light strip under it, ceiling lamps
    g.quadTo([0.84, 3.0, -ZP], [1.28, 3.0, -ZP], [1.28, 3.0, ZP], [0.84, 3.0, ZP], dn, C.rack, 0.5, 0)
    g.quadTo([0.84, 3.0, -ZP], [0.84, 3.0, ZP], [0.84, 3.055, ZP], [0.84, 3.055, -ZP], [-1, 0, 0], C.steel, 0.4, 0)
    g.quadTo([0.90, 2.997, -ZP + 0.3], [0.97, 2.997, -ZP + 0.3], [0.97, 2.997, ZP - 0.3], [0.90, 2.997, ZP - 0.3], dn, C.lamp, 0.5, 2)
    for (let z = -9.5; z <= 9.6; z += 1.9) g.quadTo([0.36, 3.437, z - 0.45], [0.47, 3.437, z - 0.45], [0.47, 3.437, z + 0.45], [0.36, 3.437, z + 0.45], dn, C.lamp, 0.5, 2)
    g.pop()
  }
  // closed modules beside the corridor: toilets and switch cabinets
  const mod = (z0, z1) => { for (const s of [1, -1]) bx(g, 0.84, 2.1, Math.abs(z1 - z0), s * 0.87, F + 1.05, (z0 + z1) / 2, C.part, 0.7) }
  if (type === 'B') mod(-ZP + 0.03, -9.0)
  else { mod(10.2, ZP - 0.03); mod(-ZP + 0.03, -10.62) }
  const coarse = g.i.length

  // ---- fine part ----
  for (const ez of [1, -1]) for (const sx of [1, -1]) {
    g.push(S(sx, ez))
    const xo = xAt(0.88) - 0.012, z0 = Dr.z0, z1 = Dr.z1
    // two steps up from the door sill to the floor
    g.quadTo([1.10, 0.88, z0], [xo, 0.88, z0], [xo, 0.88, z1], [1.10, 0.88, z1], up, C.tread, 0.8, 0)
    g.quadTo([0.85, 1.065, z0], [1.10, 1.065, z0], [1.10, 1.065, z1], [0.85, 1.065, z1], up, C.tread, 0.8, 0)
    g.quadTo([1.10, 0.88, z0], [1.10, 0.88, z1], [1.10, 1.065, z1], [1.10, 1.065, z0], [1, 0, 0], C.dark, 0.8, 0)
    g.quadTo([0.85, 1.065, z0], [0.85, 1.065, z1], [0.85, F, z1], [0.85, F, z0], [1, 0, 0], C.dark, 0.8, 0)
    g.quadTo([xAt(0.75) - 0.05, 0.63, z0], [xAt(0.75) - 0.05, 0.63, z1], [xo, 0.88, z1], [xo, 0.88, z0], [1, 0, 0], C.dark, 0.8, 0)
    for (const [x, y] of [[xo - 0.05, 0.882], [1.05, 1.067], [0.80, F + 0.002]]) g.quadTo([x, y, z0], [x + 0.05, y, z0], [x + 0.05, y, z1], [x, y, z1], up, C.yellow, 0.6, 0)
    for (const [z, n] of [[z0, 1], [z1, -1]]) {
      g.quadTo([0.85, 0.86, z], [1.34, 0.86, z], [1.34, F, z], [0.85, F, z], [0, 0, n], C.dark, 0.8, 0)
      g.cylAB([1.19, 1.05, z + n * 0.08], [1.19, 2.45, z + n * 0.08], 0.017, 0.017, C.yellow, 0.45, 0, 6)
    }
    g.pop()
  }
  seating(g, type)
  return { geo: g, coarse }
}
