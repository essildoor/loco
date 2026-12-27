// The ground: one pure height function for the whole world (the player walks on it, the terrain mesh samples it, the
// forest and the buildings stand on it) and the vegetation masks derived from it. No three.js here: it runs in node.
//
// Shape: natural relief N(x, z), then the railway earthworks cut into it.
//   N = valley floor undulation (+-10 m along the line) + hills (from ~30 m off the line) + mountains (from ~400 m)
//       + the set pieces of the scenery plan (src/world/plan.js): the turning-tunnel massif in the west, the Rabenstein
//       spur, the rock passage ledge, the Hirschsee basin and its meadow, the mill pond, the level pads of the building
//       sites and the chapel knoll, and last the valley of the river Wildbach carved through everything.
//   Earthworks: within the formation half width of an open track (9.25 m; 6.9 / 6.0 m in the rock passage; 19.75 m on
//       the platform side of a station), on the depot yard, the ground is y = -0.60 exactly. Outside it may rise by at
//       most 0.65 m per metre (cut slope; up to 6 m per metre at the rock wall, after a fillet of scree) and fall by 0.55 m per metre (embankment;
//       0.9 on the ledge, 1.5 at bridge abutments). Tunnels and bridges are not "open track": behind a portal wall and
//       inside a bridge span the ground is let go of within 2 m.
import { trackPose, MAIN_LENGTH, SPUR_LENGTH, TUNNELS, BRIDGES, STATIONS, GALLERIES } from '../../sim/track.js'
import { PLAN } from '../plan.js'
import { noise2, fbm2, ridged2, sstep } from './noise.js'
import * as L from '../scenery/layout.js'

// What others have built on the land (pure tables of the scenery builder): roads, yards, building footprints.
const roadD = L.roadDistance ?? (() => 30)
/** Metres from a point to the nearest road, paved area or building footprint (<= 0 on one; 30 = nothing near). */
export const builtDistance = L.builtDistance ?? roadD

export const FORMATION_Y = -0.6
/** Flat formation half width (m) of ordinary open track. */
export const FORMATION_HALF = 9.25
/** Extra flat width (m) on the platform side of a station: flat to 19.75 m from the track centre. */
export const STATION_EXTRA = 10.5
/** The sun: a low afternoon sun in the south-west. Azimuth measured from south towards west; both in degrees. */
export const SUN = { azimuth: 50, elevation: 27 }
const SUN_X = -Math.sin(SUN.azimuth * Math.PI / 180), SUN_Z = Math.cos(SUN.azimuth * Math.PI / 180)   // horizontal unit vector towards the sun
/**
 * The big lake of the plan (Hirschsee): the line runs round three sides of it. The far (west) shore wanders +-18 m about
 * the radius; along the line (north-east round to the Hirschsee station) it stands 13 +- 5 m outside it: 62 ... 72 m from
 * the track centre, as near as the 60 m rule lets the water come.
 */
export const LAKE = { x: PLAN.lake.x, z: PLAN.lake.z, radius: PLAN.lake.radius, level: PLAN.lake.level }
const BAY = 69                                                              // m from the track centre to the bay's shore (+- 5)
const BAY_Z = (() => { const t = STATIONS.find(q => q.id === 'hirschsee'); return t ? trackPose('main', (t.s0 + t.s1) / 2).z - BAY : 1e9 })()
const BOAT_TH = (() => { const b = PLAN.sites.find(q => q.id === 'boathouse'); return b ? Math.atan2(b.x - LAKE.x, LAKE.z - b.z) * 57.29578 : 999 })()
/** The mill pond in the valley by the sawmill (an ellipse). */
export const POND = { x: 1540, z: -90, rx: 220, rz: 125, level: -7.0 }
/** The forester's pond: a small pool in the hollow north-west of the lodge, 36 m from the line (an ellipse). */
export const FOREST_POND = { x: 722, z: 737, rx: 11, rz: 8.5, level: -5.0 }
/** Flat railway land besides the tracks: [x0, x1, z0, z1]. Depot yard, and the strip between main line and depot road. */
export const FLATS = [[-395, -120, 2, 60], [-395, -20, -2, 15.6]]
/** The open meadow opposite the depot (north of the main line), so the mountains show over the forest edge. */
export const MEADOW = [-440, -70, -105, -9]
/** And the open ground south-west of the yard: no tall trees there, so the afternoon sun reaches the depot road. */
export const SUN_CLEARING = [-520, -90, 60, 128]
/** The valley floor between the two portals of the turning tunnel: hills stay low here. */
const DEPOT_VALLEY = [-650, 250, -40, 640]
const RP = PLAN.rockPassage
/** Rock passage: the wall side is flat to this far from the track centre (the terrain mesh, 1 m quads there, then stays clear of l = 5.4). */
export const RP_WALL = 6.9
/** The river fills the valley floor to a gravel bank this wide (m) at the foot of the walls; it is never narrower than 2 x RIVER_MIN. */
const RIVER_BANK = 9, RIVER_MIN = 12.5, RIVER_DEPTH = 2.3, WALL_STEEP = 1.3

const sat = (v) => v / Math.sqrt(Math.sqrt(1 + v * v * v * v))
const rectDist = (r, x, z) => {
  const dx = x < r[0] ? r[0] - x : x > r[1] ? x - r[1] : 0, dz = z < r[2] ? r[2] - z : z > r[3] ? z - r[3] : 0
  return dx === 0 ? dz : dz === 0 ? dx : Math.sqrt(dx * dx + dz * dz)
}

// ---- the tracks ------------------------------------------------------------------------------------------------------
const STEP = 4, CELL = 32, REACH = 64
let S = null, cells = null, gx0 = 0, gz0 = 0, gnx = 0, gnz = 0
let ENDS = null            // portals and abutments: x, z, dx, dz (unit, into the tunnel or the span), kind (1 portal, 0 abutment)
let BR = null              // bridge centre lines, coarse: ax, az, dx, dz, len
let DFG = null, dfx0 = 0, dfz0 = 0, dfnx = 0, dfnz = 0
const DFC = 48, DFMAX = 4200
let LBOX = [0, 0, 0, 0]
let SUNA = null, sq0 = 0, sqn = 0
const SQ = 24
/** Portal frames for the terrain shader and the builders: [{x, z, dx, dz}] (dx, dz = unit vector into the tunnel). */
export const PORTALS = []

