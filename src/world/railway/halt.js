// The terminus halt: a 55 cm platform on the north side of the main line with tactile strip and safety line,
// a glazed shelter, name boards, lamps, benches, a ramp at the west end and a path leading off behind.
import * as THREE from 'three'
import { PLACES } from '../../sim/track.js'
import { pose } from './trackwork.js'
import { merge, box, cyl, rod, mesh, place, poseMatrix, canvasTexture, quad } from './util.js'

const PH = 0.55, EDGE = 1.68, BACK = 4.9

export function buildHalt(ctx) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'halt'
  const hp = PLACES.haltPlatform, p0 = pose('main', hp.s0), LEN = hp.s1 - hp.s0
  const mtx = poseMatrix(p0.x, 0, p0.z, p0.h, new THREE.Matrix4())
  const c = Math.cos(p0.h), sn = Math.sin(p0.h)
  const world = (x, z) => [p0.x + c * x - sn * z, p0.z + sn * x + c * z]
  const tint = (g, t) => { const col = g.attributes.color; for (let i = 0; i < col.count; i++) col.setXYZ(i, t[0], t[1], t[2]); return g }
  // local frame: X along the track (east), Z to the right (south); the platform is at negative Z
  const pav = [], conc = [], wall = [], steel = [], paintP = [], glass = [], faces = [], lamps = [], tact = []
  const collide = (x, z, r, y1 = 3) => { const [wx, wz] = world(x, z); ctx.colliders.push({ min: [wx - r, -0.6, wz - r], max: [wx + r, y1, wz + r] }) }

  // platform body
  const zc = -(EDGE + BACK) / 2
  for (let x = 0; x < LEN - 0.01; x += 23) {
    const l = Math.min(23, LEN - x)
    pav.push(tint(box(l, 0.12, BACK - EDGE - 0.32, [x + l / 2, PH - 0.06, -(EDGE + 0.32 + BACK) / 2], 0xffffff, null, 1.92), [1.25, 1.22, 1.15]))
    wall.push(box(l, PH + 0.75, 0.16, [x + l / 2, (PH - 0.75) / 2 - 0.06, -EDGE - 0.24], 0xffffff, null, 2.7))                 // front wall under the edge slabs
    wall.push(box(l, PH + 1.4, 0.2, [x + l / 2, (PH - 1.4) / 2 - 0.06, -BACK + 0.1], 0xffffff, null, 2.7))                    // back wall
  }
  // edge slabs (1 m long precast, slightly overhanging), white safety line, tactile strip
  for (let x = 0; x < LEN - 0.01; x += 1.0) conc.push(tint(box(0.985, 0.12, 0.36, [x + 0.5, PH - 0.06, -EDGE - 0.18 + 0.02], 0xffffff, null, 1.5), [1.9, 1.86, 1.76]))
  paintP.push(box(LEN, 0.004, 0.10, [LEN / 2, PH + 0.002, -EDGE - 0.50], 0xe8e8e2))
  tact.push(quad([0, PH + 0.004, -EDGE - 0.62], [LEN, PH + 0.004, -EDGE - 0.62], [LEN, PH + 0.004, -EDGE - 0.92], [0, PH + 0.004, -EDGE - 0.92], 0xffffff, [0, 0, LEN / 0.3, 1]))
  // west end: ramp 1:8 down to the ground, east end: wall and railing
  {
    const rise = PH + 0.6, rl = rise * 8, len = Math.hypot(rl, rise), g = box(len, 0.3, 2.4, [0, -0.15, 0], 0xffffff, null, 1.92)
    pav.push(tint(place(g, [-rl / 2, (PH - 0.6) / 2, -BACK + 1.3], [0, 0, Math.atan2(rise, rl)]), [1.25, 1.22, 1.15]))
    wall.push(box(0.2, PH + 0.75, BACK - EDGE - 2.4 - 0.1, [0.1, (PH - 0.75) / 2 - 0.06, -EDGE - (BACK - EDGE - 2.4) / 2], 0xffffff, null, 2.7))
    wall.push(box(0.2, PH + 0.75, BACK - EDGE, [LEN - 0.1, (PH - 0.75) / 2 - 0.06, zc], 0xffffff, null, 2.7))
    const n = 12
    for (let i = 0; i < n; i++) { const xa = -rl * (i + 1) / n, xb = -rl * i / n, [ax, az] = world(xa, -BACK + 0.2), [bx, bz] = world(xb, -BACK + 2.4); ctx.floors.push({ min: [Math.min(ax, bx), Math.min(az, bz)], max: [Math.max(ax, bx), Math.max(az, bz)], y: PH - rise * (i + 0.5) / n }) }
  }
  // railing along the back and the east end, with a gap for the path
  const gapA = 104, gapB = 107
  {
    const rail = (xa, xb, z) => { steel.push(rod([xa, PH + 1.0, z], [xb, PH + 1.0, z], 0.022, 0x7d8588, 6), rod([xa, PH + 0.5, z], [xb, PH + 0.5, z], 0.016, 0x7d8588, 5)); for (let x = xa; x <= xb + 0.01; x += (xb - xa) / Math.max(1, Math.round((xb - xa) / 2))) steel.push(rod([x, PH, z], [x, PH + 1.0, z], 0.02, 0x7d8588, 6)) }
    rail(2.6, gapA, -BACK + 0.12); rail(gapB, LEN - 0.15, -BACK + 0.12)
    steel.push(rod([LEN - 0.15, PH + 1.0, -BACK + 0.12], [LEN - 0.15, PH + 1.0, -EDGE - 1.0], 0.022, 0x7d8588, 6), rod([LEN - 0.15, PH, -EDGE - 1.0], [LEN - 0.15, PH + 1.0, -EDGE - 1.0], 0.02, 0x7d8588, 6))
  }
  // path leading off: a ramp down the back, then a gravel path
  {
    const rise = PH + 0.6, rl = 9, len = Math.hypot(rl, rise), g = box(gapB - gapA - 0.2, 0.3, len, [0, -0.15, 0], 0xffffff, null, 1.92)
    pav.push(tint(place(g, [(gapA + gapB) / 2, (PH - 0.6) / 2, -BACK - rl / 2], [-Math.atan2(rise, rl), 0, 0]), [1.25, 1.22, 1.15]))
    conc.push(tint(box(2.4, 0.12, 16, [(gapA + gapB) / 2, -0.63, -BACK - rl - 8], 0xffffff, null, 1.5), [1.5, 1.38, 1.2]))
    for (const dx of [gapA + 0.05, gapB - 0.05]) steel.push(rod([dx, PH + 1.0, -BACK], [dx, -0.6 + 1.0, -BACK - rl], 0.022, 0x7d8588, 6), rod([dx, PH, -BACK], [dx, PH + 1.0, -BACK], 0.02, 0x7d8588, 6), rod([dx, -0.6, -BACK - rl], [dx, 0.4, -BACK - rl], 0.02, 0x7d8588, 6))
    const n = 10
    for (let i = 0; i < n; i++) { const za = -BACK - rl * (i + 1) / n, zb = -BACK - rl * i / n, [ax, az] = world(gapA + 0.3, za), [bx, bz] = world(gapB - 0.3, zb); ctx.floors.push({ min: [Math.min(ax, bx), Math.min(az, bz)], max: [Math.max(ax, bx), Math.max(az, bz)], y: PH - rise * (i + 0.5) / n }) }
    ctx.path = { from: world((gapA + gapB) / 2, -BACK - rl), to: world((gapA + gapB) / 2, -BACK - rl - 16), width: 2.4 }
  }
  // shelter: steel frame, glass back and sides, shallow roof, bench, timetable case
  {
    const x0 = 118, w = 6.0, zb = -BACK + 0.45, d = 1.7, h = 2.45
    for (const x of [x0, x0 + w / 2, x0 + w]) { steel.push(box(0.08, h, 0.08, [x, PH + h / 2, zb], 0x4a5357), box(0.08, 0.08, d + 0.5, [x, PH + h + 0.02, zb + d / 2 + 0.1], 0x4a5357)); collide(x, zb, 0.1) }
    for (const x of [x0, x0 + w]) steel.push(box(0.08, h - 0.1, 0.08, [x, PH + (h - 0.1) / 2, zb + d], 0x4a5357))
    steel.push(box(w + 0.5, 0.05, d + 0.7, [x0 + w / 2, PH + h + 0.09, zb + d / 2 + 0.1], 0x5c666a))
    steel.push(box(w, 0.06, 0.06, [x0 + w / 2, PH + 0.12, zb], 0x4a5357), box(w, 0.06, 0.06, [x0 + w / 2, PH + h - 0.25, zb], 0x4a5357))
    const pane = (a, b, y0, y1) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, y0, 0, ...b, y0, 0, ...b, y1, 0, ...a, y1, 0].map((v, i, arr) => v), 3)); return g }
    void pane
    const gp = (xa, za, xb, zb2) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([xa, PH + 0.18, za, xb, PH + 0.18, zb2, xb, PH + h - 0.28, zb2, xa, PH + h - 0.28, za], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return g }
    glass.push(gp(x0 + 0.05, zb, x0 + w / 2 - 0.05, zb), gp(x0 + w / 2 + 0.05, zb, x0 + w - 0.05, zb), gp(x0, zb + 0.05, x0, zb + d - 0.05), gp(x0 + w, zb + 0.05, x0 + w, zb + d - 0.05))
    // bench inside
    for (const x of [x0 + 1.0, x0 + 2.6]) steel.push(box(0.05, 0.42, 0.4, [x, PH + 0.21, zb + 0.4], 0x4a5357))
    paintP.push(box(2.2, 0.04, 0.42, [x0 + 1.8, PH + 0.45, zb + 0.42], 0x6a4a2e), box(2.2, 0.32, 0.035, [x0 + 1.8, PH + 0.72, zb + 0.2], 0x6a4a2e))
    // timetable case and track number
    steel.push(box(0.9, 1.25, 0.06, [x0 + 4.6, PH + 1.45, zb + 0.08], 0x4a5357))
    faces.push(place(signs.face('fahrplan', 0.78, 1.04), [x0 + 4.6, PH + 1.45, zb + 0.115]), place(signs.face('gleis1', 0.4, 0.4), [x0 + w / 2, PH + h - 0.05, zb + d + 0.36]))
    steel.push(box(0.44, 0.44, 0.03, [x0 + w / 2, PH + h - 0.05, zb + d + 0.34], 0x4a5357))
    for (let i = 0; i < 6; i++) collide(x0 + 0.5 + i, zb, 0.5, 3.2)
    // waste bin
    steel.push(cyl(0.2, 0.7, [x0 - 1.2, PH + 0.5, zb + 0.2], 0x5c666a, 12), cyl(0.03, 0.9, [x0 - 1.45, PH + 0.45, zb + 0.2], 0x4a5357, 6)); collide(x0 - 1.2, zb + 0.2, 0.25)
  }
  // name boards
  for (const x of [52, 176]) {
    for (const dx of [-1.0, 1.0]) { steel.push(cyl(0.04, 3.0, [x + dx, PH + 1.5, -BACK + 0.5], 0x4a5357, 8)); collide(x + dx, -BACK + 0.5, 0.1) }
    steel.push(box(2.5, 0.46, 0.04, [x, PH + 2.72, -BACK + 0.5], 0x4a5357))
    faces.push(place(signs.face('name', 2.44, 0.42), [x, PH + 2.72, -BACK + 0.523]), place(signs.face('name', 2.44, 0.42), [x, PH + 2.72, -BACK + 0.477], [0, Math.PI, 0]))
  }
  // lamps
  for (let x = 14; x < LEN; x += 40) {
    const z = -BACK + 0.4
    steel.push(cyl(0.055, 4.6, [x, PH + 2.3, z], 0x8b9396, 8, null, 0.04), rod([x, PH + 4.55, z], [x, PH + 4.62, z + 0.9], 0.03, 0x8b9396, 6), box(0.5, 0.06, 0.22, [x, PH + 4.62, z + 1.05], 0x2c2f31))
    lamps.push(box(0.4, 0.012, 0.16, [x, PH + 4.585, z + 1.05], 0xffffff)); collide(x, z, 0.1)
  }
  // benches on the platform
  for (const x of [84, 150, 200]) {
    const z = -BACK + 0.6
    for (const dx of [-0.8, 0.8]) steel.push(box(0.05, 0.42, 0.42, [x + dx, PH + 0.21, z], 0x4a5357))
    paintP.push(box(1.9, 0.04, 0.42, [x, PH + 0.45, z + 0.02], 0x6a4a2e), box(1.9, 0.30, 0.035, [x, PH + 0.75, z - 0.2], 0x6a4a2e)); collide(x, z, 0.5, 1.6)
  }

  // floors: the platform top as a row of axis-aligned tiles that stay inside the (rotated) platform
  {
    const corners = (xa, xb) => [world(xa, -EDGE - 0.02), world(xb, -EDGE - 0.02), world(xa, -BACK + 0.25), world(xb, -BACK + 0.25)]
    const step = 0.8
    // march along world x; in each slice take the z interval that lies inside the platform strip
    const [A] = [world(0, -EDGE)], dirx = c, dirz = sn // along-track unit vector in world
    const xw0 = Math.min(world(0, -EDGE)[0], world(0, -BACK)[0]), xw1 = Math.max(world(LEN, -EDGE)[0], world(LEN, -BACK)[0])
    const inside = (wx, wz) => { const dx = wx - p0.x, dz = wz - p0.z, lx = dx * c + dz * sn, lz = -dx * sn + dz * c; return lx >= 0 && lx <= LEN && lz <= -EDGE && lz >= -BACK + 0.2 }
    for (let wx = xw0; wx < xw1; wx += step) {
      // find z range along this slice (both slice edges must be inside)
      let lo = Infinity, hi = -Infinity
      const lz0 = -(EDGE + BACK) / 2, lx0 = (wx + step / 2 - p0.x + sn * lz0) / c, zmid = p0.z + sn * lx0 + c * lz0
      for (let wz = zmid - 4; wz <= zmid + 4; wz += 0.05) if (inside(wx, wz) && inside(wx + step, wz)) { lo = Math.min(lo, wz); hi = Math.max(hi, wz) }
      if (hi - lo > 0.3) ctx.floors.push({ min: [wx, lo], max: [wx + step, hi], y: PH })
    }
    void corners; void A; void dirx; void dirz
  }

  const tactTex = canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, w, h); g.fillStyle = '#bdbdb6'; for (let y = 5; y < h; y += 13) g.fillRect(0, y, w, 4) }, { repeat: true })
  const add = (list, mat, name, o = {}) => { if (!list.length) return; const g = merge(list); g.applyMatrix4(mtx); group.add(mesh(g, mat, { name, ...o })) }
  add(pav, M.pavers, 'halt-paving'); add(conc, M.slab, 'halt-concrete'); add(wall, M.wall, 'halt-walls'); add(steel, M.steel, 'halt-steel'); add(paintP, M.paint, 'halt-painted')
  add(glass, M.glass, 'halt-glass', { cast: false, receive: false }); add(faces, signs.material, 'halt-signs', { cast: false }); add(lamps, M.lampOn(0xfff4e0, 1.2), 'halt-lamps', { cast: false, receive: false })
  add(tact, new THREE.MeshStandardMaterial({ map: tactTex, roughness: 0.8 }), 'halt-tactile', { cast: false })
  return { group }
}
