// First-person player: walks the world, climbs into the cabs, walks through the locomotive, sits in the driver's seat.
// World mode keeps a world position; aboard / seated keep a position in the locomotive frame, so the player rides along.
import * as THREE from 'three'
import { nearestTrack } from '../sim/track.js'

const EYE = 1.62, RADIUS = 0.28, WALK = 1.9, RUN = 6.5, INSIDE = 1.3
const FLOOR_Y = 1.5
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4()

export function createPlayer({ camera, dom, groundHeight, world, loco }) {
  // world: { colliders: [{min,max}], floors: [{min:[x,z],max:[x,z],y}] }
  // loco:  { root, colliders: [{min,max}] (loco frame), rects: [{min:[x,z],max:[x,z]}] (aboard walk areas), seats: {1:{eye},2:{eye}}, doorOpen(cab, side) -> bool, speed() }
  const p = {
    mode: 'walk',              // 'walk' | 'aboard' | 'seated' | 'free'
    pos: new THREE.Vector3(),  // feet, world (walk) or loco frame (aboard)
    yaw: 0, pitch: 0,          // radians; world (walk) or loco frame (aboard / seated)
    cab: 0,                    // seated in which cab
    fov: 62, zoom: false,
    keys: new Set(),
    locked: false,
    prompt: null, action: null,
    enabled: true,
  }
  const sens = 0.0021

  dom.addEventListener('mousemove', e => {
    if (!p.locked || !p.enabled) return
    p.yaw -= e.movementX * sens * (p.zoom ? 0.4 : 1)
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - e.movementY * sens * (p.zoom ? 0.4 : 1)))
  })
  document.addEventListener('pointerlockchange', () => { p.locked = document.pointerLockElement === dom })
  p.lock = () => { if (!p.locked) dom.requestPointerLock?.()?.catch?.(() => {}) }
  p.unlock = () => { if (p.locked) document.exitPointerLock() }

  const inRects = (x, z) => { for (const r of loco.rects) if (x >= r.min[0] && x <= r.max[0] && z >= r.min[1] && z <= r.max[1]) return true; return false }
  const nearestInRects = (x, z) => {
    let best = null, bd = Infinity
    for (const r of loco.rects) {
      const cx = Math.max(r.min[0], Math.min(r.max[0], x)), cz = Math.max(r.min[1], Math.min(r.max[1], z)), d = (cx - x) ** 2 + (cz - z) ** 2
      if (d < bd) { bd = d; best = [cx, cz] }
    }
    return best
  }
  const hitBox = (b, x, y, z) => x > b.min[0] - RADIUS && x < b.max[0] + RADIUS && z > b.min[2] - RADIUS && z < b.max[2] + RADIUS && y + 1.7 > b.min[1] && y + 0.35 < b.max[1]
  const toLoco = (x, y, z) => _v.set(x, y, z).applyMatrix4(_m.copy(loco.root.matrixWorld).invert())
  function blocked(x, y, z) {
    for (const b of world.colliders) if (hitBox(b, x, y, z)) return true
    const l = toLoco(x, y, z)
    if (Math.abs(l.z) < 11 && Math.abs(l.x) < 3) for (const b of loco.colliders) if (hitBox(b, l.x, l.y, l.z)) return true
    for (const v of loco.others ?? []) {
      const q = _v.set(x, y, z).applyMatrix4(_m.copy(v.root.matrixWorld).invert())
      if (Math.abs(q.z) < 15 && Math.abs(q.x) < 3) for (const b of v.colliders) if (hitBox(b, q.x, q.y, q.z)) return true
    }
    return false
  }
  function surface(x, z, feetY) {
    let y = groundHeight(x, z)
    if (y < 0.5 && y > -1.2) { // near the formation: stand on the ballast and sleepers, not in them
      const n = nearestTrack(x, z)
      if (n.dist < 3.4) y = Math.max(y, n.dist < 1.5 ? -0.17 : -0.17 - (n.dist - 1.5) / 1.9 * 0.43)
    }
    for (const f of world.floors) if (x >= f.min[0] && x <= f.max[0] && z >= f.min[1] && z <= f.max[1] && f.y > y && f.y <= feetY + 1.3) y = f.y
    return y
  }

  // door spots in the loco frame: [cab, side, outside x, inside x, z]
  const doors = [[1, 'L', 2.25, 0.95, 7.3], [1, 'R', -2.25, -0.95, 7.3], [2, 'L', -2.25, -0.95, -7.3], [2, 'R', 2.25, 0.95, -7.3]]

  p.placeWorld = (x, z, yaw = 0) => { p.mode = 'walk'; p.pos.set(x, surface(x, z, 50), z); p.yaw = yaw; p.pitch = 0 }
  p.placeAboard = (x, z, yaw = Math.PI) => { p.mode = 'aboard'; p.pos.set(x, FLOOR_Y, z); p.yaw = yaw; p.pitch = 0 }
  p.sit = cab => {
    if (p.mode === 'walk') return
    p.mode = 'seated'; p.cab = cab; p.yaw = cab === 1 ? Math.PI : 0; p.pitch = -0.12
  }
  p.stand = () => {
    if (p.mode !== 'seated') return
    const e = loco.seats[p.cab].eye, back = p.cab === 1 ? -0.55 : 0.55
    const n = nearestInRects(e.x, e.z + back)
    p.mode = 'aboard'; p.pos.set(n[0], FLOOR_Y, n[1])
  }
  p.worldYaw = () => p.mode === 'walk' || p.mode === 'free' ? p.yaw : p.yaw + loco.root.rotation.y

  function tryBoardOrLeave() {
    if (p.action) { p.action(); return true }
    return false
  }
  p.interactKey = tryBoardOrLeave

  p.update = dt => {
    p.prompt = null; p.action = null
    const k = p.keys
    let f = 0, s = 0
    if (p.enabled && p.mode !== 'seated') {
      if (k.has('KeyW') || k.has('ArrowUp')) f += 1
      if (k.has('KeyS') || k.has('ArrowDown')) f -= 1
      if (k.has('KeyD') || k.has('ArrowRight')) s += 1
      if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1
    }
    const run = k.has('ShiftLeft') || k.has('ShiftRight')
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw)
    let dx = (-sy * f + cy * s), dz = (-cy * f - sy * s)
    const len = Math.hypot(dx, dz)
    if (len > 0) { dx /= len; dz /= len }

    if (p.mode === 'free') {
      const v = (run ? 40 : 8) * dt
      p.pos.x += dx * v; p.pos.z += dz * v
      p.pos.y += ((k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0)) * v + Math.sin(p.pitch) * f * v
      camera.position.copy(p.pos)
      camera.quaternion.setFromEuler(_e.set(p.pitch, p.yaw, 0))
    } else if (p.mode === 'walk') {
      const v = (run ? RUN : WALK) * dt
      const nx = p.pos.x + dx * v, nz = p.pos.z + dz * v
      if (len > 0) {
        if (!blocked(nx, p.pos.y, p.pos.z)) p.pos.x = nx
        if (!blocked(p.pos.x, p.pos.y, nz)) p.pos.z = nz
      }
      const ty = surface(p.pos.x, p.pos.z, p.pos.y)
      p.pos.y += (ty - p.pos.y) * Math.min(1, dt * 12)
      camera.position.set(p.pos.x, p.pos.y + EYE, p.pos.z)
      camera.quaternion.setFromEuler(_e.set(p.pitch, p.yaw, 0))
      // climb in?
      const l = toLoco(p.pos.x, p.pos.y, p.pos.z)
      for (const [cab, side, xo, xi, z] of doors) {
        if (Math.hypot(l.x - xo, l.z - z) < 1.5) {
          if (Math.abs(loco.speed()) > 0.3) p.prompt = 'The locomotive is moving'
          else if (!loco.doorOpen(cab, side)) p.prompt = 'Open the cab door first (aim at the handle and click)'
          else { p.prompt = 'E: climb into the cab'; p.action = () => p.placeAboard(xi, z, xi > 0 ? Math.PI / 2 : -Math.PI / 2) }
        }
      }
    } else {
      // loco frame
      if (p.mode === 'aboard') {
        const v = (run ? 2.2 : INSIDE) * dt
        const nx = p.pos.x + dx * v, nz = p.pos.z + dz * v
        if (len > 0) {
          if (inRects(nx, p.pos.z)) p.pos.x = nx
          let shut = false   // a closed machine-room door stops you
          for (const b of loco.barriers?.() ?? []) if ((p.pos.z - b.z) * (nz - b.z) < 0 && !b.open) shut = true
          if (shut) p.prompt = 'The machine room door is closed (aim at it and click)'
          else if (inRects(p.pos.x, nz)) p.pos.z = nz
        }
        _v.set(p.pos.x, FLOOR_Y + EYE, p.pos.z)
        for (const [cab, side, xo, xi, z] of doors) {
          if (Math.hypot(p.pos.x - xi, p.pos.z - z) < 0.75) {
            if (Math.abs(loco.speed()) > 0.3) p.prompt = 'Stop the locomotive before getting down'
            else if (!loco.doorOpen(cab, side)) p.prompt = 'Cab door (aim at the handle and click to open)'
            else {
              p.prompt = 'E: climb down'
              p.action = () => {
                const w = new THREE.Vector3(xo, 0, z).applyMatrix4(loco.root.matrixWorld)
                const wy = p.yaw + loco.root.rotation.y
                p.placeWorld(w.x, w.z, wy)
              }
            }
          }
        }
      } else {
        _v.copy(loco.seats[p.cab].eye)
        p.prompt = null
      }
      camera.position.copy(_v).applyMatrix4(loco.root.matrixWorld)
      _q.setFromEuler(_e.set(p.pitch, p.yaw, 0))
      camera.quaternion.copy(loco.root.quaternion).multiply(_q)
    }
    const fov = p.zoom ? 24 : p.fov
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix() }
  }

  /** Where the player is relative to the locomotive, for sound. */
  p.where = () => {
    if (p.mode === 'seated') return 'cab'
    if (p.mode === 'aboard') return Math.abs(p.pos.z) > 6.9 ? 'cab' : 'machineRoom'
    return null
  }
  p.cabHere = () => p.mode === 'seated' ? p.cab : p.mode === 'aboard' ? (p.pos.z > 6.6 ? 1 : p.pos.z < -6.6 ? 2 : 0) : 0
  return p
}
