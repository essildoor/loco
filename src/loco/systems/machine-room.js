// The machine room: equipment bays either side of the centre aisle.
// Every bay is built in its own frame: x = 0 at the aisle face ... DEPTH at the side wall, y = 0 at the floor,
// z along the loco (see layout.js `bp`).
import * as THREE from 'three'
import { PB, C, rng } from './build.js'
import { BAYS, DEPTH as D, HEIGHT as H, FRONT, FLOOR, WALL, EXT, TOWER, bp, blowerDuct } from './layout.js'

function place(g, bay) {
  g.position.set(bay.side * FRONT, FLOOR, bay.zc)
  g.rotation.y = bay.side > 0 ? 0 : Math.PI
  return g
}
// loco-frame point -> bay-local
const toLocal = (bay, p) => [bay.side * p[0] - FRONT, p[1] - FLOOR, bay.side * (p[2] - bay.zc)]

// ---------- shared pieces ----------
// closed cabinet: plinth, carcass and door leaves with handles and hinges (all "enclosure": glass in a system view)
function carcass(b, L, o = {}) {
  const n = o.doors ?? Math.max(1, Math.round(L / 0.6)), top = o.top ?? 1.9
  b.box('e', C.graphite, D, 0.08, L - 0.02, D / 2, 0.04, 0)
  b.box('e', C.cab, D - 0.012, top - 0.08, L - 0.02, D / 2 + 0.006, (top + 0.08) / 2, 0)
  const w = (L - 0.04) / n
  for (let i = 0; i < n; i++) {
    const z = -L / 2 + 0.02 + w * (i + 0.5), s = i % 2 ? -1 : 1
    b.box('e', C.cab, 0.016, top - 0.2, w - 0.012, -0.004, (top + 0.08) / 2 + 0.01, z)
    const hz = z + s * (w / 2 - 0.055)
    b.box('m', C.steel, 0.02, 0.15, 0.022, -0.024, 1.02, hz)
    b.box('m', C.steel, 0.012, 0.03, 0.03, -0.014, 1.02, hz)
    b.cyl('m', C.steel, 0.012, 0.012, 'x', -0.014, 1.15, hz, 8)
    for (const hy of [0.32, 1.0, 1.66]) b.cyl('m', C.steel, 0.009, 0.07, 'y', -0.013, hy, z - s * (w / 2 - 0.004), 6)
    if (o.louvre) for (const ly of [].concat(o.louvre)) for (let k = 0; k < 7; k++) b.box('e', C.cabDark, 0.012, 0.01, w - 0.16, -0.012, ly + k * 0.026, z, 0, 0, 0.6)
  }
}
// open equipment frame: four uprights and top / bottom rails
function frame(b, L, top = 1.9, col = C.frame) {
  const t = 0.05
  for (const z of [-L / 2 + t / 2 + 0.01, L / 2 - t / 2 - 0.01]) for (const x of [t / 2, D - t / 2]) b.box('p', col, t, top, t, x, top / 2, z)
  for (const y of [t / 2, top - t / 2]) {
    for (const x of [t / 2, D - t / 2]) b.box('p', col, t, t, L - 0.02, x, y, 0)
    for (const z of [-L / 2 + t / 2 + 0.01, L / 2 - t / 2 - 0.01]) b.box('p', col, D, t, t, D / 2, y, z)
  }
}
// electronics inside a control cabinet: sub-racks with plug-in modules, cable trunking, terminal strip
function electronics(b, L, seed, o = {}) {
  const r = rng(seed), w = L - 0.16, rows = o.rows ?? 4
  for (const z of [-w / 2 - 0.02, w / 2 + 0.02]) b.box('p', C.cab, 0.06, 1.6, 0.04, 0.12, 0.98, z)      // slotted trunking
  for (let i = 0; i < rows; i++) {
    const y = 0.42 + i * (1.36 / rows) + 0.1
    b.box('m', C.alu, 0.36, 0.27, w, 0.3, y, 0)                                    // 19-inch sub-rack
    let z = -w / 2 + 0.01
    while (z < w / 2 - 0.03) {
      const mw = Math.min(w / 2 - z - 0.005, 0.03 + Math.floor(r() * 3) * 0.02)
      const col = r() < 0.2 ? C.cream : r() < 0.5 ? C.black : C.cast
      b.box('p', col, 0.012, 0.25, mw - 0.004, 0.114, y, z + mw / 2)
      if (r() < 0.6) b.box('p', r() < 0.5 ? C.pcb : C.blue, 0.016, 0.05, mw * 0.55, 0.106, y - 0.06 + r() * 0.12, z + mw / 2)
      z += mw
    }
  }
  b.box('m', C.alu, 0.035, 0.008, w, 0.16, 0.22, 0)                                 // DIN rail
  for (let k = 0; k < Math.floor(w / 0.022); k++) b.box('p', k % 5 ? C.cream : C.blue, 0.045, 0.06, 0.018, 0.135, 0.22, -w / 2 + 0.011 + k * 0.022)
}
// rows of miniature circuit breakers and relays on DIN rails
function breakers(b, L, seed, rows = 5) {
  const r = rng(seed), w = L - 0.16
  b.box('m', C.galv, 0.006, 1.6, w + 0.06, 0.2, 0.98, 0)                            // mounting plate
  for (let i = 0; i < rows; i++) {
    const y = 0.38 + i * 0.3
    b.box('m', C.alu, 0.01, 0.035, w, 0.19, y, 0)
    b.box('p', C.cab, 0.05, 0.05, w, 0.165, y + 0.14, 0)
    let z = -w / 2 + 0.01
    while (z < w / 2 - 0.02) {
      const big = r() < 0.18, mw = big ? 0.054 : 0.018
      if (z + mw > w / 2) break
      b.box('p', big ? C.black : C.white, 0.07, big ? 0.11 : 0.085, mw - 0.002, 0.15, y, z + mw / 2)
      if (!big) b.box('p', r() < 0.85 ? C.black : C.red, 0.012, 0.018, 0.008, 0.11, y + 0.006, z + mw / 2)
      z += mw + (r() < 0.12 ? 0.02 : 0)
    }
  }
}
// IGBT phase module: liquid-cooled plate with power semiconductors both sides, gate unit at the front
function phaseModule(b, y, z) {
  b.box('m', C.alu, 0.5, 0.3, 0.036, 0.5, y, z)
  for (const s of [-1, 1]) for (const x of [0.33, 0.5, 0.67]) b.box('p', C.black, 0.13, 0.11, 0.034, x, y + 0.03, z + s * 0.035)
  b.box('p', C.pcb, 0.02, 0.24, 0.13, 0.235, y, z)
  b.box('p', C.black, 0.016, 0.09, 0.05, 0.222, y + 0.04, z)
  for (const s of [-1, 1]) b.box('m', C.copper, 0.44, 0.045, 0.006, 0.5, y - 0.11, z + s * 0.056)
  b.cyl('m', C.steel, 0.012, 0.06, 'x', 0.78, y + 0.1, z, 6); b.cyl('m', C.steel, 0.012, 0.06, 'x', 0.78, y - 0.1, z, 6)
}

