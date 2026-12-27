// Farm animals as static, proportioned low-poly models: cattle (Simmental with a patched hide, or Brown Swiss),
// sheep. Frame: +X = the way the animal faces, origin on the ground under its middle.
import { rgb, mul } from './kit.js'
import { decalUV } from './materials.js'

const ring = (rz, ry, n = 8, sq = 0.82) => Array.from({ length: n }, (_, k) => {
  const t = k / n * Math.PI * 2 - Math.PI / 2, c = Math.cos(t), s = Math.sin(t)      // starts under the belly (the hide's seam)
  // a squarish ellipse: animals are slab-sided
  const e = (v) => Math.sign(v) * Math.pow(Math.abs(v), sq)
  return [rz * e(c), ry * e(s)]
})
/** Sections along a spine in the XY plane: pts [[x, y, rz, ry]]. */
function spine(pts, n = 8) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1
    return { c: [p[0], p[1], 0], r: ring(p[2], p[3], n), ax: [0, 0, 1], ay: [-dy / l, dx / l, 0] }
  })
}

/**
 * A cow. pose: 'stand' | 'graze' | 'look' (head turned up). breed: 'simmental' | 'brown'. k = size factor, seed for
 * the patch pattern.
 */
export function cow(b, { pose = 'stand', breed = 'simmental', k = 1, seed = 0 } = {}) {
  const H = decalUV(breed === 'brown' ? 'hideBrown' : 'hide'), W = decalUV('white')
  // a different window of the hide for every animal
  const f = (seed * 0.37) % 0.45, uv = breed === 'brown' ? H : [H[0] + (H[2] - H[0]) * f, H[1], H[0] + (H[2] - H[0]) * (f + 0.5), H[3]]
  const tone = breed === 'brown' ? [0.95 + 0.2 * ((seed * 0.61) % 1), 0.92 + 0.15 * ((seed * 0.61) % 1), 0.9] : [1, 1, 1]
  const white = breed === 'brown' ? mul(rgb(0x8f7a62), 0.9) : rgb(0xd9d0bd), muzzle = rgb(breed === 'brown' ? 0x4a4038 : 0xc9a79a), hoof = rgb(0x2a241e)
  b.sub(0, 0, 0, 0, () => {
    const S = (v) => v * k
    // barrel
    b.loft('decal', spine([[-1.06, 1.2, 0.15, 0.2], [-0.93, 1.11, 0.31, 0.37], [-0.5, 0.99, 0.43, 0.49], [0.1, 0.96, 0.41, 0.5], [0.55, 1.0, 0.34, 0.47], [0.82, 1.06, 0.23, 0.38]].map(p => p.map(S))), tone, { uv })
    // neck and head
    const neck = pose === 'graze' ? [[0.76, 1.02, 0.22, 0.34], [1.05, 0.78, 0.17, 0.25], [1.24, 0.5, 0.14, 0.18]]
      : pose === 'look' ? [[0.76, 1.08, 0.22, 0.34], [1.04, 1.3, 0.17, 0.25], [1.2, 1.5, 0.14, 0.18]]
        : [[0.76, 1.06, 0.22, 0.34], [1.08, 1.2, 0.17, 0.25], [1.3, 1.3, 0.14, 0.18]]
    b.loft('decal', spine(neck.map(p => p.map(S))), tone, { uv: [uv[0], uv[1], uv[0] + (uv[2] - uv[0]) * 0.3, uv[3]], cap: false })
    // the head: poll, broad forehead with the eyes, long face, wide muzzle. From (x, y) at the poll to the nose
    const [h0, h1] = pose === 'graze' ? [[1.2, 0.58], [1.45, 0.1]] : pose === 'look' ? [[1.16, 1.5], [1.7, 1.46]] : [[1.26, 1.32], [1.73, 1.05]]
    const hx = h1[0] - h0[0], hy = h1[1] - h0[1], hl = Math.hypot(hx, hy), ux = hx / hl, uy = hy / hl, nx = -uy, ny = ux     // n = towards the top of the skull
    const at = (t, up = 0) => [h0[0] + hx * t + nx * up, h0[1] + hy * t + ny * up]
    const brown = breed === 'brown', face = brown ? mul(rgb(0x7d6a55), tone[0]) : white, ringC = brown ? rgb(0xc2b49c) : white, nose = brown ? rgb(0x2e2824) : muzzle
    const hd = [[0, 0.125, 0.15], [0.2, 0.152, 0.176], [0.46, 0.128, 0.15], [0.74, 0.108, 0.118], [0.93, 0.104, 0.1], [1.0, 0.09, 0.082]].map(([t, rz, ry]) => [...at(t, t < 0.5 ? 0 : -0.012), rz, ry])
    b.loft('decal', spine(hd.map(p => p.map(S))), face, { uv: W, cols: [face, face, face, ringC, nose, nose] })
    // eyes, ears (out to the sides below the poll), short horns on most
    const earC = brown ? mul(rgb(0x5a4a3c), tone[0]) : rgb(0x8c4a22), eye = rgb(0x0c0a08), horn = rgb(0xb9b09a)
    const turn = Math.atan2(uy, ux)
    for (const s of [-1, 1]) {
      const e = at(0.24, 0.07), r = at(0.03, 0.05)
      b.box('gloss.nc', S(e[0]), S(e[1]), s * S(0.142), S(0.045), S(0.035), S(0.02), eye)
      b.sub(S(r[0]), S(r[1]), s * S(0.2), 0, () => {
        b.box('matte.nc', 0, 0, s * S(0.05), S(0.075), S(0.03), S(0.19), earC, { ry: s * 0.35 })
        b.box('matte.nc', S(0.012), S(0.004), s * S(0.05), S(0.045), S(0.03), S(0.13), rgb(0xcfae9c), { ry: s * 0.35 })
      })
      if (seed % 4 !== 1) { const a = at(-0.02, 0.13), c = at(0.03, 0.25); b.cyl('matte.nc', [S(a[0]), S(a[1]), s * S(0.085)], [S(c[0]), S(c[1]), s * S(0.2)], S(0.024), S(0.008), 5, horn, { caps: '', cols: [horn, rgb(0x3a342c)] }) }
    }
    void turn
    // legs: upper (in the hide) and lower (white socks), hooves
    const upper = breed === 'brown' ? mul(rgb(0x8f7a62), 0.95) : rgb(0x8c4a22)
    for (const [x, front] of [[0.56, true], [-0.8, false]]) for (const s of [-1, 1]) {
      const z = s * S(0.22), xx = S(x)
      b.cyl('matte.nc', [xx + (front ? 0 : S(0.08)), S(1.0), z], [xx, S(0.46), z], S(front ? 0.13 : 0.17), S(0.075), 6, upper, { caps: '', cols: [upper, white] })
      b.cyl('matte.nc', [xx, S(0.46), z], [xx + (front ? 0 : S(-0.03)), S(0.08), z], S(0.072), S(0.058), 6, white, { caps: '' })
      b.cyl('matte.nc', [xx + (front ? 0 : S(-0.03)), S(0.08), z], [xx + (front ? 0.01 : S(-0.02)), 0, z], S(0.066), S(0.075), 6, hoof, { caps: 'b' })
    }
    // udder, tail
    b.box('matte.nc', S(-0.52), S(0.53), 0, S(0.34), S(0.2), S(0.3), rgb(0xd0a79a))
    b.cyl('matte.nc', [S(-1.03), S(1.24), 0], [S(-1.1), S(0.62), 0], S(0.022), S(0.016), 4, white, { caps: '' })
    b.cyl('matte.nc', [S(-1.1), S(0.62), 0], [S(-1.1), S(0.42), 0], S(0.035), S(0.02), 4, rgb(0x3a2a1e), { caps: '' })
  })
}

