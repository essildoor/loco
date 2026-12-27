// Overhead line (German Re 100/160 style): H-section masts, hinged cantilevers on insulators, steady arms,
// messenger wire with sag, contact wire at 5.50 m with +-0.30 m stagger, droppers, weight tensioning at the wire ends.
import * as THREE from 'three'
import { MAIN_LENGTH, SPUR_LENGTH, JUNCTION_S } from '../../sim/track.js'
import { pose, intervals } from './trackwork.js'
import { merge, box, cyl, rod, mesh, instanced, poseMatrix, place } from './util.js'

export const WIRE_Y = 5.5, SYS_H = 1.4, MAST_OFF = 3.2
const C_GALV = 0xb9bec0, C_ALU = 0xc9ccce, C_INS = 0x4f2616, C_CONC = 0xb5b0a6, C_DARK = 0x3a3a3a

// ---- support hardware ---------------------------------------------------------------------------------------------
function insulator(a, b, color = C_INS) { // ribbed insulator between two points
  const out = [rod(a, b, 0.032, color, 8)]
  for (let i = 1; i <= 5; i++) { const t = i / 6; const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], q = [a[0] + (b[0] - a[0]) * (t + 0.035), a[1] + (b[1] - a[1]) * (t + 0.035), a[2] + (b[2] - a[2]) * (t + 0.035)]; out.push(rod(p, q, 0.075, color, 10)) }
  return out
}
function along(a, b, d) { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l, a[2] + (b[2] - a[2]) * d / l] }

function hMast(x, y0, y1, w = 0.24) {
  const h = y1 - y0, yc = (y0 + y1) / 2
  return [box(0.016, h, w, [x - w / 2 + 0.008, yc, 0], C_GALV), box(0.016, h, w, [x + w / 2 - 0.008, yc, 0], C_GALV), box(w - 0.03, h, 0.011, [x, yc, 0], C_GALV),
    box(0.75, 0.5, 0.75, [x, -0.62, 0], C_CONC), box(0.36, 0.02, 0.36, [x, -0.36, 0], C_GALV)]
}

/** Mast with one cantilever. Local: origin on the track centre at rail top, +X towards the mast. xw = wire offset. */
function mastSupport(xw) {
  const pull = xw > 0, parts = [...hMast(MAST_OFF, -0.75, 7.95)]
  const mx = MAST_OFF - 0.13
  parts.push(box(0.006, 0.20, 0.16, [mx + 0.002, 2.75, 0], 0xe8e8e2), box(0.006, 0.16, 0.13, [mx + 0.002, 2.5, 0], 0xe2b90c))   // mast number and high-voltage warning plates
  const low = [mx, 5.72, 0], top = [mx, 7.38, 0], head = [xw - 0.06, WIRE_Y + SYS_H - 0.03, 0]
  // mast brackets
  parts.push(box(0.10, 0.16, 0.20, [mx + 0.05, 5.72, 0], C_GALV), box(0.10, 0.16, 0.20, [mx + 0.05, 7.38, 0], C_GALV))
  // diagonal cantilever tube with its insulator
  const lowI = along(low, head, 0.62)
  parts.push(insulator(along(low, head, 0.08), lowI), rod(lowI, head, 0.028, C_ALU, 8))
  // top tube, meets the diagonal 0.35 m short of its end
  const tj = along(head, low, 0.38), topI = along(top, tj, 0.62)
  parts.push(insulator(along(top, tj, 0.08), topI), rod(topI, tj, 0.021, C_ALU, 8))
  parts.push(box(0.09, 0.09, 0.07, [xw, WIRE_Y + SYS_H - 0.01, 0], C_GALV))            // messenger wire clamp
  // registration tube, hung from the cantilever, and the steady arm to the contact wire
  const rj = along(low, head, 1.0)
  const rEnd = pull ? [xw - 0.25, WIRE_Y + 0.42, 0] : [xw - 1.25, WIRE_Y + 0.42, 0]
  parts.push(rod(rj, rEnd, 0.019, C_ALU, 8), box(0.07, 0.08, 0.07, rj, C_GALV))
  const hang = pull ? [xw + 0.25, WIRE_Y + 0.43, 0] : [xw - 0.75, WIRE_Y + 0.43, 0]
  parts.push(rod(along(head, low, 0.5), hang, 0.005, C_DARK, 4))
  const sa = pull ? xw + 1.10 : xw - 1.10, sg = pull ? 1 : -1
  parts.push(box(0.05, 0.16, 0.05, [sa, WIRE_Y + 0.35, 0], C_GALV))                    // drop bracket
  const arm = [[sa, WIRE_Y + 0.27, 0], [xw + sg * 0.55, WIRE_Y + 0.21, 0], [xw + sg * 0.14, WIRE_Y + 0.085, 0], [xw + sg * 0.02, WIRE_Y + 0.03, 0]]
  for (let i = 0; i < arm.length - 1; i++) parts.push(rod(arm[i], arm[i + 1], 0.011, C_ALU, 6))
  parts.push(box(0.035, 0.05, 0.06, [xw, WIRE_Y + 0.018, 0], C_GALV))                  // contact wire clamp
  return merge(parts)
}

