// Aim-and-click interaction: finds the object under the crosshair that carries userData.control and operates it.
// Contract (CLAUDE.md): userData.control = { id, kind: 'toggle'|'multi'|'lever'|'momentary'|'set', label, values?, min?, max?, step?, value? }
import * as THREE from 'three'

const ray = new THREE.Raycaster()
const centre = new THREE.Vector2(0, 0)

export function createInteract({ camera, dom, sim, getCab, handlers }) {
  // handlers: { door(id, obj), seat(cab, obj), points(obj), refused(reason) }
  const it = { roots: [], targets: [], target: null, control: null, object: null, held: null, repeat: 0, enabled: true }
  ray.far = 3.2

  /** Collect every object with a control under these roots (call again after modules load). */
  it.scan = roots => {
    it.roots = roots; it.targets = []
    for (const r of roots) r?.traverse(o => { if (o.userData?.control) it.targets.push(o) })
    return it.targets.length
  }

  const find = o => { while (o) { if (o.userData?.control) return o; o = o.parent } return null }
  const current = c => sim.controls?.[c.id]
  const visible = o => { while (o) { if (!o.visible) return false; o = o.parent } return true }

  function hintFor(c) {
    switch (c.kind) {
      case 'lever': return 'click: forward  ·  shift-click: back  ·  wheel: fine'
      case 'multi': return 'click: next position  ·  shift-click: previous'
      case 'momentary': return 'hold the mouse button'
      case 'set': return 'click'
      default: return 'click'
    }
  }

  function apply(o, dir) {
    const c = o.userData.control, cab = o.userData.cab ?? getCab()
    if (c.id === 'points') return handlers.points(o)
    if (c.id.startsWith('door:')) return handlers.door(c.id, o)
    if (c.id.startsWith('seat:')) return handlers.seat(+c.id.slice(5), o)
    if (handlers.custom?.(c, o, dir)) return
    let v
    const cur = current(c)
    if (c.kind === 'set') v = c.value
    else if (c.kind === 'toggle') v = cur ? 0 : 1
    else if (c.kind === 'multi') {
      const vals = c.values ?? [0, 1]
      let i = vals.indexOf(cur); if (i < 0) i = 0
      i = Math.max(0, Math.min(vals.length - 1, i + dir)); v = vals[i]
    } else if (c.kind === 'lever') {
      const step = c.step ?? 0.05, min = c.min ?? 0, max = c.max ?? 1
      v = Math.max(min, Math.min(max, Math.round(((cur ?? 0) + dir * step) / step) * step))
      if (Math.abs(v) < step / 2) v = 0
    } else return
    const r = sim.set(c.id, v, cab)
    if (r && r.ok === false && r.reason) handlers.refused?.(r.reason)
  }

  dom.addEventListener('mousedown', e => {
    if (!it.enabled || !it.object || document.pointerLockElement !== dom) return
    const o = it.object, c = o.userData.control
    const dir = (e.button === 2 || e.shiftKey) ? -1 : 1
    if (c.kind === 'momentary') { sim.press(c.id, o.userData.cab ?? getCab()); it.held = o; return }
    apply(o, dir)
    if (c.kind === 'lever') { it.held = o; it.heldDir = dir; it.repeat = 0.35 }
  })
  window.addEventListener('mouseup', () => {
    if (it.held?.userData.control.kind === 'momentary') sim.release(it.held.userData.control.id, it.held.userData.cab ?? getCab())
    it.held = null
  })
  dom.addEventListener('contextmenu', e => e.preventDefault())
  dom.addEventListener('wheel', e => {
    if (!it.enabled || !it.object || document.pointerLockElement !== dom) return
    const c = it.object.userData.control
    if (c.kind === 'lever' || c.kind === 'multi') { apply(it.object, e.deltaY < 0 ? 1 : -1); e.preventDefault() }
  }, { passive: false })

  /** operate what the crosshair is on (tests, and keys that stand in for a click) */
  it.use = (dir = 1) => { if (it.object) apply(it.object, dir); return !!it.object }

  let acc = 0
  it.update = (dt, allowCab) => {
    if (it.held && it.held.userData.control.kind === 'lever') {
      it.repeat -= dt
      if (it.repeat <= 0) { apply(it.held, it.heldDir); it.repeat = 0.09 }
    }
    acc += dt
    if (acc < 0.05) return
    acc = 0
    it.object = null; it.target = null
    if (!it.enabled) return
    ray.setFromCamera(centre, camera)
    const hits = ray.intersectObjects(it.targets, true)
    for (const h of hits) {
      const o = find(h.object)
      if (!o || !visible(h.object)) continue
      const cab = o.userData.cab
      if (cab && cab !== allowCab) continue   // cab controls only from inside that cab
      const c = o.userData.control
      it.object = o
      it.target = { label: c.label ?? c.id, hint: hintFor(c) }
      break
    }
  }
  return it
}