/** A sheep (or, with goat = true, a goat: leaner, coloured, with horns). */
export function sheep(b, { pose = 'stand', k = 1, goat = false, col = null } = {}) {
  const wool = rgb(col ?? (goat ? 0x8a7a66 : 0xcfc7b4)), face = rgb(goat ? 0x6a5a4a : 0x2a2622), S = (v) => v * k
  const fat = goat ? 0.8 : 1
  b.loft('matte', spine([[-0.56, 0.62, 0.12, 0.15], [-0.42, 0.59, 0.22 * fat, 0.25 * fat], [0, 0.57, 0.26 * fat, 0.28 * fat], [0.36, 0.59, 0.22 * fat, 0.26 * fat], [0.52, 0.63, 0.14, 0.18]].map(p => p.map(S)), 7), wool)
  const hd = pose === 'graze' ? [[0.46, 0.58, 0.1, 0.12], [0.62, 0.34, 0.075, 0.09], [0.7, 0.14, 0.05, 0.055]] : [[0.46, 0.64, 0.1, 0.12], [0.64, 0.76, 0.075, 0.09], [0.8, 0.72, 0.05, 0.055]]
  b.loft('matte.nc', spine(hd.map(p => p.map(S)), 6), face, { cols: [wool, face, face] })
  for (const x of [0.32, -0.36]) for (const s of [-1, 1]) b.cyl('matte.nc', [S(x), S(0.45), s * S(0.12)], [S(x), 0, s * S(0.12)], S(0.045), S(0.03), 5, face, { caps: '' })
  if (goat) for (const s of [-1, 1]) b.cyl('matte.nc', [S(hd[1][0] - 0.04), S(hd[1][1] + 0.08), s * S(0.04)], [S(hd[1][0] - 0.16), S(hd[1][1] + 0.24), s * S(0.07)], S(0.018), S(0.006), 4, rgb(0x3a342c), { caps: '' })
}

