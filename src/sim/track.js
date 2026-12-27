// Track layout and topology. Pure maths (no three.js), shared by the sim, the world builders and the player.
//
// World frame: Y up, metres. +X = east, +Z = south (so north is -Z). Rail top is y = 0 everywhere (the line is level).
// A heading h is the direction of travel in the XZ plane: dir = (cos h, 0, sin h). h = 0 is east, h = +90 deg is south.
//
// Two edges:
//   main : s = 0 (west limit, just before the tunnel portal) ... MAIN_LENGTH (buffer stop of the terminus halt)
//   spur : s = 0 (depot buffer stop) ... SPUR_LENGTH (the junction, where it joins the main line heading east)
// The junction J is at the world origin, main s = JUNCTION_S. The turnout's toe is east of J, so:
//   eastbound from the spur or from main-west  -> onto main-east (trailing move)
//   westbound on main-east arriving at J       -> the points decide: 'main' (straight on, west) or 'spur' (the depot)

const D2R = Math.PI / 180

/** Build a path from straights and arcs. seg: {len} | {arc: degrees (+ = turn right/south when heading east), r} */
function buildPath(x0, z0, h0, segs) {
  const out = []
  let x = x0, z = z0, h = h0, s = 0
  for (const g of segs) {
    if (g.len !== undefined) {
      out.push({ s0: s, len: g.len, x, z, h, k: 0, tag: g.tag })
      x += Math.cos(h) * g.len; z += Math.sin(h) * g.len; s += g.len
    } else {
      const a = g.arc * D2R, len = Math.abs(a) * g.r, k = Math.sign(a) / g.r
      out.push({ s0: s, len, x, z, h, k, r: g.r, tag: g.tag })
      // exact arc end
      const cx = x - Math.sin(h) / k, cz = z + Math.cos(h) / k
      h += a
      x = cx + Math.sin(h) / k; z = cz - Math.cos(h) / k; s += len
    }
  }
  return { segs: out, length: s, end: { x, z, h } }
}

function evalPath(path, s) {
  const segs = path.segs
  s = Math.min(Math.max(s, 0), path.length)
  let lo = 0, hi = segs.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].s0 <= s) lo = m; else hi = m - 1 }
  const g = segs[lo], d = s - g.s0
  if (g.k === 0) return { x: g.x + Math.cos(g.h) * d, z: g.z + Math.sin(g.h) * d, h: g.h, k: 0, seg: g }
  const h = g.h + d * g.k
  const cx = g.x - Math.sin(g.h) / g.k, cz = g.z + Math.cos(g.h) / g.k
  return { x: cx + Math.sin(h) / g.k, z: cz - Math.cos(h) / g.k, h, k: g.k, seg: g }
}

// ---- main line -------------------------------------------------------------------------------------------------
export const JUNCTION_S = 600
const mainPath = buildPath(-JUNCTION_S, 0, 0, [
  { len: 600, tag: 'west' },            // tunnel side, passes the depot
  { len: 500, tag: 'junction' },        // junction, turnout, first straight
  { arc: -35, r: 600 },                 // left (north)
  { len: 400 },
  { arc: 60, r: 500 },                  // right (south)
  { len: 700 },
  { arc: -50, r: 450 },                 // left: the tightest curve of the line
  { len: 300 },
  { arc: 40, r: 700 },
  { len: 900 },
  { arc: -30, r: 500 },
  { len: 600, tag: 'halt' },            // the terminus halt: platform along the last 250 m, buffer stop at the end
])
export const MAIN_LENGTH = mainPath.length

// ---- depot spur --------------------------------------------------------------------------------------------------
// Built westward from J (so it is tangent to the main line there), then re-parametrised from the buffer stop.
const spurBack = buildPath(0, 0, Math.PI, [
  { arc: -9, r: 300 },                  // diverge to the south (left when heading west)
  { len: 50 },
  { arc: 9, r: 300 },                   // back parallel to the main line, about 15 m south of it
  { len: 230, tag: 'depot' },           // depot road: apron and shed, buffer stop at the end
])
export const SPUR_LENGTH = spurBack.length

/** Lateral offset (m, positive = south) of the depot road from the main line. */
export const DEPOT_ROAD_Z = spurBack.end.z

/** Pose of the track centre line. edge: 'main' | 'spur'. Returns {x, z, h, k}; k = curvature (1/m, + = right). */
export function trackPose(edge, s) {
  if (edge === 'main') { const p = evalPath(mainPath, s); return { x: p.x, z: p.z, h: p.h, k: p.k } }
  const p = evalPath(spurBack, SPUR_LENGTH - s)
  return { x: p.x, z: p.z, h: p.h - Math.PI, k: -p.k } // traversed backwards, a left curve is a right curve
}

/** Limits a vehicle's centre may not pass (buffer stops and the west limit of the model). */
export const LIMITS = { main: [12, MAIN_LENGTH - 2], spur: [2, SPUR_LENGTH] }

/**
 * Move a position along the track by ds metres (+ = towards increasing s = east on both edges).
 * pos: {edge, s}. points: 'main' | 'spur' (what a westbound move on the main line takes at the junction).
 * Returns a new {edge, s, hit}: hit = 'buffer' when the move was cut short at an end of track.
 */
