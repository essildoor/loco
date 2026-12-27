// The small things: paved areas, walls and fences, lamps, signs, the village fountain, shelters, graves, and where
// they stand in the village.
import { rgb, mul, mix, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'
import { bench } from './landmarks.js'
import { car } from './vehicles.js'
import { RESERVED } from './village.js'
import { VILLAGE_XING_U, area } from './layout-core.js'

const STEEL = 0x6f7577, DARK = 0x1f2123

/** A paved patch draped on the ground: rect [u0, u1, v0, v1] in frame F, `lift` above the terrain. */
export function drapedArea(S, key, F, [u0, u1, v0, v1], col, lift = 0.08, cell = 4, skip = null, edge = null) {
  const b = S.b, nu = Math.max(1, Math.round((u1 - u0) / cell)), nv = Math.max(1, Math.round((v1 - v0) / cell))
  // edge: a colour the rim fades to (worn gravel running out into the grass), with a ragged outline
  const P = (i, j) => {
    let u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv
    const rim = i === 0 || j === 0 || i === nu || j === nv
    if (edge && rim) { u += Math.sin(i * 12.9898 + j * 78.233) * cell * 0.3; v += Math.sin(i * 39.346 + j * 11.135) * cell * 0.3 }
    const w = F.p(u, v)
    return [w[0], S.gh(w[0], w[1]) + (edge && rim ? 0.02 : lift), w[1], u, v, edge && rim ? edge : col]
  }
  b.at(0, 0, 0, 0, () => {
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = P(i, j), bb = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1)
      if (skip && skip((a[3] + c[3]) / 2, (a[4] + c[4]) / 2)) continue
      const up = (bb[2] - a[2]) * (d[0] - a[0]) - (bb[0] - a[0]) * (d[2] - a[2]) > 0
      if (up) b.quad(key, a, bb, c, d, [a[5], bb[5], c[5], d[5]], { uv: [a[3], a[4], c[3], c[4]], n: [0, 1, 0] })
      else b.quad(key, bb, a, d, c, [bb[5], a[5], d[5], c[5]], { uv: [c[3], a[4], a[3], c[4]], n: [0, 1, 0] })
    }
  })
  S.touch(...F.p((u0 + u1) / 2, (v0 + v1) / 2), Math.hypot(u1 - u0, v1 - v0) / 2)
  // the far stand-in: one flat quad in the paving's colour
  const pc = PROXY_GROUND[key.split('.')[0]] ?? 0x77715f, Q = (u, v) => { const w = F.p(u, v); return [w[0], S.gh(w[0], w[1]) + 0.05, w[1]] }
  S.lod.at(0, 0, 0, 0, () => S.lod.quad2('proxyG', Q(u0, v0), Q(u1, v0), Q(u1, v1), Q(u0, v1), pc, { n: [0, 1, 0] }))
}
const PROXY_GROUND = { cobble: 0x7f7c74, cobbleG: 0x7f7c74, asphalt: 0x5b5957, gravel: 0x77715f }

const walk = (pts, step, fn) => {
  // fn(x, z, heading, len, dAlong) for pieces of about `step` along a world polyline
  let d = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], c = pts[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(L / step)), h = Math.atan2(c[1] - a[1], c[0] - a[0])
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n
      fn([a[0] + (c[0] - a[0]) * t0, a[1] + (c[1] - a[1]) * t0], [a[0] + (c[0] - a[0]) * t1, a[1] + (c[1] - a[1]) * t1], h, L / n, d + L * t0, i === pts.length - 2 && k === n - 1)
    }
    d += L
  }
}

/** A dry-stone or mortared wall along a world polyline, stepping with the ground. gaps: [[d0, d1]] along its length. */
export function stoneWall(S, pts, { h = 1.1, th = 0.45, step = 2.6, gaps = [], col = 0x77736a, collide = true } = {}) {
  const b = S.b, c = tint('stone', col), cop = tint('stone', 0x89857b)
  walk(pts, step, (p, q, hd, L, d) => {
    if (gaps.some(g => d + L / 2 > g[0] && d + L / 2 < g[1])) return
    const ga = S.gh(p[0], p[1]), gb = S.gh(q[0], q[1]), top = Math.max(ga, gb) + h, bot = Math.min(ga, gb) - 0.35, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2
    b.at(mx, 0, mz, hd, () => {
      b.box('stone', 0, (top + bot) / 2, 0, L + 0.02, top - bot, th, c, { skip: 'yY' })
      b.box('stone.nc', 0, top + 0.04, 0, L + 0.02, 0.09, th + 0.1, cop)
    })
    if (collide) rectColliders(S.colliders, mx, mz, hd, L / 2, th / 2, bot, top + 0.4)
  })
  for (const p of pts) S.touch(p[0], p[1], 1)
}

