// Things of the farms, the forest and the lake shore: bales, a dung heap, beehives, a wayside cross, log and timber
// stacks, a feeding rack, a raised hide, boats, power poles.
import * as THREE from 'three'
import { rgb, mul, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'
import { log } from './vehicles.js'

const STRAW = 0xb59c5e, FILM = 0xdfe5dc

/** A round bale lying on its side, axis along X. wrapped: white film, else straw with the netting's sheen. */
export function bale(b, wrapped = false, col = null) {
  const r = 0.68, L = 1.22
  if (wrapped) b.cyl('gloss', [-L / 2, r, 0], [L / 2, r, 0], r, r, 14, rgb(col ?? FILM), { caps: 'ab' })
  else { b.cyl('matte', [-L / 2, r, 0], [L / 2, r, 0], r, r, 14, rgb(col ?? STRAW), { caps: '' }); for (const s of [-1, 1]) b.cyl('matte.nc', [s * (L / 2 - 0.01), r, 0], [s * L / 2, r, 0], r, r * 0.05, 14, rgb(0x9a8450), { caps: 'b' }) }
}
/** A pyramid stack of wrapped bales standing on end: n along x, rows deep. */
export function baleStack(b, S, n = 5, rows = 2, col = FILM) {
  const r = 0.68, L = 1.22
  for (let lvl = 0; lvl < 2; lvl++) for (let j = 0; j < rows; j++) for (let i = 0; i < n - lvl; i++) {
    const x = (i - (n - 1 - lvl) / 2) * (2 * r + 0.03), z = (j - (rows - 1) / 2) * (L + 0.04), y = lvl * (2 * r * 0.88)
    b.cyl('gloss', [x, y + r, z - L / 2], [x, y + r, z + L / 2], r, r, 12, rgb(col, 0.9 + 0.1 * ((i * 7 + j * 3 + lvl) % 3) / 2), { caps: 'ab' })
  }
  const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, n * r, rows * L / 2, o[1] - 0.5, o[1] + 2.4)
}

/** The dung heap on its concrete slab with two low walls. */
export function dungHeap(b, S) {
  const conc = rgb(0x8f8b82)
  b.box('matte', 0, 0.06, 0, 7, 0.16, 5.5, conc)
  b.box('matte', 0, 0.75, -2.7, 7, 1.5, 0.2, conc); b.box('matte', -3.45, 0.75, 0, 0.2, 1.5, 5.5, conc)
  const g = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 7.1 + p.getZ(i) * 4.3) + 0.1 * Math.sin(p.getZ(i) * 11.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * (0.9 + 0.2 * Math.sin(p.getX(i) * 5)), p.getZ(i) * k) }
  g.computeVertexNormals()
  b.geom('matte', g, rgb(0x3b2f22), new THREE.Matrix4().makeScale(2.9, 1.5, 2.2).setPosition(-0.4, 0.12, -0.3))
  b.geom('matte.nc', g, rgb(0x6f5f3a), new THREE.Matrix4().makeScale(1.3, 0.6, 1.1).setPosition(1.6, 0.12, 0.9))
  const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, 3.5, 2.75, o[1] - 0.5, o[1] + 1.6)
}

