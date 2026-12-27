// The railway: track, turnout, catenary, depot, line furniture, tunnel portal, terminus halt.
// Everything from the formation (y = -0.60) up; rail top is y = 0. German / central European practice.
//
// ASSUMPTION: TURNOUT.toeS (main s = 612) is read as the front joint of the turnout (Weichenanfang). The switch
//   blade tips lie at the tangent point of the 300 m curve, which the layout puts at the junction J (main s = 600):
//   that is where the vehicle path really diverges, so that is where the blades are.
// ASSUMPTION: the buffer beam faces stand at spur s = 0 and main s = MAIN_LENGTH; the rails run on 2.4 m behind them.
// ASSUMPTION: the shed is a through shed (the depot road runs out of its west end to the buffer stop at spur s = 0).
import * as THREE from 'three'
import { MAIN_LENGTH, SPUR_LENGTH, JUNCTION_S } from '../sim/track.js'
import { createMaterials } from './railway/materials.js'
import { buildPlainTrack, updateTrackLod, RAIL_L, pose } from './railway/trackwork.js'
import { createSigns } from './railway/signs.js'
import { buildTurnout } from './railway/turnout.js'
import { buildCatenary } from './railway/catenary.js'
import { buildDepot } from './railway/depot.js'
import { buildLineside } from './railway/lineside.js'
import { buildTunnel } from './railway/tunnel.js'
import { buildHalt } from './railway/halt.js'

export const LX_S = 2440 // the forest-road level crossing (main s)
export const TO = { frogEndD: 30.78, bearerEastX: 2.4, bearerWestD: 42.0, ballastD: 66 }

export async function createRailway({ scene, renderer } = {}) {
  const M = await createMaterials(renderer)
  const group = new THREE.Group(); group.name = 'railway'
  const colliders = [], floors = [], updaters = []
  const ctx = { M, group, colliders, floors, updaters }

  const xSplit = pose('spur', SPUR_LENGTH - TO.ballastD).x  // main x where the two ballast beds have separated
  const track = buildPlainTrack(M, {
    rails: [
      ['main', -82, MAIN_LENGTH + 2.4, -RAIL_L],
      ['main', -82, JUNCTION_S - TO.frogEndD, RAIL_L],
      ['main', JUNCTION_S, MAIN_LENGTH + 2.4, RAIL_L],
      ['spur', -2.4, SPUR_LENGTH, RAIL_L],
      ['spur', -2.4, SPUR_LENGTH - TO.frogEndD, -RAIL_L],
    ],
    ballast: [['main', -82, JUNCTION_S + xSplit], ['main', JUNCTION_S, MAIN_LENGTH + 3], ['spur', -3, 4.02], ['spur', 119.98, SPUR_LENGTH - TO.ballastD]],
    sleepers: [['main', -81.6, JUNCTION_S - TO.bearerWestD - 0.3], ['main', JUNCTION_S + TO.bearerEastX + 0.3, MAIN_LENGTH + 2.2], ['spur', -2.2, 3.9], ['spur', 120.3, SPUR_LENGTH - 43.0]],
  })
  group.add(track.group)
  const signs = createSigns(renderer)
  ctx.signs = signs
  group.add(buildTurnout(ctx, signs).group)
  const cat = buildCatenary(ctx, { avoid: [['main', LX_S - 9, LX_S + 9]], shedCeiling: 8.78 })
  group.add(cat.group)
  const depot = buildDepot(ctx)
  group.add(depot.group)
  group.add(buildLineside(ctx, { lxS: LX_S }).group)
  group.add(buildTunnel(ctx).group)
  group.add(buildHalt(ctx).group)

  let pxScale = 0.0011
  function update(state, dt, c) {
    const camera = c?.camera
    if (camera) {
      updateTrackLod(track.lod, camera)
      // world metres per metre of distance that make 0.6 px (wire minimum half-width)
      const h = renderer ? renderer.domElement.height / (renderer.getPixelRatio?.() || 1) : 1000
      pxScale = 0.62 * 2 * Math.tan(camera.fov * Math.PI / 360) / h
      M.wire.userData.px.value = pxScale
    }
    for (let i = 0; i < updaters.length; i++) updaters[i](state, dt, camera)
  }
  // extras for the coordinator and the terrain: the inspection pit, the halt's path stub, the level crossing
  const info = { pit: ctx.pit, haltPath: ctx.path, levelCrossing: { edge: 'main', s: LX_S, halfWidth: 2.8 } }
  return { group, wireHeight: 5.5, colliders, floors, update, info }
}
