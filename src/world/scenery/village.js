// Hirschbach: the village behind the station. Streets from the road network, houses placed along them lot by lot
// (seeded, so it is the same village every time), then the church, the inn, the station building and the small things.
import { rgb, mul } from './kit.js'
import { tint } from './materials.js'
import { house, PLASTER, TIMBER, ROOFS, SHUTTER } from './buildings.js'
import { VILLAGE, VILLAGE_XING_U, ROADS, roadDistance, HALT, XING_Y } from './layout-core.js'
import { buildRoad, pavement } from './roads.js'
import { buildChurch, buildInn, buildStation } from './landmarks.js'
import * as props from './props.js'

const F = VILLAGE
/** Reserved ground in the village frame [u0, u1, v0, v1]: station and forecourt, square, churchyard, inn. */
export const RESERVED = { station: [-24, 24, 5, 31], square: [-9, 24, 91, 117.5], church: [17, 70, 111, 147], inn: [-27, -5, 108.5, 135] }

/** The house types of the valley, drawn with a seeded generator. kind picks one; null = by chance. */
export function archetype(rnd, kind = null) {
  const k = kind ?? rnd.pick(['tyrol', 'tyrol', 'plaster', 'plaster', 'plaster', 'walser', 'walser', 'modern', 'cottage'])
  const plaster = rnd.pick(PLASTER), timber = rnd.pick(TIMBER), shut = rnd.pick(SHUTTER)
  const base = { plaster, timber, shutters: shut, flowers: rnd.chance(0.6), woodpile: rnd.chance(0.45) ? rnd.pick(['left', 'right']) : null, smoke: rnd.chance(0.3), door: 'front', kind: k }
  switch (k) {
    case 'tyrol': return { ...base, w: rnd.range(10, 12.5), d: rnd.range(11.5, 15), storeys: 2, sh: 2.85, knee: rnd.range(0.5, 1.0), pitch: rnd.range(23, 29), oe: 1.15, og: 1.35,
      upper: 'wood', gable: 'wood', roofKey: rnd.chance(0.35) ? 'shingle' : 'roof', roofCol: rnd.pick(ROOFS), balcony: rnd.chance(0.5) ? 2 : 1, plaster: rnd.pick([0xf1eee4, 0xf3f1ec, 0xece4cf]), chimneys: 2 }
    case 'plaster': return { ...base, w: rnd.range(8, 10), d: rnd.range(9, 11.5), storeys: 2, sh: 2.8, knee: rnd.range(0.2, 0.9), pitch: rnd.range(36, 46), oe: 0.7, og: 0.75,
      upper: 'plaster', gable: rnd.chance(0.55) ? 'wood' : 'plaster', roofKey: 'roof', roofCol: rnd.pick(ROOFS), balcony: rnd.chance(0.3) ? 1 : 0 }
    case 'walser': return { ...base, w: rnd.range(7.5, 9.2), d: rnd.range(8, 10.5), storeys: 2, sh: 2.55, knee: rnd.range(0.3, 0.7), pitch: rnd.range(26, 33), oe: 0.95, og: 1.0,
      ground: rnd.chance(0.5) ? 'stone' : 'plaster', upper: 'wood', gable: 'wood', timber: rnd.pick([0x2c221b, 0x3b2a1e, 0x44301f]), roofKey: 'shingle', roofCol: rnd.pick([0x77716a, 0x5a544c, 0x6a6258]),
      winW: 0.82, winH: 1.02, sill: 1.0, spacing: 2.0, shutters: rnd.chance(0.6) ? shut : null, balcony: rnd.chance(0.4) ? 1 : 0, plinth: 0.5 }
    case 'modern': return { ...base, w: rnd.range(8.8, 10.2), d: rnd.range(9.8, 11.5), storeys: 2, sh: 2.75, knee: 0.4, pitch: rnd.range(28, 34), oe: 0.9, og: 0.9,
      upper: 'plaster', gable: rnd.chance(0.5) ? 'wood' : 'plaster', timber: rnd.pick([0x5c4630, 0x6b5238]), plaster: rnd.pick([0xf3f1ec, 0xf1eee4, 0xe9e2d0]), roofKey: 'roof', roofCol: rnd.pick([0x4d4744, 0x5a4b42, 0x6b4a3c]),
      shutters: null, frame: rnd.pick([0xe9e5da, 0x4a3626]), balcony: 1, garage: rnd.chance(0.6) ? 'right' : null, winW: 1.15, winH: 1.3, woodpile: null }
    case 'cottage': return { ...base, w: rnd.range(6.8, 7.8), d: rnd.range(7.5, 9), storeys: 1, sh: 2.7, knee: rnd.range(0.9, 1.4), pitch: rnd.range(40, 47), oe: 0.6, og: 0.6,
      gable: 'wood', roofKey: rnd.chance(0.5) ? 'shingle' : 'roof', roofCol: rnd.pick(ROOFS), balcony: 0 }
    case 'garage': return { w: rnd.range(3.6, 6.4), d: rnd.range(5.8, 6.6), storeys: 1, sh: 2.5, knee: 0, pitch: rnd.range(20, 30), oe: 0.35, og: 0.4, plaster, timber, gable: rnd.chance(0.5) ? 'wood' : 'plaster',
      roofKey: 'roof', roofCol: rnd.pick(ROOFS), garage: 'front', door: 'none', chimneys: 0, shutters: null, blank: { back: 1, left: 0.8, right: 0.8, front: 1 }, plinth: 0.12, gutters: rnd.chance(0.5), kind: k }
    case 'shed': return { w: rnd.range(3.2, 5), d: rnd.range(4, 6.5), storeys: 1, sh: 2.3, knee: 0, pitch: rnd.range(24, 34), oe: 0.4, og: 0.45, timber, ground: 'wood', gable: 'wood',
      roofKey: rnd.chance(0.5) ? 'shingle' : 'roof', roofCol: rnd.pick(ROOFS), door: 'front', barn: true, doorW: 1.6, doorH: 2.0, chimneys: 0, plinth: 0.15, gutters: false, kind: k }
    case 'stadel': return { w: rnd.range(6, 8), d: rnd.range(7.5, 10), storeys: 2, sh: 2.5, knee: 0.3, pitch: rnd.range(26, 33), oe: 0.8, og: 0.9, timber: rnd.pick([0x2c221b, 0x3b2a1e, 0x4e3524]),
      ground: 'stone', upper: 'wood', gable: 'wood', roofKey: 'shingle', roofCol: rnd.pick([0x77716a, 0x5a544c]), door: 'front', barn: true, doorW: 2.6, doorH: 2.3, chimneys: 0, plinth: 0.3, gutters: false, kind: k }
  }
  throw new Error('archetype ' + k)
}

