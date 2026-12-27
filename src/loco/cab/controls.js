// Builders for the things a driver touches: illuminated push-buttons, levers in gates, rotary switches, the key,
// the emergency mushroom, indicator lamps, round pressure gauges. Everything is built in a "panel frame"
// (+X = the viewer's right, +Y = up the panel / away from the driver, +Z = out of the surface), see util.js.
import * as THREE from 'three'
import { M, mul, rbox, box, cylZ, latheZ, merged } from './util.js'
import { decal } from './labels.js'

const D2R = Math.PI / 180
const HIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const geoCache = new Map()
const cached = (k, f) => { let g = geoCache.get(k); if (!g) geoCache.set(k, g = f()); return g }

const LENS = {
  white: [0x77776f, 0xfff1cf], red: [0x3d0b09, 0xff1a0c], yellow: [0x4a3b0c, 0xffbe18], green: [0x0d3019, 0x38ff80],
  blue: [0x0e1c40, 0x3f84ff], black: [0x0e0e0f, 0x000000],
}
export const blink = (t, hz = 1.5) => (Math.floor(t * hz * 2) % 2 === 0 ? 1 : 0)

/** The Object3D that carries userData.control, with an invisible hit volume [w, l, h, x?, y?, z?] (panel frame). */
export function ctlGroup(cx, tag, frame, control, hit) {
  const g = new THREE.Group()
  g.applyMatrix4(frame)
  g.name = `ctl-${control.id}${control.value !== undefined ? '-' + control.value : ''}`
  g.userData.control = control; g.userData.cab = cx.cabNo
  g.userData.system = tag; g.userData.part = `${control.id}${cx.cabNo}`
  const h = new THREE.Mesh(HIT_BOX, cx.mats.hit)
  h.scale.set(hit[0], hit[1], hit[2]); h.position.set(hit[3] ?? 0, hit[4] ?? 0, hit[5] ?? hit[2] / 2)
  h.userData.control = control; h.userData.cab = cx.cabNo; h.userData.hit = true; h.name = g.name + '-hit'
  g.add(h)
  cx.groups[tag].add(g); cx.controls.push(g)
  return g
}
export function label(cx, frame, lines, x = 0, y = 0, opt) {
  cx.batch.add('aux/labels', decal(cx.atlas.text(lines, opt), x, y, opt?.lift ?? 0.0006, 1, opt?.rot ?? 0), frame)
}
/** Two-line engraving: the German-practice abbreviation, the English name under it. */
export const twoLine = (cx, frame, de, en, x, y, big = 3.6) => label(cx, frame, en ? [[de, big, '#f2f2ec', 700], [en, Math.max(2.5, big * 0.52), '#c9c9c4', 500]] : [[de, big, '#f2f2ec', 700]], x, y)
export function screw(cx, frame, x, y, tag = 'aux', r = 0.003) {
  cx.batch.add(`${tag}/darkSteel`, cached('screw' + r, () => merged([[cylZ(r, r * 0.9, 0.0012, 10)], [box(r * 1.5, r * 0.28, 0.0004), M(0, 0, 0.0013)]])), mul(frame, M(x, y, 0, 0, 0, (x * 977 + y * 613) % 3)))
}
export function plate(cx, frame, x, y, w, l, tag = 'aux', mat = 'deskPanel') {
  cx.batch.add(`${tag}/${mat}`, rbox(w, l, 0.003, 0.0012, 1), mul(frame, M(x, y, 0.0006)))
  const a = w / 2 - 0.008, b = l / 2 - 0.008
  for (const [sx, sy] of [[-a, -b], [a, -b], [-a, b], [a, b]]) screw(cx, mul(frame, M(0, 0, 0.0021)), x + sx, y + sy, tag)
}