/**
 * A fence along a world polyline. type: 'picket' (garden), 'rail' (two boards on posts), 'pasture' (posts and three
 * wires / thin rails), 'paddock' (round posts, two half-round rails).
 */
export function fence(S, pts, { type = 'rail', h = null, col = null, gaps = [] } = {}) {
  const b = S.b
  const H = h ?? (type === 'picket' ? 0.95 : type === 'pasture' ? 1.15 : 1.2), step = type === 'picket' ? 2.0 : type === 'pasture' ? 3.2 : 2.6
  const wc = tint('wood', col ?? (type === 'picket' ? 0x6a5b48 : 0x54483a)), pc = mul(wc, 0.85)
  walk(pts, step, (p, q, hd, L, d, last) => {
    const gap = gaps.some(g => d + L / 2 > g[0] && d + L / 2 < g[1]), gapNext = gaps.some(g => d + L * 1.5 > g[0] && d + L * 1.5 < g[1])
    const ga = S.gh(p[0], p[1]), gb = S.gh(q[0], q[1])
    b.at(0, 0, 0, 0, () => {
      const post = (x, z, g) => type === 'pasture' || type === 'paddock'
        ? b.cyl('wood.nc', [x, g - 0.3, z], [x, g + H, z], 0.055, 0.05, 5, pc, { caps: 'b' })
        : b.box('wood.nc', x, g + H / 2 - 0.15, z, 0.09, H + 0.3, 0.09, pc, { ry: -hd, skip: 'y' })
      post(p[0], p[1], ga)
      if (last || (gapNext && !gap)) post(q[0], q[1], gb)
      if (gap) return
      const rail = (ya, yb, w2, h2) => b.beam('wood.nc', [p[0], ga + ya, p[1]], [q[0], gb + yb, q[1]], w2, h2, wc)
      if (type === 'picket') {
        rail(0.25, 0.25, 0.035, 0.07); rail(0.72, 0.72, 0.035, 0.07)
        const n = Math.round(L / 0.14), nx = -Math.sin(hd) * 0.028, nz = Math.cos(hd) * 0.028
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, g = ga + (gb - ga) * t, hw = 0.035
          const ax = Math.cos(hd) * hw, az = Math.sin(hd) * hw
          b.quad2('wood.nc', [x - ax + nx, g + 0.08, z - az + nz], [x + ax + nx, g + 0.08, z + az + nz], [x + ax + nx, g + H, z + az + nz], [x - ax + nx, g + H, z - az + nz], wc)
        }
      } else if (type === 'rail') { rail(0.45, 0.45, 0.03, 0.12); rail(0.95, 0.95, 0.03, 0.12) }
      else if (type === 'paddock') { rail(0.5, 0.5, 0.05, 0.09); rail(1.0, 1.0, 0.05, 0.09) }
      else for (const y of [0.4, 0.75, 1.05]) rail(y, y, 0.012, 0.012)
    })
  })
  for (const p of pts) S.touch(p[0], p[1], 1)
}

/** A street lamp: mast, arm, head; its lens lights up when the daylight goes. Frame: +X = the way the arm points. */
export function streetLamp(b, h = 5.2) {
  const c = rgb(STEEL)
  b.cyl('gloss', [0, -0.3, 0], [0, h, 0], 0.07, 0.045, 6, c, { caps: '' })
  b.cyl('gloss.nc', [0, h, 0], [0.5, h + 0.25, 0], 0.04, 0.035, 5, c, { caps: '' })
  b.cyl('gloss.nc', [0.5, h + 0.25, 0], [1.0, h + 0.28, 0], 0.035, 0.035, 5, c, { caps: '' })
  b.box('gloss.nc', 1.25, h + 0.27, 0, 0.6, 0.09, 0.24, rgb(0x55595b))
  b.quad('glassLit', [0.98, h + 0.222, 0.1], [1.52, h + 0.222, 0.1], [1.52, h + 0.222, -0.1], [0.98, h + 0.222, -0.1])
}

