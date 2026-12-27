// The equipment inside the locomotive: machine room, underfloor equipment and all the connecting cables and pipes.
// createSystems() -> { group, parts, colliders, update(state, dt), stats }   (group is in the locomotive frame)
//
// The exterior agent's parts our runs connect to (motor cable tails and bellows, earth brush cables, brake cylinder
//   hoses, roof bushing, roof fan outlets) are at the positions in systems/layout.js `EXT`, read from
//   src/loco/exterior/* on 2026-12-27. The brake callipers, sandboxes and roof fans are the exterior's.
// ASSUMPTION: the auxiliary converter is fed from the DC link of traction converter 2 (as on the prototype);
//   the sim has one `auxConverterOn` flag, which is all the views need.
import * as THREE from 'three'
import { makeMaterials, PB } from './systems/build.js'
import { BAYS, FRONT, WALL, FLOOR, HEIGHT, bp } from './systems/layout.js'
import { buildMachineRoom, buildRoomShell } from './systems/machine-room.js'
import { buildUnderfloor } from './systems/underfloor.js'
import { buildRuns } from './systems/runs.js'
import { PART_INFO } from './systems/parts-info.js'

// ---- designation plates and warning signs (one atlas, one mesh) ----
const PLATES = {
  SR1: 'Stromrichter 1', SR2: 'Stromrichter 2', KT1: 'Kühlturm 1', KT2: 'Kühlturm 2',
  FML1: 'Fahrmotorlüfter 1', FML2: 'Fahrmotorlüfter 2', FML3: 'Fahrmotorlüfter 3', FML4: 'Fahrmotorlüfter 4',
  LP: 'Luftpresser', LT: 'Lufttrockner', DLG: 'Druckluftgerüst', HLP: 'Hilfsluftpresser',
  HSG: 'Hochspannungsgerüst', HBU: 'Hilfsbetriebeumrichter', BLG: 'Batterieladegerät', NSG: 'Niederspannungsgerüst',
  ZSG: 'Zentrales Steuergerät', PZB: 'PZB / LZB', ETCS: 'ETCS', ZF: 'Zugfunk GSM-R',
}
function makeAtlas() {
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S
  const c = cv.getContext('2d'), uv = {}
  c.fillStyle = '#fff'; c.fillRect(0, 0, S, S)
  const rect = (k, x, y, w, h) => { uv[k] = [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S] }
  let i = 0
  c.textAlign = 'center'; c.textBaseline = 'middle'
  for (const k in PLATES) {
    const x = (i % 3) * 341, y = Math.floor(i / 3) * 64; i++
    c.fillStyle = '#f2f2ee'; c.fillRect(x + 2, y + 2, 337, 60)
    c.strokeStyle = '#111'; c.lineWidth = 2; c.strokeRect(x + 5, y + 5, 331, 54)
    c.fillStyle = '#111'; c.font = '600 30px "Helvetica Neue", Arial, sans-serif'
    c.fillText(PLATES[k], x + 170, y + 34, 310)
    rect(k, x + 2, y + 2, 337, 60)
  }
  const tri = (x, y, s, draw) => {
    c.fillStyle = '#111'; c.beginPath(); c.moveTo(x + s / 2, y + 8); c.lineTo(x + s - 6, y + s - 14); c.lineTo(x + 6, y + s - 14); c.closePath(); c.fill()
    c.fillStyle = '#f5c400'; c.beginPath(); c.moveTo(x + s / 2, y + 30); c.lineTo(x + s - 26, y + s - 26); c.lineTo(x + 26, y + s - 26); c.closePath(); c.fill()
    c.fillStyle = '#111'; draw(x + s / 2, y + s * 0.62)
  }
  // W012 electrical hazard
  c.fillStyle = '#f5c400'; c.fillRect(0, 512, 256, 256)
  tri(0, 512, 256, (cx, cy) => { c.beginPath(); c.moveTo(cx + 14, cy - 62); c.lineTo(cx - 22, cy + 6); c.lineTo(cx - 2, cy + 6); c.lineTo(cx - 16, cy + 58); c.lineTo(cx + 26, cy - 14); c.lineTo(cx + 4, cy - 14); c.closePath(); c.fill() })
  rect('hv', 0, 512, 256, 256)
  // rotating parts
  c.fillStyle = '#f5c400'; c.fillRect(256, 512, 256, 256)
  tri(256, 512, 256, (cx, cy) => { c.lineWidth = 12; c.strokeStyle = '#111'; c.beginPath(); c.arc(cx, cy + 6, 34, 0.6, 5.2); c.stroke(); c.beginPath(); c.moveTo(cx + 40, cy - 34); c.lineTo(cx + 6, cy - 34); c.lineTo(cx + 32, cy - 6); c.closePath(); c.fill() })
  rect('rot', 256, 512, 256, 256)
  // fire extinguisher sign
  c.fillStyle = '#c1121c'; c.fillRect(512, 512, 256, 256)
  c.fillStyle = '#fff'; c.fillRect(512 + 96, 512 + 92, 64, 120); c.beginPath(); c.arc(512 + 128, 512 + 92, 32, Math.PI, 0); c.fill()
  c.fillRect(512 + 116, 512 + 44, 24, 20); c.fillRect(512 + 100, 512 + 36, 70, 12)
  c.lineWidth = 8; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(512 + 100, 512 + 42); c.quadraticCurveTo(512 + 60, 512 + 60, 512 + 70, 512 + 130); c.stroke()
  rect('fire', 512, 512, 256, 256)
  // text warning plates
  const warn = (k, y, lines) => {
    c.fillStyle = '#f5c400'; c.fillRect(0, y, 512, 200); c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(8, y + 8, 496, 184)
    c.fillStyle = '#111'; lines.forEach((t, j) => { c.font = (j ? '500 34px' : '700 44px') + ' "Helvetica Neue", Arial, sans-serif'; c.fillText(t, 256, y + 52 + j * 50, 470) })
    rect(k, 0, y, 512, 200)
  }
  warn('discharge', 780, ['Achtung!', 'Kondensatoren entladen', 'Entladezeit 5 min'])
  c.save(); c.translate(512, 0)
  c.fillStyle = '#f5c400'; c.fillRect(0, 780, 512, 200); c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(8, 788, 496, 184)
  c.fillStyle = '#111'; c.font = '700 44px "Helvetica Neue", Arial, sans-serif'; c.fillText('Hochspannung', 256, 832, 470)
  c.font = '500 34px "Helvetica Neue", Arial, sans-serif'; c.fillText('Vor dem Öffnen', 256, 882, 470); c.fillText('erden und kurzschließen', 256, 932, 470)
  c.restore(); rect('earth', 512, 780, 512, 200)
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  return { tex, uv }
}

