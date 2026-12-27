// Loco: the main program. Assembles the world, the locomotive, the player and the on-screen layer, and runs the frame.
// Every module is optional at load (a stand-in is used and a warning printed), so the page always comes up.
import './render/canvas2d.js'
import * as THREE from 'three'
import { poseAt, advance, PLACES, RAKE, BRIDGES, CROSSINGS, MAIN_LENGTH, tunnelDepth, nearestTrack, trackPose } from './sim/track.js'
import { createPost } from './render/post.js'
import { createGovernor } from './render/governor.js'
import { createPlayer } from './view/player.js'
import { createInteract } from './view/interact.js'
import { createGuide } from './view/guide.js'

const Q = new URLSearchParams(location.search)
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d)
const vec = k => Q.get(k)?.split(',').map(Number)
const quality = Q.get('q') || 'high'
const headlessShot = Q.has('cam') || Q.has('seat') || Q.has('aboard') || Q.has('shot') || Q.has('view')

const bootEl = document.getElementById('boot'), bootBar = bootEl.querySelector('i'), bootMsg = document.getElementById('bootmsg')
const progress = (f, msg) => { bootBar.style.width = `${Math.round(f * 100)}%`; if (msg) { bootMsg.textContent = msg; bootStage = msg } }
const missing = []
const _tmp = new THREE.Vector3()
// Modules still being written: resolved at run time, so a missing file is a warning, not a dev-server error.
// (Switch to a literal import() once the file exists, so the production build bundles it.)
const imp = p => import(/* @vite-ignore */ new URL(p, import.meta.url).href)
async function part(label, fn) {
  try { return await fn() } catch (e) { missing.push(label); console.warn(`[loco] ${label}: stand-in used (${e.message})`); if (Q.has('strict')) throw e; return null }
}

// ---------------------------------------------------------------------------------------------------------------
const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
const pixelRatio = Math.min(window.devicePixelRatio, num('pr', quality === 'low' ? 1 : quality === 'med' ? 1.25 : 1.5))
renderer.setPixelRatio(pixelRatio)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.6

let bootStage = 'start'
// The screen's refresh interval, measured while loading: the shortest spacing between animation frames that keeps
// turning up (loading makes many of them late, never early).
const refreshProbe = (() => {
  const d = []; let last = 0, on = true
  const tick = t => { if (!on) return; if (last && t - last > 3) d.push(t - last); last = t; requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  return { stop() { on = false }, ms() { if (d.length < 20) return 1000 / 60; d.sort((a, b) => a - b); const m = d[Math.floor(d.length * 0.1)]; return m > 3.5 && m < 21 ? m : 1000 / 60 } }
})()
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault()
  console.warn(`[loco] graphics context lost at stage "${bootStage}"`)
  window.__contextLost = bootStage
  // three.js restores itself when the browser hands the context back; reloading here made Chrome block the page
  bootMsg.textContent = 'graphics restarted'
})
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.07, 60000)
scene.add(camera)