/** A round post with a sign: kind = an atlas region. Triangle signs get a triangle. Frame: the sign faces +Z. */
export function roadSign(b, kind, { h = 2.2, w = 0.9, hh = null, tri = false, back = 0x8a8f90 } = {}) {
  const uv = decalUV(kind), H = hh ?? w * 0.87
  b.cyl('gloss.nc', [0, -0.3, -0.035], [0, h + H, -0.035], 0.03, 0.03, 5, rgb(STEEL), { caps: 'b' })
  if (tri) {
    const u = (x) => uv[0] + (uv[2] - uv[0]) * x, v = (y) => uv[1] + (uv[3] - uv[1]) * y
    b.tri('decal.nc', [-w / 2, h, 0], [w / 2, h, 0], [0, h + H, 0], 0xffffff, [[u(0.04), v(0.04)], [u(0.96), v(0.04)], [u(0.5), v(0.97)]])
    b.tri('gloss.nc', [w / 2, h, -0.005], [-w / 2, h, -0.005], [0, h + H, -0.005], rgb(back))
  } else {
    b.sign('decal.nc', 0, h + H / 2, 0, w, H, uv)
    b.sign('gloss.nc', 0, h + H / 2, -0.006, w, H, null, rgb(back), true)
  }
}

/** A hikers' signpost: yellow blades on a pole. blades: [[index of the atlas blade, angle (rad, about the pole)]...] */
export function hikingPost(b, blades) {
  b.cyl('gloss.nc', [0, -0.3, 0], [0, 2.5, 0], 0.035, 0.035, 6, rgb(0x8a8f90), { caps: 'b' })
  blades.forEach(([i, a], k) => b.sub(0, 2.32 - k * 0.19, 0, a, () => {
    b.sign('decal.nc', 0.42, 0, 0.042, 0.8, 0.15, decalUV('blade' + i))
    b.sign('decal.nc', 0.42, 0, -0.042, 0.8, 0.15, decalUV('blade' + i), 0xffffff, true)
    b.box('gloss.nc', 0.42, 0, 0, 0.8, 0.15, 0.08, rgb(0xd9ad00), { skip: 'zZ' })
  }))
}

/** The village fountain: a long stone trough, a column with a spout. Frame: trough along X. */
export function fountain(b, S) {
  const st = tint('stone', 0x7c7970), dk = tint('stone', 0x5d5a53), L = 4.0, W = 1.5, H = 0.78, t = 0.2
  b.box('stone', 0, 0.05, 0, L + 1.6, 0.14, W + 1.6, tint('stone', 0x6f6c64))                 // the step it stands on
  for (const s of [-1, 1]) { b.box('stone', 0, H / 2 + 0.1, s * (W / 2 - t / 2), L, H, t, st, { cols: [dk, st] }); b.box('stone', s * (L / 2 - t / 2), H / 2 + 0.1, 0, t, H, W - 2 * t, st, { cols: [dk, st] }) }
  b.quad('glass', [-L / 2 + t, H - 0.02, W / 2 - t], [L / 2 - t, H - 0.02, W / 2 - t], [L / 2 - t, H - 0.02, -W / 2 + t], [-L / 2 + t, H - 0.02, -W / 2 + t])
  // the column, its cap, two spouts
  const cx = -L / 2 - 0.42
  b.box('stone', cx, 1.05, 0, 0.46, 2.0, 0.46, st, { cols: [dk, st] })
  b.box('stone.nc', cx, 2.11, 0, 0.62, 0.12, 0.62, st)
  b.cyl('stone.nc', [cx, 2.17, 0], [cx, 2.75, 0], 0.26, 0.02, 4, st, { caps: '' })
  b.cyl('gloss.nc', [cx + 0.2, 1.45, 0], [cx + 0.95, 1.55, 0], 0.028, 0.028, 5, rgb(0x3a3a3a), { caps: 'b' })
  b.cyl('gloss.nc', [cx + 0.95, 1.55, 0], [cx + 1.05, 1.42, 0], 0.028, 0.028, 5, rgb(0x3a3a3a), { caps: 'b' })
  b.cyl('matte.nc', [cx + 1.05, 1.42, 0], [cx + 1.08, H, 0], 0.012, 0.02, 4, rgb(0xd9e3ea), { caps: '' })                // the jet of water
  const o = b.world(0, 0, 0)
  rectColliders(S.colliders, o[0], o[2], b.heading, L / 2 + 0.6, W / 2, o[1] - 1, o[1] + 1.2)
}