// ---------- traction converter ----------
function converter(ctx, bay, n) {
  const L = bay.len, g = place(new THREE.Group(), bay)
  const b = new PB(ctx.mats)
  carcass(b, L, { doors: 4, louvre: [0.2] })
  // traction control unit behind the second door, pre-charge and line contactors under the line converter
  b.box('m', C.alu, 0.3, 0.26, 0.5, 0.26, 0.3, -0.08)
  for (let k = 0; k < 9; k++) b.box('p', k % 3 ? C.black : C.cast, 0.012, 0.24, 0.05, 0.106, 0.3, -0.3 + k * 0.055)
  for (const z of [-1.0, -0.8, -0.6]) { b.box('p', C.black, 0.2, 0.2, 0.15, 0.4, 0.3, z); b.box('p', C.cream, 0.16, 0.05, 0.12, 0.4, 0.425, z) }
  b.box('m', C.copper, 0.05, 0.008, 0.62, 0.55, 0.47, -0.8)
  b.build('converter' + n, 'traction', g)
  // line converter (four-quadrant controller): four phase modules = two H-bridges, one per transformer winding
  let q = new PB(ctx.mats)
  for (const z of [-1.0, -0.66]) for (const y of [0.78, 1.32]) phaseModule(q, y, z)
  for (const z of [-1.0, -0.66]) q.box('m', C.copper, 0.03, 0.9, 0.012, 0.74, 1.05, z + 0.1)
  g.add(q.build('lineConverter' + n, 'traction'))
  // DC link: capacitor bank on a laminated bus bar
  q = new PB(ctx.mats)
  for (const z of [-0.3, -0.07, 0.16]) for (const y of [0.74, 1.1, 1.46]) {
    q.box('p', C.capBlue, 0.52, 0.31, 0.19, 0.56, y, z)
    for (const s of [-0.05, 0.05]) q.cyl('m', C.brass, 0.014, 0.03, 'x', 0.29, y + s * 2, z, 8)
  }
  q.box('m', C.copper, 0.012, 1.12, 0.66, 0.265, 1.1, -0.07)
  q.box('p', C.cream, 0.006, 1.12, 0.66, 0.256, 1.1, -0.07)                          // insulation layer of the laminate
  g.add(q.build('dcLink' + n, 'traction'))
  // two motor inverters: three phase modules each, bus bars down to the motor cable terminals
  for (const [i, z] of [[0, 0.5], [1, 0.94]]) {
    q = new PB(ctx.mats)
    for (const y of [0.74, 1.1, 1.46]) phaseModule(q, y, z)
    for (const [k, x] of [[0, 0.4], [1, 0.55], [2, 0.7]]) {
      q.box('m', C.copper, 0.04, 0.008, 0.2, x, 0.36 + k * 0.0, z - 0.02)
      q.box('m', C.copper, 0.04, 0.3, 0.008, x, 0.36, z + 0.09 - k * 0.012)
      q.box('p', C.blue, 0.07, 0.05, 0.07, x, 0.3, z + 0.09)                          // current sensor
    }
    g.add(q.build('inverter' + ((n - 1) * 2 + i + 1), 'traction'))
  }
  // coolant: supply and return manifolds, hoses to every module column, pump and expansion tank
  q = new PB(ctx.mats)
  q.cyl('m', C.steel, 0.026, 2.0, 'z', 0.92, 1.72, 0.0, 10); q.cyl('m', C.steel, 0.026, 2.0, 'z', 0.92, 1.6, 0.0, 10)
  for (const z of [-1.0, -0.66, 0.5, 0.94]) {
    q.tube('r', C.black, [[0.92, 1.72, z], [0.82, 1.72, z], [0.82, 0.62, z]], 0.011, 0.05, 6)
    q.tube('r', C.black, [[0.92, 1.6, z + 0.05], [0.86, 1.6, z + 0.05], [0.86, 0.62, z + 0.05]], 0.011, 0.05, 6)
  }
  q.cyl('p', C.motor, 0.075, 0.2, 'z', 0.9, 0.32, -0.42, 12); q.cyl('p', C.cast, 0.095, 0.08, 'z', 0.9, 0.32, -0.57, 12)
  q.tube('m', C.steel, [[0.9, 0.32, -0.62], [0.9, 0.32, -0.7], [0.92, 1.72, -0.7]], 0.022, 0.06, 8)
  q.box('p', C.white, 0.16, 0.2, 0.26, 0.9, 1.76, 0.3)
  g.add(q.build('coolantPump' + n, 'cooling'))
  ctx.decal(bay, 'SR' + n, 1.74, -L / 4 * 1.5 + 0.0, 0.34, 0.066)
  for (const z of [-L / 8 * 3, L / 8 * 3]) ctx.decal(bay, 'hv', 1.45, z, 0.15, 0.15)
  ctx.decal(bay, 'discharge', 1.22, -L / 8 * 3, 0.24, 0.1)
  ctx.led(bay, 'bat', 1.74, 0.2); ctx.led(bay, 'mcb', 1.74, 0.26)
  return g
}

