// Plain track: ballast bed, B70 concrete sleepers with W14 fastenings (Skl 14 clamps), UIC 60 rails.
// Vertical datum: rail top y = 0, formation y = -0.60.
import * as THREE from 'three'
import { TUNNELS, trackPose, MAIN_LENGTH, SPUR_LENGTH, GAUGE } from '../../sim/track.js'
import { sweep, merge, box, cyl, rod, mesh, instanced, poseMatrix, paint } from './util.js'

export const RAIL_H = 0.172
export const RAIL_L = GAUGE / 2 + 0.036          // rail centre from the track centre (head 72 mm wide)
export const SLEEPER_TOP = -0.180                // at the rail seat
export const BALLAST_TOP = -0.222
export const FORMATION = -0.60
export const SLEEPER_PITCH = 0.60

/** Track pose that also runs on past both ends of an edge (tunnel bore, rails behind the buffer stops). */
export function pose(edge, s) {
  if (edge === 'main') return trackPose(edge, s)                    // the main line is a loop: s wraps
  const L = SPUR_LENGTH
  if (s >= 0 && s <= L) return trackPose(edge, s)
  const e = trackPose(edge, s < 0 ? 0 : L), d = s < 0 ? s : s - L
  return { x: e.x + Math.cos(e.h) * d, z: e.z + Math.sin(e.h) * d, h: e.h, k: 0 }
}

/** World point at lateral offset l (+ = right of the direction of increasing s). */
export function offsetPoint(edge, s, l, out = {}) {
  const p = pose(edge, s)
  out.x = p.x - Math.sin(p.h) * l; out.z = p.z + Math.cos(p.h) * l; out.h = p.h; out.k = p.k
  return out
}

// ---- constant-curvature intervals of an edge (found by scanning; the layout does not export its segments) --------
const _intervals = {}
// ---- daylight inside the tunnels (see tunnelize in materials.js) --------------------------------------------------
const PORTALS = TUNNELS.flatMap(t => [trackPose('main', t.s0), trackPose('main', t.s1)])
export const DAY_REACH = 45
/** Daylight factor at a depth d (m) inside a bore: 1 at the mouth, 0 from 45 m in. */
export const dayOfDepth = (d) => d <= 0 ? 1 : d >= DAY_REACH ? 0 : (1 - d / DAY_REACH) ** 2
/** The same for a point known to be inside a tunnel, from its distance to the nearest portal. */
export function dayAt(x, z) { let m = 0; for (const p of PORTALS) { const d = Math.hypot(x - p.x, z - p.z); if (d < DAY_REACH) m = Math.max(m, dayOfDepth(d)) } return m }
/** Give a geometry inside a tunnel its per-vertex `day` attribute (m = world matrix of the geometry, if any). */
export function addDay(geo, fn = null) {
  const pos = geo.attributes.position, a = new Float32Array(pos.count)
  let any = false
  for (let i = 0; i < pos.count; i++) { a[i] = fn ? fn(i) : dayAt(pos.getX(i), pos.getZ(i)); if (a[i] > 0) any = true }
  if (any) geo.setAttribute('day', new THREE.BufferAttribute(a, 1))
  return geo
}
/** A copy of an instanced geometry (sharing its buffers) with a per-instance `day`. Returns geo itself when all are 0. */
export function withInstanceDay(geo, days) {
  if (!days.some(d => d > 0)) return geo
  const g = new THREE.BufferGeometry()
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k])
  g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox
  g.setAttribute('day', new THREE.InstancedBufferAttribute(new Float32Array(days), 1))
  return g
}

export function intervals(edge) {
  if (_intervals[edge]) return _intervals[edge]
  const L = edge === 'main' ? MAIN_LENGTH : SPUR_LENGTH, out = []
  let s0 = 0, k0 = trackPose(edge, 0.01).k
  for (let s = 1; s <= L; s += 1) {
    const k = trackPose(edge, Math.min(s, L - 0.01)).k
    if (k !== k0) {
      let a = s - 1, b = s
      for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (trackPose(edge, m).k === k0) a = m; else b = m }
      out.push({ s0, s1: b, k: k0 }); s0 = b; k0 = k
    }
  }
  out.push({ s0, s1: L, k: k0 })
  return (_intervals[edge] = out)
}

/** Sample positions between a and b: coarse on straights, fine on curves, always including the tangent points. */
export function sList(edge, a, b, stepStraight = 20, stepCurve = 2) {
  const L = edge === 'main' ? MAIN_LENGTH : SPUR_LENGTH, out = []
  const iv = [{ s0: -1e9, s1: 0, k: 0 }, ...intervals(edge), { s0: L, s1: 1e9, k: 0 }]
  for (const g of iv) {
    const lo = Math.max(a, g.s0), hi = Math.min(b, g.s1)
    if (hi - lo < 1e-6) continue
    const n = Math.max(1, Math.ceil((hi - lo) / (g.k === 0 ? stepStraight : stepCurve)))
    for (let i = (out.length ? 1 : 0); i <= n; i++) out.push(lo + (hi - lo) * i / n)
  }
  return out
}

