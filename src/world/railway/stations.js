// The four stations (STATIONS in sim/track.js): 55 cm platforms, edge 1.66 m and back edge 6.5 m from the track
// centre, ramps at both ends. Each with its own character:
//   Tannwald    plain staff-and-commuter halt beside the depot: glazed shelter, cycle rack, clock
//   Hirschbach  the village station: long paved platform, glazed shelter, clock; the middle 30 m of the back edge is
//               left free for the station building (the scenery builder's)
//   Hirschsee   summer halt on the lake shore: timber shelter, map board, signpost, a gap to the lakeside path
//   Rabenhalde  request stop in the fields: gravel platform with a concrete edge, a timber hut, a single lamp
// Nothing on a platform stands closer than 1.6 m to the platform edge.
import * as THREE from 'three'
import { STATIONS } from '../../sim/track.js'
import { pose } from './trackwork.js'
import { merge, box, cyl, rod, mesh, place, poseMatrix, canvasTexture, quad, tint, stripFloors, lineColliders } from './util.js'

export const PLATFORM = { top: 0.55, edge: 1.66, back: 6.5 }
const PH = 0.55, EDGE = 1.68, BACK = 6.5
const C_FRAME = 0x4a5357, C_RAIL = 0x7d8588, T_PAV = [1.25, 1.22, 1.15], T_TIMBER = [1.9, 1.6, 1.28], T_TIMBER_DARK = [1.2, 0.98, 0.78]

const SPEC = {
  tannwald: { paved: true, shelter: ['glass', 150], boards: [40, 132], lamps: [12, 50, 88, 126, 164], benches: [66, 112], clock: 96, bins: [146], cycle: 20, freeBack: [26, 30] },
  hirschbach: { paved: true, shelter: ['glass', 62], boards: [40, 190], lamps: [14, 54, 94, 136, 176, 216], benches: [30, 86, 150, 200], clock: 96.5, bins: [58, 134], freeBack: [100, 130] },
  hirschsee: { paved: true, shelter: ['timber', 84], boards: [36, 144], lamps: [30, 90, 150], benches: [60, 120], bins: [80], map: 96, signpost: 104, freeBack: [100, 104], timberRail: true },
  rabenhalde: { paved: false, shelter: ['hut', 88], boards: [90], lamps: [84], benches: [], bins: [93.5], bedarf: 96, freeBack: [97.5, 100] },
}

export function buildStations(ctx) {
  const group = new THREE.Group(); group.name = 'stations'
  const info = {}
  const tactTex = canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, w, h); g.fillStyle = '#bdbdb6'; for (let y = 5; y < h; y += 13) g.fillRect(0, y, w, 4) }, { repeat: true })
  const tactMat = new THREE.MeshStandardMaterial({ map: tactTex, roughness: 0.8 })
  const lampMat = ctx.M.lampOn(0xfff4e0, 1.2)
  const clocks = []
  for (const st of STATIONS) info[st.id] = buildStation(ctx, st, SPEC[st.id] ?? SPEC.tannwald, group, { tactMat, lampMat, clocks })
  // station clocks show the time of day
  let lastMin = -1
  const _d = new Date()
  ctx.updaters.push(() => {
    const now = Date.now(), min = Math.floor(now / 60000)
    if (min === lastMin) return
    lastMin = min; _d.setTime(now)
    const m = _d.getMinutes(), h = _d.getHours() % 12 + m / 60
    for (let i = 0; i < clocks.length; i++) { const c = clocks[i]; c.hour.rotation.z = -c.sign * h * Math.PI / 6; c.minute.rotation.z = -c.sign * m * Math.PI / 30 }
  })
  return { group, info }
}