// ---------- cooling tower ----------
// Outside air comes down from the cant-rail duct behind the radiators, passes them towards the aisle, and a hood
// leads it over the aisle to the roof fan on the centre line (the fan and its outlet are the exterior's `roofFan`).
// Below: pipework and the coolant tank.
function tower(ctx, bay, n) {
  const L = bay.len, g = place(new THREE.Group(), bay)
  const b = new PB(ctx.mats)
  // lower casing with inspection doors
  carcass(b, L, { doors: 2, top: 1.3, louvre: [0.2] })
  // air box from the radiators to the aisle edge, the hood over the aisle (headroom 1.80 m), the duct into the roof
  b.box('e', C.cab, 0.58, 0.6, L - 0.02, 0.29, 1.63, 0)
  b.box('e', C.cab, 0.76, 0.13, L - 0.02, -0.37, 1.865, 0)
  for (const z of [-L / 2 + 0.03, L / 2 - 0.03]) b.box('e', C.cab, D - 0.58, 0.6, 0.04, 0.58 + (D - 0.58) / 2, 1.63, z)
  b.box('e', C.cab, 0.02, 0.6, L - 0.02, D - 0.01, 1.63, 0)                                    // back of the intake shaft
  b.cyl('m', C.galv, 0.5, 0.07, 'y', -FRONT, 1.965, 0, 28, 0.5, true)
  for (let k = 0; k < 6; k++) b.box('m', C.steel, 0.012, 0.02, 0.02, -0.2, 1.795, -L / 2 + 0.15 + k * (L - 0.3) / 5)      // hood fixings
  // two radiators in series in the air stream: coolant (water / glycol) cooler first, transformer oil cooler second
  const z0 = -L / 2 + 0.1, z1 = L / 2 - 0.19, rw = z1 - z0, zc = (z0 + z1) / 2
  for (const x of [TOWER.waterX, TOWER.oilX]) {
    b.box('m', C.alu, 0.11, 0.44, rw, x, 1.61, zc)
    b.fins('m', C.alu, 0.13, 0.44, rw, x, 1.61, zc, 'z', Math.round(rw / 0.022))
    for (const y of [1.365, 1.855]) b.box('p', C.graphite, 0.15, 0.05, rw + 0.02, x, y, zc)
    b.box('p', C.graphite, 0.15, 0.54, 0.07, x, 1.61, z1 + 0.045)                               // header tank at the pipe end
  }
  // coolant expansion tank with sight glass
  b.box('p', C.white, 0.3, 0.3, 0.36, 0.5, 1.05, 0.25); b.cyl('p', C.black, 0.04, 0.03, 'y', 0.5, 1.215, 0.25, 10)
  b.box('p', C.blue, 0.01, 0.16, 0.03, 0.346, 1.05, 0.25)
  b.build('coolingTower' + n, 'cooling', g)
  ctx.decal(bay, 'KT' + n, 1.14, -L / 4, 0.3, 0.058)
  return g
}

