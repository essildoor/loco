// Where the human landscape is: site frames, the road network, clearings. PURE (no three.js, no DOM), so the terrain
// builder can import it too: `roadDistance(x, z)` for keeping trees and grass off the roads, `CLEARINGS` for the
// solitary things in the forest. Everything is derived from the track model and the plan, never from remembered numbers.
import { trackPose, CROSSINGS, PLACES, MAIN_LENGTH, STATIONS } from '../../sim/track.js'
import { FOOT } from './footprints.gen.js'
import { PLAN } from '../plan.js'

/**
 * A frame beside the main line at chainage s: u along the line (increasing s), v AWAY from the line on `side`
 * (+1 = right of increasing s, -1 = left). p(u, v) -> [x, z];  head(du, dv) -> the world heading of that direction;
 * face(du, dv) -> the heading a building needs so that its front (+Z of its own frame) looks along (du, dv).
 */
export function frameAt(s, side) {
  const t = trackPose('main', s), c = Math.cos(t.h), n = Math.sin(t.h)
  const rx = -n * side, rz = c * side
  const vec = (du, dv) => [du * c + dv * rx, du * n + dv * rz]
  return {
    s, side, h: t.h, x: t.x, z: t.z,
    p: (u, v) => [t.x + u * c + v * rx, t.z + u * n + v * rz],
    inv: (x, z) => { const dx = x - t.x, dz = z - t.z; return [dx * c + dz * n, dx * rx + dz * rz] },
    head: (du, dv) => { const w = vec(du, dv); return Math.atan2(w[1], w[0]) },
    face: (du, dv) => { const w = vec(du, dv); return Math.atan2(-w[0], w[1]) },
  }
}
const site = (id) => PLAN.sites.find(q => q.id === id)
const crossing = (id) => CROSSINGS.find(q => q.id === id)

const hp = PLACES.haltPlatform
/** The village frame: origin on the track at the middle of the platform, v towards the village (north). */
export const VILLAGE = frameAt((hp.s0 + hp.s1) / 2, hp.side)
export const HALT = { s0: hp.s0, s1: hp.s1, side: hp.side, mid: (hp.s0 + hp.s1) / 2, back: 6.5, top: 0.55 }
const XH = crossing('hirschbach'), XS = crossing('saegewerk')
/** u of the village level crossing in the village frame. */
export const VILLAGE_XING_U = XH ? XH.s - VILLAGE.s : 197
export const LINDENHOF = (() => { const s = site('lindenhof'); return s && frameAt(s.s, -1) })()
export const SONNHOF = (() => { const s = site('sonnhof'); return s && frameAt(s.s, -1) })()
export const SAWMILL = XS ? frameAt(XS.s, 1) : null
export const CHAPEL = (() => { const s = site('chapel'); return s && frameAt(s.s, -1) })()
export const FORSTHAUS = (() => { const s = site('forsthaus'); return s && frameAt(s.s, -1) })()
export const BOATHOUSE = site('boathouse')
export const LAKE = PLAN.lake
/**
 * Where the railway's level crossing ends and the road begins: its deck is level with the rails out to 9.66 m from the
 * track centre, then runs off over 4.5 m down to the formation level. ASSUMPTION (read from railway/lineside.js).
 */
export const XING_APPROACH = 13.9, XING_Y = -0.53

// ---- roads ------------------------------------------------------------------------------------------------------
// kind: 'street' (asphalt with a centre line), 'lane' (asphalt, narrow), 'track' (gravel farm or forest track with a
// grass strip), 'path' (footpath). pts are world [x, z] control points (smoothed into a curve by sampleRoad).
export const ROADS = []
const road = (id, kind, width, siteId, pts, extra = {}) => { ROADS.push({ id, kind, width, site: siteId, pts, ...extra }); return pts }
const via = (F, list) => list.map(([u, v]) => F.p(u, v))

