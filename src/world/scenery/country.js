// The sites out in the country: the two farms, the sawmill, the lake chapel, the forester's lodge, the boathouse.
import * as THREE from 'three'
import { rgb, mul, mix, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'
import { house, wall, windowFill, doorFill, gableRoof, leanTo, woodpile } from './buildings.js'
import { roofSlab, bench } from './landmarks.js'
import { archetype } from './village.js'
import { drapedArea, fence, stoneWall, hikingPost, roadSign } from './props.js'
import { car, tractor, trailer, timberTruck } from './vehicles.js'
import { herd } from './animals.js'
import { bale, baleStack, dungHeap, beehives, waysideCross, logStack, timberStack, feedingRack, boat } from './farmprops.js'
import { ROADS, LINDENHOF, SONNHOF, SAWMILL, CHAPEL, FORSTHAUS, LAKE, SHORE, XING_Y, area } from './layout-core.js'
import { buildRoad, turningPlace } from './roads.js'

const D2R = Math.PI / 180

function roadsOf(S, id, fixes = {}) {
  const out = {}
  S.b.at(0, 0, 0, 0, () => {
    for (const r of ROADS) if (r.site === id) {
      const fix = r.endAtCrossing === 'start' ? { start: XING_Y } : r.endAtCrossing === 'end' ? { end: XING_Y } : fixes[r.id] ?? null
      out[r.id] = buildRoad(S.b, r, S.gh, { fix, lod: S.lod })
      for (const p of r.pts) S.touch(p[0], p[1], 4)
      if (r.landing) landing(S, r, out[r.id])
    }
  })
  return out
}
/** The end of a track in the forest: a turning place and, on the forest roads, a stack of logs waiting for the lorry. */
export function landing(S, r, samples) {
  const t = turningPlace(S.b, samples, S.gh, r.id === 'alpweg' ? 4.5 : 5.5)
  S.touch(t.x, t.z, 9)
  if (!/^forest|^forst/.test(r.id)) return t
  const x = t.x - t.tz * 8.2, z = t.z + t.tx * 8.2
  S.put(x, z, Math.atan2(t.tz, t.tx), () => logStack(S.b, S, 6, 3, 5))
  return t
}
/** A gravel track that is not part of the planned network (its course depends on the terrain found at build time). */
function buildRoadTo(S, pts, width = 3.2) {
  let out = null
  S.b.at(0, 0, 0, 0, () => { out = buildRoad(S.b, { id: 'adhoc', kind: 'track', width, pts }, S.gh, { lod: S.lod }) })
  for (const p of pts) S.touch(p[0], p[1], 4)
  return out
}
const rect = (F, u0, u1, v0, v1) => [F.p(u0, v0), F.p(u1, v0), F.p(u1, v1), F.p(u0, v1), F.p(u0, v0)]
const perim = (u0, u1, v0, v1) => 2 * (u1 - u0) + 2 * (v1 - v0)

// ---- Lindenhof: the dairy farm -------------------------------------------------------------------------------------
export function buildLindenhof(S) {
  const F = LINDENHOF, { b, rnd } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }
  const stand = (u, v, hd, P) => { const w = F.p(u, v); S.place(w[0], w[1], hd, P.w, P.d, P.plinth ?? 0.35, (drop) => house(b, S, { ...P, drop })) }
  roadsOf(S, 'lindenhof')
  drapedArea(S, 'gravel', F, area('lindenhofYard').rect, tint('gravel', 0x756f60), 0.07, 4, null, tint('gravel', 0x62663c))
  // farmhouse, gable to the valley
  stand(-24, 92, F.face(0, -1), { ...archetype(rnd, 'tyrol'), w: 11.5, d: 14, plaster: 0xf1eee4, timber: 0x3b2a1e, shutters: 0x2f4a36, balcony: 2, roofCol: 0x7c4d3a, roofKey: 'roof', smoke: true, woodpile: 'left', flowers: true })
  // the barn: stone below, timber above, the big door to the yard
  stand(10, 108, F.head(0, 1), { w: 13, d: 23, storeys: 2, sh: 3.1, knee: 0.8, pitch: 27, oe: 1.0, og: 1.2, ground: 'plaster', plaster: 0xe4dfd0, upper: 'wood', gable: 'wood', timber: 0x4e3524, roofKey: 'roof', roofCol: 0x6b5648,
    barn: true, doors: ['left'], doorW: 3.8, doorH: 3.4, chimneys: 0, plinth: 0.2, spacing: 3.2, gutters: true })
  // the cowshed, long and low, with the milk room
  stand(36, 84, F.face(-1, 0), { w: 11, d: 27, storeys: 1, sh: 3.0, knee: 0.4, pitch: 19, oe: 0.7, og: 0.8, ground: 'plaster', plaster: 0xe9e5d8, gable: 'wood', timber: 0x5c4630, roofKey: 'roof', roofCol: 0x5a4b42,
    barn: true, doors: ['front'], doorW: 3.0, doorH: 2.7, chimneys: 0, plinth: 0.15, spacing: 2.6, blank: { left: 0, right: 0, back: 0.3, front: 0 } })
  put(52, 100, F.head(1, 0), () => dungHeap(b, S))
  put(-2, 86, F.head(0.3, 1) + 0.2, () => { tractor(b, S, { col: 0x2f5a34 }); b.sub(-4.6, 0, 0, 0.12, () => trailer(b, S, { col: 0x6b2d22, load: 'dung' })) }, 0.07)
  put(20, 119.5, F.head(1, 0), () => baleStack(b, S, 6, 2))
  put(-44, 104, F.face(0.4, -1), () => beehives(b, 6))
  put(9, 70, F.face(-0.3, -1), () => waysideCross(b))
  { const w = F.p(-6, 108); S.tree('lime', w[0], w[1], 1.05, 1.2) }             // the lime the farm is named after
  for (const [u, v] of [[-42, 84], [-48, 94]]) { const w = F.p(u, v); S.tree('apple', w[0], w[1], rnd.range(0.9, 1.1), rnd() * 6.3) }
  put(-12, 99, F.head(1, 0), () => woodpile(b, 0, 0, 0, 4.5, 1.6, 0.9, 1, true))
  // pasture towards the line, with the herd; a paddock by the shed
  const pa = [-86, -8, 17, 66]
  fence(S, rect(F, ...pa), { type: 'pasture', gaps: [[perim(...pa) - 30, perim(...pa) - 26.5]] })
  herd(S, F, pa, 11, { kind: 'cow', breed: 'simmental' })
  const pb = [46, 92, 46, 78]
  fence(S, rect(F, ...pb), { type: 'paddock' })
  herd(S, F, pb, 4, { kind: 'cow', breed: 'simmental', cluster: 0.2 })
  put(60, 44.5, F.head(1, 0), () => { b.box('gloss', 0, 0.35, 0, 1.6, 0.5, 0.7, rgb(0x55606a)); b.box('gloss.nc', 0, 0.62, 0, 1.5, 0.04, 0.6, rgb(0x1c2a30)) })   // water trough
  // round bales left in the meadow beyond the farm
  for (let k = 0; k < 9; k++) put(rnd.range(-80, 60), rnd.range(128, 190), rnd() * 6.3, () => bale(b, rnd.chance(0.3)))
}

