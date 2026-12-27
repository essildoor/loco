// The cab room of cab 1 (loco frame): floor, wall and ceiling linings, door and window surrounds, the rear wall with
// its switch cabinet (battery main switch, Sifa isolating switch), bulkhead door, seats, blinds, lights, extinguisher.
import * as THREE from 'three'
import { M, mul, rbox, box, cylZ, latheZ, extrudePlan, extrudeSide, extrudeFront, frameFacing, merged, quad, loft } from './util.js'
import { decal } from './labels.js'
import { rotary, twoLine, label, screw, ctlGroup } from './controls.js'
import { DX, FLOOR } from './desk.js'

const D2R = Math.PI / 180
export const SEAT_Z = 7.70
// inner face of the windscreen: z at height y (the glass runs from (9.22, 2.20) up to (8.55, 3.42) on the centre line)
const WS_SLOPE = 0.67 / 1.22, WS_LEAN = Math.atan(WS_SLOPE)
const wsZ = (y, inset = 0.07) => 9.22 - (y - 2.20) * WS_SLOPE - inset

export function buildRoom(cx) {
  const b = cx.batch, CEIL = 3.50

  // ---- floor, ceiling, side linings -----------------------------------------------------------------------------
  // ASSUMPTION (from the exterior's body.js as it stood): the nose is a trapezoid in plan. The side wall runs forward
  // to z = 8.92 at the floor, 8.77 at y = 2.20, 8.05 at the ceiling; from there a corner facet (the A-pillar) runs in
  // to the windscreen edge (half width 0.99 at y = 2.20, 0.85 at the top). No cab side windows (as on the real
  // machine): the wall between the pillar and the door is one moulded lining.
  b.add('shell/floor', extrudePlan([[1.40, 6.88], [-1.40, 6.88], [-1.40, 8.88], [-1.18, 9.12], [1.18, 9.12], [1.40, 8.88]], FLOOR - 0.03, FLOOR))
  b.add('shell/lining', extrudePlan([[1.405, 6.88], [-1.405, 6.88], [-1.405, 8.04], [-0.86, 8.43], [0.86, 8.43], [1.405, 8.04]], CEIL, CEIL + 0.03))
  b.add('shell/seam', box(2.76, 0.003, 0.005), M(0, CEIL - 0.0005, 7.66))
  b.add('shell/seam', box(0.005, 0.003, 1.2), M(0.0, CEIL - 0.0005, 7.50))
  const K = 0.72 / 1.30, zS = y => 8.765 - (y - 2.20) * K                    // where the side wall meets the corner facet
  const side = [[6.88, 1.50], [6.98, 1.50], [6.98, 3.40], [7.62, 3.40], [7.62, 1.50], [8.92, 1.50], [8.90, 1.95], [8.77, 2.20], [zS(2.20) - 0.22, 2.20], [zS(3.50) - 0.22, 3.50], [6.88, 3.50]]
  for (const s of [-1, 1]) {
    b.add('shell/lining', extrudeSide(side.map(p => [...p]), s * 1.38, s * 1.405))
    // moulded A-pillar lining: sweeps round from the side wall on to the corner facet and in to the windscreen edge
    const rows = []
    for (let i = 0; i <= 8; i++) {
      const y = 2.20 + 1.30 * i / 8, t = i / 8, p0 = [1.38, zS(y) - 0.225], p1 = [1.385, zS(y) + 0.04], p2 = [0.99 - 0.14 * t, 9.115 - 0.71 * t], row = []
      for (let j = 0; j <= 12; j++) { const u = j / 12, v = 1 - u; row.push([s * (v * v * p0[0] + 2 * u * v * p1[0] + u * u * p2[0]), y, v * v * p0[1] + 2 * u * v * p1[1] + u * u * p2[1]]) }
      rows.push(row)
    }
    b.add('shell/lining', loft(rows, [-s, 0, -1]))
    // glazing bead along the windscreen edge, the joint between pillar and side lining, two fixing caps
    b.add('shell/rubber', quad([s * 0.995, 2.20, 9.108], [s * 0.965, 2.20, 9.108], [s * 0.825, 3.50, 8.398], [s * 0.855, 3.50, 8.398], [0, 0, -1]))
    for (const [y, z] of [[2.62, 8.18], [3.22, 7.86]]) b.add('shell/liningMid', (() => { const c = new THREE.CylinderGeometry(0.011, 0.012, 0.005, 14); c.rotateZ(Math.PI / 2); return c })(), M(s * 1.377, y, z))
    const X = s * 1.43
    // door surround: jambs, head, seal, threshold; hinge side is the rear edge (the door itself is the exterior's)
    b.add('shell/liningMid', box(0.10, 1.92, 0.022), M(X, 2.46, 6.969))
    b.add('shell/liningMid', box(0.10, 1.92, 0.022), M(X, 2.46, 7.631))
    b.add('shell/liningMid', box(0.10, 0.022, 0.684), M(X, 3.411, 7.30))
    b.add('shell/rubber', box(0.012, 1.90, 0.012), M(s * 1.386, 2.45, 6.984))
    b.add('shell/rubber', box(0.012, 1.90, 0.012), M(s * 1.386, 2.45, 7.616))
    b.add('shell/rubber', box(0.012, 0.012, 0.64), M(s * 1.386, 3.396, 7.30))
    b.add('shell/anod', box(0.14, 0.006, 0.64), M(s * 1.40, FLOOR + 0.002, 7.30))
    for (let i = 0; i < 7; i++) b.add('shell/darkSteel', box(0.13, 0.002, 0.012), M(s * 1.40, FLOOR + 0.006, 7.03 + i * 0.09))
    // grab rail beside the door
    b.add('aux/steel', new THREE.CylinderGeometry(0.0125, 0.0125, 0.62, 14), M(s * 1.335, 2.66, 7.685))
    for (const y of [2.39, 2.93]) b.add('aux/steel', (() => { const c = new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10); c.rotateZ(Math.PI / 2); return c })(), M(s * 1.36, y, 7.685))
    // dark skirting
    b.add('shell/seam', box(0.006, 0.09, 0.16), M(s * 1.377, FLOOR + 0.045, 7.70))
  }
  // driver's side wall (the right one) above the desk wing: a moulded side console with the 230 V socket; at the foot of the pillar a
  // service pod on the dash with the gooseneck reading lamp (as on the real desk's wall side)
  {
    b.add('shell/lining', rbox(0.06, 0.36, 0.76, 0.026, 3), M(-1.362, 2.45, 8.10))
    b.add('shell/seam', box(0.004, 0.004, 0.70), M(-1.331, 2.30, 8.10))
    const f = frameFacing(-1.3315, 2.47, 7.96, -Math.PI / 2, 0)        // on the right wall, facing into the cab
    b.add('aux/bezel', rbox(0.085, 0.085, 0.008, 0.006, 2), mul(f, M(0, 0, 0.004)))
    b.add('aux/signs', decal(cx.atlas.picture('socket', 80, 80, (g, w, h, k, FONT) => {
      g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1e20'; g.beginPath(); g.arc(w / 2, h * 0.44, 24 * k, 0, 6.2832); g.fill()
      g.fillStyle = '#000'; for (const sx of [-1, 1]) { g.beginPath(); g.arc(w / 2 + sx * 9.5 * k, h * 0.44, 2.6 * k, 0, 6.2832); g.fill() }
      g.fillStyle = '#e9e9e4'; g.font = `700 ${Math.round(7.5 * k)}px ${FONT}`; g.fillText('230 V ~', w / 2, 74 * k)
    }, 3), 0, 0, 0.0084), f)
    const pod = frameFacing(-1.225, 2.405, 8.475, -46 * D2R, 8 * D2R)
    b.add('aux/dashTop', rbox(0.25, 0.21, 0.15, 0.03, 3), mul(pod, M(0, 0, -0.075)))
    b.add('aux/deskPanel', rbox(0.19, 0.13, 0.004, 0.004, 1), mul(pod, M(0, -0.005, 0.001)))
    for (const [sx, sy] of [[-0.085, -0.06], [0.085, -0.06], [-0.085, 0.05], [0.085, 0.05]]) screw(cx, mul(pod, M(0, 0, 0.003)), sx, sy)
    b.add('aux/bezel', rbox(0.05, 0.05, 0.006, 0.004, 1), mul(pod, M(-0.05, -0.01, 0.005)))
    b.add('aux/knob', cylZ(0.008, 0.008, 0.012, 12), mul(pod, M(-0.05, -0.01, 0.008)))
    twoLine(cx, mul(pod, M(0, 0, 0.003)), 'LESELAMPE', 'Reading lamp', -0.05, -0.052, 2.8)
    const neck = []
    for (let i = 0; i <= 12; i++) { const t = i / 12; neck.push(new THREE.Vector3(0.05 + 0.03 * Math.sin(t * 3.1), 0.03 + 0.26 * t * (1 - 0.3 * t), 0.006 + 0.13 * t * t)) }
    b.add('aux/knob', merged([[cylZ(0.02, 0.016, 0.012, 18), M(0.05, 0.03, 0.003)], [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neck), 28, 0.0048, 8)], [new THREE.CylinderGeometry(0.019, 0.013, 0.05, 14), M(0.052, 0.222, 0.155, 1.0, 0, 0)]]), pod)
  }
  // second man's side wall: document pocket and cup holder
  b.add('aux/liningMid', rbox(0.03, 0.24, 0.34, 0.008, 2), M(1.362, 2.05, 7.96))
  b.add('aux/seam', box(0.02, 0.006, 0.32), M(1.358, 2.172, 7.96))
  b.add('aux/knob', merged([[new THREE.CylinderGeometry(0.046, 0.042, 0.075, 20, 1, true), M(1.32, 2.50, 7.86)], [box(0.06, 0.05, 0.03), M(1.36, 2.50, 7.86)]]))

  // ---- windscreen header, sun blinds ----------------------------------------------------------------------------
  {
    const f = frameFacing(0, 3.42, wsZ(3.42), 0, -WS_LEAN)
    b.add('shell/lining', rbox(1.74, 0.17, 0.05, 0.012, 1), mul(f, M(0, 0.01, 0.0)))
    for (const sx of [-1, 1]) {
      b.add('aux/liningMid', rbox(0.82, 0.055, 0.05, 0.014, 2), mul(f, M(sx * 0.425, -0.07, 0.045)))
      b.add('aux/blind', new THREE.PlaneGeometry(0.77, 0.15), mul(f, M(sx * 0.425, -0.165, 0.042)))
      b.add('aux/anod', rbox(0.79, 0.014, 0.014, 0.005, 1), mul(f, M(sx * 0.425, -0.243, 0.042)))
      b.add('aux/knob', rbox(0.05, 0.018, 0.018, 0.006, 1), mul(f, M(sx * 0.425, -0.253, 0.05)))
    }
  }

  // ---- ceiling: lights, air diffusers ---------------------------------------------------------------------------
  const lightGeo = []
  for (const sx of [-1, 1]) {
    b.add('aux/liningMid', rbox(0.56, 0.014, 0.18, 0.005, 1), M(sx * 0.66, CEIL - 0.006, 7.52))
    lightGeo.push([rbox(0.52, 0.008, 0.14, 0.003, 1), M(sx * 0.66, CEIL - 0.014, 7.52)])
  }
  const lightPanel = new THREE.Mesh(merged(lightGeo), cx.mats.lightPanel)
  lightPanel.name = `cabLightPanels${cx.cabNo}`; lightPanel.userData.system = 'aux'; lightPanel.userData.part = `cabLight${cx.cabNo}`
  cx.groups.aux.add(lightPanel)
  const ring = latheZ([[0.085, 0], [0.085, 0.008], [0.07, 0.012], [0.062, 0.006], [0.05, 0.012], [0.042, 0.006], [0.03, 0.012], [0.022, 0.006], [0.0001, 0.011]], 32)
  for (const z of [7.16, 8.12]) b.add('aux/liningMid', ring, M(0, CEIL, z, Math.PI / 2, 0, 0))
  b.add('aux/bezel', rbox(0.16, 0.006, 0.10, 0.002, 1), M(0, CEIL - 0.002, 7.64))                  // loudspeaker grille
  for (let i = 0; i < 9; i++) b.add('aux/liningMid', box(0.14, 0.003, 0.004), M(0, CEIL - 0.0055, 7.60 + i * 0.01))

  // ---- rear wall ------------------------------------------------------------------------------------------------
  b.add('shell/lining', extrudeFront([[-1.405, 1.50], [-0.33, 1.50], [-0.33, 3.40], [0.33, 3.40], [0.33, 1.50], [1.405, 1.50], [1.405, 3.50], [-1.405, 3.50]], 6.86, 6.90))
  for (const s of [-1, 1]) b.add('shell/liningMid', rbox(0.05, 1.93, 0.06, 0.008, 1), M(s * 0.356, 2.465, 6.895))
  b.add('shell/liningMid', rbox(0.762, 0.05, 0.06, 0.008, 1), M(0, 3.426, 6.895))
  b.add('shell/anod', box(0.66, 0.008, 0.07), M(0, FLOOR + 0.003, 6.89))
  // bulkhead door to the machine room: a control (id door:bulkhead:<cabNo>); the coordinator toggles userData.open,
  // (only the leaf group carries userData.control, so the toggle always lands on the object that is animated)
  // cab.js swings the leaf (hinge at x = +0.325; open = 1: against the aisle wall of the machine room)
  const door = new THREE.Group()
  door.position.set(0.325, 0, 6.87); door.rotation.y = 96 * D2R
  door.name = `bulkheadDoor${cx.cabNo}`
  door.userData.control = { id: `door:bulkhead:${cx.cabNo}`, kind: 'toggle', label: 'Machine room door' }
  door.userData.cab = cx.cabNo; door.userData.open = 1; door.userData.shell = true
  {
    const dpart = (list, mat) => { const m = new THREE.Mesh(merged(list), cx.mats[mat]); m.userData.shell = true; m.receiveShadow = true; door.add(m) }
    const steel = [], dark = [[new THREE.CylinderGeometry(0.009, 0.009, 0.11, 10), M(0, 1.80, 0)], [new THREE.CylinderGeometry(0.009, 0.009, 0.11, 10), M(0, 2.45, 0)], [new THREE.CylinderGeometry(0.009, 0.009, 0.11, 10), M(0, 3.10, 0)]], glass = []
    for (const sz of [-1, 1]) {
      dark.push([box(0.60, 0.22, 0.002), M(0.325, 1.66, sz * 0.019)])
      glass.push([cylZ(0.11, 0.11, 0.003, 32), M(0.325, 3.0, sz * 0.0165, sz < 0 ? Math.PI : 0, 0, 0)])
      steel.push([rbox(0.11, 0.02, 0.02, 0.008, 2), M(0.55, 2.52, sz * 0.045)], [cylZ(0.011, 0.011, 0.03, 12), M(0.595, 2.52, sz < 0 ? -0.048 : 0.018)])
    }
    dpart([[rbox(0.64, 1.88, 0.036, 0.006, 1), M(0.325, 2.45, 0)]], 'cabinet'); dpart(dark, 'darkSteel'); dpart(glass, 'bezel'); dpart(steel, 'steel')
  }
  cx.groups.shell.add(door); cx.controls.push(door)
  let doorA = 96 * D2R
  cx.anim.push((s, c, live, dt) => {
    const t = (180 - Math.max(0, Math.min(1, door.userData.open ?? 1)) * 84) * D2R
    if (Math.abs(t - doorA) < 1e-4) return
    doorA += Math.sign(t - doorA) * Math.min(Math.abs(t - doorA), dt * 2.2); door.rotation.y = doorA
  })
  const R = (x, y) => frameFacing(x, y, 6.90, Math.PI, 0)      // rear-wall frame: +X = loco +X, +Z into the cab
  // switch cabinet, driver's side
  {
    const f = R(-0.87, 2.825)
    b.add('shell/seam', box(0.868, 0.958, 0.004), mul(f, M(0, 0, 0.001)))
    b.add('aux/cabinet', rbox(0.86, 0.95, 0.016, 0.004, 1), mul(f, M(0, 0, 0.008)))
    const f2 = mul(f, M(0, 0, 0.016))
    for (const y of [-0.3, 0.3]) b.add('aux/darkSteel', (() => new THREE.CylinderGeometry(0.007, 0.007, 0.09, 10))(), mul(f2, M(-0.432, y, 0.002)))
    b.add('aux/steel', cylZ(0.011, 0.011, 0.006, 16), mul(f2, M(0.40, 0.0, 0))); b.add('aux/bezel', box(0.004, 0.012, 0.002), mul(f2, M(0.40, 0, 0.006)))
    label(cx, f2, [['SCHALTSCHRANK  110 V', 7], ['Switch cabinet  110 V DC', 5, '#c9c9c4', 500]], -0.12, 0.40, { plate: '#1b1c1e', pad: 3 })
    // battery main switch (cab 1 only) and the Sifa isolating switch
    b.add('aux/bezel', rbox(0.24, 0.62, 0.004, 0.003, 1), mul(f2, M(0.26, -0.04, 0.002)))
    const f3 = mul(f2, M(0, 0, 0.004))
    if (cx.cabNo === 1) {
      rotary(cx, f3, { x: 0.26, y: 0.12, kind: 'battery', key: 'dialBatt', control: { id: 'battery', kind: 'toggle', label: 'Battery main switch' },
        marks: [{ deg: -45, text: '0  AUS' }, { deg: 45, text: 'I  EIN' }], deg: c => (c.battery ? 45 : -45) })
      label(cx, f3, [['BATTERIE-', 6], ['HAUPTSCHALTER', 6], ['Battery main switch', 4.4, '#c9c9c4', 500]], 0.26, 0.262)
    } else {
      label(cx, f3, [['BATTERIE-', 6], ['HAUPTSCHALTER', 6], ['im Führerraum 1', 4.4, '#c9c9c4', 500], ['Battery switch: in cab 1', 4.4, '#c9c9c4', 500]], 0.26, 0.18)
    }
    rotary(cx, f3, { x: 0.26, y: -0.21, key: 'dialSifa', control: { id: 'sifaIsolate', kind: 'toggle', label: 'Sifa isolating switch' },
      marks: [{ deg: -45, text: 'EIN' }, { deg: 45, text: 'AUS', color: '#ff5a48' }], deg: c => (c.sifaIsolate ? 45 : -45) })
    label(cx, f3, [['SIFA-', 5.4], ['STÖRSCHALTER', 5.4], ['Sifa isolating switch', 4, '#c9c9c4', 500]], 0.26, -0.115)
    label(cx, f3, [['EIN = Sifa on', 3.2, '#c9c9c4', 500], ['AUS = isolated', 3.2, '#ff7a68', 500]], 0.26, -0.285)
    // miniature circuit breakers behind a window
    const mcb = cx.atlas.picture('mcbRow', 400, 250, (g, w, h, k, FONT) => {
      g.fillStyle = '#17181a'; g.fillRect(0, 0, w, h)
      const names = [['Führertisch', 'Desk'], ['Displays', ''], ['Zugsicherung', 'Protection'], ['Bremsrechner', 'Brake ctrl'], ['Licht', 'Lights'], ['Hilfskompr.', 'Aux compr.'], ['SA-Steuerung', 'Panto ctrl'], ['HS-Steuerung', 'MCB ctrl'], ['Klima', 'HVAC'], ['Funk', 'Radio']]
      for (let r = 0; r < 2; r++) for (let i = 0; i < 10; i++) {
        const x = (14 + i * 37.5) * k, y = (22 + r * 118) * k
        g.fillStyle = '#d7d7d0'; g.fillRect(x, y, 31 * k, 72 * k)
        g.fillStyle = '#9d9d96'; g.fillRect(x + 4 * k, y + 20 * k, 23 * k, 30 * k)
        g.fillStyle = '#1b1b1c'; g.fillRect(x + 10 * k, y + 22 * k, 11 * k, 15 * k)
        g.fillStyle = '#2a2a2a'; g.font = `600 ${Math.round(4.2 * k)}px ${FONT}`; g.textAlign = 'center'; g.fillText('C' + [6, 10, 16][(i + r) % 3], x + 15.5 * k, y + 62 * k)
        const n = names[(i + r * 3) % 10]
        g.fillStyle = '#e9e9e4'; g.font = `600 ${Math.round(4.4 * k)}px ${FONT}`; g.fillText(n[0], x + 15.5 * k, y + 84 * k)
        g.fillStyle = '#b9b9b4'; g.font = `500 ${Math.round(3.6 * k)}px ${FONT}`; g.fillText(n[1], x + 15.5 * k, y + 91 * k)
      }
    }, 2)
    b.add('aux/signs', decal(mcb, -0.14, 0.06, 0.0008, 0.78), f2)
    b.add('aux/darkSteel', rbox(0.45, 0.012, 0.012, 0.003, 1), mul(f2, M(-0.14, 0.165, 0.005))); b.add('aux/darkSteel', rbox(0.45, 0.012, 0.012, 0.003, 1), mul(f2, M(-0.14, -0.045, 0.005)))
    const warn = cx.atlas.picture('hvSign', 150, 60, (g, w, h, k, FONT) => {
      g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 1.2 * k; g.strokeRect(1.5 * k, 1.5 * k, w - 3 * k, h - 3 * k)
      g.fillStyle = '#111'; g.beginPath(); g.moveTo(8 * k, 50 * k); g.lineTo(30 * k, 10 * k); g.lineTo(52 * k, 50 * k); g.closePath(); g.fill()
      g.fillStyle = '#f2c200'; g.beginPath(); g.moveTo(12.5 * k, 47.5 * k); g.lineTo(30 * k, 15.5 * k); g.lineTo(47.5 * k, 47.5 * k); g.closePath(); g.fill()
      g.fillStyle = '#111'; g.beginPath(); g.moveTo(32 * k, 21 * k); g.lineTo(24.5 * k, 35 * k); g.lineTo(29.5 * k, 35 * k); g.lineTo(26.5 * k, 45.5 * k); g.lineTo(36 * k, 31 * k); g.lineTo(31 * k, 31 * k); g.lineTo(34.5 * k, 21 * k); g.closePath(); g.fill()
      g.textAlign = 'left'; g.font = `800 ${Math.round(8.5 * k)}px ${FONT}`; g.fillText('HOCHSPANNUNG', 58 * k, 22 * k)
      g.font = `700 ${Math.round(7 * k)}px ${FONT}`; g.fillText('Lebensgefahr', 58 * k, 34 * k)
      g.font = `600 ${Math.round(5.6 * k)}px ${FONT}`; g.fillText('High voltage  15 000 V', 58 * k, 46 * k)
    }, 3)
    b.add('aux/signs', decal(warn, 0, 0, 0.0008, 1.2), R(0.56, 3.0))
    // lower cabinet door
    const g = R(-0.87, 1.93)
    b.add('shell/seam', box(0.868, 0.728, 0.004), mul(g, M(0, 0, 0.001)))
    b.add('aux/cabinet', rbox(0.86, 0.72, 0.014, 0.004, 1), mul(g, M(0, 0, 0.007)))
    b.add('aux/steel', cylZ(0.011, 0.011, 0.006, 16), mul(g, M(-0.39, 0.28, 0.014)))
    for (let i = 0; i < 8; i++) b.add('aux/seam', box(0.30, 0.008, 0.002), mul(g, M(-0.2, -0.26 + i * 0.022, 0.0145)))
    twoLine(cx, mul(g, M(0, 0, 0.014)), 'GERÄTEFACH', 'Equipment locker', -0.2, 0.3, 3.2)
  }
  // fire extinguisher on the rear wall beside the bulkhead door
  {
    const f = M(-0.565, 1.60, 6.985)
    b.add('aux/red', (() => { const g = new THREE.LatheGeometry([[0.0001, 0], [0.066, 0], [0.068, 0.012], [0.068, 0.33], [0.055, 0.375], [0.022, 0.40], [0.022, 0.42]].map(p => new THREE.Vector2(p[0], p[1])), 28); return g })(), f)
    b.add('aux/knob', merged([[new THREE.CylinderGeometry(0.024, 0.024, 0.035, 14), M(0, 0.437, 0)], [rbox(0.016, 0.02, 0.10, 0.005, 1), M(0, 0.465, 0.03)], [rbox(0.014, 0.014, 0.085, 0.005, 1), M(0, 0.44, 0.035, -0.25, 0, 0)]]), f)
    b.add('aux/rubber', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.024, 0.44, 0), new THREE.Vector3(0.07, 0.43, 0.01), new THREE.Vector3(0.082, 0.34, 0.02), new THREE.Vector3(0.078, 0.2, 0.02)]), 20, 0.008, 8), f)
    b.add('aux/steel', (() => { const g = new THREE.CylinderGeometry(0.0695, 0.0695, 0.022, 28, 1, true); return g })(), mul(f, M(0, 0.27, 0)))
    b.add('aux/darkSteel', box(0.05, 0.36, 0.02), mul(f, M(0, 0.2, -0.074)))
    const lab = cx.atlas.picture('extLabel', 90, 110, (g, w, h, k, FONT) => {
      g.fillStyle = '#eeeeea'; g.fillRect(0, 0, w, h); g.fillStyle = '#b0140e'; g.fillRect(0, 0, w, 26 * k)
      g.fillStyle = '#fff'; g.font = `800 ${Math.round(10 * k)}px ${FONT}`; g.fillText('FEUERLÖSCHER', w / 2, 14 * k); g.font = `600 ${Math.round(6.5 * k)}px ${FONT}`; g.fillText('Fire extinguisher', w / 2, 22.5 * k)
      g.fillStyle = '#111'; g.font = `700 ${Math.round(8 * k)}px ${FONT}`; g.fillText('6 kg  ABC  Pulver', w / 2, 40 * k)
      g.font = `500 ${Math.round(5.5 * k)}px ${FONT}`
      ;['1  Sicherung ziehen', '2  Schlauch auf den Brandherd', '3  Hebel drücken', 'Pull the pin · aim · squeeze'].forEach((t, i) => g.fillText(t, w / 2, (54 + i * 9) * k))
      g.fillStyle = '#111'; g.fillRect(30 * k, 90 * k, 30 * k, 12 * k); g.fillStyle = '#fff'; g.font = `700 ${Math.round(6 * k)}px ${FONT}`; g.fillText('A B C', w / 2, 98.5 * k)
    }, 2.5)
    // wrap the label around the front of the cylinder
    const cyl = new THREE.CylinderGeometry(0.0688, 0.0688, 0.134, 20, 1, true, -0.8, 1.6), uv = cyl.attributes.uv, [u0, v0, u1, v1] = lab.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0))
    b.add('aux/signs', cyl, mul(f, M(0, 0.14, 0)))
  }
  // second man's folding seat (folded up), first-aid box, coat hooks, on the other side of the door
  {
    const f = R(0.57, 2.0)
    b.add('aux/darkSteel', merged([[box(0.03, 0.34, 0.012), M(-0.16, 0.12, 0.006)], [box(0.03, 0.34, 0.012), M(0.16, 0.12, 0.006)], [(() => { const c = new THREE.CylinderGeometry(0.009, 0.009, 0.36, 10); c.rotateZ(Math.PI / 2); return c })(), M(0, 0, 0.022)]]), f)
    b.add('aux/cloth', rbox(0.36, 0.38, 0.045, 0.018, 3), mul(f, M(0, 0.20, 0.04, 0.03, 0, 0)))
    b.add('aux/knob', rbox(0.365, 0.385, 0.012, 0.005, 1), mul(f, M(0, 0.20, 0.066, 0.03, 0, 0)))
    b.add('aux/cloth', rbox(0.36, 0.26, 0.03, 0.013, 3), mul(f, M(0, 0.56, 0.017)))
    b.add('aux/knob', rbox(0.10, 0.02, 0.014, 0.005, 1), mul(f, M(0, 0.375, 0.076)))
    twoLine(cx, R(0.57, 2.78), 'KLAPPSITZ', 'Folding seat', 0, 0, 2.8)
    const fa = R(1.08, 2.72)
    b.add('aux/green', rbox(0.25, 0.25, 0.06, 0.008, 2), mul(fa, M(0, 0, 0.03)))
    b.add('aux/signs', decal(cx.atlas.picture('firstAid', 60, 60, (g, w, h, k, FONT) => {
      g.fillStyle = '#fff'; g.fillRect(22 * k, 6 * k, 16 * k, 38 * k); g.fillRect(11 * k, 17 * k, 38 * k, 16 * k)
      g.font = `700 ${Math.round(5 * k)}px ${FONT}`; g.fillText('VERBANDKASTEN', w / 2, 52 * k); g.font = `500 ${Math.round(4 * k)}px ${FONT}`; g.fillText('First aid', w / 2, 58 * k)
    }, 3), 0, 0, 0.0608, 3.6), fa)
    for (const x of [1.16, 1.0, 0.84]) {
      b.add('aux/steel', merged([[cylZ(0.013, 0.013, 0.004, 14)], [cylZ(0.005, 0.005, 0.04, 10)], [new THREE.SphereGeometry(0.009, 10, 8), M(0, 0, 0.042)]]), R(x, 3.18))
    }
    b.add('aux/signs', decal(cx.atlas.picture('doorSign', 120, 36, (g, w, h, k, FONT) => {
      g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9e9e4'; g.font = `700 ${Math.round(9 * k)}px ${FONT}`; g.fillText('MASCHINENRAUM', w / 2, 15 * k)
      g.font = `500 ${Math.round(7 * k)}px ${FONT}`; g.fillText('Machine room', w / 2, 28 * k)
    }, 3), 0, 0, 0.0008, 1.5), R(0.56, 3.16))
  }

  // ---- driver's seat on its pedestal ----------------------------------------------------------------------------
  const seat = new THREE.Group()
  seat.position.set(DX, FLOOR, SEAT_Z)
  seat.name = `seat${cx.cabNo}`
  seat.userData.control = { id: `seat:${cx.cabNo}`, kind: 'toggle', label: "Driver's seat" }
  seat.userData.cab = cx.cabNo; seat.userData.system = 'aux'; seat.userData.part = `seat${cx.cabNo}`
  {
    const X = (x, y, z, rx = 0) => M(x, y, z, rx, 0, 0), part = (list, mat) => { const m = new THREE.Mesh(merged(list), cx.mats[mat]); m.userData.control = seat.userData.control; m.userData.cab = cx.cabNo; m.receiveShadow = true; seat.add(m); return m }
    const bellows = []; for (let i = 0; i <= 14; i++) bellows.push(new THREE.Vector2(i % 2 ? 0.082 : 0.068, 0.20 + i * 0.0115))
    part([
      [rbox(0.50, 0.105, 0.47, 0.04, 4), X(0, 0.452, 0.015, -0.05)],
      [rbox(0.47, 0.60, 0.105, 0.045, 4), X(0, 0.82, -0.255, -0.17)],
      [rbox(0.27, 0.17, 0.09, 0.04, 3), X(0, 1.215, -0.345, -0.1)],
      [rbox(0.07, 0.07, 0.44, 0.03, 3), X(-0.225, 0.475, 0.015, -0.05)], [rbox(0.07, 0.07, 0.44, 0.03, 3), X(0.225, 0.475, 0.015, -0.05)],
      [rbox(0.07, 0.56, 0.09, 0.03, 3), X(-0.215, 0.82, -0.235, -0.17)], [rbox(0.07, 0.56, 0.09, 0.03, 3), X(0.215, 0.82, -0.235, -0.17)],
    ], 'cloth')
    part([
      [rbox(0.46, 0.08, 0.43, 0.012, 1), X(0, 0.365, 0)],
      [rbox(0.45, 0.58, 0.02, 0.008, 1), X(0, 0.815, -0.312, -0.17)],
      [rbox(0.06, 0.045, 0.31, 0.02, 2), X(-0.285, 0.71, -0.05)], [rbox(0.06, 0.045, 0.31, 0.02, 2), X(0.285, 0.71, -0.05)],
      [rbox(0.03, 0.10, 0.06, 0.01, 1), X(-0.262, 0.67, -0.20)], [rbox(0.03, 0.10, 0.06, 0.01, 1), X(0.262, 0.67, -0.20)],
      [rbox(0.03, 0.018, 0.10, 0.006, 1), X(-0.245, 0.35, 0.17)], [rbox(0.10, 0.018, 0.03, 0.006, 1), X(0.08, 0.33, 0.215)],
      [new THREE.LatheGeometry(bellows, 20)],
    ], 'knob')
    part([
      [box(0.44, 0.014, 0.44), X(0, 0.007, 0)], [new THREE.CylinderGeometry(0.055, 0.07, 0.20, 20), X(0, 0.11, 0)],
      [new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8), X(-0.07, 1.10, -0.33, -0.12)], [new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8), X(0.07, 1.10, -0.33, -0.12)],
    ], 'darkSteel')
  }
  cx.groups.aux.add(seat); cx.controls.push(seat)
  void ctlGroup; void screw
  return { seat, lightPanel, door }
}
