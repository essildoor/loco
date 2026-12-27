// The Wildbach bridge: a riveted steel through truss over the river gorge (main s 4620 ... 4780, straight).
// A two-span continuous truss (2 x 80 m, 20 panels of 8 m, parallel chords 9.8 m apart, posts and falling diagonals)
// on masonry abutments and one masonry pier with cutwaters in the river. Open deck: bridge timbers on two stringers,
// floor beams at the panel points, guard rails, chequer plate beside the track, a plank walkway with a handrail on
// cantilever brackets outside the right-hand (south) truss.
// Built in a local frame: origin on the track centre at s0 and rail level, +X along the track, +Z to the right.
import * as THREE from 'three'
import { BRIDGES } from '../../sim/track.js'
import { box, cyl, rod, prism, quad, quadFacing, merge, mesh, instanced, place, poseMatrix, tint, paint, rng } from './util.js'
import { pose, railFree, RAIL_L } from './trackwork.js'

const L = 160, PANEL = 8, NP = 20
const TZ = 2.9                 // truss centre lines from the track centre
const BW = 0.45                // width of every truss member across the truss plane (the gusset plates lie flat on them)
const YB = -1.2, YT = 8.6      // chord centre lines
const CD = 0.5                 // chord depth
const STRUT_U = 8.15           // underside of the top cross struts (the catenary hangs from them)
const SEAT = -2.25             // bearing shelf of abutments and pier
const TIMBER_TOP = -0.18, DECK_Y = -0.172, WALK_Y = -0.60
const WALK_Z0 = 3.25, WALK_Z1 = 4.35, RAIL_Z = 4.40
const PLATE_Z0 = 1.72, PLATE_Z1 = 2.62   // chequer plate path either side
const GUARD_Z = 0.48          // guard rails from the track centre

const C_ST = 0x768478, C_GUS = 0x7d8b7f, C_LAT = 0x6f7d72, C_LOW = 0x727b6e, C_DECK = 0x6f6a62, C_BEAR = 0x4c504d
const MAS = [1.1, 1.08, 1.02], COPING = [1.38, 1.34, 1.26]

const sb = (w, h, d, pos, col = C_ST, rot = null) => box(w, h, d, pos, col, rot, 0.5)

const _ex = new THREE.Vector3(), _ey = new THREE.Vector3(), _ez = new THREE.Vector3()
/** A member from a to b: build(len) makes it along +X from 0 to len (Y, Z = its cross-section), then it is laid from a to b.
 *  flat = false: the section's Z stays the bridge's Z (members in the truss plane); flat = true: its Y stays up. */
function member(a, b, build, flat = false) {
  _ex.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _ex.length(); _ex.divideScalar(len)
  if (flat) { _ey.set(0, 1, 0); _ez.crossVectors(_ex, _ey).normalize(); _ey.crossVectors(_ez, _ex) }
  else { _ez.set(0, 0, 1); _ey.crossVectors(_ez, _ex).normalize(); _ez.crossVectors(_ex, _ey) }
  const m = new THREE.Matrix4().makeBasis(_ex, _ey, _ez).setPosition(a[0], a[1], a[2])
  const parts = [build(len)].flat(Infinity)
  for (const g of parts) g.applyMatrix4(m)
  return parts
}
const secBox = (h, w, col) => (len) => sb(len, h, w, [len / 2, 0, 0], col)
/** Post: two flange plates in the truss faces and a web across. */
const secH = (fl) => (len) => [sb(len, fl, 0.018, [len / 2, 0, BW / 2 - 0.009]), sb(len, fl, 0.018, [len / 2, 0, -BW / 2 + 0.009]), sb(len, 0.014, BW - 0.036, [len / 2, 0, 0])]
/** Angle bar (lateral bracing). */
const secAngle = (a, col) => (len) => [sb(len, a, 0.012, [len / 2, 0, 0], col), sb(len, 0.012, a, [len / 2, a / 2, a / 2], col)]
/** I beam along the member, web vertical (use with flat = true). */
const secI = (depth, fw, col) => (len) => [sb(len, depth - 0.04, 0.012, [len / 2, 0, 0], col), sb(len, 0.02, fw, [len / 2, depth / 2 - 0.01, 0], col), sb(len, 0.02, fw, [len / 2, -depth / 2 + 0.01, 0], col)]

