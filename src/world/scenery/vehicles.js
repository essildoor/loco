// Road vehicles standing about: plain modern cars without marks, a tractor with a tipping trailer, a timber truck.
// All static geometry in the site's batch. Frame: +X = forwards, origin on the ground under the middle.
import { rgb, mul, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'

const TYRE = 0x141414, RIM = 0x9a9d9f, GLASS = 0x0c1014

function wheel(b, x, z, r, w, rim = RIM) {
  const s = Math.sign(z) || 1
  b.cyl('matte.nc', [x, r, z - s * w / 2], [x, r, z + s * w / 2], r, r, 12, rgb(TYRE), { caps: 'ab' })
  b.cyl('gloss.nc', [x, r, z + s * w / 2], [x, r, z + s * (w / 2 + 0.012)], r * 0.62, r * 0.55, 10, rgb(rim), { caps: 'b' })
}

const KINDS = {
  hatch: { L: 4.25, H: 1.46, belt: 0.98, bonnet: 1.0, screen: 0.78, rear: 0.62, wb: 2.6, ride: 0.22, W: 0.885 },
  estate: { L: 4.65, H: 1.48, belt: 1.0, bonnet: 1.05, screen: 0.8, rear: 0.3, wb: 2.75, ride: 0.22, W: 0.9 },
  van: { L: 4.95, H: 1.95, belt: 1.12, bonnet: 0.75, screen: 0.6, rear: 0.1, wb: 3.0, ride: 0.26, W: 0.96 },
  offroad: { L: 4.5, H: 1.82, belt: 1.14, bonnet: 1.05, screen: 0.42, rear: 0.12, wb: 2.7, ride: 0.36, W: 0.93, wheel: 0.37 },
}

export function car(b, S, { kind = 'hatch', col = 0x9da1a3 } = {}) {
  const K = KINDS[kind], c = rgb(col), L2 = K.L / 2, W = K.W, y0 = K.ride, yb = K.belt, dark = rgb(GLASS), wr = K.wheel ?? 0.315
  const ring = (w, lo, hi) => [[w, lo + 0.09], [w, hi - 0.1], [w - 0.09, hi], [-w + 0.09, hi], [-w, hi - 0.1], [-w, lo + 0.09], [-w + 0.1, lo], [w - 0.1, lo]]
  const xs = L2 - K.bonnet                                              // windscreen base
  b.loft('gloss', [
    { c: [-L2, 0, 0], r: ring(W - 0.17, y0 + 0.1, yb - 0.34) },
    { c: [-L2 + 0.07, 0, 0], r: ring(W - 0.08, y0 + 0.02, yb - 0.02) },
    { c: [-L2 + 0.5, 0, 0], r: ring(W, y0, yb) },
    { c: [xs - 0.1, 0, 0], r: ring(W, y0, yb) },
    { c: [xs + 0.25, 0, 0], r: ring(W - 0.01, y0, yb - 0.04) },
    { c: [L2 - 0.22, 0, 0], r: ring(W - 0.07, y0 + 0.02, yb - (kind === 'van' ? 0.24 : 0.2)) },
    { c: [L2 - 0.04, 0, 0], r: ring(W - 0.13, y0 + 0.06, yb - 0.34) },
    { c: [L2, 0, 0], r: ring(W - 0.2, y0 + 0.12, yb - 0.42) },
  ], c, { colFn: (i, j) => (j >= 6 ? rgb(0x121314) : c) })
  // greenhouse: glass all round, the roof in body colour
  const gr = (w, yt) => [[w, yb - 0.03], [w - 0.13, yt - 0.06], [w - 0.2, yt], [-w + 0.2, yt], [-w + 0.13, yt - 0.06], [-w, yb - 0.03], [-w + 0.05, yb - 0.06], [w - 0.05, yb - 0.06]]
  const xr0 = -L2 + 0.1, xr1 = xr0 + K.rear, xf1 = xs - K.screen
  const sec = [
    { c: [xr0, 0, 0], r: gr(W - 0.06, yb + 0.05) }, { c: [xr1, 0, 0], r: gr(W - 0.04, K.H) }, { c: [xr1, 0, 0], r: gr(W - 0.04, K.H) },
    { c: [xf1, 0, 0], r: gr(W - 0.04, K.H) }, { c: [xf1, 0, 0], r: gr(W - 0.04, K.H) }, { c: [xs, 0, 0], r: gr(W - 0.05, yb + 0.03) },
  ]
  b.loft('gloss', sec, dark, { colFn: (i, j) => ((i === 2 || i === 3) && (j === 2 || j === 3) ? c : dark) })
  // pillars
  for (const s of [-1, 1]) for (const x of [xr1 + 0.05, (xr1 + xf1) / 2 - 0.1, xf1 - 0.04]) b.beam('gloss.nc', [x, yb - 0.02, s * (W - 0.035)], [x, K.H - 0.05, s * (W - 0.165)], 0.03, 0.07, c)
  // wheels and arches
  for (const x of [-K.wb / 2 - 0.05, K.wb / 2 - 0.05]) for (const s of [-1, 1]) {
    wheel(b, x, s * (W - 0.085), wr, 0.2)
    b.cyl('matte.nc', [x, wr + 0.01, s * (W - 0.3)], [x, wr + 0.01, s * (W + 0.006)], wr + 0.05, wr + 0.05, 14, rgb(0x0b0b0b), { caps: 'ab' })
  }
  // lamps, plates
  for (const s of [-1, 1]) {
    b.box('gloss.nc', L2 - 0.115, yb - 0.3, s * (W - 0.4), 0.1, 0.1, 0.3, rgb(0xdfe4e6))
    b.box('gloss.nc', -L2 + 0.06, yb - 0.2, s * (W - 0.36), 0.08, 0.13, 0.28, rgb(0x7a0f0c))
  }
  b.box('matte.nc', L2 + 0.005, y0 + 0.2, 0, 0.02, 0.11, 0.5, rgb(0xe8e8e2)); b.box('matte.nc', -L2 - 0.005, y0 + 0.36, 0, 0.02, 0.11, 0.5, rgb(0xe8e8e2))
  b.box('matte.nc', L2 - 0.02, y0 + 0.36, 0, 0.06, 0.13, 0.9, rgb(0x101112))                                              // grille
  if (S) { const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, L2, W, o[1] - 0.5, o[1] + K.H) }
}

