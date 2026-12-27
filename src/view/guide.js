// Tutorial hints: works out what the player should do next for the current procedure step and where that is,
// puts a quiet ring on the control (or on the door to go through first) and gives the HUD one line of text.
import * as THREE from 'three'

const KEY = {
  panto: 'P', mcb: 'M', parkingBrake: 'U', throttle: 'W / S', trainBrake: 'D / A', locoBrake: 'T / G', reverser: 'R / F',
  headlights: 'L', cabLight: 'K', wiper: 'Y', sifaPedal: 'Space', hornHigh: 'C', hornLow: 'B', sander: 'X',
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
  let acc = 1, t = 0, lastCab = 0

  const centreOf = o => { _box.setFromObject(o); return _box.getCenter(new THREE.Vector3()) }
  const cabOfZ = z => (z > 0 ? 1 : 2)
  function findControl(step, cab) {
    let best = null, bd = Infinity
    for (const o of interact.targets) {
      const c = o.userData.control
      if (c.id !== step.control) continue
      if (c.kind === 'set' && step.value !== undefined && c.value !== step.value) continue
      if (o.userData.cab && cab && o.userData.cab !== cab) continue
      const d = centreOf(o).distanceToSquared(camera.position)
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
    const step = procedures?.currentStep?.(name, state, controls) ?? null
    g.step = step; g.target = null
    if (!step) return null
    const watch = step.watch?.(state, controls) ?? null
    if (!step.control) return { text: watch ?? step.title, key: null }
    // which cab holds the control
    if (state.activeCab) lastCab = state.activeCab
    // changing ends: with no desk active, the key to turn is in the cab that was NOT just left
    const otherCab = name === 'changeEnds' && step.control === 'deskKey' && step.value === 1 && !state.activeCab && lastCab ? 3 - lastCab : 0
    const wantCab = step.where === 'cab1RearWall' ? 1 : (otherCab || state.activeCab || player.cabHere() || 1)
    let obj = findControl(step, wantCab) ?? findControl(step, 0)
    const inCab = obj?.userData.cab ?? 0
    const outsideTarget = obj && !inCab
    const label = obj?.userData.control.label ?? step.title
    const key = player.mode === 'seated' ? KEY[step.control] ?? null : null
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
    g.target = obj
    const dist = centreOf(obj).distanceTo(camera.position)
    if (inCab && player.cabHere() !== inCab && player.mode === 'seated') return { text: `Stand up, then walk through the machine room to cab ${inCab}`, key: 'E' }
    if (inCab && player.cabHere() !== inCab) return { text: `Walk through the machine room to cab ${inCab}`, distance: dist }
    if (dist > 3.2) return { text: `Go to: ${label}`, distance: dist }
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
  return g
}
