// Exterior of the locomotive (Siemens Vectron AC type): body shell, roof equipment, bogies, front ends.
// Locomotive frame: origin on the track centre at rail top, in the middle of the loco; +Z = cab 1, +X = left, Y up.
//
// ASSUMPTION: the pantograph trays. The dimension table puts the roof well between z = +-5.8 (floor 3.55); a real
//   pantograph with its 15 kV insulators does not fit between a 3.86 roof and a 4.25 folded height, so each
//   pantograph stands in a shallow tray (floor y = 3.66, z = 5.8 ... 7.30, x = +-1.05) continuing the well.
//   It stays above the cab ceiling (3.50) and the cabinets (3.45). Folded top is 4.25 and bases are at z = +-6.60.
// ASSUMPTION: `state.wheelAngle` grows when the loco moves towards cab 1 (speed > 0).
// ASSUMPTION: the leading end for the lamps is `state.direction`, or the active cab when no direction is set; with
//   neither, lit lamps show white at both ends and no beams.
// ASSUMPTION: door ids use the loco frame for both cabs: L = the +X side, R = the -X side (`door:<cab>:<L|R>`); the
//   door group itself carries the same `userData.control` as its two handles, so a click anywhere on the leaf works.
// ASSUMPTION: the cab side windows are trapezoidal inside the envelope of the table (front edge raked parallel to
//   the windscreen pillar: z = 8.53 at the bottom, 8.08 at the top), as on the real machine.
import * as THREE from 'three'
import { Geo, mat4, tag, shell } from './exterior/geo.js'
import { makePaint, makeMulti, makeGlass, makeDecalMaterial } from './exterior/materials.js'
import { B, buildBody, buildDoor } from './exterior/body.js'
import { buildFront } from './exterior/front.js'
import { buildRoof } from './exterior/roof.js'
import { buildBogies } from './exterior/bogie.js'
import { buildDecals } from './exterior/decals.js'

export async function createExterior() {
  const group = new THREE.Group(); group.name = 'exterior'
  const mats = {
    paint: makePaint(),
    multi: makeMulti({ amt: 0.07, low: 0.14 }),
    inner: makeMulti({ amt: 0.05, low: 0.1, side: THREE.DoubleSide, env: 0.2 }),       // enclosed faces: little sky light
    trim: makeMulti({ amt: 0.05, low: 0.12, polygonOffset: true }),
    bogie: makeMulti({ dust: [0.085, 0.054, 0.034], amt: 0.22, low: 0.22 }),       // rusty-brown brake dust
    glass: makeGlass(),
  }

  // ---- body shell ------------------------------------------------------------------------------------------------
  const body = buildBody()
  const glass = shell(body.glass.mesh(mats.glass, 'glazing')); glass.castShadow = false; glass.renderOrder = 3
  group.add(shell(body.paint.mesh(mats.paint, 'bodyShell')), shell(body.inner.mesh(mats.inner, 'bodyInnerSkin')), shell(body.trim.mesh(mats.trim, 'bodyTrim')), glass)
  const dec = buildDecals()
  const decals = shell(dec.geo.mesh(makeDecalMaterial(dec.tex), 'lettering')); decals.castShadow = false; decals.renderOrder = 1
  group.add(decals)

  // ---- cab doors ---------------------------------------------------------------------------------------------------
  const doors = []
  const doorGeo = { 1: buildDoor(1), [-1]: buildDoor(-1) }
  const dg = {}
  for (const s of [1, -1]) dg[s] = { paint: doorGeo[s].paint.geometry(), detail: doorGeo[s].detail.geometry(), glass: doorGeo[s].glass.geometry(), hOut: doorGeo[s].handleOut.geometry(), hIn: doorGeo[s].handleIn.geometry() }
  for (const cab of [1, 2]) {
    const holder = new THREE.Group(); holder.rotation.y = cab === 1 ? 0 : Math.PI; group.add(holder)
    for (const s of [1, -1]) {                       // s: side in the holder's frame
      const sideName = (cab === 1 ? s : -s) > 0 ? 'L' : 'R'
      const door = new THREE.Group(); door.name = `door${cab}${sideName}`
      door.position.set(s * B.W, 0, B.DOOR_Z0)
      const mk = (geom, mat, name) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; shell(m, name); door.add(m); return m }
      mk(dg[s].paint, mats.paint, 'doorLeaf'); mk(dg[s].detail, mats.multi, 'doorLining')
      const gl = mk(dg[s].glass, mats.glass, 'doorGlass'); gl.castShadow = false; gl.renderOrder = 3
      const control = { id: `door:${cab}:${sideName}`, kind: 'toggle', label: 'Cab door' }
      for (const h of [mk(dg[s].hOut, mats.multi, 'doorHandleOutside'), mk(dg[s].hIn, mats.multi, 'doorHandleInside')]) h.userData.control = control
      Object.assign(door.userData, { open: 0, pos: 0, sign: -s, cab, side: sideName, control })   // the leaf answers too, not only the handles
      holder.add(door); doors.push(door)
    }
  }

  const front = buildFront(group, mats)
  const roof = buildRoof(group, mats)
  const bog = buildBogies(group, mats)

  // loco-frame boxes a person walking outside cannot pass
  const colliders = [
    { min: [-1.58, 0, -8.80], max: [1.58, 4.4, 8.80] },          // body and bogies
    { min: [-1.42, 0, 8.80], max: [1.42, 4.0, 9.50] },           // nose, buffers, plough (cab 1)
    { min: [-1.42, 0, -9.50], max: [1.42, 4.0, -8.80] },         // cab 2
  ]

  function update(state, dt, ctx) {
    front.update(state, dt); roof.update(state, dt, ctx); bog.update(state)
    for (let k = 0; k < doors.length; k++) {
      const d = doors[k], u = d.userData, target = Math.min(1, Math.max(0, u.open || 0))
      if (u.pos !== target) u.pos += Math.min(Math.max(target - u.pos, -dt / 1.1), dt / 1.1)
      const e = u.pos * u.pos * (3 - 2 * u.pos)
      d.rotation.y = u.sign * e * 1.5
    }
  }
  update({ panto: [{ h: 0 }, { h: 0 }], lights: { head: 0 }, direction: 0, activeCab: 0, wheelAngle: 0 }, 0, { wireHeight: 5.5 })
  return { group, bogies: bog.bogies, doors, colliders, update, pantographs: roof.pantos }
}
