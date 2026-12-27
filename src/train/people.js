// A family in the train and the things from the bar (CLAUDE.md, "The bar and the family").
// createPeople() -> { mum, boy, catBlack, catTabby (each built in its SEAT-ANCHOR frame: origin on the cushion top where
// it meets the backrest, +Z the way the sitter faces, +Y up), barWine, barIceCream (BAR-ANCHOR frame: origin on the
// counter, +Z towards the customer), operate(object, dir), update(state, dt, { camera, daylight, inCoach }), onEvent }
// ASSUMPTION: mum and the boy sit at the window, each with a cat on the aisle seat beside them (which side the window
//   is on is found from where the others are; set root.userData.window = +1 | -1 (sign of the seat's X) to say it).
// ASSUMPTION: the bay's table as seen from mum's seat anchor: near edge at z = 0.775, top at y = +0.271 (TABLE: the
//   first-class bay of src/train/coaches/layout.js, table 0.5 deep). If an object named `familyTable` (the coaches'
//   anchor in the middle of the table top) is a sibling of the seat anchors, the table is taken from it;
//   people.setTable({ top, edge }) sets it by hand; createPeople({ table: { top, edge }, tableDepth, probe: true }).
// ASSUMPTION: the seat cushion under an anchor has the coaches' profile (sculpt.js `cushionY`).
// The camera is read as the coordinator leaves it (posed after this update, so one frame old); what the player carries
// is parented to that camera. Extra event besides the contract's: 'hello' ({ who }) when the player greets someone.
import * as THREE from 'three'
import { makeMum, makeBoy, NAMES_BOY } from './people/cast.js'
import { makeTabby, makeBlack, blanket } from './people/cat.js'
import { makeBar, makeGlass, makeCone } from './people/bar.js'
import { LIGHT } from './people/materials.js'
import { reach, clamp, lerp, sstep, cushionY } from './people/sculpt.js'

/** who they are: the labels of the controls use these names (null -> "her" / "him" / "the cat") */
export const NAMES = { mum: '', boy: '', catBlack: '', catTabby: '' }

/** the table of the bay as seen from a seat anchor: z of its near edge, y of its top */
export const TABLE = { edge: 0.775, top: 0.271 }

const DEG = Math.PI / 180
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const _a = V3(), _b = V3(), _c = V3(), _d = V3(), _e = V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4()
const UP = V3(0, 1, 0), X1 = V3(1, 0, 0)
const ease = t => t * t * (3 - 2 * t)
const approach = (v, goal, rate, dt) => v + (goal - v) * (1 - Math.exp(-rate * dt))
let seed = 12345
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }

// ---- an arm that reaches: wrist target and hand rotation, both relative to the bind pose -------------------------------
function armCtl(fig, n) {
  const a = fig.arms[n], R = fig.rig
  const c = {
    S: a.S.clone(), l1: a.l1, l2: a.l2, pole: V3(...a.pole), dU: a.E.clone().sub(a.S).normalize(), dF: a.W.clone().sub(a.E).normalize(), W0: a.W.clone(),
    bu: R['armU' + n], bf: R['armF' + n], bh: R['hand' + n],
    W: a.W.clone(), Q: new THREE.Quaternion(), fromW: a.W.clone(), fromQ: new THREE.Quaternion(), toW: a.W.clone(), toQ: new THREE.Quaternion(), k: 1, dur: 1, arc: 0, E: V3(),
    wob: new THREE.Quaternion(),
  }
  c.go = (W, Q, dur, arc = 0) => { c.fromW.copy(c.W); c.fromQ.copy(c.Q); c.toW.copy(W); if (Q) c.toQ.copy(Q); else c.toQ.identity(); c.k = 0; c.dur = dur; c.arc = arc }
  c.update = dt => {
    if (c.k < 1) { c.k = Math.min(1, c.k + dt / c.dur); const e = ease(c.k); c.W.lerpVectors(c.fromW, c.toW, e); c.W.y += c.arc * Math.sin(Math.PI * e); c.Q.slerpQuaternions(c.fromQ, c.toQ, e) }
    _a.copy(c.W); reach(c.S, _a, c.l1, c.l2, c.pole, c.E)
    _b.subVectors(c.E, c.S).normalize(); c.bu.quaternion.setFromUnitVectors(c.dU, _b)
    _b.subVectors(_a, c.E).normalize(); _q.setFromUnitVectors(c.dF, _b)
    c.bf.quaternion.copy(c.bu.quaternion).invert().multiply(_q)
    c.bh.quaternion.copy(_q).invert().multiply(c.Q).multiply(c.wob)
  }
  return c
}