// ---- illuminated push-button ------------------------------------------------------------------------------------
/** o: { control, x, y, color, de, en, lit(s, c, live) -> 0..1, big, labelBelow } */
export function button(cx, frame, o) {
  const r = o.big ? 0.0165 : 0.012, f = mul(frame, M(o.x, o.y, 0)), tag = o.tag ?? 'aux'
  cx.batch.add(`${tag}/steel`, cached('bz' + r, () => latheZ([[r + 0.0045, 0], [r + 0.0045, 0.002], [r + 0.0035, 0.0036], [r + 0.0008, 0.0036], [r + 0.0008, 0]], 28)), f)
  const [dark, glow] = LENS[o.color ?? 'white']
  const mat = new THREE.MeshStandardMaterial({ color: dark, emissive: glow, emissiveIntensity: 0, roughness: 0.32 })
  const cap = new THREE.Mesh(cached('cap' + r, () => latheZ([[r, 0], [r, 0.0058], [r * 0.93, 0.0072], [r * 0.6, 0.0079], [0.0001, 0.0081]], 24)), mat)
  const g = ctlGroup(cx, tag, f, o.control, [Math.max(0.036, r * 2 + 0.014), Math.max(0.036, r * 2 + 0.014), 0.03])
  g.add(cap)
  if (o.de) twoLine(cx, f, o.de, o.en, 0, (o.labelBelow ? -1 : 1) * (r + 0.0045 + (o.en ? 0.0105 : 0.007)), 5.6)
  const id = o.control.id, kind = o.control.kind, dim = o.color === 'black' ? 0 : 0.22
  let last, pressT = 0, z = 0
  cx.anim.push((s, c, live, dt, bl) => {
    const v = o.lit ? o.lit(s, c, live) : 0
    mat.emissiveIntensity = v * 2.4 + bl * dim
    let down = 0
    if (kind === 'momentary') down = c[id] ? 1 : 0
    else if (kind === 'set') {
      if (last === undefined) last = c[id]
      if (c[id] !== last) { last = c[id]; if (c[id] === o.control.value) pressT = 0.25 }
      if (pressT > 0) { pressT -= dt; down = 1 }
    } else down = c[id] ? 0.55 : 0
    z += (down - z) * Math.min(1, dt * 30)
    cap.position.z = -0.0035 * z
  })
  return g
}

// ---- lever in a gate --------------------------------------------------------------------------------------------
const PIVOT = 0.09, GATE_H = 0.014
/** Where the shaft crosses the gate top for a lever angle (rad): the scale plates are drawn to this. */
export const gateY = (a, pivot = PIVOT) => (pivot + GATE_H) * Math.tan(a)
function knobGeo(kind) {
  return cached('knob-' + kind, () => {
    const cap = (r, l) => { const g = new THREE.CapsuleGeometry(r, l, 6, 18); g.rotateZ(Math.PI / 2); return g }
    if (kind === 'tbar') return merged([[cap(0.0165, 0.046), M(0, 0, 0.012)], [cylZ(0.0085, 0.011, 0.012, 16), M(0, 0, -0.006)]])
    if (kind === 'brake') return merged([[cap(0.0195, 0.056), M(0, 0, 0.014)], [cylZ(0.0095, 0.013, 0.014, 16), M(0, 0, -0.008)]])
    if (kind === 'ball') return merged([[new THREE.SphereGeometry(0.0175, 20, 14), M(0, 0, 0.011)], [cylZ(0.008, 0.0095, 0.008, 14), M(0, 0, -0.006)]])
    return merged([[new THREE.SphereGeometry(0.012, 16, 12), M(0, 0, 0.007)], [cylZ(0.006, 0.007, 0.006, 12), M(0, 0, -0.004)]])   // 'small'
  })
}
/**
 * o: { control, x, y, tag, len (shaft above the surface), knob, gateW, gateL, angle(c) -> rad (+ = away from the driver),
 *      collar: 'red' | null, rate, pivot (depth of the pivot below the surface) }
 * Two hit volumes: a low one over the gate, and one that travels with the shaft and knob (so a lever standing in
 * front of another one hides only what it really hides).
 */