function build() {
  // open track: the main loop without tunnels and bridges, and the spur
  const cuts = [...TUNNELS, ...BRIDGES]
  const inCut = (s) => cuts.some(c => s > c.s0 && s < c.s1)
  const marks = new Set([0, MAIN_LENGTH])
  for (let s = 0; s < MAIN_LENGTH; s += STEP) marks.add(s)
  for (const c of cuts) { marks.add(c.s0); marks.add(c.s1) }
  const ms = [...marks].sort((a, b) => a - b)
  const segs = []
  const push = (edge, id, s0, s1) => {
    const a = trackPose(edge, s0), b = trackPose(edge, s1)
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len > 1e-6) segs.push(a.x, a.z, (b.x - a.x) / len, (b.z - a.z) / len, len, s0, id)
  }
  for (let i = 0; i + 1 < ms.length; i++) if (!inCut((ms[i] + ms[i + 1]) / 2)) push('main', 0, ms[i], ms[i + 1])
  for (let s = 0; s < SPUR_LENGTH; s += STEP) push('spur', 1, s, Math.min(SPUR_LENGTH, s + STEP))
  S = new Float64Array(segs)
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
  for (let o = 0; o < S.length; o += 7) { x0 = Math.min(x0, S[o]); x1 = Math.max(x1, S[o]); z0 = Math.min(z0, S[o + 1]); z1 = Math.max(z1, S[o + 1]) }
  gx0 = x0 - 112; gz0 = z0 - 112
  LBOX = [x0, x1, z0, z1]
  gnx = Math.ceil((x1 + 112 - gx0) / CELL); gnz = Math.ceil((z1 + 112 - gz0) / CELL)
  const tmp = new Array(gnx * gnz)
  const reach = REACH + CELL * 0.7072 + STEP
  for (let k = 0; k < S.length / 7; k++) {
    const o = k * 7, mx = S[o] + S[o + 2] * S[o + 4] * 0.5, mz = S[o + 1] + S[o + 3] * S[o + 4] * 0.5
    const i0 = Math.max(0, Math.floor((mx - reach - gx0) / CELL)), i1 = Math.min(gnx - 1, Math.floor((mx + reach - gx0) / CELL))
    const j0 = Math.max(0, Math.floor((mz - reach - gz0) / CELL)), j1 = Math.min(gnz - 1, Math.floor((mz + reach - gz0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (Math.hypot(gx0 + (i + 0.5) * CELL - mx, gz0 + (j + 0.5) * CELL - mz) > reach) continue
      const c = j * gnx + i; (tmp[c] || (tmp[c] = [])).push(k)
    }
  }
  cells = new Array(gnx * gnz).fill(null)
  for (let c = 0; c < tmp.length; c++) if (tmp[c]) cells[c] = Int32Array.from(tmp[c])

  // ends of open track: portal walls (let go at once behind them) and bridge abutments
  const ends = []
  const end = (s, into, portal) => {
    const p = trackPose('main', s), dx = Math.cos(p.h) * into, dz = Math.sin(p.h) * into
    ends.push(p.x, p.z, dx, dz, portal ? 1 : 0)
    if (portal) PORTALS.push({ x: p.x, z: p.z, dx, dz })
  }
  for (const t of TUNNELS) { end(t.s0, 1, true); end(t.s1, -1, true) }
  for (const b of BRIDGES) { end(b.s0, 1, false); end(b.s1, -1, false) }
  ENDS = new Float64Array(ends)
  const br = []
  for (const b of BRIDGES) for (let s = b.s0 - 6; s < b.s1 + 5; s += 20) {
    const a = trackPose('main', s), c = trackPose('main', Math.min(b.s1 + 6, s + 20)), len = Math.hypot(c.x - a.x, c.z - a.z)
    br.push(a.x, a.z, (c.x - a.x) / len, (c.z - a.z) / len, len)
  }
  BR = new Float64Array(br)

  // far field: distance to the line (the turning tunnel left out, so the massif over it is a mountain), on a grid
  const kehr = TUNNELS.find(t => t.id === 'kehr') ?? TUNNELS[TUNNELS.length - 1]
  const pts = []
  for (let s = 0; s < kehr.s0; s += 80) { const p = trackPose('main', s); pts.push(p.x, p.z) }
  { const p = trackPose('main', kehr.s0); pts.push(p.x, p.z) }
  dfx0 = x0 - DFMAX - DFC; dfz0 = z0 - DFMAX - DFC
  dfnx = Math.ceil((x1 + DFMAX + DFC - dfx0) / DFC) + 1; dfnz = Math.ceil((z1 + DFMAX + DFC - dfz0) / DFC) + 1
  DFG = new Float32Array(dfnx * dfnz)
  const np = pts.length / 2 - 1
  const sg = new Float64Array(np * 5)
  for (let k = 0; k < np; k++) {
    const ax = pts[k * 2], az = pts[k * 2 + 1], vx = pts[k * 2 + 2] - ax, vz = pts[k * 2 + 3] - az, len = Math.hypot(vx, vz)
    sg[k * 5] = ax; sg[k * 5 + 1] = az; sg[k * 5 + 2] = vx / len; sg[k * 5 + 3] = vz / len; sg[k * 5 + 4] = len
  }
  for (let j = 0; j < dfnz; j++) for (let i = 0; i < dfnx; i++) {
    const x = dfx0 + i * DFC, z = dfz0 + j * DFC
    let best = 1e18
    for (let o = 0; o < sg.length; o += 5) {
      const px = x - sg[o], pz = z - sg[o + 1]
      let t = px * sg[o + 2] + pz * sg[o + 3]
      t = t < 0 ? 0 : t > sg[o + 4] ? sg[o + 4] : t
      const ex = px - sg[o + 2] * t, ez = pz - sg[o + 3] * t, d2 = ex * ex + ez * ez
      if (d2 < best) best = d2
    }
    DFG[j * dfnx + i] = Math.sqrt(best)
  }

  // the sun gap: for each lateral coordinate q (across the sun's azimuth), how far towards the sun the line reaches
  let q0 = 1e9, q1 = -1e9
  for (let k = 0; k < pts.length; k += 2) { const q = pts[k] * SUN_Z - pts[k + 1] * SUN_X; q0 = Math.min(q0, q); q1 = Math.max(q1, q) }
  sq0 = q0; sqn = Math.ceil((q1 - q0) / SQ) + 1
  const raw = new Float32Array(sqn).fill(-1e9)
  for (let k = 0; k + 3 < pts.length; k += 2) for (let t = 0; t < 1; t += 0.125) {
    const x = pts[k] + (pts[k + 2] - pts[k]) * t, z = pts[k + 1] + (pts[k + 3] - pts[k + 1]) * t
    const i = Math.round((x * SUN_Z - z * SUN_X - q0) / SQ), a = x * SUN_X + z * SUN_Z
    if (a > raw[i]) raw[i] = a
  }
  for (let i = 1; i < sqn; i++) if (raw[i] < -1e8) raw[i] = raw[i - 1]
  for (let i = sqn - 2; i >= 0; i--) if (raw[i] < -1e8) raw[i] = raw[i + 1]
  SUNA = new Float32Array(sqn)
  for (let i = 0; i < sqn; i++) { let m = -1e9; for (let k = Math.max(0, i - 3); k <= Math.min(sqn - 1, i + 3); k++) m = Math.max(m, raw[k]); SUNA[i] = m }

  buildFeatures()
}

/** Scratch result of the last nearTrack() call (no allocation): distance, chainage, side (+1 = right of increasing s), edge (0 main, 1 spur). */
const Q = { d: 1e9, s: 0, side: 1, edge: 0 }
function nearTrack(x, z) {
  if (!S) build()
  const ci = Math.floor((x - gx0) / CELL), cj = Math.floor((z - gz0) / CELL)
  if (ci < 0 || cj < 0 || ci >= gnx || cj >= gnz) return (Q.d = 1e9)
  const list = cells[cj * gnx + ci]
  if (!list) return (Q.d = 1e9)
  let best = 1e18, bo = 0, bt = 0
  for (let k = 0; k < list.length; k++) {
    const o = list[k] * 7, px = x - S[o], pz = z - S[o + 1]
    let t = px * S[o + 2] + pz * S[o + 3]
    t = t < 0 ? 0 : t > S[o + 4] ? S[o + 4] : t
    const ex = px - S[o + 2] * t, ez = pz - S[o + 3] * t, d2 = ex * ex + ez * ez
    if (d2 < best) { best = d2; bo = o; bt = t }
  }
  const d = Math.sqrt(best)
  if (d > REACH) return (Q.d = 1e9)
  Q.s = S[bo + 5] + bt; Q.edge = S[bo + 6]
  Q.side = S[bo + 2] * (z - S[bo + 1]) - S[bo + 3] * (x - S[bo]) >= 0 ? 1 : -1
  return (Q.d = d)
}

/** Distance (m) to the main line (the turning tunnel excluded), from a 48 m grid: good to a few metres, capped at 4,200. */
export function lineDistance(x, z) {
  if (!S) build()
  const fx = (x - dfx0) / DFC, fz = (z - dfz0) / DFC
  if (fx < 0 || fz < 0 || fx >= dfnx - 1 || fz >= dfnz - 1) return DFMAX
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, c = j * dfnx + i
  const d = DFG[c] * (1 - u) * (1 - v) + DFG[c + 1] * u * (1 - v) + DFG[c + dfnx] * (1 - u) * v + DFG[c + dfnx + 1] * u * v
  return d > DFMAX ? DFMAX : d
}

/** Horizontal distance (m) to the nearest bridge centre line (1e9 if none within 200 m). Trees keep off bridges too. */
export function bridgeDistance(x, z) {
  if (!S) build()
  let best = 4e4
  for (let o = 0; o < BR.length; o += 5) {
    const px = x - BR[o], pz = z - BR[o + 1]
    if (px > 220 || px < -220 || pz > 220 || pz < -220) continue
    let t = px * BR[o + 2] + pz * BR[o + 3]
    t = t < 0 ? 0 : t > BR[o + 4] ? BR[o + 4] : t
    const ex = px - BR[o + 2] * t, ez = pz - BR[o + 3] * t, d2 = ex * ex + ez * ez
    if (d2 < best) best = d2
  }
  return best < 4e4 ? Math.sqrt(best) : 1e9
}

// what the last railDistance() call found about the earthworks allowed here
let rHalf = FORMATION_HALF, rUp = 0.65, rDn = 0.55, rToe = 1
/**
 * Effective distance (m) to railway land: <= the formation half width means formation. Exact up to 60 m, >= 60 beyond.
 * Leaves the nearest-track data in the scratch record (see lastTrackHit()).
 */
export function railDistance(x, z) {
  let d = nearTrack(x, z)
  rHalf = FORMATION_HALF; rUp = 0.65; rDn = 0.55; rToe = 1
  if (d < 1e8) {
    if (Q.edge === 0) {
      const s = Q.s
      // stations: platform ground on the platform side, from 10 m before to 10 m beyond the platform
      for (let i = 0; i < STATIONS.length; i++) {
        const t = STATIONS[i]
        if (Q.side === t.side && s > t.s0 - 60 && s < t.s1 + 60) d = Math.max(0, d - STATION_EXTRA * sstep(t.s0 - 60, t.s0 - 12, s) * (1 - sstep(t.s1 + 12, t.s1 + 60, s)))
      }
      // the rock passage: a ledge, the wall close on one side, the drop close on the other
      if (s > RP.s0 - 50 && s < RP.s1 + 50) {
        const w = sstep(RP.s0 - 50, RP.s0, s) * (1 - sstep(RP.s1, RP.s1 + 50, s))
        if (Q.side === RP.wallSide) {
          rHalf += (RP_WALL - rHalf) * w; rUp += (7 - rUp) * w
          // behind a rockfall gallery the wall stands straight up from its foot, so the rock meets the roof
          for (let i = 0; i < GALLERIES.length; i++) { const g = GALLERIES[i]; rToe = Math.min(rToe, 1 - sstep(g.s0 - 25, g.s0 - 5, s) * (1 - sstep(g.s1 + 5, g.s1 + 25, s))) }
        } else { rHalf += (6 - rHalf) * w; rDn += (0.9 - rDn) * w }
      }
    }
    // behind a portal wall the line is underground, inside a bridge span it is in the air: let go of the ground
    for (let o = 0; o < ENDS.length; o += 5) {
      const ax = x - ENDS[o], az = z - ENDS[o + 1]
      if (ax > 90 || ax < -90 || az > 90 || az < -90) continue
      const along = ax * ENDS[o + 2] + az * ENDS[o + 3]
      if (ENDS[o + 4] === 1) { if (along > 1) d += 60 * (along - 1) }
      else { if (along > 0) d += 100 * along; rDn += (1.5 - rDn) * (1 - sstep(25, 70, Math.sqrt(ax * ax + az * az))) }
    }
  }
  for (let i = 0; i < FLATS.length; i++) {
    const r = rectDist(FLATS[i], x, z) + 3.5
    if (r < d) { d = r; rHalf = FORMATION_HALF; rUp = 0.65; rDn = 0.55 }
  }
  return d
}
/** After railDistance(): which side of the nearest track the point is on (+1 = right of increasing s) and where. */
export function lastTrackHit() { return Q }

// ---- the set pieces ----------------------------------------------------------------------------------------------------
// Hand-placed massifs: x, z, radius, extra height, extra ridge gain: north, east, south, south-east and west of the loop.
const PEAKS = [3600, -4300, 4200, 260, 0.75, 9800, -900, 4200, 250, 0.7, 2200, 4700, 3600, 180, 0.5, 7200, 4300, 3400, 200, 0.55, -3400, -900, 3000, 250, 0.6]
const N0 = noise2(7.7, 0.31)
const RIDGE = (() => { const t = PLAN.ridge.tunnel, a = trackPose('main', t.s0), b = trackPose('main', t.s1); return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, half: Math.hypot(b.x - a.x, b.z - a.z) / 2 } })()
const SITES = [
  ...PLAN.sites.map(s => ({ id: s.id, x: s.x, z: s.z, radius: s.radius, knoll: s.knoll ?? 0, h0: 0, margin: s.knoll ? 45 : Math.max(16, s.radius * 0.35), fixed: false })),
  // level crossings: the road comes up to the line on even ground
  ...PLAN.crossings.map(c => ({ id: 'crossing-' + c.id, x: c.x, z: c.z, radius: 16, knoll: 0, h0: FORMATION_Y + 0.1, margin: 34, fixed: true })),
]
let RPL = null             // the rock passage centre line: x, z, dx, dz, len, s0
let RV = null              // the river: per node x, z, level, rim half width, rim height, valley side slope
let RVBOX = [0, 0, 0, 0]
let OPEN = null            // open country strips: per strip a polyline and its parameters
const VB = BRIDGES.map(b => { const m = trackPose('main', (b.s0 + b.s1) / 2); return { x: m.x, z: m.z } })
let RPBOX = [0, 0, 0, 0]