{
  const F = VILLAGE, xu = VILLAGE_XING_U
  // the valley road: out of the forest in the west, past the station, round to the level crossing
  road('valley', 'street', 5.5, 'hirschbach', via(F, [[-436, 66], [-400, 55], [-340, 46], [-260, 40], [-180, 37], [-110, 35], [-40, 34], [30, 34], [100, 34], [xu - 52, 33.5], [xu - 32, 31.5], [xu - 16, 27], [xu - 5.5, 21.5], [xu - 0.6, 17.2], [xu, XING_APPROACH]]), { endAtCrossing: 'end' })
  // over the crossing and inside the curve to the lake
  if (BOATHOUSE) {
    const [bu, bv] = F.inv(BOATHOUSE.x, BOATHOUSE.z)
    const dx = LAKE.x - BOATHOUSE.x, dz = LAKE.z - BOATHOUSE.z, dl = Math.hypot(dx, dz)
    const [eu, ev] = F.inv(BOATHOUSE.x - dx / dl * 6, BOATHOUSE.z - dz / dl * 6)    // stop short of the shore
    road('lake', 'lane', 4.2, 'boathouse', via(F, [[xu, -XING_APPROACH], [xu, -22], [xu + 1, -34], [xu + (bu - xu) * 0.3, -30 + (bv + 30) * 0.42], [xu + (bu - xu) * 0.7, bv * 0.8], [eu, ev]]), { endAtCrossing: 'start' })
  }
  // lanes of the village
  road('kirchgasse', 'lane', 4.4, 'hirschbach', via(F, [[0, 36.6], [1, 60], [4, 84], [6, 104], [4, 128], [-3, 158], [-14, 184]]))
  road('oberdorfW', 'lane', 3.8, 'hirschbach', via(F, [[-100, 37.6], [-104, 58], [-98, 82], [-78, 97], [-45, 99], [-12, 100], [4, 103]]))
  road('oberdorfE', 'lane', 3.8, 'hirschbach', via(F, [[8, 104.5], [28, 102], [50, 101], [82, 92], [102, 72], [109, 52], [111, 37.6]]))
  road('bahnhof', 'lane', 5.0, 'hirschbach', via(F, [[0, 31.4], [0, 16.5]]))
  // where the Kirchgasse's asphalt ends the alp track begins: up the slope behind the village in two hairpins to the
  // hut (a steady 15 %; the points come from out/scenery/alpweg.mjs, which walks the terrain at that grade)
  road('alpweg', 'track', 2.8, 'alphuette', via(F, [[-14, 184], [-10, 208], [6, 236], [10.4, 255.5], [27.7, 265.5], [46.9, 270.4], [59.6, 281.5], [66.7, 297.3], [85, 305], [89.3, 307.6], [80, 319.1], [64.1, 329.9], [44.8, 334.4], [28.2, 345.5], [11.7, 356.7], [-4.7, 368.1], [-8, 371.8], [6.4, 376.1], [26.1, 378.8], [38, 393.1], [42.2, 407.4], [49, 426]]), { landing: 'end' })
}

