// The tunnels (TUNNELS in sim/track.js): for each one a horseshoe bore following the track centre line (6.5 m wide,
// 7.5 m high over rail top, concrete lining cast in 10 m blocks, walkway with handrail on the left, refuge niches,
// emergency lamps and escape-route signs every 50 m, cable duct and cables on the right) and a portal wall
// (14 m wide, 9.5 m over rail top, wing walls, name board) square to the track exactly at s0 and s1.
// Nothing inside is lit by the sky: see tunnelize() in materials.js and the `day` attribute.
import * as THREE from 'three'
import { TUNNELS } from '../../sim/track.js'
import { pose, sList, stations, dayOfDepth, withInstanceDay } from './trackwork.js'
import { merge, box, mesh, paint, place, tint, sweep, instanced, poseMatrix, lineColliders, quad } from './util.js'

export const BORE = { hw: 3.25, spring: 4.25, crown: 7.5, floor: -0.58, walkTop: 0.25, walkEdge: -2.15, ductEdge: 2.5, ductTop: -0.05, nicheTop: 2.45, nicheDepth: 0.9, nicheHalf: 1.0 }
const UV = 3                                         // metres per repeat of the lining texture
const C_LINING = [0.78, 0.755, 0.71], C_WALK = [0.9, 0.88, 0.84], C_INVERT = [0.42, 0.38, 0.33]

function horseshoe(hw, spring, floor, n = 20) { // points in (z, y), from bottom right over the crown to bottom left
  const pts = [[hw, floor], [hw, spring]]
  for (let i = 1; i < n; i++) { const a = Math.PI * i / n; pts.push([hw * Math.cos(a), spring + hw * Math.sin(a)]) }
  pts.push([-hw, spring], [-hw, floor])
  return pts
}
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f]

/** Profile strips of the bore (x to the right of increasing s, y up; u in metres / UV). */
function boreStrips() {
  const B = BORE, N = 18, main = []
  let u = 0, last = null
  const push = (x, y, c) => { if (last) u += Math.hypot(x - last[0], y - last[1]); last = [x, y]; main.push([x, y, u / UV, c]) }
  push(-B.hw, B.nicheTop, C_LINING); push(-B.hw, B.spring, C_LINING)
  for (let i = 1; i < N; i++) { const a = Math.PI - Math.PI * i / N, soot = 1 - 0.42 * Math.max(0, Math.sin(a)) ** 6; push(B.hw * Math.cos(a), B.spring + B.hw * Math.sin(a), shade(C_LINING, soot)) }
  push(B.hw, B.spring, C_LINING); push(B.hw, 1.2, shade(C_LINING, 0.95)); push(B.hw, B.ductTop, shade(C_LINING, 0.72))
  const tube = (cx, cy, r, c) => { const p = []; for (let i = 0; i <= 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a), 0, c]) } return p }
  const strips = [
    main,
    [[-B.hw, B.walkTop, 0, C_WALK], [B.walkEdge, B.walkTop, 1.1 / UV, C_WALK]],                                          // walkway (duct covers)
    [[B.walkEdge, B.walkTop, 0, shade(C_LINING, 0.9)], [B.walkEdge, B.floor, 0.85 / UV, shade(C_LINING, 0.6)]],          // its face
    [[B.walkEdge, B.floor, 0, C_INVERT], [B.ductEdge, B.floor, 4.65 / UV, C_INVERT]],                                    // invert under the ballast
    [[B.ductEdge, B.floor, 0, shade(C_LINING, 0.6)], [B.ductEdge, B.ductTop, 0.55 / UV, shade(C_LINING, 0.85)]],         // cable duct on the right
    [[B.ductEdge, B.ductTop, 0, C_WALK], [B.hw, B.ductTop, 0.75 / UV, C_WALK]],
    tube(-B.hw + 0.10, 1.15, 0.024, [0.55, 0.57, 0.6]),                                                                  // handrail
    tube(B.hw - 0.05, 2.10, 0.032, [0.05, 0.05, 0.05]), tube(B.hw - 0.05, 2.22, 0.026, [0.05, 0.05, 0.05]), tube(B.hw - 0.05, 2.33, 0.022, [0.09, 0.07, 0.05]),   // cables on hangers
    tube(-B.hw + 0.06, 3.55, 0.024, [0.06, 0.06, 0.06]),                                                                 // radio cable
  ]
  const lower = [[[-B.hw, B.walkTop, 0, shade(C_LINING, 0.8)], [-B.hw, B.nicheTop, 2.2 / UV, C_LINING]]]               // left wall beside the walkway: broken at the niches
  return { strips, lower }
}