/** A row of beehives on a stand under a little roof. Frame: the flight holes look towards +Z. */
export function beehives(b, n = 6) {
  const wc = tint('wood', 0x4e3d2c), cols = [0xd9c36a, 0x6f8fa8, 0x8aa07a, 0xd8d2c0, 0xb86a4a, 0xd9c36a, 0x7a8a9a]
  const W = n * 0.62 + 0.3
  for (const x of [-W / 2 + 0.1, 0, W / 2 - 0.1]) for (const z of [-0.3, 0.3]) b.box('wood.nc', x, 1.05, z, 0.09, 2.1 - (z > 0 ? 0.25 : 0), 0.09, wc)
  b.box('wood.nc', 0, 0.45, 0, W, 0.06, 0.7, wc, { grain: 0 })
  for (let k = 0; k < n; k++) {
    const x = (k - (n - 1) / 2) * 0.62, c = rgb(cols[k % cols.length], 0.9)
    b.box('matte', x, 0.48 + 0.3, 0, 0.5, 0.6, 0.55, c); b.box('matte.nc', x, 0.48 + 0.62, 0, 0.56, 0.05, 0.62, rgb(0x6a6a66))
    b.box('matte.nc', x, 0.54, 0.28, 0.2, 0.025, 0.02, rgb(0x15120e))
  }
  b.quad('shingle', [-W / 2 - 0.25, 1.82, 0.65], [W / 2 + 0.25, 1.82, 0.65], [W / 2 + 0.25, 2.22, -0.55], [-W / 2 - 0.25, 2.22, -0.55], tint('shingle', 0x6a6258))
  b.quad('wood.nc', [W / 2 + 0.25, 1.78, 0.65], [-W / 2 - 0.25, 1.78, 0.65], [-W / 2 - 0.25, 2.18, -0.55], [W / 2 + 0.25, 2.18, -0.55], mul(wc, 0.7))
  b.box('wood', 0, 1.05, -0.33, W, 2.1, 0.03, wc)
}

/** A wayside cross with its little roof. Faces +Z. */
export function waysideCross(b) {
  const wc = tint('wood', 0x3a2a1c)
  b.box('wood', 0, 1.35, 0, 0.14, 3.0, 0.12, wc); b.box('wood', 0, 2.2, 0, 1.2, 0.13, 0.11, wc, { grain: 0 })
  for (const s of [-1, 1]) b.beam('wood.nc', [0, 2.95, 0.02], [s * 0.72, 2.42, 0.02], 0.2, 0.03, mul(wc, 0.8))
  b.box('stone', 0, 0.12, 0, 0.6, 0.4, 0.6, tint('stone', 0x8f8b80))
}

/** A stack of long logs lying along X: n in the bottom row, `rows` high, each L long. */
export function logStack(b, S, n = 7, rows = 4, L = 5, r = 0.21) {
  let k = 0
  for (let row = 0; row < rows; row++) for (let i = 0; i < n - row; i++, k++) {
    const z = (i - (n - 1 - row) / 2) * (2 * r + 0.01), y = r + row * r * 1.74, off = ((k * 37) % 7 - 3) * 0.05
    log(b, [-L / 2 + off, y, z], [L / 2 + off, y, z], r * (0.9 + ((k * 13) % 5) * 0.04), (k % 3) ? 0x4a3a2c : 0x57432f)
  }
  for (const s of [-1, 1]) for (const x of [-L / 4, L / 4]) b.box('wood.nc', x, 0.5, s * (n * r + 0.12), 0.1, 1.0, 0.1, tint('wood', 0x4a3a2c))
  if (S) { const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, L / 2, n * r, o[1] - 0.5, o[1] + rows * r * 1.8) }
}

/** A stack of sawn boards on bearers, with stickers between the layers: W across, L long (along X), H high. */
export function timberStack(b, S, L = 4.2, W = 1.2, H = 1.4, col = 0xb89868) {
  const c = tint('wood', col), n = Math.round(H / 0.11)
  for (const x of [-L / 3, 0, L / 3]) b.box('wood.nc', x, 0.07, 0, 0.12, 0.14, W + 0.1, tint('wood', 0x54483a), { grain: 2 })
  for (let k = 0; k < n; k++) {
    const y = 0.14 + k * (H / n) + (H / n - 0.035) / 2
    b.box(k % 3 === 0 ? 'wood' : 'wood.nc', ((k * 7) % 5 - 2) * 0.02, y, 0, L, H / n - 0.035, W, mul(c, 0.9 + 0.1 * ((k * 5) % 3) / 2), { grain: 0, skip: k < n - 1 ? 'yY' : 'y' })
  }
  b.box('matte', 0, 0.14 + H + 0.03, 0, L + 0.3, 0.03, W + 0.3, rgb(0x5d6162))            // a sheet of roofing on top
  if (S) { const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, L / 2, W / 2, o[1] - 0.5, o[1] + H + 0.3) }
}

