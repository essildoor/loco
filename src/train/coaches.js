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
// ASSUMPTION: the restaurant car's exterior was not among the photographs: the bistro coach uses the 1st class shell.
// ASSUMPTION: tail lamps are built into the end wall of the two outer ends (as on other OeBB coaches).
import * as THREE from 'three'
import { tag, shell } from '../loco/exterior/geo.js'
import { makePaint, makeMulti, makeDecalMaterial, makeGlow } from '../loco/exterior/materials.js'
import { D, TYPES, makeInterior, makeLamps, makeCoachGlass } from './coaches/kit.js'
import { buildShell, buildDoor, buildTrim } from './coaches/body.js'
import { bogieGeo, wheelsetGeo } from './coaches/bogie.js'
import { bellowsGeo, pipesGeo, couplingGeo, TAIL } from './coaches/ends.js'
import { buildInterior } from './coaches/interior.js'
import { makeAtlas, buildDecals, buildLamps } from './coaches/lettering.js'

/** index 0 = the east end of the rake (next to the locomotive at the start) */
export const RAKE_SPEC = [
  { type: 'B', order: 21, serial: '73812290524' },
  { type: 'B', order: 22, serial: '73812290537', flip: true },
  { type: 'B', order: 23, serial: '73812290541', picto: 'bike' },
  { type: 'AR', order: 24, serial: '73818590512' },
  { type: 'A', order: 25, serial: '73811990618' },
]
export const ROUTE = { train: 'RJ 1182', from: 'Hirschbach', to: 'Tannwald' }
const LENGTH = 26.4, FAR2 = 130 * 130, NEAR2 = 118 * 118
const CONTROL = { id: 'coupling', kind: 'toggle', label: 'Coupling: screw coupling, brake pipe, main reservoir pipe, UIC cable' }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a))