/** A farm tractor (about 100 hp, cab, big rear wheels). */
export function tractor(b, S, { col = 0x2f5a34, rim = 0xc7b13a } = {}) {
  const c = rgb(col), dk = rgb(0x1d1f20), R = 0.82, r = 0.52
  for (const s of [-1, 1]) { wheel(b, -0.75, s * 0.86, R, 0.46, rim); wheel(b, 1.6, s * 0.8, r, 0.3, rim) }
  b.box('gloss', 1.25, 1.22, 0, 1.75, 0.62, 0.7, c)                                         // bonnet
  b.box('gloss.nc', 2.14, 1.2, 0, 0.06, 0.5, 0.6, dk)                                       // grille
  b.box('matte', 0.9, 0.78, 0, 2.6, 0.36, 0.5, dk)                                          // engine and gearbox
  b.box('gloss.nc', 2.25, 0.74, 0, 0.28, 0.4, 0.9, dk)                                      // front weights
  b.box('matte.nc', 1.6, 0.55, 0, 0.14, 0.14, 1.5, dk)                                      // front axle
  for (const s of [-1, 1]) {
    b.box('gloss', -0.75, 1.78, s * 0.86, 1.5, 0.07, 0.5, c)                                // mudguards
    b.box('gloss.nc', -1.45, 1.5, s * 0.86, 0.07, 0.6, 0.5, c); b.box('gloss.nc', -0.05, 1.5, s * 0.86, 0.07, 0.6, 0.5, c)
    for (const x of [-1.25, 0.28]) b.box('gloss.nc', x, 2.1, s * 0.6, 0.07, 1.4, 0.07, dk)  // cab posts
  }
  b.box('gloss', -0.48, 2.84, 0, 1.75, 0.1, 1.36, rgb(0xd9d6cc))                            // cab roof
  b.box('gloss.nc', -0.48, 2.1, 0, 1.5, 1.38, 1.18, rgb(GLASS))                             // glazing
  b.box('matte.nc', -0.6, 1.35, 0, 1.4, 0.16, 1.2, dk)
  b.cyl('gloss.nc', [0.62, 1.5, 0.3], [0.62, 2.95, 0.3], 0.04, 0.04, 6, rgb(0x2a2a2a), { caps: 'b' })   // exhaust
  b.box('matte.nc', -1.7, 0.7, 0, 0.5, 0.12, 0.9, dk)                                       // hitch and lower links
  if (S) { const o = b.world(0.3, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, 2.1, 1.1, o[1] - 0.5, o[1] + 2.9) }
}