/** A wooden bus shelter with a bench. Frame: open side towards +Z. */
export function busShelter(b, S) {
  const wc = tint('wood', 0x4e3524), W = 3.6, D = 1.7, H = 2.3
  b.box('wood', 0, H / 2, -D / 2, W, H, 0.06, wc)
  for (const s of [-1, 1]) { b.box('wood', s * W / 2, H / 2, 0, 0.06, H, D, wc); b.box('wood.nc', s * (W / 2), H / 2, D / 2, 0.12, H, 0.12, mul(wc, 0.8)) }
  const rc = tint('shingle', 0x5a544c), t = 0.42
  for (const s of [-1, 1]) {
    const a = [s * (W / 2 + 0.3), H + 0.02, s > 0 ? D / 2 + 0.5 : -D / 2 - 0.3], c = [0, H + 0.02 + (W / 2 + 0.3) * t, s > 0 ? -D / 2 - 0.3 : D / 2 + 0.5]
    b.quad('shingle', a, [a[0], a[1], c[2]], c, [0, c[1], a[2]], rc)
    b.quad('wood.nc', [a[0], a[1] - 0.08, c[2]], [a[0], a[1] - 0.08, a[2]], [0, c[1] - 0.08, a[2]], [0, c[1] - 0.08, c[2]], mul(wc, 0.7))
  }
  for (const z of [-D / 2, D / 2 + 0.2]) b.poly('wood.nc', z > 0 ? [[-W / 2, H, z - 0.2], [W / 2, H, z - 0.2], [0, H + (W / 2) * t, z - 0.2]] : [[W / 2, H, z], [-W / 2, H, z], [0, H + (W / 2) * t, z]], wc, { uAxis: [1, 0, 0] })
  bench(b, 0, 0, -D / 2 + 0.38, 2.6)
  const o = b.world(0, 0, -D / 2)
  rectColliders(S.colliders, o[0], o[2], b.heading, W / 2, 0.15, o[1] - 1, o[1] + H)
}

/** A grave: kerb, earth, and a stone or an iron cross. Frame: head at -Z. */
function grave(b, rnd) {
  const st = tint('stone', rnd.pick([0x9a968c, 0x77746c, 0xb0aca0, 0x5f5d58]))
  b.box('stone.nc', 0, 0.06, 0.2, 0.9, 0.14, 1.8, st, { skip: 'y' })
  b.box('matte.nc', 0, 0.1, 0.2, 0.74, 0.1, 1.64, rgb(rnd.pick([0x3b3226, 0x4a4a2e, 0x3f3a2c])), { skip: 'y' })
  if (rnd.chance(0.55)) {
    const h = rnd.range(0.7, 1.15), w = rnd.range(0.5, 0.75)
    b.box('stone', 0, h / 2 + 0.1, -0.78, w, h, 0.14, st)
    if (rnd.chance(0.5)) b.box('stone.nc', 0, h + 0.16, -0.78, w * 0.7, 0.12, 0.14, st)
  } else {
    const c = rgb(0x1b1b1c), h = rnd.range(1.1, 1.5)
    b.box('gloss.nc', 0, h / 2 + 0.1, -0.78, 0.05, h, 0.03, c); b.box('gloss.nc', 0, h * 0.72, -0.78, 0.55, 0.05, 0.03, c)
    b.box('stone.nc', 0, 0.16, -0.78, 0.4, 0.2, 0.25, st)
  }
  if (rnd.chance(0.5)) b.box('matte.nc', rnd.range(-0.2, 0.2), 0.22, rnd.range(-0.2, 0.5), 0.3, 0.16, 0.3, rgb(rnd.pick([0x5a2a22, 0x4a5530, 0x6a5a2a])), { ry: rnd() })
}

