// Track layout and topology. Pure maths (no three.js), shared by the sim, the world builders and the player.
//
// World frame: Y up, metres. +X = east, +Z = south (so north is -Z). Rail top is y = 0 everywhere (the line is level).
// A heading h is the direction of travel in the XZ plane: dir = (cos h, 0, sin h). h = 0 is east, h = +90 deg is south.
//
// Two edges:
//   main : a CLOSED LOOP (owner, 2026-12-27: "make the main track circular so it never ends"). s = 0 at the west
//          tunnel portal by the depot (x = -600), increasing eastwards past the junction and the halt, round the east
//          curve, back west along the south side of the valley, and through the turning tunnel (Kehrtunnel) that
//          comes out again at s = MAIN_LENGTH = s 0. s wraps: trackPose and advance take any s.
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
const OUTBOUND = [
  { len: 600, tag: 'west' },            // out of the tunnel, past the depot
  { len: 500, tag: 'junction' },        // junction, turnout, first straight
  { arc: -35, r: 600 },                 // left (north)
  { len: 400 },
  { arc: 60, r: 500 },                  // right (south)
  { len: 700 },
  { arc: -50, r: 450 },                 // left: the tightest curve of the outbound side
  { len: 300 },
  { arc: 40, r: 700 },
  { len: 900 },
  { arc: -30, r: 500 },
  { len: 600, tag: 'halt' },            // the halt (a through station now): platform along the last 250 m of this straight
]
/** Main s of the east end of the halt straight (where the line used to end). */
export const HALT_END_S = buildPath(-JUNCTION_S, 0, 0, OUTBOUND).length
/** The turning tunnel: 120 m straight, a half circle of 300 m radius inside the mountain, 120 m straight. */
export const TUNNEL = { straight: 120, radius: 300 }
// The way back. Two straights (c, a) are solved so that the loop closes exactly on (-600, 0) heading east.
const returnLeg = (c, a) => [
  { len: 150 },
  { arc: 195, r: 500, tag: 'eastCurve' }, // the east curve: round to the west (heading 180 deg), on the south side
  { len: 600 },
  { arc: 25, r: 700 },                  // towards the north-west
  { len: c },
  { arc: -40, r: 600 },                 // towards the south-west
  { len: 500 },
  { arc: 15, r: 800 },                  // west again
  { len: a },
  { arc: -12, r: 900 }, { len: 300 }, { arc: 24, r: 900 }, { len: 300 }, { arc: -12, r: 900 },   // an S-bend
  { len: 700 },                         // straight up to the south portal at (-600, +600)
  { len: TUNNEL.straight, tag: 'tunnel' },
  { arc: 180, r: TUNNEL.radius, tag: 'tunnel' },   // right, through north, to east: comes out 600 m north of where it went in
  { len: TUNNEL.straight, tag: 'tunnel' },         // ... at (-600, 0), s = 0
]
const mainPath = (() => {
  const e = buildPath(-JUNCTION_S, 0, 0, [...OUTBOUND, ...returnLeg(0, 0)]).end
  const hc = (-15 + 195 + 25) * D2R                 // heading of straight c; straight a heads due west
  const c = -e.z / Math.sin(hc), a = (e.x + c * Math.cos(hc)) + JUNCTION_S
  if (!(c > 100 && a > 100)) throw new Error('track: the loop does not close with positive straights')
  const p = buildPath(-JUNCTION_S, 0, 0, [...OUTBOUND, ...returnLeg(c, a)])
  if (Math.hypot(p.end.x + JUNCTION_S, p.end.z) > 1e-6) throw new Error('track: loop closure failed')
  return p
})()
export const MAIN_LENGTH = mainPath.length
export const MAIN_CLOSED = true
const wrap = s => ((s % MAIN_LENGTH) + MAIN_LENGTH) % MAIN_LENGTH
/** Main s where the turning tunnel begins (its south portal); it ends at MAIN_LENGTH (= s 0, the north portal). */
export const TUNNEL_S0 = mainPath.segs.find(g => g.tag === 'tunnel').s0
/** Tunnels on the main line (main s; the turning tunnel ends where s wraps). */
export const TUNNELS = [
  { id: 'rabenstein', name: 'Rabenstein-Tunnel', s0: 11000, s1: 11260 },                 // straight, through a ridge
  { id: 'kehr', name: 'Kehrtunnel Hirschbach', s0: TUNNEL_S0, s1: MAIN_LENGTH },         // the turning tunnel
]
/** Bridges on the main line: the ground drops away below them (water level y, rail top is 0). */
export const BRIDGES = [
  { id: 'wildbach', name: 'Wildbach bridge', kind: 'truss', s0: 4620, s1: 4780, water: -18 },      // steel truss over the river gorge
  { id: 'viaduct', name: 'Hirschbach viaduct', kind: 'arch', s0: 9440, s1: 9620, water: -24 },      // curved stone arch viaduct (R 600)
]
/** A rockfall gallery (concrete shed, open on one side) on the ledge of the 450 m curve. side: -1 = left of increasing s. */
export const GALLERIES = [{ id: 'felsenenge', name: 'Felsenenge gallery', s0: 3200, s1: 3320, openSide: -1 }]
/** Level crossings (main s). */
export const CROSSINGS = [{ id: 'saegewerk', s: 2440 }, { id: 'hirschbach', s: 6095 }]
/**
 * Stations (all on the main line). Platform from s0 to s1 on `side` (-1 = left of increasing s, +1 = right), 55 cm
 * above rail top, back edge about 6.5 m from the track centre. Stop boards (Ne 5 "H") stand 5 m inside each end:
 * the front of a train running towards increasing s stops at s1 - 5, towards decreasing s at s0 + 5.
 */
