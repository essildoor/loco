// The one place that says which sites are built, in which order and with which seeds: used by createScenery() for the
// real thing and by layout.js for the footprints (a dry run on flat ground). Positions in plan must never depend on
// the height of the ground, or the two would differ: heights only set y.
import { PLAN } from '../plan.js'
import { Site } from './site.js'
import { buildVillage } from './village.js'
import { buildLindenhof, buildSonnhof, buildSawmill, buildChapel, buildForsthaus, buildBoathouse } from './country.js'
import { buildLineside, powerLine } from './lineside.js'

export const BUILDERS = [
  ['hirschbach', 'village', (S, p) => { const info = buildVillage(S, p); powerLine(S); return info }],
  ['boathouse', 'lake shore', (S) => buildBoathouse(S)],
  ['lindenhof', 'Lindenhof', (S) => buildLindenhof(S)],
  ['sonnhof', 'Sonnhof', (S) => buildSonnhof(S)],
  ['saegewerk', 'sawmill', (S) => buildSawmill(S)],
  ['chapel', 'chapel', (S) => buildChapel(S)],
  ['forsthaus', "forester's lodge", (S) => buildForsthaus(S)],
]

/**
 * Build every site: yields each Site when it is done (S.label, S.buildInfo set; S.failed if its builder threw).
 * gh = ground height function; dry = write no geometry (only what stands where is wanted).
 */
export function* sitesInOrder(gh, dry = false) {
  for (const [k, [id, label, fn]] of BUILDERS.entries()) {
    const p = PLAN.sites.find(s => s.id === id); if (!p) continue
    const S = new Site(id, p.x, p.z, p.radius, gh, 1000 + k * 77, dry)
    S.label = label; S.step = k / (BUILDERS.length + 1)
    try { S.buildInfo = fn(S, p) } catch (e) { if (!dry) console.error('scenery: site failed', id, e); S.failed = true }
    yield S
  }
  const minis = []
  try { buildLineside((id, x, z, r) => { const S = new Site(id, x, z, r, gh, 5000 + minis.length * 31, dry); S.label = 'along the line'; S.step = BUILDERS.length / (BUILDERS.length + 1); minis.push(S); return S }, gh) }
  catch (e) { if (!dry) console.error('scenery: lineside failed', e) }
  yield* minis
}

/** The solid footprints a built site reports (kit.js rectColliders), thin things left out. */
export function footprintsOf(S) {
  const out = []
  for (const [x, z, h, hx, hz] of S.colliders.rects ?? []) if (Math.min(hx, hz) >= 0.45) out.push({ site: S.id, x, z, ax: Math.cos(h), az: Math.sin(h), hx, hz })
  return out
}
