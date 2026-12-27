// The turnout at the junction: a simple left-hand turnout (seen from the toe, heading west), R = 300 m.
// Stock rails, two flexible switch blades that move with state.points, closure rails, wing rails, a fixed common
// crossing (frog), check rails, long concrete bearers, slide chairs, point machine with drive and stretcher rods,
// and the points lantern (Wn 1 / Wn 2).
//
// Geometry (all from the layout): the diverging centre line is the spur, tangent to the main line at J (x = 0).
// d = distance west of J along the spur. Blade tips at d = 0.3, heel at d = 12; theoretical crossing point where the
// gauge lines of the main south rail and the spur north rail meet (d ~ 29.3); nose from there to d = 30.78.
import * as THREE from 'three'
import { SPUR_LENGTH, JUNCTION_S, GAUGE } from '../../sim/track.js'
import { pose, RAIL_L, railFree, fastening, SLEEPER_TOP, BALLAST_TOP, BALLAST_UV } from './trackwork.js'
import { sweep, merge, box, cyl, rod, mesh, quadFacing, gridSurface, place } from './util.js'

const G2 = GAUGE / 2, HEEL = 12, TIP = 0.3, THROW = 0.16, FLANGE = 0.044
const stSpur = (d, l) => { const p = pose('spur', SPUR_LENGTH - d), rx = -Math.sin(p.h), rz = Math.cos(p.h); return { x: p.x + rx * l, y: 0, z: p.z + rz * l, rx, rz, v: -d / 2.4, h: p.h } }
const stMain = (x, z) => ({ x, y: 0, z, rx: 0, rz: 1, v: x / 2.4, h: 0 })
function solve(f, a, b) { for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m } return (a + b) / 2 }
/** d on the spur whose point at offset l has the world x given. */
const dAtX = (x, l = 0) => x >= 0 ? 0 : solve(d => -stSpur(d, l).x + x, 0, 80)

// Switch blade section: gauge face at x = 0, body towards +x, scaled in x by the station's w (planed tip).
const BW = 0.072
const BLADE = [
  [[0, -0.134, 0.7], [BW, -0.134, 0.7]],
  [[BW, -0.134, 0.7], [BW, -0.120, 0.7]],
  [[BW, -0.120, 0.75], [BW * 0.62, -0.104, 0.7], [BW * 0.62, -0.046, 0.62]],
  [[BW * 0.62, -0.046, 0.62], [BW, -0.036, 0.6], [BW, -0.006, 0.5]],
  [[BW, -0.006, 0.42], [BW * 0.8, -0.001, 0.2], [BW * 0.2, 0, 0.04], [0, -0.006, 0.1]],
  [[0, -0.006, 0.16], [0, -0.05, 0.4], [0, -0.134, 0.62]],
]
// Check rail: working face at x = 0, body towards +x, 20 mm proud of the running rail.
const CHECK = [
  [[0, -0.15, 0.7], [0.085, -0.15, 0.7]], [[0.085, -0.15, 0.7], [0.085, -0.135, 0.7]], [[0.085, -0.135, 0.8], [0.042, -0.118, 0.7], [0.042, 0.02, 0.6]],
  [[0.042, 0.02, 0.5], [0, 0.02, 0.5]], [[0, 0.02, 0.3], [0, -0.04, 0.34], [0, -0.15, 0.7]],
]

