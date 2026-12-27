// The ground: one pure height function for the whole world (the player walks on it, the terrain mesh samples it, the
// forest stands on it) and the vegetation masks derived from it. No three.js here, so it also runs in node.
//
// Shape: natural relief N(x, z) (a valley floor that undulates +-10 m along the line, hills from ~30 m off the line,
// mountains from ~400 m, a lake basin, the tunnel massif in the west), then the railway earthworks cut into it:
// within 9 m of a track centre line (and on the depot yard and the halt) the ground is the formation, y = -0.60;
// outside that it may deviate from the formation by at most 0.65 m per metre upwards (cut slope, 33 deg) and
// 0.55 m per metre downwards (embankment, 29 deg), so cuttings and embankments appear where the relief asks for them.
import { sampleEdge, MAIN_LENGTH } from '../../sim/track.js'
import { noise2, fbm2, ridged2, sstep } from './noise.js'

export const FORMATION_Y = -0.6
/** Flat formation half width (m): the brief asks for 3.5 m exact and -0.6 ... -0.3 out to 9 m; we keep all of it flat. */
export const FORMATION_HALF = 9.25
export const PORTAL_X = -600
export const LAKE = { x: 1590, z: -120, rx: 250, rz: 140, level: -7.0 }
/** The sun: a low afternoon sun in the south-west. Azimuth measured from south towards west; both in degrees. */
export const SUN = { azimuth: 50, elevation: 27 }
const SUN_X = -Math.sin(SUN.azimuth * Math.PI / 180), SUN_Z = Math.cos(SUN.azimuth * Math.PI / 180)   // horizontal unit vector towards the sun
/** Flat railway land besides the tracks: [x0, x1, z0, z1]. Depot yard, and the strip between main line and depot road. */
export const FLATS = [[-395, -120, 2, 60], [-395, -20, -2, 15.6]]
/** The open meadow opposite the depot (north of the main line), so the mountains show over the forest edge. */
export const MEADOW = [-440, -70, -105, -9]
/** And the open ground south-west of the yard: no tall trees there, so the afternoon sun reaches the depot road. */
export const SUN_CLEARING = [-520, -90, 60, 128]