function buildFeatures() {
  // rock passage polyline, a little longer than the passage
  const rp = []
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
  for (let s = RP.s0 - 80; s < RP.s1 + 80; s += 10) {
    const a = trackPose('main', s), b = trackPose('main', s + 10), len = Math.hypot(b.x - a.x, b.z - a.z)
    rp.push(a.x, a.z, (b.x - a.x) / len, (b.z - a.z) / len, len, s)
    x0 = Math.min(x0, a.x, b.x); x1 = Math.max(x1, a.x, b.x); z0 = Math.min(z0, a.z, b.z); z1 = Math.max(z1, a.z, b.z)
  }
  RPL = new Float64Array(rp)
  RPBOX = [x0 - 360, x1 + 360, z0 - 360, z1 + 360]
  // the river: the plan's centre line, run out to the north (rising into the mountains) and to the south
  const P = PLAN.river.path, n = P.length
  const lv = [10, -6, -13, PLAN.river.levelAtBridge, -20.5, -21.5, PLAN.river.levelAtViaduct, -27, -33]
  const rim = [42, 46, 60, 70, 78, 84, 86, 72, 52], wall = [0.9, 0.9, 0.8, 0.75, 0.5, 0.45, 0.45, 0.6, 0.9], rimH = [15, 15, 16, 0, 19, 21, 0, 20, 16]
  const nodes = []
  const ext = (a, b, d) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); return [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d] }
  const north = ext(P[0], P[1], 2600), south = ext(P[n - 1], P[n - 2], 4200)
  nodes.push(north[0], north[1], 220, 40, 14, 0.9)
  for (let i = 0; i < n; i++) nodes.push(P[i][0], P[i][1], lv[i], rim[i], rimH[i], wall[i])
  nodes.push(south[0], south[1], -70, 46, 15, 0.9)
  RV = new Float64Array(nodes)
  x0 = 1e9; x1 = -1e9; z0 = 1e9; z1 = -1e9
  for (let o = 0; o < RV.length; o += 6) { x0 = Math.min(x0, RV[o]); x1 = Math.max(x1, RV[o]); z0 = Math.min(z0, RV[o + 1]); z1 = Math.max(z1, RV[o + 1]) }
  RVBOX = [x0 - 1500, x1 + 1500, z0 - 1500, z1 + 1500]
  // at each bridge the top of the valley wall (3.8 m below the formation: y = -4.4, a 7 m rock shelf) passes through the nearer abutment
  for (const [bi, ni] of [[0, 4], [1, 7]]) {
    const b = BRIDGES[bi]
    RV[ni * 6 + 4] = FORMATION_Y - 3.8 - RV[ni * 6 + 2]
    for (let it = 0; it < 5; it++) {
      let m = 1e9
      for (const s of [b.s0, b.s1]) { const p = trackPose('main', s), r = riverQuery(p.x, p.z); m = Math.min(m, r - RQ.rim) }
      RV[ni * 6 + 3] += m
    }
  }
  // open country strips
  OPEN = PLAN.open.map(([s0, s1, side, depth]) => {
    const pl = []
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
    for (let s = s0; s < s1 - 1; s += 20) {
      const a = trackPose('main', s), b = trackPose('main', Math.min(s1, s + 20)), len = Math.hypot(b.x - a.x, b.z - a.z)
      pl.push(a.x, a.z, (b.x - a.x) / len, (b.z - a.z) / len, len)
      x0 = Math.min(x0, a.x, b.x); x1 = Math.max(x1, a.x, b.x); z0 = Math.min(z0, a.z, b.z); z1 = Math.max(z1, a.z, b.z)
    }
    return { pl: new Float64Array(pl), side, depth, box: [x0 - depth - 60, x1 + depth + 60, z0 - depth - 60, z1 + depth + 60] }
  })
  // the pads: the height the land has there, kept near rail level where the pad lies close to the line
  for (const st of SITES) {
    if (st.fixed) continue
    let h = natural(st.x, st.z, true)
    for (let a = 0; a < 6; a++) h += natural(st.x + Math.cos(a * 1.0472) * st.radius * 0.5, st.z + Math.sin(a * 1.0472) * st.radius * 0.5, true)
    h /= 7
    const room = lineDistance(st.x, st.z) - st.radius - FORMATION_HALF
    if (room < 0) h = FORMATION_Y + 0.3
    else { const lim = 1 + 0.12 * room; h = Math.max(FORMATION_Y - lim, Math.min(FORMATION_Y + lim, h)) }
    st.h0 = h + st.knoll
  }
}

