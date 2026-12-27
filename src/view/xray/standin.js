// DEV ONLY: a stand-in for the exterior agent's locomotive (body shell, bogies, roof equipment) built from the
// dimension table in CLAUDE.md, with the contract's part names and tags, so the system views can be developed alone.
import * as THREE from 'three'

export function createStandinExterior() {
  const group = new THREE.Group(); group.name = 'standinExterior'
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x8e1016, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15, side: THREE.DoubleSide })
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.7, metalness: 0.2 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x70757a, roughness: 0.45, metalness: 0.9 })
  const cu = new THREE.MeshStandardMaterial({ color: 0xb5652a, roughness: 0.4, metalness: 1 })
  const ins = new THREE.MeshStandardMaterial({ color: 0x7a4a34, roughness: 0.3 })
  const tag = (o, system, part) => { o.name = part; o.userData.system = system; o.userData.part = part; return o }
  const box = (m, w, h, d, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o }
  const cyl = (m, r, l, ax, x, y, z, seg = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), m); if (ax === 'x') o.rotation.z = Math.PI / 2; if (ax === 'z') o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return o }

  // body shell: cross-section extruded along z, plus tapered noses
  const sh = new THREE.Shape()
  sh.moveTo(-1.505, 1.05); sh.lineTo(1.505, 1.05); sh.lineTo(1.505, 3.45); sh.quadraticCurveTo(1.47, 3.82, 1.0, 3.86)
  sh.lineTo(-1.0, 3.86); sh.quadraticCurveTo(-1.47, 3.82, -1.505, 3.45); sh.lineTo(-1.505, 1.05)
  const hole = new THREE.Path()
  hole.moveTo(-1.46, 1.5); hole.lineTo(-1.46, 3.44); hole.lineTo(-1.0, 3.5); hole.lineTo(1.0, 3.5); hole.lineTo(1.46, 3.44); hole.lineTo(1.46, 1.5); hole.lineTo(-1.46, 1.5)
  sh.holes.push(hole)
  const shell = new THREE.Group(); shell.name = 'bodyShell'; shell.userData.shell = true
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 16.6, bevelEnabled: false, curveSegments: 8 }); bg.translate(0, 0, -8.3)
  shell.add(new THREE.Mesh(bg, paint))
  for (const s of [-1, 1]) {
    const n = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.5, 1.0), paint); n.position.set(0, 2.3, s * 8.8); shell.add(n)
    const bulk = box(paint, 2.9, 2.0, 0.04, 0, 2.5, s * 6.92); shell.add(bulk)
  }
  group.add(shell)

  // bogies
  const AX = [6.45, 3.45, -3.45, -6.45], MZ = [6.0, 3.9, -3.9, -6.0], wheelsets = []
  for (let b = 0; b < 2; b++) {
    const zc = b ? -4.95 : 4.95
    const f = tag(new THREE.Group(), 'mech', 'bogieFrame' + (b + 1))
    for (const s of [-1, 1]) f.add(box(dark, 0.2, 0.3, 4.2, s * 1.05, 0.8, zc))
    f.add(box(dark, 2.1, 0.25, 0.4, 0, 0.75, zc))
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const sp = cyl(steel, 0.12, 0.3, 'y', s * 1.05, 1.1, zc + e * 0.5); f.add(sp) }
    group.add(f)
  }
  AX.forEach((za, i) => {
    const ws = tag(new THREE.Group(), 'traction', 'wheelset' + (i + 1)); ws.position.set(0, 0.625, za)
    ws.add(cyl(steel, 0.09, 2.2, 'x', 0, 0, 0))
    for (const s of [-1, 1]) {
      ws.add(cyl(steel, 0.625, 0.135, 'x', s * 0.7525, 0, 0, 40))
      const d = tag(cyl(dark, 0.5, 0.15, 'x', s * 0.7525, 0, 0, 32), 'air', 'brakeDisc' + (i * 2 + (s > 0 ? 1 : 2))); ws.add(d)
      ws.add(box(dark, 0.02, 0.3, 0.06, s * 0.83, 0.3, 0))
    }
    group.add(ws); wheelsets.push(ws)
    group.add(tag(cyl(new THREE.MeshStandardMaterial({ color: 0x4a6a8c, roughness: 0.5 }), 0.33, 0.8, 'x', -0.05, 0.6, MZ[i]), 'traction', 'motor' + (i + 1)))
    group.add(tag(box(dark, 0.22, 0.7, 0.85, 0.5, 0.62, (za + MZ[i]) / 2), 'traction', 'gearbox' + (i + 1)))
    const bs = i % 2 ? -1 : 1
    group.add(tag(cyl(cu, 0.06, 0.08, 'x', bs * 1.12, 0.625, za, 12), 'hv', 'earthBrush' + (i + 1)))
    const out = Math.sign(za - (i < 2 ? 4.95 : -4.95))
    for (const s of [-1, 1]) group.add(tag(box(dark, 0.22, 0.4, 0.35, s * 1.25, 0.95, za + out * 0.95), 'air', 'sandbox' + (i * 2 + (s > 0 ? 1 : 2))))
  })

  // roof equipment
  const roof = 3.86
  const rl = tag(new THREE.Group(), 'hv', 'roofLine')
  rl.add(box(cu, 0.03, 0.03, 12.4, 0.35, roof + 0.32, 0))
  for (let z = -6; z <= 6; z += 2) rl.add(cyl(ins, 0.04, 0.3, 'y', 0.35, roof + 0.15, z, 10))
  rl.add(box(cu, 0.38, 0.03, 0.03, 0.175, roof + 0.32, 2.2))
  group.add(rl)
  const vcb = tag(new THREE.Group(), 'hv', 'vcb'); vcb.add(box(dark, 0.5, 0.2, 0.7, 0, roof + 0.1, 2.2)); vcb.add(cyl(ins, 0.09, 0.5, 'y', 0, roof + 0.45, 2.2)); group.add(vcb)
  group.add(tag(cyl(ins, 0.12, 0.5, 'y', 0.35, roof + 0.0, 3.4), 'hv', 'voltageTransformer'))
  group.add(tag(cyl(ins, 0.08, 0.5, 'y', 0.35, roof + 0.0, 1.2), 'hv', 'surgeArrester'))
  group.add(tag(cyl(steel, 0.05, 0.4, 'z', 0.6, roof + 0.1, 8.0), 'air', 'horn'))
  const pantos = []
  for (let i = 0; i < 2; i++) {
    const zb = i ? -6.6 : 6.6, s = Math.sign(zb)
    const p = tag(new THREE.Group(), 'hv', 'panto' + (i + 1))
    p.add(box(dark, 1.1, 0.06, 1.8, 0, roof + 0.1, zb))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add(cyl(ins, 0.05, 0.12, 'y', sx * 0.5, roof + 0.03, zb + sz * 0.8, 10))
    const a1 = box(steel, 0.08, 0.08, 1, 0, 0, 0), a2 = box(steel, 0.05, 0.05, 1, 0, 0, 0), head = box(dark, 1.6, 0.05, 0.3, 0, 0, 0)
    p.add(a1, a2, head); group.add(p)
    pantos.push({ a1, a2, head, zb, s, pivot: new THREE.Vector3(0, roof + 0.16, zb + s * 0.75) })
  }
  const bf = tag(new THREE.Group(), 'mech', 'buffers')
  for (const s of [-1, 1]) for (const e of [-1, 1]) { bf.add(cyl(dark, 0.12, 0.45, 'z', s * 0.875, 1.06, e * 9.2)); bf.add(cyl(steel, 0.25, 0.04, 'z', s * 0.875, 1.06, e * 9.47)) }
  group.add(bf)
  const cp = tag(new THREE.Group(), 'mech', 'coupler'); for (const e of [-1, 1]) cp.add(box(steel, 0.08, 0.16, 0.3, 0, 1.04, e * 9.35)); group.add(cp)

  const k = new THREE.Vector3(), hd = new THREE.Vector3()
  const setArm = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.z = a.distanceTo(b); m.lookAt(b.x + m.parent.position.x, b.y, b.z) }
  function update(state) {
    for (let i = 0; i < 4; i++) wheelsets[i].rotation.x = state.wheelAngle || 0
    for (let i = 0; i < 2; i++) {
      const p = pantos[i], h = state.panto?.[i]?.h ?? 0
      hd.set(0, THREE.MathUtils.lerp(4.25, 5.5, h), p.zb)
      const L1 = 1.6, L2 = 1.75, dz = hd.z - p.pivot.z, dy = hd.y - p.pivot.y, d = Math.hypot(dz, dy)
      const a = Math.atan2(dy, dz), c = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))))
      const ang = a + (p.s > 0 ? c : -c)       // knuckle on the side towards the middle of the loco
      k.set(0, p.pivot.y + Math.sin(ang) * L1, p.pivot.z + Math.cos(ang) * L1)
      setArm(p.a1, p.pivot, k); setArm(p.a2, k, hd)
      p.head.position.copy(hd)
    }
  }
  return { group, update }
}