/** Support hung from a roof or a tunnel vault at height topY, wire offset xw, messenger at WIRE_Y + sysH. */
function ceilingSupport(topY, sysH, xw) {
  const parts = [], sg = xw > 0 ? -1 : 1
  parts.push(box(0.22, 0.02, 0.22, [0, topY - 0.01, 0], C_GALV), rod([0, topY, 0], [0, topY - 0.25, 0], 0.03, C_GALV, 8))
  parts.push(insulator([0, topY - 0.25, 0], [0, topY - 0.75, 0]))
  parts.push(rod([0, topY - 0.75, 0], [0, WIRE_Y + 0.30, 0], 0.026, C_ALU, 8))
  parts.push(rod([xw - 0.05, WIRE_Y + sysH, 0], [0, WIRE_Y + sysH, 0], 0.02, C_ALU, 6), box(0.08, 0.08, 0.07, [xw, WIRE_Y + sysH, 0], C_GALV))
  parts.push(rod([-0.9 * sg, WIRE_Y + 0.33, 0], [0.9 * sg, WIRE_Y + 0.33, 0], 0.019, C_ALU, 6))
  const arm = [[0.85 * sg, WIRE_Y + 0.25, 0], [xw + sg * 0.4, WIRE_Y + 0.17, 0], [xw + sg * 0.1, WIRE_Y + 0.07, 0], [xw, WIRE_Y + 0.03, 0]]
  for (let i = 0; i < arm.length - 1; i++) parts.push(rod(arm[i], arm[i + 1], 0.011, C_ALU, 6))
  parts.push(box(0.035, 0.05, 0.06, [xw, WIRE_Y + 0.018, 0], C_GALV))
  return merge(parts)
}