/** A roofed hay rack for the deer. */
export function feedingRack(b) {
  const wc = tint('wood', 0x4a3a2a)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('wood', [sx * 1.1, -0.3, sz * 0.55], [sx * 1.1, 2.0, sz * 0.55], 0.07, 0.06, 6, wc, { caps: '' })
  for (const sz of [-1, 1]) { b.quad('shingle', sz > 0 ? [-1.6, 1.9, 1.1] : [1.6, 1.9, -1.1], sz > 0 ? [1.6, 1.9, 1.1] : [-1.6, 1.9, -1.1], sz > 0 ? [1.6, 2.55, 0] : [-1.6, 2.55, 0], sz > 0 ? [-1.6, 2.55, 0] : [1.6, 2.55, 0], tint('shingle', 0x5a544c)); b.quad('wood.nc', sz > 0 ? [1.6, 1.86, 1.1] : [-1.6, 1.86, -1.1], sz > 0 ? [-1.6, 1.86, 1.1] : [1.6, 1.86, -1.1], sz > 0 ? [-1.6, 2.51, 0] : [1.6, 2.51, 0], sz > 0 ? [1.6, 2.51, 0] : [-1.6, 2.51, 0], mul(wc, 0.7)) }
  // the V-shaped rack with hay in it, the trough under it
  for (const sz of [-1, 1]) for (let x = -1.0; x <= 1.01; x += 0.2) b.cyl('wood.nc', [x, 0.8, sz * 0.12], [x, 1.5, sz * 0.5], 0.015, 0.015, 4, wc, { caps: '' })
  b.box('matte.nc', 0, 1.2, 0, 2.0, 0.5, 0.5, rgb(0x9a8a52))
  b.box('wood.nc', 0, 0.7, 0, 2.3, 0.1, 0.9, wc, { grain: 0 })
}

/** A hunter's raised hide: a cabin on four legs with a ladder. Looks out towards +Z. */
export function raisedHide(b) {
  const wc = tint('wood', 0x4e4234), H = 3.6
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('wood', [sx * 1.15, -0.3, sz * 1.15], [sx * 0.75, H, sz * 0.75], 0.07, 0.06, 6, wc, { caps: '' })
  for (const sz of [-1, 1]) { b.beam('wood.nc', [-1.05, 0.6, sz * 1.05], [0.8, 3.2, sz * 0.8], 0.04, 0.1, wc); b.beam('wood.nc', [sz * 1.05, 0.6, -1.05], [sz * 0.8, 3.2, 0.8], 0.04, 0.1, wc) }
  b.box('wood', 0, H + 0.04, 0, 1.7, 0.08, 1.7, wc, { grain: 0 })
  for (const [x, z, w, d] of [[0, -0.82, 1.7, 0.04], [-0.82, 0, 0.04, 1.7], [0.82, 0, 0.04, 1.7]]) b.box('wood', x, H + 0.95, z, w, 1.8, d, wc)
  b.box('wood', 0, H + 0.55, 0.82, 1.7, 1.0, 0.04, wc); b.box('wood.nc', 0, H + 1.78, 0.82, 1.7, 0.14, 0.04, wc, { grain: 0 })
  b.quad('shingle', [-1.05, H + 1.82, 1.15], [1.05, H + 1.82, 1.15], [1.05, H + 2.2, -1.05], [-1.05, H + 2.2, -1.05], tint('shingle', 0x5a544c))
  b.quad('wood.nc', [1.05, H + 1.79, 1.15], [-1.05, H + 1.79, 1.15], [-1.05, H + 2.17, -1.05], [1.05, H + 2.17, -1.05], mul(wc, 0.7))
  // ladder up the back
  for (const s of [-1, 1]) b.beam('wood.nc', [s * 0.25, -0.1, -2.0], [s * 0.25, H, -0.9], 0.04, 0.08, wc)
  for (let k = 1; k < 11; k++) { const t = k / 11; b.box('wood.nc', 0, -0.1 + (H + 0.1) * t, -2.0 + 1.1 * t, 0.5, 0.035, 0.05, wc, { grain: 0 }) }
}