/** Single lacing (flat bars zigzag) in the plane y, between z = -zh and +zh, seen from both sides. */
function lace(x0, x1, y, zh, pitch, bw, col) {
  const out = [], n = Math.max(2, Math.round((x1 - x0) / pitch)), p = (x1 - x0) / n, uv = [0.3, 0.3, 0.62, 0.62]
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * p, xb = xa + p, za = i % 2 ? zh : -zh, zb = -za
    const a = [xa - bw / 2, y, za], b = [xa + bw / 2, y, za], c = [xb + bw / 2, y, zb], d = [xb - bw / 2, y, zb]
    out.push(quad(a, b, c, d, col, uv), quad(a, d, c, b, col, uv))
  }
  return out
}
/** Diagonal: two channels, toes inward, laced top and bottom, batten plates at the ends. */
const secDiag = (len) => {
  const o = []
  for (const zs of [1, -1]) {
    o.push(sb(len, 0.30, 0.014, [len / 2, 0, zs * (BW / 2 - 0.007)]))
    for (const ys of [1, -1]) o.push(sb(len, 0.012, 0.075, [len / 2, ys * 0.144, zs * (BW / 2 - 0.014 - 0.0375)]))
  }
  for (const ys of [1, -1]) {
    o.push(lace(1.0, len - 1.0, ys * 0.152, BW / 2 - 0.05, 0.42, 0.055, C_LAT))
    for (const xe of [0.7, len - 0.7]) o.push(sb(0.6, 0.012, BW - 0.02, [xe, ys * 0.157, 0]))
  }
  return o
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = [], up = []
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q) }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q) }
  lo.pop(); up.pop()
  return lo.concat(up)
}
/** Gusset plates (both faces of the truss) at a node: over the chord, up (or down) the post, along each diagonal. */
function gusset(xn, yn, dirs, vert, zc, big) {
  const pts = [], rect = (cx, cy, hx, hy) => pts.push([cx - hx, cy - hy], [cx + hx, cy - hy], [cx + hx, cy + hy], [cx - hx, cy + hy])
  rect(0, 0, dirs.length ? 0.78 : 0.5, CD / 2 - 0.035)
  rect(0, vert * 0.5, big ? 0.3 : 0.2, 0.42)
  for (const [dx, dy] of dirs) for (const t of [0.3, 1.5]) for (const w of [-0.2, 0.2]) pts.push([dx * t - dy * w, dy * t + dx * w])
  const h = hull(pts).map(q => [xn + q[0], yn + q[1]])
  return [prism(h, zc + BW / 2 + 0.001, zc + BW / 2 + 0.015, C_GUS, 0.5), prism(h, zc - BW / 2 - 0.015, zc - BW / 2 - 0.001, C_GUS, 0.5)]
}
/** A plate in the cross-section plane: polygon [[z, y] ...], from x0 to x1. */
function plateYZ(poly, x0, x1, col) {
  const g = prism(poly.map(q => [-q[0], q[1]]), x0, x1, col, 0.5)
  return place(g, [0, 0, 0], [0, Math.PI / 2, 0])               // (X, Y, Z) -> (Z, Y, -X)
}

/** Timber with the grain along `axis` (0 = x, 2 = z); the plank texture runs along v. */
function wbox(w, h, d, pos, axis, t, r) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  const ou = r(), ov = r()
  for (let i = 0; i < p.count; i++) {
    const P = [p.getX(i), p.getY(i), p.getZ(i)], na = Math.abs(n.getX(i)) > 0.5 ? 0 : Math.abs(n.getY(i)) > 0.5 ? 1 : 2
    if (na === axis) uv.setXY(i, P[(axis + 1) % 3] / 2 + ou, P[(axis + 2) % 3] / 2 + ov)
    else uv.setXY(i, P[3 - axis - na] / 2 + ou, P[axis] / 2 + ov)
  }
  paint(g, 0xffffff); tint(g, t)
  return place(g, pos)
}