// ---- a person: gaze, blinks, breath, smile ---------------------------------------------------------------------------
function person(fig, who) {
  const R = fig.rig, f = fig.spec.face, hs = fig.hs
  for (const b of [R.neck, R.head, R.eyeL, R.eyeR]) b.rotation.order = 'YXZ'
  const P = {
    who, fig, R, win: 1, look: 'window', lookT: 2 + rand() * 3, greet: 0, near: false,
    yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, sacY: 0, sacP: 0, sacT: 1, blink: 0, blinkT: 2 + rand() * 3, smile: 0.3, smileGoal: 0.3, jaw: 0, jawGoal: 0, tiltBack: 0, nod: 0,
    target: V3(), tmp: V3(), arms: { L: armCtl(fig, 'L'), R: armCtl(fig, 'R') }, seq: [], seqT: 0, seqI: 0, busy: false,
    lidClose: (f.lidUp + f.lidLow - 3) * DEG, relax: who === 'boy' ? 0.03 : 0.07, breathT: rand() * 5, period: who === 'boy' ? 3.1 : 4.2,
    mouth: V3(...fig.hp(0, f.mouthY, fig.prof.frontZ(0, f.mouthY) + 0.004)), pivot: V3(...fig.pivot),
  }
  /** a little script: [[seconds to wait, fn], ...] run one after the other */
  P.play = steps => { P.seq = steps; P.seqI = 0; P.seqT = steps.length ? steps[0][0] : 0; P.busy = steps.length > 0 }
  P.update = (dt, t, camLocal, other, held) => {
    // script
    while (P.busy) { if (P.seqT > 0) { P.seqT -= dt; break } const s = P.seq[P.seqI]; s[1]?.(); P.seqI++; if (P.seqI >= P.seq.length) { P.busy = false; break } P.seqT += P.seq[P.seqI][0] }
    // where to look
    P.lookT -= dt
    if (P.lookT <= 0) P.choose()
    const tg = P.target
    if (P.look === 'player') tg.copy(camLocal)
    else if (P.look === 'other' && other) tg.copy(other)
    else if (P.look === 'item' && held) tg.copy(held)
    else if (P.look === 'table') tg.set(P.win * 0.1, 0.3, 0.75)
    else tg.set(P.win * 3, P.pivot.y + 0.25, P.pivot.z + 1.4 + 0.5 * Math.sin(t * 0.13))
    _a.subVectors(tg, P.pivot)
    const yawT = clamp(Math.atan2(_a.x, _a.z), -1.25, 1.25), pitchT = clamp(-Math.atan2(_a.y, Math.hypot(_a.x, _a.z)), -0.5, 0.6)
    const lazy = P.look === 'window' ? 0.82 : 0.9          // the head does most of it, the eyes the rest
    P.yaw = approach(P.yaw, yawT * lazy, 3.2, dt); P.pitch = approach(P.pitch, pitchT * 0.8 + P.tiltBack, 3.2, dt)
    P.nod = Math.max(0, P.nod - dt)
    const idle = 0.02 * Math.sin(t * 0.37 + P.period) + 0.012 * Math.sin(t * 0.83), nod = 0.09 * Math.sin(P.nod * 9) * Math.min(1, P.nod)
    R.neck.rotation.set(P.pitch * 0.3, P.yaw * 0.35, 0); R.head.rotation.set(P.pitch * 0.7 + idle * 0.5 + nod, P.yaw * 0.65 + idle, 0.03 * Math.sin(t * 0.21 + P.period) + P.yaw * 0.05)
    P.sacT -= dt; if (P.sacT <= 0) { P.sacT = 0.5 + rand() * 1.8; P.sacY = (rand() - 0.5) * 0.07; P.sacP = (rand() - 0.5) * 0.04 }
    P.eyeYaw = approach(P.eyeYaw, clamp(yawT - P.yaw + P.sacY, -0.5, 0.5), 14, dt); P.eyePitch = approach(P.eyePitch, clamp(pitchT - P.pitch + P.sacP, -0.3, 0.35), 14, dt)
    R.eyeL.rotation.set(P.eyePitch, P.eyeYaw, 0); R.eyeR.rotation.set(P.eyePitch, P.eyeYaw, 0)
    // blink
    P.blinkT -= dt; if (P.blinkT <= 0) { P.blinkT = 2.2 + rand() * 4.5; P.blink = 0.22 }
    let b = 0; if (P.blink > 0) { P.blink -= dt; const x = 1 - P.blink / 0.22; b = x < 0.35 ? x / 0.35 : 1 - (x - 0.35) / 0.65 }
    const lid = P.lidClose * Math.max(b, P.relax + 0.1 * P.smile) + Math.max(-0.1, P.eyePitch) * 0.6
    R.lidL.rotation.x = lid; R.lidR.rotation.x = lid
    // mouth
    P.smile = approach(P.smile, P.smileGoal, 5, dt); P.jaw = approach(P.jaw, P.jawGoal, 9, dt)
    for (let i = 0; i < 2; i++) { const bn = i ? R.mouthR : R.mouthL, sg = i ? -1 : 1, r = bn.userData.rest; bn.position.set(r.x + sg * 0.0022 * hs * P.smile, r.y + (0.0046 * P.smile - 0.001 * P.jaw) * hs, r.z - 0.0012 * hs * P.smile) }
    { const r = R.jaw.userData.rest; R.jaw.position.set(r.x, r.y - 0.0045 * hs * P.jaw, r.z) }
    // breath
    P.breathT += dt
    { const r = R.breath.userData.rest, k = Math.sin(P.breathT * 2 * Math.PI / P.period); R.breath.position.set(r.x, r.y + 0.0022 * k, r.z + 0.0042 * k) }
    P.arms.L.update(dt); P.arms.R.update(dt)
  }
  P.choose = () => {
    const r = rand()
    if (P.greet > 0) { P.look = 'player'; P.lookT = P.greet; P.greet = 0; return }
    if (P.hold) { P.look = r < 0.4 ? 'item' : r < 0.65 && P.near ? 'player' : r < 0.85 ? 'other' : 'window'; P.lookT = 1.5 + rand() * 3; return }
    if (P.near) P.look = r < 0.45 ? 'player' : r < 0.72 ? 'window' : r < 0.9 ? 'other' : 'table'
    else P.look = r < 0.6 ? 'window' : r < 0.9 ? 'other' : 'table'
    P.lookT = (P.look === 'window' ? 4 : 2) + rand() * 5
  }
  P.lookAt = (what, secs) => { P.look = what; P.lookT = secs }
  return P
}

