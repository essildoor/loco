// Underframe, buffer beams, buffers, draw gear, air hoses, snowploughs, steps, handrails, lamps, wipers, mirrors,
// horns. Built for the cab 1 end (+z) and repeated for cab 2 turned by 180 degrees (the loco is rotationally symmetric).
import * as THREE from 'three'
import { Geo, mat4, tag, shell, lerp } from './geo.js'
import { C, makeLens, makeGlow } from './materials.js'
import { B, frontAt, rowParams } from './body.js'

const W = B.W
const BEAM_Z = 9.12          // front face of the buffer beam (just behind the fairing line)
const BUF_X = 0.875, BUF_Y = 1.06, BUF_FACE = 9.49
const TOP = { y: 3.615, z: 8.50 }                       // third lamp, in the dark panel above the windscreen
const CL = { y: 1.86, w: 0.34, h: 0.62, head: 0.135, tail: -0.155 }   // lamp cluster on the corner facet (stacked lamps)

/** centre of the flat part of the corner facet at height y (cab 1, left side) */
function facetAt(y) {
  const rp = rowParams(y, 0), zfb = rp.zf - rp.bow, zc = zfb - rp.a
  let dx = rp.b - rp.w, dz = zfb - zc; const L = Math.hypot(dx, dz); dx /= L; dz /= L
  return { x: (rp.w + dx * 0.10 + rp.b - dx * 0.08) / 2, z: (zc + dz * 0.10 + zfb - dz * 0.08) / 2, dx, dz }
}
/** frame of a lamp cluster: local X along the facet, Y up the facet, Z out of it. s: side */
function clusterFrame(s) {
  const a = facetAt(CL.y - 0.26), b = facetAt(CL.y + 0.26), m = facetAt(CL.y)
  const v = new THREE.Vector3(b.x - a.x, 0.52, b.z - a.z).normalize()
  const n = new THREE.Vector3(m.dz, 0, -m.dx); n.addScaledVector(v, -n.dot(v)).normalize()
  const u = new THREE.Vector3().crossVectors(v, n).normalize()
  const M = new THREE.Matrix4().makeBasis(u, v, n).setPosition(m.x, CL.y, m.z)
  return s < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1).multiply(M) : M
}
const clusterPoint = (s, y, out) => new THREE.Vector3(0, y, out).applyMatrix4(clusterFrame(s))

function slab(g, p, tv, col, rough, metal) {
  // p: four corners of the front face (ccw seen from the front), tv: thickness vector pointing to the back
  const q = p.map(a => [a[0] + tv[0], a[1] + tv[1], a[2] + tv[2]]), n = [-tv[0], -tv[1], -tv[2]]
  g.quadTo(p[0], p[1], p[2], p[3], n, col, rough, metal); g.quadTo(q[0], q[1], q[2], q[3], tv, col, rough, metal)
  for (let k = 0; k < 4; k++) {
    const a = p[k], b = p[(k + 1) % 4], c = p[(k + 2) % 4]
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
    g.quadTo(a, b, q[(k + 1) % 4], q[k], [mid[0] - c[0], mid[1] - c[1], mid[2] - c[2]], col, rough, metal)
  }
}

function underframe(g, pan) {
  const dn = [0, -1, 0], col = C.sill, r = 0.75
  // floor pan: low between the bogies and under the cabs, raised over the bogies
  pan.quadTo([-1.47, 1.05, -2.95], [1.47, 1.05, -2.95], [1.47, 1.05, 2.95], [-1.47, 1.05, 2.95], dn, col, r, 0)
  for (const e of [1, -1]) {
    pan.quadTo([-1.47, 1.30, e * 2.95], [1.47, 1.30, e * 2.95], [1.47, 1.30, e * 7.02], [-1.47, 1.30, e * 7.02], dn, col, r, 0)
    pan.quadTo([-1.47, 1.05, e * 7.02], [1.47, 1.05, e * 7.02], [1.47, 1.05, e * 8.62], [-1.47, 1.05, e * 8.62], dn, col, r, 0)
    pan.quadTo([-1.47, 1.05, e * 2.95], [1.47, 1.05, e * 2.95], [1.47, 1.30, e * 2.95], [-1.47, 1.30, e * 2.95], [0, 0, e], col, r, 0)
    pan.quadTo([-1.47, 1.05, e * 7.02], [1.47, 1.05, e * 7.02], [1.47, 1.30, e * 7.02], [-1.47, 1.30, e * 7.02], [0, 0, -e], col, r, 0)
    // bolsters carrying the secondary springs, yaw damper brackets, traction rod bracket
    for (const s of [1, -1]) {
      g.box(0.40, 0.25, 1.15, s * 1.04, 1.175, e * 4.95, col, r, 0, { r: 0.01 })
      g.box(0.10, 0.30, 0.16, s * 1.30, 0.96, e * 3.42, col, r, 0, { r: 0.008 })
    }
    g.box(0.30, 0.86, 0.13, 0, 0.635, e * 3.005, col, r, 0, { r: 0.012 })
  }
  // side sill bottom flange, full length
  for (const s of [1, -1]) g.box(0.11, 0.055, 17.3, s * 1.452, 1.076, 0, col, r, 0, { r: 0.008 })
}