/** A small herd inside a rectangle [u0, u1, v0, v1] of frame F, standing on the ground. kind: 'cow' | 'sheep' | 'goat'. */
export function herd(S, F, [u0, u1, v0, v1], n, { kind = 'cow', breed = 'simmental', cluster = 0.5 } = {}) {
  const { b, rnd } = S, placed = []
  // a loose group round a centre, a few stragglers
  const cu = u0 + (u1 - u0) * (0.3 + 0.4 * rnd()), cv = v0 + (v1 - v0) * (0.3 + 0.4 * rnd())
  for (let i = 0, guard = 0; i < n && guard < n * 30; guard++) {
    const loose = rnd() > cluster
    const u = loose ? rnd.range(u0 + 2, u1 - 2) : Math.max(u0 + 2, Math.min(u1 - 2, cu + (rnd() + rnd() - 1) * (u1 - u0) * 0.3))
    const v = loose ? rnd.range(v0 + 2, v1 - 2) : Math.max(v0 + 2, Math.min(v1 - 2, cv + (rnd() + rnd() - 1) * (v1 - v0) * 0.3))
    if (placed.some(p => Math.hypot(p[0] - u, p[1] - v) < (kind === 'cow' ? 3.2 : 1.6))) continue
    placed.push([u, v]); i++
    const w = F.p(u, v), hd = rnd() * Math.PI * 2, pose = rnd() < 0.6 ? 'graze' : rnd() < 0.7 ? 'stand' : 'look'
    S.put(w[0], w[1], hd, () => kind === 'cow' ? cow(b, { pose, breed, k: rnd.range(0.92, 1.06), seed: i * 7 + guard }) : sheep(b, { pose: pose === 'look' ? 'stand' : pose, k: rnd.range(0.9, 1.1), goat: kind === 'goat', col: kind === 'goat' ? rnd.pick([0x8a7a66, 0xd8d2c4, 0x4a4038, 0xa58a6a]) : rnd.pick([0xcfc7b4, 0xd6d0c0, 0xc4baa4, 0x3a342e]) }))
  }
}
