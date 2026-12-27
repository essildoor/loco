// Tunnel portal at the west end of the main line (x = -600): concrete portal wall with wing walls, a horseshoe bore
// 6.5 m wide and 7.5 m high over rail top running 80 m into the hill, closed black at the end.
import * as THREE from 'three'
import { merge, box, mesh, paint, place, quadFacing } from './util.js'

const X0 = -600, BORE_L = 80, HW = 3.25, SPRING = 4.25, FLOOR = -0.78

function horseshoe(hw, spring, floor, n = 20) { // points counter-clockwise in (z, y), starting bottom right
  const pts = [[hw, floor], [hw, spring]]
  for (let i = 1; i < n; i++) { const a = Math.PI * i / n; pts.push([hw * Math.cos(a), spring + hw * Math.sin(a)]) }
  pts.push([-hw, spring], [-hw, floor])
  return pts
}

export function buildTunnel(ctx) {
  const { M } = ctx
  const group = new THREE.Group(); group.name = 'tunnel'
  const tint = (g, t) => { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, t[0], t[1], t[2]); return g }
  const WALL = [1.3, 1.12, 1.02]
  // portal wall: 14 m wide, 9.5 m high, 1.2 m thick, with the opening
  {
    const W = 7, top = 9.0, bot = -0.75
    // outline with the opening notched out of the bottom edge (no hole: the opening reaches the ground)
    const sh = new THREE.Shape([[W, bot], [W, top], [-W, top], [-W, bot], ...horseshoe(HW, SPRING, bot).reverse()].map(p => new THREE.Vector2(p[0], p[1])))
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false, curveSegments: 4 })
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.7, uv.getY(i) / 2.7)
    paint(g, 0xffffff); tint(g, WALL)
    // shape plane (x = z-world, y) extruded along +z-local -> rotate so the depth runs towards -X (into the hill)
    place(g, [X0, 0, 0], [0, -Math.PI / 2, 0])
    const parts = [g]
    // collar round the opening and a coping on top
    const ring = new THREE.Shape([...horseshoe(HW + 0.55, SPRING, bot), ...horseshoe(HW, SPRING, bot).reverse()].map(p => new THREE.Vector2(p[0], p[1])))
    const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.25, bevelEnabled: false, curveSegments: 4 })
    const ruv = rg.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getX(i) / 2.7, ruv.getY(i) / 2.7)
    paint(rg, 0xffffff); tint(rg, [1.45, 1.32, 1.22]); place(rg, [X0 + 0.25, 0, 0], [0, -Math.PI / 2, 0]); parts.push(rg)
    parts.push(tint(box(1.7, 0.35, 14.6, [X0 - 0.55, top + 0.17, 0], 0xffffff, null, 2.7), [1.4, 1.28, 1.2]))
    // year stone over the crown
    parts.push(tint(box(0.12, 0.6, 1.6, [X0 + 0.06, 8.25, 0], 0xffffff, null, 2.7), [1.2, 1.18, 1.12]))
    // wing walls: from the portal's edges outwards and forwards, stepping down
    for (const sg of [-1, 1]) {
      const a = [X0, sg * 7], b = [X0 + 9, sg * 11.5], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0])
      const sh2 = new THREE.Shape([[0, bot], [len, bot], [len, 1.6], [0, top]].map(p => new THREE.Vector2(p[0], p[1])))
      const wg = new THREE.ExtrudeGeometry(sh2, { depth: 0.8, bevelEnabled: false })
      const wuv = wg.attributes.uv; for (let i = 0; i < wuv.count; i++) wuv.setXY(i, wuv.getX(i) / 2.7, wuv.getY(i) / 2.7)
      paint(wg, 0xffffff); tint(wg, WALL)
      wg.translate(0, 0, -0.4)
      place(wg, [a[0], 0, a[1]], [0, -ang, 0]); parts.push(wg)
      for (let i = 0; i < 6; i++) { const t0 = i / 6, t1 = (i + 1) / 6; ctx.colliders.push({ min: [Math.min(a[0] + (b[0] - a[0]) * t0, a[0] + (b[0] - a[0]) * t1) - 0.3, -0.6, Math.min(a[1] + (b[1] - a[1]) * t0, a[1] + (b[1] - a[1]) * t1) - 0.3], max: [Math.max(a[0] + (b[0] - a[0]) * t0, a[0] + (b[0] - a[0]) * t1) + 0.3, 2, Math.max(a[1] + (b[1] - a[1]) * t0, a[1] + (b[1] - a[1]) * t1) + 0.3] }) }
      ctx.colliders.push({ min: [X0 - 1.2, -0.6, sg > 0 ? HW : -7], max: [X0 + 0.1, 9, sg > 0 ? 7 : -HW] })
    }
    group.add(mesh(merge(parts), M.wall, { name: 'tunnel-portal' }))
  }
  // bore: unlit lining that fades to black, black end wall, and a few dark veils so the track inside goes dark too
  {
    const prof = horseshoe(HW, SPRING, FLOOR, 16), xs = [0, -3, -8, -16, -28, -45, -BORE_L], sh = [0.16, 0.10, 0.05, 0.02, 0.008, 0.0, 0.0]
    const pos = [], col = [], uv = [], idx = []
    let run = 0
    const cum = [0]; for (let j = 1; j < prof.length; j++) { run += Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]); cum.push(run) }
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < prof.length; j++) { pos.push(X0 + xs[i], prof[j][1], prof[j][0]); col.push(sh[i], sh[i] * 0.97, sh[i] * 0.92); uv.push(xs[i] / 2.7, cum[j] / 2.7) }
    const n = prof.length
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    const lining = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: M.wall.map, vertexColors: true, side: THREE.DoubleSide }))
    lining.name = 'tunnel-lining'; lining.matrixAutoUpdate = false; group.add(lining)
    const endSh = new THREE.ShapeGeometry(new THREE.Shape(horseshoe(HW + 0.05, SPRING, FLOOR - 0.05).map(p => new THREE.Vector2(p[0], p[1]))))
    place(endSh, [X0 - BORE_L, 0, 0], [0, -Math.PI / 2, 0])
    const end = new THREE.Mesh(endSh, new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide })); end.matrixAutoUpdate = false; end.name = 'tunnel-end'; group.add(end)
    const veilMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide })
    for (const dx of [-1.6, -5, -10, -17, -27, -40, -58]) {
      const vg = new THREE.ShapeGeometry(new THREE.Shape(horseshoe(HW - 0.02, SPRING, FLOOR).map(p => new THREE.Vector2(p[0], p[1]))))
      place(vg, [X0 + dx, 0, 0], [0, -Math.PI / 2, 0])
      const v = new THREE.Mesh(vg, veilMat); v.matrixAutoUpdate = false; v.renderOrder = 5; v.name = 'tunnel-veil'; group.add(v)
    }
  }
  return { group }
}