function endFittings(g, steel, e) {
  // everything below is in cab-1 coordinates; the caller has pushed the end rotation
  const col = C.sill
  // buffer beam: its face sits just behind the fairing line; cover over the draw gear pocket
  g.box(2.74, 0.56, 0.50, 0, 1.11, BEAM_Z - 0.25, col, 0.7, 0, { r: 0.012 })
  g.quadTo([-1.16, 1.385, BEAM_Z], [1.16, 1.385, BEAM_Z], [1.16, 1.385, 9.29], [-1.16, 1.385, 9.29], [0, -1, 0], col, 0.8, 0)
  for (const s of [1, -1]) g.quadTo([s * 1.145, 1.08, BEAM_Z], [s * 1.145, 1.39, BEAM_Z], [s * 1.145, 1.39, 9.22], [s * 1.145, 1.08, 9.20], [-s, 0, 0], col, 0.8, 0)
  g.box(0.36, 0.30, 0.06, 0, 1.05, BEAM_Z + 0.02, col, 0.7, 0, { r: 0.01 })
  g.box(2.30, 0.20, 0.30, 0, 0.93, BEAM_Z - 0.16, col, 0.7, 0, { r: 0.01 })
  const plan = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)).setPosition(0, 1.10, 0)
  for (const s of [1, -1]) g.with(mat4(0, 0, 0, 0, 0, 0, s, 1, 1), q => {
    // corner block of the beam fairing with the two shunter's step pockets, one above the other
    q.extrude([[1.00, 8.25], [1.33, 8.25], [1.33, 8.72], [1.20, 9.12], [1.00, 9.12]], 0.48, col, 0.7, 0, plan, { bevel: 0.006 })
    q.extrude([[1.33, 8.64], [1.465, 8.64], [1.465, 8.70], [1.225, 9.12], [1.20, 9.12], [1.33, 8.72]], 0.48, col, 0.7, 0, plan, { bevel: 0.006 })
    q.box(0.135, 0.48, 0.06, 1.3975, 0.86, 8.28, col, 0.7, 0, { r: 0.006 })
    for (const [y, h] of [[0.64, 0.04], [0.86, 0.12], [1.08, 0.04]]) q.box(0.135, h, 0.34, 1.3975, y, 8.475, col, 0.7, 0, { r: 0.006 })
    for (const y of [0.668, 0.928]) q.box(0.13, 0.012, 0.33, 1.395, y, 8.475, 0x8a8d90, 0.55, 0.8, { r: 0.002 })
    // long handrail on the cab side just behind the lamp cluster
    steel.tube([[W, 1.54, 8.60], [W + 0.05, 1.585, 8.60], [W + 0.05, 2.20, 8.585], [W, 2.245, 8.58]], 0.014, C.stainless, 0.3, 1, { radial: 8, seg: 20 })
    // short handrail under the windscreen
    const hy = 2.13, hz = frontAt(0.6, hy) + 0.05
    steel.tube([[0.36, hy, hz - 0.05], [0.40, hy, hz], [0.84, hy, hz - 0.012], [0.88, hy, hz - 0.062]], 0.013, C.stainless, 0.3, 1, { radial: 8, seg: 16 })
  })
}

