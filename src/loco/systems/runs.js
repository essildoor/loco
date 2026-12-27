// The connecting runs (cables and pipes), built from the route table in layout.js: one merged part per function.
import * as THREE from 'three'
import { PB, C } from './build.js'
import { ROUTES } from './layout.js'

export function buildRuns(ctx) {
  const root = new THREE.Group(); root.name = 'runs'
  const byPart = new Map()
  for (const id in ROUTES) {
    const r = ROUTES[id]
    if (!byPart.has(r.part)) byPart.set(r.part, { sys: r.sys, b: new PB(ctx.mats) })
    const b = byPart.get(r.part).b
    b.tube(r.mat, C[r.col], r.pts, r.r, r.bend ?? Math.max(0.05, r.r * 3), r.r > 0.03 ? 10 : 6, r.bundle || null)
    // end fittings: flanges on oil pipes, lugs on power cables, unions on air pipes
    for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) {
      const n = r.pts.length, o = e === r.pts[0] ? r.pts[1] : r.pts[n - 2]
      const ax = Math.abs(e[0] - o[0]) > Math.abs(e[1] - o[1]) ? (Math.abs(e[0] - o[0]) > Math.abs(e[2] - o[2]) ? 'x' : 'z') : (Math.abs(e[1] - o[1]) > Math.abs(e[2] - o[2]) ? 'y' : 'z')
      if (r.part === 'oilPipes') b.cyl('m', C.steel, r.r * 1.7, 0.016, ax, e[0], e[1], e[2], 12)
      else if (r.sys === 'air') b.cyl('m', C.brass, r.r * 1.5, 0.03, ax, e[0], e[1], e[2], 6)
      else if (r.part === 'hvCable') { b.cyl('r', C.black, r.r * 1.5, 0.12, ax, e[0], e[1], e[2], 10) }
    }
  }
  for (const [part, { sys, b }] of byPart) root.add(b.build(part, sys))
  return root
}