// ---- distance to the tracks ---------------------------------------------------------------------------------------
const STEP = 4, CELL = 32, REACH = 64
let S = null, cells = null, gx0 = 0, gz0 = 0, gnx = 0, gnz = 0, FAR = null
function build() {
  const segs = []
  for (const [edge, id] of [['main', 0], ['spur', 1]]) {
    const pts = sampleEdge(edge, STEP)
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z)
      if (len < 1e-6) continue
      segs.push(a.x, a.z, (b.x - a.x) / len, (b.z - a.z) / len, len, a.s, id)
    }
  }
  S = new Float64Array(segs)
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
  for (let o = 0; o < S.length; o += 7) { x0 = Math.min(x0, S[o]); x1 = Math.max(x1, S[o]); z0 = Math.min(z0, S[o + 1]); z1 = Math.max(z1, S[o + 1]) }
  gx0 = x0 - 112; gz0 = z0 - 112
  gnx = Math.ceil((x1 + 112 - gx0) / CELL); gnz = Math.ceil((z1 + 112 - gz0) / CELL)
  const tmp = new Array(gnx * gnz)
  const reach = REACH + CELL * 0.7072 + STEP
  for (let k = 0; k < S.length / 7; k++) {
    const o = k * 7, mx = S[o] + S[o + 2] * S[o + 4] * 0.5, mz = S[o + 1] + S[o + 3] * S[o + 4] * 0.5
    const i0 = Math.max(0, Math.floor((mx - reach - gx0) / CELL)), i1 = Math.min(gnx - 1, Math.floor((mx + reach - gx0) / CELL))
    const j0 = Math.max(0, Math.floor((mz - reach - gz0) / CELL)), j1 = Math.min(gnz - 1, Math.floor((mz + reach - gz0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = gx0 + (i + 0.5) * CELL, cz = gz0 + (j + 0.5) * CELL
      if (Math.hypot(cx - mx, cz - mz) > reach) continue
      const c = j * gnx + i; (tmp[c] || (tmp[c] = [])).push(k)
    }
  }
  cells = tmp.map(a => a ? Int32Array.from(a) : null)
  for (let c = 0; c < tmp.length; c++) if (!cells[c]) cells[c] = null
  // coarse main line for the far field
  const far = sampleEdge('main', 80), f = []
  for (let i = 0; i + 1 < far.length; i++) {
    const a = far[i], b = far[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len > 1e-6) f.push(a.x, a.z, (b.x - a.x) / len, (b.z - a.z) / len, len)
  }
  FAR = new Float64Array(f)
  // the same line with 2.5 km straight run-outs at both ends: the mountains stay low along the sun's path to it
  const a = far[0], b = far[far.length - 1], g = [a.x - 2500, a.z, 1, 0, 2500, -2500]
  for (let o = 0, s0 = 0; o < FAR.length; s0 += FAR[o + 4], o += 5) g.push(FAR[o], FAR[o + 1], FAR[o + 2], FAR[o + 3], FAR[o + 4], s0)
  g.push(b.x, b.z, Math.cos(b.h), Math.sin(b.h), 2500, MAIN_LENGTH)
  SUNLINE = new Float64Array(g)
}

/**
 * How far (m) a point is from the line measured along the sun's azimuth, if the line lies down-sun of it (so the point
 * could shade the railway), with a weight in sunGapW (1 over the line itself, fading along the run-outs). Else -1.
 */
let SUNLINE = null, sunGapW = 0
function sunGap(x, z) {
  if (!S) build()
  let best = 1e18, w = 0
  for (let o = 0; o < SUNLINE.length; o += 6) {
    // ray p - l * sun = a + t * dir
    const dx = SUNLINE[o + 2], dz = SUNLINE[o + 3], ex = SUNLINE[o] - x, ez = SUNLINE[o + 1] - z
    const den = -SUN_X * dz + SUN_Z * dx
    if (den > -1e-9 && den < 1e-9) continue
    const l = (ex * dz - ez * dx) / den, t = (ex * SUN_Z - ez * SUN_X) / den
    if (l < 0 || t < 0 || t > SUNLINE[o + 4] || l >= best) continue
    best = l
    const sAt = SUNLINE[o + 5] + t
    w = sAt < 0 ? 1 + sAt / 2500 : sAt > MAIN_LENGTH ? 1 - (sAt - MAIN_LENGTH) / 2500 : 1
  }
  sunGapW = w * w * (3 - 2 * w)
  return best < 1e17 ? best : -1
}

/** Scratch result of the last nearTrack() call (no allocation): distance, chainage, side (+1 = south), edge (0 main, 1 spur). */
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

/** Distance to the main line, coarse (+-3 m), valid anywhere: shapes the valley. */
export const lineDistance = (x, z) => farDist(x, z)
function farDist(x, z) {
  if (!S) build()
  let best = 1e18
  for (let o = 0; o < FAR.length; o += 5) {
    const px = x - FAR[o], pz = z - FAR[o + 1]
    let t = px * FAR[o + 2] + pz * FAR[o + 3]
    t = t < 0 ? 0 : t > FAR[o + 4] ? FAR[o + 4] : t
    const ex = px - FAR[o + 2] * t, ez = pz - FAR[o + 3] * t, d2 = ex * ex + ez * ez
    if (d2 < best) best = d2
  }
  return Math.sqrt(best)
}

const rectDist = (r, x, z) => {
  const dx = x < r[0] ? r[0] - x : x > r[1] ? x - r[1] : 0, dz = z < r[2] ? r[2] - z : z > r[3] ? z - r[3] : 0
  return dx === 0 ? dz : dz === 0 ? dx : Math.sqrt(dx * dx + dz * dz)
}

/**
 * Effective distance (m) to railway land: <= 9 means formation. Exact up to 60 m, 1e9 beyond.
 * Leaves the nearest-track data in the scratch record (see trackSide()).
 */
export function railDistance(x, z) {
  let d = nearTrack(x, z)
  if (d < 1e8) {
    // the halt: platform ground on the north side of the last 260 m
    if (Q.edge === 0 && Q.side < 0 && Q.s > MAIN_LENGTH - 300) d = Math.max(0, d - 10.5 * sstep(MAIN_LENGTH - 300, MAIN_LENGTH - 262, Q.s))
    // behind the portal wall the line is underground: let go of the ground at once
    if (x < PORTAL_X - 1) d += 30 * (PORTAL_X - 1 - x)
  }
  for (let i = 0; i < FLATS.length; i++) {
    const r = rectDist(FLATS[i], x, z) + 3.5
    if (r < d) d = r
  }
  return d
}
/** After railDistance(): which side of the nearest track the point is on (+1 south / right of increasing s) and where. */
export function lastTrackHit() { return Q }

export const lakeE = (x, z) => { const a = (x - LAKE.x) / LAKE.rx, b = (z - LAKE.z) / LAKE.rz; return Math.sqrt(a * a + b * b) }

const sat = (v) => v / Math.sqrt(Math.sqrt(1 + v * v * v * v))

// ---- natural relief -------------------------------------------------------------------------------------------------
// Hand-placed massifs: x, z, radius, extra height, extra ridge gain. North-east of the depot (behind the locomotive as
// the player first sees it), beyond the terminus, south of the lake, and the tunnel massif in the west.
const PEAKS = [3600, -4300, 4200, 260, 0.75, 9800, -1700, 4200, 250, 0.7, 1500, 4200, 3400, 150, 0.45, -3200, -700, 3000, 250, 0.6]
const N0 = noise2(7.7, 0.31)
function natural(x, z) {
  const dF = farDist(x, z)
  const aH = sstep(25, 420, dF)
  // the valley floor: what makes the line run in cuttings and on embankments
  let und = 0.5 + 9 * noise2(x / 520 + 3.1, z / 520 - 1.7) + 3.2 * noise2(x / 170 + 9.2, z / 170 + 4.4)
    + 0.8 * noise2(x / 45 + 1.9, z / 45 + 6.6) + 0.22 * noise2(x / 11, z / 11)
  // keep the depot on level ground
  const dy = rectDist(FLATS[0], x, z)
  if (dy < 240) und += (-0.9 + 0.5 * noise2(x / 60, z / 60) + 0.15 * noise2(x / 11, z / 11) - und) * (1 - sstep(50, 240, dy))
  let h = und
  if (aH > 0) {
    const hl = fbm2(x / 650 + 1.3, z / 650 + 8.1, 4)
    h += aH * (40 + 62 * hl + 11 * noise2(x / 130 + 5.5, z / 130 - 2.2) + 2.2 * noise2(x / 37, z / 37))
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
    const l = sunGap(x, z)
    if (l >= 0) { const cap = 35 + 0.24 * l; if (mt > cap * 0.6) mt += (cap * sat(mt / cap) - mt) * sunGapW }
    h += mt
  }
  // the tunnel massif: a spur comes down to the line at x = -600, its front bows back north and south of it
  const u = PORTAL_X + 70 - x + 70 * (noise2(z / 350 + 7.7, 0.31) - N0) - 0.25 * Math.abs(z)
  if (u > 0) {
    const ramp = u < 70 ? 10 * (u / 70) * (u / 70) : 10 + 460 * (1 - Math.exp(-0.52 * (u - 70) / 460))
    // the valley-floor undulation fades out under the spur, so the portal face is where the brief wants it
    // (the massif stands north-west of the line: to the south it falls away, or it would shade the depot in the afternoon)
    const lat = z > 0 ? 1 - sstep(120, 650, z) : 1 - 0.6 * sstep(900, 3000, -z)
    h += (u < 70 ? ramp : 10 + (ramp - 10) * lat) - und * sstep(0, 70, u)
  }
  // the lake basin
  const e = lakeE(x, z)
  if (e < 2.7) h += (-2.5 + 0.35 * (h + 2.5) - h) * (1 - sstep(1.2, 2.7, e)) * (h > -2.5 ? 1 : 0)   // gentle shores, not a crater
  if (e < 1.7) {
    const w = 1 - sstep(0.5, 1.4, e)
    h += (-13.5 - h) * w
    const lift = sstep(0.95, 1.1, e) * (1 - sstep(1.5, 1.7, e))
    if (h < -6.2) h += (-6.2 - h) * lift
  }
  return h
}


/** Ground height (m) at a world point. Rail top is y = 0; the formation is -0.60. Pure, allocation free. */
export function groundHeight(x, z) {
  const D = railDistance(x, z)
  const m = D - FORMATION_HALF
  if (m <= 0) return FORMATION_Y
  const n = natural(x, z)
  if (D >= 60) return n
  const t = n - FORMATION_Y
  let dev = t > 0 ? 0.65 * m * sat(t / (0.65 * m)) : -0.55 * m * sat(-t / (0.55 * m))
  if (D > 40) dev += (t - dev) * sstep(40, 60, D)
  return FORMATION_Y + dev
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
  f *= sstep(1.12, 1.75, lakeE(x, z))                            // open lake shore
  f *= 1 - sstep(520, 820 + 140 * noise2(x / 400, z / 400), h)   // the tree line
  return f
}

/** Everything the scatterers need about a spot. Fills and returns `out` = {h, D, forest, s, side}. */
export function groundInfo(x, z, out) {
  const D = railDistance(x, z)
  out.D = D; out.s = Q.s; out.side = Q.side
  out.h = groundHeight(x, z)
  out.forest = forestDensity(x, z, out.h, D)
  return out
}

/** For the terrain builder: distance to anything that needs fine triangles (tracks and flats), valid anywhere. */
export function detailDistance(x, z) {
  let d = nearTrack(x, z)
  if (d > 1e8) d = Math.max(REACH, farDist(x, z) - 4)
  for (let i = 0; i < FLATS.length; i++) { const r = rectDist(FLATS[i], x, z); if (r < d) d = r }
  return d
}