// ---- masonry ---------------------------------------------------------------------------------------------------
const mbox = (x0, x1, y0, y1, z0, z1, t = MAS) => tint(box(x1 - x0, y1 - y0, Math.abs(z1 - z0), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]), t)
/** Courses level and continuous round corners: u along the wall, v = height (metres / 2.5). */
function masonryUV(g, s = 2.5) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i)
    if (Math.abs(ny) > 0.7) uv.setXY(i, x / s, z / s)
    else { const l = Math.hypot(nx, nz) || 1; uv.setXY(i, (x * -nz / l + z * nx / l) / s, y / s) }
  }
  return g
}
/** A wall slab along a -> b ([x, z]), `th` thick, top falling from ya to yb, down to yBot. */
function slab(a, b, th, ya, yb, yBot, t = MAS) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz * th / 2, nz = dx * th / 2
  const P = (q, sg, y) => [q[0] + sg * nx, y, q[1] + sg * nz], out = []
  for (const sg of [1, -1]) out.push(quadFacing(P(a, sg, yBot), P(b, sg, yBot), P(b, sg, yb), P(a, sg, ya), [sg * nx, 0, sg * nz]))
  out.push(quadFacing(P(a, 1, ya), P(b, 1, yb), P(b, -1, yb), P(a, -1, ya), [0, 1, 0]))
  out.push(quadFacing(P(b, 1, yBot), P(b, -1, yBot), P(b, -1, yb), P(b, 1, yb), [dx, 0, dz]))
  out.push(quadFacing(P(a, 1, yBot), P(a, -1, yBot), P(a, -1, ya), P(a, 1, ya), [-dx, 0, -dz]))
  return out.map(g => tint(g, t))
}
/** Pier cross-section in plan: a rectangle 2a x 2b with pointed cutwaters `n` long up and down stream, about (cx, 0). */
const pierSec = (cx, a, b, n) => [[cx - a, -b], [cx, -b - n], [cx + a, -b], [cx + a, b], [cx, b + n], [cx - a, b]]
/** Quad with its own uvs and one flat normal, wound to face `want`. */
function quadUV(pts, uvs, want) {
  const [a, b, c, d] = pts, ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1
  nx /= l; ny /= l; nz /= l
  const flip = nx * want[0] + ny * want[1] + nz * want[2] < 0, sg = flip ? -1 : 1
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [nx * sg, ny * sg, nz * sg]), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2))
  g.setIndex(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3])
  return paint(g, 0xffffff)
}
/** Faces between two cross-sections (battered masonry): stones keep their size, the courses stay level. */
function loftSec(s0, y0, s1, y1, cx, t, s = 2.5) {
  const out = []
  for (let i = 0; i < s0.length; i++) {
    const j = (i + 1) % s0.length, mx = (s1[i][0] + s1[j][0]) / 2, mz = (s1[i][1] + s1[j][1]) / 2
    const el = Math.hypot(s1[j][0] - s1[i][0], s1[j][1] - s1[i][1]), tx = (s1[j][0] - s1[i][0]) / el, tz = (s1[j][1] - s1[i][1]) / el
    const pts = [[s0[i][0], y0, s0[i][1]], [s0[j][0], y0, s0[j][1]], [s1[j][0], y1, s1[j][1]], [s1[i][0], y1, s1[i][1]]]
    const uvs = pts.map(q => [i * 1.37 + ((q[0] - mx) * tx + (q[2] - mz) * tz) / s, q[1] / s])
    out.push(tint(quadUV(pts, uvs, [mx - cx, 0, mz]), t))
  }
  return out
}
function capSec(sec, y, cx, t, up = true) {
  const pos = [cx, y, 0], idx = []
  for (const q of sec) pos.push(q[0], y, q[1])
  for (let i = 0; i < sec.length; i++) idx.push(0, 1 + (i + 1) % sec.length, 1 + i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  if ((g.attributes.normal.getY(0) > 0) !== up) { g.setIndex(idx.slice().reverse()); g.computeVertexNormals() }
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2))
  return tint(paint(g, 0xffffff), t)
}