function buffer(s) {
  const g = new Geo(), x = s * BUF_X, y = BUF_Y
  g.box(0.34, 0.34, 0.03, x, y, BEAM_Z + 0.015, C.sill, 0.7, 0.2, { r: 0.006 })
  for (const dx of [-0.13, 0.13]) for (const dy of [-0.13, 0.13]) g.cyl(0.016, 0.02, 'z', x + dx, y + dy, BEAM_Z + 0.04, C.steelDark, 0.5, 0.9, 6)
  const Ls = (BUF_FACE - BEAM_Z) * 0.5, zp = BEAM_Z + 0.03 + Ls
  g.lathe([[0.135, 0], [0.135, 0.04], [0.118, 0.055], [0.118, Ls], [0.124, Ls], [0.124, Ls + 0.025], [0.10, Ls + 0.025]], 28, C.sill, 0.6, 0.3, mat4(x, y, BEAM_Z + 0.03, Math.PI / 2, 0, 0))
  g.lathe([[0.098, 0], [0.098, BUF_FACE - 0.07 - zp], [0.13, BUF_FACE - 0.05 - zp]], 28, 0x3b3d3f, 0.32, 1, mat4(x, y, zp, Math.PI / 2, 0, 0))
  // head plate: rectangular with rounded corners (superellipse), convex face, greasy steel
  const A = 0.262, Bh = 0.172, NA = 44, NR = 5, bulge = 0.013, th = 0.034, col = 0x33353a
  const pt = (r, k, back) => {
    const t = k / NA * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
    const sx = Math.sign(c) * Math.abs(c) ** 0.36, sy = Math.sign(sn) * Math.abs(sn) ** 0.36
    return [x + A * r * sx, y + Bh * r * sy, back ? BUF_FACE - bulge - th : BUF_FACE - bulge * r * r]
  }
  const nf = p => { const v = [(p[0] - x) * 2 * bulge / (A * A), (p[1] - y) * 2 * bulge / (Bh * Bh), 1], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }
  for (let k = 0; k < NA; k++) {
    for (let i = 0; i < NR; i++) {
      const p0 = pt(i / NR, k), p1 = pt((i + 1) / NR, k), p2 = pt((i + 1) / NR, k + 1), p3 = pt(i / NR, k + 1)
      g.quadN(p0, p1, p2, p3, nf(p0), nf(p1), nf(p2), nf(p3), col, 0.34, 0.95)
    }
    const e0 = pt(1, k), e1 = pt(1, k + 1), b0 = pt(1, k, true), b1 = pt(1, k + 1, true), c0 = [x, y, b0[2]]
    const rn = p => { const v = [(p[0] - x) / (A * A), (p[1] - y) / (Bh * Bh), 0], l = Math.hypot(...v); return [v[0] / l, v[1] / l, 0] }
    g.quadN(e0, b0, b1, e1, rn(e0), rn(e0), rn(e1), rn(e1), col, 0.5, 0.9)
    g.quadN(b0, c0, c0, b1, [0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1], col, 0.6, 0.8)
  }
  return g
}

