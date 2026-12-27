// Overhead line (German Re 100/160 style): H-section masts, hinged cantilevers on insulators, steady arms,
// messenger wire with sag, contact wire at 5.50 m with +-0.30 m stagger, droppers, weight tensioning at the wire ends.
import * as THREE from 'three'
import { MAIN_LENGTH, SPUR_LENGTH, JUNCTION_S, TUNNELS, BRIDGES, GALLERIES, CROSSINGS, STATIONS } from '../../sim/track.js'
import { pose, intervals, dayAt } from './trackwork.js'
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
  const mx = MAST_OFF - 0.13
  return merge([...hMast(MAST_OFF, -0.75, 7.95), box(0.006, 0.20, 0.16, [mx + 0.002, 2.75, 0], 0xe8e8e2), box(0.006, 0.16, 0.13, [mx + 0.002, 2.5, 0], 0xe2b90c), cantilever(xw)])   // with mast number and high-voltage warning plates
}
export const OVERLAP = { run: -0.15, lift: 0.30, rise: 0.5, dz: 0.42, curveRun: 0.30, curveLift: 0.75 }
/** Overlap mast: two cantilevers side by side on a spreader, one for the wire in running, one for the wire lifted out. */
function overlapSupport(xRun = OVERLAP.run, xLift = OVERLAP.lift) {
  const mx = MAST_OFF - 0.13, parts = [...hMast(MAST_OFF, -0.75, 8.5), box(0.006, 0.20, 0.16, [mx + 0.002, 2.75, 0], 0xe8e8e2), box(0.006, 0.16, 0.13, [mx + 0.002, 2.5, 0], 0xe2b90c)]
  parts.push(cantilever(xRun).translate(0, 0, -OVERLAP.dz), cantilever(xLift).translate(0, OVERLAP.rise, OVERLAP.dz))
  for (const y of [5.72, 7.38, 5.72 + OVERLAP.rise, 7.38 + OVERLAP.rise]) parts.push(box(0.09, 0.10, 2 * OVERLAP.dz + 0.2, [mx + 0.045, y, 0], C_GALV))
  return merge(parts)
}
function cantilever(xw) {
  const pull = xw > 0, parts = []
  const mx = MAST_OFF - 0.13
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
  seg(a, b, r) { const k = Math.floor((a[0] + b[0]) / 2400) + ',' + Math.floor((a[2] + b[2]) / 2400) + (this.dark ? 'd' : ''); if (!this.buckets.has(k)) this.buckets.set(k, []); this.buckets.get(k).push(a[0], a[1], a[2], b[0], b[1], b[2], r) }
  line(pts, r) { for (let i = 0; i < pts.length - 1; i++) this.seg(pts[i], pts[i + 1], r) }
  build(material, group, ctx, darkMaterial) {
    const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ex = new THREE.Vector3(1, 0, 0)
    for (const [key, arr] of this.buckets) {
      const dark = key.endsWith('d')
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
      if (dark) { const day = new Float32Array(n * 8); for (let j = 0; j < n * 8; j++) day[j] = dayAt(pos[j * 3], pos[j * 3 + 2]); g.setAttribute('day', new THREE.BufferAttribute(day, 1)) }
      const m = mesh(g, dark ? darkMaterial : material, { cast: false, receive: false, name: 'wires' })
      g.computeBoundingSphere(); const bs = g.boundingSphere
      ctx.cull(m, bs.center.x, bs.center.z, bs.radius, dark ? 600 : 2200)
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
const spanAt = (k) => k === 0 ? 55 : Math.abs(1 / k) >= 600 ? 50 : Math.abs(1 / k) >= 480 ? 44 : 40
const wrapS = (s) => ((s % MAIN_LENGTH) + MAIN_LENGTH) % MAIN_LENGTH

/**
 * Where the supports of the main line stand, round the loop. Structures fix their own (tunnel vault, gallery roof,
 * truss struts, viaduct piers); the open line is filled in with masts at 55 m on straights down to 40 m on tight curves.
 * -> [{ s, kind: 'mast' | 'ceil', side, topY, sysH, tag, k, stag }], sorted by s.
 */
export function mainSupports() {
  const L = MAIN_LENGTH, fixed = []
  const truss = BRIDGES.find(b => b.kind === 'truss'), arch = BRIDGES.find(b => b.kind === 'arch')
  for (const T of TUNNELS) {
    const len = T.s1 - T.s0, n = Math.ceil((len - 20) / 30)
    fixed.push({ s: T.s0 - 14, kind: 'mast' }, { s: T.s1 + 14, kind: 'mast' })
    for (let i = 0; i <= n; i++) fixed.push({ s: T.s0 + 10 + (len - 20) * i / n, kind: 'ceil', topY: 7.47, sysH: 0.7, tag: T.id, dark: true })
  }
  for (const G of GALLERIES) {
    fixed.push({ s: G.s0 - 12, kind: 'mast' }, { s: G.s1 + 12, kind: 'mast' })
    for (let s = G.s0 + 15; s < G.s1; s += 30) fixed.push({ s, kind: 'ceil', topY: 7.05, sysH: 0.7, tag: G.id })
  }
  if (truss) for (let s = truss.s0; s <= truss.s1 + 0.01; s += 40) fixed.push({ s, kind: 'ceil', topY: 8.15, sysH: 1.4, tag: truss.id })
  if (arch) { const P = (arch.s1 - arch.s0) / 7; for (let i = 0; i < 4; i++) fixed.push({ s: arch.s0 + 2 * P * i, kind: 'mast', side: 1, fixed: true }); fixed.push({ s: arch.s1 + 18, kind: 'mast', side: 1 }) }
  for (const s of [56, 98, 140]) fixed.push({ s, kind: 'mast' })                                                    // short spans for the overlap behind the north portal
  fixed.push({ s: JUNCTION_S + 30, kind: 'mast', side: -1 }, { s: JUNCTION_S + 85, kind: 'mast', side: -1 })       // the depot wire joins on these two
  for (const f of fixed) f.s = wrapS(f.s)
  fixed.sort((a, b) => a.s - b.s)
  const avoid = CROSSINGS.map(c => [c.s - 9, c.s + 9])
  const spanFor = (s) => Math.min(spanAt(pose('main', s).k), spanAt(pose('main', s + 40).k))
  const out = []
  for (let i = 0; i < fixed.length; i++) {
    const a = fixed[i], bS = i + 1 < fixed.length ? fixed[i + 1].s : fixed[0].s + L
    out.push(a)
    if (bS - a.s <= 56) continue
    let s = a.s
    for (let guard = 0; guard < 2000; guard++) {
      const rem = bS - s, step = spanFor(s)
      if (rem <= step + 1e-6) break
      let nx = rem < 2 * step ? s + rem / 2 : rem < 3 * step ? s + rem / 3 : s + step
      for (const [za, zb] of avoid) if (nx > za && nx < zb) nx = za - s >= 24 ? za : zb
      if (nx >= bS - 1) break
      out.push({ s: nx, kind: 'mast' }); s = nx
    }
  }
  for (const q of out) {
    const w = wrapS(q.s); q.s = w
    q.k = pose('main', w).k
    if (q.kind === 'mast' && q.side === undefined) {
      const st = STATIONS.find(t => w >= t.s0 - 25 && w <= t.s1 + 25)
      q.side = st ? -st.side : q.k !== 0 ? (q.k > 0 ? -1 : 1) : w < 350 ? 1 : w < 1100 ? -1 : curveSide('main', w)
    }
  }
  out.sort((a, b) => a.s - b.s)
  // stagger: to the outside on curves, alternating on straights; the straight supports next to a curve take that
  // curve's outside so the wire stays near the centre through the transition
  let alt = 1
  const N = out.length
  for (let i = 0; i < N; i++) {
    const q = out[i], prev = out[(i + N - 1) % N], next = out[(i + 1) % N], amp = q.kind === 'mast' ? 0.30 : 0.22
    if (q.k !== 0) q.stag = (q.k > 0 ? -1 : 1) * amp
    else if (prev.k !== 0) q.stag = (prev.k > 0 ? -1 : 1) * amp
    else if (next.k !== 0) q.stag = (next.k > 0 ? -1 : 1) * amp
    else { alt = -alt; q.stag = alt * amp }
    if (q.k === 0) alt = Math.sign(q.stag)
  }
  return out
}

/** Overlaps: the index of the first of four consecutive masts for each (anchor, twin, twin, anchor). */
export function overlapSites(sup) {
  const L = MAIN_LENGTH, N = sup.length
  const gap = (i) => wrapS(sup[(i + 1) % N].s - sup[i].s)
  const valid = (i) => {
    for (let j = 0; j < 4; j++) { const q = sup[(i + j) % N]; if (q.kind !== 'mast' || q.k !== sup[i].k || Math.abs(q.k) > 1 / 480 || q.side !== sup[(i + (j < 2 ? 0 : 3)) % N].side || q.fixed) return false; if (q.s > 470 && q.s < 820) return false; if (CROSSINGS.some(c => Math.abs(c.s - q.s) < 40)) return false }
    for (let j = 0; j < 3; j++) if (gap((i + j) % N) < 38 || gap((i + j) % N) > 56) return false
    return true
  }
  const centre = (i) => wrapS(sup[i].s + wrapS(sup[(i + 3) % N].s - sup[i].s) / 2)
  const kehr = TUNNELS.find(t => t.s1 >= L - 1) ?? TUNNELS[0]
  // one right behind the north portal and one right before the south portal of the turning tunnel
  let first = -1, last = -1
  for (let i = 0; i < N; i++) if (valid(i)) { first = i; break }
  for (let i = N - 1; i >= 0; i--) if (valid(i) && sup[(i + 3) % N].s < kehr.s0 && sup[(i + 3) % N].s > sup[i].s) { last = i; break }
  if (first < 0 || last < 0) return []
  // then forward from the first: the furthest site that keeps the tension length (anchor to anchor) within 1,400 m,
  // a site on a straight preferred to one on a curve up to 150 m further on
  const greedy = (MAX) => {
    const sites = [first]
    for (let guard = 0; guard < 40; guard++) {
      const a = sites[sites.length - 1]
      if (sup[(last + 3) % N].s - sup[a].s <= MAX) break
      let best = -1, bestStraight = -1
      for (let i = a + 4; i < last - 3; i++) if (valid(i) && sup[i + 3].s - sup[a].s <= MAX) { best = i; if (sup[i].k === 0) bestStraight = i }
      if (best < 0) return null
      if (bestStraight >= 0 && sup[best].s - sup[bestStraight].s < 150) best = bestStraight
      sites.push(best)
    }
    return sites
  }
  void centre
  // ... and as evenly as that number of lengths allows
  let sites = greedy(1400) ?? [first]
  for (let MAX = 1380; MAX > 900; MAX -= 20) { const t = greedy(MAX); if (!t || t.length !== sites.length) break; sites = t }
  sites.push(last)
  return sites
}

export function buildCatenary(ctx, opt = {}) {
  const { M } = ctx
  const group = new THREE.Group(); group.name = 'catenary'
  const W = new WireSet()
  const inst = { pull: [], push: [], term: [], twin: [], twinCurve: [] }
  const ceil = []
  const _v = new THREE.Vector3()
  const node = (edge, s, l, sysH) => { const p = pose(edge, s), rx = -Math.sin(p.h), rz = Math.cos(p.h); return { x: p.x + rx * l, z: p.z + rz * l, yc: WIRE_Y, ym: WIRE_Y + sysH, h: p.h, k: p.k, s, edge } }
  const mastMatrix = (edge, s, side) => { const p = pose(edge, s); return poseMatrix(p.x, 0, p.z, p.h + side * Math.PI / 2, new THREE.Matrix4()) }
  function mastCollider(edge, s, side) {
    const p = pose(edge, s), mx = p.x - Math.sin(p.h) * side * MAST_OFF, mz = p.z + Math.cos(p.h) * side * MAST_OFF
    ctx.colliders.push({ min: [mx - 0.2, -0.9, mz - 0.2], max: [mx + 0.2, 8, mz + 0.2] })
  }
  function mast(edge, s, side, stag) {
    (stag * side > 0 ? inst.pull : inst.push).push(mastMatrix(edge, s, side))
    mastCollider(edge, s, side)
    return node(edge, s, stag, SYS_H)
  }
  /** Tensioner mast on the track centre line (the depot road ends under it). dirOut: +1 = the line ends towards increasing s. */
  function terminal(edge, s, dirOut) {
    const p = pose(edge, s)
    inst.term.push(poseMatrix(p.x, 0, p.z, dirOut > 0 ? p.h : p.h + Math.PI, new THREE.Matrix4()))
    ctx.colliders.push({ min: [p.x - 0.3, -0.6, p.z - 0.3], max: [p.x + 0.3, 8.3, p.z + 0.3] })
    const q = pose(edge, s + dirOut * TERM.wheelX), rx = -Math.sin(p.h), rz = Math.cos(p.h), zs = 0.34 * dirOut
    return { contact: [q.x + rx * zs, TERM.contactY, q.z + rz * zs], mess: [q.x - rx * zs, TERM.messengerY, q.z - rz * zs], pose: p }
  }
  /** Tensioner on a line mast (side of the track), for the wire that leaves the running line in an overlap. */
  function anchor(q, dirOut) {
    const p = pose('main', q.s), m = poseMatrix(p.x - Math.sin(p.h) * q.side * MAST_OFF, 0, p.z + Math.cos(p.h) * q.side * MAST_OFF, dirOut > 0 ? p.h : p.h + Math.PI, new THREE.Matrix4())
    inst.term.push(m)
    const at = (zs, y) => { _v.set(TERM.wheelX, y, zs).applyMatrix4(m); return [_v.x, _v.y, _v.z] }
    return { contact: at(0.34, TERM.contactY), mess: at(-0.34, TERM.messengerY) }
  }
  const extra = []
  const endWire = (t, a) => {
    for (const [w, y, r] of [[t.contact, a.yc, R_CONTACT], [t.mess, a.ym, R_MESS]]) {
      const n = [a.x, y, a.z]
      W.seg(n, w, r); extra.push(insulator(along(w, n, 2.0), along(w, n, 2.6)))
    }
  }

  // ---- main line: the supports ----
  const sup = mainSupports(), N = sup.length, sites = overlapSites(sup)
  const role = new Array(N).fill(null)                      // 'twin' for the two inner masts of an overlap
  for (const i of sites) { role[(i + 1) % N] = 'twin'; role[(i + 2) % N] = 'twin' }
  const mainNodes = []
  for (let i = 0; i < N; i++) {
    const q = sup[i]
    if (q.kind === 'ceil') { ceil.push({ edge: 'main', s: q.s, topY: q.topY, sysH: q.sysH, xw: q.stag, tag: q.tag, dark: q.dark }); mainNodes.push({ ...node('main', q.s, q.stag, q.sysH), dark: q.dark }) }
    else if (role[i] === 'twin') {
      const m = mastMatrix('main', q.s, q.side), curve = q.k !== 0; (curve ? inst.twinCurve : inst.twin).push(m); mastCollider('main', q.s, q.side)
      const at = (x, dz, lift) => { _v.set(x, 0, dz).applyMatrix4(m); return { x: _v.x, z: _v.z, yc: WIRE_Y + lift, ym: WIRE_Y + SYS_H + lift, s: q.s } }
      mainNodes.push({ run: at(curve ? OVERLAP.curveRun : OVERLAP.run, -OVERLAP.dz, 0), lift: at(curve ? OVERLAP.curveLift : OVERLAP.lift, OVERLAP.dz, OVERLAP.rise), s: q.s, x: 0, z: 0 })
    } else mainNodes.push(mast('main', q.s, q.side, q.stag))
  }
  // ---- main line: one wire per tension length, from overlap to overlap ----
  const lengths = []
  const run = (list) => { for (let i = 0; i < list.length - 1; i++) { W.dark = !!(list[i].dark && list[i + 1].dark); span(W, list[i], list[i + 1]) } W.dark = false }
  if (sites.length < 2) run([...mainNodes, mainNodes[0]])
  else for (let j = 0; j < sites.length; j++) {
    const a = sites[j], b = sites[(j + 1) % sites.length], list = []
    const start = anchor(sup[a], -1), end = anchor(sup[(b + 3) % N], 1)
    list.push(mainNodes[(a + 1) % N].lift, mainNodes[(a + 2) % N].run)
    for (let i = (a + 3) % N; i !== (b + 1) % N; i = (i + 1) % N) list.push(mainNodes[i])
    list.push(mainNodes[(b + 1) % N].run, mainNodes[(b + 2) % N].lift)
    endWire(start, list[0]); endWire(end, list[list.length - 1])
    run(list)
    lengths.push(Math.round(wrapS(sup[(b + 3) % N].s - sup[a].s)))
  }

  // ---- depot spur ----
  const L = SPUR_LENGTH, spurNodes = []
  const ts = terminal('spur', -7, -1)
  for (const [s, st] of [[9, 0.12], [19, -0.12], [29, 0.12], [39, -0.12]]) { spurNodes.push(node('spur', s, st, 0.5)); ceil.push({ edge: 'spur', s, topY: opt.shedCeiling ?? 8.6, sysH: 0.5, xw: st, tag: 'shed' }) }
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
    extra.push(insulator([p2.x - 1.2, 6.95, anchorZ + 0.25], [p2.x - 0.5, 6.95, anchorZ + 0.08]), insulator([p2.x - 1.2, 7.6, anchorZ + 0.25], [p2.x - 0.5, 7.6, anchorZ + 0.08]),
      rod([p2.x - 0.5, 6.95, anchorZ + 0.08], [p2.x - 0.1, 6.95, anchorZ - 0.02], 0.012, C_GALV, 5), rod([p2.x - 0.5, 7.6, anchorZ + 0.08], [p2.x - 0.1, 7.6, anchorZ - 0.02], 0.012, C_GALV, 5),
      // second steady arm on the mast east of the points for the depot wire
      rod([m1.x, WIRE_Y + 0.44, -1.9], [m1.x, WIRE_Y + 0.14, b.z], 0.011, C_ALU, 6), box(0.035, 0.05, 0.06, [m1.x, WIRE_Y + 0.118, b.z], C_GALV), box(0.08, 0.08, 0.07, [m1.x, b.ym, b.z], C_GALV),
      rod([m1.x, b.ym, b.z], [m1.x, WIRE_Y + SYS_H + 0.02, m1.z + 0.3], 0.02, C_ALU, 6),
      // back stay of the anchor mast
      rod([p2.x + 0.1, 7.6, p2.z - MAST_OFF], [p2.x + 4.2, -0.5, p2.z - MAST_OFF], 0.016, C_GALV, 6), box(0.8, 0.5, 0.8, [p2.x + 4.3, -0.62, p2.z - MAST_OFF], C_CONC))
  }
  // wire end insulators and anchor fittings, in buckets
  {
    const B = new Map()
    for (const g of extra.flat(Infinity)) { g.computeBoundingSphere(); const c = g.boundingSphere.center, k = Math.floor(c.x / 2400) + ',' + Math.floor(c.z / 2400); if (!B.has(k)) B.set(k, []); B.get(k).push(g) }
    for (const list of B.values()) { const m = mesh(merge(list), M.steel, { name: 'catenary-anchor' }); m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; ctx.cull(m, bs.center.x, bs.center.z, bs.radius, 1500); group.add(m) }
  }
  W.build(M.wire, group, ctx, M.wireDark)

  // ---- instanced supports, in a 1200 m grid so they cull ----
  const geoPull = mastSupport(0.30), geoPush = mastSupport(-0.30), geoTerm = terminalMast(), geoTwin = overlapSupport()
  const bucket = (list) => { const m = new Map(); for (const x of list) { const k = Math.floor(x.elements[12] / 1200) + ',' + Math.floor(x.elements[14] / 1200); if (!m.has(k)) m.set(k, []); m.get(k).push(x) } return [...m.values()] }
  const addInst = (geo, list, name) => { for (const b of bucket(list)) { const im = instanced(geo, M.steel, b, { cast: true, name }); const bs = im.boundingSphere; ctx.cull(im, bs.center.x, bs.center.z, bs.radius, 2000); group.add(im) } }
  addInst(geoPull, inst.pull, 'masts-pull'); addInst(geoPush, inst.push, 'masts-push'); addInst(geoTerm, inst.term, 'masts-terminal'); addInst(geoTwin, inst.twin, 'masts-overlap'); if (inst.twinCurve.length) addInst(overlapSupport(OVERLAP.curveRun, OVERLAP.curveLift), inst.twinCurve, 'masts-overlap-curve')
  // roof / vault / truss supports: one mesh per structure (per 300 m in the long tunnel)
  {
    const B = new Map()
    for (const c of ceil) {
      const p = pose(c.edge, c.s), g = ceilingSupport(c.topY, c.sysH, c.xw); g.applyMatrix4(poseMatrix(p.x, 0, p.z, p.h + Math.PI / 2, new THREE.Matrix4()))
      const k = c.tag + (c.dark ? ':' + Math.floor(c.s / 300) : '')
      if (!B.has(k)) B.set(k, { parts: [], dark: c.dark }); B.get(k).parts.push(g)
    }
    for (const [k, b] of B) { const m = mesh(merge(b.parts), b.dark ? M.steelDark : M.steel, { name: 'catenary-ceiling-' + k, cast: !b.dark }); m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; ctx.cull(m, bs.center.x, bs.center.z, bs.radius, b.dark ? 500 : 2000); group.add(m) }
  }
  // El 6 board (stop for raised pantographs) on the end mast of the depot road
  if (ctx.signs) {
    const g = ctx.signs.face('el6', 0.6, 0.6); place(g, [0, 0, 0], [0, 0, Math.PI / 4])
    const yaw = Math.atan2(Math.cos(ts.pose.h), Math.sin(ts.pose.h)), q = pose('spur', -7 + 0.2)
    place(g, [q.x, 4.3, q.z], [0, yaw, 0])
    group.add(mesh(g, ctx.signs.material, { name: 'el6' }))
  }
  return { group, mainNodes, spurNodes, info: { supports: sup.length, overlaps: sites.map(i => Math.round(sup[i].s)), tensionLengths: lengths, wireHeight: WIRE_Y } }
}