/** Set the per-vertex daylight of a swept geometry from its stations (same vertex order as sweep()). */
function dayFromStations(g, strips, st, depthOf) {
  const a = new Float32Array(g.attributes.position.count)
  let o = 0, any = false
  for (const strip of strips) for (let i = 0; i < st.length; i++) { const d = dayOfDepth(depthOf(st[i].s)); if (d > 0) any = true; for (let j = 0; j < strip.length; j++) a[o++] = d }
  if (any) g.setAttribute('day', new THREE.BufferAttribute(a, 1))
  return g
}

export function buildTunnels(ctx) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'tunnels'
  const B = BORE, { strips, lower } = boreStrips()
  const info = { section: { halfWidth: B.hw, crown: B.crown, floor: B.floor, walkwaySide: -1 }, portals: [] }

  // shared small things
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, fog: false })
  // a ring joint between two lining blocks: a narrow darker band standing 12 mm proud, round walls and vault
  const ringGeo = (() => {
    const pts = []
    pts.push([-B.hw, B.walkTop], [-B.hw, B.spring]); for (let i = 1; i < 18; i++) { const a = Math.PI - Math.PI * i / 18; pts.push([B.hw * Math.cos(a), B.spring + B.hw * Math.sin(a)]) } pts.push([B.hw, B.spring], [B.hw, B.ductTop])
    const st = [{ x: 0, z: -0.035, rx: 0, rz: 0, v: 0 }, { x: 0, z: 0.035, rx: 0, rz: 0, v: 0.02 }]
    // sweep() works in (right, up) across a station heading: build it by hand along local X instead
    const pos = [], col = [], uv = [], nor = [], idx = []
    let u = 0
    pts.forEach((p, j) => {
      if (j) u += Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1])
      const len = Math.hypot(p[0], p[1] - B.spring) || 1, inx = p[1] > B.spring ? -p[0] / len : -Math.sign(p[0]), iny = p[1] > B.spring ? -(p[1] - B.spring) / len : 0
      for (const x of [-0.035, 0.035]) { pos.push(x, p[1] + iny * 0.012, p[0] + inx * 0.012); nor.push(0, iny, inx); col.push(0.5, 0.48, 0.45); uv.push(x / UV, u / UV) }
    })
    for (let j = 0; j < pts.length - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    void st
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
    g.computeBoundingSphere(); g.computeBoundingBox()
    return g
  })()
  // a refuge niche in the left wall: back, sides, ceiling, floor, white edge marks on the wall beside it
  const nicheGeo = (() => {
    const z0 = -B.hw, z1 = -B.hw - B.nicheDepth, x0 = -B.nicheHalf, x1 = B.nicheHalf, y0 = B.walkTop, y1 = B.nicheTop, c = new THREE.Color().setRGB(...shade(C_LINING, 0.78)).getHex(), w = 0xffffff
    const parts = [
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c, [0, 0, 2 / UV, 2.2 / UV]),
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c, [0, 0, 0.9 / UV, 2.2 / UV]), quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c, [0, 0, 0.9 / UV, 2.2 / UV]),
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c, [0, 0, 2 / UV, 0.9 / UV]), quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c, [0, 0, 2 / UV, 0.9 / UV]),
    ]
    for (const x of [x0 - 0.09, x1 + 0.09]) parts.push(tint(quad([x - 0.07, y0 + 0.05, z0 + 0.008], [x + 0.07, y0 + 0.05, z0 + 0.008], [x + 0.07, y1, z0 + 0.008], [x - 0.07, y1, z0 + 0.008], w, [0, 0, 0.05, 0.7]), [1.5, 1.5, 1.45]))
    const g = merge(parts); g.computeBoundingSphere(); g.computeBoundingBox(); return g
  })()
  const lampGeo = merge([box(0.62, 0.13, 0.09, [0, 2.86, -B.hw + 0.06], 0xffffff)])
  const lampBodyGeo = merge([box(0.58, 0.15, 0.07, [0, 2.87, -B.hw + 0.036], 0x2c2f31), box(0.03, 0.4, 0.03, [0.33, 3.05, -B.hw + 0.02], 0x2c2f31)])

  for (const T of TUNNELS) {
    const len = T.s1 - T.s0, depthOf = (s) => Math.min(s - T.s0, T.s1 - s)
    const niches = []; for (let i = 0; 25 + 50 * i < len - 20; i++) niches.push(T.s0 + 25 + 50 * i)
    // the glow of the emergency lamps on the lining, baked per vertex
    const lampAt = niches.map(s => { const p = pose('main', s), rx = -Math.sin(p.h), rz = Math.cos(p.h); return [p.x - rx * (B.hw - 0.15), 2.86, p.z - rz * (B.hw - 0.15)] })
    const lampGlow = (g) => {
      const pos = g.attributes.position, a = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        let v = 0
        for (const L of lampAt) { const dx = x - L[0], dz = z - L[2]; if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue; const d2 = dx * dx + dz * dz + (y - L[1]) * (y - L[1]); v += 1.5 / (1 + d2 / 4) * Math.max(0, 1 - Math.sqrt(d2) / 14) }
        a[i] = v
      }
      g.setAttribute('lamp', new THREE.BufferAttribute(a, 1)); return g
    }
    const withNiches = (ss) => { const a = ss[0], b = ss[ss.length - 1], out = ss.slice(); for (const n of niches) for (const d of [-5, -2.2, 0, 2.2, 5]) if (n + d > a + 0.3 && n + d < b - 0.3) out.push(n + d); out.sort((p, q) => p - q); return out.filter((v, i) => i === 0 || v - out[i - 1] > 0.25) }
    // ---- lining, in chunks of about 150 m ----
    const nCh = Math.max(1, Math.round(len / 150))
    for (let c = 0; c < nCh; c++) {
      const a = T.s0 + len * c / nCh, b = T.s0 + len * (c + 1) / nCh
      const st = stations('main', withNiches(sList('main', a, b, 5, 3))); for (const q of st) q.v = q.s / UV
      const parts = [dayFromStations(sweep(strips, st, {}), strips, st, depthOf)]
      // the wall beside the walkway, between the niches
      const cuts = [a]; for (const n of niches) if (n + B.nicheHalf > a && n - B.nicheHalf < b) cuts.push(Math.max(a, n - B.nicheHalf), Math.min(b, n + B.nicheHalf)); cuts.push(b)
      for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.01) {
        const sl = stations('main', sList('main', cuts[i], cuts[i + 1], 5, 3)); for (const q of sl) q.v = q.s / UV
        parts.push(dayFromStations(sweep(lower, sl, {}), lower, sl, depthOf))
      }
      const m = mesh(lampGlow(merge(parts)), M.lining, { cast: false, name: 'tunnel-lining-' + T.id })
      m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere
      ctx.cull(m, bs.center.x, bs.center.z, bs.radius, 900); group.add(m)
    }
    // ---- ring joints every 10 m, niches, lamps, signs: instanced per ~300 m ----
    const groups = Math.max(1, Math.round(len / 300))
    for (let gI = 0; gI < groups; gI++) {
      const a = T.s0 + len * gI / groups, b = T.s0 + len * (gI + 1) / groups, mid = pose('main', (a + b) / 2), R = (b - a) / 2 + 10
      const rings = [], rdays = [], nm = [], ndays = [], faces = []
      for (let s = Math.ceil((a - T.s0 - 5) / 10) * 10 + 5 + T.s0; s < b; s += 10) { if (s < T.s0 + 1 || s > T.s1 - 1) continue; const p = pose('main', s); rings.push(poseMatrix(p.x, 0, p.z, p.h, new THREE.Matrix4())); rdays.push(dayOfDepth(depthOf(s))) }
      niches.forEach((s, i) => {
        if (s < a || s >= b) return
        const p = pose('main', s), mtx = poseMatrix(p.x, 0, p.z, p.h, new THREE.Matrix4())
        nm.push(mtx); ndays.push(dayOfDepth(depthOf(s)))
        const f = place(signs.face(`esc_${T.id}_${i}`, 1.0, 0.43), [1.95, 1.75, -B.hw + 0.02]); f.applyMatrix4(mtx); faces.push(f)
      })
      const add = (o, far = 700) => { ctx.cull(o, mid.x, mid.z, R, far); group.add(o) }
      if (rings.length) add(instanced(withInstanceDay(ringGeo, rdays), M.lining, rings, { name: 'tunnel-joints' }))
      if (nm.length) {
        add(instanced(withInstanceDay(nicheGeo, ndays), M.lining, nm, { name: 'tunnel-niches' }))
        add(instanced(lampGeo, lampMat, nm, { name: 'tunnel-lamps' }), 1200)
        add(instanced(lampBodyGeo, M.paintDark, nm, { name: 'tunnel-lamp-bodies' }), 300)
        add(mesh(merge(faces), signs.lit, { cast: false, receive: false, name: 'tunnel-signs' }), 400)
      }
    }
    // ---- portals ----
    const stone = T.id === 'kehr'
    for (const [s, sign] of [[T.s0, -1], [T.s1, 1]]) {                // sign: the direction of s that leads out
      const p = pose('main', s), hOut = sign > 0 ? p.h : p.h + Math.PI
      portal(p.x, p.z, hOut, T, stone)
      info.portals.push({ tunnel: T.id, s, x: p.x, z: p.z, outHeading: hOut, width: 14, top: 9.5, wallThickness: 1.2 })
      // nobody walks in: a wall across the bore 4 m inside
      const q = pose('main', s - sign * 4), rx = -Math.sin(q.h), rz = Math.cos(q.h)
      lineColliders(ctx.colliders, q.x - rx * 3.4, q.z - rz * 3.4, q.x + rx * 3.4, q.z + rz * 3.4, -0.6, 8, 0.25)
    }
  }

  /** Portal wall with collar, coping, wing walls and name board. Local frame: +X out of the hill, Z across. */
  function portal(px, pz, h, T, stone) {
    const mtx = poseMatrix(px, 0, pz, h, new THREE.Matrix4()), c = Math.cos(h), sn = Math.sin(h)
    const W = (x, z) => [px + c * x - sn * z, pz + sn * x + c * z]
    const top = 9.5, bot = -0.75, uvs = stone ? 2.5 : 2.7, T_WALL = stone ? [1.12, 1.08, 1.0] : [1.3, 1.12, 1.02]
    const scaleUV = (g) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / uvs, uv.getY(i) / uvs); return g }
    const wall = [], conc = []
    // outline with the opening notched out of the bottom edge
    const sh = new THREE.Shape([[7, bot], [7, top], [-7, top], [-7, bot], ...horseshoe(B.hw, B.spring, bot).reverse()].map(q => new THREE.Vector2(q[0], q[1])))
    const g = scaleUV(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false, curveSegments: 4 }))
    paint(g, 0xffffff); tint(g, T_WALL); place(g, [0, 0, 0], [0, -Math.PI / 2, 0]); wall.push(g)
    // collar of dressed stone / concrete round the opening, coping
    const ring = new THREE.Shape([...horseshoe(B.hw + 0.6, B.spring, bot), ...horseshoe(B.hw, B.spring, bot).reverse()].map(q => new THREE.Vector2(q[0], q[1])))
    const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.3, bevelEnabled: false, curveSegments: 4 })
    { const uv = rg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.7, uv.getY(i) / 2.7) }
    paint(rg, 0xffffff); tint(rg, [1.5, 1.38, 1.26]); place(rg, [0.3, 0, 0], [0, -Math.PI / 2, 0]); conc.push(rg)
    if (stone) for (let i = 0; i <= 12; i++) {                          // joints of the arch stones
      const a = Math.PI * i / 12, r0 = B.hw + 0.02, r1 = B.hw + 0.58
      conc.push(tint(box(0.012, 0.56, 0.03, [0.302, B.spring + (r0 + r1) / 2 * Math.sin(a), (r0 + r1) / 2 * Math.cos(a)], 0xffffff, [a - Math.PI / 2, 0, 0]), [0.5, 0.46, 0.4]))
    }
    conc.push(tint(box(1.8, 0.35, 14.7, [-0.5, top + 0.17, 0], 0xffffff, null, 2.7), [1.42, 1.3, 1.2]))
    // wing walls: outwards and forwards, stepping down
    for (const sg of [-1, 1]) {
      const a = [0, sg * 7], b = [9, sg * 11.5], wl = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0])
      const sh2 = new THREE.Shape([[0, bot], [wl, bot], [wl, 1.6], [0, top]].map(q => new THREE.Vector2(q[0], q[1])))
      const wg = scaleUV(new THREE.ExtrudeGeometry(sh2, { depth: 0.8, bevelEnabled: false }))
      paint(wg, 0xffffff); tint(wg, T_WALL); wg.translate(0, 0, -0.4); place(wg, [a[0], 0, a[1]], [0, -ang, 0]); wall.push(wg)
      // coping stones following the slope
      const slope = Math.atan2(top - 1.6, wl), cl = Math.hypot(wl, top - 1.6)
      const cg = tint(box(cl + 0.2, 0.22, 1.0, [0, 0, 0], 0xffffff, null, 2.7), [1.42, 1.3, 1.2]); place(cg, [wl / 2, (top + 1.6) / 2 + 0.1, 0], [0, 0, -slope]); place(cg, [a[0], 0, a[1]], [0, -ang, 0]); conc.push(cg)
      const [ax, az] = W(a[0], a[1]), [bx, bz] = W(b[0], b[1])
      lineColliders(ctx.colliders, ax, az, bx, bz, -0.6, 4, 0.4)
      const [cx, cz] = W(-0.6, sg * B.hw), [dx, dz] = W(-0.6, sg * 7)
      lineColliders(ctx.colliders, cx, cz, dx, dz, -0.6, 9.5, 0.6)
    }
    const wm = merge(wall); wm.applyMatrix4(mtx)
    const cm = merge(conc); cm.applyMatrix4(mtx)
    const m1 = mesh(wm, stone ? M.masonry : M.wall, { name: 'portal-wall-' + T.id }), m2 = mesh(cm, M.wall, { name: 'portal-collar-' + T.id })
    ctx.cull(m1, px, pz, 16, 3500); ctx.cull(m2, px, pz, 16, 3500); group.add(m1, m2)
    // name board over the crown
    const nb = merge([place(signs.face('tn_' + T.id, 5.6, 0.7), [0.34, 8.72, 0], [0, Math.PI / 2, 0])]); nb.applyMatrix4(mtx)
    const bb = merge([box(0.04, 0.78, 5.68, [0.315, 8.72, 0], 0x8d9294)]); bb.applyMatrix4(mtx)
    const m3 = mesh(nb, signs.material, { cast: false, name: 'portal-name-' + T.id }), m4 = mesh(bb, M.steel, { cast: false, name: 'portal-name-back' })
    ctx.cull(m3, px, pz, 4, 500); ctx.cull(m4, px, pz, 4, 500); group.add(m3, m4)
  }
  return { group, info }
}