// ---- Sonnhof: the hill farm ----------------------------------------------------------------------------------------
export function buildSonnhof(S) {
  const F = SONNHOF, { b, rnd } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }
  const stand = (u, v, hd, P) => { const w = F.p(u, v); S.place(w[0], w[1], hd, P.w, P.d, P.plinth ?? 0.35, (drop) => house(b, S, { ...P, drop })) }
  roadsOf(S, 'sonnhof')
  drapedArea(S, 'gravel', F, area('sonnhofYard').rect, tint('gravel', 0x756f60), 0.07, 4, null, tint('gravel', 0x62663c))
  stand(-14, 101, F.face(0, -1), { ...archetype(rnd, 'walser'), w: 10.5, d: 12.5, storeys: 2, sh: 2.7, knee: 0.7, pitch: 26, oe: 1.2, og: 1.4, ground: 'plaster', plaster: 0xf3f1ec, timber: 0x2c221b, shutters: 0x6b2a22,
    balcony: 2, roofKey: 'shingle', roofCol: 0x6a6258, smoke: true, woodpile: 'right', flowers: true, chimneys: 2 })
  stand(18, 108, F.head(0, 1), { ...archetype(rnd, 'stadel'), w: 10, d: 16, storeys: 2, sh: 2.8, knee: 0.6, doors: ['left'], doorW: 3.2, doorH: 2.5, timber: 0x3b2a1e, roofCol: 0x5a544c })
  stand(38, 88, F.face(-1, 0.2), { ...archetype(rnd, 'shed'), w: 4.5, d: 7 })
  put(8, 86, F.head(-0.4, 1), () => { tractor(b, S, { col: 0x7a1f1c, rim: 0xd8d4c8 }); b.sub(-4.6, 0, 0, -0.1, () => trailer(b, S, { col: 0x3a4a3a, load: 'hay' })) }, 0.07)
  put(27, 119, F.head(1, 0.1), () => baleStack(b, S, 4, 2, 0xcfe0cf))
  put(-34, 112, F.face(0.3, -1), () => beehives(b, 5))
  put(13, 74, F.face(0, -1), () => waysideCross(b))
  put(-3, 110, F.head(0, 1), () => woodpile(b, 0, 0, 0, 5, 1.7, 0.9, 1))
  // sheep and goats in a paddock, the orchard is planted by trees() below
  const pa = [34, 84, 44, 78]
  fence(S, rect(F, ...pa), { type: 'rail', gaps: [[perim(...pa) - 22, perim(...pa) - 19.4]] })
  herd(S, F, pa, 9, { kind: 'sheep' }); herd(S, F, [40, 78, 48, 74], 4, { kind: 'goat', cluster: 0.3 })
  // the hay meadow: bales, a fence along the track's far side
  for (let k = 0; k < 14; k++) put(rnd.range(-170, 130), rnd.range(135, 235), rnd() * 6.3, () => bale(b, rnd.chance(0.25)))
  for (let k = 0; k < 5; k++) put(rnd.range(-120, -30), rnd.range(30, 62), rnd() * 6.3, () => bale(b, false))
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if ((i * 4 + j) % 7 === 3) continue; const w = F.p(-58 + i * 8.5 + rnd.range(-1, 1), 82 + j * 9 + rnd.range(-1, 1)); S.tree('apple', w[0], w[1], rnd.range(0.85, 1.15), rnd() * 6.3) }
  fence(S, rect(F, -64, -24, 76, 116), { type: 'rail', gaps: [[52, 55]] })
}