// The farm and forest tracks run on into the forest and end there (a log landing with a turning place): the valley has
// no through road, the railway is its link to the world.
if (LINDENHOF) road('lindenhofTrack', 'track', 3.0, 'lindenhof', via(LINDENHOF, [[5, 74], [10, 60], [24, 45], [58, 36], [118, 32], [176, 34], [208, 40], [232, 52], [258, 61], [286, 66]]), { landing: 'end' })
if (SONNHOF) road('sonnhofTrack', 'track', 3.0, 'sonnhof', via(SONNHOF, [[5, 78], [9, 58], [20, 40], [44, 30], [96, 27], [160, 28], [218, 32], [246, 44], [268, 53], [294, 58]]), { landing: 'end' })
if (SAWMILL) {
  // the forest road over the old crossing: down from the woods in the north, through the sawmill yard, on into the forest
  road('forestN', 'track', 3.8, 'saegewerk', via(SAWMILL, [[0, -XING_APPROACH], [0, -26], [-5, -48], [-20, -72], [-42, -94], [-66, -108], [-88, -123], [-110, -140]]), { endAtCrossing: 'start', landing: 'end' })
  road('forestS', 'track', 3.8, 'saegewerk', via(SAWMILL, [[0, XING_APPROACH], [0, 32], [-2, 54], [-4, 82], [-14, 104], [-40, 114], [-75, 112], [-110, 102], [-142, 92]]), { endAtCrossing: 'start', landing: 'end' })
}
/** The lake shore by Hirschsee station: the frame at the platform end nearer the lake, v towards the water. */
export const SEEUFER = (() => {
  const st = STATIONS.find(q => q.id === 'hirschsee'); if (!st || !LAKE) return null
  const d = (s) => { const t = trackPose('main', s); return Math.hypot(t.x - LAKE.x, t.z - LAKE.z) }
  return frameAt(d(st.s0) < d(st.s1) ? st.s0 - 5 : st.s1 + 5, st.side)
})()
if (SEEUFER) {
  // a footpath from the platform end down the meadow to the bank (it stops 20 m short of the nominal shore: the real
  // bank wanders, the builder takes the path on to the bench at the water)
  const F = SEEUFER, [lu, lv] = F.inv(LAKE.x, LAKE.z), D = Math.hypot(lu, lv - 16), reach = Math.max(10, D - LAKE.radius - 20), eu = lu / D, ev = (lv - 16) / D
  road('seeweg', 'path', 1.6, 'seeufer', via(F, [[0, 8.6], [0, 16], [eu * reach * 0.5 + 3, 16 + ev * reach * 0.5], [eu * reach, 16 + ev * reach]]))
}
if (CHAPEL) road('chapelPath', 'path', 1.5, 'chapel', via(CHAPEL, [[-52, 16], [-46, 40], [-34, 72], [-18, 104], [-6, 122], [0, 127]]))
if (FORSTHAUS) road('forstTrack', 'track', 3.0, 'forsthaus', via(FORSTHAUS, [[3, 54], [-8, 38], [-36, 29], [-84, 27], [-124, 31], [-150, 42]]), { landing: 'end' })

/**
 * Paved or gravelled ground beside the roads (the village square, the station forecourt, the farm and sawmill yards):
 * rectangles [u0, u1, v0, v1] in a site frame. roadDistance() counts them as road.
 */
export const AREAS = [
  { id: 'square', site: 'hirschbach', F: VILLAGE, rect: [-9, 24, 91, 117.5] },
  { id: 'forecourt', site: 'hirschbach', F: VILLAGE, rect: [-22, 22, 15.2, 31.3] },
  LINDENHOF && { id: 'lindenhofYard', site: 'lindenhof', F: LINDENHOF, rect: [-12, 26, 72, 97] },
  SONNHOF && { id: 'sonnhofYard', site: 'sonnhof', F: SONNHOF, rect: [-8, 20, 78, 96] },
  SAWMILL && { id: 'sawmillYard', site: 'saegewerk', F: SAWMILL, rect: [-26, 30, 48, 100] },
].filter(Boolean)
export const area = (id) => AREAS.find(a => a.id === id)

// ---- sampling ---------------------------------------------------------------------------------------------------
/** A road as points every ~step metres along a Catmull-Rom curve through its control points: [{x, z, tx, tz, d}]. */
export function sampleRoad(r, step = 2) {
  const P = r.pts, n = P.length, out = []
  const at = (i) => P[Math.max(0, Math.min(n - 1, i))]
  let d = 0, last = null
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), m = Math.max(1, Math.round(len / step))
    for (let k = i === 0 ? 0 : 1; k <= m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t
      const f = (a, b, c, e) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3)
      const x = f(p0[0], p1[0], p2[0], p3[0]), z = f(p0[1], p1[1], p2[1], p3[1])
      if (last) d += Math.hypot(x - last.x, z - last.z)
      last = { x, z, tx: 1, tz: 0, d }
      out.push(last)
    }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    out[i].tx = (b.x - a.x) / l; out[i].tz = (b.z - a.z) / l
  }
  return out
}