/** A clinker rowing boat, 4.3 m. col: hull paint. upside = lying keel up on the shore. Frame: bow towards +X, keel on y = 0. */
export function boat(b, { col = 0x2f5a44, upside = false } = {}) {
  const L = 4.3, st = [[-2.1, 0.44, 0.44, 0.03], [-1.9, 0.56, 0.46, 0.0], [-1.0, 0.68, 0.48, 0.0], [0.2, 0.7, 0.5, 0.0], [1.2, 0.56, 0.52, 0.04], [1.85, 0.26, 0.56, 0.1], [2.15, 0.03, 0.6, 0.2]]
  const sg = upside ? -1 : 1, Y = (y) => (upside ? 0.62 - y : y), hull = rgb(col), inner = tint('wood', 0x9a7a52)
  // ring: outside from the port gunwale down round the keel to starboard, then the inside back
  const sec = st.map(([x, w, h, k]) => {
    const t = 0.03, out = [[w, h], [w * 0.92, h * 0.45 + k], [w * 0.5, k + 0.06], [0, k], [-w * 0.5, k + 0.06], [-w * 0.92, h * 0.45 + k], [-w, h]]
    const inn = [[-w + t, h], [-w * 0.92 + t, h * 0.45 + k + t], [-w * 0.5, k + 0.06 + t], [0, k + t], [w * 0.5, k + 0.06 + t], [w * 0.92 - t, h * 0.45 + k + t], [w - t, h]]
    const cy = Y(h * 0.8)                         // the section's centre inside the hull, so the end caps close the transom
    let r = [...out, ...inn].map(([z, y]) => [z, Y(y) - cy])
    if (!upside) r = r.reverse()                // counter-clockwise from +Z towards +Y either way
    return { c: [x, cy, 0], r }
  })
  void sg
  b.loft('gloss', sec, hull, { colFn: (i, j) => { const outer = upside ? j < 7 : j >= 7; return outer ? hull : inner }, cap: true })
  if (!upside) {
    for (const x of [-1.3, -0.1, 1.0]) b.box('wood.nc', x, 0.34, 0, 0.24, 0.03, 1.2 - Math.abs(x) * 0.16, inner, { grain: 2 })
    for (const s of [-1, 1]) { b.cyl('wood.nc', [-1.4, 0.4, s * 0.3], [1.3, 0.47, s * 0.22], 0.022, 0.022, 5, tint('wood', 0xb8996a), { caps: '' }); b.box('wood.nc', 1.5, 0.47, s * 0.21, 0.5, 0.02, 0.13, tint('wood', 0xb8996a), { grain: 0 }) }
  }
  void L
}

/** A wooden power pole with a crossarm and three insulators; returns the three wire points (world). Frame: line along X. */
export function powerPole(b, h = 9) {
  const wc = tint('wood', 0x4a3c2e)
  b.cyl('wood', [0, -0.5, 0], [0, h, 0], 0.14, 0.09, 7, wc, { caps: 'b' })
  b.box('wood.nc', 0, h - 0.5, 0, 0.1, 0.1, 1.9, wc, { grain: 2 })
  for (const s of [-1, 1]) b.beam('wood.nc', [0, h - 1.2, 0], [0, h - 0.55, s * 0.6], 0.04, 0.06, wc)
  const out = []
  for (const z of [-0.85, 0, 0.85]) { const y = z === 0 ? h + 0.05 : h - 0.45; b.cyl('gloss.nc', [0, y, z], [0, y + 0.16, z], 0.035, 0.025, 5, rgb(0x3a5a4a), { caps: 'b' }); out.push(b.world(0, y + 0.16, z)) }
  return out
}
/** Sagging wires between two sets of points (world), into the site's line segments. */
export function wires(S, A, B, sag = 0.9, n = 10) {
  for (let k = 0; k < Math.min(A.length, B.length); k++) for (let i = 0; i < n; i++) {
    const p = (t) => [A[k][0] + (B[k][0] - A[k][0]) * t, A[k][1] + (B[k][1] - A[k][1]) * t - sag * 4 * t * (1 - t), A[k][2] + (B[k][2] - A[k][2]) * t]
    S.wires.push(...p(i / n), ...p((i + 1) / n))
  }
}
void decalUV
