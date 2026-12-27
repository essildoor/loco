// Body shell of a coach: painted skin with the livery, window band, glazing, plug doors, underfloor containers,
// roof air-conditioning grilles. Built in the body frame (+Z = the display end).
import * as THREE from 'three'
import { Geo, D, K, LOOK, TYPES, winZ, xAt, SIDE_Y, halfProfile, cantAt, skin, rectSkin, polySkin, rrOutline, rrectSkin, rringSkin, gridSurface, bx } from './kit.js'
import { endInner, endOuter, wallWithDoorway } from './ends.js'

const S = (sx, ez) => new THREE.Matrix4().makeScale(sx, 1, ez)
const livery = y => y < D.LIGHT ? LOOK.grey : y < D.STRIPE.y0 ? LOOK.light : y < D.STRIPE.y1 ? LOOK.stripe : LOOK.crimson

/** painted shell and glazing of one coach type (shared by all coaches of the type) */
export function buildShell(type) {
  const T = TYPES[type], W = D.WIN, Dr = D.DOOR, paint = new Geo(), glass = new Geo()
  const { pts, tags } = halfProfile()
  const bandZ0 = winZ(T, T.n - 1)[0] - W.m, bandZ1 = T.wz + W.m
  const zset = new Set([-D.ZE, -Dr.z1, -Dr.z0, bandZ0, bandZ1, D.DISP.z0, D.DISP.z1, Dr.z0, Dr.z1, D.ZE])
  for (let j = 0; j < T.n; j++) winZ(T, j).forEach(z => zset.add(z))
  const zs = [...zset].sort((a, b) => a - b)
  const winAt = z => { for (let j = 0; j < T.n; j++) { const [a, b] = winZ(T, j); if (z > a && z < b) return true } return false }
  const cell = (y, z) => {
    const az = Math.abs(z)
    if (az > Dr.z0 && az < Dr.z1 && y < Dr.y1) return null
    if (z > bandZ0 && z < bandZ1 && y > W.by0 && y < W.by1) return winAt(z) && y > W.y0 && y < W.y1 ? null : LOOK.band
    if (z > D.DISP.z0 && z < D.DISP.z1 && y > D.DISP.y0 && y < D.DISP.y1) return LOOK.display
    return livery(y)
  }
  const apron = [0.42, 0.63, 0.75, 0.88].map(y => ({ x: xAt(y), y }))
  for (const sx of [1, -1]) {
    paint.push(S(sx, 1)); glass.push(S(sx, 1))
    skin(paint, pts, tags, zs, cell)
    for (let j = 0; j < T.n; j++) {
      const [z0, z1] = winZ(T, j), zc = (z0 + z1) / 2, yc = (W.y0 + W.y1) / 2, h = W.y1 - W.y0
      rectSkin(glass, z0, z1, W.y0, W.y1, { c: 0xffffff, r: 1 }, -0.004)
      // rounded corners of the bonded pane, and its gasket line
      const A = rrOutline(zc, yc, W.w, h, W.r), n = A.length / 4, corner = [[z0, W.y0], [z1, W.y0], [z1, W.y1], [z0, W.y1]]
      for (let c = 0; c < 4; c++) polySkin(paint, [corner[c], ...A.slice(c * n, (c + 1) * n)], LOOK.band, 0.0006)
      rringSkin(paint, zc, yc, W.w, h, W.r, 0.011, LOOK.gasket, 0.0012)
    }
    // frame of the destination display
    rringSkin(paint, (D.DISP.z0 + D.DISP.z1) / 2, (D.DISP.y0 + D.DISP.y1) / 2, D.DISP.z1 - D.DISP.z0 - 0.03, D.DISP.y1 - D.DISP.y0 - 0.03, 0.012, 0.018, LOOK.gasket, 0.0012)
    for (const ez of [1, -1]) {
      paint.push(S(1, ez))
      // class marker beside the door: one orange bar (2nd), an orange frame round the door (1st)
      if (T.cls === 2) rectSkin(paint, 12.70, 12.81, 1.33, 2.80, LOOK.orange, 0.0008)
      else {
        rectSkin(paint, 12.625, 12.69, 1.33, 3.235, LOOK.orange, 0.0008); rectSkin(paint, 11.39, 11.455, 1.33, 3.235, LOOK.orange, 0.0008)
        rectSkin(paint, 11.455, 12.625, 3.17, 3.235, LOOK.orange, 0.0008)
      }
      // silver end skirt below the body, cut out for the door leaf
      skin(paint, apron, null, [D.APRON, Dr.z0, Dr.z1, D.ZE], (y, z) => z > Dr.z0 && z < Dr.z1 && y > Dr.y0 ? null : LOOK.silver)
      const xb = xAt(0.42)
      paint.quadTo([xb, 0.42, D.APRON], [xb, 0.42, D.ZE], [xb - 0.22, 0.42, D.ZE], [xb - 0.22, 0.42, D.APRON], [0, -1, 0], K.silver, 1.65, 0.2)
      paint.quadTo([xb, 0.42, D.APRON], [xAt(0.88), 0.88, D.APRON], [xAt(0.88) - 0.22, 0.88, D.APRON], [xb - 0.22, 0.42, D.APRON], [0, 0, -1], K.silver, 1.65, 0.2)
      // fairing over the air spring of the bogie
      const zc = D.BOGIE, cov = [[zc + 0.25, 0.88], [zc - 1.25, 0.88], [zc - 1.08, 0.63], [zc + 0.05, 0.63]]
      polySkin(paint, cov, LOOK.grey, 0)
      paint.quadTo([xAt(0.63), 0.63, zc + 0.05], [xAt(0.63), 0.63, zc - 1.08], [xAt(0.63) - 0.05, 0.63, zc - 1.08], [xAt(0.63) - 0.05, 0.63, zc + 0.05], [0, -1, 0], K.grey, 1, 0)
      paint.pop()
    }
    paint.pop(); glass.pop()
  }
  // the panes of the four door leaves ride with them (see makeCoachGlass): pbr.y = 1..4
  let code = 1
  for (const sx of [1, -1]) for (const ez of [1, -1]) {
    glass.push(S(sx, ez))
    const zw = (Dr.z0 + Dr.z1) / 2 + 0.06, w = Dr.win
    rectSkin(glass, zw - w.w / 2, zw + w.w / 2, w.y0, w.y1, { c: 0xffffff, r: 1, m: code++ }, -0.022)
    glass.pop()
  }
  return { paint, glass }
}