// ---------------------------------------------------------------------------------------------------------------
export function villageProps(S, F, { samples, houses, taken, okRect, corners }) {
  const { b, rnd, gh } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }

  // ---- the square: cobbles, the fountain, benches -----------------------------------------------------------
  drapedArea(S, 'cobbleG', F, area('square').rect, tint('cobble', 0x8a8479), 0.16, 3)
  put(15, 99.5, F.head(1, 0.1), () => fountain(b, S), 0.16)
  put(-5.5, 96, F.face(1, 0.4), () => bench(b, 0, 0.16, 0, 1.9)); put(20, 110, F.face(-1, -0.6), () => bench(b, 0, 0.16, 0, 1.9))

  // ---- the churchyard: wall with two gates, graves -----------------------------------------------------------
  const cy = RESERVED.church, P = (u, v) => F.p(u, v)
  stoneWall(S, [P(cy[0] + 1, cy[2] + 1), P(cy[1] - 1, cy[2] + 1), P(cy[1] - 1, cy[3] - 1), P(cy[0] + 1, cy[3] - 1), P(cy[0] + 1, cy[2] + 1)], { h: 1.15, gaps: [[20, 23.5], [(cy[1] - cy[0] - 2) * 2 + (cy[3] - cy[2] - 2) * 2 - 19.5, (cy[1] - cy[0] - 2) * 2 + (cy[3] - cy[2] - 2) * 2 - 16.5]] })
  for (let row = 0; row < 3; row++) for (let k = 0; k < 13; k++) {
    if (rnd.chance(0.2)) continue
    const u = 31 + k * 2.6 + rnd.range(-0.15, 0.15), v = 114.6 + row * 3.1
    if (u > 38 && u < 43 && row < 3) continue                                            // the path from the south gate
    put(u, v, F.face(0, -1) + rnd.range(-0.05, 0.05), () => grave(b, rnd))
  }
  for (let k = 0; k < 8; k++) { if (rnd.chance(0.25)) continue; put(64.5 + (k % 2) * 2.6, 121 + Math.floor(k / 2) * 3.4, F.face(-1, 0), () => grave(b, rnd)) }

  // ---- trees: limes by the church gate, on the square and at the inn; apple trees in some gardens ---------------------
  for (const [u, v, k] of [[21.5, 108, 0.9], [-2, 113.5, 1.0], [-27, 104, 0.85], [72, 118, 0.95]]) { const w = F.p(u, v); S.tree('lime', w[0], w[1], k, u * 0.7) }
  for (const h of houses) {
    if (h.out || !rnd.chance(0.5)) continue
    const r = h.rect, side = rnd.pick([-1, 1]), q = { u: r.u + r.tu * side * (r.hu + 4.5) + h.nu * (r.hv * rnd.range(-0.3, 1.2)), v: r.v + r.tv * side * (r.hu + 4.5) + h.nv * (r.hv * rnd.range(-0.3, 1.2)), tu: 1, tv: 0, hu: 2.2, hv: 2.2 }
    if (!okRect(q)) continue
    taken.push({ ...q, hu: 1, hv: 1 })
    const w = F.p(q.u, q.v); S.tree('apple', w[0], w[1], rnd.range(0.8, 1.15), rnd() * 6.3)
  }

  // ---- the station forecourt: asphalt, parked cars, bus stop --------------------------------------------------
  const fc = RESERVED.station
  drapedArea(S, 'asphalt', F, area('forecourt').rect, tint('asphalt', 0x55575a, 0.95), 0.1, 4, (u, v) => Math.abs(u) < 2.4 && v > 16.4)
  void fc
  const carCols = [0x9da1a3, 0x2b2e33, 0xe4e4e0, 0x1f3550, 0x7a1f1c, 0x4a4d50, 0x16181a, 0x2f4a3a, 0xb9b4a6]
  const park = (u, v, hd, kind) => put(u, v, hd, () => car(b, S, { kind: kind ?? rnd.pick(['hatch', 'hatch', 'estate', 'van']), col: rnd.pick(carCols) }), 0.1)
  for (const u of [-18.5, -15.6, -9.8, 12.5, 18.3]) if (rnd.chance(0.85)) park(u, 19.2 + rnd.range(-0.2, 0.2), F.head(0, 1) + rnd.range(-0.04, 0.04))
  put(-34, 38.2, F.face(0, -1), () => busShelter(b, S), 0.02)
  put(-31.2, 37.2, F.face(-1, 0), () => roadSign(b, 'busStop', { w: 0.5, hh: 0.5, h: 2.3 }))

  // ---- cars in front of houses and along the street ------------------------------------------------------------
  for (const h of houses) {
    if (h.out || !rnd.chance(0.38)) continue
    const r = h.rect, side = rnd.pick([-1, 1]), du = r.tu * side * (r.hu + 1.9) - h.nu * (r.hv - 2.6), dv = r.tv * side * (r.hu + 1.9) - h.nv * (r.hv - 2.6)
    const q = { u: r.u + du, v: r.v + dv, tu: h.nu, tv: h.nv, hu: 2.3, hv: 1.0 }
    if (!okRect(q)) continue
    taken.push(q)
    park(q.u, q.v, F.head(h.nu, h.nv) + (rnd.chance(0.5) ? Math.PI : 0) + rnd.range(-0.06, 0.06))
  }

  // ---- street lamps along the valley road and the lanes ---------------------------------------------------------
  const lampsAlong = (id, d0, d1, step, side, off) => {
    const s = samples[id]; if (!s) return
    let next = d0
    for (const p of s) {
      if (p.d < next || p.d > d1) continue
      next = p.d + step
      const rx = -p.tz * side, rz = p.tx * side, x = p.x + rx * off, z = p.z + rz * off
      S.put(x, z, Math.atan2(-rz, -rx), () => streetLamp(b))
    }
  }
  lampsAlong('valley', 262, 640, 38, -1, 4.9)
  lampsAlong('kirchgasse', 20, 180, 42, 1, 2.9)
  lampsAlong('oberdorfW', 30, 150, 48, -1, 2.6)
  lampsAlong('oberdorfE', 25, 150, 48, 1, 2.6)

  // ---- signs -------------------------------------------------------------------------------------------------
  const v = samples.valley
  if (v) {
    const L = v[v.length - 1].d, at = (d) => v.reduce((a, p) => Math.abs(p.d - d) < Math.abs(a.d - d) ? p : a)
    const beside = (p, side, off) => [p.x - p.tz * side * off, p.z + p.tx * side * off]
    // place-name sign where the houses begin (for traffic from the west: on its right)
    { const p = at(232), w = beside(p, 1, 4.1); S.put(w[0], w[1], Math.atan2(-p.tx, p.tz) + Math.PI, () => { roadSign(b, 'place', { w: 1.15, hh: 0.46, h: 1.5 }); b.cyl('gloss.nc', [0.45, -0.3, -0.035], [0.45, 1.96, -0.035], 0.03, 0.03, 5, rgb(STEEL)); b.cyl('gloss.nc', [-0.45, -0.3, -0.035], [-0.45, 1.96, -0.035], 0.03, 0.03, 5, rgb(STEEL)) }) }
    // level crossing ahead: triangle over the three-bar beacon at 240 m, then two bars, one bar
    for (const [dist, n] of [[240, 3], [160, 2], [80, 1]]) {
      const p = at(L - dist + 8), w = beside(p, 1, 3.9), face = Math.atan2(-p.tx, p.tz) + Math.PI
      S.put(w[0], w[1], face, () => { roadSign(b, 'beacon' + n, { w: 0.3, hh: 1.0, h: 0.55 }); if (n === 3) b.sub(0, 1.0, 0, 0, () => roadSign(b, 'warnRail', { tri: true, h: 0.75, w: 0.9 })) })
    }
  }
  // hikers' signpost at the station forecourt
  put(6.5, 17.5, F.head(1, 0), () => hikingPost(b, [[0, 0.1], [1, 0.1], [4, Math.PI * 0.6], [2, Math.PI]]))

  // ---- garden fences in front of some houses -------------------------------------------------------------------
  for (const h of houses) {
    if (h.out || h.P.kind === 'garage' || h.P.kind === 'shed' || !rnd.chance(0.45)) continue
    const r = h.rect, m = 2.2 + rnd() * 1.5, front = r.hv + Math.min(2.6, 1.2 + rnd() * 2)
    const pt = (i, j) => F.p(r.u + r.tu * i - h.nu * j, r.v + r.tv * i - h.nv * j)     // i along the street, j towards the street
    const a = pt(-r.hu - m, r.hv - 3), c = pt(-r.hu - m, front), d = pt(r.hu + m, front), e = pt(r.hu + m, r.hv - 3)
    // do not run a fence across a neighbour or a road
    const clear = [c, d, a, e].every(w => { const q = F.inv(w[0], w[1]); return !taken.some(t => t !== r && inside(t, q, 0.3, corners)) })
    if (!clear) continue
    const gate = r.hu + m - 0.6 + (rnd() - 0.5) * 2
    fence(S, [a, c, d, e], { type: rnd.chance(0.7) ? 'picket' : 'rail', gaps: [[Math.hypot(c[0] - a[0], c[1] - a[1]) + gate, Math.hypot(c[0] - a[0], c[1] - a[1]) + gate + 1.3]] })
  }
  void mix; void DARK; void VILLAGE_XING_U; void gh
}

function inside(t, q, m, corners) {
  const du = q[0] - t.u, dv = q[1] - t.v, a = du * t.tu + dv * t.tv, n = -du * t.tv + dv * t.tu
  void corners
  return Math.abs(a) < t.hu + m && Math.abs(n) < t.hv + m
}
