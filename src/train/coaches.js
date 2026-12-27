// The passenger train: a rake of five OeBB Railjet coaches (first generation, Siemens Viaggio Comfort), built from
// one kit: three 2nd class (Bmpz), one 1st class with the bistro (ARbmpz), one 1st class (Ampz).
// Coach frame: origin on the track centre at rail top in the middle of the coach, +Z towards the east end of the rake,
// +X = left facing +Z. Bogie pivots at z = +-9.5 (bogies[0] at +Z), coupling planes at z = +-13.2.
//
// Why this coach: the reference photographs (Wikimedia Commons, kept in out/coaches/ref/, not in git) are good enough
// to model the Railjet from: side elevations with a scale, both classes, the door end, the bogie, the interiors.
//
// ASSUMPTION: `state.rake.speed` is positive towards increasing s = the coach frame's +Z.
// ASSUMPTION: the doors follow `state.doors.trackLeft` (+X side) and `state.doors.trackRight` (-X side); if those are
//   missing, `state.doors.left / right` with `ctx.leftIsPlusX`.
// ASSUMPTION: the interior lighting and the destination displays are on while `state.rake.coupled` and
//   `state.auxConverterOn`; the tail lamps of the free end are lit whenever a locomotive is coupled.
// ASSUMPTION: the door-release ring beside a door is lit while that side is open or moving (the state carries no
//   separate "released" flag).
// DEVIATION from the brief, after the photographs: inside a Railjet set the coaches are joined by short couplers and a
//   wide corrugated bellows, without buffers; only the two outer ends of the rake carry buffers, the draw hook with
//   the screw coupling, the air hoses and a rubber-tube gangway with its door shut. One destination display per side
//   (at the display end), not one per door. The class numeral stands in the door window.
// Walking through the train (contract v3): every coach carries `walk` (floor, rectangles for the body centre, door
//   thresholds, inner doors as barriers), seats are `seat:coach` controls, everything else a passenger operates is a
//   `coach:<what>` control handled by `operate(object, dir)`; sounds go out through `onEvent`.
// ASSUMPTION: a seated adult's eye is 1.18 m above the floor, 0.05 m in front of the foot of the backrest (the back leans 20 degrees).
// ASSUMPTION: one sliding glass door per gangway (at the west end of each coach); the inner doors open for a person
//   within 1.3 m along the train and 1.0 m across, and shut 3 s after the person has gone.
// ASSUMPTION: the accessible toilet and the wheelchair / bicycle space are in the third coach (a 2nd class coach), not
//   in the bistro coach as on the real train: the blind end of the 2nd class shell has the room for it.
// DEVIATION: the door to a toilet is a flat sliding leaf (the real ones are curved); armrests do not fold.
// ASSUMPTION: the restaurant car's exterior was not among the photographs: the bistro coach uses the 1st class shell.
// ASSUMPTION: tail lamps are built into the end wall of the two outer ends (as on other OeBB coaches).
import * as THREE from 'three'
import { tag, shell } from '../loco/exterior/geo.js'
import { makePaint, makeMulti, makeDecalMaterial, makeGlow } from '../loco/exterior/materials.js'
import { D, TYPES, makeInterior, makeLamps, makeCoachGlass } from './coaches/kit.js'
import { buildShell, buildDoor, buildTrim } from './coaches/body.js'
import { bogieGeo, wheelsetGeo } from './coaches/bogie.js'
import { bellowsGeo, pipesGeo, couplingGeo, TAIL, GANGWAY } from './coaches/ends.js'
import { buildInterior, slidingLeafGeo, toiletLeafGeo, lidGeo, alarmHandleGeo, doorLiningGeo, DOORH } from './coaches/interior.js'
import { seatGeo, trayGeo, seatMatrix, trayMatrix, SEATLOOK, SEATREF } from './coaches/seat.js'
import { F, ZI, EYE, outerDoors } from './coaches/layout.js'
import { makeAtlas, buildDecals, buildLamps } from './coaches/lettering.js'
import { makeSignAtlas, makeInfoScreens } from './coaches/signs.js'