const NUM = {
  1: [[-0.005, 0.04, -0.12, 0.12], [-0.055, 0.04, 0.08, 0.12]],
  2: [[-0.075, 0.075, 0.08, 0.12], [0.037, 0.075, 0.0, 0.12], [-0.075, 0.075, -0.02, 0.02], [-0.075, -0.037, -0.12, 0.0], [-0.075, 0.075, -0.12, -0.08]],
}
/** one door leaf in its closed place: side sx, end ez. Its window is a real opening (the pane is in the glazing). */
export function buildDoor(cls, sx, ez) {
  const g = new Geo(), Dr = D.DOOR, th = 0.045, w = Dr.win
  const ys = [0.63, 0.75, 0.865, 0.88, 1.0, 1.15, 1.30, w.y0, 1.71, 1.855, 2.145, w.y1, 3.10]
  const pts = ys.map(y => ({ x: xAt(y), y })), z0 = Dr.z0 + 0.006, z1 = Dr.z1 - 0.006
  const zw = (Dr.z0 + Dr.z1) / 2 + 0.06, yc = (w.y0 + w.y1) / 2, h = w.y1 - w.y0, za = zw - w.w / 2, zb = zw + w.w / 2
  const hole = (y, z) => z > za && z < zb && y > w.y0 && y < w.y1
  g.push(S(sx, ez))
  skin(g, pts, null, [z0, za, zb, z1], (y, z) => hole(y, z) ? null : y < 0.865 ? LOOK.silver : livery(y))
  skin(g, pts.map(p => ({ x: p.x - th, y: p.y })), null, [z0, za, zb, z1], (y, z) => hole(y, z) ? null : { c: 0xa9adae, r: 1.8, m: 0 }, true)
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1]
    g.quadTo([a.x, a.y, z0], [b.x, b.y, z0], [b.x - th, b.y, z0], [a.x - th, a.y, z0], [0, 0, -1], K.rubber, 2, 0)
    g.quadTo([a.x, a.y, z1], [b.x, b.y, z1], [b.x - th, b.y, z1], [a.x - th, a.y, z1], [0, 0, 1], K.rubber, 2, 0)
    if (a.y >= w.y0 - 1e-6 && b.y <= w.y1 + 1e-6) {
      g.quadTo([a.x, a.y, za], [b.x, b.y, za], [b.x - th, b.y, za], [a.x - th, a.y, za], [0, 0, 1], K.rubber, 2, 0)
      g.quadTo([a.x, a.y, zb], [b.x, b.y, zb], [b.x - th, b.y, zb], [a.x - th, a.y, zb], [0, 0, -1], K.rubber, 2, 0)
    }
  }
  const a = pts[0], b = pts[pts.length - 1]
  g.quadTo([a.x, a.y, z0], [a.x, a.y, z1], [a.x - th, a.y, z1], [a.x - th, a.y, z0], [0, -1, 0], K.rubber, 2, 0)
  g.quadTo([b.x, b.y, z0], [b.x, b.y, z1], [b.x - th, b.y, z1], [b.x - th, b.y, z0], [0, 1, 0], K.rubber, 2, 0)
  for (const [y, n] of [[w.y0, 1], [w.y1, -1]]) g.quadTo([xAt(y), y, za], [xAt(y), y, zb], [xAt(y) - th, y, zb], [xAt(y) - th, y, za], [0, n, 0], K.rubber, 2, 0)
  // rounded corners of the pane, gasket; lock and the recessed handle; a grab handle and the push plate inside
  const A = rrOutline(zw, yc, w.w, h, w.r), n = A.length / 4, corner = [[za, w.y0], [zb, w.y0], [zb, w.y1], [za, w.y1]]
  for (let c = 0; c < 4; c++) polySkin(g, [corner[c], ...A.slice(c * n, (c + 1) * n)], c < 2 ? LOOK.grey : LOOK.crimson, 0.0004)
  rringSkin(g, zw, yc, w.w, h, w.r, 0.017, LOOK.gasket, 0.0012)
  const lock = []; for (let k = 0; k < 10; k++) { const t = k / 10 * Math.PI * 2; lock.push([11.71 + Math.cos(t) * 0.016, 1.57 + Math.sin(t) * 0.016]) }
  polySkin(g, lock, { c: K.stainless, r: 0.7, m: 1 }, 0.0012)
  rectSkin(g, 12.47, 12.495, 1.42, 1.55, { c: 0x0a0a0b, r: 2 }, 0.0012)
  g.pop()
  // class numeral, reading from the outside on either side, standing in the pane
  const zc = ez * zw, v0 = 2.47
  for (const [u0, u1, a0, a1] of NUM[cls]) {
    const P = (u, v) => [sx * (xAt(v0 + v) - 0.019), v0 + v, zc - sx * u]
    g.quadTo(P(u0, a0), P(u1, a0), P(u1, a1), P(u0, a1), [sx, 0, 0], K.white, 1.9, 0)
  }
  return g
}

