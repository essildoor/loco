// The driver's desk of cab 1 (loco frame): the wrap-around console, instrument band with four displays, the levers,
// the push-button rows, gauges, indicator lamps, radio, footrest with the Sifa pedal.
import * as THREE from 'three'
import { M, mul, rbox, box, cylZ, extrudePlan, extrudeSide, frameFlat, frameFacing, merged } from './util.js'
import { decal } from './labels.js'
import { button, lever, rotary, mushroom, lampBlock, gauge, scalePlate, twoLine, label, plate, screw, ctlGroup, blink, gateY } from './controls.js'

const D2R = Math.PI / 180
export const DX = -0.45, DZ = 7.74      // the driver's reference point in plan (the seated eye): RIGHT of the centre line,
//                                          as on the real machine (wall at the right elbow, second man's console to the left)
export const DESK_Y = 2.30, FLOOR = 1.50
const R_PANEL = 0.86, PANEL_Y = 2.452, TILT = 20 * D2R
const FACETS = { lamps: 44, d1: 25.5, d2: 8.5, d3: -8.5, d4: -25.5, gauges: -44 }
const ARC = 54

/** Plan points of an annular sector around the driver, angles in degrees (+ = to the left, +X). */
function arcBand(r0, r1, a0, a1, n = 28) {
  const p = []
  for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * D2R; p.push([DX + Math.sin(a) * r1, DZ + Math.cos(a) * r1]) }
  for (let i = n; i >= 0; i--) { const a = (a0 + (a1 - a0) * i / n) * D2R; p.push([DX + Math.sin(a) * r0, DZ + Math.cos(a) * r0]) }
  return p
}
const facet = (deg, r = R_PANEL, y = PANEL_Y) => frameFacing(DX + Math.sin(deg * D2R) * r, y, DZ + Math.cos(deg * D2R) * r, deg * D2R, TILT)