// ---------- traction motor blower ----------
function blower(ctx, bay, n) {
  const L = bay.len, g = place(new THREE.Group(), bay)
  const b = new PB(ctx.mats)
  frame(b, L)
  // intake: filter box under the cant-rail duct (the grilles are right above), round duct down into the fan eye
  b.box('m', C.galv, 0.86, 0.5, L - 0.14, 0.58, 1.62, 0)
  b.box('p', C.filter, 0.3, 0.03, L - 0.26, 0.84, 1.88, 0)                               // filter mat under the cant-rail duct
  for (let k = 0; k < 8; k++) b.box('m', C.galv, 0.3, 0.012, 0.012, 0.84, 1.9, -0.33 + k * 0.094)
  for (const y of [1.5, 1.74]) b.box('m', C.steel, 0.012, 0.03, 0.03, 0.144, y, L / 2 - 0.16)   // access cover catches
  b.cyl('m', C.galv, 0.2, 0.34, 'y', 0.55, 1.2, 0, 18, 0.2, true)
  b.torus('m', C.galv, 0.2, 0.012, 'y', 0.55, 1.08, 0, 18)
  // radial fan: scroll housing (glass in a system view), motor underneath
  b.cyl('e', C.cast, 0.36, 0.26, 'y', 0.55, 0.9, 0, 26)
  b.box('e', C.cast, 0.3, 0.26, 0.3, 0.55, 0.9, (n === 1 || n === 4 ? 1 : -1) * 0.18)
  b.cyl('p', C.motor, 0.17, 0.42, 'y', 0.55, 0.5, 0, 16)
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; b.box('p', C.motor, 0.014, 0.36, 0.022, 0.55 + Math.cos(a) * 0.175, 0.5, Math.sin(a) * 0.175, 0, -a, 0) }
  b.box('p', C.cast, 0.12, 0.14, 0.14, 0.33, 0.52, 0)                                   // terminal box
  b.box('p', C.frame, 0.5, 0.05, 0.5, 0.55, 0.26, 0)
  for (const x of [0.36, 0.74]) for (const z of [-0.19, 0.19]) b.cyl('r', C.black, 0.035, 0.2, 'y', x, 0.13, z, 8)   // resilient mounts
  // outlet duct: down through the floor and along the underframe onto the motor's bellows (the exterior's part)
  const duct = blowerDuct(n).map(p => toLocal(bay, p)), e = duct[duct.length - 1]
  b.box('m', C.galv, 0.26, 0.74, 0.22, 0.55, 0.4, duct[0][2])
  b.tube('m', C.galv, [[duct[0][0], 0.06, duct[0][2]], ...duct.slice(1, -1), [e[0], e[1] + 0.04, e[2]]], 0.085, 0.11, 12)
  b.cyl('m', C.galv, 0.115, 0.06, 'y', e[0], e[1] + 0.03, e[2], 14, 0.085)
  b.build('motorBlower' + n, 'cooling', g)
  // impeller (turns)
  const f = new PB(ctx.mats)
  f.cyl('m', C.alu, 0.3, 0.012, 'y', 0, -0.09, 0, 24); f.cyl('m', C.alu, 0.1, 0.08, 'y', 0, -0.05, 0, 12)
  f.torus('m', C.alu, 0.29, 0.01, 'y', 0, 0.09, 0, 24)
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, bl = new THREE.BoxGeometry(0.11, 0.18, 0.006)
    bl.rotateY(0.6); bl.translate(0.24, 0, 0); bl.rotateY(a)
    f.geo('m', C.alu, bl)
  }
  const rotor = f.build(null, null); rotor.position.set(0.55, 0.9, 0); rotor.name = 'blowerRotor' + n
  g.add(rotor); ctx.rotors.push({ o: rotor, axis: 'y', k: 'motorBlowers', max: 26 })
  ctx.decalAt(bay, 'FML' + n, 0.12, 1.62, 0, 0.3, 0.058)
  return g
}

// ---------- main compressor (oil-free piston type) ----------
function compressor(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay)
  const b = new PB(ctx.mats)
  frame(b, L, 1.3)
  for (const y of [0.55, 0.95]) b.cyl('p', C.yellow, 0.017, L - 0.1, 'z', 0.03, y, 0, 8)          // guard rail to the aisle
  b.box('p', C.frame, 0.6, 0.05, 1.2, 0.58, 0.17, 0.05)                                          // base frame
  for (const x of [0.34, 0.82]) for (const z of [-0.45, 0.55]) b.cyl('r', C.black, 0.04, 0.1, 'y', x, 0.1, z, 8)
  // three-phase motor
  b.cyl('p', C.motor, 0.165, 0.42, 'z', 0.58, 0.42, 0.42, 16)
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; b.box('p', C.motor, 0.022, 0.012, 0.36, 0.58 + Math.cos(a) * 0.17, 0.42 + Math.sin(a) * 0.17, 0.42, 0, 0, a + Math.PI / 2) }
  b.cyl('p', C.motor, 0.17, 0.05, 'z', 0.58, 0.42, 0.655, 16)
  b.box('p', C.cast, 0.14, 0.1, 0.16, 0.58, 0.62, 0.42)
  // coupling bell and crankcase
  b.cyl('p', C.cast, 0.15, 0.14, 'z', 0.58, 0.42, 0.14, 16)
  b.box('p', C.cast, 0.34, 0.3, 0.42, 0.58, 0.42, -0.14)
  b.cyl('p', C.cast, 0.17, 0.42, 'z', 0.58, 0.42, -0.14, 14)
  // three finned cylinders in W formation: two low-pressure, one high-pressure
  for (const [a, r, z] of [[-0.95, 0.085, -0.02], [0, 0.065, -0.14], [0.95, 0.085, -0.26]]) {
    const sx = Math.sin(a), cy = Math.cos(a)
    for (let k = 0; k < 9; k++) {
      const d = 0.2 + k * 0.026, gg = new THREE.CylinderGeometry(r + 0.035, r + 0.035, 0.008, 14)
      b.geo('m', C.alu, gg, 0.58 + sx * d, 0.42 + cy * d, z, 0, 0, -a)
    }
    const c1 = new THREE.CylinderGeometry(r, r, 0.26, 12); b.geo('m', C.alu, c1, 0.58 + sx * 0.3, 0.42 + cy * 0.3, z, 0, 0, -a)
    const hd = new THREE.BoxGeometry(r * 2.6, 0.06, r * 2.6); b.geo('p', C.cast, hd, 0.58 + sx * 0.46, 0.42 + cy * 0.46, z, 0, 0, -a)
  }
  // inter- and after-cooler (finned tube block) with its fan cowl at the free end, intake filter, safety valve
  b.box('m', C.alu, 0.5, 0.44, 0.07, 0.58, 0.62, -0.46)
  b.fins('m', C.alu, 0.5, 0.44, 0.09, 0.58, 0.62, -0.46, 'x', 30)
  b.cyl('p', C.cast, 0.24, 0.1, 'z', 0.58, 0.62, -0.38, 20, 0.24, true)
  b.cyl('r', C.black, 0.07, 0.16, 'y', 0.3, 0.88, -0.02, 12); b.cyl('r', C.black, 0.02, 0.16, 'x', 0.38, 0.84, -0.02, 6)
  b.cyl('m', C.brass, 0.018, 0.09, 'y', 0.72, 0.72, -0.56, 8)
  b.tube('m', C.steel, [[0.58, 0.82, -0.2], [0.72, 0.9, -0.3], [0.72, 0.9, -0.52], [0.72, 0.37, -0.52], [0.72, 0.37, -0.6]], 0.017, 0.05)
  b.build('compressor', 'air', g)
  // cooling fan on the crankshaft (turns with the compressor)
  const f = new PB(ctx.mats)
  f.cyl('p', C.black, 0.05, 0.05, 'z', 0, 0, 0, 10)
  for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, bl = new THREE.BoxGeometry(0.17, 0.07, 0.006); bl.rotateX(0.5); bl.translate(0.13, 0, 0); bl.rotateZ(a); f.geo('p', C.black, bl) }
  const fan = f.build(null, null); fan.position.set(0.58, 0.62, -0.38); fan.name = 'compressorFan'
  g.add(fan); ctx.rotors.push({ o: fan, axis: 'z', k: 'compressorOn', max: 24 })
  ctx.decalAt(bay, 'LP', 0.02, 1.2, 0, 0.3, 0.058)
  return g
}

