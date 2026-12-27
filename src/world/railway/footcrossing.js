// The foot crossing at Hirschsee: the way over the line between the chapel footpath (south of the line) and the
// platform ramp and lake path (north of it). It lies just beyond the east end of the platform, as a passengers'
// crossing at a halt does: timber panels between and beside the rails, a ramp up from the formation on each side,
// a chicane barrier and a St Andrew's cross with a warning board on each side; whistle boards for the driver stand
// 350 m out (lineside.js). Gravel paths join it to the platform ramp, to the start of the scenery's lake path and
// to the start of its chapel path (both read from the scenery layout).
// ASSUMPTION: the chapel path of the scenery layout begins opposite the middle of the 55 cm platform, where nobody
//   can get up; so the crossing is at the platform end and a gravel path runs along the formation to the path's start.
// Reads the terrain height (landscape/height.js, pure) for the path that leaves the level formation.
import * as THREE from 'three'
import { STATIONS, trackPose } from '../../sim/track.js'
import { groundHeight } from '../landscape/height.js'
import { ROADS } from '../scenery/layout-core.js'
import { pose } from './trackwork.js'
import { merge, box, cyl, rod, mesh, place, prism, tint, poseMatrix, lineColliders } from './util.js'

const ST = STATIONS.find(t => t.id === 'hirschsee')
/** Main s of the foot crossing: 17 m beyond the platform's east end (7.8 m beyond the foot of its ramp). */
export const FOOT_CROSSING_S = ST ? (ST.side > 0 ? ST.s0 - 17 : ST.s1 + 17) : null
const HW = 1.0, PANEL = 1.655, FOOT = 5.6, T_GRAVEL = [1.12, 1.03, 0.88]

