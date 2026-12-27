// System views: a three-quarter view of the whole locomotive with the body faded to glass, one system solid,
// and live flows that follow the sim state.
//
// createXray({ scene, renderer, locoRoot, parts, getState, getPlayerCamera?, onEnter?, onExit?, pointerTarget?, relock?,
//               insets?: { top, bottom } px kept free of labels (default 62 / 118: our bar above, the HUD strip below) })
//   -> { systems, active, camera, enter(id, opts?), exit(), update(dt), dom, showCard(partId) }
//
// How it stays out of everyone's way:
// - The view camera sees only layer 7, so the world (landscape, depot, sky mesh) is simply not drawn and the loco
//   stands in a dark studio lit by the view's own lights (scene.environment still lights the solid parts).
// - Nothing that belongs to another module is edited. A solid part is shown by also putting its meshes on layer 7.
//   A faded part is shown by a proxy mesh (same geometry, a glass material) added as a child of the real mesh on
//   layer 7 only, so it follows every animation and the owner may keep touching its own material. On exit the
//   proxies are removed and layer 7 is cleared: the normal view is exactly as before.
// - Pointer events on the canvas are handled here only while a view is active (capture phase, not passed on).
import * as THREE from 'three'
import { SYSTEMS, LIVE, EXTRA_INFO, ANCHOR, RAMP_CSS, COLORS } from './xray/config.js'
import { ROUTES, AXLES, PIVOTS, WHEEL_X, EXT } from '../loco/systems/layout.js'
import { samplePath, sweepTube } from '../loco/systems/path.js'
import { makeShared, ghostMaterial, flowMaterial, glowMaterial, backdropMaterial, gridMaterial } from './xray/materials.js'
import { createUi } from './xray/ui.js'

const LAYER = 7, FOV = 20, D2R = Math.PI / 180
const pretty = id => id.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase())