function buildStation(ctx, st, spec, group, shared) {
  const { M, signs } = ctx
  // local frame: X along the platform, Z across; the platform is always at negative Z (for a platform on the right
  // of increasing s the frame is turned round and starts at s1)
  const flip = st.side > 0, p0 = pose('main', flip ? st.s1 : st.s0), h0 = flip ? p0.h + Math.PI : p0.h, LEN = st.s1 - st.s0
  const mtx = poseMatrix(p0.x, 0, p0.z, h0, new THREE.Matrix4())
  const c = Math.cos(h0), sn = Math.sin(h0)
  const world = (x, z) => [p0.x + c * x - sn * z, p0.z + sn * x + c * z]
  const pav = [], conc = [], wall = [], steel = [], paintP = [], glass = [], faces = [], lamps = [], tact = [], timber = [], gravel = [], roof = []
  const collide = (x, z, r, y1 = 3) => { const [wx, wz] = world(x, z); ctx.colliders.push({ min: [wx - r, -0.6, wz - r], max: [wx + r, y1, wz + r] }) }
  const line = (xa, za, xb, zb, y0, y1, r = 0.12) => { const [ax, az] = world(xa, za), [bx, bz] = world(xb, zb); lineColliders(ctx.colliders, ax, az, bx, bz, y0, y1, r) }
  const zc = -(EDGE + BACK) / 2, depth = BACK - EDGE, name = 'name_' + st.id

  // ---- platform body ----
  for (let x = 0; x < LEN - 0.01; x += 23) {
    const l = Math.min(23, LEN - x)
    if (spec.paved) pav.push(tint(box(l, 0.12, depth - 0.32, [x + l / 2, PH - 0.06, -(EDGE + 0.32 + BACK) / 2], 0xffffff, null, 1.92), T_PAV))
    else gravel.push(tint(box(l, 0.12, depth - 0.32, [x + l / 2, PH - 0.07, -(EDGE + 0.32 + BACK) / 2], 0xffffff, null, 1.1), [1.3, 1.22, 1.08]))
    wall.push(box(l, PH + 0.75, 0.16, [x + l / 2, (PH - 0.75) / 2 - 0.06, -EDGE - 0.24], 0xffffff, null, 2.7))                 // front wall under the edge slabs
    wall.push(box(l, PH + 1.4, 0.2, [x + l / 2, (PH - 1.4) / 2 - 0.06, -BACK + 0.1], 0xffffff, null, 2.7))                    // back wall
  }
  // edge slabs (1 m long precast, slightly overhanging); white safety line and tactile strip where paved
  for (let x = 0; x < LEN - 0.01; x += 1.0) conc.push(tint(box(0.985, 0.12, 0.36, [x + 0.5, PH - 0.06, -EDGE - 0.18 + 0.02], 0xffffff, null, 1.5), [1.9, 1.86, 1.76]))
  if (spec.paved) {
    paintP.push(box(LEN, 0.004, 0.10, [LEN / 2, PH + 0.002, -EDGE - 0.50], 0xe8e8e2))
    tact.push(quad([0, PH + 0.004, -EDGE - 0.62], [LEN, PH + 0.004, -EDGE - 0.62], [LEN, PH + 0.004, -EDGE - 0.92], [0, PH + 0.004, -EDGE - 0.92], 0xffffff, [0, 0, LEN / 0.3, 1]))
  } else paintP.push(box(LEN, 0.004, 0.08, [LEN / 2, PH + 0.002, -EDGE - 0.28], 0xe8e8e2))                                  // white edge on the concrete slabs
  // ---- ramps 1:8 at both ends, along the back half ----
  const rise = PH + 0.6, rl = rise * 8, rw = 2.4
  for (const end of [0, 1]) {
    const dir = end ? 1 : -1, x0 = end ? LEN : 0, slope = Math.atan2(rise, rl), len = Math.hypot(rl, rise)
    const g = box(len, 0.3, rw, [0, -0.15, 0], 0xffffff, null, spec.paved ? 1.92 : 1.1)
    place(g, [x0 + dir * rl / 2, (PH - 0.6) / 2, -BACK + rw / 2 + 0.1], [0, 0, -dir * slope]);
    (spec.paved ? pav : gravel).push(tint(g, spec.paved ? T_PAV : [1.3, 1.22, 1.08]))
    // end wall across the track-side part of the platform, railing on it and down the ramp
    wall.push(box(0.2, PH + 0.75, depth - rw - 0.1, [x0 - dir * 0.1, (PH - 0.75) / 2 - 0.06, -EDGE - (depth - rw - 0.1) / 2], 0xffffff, null, 2.7))
    const xr = x0 - dir * 0.15, zr = -BACK + rw + 0.15
    steel.push(rod([xr, PH + 1.0, zr], [xr, PH + 1.0, -EDGE - 1.7], 0.022, C_RAIL, 6), rod([xr, PH + 0.5, zr], [xr, PH + 0.5, -EDGE - 1.7], 0.016, C_RAIL, 5), rod([xr, PH, -EDGE - 1.7], [xr, PH + 1.0, -EDGE - 1.7], 0.02, C_RAIL, 6), rod([xr, PH, zr], [xr, PH + 1.0, zr], 0.02, C_RAIL, 6))
    steel.push(rod([xr, PH + 1.0, zr], [x0 + dir * rl, -0.6 + 1.0, zr], 0.022, C_RAIL, 6), rod([x0 + dir * rl, -0.6, zr], [x0 + dir * rl, 0.4, zr], 0.02, C_RAIL, 6), rod([x0 + dir * rl / 2, (PH - 0.6) / 2, zr], [x0 + dir * rl / 2, (PH - 0.6) / 2 + 1.0, zr], 0.02, C_RAIL, 6))
    line(xr, zr, xr, -EDGE - 1.7, PH, PH + 1.1); line(xr, zr, x0 + dir * rl, zr, -0.6, PH + 1.1)
    const n = 12
    for (let i = 0; i < n; i++) {
      const xa = x0 + dir * rl * i / n, xb = x0 + dir * rl * (i + 1) / n, [ax, az] = world(xa, -BACK + 0.15), [bx, bz] = world(xb, -BACK + rw)
      ctx.floors.push({ min: [Math.min(ax, bx), Math.min(az, bz)], max: [Math.max(ax, bx), Math.max(az, bz)], y: PH - rise * (i + 0.5) / n })
    }
  }
  // ---- railing along the back, open where the spec leaves the back edge free ----
  {
    const [ga, gb] = spec.freeBack ?? [-1, -1], z = -BACK + 0.12
    const run = (xa, xb) => {
      if (xb - xa < 0.5) return
      if (spec.timberRail) {
        for (const y of [PH + 1.0, PH + 0.55]) timber.push(tint(box(xb - xa, 0.11, 0.045, [(xa + xb) / 2, y, z + 0.06], 0xffffff, null, 2), T_TIMBER))
        for (let x = xa; x <= xb + 0.01; x += (xb - xa) / Math.max(1, Math.round((xb - xa) / 2.5))) timber.push(tint(box(0.11, 1.12, 0.11, [x, PH + 0.56, z], 0xffffff, null, 2), T_TIMBER))
      } else {
        steel.push(rod([xa, PH + 1.0, z], [xb, PH + 1.0, z], 0.022, C_RAIL, 6), rod([xa, PH + 0.5, z], [xb, PH + 0.5, z], 0.016, C_RAIL, 5))
        for (let x = xa; x <= xb + 0.01; x += (xb - xa) / Math.max(1, Math.round((xb - xa) / 2))) steel.push(rod([x, PH, z], [x, PH + 1.0, z], 0.02, C_RAIL, 6))
      }
      line(xa, z, xb, z, PH, PH + 1.1)
    }
    run(0.15, ga); run(gb, LEN - 0.15)
  }
  // ---- shelter ----
  const [kind, sx] = spec.shelter
  if (kind === 'glass') {
    const x0 = sx, w = 6.0, zb = -BACK + 0.45, d = 1.7, h = 2.45
    for (const x of [x0, x0 + w / 2, x0 + w]) { steel.push(box(0.08, h, 0.08, [x, PH + h / 2, zb], C_FRAME), box(0.08, 0.08, d + 0.5, [x, PH + h + 0.02, zb + d / 2 + 0.1], C_FRAME)); collide(x, zb, 0.1) }
    for (const x of [x0, x0 + w]) steel.push(box(0.08, h - 0.1, 0.08, [x, PH + (h - 0.1) / 2, zb + d], C_FRAME))
    steel.push(box(w + 0.5, 0.05, d + 0.7, [x0 + w / 2, PH + h + 0.09, zb + d / 2 + 0.1], 0x5c666a))
    steel.push(box(w, 0.06, 0.06, [x0 + w / 2, PH + 0.12, zb], C_FRAME), box(w, 0.06, 0.06, [x0 + w / 2, PH + h - 0.25, zb], C_FRAME))
    const gp = (xa, za, xb, zb2) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([xa, PH + 0.18, za, xb, PH + 0.18, zb2, xb, PH + h - 0.28, zb2, xa, PH + h - 0.28, za], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return g }
    glass.push(gp(x0 + 0.05, zb, x0 + w / 2 - 0.05, zb), gp(x0 + w / 2 + 0.05, zb, x0 + w - 0.05, zb), gp(x0, zb + 0.05, x0, zb + d - 0.05), gp(x0 + w, zb + 0.05, x0 + w, zb + d - 0.05))
    for (const x of [x0 + 1.0, x0 + 2.6]) steel.push(box(0.05, 0.42, 0.4, [x, PH + 0.21, zb + 0.4], C_FRAME))
    paintP.push(box(2.2, 0.04, 0.42, [x0 + 1.8, PH + 0.45, zb + 0.42], 0x6a4a2e), box(2.2, 0.32, 0.035, [x0 + 1.8, PH + 0.72, zb + 0.2], 0x6a4a2e))
    steel.push(box(0.9, 1.25, 0.06, [x0 + 4.6, PH + 1.45, zb + 0.08], C_FRAME))                                              // timetable case
    faces.push(place(signs.face('fahrplan', 0.78, 1.04), [x0 + 4.6, PH + 1.45, zb + 0.115]), place(signs.face('gleis1', 0.4, 0.4), [x0 + w / 2, PH + h - 0.05, zb + d + 0.36]))
    steel.push(box(0.44, 0.44, 0.03, [x0 + w / 2, PH + h - 0.05, zb + d + 0.34], C_FRAME))
    line(x0, zb, x0 + w, zb, PH, PH + 2.6, 0.1); line(x0, zb, x0, zb + d, PH, PH + 2.6, 0.08); line(x0 + w, zb, x0 + w, zb + d, PH, PH + 2.6, 0.08)
  } else {
    // timber: posts, plank walls on three sides, a bench; 'timber' = open-fronted with a pitched roof, 'hut' = small, mono-pitch
    const hut = kind === 'hut', w = hut ? 3.2 : 5.4, d = hut ? 1.9 : 2.1, h = hut ? 2.25 : 2.3, x0 = sx, zb = -BACK + 0.4
    const T = (g, t = T_TIMBER) => tint(g, t)
    for (const x of [x0, x0 + w]) for (const z of [zb, zb + d]) timber.push(T(box(0.14, h, 0.14, [x, PH + h / 2, z], 0xffffff, null, 2), T_TIMBER_DARK))
    if (!hut) timber.push(T(box(0.14, h, 0.14, [x0 + w / 2, PH + h / 2, zb + d], 0xffffff, null, 2), T_TIMBER_DARK))
    timber.push(T(box(w, h - 0.15, 0.04, [x0 + w / 2, PH + (h - 0.15) / 2 + 0.08, zb], 0xffffff, null, 2)))                // back wall
    for (const x of [x0, x0 + w]) timber.push(T(place(box(d, hut ? h - 0.15 : 1.25, 0.04, [0, 0, 0], 0xffffff, null, 2), [x, PH + (hut ? (h - 0.15) / 2 + 0.08 : 0.72), zb + d / 2], [0, Math.PI / 2, 0])))
    timber.push(T(box(w + 0.1, 0.14, 0.12, [x0 + w / 2, PH + h + 0.02, zb + d], 0xffffff, null, 2), T_TIMBER_DARK), T(box(w + 0.1, 0.14, 0.12, [x0 + w / 2, PH + h + 0.02, zb], 0xffffff, null, 2), T_TIMBER_DARK))
    timber.push(T(box(w - 0.5, 0.05, 0.42, [x0 + w / 2, PH + 0.46, zb + 0.32], 0xffffff, null, 2)), T(box(0.06, 0.44, 0.4, [x0 + 0.5, PH + 0.22, zb + 0.32], 0xffffff, null, 2), T_TIMBER_DARK), T(box(0.06, 0.44, 0.4, [x0 + w - 0.5, PH + 0.22, zb + 0.32], 0xffffff, null, 2), T_TIMBER_DARK))
    if (hut) {                                                                                                            // corrugated mono-pitch roof falling to the back
      const g = box(w + 0.7, 0.04, d + 0.9, [0, 0, 0], 0xffffff, null, 1.0)
      roof.push(place(g, [x0 + w / 2, PH + h + 0.22, zb + d / 2 + 0.1], [-0.13, 0, 0]))
    } else {                                                                                                              // pitched roof, dark boards
      const run = d / 2 + 0.55, rs = 0.52, sl = Math.hypot(run, run * rs)
      for (const sg of [-1, 1]) roof.push(tint(place(box(w + 0.9, 0.05, sl, [0, 0, 0], 0xffffff, null, 1.0), [x0 + w / 2, PH + h + 0.12 + run * rs / 2, zb + d / 2 + sg * run / 2], [sg * Math.atan(rs), 0, 0]), [0.55, 0.5, 0.48]))
      for (const x of [x0 - 0.02, x0 + w + 0.02]) {                                                                       // gable triangles
        const A = [x, PH + h + 0.09, zb - 0.07], Bq = [x, PH + h + 0.09, zb + d + 0.07], C = [x, PH + h + 0.09 + (d / 2 + 0.07) * rs, zb + d / 2]
        const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...Bq, ...C, ...A, ...C, ...Bq], 3))
        tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, d / 2, 0, d / 4, 0.3, 0, 0, d / 4, 0.3, d / 2, 0], 2)); tri.setIndex([0, 1, 2, 3, 4, 5]); tri.computeVertexNormals()
        const col = new Float32Array(18); for (let i = 0; i < 6; i++) col.set(T_TIMBER, i * 3); tri.setAttribute('color', new THREE.BufferAttribute(col, 3)); timber.push(tri)
      }
    }
    steel.push(box(0.8, 1.1, 0.05, [x0 + w - 0.9, PH + 1.5, zb + 0.06], C_FRAME))                                             // timetable case on the back wall
    faces.push(place(signs.face('fahrplan', 0.7, 0.93), [x0 + w - 0.9, PH + 1.5, zb + 0.09]))
    line(x0, zb, x0 + w, zb, PH, PH + 2.6, 0.1); line(x0, zb, x0, zb + d, PH, PH + 2.6, 0.08); line(x0 + w, zb, x0 + w, zb + d, PH, PH + 2.6, 0.08)
  }
  // ---- name boards on two posts ----
  for (const x of spec.boards) {
    for (const dx of [-1.0, 1.0]) { steel.push(cyl(0.04, 3.0, [x + dx, PH + 1.5, -BACK + 0.5], C_FRAME, 8)); collide(x + dx, -BACK + 0.5, 0.1) }
    steel.push(box(2.5, 0.46, 0.04, [x, PH + 2.72, -BACK + 0.5], C_FRAME))
    faces.push(place(signs.face(name, 2.44, 0.42), [x, PH + 2.72, -BACK + 0.523]), place(signs.face(name, 2.44, 0.42), [x, PH + 2.72, -BACK + 0.477], [0, Math.PI, 0]))
  }
  // ---- lamps ----
  for (const x of spec.lamps) {
    const z = -BACK + 0.4
    steel.push(cyl(0.055, 4.6, [x, PH + 2.3, z], 0x8b9396, 8, null, 0.04), rod([x, PH + 4.55, z], [x, PH + 4.62, z + 0.9], 0.03, 0x8b9396, 6), box(0.5, 0.06, 0.22, [x, PH + 4.62, z + 1.05], 0x2c2f31))
    lamps.push(box(0.4, 0.012, 0.16, [x, PH + 4.585, z + 1.05], 0xffffff)); collide(x, z, 0.1)
  }
  // ---- benches, bins ----
  for (const x of spec.benches) {
    const z = -BACK + 0.6
    for (const dx of [-0.8, 0.8]) steel.push(box(0.05, 0.42, 0.42, [x + dx, PH + 0.21, z], C_FRAME))
    paintP.push(box(1.9, 0.04, 0.42, [x, PH + 0.45, z + 0.02], 0x6a4a2e), box(1.9, 0.30, 0.035, [x, PH + 0.75, z - 0.2], 0x6a4a2e)); collide(x, z, 0.5, 1.6)
  }
  for (const x of spec.bins ?? []) { const z = -BACK + 0.65; steel.push(cyl(0.2, 0.7, [x, PH + 0.5, z], 0x5c666a, 12), cyl(0.03, 0.9, [x - 0.25, PH + 0.45, z], C_FRAME, 6)); collide(x, z, 0.25, 1.6) }
  // ---- clock: double-faced, on a bracket from its own post, across the platform so it reads from both directions ----
  if (spec.clock !== undefined) {
    const x = spec.clock, z = -BACK + 0.4, zc2 = z + 0.75, y = PH + 3.15
    steel.push(cyl(0.05, 3.6, [x, PH + 1.8, z], C_FRAME, 8), rod([x, PH + 3.5, z], [x, PH + 3.5, zc2], 0.025, C_FRAME, 6), rod([x, PH + 3.5, zc2], [x, y + 0.33, zc2], 0.02, C_FRAME, 6))
    steel.push(place(cyl(0.36, 0.12, [0, 0, 0], 0x23272c, 24), [x, y, zc2], [0, 0, Math.PI / 2])); collide(x, z, 0.1)
    for (const sg of [-1, 1]) {
      faces.push(place(signs.face('clock', 0.66, 0.66), [x + sg * 0.062, y, zc2], [0, sg * Math.PI / 2, 0]))
      const hand = (len, w) => { const g = box(w, len, 0.004, [0, len / 2 - 0.04, 0], 0x111111); const m = mesh(g, M.paint, { cast: false }); m.matrixAutoUpdate = true; return m }
      const hub = new THREE.Group(), hour = hand(0.19, 0.03), minute = hand(0.28, 0.02)
      hub.add(hour, minute); hub.position.set(x + sg * 0.066, y, zc2); hub.rotation.y = sg * Math.PI / 2
      const holder = new THREE.Group(); holder.applyMatrix4(mtx); holder.add(hub); holder.updateMatrixWorld(true); group.add(holder)
      ctx.cull(holder, ...world(x, zc2), 1, 150)
      shared.clocks.push({ hour, minute, sign: 1 })
    }
  }
  // ---- Tannwald: cycle rack with a sign ----
  if (spec.cycle !== undefined) {
    const x0 = spec.cycle, z = -BACK + 1.0
    for (let i = 0; i < 6; i++) { const x = x0 + i * 0.75; steel.push(rod([x, PH, z - 0.4], [x, PH + 0.8, z - 0.4], 0.022, 0x9aa0a2, 6), rod([x, PH + 0.8, z - 0.4], [x, PH + 0.8, z + 0.4], 0.022, 0x9aa0a2, 6), rod([x, PH + 0.8, z + 0.4], [x, PH, z + 0.4], 0.022, 0x9aa0a2, 6)) }
    steel.push(cyl(0.03, 2.3, [x0 - 0.7, PH + 1.15, z - 0.45], C_FRAME, 6), box(0.42, 0.42, 0.02, [x0 - 0.7, PH + 2.1, z - 0.42], C_FRAME))
    faces.push(place(signs.face('rad', 0.4, 0.4), [x0 - 0.7, PH + 2.1, z - 0.405]))
    line(x0, z, x0 + 3.75, z, PH, PH + 0.9, 0.4)
  }
  // ---- Hirschsee: map board and signpost by the gap to the lakeside path ----
  if (spec.map !== undefined) {
    const x = spec.map, z = -BACK + 0.45
    for (const dx of [-0.75, 0.75]) timber.push(tint(box(0.12, 2.3, 0.12, [x + dx, PH + 1.15, z], 0xffffff, null, 2), T_TIMBER_DARK))
    timber.push(tint(box(1.7, 1.2, 0.05, [x, PH + 1.55, z], 0xffffff, null, 2), T_TIMBER), tint(place(box(1.9, 0.05, 0.4, [0, 0, 0], 0xffffff, null, 2), [x, PH + 2.3, z], [0.25, 0, 0]), T_TIMBER_DARK))
    faces.push(place(signs.face('map', 1.5, 1.1), [x, PH + 1.55, z + 0.03])); line(x - 0.8, z, x + 0.8, z, PH, PH + 2.3, 0.1)
  }
  if (spec.signpost !== undefined) {
    const x = spec.signpost + 0.6, z = -BACK + 0.45
    steel.push(cyl(0.035, 2.6, [x, PH + 1.3, z], 0x8b9396, 8)); collide(x, z, 0.08)
    faces.push(place(signs.face('wander', 0.9, 0.19), [x - 0.42, PH + 2.35, z + 0.04], [0, Math.PI, 0]), place(signs.face('wander', 0.9, 0.19), [x - 0.42, PH + 2.35, z - 0.04]).scale(1, 1, 1))
  }
  // ---- Rabenhalde: request stop board ----
  if (spec.bedarf !== undefined) {
    const x = spec.bedarf, z = -BACK + 0.45
    steel.push(cyl(0.035, 2.4, [x, PH + 1.2, z], 0x8b9396, 8), box(1.1, 0.34, 0.02, [x, PH + 2.0, z + 0.04], C_FRAME)); collide(x, z, 0.08)
    faces.push(place(signs.face('bedarf', 1.06, 0.3), [x, PH + 2.0, z + 0.052]))
  }

  // ---- floors: the platform top ----
  const axis = Math.abs(c) > 0.9995 || Math.abs(sn) > 0.9995
  if (axis) { const [ax, az] = world(0, zc - 0.01), [bx, bz] = world(LEN, zc - 0.01); stripFloors(ctx.floors, ax, az, bx, bz, depth - 0.2, PH) }
  else {
    // a row of axis-aligned tiles that stay inside the (rotated) platform
    const step = 0.8
    const xw0 = Math.min(world(0, -EDGE)[0], world(0, -BACK)[0], world(LEN, -EDGE)[0], world(LEN, -BACK)[0]), xw1 = Math.max(world(0, -EDGE)[0], world(0, -BACK)[0], world(LEN, -EDGE)[0], world(LEN, -BACK)[0])
    const inside = (wx, wz) => { const dx = wx - p0.x, dz = wz - p0.z, lx = dx * c + dz * sn, lz = -dx * sn + dz * c; return lx >= 0 && lx <= LEN && lz <= -EDGE && lz >= -BACK + 0.2 }
    for (let wx = xw0; wx < xw1; wx += step) {
      let lo = Infinity, hi = -Infinity
      const lx0 = (wx + step / 2 - p0.x + sn * zc) / c, zmid = p0.z + sn * lx0 + c * zc
      for (let wz = zmid - 5; wz <= zmid + 5; wz += 0.05) if (inside(wx, wz) && inside(wx + step, wz)) { lo = Math.min(lo, wz); hi = Math.max(hi, wz) }
      if (hi - lo > 0.3) ctx.floors.push({ min: [wx, lo], max: [wx + step, hi], y: PH })
    }
  }
  // the platform front is a wall for anyone on the track side
  line(0, -EDGE - 0.1, LEN, -EDGE - 0.1, -0.6, PH - 0.25, 0.1)

  const [cx, cz] = world(LEN / 2, zc), R = LEN / 2 + 12
  const add = (list, mat, n, o = {}, far = 1400) => { if (!list.length) return; const g = merge(list); g.applyMatrix4(mtx); const m = mesh(g, mat, { name: `${st.id}-${n}`, ...o }); ctx.cull(m, cx, cz, R, far); group.add(m) }
  add(pav, M.pavers, 'paving'); add(gravel, M.ballast, 'gravel'); add(conc, M.slab, 'edge'); add(wall, M.wall, 'walls'); add(steel, M.steel, 'steel', {}, 900); add(paintP, M.paint, 'painted', {}, 900)
  add(timber, M.timber, 'timber', {}, 900); add(roof, M.corrugated, 'roof', {}, 900)
  add(glass, M.glass, 'glass', { cast: false, receive: false }, 500); add(faces, signs.material, 'signs', { cast: false }, 700); add(lamps, shared.lampMat, 'lamps', { cast: false, receive: false }, 1400)
  add(tact, shared.tactMat, 'tactile', { cast: false }, 500)
  const free = spec.freeBack ? spec.freeBack.map(x => world(x, -BACK)) : null
  return { s0: st.s0, s1: st.s1, side: st.side, top: PH, edgeOffset: PLATFORM.edge, backOffset: BACK, rampLength: rl, freeBack: free, freeBackLocal: spec.freeBack ?? null, frame: { x: p0.x, z: p0.z, heading: h0 } }
}