export function lever(cx, frame, o) {
  const f = mul(frame, M(o.x, o.y, 0)), tag = o.tag ?? 'aux', small = o.knob === 'small', P = o.pivot ?? PIVOT
  const gw = o.gateW ?? 0.05, gl = o.gateL ?? 0.15, sr = small ? 0.0042 : 0.0062
  cx.batch.add(`${tag}/bezel`, rbox(gw, gl, GATE_H, 0.005, 2), mul(f, M(0, 0, GATE_H / 2)))
  cx.batch.add(`${tag}/rubber`, rbox(sr * 2 + 0.006, gl - 0.026, 0.002, 0.0008, 1), mul(f, M(0, 0, GATE_H + 0.0003)))
  for (const sy of [-1, 1]) screw(cx, mul(f, M(0, 0, GATE_H)), 0, sy * (gl / 2 - 0.007), tag, 0.0024)
  const g = ctlGroup(cx, tag, f, o.control, [gw + 0.012, gl + 0.012, GATE_H + 0.008])
  const pivot = new THREE.Group(); pivot.position.z = -P; g.add(pivot)
  const shaft = new THREE.Mesh(cached(`shaft${sr}-${o.len}-${P}`, () => cylZ(sr, sr, P + o.len, 14)), cx.mats.anod)
  const knob = new THREE.Mesh(knobGeo(o.knob ?? 'tbar'), cx.mats.knob); knob.position.z = P + o.len
  pivot.add(shaft, knob)
  const kw = o.knob === 'brake' ? 0.105 : o.knob === 'tbar' || !o.knob ? 0.09 : small ? 0.04 : 0.05, kd = small ? 0.04 : 0.05
  const hit = new THREE.Mesh(HIT_BOX, cx.mats.hit)
  hit.scale.set(kw, kd, o.len + (small ? 0.02 : 0.035)); hit.position.set(0, 0, P + (o.len + 0.035) / 2 + 0.006)
  hit.userData.control = o.control; hit.userData.cab = cx.cabNo; hit.userData.hit = true; hit.name = g.name + '-hit2'
  pivot.add(hit)
  if (o.collar) { const col = new THREE.Mesh(cached('collar' + sr, () => cylZ(sr + 0.0035, sr + 0.0035, 0.012, 16)), cx.mats[o.collar]); col.position.z = P + o.len - 0.024; pivot.add(col) }
  let cur = null
  const rate = o.rate ?? 16
  cx.anim.push((s, c, live, dt) => {
    const t = o.angle(c)
    cur = cur === null ? t : cur + (t - cur) * Math.min(1, dt * rate)
    pivot.rotation.x = -cur
  })
  return g
}
/** A scale plate beside a gate. marks: [{ a (lever angle, rad), text, sub, color, bold }]; side +1 = plate right of the lever. */
export function scalePlate(cx, frame, key, x, y, wMm, lMm, marks, side = 1, pivot) {
  const pic = cx.atlas.picture(key, wMm, lMm, (g, w, h, k, FONT) => {
    for (const m of marks) {
      const py = h / 2 - gateY(m.a, pivot) * 1000 * k, x0 = side > 0 ? 0 : w, col = m.color ?? '#e9e9e4'
      g.strokeStyle = col; g.lineWidth = (m.bold ? 0.9 : 0.5) * k
      g.beginPath(); g.moveTo(x0, py); g.lineTo(x0 + side * (m.text ? 3.6 : 2.2) * k, py); g.stroke()
      if (!m.text) continue
      g.fillStyle = col; g.textAlign = side > 0 ? 'left' : 'right'
      g.font = `700 ${Math.round(4.3 / 0.72 * k)}px ${FONT}`; g.fillText(m.text, x0 + side * 4.8 * k, py + (m.sub ? 0.4 : 2.1) * k)
      if (m.sub) { g.font = `500 ${Math.round(2.7 / 0.72 * k)}px ${FONT}`; g.fillStyle = m.color ?? '#c9c9c4'; g.fillText(m.sub, x0 + side * 4.8 * k, py + 4.2 * k) }
    }
  })
  cx.batch.add('aux/labels', decal(pic, x, y), frame)
}