export function buildTurnout(ctx, signs) {
  const { M } = ctx
  const group = new THREE.Group(); group.name = 'turnout'
  // key points
  const dTP = solve(d => stSpur(d, -G2).z - G2, 10, 40)                                  // gauge lines cross
  const dT = solve(d => stSpur(d, -RAIL_L).z - (RAIL_L - 0.072 - FLANGE), 10, 40)        // throat: wing rails start
  const dNose = dTP + 0.14, dNoseEnd = solve(d => stSpur(d, -G2).z - (G2 + 0.144), 10, 40)
  const dWing = dTP + 1.9

  // ---- fixed rails: closure rails running on into the wing rails ----
  const rails = []
  { // curved closure rail (spur north rail) -> wing along the main leg
    const st = []
    for (let d = HEEL; d < dT; d += 1) st.push(stSpur(d, -RAIL_L))
    const t = stSpur(dT, -RAIL_L); st.push(t)
    const xw = stSpur(dWing, 0).x
    st.push({ ...stMain(xw, t.z), v: t.v - (t.x - xw) / 2.4 }, { ...stMain(xw - 0.7, t.z - 0.085), v: t.v - (t.x - xw + 0.7) / 2.4 })
    rails.push(railFree(st.reverse(), false))
  }
  { // straight closure rail (main south rail) -> wing along the spur leg
    const st = [stMain(-HEEL, RAIL_L)]
    const lw = -G2 + FLANGE + 0.036
    st.push(stMain(stSpur(dT, lw).x, RAIL_L))
    for (let d = dT + 0.6; d < dWing; d += 0.6) st.push(stSpur(d, lw))
    st.push(stSpur(dWing, lw), stSpur(dWing + 0.7, lw + 0.085))
    for (const q of st) q.v = q.x / 2.4
    rails.push(railFree(st.reverse(), true))
  }
  // ---- frog nose: a solid block between the two gauge lines ----
  {
    const top = 0.1, side = 0.72, uvT = [top, 0, top, 1], uvS = [side, 0, side, 1], yb = -0.172, parts = []
    const ds = [dNose, dNose + 0.35, dNose + 0.8, dNoseEnd]
    const S = ds.map(d => stSpur(d, -G2)), N = S.map(p => ({ x: p.x, z: G2 }))
    for (let i = 0; i < ds.length - 1; i++) {
      parts.push(quadFacing([N[i].x, 0, N[i].z], [S[i].x, 0, S[i].z], [S[i + 1].x, 0, S[i + 1].z], [N[i + 1].x, 0, N[i + 1].z], [0, 1, 0], 0xffffff, uvT))
      parts.push(quadFacing([N[i].x, 0, N[i].z], [N[i + 1].x, 0, N[i + 1].z], [N[i + 1].x, yb, N[i + 1].z], [N[i].x, yb, N[i].z], [0, 0, -1], 0xffffff, [0.2, 0, 0.6, 1]))
      parts.push(quadFacing([S[i].x, 0, S[i].z], [S[i + 1].x, 0, S[i + 1].z], [S[i + 1].x, yb, S[i + 1].z], [S[i].x, yb, S[i].z], [0, 0, 1], 0xffffff, [0.2, 0, 0.6, 1]))
    }
    parts.push(quadFacing([N[0].x, 0, N[0].z], [S[0].x, 0, S[0].z], [S[0].x, yb, S[0].z], [N[0].x, yb, N[0].z], [1, 0, 0], 0xffffff, uvS))
    // base plate of the crossing
    const c = stSpur(dTP + 0.6, -G2)
    parts.push(box(3.6, 0.02, 0.62, [c.x, -0.176, G2 + 0.03], 0x3a2a20, [0, 0.05, 0]))
    rails.push(parts)
  }
  // ---- check rails opposite the crossing ----
  {
    const a = dTP - 2.6, b = dTP + 3.0
    const fl = (d) => (d < a + 0.6 ? (a + 0.6 - d) / 0.6 : d > b - 0.6 ? (d - (b - 0.6)) / 0.6 : 0) * 0.06
    const stN = [], stS = []
    for (const d of [a, a + 0.6, a + 2, a + 3.6, b - 0.6, b]) {
      stN.push({ ...stMain(-d, -G2 + 0.041), dx: fl(d) })
      stS.push({ ...stSpur(d, G2 - 0.041), dx: -fl(d) })
    }
    rails.push(sweep(CHECK, stN.reverse(), { caps: true }), sweep(CHECK, stS.reverse(), { mirror: true, caps: true }))
  }
  group.add(mesh(merge(rails), M.rail, { name: 'turnout-rails' }))

  // ---- switch blades (two position sets, blended in update) ----
  const bend = (d) => { const t = Math.max(0, 1 - d / HEEL); return (3 * t * t - t * t * t) / 2 }
  function blade(straight) {
    const mk = (open) => {
      const st = []
      for (const d of [12, 11, 10, 9, 8, 7, 6, 5, 4, 3.5, 3, 2.5, 2, 1.5, 1.2, 0.9, 0.6, TIP]) {
        const q = straight ? stMain(-d, G2) : stSpur(d, -G2)
        const sep = straight ? stSpur(dAtX(-d, G2), G2).z - G2 : stSpur(d, -G2).z + G2
        q.w = Math.min(1, Math.max(0.05, sep / BW))
        q.dx = open ? (straight ? -1 : 1) * THROW * bend(d) : 0
        q.y = d < 1.2 ? -0.012 * (1.2 - d) / 0.9 : 0                                   // the tip is planed down a little
        st.push(q)
      }
      return sweep(BLADE, st, { mirror: !straight, caps: true })
    }
    // straight blade: closed for 'main'; curved blade: closed for 'spur'
    const gMain = mk(!straight), gSpur = mk(straight)
    const m = mesh(gMain, M.rail, { name: straight ? 'blade-straight' : 'blade-curved' })
    m.frustumCulled = false
    return { m, a: gMain.attributes.position.array.slice(), b: gSpur.attributes.position.array.slice() }
  }
  const blades = [blade(true), blade(false)]
  for (const b of blades) group.add(b.m)

  // ---- bearers, fastenings, slide chairs ----
  const CONC = 0xffffff, bearers = [], small = [], xs = []
  for (let x = 2.4; x > -42.01; x -= 0.6) xs.push(Math.round(x * 10) / 10)
  const zCentre = (x) => x >= 0 ? 0 : stSpur(dAtX(x), 0).z
  for (const x of xs) {
    const zs = zCentre(x) + 1.30, machine = (x === 0 || x === -0.6), lantern = x === 1.2
    const zn = machine ? -2.45 : lantern ? -2.98 : -1.30
    const g = box(0.26, 0.22, zs - zn, [x, SLEEPER_TOP - 0.11, (zs + zn) / 2], CONC, null, 1.2)
    // concrete tint via vertex colour
    const col = g.attributes.color; for (let i = 0; i < col.count; i++) col.setXYZ(i, 1.62, 1.56, 1.45)
    bearers.push(g)
    // rails crossing this bearer: [z, heading, skipNorthSide, skipSouthSide]
    const d = dAtX(x), inBlade = x < -0.1 && d < HEEL + 0.4, R = []
    const nearCheck = d > dTP - 2.7 && d < dTP + 3.1
    R.push({ z: -RAIL_L, h: 0, skipS: inBlade || nearCheck })
    if (x >= 0) R.push({ z: RAIL_L, h: 0 })
    else {
      const ds = dAtX(x, RAIL_L), q = stSpur(ds, RAIL_L); R.push({ z: q.z, h: q.h, skipN: inBlade || nearCheck })
      if (!inBlade) {
        if (d < dT || d > dNoseEnd + 0.2) { R.push({ z: RAIL_L, h: 0 }); const dn = dAtX(x, -RAIL_L), qn = stSpur(dn, -RAIL_L); R.push({ z: qn.z, h: qn.h }) }
      } else {
        // slide chairs under both blades
        small.push(box(0.17, 0.04, 0.50, [x, -0.154, -RAIL_L + 0.29], 0x2b2522), box(0.17, 0.04, 0.50, [x, -0.154, q.z - 0.29], 0x2b2522))
        small.push(box(0.15, 0.004, 0.2, [x, -0.132, -RAIL_L + 0.2], 0x8a8a88), box(0.15, 0.004, 0.2, [x, -0.132, q.z - 0.2], 0x8a8a88))
      }
    }
    for (const r of R) for (const sg of [1, -1]) {
      if ((sg > 0 && r.skipS) || (sg < 0 && r.skipN)) continue
      if (R.some(o => o !== r && (o.z - r.z) * sg > 0 && (o.z - r.z) * sg < 0.40)) continue
      for (const p of fastening(0, sg, true)) small.push(place(p, [x, 0, r.z], [0, -Math.PI / 2 - r.h, 0]))
    }
  }
  group.add(mesh(merge(bearers), M.concrete, { cast: false, name: 'turnout-bearers' }))
  const fast = mesh(merge(small), M.concrete, { cast: false, name: 'turnout-fastenings' })
  group.add(fast)

  // ---- point machine, drive rod, stretcher bars, detector rods ----
  const fixed = [], moving = []
  fixed.push(box(0.70, 0.24, 1.02, [-0.3, SLEEPER_TOP + 0.12, -1.86], 0x6e7275))                       // machine body
  fixed.push(box(0.74, 0.03, 1.06, [-0.3, SLEEPER_TOP + 0.255, -1.86], 0x565a5d))                      // lid
  fixed.push(box(0.16, 0.10, 0.16, [-0.3, SLEEPER_TOP + 0.08, -2.42], 0x2a2a2a))                       // cable entry
  fixed.push(rod([-0.3, -0.26, -2.5], [-0.3, -0.60, -2.75], 0.03, 0x1d1d1d, 6))                        // cable into the ground
  fixed.push(box(0.50, 0.16, 0.34, [-0.3, -0.25, -2.95], 0x8d8f8c))                                    // concrete cable trough end
  const zN = -G2 - 0.01, zS = G2 + 0.01
  moving.push(rod([-0.3, -0.208, -1.36], [-0.3, -0.208, zS], 0.019, 0x3b3532, 6))                      // drive rod
  moving.push(rod([-0.18, -0.208, -1.36], [-0.18, -0.208, zN + 0.02], 0.012, 0x3b3532, 5))             // detector rods
  moving.push(rod([-0.42, -0.208, -1.36], [-0.42, -0.208, zS - 0.02], 0.012, 0x3b3532, 5))
  for (const x of [-0.3, -1.5]) {                                                                     // lugs on the blades
    moving.push(box(0.10, 0.05, 0.03, [x, -0.16, zN + 0.03], 0x3b3532), box(0.10, 0.05, 0.03, [x, -0.16, zS - 0.03], 0x3b3532))
  }
  moving.push(box(0.05, 0.016, zS - zN - 0.04, [-1.5, -0.168, 0], 0x3b3532))                           // stretcher bar
  group.add(mesh(merge(fixed), M.steel, { name: 'point-machine' }))
  const rods = mesh(merge(moving), M.steel, { name: 'point-rods' })
  group.add(rods)
  ctx.colliders.push({ min: [-0.7, -0.6, -2.4], max: [0.1, 0.1, -1.3] })

  // ---- points lantern (Weichensignal): Wn 1 = white upright rectangle (straight), Wn 2 = arrow / disc (diverging) ----
  const lx = 1.2, lz = -2.78   // clear of the 2.5 m line beside the track (coaches pass here)
  group.add(mesh(merge([cyl(0.035, 0.80, [lx, SLEEPER_TOP + 0.40, lz], 0x2a2a2a, 8), box(0.2, 0.02, 0.2, [lx, SLEEPER_TOP + 0.01, lz], 0x2a2a2a)]), M.steel, { name: 'lantern-post' }))
  const lantern = new THREE.Group(); lantern.position.set(lx, SLEEPER_TOP + 0.80 + 0.21, lz)
  const lb = new THREE.Mesh(merge([box(0.30, 0.42, 0.30, [0, 0, 0], 0x101010), box(0.34, 0.03, 0.34, [0, 0.225, 0], 0x101010), cyl(0.05, 0.06, [0, 0.27, 0], 0x101010, 8)]), M.paint)
  const f = (name, ry) => place(signs.face(name, 0.26, 0.38), [Math.sin(ry) * 0.152, 0, Math.cos(ry) * 0.152], [0, ry, 0])
  const lf = new THREE.Mesh(merge([f('wn1', Math.PI / 2), f('wn1', -Math.PI / 2), f('wn2', 0), f('wn2disc', Math.PI)]), signs.material)
  lb.castShadow = true
  lantern.add(lb, lf)
  group.add(lantern)
  ctx.colliders.push({ min: [lx - 0.2, -0.6, lz - 0.2], max: [lx + 0.2, 1.3, lz + 0.2] })

  // ---- ballast under the whole turnout up to where the two beds have separated ----
  group.add(mesh(turnoutBallast(), M.ballast, { cast: false, name: 'turnout-ballast' }))

  // ---- update: blades, rods, lantern follow state.points ----
  let p = -1
  function apply(e) {
    for (const b of blades) {
      const arr = b.m.geometry.attributes.position.array
      for (let i = 0; i < arr.length; i++) arr[i] = b.a[i] + (b.b[i] - b.a[i]) * e
      b.m.geometry.attributes.position.needsUpdate = true
    }
    rods.position.z = -THROW * e + THROW / 2 - THROW / 2; rods.updateMatrix()
    lantern.rotation.y = e * Math.PI / 2
  }
  ctx.updaters.push((state, dt, camera) => {
    const target = state.points === 'spur' ? 1 : 0
    if (p < 0) { p = target; apply(p) }
    else if (p !== target) {
      p = target > p ? Math.min(target, p + dt / 2.2) : Math.max(target, p - dt / 2.2)
      apply(p * p * (3 - 2 * p))
    }
    if (camera) fast.visible = Math.abs(camera.position.x + 20) < 95 && Math.abs(camera.position.z) < 80 && camera.position.y < 70
  })
  return { group, dTP, dNoseEnd }
}