export const TERM = { contactY: 6.55, messengerY: 7.45, wheelX: -0.42 }
/** End mast with wheel tensioners and weights. Local: +X = away from the line (the wires arrive from -X). */
function terminalMast() {
  const parts = [...hMast(0, -0.75, 8.3, 0.30)]
  parts.push(rod([0.12, 7.9, 0], [4.6, -0.5, 0], 0.016, C_GALV, 6), box(0.9, 0.5, 0.9, [4.7, -0.62, 0], C_CONC))  // back stay and its anchor
  for (const [y, zs] of [[TERM.contactY, 0.34], [TERM.messengerY, -0.34]]) {
    // wheel tensioner: big rope wheel with a small drum (ratio 1:3), on a bracket
    parts.push(box(0.30, 0.10, 0.10, [-0.27, y + 0.02, zs], C_GALV))
    parts.push(place(cyl(0.30, 0.035, [0, 0, 0], C_GALV, 20), [TERM.wheelX, y, zs], [Math.PI / 2, 0, 0]))
    parts.push(place(cyl(0.11, 0.12, [0, 0, 0], C_DARK, 12), [TERM.wheelX, y, zs], [Math.PI / 2, 0, 0]))
    // rope down to the weight stack, guide rod, weights (concrete discs)
    const top = y - 2.3 - (zs > 0 ? 0 : 0.5), n = 9
    parts.push(rod([TERM.wheelX + 0.30, y, zs], [TERM.wheelX + 0.30, top + 0.1, zs], 0.006, C_DARK, 4))
    parts.push(rod([TERM.wheelX + 0.42, y - 0.4, zs], [TERM.wheelX + 0.42, 0.9, zs], 0.012, C_GALV, 5))
    for (let i = 0; i < n; i++) parts.push(cyl(0.17, 0.155, [TERM.wheelX + 0.30, top - 0.08 - i * 0.165, zs], i % 2 ? 0x9c9a94 : 0xa8a6a0, 14))
    parts.push(box(0.5, 0.03, 0.06, [-0.12, 0.9, zs], C_GALV))
  }
  return merge(parts)
}

// ---- wires ----------------------------------------------------------------------------------------------------------
class WireSet {
  constructor() { this.buckets = new Map() }
  seg(a, b, r) { const k = Math.floor(((a[0] + b[0]) / 2 + 1000) / 1000); if (!this.buckets.has(k)) this.buckets.set(k, []); this.buckets.get(k).push(a[0], a[1], a[2], b[0], b[1], b[2], r) }
  line(pts, r) { for (let i = 0; i < pts.length - 1; i++) this.seg(pts[i], pts[i + 1], r) }
  build(material, group) {
    const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ex = new THREE.Vector3(1, 0, 0)
    for (const arr of this.buckets.values()) {
      const n = arr.length / 7, pos = new Float32Array(n * 24), nor = new Float32Array(n * 24), wr = new Float32Array(n * 8), idx = new Uint32Array(n * 24)
      for (let i = 0; i < n; i++) {
        const o = i * 7, r = arr[o + 6]
        d.set(arr[o + 3] - arr[o], arr[o + 4] - arr[o + 1], arr[o + 5] - arr[o + 2]).normalize()
        u.crossVectors(d, Math.abs(d.y) > 0.95 ? ex : up).normalize(); v.crossVectors(d, u)
        for (let e = 0; e < 2; e++) for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), j = i * 8 + e * 4 + k
          const nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s
          pos[j * 3] = arr[o + e * 3] + nx * r; pos[j * 3 + 1] = arr[o + e * 3 + 1] + ny * r; pos[j * 3 + 2] = arr[o + e * 3 + 2] + nz * r
          nor[j * 3] = nx; nor[j * 3 + 1] = ny; nor[j * 3 + 2] = nz; wr[j] = r
        }
        for (let k = 0; k < 4; k++) { const a = i * 8 + k, b = i * 8 + (k + 1) % 4, q = i * 24 + k * 6; idx[q] = a; idx[q + 1] = b; idx[q + 2] = a + 4; idx[q + 3] = b; idx[q + 4] = b + 4; idx[q + 5] = a + 4 }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('wr', new THREE.BufferAttribute(wr, 1))
      g.setIndex(new THREE.BufferAttribute(idx, 1))
      const m = mesh(g, material, { cast: false, receive: false, name: 'wires' })
      group.add(m)
    }
  }
}
const R_CONTACT = 0.008, R_MESS = 0.0065, R_DROP = 0.0032