export function stations(edge, ss, l = 0, y = 0) {
  return ss.map(s => { const p = pose(edge, s); const rx = -Math.sin(p.h), rz = Math.cos(p.h); return { x: p.x + rx * l, y, z: p.z + rz * l, rx, rz, v: s / 2.4, s } })
}

// ---- UIC 60 rail profile ---------------------------------------------------------------------------------------
// Gauge side = -x. u: 0 .. 0.22 polished, .. 0.36 dull band edge, > 0.4 rust.
const INCL = 1 / 40
const tilt = (p) => [p[0] - p[1] * INCL, p[1] + p[0] * INCL - 0.0009, p[2], p[3]]
const D1 = [0.42, 0.42, 0.42], D2 = [0.55, 0.55, 0.55], D3 = [0.8, 0.8, 0.8]
export const RAIL_PROFILE = [
  [[-0.075, -0.172, 0.9, D1], [0.075, -0.172, 0.9, D1]],                                       // underside
  [[0.075, -0.172, 0.9], [0.075, -0.1605, 0.9]],                                               // foot edge (field side)
  [[0.075, -0.1605, 0.95], [0.016, -0.1445, 0.8, D2], [0.00825, -0.136, 0.7, D1]],             // foot top
  [[0.00825, -0.136, 0.7, D1], [0.00825, -0.060, 0.62, D1]],                                   // web
  [[0.00825, -0.060, 0.62, D1], [0.0125, -0.0505, 0.6, D1], [0.036, -0.038, 0.6, D2]],         // under the head
  [[0.036, -0.038, 0.6, D3], [0.036, -0.016, 0.52]],                                           // head side (field)
  [[0.036, -0.016, 0.52], [0.0345, -0.0095, 0.46], [0.029, -0.004, 0.36], [0.019, -0.001, 0.2], [0, 0, 0.04],
    [-0.019, -0.001, 0.03], [-0.029, -0.004, 0.08], [-0.0345, -0.0095, 0.13], [-0.036, -0.016, 0.2]], // running surface
  [[-0.036, -0.016, 0.2], [-0.036, -0.038, 0.5, D3]],                                          // gauge face
  [[-0.036, -0.038, 0.6, D2], [-0.0125, -0.0505, 0.6, D1], [-0.00825, -0.060, 0.62, D1]],
  [[-0.00825, -0.060, 0.62, D1], [-0.00825, -0.136, 0.7, D1]],
  [[-0.00825, -0.136, 0.7, D1], [-0.016, -0.1445, 0.8, D2], [-0.075, -0.1605, 0.95]],
  [[-0.075, -0.1605, 0.9], [-0.075, -0.172, 0.9]],
].map(strip => strip.map(tilt))

/** One rail along an edge. l > 0: right-hand rail (gauge side towards -l), l < 0: left-hand rail (mirrored). */
export function railAlong(edge, s0, s1, l, { caps = false } = {}) {
  const st = stations(edge, sList(edge, s0, s1), l)
  return sweep(RAIL_PROFILE, st, { mirror: l < 0, caps })
}
/** A rail along free stations [{x,z,rx,rz,v}], gaugeLeft: gauge side is towards -right. */
export function railFree(st, gaugeLeft = true, caps = true) { return sweep(RAIL_PROFILE, st, { mirror: !gaugeLeft, caps }) }

// ---- ballast -----------------------------------------------------------------------------------------------------
const SH = [1.12, 1.04, 0.92], FF = [0.95, 0.74, 0.55], MID = [1.05, 0.9, 0.75], TOE = [1.0, 0.93, 0.84]
export const BALLAST_PROFILE = [
  [[2.52, -0.75, 0, TOE], [1.76, -0.245, 0, SH]],
  [[1.76, -0.245, 0, SH], [1.66, BALLAST_TOP, 0, SH], [1.0, BALLAST_TOP, 0, MID], [0.62, BALLAST_TOP - 0.004, 0, FF],
    [-0.62, BALLAST_TOP - 0.004, 0, FF], [-1.0, BALLAST_TOP, 0, MID], [-1.66, BALLAST_TOP, 0, SH], [-1.76, -0.245, 0, SH]],
  [[-1.76, -0.245, 0, SH], [-2.52, -0.75, 0, TOE]],
]
export const BALLAST_UV = 2.6 // metres per texture repeat (the basalt gravel scaled up to 30-60 mm stones)
const macro = (s) => 0.93 + 0.07 * Math.sin(s * 0.043 + 1.3) + 0.05 * Math.sin(s * 0.0171 + 0.4) + 0.03 * Math.sin(s * 0.31)