// ---------- air dryer (twin-tower, desiccant) ----------
function dryer(ctx, bay) {
  const g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  b.box('m', C.galv, 0.012, 1.5, 0.66, 0.92, 0.95, 0)                                        // mounting plate
  b.box('p', C.cast, 0.2, 0.16, 0.5, 0.72, 0.37, 0)                                          // valve block
  for (const z of [-0.14, 0.14]) {
    b.vessel('p', C.cab, 0.105, 0.98, 'y', 0.72, 0.96, z, 16)
    b.cyl('m', C.steel, 0.115, 0.03, 'y', 0.72, 0.5, z, 16)
  }
  b.box('p', C.cast, 0.12, 0.07, 0.4, 0.72, 1.5, 0)                                           // top manifold with check valves
  b.cyl('r', C.black, 0.04, 0.14, 'y', 0.72, 0.22, -0.1, 10)                                  // purge silencer
  b.vessel('p', C.cab, 0.06, 0.3, 'y', 0.72, 0.52, 0.31, 12)                                  // pre-filter / condensate separator
  for (const z of [-0.2, 0.2]) b.box('p', C.black, 0.05, 0.07, 0.05, 0.6, 0.37, z)            // solenoid valves
  b.build('airDryer', 'air', g)
  ctx.decalAt(bay, 'LT', 0.9, 1.62, 0, 0.26, 0.05)
  return g
}

// ---------- brake equipment rack ----------
function brakeRack(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  frame(b, L)
  // anodised manifold panels carry the valves; pipes run behind
  b.box('m', C.alu, 0.05, 1.05, 1.5, 0.42, 1.12, 0)
  b.box('m', C.galv, 0.008, 1.2, 1.7, 0.75, 1.1, 0)
  const r = rng(7), VALVE = 0x8b9094                    // valve bodies: bare cast aluminium
  // distributor valve (control valve of the automatic brake) and two relay valves
  b.box('m', VALVE, 0.16, 0.26, 0.22, 0.31, 1.35, -0.5); b.cyl('m', VALVE, 0.085, 0.14, 'x', 0.22, 1.35, -0.5, 28)
  for (const [dy, dz] of [[0.1, 0.08], [0.1, -0.08], [-0.1, 0.08], [-0.1, -0.08]]) b.cyl('m', C.steel, 0.012, 0.012, 'x', 0.226, 1.35 + dy, -0.5 + dz, 6)
  b.cyl('m', VALVE, 0.06, 0.08, 'y', 0.31, 1.52, -0.5, 20)
  for (const z of [-0.12, 0.2]) { b.cyl('m', VALVE, 0.085, 0.2, 'x', 0.3, 1.38, z, 28); b.cyl('m', VALVE, 0.1, 0.03, 'x', 0.38, 1.38, z, 28); b.cyl('m', C.steel, 0.03, 0.05, 'x', 0.18, 1.38, z, 14) }
  // electro-pneumatic valves, pressure transducers, isolating cocks with red handles, test points
  for (let k = 0; k < 9; k++) {
    const z = -0.66 + k * 0.165
    b.box('p', C.black, 0.07, 0.085, 0.06, 0.36, 0.98, z); b.cyl('m', VALVE, 0.024, 0.07, 'x', 0.3, 0.98, z, 12)
    b.box('m', C.alu, 0.05, 0.05, 0.05, 0.37, 0.8, z)
    if (k % 2) b.cyl('m', C.steel, 0.016, 0.09, 'x', 0.33, 0.8, z, 8)
    else { b.cyl('m', C.brass, 0.022, 0.05, 'x', 0.35, 0.8, z, 8); b.box('p', C.red, 0.012, 0.022, 0.1, 0.31, 0.8, z + 0.03, r() * 0.6, 0, 0) }
    b.cyl('m', C.brass, 0.009, 0.03, 'x', 0.38, 0.68, z, 6)
  }
  for (const z of [0.5, 0.68]) { b.cyl('p', C.black, 0.05, 0.03, 'x', 0.38, 1.4, z, 24); b.cyl('p', C.white, 0.044, 0.004, 'x', 0.363, 1.4, z, 24) }   // test gauges
  b.box('p', C.cab, 0.2, 0.3, 0.36, 0.3, 1.72, -0.45)                                         // brake control electronics
  b.box('p', C.black, 0.012, 0.26, 0.3, 0.196, 1.72, -0.45)
  // small reservoirs low down: control, auxiliary and timing reservoirs
  for (const [z, l, rr] of [[-0.4, 0.8, 0.13], [0.5, 0.6, 0.11]]) { b.vessel('p', C.graphite, rr, l, 'z', 0.5, 0.3, z, 14); for (const s of [-1, 1]) b.box('m', C.galv, 0.03, rr * 2 + 0.04, 0.03, 0.5, 0.3, z + s * l * 0.3) }
  b.vessel('p', C.graphite, 0.09, 0.5, 'z', 0.82, 0.3, 0.2, 12)
  // stainless pipework behind the panel, drops through the floor
  for (let k = 0; k < 7; k++) b.cyl('m', C.steel, 0.011, 1.5, 'z', 0.6, 0.62 + k * 0.14, 0, 6)
  for (const z of [-0.66, -0.21, 0.54, 0.2, -0.45]) b.cyl('m', C.steel, 0.013, 0.7, 'y', 0.52, 0.33, z, 6)
  b.build('brakeRack', 'air', g)
  ctx.decalAt(bay, 'DLG', 0.02, 1.86, 0, 0.3, 0.058)
  return g
}