/** Floors along a line as overlapping axis-aligned squares (coarser than util's stripFloors). */
function floorChain(floors, a, b, width, y) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len
  const e = (width / 2) / (Math.abs(ux) + Math.abs(uz)), n = Math.max(1, Math.ceil((len - 2 * e) / (1.5 * e)))
  for (let i = 0; i <= n; i++) { const t = e + (len - 2 * e) * i / n, cx = a[0] + ux * t, cz = a[1] + uz * t; floors.push({ min: [cx - e, cz - e], max: [cx + e, cz + e], y }) }
}
/** Colliders along a line with a longer step than util's (the bridge is 160 m long and lies at 15 degrees). */
function chain(colliders, a, b, y0, y1, r, step = 1.5) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / step))
  for (let i = 0; i < n; i++) {
    const x0 = a[0] + (b[0] - a[0]) * i / n, x1 = a[0] + (b[0] - a[0]) * (i + 1) / n, z0 = a[1] + (b[1] - a[1]) * i / n, z1 = a[1] + (b[1] - a[1]) * (i + 1) / n
    colliders.push({ min: [Math.min(x0, x1) - r, y0, Math.min(z0, z1) - r], max: [Math.max(x0, x1) + r, y1, Math.max(z0, z1) + r] })
  }
}