export const STATIONS = [
  { id: 'tannwald', name: 'Tannwald', s0: 150, s1: 330, side: -1 },                        // beside the depot, just out of the turning tunnel
  { id: 'hirschbach', name: 'Hirschbach', s0: HALT_END_S - 250, s1: HALT_END_S - 20, side: -1 },   // the village
  { id: 'hirschsee', name: 'Hirschsee', s0: 8080, s1: 8260, side: 1 },                     // the lake shore
  { id: 'rabenhalde', name: 'Rabenhalde', s0: 10620, s1: 10800, side: -1 },                // in the fields before the Rabenstein tunnel
]
/** The station whose platform a main position is alongside, or null. */
export const stationAt = (edge, s) => { if (edge !== 'main') return null; const q = wrap(s); return STATIONS.find(t => q >= t.s0 && q <= t.s1) ?? null }
/** Distance along the loop from main s to main target, going in direction dir (+1 / -1): always >= 0. */
export const loopDistance = (s, target, dir = 1) => wrap((target - s) * dir)

/** The passenger train: five coaches of 26.4 m over buffers (bogie centres 19.0 m), about 52 t each. */
export const RAKE = { coaches: 5, coachLength: 26.4, bogieCentres: 19.0, coachMass: 52000, get length() { return this.coaches * this.coachLength } }

/** True when main s lies inside a tunnel bore. */
export const inTunnel = (edge, s) => { if (edge !== 'main') return false; const q = wrap(s); return TUNNELS.some(t => q >= t.s0 && q <= t.s1) }
/** How deep a main position is inside a tunnel: metres to the nearer portal (0 outside). For light and sound. */
export function tunnelDepth(edge, s) {
  if (edge !== 'main') return 0
  const q = wrap(s)
  for (const t of TUNNELS) if (q >= t.s0 && q <= t.s1) return Math.min(q - t.s0, t.s1 - q)
  return 0
}
/** The bridge a main position is on, or null. */
export const bridgeAt = (edge, s) => { if (edge !== 'main') return null; const q = wrap(s); return BRIDGES.find(b => q >= b.s0 && q <= b.s1) ?? null }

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
  if (edge === 'main') { const p = evalPath(mainPath, wrap(s)); return { x: p.x, z: p.z, h: p.h, k: p.k } }
  const p = evalPath(spurBack, SPUR_LENGTH - s)
  return { x: p.x, z: p.z, h: p.h - Math.PI, k: -p.k } // traversed backwards, a left curve is a right curve
}