// ---- rotary switch ----------------------------------------------------------------------------------------------
/** A printed scale ring: marks [{ deg (clockwise from the top), text, color }], optional title lines under it. */
export function dialPic(cx, key, marks, rMm = 21, sizeMm = 72) {
  return cx.atlas.picture(key, sizeMm, sizeMm, (g, w, h, k, FONT) => {
    for (const m of marks) {
      const a = (m.deg - 90) * D2R, c = Math.cos(a), s = Math.sin(a), col = m.color ?? '#e9e9e4'
      g.strokeStyle = col; g.lineWidth = 0.7 * k
      g.beginPath(); g.moveTo(w / 2 + c * rMm * k, h / 2 + s * rMm * k); g.lineTo(w / 2 + c * (rMm + 3) * k, h / 2 + s * (rMm + 3) * k); g.stroke()
      g.fillStyle = col; g.font = `700 ${Math.round(4.2 / 0.72 * k)}px ${FONT}`; g.textAlign = 'center'
      g.fillText(m.text, w / 2 + c * (rMm + 10) * k, h / 2 + s * (rMm + 8.5) * k + 2.1 * k)
    }
  })
}
/**
 * o: { control, x, y, deg(c) -> degrees clockwise, marks, key, kind: 'knob' | 'battery' | 'key', de, en, tag, r }
 */
export function rotary(cx, frame, o) {
  const f = mul(frame, M(o.x, o.y, 0)), tag = o.tag ?? 'aux', kind = o.kind ?? 'knob'
  // the scale of a knob stands well clear of it, or the knob hides the far marks from a seated eye
  const rr = kind === 'battery' ? 34 : kind === 'key' ? 15 : 29, tr = kind === 'knob' ? 20 : rr
  if (o.marks) cx.batch.add('aux/labels', decal(dialPic(cx, o.key, o.marks, rr, rr * 2 + 46), 0, 0), f)
  if (o.de) twoLine(cx, f, o.de, o.en, 0, -(tr + 19) / 1000 - 0.004, 4.6)
  const g = ctlGroup(cx, tag, f, o.control, kind === 'battery' ? [0.11, 0.11, 0.06] : [0.05, 0.05, 0.045])
  const rot = new THREE.Group(); g.add(rot)
  if (kind === 'battery') {
    cx.batch.add(`${tag}/yellow`, cylZ(0.031, 0.031, 0.003, 32), f)
    rot.add(new THREE.Mesh(cached('batKnob', () => merged([[cylZ(0.024, 0.022, 0.016, 28)], [rbox(0.024, 0.088, 0.024, 0.008, 3), M(0, 0.012, 0.026)]])), cx.mats.red))
    const ix = new THREE.Mesh(cached('batIdx', () => box(0.003, 0.03, 0.0008)), cx.mats.white); ix.position.set(0, 0.036, 0.0382); rot.add(ix)
  } else if (kind === 'key') {
    cx.batch.add(`${tag}/steel`, cached('lock', () => latheZ([[0.013, 0], [0.013, 0.003], [0.0105, 0.0052], [0.0001, 0.0052]], 24)), f)
    rot.add(new THREE.Mesh(cached('keyBlade', () => merged([[box(0.0022, 0.009, 0.014), M(0, 0, 0.011)]])), cx.mats.steel))
    rot.add(new THREE.Mesh(cached('keyBow', () => merged([[rbox(0.005, 0.026, 0.022, 0.0024, 2), M(0, 0, 0.029)]])), cx.mats.knob))
  } else {
    cx.batch.add(`${tag}/bezel`, cached('rotBase', () => cylZ(0.0185, 0.0175, 0.003, 28)), f)
    rot.add(new THREE.Mesh(cached('rotKnob', () => merged([[cylZ(0.0155, 0.014, 0.011, 28), M(0, 0, 0.003)], [rbox(0.0085, 0.035, 0.013, 0.003, 2), M(0, 0, 0.0195)]])), cx.mats.knob))
    const ix = new THREE.Mesh(cached('rotIdx', () => box(0.0018, 0.013, 0.0006)), cx.mats.white); ix.position.set(0, 0.0095, 0.0262); rot.add(ix)
  }
  let cur = null
  cx.anim.push((s, c, live, dt) => {
    const t = -o.deg(c) * D2R
    cur = cur === null ? t : cur + (t - cur) * Math.min(1, dt * 18)
    rot.rotation.z = cur
  })
  return g
}