function coupler() {
  const g = new Geo(), B0 = 8.87
  g.push(mat4(0, 0, BEAM_Z - B0 - 0.03))
  const lm = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(0.03, 0, 0)
  const z0 = B0 - 0.02
  const hook = [[z0, 0.985], [9.03, 0.985], [9.10, 0.968], [9.155, 0.99], [9.185, 1.045], [9.175, 1.11], [9.14, 1.155], [9.115, 1.135], [9.125, 1.09], [9.11, 1.062], [9.075, 1.058], [9.045, 1.085], [9.02, 1.118], [z0, 1.118]]
  g.extrude(hook, 0.06, 0x2b2c2e, 0.5, 0.9, lm, { bevel: 0.008 })
  g.box(0.24, 0.26, 0.035, 0, 1.05, B0 + 0.047, C.sill, 0.7, 0.3, { r: 0.006 })
  // screw coupling hung up: links, trunnion nuts, screw with its weighted handle, shackle on the rest hook
  const st = 0x333537
  g.cyl(0.024, 0.16, 'x', 0, 1.03, 9.0, st, 0.45, 0.9, 12)
  for (const s of [1, -1]) g.box(0.018, 0.25, 0.055, s * 0.055, 0.925, 9.012, st, 0.5, 0.9, { r: 0.006, rx: -0.1 })
  g.cyl(0.034, 0.15, 'x', 0, 0.825, 9.025, st, 0.45, 0.9, 12)
  g.cylAB([0, 0.86, 9.025], [0, 0.60, 9.03], 0.021, 0.021, 0x47494b, 0.38, 1, 12)
  g.cyl(0.034, 0.15, 'x', 0, 0.635, 9.03, st, 0.45, 0.9, 12)
  g.cylAB([0, 0.73, 9.027], [0.19, 0.69, 9.027], 0.012, 0.012, st, 0.45, 0.9, 8); g.sphere(0.03, 0.20, 0.688, 9.027, st, 0.45, 0.9, 10)
  g.tube([[0.075, 0.635, 9.03], [0.085, 0.72, 9.075], [0.07, 0.85, 9.10], [0, 0.895, 9.105], [-0.07, 0.85, 9.10], [-0.085, 0.72, 9.075], [-0.075, 0.635, 9.03]], 0.02, st, 0.45, 0.9, { radial: 8, seg: 28 })
  g.tube([[0, 0.90, B0 + 0.03], [0, 0.875, 9.06], [0, 0.865, 9.115], [0, 0.90, 9.125]], 0.014, C.sill, 0.6, 0.5, { radial: 8, seg: 12 })
  g.pop()
  return g
}

/** one hose with its end cock. x: position, dir: which way the hose swings to its dummy coupling, col: handle colour */
function hose(g, x, dir, col) {
  const y = 0.94
  g.cylAB([x, y, BEAM_Z - 0.01], [x, y, BEAM_Z + 0.06], 0.02, 0.02, C.steelDark, 0.5, 0.9, 10)
  g.sphere(0.036, x, y, BEAM_Z + 0.075, C.steelDark, 0.45, 0.9, 12)
  g.box(0.02, 0.13, 0.026, x + dir * 0.04, y + 0.035, BEAM_Z + 0.075, col, 0.5, 0.1, { r: 0.005, rz: -dir * 0.5 })
  g.cylAB([x, y - 0.02, BEAM_Z + 0.09], [x, y - 0.07, BEAM_Z + 0.115], 0.024, 0.024, C.steelDark, 0.5, 0.9, 10)
  g.tube([[x, y - 0.07, BEAM_Z + 0.115], [x, 0.76, BEAM_Z + 0.16], [x + dir * 0.04, 0.635, BEAM_Z + 0.15], [x + dir * 0.105, 0.70, BEAM_Z + 0.10], [x + dir * 0.125, 0.80, BEAM_Z + 0.07]], 0.026, C.rubber, 0.75, 0, { radial: 10, seg: 24 })
  for (const p of [[x, y - 0.085, BEAM_Z + 0.123], [x + dir * 0.122, 0.785, BEAM_Z + 0.075]]) g.sphere(0.031, ...p, C.steel, 0.4, 1, 10)
  g.cyl(0.036, 0.05, 'y', x + dir * 0.127, 0.83, BEAM_Z + 0.062, 0x8b2a1a, 0.6, 0.6, 12)
  g.box(0.03, 0.05, 0.07, x + dir * 0.127, 0.865, BEAM_Z + 0.03, C.sill, 0.7, 0.3, { r: 0.004 })
}