// ---- a cat ----------------------------------------------------------------------------------------------------------
function cat(fig, who) {
  const R = fig.rig
  for (const b of [R.neck, R.head, R.eyeL, R.eyeR]) b.rotation.order = 'YXZ'
  const C = {
    who, fig, R, loaf: fig.spec.pose === 'loaf', look: 'idle', lookT: 1, yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, target: V3(), idleYaw: 0, idlePitch: 0,
    open: [0.2, 0.2], openGoal: [0.2, 0.2], blinkT: 3, blink: 0, purr: 0, wink: 0, push: 0, earT: 1, ear: [0, 0], earGoal: [0, 0], tailT: 2, flick: 0, flickA: 0, breathT: rand() * 3, track: 0, vel: 0,
    lidClose: (fig.spec.lidUp + fig.spec.lidLow - 2) * DEG, headPos: V3(...fig.pose.head), awake: 0,
  }
  C.update = (dt, t, camLocal, near, moving, heldIce) => {
    const purring = C.purr > 0
    if (purring) { C.purr -= dt; if (C.purr <= 0) C.onPurr?.(false) }
    C.lookT -= dt
    if (C.lookT <= 0) {
      const r = rand()
      if (C.loaf) { C.awake = near ? (r < 0.55 ? 1 : 0.35) : (r < 0.15 ? 0.6 : 0); C.look = C.awake > 0.5 && near ? 'player' : 'idle'; C.lookT = 4 + rand() * 7 }
      else { C.look = heldIce ? 'ice' : moving > 0.5 ? 'window' : near && r < 0.5 ? 'player' : r < 0.8 ? 'window' : 'idle'; C.lookT = 2.5 + rand() * 5 }
      C.idleYaw = (rand() - 0.5) * 0.9; C.idlePitch = (rand() - 0.5) * 0.25
    }
    if (heldIce && !C.loaf && C.look !== 'ice') { C.look = 'ice'; C.lookT = 3 }
    let yawT = C.idleYaw, pitchT = C.idlePitch
    if ((C.look === 'player' || C.look === 'ice') && camLocal) {
      _a.copy(camLocal); if (C.look === 'ice' && heldIce) _a.copy(heldIce)
      _a.sub(C.headPos); yawT = Math.atan2(_a.x, _a.z); pitchT = -Math.atan2(_a.y, Math.hypot(_a.x, _a.z))
    } else if (C.look === 'window') {
      // the landscape goes by: follow a point, jump back, follow the next
      const sp = Math.min(1, moving)
      C.track += dt * (0.55 + 0.5 * sp) * (sp > 0.05 ? 1 : 0); if (C.track > 1) C.track -= 1
      const saw = sp > 0.05 ? (C.track < 0.82 ? lerp(0.42, -0.42, C.track / 0.82) : lerp(-0.42, 0.42, (C.track - 0.82) / 0.18)) : 0.1 * Math.sin(t * 0.3)
      yawT = C.winYaw + saw * C.vel; pitchT = -0.12
    }
    yawT = clamp(yawT, -1.5, 1.5); pitchT = clamp(pitchT - C.push * 0.5, -0.7, 0.5)
    const rate = C.look === 'window' && C.track > 0.82 ? 16 : C.loaf ? 2.2 : 4.5
    C.yaw = approach(C.yaw, yawT, rate, dt); C.pitch = approach(C.pitch, pitchT, rate, dt)
    C.push = approach(C.push, purring && !C.loaf ? 1 : 0, 3, dt)
    R.neck.rotation.set(C.pitch * 0.35, C.yaw * 0.4, 0); R.head.rotation.set(C.pitch * 0.65, C.yaw * 0.6, C.push * 0.12 * Math.sin(t * 1.7))
    R.head.position.y = R.head.userData.rest.y + 0.012 * C.push
    C.eyeYaw = approach(C.eyeYaw, clamp(yawT - C.yaw, -0.3, 0.3), 10, dt); C.eyePitch = approach(C.eyePitch, clamp(pitchT - C.pitch, -0.2, 0.2), 10, dt)
    R.eyeL.rotation.set(C.eyePitch, C.eyeYaw, 0); R.eyeR.rotation.set(C.eyePitch, C.eyeYaw, 0)
    // eyes: how far open (0 shut .. 1 wide), slow blinks; a purring cat shuts them, the big one keeps one eye on you
    C.blinkT -= dt; if (C.blinkT <= 0) { C.blinkT = 3 + rand() * 6; C.blink = near && rand() < 0.4 ? 1.6 : 0.3 }
    let bl = 0; if (C.blink > 0) { C.blink -= dt; bl = Math.sin(Math.min(1, C.blink / 0.3) * Math.PI * 0.5) ; if (C.blink > 0.3) bl = 1 }
    C.wink = Math.max(0, C.wink - dt)
    const base = C.loaf ? 0.12 + 0.6 * C.awake : (C.look === 'ice' ? 1 : 0.86)
    C.openGoal[0] = purring ? (C.loaf && C.wink > 0 ? 0.75 : 0.06) : base; C.openGoal[1] = purring ? 0.06 : base
    for (let i = 0; i < 2; i++) { C.open[i] = approach(C.open[i], C.openGoal[i], purring ? 3 : 5, dt); const o = Math.max(0, C.open[i] * (1 - bl)); (i ? R.lidR : R.lidL).rotation.x = C.lidClose * (1 - o) }
    // ears turn, each a little on its own
    C.earT -= dt; if (C.earT <= 0) { C.earT = 0.8 + rand() * 3; const k = near || C.look === 'ice' ? 1 : 0.5; C.earGoal[0] = (rand() - 0.4) * 0.5 * k; C.earGoal[1] = (rand() - 0.4) * 0.5 * k }
    for (let i = 0; i < 2; i++) { C.ear[i] = approach(C.ear[i], C.earGoal[i], 9, dt); const e = i ? R.earR : R.earL, sg = i ? -1 : 1; e.rotation.set(-0.1 * C.push, sg * C.ear[i], -sg * 0.25 * C.push) }
    // tail: the tip flicks now and then
    C.tailT -= dt; if (C.tailT <= 0) { C.tailT = (near ? 1.5 : 3) + rand() * 5; C.flick = 1; C.flickA = (0.25 + rand() * 0.3) * (rand() < 0.5 ? -1 : 1) }
    C.flick = Math.max(0, C.flick - dt * 1.3)
    const fk = Math.sin(C.flick * Math.PI * 3) * C.flick * C.flickA + (purring ? 0.05 * Math.sin(t * 2.1) : 0)
    R.tail3.rotation.y = fk * 0.5; R.tail4.rotation.y = fk; R.tail4.rotation.x = -Math.abs(fk) * 0.4
    // breath, and the purr through the whole body
    C.breathT += dt; const br = 1 + 0.02 * Math.sin(C.breathT * 2 * Math.PI / (C.loaf ? 3.4 : 2.7)) + (purring ? 0.004 * Math.sin(t * 150) : 0)
    R.breath.scale.set(br, br, 1)
  }
  return C
}