// ---- emergency stop mushroom ------------------------------------------------------------------------------------
export function mushroom(cx, frame, o) {
  const f = mul(frame, M(o.x, o.y, 0))
  cx.batch.add('aux/yellow', cylZ(0.036, 0.036, 0.003, 36), f)
  cx.batch.add('aux/bezel', cylZ(0.019, 0.017, 0.016, 24), mul(f, M(0, 0, 0.003)))
  const head = new THREE.Mesh(cached('mush', () => latheZ([[0.011, 0], [0.011, 0.008], [0.0215, 0.009], [0.0215, 0.014], [0.019, 0.02], [0.012, 0.0245], [0.0001, 0.026]], 32)), cx.mats.red)
  const g = ctlGroup(cx, 'aux', f, o.control, [0.07, 0.07, 0.06])
  g.add(head)
  cx.batch.add('aux/labels', decal(cx.atlas.picture('nothalt', 72, 72, (c, w, h, k, FONT) => {
    c.fillStyle = '#111'; c.font = `800 ${Math.round(3.6 / 0.72 * k)}px ${FONT}`
    const ring = (text, a0) => { for (let i = 0; i < text.length; i++) { const a = a0 + (i - (text.length - 1) / 2) * 0.165; c.save(); c.translate(w / 2 + Math.sin(a) * 29.5 * k, h / 2 - Math.cos(a) * 29.5 * k); c.rotate(a); c.fillText(text[i], 0, 1.4 * k); c.restore() } }
    ring('NOT-HALT', 0); c.save(); c.translate(w / 2, h / 2); c.rotate(Math.PI); c.translate(-w / 2, -h / 2); ring('EMERGENCY', 0); c.restore()
  }), 0, 0, 0.0034), f)
  let z = 0
  cx.anim.push((s, c, live, dt) => { z += ((c[o.control.id] ? 1 : 0) - z) * Math.min(1, dt * 25); head.position.z = 0.019 - 0.007 * z })
  return g
}

// ---- indicator lamp block (Leuchtmelder) ------------------------------------------------------------------------
/** lamps: [{ de, en, color, lit(s, c, live) }], laid out `cols` per row around (x, y). */
export function lampBlock(cx, frame, x, y, cols, lamps) {
  const px = 0.043, py = 0.05, rows = Math.ceil(lamps.length / cols)
  cx.batch.add('aux/bezel', rbox(cols * px + 0.012, rows * py + 0.01, 0.006, 0.003, 2), mul(frame, M(x, y, 0.003)))
  const geo = cached('lens', () => rbox(0.03, 0.022, 0.004, 0.0015, 1))
  lamps.forEach((l, i) => {
    const lx = x + (i % cols - (cols - 1) / 2) * px, ly = y + ((rows - 1) / 2 - Math.floor(i / cols)) * py + 0.009
    const [dark, glow] = LENS[l.color]
    const mat = new THREE.MeshStandardMaterial({ color: dark, emissive: glow, emissiveIntensity: 0, roughness: 0.3 })
    const m = new THREE.Mesh(geo, mat); m.applyMatrix4(mul(frame, M(lx, ly, 0.0065))); m.name = 'lamp-' + l.en
    m.userData.system = 'aux'; m.userData.part = `desk${cx.cabNo}`
    cx.groups.aux.add(m)
    label(cx, mul(frame, M(0, 0, 0.006)), [[l.de, 3.3, '#f2f2ec', 700], [l.en, 2.3, '#c9c9c4', 500]], lx, ly - 0.0212, { pad: 0.6 })
    cx.anim.push((s, c, live) => { mat.emissiveIntensity = l.lit(s, c, live) * 2.6 })
  })
}