/** End-of-track positions (buffer faces). The main line is a loop and has none. */
export const LIMITS = { main: [-Infinity, Infinity], spur: [2, SPUR_LENGTH] }

/**
 * Move a position along the track by ds metres (+ = towards increasing s = east on both edges).
 * pos: {edge, s}. points: 'main' | 'spur' (what a westbound move on the main line takes at the junction).
 * Returns a new {edge, s, hit}: hit = 'buffer' when the move was cut short at the depot buffer stop.
 * On the main line s wraps round the loop (MAIN_LENGTH -> 0 at the north tunnel portal).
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
  if (edge === 'main') s = wrap(s)   // the loop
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

/** Line speed limits, km/h, as [fromS, toS, limit] per edge (main: covers 0 ... MAIN_LENGTH). Boards stand at each change. */
export const SPEED_LIMITS = (() => {
  const seg = pred => mainPath.segs.find(pred)
  const tight = seg(q => q.r === 450), east = seg(q => q.tag === 'eastCurve')
  const main = [
    [0, JUNCTION_S - 100, 70],                               // out of the tunnel, past the depot
    [JUNCTION_S - 100, JUNCTION_S + 60, 40],                 // the locally operated points
    [JUNCTION_S + 60, tight.s0 - 50, 120],
    [tight.s0 - 50, tight.s0 + tight.len + 50, 90],          // the 450 m curve
    [tight.s0 + tight.len + 50, HALT_END_S - 700, 120],
    [HALT_END_S - 700, HALT_END_S + 100, 80],                // through the halt
    [HALT_END_S + 100, east.s0 + east.len + 50, 100],        // the east curve
    [east.s0 + east.len + 50, TUNNEL_S0 - 300, 120],         // the south side of the valley
    [TUNNEL_S0 - 300, MAIN_LENGTH, 70],                      // the turning tunnel, 300 m radius
  ]
  return { spur: [[0, 150, 20], [150, SPUR_LENGTH, 40]], main }
})()
export function speedLimitAt(pos) {
  const q = pos.edge === 'main' ? wrap(pos.s) : pos.s
  for (const [f, t, v] of SPEED_LIMITS[pos.edge]) if (q >= f && q <= t) return v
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
  const start = { edge: 'spur', s: 215 }                      // where the locomotive stands at the start (its centre): at the east end of the rake
  const sp = trackPose('spur', start.s), halt = trackPose('main', HALT_END_S - 130), end = trackPose('main', HALT_END_S)
  return {
    locoStart: start,
    locoStartPose: sp,
    shed: { s0: 4, s1: 44 },                                   // the shed covers the depot road from spur s = 4 to 44
    apron: { s0: 44, s1: 120 },                                // concrete apron in front of the shed doors
    pointsPostDepot: { edge: 'spur', s: 108, side: 1 },        // push-button post for the points, south of the depot road
    pointsPostMain: { edge: 'main', s: JUNCTION_S + 75, side: 1 }, // and one beside the main line east of the points
    tunnelPortal: { edge: 'main', s: 0 },                      // the north portal of the turning tunnel, at (-600, 0)
    tunnel: {                                                  // the turning tunnel: main s0 ... MAIN_LENGTH
      s0: TUNNEL_S0, s1: MAIN_LENGTH, radius: TUNNEL.radius,
      southPortal: { s: TUNNEL_S0, ...trackPose('main', TUNNEL_S0) },     // (-600, +600), trains enter heading west
      northPortal: { s: 0, ...trackPose('main', 0) },                     // (-600, 0), trains leave heading east
      centre: { x: -JUNCTION_S - TUNNEL.straight, z: TUNNEL.radius },     // centre of the half circle
    },
    haltPlatform: { edge: 'main', s0: HALT_END_S - 250, s1: HALT_END_S - 20, side: -1, pose: halt },
    mainEnd: end,
  }
})()

export const GAUGE = 1.435