/** index 0 = the east end of the rake (next to the locomotive at the start) */
export const RAKE_SPEC = [
  { type: 'B', order: 21, serial: '73812290524' },
  { type: 'B', order: 22, serial: '73812290537', flip: true },
  { type: 'B', plan: 'Bacc', order: 23, serial: '73812290541', picto: 'bike' },
  { type: 'AR', order: 24, serial: '73818590512' },
  { type: 'A', order: 25, serial: '73811990618' },
]
export const ROUTE = { train: 'RJ 1182', from: 'Hirschbach', to: 'Tannwald' }
const LENGTH = 26.4
const CONTROL = { id: 'coupling', kind: 'toggle', label: 'Coupling: screw coupling, brake pipe, main reservoir pipe, UIC cable' }
const CTL = {
  table: { id: 'coach:table', kind: 'toggle', label: 'Fold-down table' },
  toiletDoor: { id: 'coach:toiletDoor', kind: 'toggle', label: 'Toilet door' },
  toiletLock: { id: 'coach:toiletLock', kind: 'toggle', label: 'Toilet door lock' },
  lid: { id: 'coach:toiletLid', kind: 'toggle', label: 'Toilet lid' },
  flush: { id: 'coach:toiletFlush', kind: 'momentary', label: 'Flush (vacuum toilet)' },
  tap: { id: 'coach:tap', kind: 'momentary', label: 'Water (wash basin)' },
  dryer: { id: 'coach:handDryer', kind: 'momentary', label: 'Warm air hand dryer' },
  soap: { id: 'coach:soap', kind: 'momentary', label: 'Soap dispenser' },
  bell: { id: 'coach:bistroBell', kind: 'momentary', label: 'Bistro counter bell' },
  lamp: { id: 'coach:readingLamp', kind: 'toggle', label: 'Reading lamp' },
  alarm: { id: 'passengerAlarm', kind: 'toggle', label: 'Emergency brake handle (Notbremse)' },
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a))
const NOPLAYER = { coach: -1, x: 0, z: 0, seated: false }