// ---- round pressure gauge ---------------------------------------------------------------------------------------
const needleMats = {}
/** o: { x, y, r, key, max, step, title, legend: [[text, colour]], needles: [{ color, value(s) }] } */
export function gauge(cx, frame, o) {
  const f = mul(frame, M(o.x, o.y, 0)), r = o.r, rm = r * 1000
  const face = cx.atlas.picture(o.key, rm * 2, rm * 2, (g, w, h, k, FONT) => {
    const A = v => (135 + v / o.max * 270) * D2R, R = w / 2
    g.fillStyle = '#0b0c0d'; g.beginPath(); g.arc(R, R, R, 0, 6.2832); g.fill()
    for (let v = 0; v <= o.max + 1e-6; v += o.step / 5) {
      const whole = Math.abs(v / o.step - Math.round(v / o.step)) < 1e-6, a = A(v), r0 = R * (whole ? 0.8 : 0.88)
      g.strokeStyle = '#f0f0ea'; g.lineWidth = (whole ? 0.8 : 0.4) * k
      g.beginPath(); g.moveTo(R + Math.cos(a) * r0, R + Math.sin(a) * r0); g.lineTo(R + Math.cos(a) * R * 0.95, R + Math.sin(a) * R * 0.95); g.stroke()
      if (whole) { g.fillStyle = '#f0f0ea'; g.font = `700 ${Math.round(R * 0.17)}px ${FONT}`; g.textAlign = 'center'; g.fillText(String(Math.round(v)), R + Math.cos(a) * R * 0.64, R + Math.sin(a) * R * 0.64 + R * 0.06) }
    }
    if (o.band) { g.strokeStyle = o.band[2]; g.lineWidth = 1.1 * k; g.beginPath(); g.arc(R, R, R * 0.975, A(o.band[0]), A(o.band[1])); g.stroke() }
    g.fillStyle = '#f0f0ea'; g.font = `600 ${Math.round(R * 0.15)}px ${FONT}`; g.fillText('bar', R, R * 0.66)
    o.legend.forEach((l, i) => { g.fillStyle = l[1]; g.font = `700 ${Math.round(R * 0.15)}px ${FONT}`; g.fillText(l[0], R, R * (1.42 + i * 0.19)) })
  })
  cx.batch.add('air/bezel', cached('gbez' + r, () => latheZ([[r + 0.008, 0], [r + 0.008, 0.012], [r + 0.005, 0.0155], [r + 0.0005, 0.0155], [r + 0.0005, 0.002], [0.0001, 0.002]], 40)), f)
  cx.batch.add('aux/labels', decal(face, 0, 0, 0.0026), f)
  cx.batch.add('air/knob', cylZ(0.006, 0.005, 0.009, 14), mul(f, M(0, 0, 0.002)))
  cx.batch.add('aux/glass', new THREE.CircleGeometry(r + 0.0005, 40), mul(f, M(0, 0, 0.0135)))
  o.needles.forEach((n, i) => {
    const mat = needleMats[n.color] ??= new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.5, emissive: n.color, emissiveIntensity: 0.12 })
    const m = new THREE.Mesh(cached('needle' + r, () => { const g = new THREE.BufferGeometry().copy(merged([[box(0.0026, r * 0.98, 0.0007), M(0, r * 0.3, 0)], [cylZ(0.0048, 0.0048, 0.0007, 12), M(0, 0, -0.00035)]])); return g }), mat)
    m.applyMatrix4(mul(f, M(0, 0, 0.0052 + i * 0.0022))); m.name = `needle-${o.key}-${i}`
    m.userData.system = 'air'; m.userData.part = `gauge${cx.cabNo}`
    cx.groups.air.add(m)
    const base = m.rotation.clone(), q0 = m.quaternion.clone(), q = new THREE.Quaternion(), ax = new THREE.Vector3(0, 0, 1)
    let cur = 0
    cx.anim.push((s, c, live, dt) => {
      const v = Math.max(0, Math.min(o.max, n.value(s) ?? 0))
      cur += (v - cur) * Math.min(1, dt * 10)
      q.setFromAxisAngle(ax, (135 - cur / o.max * 270) * D2R)
      m.quaternion.copy(q0).multiply(q)
    })
    void base
  })
}
