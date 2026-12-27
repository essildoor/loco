// Driver's cab interior, Siemens Vectron AC type, German configuration. Built in the CAB 1 position of the locomotive
// frame (interior envelope x +-1.38, y 1.50 ... 3.50, z 6.90 ... 9.05, windscreen ahead at +Z); the coordinator
// rotates the cab 2 instance by 180 degrees about Y.
//
// Layout (driver sits RIGHT of the centre line, at x = -0.45, as on the real Vectron: wall at the right elbow):
//   desk front edge z = 8.12, top y = 2.30; instrument band on an arc of 0.86 m around the driver's eye, left to right:
//   indicator lamps | timetable (EBuLa) | diagnostics | driving display | train protection | brake gauges.
//   left wing (towards the cab centre): power / el. brake lever, AFB lever, direction switch + key; beyond it the second
//   man's side table with the radio and handset.  right wing (wall side): driver's brake valve, direct brake, emergency
//   stop, horn.  front edge: push-button row.  footrest: Sifa pedal.
//   Between the centre plate and the brake valve: the train's door buttons (control 'doors': release left -1, close 0,
//   release right 1, as the driver sees them); lamp 'TÜREN' in the indicator block. The displays read state.doors,
//   state.rake and state.station defensively (absent = light engine, no door tiles).
//   rear wall behind the driver: switch cabinet with the battery main switch (cab 1 only) and Sifa isolating switch.
//
// The bulkhead door to the machine room is a control: id 'door:bulkhead:<cabNo>' (toggle); the coordinator sets
//   leaf.userData.open (0 | 1, default 1) and update() swings the leaf (open: against the aisle wall, x = +0.31 ... +0.36).
// ASSUMPTION: desk lamps and button lamps are live only in the active cab (state.activeCab === cabNo, battery on);
//   the displays also boot while no cab is active yet, so the boot sequence is seen whatever the sim's order is.
// ASSUMPTION: momentary controls read as truthy in sim.controls[id] while held (horn, sander, Sifa pedal).
// ASSUMPTION: trainBrake lever step 0.125 (8 service steps, then 1.125 -> 1.25 = emergency notch).
// ASSUMPTION: the side doors open inward against the rear wall, so nothing on the rear wall beyond |x| = 0.74
//   stands more than 7 cm proud (z <= 6.97).
import * as THREE from 'three'
import { Batch } from './cab/util.js'
import { cabMaterials } from './cab/materials.js'
import { Atlas } from './cab/labels.js'
import { createDisplays } from './cab/displays.js'
import { buildDesk, DX, DZ } from './cab/desk.js'
import { buildRoom } from './cab/room.js'

export const SEAT_EYE = [DX, 2.75, DZ]
const ENV_SHARE = 0.22      // how much of the scene's sky light reaches the cab's surfaces

let atlas = null, signsMat = null