async function start() {
  progress(0.03, 'simulation')
  // ---- simulation ----------------------------------------------------------------------------------------------
  const simMod = await part('sim', () => import('./sim/loco.js'))
  const procedures = await part('procedures', () => import('./sim/procedures.js'))
  // `?at=<s>` (testing): start on the main line with the locomotive's centre at s, the train behind it
  const sim = simMod ? new simMod.LocoSim(Q.has('at') ? { start: { edge: 'main', s: num('at') } } : {}) : stubSim()
  const state = sim.state
  // Owner, 2026-12-27: the Sifa (vigilance device) starts isolated; the switch on the cab rear wall turns it on.
  // `?sifa=on` starts with it active.
  if (Q.get('sifa') !== 'on') sim.set('sifaIsolate', 1, 1)

  // ---- world ---------------------------------------------------------------------------------------------------
  progress(0.08, 'landscape')
  const landMod = await part('landscape', () => import('./world/landscape.js'))
  const ctx = { scene, renderer, camera, onProgress: (f, l) => progress(0.08 + 0.4 * f, l || 'landscape') }
  const landscape = (landMod && await part('landscape.create', () => landMod.createLandscape(ctx))) || standInLandscape()
  const groundHeight = landMod?.groundHeight ?? (() => -0.6)
  if (landscape.look) {
    if (landscape.look.exposure) renderer.toneMappingExposure = landscape.look.exposure
    if (typeof landscape.look.toneMapping === 'number') renderer.toneMapping = landscape.look.toneMapping
    if (landscape.look.envIntensity) scene.environmentIntensity = landscape.look.envIntensity
  }
  if (Q.has('exposure')) renderer.toneMappingExposure = num('exposure')

  progress(0.5, 'railway')
  const railMod = await part('railway', () => import('./world/railway.js'))
  const railway = (railMod && await part('railway.create', () => railMod.createRailway({ scene, renderer }))) || { colliders: [], floors: [], wireHeight: 5.5, update() {} }
  if (railway.group && !railway.group.parent) scene.add(railway.group)
  progress(0.58, 'village and farms')
  const scnMod = await part('scenery', () => import('./world/scenery.js'))
  const scenery = (scnMod && await part('scenery.create', () => scnMod.createScenery({ scene, renderer, groundHeight, onProgress: (f, l) => progress(0.58 + 0.04 * f, l || 'village and farms') }))) || { colliders: [], floors: [], update() {} }
  if (scenery.group && !scenery.group.parent) scene.add(scenery.group)

  // ---- locomotive ----------------------------------------------------------------------------------------------
  progress(0.62, 'locomotive')
  const locoRoot = new THREE.Group(); locoRoot.name = 'loco'; scene.add(locoRoot)
  const extMod = await part('exterior', () => import('./loco/exterior.js'))
  const exterior = (extMod && await part('exterior.create', () => extMod.createExterior())) || standInExterior()
  locoRoot.add(exterior.group)
  progress(0.72, 'cabs')
  const cabMod = await part('cab', () => import('./loco/cab.js'))
  const cabs = []
  for (const n of [1, 2]) {
    const c = (cabMod && await part(`cab${n}.create`, () => cabMod.createCab(n))) || standInCab(n)
    if (n === 2) c.group.rotation.y = Math.PI
    locoRoot.add(c.group); cabs.push(c)
    // Daylight that comes in through the windscreen and side windows (there is no bounce light in the renderer):
    // a soft fill above the desk and one behind the seat, on only while the player is in or near this cab.
    const fill = new THREE.Group(), sgn = n === 1 ? 1 : -1
    for (const [x, y, z, k] of [[0, 3.25, 8.35, 1], [0, 3.3, 7.35, 0.55]]) {
      const l = new THREE.PointLight(0xdfe6f0, 0, 6, 1.6); l.position.set(x * sgn, y, z * sgn); l.userData.k = k; fill.add(l)
    }
    locoRoot.add(fill); c.fill = fill
  }
  progress(0.8, 'equipment')
  const sysMod = await part('systems', () => import('./loco/systems.js'))
  const systems = (sysMod && await part('systems.create', () => sysMod.createSystems())) || { group: new THREE.Group(), parts: [], colliders: [], update() {} }
  locoRoot.add(systems.group)
  progress(0.84, 'coaches')
  const coachMod = await part('coaches', () => import('./train/coaches.js'))
  const rake = (coachMod && await part('coaches.create', () => coachMod.createCoaches())) || { coaches: [], colliders: [], update() {} }
  if (rake.group && !rake.group.parent) scene.add(rake.group)
  rake.group?.traverse(o => { if (o.isMesh) o.receiveShadow = true })
  // a family in the train, and the things from the bar (each figure goes onto the anchor the coaches give it)
  const peopleMod = await part('people', () => import('./train/people.js'))
  const people = (peopleMod && await part('people.create', () => peopleMod.createPeople())) || { update() {}, operate() {} }
  const seated = { mum: rake.family?.seats?.mum, boy: rake.family?.seats?.boy, catBlack: rake.family?.seats?.catBlack, catTabby: rake.family?.seats?.catTabby, barWine: rake.bar?.wine, barIceCream: rake.bar?.iceCream }
  for (const k in seated) if (people[k] && seated[k]) seated[k].add(people[k]); else if (people[k]) console.warn(`[loco] people: no place for ${k} yet`)
  locoRoot.traverse(o => { if (o.isMesh) { if (o.castShadow === false && !o.userData.noShadow && !o.material?.transparent) o.castShadow = true; o.receiveShadow = true } })

  // seats, walk areas, doors (cab 2 is cab 1 turned half a turn about Y)
  const mirror = r => ({ min: [-r.max[0], -r.max[1]], max: [-r.min[0], -r.min[1]] })
  const seats = { 1: { eye: cabs[0].seat.eye.clone() }, 2: { eye: cabs[1].seat.eye.clone().multiply(new THREE.Vector3(-1, 1, -1)) } }
  const rects = [...cabs[0].walkRects, ...cabs[1].walkRects.map(mirror), { min: [-0.2, -7.3], max: [0.2, 7.3] }]
  const doorList = (exterior.doors || []).map(d => {
    const c = new THREE.Box3().setFromObject(d).getCenter(new THREE.Vector3())
    return { obj: d, x: Math.sign(c.x), z: Math.sign(c.z) }
  })
  const doorAt = (x, z) => doorList.find(d => d.x === Math.sign(x) && d.z === Math.sign(z))
  const locoApi = {
    root: locoRoot,
    colliders: [...(exterior.colliders?.length ? exterior.colliders : [{ min: [-1.55, 0, -9.5], max: [1.55, 4.3, 9.5] }]), { min: [-1.74, -0.6, -9.3], max: [1.74, 1.0, 9.3] }],
    rects, seats,
    doorOpen: (cab, side, x = (cab === 1) === (side === 'L') ? 1 : -1, z = cab === 1 ? 1 : -1) => { const d = doorAt(x, z); return !d || (d.obj.userData.open ?? 0) > 0.5 },
    speed: () => state.speed || 0,
    barriers: () => bulkheads,
    // each coach: its body, and a skirt out to the platform edge so that nobody drops into the slot between the two
    others: rake.coaches.map((c, i) => ({ root: c.group, colliders: [rake.colliders?.[Math.min(i, rake.colliders.length - 1)] ?? { min: [-1.45, 0, -13.2], max: [1.45, 4.1, 13.2] }, { min: [-1.74, -0.6, -13.2], max: [1.74, 1.0, 13.2] }] })),
  }
  const bulkheads = []

  // ---- player and interaction ----------------------------------------------------------------------------------
  const world = { colliders: [...(railway.colliders || []), ...(landscape.colliders || []), ...(scenery.colliders || [])], floors: [...(railway.floors || []), ...(scenery.floors || [])] }
  // the coaches as places to walk (contract v3); a plain floor plan stands in for a coach that does not give one yet
  const standInWalk = (i, n) => {
    const e = i > 0 ? 13.2 : 12.7, w = i < n - 1 ? -13.2 : -12.7
    return { floorY: 1.25, rects: [{ min: [-0.27, w], max: [0.27, e] }, { min: [-1.05, 11.5], max: [1.05, 12.58] }, { min: [-1.05, -12.58], max: [1.05, -11.5] }],
      doors: [[1, 12.04], [-1, 12.04], [1, -12.04], [-1, -12.04]].map(([side, z]) => ({ side, z, width: 1.06 })), barriers: [] }
  }
  const coachVehs = rake.coaches.map((c, i, all) => ({
    root: c.group, index: i, label: c.label ?? `Coach ${21 + i}`,
    get walk() { return c.walk ?? (c._standIn ??= standInWalk(i, all.length)) },
    doorOpen: side => (side > 0 ? state.doors?.trackLeft : state.doors?.trackRight) ?? 0,
    speed: () => state.rake?.speed ?? state.speed ?? 0,
  }))
  const player = createPlayer({ camera, dom: canvas, groundHeight, world, loco: locoApi, coaches: coachVehs })
  rake.onEvent = (type, data) => audio.event?.(type, data)
  people.onEvent = (type, data) => {
    audio.event?.(type, data)
    if (type === 'thanks') hud.toast?.(data?.who === 'boy' ? '"Danke!"' : '"Danke schön!"', 'info')
  }
  const toast = text => { guide.refused(text); if (hud.toast) hud.toast(text, 'warn'); else console.log('[loco]', text) }
  const interact = createInteract({
    camera, dom: canvas, sim, getCab: () => player.cabHere(),
    handlers: {
      door(id, o) {
        const door = doorOf(o)
        door.userData.open = (door.userData.open ?? (id.startsWith('door:bulkhead') ? 1 : 0)) > 0.5 ? 0 : 1
        audio.door?.(door.userData.open)
      },
      seat(cab, o) {
        if (player.mode === 'seated') return player.stand()
        const st = o?.userData.seat
        if (st) { if (player.sitAt(st.coach, st.eye, st.yaw ?? 0)) rake.onEvent?.('seat', { sit: true }) }
        else if (player.mode === 'aboard' && cab) player.sit(cab)
      },
      points() { const r = sim.setPoints(state.points === 'spur' ? 'main' : 'spur'); if (r && r.ok === false) toast(r.reason) },
      refused: toast,
      custom(c, o, dir) {
        if (c.id.startsWith('coach:')) { rake.operate?.(o, dir); return true }
        if (c.id.startsWith('family:')) { people.operate?.(o, dir); return true }
        if (c.id !== 'coupling') return false
        const r = sim.set('coupling', state.rake?.coupled ? 0 : 1, player.cabHere() || undefined)
        if (r && r.ok === false && r.reason) toast(r.reason)
        return true
      },
    },
  })
  interact.scan([locoRoot, railway.group, landscape.group, scenery.group, rake.group])
  for (const o of interact.targets) {
    const m = /^door:bulkhead:(\d)$/.exec(o.userData.control.id)
    if (m) bulkheads.push({ z: m[1] === '1' ? 6.9 : -6.9, get open() { return (o.userData.open ?? 1) > 0.5 } })
  }

  // ---- sound, on-screen layer, system views --------------------------------------------------------------------
  progress(0.9, 'sound')
  const audioMod = await part('audio', () => import('./audio/audio.js'))
  const audio = (audioMod && await part('audio.create', () => audioMod.createAudio())) || { resume() {}, attach() {}, update() {} }
  audio.attach?.(sim)

  const xrayMod = await part('xray', () => import('./view/xray.js'))
  const xray = (xrayMod && await part('xray.create', () => xrayMod.createXray({
    scene, renderer, locoRoot, parts: systems.parts, getState: () => sim.state, getPlayerCamera: () => camera, sim,
    onEnter: id => { player.enabled = false; interact.enabled = false; player.unlock(); hud.dom?.classList.add('in-xray'); hud.setSystemView?.(id) },
    onExit: () => { player.enabled = true; interact.enabled = true; hud.dom?.classList.remove('in-xray'); hud.setSystemView?.(null) },
  }))) || { systems: [], active: null, camera, enter() {}, exit() {}, update() {} }
  if (xray.dom) document.body.appendChild(xray.dom)

  function systemView(id) {
    if (id) { if (xray.active !== id) xray.enter(id) } else if (xray.active) xray.exit()
  }
  const hudMod = await part('hud', () => import('./ui/hud.js'))
  const hud = (hudMod && await part('hud.create', () => hudMod.createHud({
    sim, procedures, systems: xray.systems, onSystemView: systemView, onAction: name => actions[name]?.(),
  }))) || standInHud()
  if (hud.dom) document.body.appendChild(hud.dom)
  // a system view brings its own panels: the checklist, toasts and menu step aside
  document.head.appendChild(document.createElement('style')).textContent = '.in-xray .lh-check,.in-xray .lh-toasts,.in-xray .lh-menu,.in-xray .lh-cross,.in-xray .lh-target,.in-xray .lh-prompt{display:none!important}'
  hud.setKeys?.(KEYS)
  hud.setChecklist?.('startup')

  const doorOf = o => { let d = o; while (d && !doorList.some(q => q.obj === d)) d = d.parent; return d ?? o }
  const guide = createGuide({
    scene, camera, sim, procedures, interact, player, locoRoot,
    getProcedure: () => hud.procedure ?? 'startup',
    doorOpen: handle => (doorOf(handle).userData.open ?? 0) > 0.5,
  })
  if ((Q.has('nohints') || Q.has('nohud'))) guide.setOn(false)

  const post = createPost(renderer, scene, camera, { quality })

  // ---- place things --------------------------------------------------------------------------------------------
  // A vehicle stands on its two bogie pivots: the body joins them, each bogie follows the track under it.
  function poseVehicle(root, bogies, centre, half) {
    const f = poseAt(centre, half, state.points), r = poseAt(centre, -half, state.points)
    const yaw = Math.atan2(f.x - r.x, f.z - r.z)   // local +Z -> (sin yaw, cos yaw)
    root.position.set((f.x + r.x) / 2, 0, (f.z + r.z) / 2)
    root.rotation.y = yaw
    if (bogies) {
      const a = Math.PI / 2 - f.h - yaw, b = Math.PI / 2 - r.h - yaw
      bogies[0].rotation.y = Math.atan2(Math.sin(a), Math.cos(a)); bogies[1].rotation.y = Math.atan2(Math.sin(b), Math.cos(b))
    }
  }
  function poseLoco() {
    poseVehicle(locoRoot, exterior.bogies, state.pos, 4.95)
    locoRoot.updateMatrixWorld(true)
    const rk = state.rake
    if (rk?.pos) for (let i = 0; i < rake.coaches.length; i++) {
      const c = rake.coaches[i]
      poseVehicle(c.group, c.bogies, advance(rk.pos, -(i + 0.5) * RAKE.coachLength, state.points), RAKE.bogieCentres / 2)
      c.group.updateMatrixWorld(true)
    } else if (rake.group) rake.group.visible = false
  }
  poseLoco()
  player.placeWorld(locoRoot.position.x + 13, locoRoot.position.z + 8.5, Math.atan2(13, 8.5) - 0.12)

  // ---- keys ----------------------------------------------------------------------------------------------------
  const cabNow = () => player.cabHere()
  const stepCtl = (id, d, min, max) => { const c = cabNow(); if (!c) return; const v = Math.max(min, Math.min(max, Math.round(((sim.controls[id] ?? 0) + d) * 100) / 100)); const r = sim.set(id, v, c); if (r && r.ok === false) toast(r.reason) }
  const toggle = (id, vals = [0, 1]) => { const c = cabNow(); if (!c) return; const i = vals.indexOf(sim.controls[id] ?? 0); const r = sim.set(id, vals[(i + 1) % vals.length], c); if (r && r.ok === false) toast(r.reason) }
  const momentary = { Space: 'sifaPedal', KeyC: 'hornHigh', KeyB: 'hornLow', KeyX: 'sander' }
  const actions = {
    stand: () => player.stand(),
    resume: () => player.lock(),
    restart: () => location.reload(),
  }
  let started = false, xrayWas = false      // (xrayWas: this key press was a system view's)
  window.addEventListener('keydown', e => {
    if (e.code === 'Tab') e.preventDefault()
    if (!started) return
    player.keys.add(e.code)
    xrayWas = !!xray.active
    if (xray.active) { if (e.code === 'Escape') systemView(null); return }
    if (e.code === 'KeyZ') player.zoom = true
    if (e.code === 'KeyE' && !e.repeat) { if (!player.interactKey() && player.mode === 'seated') player.stand(); return }
    if (e.code === 'F9') { if (player.mode === 'free') player.placeWorld(camera.position.x, camera.position.z, player.yaw); else { player.pos.copy(camera.position); player.yaw = player.worldYaw(); player.mode = 'free' } return }
    if (momentary[e.code] && cabNow()) { if (!e.repeat) sim.press(momentary[e.code], cabNow()); e.preventDefault(); return }
    const seated = player.mode === 'seated' && !!player.cab
    if (!seated && !(player.mode === 'aboard' && cabNow())) return
    if (!seated && ['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) return   // those walk while standing
    switch (e.code) {
      case 'KeyW': stepCtl('throttle', 0.05, -1, 1); break
      case 'KeyS': stepCtl('throttle', -0.05, -1, 1); break
      case 'KeyQ': sim.set('throttle', 0, cabNow()); break
      case 'KeyD': if (e.shiftKey) sim.set('trainBrake', 1.25, cabNow()); else stepCtl('trainBrake', 0.1, 0, 1); break
      case 'KeyA': stepCtl('trainBrake', -0.1, 0, 1); break
      case 'KeyT': stepCtl('locoBrake', 0.1, 0, 1); break
      case 'KeyG': stepCtl('locoBrake', -0.1, 0, 1); break
      case 'KeyR': if (!e.repeat) stepCtl('reverser', 1, -1, 1); break
      case 'KeyF': if (!e.repeat) stepCtl('reverser', -1, -1, 1); break
      case 'KeyP': if (!e.repeat) toggle('panto'); break
      case 'KeyM': if (!e.repeat) toggle('mcb'); break
      case 'KeyU': if (!e.repeat) toggle('parkingBrake'); break
      case 'KeyL': if (!e.repeat) toggle('headlights', [0, 1, 2]); break
      case 'KeyK': if (!e.repeat) toggle('cabLight'); break
      case 'KeyY': if (!e.repeat) toggle('wiper', [0, 1, 2]); break
      case 'Backspace': if (!e.repeat) toggle('emergencyStop'); break
      case 'Digit1': case 'Digit2': case 'Digit3': if (!e.repeat) { const r = sim.set('doors', { Digit1: -1, Digit2: 0, Digit3: 1 }[e.code], cabNow()); if (r && r.ok === false) toast(r.reason) } break
    }
  })
  window.addEventListener('keyup', e => {
    player.keys.delete(e.code)
    if (e.code === 'KeyZ') player.zoom = false
    if (momentary[e.code]) sim.release(momentary[e.code], cabNow() || state.activeCab || 1)
  })
  canvas.addEventListener('click', () => { if (started && !xray.active) player.lock() })
  // Esc: the browser gives the mouse back (the page never sees that key press), and the pause menu opens. With the mouse
  // already free, Esc does reach the page. Restart loads the page afresh: train, doors, people, everything as at first.
  let freedAt = 0
  const pauseMenu = () => { if (started && !xray.active && !hud.isModal?.()) { player.keys.clear(); hud.showPause?.() } }
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) { freedAt = performance.now(); pauseMenu() } })
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat && !xrayWas && performance.now() - freedAt > 400) pauseMenu() })
  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight); post.setSize(innerWidth, innerHeight, pixelRatio * governor.scale)
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix()
    if (xray.camera && xray.camera !== camera && xray.camera.isPerspectiveCamera) { xray.camera.aspect = camera.aspect; xray.camera.updateProjectionMatrix() }
    xray.resize?.(innerWidth, innerHeight)
    due = 0   // the resized canvas is blank: draw on this very refresh, whatever the pace says
  })

  // ---- scripted states for screenshots and tests ---------------------------------------------------------------
  const ff = s => { for (let i = 0, n = Math.round(s * 30); i < n; i++) sim.step(1 / 30) }
  const scenarios = {
    cold() {},
    battery() { sim.set('battery', 1, 1); sim.set('deskKey', 1, 1); ff(12) },
    panto() { scenarios.battery(); sim.set('panto', 1, 1); ff(30) },
    live() { scenarios.panto(); sim.set('mcb', 1, 1); ff(90) },
    ready() {
      scenarios.live(); sim.set('headlights', 1, 1); if (state.pos.edge === 'spur') sim.setPoints('spur'); sim.set('reverser', 1, 1)
      sim.set('parkingBrake', 0, 1); sim.set('trainBrake', 0, 1); sim.set('locoBrake', 0, 1); ff(10)
    },
    run(seconds = 40, throttle = 0.5) {
      scenarios.ready(); sim.set('throttle', throttle, 1)
      for (let t = 0; t < seconds; t += 5) { sim.press('sifaPedal', 1); ff(0.3); sim.release('sifaPedal', 1); ff(4.7) }
    },
  }
  post.scan()
  try { landscape.warmUp?.(post.composer.readBuffer) } catch (e) { console.warn('[loco] warm-up skipped:', e.message) }
  window.__loco = { people, rake, scenery, guide, sim, player, scene, camera, renderer, scenarios, ff, xray, hud, audio, interact, locoRoot, exterior, cabs, systems, railway, landscape, systemView, post, missing }

  if (Q.has('scenario')) { const [n, ...a] = Q.get('scenario').split(':'); scenarios[n]?.(...a.map(Number)) }
  if (Q.has('ff')) ff(num('ff'))
  for (const [k, v] of Q) if (k.startsWith('set.')) sim.set(k.slice(4), +v, state.activeCab || 1)
  for (const d of doorList) if (Q.has('doors')) d.obj.userData.open = 1
  poseLoco()
  if (Q.has('cam')) {
    const c = vec('cam'), l = vec('look') ?? [c[0], c[1], c[2] - 1]
    player.mode = 'free'; player.pos.set(...c)
    const d = new THREE.Vector3(l[0] - c[0], l[1] - c[1], l[2] - c[2]).normalize()
    player.yaw = Math.atan2(-d.x, -d.z); player.pitch = Math.asin(d.y)
    if (Q.has('rel')) { // camera given in the locomotive frame
      const m = locoRoot.matrixWorld, pw = new THREE.Vector3(...c).applyMatrix4(m), lw = new THREE.Vector3(...l).applyMatrix4(m), dw = lw.sub(pw).normalize()
      player.pos.copy(pw); player.yaw = Math.atan2(-dw.x, -dw.z); player.pitch = Math.asin(dw.y)
    }
    if (Q.has('fov')) { player.fov = num('fov'); camera.fov = player.fov; camera.updateProjectionMatrix() }
  } else if (Q.has('seat')) {
    const n = num('seat', 1) || 1
    player.placeAboard(seats[n].eye.x, seats[n].eye.z); player.sit(n)
    if (Q.has('yaw')) player.yaw += num('yaw') * Math.PI / 180
    if (Q.has('pitch')) player.pitch = num('pitch') * Math.PI / 180
  } else if (Q.has('coach')) {   // ?coach=<index>,<x>,<z>,<yaw deg>,<pitch deg>: stand in a coach
    const a = vec('coach'); poseLoco(); player.placeInCoach(a[0] | 0, a[1] ?? 0, a[2] ?? 0, (a[3] ?? 0) * Math.PI / 180); player.pitch = (a[4] ?? 0) * Math.PI / 180
  } else if (Q.has('aboard')) {
    const a = vec('aboard'); player.placeAboard(a[0], a[1], (a[2] ?? 180) * Math.PI / 180)
  }

  // ---- the frame -----------------------------------------------------------------------------------------------
  let last = performance.now()
  let time = 0, frames = 0, fpsT = 0, fps = 0, lastCalls = 0, lastTris = 0, cpuMs = 0
  let daylight = 1
  let procDone = 0
  const inCoach = { coach: -1, x: 0, z: 0, seated: false }
  const peopleCtx = { camera, daylight: 1, inCoach: -1 }
  // resolution follows the GPU so that the frame rate holds (`?scale=<0.5 ... 1>` fixes it instead)
  // The scale it may go down to and where it starts depend on the screen: the floor is about 1080p's worth of pixels
  // (on a 4K television that is half the linear resolution, still sharp from a sofa), the start about 3.2 megapixels,
  // which the lighter views hold at 60 (measured at 2560 x 1440 and 3840 x 2160, 2026-12-27).
  // On a big screen driven at its native resolution (a 4K television) the on-screen cards would be tiny: scale them
  // with the picture height. `?ui=<factor>` sets it by hand.
  const uiZoom = () => { if (hud.dom) hud.dom.style.zoom = Q.has('ui') ? num('ui') : innerHeight > 1500 ? Math.min(2.5, innerHeight / 1080) : 1 }
  uiZoom(); window.addEventListener('resize', uiZoom)
  const screenPx = () => innerWidth * innerHeight * pixelRatio * pixelRatio
  const scaleKey = `loco.scale.${Math.round(screenPx() / 1e5)}`
  const governor = createGovernor({
    min: Math.max(0.45, Math.min(0.75, Math.sqrt(1.9e6 / screenPx()))), max: 1,
    start: +(localStorage.getItem(scaleKey) || Math.min(1, Math.round(Math.sqrt(3.2e6 / screenPx()) * 20) / 20)),
    apply: k => { renderer.setPixelRatio(pixelRatio * k); post.setSize(innerWidth, innerHeight, pixelRatio * k); localStorage.setItem(scaleKey, k) },
  })
  window.__loco.governor = governor
  if (governor.scale !== 1) { renderer.setPixelRatio(pixelRatio * governor.scale); post.setSize(innerWidth, innerHeight, pixelRatio * governor.scale) }
  if (Q.has('scale')) { governor.enabled = false; governor.scale = num('scale'); renderer.setPixelRatio(pixelRatio * governor.scale); post.setSize(innerWidth, innerHeight, pixelRatio * governor.scale) }
  const sunBase = landscape.sun?.intensity ?? 3, envBase = scene.environmentIntensity ?? 1
  const audioCtx = { inside: null, coachPos: 0, distance: 0, side: 1, speedOfListener: 0, tunnel: 0, bridge: null, crossing: 0 }
  const bridgeKind = Object.fromEntries(BRIDGES.map(b => [b.id, b.kind]))
  const crossingPts = CROSSINGS.map(c => ({ s: c.s, ...trackPose('main', c.s) }))
  const loopGap = (a, b) => { const d = Math.abs(a - b) % MAIN_LENGTH; return Math.min(d, MAIN_LENGTH - d) }
  const paused = Q.has('pause')
  // Owner, 2026-12-27: locked to 60 frames a second. A frame is drawn on every n-th refresh of the screen, n chosen so
  // that the pace is the even one nearest 60 (60 Hz: every refresh; 120 Hz: every second, 60; 144 Hz: every second, 72,
  // because 60 does not divide 144 and would stutter; 240 Hz: every fourth). `?fps=<n>` sets a plain cap, `?fps=0` none.
  refreshProbe.stop()
  const refreshMs = refreshProbe.ms()
  const frameMs = Q.has('fps') ? (num('fps') > 0 ? 1000 / num('fps') : 0) : refreshMs * Math.max(1, Math.round(1000 / 60 / refreshMs))
  let due = 0
  function frame() {
    requestAnimationFrame(frame)
    const now = performance.now()
    if (frameMs) { if (now < due - 1.5) return; due = (now - due > frameMs ? now : due) + frameMs }   // late by over a frame: start the beat again from now
    const dt = Math.min((now - last) / 1000, 0.1); last = now
    time += dt
    if (!paused) sim.step(dt)
    poseLoco()
    exterior.update?.(state, dt, { wireHeight: railway.wireHeight ?? 5.5, camera })
    cabs[0].update?.(sim, dt); cabs[1].update?.(sim, dt)
    systems.update?.(state, dt)
    // daylight falls away inside a tunnel (the camera's own depth, not the locomotive's)
    let depth = 0
    if ((player.mode === 'aboard' || player.mode === 'seated') && player.coachHere() < 0) depth = state.pos.edge === 'main' ? tunnelDepth('main', state.pos.s + player.localZ()) : 0
    else if (player.mode !== 'walk' || xray.active) { const n = nearestTrack(camera.position.x, camera.position.z); depth = n.dist < 5 && camera.position.y < 7 ? tunnelDepth(n.edge, n.s) : 0 }
    const dk = Math.min(1, depth / 140), target = 1 - 0.985 * dk * dk * (3 - 2 * dk)
    daylight += (target - daylight) * Math.min(1, dt * 6)
    if (landscape.setDaylight) landscape.setDaylight(daylight)
    else { if (landscape.sun) landscape.sun.intensity = sunBase * daylight; scene.environmentIntensity = envBase * daylight }
    railway.update?.(state, dt, { camera, daylight })
    scenery.update?.(state, dt, { camera, time, daylight })
    peopleCtx.daylight = daylight; peopleCtx.inCoach = player.coachHere()
    inCoach.coach = player.coachHere(); inCoach.x = player.pos.x; inCoach.z = inCoach.coach < 0 ? 0 : player.localZ(); inCoach.seated = player.mode === 'seated'
    rake.update?.(state, dt, { camera, daylight, leftIsPlusX: (state.activeCab || 1) === 1, player: inCoach })
    people.update?.(state, dt, peopleCtx)
    player.update(dt)
    const cam = xray.active ? (xray.camera || camera) : camera
    landscape.update?.(state, dt, { camera: cam, time })
    interact.update(dt, player.cabHere())
    const day = sunBase * daylight * num('cabfill', 0.55)
    for (let i = 0; i < 2; i++) {
      const near = player.cabHere() === i + 1 || (player.mode !== 'walk' && player.mode !== 'free' ? false : Math.abs(locoRoot.worldToLocal(_tmp.copy(camera.position)).z - (i ? -8 : 8)) < 6 && Math.abs(_tmp.x) < 5)
      for (const l of cabs[i].fill.children) l.intensity = near ? day * l.userData.k : 0
    }
    camera.near = player.mode === 'walk' || player.mode === 'free' ? 0.2 : 0.06
    camera.updateProjectionMatrix()
    xray.update?.(dt)
    if (!(Q.has('nohints') || Q.has('nohud'))) guide.setOn(started && !xray.active && player.mode !== 'free' && (hud.hintsOn ?? true))
    guide.update(dt)
    const dist = camera.position.distanceTo(locoRoot.position)
    // checklists follow one another: start-up -> departure -> station stops (N still picks any other)
    const pn = hud.procedure, nx = pn && procedures?.PROCEDURE_NEXT?.[pn]
    procDone = nx && nx !== pn && !procedures.currentStep(pn, state, sim.controls) ? procDone + dt : 0
    if (procDone > 4) { hud.setProcedure?.(nx); procDone = 0 }
    let crossing = 0
    if (state.pos.edge === 'main') for (const c of crossingPts) if (loopGap(state.pos.s, c.s) < 350) crossing = Math.max(crossing, 1 - Math.hypot(camera.position.x - c.x, camera.position.z - c.z) / 160)
    audioCtx.inside = player.where(); audioCtx.coachPos = inCoach.z; audioCtx.distance = dist; audioCtx.side = Math.sign(locoRoot.worldToLocal(_tmp.copy(camera.position)).z) || 1
    audioCtx.speedOfListener = player.where() ? Math.abs(state.speed || 0) : 0
    audioCtx.tunnel = Math.min(1, depth / 60); audioCtx.bridge = state.onBridge ? bridgeKind[state.onBridge] ?? null : null; audioCtx.crossing = Math.max(0, crossing)
    audio.update?.(state, dt, audioCtx)
    hud.update?.(state, dt, { inside: player.where(), coachLabel: inCoach.coach < 0 ? null : coachVehs[inCoach.coach].label, mode: xray.active ? 'xray' : player.mode === 'seated' && player.cab ? 'seated' : 'walk', target: started && !xray.active ? interact.target : null, prompt: xray.active ? null : player.prompt, guide: guide.hint })
    post.setCamera(cam)
    const ri = renderer.info.render; lastCalls = ri.calls; lastTris = ri.triangles; renderer.info.reset()
    // before the picture is drawn, never after: changing the size of a canvas wipes it, and the wiped (black) canvas
    // would be what the screen shows until the next frame
    governor.frame(dt, frameMs || refreshMs)
    post.render(dt)
    cpuMs += (performance.now() - now - cpuMs) * 0.1
    frames++; fpsT += dt
    if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; window.__info = { scale: +governor.scale.toFixed(2), pace: +frameMs.toFixed(2), fps: Math.round(fps), calls: lastCalls, tris: lastTris, ms: Math.round(cpuMs * 10) / 10, missing } }
  }

  progress(1, 'ready')
  bootStage = 'running'
  const begin = () => {
    started = true; audio.resume?.(); bootEl.style.opacity = 0; setTimeout(() => bootEl.remove(), 700)
    if (!headlessShot) player.lock()
  }
  bootEl.style.opacity = 0; setTimeout(() => (bootEl.style.display = 'none'), 600)
  if (headlessShot || Q.has('nostart')) { begin(); if (Q.has('nohud') && hud.dom) hud.dom.style.display = 'none' } else if (hud.showStart) hud.showStart(begin); else begin()
  if (Q.has('view')) systemView(Q.get('view'))
  frame()
  setTimeout(() => { window.__ready = true }, 600)
}