let _grid = null
const CELL = 24
function buildGrid() {
  _grid = new Map()
  for (const r of ROADS) {
    const s = sampleRoad(r, 3)
    for (let i = 0; i + 1 < s.length; i++) {
      const a = s[i], b = s[i + 1], seg = [a.x, a.z, b.x, b.z, r.width / 2]
      const x0 = Math.floor((Math.min(a.x, b.x) - 30) / CELL), x1 = Math.floor((Math.max(a.x, b.x) + 30) / CELL)
      const z0 = Math.floor((Math.min(a.z, b.z) - 30) / CELL), z1 = Math.floor((Math.max(a.z, b.z) + 30) / CELL)
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const k = cx * 100003 + cz; let l = _grid.get(k); if (!l) _grid.set(k, l = []); l.push(seg) }
    }
  }
}
/**
 * Distance (m) from a world point to the edge of the nearest road, lane, track, path or paved yard (negative on it);
 * 30 = none within reach. Pure and allocation free: meant for the terrain builder too (no grass tufts below ~0.6,
 * no shrubs below ~1.5, no tree trunks below ~3.5).
 */
export function roadDistance(x, z) {
  if (!_grid) buildGrid()
  let best = 30
  for (let i = 0; i < AREAS.length; i++) {
    const a = AREAS[i], F = a.F, r = a.rect, dx = x - F.x, dz = z - F.z
    if (dx > 400 || dx < -400 || dz > 400 || dz < -400) continue
    const q = F.inv(x, z), du = Math.max(r[0] - q[0], q[0] - r[1]), dv = Math.max(r[2] - q[1], q[1] - r[3])
    const d = du > 0 && dv > 0 ? Math.hypot(du, dv) : Math.max(du, dv)
    if (d < best) best = d
  }
  const l = _grid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL))
  if (!l) return best
  for (let i = 0; i < l.length; i++) {
    const s = l[i], dx = s[2] - s[0], dz = s[3] - s[1], q = dx * dx + dz * dz
    let t = q > 0 ? ((x - s[0]) * dx + (z - s[1]) * dz) / q : 0; t = t < 0 ? 0 : t > 1 ? 1 : t
    const d = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t) - s[4]
    if (d < best) best = d
  }
  return best
}

// ---- what is built: the footprints of buildings and other solid things -----------------------------------------------
/** The frame of the lake shore at the boathouse: u = out towards the middle of the lake, v = along the shore to the right. */
const SHORE = BOATHOUSE && (() => {
  const dx = LAKE.x - BOATHOUSE.x, dz = LAKE.z - BOATHOUSE.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, ox = BOATHOUSE.x, oz = BOATHOUSE.z
  return { x: ox, z: oz, p: (u, v) => [ox + ux * u - uz * v, oz + uz * u + ux * v], inv: (x, z) => [(x - ox) * ux + (z - oz) * uz, -(x - ox) * uz + (z - oz) * ux] }
})()
const NAMED = { hirschbach: VILLAGE, alphuette: VILLAGE, lindenhof: LINDENHOF, sonnhof: SONNHOF, saegewerk: SAWMILL, chapel: CHAPEL, forsthaus: FORSTHAUS, boathouse: SHORE }
/** The frame a site's footprints are kept in: by name for the planned sites, else 's:<chainage>:<side>' beside the line. */
export function footFrame(key) {
  if (NAMED[key]) return NAMED[key]
  const m = /^s:(-?[\d.]+):(-?1)$/.exec(key)
  return m ? frameAt(+m[1], +m[2]) : null
}
/** The key of the frame for a site (used when the table is generated). */
export function footKey(siteId, x, z) {
  if (NAMED[siteId]) return siteId
  let bs = 0, bd = 1e9
  for (let s = 0; s < MAIN_LENGTH; s += 10) { const t = trackPose('main', s), d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; bs = s } }
  return `s:${bs}:1`
}
/**
 * Every building and solid structure as an oriented rectangle in the world: { site, x, z, ax, az (unit axis of its
 * hx side), hx, hz (half sizes) }: houses, outbuildings, church (nave, tower, choir), inn, station building, barns,
 * sheds, stacks, heaps, the fountain, parked vehicles. Thin things (walls, fences, signs) and trees are left out.
 * The table (footprints.gen.js) is GENERATED from the scenery as built and kept in site frames, so it follows the
 * track and the plan; createScenery() checks it against what it builds and warns if the two have drifted apart
 * (then run `node out/scenery/genfoot.mjs`).
 */