// the river: nearest point of its centre line. Fills RQ.
const RQ = { r: 1e9, level: 0, rim: 50, rimH: 15, wall: 0.9, t: 0, half: 12.5, rise: 3.3 }
function riverQuery(x, z) {
  if (x < RVBOX[0] || x > RVBOX[1] || z < RVBOX[2] || z > RVBOX[3]) return (RQ.r = 1e9)
  // the stream wanders about the plan's line, except where it passes under the bridges
  x += (46 * noise2(z / 240 + 5.1, 0.37) + 14 * noise2(z / 83 - 2.2, 1.9)) * sstep(110, 300, Math.min(Math.abs(z - VB[0].z), Math.abs(z - VB[1].z)))
  let best = 1e18, bo = 0, bt = 0
  for (let o = 0; o + 6 < RV.length; o += 6) {
    const vx = RV[o + 6] - RV[o], vz = RV[o + 7] - RV[o + 1], px = x - RV[o], pz = z - RV[o + 1]
    let t = (px * vx + pz * vz) / (vx * vx + vz * vz); t = t < 0 ? 0 : t > 1 ? 1 : t
    const ex = px - vx * t, ez = pz - vz * t, d2 = ex * ex + ez * ez
    if (d2 < best) { best = d2; bo = o; bt = t }
  }
  const u = bt * bt * (3 - 2 * bt)        // the cross-section eases from node to node; the level falls evenly
  RQ.level = RV[bo + 2] + (RV[bo + 8] - RV[bo + 2]) * bt
  RQ.rim = RV[bo + 3] + (RV[bo + 9] - RV[bo + 3]) * u
  RQ.rimH = RV[bo + 4] + (RV[bo + 10] - RV[bo + 4]) * u
  RQ.wall = RV[bo + 5] + (RV[bo + 11] - RV[bo + 5]) * u
  RQ.t = bo / 6 + bt
  // the floor rises 3.3 m from the water to the foot of the walls, but under the viaduct it is all but level (0.9 m),
  // so the piers' plinths at -22.6 stand clear of it
  RQ.rise = 3.3 - 2.4 * (1 - sstep(0.06, 0.5, Math.abs(RQ.t - 7)))
  RQ.half = Math.max(RIVER_MIN, RQ.rim - (RQ.rimH - RQ.rise) / WALL_STEEP - RIVER_BANK)
  return (RQ.r = Math.sqrt(best))
}
/** The river at a point: fills and returns out = {r: distance from its centre line, level: water level there, rim: half width of the valley floor and walls, half: half width of the water}. */
export function riverInfo(x, z, out) { if (!S) build(); out.r = riverQuery(x, z); out.level = RQ.level; out.rim = RQ.rim; out.half = RQ.half; return out }
/** The river's centre line as [x, z, level] nodes (north to south), for the water mesh. */
export function riverNodes() { if (!S) build(); const a = []; for (let o = 0; o < RV.length; o += 6) a.push([RV[o], RV[o + 1], RV[o + 2]]); return a }