// ---- unpainted parts: one merged mesh per coach ---------------------------------------------------------------------
const TUB = [[1.376, 0.88], [1.392, 0.72], [1.385, 0.55], [1.33, 0.40], [1.20, 0.315], [0.9, 0.29], [0, 0.29]]
const tubX = y => { for (let k = 0; k < 4; k++) { const a = TUB[k], b = TUB[k + 1]; if (y <= a[1] && y >= b[1]) return a[0] + (b[0] - a[0]) * (a[1] - y) / (a[1] - b[1]) } return TUB[0][0] }
function tubs(g) {
  const sec = [...TUB, ...TUB.slice(0, -1).reverse().map(p => [-p[0], p[1]])], rr = 0.24, zst = []
  for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2; zst.push([-D.TUB + rr * (1 - Math.cos(a)), rr * (1 - Math.sin(a))]) }
  for (let k = 4; k >= 0; k--) zst.push([-zst[k][0], zst[k][1]])
  const col = K.silver, grid = zst.map(([z, ins]) => sec.map(p => [p[0] * (1 - ins / 1.392), p[1], z]))
  gridSurface(g, grid, [0, -1, 0], col, 0.5, 0.1)
  for (const e of [0, zst.length - 1]) for (let j = 0; j < sec.length - 1; j++) g.quadTo([0, 0.6, grid[e][0][2]], grid[e][j], grid[e][j + 1], grid[e][j + 1], [0, 0, e ? 1 : -1], col, 0.5, 0.1)
  const rect = (sx, z0, z1, y0, y1, c, r, off, m = 0) => {
    const ys = [y0, ...[0.55, 0.72].filter(y => y > y0 && y < y1), y1]
    for (let k = 0; k < ys.length - 1; k++) {
      const a = ys[k], b = ys[k + 1], xa = sx * (tubX(a) + off), xb = sx * (tubX(b) + off)
      g.quadTo([xa, a, z0], [xa, a, z1], [xb, b, z1], [xb, b, z0], [sx, 0, 0], c, r, m)
    }
  }
  for (const sx of [1, -1]) {
    const f = sx                                   // the two sides differ: the equipment is laid out end for end
    for (let k = 0; k <= 8; k++) {
      const z = -6.95 + k * 1.7375
      rect(sx, z - 0.004, z + 0.004, 0.36, 0.875, 0x35363a, 0.8, 0.0008)
      if (k < 8) for (const dz of [0.35, 1.38]) rect(sx, z + dz - 0.02, z + dz + 0.02, 0.83, 0.855, 0x2b2c2e, 0.5, 0.001, 0.6)
    }
    // louvred intakes (in pairs), slot vents, the recessed service point with its cocks
    for (const zc of [f * 5.15, -f * 1.25]) for (const dz of [-0.19, 0.19]) {
      rect(sx, zc + dz - 0.165, zc + dz + 0.165, 0.43, 0.80, 0x0b0b0c, 0.9, 0.001)
      for (let i = 0; i < 9; i++) rect(sx, zc + dz - 0.165, zc + dz + 0.165, 0.452 + i * 0.04, 0.464 + i * 0.04, 0x6d7072, 0.5, 0.002, 0.6)
    }
    for (let i = 0; i < 9; i++) rect(sx, -f * 4.6 + i * 0.1 - 0.035, -f * 4.6 + i * 0.1 + 0.035, 0.79, 0.803, 0x0b0b0c, 0.9, 0.001)
    const zs = f * 2.45
    rect(sx, zs - 0.31, zs + 0.31, 0.44, 0.84, 0x1b1c1e, 0.8, 0.001)
    rect(sx, zs - 0.27, zs + 0.27, 0.47, 0.81, 0x6b6e70, 0.6, 0.0016, 0.4)
    rect(sx, zs - 0.20, zs - 0.08, 0.70, 0.76, 0xa01a14, 0.5, 0.003); rect(sx, zs + 0.02, zs + 0.09, 0.69, 0.77, 0x2a2b2d, 0.5, 0.003)
    rect(sx, zs - 0.16, zs - 0.04, 0.52, 0.60, 0x2f7a46, 0.6, 0.003); rect(sx, zs + 0.0, zs + 0.2, 0.50, 0.63, 0xb9bcbd, 0.4, 0.003, 0.6)
  }
}

