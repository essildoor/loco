// The layout of the human landscape, for everybody: site frames, the road network, clearings (layout-core.js) and what
// stands where: FOOTPRINTS and builtDistance(x, z), the "built" mask for the terrain builder.
//
// The footprints are not a table that somebody has to keep: when this module is imported the site builders run once
// "dry" (the same code and the same seeded choices as the real build, on flat ground, writing no geometry) and every
// solid thing they stand on the ground reports its oriented rectangle. So the mask cannot differ from the scenery.
// No DOM is needed; three.js is imported (by the builders) but nothing is rendered. Takes about 0.1 s, once.
export * from './layout-core.js'
import { roadDistance } from './layout-core.js'
import { sitesInOrder, footprintsOf } from './built.js'

/**
 * Every building and solid structure as an oriented rectangle in the world: { site, x, z, ax, az (unit axis of the hx
 * side), hx, hz (half sizes) }: houses, outbuildings, church (nave, tower, choir), inn, station building, barns, sheds,
 * stacks, heaps, the fountain, parked vehicles. Thin things (walls, fences, signs) and trees are left out.
 */
export const FOOTPRINTS = []
for (const S of sitesInOrder(() => 0, true)) for (const f of footprintsOf(S)) FOOTPRINTS.push(f)

const CELL = 24, grid = new Map()
for (const f of FOOTPRINTS) {
  const ex = Math.abs(f.ax) * f.hx + Math.abs(f.az) * f.hz + 30, ez = Math.abs(f.az) * f.hx + Math.abs(f.ax) * f.hz + 30
  const x0 = Math.floor((f.x - ex) / CELL), x1 = Math.floor((f.x + ex) / CELL), z0 = Math.floor((f.z - ez) / CELL), z1 = Math.floor((f.z + ez) / CELL)
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const k = cx * 100003 + cz; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(f) }
}
/**
 * Distance (m) from a world point to the nearest road, paved area OR building / structure footprint (negative or 0
 * inside one; 30 = nothing within reach). Allocation free, for the terrain builder: no grass at or below ~0.6, no
 * shrubs below ~1.5, no tree trunks below ~4 (crowns over roofs: more).
 */
export function builtDistance(x, z) {
  let best = roadDistance(x, z)
  const l = grid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL))
  if (!l) return best
  for (let i = 0; i < l.length; i++) {
    const f = l[i], dx = x - f.x, dz = z - f.z
    const a = Math.abs(dx * f.ax + dz * f.az) - f.hx, c = Math.abs(dz * f.ax - dx * f.az) - f.hz
    const d = a > 0 && c > 0 ? Math.hypot(a, c) : (a > c ? a : c)
    if (d < best) best = d
  }
  return best
}