// ---- the sawmill at the old level crossing ---------------------------------------------------------------------------
export function buildSawmill(S) {
  const F = SAWMILL, { b, rnd } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }
  roadsOf(S, 'saegewerk')
  drapedArea(S, 'gravel', F, area('sawmillYard').rect, tint('gravel', 0x777162), 0.06, 4.5, null, tint('gravel', 0x62663c))
  // the open saw shed: posts, roof, a log on the carriage in front of the frame saw
  { const w = F.p(20, 78), W = 9, L = 22, H = 4.2
    S.place(w[0], w[1], F.head(0, 1), W, L, 0.12, () => {
      const wc = tint('wood', 0x54412e)
      b.box('matte', 0, -0.2, 0, W + 0.4, 0.5, L + 0.4, rgb(0x8f8b82))
      for (const sx of [-1, 1]) for (let k = 0; k <= 5; k++) { const z = -L / 2 + 0.2 + (L - 0.4) * k / 5; b.box('wood', sx * (W / 2 - 0.1), H / 2, z, 0.2, H, 0.2, wc); if (k < 5) b.beam('wood.nc', [sx * (W / 2 - 0.1), H - 0.9, z + 0.1], [sx * (W / 2 - 0.1), H - 0.1, z + 1.0], 0.1, 0.12, wc) }
      for (const sx of [-1, 1]) b.box('wood.nc', sx * (W / 2 - 0.1), H - 0.1, 0, 0.2, 0.22, L, wc, { grain: 2 })
      for (let k = 0; k <= 5; k++) { const z = -L / 2 + 0.2 + (L - 0.4) * k / 5; b.box('wood.nc', 0, H - 0.1, z, W, 0.2, 0.16, wc, { grain: 0 }) }
      gableRoof(b, W, L, H, { pitch: 22, oe: 0.9, og: 0.8, key: 'roof', col: tint('roof', 0x5a4b42), wood: wc, gutters: false })
      b.box('wood', 0, 2.1, -L / 2 + 0.1, W - 0.4, 4.2, 0.06, wc)                           // the closed back wall
      b.box('wood', -W / 2 + 0.1, 2.9, -L / 4, 0.06, 2.6, L / 2 - 0.4, wc)
      // rails, carriage, log, saw frame
      for (const x of [-0.5, 0.5]) b.box('gloss.nc', x, 0.1, 1, 0.07, 0.1, L - 6, rgb(0x4a4744))
      b.box('gloss', 0, 0.42, 3.5, 1.5, 0.3, 5.5, rgb(0x2f5a44))
      b.cyl('wood', [0, 1.0, 0.8], [0, 1.0, 6.2], 0.36, 0.33, 10, tint('wood', 0x4a3a2c), { caps: 'ab' })
      b.box('gloss', 0, 1.6, -1.2, 2.4, 3.2, 0.9, rgb(0x3a5a52)); b.box('matte.nc', 0, 1.3, -0.72, 1.1, 1.5, 0.05, rgb(0x15120e))
      b.geom('matte', new THREE.ConeGeometry(1.8, 1.3, 10), rgb(0xcbb27a), new THREE.Matrix4().makeTranslation(-2.6, 0.6, -6))
    })
    const o = w; rectColliders(S.colliders, o[0], o[1], F.head(0, 1), 0.3, 11, S.gh(o[0], o[1]) - 1, S.gh(o[0], o[1]) + 3)
  }
  // office hut with the firm's board
  { const P = { ...archetype(rnd, 'shed'), w: 4.2, d: 6, barn: false, door: 'front', blank: { left: 0, right: 0.3, back: 1, front: 0 }, timber: 0x4e3524, winW: 0.8, winH: 0.9, sill: 1.0, spacing: 2, roofKey: 'roof', roofCol: 0x5a4b42 }, w = F.p(7, 56)
    S.place(w[0], w[1], F.face(-1, 0), P.w, P.d, 0.2, (drop) => { house(b, S, { ...P, drop }); b.sub(0, 0, P.d / 2, 0, () => b.sign('decal.nc', 0, 2.55, 0.06, 3.0, 0.6, decalUV('sawmill'))) }) }
  // logs waiting, sawn timber drying
  put(-17, 62, F.head(0, 1), () => logStack(b, S, 8, 4, 5.2)); put(-17, 70, F.head(0, 1) + 0.05, () => logStack(b, S, 7, 3, 4.6)); put(-18, 79, F.head(0, 1) - 0.04, () => logStack(b, S, 6, 4, 5))
  for (const [u, v, a] of [[10, 93, 0], [13.2, 93, 0], [16.4, 93, 0.02], [24, 94, 0], [27, 94, 0]]) put(u, v, F.head(0, 1) + a, () => timberStack(b, S, 4.2, 1.2, rnd.range(1.0, 1.7), rnd.pick([0xb89868, 0xa98a5c, 0xc4a674])))
  put(-7, 86, F.head(0.05, -1), () => timberTruck(b, S, { loaded: true }), 0.06)
  put(6, 68, F.head(1, 0.2), () => car(b, S, { kind: 'van', col: 0xd9d9d4 }), 0.06)
  // a stack of cut logs beside the forest road north of the line, and the yellow signpost
  put(7, -36, F.head(0, 1), () => logStack(b, null, 6, 3, 4))
  put(4.2, 17, F.head(1, 0), () => hikingPost(b, [[7, 0.2], [5, Math.PI], [4, Math.PI * 1.5]]))
}

