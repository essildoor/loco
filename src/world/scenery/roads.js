// Roads as ribbons draped on the terrain: a smoothed profile (roads do not follow every bump), always a little above
// the ground under their whole width, with sloping verges that hide the difference.
import { rgb, mul, mix } from './kit.js'
import { tint } from './materials.js'
import { sampleRoad } from './layout.js'

/**
 * Heights for a sampled road: y per sample = the ground under centre and edges, smoothed along the road, never below
 * the real ground. fix: { start: y, end: y } pins an end to a given height (a level crossing) and blends over `blend` m.
 */
export function drape(samples, gh, width, { lift = 0.1, win = 5, fix = null, blend = 16 } = {}) {
  const n = samples.length, raw = new Float64Array(n), sm = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = samples[i], rx = -s.tz, rz = s.tx, w = width / 2
    raw[i] = Math.max(gh(s.x, s.z), gh(s.x + rx * w, s.z + rz * w), gh(s.x - rx * w, s.z - rz * w))
  }
  for (let i = 0; i < n; i++) {
    let a = 0, c = 0
    for (let k = -win; k <= win; k++) { const j = Math.max(0, Math.min(n - 1, i + k)), wt = win + 1 - Math.abs(k); a += raw[j] * wt; c += wt }
    sm[i] = Math.max(a / c, raw[i]) + lift
  }
  if (fix) {
    const L = samples[n - 1].d
    for (let i = 0; i < n; i++) {
      const d = samples[i].d
      if (fix.start !== undefined && d < blend) { const t = d / blend, e = t * t * (3 - 2 * t); sm[i] = fix.start + (sm[i] - fix.start) * e }
      if (fix.end !== undefined && L - d < blend) { const t = (L - d) / blend, e = t * t * (3 - 2 * t); sm[i] = fix.end + (sm[i] - fix.end) * e }
    }
  }
  for (let i = 0; i < n; i++) samples[i].y = sm[i]
  return samples
}

/**
 * Sweep a cross-section along samples [{x, y, z, tx, tz, d}] (world). profile: [[offset to the right, dy, colour?]...]
 * from left to right; every profile segment is a flat strip. Call inside b.at(0, 0, 0, 0, ...) (world coordinates).
 */
export function ribbon(b, key, samples, profile, { col = 0xffffff, uScale = 1, i0 = 0, i1 = samples.length - 1 } = {}) {
  const B = b.buf(key), np = profile.length, c0 = typeof col === 'number' ? rgb(col) : col
  for (let j = 0; j + 1 < np; j++) {
    const pa = profile[j], pb = profile[j + 1], ca = pa[2] ?? c0, cb = pb[2] ?? c0
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l   // strip normal in (right, up)
    B.need((i1 - i0 + 1) * 2, (i1 - i0) * 6)
    const base = B.n
    for (let i = i0; i <= i1; i++) {
      const s = samples[i], rx = -s.tz, rz = s.tx
      b.vert(B, s.x + rx * pa[0], s.y + pa[1], s.z + rz * pa[0], rx * nx, ny, rz * nx, pa[0] * uScale, s.d, ca[0], ca[1], ca[2])
      b.vert(B, s.x + rx * pb[0], s.y + pb[1], s.z + rz * pb[0], rx * nx, ny, rz * nx, pb[0] * uScale, s.d, cb[0], cb[1], cb[2])
    }
    for (let i = 0; i < i1 - i0; i++) {
      const a = base + i * 2, bb = a + 1, d = a + 2, c = a + 3
      B.i[B.ni++] = a; B.i[B.ni++] = bb; B.i[B.ni++] = c; B.i[B.ni++] = a; B.i[B.ni++] = c; B.i[B.ni++] = d
    }
  }
}

const VERGE = tint('gravel', 0x6b6a45), VERGE_LOW = tint('gravel', 0x5c6238)

/** Build one road of the network into batch b (world frame). Returns its draped samples. */
export function buildRoad(b, r, gh, opt = {}) {
  const s = drape(sampleRoad(r, 2), gh, r.width, opt)
  const w = r.width / 2
  if (r.kind === 'street' || r.kind === 'lane') {
    const k = r.kind === 'street' ? 1 : 0.92, ac = tint('asphalt', 0x55575a, k), edge = tint('asphalt', 0x4c4d4a, k)
    ribbon(b, 'asphalt', s, [[-w, 0, edge], [-w + 0.5, 0.012, ac], [0, 0.035, ac], [w - 0.5, 0.012, ac], [w, 0, edge]])
    ribbon(b, 'gravel', s, [[-w - 1.3, -0.5, VERGE_LOW], [-w - 0.45, -0.03, VERGE], [-w, 0.0, tint('gravel', 0x77746a)]])
    ribbon(b, 'gravel', s, [[w, 0.0, tint('gravel', 0x77746a)], [w + 0.45, -0.03, VERGE], [w + 1.3, -0.5, VERGE_LOW]])
    if (r.kind === 'street') {
      // centre line: 3 m dashes, 6 m gaps
      const white = rgb(0xdedcd2)
      for (let i = 1; i + 2 < s.length; i += 5) ribbon(b, 'mark', s, [[-0.06, 0.037, white], [0.06, 0.037, white]], { i0: i, i1: Math.min(s.length - 1, i + 2) })
    }
  } else if (r.kind === 'track') {
    // two wheel tracks of gravel, grass in the middle and on the shoulders
    const g = tint('gravel', 0x8a8474), gm = tint('gravel', 0x6f7044), ge = tint('gravel', 0x62663c)
    ribbon(b, 'gravel', s, [[-w - 0.9, -0.4, VERGE_LOW], [-w, 0, ge], [-w + 0.25, 0.01, g], [-0.55, 0.0, g], [-0.3, 0.04, gm], [0.3, 0.04, gm], [0.55, 0.0, g], [w - 0.25, 0.01, g], [w, 0, ge], [w + 0.9, -0.4, VERGE_LOW]])
  } else {
    const g = tint('gravel', 0x8f887a)
    ribbon(b, 'gravel', s, [[-w - 0.5, -0.25, VERGE_LOW], [-w, 0, mix(g, VERGE, 0.6)], [0, 0.02, g], [w, 0, mix(g, VERGE, 0.6)], [w + 0.5, -0.25, VERGE_LOW]])
  }
  void mul
  return s
}

/** A raised pavement along a road's side (side = +1 right of its direction), from sample i0 to i1. */
export function pavement(b, s, halfWidth, side, i0, i1, width = 1.6) {
  const c = tint('cobble', 0x8b8880), kerb = tint('stone', 0xa5a39b)
  const a = side * halfWidth, o = side * (halfWidth + width)
  const prof = side > 0 ? [[a, 0.0, kerb], [a, 0.13, kerb]] : [[a, 0.13, kerb], [a, 0.0, kerb]]
  ribbon(b, 'stone.nc', s, prof, { i0, i1 })
  ribbon(b, 'cobble.nc', s, side > 0 ? [[a, 0.13, c], [o, 0.13, c]] : [[o, 0.13, c], [a, 0.13, c]], { i0, i1 })
  ribbon(b, 'cobble.nc', s, side > 0 ? [[o, 0.13, c], [o + 0.4, -0.2, c]] : [[o - 0.4, -0.2, c], [o, 0.13, c]], { i0, i1 })
}