/** One span: messenger with sag between a and b ({x,z,yc,ym}), contact wire, droppers. */
function span(W, a, b, { droppers = true } = {}) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(L / 7.5))
  const sysA = a.ym - a.yc, sysB = b.ym - b.yc, sag = Math.min(0.85 * (L / 55) ** 2, Math.max(0.02, Math.min(sysA, sysB) - 0.32))
  W.seg([a.x, a.yc, a.z], [b.x, b.yc, b.z], R_CONTACT)
  let prev = [a.x, a.ym, a.z]
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
    const ym = a.ym + (b.ym - a.ym) * t - 4 * sag * t * (1 - t), yc = a.yc + (b.yc - a.yc) * t
    const cur = [x, ym, z]
    W.seg(prev, cur, R_MESS); prev = cur
    if (droppers && i < n && ym - yc > 0.12) W.seg([x, ym, z], [x, yc + 0.01, z], R_DROP)
  }
}

// ---- layout of the supports ----------------------------------------------------------------------------------------
function curveSide(edge, s) { // outside of the nearest curve: +1 = right of increasing s
  let best = null, bd = Infinity
  for (const g of intervals(edge)) { if (g.k === 0) continue; const d = s < g.s0 ? g.s0 - s : s > g.s1 ? s - g.s1 : 0; if (d < bd) { bd = d; best = g } }
  return best.k > 0 ? -1 : 1
}