function plough() {
  const g = new Geo(), col = 0x3b3e41, r = 0.65, y0 = 0.17, th = 0.02
  // plan line of the lower edge: blunt centre, two swept wings each side; the blade is concave in section
  const line = [[-1.38, 8.76], [-0.80, 9.00], [-0.30, 9.17], [0.30, 9.17], [0.80, 9.00], [1.38, 8.76]]
  const sec = [[0.17, 0], [0.28, 0.028], [0.40, 0.045], [0.52, 0.04]]      // (height, set-back)
  for (let k = 0; k < line.length - 1; k++) {
    const a = line[k], b = line[k + 1]
    let nx = -(b[1] - a[1]), nz = b[0] - a[0]; const l = Math.hypot(nx, nz); nx /= l; nz /= l   // forward normal of the segment in plan
    const P = (q, i) => [q[0] - nx * sec[i][1], sec[i][0], q[1] - nz * sec[i][1]]
    for (let i = 0; i < sec.length - 1; i++) slab(g, [P(a, i), P(b, i), P(b, i + 1), P(a, i + 1)], [-nx * th, 0, -nz * th], col, r, 0.6)
    // wear strip along the lower edge, flange along the top
    const F = (q, y, f) => [q[0] + nx * f, y, q[1] + nz * f]
    slab(g, [F(a, y0 - 0.018, 0.012), F(b, y0 - 0.018, 0.012), F(b, y0 + 0.05, 0.0), F(a, y0 + 0.05, 0.0)], [-nx * 0.014, 0, -nz * 0.014], 0x2c2d2f, 0.45, 0.7)
    const top = sec[sec.length - 1]
    slab(g, [F(a, top[0], -top[1]), F(b, top[0], -top[1]), F(b, top[0], -top[1] - 0.10), F(a, top[0], -top[1] - 0.10)], [0, -0.02, 0], col, r, 0.2)
    const nb = k === 2 ? 4 : 5
    for (let i = 0; i < nb; i++) { const t = (i + 0.5) / nb, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; g.cylAB(F(q, 0.47, -0.05), F(q, 0.47, -0.034), 0.012, 0.012, 0x4a4c4f, 0.5, 0.8, 6) }
  }
  // struts up to the buffer beam and back to the underframe
  for (const x of [-1.10, -0.50, 0.50, 1.10]) {
    const z = Math.abs(x) > 0.80 ? lerp(9.00, 8.76, (Math.abs(x) - 0.80) / 0.58) - 0.12 : lerp(9.17, 9.00, (Math.abs(x) - 0.30) / 0.50) - 0.12
    g.box(0.05, 0.36, 0.10, x, 0.68, z - 0.05, 0x2b2e31, 0.7, 0.2, { r: 0.006, rx: 0.22 })
    g.box(0.04, 0.05, 0.40, x, 0.40, z - 0.24, 0x2b2e31, 0.7, 0.2, { r: 0.006, rx: -0.45 })
  }
  return g
}

function lampHousings(g) {
  for (const s of [1, -1]) g.with(clusterFrame(s), q => {
    // dark unit on the corner facet: frame, recessed back plate, bezels of the two stacked lamps, clear cover rim
    q.box(CL.w, CL.h, 0.036, 0, 0, 0.004, C.black, 0.28, 0.1, { r: 0.016, seg: 2 })
    q.box(CL.w - 0.04, CL.h - 0.04, 0.006, 0, 0, 0.0235, 0x26282b, 0.2, 0.5, { r: 0.003 })
    for (const [ly, r] of [[CL.head, 0.10], [CL.tail, 0.078]]) {
      q.torus(r + 0.005, 0.007, 'z', 0, ly, 0.03, 0x9a9da0, 0.25, 1, 28, 6)
      q.cyl(r, 0.012, 'z', 0, ly, 0.022, 0x1c1c1e, 0.3, 0.8, 28)
    }
  })
  // third lamp: flush unit in the dark panel above the windscreen
  g.with(mat4(0, TOP.y, TOP.z - 0.05, -0.42, 0, 0), q => {
    q.box(0.34, 0.11, 0.07, 0, 0, 0.012, C.black, 0.3, 0.1, { r: 0.02, seg: 2 })
    q.torus(0.046, 0.005, 'z', 0, 0, 0.049, 0x9a9da0, 0.25, 1, 24, 6)
  })
}

/** lens domes. which: 'white' (two headlamps + top lamp) or 'red' (two tail lamps); cab-1 coordinates */
function lenses(which) {
  const g = new Geo(), K = 2.2, cs = Math.cos(Math.asin(1 / K))
  const dome = r => new THREE.SphereGeometry(r * K, 20, 5, 0, Math.PI * 2, 0, Math.asin(1 / K))
  const put = (q, r, y, zrim) => q.add(dome(r), 0xffffff, 1, 1, mat4(0, y, zrim - r * K * cs, Math.PI / 2, 0, 0))
  for (const s of [1, -1]) g.with(clusterFrame(s), q => which === 'white' ? put(q, 0.096, CL.head, 0.03) : put(q, 0.074, CL.tail, 0.03))
  if (which === 'white') g.with(mat4(0, TOP.y, TOP.z - 0.05, -0.42, 0, 0), q => put(q, 0.043, 0, 0.049))
  return g
}
function glowMesh(points, mat) {
  // points: [[x,y,z, size]] in the frame of the parent
  const n = points.length, pos = [], corner = [], dir = [], idx = []
  points.forEach((p, k) => {
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(p[0], p[1], p[2]); corner.push(c[0] * p[3], c[1] * p[3]); dir.push(0, 0, 1) }
    idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2)); g.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 3))
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.4, 9.2), 3)
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; m.visible = false; shell(m, 'lampGlow')
  return m
}

