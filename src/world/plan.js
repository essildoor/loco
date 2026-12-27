// The scenery plan: what stands where along the loop. One table, so the terrain (landscape), the structures on the
// track (railway) and the buildings (scenery) are built in the same places. Positions are derived from the track.
// The line is level (rail top y = 0): valleys are carved below it, ridges and rock walls stand above it.
import { trackPose, TUNNELS, BRIDGES, GALLERIES, CROSSINGS, STATIONS, HALT_END_S, JUNCTION_S } from '../sim/track.js'

/** World point beside the main line: side +1 = right of increasing s, -1 = left; off = metres from the centre line. */
export function beside(s, side = 0, off = 0) {
  const p = trackPose('main', s)
  return { x: p.x - Math.sin(p.h) * side * off, z: p.z + Math.cos(p.h) * side * off, h: p.h, s }
}
const mid = o => beside((o.s0 + o.s1) / 2)

const bridge = BRIDGES.find(b => b.id === 'wildbach'), viaduct = BRIDGES.find(b => b.id === 'viaduct')
const bm = mid(bridge), vm = mid(viaduct)

export const PLAN = {
  /** The river Wildbach: flows from the northern mountains south through the gorge under the truss bridge, on under
   *  the stone viaduct of the return side, and out of the map to the south. Centre line (x, z); bed about 25 m wide. */
  river: {
    name: 'Wildbach',
    path: [[bm.x - 190, bm.z - 900], [bm.x - 90, bm.z - 480], [bm.x - 20, bm.z - 180], [bm.x, bm.z], [bm.x + 35, bm.z + 260],
      [(bm.x + vm.x) / 2 + 30, (bm.z + vm.z) / 2 + 60], [vm.x, vm.z], [vm.x - 40, vm.z + 300], [vm.x - 150, vm.z + 800]],
    levelAtBridge: bridge.water, levelAtViaduct: viaduct.water, gorgeWidthAtRail: 130, valleyWidthAtViaduct: 170,
  },
  /** The lake Hirschsee, inside the east curve (the line runs round its north, east and south shores). */
  lake: { name: 'Hirschsee', x: 5415, z: 268, radius: 420, level: -3.5 },   // shore about 80 m inside the line all round (was 330: the lake was a thin strip from the cab)
  /** Rock passage on the 450 m curve: a ledge. Rock wall on the right (south, outside of the curve) 18 - 30 m high,
   *  the ground falling away on the left (north) to a valley view. The rockfall gallery stands in the middle of it. */
  rockPassage: { name: 'Felsenenge', s0: 3040, s1: 3530, wallSide: 1, dropSide: -1, gallery: GALLERIES[0] },
  /** A forested ridge the Rabenstein tunnel goes through: at least 14 m of ground over the rail between its portals. */
  ridge: { tunnel: TUNNELS[0] },
  /** Sites with buildings. Each gets a level pad of that radius (no trees on it), at the height the terrain has there. */
  sites: [
    { id: 'lindenhof', kind: 'farm', name: 'Lindenhof', ...beside(1650, -1, 85), radius: 55,
      note: 'dairy farm on a meadow: farmhouse, barn, cowshed, dung heap, tractor, pasture with fence and cows towards the line' },
    { id: 'saegewerk', kind: 'sawmill', name: 'Saegewerk', ...beside(2440, 1, 75), radius: 50,
      note: 'small sawmill at the level crossing: open shed with a saw, stacks of logs and sawn timber, a timber truck, the forest road' },
    { id: 'hirschbach', kind: 'village', name: 'Hirschbach', ...beside(HALT_END_S - 135, -1, 105), radius: 140,
      note: 'mountain village behind the halt: church with a steeple, inn, 25 - 30 houses with steep roofs, a small station building on the platform side, main street to the level crossing east of the halt and on to the lake' },
    { id: 'boathouse', kind: 'lakeside', name: 'Boathouse', x: 5415 - 120, z: 268 - 420 - 8, radius: 25,
      note: 'boathouse, jetty and rowing boats on the north shore of the lake, reached by the road from the village crossing' },
    { id: 'chapel', kind: 'chapel', name: 'Seekapelle', ...beside(8200, -1, 130), radius: 18, knoll: 12,
      note: 'small white chapel on a grassy knoll above the line, south of the lake' },
    { id: 'sonnhof', kind: 'farm', name: 'Sonnhof', ...beside(10000, -1, 95), radius: 60,
      note: 'hill farm: farmhouse with wooden balcony, barn, orchard, hay meadow with bales, a field track to the line' },
    { id: 'forsthaus', kind: 'lodge', name: 'Forsthaus', ...beside(12630, -1, 65), radius: 22,
      note: "forester's lodge in a clearing: log house, woodpile, a feeding rack, a parked off-roader, a pond beside it" },
  ],
  /** Stations: each needs level ground on its platform side out to 14 m from the track centre along s0 - 10 ... s1 + 10. */
  stations: STATIONS.map(t => ({ ...t, ...beside((t.s0 + t.s1) / 2, t.side, 5) })),
  crossings: CROSSINGS.map(c => ({ ...c, ...beside(c.s) })),
  /** Open country: meadows and fields (few or no trees), as [s0, s1, side, depth in metres from the line]. */
  open: [[1480, 1860, -1, 220], [1480, 1800, 1, 90], [5500, 6150, -1, 60], [7900, 8480, 1, 120], [9750, 10230, -1, 260], [10480, 10900, 1, 200], [10480, 10900, -1, 140]],
  junctionS: JUNCTION_S,
}