export function buildCatenary(ctx, opt = {}) {
  const { M } = ctx
  const group = new THREE.Group(); group.name = 'catenary'
  const W = new WireSet()
  const inst = { pull: [], push: [], term: [] }
  const ceil = []
  const avoid = opt.avoid ?? [] // [edge, s0, s1] where no mast may stand
  const node = (edge, s, l, sysH) => { const p = pose(edge, s), rx = -Math.sin(p.h), rz = Math.cos(p.h); return { x: p.x + rx * l, z: p.z + rz * l, yc: WIRE_Y, ym: WIRE_Y + sysH, h: p.h, k: p.k, s, edge } }
  function mast(edge, s, side, stag) {
    const p = pose(edge, s)
    const m = poseMatrix(p.x, 0, p.z, p.h + side * Math.PI / 2, new THREE.Matrix4());
    (stag * side > 0 ? inst.pull : inst.push).push(m)
    const mx = p.x - Math.sin(p.h) * side * MAST_OFF, mz = p.z + Math.cos(p.h) * side * MAST_OFF
    ctx.colliders.push({ min: [mx - 0.2, -0.6, mz - 0.2], max: [mx + 0.2, 8, mz + 0.2] })
    return node(edge, s, stag, SYS_H)
  }
  function terminal(edge, s, dirOut) { // dirOut: +1 = the line ends towards increasing s
    const p = pose(edge, s)
    inst.term.push(poseMatrix(p.x, 0, p.z, dirOut > 0 ? p.h : p.h + Math.PI, new THREE.Matrix4()))
    ctx.colliders.push({ min: [p.x - 0.3, -0.6, p.z - 0.3], max: [p.x + 0.3, 8.3, p.z + 0.3] })
    const q = pose(edge, s + dirOut * TERM.wheelX), rx = -Math.sin(p.h), rz = Math.cos(p.h), zs = 0.34 * dirOut
    // the two wires end on the two wheels, side by side
    return { contact: [q.x + rx * zs, TERM.contactY, q.z + rz * zs], mess: [q.x - rx * zs, TERM.messengerY, q.z - rz * zs], pose: p }
  }

  // ---- main line ----
  const mainNodes = []
  mainNodes.push({ ...node('main', -82, 0, 0.7), fixed: true })
  for (const [s, st] of [[-75, 0.2], [-45, -0.2], [-15, 0.2]]) { mainNodes.push(node('main', s, st, 0.7)); ceil.push({ edge: 'main', s, topY: 7.42, sysH: 0.7, xw: st }) }
  {
    // positions first, then the stagger: outside on curves, alternating on straights, but the straight supports
    // next to a curve take that curve's outside so the wire stays near the centre through the transition
    const list = []
    const last = MAIN_LENGTH - 24
    const spanAt = (k) => k === 0 ? 55 : Math.abs(1 / k) >= 600 ? 50 : Math.abs(1 / k) >= 480 ? 44 : 40
    let s = 25
    while (s < last) {
      const p = pose('main', s)
      const side = p.k !== 0 ? (p.k > 0 ? -1 : 1) : (s < 1100 ? -1 : s > MAIN_LENGTH - 600 ? 1 : curveSide('main', s))
      list.push({ s, k: p.k, side })
      let next = s + Math.min(spanAt(p.k), spanAt(pose('main', Math.min(MAIN_LENGTH, s + 40)).k))
      for (const [e, a, b] of avoid) if (e === 'main' && next > a && next < b) next = b
      if (next > last && next < last + 30) next = last
      s = next
    }
    let alt = 1
    for (let i = 0; i < list.length; i++) {
      const q = list[i], prev = list[i - 1], next = list[i + 1]
      if (q.k !== 0) q.stag = (q.k > 0 ? -1 : 1) * 0.30
      else if (prev && prev.k !== 0) q.stag = (prev.k > 0 ? -1 : 1) * 0.30
      else if (next && next.k !== 0) q.stag = (next.k > 0 ? -1 : 1) * 0.30
      else { alt = -alt; q.stag = alt * 0.30 }
      if (q.k === 0) alt = Math.sign(q.stag)
      mainNodes.push(mast('main', q.s, q.side, q.stag))
    }
  }
  const tm = terminal('main', MAIN_LENGTH + 7, 1)
  for (let i = 0; i < mainNodes.length - 1; i++) span(W, mainNodes[i], mainNodes[i + 1])
  const extra = []
  const endWire = (t, a) => {
    for (const [w, y, r] of [[t.contact, a.yc, R_CONTACT], [t.mess, a.ym, R_MESS]]) {
      const n = [a.x, y, a.z]
      W.seg(n, w, r); extra.push(insulator(along(w, n, 2.0), along(w, n, 2.6)))
    }
  }
  endWire(tm, mainNodes[mainNodes.length - 1])

  // ---- depot spur ----
  const L = SPUR_LENGTH, spurNodes = []
  const ts = terminal('spur', -7, -1)
  for (const [s, st] of [[9, 0.12], [19, -0.12], [29, 0.12], [39, -0.12]]) { spurNodes.push(node('spur', s, st, 0.5)); ceil.push({ edge: 'spur', s, topY: opt.shedCeiling ?? 8.6, sysH: 0.5, xw: st }) }
  spurNodes.push(mast('spur', 65, -1, 0.30), mast('spur', 120, -1, -0.30), mast('spur', 175, -1, 0.30))
  // the two 300 m curves of the connection need short spans (sagitta = span^2 / 8R)
  spurNodes.push(mast('spur', L - 144, 1, 0.30), mast('spur', L - 121, 1, 0.30), mast('spur', L - 97, 1, 0.30), mast('spur', L - 72, 1, 0.30), mast('spur', L - 47, 1, -0.30), mast('spur', L - 20, 1, -0.30))
  endWire(ts, spurNodes[0])
  for (let i = 0; i < spurNodes.length - 1; i++) span(W, spurNodes[i], spurNodes[i + 1])
  { // over the turnout: on beside the main wire to the mast east of the points, then up to the anchor on the next mast
    const a = spurNodes[spurNodes.length - 1]
    const m1 = mainNodes.find(n => n.s > JUNCTION_S + 20), m2 = mainNodes.find(n => n.s > m1.s + 10)
    const b = { x: m1.x, z: -0.75, yc: WIRE_Y + 0.10, ym: WIRE_Y + SYS_H + 0.15 }
    span(W, a, b)
    const p2 = pose('main', m2.s), anchorZ = p2.z - MAST_OFF + 0.2
    W.seg([b.x, b.yc, b.z], [p2.x - 1.2, 6.95, anchorZ + 0.25], R_CONTACT); W.seg([b.x, b.ym, b.z], [p2.x - 1.2, 7.6, anchorZ + 0.25], R_MESS)
    const ins = [insulator([p2.x - 1.2, 6.95, anchorZ + 0.25], [p2.x - 0.5, 6.95, anchorZ + 0.08]), insulator([p2.x - 1.2, 7.6, anchorZ + 0.25], [p2.x - 0.5, 7.6, anchorZ + 0.08]),
      rod([p2.x - 0.5, 6.95, anchorZ + 0.08], [p2.x - 0.1, 6.95, anchorZ - 0.02], 0.012, C_GALV, 5), rod([p2.x - 0.5, 7.6, anchorZ + 0.08], [p2.x - 0.1, 7.6, anchorZ - 0.02], 0.012, C_GALV, 5),
      // second steady arm on the mast east of the points for the depot wire
      rod([m1.x, WIRE_Y + 0.44, -1.9], [m1.x, WIRE_Y + 0.14, b.z], 0.011, C_ALU, 6), box(0.035, 0.05, 0.06, [m1.x, WIRE_Y + 0.118, b.z], C_GALV), box(0.08, 0.08, 0.07, [m1.x, b.ym, b.z], C_GALV),
      rod([m1.x, b.ym, b.z], [m1.x, WIRE_Y + SYS_H + 0.02, m1.z + 0.3], 0.02, C_ALU, 6),
      // back stay of the anchor mast
      rod([p2.x + 0.1, 7.6, p2.z - MAST_OFF], [p2.x + 4.2, -0.5, p2.z - MAST_OFF], 0.016, C_GALV, 6), box(0.8, 0.5, 0.8, [p2.x + 4.3, -0.62, p2.z - MAST_OFF], C_CONC)]
    group.add(mesh(merge([ins, extra]), M.steel, { name: 'catenary-anchor' }))
  }
  W.build(M.wire, group)

  // ---- instanced supports, split into ~600 m groups so they cull ----
  const geoPull = mastSupport(0.30), geoPush = mastSupport(-0.30), geoTerm = terminalMast()
  const bucket = (list) => { const m = new Map(); for (const x of list) { const k = Math.floor((x.elements[12] + 1000) / 1200); if (!m.has(k)) m.set(k, []); m.get(k).push(x) } return [...m.values()] }
  for (const b of bucket(inst.pull)) group.add(instanced(geoPull, M.steel, b, { cast: true, name: 'masts-pull' }))
  for (const b of bucket(inst.push)) group.add(instanced(geoPush, M.steel, b, { cast: true, name: 'masts-push' }))
  group.add(instanced(geoTerm, M.steel, inst.term, { cast: true, name: 'masts-terminal' }))
  // roof / vault supports
  const cparts = []
  for (const c of ceil) { const p = pose(c.edge, c.s), g = ceilingSupport(c.topY, c.sysH, c.xw); g.applyMatrix4(poseMatrix(p.x, 0, p.z, p.h + Math.PI / 2, new THREE.Matrix4())); cparts.push(g) }
  group.add(mesh(merge(cparts), M.steel, { name: 'catenary-ceiling' }))
  // El 6 boards (stop for raised pantographs) on the end masts
  if (ctx.signs) {
    const faces = []
    for (const [t, dir] of [[tm, 1], [ts, -1]]) {
      const g = ctx.signs.face('el6', 0.6, 0.6); place(g, [0, 0, 0], [0, 0, Math.PI / 4])
      // face the arriving train: the board normal (+Z local) must point back along the line
      const yaw = Math.atan2(-Math.cos(t.pose.h) * dir, -Math.sin(t.pose.h) * dir)
      const q = pose(t === tm ? 'main' : 'spur', (t === tm ? MAIN_LENGTH + 7 : -7) - dir * 0.2)
      place(g, [q.x, 4.3, q.z], [0, yaw, 0]); faces.push(g)
    }
    group.add(mesh(merge(faces), ctx.signs.material, { name: 'el6' }))
  }
  return { group, mainNodes, spurNodes }
}