export async function createPeople(opt = {}) {
  const T = { ...TABLE, ...opt.table }
  NAMES_BOY.name = NAMES.boy          // he signs his drawing
  const mumF = makeMum(T), boyF = makeBoy(T)
  // the cats are made for a seat with the window at +X (the aisle at -X) and turned over if it is the other way round
  const BLACK_CAT = { pos: [0.0, cushionY(0.215) + 0.009, 0.215], yaw: -0.62, pitch: -0.055, k: 1.1, lift: 0.009 }, TABBY_CAT = { pos: [0.0, cushionY(0.2) + 0.001, 0.2], yaw: 0.5, pitch: -0.05, k: 0.92, lift: 0.001 }
  const inv = c => new THREE.Matrix4().compose(V3(...c.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(c.pitch, c.yaw, 0)), V3(c.k, c.k, c.k)).invert()
  const blackF = makeBlack(false, (S, { B }) => S.with(inv(BLACK_CAT), () => blanket(S, B.root))), tabbyF = makeTabby()
  const place = (f, c) => { f.body.position.set(...c.pos); f.body.rotation.set(c.pitch, c.yaw, 0); const root = new THREE.Group(); root.name = f.spec.name; root.add(f.group); f.root = root; f.at = c; return root }
  const bar = makeBar()
  const figs = { mum: mumF, boy: boyF, catBlack: blackF, catTabby: tabbyF }
  mumF.root = mumF.group; boyF.root = boyF.group
  boyF.rig.dab.scale.setScalar(0.001)
  const api = {
    mum: mumF.group, boy: boyF.group, catBlack: place(blackF, BLACK_CAT), catTabby: place(tabbyF, TABBY_CAT), barWine: bar.wine, barIceCream: bar.ice,
    figures: figs, onEvent: null, state: null,
  }
  const emit = (type, data) => api.onEvent?.(type, data)

  // ---- what there is to click on: plain boxes that are never drawn (the skinned meshes are not ray-tested)
  const ghost = new THREE.MeshBasicMaterial({ visible: false })
  const proxy = (parent, id, size, pos) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), ghost); m.position.set(...pos); m.userData.control = { id, kind: 'toggle', label: '' }; m.userData.people = true; parent.add(m); return m.userData.control }
  const ctl = {
    mum: proxy(mumF.group, 'family:mum', [0.46, 0.84, 0.62], [0, 0.42, T.edge - 0.2]),
    boy: proxy(boyF.group, 'family:boy', [0.38, 0.72, 0.5], [0, 0.32, 0.36]),
    catBlack: proxy(blackF.body, 'family:catBlack', [0.3, 0.26, 0.5], [0, 0.12, 0.02]),
    catTabby: proxy(tabbyF.body, 'family:catTabby', [0.24, 0.42, 0.3], [0, 0.2, 0]),
    wine: proxy(bar.wine, 'family:wine', [0.34, 0.34, 0.34], [0, 0.17, 0]),
    ice: proxy(bar.ice, 'family:iceCream', [0.34, 0.24, 0.34], [0, 0.12, -0.02]),
  }
  const nm = k => NAMES[k]

  // ---- the state of the little game
  const st = api.state = { carryWine: false, carryIce: false, mumGlass: false, wineLevel: 0, boyCone: false, eaten: 0, licks: 0, pour: -1, scoop: -1, dab: 0, dabT: 0, t: 0 }
  const mum = person(mumF, 'mum'), boy = person(boyF, 'boy'), blackCat = cat(blackF, 'catBlack'), tabbyCat = cat(tabbyF, 'catTabby')
  api.actors = { mum, boy, blackCat, tabbyCat }

  // mum's glass rides on her right hand: upright, its foot on the table when the hand lies there
  const mumGlass = makeGlass(bar.glassMat); mumGlass.visible = false; mumGlass.userData.people = true
  {
    const a = mumF.arms.R, o = _a.set(-0.004, -0.03, 0.072).applyMatrix4(_m.extractRotation(a.M))
    mumGlass.position.set(o.x, T.top - a.W.y + 0.001, o.z); mumF.rig.handR.add(mumGlass)
  }
  const boyCone = makeCone(bar.food); boyCone.visible = false
  {
    const a = boyF.arms.R, o = _a.set(0, -0.017, 0.046).applyMatrix4(_m.extractRotation(a.M))
    boyCone.position.set(o.x, o.y - 0.066, o.z); boyF.rig.handR.add(boyCone)
  }
  boyCone.traverse(o => { o.userData.people = true })
  // what the player carries
  const heldGlass = makeGlass(bar.glassMat), heldCone = makeCone(bar.food)
  const held = new THREE.Group(); held.name = 'people-held'; held.add(heldGlass, heldCone); heldGlass.visible = heldCone.visible = false; heldGlass.userData.people = heldCone.userData.people = true
  held.traverse(o => { o.userData.people = true; o.frustumCulled = false })
  const H = {
    glass: { obj: heldGlass, off: V3(0.25, -0.385, -0.47), fly: 0, dur: 0.4, from: V3(), to: null, out: false, pos: V3(), sway: V3() },
    cone: { obj: heldCone, off: V3(-0.26, -0.365, -0.46), fly: 0, dur: 0.4, from: V3(), to: null, out: false, pos: V3(), sway: V3() },
  }

  // ---- poses of the arms (figure space, relative to the bind pose)
  const qDrink = new THREE.Quaternion().setFromAxisAngle(V3(-1, 0, 0), 58 * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(UP, 72 * DEG))
  const qSip = qDrink.clone()
  const mR = mum.arms.R, gOff = mumGlass.position.clone()
  const wDrink = mum.mouth.clone().add(V3(0, 0.004, 0.03)).sub(_a.copy(gOff).add(V3(0, 0.2, 0)).applyQuaternion(qDrink))
  const wToast = V3(-0.17, T.top + 0.2, mR.W0.z - 0.02), qToast = new THREE.Quaternion().setFromAxisAngle(V3(-1, 0, 0), -8 * DEG)
  const wReach = V3(), wTmp = V3()
  const bR = boy.arms.R, bL = boy.arms.L, cOff = boyCone.position.clone()
  const wHold = V3(-0.07, 0.275, 0.50), qHold = new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), -6 * DEG)
  const qLick = new THREE.Quaternion().setFromAxisAngle(V3(-1, 0, 0), 26 * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(UP, 38 * DEG))
  const wLick = V3(), qWave = new THREE.Quaternion(), wWave = V3(0.2, 0.47, 0.4)
  const topOfCone = () => lerp(0.2, 0.118, clamp(st.eaten / 0.85))
  const setLick = () => { wLick.copy(boy.mouth).add(_b.set(0, -0.012, 0.03)).sub(_a.copy(cOff).add(_c.set(0, topOfCone(), 0)).applyQuaternion(qLick)) }
  const reachTo = (P, arm, camLocal, out) => { _a.copy(camLocal).sub(arm.S); _a.y = clamp(_a.y, -0.25, 0.1) * 0.6; _a.normalize(); out.copy(arm.S).addScaledVector(_a, (arm.l1 + arm.l2) * 0.9); return out }

  // ---- labels
  function labels() {
    const full = st.mumGlass && st.wineLevel > 0.5
    ctl.mum.label = st.carryWine ? (full ? (nm('mum') ? `${nm('mum')} still has her wine` : 'She still has her wine') : (nm('mum') ? `Give ${nm('mum')} the glass of wine` : 'Give her the glass of wine')) : (nm('mum') ? `Say hello to ${nm('mum')}` : 'Say hello')
    ctl.boy.label = st.carryIce ? (nm('boy') ? `Give ${nm('boy')} the ice cream` : 'Give him the ice cream') : (nm('boy') ? `Say hello to ${nm('boy')}` : 'Say hello')
    const catLabel = (k, c) => c.purr > 0 ? `${nm(k) || 'The cat'} is purring` : (k === 'catTabby' && st.carryIce ? `${nm(k) || 'The cat'} wants your ice cream` : `Stroke ${nm(k) || 'the cat'}`)
    ctl.catBlack.label = catLabel('catBlack', blackCat); ctl.catTabby.label = catLabel('catTabby', tabbyCat)
    ctl.wine.label = st.carryWine ? 'You are carrying a glass of wine' : 'Pour a glass of white wine'
    ctl.ice.label = st.carryIce ? 'You are carrying an ice cream' : 'Take an ice cream'
  }
  labels()
  api.controls = ctl

  // ---- scripts
  const camL = { mum: V3(0, 0.6, 2), boy: V3(0, 0.6, 2), catBlack: V3(0, 0.6, 2), catTabby: V3(0, 0.6, 2) }
  const sip = () => [
    [0, () => { mR.go(wDrink, qSip, 0.95, 0.02); mum.lookAt('item', 2.6); mum.tiltBack = 0 }],
    [0.8, () => { mum.jawGoal = 0.7; mum.tiltBack = -0.16 }],
    [1.0, () => { st.wineLevel = Math.max(0, st.wineLevel - 0.2); mumGlass.userData.setLevel(st.wineLevel); mum.jawGoal = 0; mum.tiltBack = 0; mR.go(mR.W0, null, 1.0, 0.03) }],
    [1.0, () => { emit('glass', { on: 'table' }); mum.smileGoal = 0.45; mum.next = 22 + rand() * 20 }],
  ]
  const sipSteps = sip()
  const giveWine = [
    [0, () => { reachTo(mum, mR, camL.mum, wReach); mR.go(wReach, null, 0.42, 0.02); mum.lookAt('player', 3.4); mum.smileGoal = 1; H.glass.out = true; H.glass.fly = 0; H.glass.dur = 0.42 }],
    [0.42, () => { st.carryWine = false; heldGlass.visible = false; H.glass.out = false; st.mumGlass = true; st.wineLevel = 1; mumGlass.visible = true; mumGlass.userData.setLevel(1); mR.go(wToast, qToast, 0.6, 0.02); labels() }],
    [0.55, () => { emit('thanks', { who: 'mum' }); mum.nod = 0.7 }],
    [0.75, null],
    ...sip().map((s, i) => i === 3 ? [1.0, () => { emit('glass', { on: 'table' }); mum.smileGoal = 0.55; mum.next = 18 + rand() * 14; labels() }] : s),
  ]
  const lick = [
    [0, () => { setLick(); bR.go(wLick, qLick, 0.5, 0.01); boy.lookAt('item', 1.6); boy.tiltBack = 0.12 }],
    [0.45, () => { boy.jawGoal = 1 }],
    [0.55, () => { st.licks++; st.eaten = Math.min(1, st.eaten + (st.eaten > 0.85 ? 0.05 : 1 / 21)); boyCone.userData.setEaten(st.eaten); boy.jawGoal = 0; if (st.licks === 3) st.dab = 1 }],
    [0.15, () => { boy.tiltBack = 0; if (st.eaten >= 1) { st.boyCone = false; boyCone.visible = false; boy.hold = false; bR.go(bR.W0, null, 0.8, 0.03); boy.smileGoal = 0.6; st.dabT = 14 } else { bR.go(wHold, qHold, 0.5, 0.0); boy.next = 2.6 + rand() * 3.2 } }],
  ]
  const giveIce = [
    [0, () => { reachTo(boy, bR, camL.boy, wReach); bR.go(wReach, null, 0.4, 0.03); boy.lookAt('player', 0.9); boy.greet = 0; boy.smileGoal = 1; H.cone.out = true; H.cone.fly = 0; H.cone.dur = 0.4 }],
    [0.4, () => { st.carryIce = false; heldCone.visible = false; H.cone.out = false; st.boyCone = true; st.eaten = 0; st.licks = 0; boyCone.visible = true; boyCone.userData.setEaten(0); boy.hold = true; bR.go(wHold, qHold, 0.55, 0.02); boy.lookAt('item', 1.2); labels() }],
    [0.45, () => { emit('thanks', { who: 'boy' }); boy.lookAt('player', 1.4) }],
    [1.3, () => { boy.next = 0.2 }],
  ]
  const wave = [
    [0, () => { // the open hand up, palm to the player
      _a.copy(camL.boy).sub(bL.S).setY(0).normalize()
      _m.makeBasis(_b.crossVectors(_c.copy(_a).negate(), UP).normalize(), _c, UP)      // target: fingers up, back of the hand away from the player
      _m2.extractRotation(boyF.arms.L.M); qWave.setFromRotationMatrix(_m.multiply(_m2.transpose()))
      wWave.set(clamp(0.16 + 0.1 * _a.x, 0.1, 0.24), 0.46, 0.34 + 0.08 * _a.z); bL.go(wWave, qWave, 0.45, 0.03); boy.waving = 2.0; boy.smileGoal = 1 }],
    [2.1, () => { bL.go(bL.W0, null, 0.6, 0.04); boy.waving = 0 }],
    [1.2, () => { boy.smileGoal = boy.hold ? 0.8 : 0.5 }],
  ]

  function hello(P) {
    P.greet = 0; P.lookAt('player', 4.5); P.smileGoal = 1; P.nod = P.who === 'mum' ? 0.7 : 0; P.calm = 4
    if (P.who === 'boy' && !boy.waving && !(boy.busy && boy.seq !== wave)) boy.play(wave)
    emit('hello', { who: P.who })
  }
  function stroke(C, k) {
    if (C.purr <= 0) { C.onPurr?.(true) }
    C.purr = 6.5; C.lookT = 0.1; C.flick = 1; C.flickA = 0.3
    if (C.loaf) C.wink = 2.6
    else if (rand() < 0.55) emit('meow', { who: k })
    labels()
  }
  // one purr sound for both: on when the first starts, off when the last stops
  blackCat.onPurr = on => { if (on || tabbyCat.purr <= 0) emit('purr', { on, who: 'catBlack' }); labels() }
  tabbyCat.onPurr = on => { if (on || blackCat.purr <= 0) emit('purr', { on, who: 'catTabby' }); labels() }

  api.operate = (object, dir) => {
    const id = object?.userData?.control?.id ?? object
    if (id === 'family:wine') { if (!st.carryWine && st.pour < 0) { st.pour = 0; st.poured = false; st.taken = false } }
    else if (id === 'family:iceCream') { if (!st.carryIce && st.scoop < 0) { st.scoop = 0; st.scooped = false; emit('freezer', { open: true }) } }
    else if (id === 'family:mum') { if (st.carryWine && !(st.mumGlass && st.wineLevel > 0.5) && !mum.busy) mum.play(giveWine); else hello(mum) }
    else if (id === 'family:boy') { if (st.carryIce && !(boy.busy && boy.seq === giveIce)) { boy.waving = 0; bL.go(bL.W0, null, 0.4); boy.play(giveIce) } else hello(boy) }
    else if (id === 'family:catBlack') stroke(blackCat, 'catBlack')
    else if (id === 'family:catTabby') stroke(tabbyCat, 'catTabby')
    labels()
  }

  /** dev page and tests: put the game into a state at once */
  api.debug = ({ give = [], carry = [], stroke: sk = [] } = {}) => {
    if (carry.includes('wine')) { st.carryWine = true; heldGlass.visible = true; heldGlass.userData.setLevel(1) }
    if (carry.includes('ice')) { st.carryIce = true; heldCone.visible = true; heldCone.userData.setEaten(0) }
    if (give.includes('wine')) { st.mumGlass = true; st.wineLevel = 0.8; mumGlass.visible = true; mumGlass.userData.setLevel(0.8); mum.next = 6; mum.smileGoal = 0.55 }
    if (give.includes('ice')) { st.boyCone = true; st.eaten = 0.1; st.licks = 2; boyCone.visible = true; boyCone.userData.setEaten(0.1); boy.hold = true; bR.go(wHold, qHold, 0.01); boy.next = 1.5; boy.smileGoal = 0.8 }
    if (sk.includes('black')) stroke(blackCat, 'catBlack')
    if (sk.includes('tabby')) stroke(tabbyCat, 'catTabby')
    labels()
  }

  // ---- which side the window is on, from where the others sit
  let placed = false
  const sideOf = (root, others) => {
    const w = root.userData.window ?? root.parent?.userData.window; if (w) return Math.sign(w)
    _m.copy(root.matrixWorld).invert()
    for (const o of others) { if (!o.parent) continue; _a.setFromMatrixPosition(o.matrixWorld).applyMatrix4(_m); if (Math.abs(_a.z) < 0.5 && Math.abs(_a.x) > 0.3 && Math.abs(_a.x) < 0.75) return o.userData.aisle ? -Math.sign(_a.x) : Math.sign(_a.x) }
    return 1
  }
  function settle() {
    for (const k of ['mum', 'boy', 'catBlack', 'catTabby']) api[k].updateWorldMatrix(true, false)
    api.mum.userData.aisle = api.boy.userData.aisle = false; api.catBlack.userData.aisle = api.catTabby.userData.aisle = true
    // a person's window is away from the cat beside them; a cat's window is towards the person beside it
    mum.win = sideOf(api.mum, [api.catBlack, api.catTabby]); boy.win = sideOf(api.boy, [api.catBlack, api.catTabby])
    for (const [c, f] of [[blackCat, blackF], [tabbyCat, tabbyF]]) { const w = sideOf(f.root, [api.mum, api.boy]); f.group.scale.x = w; f.mirrorTag(w < 0); c.winYaw = 1.05 - f.at.yaw; c.win = w }
    placed = true
    // the table: the coaches' own anchor of it (`familyTable`: the middle of the top, contract "The bar and the family")
    let ta = opt.tableAnchor || null
    for (let p = api.mum.parent, n = 0; p && !ta && n < 4; p = p.parent, n++) for (const ch of p.children) if (ch.name === 'familyTable') { ta = ch; break }
    if (ta && api.mum.parent) {
      ta.updateWorldMatrix(true, false); _m.copy(api.mum.matrixWorld).invert(); _a.setFromMatrixPosition(ta.matrixWorld).applyMatrix4(_m)
      const edge = _a.z - (opt.tableDepth ?? 0.5) / 2
      if (Math.abs(_a.y - T.top) < 0.08 && Math.abs(edge - T.edge) < 0.1) { api.setTable({ top: _a.y, edge }); api.tableFrom = 'anchor' }
    }
    if (opt.probe === true) try { probe() } catch (err) { console.warn('[people] probe failed', err) }
  }
  /** the table is `top` above mum's seat anchor, its near edge `edge` in front of it: arms, glass and the drawing follow */
  api.setTable = ({ top = T.top, edge = T.edge } = {}) => {
    const dy = top - T.top, dz = clamp(edge - T.edge, -0.06, 0.07); T.top += dy; T.edge += dz
    for (const a of [mum.arms.L, mum.arms.R]) { a.W0.y += dy; a.W0.z += dz; if (a.k >= 1 && !mum.busy) { a.W.copy(a.W0); a.toW.copy(a.W0) } }
    wToast.y += dy; wToast.z += dz
    const tb = boyF.rig.table; tb.position.y += dy; tb.position.z += dz
    api.table = { ...T }
  }
  /** feel for the real table top and the seat cushions with a few rays (only with `createPeople({ probe: true })`) */
  function probe() {
    const roots = ['mum', 'boy', 'catBlack', 'catTabby'].map(k => api[k]).filter(r => r.parent), parents = roots.map(r => r.parent)
    if (!api.mum.parent) return
    let room = api.mum.parent
    const meshes = o => { let n = 0; o.traverse(x => { if (x.isMesh) n++ }); return n }
    roots.forEach(r => r.parent.remove(r))
    try {
      while (room.parent && meshes(room) < 4) room = room.parent
      if (meshes(room) > 4000) return
      const ray = new THREE.Raycaster(); ray.far = 0.6; ray.params.Line.threshold = 0.0005; ray.params.Points.threshold = 0.0005
      const down = (root, x, y, z) => {       // -> height of what lies below (x, y, z) in the root's frame, or null
        ray.ray.origin.set(x, y, z).applyMatrix4(root.matrixWorld); ray.ray.direction.set(0, -1, 0).transformDirection(root.matrixWorld)
        for (const h of ray.intersectObject(room, true)) if (h.object.isMesh && h.object.visible) { _m.copy(root.matrixWorld).invert(); return _a.copy(h.point).applyMatrix4(_m).y }
        return null
      }
      const top = down(api.mum, 0, T.top + 0.3, T.edge + 0.22)
      if (top != null && Math.abs(top - T.top) < 0.05) {
        let edge = null
        for (let z = T.edge - 0.14; z < T.edge + 0.14; z += 0.01) { const y = down(api.mum, 0, top + 0.1, z); if (y != null && Math.abs(y - top) < 0.012) { edge = z - 0.005; break } }
        api.setTable({ top, edge: edge ?? T.edge }); api.probed = { top, edge }
      }
      for (const f of [blackF, tabbyF]) {
        if (!parents[roots.indexOf(f.root)]) continue
        const c = f.at, y = down(f.root, 0, c.pos[1] + 0.3, c.pos[2])
        if (y != null && Math.abs(y - (c.pos[1] - c.lift)) < 0.04) f.body.position.y = y + c.lift
      }
    } finally { roots.forEach((r, i) => parents[i].add(r)) }
  }

  // ---- every frame
  // The coordinator poses the coaches (and with them these figures) before this update and moves the camera after it:
  // camera.matrixWorld still belongs to the last frame. So everything relative to the camera is worked out against
  // the figures' matrices of the last frame too (kept in `prev`), or the gaze would lag by the train's travel per frame.
  const camW = V3(), camF = V3(), camR = V3(), camU = V3(), prevF = V3(0, 0, -1), prevP = V3(), other = { mum: V3(), boy: V3() }, itemL = V3(), iceL = V3(), yawQ = new THREE.Quaternion(), camQ = new THREE.Quaternion(), camInv = new THREE.Matrix4()
  const prev = { mum: new THREE.Matrix4(), boy: new THREE.Matrix4(), catBlack: new THREE.Matrix4(), catTabby: new THREE.Matrix4(), wine: new THREE.Matrix4(), ice: new THREE.Matrix4() }
  const live = { mum: api.mum, boy: api.boy, catBlack: blackF.body, catTabby: tabbyF.body, wine: bar.wine, ice: bar.ice }
  const KEYS = Object.keys(prev), keep = () => { for (let i = 0; i < KEYS.length; i++) prev[KEYS[i]].copy(live[KEYS[i]].matrixWorld) }
  let lit = 1, first = true, familyCoach = null, vel = 0, hadCam = false, hadPrev = false
  const posePour = { p: V3(), q: new THREE.Quaternion() }
  {
    const d = V3(0.955, -0.3, 0).normalize(); posePour.q.setFromUnitVectors(UP, d)
    posePour.p.copy(bar.POUR).add(V3(-0.006, 0.238, 0)).addScaledVector(d, -0.3)
  }
  bar.wine.add(held)       // in the scene from the start (so the post chain's scan knows its glass); it moves to the camera on the first frame

  api.update = (state, dt, ctx = {}) => {
    const camera = ctx.camera, day = clamp(ctx.daylight ?? 1), inCoach = ctx.inCoach ?? -1, ins = inCoach >= 0 ? 1 : 0
    st.t += dt
    const anyParent = api.mum.parent || api.boy.parent || api.catBlack.parent || api.catTabby.parent
    if (!placed && anyParent) settle()
    if (!hadPrev) { keep(); hadPrev = true }
    // the light of the coach (as src/train/coaches.js works it out for its own surfaces)
    const fed = state?.rake?.coupled && state?.auxConverterOn ? 1 : 0
    lit = first ? fed : lit + clamp(fed - lit, -dt * 2, dt * 2); first = false
    LIGHT.uLit.value = lit * (1.7 * (1 - 0.75 * day) * (1 - ins) + (0.50 - 0.22 * day) * ins); LIGHT.uFill.value = day * (0.05 + 0.27 * ins); LIGHT.uAmb.value = 0.2 + 0.12 * ins
    if (!camera) return
    camW.setFromMatrixPosition(camera.matrixWorld)
    const e = camera.matrixWorld.elements; camR.set(e[0], e[1], e[2]).normalize(); camU.set(e[4], e[5], e[6]).normalize(); camF.set(-e[8], -e[9], -e[10]).normalize()

    // ---- the family: only alive while the player is in their coach (or right beside them)
    let dist = 1e9
    if (api.mum.parent) { _a.setFromMatrixPosition(prev.mum); dist = _a.distanceTo(camW) }
    if (ins && dist < 3) familyCoach = inCoach
    const here = dist < 4 || (ins && (familyCoach == null ? dist < 16 : inCoach === familyCoach))
    const show = dist < 70
    api.mum.visible = api.boy.visible = api.catBlack.visible = api.catTabby.visible = show
    if (!here && api.active && (blackCat.purr > 0 || tabbyCat.purr > 0)) { blackCat.purr = tabbyCat.purr = 0; emit('purr', { on: false }); labels() }   // the player has left: no purr left running
    api.active = here
    if (here && placed) {
      const near = dist < 5.2 && ins === 1
      const spd = Math.abs(state?.rake?.speed ?? state?.speed ?? 0) || (state?.speedKmh ?? 0) / 3.6
      for (let i = 0; i < 2; i++) {
        const P = PEOPLE[i][0], root = PEOPLE[i][1], key = PEOPLE[i][2]
        _m.copy(prev[key]).invert(); camL[key].copy(camW).applyMatrix4(_m)
        // the direction to the window, for the light on the face
        _a.set(P.win, 0, 0).transformDirection(root.matrixWorld); P.fig.mesh.material.userData.u.uWin.value.copy(_a)
      }
      // each looks at the other's face
      if (api.boy.parent && api.mum.parent) {
        _m.copy(api.mum.matrixWorld).invert(); other.mum.set(boyF.headC[0], boyF.headC[1], boyF.headC[2]).applyMatrix4(api.boy.matrixWorld).applyMatrix4(_m)
        _m.copy(api.boy.matrixWorld).invert(); other.boy.set(mumF.headC[0], mumF.headC[1], mumF.headC[2]).applyMatrix4(api.mum.matrixWorld).applyMatrix4(_m)
      }
      for (let i = 0; i < 2; i++) {
        const P = BOTH[i]
        if (near && !P.near) { P.greet = 3.5 + rand() * 2; P.lookT = 0.3 + rand() * 0.5; P.smileGoal = 0.85; P.calm = 5; if (P.who === 'boy' && !boy.busy) boy.play(wave) }
        P.near = near
        if (P.calm > 0) { P.calm -= dt; if (P.calm <= 0 && !P.busy) P.smileGoal = P.hold || (P.who === 'mum' && st.mumGlass) ? 0.6 : 0.35 }
      }
      // mum sips now and then; the boy licks
      if (st.mumGlass && st.wineLevel > 0.01 && !mum.busy) { mum.next -= dt; if (mum.next <= 0) mum.play(sipSteps) }
      if (st.boyCone && !boy.busy) { boy.next -= dt; if (boy.next <= 0) boy.play(lick) }
      if (boy.waving > 0) { boy.waving -= dt; bL.wob.setFromAxisAngle(_a.copy(camL.boy).sub(bL.S).setY(0).normalize(), 0.38 * Math.sin(st.t * 13) * Math.min(1, boy.waving * 2)) } else bL.wob.identity()
      if (st.dabT > 0) { st.dabT -= dt; if (st.dabT <= 0) st.dab = 0 }
      boyF.rig.dab.scale.setScalar(Math.max(0.001, approach(boyF.rig.dab.scale.x, st.dab, 6, dt)))
      // legs: his feet do not reach the floor, so they swing
      { const R = boyF.rig, k = boy.hold ? 0.6 : 1; R.shinL.rotation.x = 0.16 * k * Math.sin(st.t * 2.3) + 0.05; R.shinR.rotation.x = 0.16 * k * Math.sin(st.t * 2.3 + 2.2) + 0.03; R.spine.rotation.set(0.012 * Math.sin(st.t * 0.9), 0.03 * Math.sin(st.t * 0.47), 0.014 * Math.sin(st.t * 0.61)) }
      itemL.copy(mR.W).add(_a.set(0.02, 0.12, 0.06))
      mum.hold = st.mumGlass && mum.busy
      mum.update(dt, st.t, camL.mum, other.mum, itemL)
      itemL.copy(bR.W).add(_a.set(0, 0.14, 0.04))
      boy.update(dt, st.t, camL.boy, other.boy, itemL)
      // the cats
      vel = approach(vel, Math.min(1, spd / 6), 2, dt)
      for (let i = 0; i < 2; i++) {
        const C = CATS[i][0], f = CATS[i][1], key = CATS[i][2]
        if (!f.root.parent) continue
        _m.copy(prev[key]).invert(); camL[key].copy(camW).applyMatrix4(_m)
        // which way the train runs as the cat sits: the landscape goes the other way
        if (spd > 0.3) { _a.setFromMatrixPosition(f.root.matrixWorld); _b.subVectors(_a, C.last || _a); (C.last ||= V3()).copy(_a); _c.set(0, 0, 1).transformDirection(f.body.matrixWorld); C.vel = approach(C.vel || 0, _b.dot(_c) >= 0 ? -1 : 1, 3, dt) }
        let ice = null
        if (key === 'catTabby' && st.carryIce) { iceL.setFromMatrixPosition(heldCone.matrixWorld); iceL.y += 0.15; iceL.applyMatrix4(_m); ice = iceL }
        C.update(dt, st.t, camL[key], near, vel, ice)
        _a.set(f.group.scale.x, 0, 0).transformDirection(f.root.matrixWorld); f.mesh.material.userData.u.uWin.value.copy(_a)
      }
    }

    // ---- the bar: pouring a glass, taking a cone
    if (st.pour >= 0) {
      st.pour += dt; const p = st.pour, B = bar.bottle
      const k = ease(clamp(p / 0.55)) * (1 - ease(clamp((p - 1.8) / 0.55)))
      B.position.lerpVectors(bar.BREST.p, posePour.p, k); B.position.y += 0.1 * Math.sin(Math.PI * k) * (k < 1 ? 1 : 0); B.quaternion.slerpQuaternions(bar.BREST.q, posePour.q, k)
      const flow = p > 0.55 && p < 1.75
      if (flow && !st.poured) { st.poured = true; emit('pour', {}) }
      const lv = clamp((p - 0.6) / 1.1); bar.pourGlass.userData.setLevel(st.taken ? 0 : lv)
      bar.stream.visible = flow
      if (flow) { const y1 = bar.POUR.y + 0.2385, y0 = bar.POUR.y + lerp(0.096, 0.15, lv); bar.stream.position.set(bar.POUR.x - 0.004, (y0 + y1) / 2, bar.POUR.z); bar.stream.scale.set(1, y1 - y0, 1) }
      if (p > 1.95 && !st.taken) { st.taken = true; st.carryWine = true; bar.pourGlass.visible = false; heldGlass.visible = true; heldGlass.userData.setLevel(1); H.glass.fly = 0; H.glass.dur = 0.4; H.glass.out = false; H.glass.in = true; labels() }
      if (p > 3.2) { st.pour = -1; bar.pourGlass.visible = true; bar.pourGlass.userData.setLevel(0) }
    }
    if (st.scoop >= 0) {
      st.scoop += dt; const p = st.scoop, k = ease(clamp(p / 0.35)) * (1 - ease(clamp((p - 1.15) / 0.4)))
      bar.lid.position.copy(bar.lid.userData.slide).multiplyScalar(k)
      if (p > 0.35 && !st.scooped) { bar.cone.visible = true; bar.cone.userData.setEaten(0); const r = clamp((p - 0.35) / 0.45); bar.cone.position.set(-0.02, lerp(-0.02, 0.2, ease(r)), -0.06) }
      if (p > 0.8 && !st.scooped) { st.scooped = true; st.carryIce = true; bar.cone.visible = false; heldCone.visible = true; heldCone.userData.setEaten(0); H.cone.fly = 0; H.cone.dur = 0.4; H.cone.in = true; H.cone.out = false; labels() }
      if (p > 1.6) { st.scoop = -1; bar.lid.position.set(0, 0, 0); emit('freezer', { open: false }) }
    }

    // ---- what the player carries: fixed to the camera at the lower edge of the view, upright, swaying a little
    if (heldGlass.visible || heldCone.visible) {
      if (held.parent !== camera) camera.add(held)
      if (!hadCam) { prevF.copy(camF); prevP.copy(camW); hadCam = true }
      _a.subVectors(camF, prevF); const sx = -_a.dot(camR), sy = -_a.dot(camU); prevF.copy(camF)
      const riding = ins === 1; _b.subVectors(camW, prevP); prevP.copy(camW); const mv = riding ? 0 : Math.min(1, _b.length() / Math.max(dt, 1e-3) / 1.4)
      st.bob = (st.bob || 0) + dt * 7 * mv
      camQ.setFromRotationMatrix(camera.matrixWorld); camInv.copy(camera.matrixWorld).invert()
      yawQ.setFromAxisAngle(UP, Math.atan2(-camF.x, -camF.z))
      for (let i = 0; i < 2; i++) {
        const key = HELD[i], h = H[key]; if (!h.obj.visible) continue
        h.sway.x = clamp(approach(h.sway.x + sx * 0.5, 0, 7, dt), -0.05, 0.05); h.sway.y = clamp(approach(h.sway.y + sy * 0.4, 0, 7, dt), -0.04, 0.04)
        const bob = 0.004 * Math.sin(st.bob + (key === 'cone' ? 1.3 : 0)) * mv
        _c.set(h.off.x + h.sway.x, h.off.y + h.sway.y + bob, h.off.z)
        if (h.in) {              // on its way from the counter
          h.fly += dt / h.dur; const q = ease(clamp(h.fly))
          if (key === 'glass') _d.copy(bar.POUR).applyMatrix4(prev.wine); else _d.copy(bar.cone.position).applyMatrix4(prev.ice)
          _d.applyMatrix4(camInv); h.pos.lerpVectors(_d, _c, q); h.pos.y += 0.05 * Math.sin(Math.PI * q); if (h.fly >= 1) h.in = false
        } else if (h.out) {      // on its way into a hand
          h.fly += dt / h.dur; const q = ease(clamp(h.fly)), root = key === 'glass' ? api.mum : api.boy, tgt = key === 'glass' ? mumGlass : boyCone
          _m.copy(root.matrixWorld).invert(); _d.setFromMatrixPosition(tgt.matrixWorld).applyMatrix4(_m).applyMatrix4(prev[key === 'glass' ? 'mum' : 'boy']).applyMatrix4(camInv)
          h.pos.lerpVectors(_c, _d, q)
        } else h.pos.copy(_c)
        // upright in the world whatever way the camera looks
        _q.setFromAxisAngle(camR, key === 'glass' ? -0.06 - h.sway.y * 1.5 : 0.1 - h.sway.y * 1.5).multiply(_q2.setFromAxisAngle(camF, (key === 'glass' ? 0.05 : -0.12) + h.sway.x * 2)).multiply(yawQ)
        h.obj.position.copy(h.pos); h.obj.quaternion.copy(camQ).invert().multiply(_q)
      }
    }
    keep()
  }
  const PEOPLE = [[mum, api.mum, 'mum'], [boy, api.boy, 'boy']], BOTH = [mum, boy], CATS = [[blackCat, blackF, 'catBlack'], [tabbyCat, tabbyF, 'catTabby']], HELD = ['glass', 'cone']
  return api
}