// ---- the lake chapel on its knoll -------------------------------------------------------------------------------------
export function buildChapel(S) {
  const F = CHAPEL, { b } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }
  roadsOf(S, 'chapel')
  const [wx, wz] = [S.x, S.z], h = F.head(0, -1)                       // local +X = towards the line: the door looks into the valley
  const W = 4.8, L = 7.6, H = 3.6, pitch = 56, white = tint('plaster', 0xf4f2ea), foot = tint('plaster', 0x8a8778)
  const g = S.groundUnder(wx, wz, h, L / 2 + 2, W / 2 + 0.5), yF = g.max + 0.3
  const colAt = (y) => { let q = white; if (y < 0.7) q = mix(foot, white, Math.max(0, y - 0.08) / 0.62); if (y > H - 0.4) q = mix(q, mul(white, 0.75), (y - H + 0.4) / 0.4); return q }
  b.at(wx, yF, wz, h, () => b.sub(0, 0, 0, -Math.PI / 2, () => {
    // kit frame: ridge along Z, front gable (+Z) = the door, towards the line
    b.box('stone', 0, -1.0, -0.6, W + 0.2, 2.0, L + 1.6, tint('stone', 0x8f8b80), { skip: 'y' })
    const seg = (P, Q, ops, fill) => { const Wd = Math.hypot(Q[0] - P[0], Q[1] - P[1]); b.sub(P[0], 0, P[1], Math.atan2(Q[1] - P[1], Q[0] - P[0]), () => { wall(b, 'plaster', Wd, H, ops, colAt, { lines: [0.08, 0.7, H - 0.4], uo: P[0] }); fill?.() }) }
    const door = { x: W / 2 - 0.6, y: 0, w: 1.2, h: 2.4, arch: true }
    seg([-W / 2, L / 2], [W / 2, L / 2], [door], () => doorFill(b, door, { key: 'plaster', col: white, reveal: 0.25, doorCol: tint('wood', 0x3d2a1c) }))
    const win = (len) => [{ x: len * 0.55 - 0.3, y: 1.3, w: 0.6, h: 1.6, arch: true }]
    const w1 = win(L), w2 = win(L).map(o => ({ ...o, x: L - o.x - o.w }))
    seg([W / 2, L / 2], [W / 2, -L / 2], w1, () => windowFill(b, w1[0], { key: 'plaster', col: white, reveal: 0.22 }))
    seg([-W / 2, -L / 2], [-W / 2, L / 2], w2, () => windowFill(b, w2[0], { key: 'plaster', col: white, reveal: 0.22 }))
    // three-sided apse
    const k = 0.42, zb = -L / 2, z2 = zb - 1.5, P = [[W / 2, zb], [W / 2 * k, z2], [-W / 2 * k, z2], [-W / 2, zb]]
    for (let i = 0; i < 3; i++) seg(P[i], P[i + 1], [])
    const rise = (W / 2) * Math.tan(pitch * D2R)
    b.sub(-W / 2, H, L / 2, 0, () => b.poly('plaster', [[0, 0, 0], [W, 0, 0], [W / 2, rise, 0]], white, { uAxis: [1, 0, 0], vo: H }))
    const roof = gableRoof(b, W, L, H, { pitch, oe: 0.45, og: 0.5, key: 'shingle', col: tint('shingle', 0x746c60), wood: tint('wood', 0x33261c), gutters: false })
    const ov = 0.4, t = Math.tan(pitch * D2R), yE = H - ov * t + roof.th, yA = H + rise + roof.th, f = (W / 2 + ov) / (W / 2), sc = tint('shingle', 0x746c60)
    const E = [[W / 2 + ov, yE, zb - 0.1], [W / 2 * k * f, yE, z2 - ov], [-W / 2 * k * f, yE, z2 - ov], [-W / 2 - ov, yE, zb - 0.1]], A = [0, yA, zb]
    for (let i = 0; i < 3; i++) roofSlab(b, 'shingle', [E[i], E[i + 1], A], sc, 0.1)
    // the ridge turret with its bell and pointed cap
    const yr = roof.yRidge, zt = L / 2 - 1.0, tw = 0.95, wc = tint('wood', 0x33261c)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('wood', sx * (tw / 2 - 0.06), yr + 0.55, zt + sz * (tw / 2 - 0.06), 0.12, 1.9, 0.12, wc)
    b.box('wood', 0, yr - 0.15, zt, tw, 0.9, tw, wc)
    b.cyl('gloss.nc', [0, yr + 0.72, zt], [0, yr + 1.12, zt], 0.24, 0.12, 8, rgb(0x6a5a34), { caps: 'b' })
    b.cyl('shingle', [0, yr + 1.5, zt], [0, yr + 3.6, zt], tw * 0.82, 0.02, 4, tint('shingle', 0x612c22), { caps: '', a0: Math.PI / 4 })
    b.box('gloss.nc', 0, yr + 4.0, zt, 0.05, 0.9, 0.05, rgb(0xb39236)); b.box('gloss.nc', 0, yr + 4.12, zt, 0.4, 0.05, 0.05, rgb(0xb39236))
    b.box('stone.nc', 0, -0.1, L / 2 + 0.5, 1.8, 0.22, 1.0, tint('stone', 0xa29e93))
  }))
  rectColliders(S.colliders, wx, wz, h, L / 2 + 0.6, W / 2, yF - 2, yF + 4)
  S.lod.at(wx, yF, wz, h, () => {
    const Lb = S.lod, w = rgb(0xf4f2ea), r = rgb(0x5f584f), rise = (W / 2) * Math.tan(pitch * D2R)
    Lb.box('proxy', -0.4, H / 2 - 0.5, 0, L + 0.8, H + 1, W, w, { skip: 'yY' })
    Lb.quad('proxy', [-L / 2 - 1, H, W / 2 + 0.4], [L / 2, H, W / 2 + 0.4], [L / 2, H + rise, 0], [-L / 2 - 1, H + rise, 0], r)
    Lb.quad('proxy', [L / 2, H, -W / 2 - 0.4], [-L / 2 - 1, H, -W / 2 - 0.4], [-L / 2 - 1, H + rise, 0], [L / 2, H + rise, 0], r)
    Lb.tri('proxy', [L / 2, H, -W / 2], [L / 2, H, W / 2], [L / 2, H + rise, 0], w)
  })
  // a bench with the view over the lake, a cross, the yellow signpost where the path leaves the line
  put(9, 118, F.face(0.3, -1), () => bench(b, 0, 0, 0, 1.9))
  put(-9, 119, F.face(0, -1), () => waysideCross(b))
  put(-50.5, 17.5, F.head(1, 0), () => hikingPost(b, [[1, Math.PI * 0.5], [0, -0.2], [3, Math.PI]]))
}