function roofGrilles(g) {
  // flush air-conditioning grille panels in the cant rail above each door
  for (const sx of [1, -1]) for (const ez of [1, -1]) {
    const P = (s, z, off) => { const c = cantAt(s); return [sx * (c.x + c.nx * off), c.y + c.ny * off, ez * z] }
    const N = s => { const c = cantAt(s); return [sx * c.nx, c.ny, 0] }
    const strip = (s0, s1, z0, z1, off, col, r, m = 0) => {
      const n = Math.max(1, Math.round((s1 - s0) / 0.09))
      for (let k = 0; k < n; k++) { const a = s0 + (s1 - s0) * k / n, b = s0 + (s1 - s0) * (k + 1) / n; g.quadTo(P(a, z0, off), P(a, z1, off), P(b, z1, off), P(b, z0, off), N((a + b) / 2), col, r, m) }
    }
    strip(0.27, 0.66, 11.36, 12.66, 0.014, 0x2e3033, 0.6, 0.4)
    strip(0.32, 0.61, 11.46, 12.56, 0.016, 0x0c0c0d, 0.9)
    for (let k = 0; k < 28; k++) strip(0.325, 0.605, 11.47 + k * 0.039, 11.487 + k * 0.039, 0.019, 0x54575a, 0.45, 0.7)
    // edge of the panel so that it reads as a plate, not a decal
    for (const [a, b] of [[0.27, 0.27], [0.66, 0.66]]) g.quadTo(P(a, 11.36, 0), P(a, 12.66, 0), P(b, 12.66, 0.014), P(b, 11.36, 0.014), [sx * (a < 0.5 ? 1 : -1), a < 0.5 ? -1 : 1, 0], 0x2e3033, 0.6, 0.4)
  }
}

/**
 * everything on the body that is not paint, glass or lettering. ends: { p, m } = what stands at the +Z and the -Z
 * end of the body: 'inner' (bellows to the next coach, short coupler) or 'outer' (buffers, draw hook, gangway door).
 */