// DEV ONLY: a plain sim state following the contract, driven by URL parameters
export function createStandinState(q) {
  const n = (k, d) => q.has(k) ? +q.get(k) : d
  const pantoUp = n('panto', 0), mcb = !!n('mcb', 0) && pantoUp > 0
  const power = mcb ? n('power', 0) : 0, speed = n('speed', power ? 20 : 0)
  const s = {
    t: 0, batteryOn: !!n('battery', 1), busVoltage: 110, batteryCharge: 0.86, displaysUp: 1, activeCab: 1,
    reverser: 1, direction: 1,
    panto: [{ cmd: pantoUp === 1 || pantoUp === 3 ? 0 : 0, h: 0, contact: false }, { cmd: 0, h: 0, contact: false }],
    pantoAir: n('pantoAir', pantoUp ? 6.5 : 0), auxCompressorOn: !!n('auxcomp', 0),
    lineVoltage: 15, primaryVoltage: pantoUp ? 15 : 0, mcbClosed: mcb, mcbTrip: null,
    transformerOn: mcb, auxConverterOn: mcb, batteryCharging: mcb,
    compressorOn: !!n('comp', 0) && mcb, mainRes: n('mainRes', mcb ? 9.2 : 0), brakePipe: n('brakePipe', mcb ? 5 : 0), brakeCyl: n('brakeCyl', 0), parkingBrakeApplied: false,
    tractionReady: mcb, tractionInhibit: null,
    te: power ? Math.sign(power) * Math.min(300, Math.abs(power) / Math.max(1, speed)) : 0, teMax: 300, power, lineCurrent: power / 15 * 1.05, brakeForce: n('brakeCyl', 0) * 40,
    speed, speedKmh: Math.abs(speed) * 3.6, accel: 0, odometer: 0, wheelAngle: 0, wheelSlip: 0, sanding: !!n('sand', 0),
    temps: { transformerOil: n('oil', mcb ? 58 : 18), converter: n('conv', mcb ? 41 : 18), motors: n('mot', mcb ? 74 : 18) },
    fans: { cooling: n('fans', mcb ? 0.6 : 0), motorBlowers: n('blowers', mcb ? 0.8 : 0) },
    sifa: { isolated: false, timer: 0, stage: 0 }, emergency: false, lights: { head: 0, cab: 0, desk: 0 }, wiper: 0, horn: { high: false, low: false }, messages: [],
  }
  // which pantograph: panto=1 -> pantograph 2 (rear, the normal case), panto=2 -> pantograph 1, panto=3 -> both
  if (pantoUp === 1 || pantoUp === 3) s.panto[1] = { cmd: 1, h: 1, contact: true }
  if (pantoUp === 2 || pantoUp === 3) s.panto[0] = { cmd: 1, h: 1, contact: true }
  s.accel = s.te * 1000 / 87000
  return s
}
