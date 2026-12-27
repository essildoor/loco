// The solitary things along the line: the power line beside the valley road, a raised hide and a hay barn in the
// fields of Rabenhalde, a bench and a signpost on the lake shore, pasture fences, an alpine hut high on a slope.
import { trackPose, TUNNELS, BRIDGES, STATIONS, MAIN_LENGTH } from '../../sim/track.js'
import { PLAN } from '../plan.js'
import { rgb } from './kit.js'
import { tint } from './materials.js'
import { house } from './buildings.js'
import { bench } from './landmarks.js'
import { archetype } from './village.js'
import { fence, hikingPost } from './props.js'
import { raisedHide, powerPole, wires, bale, waysideCross } from './farmprops.js'
import { frameAt, CLEARINGS, sampleRoad, ROADS, ALP, ALP_UV, SEEUFER } from './layout.js'
import { buildRoad } from './roads.js'
import { landing } from './country.js'

/** Is main chainage s clear of tunnels, bridges and stations (with a margin)? */
const clearOf = (s, m = 40) => ![...TUNNELS, ...BRIDGES, ...STATIONS].some(t => s > t.s0 - m && s < t.s1 + m)

/** The power line on wooden poles along the valley road into the village (built into the village's site). */
export function powerLine(S) {
  const r = ROADS.find(q => q.id === 'valley'); if (!r) return
  const s = sampleRoad(r, 2)
  let prev = null, next = 6
  for (const p of s) {
    if (p.d < next || p.d > 262) continue
    next = p.d + 44
    const x = p.x + p.tz * 7.2, z = p.z - p.tx * 7.2             // on the left of the road (the hill side)
    const pts = S.put(x, z, Math.atan2(p.tz, p.tx), () => powerPole(S.b, 9))
    if (prev) wires(S, prev, pts, 0.8)
    prev = pts
  }
}