// oriented rectangles in the village frame: { u, v, tu, tv (unit axis), hu (half size along it), hv }
const corners = (r, m = 0) => {
  const a = [r.tu, r.tv], n = [-r.tv, r.tu], hu = r.hu + m, hv = r.hv + m
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [r.u + a[0] * hu * i + n[0] * hv * j, r.v + a[1] * hu * i + n[1] * hv * j])
}
function overlap(p, q, m) {
  const P = corners(p, m), Q = corners(q, 0)
  for (const r of [p, q]) for (const ax of [[r.tu, r.tv], [-r.tv, r.tu]]) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9
    for (const c of P) { const t = c[0] * ax[0] + c[1] * ax[1]; a0 = Math.min(a0, t); a1 = Math.max(a1, t) }
    for (const c of Q) { const t = c[0] * ax[0] + c[1] * ax[1]; b0 = Math.min(b0, t); b1 = Math.max(b1, t) }
    if (a1 < b0 || b1 < a0) return false
  }
  return true
}
const rectOf = ([u0, u1, v0, v1]) => ({ u: (u0 + u1) / 2, v: (v0 + v1) / 2, tu: 1, tv: 0, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 })

export function buildVillage(S, plan) {
  const { b, rnd } = S, gh = S.gh
  const taken = Object.values(RESERVED).map(rectOf)
  const padR = (plan?.radius ?? 140) - 6, [cu, cv] = F.inv(S.x, S.z)

  // ---- streets ----------------------------------------------------------------------------------------------
  const samples = {}
  b.at(0, 0, 0, 0, () => {
    for (const r of ROADS) if (r.site === 'hirschbach') {
      const fix = r.endAtCrossing === 'end' ? { end: XING_Y } : null
      samples[r.id] = buildRoad(b, r, gh, { fix, lod: S.lod })
      for (const p of r.pts) S.touch(p[0], p[1], 4)
    }
    // pavement along the north side of the valley road through the village (the left side of its direction)
    const v = samples.valley
    if (v) {
      const iu = (u) => { let best = 0, bd = 1e9; for (let i = 0; i < v.length; i++) { const d = Math.abs(F.inv(v[i].x, v[i].z)[0] - u); if (d < bd) { bd = d; best = i } } return best }
      for (const [a, c] of [[-150, -103], [-97, -3.2], [3.2, 108], [114, VILLAGE_XING_U - 34]]) pavement(b, v, 2.75, -1, iu(a), iu(c))
    }
  })

  // ---- lots ---------------------------------------------------------------------------------------------------
  const okRect = (r) => {
    for (const c of [...corners(r, 1.2), [r.u, r.v]]) {
      if (c[1] < 11) return false                                                       // the railway
      const inPad = Math.hypot(c[0] - cu, c[1] - cv) < padR, inStrip = c[1] < 56 && c[0] > -200 && c[0] < VILLAGE_XING_U - 14
      if (!inPad && !inStrip) return false
      const w = F.p(c[0], c[1])
      if (roadDistance(w[0], w[1]) < 1.6) return false
    }
    for (const c of corners(r, 0).map((p, i, a) => [(p[0] + a[(i + 1) % 4][0]) / 2, (p[1] + a[(i + 1) % 4][1]) / 2])) { const w = F.p(c[0], c[1]); if (roadDistance(w[0], w[1]) < 1.6) return false }
    return !taken.some(t => overlap(r, t, 2.4))
  }
  const houses = []
  const tryLot = (P, u, v, nu, nv, setback, halfRoad, eaves) => {
    // (nu, nv): unit vector from the road towards the lot. gable to the road unless eaves = true
    const along = eaves ? P.d / 2 : P.w / 2, deep = eaves ? P.w / 2 : P.d / 2
    const off = halfRoad + setback + deep
    const r = { u: u + nu * off, v: v + nv * off, tu: -nv, tv: nu, hu: along, hv: deep }
    if (!okRect(r)) return null
    taken.push(r)
    const wpos = F.p(r.u, r.v)
    const heading = eaves ? F.head(-nu, -nv) : F.face(-nu, -nv)
    if (eaves) P.door = 'right'
    const hse = { P, x: wpos[0], z: wpos[1], heading, rect: r, nu, nv }
    houses.push(hse)
    return hse
  }
  const along = (id, { from = 0, to = 1e9, sides = [-1, 1], kinds = null, gap = [3, 9], setback = [3, 6.5], skip = 0.1, max = 99 }) => {
    const s = samples[id]; if (!s) return
    const half = ROADS.find(q => q.id === id).width / 2
    for (const side of sides) {
      let next = from + rnd.range(0, 6), placed = 0
      for (let i = 0; i < s.length && placed < max; i++) {
        if (s[i].d < next || s[i].d > to) continue
        const P = archetype(rnd, kinds ? rnd.pick(kinds) : null)
        if (rnd() < skip) { next = s[i].d + rnd.range(8, 16); continue }
        const [u, v] = F.inv(s[i].x, s[i].z)
        // tangent and normal in the village frame (side +1 = the +v side of a road running along +u)
        const [u2, v2] = F.inv(s[i].x + s[i].tx, s[i].z + s[i].tz), tu = u2 - u, tv = v2 - v
        const nu = -tv * side, nv = tu * side
        const eaves = rnd.chance(P.kind === 'tyrol' ? 0.12 : 0.3)
        const h = tryLot(P, u, v, nu, nv, rnd.range(...setback), half + 0.4, eaves)
        if (h) { placed++; next = s[i].d + (eaves ? P.d : P.w) + rnd.range(...gap) } else next = s[i].d + 3
      }
    }
  }
  // the valley road: houses on the village side; a few low buildings between road and railway
  along('valley', { from: 245, to: 610, sides: [1], gap: [5, 13], max: 10 })
  along('valley', { from: 250, to: 600, sides: [-1], kinds: ['garage', 'shed', 'stadel'], gap: [20, 60], setback: [2.5, 4], skip: 0.3, max: 3 })
  along('kirchgasse', { from: 14, gap: [5, 14], max: 4 })
  along('oberdorfW', { from: 12, gap: [5, 15], max: 3 })
  along('oberdorfE', { from: 14, gap: [5, 15], max: 3 })

  // outbuildings behind some houses
  for (const h of houses.slice()) {
    if (!['tyrol', 'plaster', 'walser', 'modern'].includes(h.P.kind) || !rnd.chance(0.5)) continue
    const P = archetype(rnd, rnd.pick(['garage', 'shed', 'shed', 'stadel']))
    const r = h.rect, sideways = rnd.pick([-1, 1]), back = rnd.range(-0.2, 0.9)
    // beside or behind the house, set back from the road
    const du = r.tu * sideways * (r.hu + P.w / 2 + rnd.range(1.5, 3.5)) + h.nu * back * (r.hv), dv = r.tv * sideways * (r.hu + P.w / 2 + rnd.range(1.5, 3.5)) + h.nv * back * (r.hv)
    const q = { u: r.u + du, v: r.v + dv, tu: r.tu, tv: r.tv, hu: P.w / 2, hv: P.d / 2 }
    if (!okRect(q)) continue
    taken.push(q)
    const w = F.p(q.u, q.v)
    houses.push({ P, x: w[0], z: w[1], heading: F.face(-h.nu, -h.nv), rect: q, nu: h.nu, nv: h.nv, out: true })
  }

  for (const h of houses) {
    S.place(h.x, h.z, h.heading, h.P.w, h.P.d, h.P.plinth ?? 0.35, (drop) => house(b, S, { ...h.P, drop }))
  }
  S.houses = houses
  const kinds = {}; for (const h of houses) kinds[h.P.kind] = (kinds[h.P.kind] || 0) + 1

  buildChurch(S, F)
  buildInn(S, F)
  buildStation(S, F, HALT)
  props.villageProps(S, F, { samples, houses, taken, okRect, corners })
  void rgb; void mul; void tint
  return { buildings: houses.length, kinds }
}