const KEYS = [
  { key: 'Mouse', what: 'look around; aim the dot at a control and click (shift-click or right-click: the other way; wheel: fine)' },
  { key: 'W A S D', what: 'walk (Shift: run)' },
  { key: 'E', what: 'climb in / down, stand up from the seat' },
  { key: 'Z', what: 'hold to look closer' },
  { key: 'Esc', what: 'menu: resume, restart' },
  { key: 'W / S', what: 'seated: power lever forward / back (back past 0 = electric brake);  Q: lever to 0' },
  { key: 'D / A', what: 'seated: driver\'s brake valve, apply / release;  Shift+D: emergency' },
  { key: 'T / G', what: 'seated: direct brake, apply / release' },
  { key: 'R / F', what: 'seated: direction switch forward / back' },
  { key: 'P  M  U', what: 'seated: pantograph, main circuit breaker, parking brake' },
  { key: 'Space', what: 'Sifa (vigilance) pedal' },
  { key: 'C / B', what: 'horn high / low' },
  { key: 'X', what: 'sand' },
  { key: 'L  K  Y', what: 'signal lights, cab light, wiper' },
  { key: 'Backspace', what: 'emergency stop' },
  { key: '1  2  3', what: 'coach doors: release left, close, release right' },
]

// ---- stand-ins (used only while a module is missing) -----------------------------------------------------------
function stubSim() {
  const state = {
    t: 0, batteryOn: false, busVoltage: 0, batteryCharge: 0.9, displaysUp: 0, activeCab: 0, reverser: 0, direction: 0,
    panto: [{ cmd: 0, h: 0, contact: false }, { cmd: 0, h: 0, contact: false }], pantoAir: 0, auxCompressorOn: false,
    lineVoltage: 15, primaryVoltage: 0, mcbClosed: false, mcbTrip: null, transformerOn: false, auxConverterOn: false, batteryCharging: false,
    compressorOn: false, mainRes: 4, brakePipe: 0, brakeCyl: 3.8, parkingBrakeApplied: true, tractionReady: false, tractionInhibit: 'no simulation',
    te: 0, teMax: 300, power: 0, lineCurrent: 0, brakeForce: 0, speed: 0, speedKmh: 0, accel: 0, odometer: 0,
    pos: { ...PLACES.locoStart }, points: 'main', pointsLocked: false, speedLimit: 25, wheelAngle: 0, wheelSlip: 0, sanding: false,
    temps: { transformerOil: 12, converter: 12, motors: 12 }, fans: { cooling: 0, motorBlowers: 0 },
    sifa: { isolated: false, timer: 0, stage: 0 }, emergency: false, emergencyReason: null,
    lights: { head: 0, cab: 0, desk: 0 }, wiper: 0, horn: { high: false, low: false }, messages: [],
  }
  return { state, controls: {}, set: () => ({ ok: false, reason: 'no simulation' }), press() {}, release() {}, setPoints: () => ({ ok: false }), step() {}, on() {} }
}
function standInLandscape() {
  scene.background = new THREE.Color(0x9fb4c8)
  scene.add(new THREE.HemisphereLight(0xcfe0f0, 0x5a4a38, 1.6))
  const sun = new THREE.DirectionalLight(0xffe6c0, 3.2); sun.position.set(-60, 45, 70); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 300 }); scene.add(sun, sun.target)
  const g = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.MeshStandardMaterial({ color: 0x5d5445, roughness: 1 }))
  g.rotation.x = -Math.PI / 2; g.position.y = -0.6; g.receiveShadow = true; scene.add(g)
  return { group: g, sun, update(s, dt, { camera }) { sun.position.set(camera.position.x - 60, 45, camera.position.z + 70); sun.target.position.set(camera.position.x, 0, camera.position.z) } }
}
function standInExterior() {
  const group = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.01, 2.76, 18.6), new THREE.MeshStandardMaterial({ color: 0x8c1d1d, roughness: 0.5, transparent: true, opacity: 0.35 }))
  body.position.y = 2.48; body.userData.shell = true; group.add(body)
  return { group, bogies: null, doors: [], colliders: [], update() {} }
}
function standInCab(n) {
  return { group: new THREE.Group(), seat: { eye: new THREE.Vector3(0.35, 2.75, 7.55) }, walkRects: [{ min: [-1.1, 6.95], max: [1.1, 7.7] }], update() {} }
}
function standInHud() {
  const dom = document.createElement('div')
  dom.innerHTML = '<div style="position:fixed;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:2px;background:#fffc"></div><div id="sp" style="position:fixed;left:0;right:0;top:56%;text-align:center;text-shadow:0 1px 3px #000"></div>'
  const sp = dom.querySelector('#sp')
  return { dom, update(s, dt, { target, prompt }) { sp.textContent = target ? `${target.label} (${target.hint})` : prompt || '' }, toast: t => console.log(t) }
}

start().catch(e => { console.error(e); bootMsg.textContent = 'failed: ' + e.message })