// signed lateral offset from a polyline (+ = right of its direction); also sets plS (chainage) and plEnd (distance beyond its ends)
let plS = 0, plEnd = 0
function lateral(pl, stride, x, z) {
  let best = 1e18, bo = 0, bt = 0
  const last = pl.length - stride
  for (let o = 0; o <= last; o += stride) {
    const px = x - pl[o], pz = z - pl[o + 1]
    let t = px * pl[o + 2] + pz * pl[o + 3]
    t = t < 0 ? 0 : t > pl[o + 4] ? pl[o + 4] : t
    const ex = px - pl[o + 2] * t, ez = pz - pl[o + 3] * t, d2 = ex * ex + ez * ez
    if (d2 < best) { best = d2; bo = o; bt = t }
  }
  const px = x - pl[bo], pz = z - pl[bo + 1], along = px * pl[bo + 2] + pz * pl[bo + 3]
  plS = stride > 5 ? pl[bo + 5] + bt : 0
  plEnd = bo === 0 && along < 0 ? -along : bo === last && along > pl[bo + 4] ? along - pl[bo + 4] : 0
  return (pl[bo + 2] * pz - pl[bo + 3] * px >= 0 ? 1 : -1) * Math.sqrt(best)
}

/** Open country (meadow, field) at a point, 0 ... 1. */
export function openCountry(x, z) {
  if (!S) build()
  let m = 0
  for (let i = 0; i < OPEN.length; i++) {
    const a = OPEN[i], b = a.box
    if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) continue
    const l = lateral(a.pl, 5, x, z) * a.side
    if (l < -2 || l > a.depth + 50 || plEnd > 40) continue
    const edge = 22 * noise2(x / 60 + i * 7.1, z / 60)                  // a ragged forest edge, not a ruled line
    const w = (1 - sstep(a.depth - 15 + edge, a.depth + 25 + edge, l)) * (1 - sstep(0, 40, plEnd))
    if (w > m) m = w
  }
  return m
}

/** Inside a building site's pad or on a crossing (plus a small margin)? 0 ... 1. */
export function siteMask(x, z) {
  let m = 0
  for (let i = 0; i < SITES.length; i++) {
    const st = SITES[i], dx = x - st.x, dz = z - st.z
    if (dx > st.radius + 12 || dx < -st.radius - 12 || dz > st.radius + 12 || dz < -st.radius - 12) continue
    const w = 1 - sstep(st.radius + 2, st.radius + 10, Math.sqrt(dx * dx + dz * dz))
    if (w > m) m = w
  }
  return m
}
/** The pads as built: [{id, x, z, radius, y}] (y = the level of the pad). */
export function sitePads() { if (!S) build(); return SITES.map(s => ({ id: s.id, x: s.x, z: s.z, radius: s.radius, y: s.h0 })) }

export const pondE = (x, z) => { const a = (x - POND.x) / POND.rx, b = (z - POND.z) / POND.rz; return Math.sqrt(a * a + b * b) }
/** Radial coordinate of the Hirschsee: the shore is where this equals LAKE.radius. */
export const lakeR = (x, z) => {
  const dx = x - LAKE.x, dz = z - LAKE.z, d = Math.sqrt(dx * dx + dz * dz)
  let th = Math.atan2(dx, -dz) * 57.29578; if (th < -90) th += 360          // bearing from the centre: 0 north, 90 east, 180 south
  const b = sstep(-5, 25, th) * (1 - sstep(215, 240, th))                   // (the boathouse stands at -16, the Hirschsee platform at 201 ... 217)
  let B = 13 * b, calm = b
  if (th > 202.5 && th < 252) {
    // the bay before the Hirschsee platform: the shore runs along the straight there, BAY m from the track centre, from
    // just west of the footpath to the water (bearing 200.7) to just beyond the platform's west end
    const c = Math.cos((th - 180) * 0.01745329), w = sstep(202.5, 208, th) * (1 - sstep(222, 252, th))
    const bay = ((BAY_Z - LAKE.z) / c - LAKE.radius) * w, far = (BAY_Z + BAY - LAKE.z) / c       // far = where this bearing meets the line
    if (bay > B) B += (bay - B) * (1 - sstep(far - 30, far + 60, d))        // (beyond the line the land is as it was)
    if (w > calm) calm = w
  }
  // (no wandering at the boathouse: its jetty stands on the plan's shore line)
  return d - B - (18 - 13 * calm) * sstep(4, 10, Math.abs(th - BOAT_TH)) * noise2(x / 150 + 2.6, z / 150 - 7.3)
}

// 1 on the sides of the lake the line runs round (north, east, south: open meadow), 0 on the far, western shore (forest)
export const lakeEast = (x, z) => {
  let th = Math.atan2(x - LAKE.x, LAKE.z - z) * 57.29578; if (th < -90) th += 360
  return sstep(-70, -40, th) * (1 - sstep(222, 250, th))
}

// the forest stands back here (ragged edges): the scenery builder's clearings and the one round the forester's pond
const CLR = [...(L.CLEARINGS ?? []).flatMap(c => [c.x, c.z, c.r]), FOREST_POND.x, FOREST_POND.z - 6, 25]
/** 0 inside a clearing, 1 outside. */
export function clearing(x, z) {
  let f = 1
  for (let i = 0; i < CLR.length; i += 3) {
    const dx = x - CLR[i], dz = z - CLR[i + 1], r = CLR[i + 2] * 1.25
    if (dx > r || dx < -r || dz > r || dz < -r) continue
    f *= sstep(0.84, 1.04, Math.sqrt(dx * dx + dz * dz) / CLR[i + 2] + 0.2 * noise2(x / 14 + 3.1, z / 14 - 8.2))
  }
  return f
}
/** Radial coordinate of the forester's pond: 1 at its shore (a slightly irregular ellipse). */
export const fpondE = (x, z) => { const a = (x - FOREST_POND.x) / FOREST_POND.rx, b = (z - FOREST_POND.z) / FOREST_POND.rz; return Math.sqrt(a * a + b * b) + 0.1 * noise2(x / 7 + 1.3, z / 7 - 4.1) }