export function advance(pos, ds, points = 'main') {
  let { edge, s } = pos
  s += ds
  let hit = null
  if (edge === 'spur') {
    if (s > SPUR_LENGTH) { edge = 'main'; s = JUNCTION_S + (s - SPUR_LENGTH) }
    else if (s < 0) { s = 0; hit = 'buffer' }
  } else {
    if (pos.s >= JUNCTION_S && s < JUNCTION_S && points === 'spur') { edge = 'spur'; s = SPUR_LENGTH - (JUNCTION_S - s) }
  }
  if (edge === 'main') {
    if (s > MAIN_LENGTH) { s = MAIN_LENGTH; hit = 'buffer' }
    if (s < 0) { s = 0; hit = 'buffer' }
  }
  return { edge, s, hit }
}

/** World pose of the point at distance d (+ = east) from pos along the route the points give. */
export function poseAt(pos, d = 0, points = 'main') {
  const p = d === 0 ? pos : advance(pos, d, points)
  return trackPose(p.edge, p.s)
}

/** Where the points blades are (main s). A vehicle within this zone locks the points. */
export const POINTS_ZONE = [JUNCTION_S - 30, JUNCTION_S + 45]
/** The frog/toe geometry for the builders: toe of the turnout (main s) and the divergence end (spur s). */
export const TURNOUT = { toeS: JUNCTION_S + 12, heelS: JUNCTION_S - 47, radius: 300 }

/** Line speed limits, km/h, as [fromS, toS, limit] per edge. Boards stand at each change. */
export const SPEED_LIMITS = {
  spur: [[0, 150, 20], [150, SPUR_LENGTH, 40]],
  main: [[0, JUNCTION_S + 60, 40], [JUNCTION_S + 60, MAIN_LENGTH - 700, 120], [MAIN_LENGTH - 700, MAIN_LENGTH - 300, 60], [MAIN_LENGTH - 300, MAIN_LENGTH, 30]],
}
// The tight curve gets its own restriction.
{
  const g = mainPath.segs.find(q => q.r === 450)
  const [a, b] = [g.s0 - 50, g.s0 + g.len + 50]
  SPEED_LIMITS.main = SPEED_LIMITS.main.flatMap(([f, t, v]) => (f < a && t > b) ? [[f, a, v], [a, b, 90], [b, t, v]] : [[f, t, v]])
}
export function speedLimitAt(pos) {
  for (const [f, t, v] of SPEED_LIMITS[pos.edge]) if (pos.s >= f && pos.s <= t) return v
  return 40
}

/** Sample an edge as a polyline for builders: [{s, x, z, h, k}] every `step` metres (ends included). */
export function sampleEdge(edge, step = 5) {
  const L = edge === 'main' ? MAIN_LENGTH : SPUR_LENGTH, n = Math.ceil(L / step), out = []
  for (let i = 0; i <= n; i++) { const s = Math.min(L, i * step); out.push({ s, ...trackPose(edge, s) }) }
  return out
}

/** Distance (m) from a world point to the nearest track centre line, and which. Coarse (5 m samples) but smooth. */
let _samples = null
export function nearestTrack(x, z) {
  if (!_samples) _samples = [...sampleEdge('main', 5).map(p => ({ ...p, edge: 'main' })), ...sampleEdge('spur', 5).map(p => ({ ...p, edge: 'spur' }))]
  let best = null, bd = Infinity
  for (const p of _samples) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p } }
  // refine against the tangent line at the best sample
  const dx = x - best.x, dz = z - best.z, c = Math.cos(best.h), sn = Math.sin(best.h)
  const along = Math.max(-2.5, Math.min(2.5, dx * c + dz * sn)), px = best.x + c * along, pz = best.z + sn * along
  return { dist: Math.hypot(x - px, z - pz), edge: best.edge, s: best.s + along, side: Math.sign(-dx * sn + dz * c) || 1 }
}

/** Named places (world coordinates), for builders and the player. */
export const PLACES = (() => {
  const start = { edge: 'spur', s: 78 }                       // where the locomotive stands at the start (its centre)
  const sp = trackPose('spur', start.s), halt = trackPose('main', MAIN_LENGTH - 130), end = trackPose('main', MAIN_LENGTH)
  return {
    locoStart: start,
    locoStartPose: sp,
    shed: { s0: 4, s1: 44 },                                   // the shed covers the depot road from spur s = 4 to 44
    apron: { s0: 44, s1: 120 },                                // concrete apron in front of the shed doors
    pointsPostDepot: { edge: 'spur', s: 108, side: 1 },        // push-button post for the points, south of the depot road
    pointsPostMain: { edge: 'main', s: JUNCTION_S + 75, side: 1 }, // and one beside the main line east of the points
    tunnelPortal: { edge: 'main', s: 0 },                      // west: the line goes into a tunnel here (not driven)
    haltPlatform: { edge: 'main', s0: MAIN_LENGTH - 250, s1: MAIN_LENGTH - 20, side: -1, pose: halt },
    mainEnd: end,
  }
})()

export const GAUGE = 1.435
