// Line furniture round the loop: speed boards (Lf 6 / Lf 7) for both directions, hectometre boards (km 0.0 at s = 0),
// stop boards (Ne 5) at the stations, the buffer stop of the depot road, the EOW push-button posts of the points,
// a Ks signal at the north portal (showing Ks 1), the two level crossings with half barriers and light signals,
// the cable trough.
import * as THREE from 'three'
import { MAIN_LENGTH, PLACES, SPEED_LIMITS, SPUR_LENGTH, JUNCTION_S, TUNNELS, BRIDGES, GALLERIES, CROSSINGS, STATIONS } from '../../sim/track.js'
import { pose, sList, stations } from './trackwork.js'
import { mainSupports } from './catenary.js'
import { FOOT_CROSSING_S } from './footcrossing.js'
import { merge, box, cyl, rod, mesh, place, poseMatrix, sweep, canvasTexture, stripFloors } from './util.js'

const C_POST = 0xa9aeb0, C_RUST = 0x5b3d2c, C_BACK = 0x8d9294
const _m = new THREE.Matrix4()
const wrapS = (s) => ((s % MAIN_LENGTH) + MAIN_LENGTH) % MAIN_LENGTH
const loopGap = (a, b) => { const d = Math.abs(a - b) % MAIN_LENGTH; return Math.min(d, MAIN_LENGTH - d) }
const inRange = (list, s, pad = 0) => list.some(t => s > t.s0 - pad && s < t.s1 + pad)

