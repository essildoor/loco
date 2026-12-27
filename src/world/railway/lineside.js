// Line furniture: buffer stops, the EOW push-button posts of the points, speed boards (Lf 6 / Lf 7), hectometre
// boards, the stop board of the halt (Ne 5), the stop signal before the tunnel (Ks, showing Hp 0), and a small
// forest-road level crossing with St Andrew's crosses and whistle boards (Bue 4).
import * as THREE from 'three'
import { MAIN_LENGTH, PLACES, SPEED_LIMITS } from '../../sim/track.js'
import { pose, sList, stations } from './trackwork.js'
import { SPUR_LENGTH, JUNCTION_S } from '../../sim/track.js'
import { merge, box, cyl, rod, mesh, place, poseMatrix, quad, sweep, canvasTexture } from './util.js'

const C_POST = 0xa9aeb0, C_RUST = 0x5b3d2c, C_BACK = 0x8d9294
const _m = new THREE.Matrix4()

export function buildLineside(ctx, { lxS }) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'lineside'
  const steel = [], paintP = [], faces = [], conc = [], rubber = []
  /** Put local parts (X = along the track towards increasing s, Z = to the right) at a place on the line. */
  const at = (edge, s, list, parts, y = 0) => { const p = pose(edge, s); poseMatrix(p.x, y, p.z, p.h, _m); for (const g of [parts].flat(Infinity)) { g.applyMatrix4(_m); list.push(g) } return p }
  const world = (edge, s, x, z) => { const p = pose(edge, s), c = Math.cos(p.h), sn = Math.sin(p.h); return [p.x + c * x - sn * z, p.z + sn * x + c * z] }
  const collide = (edge, s, x, z, r, y1 = 2.5) => { const [wx, wz] = world(edge, s, x, z); ctx.colliders.push({ min: [wx - r, -0.6, wz - r], max: [wx + r, y1, wz + r] }) }

  // ---- boards on posts -------------------------------------------------------------------------------------------
  // dir = +1: for trains running towards increasing s (board on their right = +Z, facing -X); -1 the other way.
  function board(edge, s, dir, name, w, h, yc, { tri = false, off = 3.05, ground = -0.6 } = {}) {
    const z = dir * off, ry = -dir * Math.PI / 2
    const f = tri ? signs.triDown(name, w) : signs.face(name, w, h)
    at(edge, s, faces, place(f, [-dir * 0.012, yc, z], [0, ry, 0]))
    const hh = tri ? w * 0.875 : h
    const back = tri ? box(0.01, hh * 0.5, w * 0.5, [dir * 0.0, yc + hh * 0.2, z], C_BACK) : box(0.016, h + 0.02, w + 0.02, [0, yc, z], C_BACK)
    at(edge, s, steel, [back, cyl(0.03, yc + hh / 2 - ground, [dir * 0.035, (yc + hh / 2 + ground) / 2, z], C_POST, 8), box(0.3, 0.12, 0.3, [dir * 0.035, ground + 0.02, z], 0xb5b0a6)])
    collide(edge, s, 0, z, 0.12)
  }
  // speed boards: Lf 7 at every change (both directions), Lf 6 ahead of every reduction
  const LF7 = [0.50, 0.70, 1.95], warnDist = (from, to) => from - to >= 60 ? 600 : from - to >= 30 ? 400 : 150
  for (const edge of ['main', 'spur']) {
    const L = SPEED_LIMITS[edge]
    for (let i = 0; i < L.length - 1; i++) {
      const s = L[i][1], west = L[i][2], east = L[i + 1][2]
      const n = (v) => Math.floor(v / 10)
      board(edge, s, 1, 'lf7_' + n(east), ...LF7)                       // eastbound: the limit that begins here
      board(edge, s, -1, 'lf7_' + n(west), ...LF7)                      // westbound
      if (east < west) board(edge, s - warnDist(west, east), 1, 'lf6_' + n(east), 0.9, 0, 1.9, { tri: true })
      if (west < east) {
        const ws = s + warnDist(east, west)
        board(edge, Math.min(ws, edge === 'spur' ? 330 : MAIN_LENGTH - 30), -1, 'lf6_' + n(west), 0.9, 0, 1.9, { tri: true })
      }
    }
  }
  // hectometre boards every 200 m (line km 20.0 at main s = 0), south side, readable from both directions
  for (let i = 1; i <= 30; i++) {
    const s = i * 200
    if (Math.abs(s - lxS) < 12) continue
    const a = place(signs.face('hm' + i, 0.26, 0.39), [0.011, 0.95, 3.0], [0, Math.PI / 2, 0]), b = place(signs.face('hm' + i, 0.26, 0.39), [-0.011, 0.95, 3.0], [0, -Math.PI / 2, 0])
    at('main', s, faces, [a, b])
    at('main', s, steel, [box(0.02, 0.41, 0.28, [0, 0.95, 3.0], C_BACK), cyl(0.025, 1.4, [0, 0.1, 3.0], C_POST, 6)])
  }
  // Ne 5: where the front of the train stops at the halt
  board('main', MAIN_LENGTH - 24, 1, 'ne5', 0.50, 0.70, 2.0)

  // ---- buffer stops (rail-built, timber beam, Sh 2 board) ---------------------------------------------------------
  function bufferStop(edge, s, dir) { // dir = +1: the track ends towards increasing s
    const P = [], F = []
    const X = (x) => dir * x
    for (const z of [-0.7535, 0.7535]) {
      P.push(rod([X(0.26), -0.17, z], [X(0.26), 1.22, z], 0.045, C_RUST, 6), rod([X(2.25), -0.15, z], [X(0.32), 1.12, z], 0.045, C_RUST, 6), rod([X(1.3), -0.15, z], [X(0.3), 0.55, z], 0.035, C_RUST, 6))
      P.push(box(0.16, 0.012, 0.22, [X(0.26), -0.166, z], C_RUST), box(0.16, 0.012, 0.22, [X(2.25), -0.166, z], C_RUST))
    }
    P.push(rod([X(0.3), 0.55, -0.7535], [X(0.3), 0.55, 0.7535], 0.03, C_RUST, 6), rod([X(1.3), 0.15, -0.7535], [X(1.3), 0.15, 0.7535], 0.03, C_RUST, 6))
    at(edge, s, steel, P)
    at(edge, s, paintP, [box(0.22, 0.30, 2.75, [X(0.11), 1.06, 0], 0x4b3a2b), box(0.03, 0.34, 0.5, [X(-0.012), 1.06, -0.88], 0x1d1d1d), box(0.03, 0.34, 0.5, [X(-0.012), 1.06, 0.88], 0x1d1d1d)])
    // Sh 2 board above the beam, facing the train; striped face on the beam
    F.push(place(signs.face('sh2', 1.0, 0.5), [X(0.21), 1.62, 0], [0, -dir * Math.PI / 2, 0]), place(signs.face('stripes', 1.2, 0.15), [X(-0.002), 1.06, 0], [0, -dir * Math.PI / 2, 0]))
    at(edge, s, faces, F)
    at(edge, s, steel, [box(0.02, 0.52, 1.02, [X(0.225), 1.62, 0], C_BACK), cyl(0.025, 0.5, [X(0.25), 1.4, -0.3], C_POST, 6), cyl(0.025, 0.5, [X(0.25), 1.4, 0.3], C_POST, 6)])
    const [ax, az] = world(edge, s, X(0.0), -1.4), [bx, bz] = world(edge, s, X(2.3), 1.4)
    ctx.colliders.push({ min: [Math.min(ax, bx) - 0.1, -0.6, Math.min(az, bz) - 0.1], max: [Math.max(ax, bx) + 0.1, 1.9, Math.max(az, bz) + 0.1] })
  }
  bufferStop('spur', 0, -1)
  bufferStop('main', MAIN_LENGTH, 1)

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
    if (base < -0.3) { const b = box(0.7, 0.2, 0.7, [g.position.x, base + 0.08, g.position.z], 0xb5b0a6); conc.push(b) }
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

  // ---- Ks main signal before the tunnel, showing Hp 0 (the model ends here) -----------------------------------------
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
    at('main', s, steel, P)
    at('main', s, faces, [place(signs.face('mast', 0.2, 0.6), [0.085, 3.1, z], [0, Math.PI / 2, 0]), place(signs.face('signum', 0.3, 0.2), [0.085, 3.65, z], [0, Math.PI / 2, 0])])
    const [wx, wz] = world('main', s, 0.21, z)
    const red = mesh(place(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16), [wx, 4.83, wz], [0, 0, Math.PI / 2]), M.lampOn(0xff0500, 2.6), { cast: false, name: 'hp0' })
    group.add(red)
    const dim = mesh(merge([place(cyl(0.07, 0.02, [0, 0, 0], 0x0a1a10, 16), [wx, 4.43, wz - 0.16], [0, 0, Math.PI / 2]), place(cyl(0.07, 0.02, [0, 0, 0], 0x1a1606, 16), [wx, 4.43, wz + 0.16], [0, 0, Math.PI / 2])]), M.paint, { cast: false })
    group.add(dim)
    collide('main', s, 0, z, 0.2, 6)
  }

  // ---- forest-road level crossing -------------------------------------------------------------------------------------
  {
    const s = lxS, hw = 2.5
    // deck: rubber panels in the four-foot and outside the rails, gravel road ramps beyond
    at('main', s, rubber, [box(2 * hw, 0.16, 1.30, [0, -0.082, 0], 0x2a2a29), box(2 * hw, 0.16, 0.86, [0, -0.082, -1.225], 0x2a2a29), box(2 * hw, 0.16, 0.86, [0, -0.082, 1.225], 0x2a2a29)])
    for (let k = -2; k <= 2; k++) at('main', s, rubber, box(0.012, 0.004, 3.3, [k * 1.0 - 0.5 + 0.5, 0.0, 0], 0x151515))
    for (const sg of [-1, 1]) {
      const len = Math.hypot(4.4, 0.58), g = box(2 * hw + 0.6, 0.25, len, [0, -0.125, 0], 0x8a7f6c)
      at('main', s, conc, place(g, [0, -0.29, sg * (1.655 + 2.2)], [sg * Math.atan2(0.58, 4.4), 0, 0]))
      // St Andrew's cross: on the right of the road for whoever comes towards the track
      const cx = sg * (hw + 0.9), cz = sg * 3.15
      at('main', s, steel, [cyl(0.038, 3.0, [cx, 0.9, cz], 0xd9dcdc, 8), box(0.3, 0.2, 0.3, [cx, -0.52, cz], 0xb5b0a6)])
      for (const a of [1, -1]) {
        const f = (dz, ry) => place(place(signs.face('andreas', 1.2, 0.15), [0, 0, 0], [0, 0, a * 1.08]), [cx, 2.0, cz + dz], [0, ry, 0])
        at('main', s, faces, [f(sg * 0.014, sg > 0 ? 0 : Math.PI), f(-sg * 0.014, sg > 0 ? Math.PI : 0)])
      }
      collide('main', s, cx, cz, 0.12)
    }
    // whistle boards 250 m out, both directions
    board('main', s - 250, 1, 'bue4', 0.50, 0.70, 1.9)
    board('main', s + 250, -1, 'bue4', 0.50, 0.70, 1.9)
  }

  // ---- concrete cable trough with lids along the south side of the main line, east of the points --------------------
  {
    const tex = canvasTexture(128, 64, (g, w, h) => {
      g.fillStyle = '#b9b5ab'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 500; i++) { const v = 150 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2) }
      g.fillStyle = '#3a3835'; g.fillRect(0, 0, w, 3); g.fillStyle = '#55524d'; g.fillRect(30, 26, 14, 10); g.fillRect(84, 26, 14, 10)
    }, { repeat: true })
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })
    const prof = [[[0.2, -0.66, 1], [0.2, -0.47, 0.9]], [[0.2, -0.47, 1], [-0.2, -0.47, 0]], [[-0.2, -0.47, 0.1], [-0.2, -0.66, 0]]]
    const ranges = [[JUNCTION_S + 90, lxS - 3.2], [lxS + 3.2, MAIN_LENGTH - 4]]
    for (const [a, b] of ranges) for (let s0 = a; s0 < b; s0 += 400) {
      const st = stations('main', sList('main', s0, Math.min(b, s0 + 400), 20, 3), 2.55)
      for (const q of st) q.v = q.s / 0.5
      group.add(mesh(sweep(prof, st, {}), mat, { cast: false, name: 'cable-trough' }))
    }
  }
  // ---- Ra 12 fouling point marker (Grenzzeichen) between the two roads west of the points ---------------------------
  {
    const p = pose('spur', SPUR_LENGTH - 47.5), mx = p.x, mz = p.z / 2
    paintP.push(box(0.5, 0.10, 0.12, [mx, -0.50, mz], 0xf0f0ea, [0, 0.08, 0]), box(0.12, 0.102, 0.122, [mx - 0.19, -0.50, mz + 0.015], 0xc01818, [0, 0.08, 0]), box(0.12, 0.102, 0.122, [mx + 0.19, -0.50, mz - 0.015], 0xc01818, [0, 0.08, 0]))
  }

  group.add(mesh(merge(steel), M.steel, { name: 'lineside-steel' }))
  group.add(mesh(merge(paintP), M.paint, { name: 'lineside-painted' }))
  group.add(mesh(merge(conc), M.slab, { name: 'lineside-concrete' }))
  group.add(mesh(merge(rubber), M.rubber, { name: 'crossing-deck' }))
  group.add(mesh(merge(faces), signs.material, { cast: false, name: 'lineside-signs' }))
  return { group }
}