// Combined bed: main line and spur on one formation until they are 6.6 m apart (spur d = 66).
function turnoutBallast() {
  const SH = [1.12, 1.04, 0.92], FF = [0.95, 0.74, 0.55], MID = [1.05, 0.9, 0.75], TOE = [1.0, 0.93, 0.84]
  const T = BALLAST_TOP, rows = []
  const ds = []
  for (let d = 0; d <= 66 + 1e-6; d += 1.5) ds.push(Math.min(d, 66))
  for (const d of ds) {
    const c = stSpur(d, 0), zmid = c.z / 2, row = []
    const macro = 0.93 + 0.07 * Math.sin((JUNCTION_S + c.x) * 0.043 + 1.3) + 0.05 * Math.sin((JUNCTION_S + c.x) * 0.0171 + 0.4)
    const gap = (c.z - 1.66) - 1.66, yv = Math.max(-0.75, T - Math.max(0, gap / 2 - 0.05) / 1.5)
    const S = (l, y, col) => { let x = c.x + c.rx * l, z = c.z + c.rz * l; if (z < zmid) { x = c.x; z = zmid; y = yv } row.push({ x, y, z, c: col.map(v => v * macro) }) }
    const Mn = (l, y, col) => { row.push({ x: c.x, y: l > zmid ? yv : y, z: Math.min(l, zmid), c: col.map(v => v * macro) }) }
    S(2.52, -0.75, TOE); S(1.76, -0.245, SH); S(1.66, T, SH); S(1.0, T, MID); S(0.62, T - 0.004, FF); S(-0.62, T - 0.004, FF); S(-1.0, T, MID); S(-1.66, T, SH); S(-1.76, -0.245, SH); S(-2.52, -0.75, TOE)
    row.push({ x: c.x, y: yv, z: zmid, c: TOE.map(v => v * macro) })
    Mn(2.52, -0.75, TOE); Mn(1.76, -0.245, SH); Mn(1.66, T, SH); Mn(1.0, T, MID); Mn(0.62, T - 0.004, FF); Mn(-0.62, T - 0.004, FF); Mn(-1.0, T, MID); Mn(-1.66, T, SH); Mn(-1.76, -0.245, SH); Mn(-2.52, -0.75, TOE)
    rows.push(row)
  }
  return gridSurface(rows, BALLAST_UV)
}