// ---------- auxiliary compressor and pantograph control panel ----------
function auxComp(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  frame(b, L)
  b.box('m', C.galv, 0.008, 1.3, L - 0.14, 0.86, 1.0, 0)
  // small 110 V DC piston compressor on a bracket, with its reservoir
  b.box('p', C.frame, 0.3, 0.02, 0.4, 0.7, 0.5, -0.15)
  b.cyl('p', C.motor, 0.06, 0.2, 'z', 0.7, 0.58, -0.05, 12)
  b.box('p', C.cast, 0.1, 0.1, 0.1, 0.7, 0.58, -0.2)
  for (let k = 0; k < 6; k++) b.box('m', C.alu, 0.09, 0.006, 0.09, 0.7, 0.65 + k * 0.014, -0.2)
  b.box('p', C.cast, 0.08, 0.025, 0.08, 0.7, 0.74, -0.2)
  b.vessel('p', C.graphite, 0.08, 0.42, 'z', 0.72, 0.3, 0.0, 12)
  // valve panel: pantograph valve, breaker air, pressure switch, gauge, isolating cock
  b.box('m', C.alu, 0.04, 0.4, 0.5, 0.82, 1.2, 0)
  for (const z of [-0.16, 0, 0.16]) { b.box('p', C.black, 0.06, 0.08, 0.055, 0.77, 1.28, z); b.cyl('p', C.cast, 0.022, 0.06, 'x', 0.72, 1.28, z, 8) }
  b.cyl('p', C.black, 0.05, 0.03, 'x', 0.78, 1.1, -0.14, 16); b.cyl('p', C.white, 0.044, 0.004, 'x', 0.763, 1.1, -0.14, 16)
  b.cyl('m', C.brass, 0.02, 0.05, 'x', 0.78, 1.1, 0.05, 8); b.box('p', C.red, 0.012, 0.022, 0.1, 0.745, 1.1, 0.08)
  b.box('p', C.black, 0.06, 0.07, 0.06, 0.78, 1.1, 0.2)
  b.tube('m', C.copper, [[0.7, 0.76, -0.2], [0.8, 0.9, -0.2], [0.8, 1.0, 0]], 0.008, 0.04, 6)
  b.tube('m', C.copper, [[0.8, 1.4, 0], [0.8, 1.55, 0]], 0.008, 0.04, 6)
  b.build('auxCompressor', 'air', g)
  const f = new PB(ctx.mats)
  f.cyl('p', C.black, 0.05, 0.02, 'z', 0, 0, 0, 12)
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; f.box('p', C.cast, 0.045, 0.012, 0.022, Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0, 0, 0, a) }
  const fan = f.build(null, null); fan.position.set(0.7, 0.58, 0.07); fan.name = 'auxCompressorFan'
  g.add(fan); ctx.rotors.push({ o: fan, axis: 'z', k: 'auxCompressorOn', max: 30 })
  ctx.decalAt(bay, 'HLP', 0.02, 1.86, 0, 0.3, 0.058)
  return g
}

// ---------- high-voltage cabinet ----------
function hvCabinet(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  carcass(b, L, { doors: 2 })
  // local position of the HV cable (comes in under the roof from the exterior's roof bushing)
  const c = toLocal(bay, [-0.9, 0, EXT.hvBushing[2]]), cx = c[0], cz = c[2], d = cz > 0 ? -1 : 1
  // cable sealing end with sheds, ring-core current transformer, operating lever of the roof earthing switch, earth bar
  b.cyl('p', C.ceramic, 0.05, 0.3, 'y', cx, 1.72, cz, 12)
  for (let k = 0; k < 5; k++) b.cyl('p', C.ceramic, 0.095, 0.014, 'y', cx, 1.6 + k * 0.055, cz, 16, 0.06)
  b.cyl('m', C.alu, 0.06, 0.05, 'y', cx, 1.55, cz, 12)
  b.torus('p', C.blue, 0.11, 0.055, 'y', cx, 1.2, cz, 20); b.box('p', C.black, 0.1, 0.06, 0.08, cx - 0.17, 1.2, cz)
  b.box('p', C.cast, 0.16, 0.3, 0.16, 0.2, 1.0, cz + d * 0.5); b.cyl('m', C.steel, 0.018, 0.55, 'y', 0.2, 1.4, cz + d * 0.5, 8)   // lever gearbox and rod up to the roof
  b.box('p', C.red, 0.05, 0.05, 0.24, 0.12, 1.0, cz + d * 0.5); b.cyl('p', C.yellow, 0.02, 0.16, 'x', 0.06, 1.0, cz + d * 0.62, 8)
  b.box('m', C.copper, 0.04, 0.008, L - 0.3, 0.9, 0.2, 0)
  // voltage detection unit and key interlock box on the door side
  b.box('p', C.cab, 0.14, 0.2, 0.3, 0.2, 1.3, d * -0.4); b.box('p', C.black, 0.01, 0.1, 0.16, 0.126, 1.32, d * -0.4)
  b.build('hvCabinet', 'hv', g)
  for (const z of [-L / 4, L / 4]) ctx.decal(bay, 'hv', 1.45, z, 0.16, 0.16)
  ctx.decal(bay, 'HSG', 1.74, -L / 4, 0.3, 0.058)
  ctx.decal(bay, 'earth', 1.2, L / 4, 0.24, 0.1)
  return g
}

