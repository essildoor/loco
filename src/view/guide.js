// Tutorial hints: works out what the player should do next for the current procedure step and where that is,
// puts a quiet ring on the control (or on the door to go through first) and gives the HUD one line of text.
import * as THREE from 'three'

const KEY = {
  panto: 'P', mcb: 'M', parkingBrake: 'U', throttle: 'W / S', trainBrake: 'D / A', locoBrake: 'T / G', reverser: 'R / F',
  headlights: 'L', doors: '1 / 2 / 3', cabLight: 'K', wiper: 'Y', sifaPedal: 'Space', hornHigh: 'C', hornLow: 'B', sander: 'X',
}
const _box = new THREE.Box3(), _c = new THREE.Vector3(), _p = new THREE.Vector3(), _l = new THREE.Vector3()

function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  g.strokeStyle = 'rgba(255,190,70,1)'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke()
  g.strokeStyle = 'rgba(255,190,70,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

export function createGuide({ scene, camera, sim, procedures, interact, player, locoRoot, getProcedure, doorOpen }) {
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, toneMapped: false, fog: false }))
  ring.renderOrder = 9999; ring.visible = false; ring.frustumCulled = false; scene.add(ring)
  const arrow = document.createElement('div')
  arrow.style.cssText = 'position:fixed;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:16px solid rgba(255,190,70,.9);pointer-events:none;display:none;z-index:20;filter:drop-shadow(0 1px 2px #000a)'
  document.body.appendChild(arrow)

  const g = { on: true, hint: null, target: null, step: null }
  let acc = 1, t = 0, lastCab = 0, refusal = null

  // What the sim would refuse a step for, and the control that puts it right.
  function prerequisite(step, state, controls) {
    const id = step.control, v = step.value
    const deskStep = step.where === 'desk'
    if (deskStep && controls.emergencyStop && id !== 'emergencyStop') return { text: 'The emergency stop button is pressed: click it to release it first', control: 'emergencyStop', key: 'Backspace' }
    if ((id === 'mcb' && v === 1) || id === 'reverser') {
      if (controls.throttle) return { text: 'The power lever is not at 0: put it back to 0 first', control: 'throttle', key: 'Q' }
    }
    if (id === 'mcb' && v === 1 && !(state.panto[0].contact || state.panto[1].contact)) return { text: 'The pantograph is not on the wire yet', control: 'panto', value: 1, key: 'P' }
    if (id === 'parkingBrake' && v === 0 && state.mainRes < 4.8) return { text: `Wait for air: main reservoir ${state.mainRes.toFixed(1)} / 4.8 bar` }
    if (id === 'throttle' && v === undefined && /returned to 0/i.test(state.tractionInhibit || '')) return { text: 'Traction was locked: power lever back to 0 first, then forward again', key: 'Q' }
    if (id === 'throttle' && v === undefined && state.tractionInhibit && !/lever/i.test(state.tractionInhibit)) return { text: `Traction is locked: ${state.tractionInhibit}` }
    return null
  }

  const centreOf = o => { _box.setFromObject(o); return _box.getCenter(new THREE.Vector3()) }
  const cabOfZ = z => (z > 0 ? 1 : 2)
  function findControl(step, cab) {
    let best = null, bd = Infinity
    for (const o of interact.targets) {
      const c = o.userData.control
      if (c.id !== step.control) continue
      if (c.kind === 'set' && step.value !== undefined && c.value !== step.value) continue
      if (o.userData.cab && cab && o.userData.cab !== cab) continue
      // the coupling meant is the one at the locomotive's end of the train, not the one nearest the player
      const d = centreOf(o).distanceToSquared(c.id === 'coupling' ? locoRoot.position : camera.position)
      if (d < bd) { bd = d; best = o }
    }
    return best
  }
  function doorHandle(cab) { // the nearest door handle of that cab
    let best = null, bd = Infinity
    for (const o of interact.targets) {
      if (!o.userData.control.id.startsWith('door:')) continue
      const c = centreOf(o); _l.copy(c); locoRoot.worldToLocal(_l)
      if (cabOfZ(_l.z) !== cab) continue
      const d = c.distanceToSquared(camera.position)
      if (d < bd) { bd = d; best = { obj: o, pos: c, side: Math.sign(_l.x) } }
    }
    return best
  }

  function think() {
    const state = sim.state, controls = sim.controls
    const name = getProcedure()
    let step = procedures?.currentStep?.(name, state, controls) ?? null
    g.step = step; g.target = null
    if (!step) return null
    const stepV = typeof step.value === 'function' ? step.value(state, controls) : step.value
    step = stepV === step.value ? step : { ...step, value: stepV }
    const watch = step.watch?.(state, controls) ?? null
    if (!step.control) return { text: watch ?? step.title, key: null }
    // running towards a stop: say how far it is, and only call for the brake when it is time (0.6 m/s2 plus a margin)
    if (step.control === 'trainBrake' && step.value === undefined && watch && state.station && player.cabHere()) {
      const v = Math.abs(state.speed || 0), d = state.station.distance
      if (d > v * v / 1.2 + 120 + v * 5) return { text: `Run to ${state.station.name}: keep to ${Math.round(state.speedLimit)} km/h`, key: null }
      return { text: `Brake now: ${watch}`, key: player.mode === 'seated' ? KEY.trainBrake ?? 'D / A' : null }
    }
    // which cab holds the control
    if (state.activeCab) lastCab = state.activeCab
    // changing ends: with no desk active, the key to turn is in the cab that was NOT just left
    const otherCab = name === 'changeEnds' && step.control === 'deskKey' && step.value === 1 && !state.activeCab && lastCab ? 3 - lastCab : 0
    const wantCab = step.where === 'cab1RearWall' ? 1 : (otherCab || state.activeCab || player.cabHere() || 1)
    let obj = findControl(step, wantCab) ?? findControl(step, 0)
    const inCab = obj?.userData.cab ?? 0
    const outsideTarget = obj && !inCab
    const label = obj?.userData.control.label ?? step.title
    const walkKeys = step.control === 'throttle' || step.control === 'trainBrake'   // W/S and D/A walk while standing
    const key = player.mode === 'seated' || (player.cabHere() && !walkKeys) ? KEY[step.control] ?? null : null
    if (!obj) return { text: step.title, key }

    if (inCab && player.mode === 'walk') {             // get aboard first
      const d = doorHandle(inCab)
      if (!d) return { text: `Climb into cab ${inCab}`, key: 'E' }
      g.target = d.obj
      const dist = d.pos.distanceTo(camera.position)
      if (dist > 3.2) return { text: `Walk to the cab ${inCab} door`, distance: dist }
      if (!doorOpen(d.obj)) return { text: 'Open the cab door: aim at the handle and click' }
      return { text: 'Climb in', key: 'E' }
    }
    if (outsideTarget && player.mode !== 'walk') {      // get down first
      if (player.mode === 'seated') return { text: 'Stand up', key: 'E' }
      const d = doorHandle(player.cabHere() || 1)
      if (d) { g.target = d.obj; if (!doorOpen(d.obj)) return { text: 'Open the cab door and climb down' } }
      return { text: 'Go to the cab door and climb down', key: 'E' }
    }
    // something else has to be put right first: point at that instead
    const pre = prerequisite(step, state, controls)
    if (pre) {
      const po = pre.control && (findControl({ control: pre.control, value: pre.value }, inCab || wantCab) ?? findControl({ control: pre.control, value: pre.value }, 0))
      if (po) obj = po
      g.target = po || null
      if (!po || centreOf(po).distanceTo(camera.position) <= 3.2) return { text: pre.text, key: player.cabHere() ? pre.key ?? null : null }
    }
    g.target = obj
    const dist = centreOf(obj).distanceTo(camera.position)
    if (inCab && player.cabHere() !== inCab && player.mode === 'seated') return { text: `Stand up, then walk through the machine room to cab ${inCab}`, key: 'E' }
    if (inCab && player.cabHere() !== inCab) return { text: `Walk through the machine room to cab ${inCab}`, distance: dist }
    if (dist > 3.2) return { text: `Go to: ${label}`, distance: dist }
    if (refusal && t - refusal.t < 8) return { text: `Not yet: ${refusal.reason}`, key }
    const how = obj.userData.control.kind === 'lever' ? 'aim at it, then click or turn the wheel' : obj.userData.control.kind === 'momentary' ? 'aim at it and hold the mouse button' : 'aim at it and click'
    return { text: `${label}: ${how}`, key }
  }

  g.update = dt => {
    t += dt; acc += dt
    if (acc > 0.2) { acc = 0; g.hint = g.on ? think() : null; if (!g.on) g.target = null }
    const o = g.on ? g.target : null
    if (!o) { ring.visible = false; arrow.style.display = 'none'; return }
    _c.copy(centreOf(o))
    ring.position.copy(_c)
    const s = 0.05 + 0.006 * Math.sin(t * 3.2)
    ring.scale.set(s, s, 1); ring.material.opacity = 0.75 + 0.2 * Math.sin(t * 3.2); ring.visible = true
    // edge arrow when the target is off screen
    _p.copy(_c).project(camera)
    const behind = _p.z > 1
    if (behind || Math.abs(_p.x) > 0.96 || Math.abs(_p.y) > 0.94) {
      let x = _p.x, y = _p.y
      if (behind) { x = -x; y = -y }
      const m = Math.max(Math.abs(x), Math.abs(y)) || 1; x = x / m * 0.9; y = y / m * 0.86
      arrow.style.display = 'block'
      arrow.style.left = `${(x * 0.5 + 0.5) * innerWidth - 9}px`; arrow.style.top = `${(-y * 0.5 + 0.5) * innerHeight - 8}px`
      arrow.style.transform = `rotate(${Math.atan2(x, y)}rad)`
    } else arrow.style.display = 'none'
  }
  g.setOn = v => { g.on = !!v }
  /** The sim refused a control: say why on the hint line for a few seconds. */
  g.refused = reason => { refusal = { reason, t }; acc = 1 }
  return g
}