export function buildTrim(type, ends) {
  const g = new Geo(), Dr = D.DOOR
  const { pts } = halfProfile()
  // end walls
  for (const ez of [1, -1]) {
    g.push(new THREE.Matrix4().makeRotationY(ez > 0 ? 0 : Math.PI))
    const ring = [...pts.map(p => [p.x, p.y]), ...pts.slice(0, -1).reverse().map(p => [-p.x, p.y])]
    const kind = ez > 0 ? ends.p : ends.m
    wallWithDoorway(g, ring, D.ZE, K.endGrey, 0.7, 0.1, kind !== 'outer')
    g.quadTo([-xAt(0.42), 0.42, D.ZE - 0.004], [xAt(0.42), 0.42, D.ZE - 0.004], [xAt(0.88), 0.88, D.ZE - 0.004], [-xAt(0.88), 0.88, D.ZE - 0.004], [0, 0, 1], K.endGrey, 0.7, 0.1)
    if (kind === 'outer') endOuter(g); else endInner(g, kind === 'collar')
    g.pop()
  }
  // underside
  g.quadTo([-1.37, 0.874, -D.ZE], [1.37, 0.874, -D.ZE], [1.37, 0.874, D.ZE], [-1.37, 0.874, D.ZE], [0, -1, 0], 0x1b1c1e, 0.9, 0)
  tubs(g); roofGrilles(g)
  for (const ez of [1, -1]) {
    bx(g, 2.3, 0.17, 1.3, 0, 0.79, ez * D.BOGIE, 0x222325, 0.8, 0.2)
    for (const sx of [1, -1]) {
      g.push(S(sx, ez))
      // door portal: jambs, header, threshold, the rail cover above the leaf, the step box below
      const jy = [0.63, 0.88, 1.30, 1.95, 3.10], dark = 0x161718
      for (let k = 0; k < jy.length - 1; k++) for (const [z, n] of [[Dr.z0, 1], [Dr.z1, -1]]) {
        const a = jy[k], b = jy[k + 1]
        g.quadTo([xAt(a) - 0.004, a, z], [xAt(b) - 0.004, b, z], [xAt(b) - 0.13, b, z], [xAt(a) - 0.13, a, z], [0, 0, n], dark, 0.6, 0.2)
      }
      g.quadTo([xAt(3.1) - 0.004, 3.1, Dr.z0], [xAt(3.1) - 0.004, 3.1, Dr.z1], [xAt(3.1) - 0.13, 3.1, Dr.z1], [xAt(3.1) - 0.13, 3.1, Dr.z0], [0, -1, 0], dark, 0.6, 0.2)
      // the dark frame the leaf closes into
      const fr = { c: 0x17181a, r: 0.75, m: 0 }
      rectSkin(g, Dr.z0 - 0.032, Dr.z0, 0.63, 3.10, fr, 0.0015); rectSkin(g, Dr.z1, Dr.z1 + 0.032, 0.63, 3.10, fr, 0.0015); rectSkin(g, Dr.z0 - 0.032, Dr.z1 + 0.032, 3.10, 3.132, fr, 0.0015)
      bx(g, 0.022, 0.04, 1.50, xAt(3.125) + 0.008, 3.125, 12.16, K.endGrey, 0.6, 0.3)
      bx(g, 0.24, 0.10, 0.94, 1.17, 0.36, 12.04, 0x1d1e20, 0.7, 0.3)
      bx(g, 0.05, 0.012, 0.94, 1.30, 0.416, 12.04, K.yellow, 0.6, 0)
      // door button with its light ring, key switch plate
      g.cyl(0.046, 0.014, 'x', xAt(1.39) + 0.004, 1.39, 12.755, K.stainless, 0.3, 1, 18)
      g.cyl(0.0425, 0.003, 'x', xAt(1.39) + 0.012, 1.39, 12.755, 0x2c3033, 0.45, 0.1, 18)   // the light ring, dark when off
      g.cyl(0.027, 0.004, 'x', xAt(1.39) + 0.012, 1.39, 12.755, 0x1a1b1c, 0.4, 0.6, 14)
      bx(g, 0.004, 0.11, 0.05, xAt(1.24) + 0.002, 1.235, 12.755, 0x4b4e52, 0.5, 0.7)
      g.cyl(0.012, 0.004, 'x', xAt(1.25) + 0.005, 1.25, 12.755, K.stainless, 0.3, 1, 10)
      // emergency door release (red box), filler port
      bx(g, 0.012, 0.18, 0.31, xAt(1.18) + 0.003, 1.18, 10.235, K.emerg, 0.45, 0)
      bx(g, 0.012, 0.07, 0.15, xAt(1.18) + 0.009, 1.18, 10.235, 0xc23a30, 0.4, 0)
      g.torus(0.066, 0.012, 'x', xAt(0.97) + 0.002, 0.97, 9.25, 0x9a9da0, 0.4, 0.9, 20, 6)
      g.cyl(0.062, 0.006, 'x', xAt(0.97) + 0.001, 0.97, 9.25, 0x050505, 0.8, 0, 16)
      // body-side bracket of the yaw damper
      bx(g, 0.08, 0.66, 0.14, 1.30, 0.56, D.BOGIE + 0.54, K.endGrey, 0.7, 0.3, { r: 0.01 })
      g.pop()
    }
  }
  return g
}