// ---------- auxiliary converter ----------
function auxConverter(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  carcass(b, L, { doors: 2, louvre: [0.22, 1.5] })
  // inverter module with heat sink, three-limb output transformer, sine filter capacitors, output contactors
  b.box('m', C.alu, 0.4, 0.4, 0.5, 0.5, 1.45, 0.3); b.fins('m', C.alu, 0.4, 0.3, 0.5, 0.5, 1.45, 0.3, 'z', 18)
  for (const x of [0.36, 0.5, 0.64]) b.box('p', C.black, 0.11, 0.05, 0.13, x, 1.2, 0.3)
  b.box('p', C.pcb, 0.02, 0.3, 0.3, 0.24, 1.45, 0.3)
  for (const y of [0.3, 0.86]) b.box('m', C.cast, 0.16, 0.1, 0.62, 0.55, y, -0.3)            // laminated core yokes
  for (const z of [-0.52, -0.3, -0.08]) { b.box('m', C.cast, 0.15, 0.5, 0.1, 0.55, 0.58, z); b.cyl('m', C.copper, 0.1, 0.4, 'y', 0.55, 0.58, z, 14) }
  for (const z of [0.12, 0.3, 0.48]) b.cyl('p', C.capBlue, 0.055, 0.2, 'y', 0.6, 0.36, z, 12)
  for (const z of [0.12, 0.3, 0.48]) { b.box('p', C.black, 0.12, 0.14, 0.1, 0.3, 0.72, z); b.box('p', C.cream, 0.1, 0.03, 0.08, 0.3, 0.8, z) }
  b.box('m', C.copper, 0.03, 0.006, 0.9, 0.8, 1.0, 0)
  b.build('auxConverter', 'aux', g)
  ctx.decal(bay, 'HBU', 1.74, -L / 4, 0.3, 0.058); ctx.decal(bay, 'hv', 1.45, L / 4, 0.15, 0.15)
  ctx.led(bay, 'bat', 1.74, 0.2); ctx.led(bay, 'aux', 1.74, 0.26)
  return g
}

// ---------- battery charger ----------
function charger(ctx, bay) {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  carcass(b, L, { doors: 2, louvre: [0.22] })
  b.box('m', C.alu, 0.4, 0.5, 0.46, 0.5, 1.3, -0.22); b.fins('m', C.alu, 0.4, 0.4, 0.46, 0.5, 1.3, -0.22, 'z', 16)
  b.box('p', C.pcb, 0.02, 0.4, 0.36, 0.26, 1.3, -0.22)
  b.box('m', C.cast, 0.2, 0.22, 0.2, 0.5, 0.7, -0.25); b.cyl('m', C.copper, 0.12, 0.16, 'y', 0.5, 0.7, -0.25, 14)   // HF transformer
  for (const z of [0.1, 0.22, 0.34]) { b.cyl('p', C.cream, 0.025, 0.14, 'y', 0.3, 1.3, z, 8); b.cyl('m', C.brass, 0.027, 0.02, 'y', 0.3, 1.38, z, 8) }   // fuses
  b.box('p', C.black, 0.14, 0.16, 0.2, 0.34, 0.72, 0.25); b.box('p', C.cream, 0.1, 0.03, 0.16, 0.34, 0.81, 0.25)   // battery contactor
  b.box('m', C.copper, 0.03, 0.006, L - 0.3, 0.8, 0.3, 0)
  b.build('batteryCharger', 'aux', g)
  ctx.decal(bay, 'BLG', 1.74, -L / 4, 0.3, 0.058)
  ctx.led(bay, 'bat', 1.74, 0.16); ctx.led(bay, 'aux', 1.74, 0.22)
  return g
}

function controlCabinet(ctx, bay, id, tile, seed, kind = 'rack') {
  const L = bay.len, g = place(new THREE.Group(), bay), b = new PB(ctx.mats)
  carcass(b, L, { doors: L > 0.8 ? 2 : 1, louvre: kind === 'rack' ? [0.22] : null })
  if (kind === 'rack') electronics(b, L, seed); else breakers(b, L, seed)
  b.build(id, 'aux', g)
  ctx.decal(bay, tile, 1.74, L > 0.8 ? -L / 4 : 0, L > 0.8 ? 0.3 : 0.26, L > 0.8 ? 0.058 : 0.05)
  ctx.led(bay, 'bat', 1.74, L > 0.8 ? 0.14 : L / 2 - 0.1)
  return g
}