export async function createCoaches() {
  const group = new THREE.Group(); group.name = 'rake'
  const atlas = makeAtlas(RAKE_SPEC, ROUTE)
  const mats = {
    paint: makePaint(),
    trim: makeMulti({ amt: 0.08, low: 0.2 }),
    bogie: makeMulti({ dust: [0.085, 0.054, 0.034], amt: 0.22, low: 0.22 }),
    glass: makeCoachGlass(), interior: makeInterior(), decal: makeDecalMaterial(atlas.tex), lamps: makeLamps(atlas.tex), glow: makeGlow(),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
  }
  mats.glow.uniforms.uColor.value.set(1.0, 0.012, 0.006)

  // ---- geometry shared by all coaches ---------------------------------------------------------------------------
  const kit = {}, doorGeo = {}
  for (const type of new Set(RAKE_SPEC.map(s => s.type))) {
    const sh = buildShell(type), inner = buildInterior(type, sh.glass)
    kit[type] = { paint: sh.paint.geometry(), glass: sh.glass.geometry(), interior: inner.geo.geometry(), coarse: inner.coarse, fine: inner.geo.i.length }
  }
  const door = (cls, sx, ez) => doorGeo[`${cls}${sx}${ez}`] ??= buildDoor(cls, sx, ez).geometry()
  const G = { bogie: bogieGeo().geometry(), wheelset: wheelsetGeo().geometry(), bellows: bellowsGeo().geometry(), pipes: [pipesGeo(false).geometry(), pipesGeo(true).geometry()], coupling: [couplingGeo(false).geometry(), couplingGeo(true).geometry()], hit: new THREE.BoxGeometry(0.7, 0.5, 0.5) }
  const mk = (geom, mat, parent, name, cast = true) => { const m = new THREE.Mesh(geom, mat); m.castShadow = cast; m.receiveShadow = true; if (name) m.name = name; parent.add(m); return m }

  const coaches = [], colliders = [], rig = [], outer = []
  RAKE_SPEC.forEach((spec, i) => {
    const T = TYPES[spec.type], k = kit[spec.type], last = RAKE_SPEC.length - 1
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
    const glass = shell(mk(k.glass, mats.glass, body, 'glazing', false)); glass.renderOrder = 3
    const dec = shell(mk(buildDecals(atlas, { type: spec.type, index: i, picto: spec.picto }).geometry(), mats.decal, body, 'lettering', false)); dec.renderOrder = 1
    const lamps = shell(mk(buildLamps(atlas, { index: i, flip: spec.flip, tail: { p: tailChan(1), m: tailChan(-1) } }), mats.lamps, body, 'lamps', false)); lamps.renderOrder = 4
    // interior: its own geometry object over the shared buffers, so that its draw range can follow the camera
    const ig = new THREE.BufferGeometry()
    for (const a in k.interior.attributes) ig.setAttribute(a, k.interior.attributes[a])
    ig.setIndex(k.interior.index); ig.boundingSphere = k.interior.boundingSphere; ig.boundingBox = k.interior.boundingBox
    // the linings cast the shadow of the walls into the saloon (the outer skin, lit from outside, does not)
    const interior = shell(mk(ig, mats.interior, body, 'interior', true))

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
      const inner = new THREE.Group(); inner.rotation.y = e > 0 ? 0 : Math.PI; pivot.add(inner)
      mk(G.bogie, mats.bogie, inner, 'bogieFrame')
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
    coaches.push({ group: g, bogies, length: LENGTH, doors, type: T.code, order: spec.order })
    colliders.push({ min: [-1.45, 0, -D.HB], max: [1.45, 4.1, D.HB] })
    rig.push({ g, leaves, wheels, bogies, bellows, interior, fineOn: null, k })
  })

  let wheelAngle = 0, lit = 0, first = true
  const levels = mats.lamps.uniforms.uLevel.value, uLit = mats.interior.userData.u.uLit

  function update(state, dt, ctx) {
    const rk = state?.rake, coupled = rk?.coupled || false, dr = state?.doors
    wheelAngle = (wheelAngle + (rk?.speed || 0) / D.RW * dt) % (Math.PI * 2)
    let pl = dr?.trackLeft, pr = dr?.trackRight
    if (pl === undefined || pr === undefined) { const lx = ctx?.leftIsPlusX ?? true; pl = (lx ? dr?.left : dr?.right) || 0; pr = (lx ? dr?.right : dr?.left) || 0 }
    // train line fed: interior lighting and displays come up over half a second
    const fed = coupled && state?.auxConverterOn ? 1 : 0
    lit = first ? fed : lit + Math.min(Math.max(fed - lit, -dt * 2), dt * 2)
    // the lamps are constant; by day the eye (the fixed exposure) is set for sunlight, so they count for little
    const day = Math.min(1, Math.max(0, ctx?.daylight ?? 1)), lampK = 1 - 0.75 * day
    uLit.value = lit * lampK
    levels[0] = pl > 0.004 ? 1.3 : 0; levels[1] = pr > 0.004 ? 1.3 : 0
    levels[2] = coupled === 'west' ? 1.1 : 0; levels[3] = coupled === 'east' ? 1.1 : 0
    levels[4] = lit * 2.2
    const dw = lit * 0.16 * (1 - 0.9 * day)
    levels[5] = dw * (1 - smooth(0, 0.12, pl)); levels[6] = dw * (1 - smooth(0, 0.12, pr))
    for (let k = 0; k < outer.length; k++) {
      const o = outer[k], here = coupled === o.which, tail = coupled && !here
      o.cp[0].visible = o.pp[0].visible = !here; o.cp[1].visible = o.pp[1].visible = here
      o.halo.visible = !!tail
    }
    mats.glow.uniforms.uPower.value = 0.5; mats.glow.uniforms.uSize.value = 0.19
    const cam = ctx?.camera?.matrixWorld.elements
    for (let i = 0; i < rig.length; i++) {
      const r = rig[i]
      // doors: plug out, then slide along the wall towards the middle of the coach
      for (let k = 0; k < 4; k++) {
        const d = r.leaves[k], p = d.left ? pl : pr
        d.leaf.position.x = d.sx * D.DOOR.plug * smooth(0, 0.2, p)
        d.leaf.position.z = -d.ez * D.DOOR.travel * smooth(0.12, 1, p)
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
      // seats and vestibule detail only near the camera
      if (cam) {
        const w = r.g.matrixWorld.elements, dx = w[12] - cam[12], dy = w[13] - cam[13], dzc = w[14] - cam[14], d2 = dx * dx + dy * dy + dzc * dzc
        const want = r.fineOn === null ? d2 < FAR2 : r.fineOn ? d2 < FAR2 : d2 < NEAR2
        if (want !== r.fineOn) { r.fineOn = want; r.interior.geometry.setDrawRange(0, want ? r.k.fine : r.k.coarse) }
      }
    }
    first = false
  }
  update({ rake: { coupled: false, speed: 0 }, doors: { trackLeft: 0, trackRight: 0 } }, 0, {})
  first = true
  return { group, coaches, colliders, update, spec: RAKE_SPEC }
}