function wiperGeo() {
  // local frame: origin on the pivot, +Y up the glass, +Z out of the glass
  const g = new Geo(), bk = 0x0e0e0f
  g.cyl(0.024, 0.05, 'z', 0, 0, 0.0, bk, 0.5, 0.3, 12)
  g.box(0.022, 0.62, 0.012, -0.018, 0.31, 0.03, bk, 0.45, 0.4, { r: 0.004 }); g.box(0.022, 0.62, 0.012, 0.018, 0.31, 0.03, bk, 0.45, 0.4, { r: 0.004 })
  g.box(0.07, 0.03, 0.02, 0, 0.62, 0.026, bk, 0.45, 0.4, { r: 0.005 })
  g.box(0.016, 0.80, 0.014, 0, 0.60, 0.013, bk, 0.5, 0.2, { r: 0.004 })
  g.box(0.008, 0.80, 0.012, 0, 0.60, 0.001, C.rubber, 0.8, 0, { r: 0.002 })
  return g
}

export function buildFront(group, mats) {
  const uf = new Geo(), steel = new Geo(), trim = new Geo(), pan = new Geo()
  underframe(uf, pan)
  const ends = [mat4(), mat4(0, 0, 0, 0, Math.PI, 0)]
  const lights = [], wipers = []
  ends.forEach((R, ei) => {
    const e = ei + 1
    for (const g of [uf, steel, trim]) g.push(R)
    endFittings(uf, steel, e)
    lampHousings(trim)
    // door steps and handrails, mirrors
    for (const s of [1, -1]) {
      for (const y of [0.42, 0.78]) {
        steel.box(0.24, 0.026, 0.52, s * 1.39, y, 7.30, 0x6e7275, 0.6, 0.8, { r: 0.004 })
        steel.box(0.012, 0.03, 0.52, s * 1.508, y + 0.002, 7.30, C.yellow, 0.6, 0, { r: 0.003 })
      }
      for (const z of [7.035, 7.565]) { steel.box(0.05, 0.72, 0.014, s * 1.47, 0.745, z, C.sill, 0.7, 0.3, { r: 0.003 }); steel.box(0.22, 0.04, 0.014, s * 1.39, 0.42, z, C.sill, 0.7, 0.3, { r: 0.003 }) }
      for (const z of [6.925, 7.685]) steel.tube([[s * W, 1.24, z], [s * (W + 0.05), 1.29, z], [s * (W + 0.05), 2.97, z], [s * W, 3.02, z]], 0.014, C.stainless, 0.28, 1, { radial: 8, seg: 24 })
      // door lamp: round fitting high on the wall behind the door
      trim.torus(0.05, 0.008, 'x', s * (W + 0.002), 3.15, 6.72, 0x9a9da0, 0.3, 1, 24, 6); trim.cyl(0.046, 0.008, 'x', s * (W + 0.003), 3.15, 6.72, 0xd8dadb, 0.25, 0.3, 20)
      // rear-view camera pod above the side window
      trim.box(0.045, 0.05, 0.15, s * (W + 0.02), 3.30, 8.02, C.black, 0.35, 0.1, { r: 0.016, seg: 2 })
      trim.cyl(0.014, 0.01, 'z', s * (W + 0.024), 3.30, 7.943, 0x23262a, 0.1, 0.6, 10)
      // UIC cable sockets on the beam
      const us = new Geo(); us.push(R)
      us.cyl(0.058, 0.07, 'z', s * 0.60, 1.27, BEAM_Z + 0.035, 0x3f4245, 0.5, 0.8, 16); us.cyl(0.064, 0.014, 'z', s * 0.60, 1.27, BEAM_Z + 0.075, 0x50545a, 0.5, 0.8, 16)
      us.box(0.03, 0.03, 0.03, s * 0.60, 1.335, BEAM_Z + 0.07, 0x3f4245, 0.5, 0.8, { r: 0.004 })
      group.add(tag(us.mesh(mats.multi), 'aux', `uicSocket${e}${s > 0 ? 'L' : 'R'}`))
    }
    for (const g of [uf, steel, trim]) g.pop()
    // parts that are their own tagged objects
    const add = (geo, system, part) => { const m = geo.mesh(mats.multi); m.applyMatrix4(R); group.add(tag(m, system, part)); return m }
    add(buffer(1), 'mech', `buffer${ei * 2 + 1}`); add(buffer(-1), 'mech', `buffer${ei * 2 + 2}`)
    add(coupler(), 'mech', `coupler${e}`)
    add(plough(), 'mech', `snowplough${e}`)
    const bp = new Geo(), mr = new Geo()
    hose(bp, 0.33, 1, C.hoseRed); hose(bp, -0.33, -1, C.hoseRed)
    hose(mr, 0.54, 1, C.yellow); hose(mr, -0.54, -1, C.yellow)
    add(bp, 'air', `brakePipeEnd${e}`); add(mr, 'air', `mainResPipeEnd${e}`)
    // horns: two trumpets on the cab roof
    const hg = new Geo()
    for (const [s, len] of [[1, 0.34], [-1, 0.27]]) {
      hg.lathe([[0.018, 0], [0.02, len * 0.55], [0.032, len * 0.8], [0.062, len], [0.066, len + 0.004]], 16, 0x2c2e31, 0.4, 0.6, mat4(s * 0.62, B.YT + 0.07, 7.36, Math.PI / 2, 0, 0))
      hg.cyl(0.036, 0.05, 'z', s * 0.62, B.YT + 0.07, 7.345, C.steelDark, 0.5, 0.8, 12)
      hg.box(0.03, 0.06, 0.04, s * 0.62, B.YT + 0.03, 7.40, C.steelDark, 0.6, 0.6, { r: 0.004 })
    }
    add(hg, 'air', `horn${e}`)
    // balise (ETCS / train protection) antenna under the cab, hung from the floor pan
    const ba = new Geo()
    ba.box(0.56, 0.05, 0.46, 0, 0.245, 8.02, 0x1d1e20, 0.55, 0.1, { r: 0.012 })
    ba.box(0.50, 0.006, 0.40, 0, 0.217, 8.02, C.yellow, 0.6, 0, { r: 0.002 })
    for (const sx of [-0.24, 0.24]) for (const dz of [-0.19, 0.19]) ba.box(0.03, 0.80, 0.03, sx, 0.66, 8.02 + dz, C.sill, 0.7, 0.3, { r: 0.004 })
    ba.box(0.54, 0.03, 0.03, 0, 0.62, 7.83, C.sill, 0.7, 0.3, { r: 0.004 }); ba.box(0.54, 0.03, 0.03, 0, 0.62, 8.21, C.sill, 0.7, 0.3, { r: 0.004 })
    ba.tube([[0.20, 0.27, 8.20], [0.26, 0.5, 8.28], [0.30, 1.04, 8.30]], 0.012, C.cable, 0.65, 0, { radial: 6, seg: 8 })
    add(ba, 'aux', `baliseAntenna${e}`)
    // lamps
    const white = shell(lenses('white').mesh(makeLens(0xfff1d8), `lampsWhite${e}`)), red = shell(lenses('red').mesh(makeLens(0xff0500, true), `lampsRed${e}`))
    white.applyMatrix4(R); red.applyMatrix4(R); white.castShadow = red.castShadow = false
    const gw = makeGlow(), gr = makeGlow(); gw.uniforms.uColor.value.set(1.0, 0.93, 0.80); gr.uniforms.uColor.value.set(1.0, 0.012, 0.006)
    const hp = [1, -1].map(sd => clusterPoint(sd, CL.head, 0.06)), tp = [1, -1].map(sd => clusterPoint(sd, CL.tail, 0.06))
    const glowW = glowMesh([[hp[0].x, hp[0].y, hp[0].z, 1], [hp[1].x, hp[1].y, hp[1].z, 1], [0, TOP.y + 0.005, TOP.z + 0.03, 0.8]], gw)
    const glowR = glowMesh([[tp[0].x, tp[0].y, tp[0].z, 1], [tp[1].x, tp[1].y, tp[1].z, 1]], gr)
    glowW.applyMatrix4(R); glowR.applyMatrix4(R)
    group.add(white, red, glowW, glowR)
    lights.push({ white, red, glowW, glowR })
    // wipers
    const rake = Math.atan2(0.67, 1.22)
    for (const s of [1, -1]) {
      const mount = new THREE.Group(), arm = wiperGeo().mesh(mats.multi, `wiper${e}${s > 0 ? 'L' : 'R'}`)
      const wx = s > 0 ? 0.14 : -0.18; mount.position.set(wx, 2.262, frontAt(wx, 2.262) + 0.012); mount.rotation.x = -rake
      mount.add(arm); shell(arm)
      const holder = new THREE.Group(); holder.applyMatrix4(R); holder.add(mount); group.add(holder)
      wipers.push({ arm, s, end: e })
    }
  })
  group.add(tag(uf.mesh(mats.multi), 'mech', 'underframe'), tag(pan.mesh(mats.inner), 'mech', 'floorPan'))
  group.add(shell(steel.mesh(mats.multi, 'stepsAndRails')))
  group.add(shell(trim.mesh(mats.multi, 'frontTrim')))

  // headlamp beams: three spot lights, moved to whichever end leads
  const spots = []
  const h1 = clusterPoint(1, CL.head, 0.08)
  for (const [x, y, z] of [[h1.x, h1.y, h1.z], [-h1.x, h1.y, h1.z], [0, TOP.y, TOP.z + 0.05]]) {
    const sp = new THREE.SpotLight(0xfff0d6, 0, 160, 0.42, 0.7, 1.6)
    sp.userData.home = [x, y, z]; sp.position.set(x, y, z); sp.target.position.set(x * 0.6, 0.2, z + 45)
    sp.castShadow = false
    group.add(sp, sp.target); spots.push(sp)
  }

  let wt = 0
  function update(state, dt) {
    const head = state.lights?.head ?? 0
    const lead = state.direction ? state.direction : state.activeCab === 1 ? 1 : state.activeCab === 2 ? -1 : 0
    for (let k = 0; k < 2; k++) {
      const L = lights[k], endSign = k === 0 ? 1 : -1
      const isLead = lead === 0 ? true : lead === endSign
      const w = head > 0 && isLead ? (head > 1 ? 1 : 0.45) : 0, r = head > 0 && lead !== 0 && !isLead ? 1 : 0
      L.white.material.emissiveIntensity = w * 60; L.red.material.emissiveIntensity = r * 2.2
      L.glowW.visible = w > 0; L.glowW.material.uniforms.uPower.value = 0.35 + w * 0.75; L.glowW.material.uniforms.uSize.value = 0.20 + 0.26 * w
      L.glowR.visible = r > 0; L.glowR.material.uniforms.uPower.value = r * 0.55; L.glowR.material.uniforms.uSize.value = 0.20
    }
    const sgn = lead < 0 ? -1 : 1, on = head > 0 && lead !== 0
    for (let k = 0; k < 3; k++) {
      const sp = spots[k], h = sp.userData.home
      sp.position.set(sgn * h[0], h[1], sgn * h[2]); sp.target.position.set(sgn * h[0] * 0.6, k === 2 ? 0.4 : 0.1, sgn * (h[2] + (k === 2 ? 70 : 45)))
      sp.intensity = on ? (head > 1 ? (k === 2 ? 1800 : 3000) : (k === 2 ? 90 : 200)) : 0
    }
    // wipers of the active cab
    const wmode = state.wiper ?? 0
    wt = wmode ? wt + dt : 0
    for (const w of wipers) {
      let f = 0
      if (wmode && (state.activeCab === w.end || !state.activeCab)) {
        const period = wmode === 2 ? 1.5 : 4.5, ph = (wt % period) / 1.5
        f = ph < 1 ? 0.5 - 0.5 * Math.cos(ph * Math.PI * 2) : 0
      }
      // parked upright side by side, both leaning the same way; each sweeps outwards over its half
      w.arm.rotation.z = w.s > 0 ? 0.22 - 1.17 * f : 0.22 + 0.70 * f
    }
  }
  return { update }
}