// ---- the forester's lodge ---------------------------------------------------------------------------------------------
export function buildForsthaus(S) {
  const F = FORSTHAUS, { b, rnd } = S
  const put = (u, v, hd, fn, dy = 0) => { const w = F.p(u, v); return S.put(w[0], w[1], hd, fn, dy) }
  roadsOf(S, 'forsthaus')
  const P = { w: 8.6, d: 9.8, storeys: 1, sh: 2.7, knee: 1.3, pitch: 34, oe: 1.0, og: 1.2, ground: 'wood', gable: 'wood', timber: 0x4a3524, logs: true, roofKey: 'shingle', roofCol: 0x5a544c, shutters: 0x2f4a36,
    door: 'front', chimneys: 1, smoke: true, plinth: 0.55, plinthCol: 0x8f8b80, flowers: true, winW: 0.9, winH: 1.1, sill: 0.95, spacing: 2.3, gutters: false, litShare: 0.5 }
  const w = F.p(0, 67)
  S.place(w[0], w[1], F.face(0, -1), P.w, P.d, P.plinth, (drop) => {
    const built = house(b, S, { ...P, drop })
    // antlers over the door, the woodpile along the side
    b.sub(0, 0, P.d / 2, 0, () => { for (const s of [-1, 1]) { b.cyl('matte.nc', [s * 0.05, 3.1, 0.06], [s * 0.42, 3.55, 0.12], 0.02, 0.012, 4, rgb(0xcbbf9f), { caps: '' }); b.cyl('matte.nc', [s * 0.25, 3.3, 0.09], [s * 0.3, 3.62, 0.2], 0.014, 0.008, 4, rgb(0xcbbf9f), { caps: '' }) } })
    woodpile(b, P.w / 2 + 0.3, -P.plinth, -0.5, 6, 1.5 + P.plinth, 0.5, 1)
    void built
  })
  put(12, 60, F.head(1, 0.3), () => feedingRack(b))
  put(-9.5, 57, F.head(0.2, 1), () => car(b, S, { kind: 'offroad', col: 0x2f4a3a }), 0.02)
  put(8.5, 76, F.head(0, 1), () => woodpile(b, 0, 0, 0, 4, 1.4, 1.0, 1))
  put(-6, 50, F.head(1, 0), () => hikingPost(b, [[6, Math.PI], [4, 0.1]]))
  void rnd
}