export function buildFootCrossing(ctx) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'foot-crossing'
  if (FOOT_CROSSING_S === null) return { group, info: null }
  const S0 = FOOT_CROSSING_S, p = pose('main', S0), c = Math.cos(p.h), sn = Math.sin(p.h)
  const mtx = poseMatrix(p.x, 0, p.z, p.h, new THREE.Matrix4())
  // local frame: X along the track towards increasing s, Z to the right; W(x, z) -> world, L(wx, wz) -> local
  const W = (x, z) => [p.x + c * x - sn * z, p.z + sn * x + c * z]
  const L = (wx, wz) => { const dx = wx - p.x, dz = wz - p.z; return [dx * c + dz * sn, -dx * sn + dz * c] }
  const timber = [], gravel = [], steel = [], paintP = [], faces = []
  const T = [1.5, 1.28, 1.02]
  // timber panels, planks along the rails: four-foot and both sides (flangeways open, top just under rail level)
  for (const [zc, w] of [[0, 1.30], [-1.225, 0.86], [1.225, 0.86]]) timber.push(tint(place(box(w, 0.16, 2 * HW, [0, 0, 0], 0xffffff, null, 2.0), [0, -0.09, zc], [0, Math.PI / 2, 0]), T))
  for (const z of [-0.655, 0.655, -0.79, 0.79, -1.66, 1.66]) steel.push(box(2 * HW, 0.012, 0.03, [0, -0.012, z], 0x4a4a48))   // steel edge angles
  const fl = (xa, za, xb, zb, y) => { const [ax, az] = W(xa, za), [bx, bz] = W(xb, zb); ctx.floors.push({ min: [Math.min(ax, bx), Math.min(az, bz)], max: [Math.max(ax, bx), Math.max(az, bz)], y }) }
  fl(-HW, -PANEL, HW, PANEL, -0.01)
  for (const sg of [-1, 1]) {
    // ramp from the formation up to the panels
    const wedge = prism([[PANEL, -0.012], [FOOT, -0.585], [FOOT + 0.3, -0.62], [PANEL, -0.62]], -HW, HW, 0xffffff, 1.2)
    gravel.push(tint(place(wedge, [0, 0, 0], [0, -sg * Math.PI / 2, 0]), T_GRAVEL))
    for (let i = 0; i < 8; i++) { const za = PANEL + (FOOT - PANEL) * i / 8, zb = PANEL + (FOOT - PANEL) * (i + 1) / 8; fl(-HW, sg * za, HW, sg * zb, -0.012 - 0.573 * (i + 0.5) / 8) }
    // chicane: two staggered barriers, red and white
    for (const [z, xa, xb] of [[3.0, -1.15, 0.3], [4.35, -0.3, 1.15]]) {
      const P = [], seg = (a, b) => { const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.3)); for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 1) / n; P.push(rod([a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0, a[2] + (b[2] - a[2]) * f0], [a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1, a[2] + (b[2] - a[2]) * f1], 0.03, i % 2 ? 0xe9e9e4 : 0xc01818, 8)) } }
      const y0 = -0.62 + (FOOT - z) / (FOOT - PANEL) * 0.6
      seg([xa, y0, sg * z], [xa, y0 + 1.1, sg * z]); seg([xa, y0 + 1.1, sg * z], [xb, y0 + 1.1, sg * z]); seg([xb, y0 + 1.1, sg * z], [xb, y0, sg * z]); seg([xa, y0 + 0.55, sg * z], [xb, y0 + 0.55, sg * z])
      paintP.push(P)
      const [ax, az] = W(xa, sg * z), [bx, bz] = W(xb, sg * z); lineColliders(ctx.colliders, ax, az, bx, bz, y0, y0 + 1.15, 0.06)
    }
    // St Andrew's cross and warning board, facing whoever walks towards the track
    const cx = HW + 0.45, cz = sg * 5.3, f = sg > 0 ? 0 : Math.PI
    steel.push(cyl(0.035, 3.0, [cx, 0.9, cz], 0xd9dcdc, 8), box(0.3, 0.2, 0.3, [cx, -0.55, cz], 0xb5b0a6))
    for (const a of [1, -1]) {
      faces.push(place(place(signs.face('andreas', 0.9, 0.11), [0, 0, 0], [0, 0, a * 1.08]), [cx, 2.05, cz + sg * 0.045], [0, f, 0]))
      steel.push(place(box(0.92, 0.125, 0.006, [0, 0, 0], 0x8d9294), [cx, 2.05, cz + sg * 0.04], [0, 0, a * 1.08]))
    }
    faces.push(place(signs.face('blitz', 0.11, 0.11), [cx, 2.05, cz + sg * 0.049], [0, f, 0]), place(signs.face('haltzug', 0.62, 0.31), [cx, 1.42, cz + sg * 0.045], [0, f, 0]))
    steel.push(box(0.64, 0.33, 0.008, [cx, 1.42, cz + sg * 0.039], 0x8d9294))
    { const [wx, wz] = W(cx, cz); ctx.colliders.push({ min: [wx - 0.1, -0.6, wz - 0.1], max: [wx + 0.1, 2.6, wz + 0.1] }) }
  }

  // ---- gravel paths on the ground: a ribbon over a polyline, following the terrain ----
  const ribbon = (pts, width) => {                      // pts: local [x, z]
    const P = []
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2)); for (let k = i ? 1 : 0; k <= n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) }
    const pos = [], uv = [], col = [], idx = [], nor = []
    P.forEach((q, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / dl, nz = (b[0] - a[0]) / dl
      for (const [o, dy, sh] of [[-width / 2 - 0.2, -0.08, 0.8], [-width / 2, 0.1, 1], [width / 2, 0.1, 1], [width / 2 + 0.2, -0.08, 0.8]]) {
        const [wx, wz] = W(q[0] + nx * o, q[1] + nz * o)
        pos.push(wx, groundHeight(wx, wz) + dy, wz); uv.push(wx / 1.2, wz / 1.2); col.push(T_GRAVEL[0] * sh, T_GRAVEL[1] * sh, T_GRAVEL[2] * sh); nor.push(0, 1, 0)
      }
      if (i) for (let j = 0; j < 3; j++) { const v = i * 4 + j, u = v - 4; idx.push(u, v, u + 1, u + 1, v, v + 1, u, u + 1, v, u + 1, v + 1, v) }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx)
    return g
  }
  const roads = Array.isArray(ROADS) ? ROADS : Object.values(ROADS ?? {})
  const start = (id) => { const r = roads.find(q => q.id === id), q = r?.pts?.[0]; return q ? L(...(Array.isArray(q) ? q : [q.x, q.z])) : null }
  const side = ST.side, dirX = ST.side > 0 ? 1 : -1                     // the platform lies towards +dirX from the crossing
  const rampFoot = [dirX * (17 - 9.2 - 0.3), side * 5.3]
  const paths = [ribbon([[0, side * (FOOT - 0.2)], [dirX * 2.5, side * 5.5], rampFoot], 1.7)]       // crossing -> foot of the platform ramp
  const lake = start('seeweg'), chapel = start('chapelPath')
  if (lake) paths.push(ribbon([[dirX * 1.2, side * (FOOT + 0.2)], [dirX * 4, side * 7.6], [lake[0] - dirX * 3, lake[1] - side * 0.6], [lake[0], lake[1] + side * 0.4]], 1.6))
  if (chapel) {
    const ex = chapel[0], ez = chapel[1], run = -side * 6.6
    paths.push(ribbon([[0, -side * (FOOT - 0.2)], [dirX * 2.2, run], [ex - dirX * 9, run], [ex - dirX * 3.5, run + (ez - run) * 0.3], [ex, ez + side * 0.4]], 1.5))
  }
  const worldGeo = merge(paths)

  // clearance: nothing above rail level within a coach's width (2.83 m, plus 0.2 m of overhang)
  let nearest = Infinity
  for (const g of [timber, gravel, steel, paintP, faces].flat(Infinity)) { const a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.02 && a.getY(i) < 4.05) nearest = Math.min(nearest, Math.abs(a.getZ(i))) }

  const add = (list, mat, name, far = 600, o = {}) => { if (!list.length) return; const g = merge(list); g.applyMatrix4(mtx); const m = mesh(g, mat, { name: 'footx-' + name, ...o }); ctx.cull(m, p.x, p.z, 12, far); group.add(m) }
  add(timber, M.timber, 'panels'); add(gravel, M.ballast, 'ramps', 600, { cast: false }); add(steel, M.steel, 'steel'); add(paintP, M.paint, 'chicane'); add(faces, signs.material, 'signs', 400, { cast: false })
  { const m = mesh(worldGeo, M.ballast, { name: 'footx-paths', cast: false }); worldGeo.computeBoundingSphere(); const bs = worldGeo.boundingSphere; ctx.cull(m, bs.center.x, bs.center.z, bs.radius, 700); group.add(m) }
  void trackPose; void rod
  return { group, info: { s: S0, x: p.x, z: p.z, heading: p.h, halfWidth: HW, panelHalf: PANEL, footOffset: FOOT, nearestAboveRail: +nearest.toFixed(2), chapelPathStart: chapel ? W(...chapel) : null, lakePathStart: lake ? W(...lake) : null } }
}