export function buildDesk(cx, displayTextures) {
  const b = cx.batch, top = (x, z, yaw = 0) => frameFlat(x, DESK_Y, z, yaw * D2R)

  // ---- the console body -----------------------------------------------------------------------------------------
  const TOP = [[-1.38, 7.76], [-1.07, 7.8, 0.05], [-0.75, 8.12, 0.06], [-0.15, 8.12, 0.06], [0.17, 7.8, 0.05], [0.5, 7.76, 0.04], [0.5, 8.17, 0.03], [1.38, 8.17], [1.38, 8.7], [1.06, 9.04], [-1.06, 9.04], [-1.38, 8.7]]
  b.add('aux/deskDark', extrudePlan(TOP, 2.24, DESK_Y, { bevel: 0.014 }))
  const BODY = [[-1.38, 7.8], [-1.085, 7.835, 0.04], [-0.8, 8.12, 0.02], [-0.8, 8.74], [-0.1, 8.74], [-0.1, 8.12, 0.02], [0.185, 7.835, 0.04], [0.47, 7.8, 0.03], [0.47, 8.21, 0.02], [1.38, 8.21], [1.38, 8.7], [1.06, 9.04], [-1.06, 9.04], [-1.38, 8.7]]
  b.add('aux/pedestal', extrudePlan(BODY, FLOOR, 2.245))
  b.add('aux/seam', extrudePlan(BODY.map(p => [p[0], p[1] + 0.012, p[2]]), FLOOR, FLOOR + 0.09))          // recessed kick strip
  // instrument band: riser, back shell, hood, end cheeks
  b.add('aux/deskDark', extrudePlan(arcBand(0.80, 0.95, -ARC, ARC), DESK_Y - 0.005, 2.352, { bevel: 0.004 }))
  b.add('aux/dashTop', extrudePlan(arcBand(0.905, 0.95, -ARC, ARC), 2.34, 2.562))
  b.add('aux/dashTop', extrudePlan(arcBand(0.832, 0.957, -ARC - 0.6, ARC + 0.6, 36), 2.556, 2.582, { bevel: 0.009 }))
  // silver dash cover from the instrument band to the windscreen, with the demister slots
  {
    const pts = [[-1.38, 8.34]]
    for (let i = 0; i <= 22; i++) { const a = (-55 + 110 * i / 22) * D2R; pts.push([DX + Math.sin(a) * 0.953, DZ + Math.cos(a) * 0.953]) }
    pts.push([0.40, 8.53], [1.38, 8.53], [1.38, 8.70], [1.06, 9.04], [-1.06, 9.04], [-1.38, 8.70])
    b.add('aux/dashTop', extrudePlan(pts, DESK_Y - 0.002, DESK_Y + 0.007, { bevel: 0.003 }))
  }
  // black control plate of the centre section
  b.add('aux/deskPanel', extrudePlan([[DX + 0.278, 8.148, 0.012], [DX - 0.278, 8.148, 0.012], [DX - 0.278, 8.468, 0.006], [DX - 0.14, 8.512], [DX, 8.526], [DX + 0.14, 8.512], [DX + 0.278, 8.468, 0.006]], DESK_Y - 0.001, DESK_Y + 0.0021))
  for (const [x, z] of [[DX + 0.266, 8.16], [DX - 0.266, 8.16], [DX - 0.266, 8.455], [DX + 0.266, 8.455], [DX, 8.512]]) screw(cx, frameFlat(x, DESK_Y + 0.0021, z), 0, 0)
  for (const s of [-1, 1]) b.add('aux/deskDark', rbox(0.014, 0.262, 0.15, 0.004, 1), M(DX + Math.sin(s * ARC * D2R) * 0.875, 2.43, DZ + Math.cos(s * ARC * D2R) * 0.875, 0, s * ARC * D2R, 0))
  // facet backing plates
  const fw = { lamps: 0.30, gauges: 0.30 }
  for (const k in FACETS) b.add('aux/deskPanel', rbox(fw[k] ?? 0.258, 0.226, 0.014, 0.003, 1), mul(facet(FACETS[k]), M(0, 0, -0.007)))

  // ---- displays -------------------------------------------------------------------------------------------------
  const bezelPic = cx.atlas.picture('bezel', 250, 212, (g, w, h, k, FONT) => {
    g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, w, h)
    g.clearRect(19.6 * k, 12.6 * k, 210.8 * k, 158.8 * k)      // the screen itself is a separate live mesh
    g.font = `700 ${Math.round(3.4 * k)}px ${FONT}`; g.textAlign = 'center'
    for (let i = 0; i < 10; i++) {
      const x = (22 + i * 21.2) * k
      g.fillStyle = '#2a2c2f'; g.fillRect(x, 181 * k, 15.5 * k, 14 * k); g.strokeStyle = '#55585c'; g.lineWidth = 0.3 * k; g.strokeRect(x, 181 * k, 15.5 * k, 14 * k)
      g.fillStyle = '#d8d8d2'; g.fillText(String((i + 1) % 10), x + 7.75 * k, 190.6 * k)
    }
    for (const [sx, t] of [[5, 'C'], [239, 'E']]) for (let j = 0; j < 4; j++) {
      g.fillStyle = '#2a2c2f'; g.fillRect(sx * k, (20 + j * 38) * k, 8 * k, 14 * k)
      if (j === 0) { g.fillStyle = '#d8d8d2'; g.fillText(t, (sx + 4) * k, 30 * k) }
    }
  }, 3)
  const screens = []
  ;['d1', 'd2', 'd3', 'd4'].forEach((k, i) => {
    const f = facet(FACETS[k])
    b.add('aux/bezel', rbox(0.252, 0.214, 0.014, 0.006, 2), mul(f, M(0, 0, 0.007)))
    b.add('aux/labels', decal(bezelPic, 0, 0, 0.0143), f)
    const mat = new THREE.MeshBasicMaterial({ map: displayTextures[i], color: 0xffffff })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2112, 0.1584), mat)
    m.applyMatrix4(mul(f, M(0, 0.0138, 0.0142))); m.name = `display${i + 1}`
    m.userData.system = 'aux'; m.userData.part = `display${cx.cabNo}-${i + 1}`
    cx.groups.aux.add(m); screens.push(m)
  })

  // ---- indicator lamps (left facet) -----------------------------------------------------------------------------
  {
    const f = facet(FACETS.lamps), fault = s => !!(s.mcbTrip || (s.messages && s.messages[0] && s.messages[0].level === 'fault' && s.t - s.messages[0].t < 20))
    label(cx, f, [['LEUCHTMELDER', 3.4], ['Indicator lamps', 2.6, '#c9c9c4', 500]], 0, 0.092)
    const doorsBusy = s => !!s.doors && s.doors.closed === false          // released, open or still moving
    lampBlock(cx, f, 0, 0.012, 5, [
      { de: 'SIFA', en: 'Vigilance', color: 'white', lit: (s, c, live) => live && s.sifa && s.sifa.stage >= 1 ? (s.sifa.stage >= 2 ? blink(s.t, 2) : 1) : 0 },
      { de: 'HS AUS', en: 'MCB open', color: 'yellow', lit: (s, c, live) => live && !s.mcbClosed ? 1 : 0 },
      { de: 'ZS GESP.', en: 'No traction', color: 'yellow', lit: (s, c, live) => live && !s.tractionReady ? 1 : 0 },
      { de: 'STÖRUNG', en: 'Fault', color: 'red', lit: (s, c, live) => live && fault(s) ? 1 : 0 },
      { de: 'TÜREN', en: 'Doors', color: 'yellow', lit: (s, c, live) => live && doorsBusy(s) ? 1 : 0 },
      { de: 'SCHNELLBR.', en: 'Emergency', color: 'red', lit: (s, c, live) => live && s.emergency ? blink(s.t, 2) : 0 },
      { de: 'FSPBR', en: 'Parking brake', color: 'red', lit: (s, c, live) => live && s.parkingBrakeApplied ? 1 : 0 },
      { de: 'SCHLEUDERN', en: 'Wheel slip', color: 'yellow', lit: (s, c, live) => live && s.wheelSlip > 0.05 ? 1 : 0 },
      { de: 'SANDEN', en: 'Sanding', color: 'blue', lit: (s, c, live) => live && s.sanding ? 1 : 0 },
      { de: 'E-BREMSE', en: 'Electric brake', color: 'green', lit: (s, c, live) => live && (s.te ?? 0) < -1 ? 1 : 0 },
    ])
  }

  // ---- brake gauges (right facet) -------------------------------------------------------------------------------
  {
    const f = facet(FACETS.gauges)
    gauge(cx, f, { x: -0.066, y: 0.018, r: 0.053, key: 'gaugeDuplex', max: 12, step: 2, band: [8.5, 10, '#d33'], legend: [['HBL', '#ff5040'], ['HL', '#f6c62e']],
      needles: [{ color: 0xd8281c, value: s => s.mainRes }, { color: 0xe8b818, value: s => s.brakePipe }] })
    gauge(cx, f, { x: 0.066, y: 0.018, r: 0.053, key: 'gaugeC', max: 6, step: 1, band: [0, 3.8, '#9a9a94'], legend: [['C', '#f0f0ea']],
      needles: [{ color: 0xe6e6e0, value: s => s.brakeCyl }] })
    twoLine(cx, f, 'HBL / HL', 'Main res. (red) · brake pipe', -0.066, -0.07, 4.6)
    twoLine(cx, f, 'C', 'Brake cylinder', 0.066, -0.07, 4.6)
    for (const [sx, sy] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.1], [0.14, 0.1]]) screw(cx, f, sx, sy)
  }

  // ---- centre section: button row along the front edge ----------------------------------------------------------
  {
    const f = top(DX, 8.172), set = (id, value, lab) => ({ id, kind: 'set', value, label: lab })
    const f2 = mul(f, M(0, 0, 0.0021)), up = s => !!(s.panto && (s.panto[0].contact || s.panto[1].contact))
    // seen from the seat, left to right (panel x = -(loco x - DX))
    const row = [
      [-0.258, set('panto', 1, 'Pantograph up'), 'white', 'SA AUF', 'Panto up', (s, c, live) => live && c.panto ? (up(s) ? 1 : blink(s.t)) : 0],
      [-0.208, set('panto', 0, 'Pantograph down'), 'white', 'SA AB', 'Panto down', (s, c, live) => live && !c.panto && s.panto && (s.panto[0].h > 0.02 || s.panto[1].h > 0.02) ? blink(s.t) : 0],
      [-0.148, set('mcb', 1, 'Main circuit breaker on'), 'green', 'HS EIN', 'MCB on', (s, c, live) => live && s.mcbClosed ? 1 : 0],
      [-0.098, set('mcb', 0, 'Main circuit breaker off'), 'yellow', 'HS AUS', 'MCB off', (s, c, live) => live && !s.mcbClosed ? 0.45 : 0],
      [-0.030, { id: 'sander', kind: 'momentary', label: 'Sander' }, 'blue', 'SANDEN', 'Sander', (s, c, live) => live && s.sanding ? 1 : 0],
      [0.038, set('parkingBrake', 1, 'Parking brake apply'), 'red', 'FSP AN', 'Park. brake on', (s, c, live) => live && s.parkingBrakeApplied ? 1 : 0],
      [0.090, set('parkingBrake', 0, 'Parking brake release'), 'green', 'FSP LÖS', 'Park. brake off', (s, c, live) => live && !s.parkingBrakeApplied ? 0.6 : 0],
      [0.158, { id: 'cabLight', kind: 'toggle', label: 'Cab light' }, 'white', 'LICHT', 'Cab light', s => s.batteryOn && s.lights && s.lights.cab ? 1 : 0],
      [0.208, { id: 'deskLight', kind: 'toggle', label: 'Desk light' }, 'white', 'PULT', 'Desk light', s => s.batteryOn && s.lights && s.lights.desk ? 1 : 0],
      [0.258, { id: 'sifaPedal', kind: 'momentary', label: 'Sifa button (vigilance)' }, 'white', 'SIFA', 'Vigilance', (s, c, live) => live && s.sifa && s.sifa.stage >= 1 ? blink(s.t, 2) : 0],
    ]
    for (const [x, control, color, de, en, lit] of row) button(cx, f2, { x, y: 0, control, color, de, en, lit })
  }
  // timetable mat in front of the driver, signal light and wiper switches behind it on the right
  {
    const f = top(DX, 8.33)
    b.add('aux/rubber', rbox(0.30, 0.2, 0.0016, 0.0006, 1), mul(f, M(-0.045, 0.008, 0.0029)))            // timetable mat
    rotary(cx, mul(top(DX - 0.188, 8.39), M(0, 0, 0.0021)), { x: 0, y: 0, key: 'dialHead', control: { id: 'headlights', kind: 'multi', values: [0, 1, 2], label: 'Signal lights' },
      marks: [{ deg: -45, text: '0' }, { deg: 0, text: 'SIG' }, { deg: 45, text: 'FERN' }], deg: c => ((c.headlights ?? 0) - 1) * 45, de: 'SIGNALLICHT', en: 'Signal lights / full beam' })
    rotary(cx, mul(top(DX - 0.188, 8.265), M(0, 0, 0.0021)), { x: 0, y: 0, key: 'dialWiper', control: { id: 'wiper', kind: 'multi', values: [0, 1, 2], label: 'Windscreen wiper' },
      marks: [{ deg: -45, text: '0' }, { deg: 0, text: 'INT' }, { deg: 45, text: 'EIN' }], deg: c => ((c.wiper ?? 0) - 1) * 45, de: 'WISCHER', en: 'Wiper' })
  }

  // ---- left wing: power / electric brake lever, AFB lever, direction switch and key -----------------------------
  {
    const f = top(DX + 0.59, 8.10)                  // panel x = -(loco x - (DX + 0.59))
    plate(cx, f, -0.035, 0.005, 0.30, 0.26)
    const f2 = mul(f, M(0, 0, 0.0021)), A = 28 * D2R
    lever(cx, f2, { x: 0.04, y: 0, len: 0.105, knob: 'tbar', gateW: 0.052, gateL: 0.164, control: { id: 'throttle', kind: 'lever', min: -1, max: 1, step: 0.1, label: 'Power / electric brake lever' }, angle: c => (c.throttle ?? 0) * A })
    scalePlate(cx, f2, 'scaleThrottle', 0.04 + 0.047, 0, 36, 130, [
      { a: A, text: '100', sub: 'Z  power', bold: 1 }, { a: A * 0.75 }, { a: A * 0.5, text: '50' }, { a: A * 0.25 }, { a: 0, text: '0', bold: 1 },
      { a: -A * 0.25, color: '#f2a23a' }, { a: -A * 0.5, text: '50', color: '#f2a23a' }, { a: -A * 0.75, color: '#f2a23a' }, { a: -A, text: '100', sub: 'E  el. brake', color: '#f2a23a', bold: 1 }])
    twoLine(cx, f2, 'FAHREN / BREMSEN', 'Power / el. brake', 0.04, 0.112, 4.6)
    const B = 24 * D2R
    lever(cx, f2, { x: -0.085, y: -0.035, len: 0.085, knob: 'ball', gateW: 0.044, gateL: 0.146, control: { id: 'afbSpeed', kind: 'lever', min: 0, max: 160, step: 5, label: 'AFB speed setter' }, angle: c => ((c.afbSpeed ?? 0) / 160 * 2 - 1) * B })
    scalePlate(cx, f2, 'scaleAfb', -0.085 + 0.044, -0.035, 34, 110, [0, 20, 40, 60, 80, 100, 120, 140, 160].map(v => ({ a: (v / 160 * 2 - 1) * B, text: v % 40 === 0 ? (v ? String(v) : 'AUS') : '', bold: v % 40 === 0 })))
    twoLine(cx, f2, 'AFB  km/h', 'Speed setter', -0.082, 0.064, 4.6)
    // direction switch and the driver's key, on the inner end of the wing
    const fr = top(DX + 0.36, 8.275), R = 22 * D2R
    plate(cx, fr, 0, 0.012, 0.115, 0.215)
    const fr2 = mul(fr, M(0, 0, 0.0021))
    lever(cx, fr2, { x: -0.02, y: -0.035, len: 0.05, knob: 'small', pivot: 0.06, gateW: 0.034, gateL: 0.09, rate: 22, control: { id: 'reverser', kind: 'multi', values: [-1, 0, 1], label: 'Direction switch' }, angle: c => (c.reverser ?? 0) * R })
    scalePlate(cx, fr2, 'scaleRev', -0.02 + 0.036, -0.035, 26, 76, [{ a: R, text: 'V', sub: 'forward', bold: 1 }, { a: 0, text: '0', bold: 1 }, { a: -R, text: 'R', sub: 'reverse', bold: 1 }], 1, 0.06)
    twoLine(cx, fr2, 'RICHTUNG', 'Direction', 0.0, 0.021, 4)
    rotary(cx, fr2, { x: 0.0, y: 0.064, kind: 'key', key: 'dialKey', control: { id: 'deskKey', kind: 'toggle', label: "Driver's key (desk on / off)" },
      marks: [{ deg: -50, text: '0' }, { deg: 50, text: 'I' }], deg: c => ((c.deskKeyCab !== undefined ? c.deskKeyCab === cx.cabNo : c.deskKey) ? 50 : -50) })
    label(cx, fr2, [['FST  EIN', 3.6], ['Desk key', 2.6, '#c9c9c4', 500]], 0.0, 0.092)
  }

  // ---- right wing: driver's brake valve, direct brake, emergency stop, horn, radio handset ----------------------
  {
    const f = top(DX - 0.59, 8.10)                  // panel x = -(loco x - (DX - 0.59))
    plate(cx, f, 0.035, 0.005, 0.30, 0.26, 'air')
    const f2 = mul(f, M(0, 0, 0.0021))
    const tb = v => (v <= 1 ? 22 - v * 34 : -12 - (v - 1) / 0.25 * 14) * D2R
    lever(cx, f2, { x: -0.04, y: 0, tag: 'air', len: 0.11, knob: 'brake', collar: 'red', gateW: 0.056, gateL: 0.16, control: { id: 'trainBrake', kind: 'lever', min: 0, max: 1.25, step: 0.125, label: "Driver's brake valve" }, angle: c => tb(c.trainBrake ?? 0) })
    scalePlate(cx, f2, 'scaleTB', -0.04 - 0.052, 0, 42, 124, [
      { a: tb(0), text: 'FA', sub: 'release / run', bold: 1 }, { a: tb(0.125), text: '1A' }, { a: tb(0.25) }, { a: tb(0.375) }, { a: tb(0.5), text: '' }, { a: tb(0.625) }, { a: tb(0.75) }, { a: tb(0.875) },
      { a: tb(1), text: 'VB', sub: 'full service', bold: 1 }, { a: tb(1.25), text: 'SB', sub: 'emergency', color: '#ff4a38', bold: 1 }], -1)
    twoLine(cx, f2, 'FÜHRERBREMSVENTIL', "Driver's brake valve", -0.04, 0.114, 4.4)
    const lb = v => (20 - v * 40) * D2R
    lever(cx, f2, { x: 0.085, y: -0.03, tag: 'air', len: 0.08, knob: 'ball', gateW: 0.044, gateL: 0.128, control: { id: 'locoBrake', kind: 'lever', min: 0, max: 1, step: 0.1, label: 'Direct brake' }, angle: c => lb(c.locoBrake ?? 0) })
    scalePlate(cx, f2, 'scaleLB', 0.085 + 0.044, -0.03, 34, 96, [{ a: lb(0), text: 'LÖSEN', sub: 'release', bold: 1 }, { a: lb(0.25) }, { a: lb(0.5) }, { a: lb(0.75) }, { a: lb(1), text: 'BREMSEN', sub: 'apply', bold: 1 }])
    twoLine(cx, f2, 'ZUSATZBREMSE', 'Direct brake', 0.1, 0.06, 4.4)
    // door buttons of the train, between the centre section and the brake valve: release left, close, release right
    // (left / right as the driver sees them, looking forward). The release buttons stay lit while that side is released.
    {
      const fd = top(DX - 0.377, 8.193)
      plate(cx, fd, 0, 0, 0.176, 0.092, 'aux')
      const fd2 = mul(fd, M(0, 0, 0.0021)), set = (value, lab) => ({ id: 'doors', kind: 'set', value, label: lab })
      const moving = (s, k) => !!s.doors && s.doors[k] > 0.02 && s.doors[k] < 0.98
      button(cx, fd2, { x: -0.056, y: -0.02, color: 'yellow', control: set(-1, 'Doors: release left'), de: 'FREI LI', en: 'Release left', lit: (s, c, live) => live && c.doors === -1 ? (moving(s, 'left') ? blink(s.t, 2) : 1) : 0 })
      button(cx, fd2, { x: 0, y: -0.02, color: 'white', control: set(0, 'Doors: close'), de: 'ZU', en: 'Close', lit: (s, c, live) => live && !c.doors && !!s.doors && s.doors.closed === false ? blink(s.t, 2) : 0 })
      button(cx, fd2, { x: 0.056, y: -0.02, color: 'yellow', control: set(1, 'Doors: release right'), de: 'FREI RE', en: 'Release right', lit: (s, c, live) => live && c.doors === 1 ? (moving(s, 'right') ? blink(s.t, 2) : 1) : 0 })
      twoLine(cx, fd2, 'TÜREN', 'Train doors', 0, 0.033, 4.4)
    }
    // emergency stop, between the brake valve and the centre section
    mushroom(cx, top(DX - 0.375, 8.31), { x: 0, y: 0, control: { id: 'emergencyStop', kind: 'toggle', label: 'Emergency stop' } })
    // horn buttons at the outer front corner
    const fh = top(DX - 0.795, 7.905)
    plate(cx, fh, 0, 0.008, 0.14, 0.094)
    const fh2 = mul(fh, M(0, 0, 0.0021))
    button(cx, fh2, { x: -0.03, y: -0.006, big: true, color: 'black', control: { id: 'hornHigh', kind: 'momentary', label: 'Horn, high tone' }, de: 'HOCH', en: 'Horn high' })
    button(cx, fh2, { x: 0.032, y: -0.006, big: true, color: 'black', control: { id: 'hornLow', kind: 'momentary', label: 'Horn, low tone' }, de: 'TIEF', en: 'Horn low' })
  }

  // ---- train radio: operating panel on the side table, handset on the wing --------------------------------------
  {
    const f = frameFacing(0.66, DESK_Y + 0.062, 8.36, 52 * D2R, 52 * D2R)
    b.add('aux/bezel', rbox(0.19, 0.125, 0.05, 0.008, 2), mul(f, M(0, 0, -0.025)))
    b.add('aux/deskDark', rbox(0.17, 0.09, 0.06, 0.006, 1), mul(f, M(0, -0.03, -0.062)))
    b.add('aux/labels', decal(cx.atlas.picture('radio', 176, 112, (g, w, h, k, FONT) => {
      g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, w, h)
      g.fillStyle = '#0c1a14'; g.fillRect(8 * k, 8 * k, 92 * k, 52 * k); g.strokeStyle = '#333'; g.lineWidth = 0.4 * k; g.strokeRect(8 * k, 8 * k, 92 * k, 52 * k)
      g.fillStyle = '#6fd0a0'; g.textAlign = 'left'; g.font = `600 ${Math.round(5 * k)}px ${FONT}`; g.fillText('GSM-R', 12 * k, 19 * k)
      g.font = `500 ${Math.round(4 * k)}px ${FONT}`; g.fillText('Lz 91827', 12 * k, 30 * k); g.fillText('Fdl  ·  ready', 12 * k, 40 * k)
      g.textAlign = 'center'; g.font = `700 ${Math.round(4.4 * k)}px ${FONT}`
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']
      keys.forEach((t, i) => { const x = (110 + (i % 3) * 21) * k, y = (8 + Math.floor(i / 3) * 14) * k; g.fillStyle = '#2a2c2f'; g.fillRect(x, y, 17 * k, 11 * k); g.fillStyle = '#e0e0da'; g.fillText(t, x + 8.5 * k, y + 8 * k) })
      ;[['Fdl', '#2a2c2f'], ['ZF', '#2a2c2f'], ['Notruf', '#a01810'], ['Auflegen', '#2a2c2f']].forEach(([t, col], i) => { const x = (8 + i * 41) * k; g.fillStyle = col; g.fillRect(x, 70 * k, 37 * k, 14 * k); g.fillStyle = '#e0e0da'; g.font = `700 ${Math.round(3.6 * k)}px ${FONT}`; g.fillText(t, x + 18.5 * k, 79.5 * k) })
      g.fillStyle = '#c9c9c4'; g.font = `600 ${Math.round(3.4 * k)}px ${FONT}`; g.fillText('ZUGFUNK   Train radio', w / 2, 103 * k)
    }, 3), 0, 0, 0.0005), f)
    // handset on its cradle
    const fh = top(0.435, 8.06)
    b.add('aux/bezel', rbox(0.062, 0.215, 0.012, 0.005, 1), mul(fh, M(0, 0, 0.006)))
    b.add('aux/knob', merged([[rbox(0.046, 0.205, 0.022, 0.009, 3), M(0, 0, 0.026)], [rbox(0.052, 0.05, 0.03, 0.012, 3), M(0, 0.08, 0.022)], [rbox(0.052, 0.046, 0.03, 0.012, 3), M(0, -0.082, 0.022)]]), fh)
    const pts = []
    for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * Math.PI * 2 * 11; pts.push(new THREE.Vector3(Math.cos(a) * 0.006 - t * t * 0.03, 0.105 + t * 0.09, 0.012 + Math.sin(a) * 0.006 + 0.004 - t * 0.004)) }
    b.add('aux/rubber', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.0016, 5), fh)
    twoLine(cx, top(0.435, 8.275), 'FUNK', 'Radio', 0, 0, 3.6)
  }

  // ---- side table (second man's side): document tray, 110 V cabinet below ---------------------------------------
  b.add('aux/rubber', rbox(0.36, 0.003, 0.26, 0.001, 1), M(1.08, DESK_Y + 0.0008, 8.36))
  for (const x of [-0.64, 0.0, 0.64]) {        // demister slots along the windscreen base
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) b.add('aux/seam', rbox(0.007, 0.002, 0.05, 0.0008, 1), M(x - 0.2 + i * 0.036 + r * 0.012, DESK_Y + 0.0066, 8.80 + r * 0.075, 0, 0.5, 0))
  }
  {
    const f = frameFacing(0.925, 1.88, 8.21, 0, 0)     // pedestal front under the side table, faces the cab
    b.add('aux/seam', rbox(0.474, 0.564, 0.002, 0.001, 1), mul(f, M(0.17, 0.02, 0)))
    b.add('aux/deskPanel', rbox(0.468, 0.558, 0.012, 0.004, 1), mul(f, M(0.17, 0.02, 0.002)))
    b.add('aux/steel', rbox(0.014, 0.16, 0.012, 0.004, 2), mul(f, M(-0.03, 0.05, 0.016)))
    b.add('aux/seam', rbox(0.30, 0.20, 0.002, 0.001, 1), mul(f, M(-0.26, -0.12, 0)))
    for (let i = 0; i < 9; i++) b.add('aux/deskPanel', box(0.29, 0.012, 0.006), mul(f, M(-0.26, -0.20 + i * 0.02, 0.003, 0.5, 0, 0)))
    twoLine(cx, f, 'KÜHLFACH', 'Cool box', 0.17, 0.27, 2.8)
    twoLine(cx, f, 'HEIZUNG', 'Heater', -0.26, 0.0, 2.8)
  }
  // seams of the access covers on the driver's pedestals
  b.add('aux/seam', box(0.002, 0.52, 0.30), M(0.471, 1.92, 8.0))
  b.add('aux/deskPanel', rbox(0.006, 0.50, 0.28, 0.002, 1), M(0.472, 1.92, 8.0))

  // ---- knee space: footrest with the Sifa pedal -----------------------------------------------------------------
  {
    const f = frameFacing(DX, 1.69, 8.44, 0, 62 * D2R)
    b.add('aux/ribbed', rbox(0.69, 0.54, 0.03, 0.004, 1), mul(f, M(0, 0, -0.015)))
    b.add('aux/pedestal', extrudeSide([[8.20, 1.50], [8.74, 1.50], [8.74, 1.82], [8.68, 1.812], [8.20, 1.556]], DX - 0.345, DX + 0.345))
    const ctl = { id: 'sifaPedal', kind: 'momentary', label: 'Sifa pedal (vigilance)' }
    const g = ctlGroup(cx, 'aux', mul(f, M(0, -0.15, 0.001)), ctl, [0.36, 0.30, 0.07, 0, 0.13, 0.03])
    const ped = new THREE.Mesh(merged([[rbox(0.32, 0.25, 0.012, 0.004, 2), M(0, 0.125, 0.006)]]), cx.mats.ribbed)
    g.add(ped)
    b.add('aux/darkSteel', (() => { const c = new THREE.CylinderGeometry(0.007, 0.007, 0.34, 10); c.rotateZ(Math.PI / 2); return c })(), mul(f, M(0, -0.15, 0.004)))
    label(cx, mul(f, M(0, 0.2, 0.0005)), [['SIFA', 5], ['Vigilance pedal', 3.2, '#c9c9c4', 500]], 0, 0)
    let z = 0
    cx.anim.push((s, c, live, dt) => { z += ((c.sifaPedal ? 1 : 0) - z) * Math.min(1, dt * 25); ped.rotation.x = (1 - z) * 0.11 })
  }
  void gateY
  return { screens }
}