export function createCab(cabNo = 1) {
  const shared = cabMaterials()
  atlas ??= new Atlas()
  signsMat ??= new THREE.MeshStandardMaterial({ map: atlas.texture, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, name: 'cab-signs' })
  const mats = Object.create(shared)
  mats.signs = signsMat
  // engraved desk labels: backlit when the desk light is on
  mats.labels = new THREE.MeshStandardMaterial({
    map: atlas.texture, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    emissive: 0xffe2b0, emissiveMap: atlas.texture, emissiveIntensity: 0, name: `cab${cabNo}-labels`,
  })
  mats.lightPanel = new THREE.MeshStandardMaterial({ color: 0xe9ebe8, roughness: 0.4, emissive: 0xfff3e0, emissiveIntensity: 0, name: `cab${cabNo}-lightPanel` })

  const group = new THREE.Group(); group.name = `cab${cabNo}`
  const groups = { shell: new THREE.Group(), aux: new THREE.Group(), air: new THREE.Group() }
  groups.shell.name = `cab${cabNo}-linings`; groups.shell.userData.shell = true
  groups.aux.name = `cabEquipment${cabNo}`; groups.aux.userData.system = 'aux'; groups.aux.userData.part = `cabEquipment${cabNo}`
  groups.air.name = `brakeValves${cabNo}`; groups.air.userData.system = 'air'; groups.air.userData.part = `brakeValves${cabNo}`
  group.add(groups.shell, groups.aux, groups.air)

  const displays = createDisplays(cabNo)
  const cx = { cabNo, batch: new Batch(), atlas, mats, groups, controls: [], anim: [] }
  buildDesk(cx, displays.textures)
  const { seat, lightPanel, door } = buildRoom(cx)
  const tris = cx.batch.build(groups, mats, cabNo)
  group.traverse(o => {
    if (o.isMesh) {
      if (o.material === mats.labels || o.material === signsMat) o.renderOrder = 1
      else if (o.material === shared.glass) o.renderOrder = 2
    }
  })

  // ceiling light: one point light under the lamp panels, always present (intensity 0 when off) so shaders never recompile
  const lamp = new THREE.PointLight(0xfff0dc, 0, 6, 1.5)
  lamp.position.set(0, 3.36, 7.52); lamp.name = `cabLamp${cabNo}`
  group.add(lamp)

  // Image-based light: since three r163 material.envMapIntensity only scales a material's own envMap, and the body
  // shell does not occlude scene.environment. So every cab material gets the scene's environment map explicitly, at a
  // fraction (an enclosed room sees the sky only through the windscreen).
  const envMats = new Set()
  group.traverse(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.isMeshStandardMaterial) envMats.add(m) })
  let envSeen, envK = -1
  function syncEnv() {
    let sc = group; while (sc.parent) sc = sc.parent
    if (!sc.isScene) return
    const env = sc.environment ?? null, k = (sc.environmentIntensity ?? 1) * ENV_SHARE
    if (env === envSeen && k === envK) return
    for (const m of envMats) {
      if ((m.envMap ?? null) !== env) { m.envMap = env; m.needsUpdate = true }
      m.envMapIntensity = k * (m.userData.envShare ?? 1)
      if (sc.environmentRotation && m.envMapRotation) m.envMapRotation.copy(sc.environmentRotation)
    }
    envSeen = env; envK = k
  }

  const anim = cx.anim, n = anim.length
  let cabLevel = 0
  const NONE = {}
  /** update(sim, dt): reads sim.state and sim.controls. (Also takes (state, dt, ctx) with ctx.sim, as the other modules do.) */
  function update(sim, dt = 0.016, ctx) {
    const s = sim.state ?? sim, c = sim.controls ?? ctx?.sim?.controls ?? ctx?.controls ?? NONE
    syncEnv()
    const batt = !!s.batteryOn, live = batt && s.activeCab === cabNo
    displays.update(s, c, batt && (live || !s.activeCab), dt)
    const bl = live && s.lights && s.lights.desk ? 1 : 0
    mats.labels.emissiveIntensity = bl * 1.5
    for (let i = 0; i < n; i++) anim[i](s, c, live, dt, bl)
    const on = batt && s.lights && s.lights.cab ? 1 : 0
    cabLevel += (on - cabLevel) * Math.min(1, dt * 12)
    lamp.intensity = cabLevel * 16
    mats.lightPanel.emissiveIntensity = cabLevel * 2.6
  }

  return {
    group,
    seat: { eye: new THREE.Vector3(SEAT_EYE[0], SEAT_EYE[1], SEAT_EYE[2]), object: seat },
    // floor areas a standing person can occupy (loco frame, cab 1 position); eye height 1.6 m above the floor
    walkRects: [
      { min: [-1.24, 7.08], max: [1.24, 7.30] },      // the cross passage behind the driver's seat, door to door
      { min: [-0.22, 6.85], max: [0.22, 7.30] },      // through the bulkhead door into the machine room aisle
      { min: [0.72, 7.08], max: [1.24, 7.97] },       // second man's side (left), up to the side table
      { min: [-0.08, 7.30], max: [0.72, 7.58] },      // beside the driver's seat (the way into the seat)
      { min: [-1.24, 7.08], max: [-0.93, 7.56] },     // inside the right door
    ],
    door,                             // the bulkhead door leaf (userData.open 0 | 1)
    controls: cx.controls,            // every Object3D that carries userData.control (for tests and the coordinator)
    displays, lightPanel, tris, atlas,
    update,
  }
}