export function buildLineside(ctx) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'lineside'
  const info = { crossings: {} }
  // everything static goes into a few meshes per 1.6 km square, so that distant furniture costs nothing
  const bins = new Map()
  const put = (kind, parts) => {
    for (const g of [parts].flat(Infinity)) {
      g.computeBoundingSphere(); const c = g.boundingSphere.center, k = Math.floor(c.x / 1600) + ',' + Math.floor(c.z / 1600)
      if (!bins.has(k)) bins.set(k, { steel: [], paintP: [], faces: [], conc: [], rubber: [] })
      bins.get(k)[kind].push(g)
    }
  }
  /** Put local parts (X = along the track towards increasing s, Z = to the right) at a place on the line. */
  const at = (edge, s, kind, parts, y = 0) => { const p = pose(edge, s); poseMatrix(p.x, y, p.z, p.h, _m); for (const g of [parts].flat(Infinity)) g.applyMatrix4(_m); put(kind, parts); return p }
  const world = (edge, s, x, z) => { const p = pose(edge, s), c = Math.cos(p.h), sn = Math.sin(p.h); return [p.x + c * x - sn * z, p.z + sn * x + c * z] }
  const collide = (edge, s, x, z, r, y1 = 2.5, y0 = -0.6) => { const [wx, wz] = world(edge, s, x, z); ctx.colliders.push({ min: [wx - r, y0, wz - r], max: [wx + r, y1, wz + r] }) }
  const masts = mainSupports().filter(q => q.kind === 'mast')
  /** Move s on a little if a catenary mast stands there on that side. */
  const clearOfMast = (s, side) => { for (let i = 0; i < 4; i++) { if (!masts.some(q => q.side === side && loopGap(q.s, s) < 2.5)) break; s += 4 } return s }
  const truss = BRIDGES.find(b => b.kind === 'truss')

  // ---- boards on posts -------------------------------------------------------------------------------------------
  // dir = +1: for trains running towards increasing s (board on their right = +Z, facing -X); -1 the other way.
  function board(edge, s, dir, name, w, h, yc, { tri = false, off = 3.05, ground = -0.6 } = {}) {
    if (edge === 'main') {
      s = clearOfMast(wrapS(s), dir)
      const st = STATIONS.find(t => s > t.s0 - 2 && s < t.s1 + 2 && t.side === dir)
      if (st) { off = 3.45; yc += 0.45; ground = 0.55 }           // on a platform: behind the safety line
    }
    const z = dir * off, ry = -dir * Math.PI / 2
    const f = tri ? signs.triDown(name, w) : signs.face(name, w, h)
    at(edge, s, 'faces', place(f, [-dir * 0.012, yc, z], [0, ry, 0]))
    const hh = tri ? w * 0.875 : h
    const back = tri ? box(0.01, hh * 0.5, w * 0.5, [dir * 0.0, yc + hh * 0.2, z], C_BACK) : box(0.016, h + 0.02, w + 0.02, [0, yc, z], C_BACK)
    at(edge, s, 'steel', [back, cyl(0.03, yc + hh / 2 - ground, [dir * 0.035, (yc + hh / 2 + ground) / 2, z], C_POST, 8), box(0.3, 0.12, 0.3, [dir * 0.035, ground + 0.02, z], 0xb5b0a6)])
    collide(edge, s, 0, z, 0.12, yc + hh / 2, ground)
  }
  // speed boards: Lf 7 at every change (both directions), Lf 6 ahead of every reduction
  const LF7 = [0.50, 0.70, 1.95], warnDist = (from, to) => from - to >= 60 ? 600 : from - to >= 30 ? 400 : 150
  const n10 = (v) => Math.floor(v / 10)
  {
    const L = SPEED_LIMITS.main, n = L.length
    for (let i = 0; i < n; i++) {                                     // the change at the end of range i (the last one wraps to the first)
      const s = L[i][1], before = L[i][2], after = L[(i + 1) % n][2]
      if (before === after) continue
      board('main', s, 1, 'lf7_' + n10(after), ...LF7)                 // towards increasing s: the limit that begins here
      board('main', s, -1, 'lf7_' + n10(before), ...LF7)               // the other way
      if (after < before) board('main', s - warnDist(before, after), 1, 'lf6_' + n10(after), 0.9, 0, 1.9, { tri: true })
      if (before < after) board('main', s + warnDist(after, before), -1, 'lf6_' + n10(before), 0.9, 0, 1.9, { tri: true })
    }
    const S = SPEED_LIMITS.spur
    for (let i = 0; i < S.length - 1; i++) {
      const s = S[i][1], west = S[i][2], east = S[i + 1][2]
      board('spur', s, 1, 'lf7_' + n10(east), ...LF7); board('spur', s, -1, 'lf7_' + n10(west), ...LF7)
      if (east < west) board('spur', s - warnDist(west, east), 1, 'lf6_' + n10(east), 0.9, 0, 1.9, { tri: true })
      if (west < east) board('spur', Math.min(s + warnDist(east, west), 330), -1, 'lf6_' + n10(west), 0.9, 0, 1.9, { tri: true })
    }
  }
  // hectometre boards every 200 m (km 0.0 at main s = 0), on the right of increasing s, readable from both directions
  for (let i = 1; i <= 75; i++) {
    let s = i * 200
    if (inRange(TUNNELS, s, 4) || inRange(BRIDGES, s, 4) || CROSSINGS.some(c => Math.abs(c.s - s) < 12) || (s > JUNCTION_S - 60 && s < JUNCTION_S + 20)) continue
    const st = STATIONS.find(t => s > t.s0 - 12 && s < t.s1 + 12), z = st && st.side > 0 ? -3.0 : 3.0
    s = clearOfMast(s, Math.sign(z))
    const a = place(signs.face('hm' + i, 0.26, 0.39), [0.011, 0.95, z], [0, Math.PI / 2, 0]), b = place(signs.face('hm' + i, 0.26, 0.39), [-0.011, 0.95, z], [0, -Math.PI / 2, 0])
    at('main', s, 'faces', [a, b])
    at('main', s, 'steel', [box(0.02, 0.41, 0.28, [0, 0.95, z], C_BACK), cyl(0.025, 1.4, [0, 0.1, z], C_POST, 6)])
  }
  // whistle boards (Bue 4) 350 m either side of the foot crossing at Hirschsee
  if (FOOT_CROSSING_S !== null) { board('main', FOOT_CROSSING_S - 350, 1, 'bue4', 0.50, 0.70, 1.9); board('main', FOOT_CROSSING_S + 350, -1, 'bue4', 0.50, 0.70, 1.9) }
  // Ne 5: where the front of the train stops, 5 m inside each end of every platform, one for each direction
  for (const st of STATIONS) { board('main', st.s1 - 5, 1, 'ne5', 0.50, 0.70, 2.0); board('main', st.s0 + 5, -1, 'ne5', 0.50, 0.70, 2.0) }

  // ---- buffer stops (rail-built, timber beam, Sh 2 board) ---------------------------------------------------------
  function bufferStop(edge, s, dir) { // dir = +1: the track ends towards increasing s
    const P = [], F = []
    const X = (x) => dir * x
    for (const z of [-0.7535, 0.7535]) {
      P.push(rod([X(0.26), -0.17, z], [X(0.26), 1.22, z], 0.045, C_RUST, 6), rod([X(2.25), -0.15, z], [X(0.32), 1.12, z], 0.045, C_RUST, 6), rod([X(1.3), -0.15, z], [X(0.3), 0.55, z], 0.035, C_RUST, 6))
      P.push(box(0.16, 0.012, 0.22, [X(0.26), -0.166, z], C_RUST), box(0.16, 0.012, 0.22, [X(2.25), -0.166, z], C_RUST))
    }
    P.push(rod([X(0.3), 0.55, -0.7535], [X(0.3), 0.55, 0.7535], 0.03, C_RUST, 6), rod([X(1.3), 0.15, -0.7535], [X(1.3), 0.15, 0.7535], 0.03, C_RUST, 6))
    at(edge, s, 'steel', P)
    at(edge, s, 'paintP', [box(0.22, 0.30, 2.75, [X(0.11), 1.06, 0], 0x4b3a2b), box(0.03, 0.34, 0.5, [X(-0.012), 1.06, -0.88], 0x1d1d1d), box(0.03, 0.34, 0.5, [X(-0.012), 1.06, 0.88], 0x1d1d1d)])
    // Sh 2 board above the beam, facing the train; striped face on the beam
    F.push(place(signs.face('sh2', 1.0, 0.5), [X(0.21), 1.62, 0], [0, -dir * Math.PI / 2, 0]), place(signs.face('stripes', 1.2, 0.15), [X(-0.002), 1.06, 0], [0, -dir * Math.PI / 2, 0]))
    at(edge, s, 'faces', F)
    at(edge, s, 'steel', [box(0.02, 0.52, 1.02, [X(0.225), 1.62, 0], C_BACK), cyl(0.025, 0.5, [X(0.25), 1.4, -0.3], C_POST, 6), cyl(0.025, 0.5, [X(0.25), 1.4, 0.3], C_POST, 6)])
    const [ax, az] = world(edge, s, X(0.0), -1.4), [bx, bz] = world(edge, s, X(2.3), 1.4)
    ctx.colliders.push({ min: [Math.min(ax, bx) - 0.1, -0.6, Math.min(az, bz) - 0.1], max: [Math.max(ax, bx) + 0.1, 1.9, Math.max(az, bz) + 0.1] })
  }
  bufferStop('spur', 0, -1)

  // ---- EOW posts: push button and position lamps (electrically locally operated points) --------------------------
  const lampMain = M.lampOn(0xf2f6ff, 0), lampSpur = M.lampOn(0xffd27a, 0), lampBusy = M.lampOn(0xff5a2a, 0)
  const control = { id: 'points', kind: 'toggle', label: 'Points: depot road / main line' }
  const buttons = []
  function eowPost(place_, base) {
    const z = place_.side * 2.75, face = -place_.side // the front of the box looks at the track
    const p = pose(place_.edge, place_.s)
    const g = new THREE.Group(); g.name = 'eow-post'
    g.position.set(p.x - Math.sin(p.h) * z, base, p.z + Math.cos(p.h) * z); g.rotation.y = -p.h + (face > 0 ? 0 : Math.PI)
    // local: +Z = front (towards the track)
    const post = mesh(merge([cyl(0.04, 1.0, [0, 0.5, 0], C_POST, 10), box(0.24, 0.02, 0.24, [0, 0.01, 0], C_POST), box(0.30, 0.02, 0.20, [0, 1.42, -0.01], 0x44484a)]), M.steel)
    const boxM = mesh(merge([box(0.26, 0.42, 0.14, [0, 1.20, 0], 0xd9a800), box(0.21, 0.14, 0.012, [0, 1.33, 0.071], 0x16181a)]), M.paint, { name: 'points-box' })
    const btn = mesh(merge([place(cyl(0.045, 0.03, [0, 0, 0], 0x1b1b1b, 16), [0, 1.14, 0.085], [Math.PI / 2, 0, 0]), place(cyl(0.055, 0.012, [0, 0, 0], 0x8b8f91, 16), [0, 1.14, 0.074], [Math.PI / 2, 0, 0])]), M.paint, { name: 'points-button' })
    const lamp = (x, mat) => mesh(place(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), [x, 1.33, 0.08], [Math.PI / 2, 0, 0]), mat, { cast: false })
    const l1 = lamp(-0.06, lampMain), l2 = lamp(0.06, lampSpur), l3 = lamp(0, lampBusy)
    const label = mesh(place(signs.face('eow', 0.20, 0.14), [0, 1.03, 0.072]), signs.material, { cast: false })
    boxM.userData.control = control; btn.userData.control = control
    g.add(post, boxM, btn, l1, l2, l3, label)
    g.updateMatrixWorld(true)
    group.add(g)
    buttons.push(btn)
    ctx.colliders.push({ min: [g.position.x - 0.15, base, g.position.z - 0.15], max: [g.position.x + 0.15, base + 1.5, g.position.z + 0.15] })
    if (base < -0.3) { put('conc', box(0.7, 0.2, 0.7, [g.position.x, base + 0.08, g.position.z], 0xb5b0a6)) }
  }
  eowPost(PLACES.pointsPostDepot, 0)
  eowPost(PLACES.pointsPostMain, -0.6)
  let moveT = 0, lastPts = null
  ctx.updaters.push((state, dt) => {
    if (lastPts !== null && state.points !== lastPts) moveT = 2.2
    lastPts = state.points
    moveT = Math.max(0, moveT - dt)
    const moving = moveT > 0, blink = moving && ((state.t ?? moveT) * 4 % 1) < 0.5
    lampMain.emissiveIntensity = !moving && state.points === 'main' ? 3 : 0
    lampSpur.emissiveIntensity = !moving && state.points === 'spur' ? 3 : 0
    lampBusy.emissiveIntensity = blink ? 3 : 0
    for (let i = 0; i < buttons.length; i++) buttons[i].position.z = moving && moveT > 1.9 ? -0.012 : 0, buttons[i].updateMatrix()
  })

  // ---- Ks main signal at the north portal, for trains about to enter the turning tunnel: Ks 1 (proceed) ---------------
  {
    const s = 15, z = -2.9, P = []
    P.push(cyl(0.075, 5.6, [0, 2.2, z], C_POST, 10), box(0.5, 0.25, 0.5, [0, -0.5, z], 0xb5b0a6))
    P.push(box(0.10, 1.10, 0.74, [0.02, 4.55, z], 0x111213), box(0.14, 0.04, 0.80, [0.06, 5.12, z], 0x111213))                 // screen and its hood edge
    for (const [dy, dz] of [[0.28, 0], [-0.12, -0.16], [-0.12, 0.16]]) P.push(place(cyl(0.085, 0.16, [0, 0, 0], 0x0c0c0c, 14, null, 0.085), [0.12, 4.55 + dy, z + dz], [0, 0, Math.PI / 2]))
    // maintenance platform and ladder
    P.push(box(0.5, 0.03, 0.9, [-0.32, 3.9, z], C_POST), rod([-0.55, -0.5, z - 0.2], [-0.55, 3.9, z - 0.2], 0.015, C_POST, 5), rod([-0.55, -0.5, z + 0.2], [-0.55, 3.9, z + 0.2], 0.015, C_POST, 5))
    for (let y = -0.2; y < 3.9; y += 0.3) P.push(rod([-0.55, y, z - 0.2], [-0.55, y, z + 0.2], 0.01, C_POST, 4))
    for (const dz of [-0.45, 0.45]) P.push(rod([-0.55, 3.9, z + dz], [-0.55, 4.9, z + dz], 0.015, C_POST, 5))
    P.push(rod([-0.55, 4.9, z - 0.45], [-0.55, 4.9, z + 0.45], 0.015, C_POST, 5))
    at('main', s, 'steel', P)
    at('main', s, 'faces', [place(signs.face('mast', 0.2, 0.6), [0.085, 3.1, z], [0, Math.PI / 2, 0]), place(signs.face('signum', 0.3, 0.2), [0.085, 3.65, z], [0, Math.PI / 2, 0])])
    const [wx, wz] = world('main', s, 0.21, z)
    const green = mesh(place(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16), [wx, 4.43, wz - 0.16], [0, 0, Math.PI / 2]), M.lampOn(0x18ff70, 2.4), { cast: false, name: 'ks1' })
    group.add(green)
    const dim = mesh(merge([place(cyl(0.07, 0.02, [0, 0, 0], 0x1c0606, 16), [wx, 4.83, wz], [0, 0, Math.PI / 2]), place(cyl(0.07, 0.02, [0, 0, 0], 0x1a1606, 16), [wx, 4.43, wz + 0.16], [0, 0, Math.PI / 2])]), M.paint, { cast: false })
    group.add(dim)
    collide('main', s, 0, z, 0.2, 6)
  }

  // ---- level crossings: rubber panel deck, flat approaches, half barriers, light signals (yellow, then red) --------
  const litY = new THREE.MeshBasicMaterial({ color: 0xffc21a }), litR = new THREE.MeshBasicMaterial({ color: 0xff1a0a })
  const xings = []
  for (const X of CROSSINGS) {
    const s = X.s, hw = 3.0, village = X.id !== 'saegewerk', p = pose('main', s)
    const st = { id: X.id, s, x: p.x, z: p.z, h: p.h, halfWidth: hw, approach: 8, surfaceY: 0, lights: 0, closed: 0 }
    info.crossings[X.id] = st
    // deck: rubber panels in the four-foot and outside the rails
    at('main', s, 'rubber', [box(2 * hw, 0.16, 1.30, [0, -0.082, 0], 0x2a2a29), box(2 * hw, 0.16, 0.86, [0, -0.082, -1.225], 0x2a2a29), box(2 * hw, 0.16, 0.86, [0, -0.082, 1.225], 0x2a2a29)])
    for (let k = -3; k <= 3; k++) at('main', s, 'rubber', box(0.012, 0.004, 3.3, [k * 0.9, 0.0, 0], 0x151515))
    const lamps = { y: [], r: [] }, booms = []
    for (const sg of [-1, 1]) {
      // approach: level with the rails for 8 m, on a gravel shoulder
      const z0 = sg * 1.655, z1 = sg * 9.655, zc = (z0 + z1) / 2
      at('main', s, village ? 'rubber' : 'conc', box(2 * hw, 0.12, 8, [0, -0.07, zc], village ? 0x34343a : 0x93897a))
      at('main', s, 'conc', [box(2 * hw + 1.2, 0.5, 8, [0, -0.38, zc], 0x8a7f6c), box(2 * hw + 1.2, 0.02, 0.01, [0, -0.6, zc], 0x8a7f6c)])
      if (village) at('main', s, 'paintP', box(2 * hw - 0.3, 0.006, 0.3, [0, -0.008, sg * 5.2], 0xe8e8e2))        // stop line
      { const rl = 4.5, len = Math.hypot(rl, 0.6); at('main', s, village ? 'rubber' : 'conc', place(box(2 * hw, 0.12, len, [0, -0.06, 0], village ? 0x34343a : 0x93897a), [0, -0.31, z1 + sg * rl / 2], [sg * Math.atan2(0.6, rl), 0, 0])) }   // run-off, should the ground beyond be lower
      { const [ax, az] = world('main', s, 0, z0), [bx, bz] = world('main', s, 0, z1); stripFloors(ctx.floors, ax, az, bx, bz, 2 * hw, -0.01) }
      // on the right of the road for whoever comes towards the track: post with St Andrew's cross and the light signal
      const cx = sg * (hw + 0.75), cz = sg * 5.6, f = sg > 0 ? 0 : Math.PI     // the faces look away from the track
      at('main', s, 'steel', [cyl(0.045, 3.5, [cx, 1.15, cz], 0xd9dcdc, 8), box(0.4, 0.2, 0.4, [cx, -0.52, cz], 0xb5b0a6), box(0.36, 0.78, 0.05, [cx, 1.55, cz + sg * 0.06], 0x111213),
        box(0.40, 0.03, 0.16, [cx, 1.96, cz + sg * 0.13], 0x111213), box(0.3, 0.5, 0.25, [cx - sg * 0.0, -0.1, cz - sg * 0.3], 0x8d9294)])
      for (const [dy, key] of [[0.18, 'r'], [-0.18, 'y']]) {
        at('main', s, 'paintP', place(cyl(0.105, 0.02, [0, 0, 0], key === 'r' ? 0x2a0808 : 0x2a2206, 18), [cx, 1.55 + dy, cz + sg * 0.09], [Math.PI / 2, 0, 0]))
        const g = place(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 18), [cx, 1.55 + dy, cz + sg * 0.106], [Math.PI / 2, 0, 0]); g.applyMatrix4(poseMatrix(p.x, 0, p.z, p.h, _m)); lamps[key].push(g)
      }
      for (const a of [1, -1]) at('main', s, 'faces', place(place(signs.face('andreas', 1.2, 0.15), [0, 0, 0], [0, 0, a * 1.08]), [cx, 2.62, cz + sg * 0.052], [0, f, 0]))
      at('main', s, 'faces', place(signs.face('blitz', 0.15, 0.15), [cx, 2.62, cz + sg * 0.056], [0, f, 0]))
      at('main', s, 'steel', [place(box(1.22, 0.17, 0.006, [0, 0, 0], C_BACK), [cx, 2.62, cz + sg * 0.046], [0, 0, 1.08]), place(box(1.22, 0.17, 0.006, [0, 0, 0], C_BACK), [cx, 2.62, cz + sg * 0.046], [0, 0, -1.08])])
      collide('main', s, cx, cz, 0.15, 3)
      // half barrier: drive cabinet, pivot, boom over the right-hand lane, counterweight
      const bx = sg * (hw + 0.75), bz = sg * 4.3
      at('main', s, 'steel', [box(0.42, 1.05, 0.42, [bx, -0.07, bz], 0x9aa0a2), box(0.5, 0.06, 0.5, [bx, 0.47, bz], 0x7d8588), box(0.6, 0.2, 0.6, [bx, -0.52, bz], 0xb5b0a6)])
      collide('main', s, bx, bz, 0.3, 1.2)
      const parts = []
      const len = hw + 0.55                                  // the tip stops short of the road centre
      for (let i = 0; i < 8; i++) { const a = len * i / 8, b = len * (i + 1) / 8; parts.push(box(b - a, 0.1, 0.07, [-sg * ((a + b) / 2), 0, 0], i % 2 ? 0xe9e9e4 : 0xc01818)) }
      parts.push(box(0.7, 0.16, 0.12, [sg * 0.4, 0, 0], 0x3a3d40), box(0.3, 0.3, 0.16, [sg * 0.78, -0.02, 0], 0x2c2f31), place(cyl(0.07, 0.3, [0, 0, 0], 0x3a3d40, 10), [0, 0, 0], [Math.PI / 2, 0, 0]))
      for (const d of [len * 0.5, len - 0.25]) parts.push(place(cyl(0.05, 0.03, [0, 0, 0], 0xc01818, 10), [-sg * d, 0.0, sg * 0.05], [Math.PI / 2, 0, 0]))   // red lamps on the boom
      const boom = mesh(merge(parts), M.paint, { name: 'barrier-boom' })
      const pivot = new THREE.Group(); pivot.name = 'barrier'
      const [wx, wz] = world('main', s, bx, bz + sg * 0.3)
      pivot.position.set(wx, 0.72, wz); pivot.rotation.y = -p.h; pivot.updateMatrixWorld(true)
      boom.matrixAutoUpdate = true; boom.rotation.z = -sg * 1.48; pivot.add(boom); group.add(pivot)
      ctx.cull(pivot, p.x, p.z, 12, 900)
      booms.push({ boom, sg })
    }
    const my = mesh(merge(lamps.y), litY, { cast: false, receive: false, name: 'bue-yellow' }), mr = mesh(merge(lamps.r), litR, { cast: false, receive: false, name: 'bue-red' })
    my.visible = mr.visible = false; group.add(my, mr)
    xings.push({ st, my, mr, booms, t: 0, pos: 0, angle: -1 })
  }
  ctx.updaters.push((state, dt) => {
    const pos = state?.pos, onMain = pos && pos.edge === 'main'
    for (let i = 0; i < xings.length; i++) {
      const X = xings[i], near = onMain && loopGap(pos.s, X.st.s) < 350
      X.t = near ? X.t + dt : 0
      const lower = near && X.t > 4
      X.pos = Math.max(0, Math.min(1, X.pos + (lower ? dt / 5 : -dt / 5)))
      const yellow = near && X.t < 2.5, red = (near && !yellow) || X.pos > 0.02
      if (X.my.visible !== yellow) X.my.visible = yellow
      if (X.mr.visible !== red) X.mr.visible = red
      X.st.lights = yellow ? 1 : red ? 2 : 0; X.st.closed = X.pos
      if (X.pos !== X.angle) { X.angle = X.pos; const e = X.pos * X.pos * (3 - 2 * X.pos); for (let j = 0; j < 2; j++) X.booms[j].boom.rotation.z = -X.booms[j].sg * 1.48 * (1 - e) }
    }
  })

  // ---- concrete cable trough with lids on the right of the main line (not on the truss, in the tunnels, past platforms) --
  {
    const tex = canvasTexture(128, 64, (g, w, h) => {
      g.fillStyle = '#b9b5ab'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 500; i++) { const v = 150 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2) }
      g.fillStyle = '#3a3835'; g.fillRect(0, 0, w, 3); g.fillStyle = '#55524d'; g.fillRect(30, 26, 14, 10); g.fillRect(84, 26, 14, 10)
    }, { repeat: true })
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })
    const prof = [[[0.2, -0.66, 1], [0.2, -0.47, 0.9]], [[0.2, -0.47, 1], [-0.2, -0.47, 0]], [[-0.2, -0.47, 0.1], [-0.2, -0.66, 0]]]
    const cuts = [[0, JUNCTION_S + 90], ...CROSSINGS.map(c => [c.s - 3.8, c.s + 3.8]), ...TUNNELS.map(t => [t.s0 - 1, t.s1 + 1]), [truss.s0 - 2, truss.s1 + 2], ...STATIONS.filter(t => t.side > 0).map(t => [t.s0 - 14, t.s1 + 14])].sort((a, b) => a[0] - b[0])
    let a = 0
    for (const [c0, c1] of [...cuts, [MAIN_LENGTH, MAIN_LENGTH]]) {
      for (let s0 = a; s0 < c0 - 1; s0 += 400) {
        const st = stations('main', sList('main', s0, Math.min(c0, s0 + 400), 20, 3), 2.55)
        for (const q of st) q.v = q.s / 0.5
        const m = mesh(sweep(prof, st, {}), mat, { cast: false, name: 'cable-trough' })
        m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; ctx.cull(m, bs.center.x, bs.center.z, bs.radius, 500); group.add(m)
      }
      a = Math.max(a, c1)
    }
  }
  // ---- Ra 12 fouling point marker (Grenzzeichen) between the two roads west of the points ---------------------------
  {
    const p = pose('spur', SPUR_LENGTH - 47.5), mx = p.x, mz = p.z / 2
    put('paintP', [box(0.5, 0.10, 0.12, [mx, -0.50, mz], 0xf0f0ea, [0, 0.08, 0]), box(0.12, 0.102, 0.122, [mx - 0.19, -0.50, mz + 0.015], 0xc01818, [0, 0.08, 0]), box(0.12, 0.102, 0.122, [mx + 0.19, -0.50, mz - 0.015], 0xc01818, [0, 0.08, 0])])
  }


  const mats = { steel: M.steel, paintP: M.paint, conc: M.slab, rubber: M.rubber, faces: signs.material }
  for (const b of bins.values()) for (const k in mats) {
    if (!b[k].length) continue
    const m = mesh(merge(b[k]), mats[k], { name: 'lineside-' + k, cast: k !== 'faces' })
    m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere
    ctx.cull(m, bs.center.x, bs.center.z, bs.radius, k === 'faces' || k === 'steel' ? 1500 : 900); group.add(m)
  }
  return { group, info }
}