// ---- natural relief -----------------------------------------------------------------------------------------------------
function natural(x, z, raw) {
  const dF = lineDistance(x, z)
  const aH = sstep(25, 420, dF)
  // on a road and beside it the small bumps are graded out (the road meshes lie on this ground)
  let sm = 1
  if (!raw) { const rd = roadD(x, z); if (rd < 9) sm = sstep(0.5, 9, rd) }
  // the valley floor: what makes the line run in cuttings and on embankments
  let und = 0.5 + 9 * noise2(x / 520 + 3.1, z / 520 - 1.7) + 3.2 * noise2(x / 170 + 9.2, z / 170 + 4.4)
    + (0.4 + 0.4 * sm) * noise2(x / 45 + 1.9, z / 45 + 6.6) + 0.22 * sm * noise2(x / 11, z / 11)
  // keep the depot on level ground
  const dy = rectDist(FLATS[0], x, z)
  if (dy < 240) und += (-0.9 + 0.5 * noise2(x / 60, z / 60) + 0.15 * sm * noise2(x / 11, z / 11) - und) * (1 - sstep(50, 240, dy))
  let h = und
  if (aH > 0) {
    const hl = fbm2(x / 650 + 1.3, z / 650 + 8.1, 4)
    const floor = 0.18 + 0.82 * sstep(0, 260, rectDist(DEPOT_VALLEY, x, z))
    h += aH * floor * (40 + 62 * hl + 11 * noise2(x / 130 + 5.5, z / 130 - 2.2) + 2.2 * sm * noise2(x / 37, z / 37))
  }
  const aM = sstep(320, 3600, dF)
  if (aM > 0) {
    const r = ridged2(x / 5200 + 0.7, z / 5200 + 3.3, 6)
    const f = fbm2(x / 1700 + 4.2, z / 1700 + 1.1, 5)
    let big = 0.55 + 0.45 * noise2(x / 14000 + 2.2, z / 14000 - 0.6), lift = 0   // some massifs are higher than others
    for (let i = 0; i < PEAKS.length; i += 5) {                                 // and a few stand where the views want them
      const q = ((x - PEAKS[i]) * (x - PEAKS[i]) + (z - PEAKS[i + 1]) * (z - PEAKS[i + 1])) / (PEAKS[i + 2] * PEAKS[i + 2])
      if (q < 1) { const w = (1 - q) * (1 - q); big += PEAKS[i + 4] * w; lift += PEAKS[i + 3] * w }
    }
    // crags and gullies on top of the big shapes
    const crag = (ridged2(x / 880 + 9.1, z / 880 - 3.7, 3) - 0.45) * 150 + (ridged2(x / 210 - 1.4, z / 210 + 6.2, 2) - 0.45) * 34
    let mt = Math.pow(aM, 1.25) * (170 + 2300 * Math.pow(r, 1.7) * big + 300 * f + lift + crag * (0.35 + r))
    // the afternoon sun must reach the line: south-west of it the mountains stay under ~15 degrees as seen from the track
    const fi = (x * SUN_Z - z * SUN_X - sq0) / SQ
    const i = fi < 0 ? 0 : fi > sqn - 1 ? sqn - 1 : Math.round(fi)
    const l = x * SUN_X + z * SUN_Z - SUNA[i]
    if (l > 0) {
      const out = fi < 0 ? -fi * SQ : fi > sqn - 1 ? (fi - sqn + 1) * SQ : 0, cap = 35 + 0.24 * l
      if (mt > cap * 0.6) mt += (cap * sat(mt / cap) - mt) * (1 - sstep(0, 2500, out))
    }
    h += mt
  }
  // the turning-tunnel massif: one mountain face along x = -530 ... -570 with both portals in it, 600 m apart.
  // High to the north-west; south of the north portal it stays low enough for the afternoon sun to reach the depot.
  {
    const zo = z < 0 ? -z : z > 600 ? z - 600 : 0, zp = Math.min(Math.abs(z), Math.abs(z - 600))
    const face = -530 - 40 * sstep(60, 160, z) * (1 - sstep(440, 540, z))
    const u = face - x + 70 * (noise2(z / 350 + 7.7, 0.31) - N0) * sstep(40, 140, zp) - 0.25 * zo
    if (u > 0) {
      const top = 460 - 290 * sstep(40, 330, z)
      const ramp = u < 70 ? 15 * (u / 70) * (u / 70) : 15 + top * (1 - Math.exp(-0.52 * (u - 70) / top))
      h += ramp - und * sstep(0, 70, u)
    }
  }
  // the Rabenstein spur: a ridge coming down from the southern mountains across the line; the tunnel goes through it
  {
    const ax = Math.abs(x - RIDGE.x), dz = z - RIDGE.z
    if (ax < RIDGE.half + 60 && dz > -340 && dz < 900) {
      const crest = dz < 0 ? 34 * (1 - sstep(40, 330, -dz)) : 34 + 0.2 * Math.min(dz, 600)
      const R = crest * (1 - sstep(RIDGE.half - 40, RIDGE.half + 50, ax)) * (1 - sstep(600, 900, dz))
      h += R - und * sstep(0, 12, R)
    }
  }
  // the rock passage: a ledge on a steep hillside. A rock wall on the outside of the curve, the ground falling away on
  // the inside to a side valley 36 m below the rail.
  if (x > RPBOX[0] && x < RPBOX[1] && z > RPBOX[2] && z < RPBOX[3]) {
    const l = lateral(RPL, 6, x, z) * RP.wallSide, s = plS
    const wS = sstep(RP.s0 - 60, RP.s0 + 10, s) * (1 - sstep(RP.s1 - 10, RP.s1 + 60, s)) * (1 - sstep(0, 60, plEnd))
    if (wS > 0) {
      let t, wL
      if (l > 0) {
        const W = 24 + 6 * noise2(s / 70 + 2.3, 0.7)
        t = W * sstep(5.5, 11.5, l) + 0.5 * Math.max(0, Math.min(l, 130) - 11.5) + 0.12 * Math.max(0, l - 130)
          + (2.2 * noise2(x / 23, z / 23) + 0.9 * noise2(x / 7, z / 7)) * sstep(7, 26, l)
        wL = 1 - sstep(130, 300, l)
      } else {
        const a = -l
        t = -36 * sat(0.9 * Math.max(0, a - 6) / 36) + (2.5 * noise2(x / 60 + 4, z / 60) + 0.8 * noise2(x / 19, z / 19)) * sstep(14, 60, a)
        wL = 1 - sstep(190, 350, a)
      }
      h += (FORMATION_Y + t - h) * wS * wL
    }
  }
  // the country round the truss bridge and the viaduct: the land stands a little above rail level, the river cuts it
  for (let i = 0; i < VB.length; i++) {
    const dx = x - VB[i].x, dz = z - VB[i].z
    if (dx > 420 || dx < -420 || dz > 420 || dz < -420) continue
    const p = 2.5 + 2.5 * noise2(x / 90 + 1.7, z / 90 - 6.1)
    if (h < p) h += (p - h) * (1 - sstep(260, 420, Math.sqrt(dx * dx + dz * dz)))
  }
  // the Hirschsee: a shallow basin, and the open meadow that rises gently from its shore to the line
  let lakeO = 1e9
  if (x > LAKE.x - 760 && x < LAKE.x + 760 && z > LAKE.z - 760 && z < LAKE.z + 760) {
    const rl = lakeR(x, z)
    if (rl < 720) {
      const o = rl - LAKE.radius, west = 1 - lakeEast(x, z)
      lakeO = o
      const p = o < 0 ? LAKE.level - 0.02 - 5 * (1 - sstep(-90, 0, o))
        : LAKE.level + 0.22 * sstep(0, 5, o) + Math.min(o, 60) * 0.03 + Math.min(Math.max(0, o - 60), 125) * 0.012 + Math.max(0, o - 185) * 0.005 + (0.35 * noise2(x / 48, z / 48) + 0.15 * sm * noise2(x / 13, z / 13)) * sstep(6, 50, o)
      h += (p - h) * (1 - sstep(600 - 180 * west, 720 - 180 * west, rl))   // the west shore is the far shore: hills come down to it
    }
  }
  // the mill pond
  {
    const e = pondE(x, z)
    if (e < 2.7 && h > -2.5) h += (-2.5 + 0.35 * (h + 2.5) - h) * (1 - sstep(1.2, 2.7, e))   // gentle shores, not a crater
    if (e < 1.7) {
      h += (-13.5 - h) * (1 - sstep(0.5, 1.4, e))
      if (h < -6.2) h += (-6.2 - h) * sstep(0.95, 1.1, e) * (1 - sstep(1.5, 1.7, e))
    }
  }
  if (raw) return h
  // the building sites: level pads (the chapel's on a knoll), and even ground at the level crossings
  for (let i = 0; i < SITES.length; i++) {
    const st = SITES[i], dx = x - st.x, dz = z - st.z, reach = st.radius + st.margin
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue
    h += (st.h0 - h) * (1 - sstep(st.radius, reach, Math.sqrt(dx * dx + dz * dz)))
    if (lakeO < 0) h = Math.min(h, LAKE.level - 0.02 - 5 * (1 - sstep(-90, 0, lakeO)))      // (a pad on the shore ends at the water)
  }
  // the forester's pond: a pool in a hollow, a low bank holding the water on the downhill side
  {
    const dx = x - FOREST_POND.x, dz = z - FOREST_POND.z
    if (dx < 30 && dx > -30 && dz < 30 && dz > -30) {
      const e = fpondE(x, z), lv = FOREST_POND.level
      if (e < 1) h = lv - 0.05 - 0.95 * (1 - e * e)
      else if (e < 2.3) {
        const lo = lv - 0.05 + 0.22 * sstep(1, 1.2, e), hi = lo + 2.6 * Math.max(0, e - 1.2)
        if (h < lo) h += (lo - h) * (1 - sstep(1.4, 2.3, e)); else if (h > hi) h = hi
      }
    }
  }
  // the river Wildbach: a channel, a gravel floor, rock walls, and valley sides rising to whatever the land is
  const r = riverQuery(x, z)
  if (r < 1400) {
    const zb = RQ.level
    let rim = RQ.rim
    {
      const ax = x - VB[0].x, az = z - VB[0].z, bx = x - VB[1].x, bz = z - VB[1].z
      rim += 3 * noise2(x / 55 + 9.9, z / 55 + 0.4) * sstep(110, 260, Math.sqrt(Math.min(ax * ax + az * az, bx * bx + bz * bz)))
    }
    // the walls stand at 52 degrees
    const rise = RQ.rise, half = RQ.half, fk = rise / 3.3
    const rf = Math.max(half + 5, rim - (RQ.rimH - rise) / WALL_STEEP)
    let p
    if (r <= half) { const u = r / half; p = zb - RIVER_DEPTH * (1 - u * u * u) + 0.22 * noise2(x / 5, z / 5) * (1 - u) }
    else if (r <= rf) p = zb + rise * Math.pow((r - half) / (rf - half), 1.3) + fk * (0.3 * noise2(x / 9, z / 9) + 0.2) * sstep(half, half + 3, r)   // a gravel bank
    else if (r <= rim) p = zb + rise + (RQ.rimH - rise) * (r - rf) / (rim - rf)
    else p = zb + RQ.rimH + RQ.wall * Math.max(0, r - rim - 7)
    if (r <= rf || p < h) h += (p - h) * (1 - sstep(1300, 2100, dF))      // (in the far mountains its valley is lost in the relief)
  }
  return h
}