// ---- the boathouse on the Hirschsee ---------------------------------------------------------------------------------
export function buildBoathouse(S) {
  const { b, rnd, gh } = S
  const roads = roadsOf(S, 'boathouse')
  // the frame of the shore: a = out into the lake, c = along the shore to the right. The bank is where the plan puts
  // it (layout: SHORE, the edge of the site's pad), so that what stands here is known without the terrain; what the
  // terrain really does is reported (bank: metres from the site to the water's edge as built).
  const ux = SHORE.ux, uz = SHORE.uz, lvl = LAKE.level, shore = SHORE.at
  let bank = null
  for (let d = -20; d < 90; d += 0.5) if (gh(S.x + ux * d, S.z + uz * d) < lvl - 0.05) { bank = d; break }
  const found = bank !== null && Math.abs(bank - shore) < 6
  const hd = SHORE.heading, P = (a, c) => [S.x + ux * a - uz * c, S.z + uz * a + ux * c]
  const put = (a, c, h, fn, dy = 0) => { const w = P(a, c); return S.put(w[0], w[1], h, fn, dy) }
  const at = (a, c, y, h, fn) => { const w = P(a, c); S.touch(w[0], w[1], 6); return b.at(w[0], y, w[1], h, fn) }
  const wc = tint('wood', 0x4a3a2b), deck = tint('wood', 0x6f5d48), pileC = tint('wood', 0x3a2f25)
  const pile = (x, z, top) => { const w = b.world(x, 0, z), bed = Math.min(gh(w[0], w[2]), lvl - 0.4); b.cyl('wood', [x, bed - 0.6 - b.ty, z], [x, top, z], 0.09, 0.08, 6, pileC, { caps: 'b' }) }
  // boathouse: half on the bank, half over the water; the open gable looks out on the lake
  const yD = lvl + 0.55, Wb = 5.2, Lb = 8.5
  at(shore + 1.5, 9, yD, hd + Math.PI / 2, () => {
    // kit frame: ridge along Z; its +Z is... the lake side is the frame's -X turned: we want the gable towards the lake = +Z
    b.sub(0, 0, 0, Math.PI, () => {
      for (const sx of [-1, 1]) for (let k = 0; k <= 3; k++) pile(sx * (Wb / 2 - 0.15), -Lb / 2 + 0.2 + (Lb - 0.4) * k / 3, 0)
      b.box('wood', 0, -0.07, -Lb / 4, Wb, 0.12, Lb / 2, deck, { grain: 0 })                                    // the floor at the back
      for (const sx of [-1, 1]) b.box('wood', sx * (Wb / 2 - 0.5), -0.07, Lb / 4, 1.0, 0.12, Lb / 2, deck, { grain: 2 })      // walkways beside the slip
      const H = 2.5, cA = (y) => mix(mul(wc, 0.7), wc, Math.min(1, y / 0.8))
      const seg = (P0, Q0, ops, fill) => { const Wd = Math.hypot(Q0[0] - P0[0], Q0[1] - P0[1]); b.sub(P0[0], 0, P0[1], Math.atan2(Q0[1] - P0[1], Q0[0] - P0[0]), () => { wall(b, 'wood', Wd, H, ops, cA, { lines: [0.8] }); fill?.() }) }
      const gate = { x: 0.7, y: 0, w: Wb - 1.4, h: 2.1 }, dr = { x: Wb / 2 - 0.5, y: 0, w: 1.0, h: 2.0 }
      seg([-Wb / 2, Lb / 2], [Wb / 2, Lb / 2], [gate], () => b.quad('matte.nc', [gate.x, 0, -0.3], [gate.x + gate.w, 0, -0.3], [gate.x + gate.w, gate.h, -0.3], [gate.x, gate.h, -0.3], rgb(0x0b0a09)))
      seg([Wb / 2, Lb / 2], [Wb / 2, -Lb / 2], [])
      seg([Wb / 2, -Lb / 2], [-Wb / 2, -Lb / 2], [dr], () => doorFill(b, dr, { key: 'wood', col: wc, reveal: 0.05, kind: 'barn', doorCol: mul(wc, 0.85) }))
      seg([-Wb / 2, -Lb / 2], [-Wb / 2, Lb / 2], [])
      const rise = (Wb / 2) * Math.tan(32 * D2R)
      for (const s of [1, -1]) b.sub(-s * Wb / 2, H, s * Lb / 2, s > 0 ? 0 : Math.PI, () => b.poly('wood', [[0, 0, 0], [Wb, 0, 0], [Wb / 2, rise, 0]], wc, { uAxis: [1, 0, 0] }))
      gableRoof(b, Wb, Lb, H, { pitch: 32, oe: 0.6, og: 0.9, key: 'shingle', col: tint('shingle', 0x625b50), wood: wc, gutters: false })
    })
    const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, Wb / 2, Lb / 2, lvl - 2, yD + 3)
  })
  // the jetty: 15 m out, 1.7 wide
  const jL = 15, jW = 1.7, yJ = lvl + 0.42
  at(shore - 2.5 + jL / 2, -3, yJ, hd, () => {
    b.box('wood', 0, -0.05, 0, jL, 0.08, jW, deck, { grain: 2 })
    for (const s of [-1, 1]) b.box('wood.nc', 0, -0.16, s * (jW / 2 - 0.1), jL, 0.16, 0.1, pileC, { grain: 0 })
    for (let x = -jL / 2 + 0.4; x <= jL / 2; x += 2.4) for (const s of [-1, 1]) pile(x, s * (jW / 2 - 0.05), x > jL / 2 - 0.5 ? 0.9 : 0.02)
    // moored boats
    b.sub(3.5, lvl - yJ - 0.16, jW / 2 + 0.85, 0.06, () => boat(b, { col: 0x2f5a44 }))
    b.sub(-0.5, lvl - yJ - 0.16, -jW / 2 - 0.85, Math.PI - 0.08, () => boat(b, { col: 0x9a2a22 }))
    b.sub(5.8, lvl - yJ - 0.16, -jW / 2 - 0.9, 0.1, () => boat(b, { col: 0xd9d6cc }))
  })
  { const c = Math.cos(hd), s = Math.sin(hd), w = P(shore - 2.5 + jL / 2, -3), ex = Math.abs(c) * jL / 2 + Math.abs(s) * jW / 2, ez = Math.abs(s) * jL / 2 + Math.abs(c) * jW / 2
    // walkable deck: a row of small squares along the jetty (it does not lie along the world axes)
    for (let k = 0; k < 10; k++) { const t = (k + 0.5) / 10 - 0.5, x = w[0] + c * jL * t, z = w[1] + s * jL * t; S.floors.push({ min: [x - 0.85, z - 0.85], max: [x + 0.85, z + 0.85], y: yJ }) }
    void ex; void ez }
  // on the bank: a boat keel up, one drawn up on the grass, a bench, the changing hut
  put(shore - 5, -9, hd + 1.3, () => boat(b, { col: 0x34506b, upside: true }))
  put(shore - 3.6, 2.5, hd + 0.15, () => boat(b, { col: 0xb8996a }), 0.02)
  put(shore - 7, -15, hd + Math.PI / 2 + 0.2, () => bench(b, 0, 0, 0, 1.9))
  { const Ph = { ...archetype(rnd, 'shed'), w: 2.4, d: 3.0, sh: 2.2, timber: 0x5c4630, doorW: 0.9, doorH: 1.95, roofKey: 'shingle', roofCol: 0x625b50 }, w = P(shore - 9.5, -19)
    S.place(w[0], w[1], hd + Math.PI / 2 + 0.2, Ph.w, Ph.d, 0.15, (drop) => house(b, S, { ...Ph, drop })) }
  // where the lane ends the gravel begins: a track on to the bank, a patch to turn on, a signpost
  const r = roads.lake, e = r?.[r.length - 1]
  if (e) {
    const end = P(shore - 13, 5), ex = buildRoadTo(S, [[e.x - e.tx * 2, e.z - e.tz * 2], [e.x + e.tx * 6, e.z + e.tz * 6], [(e.x + end[0]) / 2 + e.tx * 4, (e.z + end[1]) / 2 + e.tz * 4], end])
    const q = ex[ex.length - 1]
    S.b.at(q.x, q.y - 0.02, q.z, 0, () => S.b.cyl('gravel', [0, -0.4, 0], [0, 0, 0], 8.5, 7.2, 18, tint('gravel', 0x756f60), { caps: 'b', cols: [tint('gravel', 0x62663c), tint('gravel', 0x756f60)] }))
    S.put(q.x - q.tz * 6.5, q.z + q.tx * 6.5, hd, () => hikingPost(b, [[3, Math.PI], [1, Math.PI * 0.5]]))
  }
  put(shore - 11, 9.5, hd + 1.9, () => car(b, S, { kind: 'estate', col: 0x4a4d50 }), 0.02)
  S.shoreFound = found
  return { shoreFound: found, shore, bank }
}
void fence; void stoneWall; void roadSign; void leanTo