/** Build the roads of the network that belong to site S (layout.js ROADS with site = S.id): { id: samples }. */
function siteRoads(S) {
  const out = {}
  S.b.at(0, 0, 0, 0, () => { for (const r of ROADS) if (r.site === S.id) { out[r.id] = buildRoad(S.b, r, S.gh, { lod: S.lod }); for (const q of r.pts) S.touch(q[0], q[1], 4); if (r.landing) landing(S, r, out[r.id]) } })
  return out
}
/** Mini sites along the line. mk(id, x, z, radius) -> Site. */
export function buildLineside(mk, gh) {
  const open = PLAN.open
  // ---- Rabenhalde fields: a raised hide at the forest edge north of the line, a hay barn in the meadow south of it --
  {
    const o = open.find(q => q[2] === 1 && q[0] > 10000) ?? [10480, 10900, 1, 200]
    const F = frameAt((o[0] + o[1]) / 2 + 40, 1), S = mk('rabenhalde', ...F.p(0, 100), 110), b = S.b
    { const w = F.p(60, o[3] - 14); S.put(w[0], w[1], F.face(-0.2, -1), () => raisedHide(b)) }
    const fa = F.p(-(o[1] - o[0]) / 2 + 30, 15), fb = F.p((o[1] - o[0]) / 2 - 60, 15)
    fence(S, [fa, fb, F.p((o[1] - o[0]) / 2 - 60, 70)], { type: 'pasture' })
    for (let k = 0; k < 7; k++) { const w = F.p(S.rnd.range(-150, 120), S.rnd.range(40, 150)); S.put(w[0], w[1], S.rnd() * 6.3, () => bale(b, false)) }
    const G = frameAt(o[1] - 60, -1), P = { ...archetype(S.rnd, 'stadel'), w: 6.5, d: 8, storeys: 1, sh: 3.0, knee: 0.4, ground: 'wood', logs: true, timber: 0x3b2a1e, roofCol: 0x6a6258, doorW: 2.2, doorH: 2.2, plinth: 0.45 }
    const w = G.p(0, 78)
    S.place(w[0], w[1], G.face(0.2, -1), P.w, P.d, P.plinth, (drop) => house(b, S, { ...P, drop }))
    { const c = G.p(-30, 17); S.put(c[0], c[1], G.face(0, -1), () => waysideCross(b)) }
  }
  // ---- the lake shore by Hirschsee station: a footpath from the platform end to a bench at the water, a signpost ------
  if (SEEUFER) {
    const F = SEEUFER, S = mk('seeufer', ...F.p(0, 60), 80), b = S.b, lvl = PLAN.lake.level
    const path = siteRoads(S).seeweg, e = path[path.length - 1]
    // from the end of the planned path on towards the middle of the lake until the bank is near: the bench stands there
    const dx = PLAN.lake.x - e.x, dz = PLAN.lake.z - e.z, dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl
    let d = 0; while (d < 70 && gh(e.x + ux * (d + 5), e.z + uz * (d + 5)) > lvl + 0.35) d += 1
    const bx = e.x + ux * d, bz = e.z + uz * d
    if (d > 3) b.at(0, 0, 0, 0, () => buildRoad(b, { id: 'seeweg2', kind: 'path', width: 1.6, pts: [[e.x - ux * 2, e.z - uz * 2], [e.x + ux * d * 0.5, e.z + uz * d * 0.5], [bx - ux * 1.2, bz - uz * 1.2]] }, gh, { lod: S.lod }))
    S.put(bx - uz * 1.6, bz + ux * 1.6, Math.atan2(-ux, uz), () => bench(b, 0, 0, 0, 1.9))
    S.touch(bx, bz, 6)
    { const p = F.p(2.2, 9.4); S.put(p[0], p[1], F.head(1, 0), () => hikingPost(b, [[1, Math.PI * 0.5], [3, 0], [0, Math.PI]])) }
    S.info = { bank: Math.round(d), benchY: +gh(bx, bz).toFixed(2) }
    void rgb; void tint
  }
  // ---- pasture fence along the open stretch opposite Lindenhof ------------------------------------------------------
  {
    const o = open.find(q => q[2] === 1 && q[0] < 2000) ?? [1480, 1800, 1, 90]
    const F = frameAt((o[0] + o[1]) / 2, 1), S = mk('weide', ...F.p(0, 40), 170), L = (o[1] - o[0]) / 2 - 25
    fence(S, [F.p(-L, 15), F.p(L, 15), F.p(L, 70), F.p(-L, 70), F.p(-L, 15)], { type: 'pasture' })
    for (let k = 0; k < 4; k++) { const w = F.p(S.rnd.range(-L + 10, L - 10), S.rnd.range(24, 62)); S.put(w[0], w[1], S.rnd() * 6.3, () => bale(S.b, true)) }
  }
  // ---- an alpine hut high on a slope, where it can be seen from the cab -----------------------------------------------
  {
    let best = null
    const planned = PLAN.sites.find(q => q.id === 'alphuette')
    const slopeAt = (x, z) => Math.hypot(gh(x + 6, z) - gh(x - 6, z), gh(x, z + 6) - gh(x, z - 6)) / 12
    if (!planned && ALP && gh(ALP.x, ALP.z) > 35 && slopeAt(ALP.x, ALP.z) < 0.5) best = { score: 0, x: ALP.x, z: ALP.z, y: gh(ALP.x, ALP.z), s: ALP.s, side: -1, p: trackPose('main', ALP.s), off: ALP_UV[1], pure: true }
    else if (planned) { const n = trackPose('main', planned.s ?? 0); best = { score: 0, x: planned.x, z: planned.z, y: gh(planned.x, planned.z), s: planned.s ?? 0, side: 0, p: n, off: 0 } }
    if (!best) for (const pass of [0, 1]) {
      // first choice: above one of the open stretches, where the cab has a view over the meadow to the slope beyond
      // and the sight line clears the forest's tree tops (26 m); second: anywhere the bare ground lets it be seen
      if (best) break
      const ranges = pass === 0 ? open.map(o => ({ s0: o[0] + 40, s1: o[1] - 40, side: o[2], depth: o[3] })) : [{ s0: 2600, s1: MAIN_LENGTH - 2500, side: 0, depth: 0 }]
      for (const R of ranges) for (let s = R.s0; s <= R.s1; s += 40) {
        if (!clearOf(s, 100)) continue
        for (const side of R.side ? [R.side] : [-1, 1]) for (let off = Math.max(240, R.depth + 70); off <= R.depth + 340; off += 20) {
          const p = trackPose('main', s), x = p.x - Math.sin(p.h) * side * off, z = p.z + Math.cos(p.h) * side * off
          const y = gh(x, z); if (y < 55 || y > 220) continue
          const sl = Math.hypot(gh(x + 6, z) - gh(x - 6, z), gh(x, z + 6) - gh(x, z - 6)) / 12
          if (sl > 0.45 || sl < 0.08) continue
          let seen = true
          for (let t = 0.1; t < 0.93; t += 0.06) {
            const qx = p.x + (x - p.x) * t, qz = p.z + (z - p.z) * t, d = off * t, trees = pass === 0 && d > R.depth && d < off - 40 ? 26 : 1
            if (gh(qx, qz) + trees > 2.8 + (y + 3 - 2.8) * t) { seen = false; break }
          }
          if (!seen) continue
          if (PLAN.sites.some(q => Math.hypot(q.x - x, q.z - z) < q.radius + 150)) continue
          const score = y * 0.5 - Math.abs(off - R.depth - 160) * 0.2 - Math.abs(sl - 0.22) * 100
          if (!best || score > best.score) best = { score, x, z, y, s, side, p, off }
        }
      }
    }
    if (best) {
      const S = mk('alphuette', best.x, best.z, 30), b = S.b
      const down = Math.atan2(-(best.p.x - best.x), best.p.z - best.z)         // the gable looks down to the line
      const P = { ...archetype(S.rnd, 'walser'), w: 7.5, d: 9, storeys: 1, sh: 2.5, knee: 1.1, pitch: 24, oe: 1.0, og: 1.2, ground: 'stone', gable: 'wood', timber: 0x2c221b, roofKey: 'shingle', roofCol: 0x77716a,
        balcony: 0, shutters: 0x6b2a22, smoke: true, woodpile: 'left', plinth: 0.4, flowers: false }
      S.place(best.x, best.z, down, P.w, P.d, P.plinth, (drop) => house(b, S, { ...P, drop: drop + 0.5 }))
      // the track up from the village (layout.js 'alpweg'), with its turning place beside the hut
      siteRoads(S)
      const c = Math.cos(down), sn = Math.sin(down)
      fence(S, [[best.x + c * 9 - sn * 8, best.z + sn * 9 + c * 8], [best.x - c * 9 - sn * 8, best.z - sn * 9 + c * 8]], { type: 'rail' })
      if (!best.pure) CLEARINGS.push({ x: best.x, z: best.z, r: 45, id: 'alphuette', towards: [best.p.x, best.p.z] })
      S.info = { s: Math.round(best.s), side: best.side, off: best.off, x: Math.round(best.x), z: Math.round(best.z), y: +best.y.toFixed(1) }
    }
  }
}