// ---------- fire extinguishers in an open niche over a locker ----------
function extinguishers(ctx, bay, n) {
  const L = bay.len, g = place(new THREE.Group(), bay)
  const s = new PB(ctx.mats)
  s.box('p', C.graphite, D, 0.08, L - 0.02, D / 2, 0.04, 0)
  s.box('p', C.cab, D - 0.012, 0.72, L - 0.02, D / 2 + 0.006, 0.44, 0)
  s.box('p', C.cab, 0.016, 0.64, L - 0.05, -0.004, 0.44, 0); s.box('m', C.steel, 0.02, 0.12, 0.022, -0.024, 0.6, L / 2 - 0.09)
  s.box('p', C.cab, 0.02, 1.1, L - 0.02, 0.4, 1.35, 0)
  for (const z of [-L / 2 + 0.02, L / 2 - 0.02]) s.box('p', C.cab, 0.4, 1.1, 0.02, 0.2, 1.35, z)
  s.box('p', C.cab, D - 0.4, 1.1, L - 0.02, 0.4 + (D - 0.4) / 2, 1.35, 0)
  const lk = s.build(null, null); lk.userData.shell = true; lk.name = 'locker' + n; g.add(lk)
  const b = new PB(ctx.mats)
  for (const z of [-0.13, 0.13]) {
    b.cyl('p', C.red, 0.075, 0.44, 'y', 0.26, 1.08, z, 16); b.sphere('p', C.red, 0.075, 0.26, 1.3, z, 1, 0.6, 1, 12)
    b.cyl('m', C.brass, 0.02, 0.05, 'y', 0.26, 1.36, z, 8); b.box('p', C.black, 0.12, 0.02, 0.025, 0.24, 1.4, z); b.box('p', C.black, 0.1, 0.02, 0.025, 0.23, 1.44, z, 0, 0, 0.25)
    b.tube('r', C.black, [[0.26, 1.37, z + 0.02], [0.26, 1.3, z + 0.09], [0.26, 0.95, z + 0.09]], 0.009, 0.05, 6)
    b.box('m', C.galv, 0.02, 0.03, 0.18, 0.345, 1.15, z); b.box('p', C.white, 0.002, 0.14, 0.1, 0.184, 1.1, z)
  }
  b.build('fireExtinguisher' + n, 'aux', g)
  ctx.decalAt(bay, 'fire', 0.385, 1.68, 0, 0.14, 0.14)
  return g
}

// ---------- everything ----------
export function buildMachineRoom(ctx) {
  const root = new THREE.Group(); root.name = 'machineRoom'
  const add = g => { root.add(g); return g }
  add(converter(ctx, BAYS.converter1, 1)); add(converter(ctx, BAYS.converter2, 2))
  add(tower(ctx, BAYS.tower1, 1)); add(tower(ctx, BAYS.tower2, 2))
  for (let n = 1; n <= 4; n++) add(blower(ctx, BAYS['blower' + n], n))
  add(compressor(ctx, BAYS.compressor)); add(dryer(ctx, BAYS.dryer)); add(brakeRack(ctx, BAYS.brakeRack)); add(auxComp(ctx, BAYS.auxComp))
  add(hvCabinet(ctx, BAYS.hvCabinet)); add(auxConverter(ctx, BAYS.auxConverter)); add(charger(ctx, BAYS.charger))
  add(controlCabinet(ctx, BAYS.lv, 'lvCabinet', 'NSG', 11, 'mcb'))
  add(controlCabinet(ctx, BAYS.vcu, 'vcu', 'ZSG', 21))
  add(controlCabinet(ctx, BAYS.pzb, 'trainProtection', 'PZB', 31))
  add(controlCabinet(ctx, BAYS.etcs, 'etcsCabinet', 'ETCS', 41))
  add(controlCabinet(ctx, BAYS.radio, 'radioCabinet', 'ZF', 51))
  add(extinguishers(ctx, BAYS.ext1, 1)); add(extinguishers(ctx, BAYS.ext2, 2))
  return root
}

// floor, ceiling with light fittings, wall linings and the machine-room faces of the cab bulkheads
export function buildRoomShell(ctx) {
  const g = new THREE.Group(); g.name = 'machineRoomLining'; g.userData.shell = true
  const b = new PB(ctx.mats), Z = 6.88
  b.box('p', C.white, 0.8, 0.02, 2 * Z, 0, 3.43, 0)                                           // ceiling panel over the aisle
  // sheet-metal floor of the cant-rail air ducts: closes the room above the cabinets (the intake grilles are above it)
  for (const s of [-1, 1]) b.box('p', C.cab, 1.07, 0.016, 2 * Z, s * 0.925, 3.456, 0)
  for (const s of [-1, 1]) {
    b.box('p', C.cabDark, 0.02, 1.98, 2 * Z, s * (WALL + 0.012), 2.48, 0)
    b.box('m', C.galv, 0.3, 0.008, 2 * Z - 0.1, s * 0.8, 3.412, 0)                            // cable trays over the cabinets
    for (const e of [-1, 1]) b.box('m', C.galv, 0.008, 0.04, 2 * Z - 0.1, s * (0.8 + e * 0.15), 3.43, 0)
    for (const z of [-1, 1]) b.box('p', C.cab, WALL - 0.33, 1.98, 0.02, s * (0.33 + (WALL - 0.33) / 2), 2.48, z * Z)   // bulkhead
  }
  for (const z of [-1, 1]) b.box('p', C.cab, 0.66, 0.08, 0.02, 0, 3.43, z * Z)
  b.build(null, null, g)
  return g
}