export async function createCoaches() {
  const group = new THREE.Group(); group.name = 'rake'
  const atlas = makeAtlas(RAKE_SPEC, ROUTE), signs = makeSignAtlas(), info = makeInfoScreens(RAKE_SPEC, ROUTE)
  const inner = makeInterior(signs.tex)
  const uDoor = [{ value: new THREE.Vector4() }, { value: new THREE.Vector4() }], doorMat = uDoor.map(u => inner.door(u))
  const mats = {
    paint: makePaint(),
    trim: makeMulti({ amt: 0.08, low: 0.2 }),
    bogie: makeMulti({ dust: [0.085, 0.054, 0.034], amt: 0.22, low: 0.22 }),
    glass: [makeCoachGlass(uDoor[0]), makeCoachGlass(uDoor[1])], decal: makeDecalMaterial(atlas.tex), lamps: makeLamps(atlas.tex), glow: makeGlow(),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
    screen: new THREE.MeshBasicMaterial({ map: info.tex, toneMapped: false }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.3, 1.8) }),
    free: new THREE.MeshBasicMaterial({ color: 0x18b050 }), busy: new THREE.MeshBasicMaterial({ color: 0xd01a14 }),
    water: new THREE.MeshBasicMaterial({ color: 0xd4e8f2, transparent: true, opacity: 0.55, depthWrite: false }),
  }
  mats.glow.uniforms.uColor.value.set(1.0, 0.012, 0.006)

  // ---- geometry shared by all coaches ---------------------------------------------------------------------------
  const kit = {}, ikit = {}, doorGeo = {}
  for (const type of new Set(RAKE_SPEC.map(s => s.type))) { const sh = buildShell(type); kit[type] = { paint: sh.paint.geometry(), glass: sh.glass.geometry() } }
  for (const kind of new Set(RAKE_SPEC.map(s => s.plan || s.type))) {
    const b = buildInterior(kind, signs)
    ikit[kind] = { ...b, solidG: b.solid.geometry(), glassG: b.glass.geometry(), signsG: b.signs.geometry() }
  }
  const door = (cls, sx, ez) => doorGeo[`${cls}${sx}${ez}`] ??= buildDoor(cls, sx, ez).geometry()
  const unit = new THREE.BoxGeometry(1, 1, 1)
  const G = {
    bogie: bogieGeo().geometry(), wheelset: wheelsetGeo().geometry(), bellows: bellowsGeo().geometry(), pipes: [pipesGeo(false).geometry(), pipesGeo(true).geometry()],
    coupling: [couplingGeo(false).geometry(), couplingGeo(true).geometry()], hit: new THREE.BoxGeometry(0.7, 0.5, 0.5),
    seat: { 1: [seatGeo(1).geometry(), seatGeo(1, true).geometry()], 2: [seatGeo(2).geometry(), seatGeo(2, true).geometry()] }, tray: { 1: trayGeo(1).geometry(), 2: trayGeo(2).geometry() },
    leaf: slidingLeafGeo(0.86).geometry(), leafW: slidingLeafGeo(0.84).geometry(), gleaf: slidingLeafGeo(2 * GANGWAY.hw + 0.06, DOORH + 0.01).geometry(),
    tleaf: {}, doorLining: doorLiningGeo().geometry(), lid: lidGeo().geometry(), alarm: alarmHandleGeo().geometry(),
    stream: new THREE.CylinderGeometry(0.004, 0.005, 0.085, 6), spot: new THREE.PlaneGeometry(0.07, 0.045).rotateX(Math.PI / 2), ind: new THREE.PlaneGeometry(0.06, 0.03).rotateY(-Math.PI / 2),
  }
  const mk = (geom, mat, parent, name, cast = true) => { const m = new THREE.Mesh(geom, mat); m.castShadow = cast; m.receiveShadow = true; if (name) m.name = name; parent.add(m); return m }
  const fixed = o => { o.updateMatrix(); o.matrixAutoUpdate = false; return o }
  /** an invisible volume to aim at (all share one geometry and one material) */
  const hitBox = (parent, pos, size, control, op) => {
    const h = new THREE.Mesh(unit, mats.hit); h.position.set(pos[0], pos[1], pos[2]); h.scale.set(size[0], size[1], size[2])
    h.userData.control = control; if (op) h.userData.op = op
    parent.add(h); return fixed(h)
  }

  const coaches = [], colliders = [], rig = [], outer = [], places = {}
  RAKE_SPEC.forEach((spec, i) => {
    const T = TYPES[spec.type], k = kit[spec.type], K = ikit[spec.plan || spec.type], P = K.plan, last = RAKE_SPEC.length - 1
    const g = new THREE.Group(); g.name = `coach${i + 1}`; g.position.z = -(i + 0.5) * LENGTH; group.add(g)
    const body = new THREE.Group(); body.name = 'body'; body.rotation.y = spec.flip ? Math.PI : 0; g.add(body)
    const fz = spec.flip ? -1 : 1                                        // body +Z in the coach frame
    const outerAt = ez => (ez * fz > 0 ? i === 0 : i === last)           // is the body's end ez an outer end of the rake
    // inner ends: the coach's west end carries the dark collar that covers the gap, its east end is plain
    const endKind = ez => outerAt(ez) ? 'outer' : ez * fz < 0 ? 'collar' : 'inner'
    const ends = { p: endKind(1), m: endKind(-1) }
    const tailChan = ez => outerAt(ez) ? (ez * fz > 0 ? 2 : 3) : null

    shell(mk(k.paint, mats.paint, body, 'bodyShell'))
    shell(mk(buildTrim(spec.type, ends).geometry(), mats.trim, body, 'bodyTrim'))
    const glass = shell(mk(k.glass, mats.glass[spec.flip ? 1 : 0], body, 'glazing', false)); glass.renderOrder = 3; glass.frustumCulled = false
    const dec = shell(mk(buildDecals(atlas, { type: spec.type, index: i, picto: spec.picto }).geometry(), mats.decal, body, 'lettering', false)); dec.renderOrder = 1
    const lamps = shell(mk(buildLamps(atlas, { index: i, flip: spec.flip, tail: { p: tailChan(1), m: tailChan(-1) } }), mats.lamps, body, 'lamps', false)); lamps.renderOrder = 4
    // the linings cast the shadow of the walls into the saloon (the outer skin, lit from outside, does not)
    shell(mk(K.solidG, inner.solid, body, 'interior', true))

    // ---- seats: one instanced mesh per coach; the full model near the person, a block model otherwise ----
    const cls = P.cls, ns = P.seats.length
    const seats = new THREE.InstancedMesh(G.seat[cls][1], inner.solid, ns); seats.name = 'seats'; seats.receiveShadow = true; shell(seats); body.add(seats)
    const seatM = P.seats.map(s => seatMatrix(s, F))
    seatM.forEach((M, n) => seats.setMatrixAt(n, M)); seats.instanceMatrix.needsUpdate = true; seats.computeBoundingSphere(); seats.computeBoundingBox()

    // ---- everything that is only there near the person ----
    const det = new THREE.Group(); det.name = 'interiorDetail'; det.visible = false; body.add(det)
    const withTray = P.seats.map((s, n) => s.tray ? n : -1).filter(n => n >= 0)
    const trays = new THREE.InstancedMesh(G.tray[cls], inner.solid, Math.max(1, withTray.length)); trays.name = 'tables'; trays.count = withTray.length; trays.receiveShadow = true
    trays.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shell(trays); det.add(trays)
    withTray.forEach((n, t) => trays.setMatrixAt(t, trayMatrix(_m, seatM[n], 0, cls))); trays.computeBoundingSphere()
    const trayT = new Float32Array(withTray.length), trayGoal = new Float32Array(withTray.length)
    const ig = shell(mk(K.glassG, inner.glass, det, 'interiorGlass', false)); ig.renderOrder = 4
    shell(mk(K.signsG, inner.signs, det, 'signs', false))
    shell(mk(G.doorLining, doorMat[spec.flip ? 1 : 0], det, 'doorLinings', false)).frustumCulled = false
    // passenger information screens: this coach's tile of the canvas
    {
      const [u0, u1, v0, v1] = info.uv(i), pos = [], uv = [], nor = [], idx = []
      K.screens.forEach((s, n) => {
        const sgn = s.face === 'z+' ? 1 : -1, [x, y, z] = s.pos
        pos.push(x - sgn * s.w / 2, y - s.h / 2, z, x + sgn * s.w / 2, y - s.h / 2, z, x + sgn * s.w / 2, y + s.h / 2, z, x - sgn * s.w / 2, y + s.h / 2, z)
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1); nor.push(0, 0, sgn, 0, 0, sgn, 0, 0, sgn, 0, 0, sgn); idx.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3)
      })
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); sg.setIndex(idx)   // normals: the occlusion pass reads them
      shell(mk(sg, mats.screen, det, 'infoScreens', false))
    }

    // ---- walk data of the contract (coach frame: x and z change sign with a body fitted the other way round) ----
    const walk = { floorY: F, rects: [], doors: outerDoors().map(d => ({ side: d.side * fz, z: d.z * fz, width: d.width })), barriers: [] }
    for (const r of P.rects) {
      if (r.gangway && outerAt(r.gangway)) continue
      walk.rects.push(fz > 0 ? { min: [r.min[0], r.min[1]], max: [r.max[0], r.max[1]] } : { min: [-r.max[0], -r.max[1]], max: [-r.min[0], -r.min[1]] })
    }
    const barrier = (ax, az, bx, bz, label) => { const b = { a: [fz * ax, fz * az], b: [fz * bx, fz * bz], open: 0, label }; walk.barriers.push(b); return b }

    // ---- inner doors ----
    const autos = []
    const auto = (mesh, axis, slide, kind, bar, cx, cz, extra) => { const a = { mesh, axis, base: mesh.position[axis], slide, kind, bar, cx: fz * cx, cz: fz * cz, open: 0, goal: 0, hold: 0, auto: true, ...extra }; autos.push(a); return a }
    for (const d of P.sdoors) {
      const side = P.parts.some(p => p.z === d.z) && !d.mid ? d.ez : -d.ez
      const leaf = shell(mk(d.w < 0.85 ? G.leafW : G.leaf, inner.glass, det, 'saloonDoor', false)); leaf.position.set(d.x, F, d.z + side * 0.046); leaf.renderOrder = 5
      auto(leaf, 'x', d.slide, 'saloon', barrier(d.x - d.w / 2, d.z, d.x + d.w / 2, d.z, 'Saloon door'), d.x, d.z)
    }
    for (const e of [1, -1]) {
      // gangway door: at the west end of every coach; shut for good at the two ends of the rake
      const west = e * fz < 0, isOuter = outerAt(e)
      if (!west && !isOuter) continue
      const leaf = shell(mk(G.gleaf, inner.glass, det, 'gangwayDoor', false)); leaf.position.set(0, F, e * (ZI - 0.03)); leaf.renderOrder = 5
      if (!isOuter) auto(leaf, 'x', e * 0.82, 'gangway', barrier(-GANGWAY.hw, e * ZI, GANGWAY.hw, e * ZI, 'Gangway door'), 0, e * ZI)
    }
    // ---- toilet ----
    let wc = null
    if (K.toilet) {
      const t = K.toilet.t, d0 = Math.min(...t.door), d1 = Math.max(...t.door), w = d1 - d0 + 0.05, key = w.toFixed(2)
      const leaf = shell(mk(G.tleaf[key] ??= toiletLeafGeo(w).geometry(), inner.solid, det, 'toiletDoor', false))
      leaf.position.set(t.wallX - 0.02, F, (d0 + d1) / 2); leaf.scale.z = t.slide > 0 ? 1 : -1
      const a = auto(leaf, 'z', t.slide, 'toilet', barrier(t.wallX, d0, t.wallX, d1, 'Toilet door'), t.wallX, (d0 + d1) / 2, { auto: false })
      hitBox(leaf, [0, 1.12, -w / 2 + 0.13], [0.18, 0.2, 0.24], CTL.toiletDoor, { type: 'toiletDoor', coach: i })
      hitBox(leaf, [0.075, 0.96, -w / 2 + 0.07], [0.09, 0.09, 0.09], CTL.toiletLock, { type: 'toiletLock', coach: i })
      const ind = [mats.free, mats.busy].map(m => { const q = mk(G.ind, m, leaf, 'toiletIndicator', false); q.position.set(-0.0195, 0.96, -w / 2 + 0.07); return q }); ind[1].visible = false
      const L = K.toilet.lid, lid = shell(mk(G.lid, inner.solid, det, 'toiletLid', false)); lid.position.set(L.x, L.y, L.z); lid.rotation.order = 'YXZ'; lid.rotation.y = L.ez > 0 ? Math.PI : 0
      const tp = K.toilet.tap, stream = mk(G.stream, mats.water, det, 'tapWater', false); stream.position.set(tp.x, tp.y - 0.045, tp.z); stream.visible = false; stream.renderOrder = 6
      const mi = K.toilet.mirror, light = new THREE.Group(); light.visible = false; det.add(light)
      for (const z of [mi.z0, mi.z1]) { const q = mk(G.spot, mats.lamp, light, 'mirrorLight', false); q.rotation.z = -Math.PI / 2; q.scale.set((mi.y1 - mi.y0) / 0.07, 1, 0.8); q.position.set(mi.x - 0.004, (mi.y0 + mi.y1) / 2, z) }
      // where a person inside stands (coach frame), to tell "occupied" and to keep the lock for those inside
      const zc = (Math.min(t.za, t.zb) + Math.max(t.za, t.zb)) / 2, hz = Math.abs(t.zb - t.za) / 2
      wc = { a, ind, lid, lidT: 0, lidGoal: 0, stream, light, locked: false, tap: 0, dryer: 0, cx: fz * (t.x0 + t.x1) / 2, cz: fz * zc, hx: (t.x1 - t.x0) / 2, hz }
    }
    // ---- seats, tables, lamps, handles: the things to aim at ----
    const hits = new THREE.Group(); hits.name = 'hits'; det.add(hits)
    const clsName = cls === 1 ? 'first class' : 'economy class', sw = SEATLOOK[cls].w
    const seatCtl = (no, bench) => ({ id: 'seat:coach', kind: 'toggle', label: bench ? 'Bistro bench' : `Seat ${no}, ${clsName}` })
    const seatData = (x, z, f, lean = 0.05) => ({ coach: i, eye: [fz * x, F + EYE, fz * (z + f * lean)], yaw: fz * f > 0 ? Math.PI : 0 })
    P.seats.forEach((s, n) => {
      if (!s.taken) hitBox(hits, [s.x, F + 0.66, s.z + s.f * 0.21], [sw - 0.04, 0.58, 0.50], seatCtl(s.no)).userData.seat = seatData(s.x, s.z, s.f)
    })
    withTray.forEach((n, t) => { const s = P.seats[n]; hitBox(hits, [s.x, F + 0.80, s.z - s.f * 0.21], [sw - 0.06, 0.32, 0.13], CTL.table, { type: 'tray', coach: i, index: t }) })
    for (const h of K.hits) {
      if (h.op === 'bench') hitBox(hits, h.pos, h.size, seatCtl(0, true)).userData.seat = seatData(h.seat.x, h.seat.z, h.seat.f, 0.12)
      else hitBox(hits, h.pos, h.size, CTL[h.op], { type: h.op, coach: i })
    }
    // reading lamps and emergency brake handles: one instanced mesh each
    const lampAt = K.lampsFirst, lampOn = new Uint8Array(lampAt.length)
    const spots = new THREE.InstancedMesh(G.spot, mats.lamp, Math.max(1, lampAt.length)); spots.name = 'readingLamps'; spots.count = lampAt.length; spots.frustumCulled = false; spots.visible = false; det.add(spots)
    lampAt.forEach((l, n) => {
      spots.setMatrixAt(n, _m.makeScale(0, 0, 0).setPosition(l.x, l.y, l.z))
      hitBox(hits, [l.x, l.y - 0.02, l.z], [0.16, 0.07, 0.16], CTL.lamp, { type: 'lamp', coach: i, index: n })
    })
    const handles = new THREE.InstancedMesh(G.alarm, inner.solid, Math.max(1, K.alarms.length)); handles.name = 'emergencyBrakeHandles'; handles.count = K.alarms.length; handles.frustumCulled = false; shell(handles); det.add(handles)
    for (const a of K.alarms) hitBox(hits, [a.x, a.y - 0.07, a.z - a.ez * 0.03], [0.2, 0.26, 0.12], CTL.alarm)

    // doors
    const doors = { left: [], right: [] }, leaves = []
    for (const sx of [1, -1]) for (const ez of [1, -1]) {
      const leaf = shell(mk(door(T.cls, sx, ez), mats.paint, body, `door${sx * fz > 0 ? 'L' : 'R'}${ez * fz > 0 ? 'E' : 'W'}`))
      leaf.userData.side = sx * fz > 0 ? 'left' : 'right'
      doors[leaf.userData.side].push(leaf); leaves.push({ leaf, sx, ez, left: sx * fz > 0 })
    }

    // bogies: bogies[0] at +Z; the frame of the second is turned so that its outer end points to -Z
    const bogies = []
    for (const e of [1, -1]) {
      const pivot = new THREE.Group(); pivot.position.set(0, 0, e * D.BOGIE); tag(pivot, 'mech', `coach${i + 1}Bogie${e > 0 ? 1 : 2}`)
      const inn = new THREE.Group(); inn.rotation.y = e > 0 ? 0 : Math.PI; pivot.add(inn)
      mk(G.bogie, mats.bogie, inn, 'bogieFrame')
      g.add(pivot); bogies.push(pivot)
    }
    const wheels = new THREE.InstancedMesh(G.wheelset, mats.bogie, 4); wheels.castShadow = wheels.receiveShadow = true
    tag(wheels, 'mech', `coach${i + 1}Wheelsets`); wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wheels.frustumCulled = false; g.add(wheels)

    // ends in the coach frame: bellows to the neighbour, or the draw gear of the rake's end
    const bellows = { 1: null, [-1]: null }
    for (const e of [1, -1]) {
      const isOuter = e > 0 ? i === 0 : i === last
      if (!isOuter) {
        const b = mk(G.bellows, mats.trim, g, 'bellows'); shell(b); b.matrixAutoUpdate = false
        b.matrix.makeScale(e, 1, e); b.frustumCulled = false; bellows[e] = b
        continue
      }
      const end = new THREE.Group(); end.rotation.y = e > 0 ? 0 : Math.PI; g.add(end)
      const name = e > 0 ? 'East' : 'West'
      const cp = [0, 1].map(c => tag(mk(G.coupling[c], mats.trim, end), 'mech', `screwCoupling${name}${c ? 'Coupled' : ''}`))
      const pp = [0, 1].map(c => tag(mk(G.pipes[c], mats.trim, end), 'air', `brakePipeEnd${name}${c ? 'Coupled' : ''}`))
      const hit = mk(G.hit, mats.hit, end, `coupling${name}`, false); hit.position.set(0, 1.0, D.HB - 0.05); hit.userData.control = CONTROL; hit.userData.system = 'mech'
      // halo of the tail lamps
      const gp = [], gc = [], gd = [], gi = []
      for (const [n, s] of [[0, 1], [1, -1]]) { for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { gp.push(s * TAIL.x, TAIL.y, TAIL.z + 0.03); gc.push(c[0], c[1]); gd.push(0, 0, 1) } gi.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3) }
      const gg = new THREE.BufferGeometry()
      gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('corner', new THREE.Float32BufferAttribute(gc, 2)); gg.setAttribute('dir', new THREE.Float32BufferAttribute(gd, 3)); gg.setIndex(gi)
      const halo = mk(gg, mats.glow, end, 'tailGlow', false); halo.frustumCulled = false; halo.renderOrder = 5; halo.visible = false; halo.receiveShadow = false; shell(halo)
      outer.push({ which: e > 0 ? 'east' : 'west', cp, pp, halo })
    }
    // ---- places for the bar goods and for the family (contract "The bar and the family"): anchors in the body ----
    const anchor = (name, x, y, z, ry) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); o.rotation.y = ry; body.add(o); o.updateMatrix(); return o }
    if (K.bar) places.bar = { coach: i, wine: anchor('barWine', ...K.bar.wine, -Math.PI / 2), iceCream: anchor('barIceCream', ...K.bar.iceCream, -Math.PI / 2) }
    if (P.family) {
      const seat = k => { const s = P.seats[P.family[k]]; return anchor('family_' + k, s.x, F + SEATREF.y, s.z + s.f * SEATREF.z * SEATLOOK[cls].sc, s.f > 0 ? 0 : Math.PI) }
      const t = P.tables[P.family.table]
      places.family = { coach: i, seats: { mum: seat('mum'), boy: seat('boy'), catBlack: seat('catBlack'), catTabby: seat('catTabby') }, table: anchor('familyTable', (t.x0 + t.x1) / 2, F + 0.716, t.z, Math.sign(t.x1) > 0 ? Math.PI / 2 : -Math.PI / 2) }
    }
    const what = { B: 'economy', Bacc: 'economy, wheelchair and bicycle space', AR: 'first class and bistro', A: 'first class' }[spec.plan || spec.type]
    coaches.push({ group: g, bogies, length: LENGTH, doors, type: T.code, order: spec.order, label: `Coach ${spec.order} (${what})`, walk })
    colliders.push({ min: [-1.45, 0, -D.HB], max: [1.45, 4.1, D.HB] })
    rig.push({ g, leaves, wheels, bogies, bellows, det, seats, cls, trays, withTray, seatM, trayT, trayGoal, trayBusy: 0, autos, wc, spots, lampAt, lampOn, lamps: 0, handles, alarms: K.alarms, alarm: -1, near: null })
  })

  let wheelAngle = 0, lit = 0, first = true, ins = 0, infoT = 0, flash = 0, prevL = 0, prevR = 0, closeL = 0, closeR = 0
  const levels = mats.lamps.uniforms.uLevel.value, U = inner.u
  const api = { group, coaches, colliders, update, operate, onEvent: null, spec: RAKE_SPEC, bar: places.bar, family: places.family }
  const emit = (type, data) => { if (api.onEvent) api.onEvent(type, data) }

  /** a click on one of the `coach:<what>` controls */
  function operate(object, dir = 1) {
    const op = object?.userData?.op, r = op && rig[op.coach]
    if (!r) return { ok: false, reason: 'not a coach control' }
    const wc = r.wc
    switch (op.type) {
      case 'tray': r.trayGoal[op.index] = r.trayGoal[op.index] > 0.5 ? 0 : 1; r.trayBusy = 1; emit('tableFold', { coach: op.coach }); break
      case 'lamp': {
        const on = r.lampOn[op.index] = r.lampOn[op.index] ? 0 : 1, l = r.lampAt[op.index], k = on ? 1 : 0
        r.spots.setMatrixAt(op.index, _m.makeScale(k, k, k).setPosition(l.x, l.y, l.z)); r.spots.instanceMatrix.needsUpdate = true
        r.lamps += on ? 1 : -1; r.spots.visible = r.lamps > 0
        break
      }
      case 'toiletDoor':
        if (wc.locked) return { ok: false, reason: 'The toilet is locked' }
        wc.a.goal = wc.a.goal > 0.5 ? 0 : 1; emit('coachDoor', { open: wc.a.goal > 0.5, kind: 'toilet' }); break
      case 'toiletLock':
        if (wc.a.open > 0.03 || wc.a.goal > 0.5) return { ok: false, reason: 'Shut the door first' }
        wc.locked = !wc.locked; wc.ind[0].visible = !wc.locked; wc.ind[1].visible = wc.locked; emit('toiletLock', { locked: wc.locked }); break
      case 'lid': wc.lidGoal = wc.lidGoal > 0.5 ? 0 : 1; break
      case 'flush': emit('toiletFlush', { coach: op.coach }); break
      case 'tap': if (wc.tap <= 0) emit('tap', { on: true }); wc.tap = 4; break
      case 'dryer': if (wc.dryer <= 0) emit('handDryer', { on: true }); wc.dryer = 6; break
      case 'soap': emit('soap', { coach: op.coach }); break
      case 'bell': emit('bistroBell', { coach: op.coach }); break
      default: return { ok: false, reason: 'unknown' }
    }
    return { ok: true }
  }

  function update(state, dt, ctx) {
    const rk = state?.rake, coupled = rk?.coupled || false, dr = state?.doors, pl0 = ctx?.player || NOPLAYER
    wheelAngle = (wheelAngle + (rk?.speed || 0) / D.RW * dt) % (Math.PI * 2)
    let pl = dr?.trackLeft, pr = dr?.trackRight
    if (pl === undefined || pr === undefined) { const lx = ctx?.leftIsPlusX ?? true; pl = (lx ? dr?.left : dr?.right) || 0; pr = (lx ? dr?.right : dr?.left) || 0 }
    // train line fed: interior lighting and displays come up over half a second
    const fed = coupled && state?.auxConverterOn ? 1 : 0
    lit = first ? fed : lit + Math.min(Math.max(fed - lit, -dt * 2), dt * 2)
    // the lamps are constant; the eye (the fixed exposure) is not: outside by day it is set for sunlight and the lamps
    // count for little, in the dark they are everything; inside a coach it is set for the coach
    const day = Math.min(1, Math.max(0, ctx?.daylight ?? 1)), inside = pl0.coach >= 0 ? 1 : 0
    ins = first ? inside : ins + Math.min(Math.max(inside - ins, -dt * 2.5), dt * 2.5)
    U.uLit.value = lit * (1.7 * (1 - 0.75 * day) * (1 - ins) + (0.66 - 0.38 * day) * ins)
    U.uWarm.value = 1 - day
    U.uLamp.value = lit * (16 * (1 - 0.75 * day) * (1 - ins) + 2.6 * ins)
    U.uFill.value = day * (0.05 + 0.27 * ins)
    U.uAmb.value = 0.2 + 0.12 * ins
    mats.screen.color.setScalar(lit > 0.5 ? 0.85 : 0.02)
    infoT -= dt
    if (infoT <= 0 && lit > 0.5) { infoT = 0.5; info.update(state) }
    // door lamps: release ring while a side is open, the warning lamp flashing while it closes
    flash = (flash + dt * 2.5) % 1
    closeL = pl < prevL - 1e-5 ? 0.3 : Math.max(0, closeL - dt); closeR = pr < prevR - 1e-5 ? 0.3 : Math.max(0, closeR - dt); prevL = pl; prevR = pr
    levels[0] = pl > 0.004 ? 0.9 : 0; levels[1] = pr > 0.004 ? 0.9 : 0
    levels[2] = coupled === 'west' ? 1.1 : 0; levels[3] = coupled === 'east' ? 1.1 : 0
    levels[4] = lit * 2.2
    levels[5] = closeL > 0 && flash < 0.5 ? 1.6 : 0; levels[6] = closeR > 0 && flash < 0.5 ? 1.6 : 0
    const plug = D.DOOR.plug, trav = D.DOOR.travel, xl = plug * smooth(0, 0.2, pl), zl = trav * smooth(0.12, 1, pl), xr = plug * smooth(0, 0.2, pr), zr = trav * smooth(0.12, 1, pr)
    uDoor[0].value.set(xl, zl, xr, zr); uDoor[1].value.set(xr, zr, xl, zl)
    for (let k = 0; k < outer.length; k++) {
      const o = outer[k], here = coupled === o.which, tail = coupled && !here
      o.cp[0].visible = o.pp[0].visible = !here; o.cp[1].visible = o.pp[1].visible = here
      o.halo.visible = !!tail
    }
    mats.glow.uniforms.uPower.value = 0.5; mats.glow.uniforms.uSize.value = 0.19
    // full interior detail in the coach of the person (or the one nearest the camera) and its two neighbours
    const cam = ctx?.camera?.matrixWorld.elements
    let centre = pl0.coach
    if (centre < 0 && cam) {
      let best = 150 * 150
      for (let i = 0; i < rig.length; i++) { const w = rig[i].g.matrixWorld.elements, dx = w[12] - cam[12], dy = w[13] - cam[13], dz = w[14] - cam[14], d2 = dx * dx + dy * dy + dz * dz; if (d2 < best) { best = d2; centre = i } }
    }
    const alarm = state?.passengerAlarm ? 1 : 0
    for (let i = 0; i < rig.length; i++) {
      const r = rig[i], near = centre >= 0 && Math.abs(i - centre) <= 1
      if (near !== r.near) { r.near = near; r.det.visible = near; r.seats.geometry = G.seat[r.cls][near ? 0 : 1] }
      // doors: plug out, then slide along the wall towards the middle of the coach
      for (let k = 0; k < 4; k++) {
        const d = r.leaves[k], left = d.left
        d.leaf.position.x = d.sx * (left ? xl : xr)
        d.leaf.position.z = -d.ez * (left ? zl : zr)
      }
      // wheelsets follow their bogie's rotation
      for (let k = 0; k < 4; k++) {
        const b = k < 2 ? 0 : 1, yaw = r.bogies[b].rotation.y, dz = (k % 2 ? -1 : 1) * D.AX, zp = b ? -D.BOGIE : D.BOGIE
        _p.set(Math.sin(yaw) * dz, D.RW, zp + Math.cos(yaw) * dz); _q.setFromEuler(_e.set(wheelAngle, yaw, 0))
        r.wheels.setMatrixAt(k, _m.compose(_p, _q, _one))
      }
      r.wheels.instanceMatrix.needsUpdate = true
      // bellows shear to the bisecting plane between this coach and its neighbour
      if (r.bellows[-1]) {
        const t = Math.tan(wrapPi(rig[i + 1].g.rotation.y - r.g.rotation.y) / 2)
        const b0 = r.bellows[-1], b1 = rig[i + 1].bellows[1]
        if (b0.matrix.elements[2] !== t) { b0.matrix.elements[2] = b1.matrix.elements[2] = t; b0.matrixWorldNeedsUpdate = b1.matrixWorldNeedsUpdate = true }
      }
      // ---- the inside: the person in this coach's frame (also when standing in the next coach, by the gangway) ----
      const dc = pl0.coach - i, here = pl0.coach >= 0 && Math.abs(dc) <= 1, px = pl0.x, pz = pl0.z - dc * LENGTH
      for (let k = 0; k < r.autos.length; k++) {
        const a = r.autos[k]
        if (a.auto) {
          const by = here && Math.abs(px - a.cx) < 1.0 && Math.abs(pz - a.cz) < 1.3
          if (by) { if (a.goal < 0.5) { a.goal = 1; emit('coachDoor', { open: true, kind: a.kind }) } a.hold = 3 }
          else if (a.goal > 0.5) { a.hold -= dt; if (a.hold <= 0) { a.goal = 0; emit('coachDoor', { open: false, kind: a.kind }) } }
        }
        if (a.open !== a.goal) {
          a.open = a.goal > a.open ? Math.min(1, a.open + dt / 0.9) : Math.max(0, a.open - dt / 1.2)
          a.mesh.position[a.axis] = a.base + a.slide * smooth(0, 1, a.open); a.bar.open = a.open
        }
      }
      if (r.trayBusy) {
        let busy = 0
        for (let t = 0; t < r.trayT.length; t++) {
          const goal = r.trayGoal[t]; if (r.trayT[t] === goal) continue
          r.trayT[t] = goal > r.trayT[t] ? Math.min(1, r.trayT[t] + dt / 0.35) : Math.max(0, r.trayT[t] - dt / 0.35); busy = 1
          r.trays.setMatrixAt(t, trayMatrix(_m, r.seatM[r.withTray[t]], smooth(0, 1, r.trayT[t]), r.cls))
        }
        r.trays.instanceMatrix.needsUpdate = true; r.trayBusy = busy
      }
      const wc = r.wc
      if (wc) {
        if (wc.lidT !== wc.lidGoal) { wc.lidT = wc.lidGoal > wc.lidT ? Math.min(1, wc.lidT + dt / 0.4) : Math.max(0, wc.lidT - dt / 0.4); wc.lid.rotation.x = -1.72 * smooth(0, 1, wc.lidT) }
        if (wc.tap > 0) { wc.tap -= dt; if (wc.tap <= 0) emit('tap', { on: false }) }
        if (wc.dryer > 0) { wc.dryer -= dt; if (wc.dryer <= 0) emit('handDryer', { on: false }) }
        wc.stream.visible = wc.tap > 0
        const inCab = dc === 0 && pl0.coach >= 0 && Math.abs(px - wc.cx) < wc.hx && Math.abs(pz - wc.cz) < wc.hz
        wc.light.visible = lit > 0.5 && (wc.locked || inCab)
      }
      if (r.alarm !== alarm) {
        r.alarm = alarm
        for (let k = 0; k < r.alarms.length; k++) { const a = r.alarms[k]; _p.set(a.x, a.y, a.z); _q.setFromEuler(_e.set(-0.8 * alarm, a.ez > 0 ? Math.PI : 0, 0)); r.handles.setMatrixAt(k, _m.compose(_p, _q, _one)) }
        r.handles.instanceMatrix.needsUpdate = true
      }
    }
    first = false
  }
  update({ rake: { coupled: false, speed: 0 }, doors: { trackLeft: 0, trackRight: 0 } }, 0, {})
  first = true
  return api
}
