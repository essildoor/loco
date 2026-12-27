// First-person player: walks the world, climbs into the cabs, walks through the locomotive, sits in the driver's seat,
// boards a coach through a released door, walks the train through the gangways and sits down in it.
// World mode keeps a world position; aboard / seated keep a position in the frame of the vehicle the player is in
// (the locomotive or a coach), so the player rides along.
import * as THREE from 'three'
import { nearestTrack } from '../sim/track.js'

const EYE = 1.62, RADIUS = 0.28, WALK = 1.9, RUN = 6.5, INSIDE = 1.3
const FLOOR_Y = 1.5                       // locomotive floor
const COACH_END = 13.2                    // coupling plane of a coach: where one coach's gangway floor meets the next
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4()

export function createPlayer({ camera, dom, groundHeight, world, loco, coaches = [] }) {
  // world:   { colliders: [{min,max}], floors: [{min:[x,z],max:[x,z],y}] }
  // loco:    { root, colliders: [{min,max}] (loco frame), rects: [{min:[x,z],max:[x,z]}] (aboard walk areas),
  //            seats: {1:{eye},2:{eye}}, doorOpen(cab, side) -> bool, speed(), barriers() -> [{z, open}], others: [{root, colliders}] }
  // coaches: [{ root, index, label, walk: { floorY, rects, doors: [{side, z, width}], barriers: [{a, b, open, label}] },
  //             doorOpen(side) -> 0..1, speed() }]   index 0 = east end; +Z of every coach frame points east
  const locoVeh = { kind: 'loco', root: loco.root, floorY: FLOOR_Y, get rects() { return loco.rects } }
  for (const c of coaches) { c.kind = 'coach'; Object.defineProperty(c, 'rects', { get() { return c.walk.rects } }); Object.defineProperty(c, 'floorY', { get() { return c.walk.floorY } }) }
  const p = {
    mode: 'walk',              // 'walk' | 'aboard' | 'seated' | 'free'
    veh: locoVeh,              // the vehicle whose frame pos / yaw are in while aboard or seated
    pos: new THREE.Vector3(),  // feet, world (walk) or vehicle frame (aboard)
    yaw: 0, pitch: 0,          // radians; world (walk) or vehicle frame (aboard / seated)
    cab: 0,                    // seated in which cab (0: a coach seat)
    seat: null,                // { eye: Vector3 (vehicle frame) } while seated
    fov: 62, zoom: false,
    keys: new Set(),
    locked: false,
    prompt: null, action: null,
    enabled: true,
  }
  const sens = 0.0021
  let lift = 0                 // eye height still to be made up after a step between levels (smooths boarding)

  dom.addEventListener('mousemove', e => {
    if (!p.locked || !p.enabled) return
    p.yaw -= e.movementX * sens * (p.zoom ? 0.4 : 1)
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - e.movementY * sens * (p.zoom ? 0.4 : 1)))
  })
  document.addEventListener('pointerlockchange', () => { p.locked = document.pointerLockElement === dom })
  p.lock = () => { if (!p.locked) dom.requestPointerLock?.()?.catch?.(() => {}) }
  p.unlock = () => { if (p.locked) document.exitPointerLock() }

  const inRects = (rects, x, z) => { for (const r of rects) if (x >= r.min[0] && x <= r.max[0] && z >= r.min[1] && z <= r.max[1]) return true; return false }
  const near = [0, 0]
  const nearestInRects = (rects, x, z) => {
    let bd = Infinity
    for (const r of rects) {
      const cx = Math.max(r.min[0], Math.min(r.max[0], x)), cz = Math.max(r.min[1], Math.min(r.max[1], z)), d = (cx - x) ** 2 + (cz - z) ** 2
      if (d < bd) { bd = d; near[0] = cx; near[1] = cz }
    }
    return near
  }
  /** the smallest sideways shift (along x if axis = 0, along z if 1, up to 0.7 m) that puts (x, z) inside the rects; 0 = none */
  const openingAlong = (rects, x, z, axis) => {
    for (let o = 0.04; o <= 0.7; o += 0.04) {
      if (axis === 0 ? inRects(rects, x + o, z) : inRects(rects, x, z + o)) return o
      if (axis === 0 ? inRects(rects, x - o, z) : inRects(rects, x, z - o)) return -o
    }
    return 0
  }
  const hitBox = (b, x, y, z) => x > b.min[0] - RADIUS && x < b.max[0] + RADIUS && z > b.min[2] - RADIUS && z < b.max[2] + RADIUS && y + 1.7 > b.min[1] && y + 0.35 < b.max[1]
  const toFrame = (root, x, y, z, out = _v) => out.set(x, y, z).applyMatrix4(_m.copy(root.matrixWorld).invert())
  function blocked(x, y, z) {
    for (const b of world.colliders) if (hitBox(b, x, y, z)) return true
    const l = toFrame(loco.root, x, y, z)
    if (Math.abs(l.z) < 11 && Math.abs(l.x) < 3) for (const b of loco.colliders) if (hitBox(b, l.x, l.y, l.z)) return true
    for (const v of loco.others ?? []) {
      const q = toFrame(v.root, x, y, z)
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
  /** do two segments (a1 -> a2) and (b1 -> b2) in the x-z plane cross? */
  const crosses = (ax, az, bx, bz, c, d) => {
    const o = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px))
    return o(ax, az, bx, bz, c[0], c[1]) !== o(ax, az, bx, bz, d[0], d[1]) && o(c[0], c[1], d[0], d[1], ax, az) !== o(c[0], c[1], d[0], d[1], bx, bz)
  }

  // door spots in the loco frame: [cab, side, outside x, inside x, z]
  const doors = [[1, 'L', 2.25, 0.95, 7.3], [1, 'R', -2.25, -0.95, 7.3], [2, 'L', -2.25, -0.95, -7.3], [2, 'R', 2.25, 0.95, -7.3]]

  const eyeWorldY = () => camera.position.y
  p.placeWorld = (x, z, yaw = 0) => { p.mode = 'walk'; p.veh = locoVeh; p.seat = null; p.pos.set(x, surface(x, z, 50), z); p.yaw = yaw; p.pitch = 0 }
  p.placeAboard = (x, z, yaw = Math.PI) => { p.mode = 'aboard'; p.veh = locoVeh; p.seat = null; p.pos.set(x, FLOOR_Y, z); p.yaw = yaw; p.pitch = 0 }
  /** stand in coach i at (x, z) of its frame (snapped to its floor plan) */
  p.placeInCoach = (i, x = 0, z = 0, yaw = 0) => {
    const c = coaches[i]; if (!c) return false
    const n = nearestInRects(c.rects, x, z)
    p.mode = 'aboard'; p.veh = c; p.seat = null; p.pos.set(n[0], c.floorY, n[1]); p.yaw = yaw; p.pitch = 0
    return true
  }
  p.sit = cab => {
    if (p.mode === 'walk') return
    p.mode = 'seated'; p.veh = locoVeh; p.cab = cab; p.seat = loco.seats[cab]; p.yaw = cab === 1 ? Math.PI : 0; p.pitch = -0.12
  }
  /** sit on a coach seat: eye = [x, y, z] in the coach frame */
  p.sitAt = (i, eye, yaw = 0) => {
    const c = coaches[i]; if (!c || p.mode === 'walk' || p.veh !== c) return false
    p.mode = 'seated'; p.cab = 0; p.seat = { eye: new THREE.Vector3(eye[0], eye[1], eye[2]) }; p.yaw = yaw; p.pitch = -0.05
    return true
  }
  p.stand = () => {
    if (p.mode !== 'seated') return
    const e = p.seat.eye, back = p.veh === locoVeh ? (p.cab === 1 ? -0.55 : 0.55) : 0
    const n = nearestInRects(p.veh.rects, e.x, e.z + back)
    p.mode = 'aboard'; p.seat = null; p.cab = 0; p.pos.set(n[0], p.veh.floorY, n[1])
  }
  p.worldYaw = () => p.mode === 'walk' || p.mode === 'free' ? p.yaw : p.yaw + p.veh.root.rotation.y

  function tryBoardOrLeave() {
    if (p.action) { p.action(); return true }
    return false
  }
  p.interactKey = tryBoardOrLeave

  function enterCoach(c, d) {
    const before = eyeWorldY(), wy = p.yaw
    const n = nearestInRects(c.rects, d.side * 0.9, d.z)
    p.mode = 'aboard'; p.veh = c; p.pos.set(n[0], c.floorY, n[1]); p.yaw = wy - c.root.rotation.y
    lift = before - (c.floorY + EYE)
  }
  function leaveCoach(c, d, wx, wz) {
    const before = eyeWorldY(), wy = p.yaw + c.root.rotation.y
    p.placeWorld(wx, wz, wy); p.pitch = 0
    lift = before - (p.pos.y + EYE)
  }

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
    lift *= Math.exp(-dt * 9); if (Math.abs(lift) < 0.004) lift = 0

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
      camera.position.set(p.pos.x, p.pos.y + EYE + lift, p.pos.z)
      camera.quaternion.setFromEuler(_e.set(p.pitch, p.yaw, 0))
      // climb into a cab?
      const l = toFrame(loco.root, p.pos.x, p.pos.y, p.pos.z)
      for (const [cab, side, xo, xi, z] of doors) {
        if (Math.hypot(l.x - xo, l.z - z) < 1.5) {
          if (Math.abs(loco.speed()) > 0.3) p.prompt = 'The locomotive is moving'
          else if (!loco.doorOpen(cab, side)) p.prompt = 'Open the cab door first (aim at the handle and click)'
          else { p.prompt = 'E: climb into the cab'; p.action = () => p.placeAboard(xi, z, xi > 0 ? Math.PI / 2 : -Math.PI / 2) }
        }
      }
      // step into a coach?
      for (const c of coaches) {
        const q = toFrame(c.root, p.pos.x, p.pos.y, p.pos.z)
        if (Math.abs(q.z) > COACH_END || Math.abs(q.x) > 2.6) continue
        for (const d of c.walk.doors) {
          const out = q.x * d.side
          if (out < 1.2 || out > 2.5 || Math.abs(q.z - d.z) > d.width / 2 + 0.2) continue
          if (Math.abs(c.speed()) > 0.3) p.prompt = 'The train is moving'
          else if (c.doorOpen(d.side) < 0.9) p.prompt = 'This door is closed: the driver releases the doors from the cab'
          else {
            const level = q.y > 0.3               // standing on a platform: just walk in
            p.prompt = level ? 'E or walk in: board the coach' : 'E: climb into the coach'
            p.action = () => enterCoach(c, d)
            // walking at the doorway (movement towards the coach, expressed in its frame)
            if (level && len > 0 && out < 2.12 && Math.abs(q.z - d.z) < d.width / 2 - 0.1) {
              const ry = c.root.rotation.y, lx = dx * Math.cos(ry) - dz * Math.sin(ry)
              if (lx * d.side < -0.45) { enterCoach(c, d); p.prompt = null; p.action = null }
            }
          }
        }
      }
    } else {
      const veh = p.veh
      if (p.mode === 'aboard' && veh === locoVeh) {
        const v = (run ? 2.2 : INSIDE) * dt
        const nx = p.pos.x + dx * v, nz = p.pos.z + dz * v
        if (len > 0) {
          if (inRects(veh.rects, nx, p.pos.z)) p.pos.x = nx
          let shut = false   // a closed machine-room door stops you
          for (const b of loco.barriers?.() ?? []) if ((p.pos.z - b.z) * (nz - b.z) < 0 && !b.open) shut = true
          if (shut) p.prompt = 'The machine room door is closed (aim at it and click)'
          else if (inRects(veh.rects, p.pos.x, nz)) p.pos.z = nz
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
      } else if (p.mode === 'aboard') {
        // in a coach
        const v = (run ? 2.6 : INSIDE) * dt, rects = veh.rects
        const nx = p.pos.x + dx * v, nz = p.pos.z + dz * v
        if (len > 0) {
          let shut = null
          for (const b of veh.walk.barriers ?? []) if (b.open < 0.8 && crosses(p.pos.x, p.pos.z, nx, nz, b.a, b.b)) shut = b
          if (shut) p.prompt = `${shut.label ?? 'The door'} is closed`
          else {
            // The walkable strips are narrow (an aisle is a line 20 cm wide for the body's centre), so a move that a wall
            // stops is turned into a slide towards the nearest place where it would go: aisles and doorways funnel you in.
            const okX = inRects(rects, nx, p.pos.z), okZ = inRects(rects, okX ? nx : p.pos.x, nz)
            if (okX) p.pos.x = nx
            if (okZ) p.pos.z = nz
            if (!okZ && Math.abs(dz) > 0.3) { const o = openingAlong(rects, p.pos.x, nz, 0); if (o) p.pos.x += Math.sign(o) * Math.min(Math.abs(o), v) }
            if (!okX && Math.abs(dx) > 0.3) { const o = openingAlong(rects, nx, p.pos.z, 1); if (o) p.pos.z += Math.sign(o) * Math.min(Math.abs(o), v) }
          }
        }
        // through the gangway into the next coach (index - 1 is towards +Z, the east end)
        const end = Math.sign(p.pos.z), next = coaches[veh.index - end]
        if (next && Math.abs(p.pos.z) > COACH_END - 0.04 && dz * end > 0.2 && len > 0) {
          _w.copy(p.pos).applyMatrix4(veh.root.matrixWorld)
          const q = toFrame(next.root, _w.x, _w.y, _w.z), n = nearestInRects(next.rects, q.x, q.z)
          p.yaw += veh.root.rotation.y - next.root.rotation.y
          p.veh = next; p.pos.set(n[0], next.floorY, n[1])
        } else {
          // out through a released door
          for (const d of veh.walk.doors) {
            if (Math.abs(p.pos.z - d.z) > d.width / 2 + 0.15 || p.pos.x * d.side < 0.45) continue
            if (Math.abs(veh.speed()) > 0.3) { p.prompt = 'The train is moving'; continue }
            if (veh.doorOpen(d.side) < 0.9) { p.prompt = 'This door is closed: the driver releases the doors from the cab'; continue }
            _w.set(d.side * 2.1, 0, d.z).applyMatrix4(veh.root.matrixWorld)
            const wx = _w.x, wz = _w.z, platform = surface(wx, wz, 1.0) > 0.3
            p.prompt = platform ? 'E or walk out: step onto the platform' : 'E: climb down to the track (no platform on this side)'
            p.action = () => leaveCoach(veh, d, wx, wz)
            if (platform && len > 0 && dx * d.side > 0.45 && !inRects(rects, nx, p.pos.z)) { leaveCoach(veh, d, wx, wz); p.prompt = null; p.action = null; break }
          }
        }
        if (p.mode === 'aboard') _v.set(p.pos.x, p.veh.floorY + EYE, p.pos.z)
      } else {
        _v.copy(p.seat.eye)
        p.prompt = null
      }
      if (p.mode !== 'walk') {
        camera.position.copy(_v).applyMatrix4(p.veh.root.matrixWorld); camera.position.y += lift
        _q.setFromEuler(_e.set(p.pitch, p.yaw, 0))
        camera.quaternion.copy(p.veh.root.quaternion).multiply(_q)
      } else {
        camera.position.set(p.pos.x, p.pos.y + EYE + lift, p.pos.z)
        camera.quaternion.setFromEuler(_e.set(p.pitch, p.yaw, 0))
      }
    }
    const fov = p.zoom ? 24 : p.fov
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix() }
  }

  /** Where the player is, for sound: 'cab' | 'machineRoom' | 'coach' | null (outside). */
  p.where = () => {
    if (p.mode !== 'seated' && p.mode !== 'aboard') return null
    if (p.veh !== locoVeh) return 'coach'
    if (p.mode === 'seated') return 'cab'
    return Math.abs(p.pos.z) > 6.9 ? 'cab' : 'machineRoom'
  }
  p.cabHere = () => p.veh !== locoVeh ? 0 : p.mode === 'seated' ? p.cab : p.mode === 'aboard' ? (p.pos.z > 6.6 ? 1 : p.pos.z < -6.6 ? 2 : 0) : 0
  /** index of the coach the player is in, or -1 */
  p.coachHere = () => (p.mode === 'aboard' || p.mode === 'seated') && p.veh !== locoVeh ? p.veh.index : -1
  /** z of the player in the vehicle frame (seated: the seat) */
  p.localZ = () => p.mode === 'seated' ? p.seat.eye.z : p.pos.z
  return p
}
