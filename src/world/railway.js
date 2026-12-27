// The railway: track, turnout, catenary, depot, line furniture, tunnels, bridges, gallery, stations, level crossings.
// Everything from the formation (y = -0.60) up; rail top is y = 0. German / central European practice.
// The main line is a closed loop (s wraps at MAIN_LENGTH = s 0, the north portal of the turning tunnel).
//
// ASSUMPTION: TURNOUT.toeS (main s = 612) is read as the front joint of the turnout (Weichenanfang). The switch
//   blade tips lie at the tangent point of the 300 m curve, which the layout puts at the junction J (main s = 600):
//   that is where the vehicle path really diverges, so that is where the blades are.
// ASSUMPTION: the depot buffer beam face stands at spur s = 0; the rails run on 2.4 m behind it.
// ASSUMPTION: the shed is a through shed (the depot road runs out of its west end to the buffer stop at spur s = 0).
import * as THREE from 'three'
import { MAIN_LENGTH, SPUR_LENGTH, JUNCTION_S, TUNNELS, BRIDGES } from '../sim/track.js'
import { createMaterials } from './railway/materials.js'
import { buildPlainTrack, updateTrackLod, RAIL_L, pose } from './railway/trackwork.js'
import { createSigns } from './railway/signs.js'
import { buildTurnout } from './railway/turnout.js'
import { buildCatenary } from './railway/catenary.js'
import { buildDepot } from './railway/depot.js'
import { buildLineside } from './railway/lineside.js'
import { buildTunnels } from './railway/tunnel.js'
import { buildStations } from './railway/stations.js'
import { buildTrussBridge } from './railway/bridge.js'
import { buildViaduct } from './railway/viaduct.js'
import { buildGallery } from './railway/gallery.js'
import { buildFootCrossing } from './railway/footcrossing.js'

export const TO = { frogEndD: 30.78, bearerEastX: 2.4, bearerWestD: 42.0, ballastD: 66 }
/** How far inside a portal the track switches to the daylight-blind materials. */
export const DARK_IN = 0

/** Cut [a, b] ranges of main s at the tunnels: -> [[a, b, dark]]. */
function splitDark(ranges) {
  const out = []
  for (const [a, b] of ranges) {
    let cuts = [a, b]
    for (const t of TUNNELS) for (const c of [t.s0 + DARK_IN, t.s1 - DARK_IN]) if (c > a && c < b) cuts.push(c)
    cuts = cuts.sort((p, q) => p - q)
    for (let i = 0; i < cuts.length - 1; i++) { const m = (cuts[i] + cuts[i + 1]) / 2; out.push([cuts[i], cuts[i + 1], TUNNELS.some(t => m > t.s0 + DARK_IN && m < t.s1 - DARK_IN)]) }
  }
  return out
}

export async function createRailway({ scene, renderer } = {}) {
  const M = await createMaterials(renderer)
  const group = new THREE.Group(); group.name = 'railway'
  const colliders = [], floors = [], updaters = [], culls = []
  const signs = createSigns(renderer)
  const truss = BRIDGES.find(b => b.kind === 'truss')
  const ctx = {
    M, group, colliders, floors, updaters, signs, info: {},
    /** Switch obj off when the camera is further than `max` from the circle (x, z, r). */
    cull(obj, x, z, r, max = 3500) { culls.push({ obj, x, z, r, max }); return obj },
  }

  // ---- plain track round the loop ----
  const xSplit = pose('spur', SPUR_LENGTH - TO.ballastD).x  // main x where the two ballast beds have separated
  const L = MAIN_LENGTH
  const track = buildPlainTrack(M, {
    rails: [
      ...splitDark([[0, L]]).map(([a, b, d]) => ['main', a, b, -RAIL_L, d]),
      ...splitDark([[0, JUNCTION_S - TO.frogEndD], [JUNCTION_S, L]]).map(([a, b, d]) => ['main', a, b, RAIL_L, d]),
      ['spur', -2.4, SPUR_LENGTH, RAIL_L],
      ['spur', -2.4, SPUR_LENGTH - TO.frogEndD, -RAIL_L],
    ],
    // no ballast and no concrete sleepers on the steel bridge (open deck on bridge timbers)
    ballast: [...splitDark([[0, JUNCTION_S + xSplit], [JUNCTION_S, truss.s0], [truss.s1, L]]).map(([a, b, d]) => ['main', a, b, d]), ['spur', -3, 4.02], ['spur', 119.98, SPUR_LENGTH - TO.ballastD]],
    sleepers: [...splitDark([[0, JUNCTION_S - TO.bearerWestD - 0.3], [JUNCTION_S + TO.bearerEastX + 0.3, truss.s0 - 0.15], [truss.s1 + 0.15, L - 0.3]]).map(([a, b, d]) => ['main', a, b, d]),
      ['spur', -2.2, 3.9], ['spur', 120.3, SPUR_LENGTH - 43.0]],
  })
  group.add(track.group)
  const add = (name, f) => { try { const r = f(); if (r?.group) group.add(r.group); if (r?.info) ctx.info[name] = r.info; return r } catch (e) { console.error('railway: ' + name + ' failed', e); return null } }

  add('turnout', () => buildTurnout(ctx, signs))
  add('bridge', () => buildTrussBridge(ctx))
  add('viaduct', () => buildViaduct(ctx))
  add('gallery', () => buildGallery(ctx))
  add('tunnels', () => buildTunnels(ctx))
  add('catenary', () => buildCatenary(ctx, { shedCeiling: 8.78 }))
  add('depot', () => buildDepot(ctx))
  add('stations', () => buildStations(ctx))
  add('lineside', () => buildLineside(ctx))
  add('footCrossing', () => buildFootCrossing(ctx))

  let pxScale = 0.0011
  function update(state, dt, c) {
    const camera = c?.camera
    if (camera) {
      updateTrackLod(track.lod, camera)
      const x = camera.position.x, z = camera.position.z
      for (let i = 0; i < culls.length; i++) { const q = culls[i]; q.obj.visible = Math.hypot(q.x - x, q.z - z) - q.r < q.max }
      // world metres per metre of distance that make 0.6 px (wire minimum half-width)
      const h = renderer ? renderer.domElement.height / (renderer.getPixelRatio?.() || 1) : 1000
      pxScale = 0.62 * 2 * Math.tan(camera.fov * Math.PI / 360) / h
      M.wire.userData.px.value = pxScale
    }
    for (let i = 0; i < updaters.length; i++) updaters[i](state, dt, camera)
  }
  // extras for the coordinator, the terrain and the scenery (each builder's own `info`):
  //   tunnels   { section, portals: [{ tunnel, s, x, z, outHeading, width, top }] }
  //   bridge    the Wildbach truss: abutments, pier, deck and strut levels
  //   viaduct   the stone viaduct: abutments, piers, deck and parapet levels
  //   gallery   the rockfall gallery and the rock passage: wall and column lines, roof levels
  //   stations  { <id>: { s0, s1, side, top, edgeOffset, backOffset, freeBack, frame } }
  //   crossings { <id>: { s, x, z, h, halfWidth, approach, lights (0 off, 1 yellow, 2 red), closed (0 ... 1) } } (live)
  //   catenary  { supports, overlaps (main s), tensionLengths (m), wireHeight }
  //   footCrossing { s, x, z, halfWidth, nearestAboveRail, chapelPathStart, lakePathStart }
  const info = { pit: ctx.pit, ...ctx.info, crossings: ctx.info.lineside?.crossings ?? {} }
  return { group, wireHeight: 5.5, colliders, floors, update, info }
}