export function buildTrussBridge(ctx) {
  const { M } = ctx
  const B = BRIDGES.find(b => b.kind === 'truss')
  const p0 = pose('main', B.s0), ch = Math.cos(p0.h), sh = Math.sin(p0.h)
  const W = (x, z) => [p0.x + ch * x - sh * z, p0.z + sh * x + ch * z]
  const group = new THREE.Group(); group.name = 'bridge'
  group.matrixAutoUpdate = false; poseMatrix(p0.x, 0, p0.z, p0.h, group.matrix); group.matrixWorldNeedsUpdate = true
  const [mx, mz] = W(L / 2, 0)
  const r = rng(4620)

  // ================= steel =================
  const st = []
  const nodes = []; for (let i = 0; i <= NP; i++) nodes.push(i * PANEL)
  const isEnd = (i) => i === 0 || i === NP / 2 || i === NP        // end posts and the post over the pier
  // diagonals: falling towards the middle of each span. dia[i] = [from node, from level, to node, to level] of panel i
  const dia = []
  for (let i = 0; i < NP; i++) { const j = i % (NP / 2); dia.push(j < NP / 4 ? [i, YT, i + 1, YB] : [i, YB, i + 1, YT]) }

  for (const zs of [1, -1]) {
    const zc = zs * TZ
    // chords: two web plates and a cover plate on top, batten plates underneath
    for (const y of [YB, YT]) {
      const x0 = -0.25, len = L + 0.5, xm = L / 2
      const col = y === YB ? C_LOW : C_ST
      for (const s2 of [1, -1]) st.push(sb(len, CD - 0.018, 0.018, [xm, y - 0.009, zc + s2 * (BW / 2 - 0.009)], col))
      st.push(sb(len, 0.018, BW, [xm, y + CD / 2 - 0.009, zc], col))
      for (let x = x0 + 1.05; x < L; x += 1.6) st.push(sb(0.42, 0.012, BW, [x, y - CD / 2 - 0.006, zc], C_LAT))
    }
    // posts
    for (let i = 0; i <= NP; i++) {
      const x = nodes[i]
      if (isEnd(i)) st.push(sb(0.5, YT - YB + CD - 0.04, BW - 0.004, [x, (YT + YB) / 2, zc]))
      else st.push(member([x, YB + CD / 2, zc], [x, YT - CD / 2, zc], secH(0.30)))
    }
    // diagonals
    for (const [i, ya, j, yb] of dia) {
      const a = [nodes[i], ya, zc], b = [nodes[j], yb, zc], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), t = 0.52 / l
      st.push(member([a[0] + dx * t, a[1] + dy * t, zc], [b[0] - dx * t, b[1] - dy * t, zc], secDiag))
    }
    // gusset plates
    for (let i = 0; i <= NP; i++) for (const y of [YB, YT]) {
      const dirs = []
      for (const [a, ya, b, yb] of dia) {
        const l = Math.hypot(PANEL, YT - YB)
        if (a === i && ya === y) dirs.push([PANEL / l, (yb - ya) / l])
        if (b === i && yb === y) dirs.push([-PANEL / l, (ya - yb) / l])
      }
      st.push(gusset(nodes[i], y, dirs, y === YB ? 1 : -1, zc, isEnd(i)))
    }
  }
  // top cross struts (I beams, underside at STRUT_U) with knee braces; portal frames with haunch plates at the span ends
  const IN = TZ - BW / 2                                             // inner faces of the trusses
  for (let i = 0; i <= NP; i++) {
    const x = nodes[i], d = isEnd(i) ? 0.68 : 0.6, fw = isEnd(i) ? 0.34 : 0.24
    st.push(sb(0.014, d - 0.032, 2 * IN, [x, STRUT_U + d / 2, 0]), sb(fw, 0.016, 2 * IN, [x, STRUT_U + 0.008, 0]), sb(fw, 0.016, 2 * IN, [x, STRUT_U + d - 0.008, 0]))
    for (const zs of [1, -1]) {
      if (isEnd(i)) {
        st.push(plateYZ([[zs * IN, 6.65], [zs * IN, STRUT_U], [zs * 1.25, STRUT_U]], x - 0.008, x + 0.008, C_GUS))
        st.push(member([x, 6.62, zs * (IN - 0.006)], [x, STRUT_U - 0.006, zs * 1.22], (len) => sb(len, 0.22, 0.014, [len / 2, 0, 0])))
      } else st.push(member([x, 7.2, zs * IN], [x, STRUT_U, zs * 1.95], secBox(0.1, 0.1, C_LAT)))
    }
  }
  // top and bottom lateral bracing: a cross of angle bars in every panel
  for (let i = 0; i < NP; i++) for (const zs of [1, -1]) {
    st.push(member([nodes[i] + 0.2, 8.69 - (zs > 0 ? 0.02 : 0), -zs * IN], [nodes[i + 1] - 0.2, 8.69 - (zs > 0 ? 0.02 : 0), zs * IN], secAngle(0.11, C_LAT), true))
    st.push(member([nodes[i] + 0.2, -1.33 - (zs > 0 ? 0.02 : 0), -zs * IN], [nodes[i + 1] - 0.2, -1.33 - (zs > 0 ? 0.02 : 0), zs * IN], secAngle(0.12, C_LAT), true))
  }
  // floor beams at the panel points, stringers under the rails with diaphragms, side stringers under the plates
  const FBX = nodes.map((x, i) => i === 0 ? 0.45 : i === NP ? L - 0.45 : x)
  for (const x of FBX) st.push(sb(0.014, 0.95, 2 * IN, [x, -0.925, 0], C_LOW), sb(0.3, 0.02, 2 * IN, [x, -0.44, 0], C_LOW), sb(0.3, 0.02, 2 * IN, [x, -1.41, 0], C_LOW))
  for (const z of [-0.78, 0.78]) st.push(member([0.45, -0.73, z], [L - 0.45, -0.73, z], secI(0.62, 0.22, C_LOW), true))
  for (let x = 4; x < L; x += 4) st.push(sb(0.012, 0.46, 1.55, [x, -0.73, 0], C_LAT))
  for (const z of [-2.47, -1.78, 1.78, 2.47]) st.push(sb(L - 0.9, 0.24, 0.09, [L / 2, -0.304, z], C_LOW))
  // chequer plate paths beside the track, both sides (on two light stringers); open between them and the timber ends
  for (const zs of [1, -1]) for (let x = 0.2; x < L - 0.3; x += 1.995) {
    const g = sb(Math.min(1.985, L - 0.2 - x), 0.008, PLATE_Z1 - PLATE_Z0, [x + Math.min(1.985, L - 0.2 - x) / 2, DECK_Y - 0.004, zs * (PLATE_Z0 + PLATE_Z1) / 2], C_DECK)
    st.push(tint2(g, 0.85 + r() * 0.3))
  }
  // walkway outside the right-hand truss: brackets at the panel points, two bearers, cross bearers, handrail
  for (const x of nodes) {
    st.push(sb(0.1, 0.16, RAIL_Z + 0.08 - (TZ + BW / 2), [x, -0.885, (RAIL_Z + 0.08 + TZ + BW / 2) / 2]))
    st.push(member([x, -1.40, TZ + BW / 2], [x, -0.96, RAIL_Z - 0.05], secBox(0.08, 0.08)))
  }
  for (const z of [WALK_Z0 + 0.06, WALK_Z1 - 0.06]) st.push(sb(L, 0.16, 0.07, [L / 2, -0.725, z]))
  for (let x = 1; x < L; x += 2) st.push(sb(0.06, 0.07, WALK_Z1 - WALK_Z0 - 0.12, [x, -0.682, (WALK_Z0 + WALK_Z1) / 2], C_LAT))
  for (let x = 0; x <= L + 0.01; x += 2) st.push(sb(0.05, 1.15, 0.05, [Math.min(Math.max(x, 0.03), L - 0.03), -0.07, RAIL_Z]))
  st.push(rod([0, 0.5, RAIL_Z], [L, 0.5, RAIL_Z], 0.024, C_ST, 6), rod([0, -0.03, RAIL_Z], [L, -0.03, RAIL_Z], 0.017, C_ST, 5))
  st.push(sb(L, 0.1, 0.01, [L / 2, -0.55, RAIL_Z + 0.03]))
  // bearings: rollers on the abutments, fixed on the pier
  for (const zs of [1, -1]) {
    const z = zs * TZ
    for (const x of [0, L]) {
      st.push(sb(0.9, 0.06, 0.62, [x, -1.94, z], C_BEAR))
      for (const dx of [-0.25, 0, 0.25]) st.push(cyl(0.09, 0.56, [x + dx, -1.82, z], C_BEAR, 10, [Math.PI / 2, 0, 0]))
      st.push(sb(0.8, 0.05, 0.6, [x, -1.705, z], C_BEAR), sb(0.45, 0.17, 0.5, [x, -1.595, z], C_BEAR), sb(0.7, 0.06, 0.56, [x, -1.48, z], C_BEAR))
    }
    const x = L / 2
    st.push(sb(1.0, 0.06, 0.66, [x, -1.94, z], C_BEAR))
    st.push(prism([[x - 0.42, -1.91], [x + 0.42, -1.91], [x + 0.16, -1.62], [x - 0.16, -1.62]], z - 0.28, z + 0.28, C_BEAR, 0.5))
    st.push(cyl(0.075, 0.6, [x, -1.585, z], C_BEAR, 10, [Math.PI / 2, 0, 0]))
    st.push(prism([[x - 0.18, -1.57], [x + 0.18, -1.57], [x + 0.36, -1.462], [x - 0.36, -1.462]], z - 0.28, z + 0.28, C_BEAR, 0.5))
  }
  const steel = mesh(merge(st), M.bridgeSteel, { name: 'truss' })
  group.add(ctx.cull(steel, mx, mz, 85, 3500))

  // ================= timber: bridge timbers, planks between the guard rails, walkway boards =================
  const tb = [], NT = 266, TP = (L - 1.0) / (NT - 1), tx = (i) => 0.5 + i * TP
  for (let i = 0; i < NT; i++) { const v = 0.46 + r() * 0.16; tb.push(wbox(0.24, 0.24, 2.6, [tx(i), TIMBER_TOP - 0.12, 0], 2, [v * 1.05, v * 0.95, v * 0.86], r)) }
  for (let k = 0; k < 3; k++) for (let x = 0.2 - k * 1.3; x < L - 0.2; x += 4) {
    const a = Math.max(0.2, x), b = Math.min(L - 0.2, x + 3.99), v = 0.8 + r() * 0.3
    if (b - a > 0.3) tb.push(wbox(b - a, 0.05, 0.22, [(a + b) / 2, TIMBER_TOP + 0.025, (k - 1) * 0.225], 0, [v * 0.88, v * 0.92, v * 0.92], r))
  }
  for (let k = 0; k < 5; k++) for (let x = -k * 0.9; x < L; x += 4) {
    const a = Math.max(0, x), b = Math.min(L, x + 3.99), v = 0.85 + r() * 0.35, zb = WALK_Z0 + 0.03 + 0.105 + k * 0.2125
    if (b - a > 0.3) tb.push(wbox(b - a, 0.045, 0.2, [(a + b) / 2, WALK_Y - 0.0225, zb], 0, [v * 0.86, v * 0.92, v * 0.93], r))
  }
  const timber = mesh(merge(tb), M.timber, { name: 'bridge timbers' })
  group.add(ctx.cull(timber, mx, mz, 85, 1800))

  // ================= fastenings on the timbers (rib plates, clamps; nuts and screws only close by) =================
  const C_PL = 0x57473c, C_CL = 0x6d5546, C_NUT = 0x7d6252
  const base = [], det = []
  for (const zr of [-RAIL_L, RAIL_L]) {
    base.push(box(0.16, 0.012, 0.34, [0, -0.176, zr], C_PL))
    for (const sg of [1, -1]) {
      base.push(box(0.075, 0.024, 0.07, [0, -0.155, zr + sg * 0.106], C_CL, [0, 0, 0]))
      det.push(cyl(0.021, 0.024, [0, -0.131, zr + sg * 0.112], C_NUT, 6))
      det.push(cyl(0.017, 0.02, [sg * 0.05, -0.16, zr + sg * 0.153], C_NUT, 4))
    }
  }
  for (const zg of [-GUARD_Z, GUARD_Z]) {
    base.push(box(0.14, 0.012, 0.25, [0, -0.176, zg], C_PL))
    det.push(cyl(0.017, 0.022, [0.04, -0.159, zg + 0.1], C_NUT, 4), cyl(0.017, 0.022, [-0.04, -0.159, zg - 0.1], C_NUT, 4))
  }
  const tm = []; for (let i = 0; i < NT; i++) tm.push(new THREE.Matrix4().makeTranslation(tx(i), 0, 0))
  const fb = instanced(merge(base), M.steel, tm, { cast: false, name: 'bridge fastenings' })
  group.add(ctx.cull(fb, mx, mz, 85, 320))
  const detGeo = merge(det), NC = 4
  for (let c = 0; c < NC; c++) {
    const ms = tm.filter((_, i) => Math.floor(i * NC / NT) === c), xc = (c + 0.5) * L / NC, [wx, wz] = W(xc, 0)
    const fd = instanced(detGeo, M.steel, ms, { cast: false, name: 'bridge fastening detail' })
    group.add(ctx.cull(fd, wx, wz, L / NC / 2, 28))
  }

  // ================= guard rails: between the running rails, brought together to a point beyond each end =================
  const gr = []
  for (const zs of [1, -1]) {
    const pts = [[-13.5, zs * 0.045], [-2.5, zs * GUARD_Z], [L + 2.5, zs * GUARD_Z], [L + 13.5, zs * 0.045]], stn = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l
      stn.push({ x: pts[i][0], y: 0, z: pts[i][1], rx: -dz, rz: dx, v: pts[i][0] / 2.4 })
    }
    const g = railFree(stn, zs > 0, true), uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, Math.max(uv.getX(i), 0.58))      // not run on: rusty all over
    gr.push(g)
  }
  const guard = mesh(merge(gr), M.rail, { name: 'guard rails' })
  group.add(ctx.cull(guard, mx, mz, 95, 700))

  // ================= masonry: abutments, wing walls, the pier =================
  const abut = () => {
    const a = []
    a.push(mbox(-3.2, 1.6, -16, SEAT, -5, 5))                                            // body, bearing shelf on top
    a.push(mbox(-3.2, -0.02, SEAT, -0.63, -2.56, 2.56))                                  // back wall between the trusses
    a.push(mbox(-0.02, 0.14, SEAT, -0.21, -2.56, 2.56, COPING))                          // its top course holds the ballast
    for (const zs of [1, -1]) {
      a.push(mbox(-3.2, -0.02, SEAT, -0.63, zs * 3.4, zs * 5))                           // outside the bearing niches
      a.push(mbox(-3.2, -0.8, SEAT, -0.63, zs * 2.56, zs * 3.4))                         // back of the niche
      a.push(mbox(-0.6, 0.6, SEAT, -1.97, zs * 2.58, zs * 3.38, COPING))   // bearing stone
      a.push(slab([1.0, zs * 5.0], [-6.5, zs * 12.5], 1.2, -0.63, -8.5, -16))            // wing wall
    }
    a.push(mbox(1.6, 1.74, -2.6, SEAT, -5.1, 5.1, COPING))                               // coping course of the shelf front
    return merge(a)
  }
  const ma = [masonryUV(abut())]
  { const g = abut(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(L, 0, 0)); ma.push(masonryUV(g)) }
  const PX = L / 2
  const foot = pierSec(PX, 2.9, 5.4, 2.3), s0 = pierSec(PX, 2.35, 4.75, 2.0), s1 = pierSec(PX, 1.5, 3.9, 1.6), cop = pierSec(PX, 1.68, 4.08, 1.72)
  ma.push(loftSec(foot, -21, foot, -17.2, PX, MAS), masonryUV(capSec(foot, -17.2, PX, COPING)))
  ma.push(loftSec(s0, -17.2, s1, -2.65, PX, MAS))
  ma.push(loftSec(cop, -2.65, cop, SEAT, PX, COPING), masonryUV(capSec(cop, SEAT, PX, COPING)), masonryUV(capSec(cop, -2.65, PX, COPING, false)))
  for (const zs of [1, -1]) ma.push(masonryUV(mbox(PX - 0.65, PX + 0.65, SEAT, -1.97, zs * 2.5, zs * 3.3, COPING)))
  const masonry = mesh(merge(ma), M.masonry, { name: 'bridge masonry' })
  group.add(ctx.cull(masonry, mx, mz, 100, 3500))

  // ================= walking and blocking =================
  // (floors are axis-aligned squares along the 15 degree line; they reach a little under the truss and handrail colliders)
  floorChain(ctx.floors, W(-0.3, 0), W(L + 0.3, 0), 2 * IN + 0.25, -0.15)                 // the deck between the trusses
  floorChain(ctx.floors, W(-0.3, 3.85), W(L + 0.3, 3.85), 2.2, WALK_Y)                    // the walkway
  chain(ctx.colliders, W(-0.25, -TZ), W(L + 0.25, -TZ), -1.5, 9, 0.2, 1.5)
  chain(ctx.colliders, W(-0.25, TZ), W(L + 0.25, TZ), -1.5, 9, 0.2, 0.75)
  chain(ctx.colliders, W(0, RAIL_Z + 0.12), W(L, RAIL_Z + 0.12), -0.7, 0.7, 0.08, 0.75)

  const P = (x, z = 0) => { const [wx, wz2] = W(x, z); return { x: wx, z: wz2 } }
  const info = {
    s0: B.s0, s1: B.s1, heading: p0.h, spans: [80, 80], panel: PANEL,
    // abutments: back wall (end of the ballast) at s0 / s1, front face 1.6 m further in, shelf at seatY, masonry down to bottomY
    abutments: [{ s: B.s0, ...P(0), faceS: B.s0 + 1.6, face: P(1.6), halfWidth: 5 }, { s: B.s1, ...P(L), faceS: B.s1 - 1.6, face: P(L - 1.6), halfWidth: 5 }],
    abutmentBottomY: -16, seatY: SEAT,
    wingWalls: [P(-6.5, -12.5), P(-6.5, 12.5), P(L + 6.5, -12.5), P(L + 6.5, 12.5)],     // their far ends (top there y = -8.5)
    pier: { s: B.s0 + 80, ...P(PX), topY: SEAT, baseY: -21, halfLengthTop: 1.68, halfWidthTop: 4.08 + 1.72, halfLengthBase: 2.9, halfWidthBase: 5.4 + 2.3 },
    // the ground must stay below this between the abutment faces (underside of the steel is -1.47)
    clearBelowY: -2.3,
    deckY: DECK_Y, timberTopY: TIMBER_TOP, deckHalfWidth: IN,
    walkway: { side: 1, y: WALK_Y, l0: WALK_Z0, l1: WALK_Z1, handrailL: RAIL_Z },
    trussCentreL: TZ, clearWidth: 2 * (IN - 0.015), bottomChordUndersideY: YB - CD / 2 - 0.012, topChordTopY: YT + CD / 2,
    strutUndersideY: STRUT_U, strutS: nodes.map(x => B.s0 + x), portalHaunchFromY: 6.62,
    guardRails: { l: GUARD_Z, fromS: B.s0 - 13.5, toS: B.s1 + 13.5 },
  }
  return { group, info }
}

function tint2(g, v) { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * v, c.getY(i) * v, c.getZ(i) * v); return g }