function floorTexture() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N
  const c = cv.getContext('2d')
  c.fillStyle = '#9a9d9f'; c.fillRect(0, 0, N, N)
  let seed = 77; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < 2600; i++) { const v = 110 + rnd() * 70; c.fillStyle = `rgba(${v},${v},${v},0.25)`; c.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 1 + rnd() * 2) }   // scuffs
  // five-bar style lozenges, alternating direction, 4 x 4 per tile
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    c.save(); c.translate(i * 64 + 32, j * 64 + 32); c.rotate((i + j) % 2 ? Math.PI / 4 : -Math.PI / 4)
    const g = c.createRadialGradient(0, 0, 1, 0, 0, 24); g.addColorStop(0, '#dcdedf'); g.addColorStop(0.6, '#c2c5c7'); g.addColorStop(1, 'rgba(160,163,165,0)')
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 23, 6.5, 0, 0, Math.PI * 2); c.fill(); c.restore()
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

export function createSystems() {
  let floorMat = null
  const group = new THREE.Group(); group.name = 'systems'
  const mats = makeMaterials()
  const atlas = makeAtlas()
  const dPos = [], dUv = [], dNor = [], dIdx = []
  const ledPos = { bat: [], mcb: [], aux: [] }
  const ctx = {
    mats, rotors: [],
    decalAt(bay, tile, lx, ly, lz, w, h) {
      const u = atlas.uv[tile]; if (!u) return
      const n = dPos.length / 3
      for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = bp(bay.id, lx, ly + (dv - 0.5) * h, lz + (du - 0.5) * w)
        dPos.push(p[0], p[1], p[2]); dNor.push(-bay.side, 0, 0); dUv.push(u[0] + (u[2] - u[0]) * du, u[1] + (u[3] - u[1]) * dv)
      }
      dIdx.push(n, n + 2, n + 1, n, n + 3, n + 2)
    },
    decal(bay, tile, ly, lz, w, h) { this.decalAt(bay, tile, -0.0135, ly, lz, w, h) },
    led(bay, kind, ly, lz) { ledPos[kind].push(bp(bay.id, -0.016, ly, lz)) },
  }

  group.add(buildRoomShell(ctx))
  // floor: aluminium tread plate (raised lozenges), one texture for colour and relief
  {
    const tex = floorTexture(); tex.repeat.set(2 * WALL / 0.24, 13.76 / 0.24)
    const mat = mats.make('sys-pbr-floor', true, { map: tex, bumpMap: tex, bumpScale: 1.6 })
    const b = new PB({ pbr: mat }); b.box('f', 0xd0d2d3, 2 * WALL, 0.03, 13.76, 0, FLOOR - 0.015, 0)
    const f = b.build(null, null); f.name = 'floorPlate'; f.userData.shell = true; group.add(f)
    floorMat = mat
  }
  group.add(buildMachineRoom(ctx))
  const under = buildUnderfloor({ ...ctx, mats: { pbr: mats.outside } })
  group.add(under.root)
  group.add(buildRuns(ctx))

  // decals
  const plateMat = mats.make('sys-pbr-plates', true, { map: atlas.tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(dNor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(dUv, 2)); g.setIndex(dIdx)
    const nv = dPos.length / 3, col = new Float32Array(nv * 3).fill(1), mr = new Float32Array(nv * 4)
    for (let i = 0; i < nv; i++) mr[i * 4 + 1] = 0.65
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('mr', new THREE.BufferAttribute(mr, 4))
    const m = new THREE.Mesh(g, plateMat)
    m.name = 'equipmentPlates'; m.userData.noShadow = true; m.userData.shell = true; group.add(m)
  }
  // status lamps on the cabinet fronts
  const leds = {}
  const ledDef = { bat: 0x35ff6a, mcb: 0xff7a1a, aux: 0x4ab8ff }
  const ledGeo = new THREE.BoxGeometry(0.008, 0.018, 0.018)
  for (const k in ledPos) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a1d1c, emissive: ledDef[k], emissiveIntensity: 0, roughness: 0.3 })
    const im = new THREE.InstancedMesh(ledGeo, mat, ledPos[k].length); im.name = 'statusLamps:' + k; im.userData.shell = true
    const m4 = new THREE.Matrix4()
    ledPos[k].forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(i, m4) })
    group.add(im); leds[k] = mat
  }
  // aisle lighting: five fittings on the ceiling, two real lights
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xdadad6, emissive: 0xfff1dc, emissiveIntensity: 0, roughness: 0.5 })
  const lights = new THREE.Group(); lights.name = 'aisleLights'; lights.userData.system = 'aux'; lights.userData.part = 'aisleLights'
  const fit = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.02, 1.1), lightMat, 5)
  { const m4 = new THREE.Matrix4(); [-5.5, -2.75, 0, 2.75, 5.5].forEach((z, i) => { m4.makeTranslation(0, 3.408, z); fit.setMatrixAt(i, m4) }) }
  lights.add(fit)
  group.add(lights)

  // nothing inside the body needs to be drawn into the shadow map (src/main.js honours userData.noShadow);
  // the underfloor equipment is outside and casts shadows like the rest of the loco
  group.traverse(o => { if (o.isMesh) o.userData.noShadow = true })
  under.root.traverse(o => { if (o.isMesh) { o.userData.noShadow = false; o.castShadow = true } })

  // ---- parts list ----
  const parts = PART_INFO.map(p => ({ ...p, object: group.getObjectByName(p.id) || null }))

  // ---- colliders (loco frame): every bay, floor to cabinet top ----
  const colliders = Object.values(BAYS).map(b => ({
    id: b.id,
    min: [b.side > 0 ? FRONT : -WALL, FLOOR, b.z1], max: [b.side > 0 ? WALL : -FRONT, FLOOR + HEIGHT, b.z0],
  }))

  // ---- stats ----
  let tris = 0, meshes = 0
  group.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1) } })

  // ---- animation ----
  const rot = ctx.rotors.map(r => ({ ...r, v: 0 }))
  let ledState = -1, lit = 0, sceneRef = null, envSeen
  const insideMats = [mats.pbr, floorMat, plateMat, lightMat, leds.bat, leds.mcb, leds.aux]
  // Calibrated in the main page (ACES, exposure 0.6, bloom, ambient occlusion), not on the dev page.
  // The strip lights are not real lights: a light 0.4 m from a cabinet front burns it out, and every real light costs
  // the whole scene. The inside materials compute them (build.js `roomLight`); the fittings only glow.
  const INSIDE_SKY = 0.1         // how much of the sky's light reaches the closed machine room
  const ROOM_LIGHT = 1.55        // strength of the strip lights in the inside materials
  const LAMP_GLOW = 2.2          // emissive of the fittings themselves
  const LAMP_COLOR = new THREE.Color(0xfff0dc)
  const inv = new THREE.Matrix4()
  function update(state, dt) {
    // scene.environment lights everything as if there were no walls, and since three r163 a material can only turn
    // it down for itself when it carries the map: so the inside materials take the scene's map, dimmed
    if (!sceneRef) { let s = group; while (s.parent) s = s.parent; if (s.isScene) sceneRef = s }
    if (sceneRef && sceneRef.environment !== envSeen) {
      envSeen = sceneRef.environment
      for (let i = 0; i < insideMats.length; i++) { const m = insideMats[i]; m.envMap = envSeen; m.envMapIntensity = INSIDE_SKY * (sceneRef.environmentIntensity ?? 1); m.needsUpdate = true }
    }
    mats.uniforms.uLocoInv.value.copy(inv.copy(group.matrixWorld).invert())
    if (!state) return
    const fans = state.fans
    for (let i = 0; i < rot.length; i++) {
      const r = rot[i]
      const target = r.k === 'cooling' ? (fans ? fans.cooling : 0) : r.k === 'motorBlowers' ? (fans ? fans.motorBlowers : 0) : state[r.k] ? 1 : 0
      r.v += (target - r.v) * Math.min(1, dt * 1.5)
      if (r.v > 0.002) r.o.rotation[r.axis] += r.v * r.max * dt
    }
    const code = (state.batteryOn ? 1 : 0) | (state.mcbClosed ? 2 : 0) | (state.auxConverterOn ? 4 : 0)
    if (code !== ledState) {
      ledState = code
      leds.bat.emissiveIntensity = code & 1 ? 2.5 : 0
      leds.mcb.emissiveIntensity = code & 2 ? 2.5 : 0
      leds.aux.emissiveIntensity = code & 4 ? 2.5 : 0
    }
    const want = state.batteryOn ? 1 : 0
    if (lit !== want) {
      lit += Math.sign(want - lit) * Math.min(Math.abs(want - lit), dt * 6)
      lightMat.emissiveIntensity = lit * LAMP_GLOW
      mats.uniforms.uRoom.value.copy(LAMP_COLOR).multiplyScalar(lit * ROOM_LIGHT)
    }
  }

  return { group, parts, colliders, update, stats: { tris: Math.round(tris), meshes }, materials: mats }
}