export const FOOTPRINTS = []
for (const key of Object.keys(FOOT)) {
  const F = footFrame(key); if (!F) continue
  for (const [u, v, au, av, hx, hz] of FOOT[key]) {
    const p = F.p(u, v), q = F.p(u + au, v + av), ax = q[0] - p[0], az = q[1] - p[1], l = Math.hypot(ax, az) || 1
    FOOTPRINTS.push({ site: key, x: p[0], z: p[1], ax: ax / l, az: az / l, hx, hz })
  }
}
let _fgrid = null
function buildFootGrid() {
  _fgrid = new Map()
  for (const f of FOOTPRINTS) {
    const ex = Math.abs(f.ax) * f.hx + Math.abs(f.az) * f.hz + 30, ez = Math.abs(f.az) * f.hx + Math.abs(f.ax) * f.hz + 30
    const x0 = Math.floor((f.x - ex) / CELL), x1 = Math.floor((f.x + ex) / CELL), z0 = Math.floor((f.z - ez) / CELL), z1 = Math.floor((f.z + ez) / CELL)
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const k = cx * 100003 + cz; let l = _fgrid.get(k); if (!l) _fgrid.set(k, l = []); l.push(f) }
  }
}
/**
 * Distance (m) from a world point to the nearest road, paved area OR building / structure footprint (negative or 0
 * inside one; 30 = nothing within reach). Pure and allocation free, for the terrain builder: no grass at or below
 * ~0.6, no shrubs below ~1.5, no tree trunks below ~4 (crowns over roofs: more).
 */
export function builtDistance(x, z) {
  let best = roadDistance(x, z)
  if (!_fgrid) buildFootGrid()
  const l = _fgrid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL))
  if (!l) return best
  for (let i = 0; i < l.length; i++) {
    const f = l[i], dx = x - f.x, dz = z - f.z
    const a = Math.abs(dx * f.ax + dz * f.az) - f.hx, c = Math.abs(dz * f.ax - dx * f.az) - f.hz
    const d = a > 0 && c > 0 ? Math.hypot(a, c) : (a > c ? a : c)
    if (d < best) best = d
  }
  return best
}

/**
 * Places off the roads where the forest should stand back so that something can be seen from the train:
 * [{ id, x, z, r }]. The first ones are pure (known from the plan alone); the alpine hut's is added when the scenery
 * is built, because its place is searched on the terrain as it is (unless the plan has a site 'alphuette').
 */
export const CLEARINGS = []
/** The alpine hut: on the slope above Hirschbach, in the village frame (u, v); seen from the cab along the station straight. */
export const ALP_UV = [40, 430]
export const ALP = (() => { const p = VILLAGE.p(ALP_UV[0], ALP_UV[1]); return { x: p[0], z: p[1], s: VILLAGE.s } })()
{
  const c = site('chapel'), f = site('forsthaus')
  // the slope between the line and the chapel on its knoll: without it the chapel stands behind a wall of trees
  if (c && CHAPEL) for (const v of [28, 62, 96]) { const p = CHAPEL.p(-8, v); CLEARINGS.push({ id: 'chapel-slope', x: p[0], z: p[1], r: 42 }) }
  // the alp above the village with the hut on it: an open pasture on the slope, or the hut stands unseen in the forest
  for (const dv of [-170, -115, -60, -8]) { const p = VILLAGE.p(ALP_UV[0], ALP_UV[1] + dv); CLEARINGS.push({ id: 'alp', x: p[0], z: p[1], r: dv > -30 ? 50 : 65 }) }
  // a gap in the trees between the line and the forester's lodge
  if (f && FORSTHAUS) { const p = FORSTHAUS.p(2, 34); CLEARINGS.push({ id: 'forsthaus-gap', x: p[0], z: p[1], r: 20 }) }
}