export function createXray(ctx) {
  const { renderer, locoRoot, getState } = ctx
  const canvas = ctx.pointerTarget || renderer.domElement
  const partInfo = new Map(); for (const p of ctx.parts || []) partInfo.set(p.id, p)
  const sysById = new Map(SYSTEMS.map(s => [s.id, s]))
  for (const s of SYSTEMS) { s.rampCss = RAMP_CSS; s.alsoSet = new Set(s.also || []); s.fadeSet = new Set(s.fade || []) }
  const shared = makeShared()
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 700); camera.layers.set(LAYER); camera.name = 'xrayCamera'
  const rig = new THREE.Group(); rig.name = 'xrayRig'; rig.visible = false; locoRoot.add(rig)

  let active = null, S = null, stage = null
  const ghostShell = ghostMaterial(shared, 0xa9c8e8, 0.02, 0.55, 3.0)
  const ghostOther = ghostMaterial(shared, 0x6f8fb0, 0.012, 0.16, 2.6)
  const glass = ghostMaterial(shared, 0xffffff, 0.04, 0.5, 2.0)
  // the function tint of the chosen system: a faint coloured rim light laid over its solid parts
  const rim = ghostMaterial(shared, 0xffffff, 0.0, 0.5, 2.6)
  rim.blending = THREE.AdditiveBlending; rim.polygonOffset = true; rim.polygonOffsetFactor = -1; rim.polygonOffsetUnits = -1; rim.premultipliedAlpha = false

  // ---------- the studio: backdrop, ground grid, track, lights ----------
  function buildStage() {
    const g = new THREE.Group(); g.name = 'xrayStage'
    const back = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), backdropMaterial()); back.renderOrder = -1000; back.frustumCulled = false; g.add(back)
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), gridMaterial()); grid.position.y = -0.3; grid.renderOrder = -900; g.add(grid)
    const railMat = ghostMaterial(shared, 0xa9c8e8, 0.25, 0.4, 1.5)
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.16, 34), railMat, 2), m4 = new THREE.Matrix4()
    rails.setMatrixAt(0, m4.makeTranslation(WHEEL_X, -0.08, 0)); rails.setMatrixAt(1, m4.makeTranslation(-WHEEL_X, -0.08, 0)); g.add(rails)
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 0.26), ghostOther, 56)
    for (let i = 0; i < 56; i++) sleepers.setMatrixAt(i, m4.makeTranslation(0, -0.25, (i - 27.5) * 0.6))
    g.add(sleepers)
    const key = new THREE.DirectionalLight(0xffffff, 4.2), fill = new THREE.HemisphereLight(0xe6eef8, 0x7a828c, 3.4)
    key.target.position.set(0, 1.8, 0); g.add(key, key.target, fill)
    g.traverse(o => o.layers.set(LAYER))
    rig.add(g)
    return { g, sleepers, key, scroll: 0 }
  }

  // ---------- fading: collect every mesh under locoRoot once per visit ----------
  let entries = []
  const skipMesh = o => {                       // light cones, lens flares and other effect quads: not equipment
    const m = Array.isArray(o.material) ? o.material[0] : o.material
    return !m || m.blending === THREE.AdditiveBlending || (m.isShaderMaterial && m.transparent) || o.isSkinnedMesh
  }
  function collect(o, sys, shell, chain) {
    if (o === rig) return
    if (o.userData.system) { sys = o.userData.system; shell = false }
    if (o.userData.shell) shell = true
    if (o.userData.part) chain = chain.concat(o.userData.part)
    if (o.isMesh && !o.userData.xrayOverlay) entries.push({ o, sys, shell, chain, encl: !!o.userData.enclosure, skip: skipMesh(o), proxy: null })
    for (let i = 0; i < o.children.length; i++) collect(o.children[i], sys, shell, chain)
  }
  const isFaded = e => e.shell || (S.fadeSet.size > 0 && e.chain.some(p => S.fadeSet.has(p)))       // `fade`: shell in this view only
  const isSolid = e => !isFaded(e) && (e.sys === S.id || e.chain.some(p => S.alsoSet.has(p)))
  function makeProxy(m) {
    const p = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, ghostOther, m.count) : new THREE.Mesh(m.geometry, ghostOther)
    if (m.isInstancedMesh) p.instanceMatrix = m.instanceMatrix
    p.userData.xrayOverlay = true; p.layers.set(LAYER); p.frustumCulled = m.frustumCulled; p.name = 'xrayProxy'
    m.add(p)
    return p
  }
  let pickList = []
  const tint = new THREE.Color()
  function applyFade() {
    pickList = []
    glass.uniforms.uColor.value.set(S.color).lerp(tint.set(0xffffff), 0.55)
    rim.uniforms.uColor.value.set(S.color)
    for (const e of entries) {
      const solid = isSolid(e), real = solid && !e.encl
      if (real) { e.o.layers.enable(LAYER); pickList.push(e.o) } else e.o.layers.disable(LAYER)
      if (e.skip) continue
      if (!e.proxy) e.proxy = makeProxy(e.o)
      e.proxy.material = real ? rim : solid ? glass : isFaded(e) ? ghostShell : ghostOther
      e.proxy.renderOrder = real ? 6 : 0
      if (solid && !real) pickList.push(e.proxy)
    }
  }
  function restore() {
    for (const e of entries) { e.o.layers.disable(LAYER); if (e.proxy) e.proxy.removeFromParent() }
    entries = []; pickList = []
  }

  // ---------- parts, anchors ----------
  const found = new Map()
  const findPart = id => { if (!found.has(id)) found.set(id, locoRoot.getObjectByName(id) || null); return found.get(id) }
  const box = new THREE.Box3(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), inv = new THREE.Matrix4()
  function partAnchor(id, out) {
    const o = findPart(id); if (!o) return false
    box.setFromObject(o); if (box.isEmpty()) return false
    box.getCenter(out); locoRoot.worldToLocal(out); return true
  }

  // ---------- flows ----------
  const flowSets = new Map()          // system id -> { group, list }
  function buildFlows(sys) {
    const group = new THREE.Group(); group.name = 'xrayFlows:' + sys.id
    const list = []
    for (const def of sys.flows) {
      const route = def.route ? ROUTES[def.route] : null
      if (def.route && !route) { console.warn('xray: unknown route', def.route); continue }
      const pts = route ? route.pts : def.pts, air = def.kind === 'air'
      const r = def.r ?? (route.bundle ? 0.068 : route.r * 1.5 + 0.012)
      const path = samplePath(pts, def.bend ?? route?.bend ?? Math.max(0.05, r * 2), 6)
      const mat = flowMaterial(shared, air)
      const mesh = new THREE.Mesh(sweepTube(path, r, air ? 14 : 8), mat)
      mesh.layers.set(LAYER); mesh.renderOrder = air ? 12 : 10; mesh.frustumCulled = false; mesh.raycast = () => {}
      group.add(mesh)
      list.push({ def, mat, level: 0, phase: Math.random(), move: 0 })
    }
    rig.add(group)
    return { group, list }
  }
  let flows = []

  // ---------- glow overlays on parts ----------
  let glows = [], overlays = []
  function buildGlows() {
    for (const def of S.glows) {
      const obj = findPart(def.part); if (!obj) continue
      const mat = glowMaterial(shared); if (def.sink) mat.uniforms.uSink.value.fromArray(def.sink)
      const meshes = []
      obj.traverse(o => { if (o.isMesh && !o.userData.xrayOverlay && !o.userData.enclosure && !skipMesh(o)) meshes.push(o) })
      for (const m of meshes) {
        const ov = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, mat, m.count) : new THREE.Mesh(m.geometry, mat)
        if (m.isInstancedMesh) ov.instanceMatrix = m.instanceMatrix
        ov.userData.xrayOverlay = true; ov.layers.set(LAYER); ov.renderOrder = 8; ov.frustumCulled = false; ov.raycast = () => {}
        m.add(ov); overlays.push(ov)
      }
      glows.push({ def, mat, level: 0, phase: 0, move: 0 })
    }
  }
  function clearGlows() {
    for (const ov of overlays) ov.removeFromParent()
    for (const g of glows) g.mat.dispose()
    glows = []; overlays = []
  }

  // ---------- force arrows (mech) ----------
  let arrows = null
  function buildArrows() {
    const g = new THREE.Group(); g.name = 'xrayArrows'
    const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    const headGeo = new THREE.ConeGeometry(1, 1, 14).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    const mk = (x, y, z, r) => {
      const mat = new THREE.MeshBasicMaterial({ color: COLORS.FORCE, toneMapped: false, fog: false })
      const a = new THREE.Group(), sh = new THREE.Mesh(shaftGeo, mat), hd = new THREE.Mesh(headGeo, mat)
      sh.scale.set(r, r, 1); hd.scale.set(r * 2.6, r * 2.6, r * 7); a.add(sh, hd); a.position.set(x, y, z); a.visible = false
      a.traverse(o => { o.layers.set(LAYER); o.raycast = () => {} }); g.add(a)
      return { a, sh, hd, mat, r, x, y, z }
    }
    const wheel = [], brake = []
    for (const za of AXLES) for (const sx of [1, -1]) { wheel.push(mk(sx * (WHEEL_X + 0.32), 0.05, za, 0.035)); brake.push(mk(sx * (WHEEL_X + 0.32), 0.3, za, 0.03)) }
    const pivot = PIVOTS.map((p, b) => mk(0, EXT.rodY - 0.13, (EXT.rodBody[b] + EXT.rodBogie[b]) / 2, 0.05))
    const total = mk(0, 4.75, 0, 0.09)
    rig.add(g)
    return { g, wheel, brake, pivot, total }
  }
  function setArrow(ar, len, dir, color, centre = false) {
    const on = len > 0.04
    ar.a.visible = on; if (!on) return
    const head = ar.r * 7, L = Math.max(len, head + 0.02)
    ar.sh.scale.z = L - head; ar.hd.position.z = L - head
    ar.a.rotation.y = dir >= 0 ? 0 : Math.PI
    ar.a.position.z = ar.z - (centre ? dir * L / 2 : 0)
    ar.mat.color.setHex(color)
  }

  // ---------- brake pads (air view) ----------
  // The exterior's callipers are one rigid mesh each. In this view a bright pad pair per calliper stands off the disc
  // (the clearance drawn large enough to see) and closes on it as the brake cylinder pressure rises.
  let pads = null
  const DISC_IN = 0.696, DISC_OUT = 0.799, PAD_OPEN = 0.05
  function buildPads() {
    const geo = new THREE.BoxGeometry(0.026, 0.23, 0.16)
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    const list = []
    for (let n = 1; n <= 8; n++) {
      const cal = findPart('brakeCaliper' + n); if (!cal?.isMesh) continue
      if (!cal.geometry.boundingBox) cal.geometry.computeBoundingBox()
      cal.geometry.boundingBox.getCenter(v)
      const s = Math.sign(v.x) || 1, z = 1.5 + (v.z > 1.5 ? 0.42 : -0.42)
      for (const out of [1, -1]) {
        const m = new THREE.Mesh(geo, mat); m.userData.xrayOverlay = true; m.layers.set(LAYER); m.name = 'xrayPad'; m.renderOrder = 7
        m.position.set(0, 0.625, z)
        list.push({ m, cal, s, x: out > 0 ? DISC_OUT + 0.014 : DISC_IN - 0.014, out })
      }
    }
    return { list, mat, on: false }
  }
  function attachPads(on) {
    if (!pads || pads.on === on) return
    pads.on = on
    for (const p of pads.list) { if (on) p.cal.add(p.m); else p.m.removeFromParent() }
  }
  const padCol = new THREE.Color(), padIdle = new THREE.Color(0x8098aa)
  function updatePads(state) {
    if (!pads || !pads.on) return
    const c = state.brakeCyl || 0, a = Math.min(1, c / 0.5), gap = PAD_OPEN * (1 - a * a * (3 - 2 * a))
    for (const p of pads.list) p.m.position.x = p.s * (p.x + p.out * gap)
    pads.mat.color.copy(padIdle).lerp(padCol.setHex(COLORS.BRAKE), a)
  }

  // ---------- sand (air view) ----------
  let sand = null
  function buildSand() {
    const src = []
    for (let n = 1; n <= 8; n++) {
      const p = new THREE.Vector3(); if (!partAnchor('sandbox' + n, p)) continue
      box.setFromObject(findPart('sandbox' + n)); v.copy(box.min); locoRoot.worldToLocal(v); v2.copy(box.max); locoRoot.worldToLocal(v2)
      const y0 = Math.min(v.y, v2.y)
      let za = AXLES[0]; for (const a of AXLES) if (Math.abs(a - p.z) < Math.abs(za - p.z)) za = a
      const side = Math.sign(p.z - za) || 1
      src.push({ from: new THREE.Vector3(p.x, y0, p.z), to: new THREE.Vector3(Math.sign(p.x) * WHEEL_X, 0.01, za + side * 0.34), side })
    }
    const N = 28, pos = new Float32Array(src.length * N * 3)
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xf0d9a0, size: 0.045, sizeAttenuation: true, toneMapped: false, fog: false, transparent: true, depthWrite: false }))
    pts.layers.set(LAYER); pts.frustumCulled = false; pts.visible = false; pts.raycast = () => {}
    rig.add(pts)
    return { pts, pos, src, N }
  }
  function updateSand(state, t) {
    const on = !!state.sanding && S.id === 'air' && sand.src.length > 0
    sand.pts.visible = on; if (!on) return
    const { pos, src, N } = sand, dir = state.direction || Math.sign(state.speed) || 0
    let k = 0
    for (let i = 0; i < src.length; i++) {
      const s = src[i], act = dir === 0 || s.side === dir
      for (let j = 0; j < N; j++) {
        const u = act ? (j / N + t * 1.7 + i * 0.37) % 1 : 0, w = Math.sin(j * 12.9898 + i) * 0.5
        pos[k++] = s.from.x + (s.to.x - s.from.x) * u + w * 0.03 * u
        pos[k++] = s.from.y + (s.to.y - s.from.y) * u * u
        pos[k++] = s.from.z + (s.to.z - s.from.z) * u + Math.cos(j * 7.1 + i) * 0.03 * u
      }
    }
    sand.pts.geometry.attributes.position.needsUpdate = true
  }

  // ---------- labels ----------
  let labels = []                     // [{ key, anchor: Vector3, part: bool }]
  const anchors = []                  // screen positions, reused
  function buildLabels() {
    const keys = S.labels.slice()
    if (S.labelAllOfSystem) {
      const seen = new Set(keys)
      for (const e of entries) if (e.sys === S.id && !e.shell && e.chain.length && !seen.has(e.chain[0]) && keys.length < 13) { seen.add(e.chain[0]); keys.push(e.chain[0]) }
    }
    labels = []
    for (const key of keys) {
      const a = new THREE.Vector3(), fixed = ANCHOR[key]
      if (fixed) { if (!EXTRA_INFO[key] && !findPart(key)) continue; a.fromArray(fixed) } else if (!partAnchor(key, a)) continue
      labels.push({ key, anchor: a, dynamic: !fixed })
    }
    while (anchors.length < labels.length) anchors.push({ sx: 0, sy: 0, vis: false })
    ui.setLabels(labels.map(l => ({ key: l.key, name: nameOf(l.key) })), S.color)
  }
  const nameOf = key => partInfo.get(key)?.name || EXTRA_INFO[key]?.name || pretty(key)

  // ---------- UI ----------
  const ui = createUi({
    systems: SYSTEMS, insets: ctx.insets,
    onSystem: id => enter(id),
    // The coordinator (src/main.js) owns leaving: it re-enables the player on Escape. So the button presses Escape
    // for everyone; on a page without such a handler our own key handler has already left by then.
    onLeave: () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); if (active) exit() },
    onPick: key => showCard(key),
  })
  function showCard(key) {
    if (!key) { ui.showCard(null); return }
    const p = partInfo.get(key) || EXTRA_INFO[key]
    const sys = sysById.get(p?.system) || S
    ui.showCard({ key, kicker: sys ? sys.name : 'Part', name: p?.name || pretty(key), info: p?.info || '' })
    textClock = 1
  }

  // ---------- camera ----------
  const cam = { az: 50, el: 18, dist: 44, tx: 0, ty: 1.9, tz: 0 }, goal = { ...cam }
  let ease = null, W = 0, H = 0, lastFov = 0
  const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), pE = new THREE.Vector3(), tE = new THREE.Vector3(), m4 = new THREE.Matrix4(), qE = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0)
  function fitDist() { const a = Math.max(0.6, W / Math.max(1, H)); return Math.min(90, Math.max(30, 13.3 / (Math.tan(FOV * D2R / 2) * a))) }
  function preset(opts = {}) {
    const c = S.cam || {}
    goal.az = opts.az ?? c.az ?? 50; goal.el = opts.el ?? c.el ?? 18; goal.dist = opts.dist ?? fitDist() * (c.zoom || 1)
    const t = opts.target
    goal.tx = t?.[0] ?? 0; goal.ty = t?.[1] ?? c.ty ?? 2.0; goal.tz = t?.[2] ?? 0
  }
  function placeCamera(dt) {
    const k = 1 - Math.exp(-dt * 7)
    for (const n in cam) cam[n] += (goal[n] - cam[n]) * k
    const ce = Math.cos(cam.el * D2R)
    pE.set(cam.tx + cam.dist * ce * Math.sin(cam.az * D2R), cam.ty + cam.dist * Math.sin(cam.el * D2R), cam.tz + cam.dist * ce * Math.cos(cam.az * D2R))
    tE.set(cam.tx, cam.ty, cam.tz)
    locoRoot.localToWorld(pE); locoRoot.localToWorld(tE)
    m4.lookAt(pE, tE, UP); qE.setFromRotationMatrix(m4)
    let fov = FOV
    if (ease) {
      ease.t = Math.min(1, ease.t + dt / ease.dur)
      const u = ease.t * ease.t * ease.t * (ease.t * (ease.t * 6 - 15) + 10)
      camera.position.lerpVectors(p0, pE, u); camera.quaternion.slerpQuaternions(q0, qE, u); fov = ease.fov0 + (FOV - ease.fov0) * u
      ghostShell.uniforms.uFade.value = ghostOther.uniforms.uFade.value = 0.25 + 0.75 * u
      if (ease.t >= 1) ease = null
    } else { camera.position.copy(pE); camera.quaternion.copy(qE) }
    const r = canvas.getBoundingClientRect(), w = Math.round(r.width) || innerWidth, h = Math.round(r.height) || innerHeight
    if (w !== W || h !== H || fov !== lastFov) {
      W = w; H = h; lastFov = fov
      camera.fov = fov; camera.aspect = W / H
      if (W > 1000) camera.setViewOffset(W, H, -Math.min(150, W * 0.1), 12, W, H); else camera.clearViewOffset()
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld(true)
    if (stage) { stage.key.position.copy(camera.position); locoRoot.worldToLocal(stage.key.position); stage.key.position.y += 14; stage.key.position.x += 6 }
  }

  // ---------- pointer ----------
  let drag = null
  const ray = new THREE.Raycaster(); ray.layers.set(LAYER)
  const ndc = new THREE.Vector2()
  function onDown(e) {
    if (!active || e.target !== canvas) return
    e.stopPropagation(); e.preventDefault()
    drag = { x: e.clientX, y: e.clientY, moved: 0, pan: e.button === 2 || e.button === 1 || e.shiftKey, id: e.pointerId }
    canvas.setPointerCapture?.(e.pointerId)
  }
  function onMove(e) {
    if (!active) return
    if (!drag) { if (e.target === canvas) e.stopPropagation(); return }
    e.stopPropagation()
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy)
    if (drag.pan) {
      const s = goal.dist * Math.tan(FOV * D2R / 2) * 2 / Math.max(1, H), a = goal.az * D2R
      goal.tx -= dx * s * Math.cos(a); goal.tz += dx * s * Math.sin(a); goal.ty = Math.min(6, Math.max(-0.5, goal.ty + dy * s))
      goal.tx = Math.min(3, Math.max(-3, goal.tx)); goal.tz = Math.min(11, Math.max(-11, goal.tz))
    } else { goal.az -= dx * 0.25; goal.el = Math.min(85, Math.max(-4, goal.el + dy * 0.2)) }
  }
  function onUp(e) {
    if (!active || !drag) return
    e.stopPropagation()
    canvas.releasePointerCapture?.(drag.id)
    const click = drag.moved < 5 && !drag.pan; drag = null
    if (!click) return
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects(pickList, false)
    const hit = hits.find(h => !h.object.userData.xrayOverlay) || hits[0]      // what is inside a cabinet before the cabinet
    if (!hit) { showCard(null); return }
    let o = hit.object, key = null
    while (o && o !== locoRoot) { if (o.userData.part) { key = o.userData.part; break } o = o.parent }
    showCard(key)
  }
  function onWheel(e) {
    if (!active || e.target !== canvas) return
    e.stopPropagation(); e.preventDefault()
    goal.dist = Math.min(110, Math.max(6, goal.dist * Math.exp(e.deltaY * 0.0012)))
  }
  function onMenu(e) { if (active && e.target === canvas) { e.preventDefault(); e.stopPropagation() } }
  function onDbl(e) { if (active && e.target === canvas) { e.stopPropagation(); preset() } }
  function onKey(e) { if (active && e.key === 'Escape') exit() }
  const listeners = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['wheel', onWheel], ['contextmenu', onMenu], ['dblclick', onDbl], ['mousedown', onMenu.bind(null)], ['click', e => { if (active && e.target === canvas) e.stopPropagation() }]]
  let hadLock = false
  function grab() {
    for (const [t, f] of listeners) window.addEventListener(t, f, { capture: true, passive: false })
    window.addEventListener('keydown', onKey)
    hadLock = !!document.pointerLockElement
    if (hadLock) document.exitPointerLock()
  }
  function release() {
    for (const [t, f] of listeners) window.removeEventListener(t, f, { capture: true })
    window.removeEventListener('keydown', onKey)
    drag = null
  }

  // ---------- enter / exit ----------
  function enter(id, opts = {}) {
    const sys = sysById.get(id)
    if (!sys) { console.warn('xray: unknown system', id); return false }
    const first = !active
    if (first) {
      if (!stage) stage = buildStage()
      found.clear()
      collect(locoRoot, null, false, [])
      rig.visible = true
      const pc = ctx.getPlayerCamera?.()
      if (pc && !opts.instant) {
        pc.updateMatrixWorld(true); pc.getWorldPosition(p0); pc.getWorldQuaternion(q0)
        ease = { t: 0, dur: 1.3, fov0: pc.fov || 60 }
      } else ease = null
      grab(); ui.show(true)
    } else { clearGlows(); if (flowSets.has(active)) flowSets.get(active).group.visible = false }
    active = id; S = sys
    applyFade()
    if (!flowSets.has(id)) flowSets.set(id, buildFlows(sys))
    const fs = flowSets.get(id); fs.group.visible = true; flows = fs.list
    buildGlows()
    if (sys.arrows && !arrows) arrows = buildArrows()
    if (arrows) arrows.g.visible = !!sys.arrows
    if (id === 'air' && !sand) sand = buildSand()
    if (id === 'air' && !pads) pads = buildPads()
    attachPads(id === 'air')
    if (sand && id !== 'air') sand.pts.visible = false
    ui.setSystem(sys); buildLabels(); ui.showCard(null)
    W = H = 0
    const r = canvas.getBoundingClientRect(); W = Math.round(r.width) || innerWidth; H = Math.round(r.height) || innerHeight
    preset(opts); W = H = 0
    if (first && (opts.instant || !ease)) Object.assign(cam, goal)
    if (first) ghostShell.uniforms.uFade.value = ghostOther.uniforms.uFade.value = ease ? 0.25 : 1
    textClock = 1; labelCursor = 0
    if (first) ctx.onEnter?.(id)
    return true
  }
  function exit() {
    if (!active) return
    clearGlows(); restore(); release(); attachPads(false)
    if (flowSets.has(active)) flowSets.get(active).group.visible = false
    rig.visible = false; ui.show(false)
    active = null; S = null; ease = null
    ctx.onExit?.()
    if (hadLock && ctx.relock === true) { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}) } catch { /* needs a user gesture: the coordinator re-locks on its next click */ } }
  }

  // ---------- per frame ----------
  let textClock = 0, labelCursor = 0, time = 0
  const deriv = { brakePipe: 0, brakeCyl: 0, mainRes: 0 }, last = { brakePipe: null, brakeCyl: null, mainRes: null }
  const corner = new THREE.Vector3(), sbox = { x0: 0, y0: 0, x1: 0, y1: 0 }
  function project(p, out) {
    v.copy(p); locoRoot.localToWorld(v); v.project(camera)
    out.sx = (v.x * 0.5 + 0.5) * W; out.sy = (-v.y * 0.5 + 0.5) * H
    out.vis = v.z < 1 && v.z > -1 && out.sx > -40 && out.sx < W + 40 && out.sy > -40 && out.sy < H + 40
  }
  const tmp = { sx: 0, sy: 0, vis: false }
  function update(dt) {
    if (!active) return
    const state = getState()
    time += dt; shared.uTime.value = time
    placeCamera(dt)
    inv.copy(locoRoot.matrixWorld).invert(); shared.uLocoInv.value.copy(inv)
    if (!state) return
    // rates of change, for the pipes
    if (dt > 0) for (const n in deriv) {
      const x = state[n] || 0
      if (last[n] !== null) deriv[n] += ((x - last[n]) / dt - deriv[n]) * Math.min(1, dt * 5)
      last[n] = x
    }
    const k = Math.min(1, dt * 6)
    for (let i = 0; i < flows.length; i++) {
      const f = flows[i], d = f.def, u = f.mat.uniforms
      f.level += (d.level(state, deriv) - f.level) * k
      const sp = d.speed(state, deriv)
      f.phase = (f.phase + sp * dt / u.uDash.value) % 4096
      f.move += ((Math.abs(sp) > 0.03 ? 1 : 0) - f.move) * k
      u.uLevel.value = f.level * (d.kind === 'air' ? 1.2 : 1.5); u.uPhase.value = f.phase; u.uMove.value = f.move
      u.uColor.value.setHex(d.color(state))
      f.mat.visible = f.level > 0.004
    }
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i], d = g.def, u = g.mat.uniforms
      g.level += (d.level(state, deriv) - g.level) * k
      const sp = d.speed ? d.speed(state, deriv) : 0
      g.phase = (g.phase + sp * dt / 0.5) % 4096
      g.move += ((Math.abs(sp) > 0.03 ? 1 : 0) - g.move) * k
      u.uLevel.value = g.level * 0.9; u.uPhase.value = g.phase; u.uMove.value = g.move
      u.uColor.value.setHex(d.color(state))
      g.mat.visible = g.level > 0.004
    }
    // track scrolls under the loco
    stage.scroll = (stage.scroll - (state.speed || 0) * dt) % 0.6
    stage.sleepers.position.z = stage.scroll
    if (sand) updateSand(state, time)
    updatePads(state)
    if (arrows && S.arrows) {
      const dir = state.direction || Math.sign(state.speed) || 1, te = state.te || 0, fd = Math.sign(te) * dir || 1
      const col = te < 0 ? COLORS.REGEN : COLORS.FORCE, bf = state.brakeForce || 0, bd = -(Math.sign(state.speed) || dir)
      for (const a of arrows.wheel) setArrow(a, Math.abs(te) / 4 / 75 * 1.5, fd, col)
      for (const a of arrows.brake) setArrow(a, bf / 4 / 75 * 1.5, bd, COLORS.BRAKE)
      for (const a of arrows.pivot) setArrow(a, Math.abs(te) / 2 / 150 * 2.6, fd, col, true)
      setArrow(arrows.total, Math.abs(te) / 300 * 5, fd, col, true)
    }
    // labels: one moving anchor refreshed per frame, all projected
    if (labels.length) {
      labelCursor = (labelCursor + 1) % labels.length
      const l = labels[labelCursor]; if (l.dynamic) partAnchor(l.key, l.anchor)
      sbox.x0 = sbox.y0 = 1e9; sbox.x1 = sbox.y1 = -1e9
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? 1.6 : -1.6, i & 2 ? (S.id === 'hv' ? 5.6 : 4.5) : 0, i & 4 ? 9.6 : -9.6); project(corner, tmp)
        sbox.x0 = Math.min(sbox.x0, tmp.sx); sbox.x1 = Math.max(sbox.x1, tmp.sx); sbox.y0 = Math.min(sbox.y0, tmp.sy); sbox.y1 = Math.max(sbox.y1, tmp.sy)
      }
      for (let i = 0; i < labels.length; i++) project(labels[i].anchor, anchors[i])
      ui.layout(anchors, sbox, W, H)
    }
    // texts, eight times a second
    textClock += dt
    if (textClock >= 0.125) {
      textClock = 0
      ui.setLive(S, state)
      for (let i = 0; i < labels.length; i++) { const k = labels[i].key, own = S.labelLive?.[k], f = LIVE[k]; if (own) ui.setLabelValue(i, own(state)); else if (f) { const r = f(state)[0]; ui.setLabelValue(i, r ? r[1] : '') } }
      const ck = ui.cardKey
      if (ck) ui.setCardLive(LIVE[ck] ? LIVE[ck](state) : [])
    }
  }

  return {
    systems: SYSTEMS.map(s => ({ id: s.id, name: s.name, color: s.color, blurb: s.blurb })),
    get active() { return active },
    camera, enter, exit, update, showCard, dom: ui.root,
  }
}