export function ballastAlong(edge, s0, s1) {
  const st = stations(edge, sList(edge, s0, s1, 12, 3), 0)
  for (const q of st) q.c = macro(q.s + (edge === 'spur' ? 700 : 0))
  return sweep(BALLAST_PROFILE, st, { worldUV: BALLAST_UV })
}

// ---- sleeper B70 -------------------------------------------------------------------------------------------------
const CONC = [1.56, 1.48, 1.34], CONC_RUST = [1.3, 1.06, 0.86]
/** Loft trapezoid sections along x. sec: {x, wb, wt, yt, c}. Local frame: x across the track, z along it. */
function loft(sec, yb) {
  const n = sec.length, pos = [], col = [], uv = [], idx = []
  const strip = (f) => { // f(sec) -> [pA, pB] the two edge points of one face at that section
    const b = pos.length / 3
    for (const q of sec) { const [A, B] = f(q); pos.push(...A, ...B); col.push(...q.c, ...q.c); uv.push(A[0] / 1.2, A[2] / 1.2 + A[1], B[0] / 1.2, B[2] / 1.2 + B[1]) }
    for (let i = 0; i < n - 1; i++) { const a = b + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  }
  strip(q => [[q.x, q.yt, q.wt], [q.x, q.yt, -q.wt]])        // top
  strip(q => [[q.x, yb, q.wb], [q.x, q.yt, q.wt]])            // +z side
  strip(q => [[q.x, q.yt, -q.wt], [q.x, yb, -q.wb]])          // -z side
  for (const [q, flip] of [[sec[0], false], [sec[n - 1], true]]) { // ends
    const b = pos.length / 3
    pos.push(q.x, yb, -q.wb, q.x, yb, q.wb, q.x, q.yt, q.wt, q.x, q.yt, -q.wt)
    for (let i = 0; i < 4; i++) { col.push(...q.c); uv.push(i & 1, i >> 1) }
    if (flip) idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function sleeperBody(hi = true) {
  const T = SLEEPER_TOP, half = hi
    ? [{ x: 0, wb: 0.11, wt: 0.08, yt: T - 0.032, c: CONC }, { x: 0.30, wb: 0.125, wt: 0.085, yt: T - 0.028, c: CONC }, { x: 0.52, wb: 0.15, wt: 0.105, yt: T, c: CONC_RUST },
      { x: 0.7535, wb: 0.15, wt: 0.11, yt: T, c: CONC_RUST }, { x: 1.0, wb: 0.15, wt: 0.105, yt: T, c: CONC_RUST }, { x: 1.262, wb: 0.15, wt: 0.10, yt: T - 0.004, c: CONC }, { x: 1.30, wb: 0.148, wt: 0.085, yt: T - 0.030, c: CONC }]
    : [{ x: 0, wb: 0.11, wt: 0.08, yt: T - 0.032, c: CONC }, { x: 0.52, wb: 0.15, wt: 0.105, yt: T, c: CONC_RUST }, { x: 1.30, wb: 0.15, wt: 0.10, yt: T - 0.004, c: CONC }]
  const sec = [...half.slice(1).reverse().map(q => ({ ...q, x: -q.x })), ...half]
  return loft(sec, -0.40)
}

const C_PLATE = 0x4a4744, C_CLIP = 0x9a6c50, C_SCREW = 0x8a6a56
/** One W14 fastening on the side `sg` (+1 / -1) of a rail centred at x = xr. */
export function fastening(xr, sg, hi = true) {
  const X = (d) => xr + sg * d
  if (!hi) return [box(0.12, 0.035, 0.15, [X(0.135), -0.158, 0], C_PLATE)]
  const out = []
  out.push(box(0.112, 0.026, 0.15, [X(0.132), -0.167, 0], C_PLATE))                       // angled guide plate (plastic)
  out.push(cyl(0.027, 0.006, [X(0.128), -0.126, 0], C_SCREW, 7))                          // washer
  out.push(cyl(0.019, 0.022, [X(0.128), -0.112, 0], C_SCREW, 6))                          // screw head
  for (const zs of [1, -1]) {                                                            // Skl 14 tension clamp
    const pts = [[X(0.050), -0.1475, 0.052 * zs], [X(0.165), -0.129, 0.060 * zs], [X(0.186), -0.146, 0.032 * zs], [X(0.108), -0.1265, 0.020 * zs], [X(0.084), -0.136, 0]]
    for (let i = 0; i < pts.length - 1; i++) out.push(rod(pts[i], pts[i + 1], 0.0068, C_CLIP, 4, true))
  }
  return out
}

/** Sleeper with its four fastenings and two rail pads. Local: x across, z along the track. */
export function sleeperAssembly(hi) {
  const parts = [sleeperBody(hi)]
  for (const xr of [-RAIL_L, RAIL_L]) {
    for (const sg of [1, -1]) parts.push(fastening(xr, sg, hi))
    if (hi) parts.push(box(0.16, 0.008, 0.15, [xr, SLEEPER_TOP + 0.004, 0], 0x18181a))
  }
  return merge(parts)
}

// ---- builder -----------------------------------------------------------------------------------------------------
const CH_TRACK = 360, CH_SLEEPER = 45
const _mx = new THREE.Matrix4()

function chunks(a, b, size) { const out = []; for (let s = a; s < b - 1e-6; s += size) out.push([s, Math.min(b, s + size)]); return out }

/**
 * Build plain track. spec: { rails: [[edge, s0, s1, l], ...], ballast: [[edge, s0, s1], ...], sleepers: [[edge, s0, s1], ...] }
 * Returns { group, lod: [{hi, lo, cx, cz, r}] } for the distance switch in update.
 */
export function buildPlainTrack(M, spec) {
  const group = new THREE.Group(); group.name = 'track'
  const far = []                                                    // chunks that are switched off beyond FAR_DIST
  const addFar = (m) => { m.geometry.computeBoundingSphere(); const c = m.geometry.boundingSphere; far.push({ m, cx: c.center.x, cz: c.center.z, r: c.radius }); group.add(m) }
  // rails and ballast, chunked for frustum culling. A trailing `true` = inside a tunnel (materials blind to daylight)
  const railChunks = new Map()
  for (const [edge, s0, s1, l, dark] of spec.rails) {
    for (const [a, b] of chunks(s0, s1, CH_TRACK)) {
      const key = edge + Math.floor((a + 1e-3) / CH_TRACK) + (dark ? 'd' : '')
      if (!railChunks.has(key)) railChunks.set(key, { parts: [], dark })
      railChunks.get(key).parts.push(railAlong(edge, a, b, l, { caps: edge === 'spur' }))
    }
  }
  for (const [key, c] of railChunks) { const g = merge(c.parts); if (c.dark) addDay(g); addFar(mesh(g, c.dark ? M.railDark : M.rail, { name: 'rails-' + key })) }
  for (const [edge, s0, s1, dark] of spec.ballast) for (const [a, b] of chunks(s0, s1, CH_TRACK)) {
    const g = ballastAlong(edge, a, b); if (dark) addDay(g)
    addFar(mesh(g, dark ? M.ballastDark : M.ballast, { cast: false, name: 'ballast' }))
  }
  // sleepers
  const hiGeo = sleeperAssembly(true), loGeo = sleeperAssembly(false)
  const lod = []
  for (const [edge, s0, s1, dark] of spec.sleepers) {
    const first = Math.ceil(s0 / SLEEPER_PITCH - 1e-6) * SLEEPER_PITCH
    for (const [a, b] of chunks(first, s1, CH_SLEEPER)) {
      const mats = [], days = []
      let cx = 0, cz = 0
      for (let s = a; s < b - 1e-6; s += SLEEPER_PITCH) {
        const p = pose(edge, s)
        // sleeper local x = across the track = world "right", local z = along
        mats.push(poseMatrix(p.x, 0, p.z, p.h + Math.PI / 2, new THREE.Matrix4()))
        cx += p.x; cz += p.z
        if (dark) days.push(dayAt(p.x, p.z))
      }
      if (!mats.length) continue
      cx /= mats.length; cz /= mats.length
      const mat = dark ? M.concreteDark : M.concrete
      const hi = instanced(dark ? withInstanceDay(hiGeo, days) : hiGeo, mat, mats, { name: 'sleepers-hi' }), lo = instanced(dark ? withInstanceDay(loGeo, days) : loGeo, mat, mats, { name: 'sleepers-lo' })
      hi.visible = false
      group.add(hi, lo)
      lod.push({ hi, lo, cx, cz, r: (b - a) / 2 })
    }
  }
  lod.far = far
  return { group, lod, hiGeo, loGeo }
}

const HI_DIST = 26, LO_DIST = 340, FAR_DIST = 3200
export function updateTrackLod(lod, camera) {
  const x = camera.position.x, z = camera.position.z, y = camera.position.y
  for (let i = 0; i < lod.length; i++) {
    const c = lod[i], d = Math.hypot(c.cx - x, c.cz - z) - c.r
    const hi = d < HI_DIST && y < 60
    c.hi.visible = hi
    c.lo.visible = !hi && d < LO_DIST + 8 * y
  }
  const far = lod.far
  for (let i = 0; i < far.length; i++) { const c = far[i]; c.m.visible = Math.hypot(c.cx - x, c.cz - z) - c.r < FAR_DIST }
}