/** Ground height (m) at a world point. Rail top is y = 0; the formation is -0.60. Pure, allocation free. */
export function groundHeight(x, z) {
  const D = railDistance(x, z)
  const m = D - rHalf
  if (m <= 0) return FORMATION_Y
  // (a steep wall starts with a fillet of scree at its foot, not with a kink)
  const g = m - rToe, up = rUp > 0.66 && g > 0 ? 0.65 * m + (rUp - 0.65) * g * g / (g + 1.8 * rToe + 1e-9) : rUp > 0.66 ? 0.65 * m : rUp * m, dn = rDn * m
  const n = natural(x, z, false)
  if (D >= 60) return n
  const t = n - FORMATION_Y
  let dev = t > 0 ? up * sat(t / up) : -dn * sat(-t / dn)
  if (D > 40) dev += (t - dev) * sstep(40, 60, D)
  return FORMATION_Y + dev
}

/** 1 where the ground is rock, scree or river gravel by design (the rock passage, the river valley), else 0. */
export function rockiness(x, z) {
  if (!S) build()
  let m = 0
  const r = riverQuery(x, z)
  if (r < RQ.rim + 14) m = 1 - sstep(RQ.rim, RQ.rim + 14, r)
  if (x > RPBOX[0] && x < RPBOX[1] && z > RPBOX[2] && z < RPBOX[3]) {
    const l = lateral(RPL, 6, x, z) * RP.wallSide, s = plS
    const w = sstep(RP.s0 - 40, RP.s0 + 10, s) * (1 - sstep(RP.s1 - 10, RP.s1 + 40, s)) * (1 - sstep(0, 40, plEnd)) * (l > 0 ? 1 - sstep(20, 38, l) : 1 - sstep(38, 58, -l))
    if (w > m) m = w
  }
  return m
}