/** A two-axle tipping trailer; drawbar towards +X (hitch at x = L / 2 + 1.3). */
export function trailer(b, S, { col = 0x6b2d22, L = 4.6, load = null } = {}) {
  const c = rgb(col), dk = rgb(0x1d1f20), W = 2.2, y = 1.0
  for (const s of [-1, 1]) for (const x of [-0.5, 0.45]) wheel(b, x - 0.4, s * 0.92, 0.42, 0.26, 0x8a8a84)
  b.box('matte', 0, 0.86, 0, L, 0.16, 1.0, dk)
  b.box('gloss', 0, y + 0.03, 0, L, 0.06, W, c)
  for (const s of [-1, 1]) b.box('gloss', 0, y + 0.42, s * (W / 2 - 0.02), L, 0.8, 0.05, c)
  for (const s of [-1, 1]) b.box('gloss', s * (L / 2 - 0.02), y + 0.42, 0, 0.05, 0.8, W, c)
  for (let x = -L / 2 + 0.5; x < L / 2; x += 0.9) for (const s of [-1, 1]) b.box('gloss.nc', x, y + 0.42, s * (W / 2 + 0.02), 0.06, 0.8, 0.04, mul(c, 0.7))
  b.beam('matte.nc', [L / 2, 0.82, 0.35], [L / 2 + 1.3, 0.7, 0], 0.08, 0.1, dk); b.beam('matte.nc', [L / 2, 0.82, -0.35], [L / 2 + 1.3, 0.7, 0], 0.08, 0.1, dk)
  if (load === 'hay') b.box('matte', 0, y + 0.95, 0, L - 0.3, 0.5, W - 0.2, rgb(0xb09a5a))
  if (load === 'dung') b.box('matte', 0, y + 0.8, 0, L - 0.4, 0.3, W - 0.3, rgb(0x3a2e22))
  if (S) { const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, L / 2, W / 2, o[1] - 0.5, o[1] + 1.9) }
}

/** A log: bark all round, end grain at both ends. From a to b (frame coordinates). */
export function log(b, a, e, r, bark = 0x4a3a2c) {
  b.cyl('wood', a, e, r, r * 0.92, 8, tint('wood', bark), { caps: '' })
  const uv = decalUV('logs'), cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, du = (uv[2] - uv[0]) / 9 * 0.8
  // one log end from the atlas (the middle log of the bottom row)
  const u0 = uv[0] + (uv[2] - uv[0]) * (0.5 / 4.5) - du, v0 = uv[1] + (uv[3] - uv[1]) * (1 / 9) - du
  const d = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], l = Math.hypot(...d), ang = Math.atan2(d[2], d[0])
  void cu; void cv
  if (Math.abs(d[1]) < 0.3 * l) {
    b.sub(e[0], e[1], e[2], ang - Math.PI / 2 + Math.PI, () => b.disc('decal.nc', 0, 0, 0.004, r * 0.92, 8, 0xffffff, [u0, v0, u0 + 2 * du, v0 + 2 * du], true))
    b.sub(a[0], a[1], a[2], ang - Math.PI / 2 + Math.PI, () => b.disc('decal.nc', 0, 0, -0.004, r, 8, 0xffffff, [u0, v0, u0 + 2 * du, v0 + 2 * du]))
  }
}

/** A timber truck: cab, long bed with stanchions, a load of logs. */
export function timberTruck(b, S, { col = 0xd9d9d4, loaded = true } = {}) {
  const c = rgb(col), dk = rgb(0x1d1f20), st = rgb(0x8a1f1a)
  for (const s of [-1, 1]) { wheel(b, 3.6, s * 1.02, 0.52, 0.3, 0x8a8a84); for (const x of [-2.2, -3.5]) { wheel(b, x, s * 0.98, 0.52, 0.3, 0x8a8a84); wheel(b, x, s * 0.66, 0.52, 0.3, 0x8a8a84) } }
  b.box('matte', -0.2, 0.95, 0, 9.4, 0.3, 0.9, dk)                                         // frame
  b.box('gloss', 3.75, 2.0, 0, 2.1, 2.1, 2.45, c)                                          // cab
  b.box('gloss.nc', 4.81, 2.45, 0, 0.03, 0.85, 2.2, rgb(GLASS)); for (const s of [-1, 1]) b.box('gloss.nc', 4.2, 2.45, s * 1.235, 0.9, 0.7, 0.02, rgb(GLASS))
  b.box('matte.nc', 4.82, 1.25, 0, 0.04, 0.5, 2.3, dk)
  b.box('gloss.nc', 2.4, 2.0, 0, 0.12, 2.3, 2.3, st)                                        // headboard
  for (const x of [1.6, -0.6, -2.6, -4.6]) { b.box('gloss.nc', x, 1.14, 0, 0.16, 0.12, 2.5, st); for (const s of [-1, 1]) b.box('gloss.nc', x, 2.0, s * 1.2, 0.1, 1.8, 0.1, st) }
  if (loaded) {
    let k = 0
    for (let row = 0; row < 4; row++) for (let i = 0; i < 6 - (row % 2); i++, k++) {
      const z = -0.95 + (i + (row % 2) * 0.5) * 0.38, y = 1.4 + row * 0.33
      log(b, [-4.9 + (k % 3) * 0.12, y, z], [2.1 - (k % 2) * 0.2, y, z], 0.19, (k % 3) ? 0x4a3a2c : 0x5a4634)
    }
  }
  if (S) { const o = b.world(0, 0, 0); rectColliders(S.colliders, o[0], o[2], b.heading, 4.9, 1.25, o[1] - 0.5, o[1] + 3) }
}