/**
 * How much forest grows here, 0 ... 1 (also the leaf-litter weight of the ground). h = ground height, D = railDistance.
 */
export function forestDensity(x, z, h, D) {
  if (D < FORMATION_HALF + 0.5) return 0
  let f = sstep(FORMATION_HALF + 0.5, FORMATION_HALF + 5, D)
  const c = noise2(x / 210 + 40.3, z / 210 - 12.9) + 0.5 * noise2(x / 70 - 3.3, z / 70 + 8.8)
  f *= sstep(-0.66, -0.4, c)                                     // clearings
  f *= sstep(0, 22, rectDist(MEADOW, x, z))                      // the meadow opposite the depot
  f *= sstep(0, 16, rectDist(SUN_CLEARING, x, z))
  f *= sstep(1.12, 1.75, pondE(x, z))                            // open pond shore
  if (x > LAKE.x - 760 && x < LAKE.x + 760 && z > LAKE.z - 760 && z < LAKE.z + 760) {
    const rl = lakeR(x, z)
    if (rl < LAKE.radius + 14) return 0
    if (rl < 640) { const m = 0.006 + 0.994 * sstep(520, 640, rl), east = lakeEast(x, z); f *= 1 + (m - 1) * east }   // the lake meadow: scattered trees only; forest on the far (west) shore
  }
  const r = riverQuery(x, z)
  if (r < RQ.rim + 14) f *= sstep(RQ.rim, RQ.rim + 14, r)        // water, gravel banks and bare walls: no trees
  if (x > RPBOX[0] && x < RPBOX[1] && z > RPBOX[2] && z < RPBOX[3]) f *= 1 - rockiness(x, z)
  if (bridgeDistance(x, z) < 15) return 0
  f *= 1 - siteMask(x, z)
  f *= clearing(x, z)
  if (f > 0) { const b = builtDistance(x, z); if (b < 6) f *= sstep(2, 6, b) }      // nothing grows on a road or against a wall
  if (fpondE(x, z) < 1.5) return 0
  const o = openCountry(x, z)
  if (o > 0) f *= 1 - 0.975 * o                                  // meadows and fields: a solitary tree here and there
  f *= 1 - sstep(520, 820 + 140 * noise2(x / 400, z / 400), h)   // the tree line
  return f
}

/** Everything the scatterers need about a spot. Fills and returns `out` = {h, D, forest, s, side}. */
export function groundInfo(x, z, out) {
  out.h = groundHeight(x, z)
  const D = railDistance(x, z)
  out.D = D; out.s = Q.s; out.side = Q.side
  out.forest = forestDensity(x, z, out.h, D)
  return out
}

/** For the terrain builder: distance to anything that needs fine triangles (open track, flats, bridges, the river near the line). */
export function detailDistance(x, z) {
  let d = nearTrack(x, z)
  let far = lineDistance(x, z)
  if (far >= DFMAX - 1) far = Math.max(far, rectDist(LBOX, x, z))       // beyond the grid: the distance to the line's bounding box
  if (d > 1e8) d = Math.max(REACH, far - 12)
  for (let i = 0; i < FLATS.length; i++) { const r = rectDist(FLATS[i], x, z); if (r < d) d = r }
  if (d > 0 && far < 1400) {
    // roads and yards: 4 m quads under them and for 30 m about, wherever they run (their meshes lie on this ground)
    if (!RDP) buildRoadPoints()
    for (let g = 0; g < RDG.length; g += 5) {
      const cx = x - RDG[g], cz = z - RDG[g + 1], lim = d + 12 + RDG[g + 2]
      if (cx > lim || cx < -lim || cz > lim || cz < -lim) continue
      let q = 1e18
      for (let i = RDG[g + 3]; i < RDG[g + 4]; i += 2) { const dx = x - RDP[i], dz = z - RDP[i + 1], e = dx * dx + dz * dz; if (e < q) q = e }
      q = Math.sqrt(q) - 12; if (q < d) d = q < 0 ? 0 : q
    }
    const dx = x - FOREST_POND.x, dz = z - FOREST_POND.z, e = Math.sqrt(dx * dx + dz * dz) - 16
    if (e < d) d = e < 0 ? 0 : e
  }
  if (far < 1000) {
    const b = bridgeDistance(x, z); if (b < d) d = b
    const r = riverQuery(x, z)
    if (r < 400) { const e = far < 450 ? Math.max(0, r - RQ.half - 14) : 40 + r; if (e < d) d = e }
  }
  return d
}
let RDP = null, RDG = null        // road and yard sample points (x, z), and their groups: centre x, z, radius, first, end
function buildRoadPoints() {
  const a = [], g = []
  const close = (i0) => {
    let cx = 0, cz = 0, n = (a.length - i0) / 2, r = 0
    if (!n) return
    for (let i = i0; i < a.length; i += 2) { cx += a[i] / n; cz += a[i + 1] / n }
    for (let i = i0; i < a.length; i += 2) r = Math.max(r, Math.hypot(a[i] - cx, a[i + 1] - cz))
    g.push(cx, cz, r, i0, a.length)
  }
  try {
    for (const r of L.ROADS ?? []) { const i0 = a.length; for (const p of L.sampleRoad(r, 12)) a.push(p.x, p.z); close(i0) }
    for (const ar of L.AREAS ?? []) {
      const i0 = a.length, [u0, u1, v0, v1] = ar.rect, nu = Math.ceil((u1 - u0) / 14), nv = Math.ceil((v1 - v0) / 14)
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = ar.F.p(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv); a.push(p[0], p[1]) }
      close(i0)
    }
  } catch (e) { /* no layout: no roads */ }
  RDP = new Float64Array(a); RDG = new Float64Array(g)
}
/** For the terrain builder: 1 m quads here (the foot of the rock wall, where fence posts and a gallery stand 1.5 m from the rock)? */
export function finestGround(x, z) { return x > RPBOX[0] + 330 && x < RPBOX[1] - 330 && z > RPBOX[2] + 330 && z < RPBOX[3] - 330 }
/** For the terrain builder: does the stretch of line nearest to this point want 2 m quads (stations, depot, rock passage)? */
export function fineGround(x, z) {
  if (rectDist(FLATS[0], x, z) < 400) return true
  for (let o = 0; o < ENDS.length; o += 5) if (Math.abs(x - ENDS[o]) < 60 && Math.abs(z - ENDS[o + 1]) < 60) return true      // portals and abutments
  if (x > RPBOX[0] + 280 && x < RPBOX[1] - 280 && z > RPBOX[2] + 280 && z < RPBOX[3] - 280) return true
  for (let i = 0; i < PLAN.stations.length; i++) { const t = PLAN.stations[i]; if (Math.abs(x - t.x) < 190 && Math.abs(z - t.z) < 190) return true }
  if (Math.abs(x - FOREST_POND.x) < 40 && Math.abs(z - FOREST_POND.z) < 40) return true
  return false
}
