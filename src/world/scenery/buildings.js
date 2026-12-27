// The house kit: walls with real openings (reveals, frames, glass, sills, shutters), gable roofs with overhang, ridge
// tiles, bargeboards, purlin ends and gutters, balconies, chimneys, woodpiles. One function, many parameters, so that
// no two houses are alike. Everything is written into the site's Batch; a plain stand-in goes into the site's far
// Batch (S.lod), a walking collider into S.colliders.
//
// Frames: a building's local origin is the middle of its footprint at ground-floor level; the ridge runs along Z, the
// front gable looks towards +Z. A wall is authored in "wall space": x to the right seen from outside, y up, z out.
import { rgb, mul, mix, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'

const D2R = Math.PI / 180
export const PLASTER = [0xf1eee4, 0xece4cf, 0xe6d6ae, 0xdedbd0, 0xe9d3c0, 0xf3f1ec, 0xe3dcc4]
export const TIMBER = [0x3b2a1e, 0x4e3524, 0x2c221b, 0x5c4630, 0x675d50, 0x44301f]
export const ROOFS = [0x8a5a44, 0x7c4d3a, 0x6b5648, 0x5a4b42, 0x8f6650, 0x4d4744]
export const SHUTTER = [0x2f4a36, 0x6b2a22, 0x3d2b1f, 0x2e4257, 0x4d4d3a, 0x6f3a26, 0x2f4a36]
const FRAME_WHITE = 0xe9e5da, ZINC = 0x7d8284, CONCRETE = 0x9a968c

// ---------------------------------------------------------------------------------------------------------------
/**
 * A wall W x H in wall space with rectangular (or round-arched) holes. ops: [{x, y, w, h, arch}].
 * colAt(y) gives the vertex colour at a height (wall foot weathering, shade under the eaves); lines = extra heights
 * where the colour bends.
 */
export function wall(b, key, W, H, ops, colAt, { lines = [], uo = 0, vo = 0, swap = false } = {}) {
  const xs = [0, W], ys = [0, H]
  for (const o of ops) { xs.push(o.x, o.x + o.w); ys.push(o.y, o.y + o.h) }
  for (const l of lines) if (l > 0.01 && l < H - 0.01) ys.push(l)
  const uniq = (a, hi) => [...new Set(a.map(v => Math.min(hi, Math.max(0, +v.toFixed(4)))))].sort((p, q) => p - q)
  const X = uniq(xs, W), Y = uniq(ys, H)
  const hole = (x, y) => ops.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)
  for (let j = 0; j + 1 < Y.length; j++) {
    const y0 = Y[j], y1 = Y[j + 1], c0 = colAt(y0), c1 = colAt(y1), ym = (y0 + y1) / 2
    let start = -1
    for (let i = 0; i + 1 <= X.length; i++) {
      const solid = i + 1 < X.length && !hole((X[i] + X[i + 1]) / 2, ym)
      if (solid && start < 0) start = i
      if (!solid && start >= 0) {
        const x0 = X[start], x1 = X[i]
        b.quad(key, [x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [c0, c0, c1, c1], { uv: [x0 + uo, y0 + vo, x1 + uo, y1 + vo], swap })
        start = -1
      }
    }
  }
  for (const o of ops) if (o.arch) {      // the two spandrels beside the arch
    const r = o.w / 2, cx = o.x + r, ys_ = o.y + o.h - r, top = o.y + o.h, n = 6, c = colAt(top - r / 2)
    for (let k = 0; k < n; k++) {
      const t0 = k / n * Math.PI / 2, t1 = (k + 1) / n * Math.PI / 2
      const p = (t, s) => [cx - s * r * Math.cos(t), ys_ + r * Math.sin(t), 0], uv = (q) => [q[0] + uo, q[1] + vo]
      const TL = [o.x, top, 0], TR = [o.x + o.w, top, 0], a0 = p(t0, 1), a1 = p(t1, 1), b0 = p(t0, -1), b1 = p(t1, -1)
      b.tri(key, TL, a0, a1, c, [uv(TL), uv(a0), uv(a1)]); b.tri(key, TR, b1, b0, c, [uv(TR), uv(b1), uv(b0)])
    }
  }
}

/**
 * What fills a window opening (wall space). st: { reveal, key, col (the wall's, for the reveal), frame (colour),
 * shutters (colour | null), lit (bool), flowers (bool), sill ('stone' | 'wood'), bars (bool) }
 */
export function windowFill(b, o, st) {
  const r = st.reveal ?? 0.14, x0 = o.x, x1 = o.x + o.w, y0 = o.y, y1 = o.y + o.h, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const rc = mul(st.col, 0.78), fw = 0.06, fz = -r + 0.03, fc = rgb(st.frame ?? FRAME_WHITE)
  const glass = st.lit ? 'glassLit' : 'glass'
  if (r > 0.02) {
    const yTop = o.arch ? y1 - o.w / 2 : y1
    b.quad(st.key + '.nc', [x0, y0, 0], [x0, y0, -r], [x0, yTop, -r], [x0, yTop, 0], rc)
    b.quad(st.key + '.nc', [x1, y0, -r], [x1, y0, 0], [x1, yTop, 0], [x1, yTop, -r], rc)
    b.quad(st.key + '.nc', [x0, y0, 0], [x1, y0, 0], [x1, y0, -r], [x0, y0, -r], rc)
    if (!o.arch) b.quad(st.key + '.nc', [x0, y1, -r], [x1, y1, -r], [x1, y1, 0], [x0, y1, 0], mul(rc, 0.8))
    else {
      const R = o.w / 2, n = 10
      for (let k = 0; k < n; k++) {
        const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n
        const p0 = [cx - R * Math.cos(t0), yTop + R * Math.sin(t0)], p1 = [cx - R * Math.cos(t1), yTop + R * Math.sin(t1)]
        b.quad(st.key + '.nc', [p0[0], p0[1], -r], [p1[0], p1[1], -r], [p1[0], p1[1], 0], [p0[0], p0[1], 0], mul(rc, 0.85))
      }
    }
  }
  if (o.arch) {
    const R = o.w / 2, ys_ = y1 - R, n = 10, gz = -r + 0.012
    b.quad(glass, [x0, y0, gz], [x1, y0, gz], [x1, ys_, gz], [x0, ys_, gz])
    for (let k = 0; k < n; k++) { const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n; b.tri(glass, [cx, ys_, gz], [cx + R * Math.cos(t0), ys_ + R * Math.sin(t0), gz], [cx + R * Math.cos(t1), ys_ + R * Math.sin(t1), gz]) }
    // lead-light bars
    b.box('matte.nc', cx, (y0 + ys_ + R) / 2, fz, 0.05, o.h, 0.04, rgb(0x2a2a2a), { skip: 'z' })
    for (let y = y0 + 0.7; y < ys_ + 0.2; y += 0.8) b.box('matte.nc', cx, y, fz, o.w, 0.04, 0.03, rgb(0x2a2a2a), { skip: 'z' })
    b.box('stone.nc', cx, y0 - 0.04, -r / 2 + 0.04, o.w + 0.16, 0.08, r + 0.1, tint('stone', 0xa9a59a))
    return
  }
  b.quad(glass, [x0, y0, -r + 0.012], [x1, y0, -r + 0.012], [x1, y1, -r + 0.012], [x0, y1, -r + 0.012])
  // frame, mullion, transom
  const F = 'matte.nc', sk = { skip: 'z' }
  b.box(F, x0 + fw / 2, cy, fz, fw, o.h, 0.05, fc, sk); b.box(F, x1 - fw / 2, cy, fz, fw, o.h, 0.05, fc, sk)
  b.box(F, cx, y1 - fw / 2, fz, o.w - 2 * fw, fw, 0.05, fc, sk); b.box(F, cx, y0 + fw / 2, fz, o.w - 2 * fw, fw, 0.05, fc, sk)
  if (st.bars !== false) {
    if (o.w > 0.7) b.box(F, cx, cy, fz, 0.05, o.h - 2 * fw, 0.04, fc, sk)
    if (o.h > 1.05) b.box(F, cx, y0 + o.h * 0.7, fz, o.w - 2 * fw, 0.04, 0.035, fc, sk)
  }
  // sill
  if (st.sill === 'wood') b.box('wood.nc', cx, y0 - 0.03, -r / 2 + 0.04, o.w + 0.14, 0.05, r + 0.1, st.woodCol ?? tint('wood', 0x4a3424), { grain: 0 })
  else b.box('matte.nc', cx, y0 - 0.03, -r / 2 + 0.035, o.w + 0.1, 0.06, r + 0.09, rgb(0xb5b1a6))
  if (st.shutters != null) {
    const sw = o.w / 2 - 0.005, sc = rgb(st.shutters), bc = mul(sc, 0.8)
    for (const s of [-1, 1]) {
      const x = s < 0 ? x0 - sw / 2 - 0.015 : x1 + sw / 2 + 0.015
      b.box(F, x, cy, 0.028, sw, o.h + 0.05, 0.036, sc, sk)
      b.box(F, x, y0 + o.h * 0.2, 0.055, sw - 0.06, 0.08, 0.02, bc, sk); b.box(F, x, y0 + o.h * 0.8, 0.055, sw - 0.06, 0.08, 0.02, bc, sk)
    }
  }
  if (st.flowers) flowerBox(b, cx, y0 + 0.02, 0.13, o.w * 0.95, st.rnd)
}

/** A window box with what is left of the geraniums in late October. */
export function flowerBox(b, cx, y, z, w, rnd) {
  b.box('matte.nc', cx, y + 0.08, z, w, 0.16, 0.18, rgb(0x3f2c1d), { skip: 'y' })
  const n = Math.max(2, Math.round(w / 0.22))
  for (let k = 0; k < n; k++) {
    const t = rnd ? rnd() : 0.5, col = t < 0.45 ? 0x5a4a2a : t < 0.8 ? 0x6a3a2a : 0x4f5530
    b.box('matte.nc', cx - w / 2 + (k + 0.5) * w / n, y + 0.2 + 0.05 * t, z + 0.02, w / n * 0.9, 0.12 + 0.1 * t, 0.22, rgb(col), { skip: 'y', ry: t })
  }
}

/** A door in its opening. kind: 'house' | 'balcony' | 'garage' | 'barn' | 'church'. */
export function doorFill(b, o, st) {
  const r = st.reveal ?? 0.2, x0 = o.x, x1 = o.x + o.w, y0 = o.y, y1 = o.y + o.h, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rc = mul(st.col, 0.75)
  const kind = st.kind || 'house', wk = st.key + '.nc'
  if (r > 0.02) {
    const yTop = o.arch ? y1 - o.w / 2 : y1
    b.quad(wk, [x0, y0, 0], [x0, y0, -r], [x0, yTop, -r], [x0, yTop, 0], rc)
    b.quad(wk, [x1, y0, -r], [x1, y0, 0], [x1, yTop, 0], [x1, yTop, -r], rc)
    if (!o.arch) b.quad(wk, [x0, y1, -r], [x1, y1, -r], [x1, y1, 0], [x0, y1, 0], mul(rc, 0.8))
    b.quad('matte.nc', [x0, y0 + 0.01, 0], [x1, y0 + 0.01, 0], [x1, y0 + 0.01, -r], [x0, y0 + 0.01, -r], rgb(0x8c887e))
  }
  const dc = st.doorCol ?? tint('wood', 0x4a3020)
  if (kind === 'balcony') {
    const fc = rgb(st.frame ?? FRAME_WHITE), fz = -r + 0.03
    b.quad(st.lit ? 'glassLit' : 'glass', [x0, y0, -r + 0.012], [x1, y0, -r + 0.012], [x1, y1, -r + 0.012], [x0, y1, -r + 0.012])
    for (const x of [x0 + 0.035, x1 - 0.035]) b.box('matte.nc', x, cy, fz, 0.07, o.h, 0.05, fc, { skip: 'z' })
    b.box('matte.nc', cx, y1 - 0.035, fz, o.w, 0.07, 0.05, fc, { skip: 'z' }); b.box('matte.nc', cx, y0 + 0.1, fz, o.w, 0.2, 0.05, fc, { skip: 'z' })
    return
  }
  if (kind === 'garage' || kind === 'barn') {
    // boarded leaves; a barn door has a frame of battens and a Z brace
    b.quad('wood', [x0, y0, -r + 0.02], [x1, y0, -r + 0.02], [x1, y1, -r + 0.02], [x0, y1, -r + 0.02], dc, { swap: kind === 'garage' })
    const bc = mul(dc, 0.7)
    if (kind === 'barn') {
      for (const y of [y0 + 0.25, y1 - 0.25]) b.box('wood.nc', cx, y, -r + 0.045, o.w - 0.1, 0.14, 0.04, bc, { grain: 0, skip: 'z' })
      b.box('wood.nc', cx, cy, -r + 0.045, 0.1, o.h, 0.045, bc, { skip: 'z' })
    } else for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.52) b.box('matte.nc', cx, y, -r + 0.03, o.w - 0.04, 0.025, 0.02, mul(dc, 0.25), { skip: 'z' })
    return
  }
  if (o.arch) {
    const R = o.w / 2, ys_ = y1 - R, n = 8, z = -r + 0.03
    b.quad('wood', [x0, y0, z], [x1, y0, z], [x1, ys_, z], [x0, ys_, z], dc)
    for (let k = 0; k < n; k++) { const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n; b.tri('wood', [cx, ys_, z], [cx + R * Math.cos(t0), ys_ + R * Math.sin(t0), z], [cx + R * Math.cos(t1), ys_ + R * Math.sin(t1), z], dc) }
    for (let k = 0; k < n; k++) {
      const t0 = Math.PI * k / n, t1 = Math.PI * (k + 1) / n, p0 = [cx - R * Math.cos(t0), ys_ + R * Math.sin(t0)], p1 = [cx - R * Math.cos(t1), ys_ + R * Math.sin(t1)]
      b.quad(wk, [p0[0], p0[1], -r], [p1[0], p1[1], -r], [p1[0], p1[1], 0], [p0[0], p0[1], 0], mul(rc, 0.85))
    }
    b.box('matte.nc', cx, (y0 + ys_) / 2, z + 0.02, 0.05, ys_ - y0, 0.03, mul(dc, 0.5), { skip: 'z' })
    for (const s of [-1, 1]) b.box('gloss.nc', cx + s * 0.12, y0 + 1.05, z + 0.04, 0.03, 0.16, 0.04, rgb(0x2a2a2a))
    return
  }
  // a framed house door with a small light in it
  const z = -r + 0.03
  b.box('wood.nc', cx, cy - 0.02, z, o.w - 0.12, o.h - 0.1, 0.05, dc, { skip: 'z' })
  const fc = mul(dc, 0.62)
  for (const x of [x0 + 0.04, x1 - 0.04]) b.box('wood.nc', x, cy, z + 0.01, 0.08, o.h, 0.07, fc, { skip: 'z' })
  b.box('wood.nc', cx, y1 - 0.04, z + 0.01, o.w, 0.08, 0.07, fc, { grain: 0, skip: 'z' })
  b.box('wood.nc', cx, y0 + 0.5, z + 0.03, o.w - 0.34, 0.6, 0.02, mul(dc, 0.82), { skip: 'z' })      // lower panel
  b.quad(st.lit ? 'glassLit' : 'glass', [cx - 0.2, y0 + 1.25, z + 0.03], [cx + 0.2, y0 + 1.25, z + 0.03], [cx + 0.2, y0 + 1.75, z + 0.03], [cx - 0.2, y0 + 1.75, z + 0.03])
  b.box('gloss.nc', x1 - 0.2, y0 + 1.02, z + 0.06, 0.03, 0.12, 0.05, rgb(0x9a8a5a))
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * A gable roof over a w x d box whose wall tops are at height H; ridge along Z. Returns { yRidge, ySurf(x) }.
 * o: { pitch (deg), oe (eaves overhang), og (gable overhang), key ('roof' | 'shingle'), col, wood (tint), th,
 *      gutters (bool), purlins (bool), ridgeCol }
 */
export function gableRoof(b, w, d, H, o) {
  const p = o.pitch * D2R, t = Math.tan(p), oe = o.oe ?? 0.7, og = o.og ?? 0.7, th = (o.th ?? 0.16) / Math.cos(p)
  const run = w / 2 + oe, yE = H - oe * t, yR = H + (w / 2) * t, L = d + 2 * og, z0 = -L / 2, z1 = L / 2
  const key = o.key || 'roof', col = o.col, wc = o.wood ?? tint('wood', 0x3b2a1e), wd = mul(wc, 0.75)
  for (const s of [-1, 1]) {
    const xe = s * run
    // tiles: u along the ridge, v up the slope
    const a = [xe, yE + th, s > 0 ? z1 : z0], bb = [xe, yE + th, s > 0 ? z0 : z1], c = [0, yR + th, s > 0 ? z0 : z1], dd = [0, yR + th, s > 0 ? z1 : z0]
    b.quad(key, a, bb, c, dd, col)
    // soffit (boards run up the slope), eaves fascia
    b.quad('wood.nc', bb.map((v, i) => i === 1 ? yE : v), a.map((v, i) => i === 1 ? yE : v), [0, yR, s > 0 ? z1 : z0], [0, yR, s > 0 ? z0 : z1], wd, { swap: false })
    b.quad('wood.nc', [xe, yE, s > 0 ? z1 : z0], [xe, yE, s > 0 ? z0 : z1], [xe, yE + th, s > 0 ? z0 : z1], [xe, yE + th, s > 0 ? z1 : z0], wc, { swap: true })
    // bargeboards at both gable ends
    for (const z of [z0 - 0.02, z1 + 0.02]) b.beam('wood.nc', [0, yR + th / 2 - 0.02, z], [xe, yE + th / 2 - 0.02, z], 0.045, (th + 0.1) * Math.cos(p), wc)
    if (o.gutters !== false) {
      const gc = rgb(o.gutterCol ?? ZINC), gx = xe + s * 0.075, gy = yE + th * 0.35
      b.cyl('gloss.nc', [gx, gy, z0 + 0.05], [gx, gy, z1 - 0.05], 0.065, 0.065, 6, gc, { caps: 'ab' })
      // downpipe at one end
      const zp = (s > 0 ? 1 : -1) * (d / 2 - 0.25), wx = s * (w / 2 + 0.07)
      b.cyl('gloss.nc', [gx, gy - 0.03, zp], [wx, H - oe * t - 0.45 - oe * 0.3, zp], 0.042, 0.042, 5, gc, { caps: '' })
      b.cyl('gloss.nc', [wx, H - oe * t - 0.45 - oe * 0.3, zp], [wx, 0.05 - (o.plinth ?? 0), zp], 0.042, 0.042, 5, gc, { caps: '' })
    }
  }
  // ridge tiles
  const rc = o.ridgeCol ?? mul(col, 0.8)
  b.cyl(key + '.nc', [0, yR + th + 0.02, z0 + 0.02], [0, yR + th + 0.02, z1 - 0.02], 0.11, 0.11, 6, rc, { caps: 'ab' })
  // purlin ends under the gable overhang
  if (o.purlins !== false && og > 0.3) {
    const xs = [[0, yR - 0.14]]
    for (const s of [-1, 1]) { xs.push([s * (w / 2 - 0.02), H - 0.1]); if (w > 8.5) xs.push([s * w / 4, H + (w / 4) * t - 0.12]) }
    for (const [x, y] of xs) for (const s of [-1, 1]) b.box('wood.nc', x, y, s * (d / 2 + og / 2 - 0.04), 0.15, 0.2, og - 0.08, wc, { grain: 2 })
  }
  return { yRidge: yR + th, ySurf: (x) => H + (w / 2 - Math.abs(x)) * t + th, run, yE, th }
}

/** A chimney through the roof at (x, z); roof = what gableRoof returned. Registers a smoke source now and then. */
export function chimney(b, S, x, z, roof, { smoke = false, col = null, size = 0.55 } = {}) {
  const ys = roof.ySurf(x), top = Math.max(ys + 0.9, Math.min(roof.yRidge + 0.45, ys + 2.4)), c = col ?? tint('plaster', 0xe6e1d4)
  b.box('plaster', x, (ys - 0.4 + top) / 2, z, size, top - ys + 0.4, size, c, { skip: 'yY', cols: [mul(c, 0.8), c] })
  b.box('matte.nc', x, top + 0.04, z, size + 0.16, 0.08, size + 0.16, rgb(CONCRETE))
  b.box('matte.nc', x, top + 0.2, z, size * 0.5, 0.24, size * 0.5, rgb(0x30302e))
  if (smoke) S.smoke.push(b.world(x, top + 0.3, z))
  return top
}

/** A stack of split firewood against a wall: centre (x, z), length L along Z (local), depth dp, height h. side = +-1 (which way it faces along X). */
export function woodpile(b, x, y, z, L, h, dp, side = 1, alongX = false) {
  const uv = decalUV('firewood'), du = uv[2] - uv[0], dv = uv[3] - uv[1]
  const face = (p0, p1, q1, q0, len) => {
    const n = Math.max(1, Math.round(len))
    for (let k = 0; k < n; k++) {
      const a = k / n, c = (k + 1) / n, lerp = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t]
      b.quad('decal.nc', lerp(p0, p1, a), lerp(p0, p1, c), lerp(q0, q1, c), lerp(q0, q1, a), 0xffffff, { uv: [uv[0], uv[1], uv[0] + du * Math.min(1, len / n), uv[1] + dv * Math.min(1, h)] })
    }
  }
  const hx = alongX ? L / 2 : dp / 2, hz = alongX ? dp / 2 : L / 2
  const c = [[x - hx, z + hz], [x + hx, z + hz], [x + hx, z - hz], [x - hx, z - hz]]
  for (let k = 0; k < 4; k++) {
    const p = c[k], q = c[(k + 1) % 4], len = Math.hypot(q[0] - p[0], q[1] - p[1])
    face([p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + h, q[1]], [p[0], y + h, p[1]], len)
  }
  b.quad('matte.nc', [c[0][0], y + h, c[0][1]], [c[1][0], y + h, c[1][1]], [c[2][0], y + h, c[2][1]], [c[3][0], y + h, c[3][1]], rgb(0x6e5237))
}

// ---------------------------------------------------------------------------------------------------------------
const WALL_FRAMES = (w, d) => [
  { name: 'front', x: -w / 2, z: d / 2, a: 0, W: w, gable: true },
  { name: 'right', x: w / 2, z: d / 2, a: -Math.PI / 2, W: d },
  { name: 'back', x: w / 2, z: -d / 2, a: Math.PI, W: w, gable: true },
  { name: 'left', x: -w / 2, z: -d / 2, a: Math.PI / 2, W: d },
]

/** Evenly spaced openings along a wall of width W: returns centre positions. */
function columns(W, spacing, margin = 1.0) {
  const n = Math.max(1, Math.round((W - 2 * margin) / spacing) + (W - 2 * margin > spacing * 0.6 ? 1 : 0))
  if (n === 1) return [W / 2]
  const out = []
  for (let k = 0; k < n; k++) out.push(margin + (W - 2 * margin) * k / (n - 1))
  return out
}

/**
 * A house (or barn, shed, garage: the same kit with other numbers). Call inside b.at(...) with y = ground-floor level.
 * P: {
 *   w, d, storeys, sh (storey height), knee (extra wall above the top floor), pitch, oe, og,
 *   plaster (hex), timber (hex), upper: 'plaster' | 'wood', gable: 'plaster' | 'wood', ground: 'plaster' | 'wood' | 'stone',
 *   roofKey, roofCol (hex), shutters (hex | null), frame (hex), balcony: 0 | 1 | 2 (front / front and right),
 *   door: 'front' | 'right' | 'left' | 'none', garage: 'front' | 'right' | null, chimneys, smoke, woodpile, flowers,
 *   plinth (height shown above ground), drop (how far the ground may fall below the floor), blank: { back, left, right }
 *   winW, winH, sill, spacing, barn: bool (big door, slit vents, no glass), collide: bool
 * }
 */
export function house(b, S, P) {
  const rnd = S.rnd
  const w = P.w, d = P.d, n = P.storeys ?? 2, sh = P.sh ?? 2.8, knee = P.knee ?? 0, H = n * sh + knee
  const pc = tint('plaster', P.plaster ?? 0xf1eee4), tc = tint('wood', P.timber ?? 0x3b2a1e)
  const plinth = P.plinth ?? 0.35, drop = P.drop ?? 1.2
  const matOf = (s) => (s === 0 ? (P.ground ?? 'plaster') : (P.upper ?? 'plaster'))
  const colOf = (m) => (m === 'plaster' ? pc : m === 'wood' ? tc : tint('stone', 0x9b968a))
  const ww = P.winW ?? 0.95, wh = P.winH ?? 1.25, sill = P.sill ?? 0.95, spacing = P.spacing ?? 2.4
  const lit = () => rnd() < (P.litShare ?? 0.3)
  const doors = P.doors ?? [P.door ?? 'front']

  // plinth
  b.box('stone', 0, (plinth - drop) / 2 - plinth, 0, w + 0.08, plinth + drop, d + 0.08, tint('stone', P.plinthCol ?? 0x8f8b80), { skip: 'y' })

  const frames = WALL_FRAMES(w, d)
  let balconyDoor = null
  const doorAt = {}
  for (const f of frames) {
    for (let s = 0; s < n; s++) {
      const m = matOf(s), key = m, c = colOf(m), top = s === n - 1, hh = sh + (top ? knee : 0)
      const jet = m === 'wood' && s > 0 && matOf(0) !== 'wood' ? 0.05 : 0
      const ops = [], fills = []
      const blank = P.blank?.[f.name] ?? (f.name === 'back' ? 0.45 : 0.15)
      const isBarn = P.barn
      let cols = columns(f.W, spacing, isBarn ? 1.6 : 1.15)
      // doors first
      if (s === 0 && doors.includes(f.name) && !isBarn) {
        const k = Math.floor(cols.length / 2 + (rnd() < 0.5 ? 0 : -0.5)), x = cols[Math.max(0, Math.min(cols.length - 1, k))]
        const o = { x: x - 0.52, y: 0, w: 1.04, h: 2.08 }
        doorAt[f.name] = x
        ops.push(o); fills.push(() => doorFill(b, o, { key, col: c, reveal: m === 'plaster' ? 0.2 : 0.06, doorCol: tint('wood', P.doorCol ?? 0x4a3020), lit: lit() }))
        cols = cols.filter(q => Math.abs(q - x) > 0.9)
        // step
        if (P.steps !== false) {
          fills.push(() => b.box('stone.nc', x, -plinth / 2 - 0.02, 0.32, 1.5, plinth + 0.04, 0.64, tint('stone', 0xa29e93)))
          if (plinth > 0.3) fills.push(() => b.box('stone.nc', x, -plinth * 0.75 - 0.02, 0.8, 1.5, plinth / 2 + 0.04, 0.36, tint('stone', 0xa29e93)))
        }
      }
      if (s === 0 && P.garage === f.name) {
        const x = f.W - 1.9
        const o = { x: x - 1.25, y: 0, w: 2.5, h: 2.15 }
        ops.push(o); fills.push(() => doorFill(b, o, { key, col: c, reveal: 0.12, kind: 'garage', doorCol: tint('wood', P.garageCol ?? 0x5a4632) }))
        cols = cols.filter(q => Math.abs(q - x) > 1.9)
      }
      if (isBarn && s === 0 && doors.includes(f.name)) {
        const x = f.W / 2, o = { x: x - (P.doorW ?? 3.2) / 2, y: 0, w: P.doorW ?? 3.2, h: Math.min(hh - 0.25, P.doorH ?? 3.4) }
        ops.push(o); fills.push(() => doorFill(b, o, { key, col: c, reveal: 0.06, kind: 'barn', doorCol: mul(tc, 0.85) }))
        cols = cols.filter(q => Math.abs(q - x) > o.w / 2 + 0.8)
      }
      for (const x of cols) {
        if (rnd() < blank) continue
        if (isBarn) {
          // small stable windows on the ground floor, ventilation slits above
          if (s === 0 && m !== 'wood') { const o = { x: x - 0.4, y: 1.5, w: 0.8, h: 0.6 }; ops.push(o); fills.push(() => windowFill(b, o, { key, col: c, reveal: 0.16, frame: 0x4a3a2a, shutters: null, lit: false, bars: false })) }
          continue
        }
        const isBalc = P.balcony && s === (P.balconyStorey ?? 1) && f.name === 'front' && !balconyDoor && Math.abs(x - f.W / 2) < spacing * 0.6
        if (isBalc) {
          const o = { x: x - 0.45, y: 0.02, w: 0.9, h: 2.1 }
          balconyDoor = o; ops.push(o); fills.push(() => doorFill(b, o, { key, col: c, reveal: m === 'plaster' ? 0.14 : 0.04, kind: 'balcony', frame: P.frame, lit: lit() }))
          continue
        }
        const o = { x: x - ww / 2 + jet, y: sill, w: ww, h: wh }
        const fl = P.flowers && s > 0 && rnd() < 0.5 && !(P.balcony && f.name === 'front')
        ops.push(o); fills.push(() => windowFill(b, o, { key, col: c, reveal: m === 'plaster' ? 0.14 : 0.04, frame: P.frame, shutters: P.shutters ?? null, lit: lit(), flowers: fl, sill: m === 'wood' ? 'wood' : 'stone', woodCol: mul(tc, 0.8), rnd }))
      }
      const y0 = s * sh
      const footC = m === 'plaster' ? mix(c, tint('plaster', 0x7d7a6a), 0.55) : mul(c, 0.7), shade = mul(c, 0.72)
      const colAt = (y) => {
        const ya = y0 + y
        let q = c
        if (ya < 0.6) q = mix(footC, c, Math.max(0, ya - 0.05) / 0.55)
        if (top && y > hh - 0.5) q = mix(q, shade, (y - (hh - 0.5)) / 0.5)
        return q
      }
      b.sub(f.x, y0, f.z, f.a, () => b.sub(-jet, 0, jet, 0, () => {
        wall(b, key, f.W + 2 * jet, hh, ops, colAt, { lines: s === 0 ? [0.12, 0.6, hh - 0.5] : [hh - 0.5], uo: f.W * 0.37 + s, vo: y0, swap: !!P.logs && m === 'wood' })
        for (const fn of fills) fn()
        if (jet) b.box('wood.nc', f.W / 2 + jet, -0.02, 0.0, f.W + 2 * jet + 0.04, 0.16, 0.05, mul(tc, 0.75), { grain: 0, skip: 'z' })
      }))
    }
    // gable
    if (f.gable) {
      const m = P.gable ?? P.upper ?? 'plaster', c = colOf(m), rise = (w / 2) * Math.tan((P.pitch ?? 35) * D2R)
      const jet = m === 'wood' && matOf(n - 1) !== 'wood' ? 0.05 : 0
      b.sub(f.x, H, f.z, f.a, () => {
        b.poly(m, [[-jet, 0, jet], [w + jet, 0, jet], [w / 2, rise + jet * 1.4, jet]], c, { uAxis: [1, 0, 0], vo: H })
        if (jet) b.box('wood.nc', w / 2, -0.02, 0.0, w + 2 * jet + 0.04, 0.16, 0.05, mul(tc, 0.75), { grain: 0, skip: 'z' })
        if (rise > 2.3 && !P.barn && P.atticWindow !== false) {
          const o = { x: w / 2 - 0.4, y: Math.min(0.85, rise * 0.25), w: 0.8, h: 1.0 }
          b.sub(0, 0, jet + 0.03, 0, () => {
            windowFill(b, o, { key: m, col: c, reveal: 0, frame: P.frame, shutters: f.name === 'front' ? (P.shutters ?? null) : null, lit: lit(), sill: 'wood', woodCol: mul(tc, 0.8), rnd })
            b.box('matte.nc', w / 2, o.y + o.h / 2, -0.015, o.w + 0.02, o.h + 0.02, 0.02, rgb(0x15181b), { skip: 'z' })
          })
        } else if (P.barn && rise > 1.6) b.box('matte.nc', w / 2, rise * 0.45, jet + 0.01, 0.5, 0.7, 0.02, rgb(0x120e0b), { skip: 'z' })   // loft hatch
      })
    }
  }
  if (P.logs) for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) for (let y = 0.12, k = 0; y < H - 0.1; y += 0.26, k++) {
    if (k % 2) b.box('wood.nc', sx * (w / 2 + 0.1), y, sz * (d / 2 - 0.1), 0.34, 0.22, 0.2, mul(tc, 0.9), { grain: 0 })
    else b.box('wood.nc', sx * (w / 2 - 0.1), y, sz * (d / 2 + 0.1), 0.2, 0.22, 0.34, mul(tc, 0.9), { grain: 2 })
  }
  // roof
  const roofKey = P.roofKey ?? 'roof'
  const roof = gableRoof(b, w, d, H, {
    pitch: P.pitch ?? 35, oe: P.oe ?? 0.8, og: P.og ?? 0.8, key: roofKey, col: tint(roofKey, P.roofCol ?? 0x8a5a44), wood: tc, plinth,
    gutters: P.gutters, gutterCol: P.gutterCol, purlins: true, th: P.roofTh,
  })
  // chimneys
  for (let k = 0; k < (P.chimneys ?? 1); k++) {
    const x = (k === 0 ? 1 : -1) * w * (0.12 + 0.12 * rnd()), z = (rnd() - 0.5) * d * 0.5
    chimney(b, S, x, z, roof, { smoke: !!P.smoke && k === 0 })
  }
  // balcony across the front gable (and round the right-hand corner)
  if (P.balcony) {
    const yb = (P.balconyStorey ?? 1) * sh, dp = 1.15, bw = w + (P.balcony === 2 ? dp : -0.3), bx = P.balcony === 2 ? dp / 2 : 0
    const wc = mul(tc, 1.05)
    b.sub(0, yb, d / 2, 0, () => balcony(b, bx, bw, dp, wc, rnd, P.flowers !== false))
    if (P.balcony === 2) b.sub(w / 2, yb, d / 2, -Math.PI / 2, () => balcony(b, d * 0.3, d * 0.6, dp, wc, rnd, false, true))
  }
  if (P.woodpile) {
    const s = P.woodpile === 'left' ? -1 : 1, L = Math.min(d - 1.5, 2.5 + rnd() * 3)
    woodpile(b, s * (w / 2 + 0.27), -plinth, (rnd() - 0.5) * (d - L - 0.6), L, 1.3 + rnd() * 0.5 + plinth, 0.42, s)
  }
  finish(b, S, w, d, H, P, pc, tc, roofKey)
  return { roof, H, doorAt }
}

function balcony(b, cx, bw, dp, wc, rnd, flowers, sideOnly = false) {
  // deck, joists, balustrade of upright boards, rail, posts
  b.box('wood', cx, -0.06, dp / 2, bw, 0.1, dp, mul(wc, 0.8), { grain: 0 })
  const nj = Math.max(2, Math.round(bw / 1.8))
  for (let k = 0; k <= nj; k++) b.box('wood.nc', cx - bw / 2 + 0.1 + (bw - 0.2) * k / nj, -0.2, dp / 2 - 0.05, 0.12, 0.18, dp + 0.1, mul(wc, 0.7), { grain: 2 })
  b.box('wood', cx, 0.5, dp - 0.03, bw, 0.84, 0.035, wc)                                // front boards (upright grain)
  b.box('wood.nc', cx, 0.97, dp - 0.03, bw + 0.06, 0.07, 0.11, mul(wc, 0.85), { grain: 0 })
  b.box('wood.nc', cx, 0.1, dp - 0.03, bw, 0.07, 0.06, mul(wc, 0.85), { grain: 0 })
  for (const s of sideOnly ? [1] : [-1, 1]) {
    b.box('wood', cx + s * (bw / 2 - 0.02), 0.5, dp / 2, 0.035, 0.84, dp, wc)
    b.box('wood.nc', cx + s * (bw / 2 - 0.02), 0.97, dp / 2, 0.11, 0.07, dp, mul(wc, 0.85), { grain: 2 })
  }
  const np = Math.max(1, Math.round(bw / 2.6))
  for (let k = 0; k <= np; k++) b.box('wood.nc', cx - bw / 2 + 0.05 + (bw - 0.1) * k / np, 0.5, dp - 0.03, 0.1, 1.0, 0.1, mul(wc, 0.75))
  if (flowers) for (let k = 0; k < np; k++) { const x0 = cx - bw / 2 + (bw) * (k + 0.5) / np; flowerBox(b, x0, 0.72, dp + 0.1, bw / np * 0.8, rnd) }
}

/** Collider and far stand-in of a w x d building with wall height H and a gable roof. */
function finish(b, S, w, d, H, P, pc, tc, roofKey) {
  const o = b.world(0, 0, 0), h = b.heading
  if (P.collide !== false) rectColliders(S.colliders, o[0], o[2], h, w / 2, d / 2, o[1] - 3, o[1] + H)
  if (!S.lod) return
  const pitch = (P.pitch ?? 35) * D2R, rise = (w / 2) * Math.tan(pitch), oe = P.oe ?? 0.8, og = P.og ?? 0.8
  const up = (P.upper ?? 'plaster') === 'wood' && (P.storeys ?? 2) > 1
  const cg = rgb((P.ground ?? 'plaster') === 'plaster' ? (P.plaster ?? 0xf1eee4) : (P.timber ?? 0x3b2a1e)), cu = rgb(up ? (P.timber ?? 0x3b2a1e) : (P.upper ?? 'plaster') === 'wood' ? (P.timber ?? 0x3b2a1e) : (P.plaster ?? 0xf1eee4))
  const gcol = rgb((P.gable ?? P.upper ?? 'plaster') === 'wood' ? (P.timber ?? 0x3b2a1e) : (P.plaster ?? 0xf1eee4))
  const rc = mul(rgb(P.roofCol ?? (roofKey === 'shingle' ? 0x7a746a : 0x8a5a44)), 0.9)
  const L = S.lod
  L.at(o[0], o[1], o[2], h, () => {
    const split = up ? (P.sh ?? 2.8) : H
    L.box('proxy', 0, split / 2 - 0.5, 0, w, split + 1, d, cg, { skip: 'yY' })
    if (up) L.box('proxy', 0, (split + H) / 2, 0, w + 0.1, H - split, d + 0.1, cu, { skip: 'yY' })
    for (const s of [-1, 1]) {
      L.poly('proxy', s > 0 ? [[-w / 2, H, d / 2], [w / 2, H, d / 2], [0, H + rise, d / 2]] : [[w / 2, H, -d / 2], [-w / 2, H, -d / 2], [0, H + rise, -d / 2]], gcol)
      const xe = s * (w / 2 + oe), yE = H - oe * Math.tan(pitch), z0 = -d / 2 - og, z1 = d / 2 + og
      L.quad('proxy', [xe, yE, s > 0 ? z1 : z0], [xe, yE, s > 0 ? z0 : z1], [0, H + rise, s > 0 ? z0 : z1], [0, H + rise, s > 0 ? z1 : z0], rc)
    }
  })
}

/** A single-pitch lean-to against a wall: call in a frame whose +Z points away from the wall, x along it. */
export function leanTo(b, S, W, dp, hBack, hFront, { key = 'wood', col, roofKey = 'roof', roofCol, open = false, post = 0x4a3424 } = {}) {
  const c = col ?? tint('wood', 0x4a3424), rc = roofCol ?? tint(roofKey, 0x6b5648)
  if (!open) {
    b.quad(key, [-W / 2, 0, dp], [W / 2, 0, dp], [W / 2, hFront, dp], [-W / 2, hFront, dp], c)
    b.poly(key, [[W / 2, 0, dp], [W / 2, 0, 0], [W / 2, hBack, 0], [W / 2, hFront, dp]], c, { uAxis: [0, 0, -1] })
    b.poly(key, [[-W / 2, 0, 0], [-W / 2, 0, dp], [-W / 2, hFront, dp], [-W / 2, hBack, 0]], c, { uAxis: [0, 0, 1] })
  } else {
    const n = Math.max(1, Math.round(W / 2.8))
    for (let k = 0; k <= n; k++) b.box('wood', -W / 2 + 0.08 + (W - 0.16) * k / n, hFront / 2, dp - 0.08, 0.14, hFront, 0.14, tint('wood', post))
    b.beam('wood.nc', [-W / 2, hFront - 0.08, dp - 0.08], [W / 2, hFront - 0.08, dp - 0.08], 0.14, 0.16, tint('wood', post))
  }
  const ov = 0.35, sl = (hBack - hFront) / dp, th = 0.1
  const y0 = hBack + th, y1 = hFront - ov * sl + th
  b.quad(roofKey, [-W / 2 - ov, y1, dp + ov], [W / 2 + ov, y1, dp + ov], [W / 2 + ov, y0, 0], [-W / 2 - ov, y0, 0], rc)
  b.quad('wood.nc', [W / 2 + ov, y1 - th, dp + ov], [-W / 2 - ov, y1 - th, dp + ov], [-W / 2 - ov, y0 - th, 0], [W / 2 + ov, y0 - th, 0], mul(c, 0.7))
  b.quad('wood.nc', [-W / 2 - ov, y1 - th, dp + ov], [W / 2 + ov, y1 - th, dp + ov], [W / 2 + ov, y1, dp + ov], [-W / 2 - ov, y1, dp + ov], mul(c, 0.85), { swap: true })
  for (const s of [-1, 1]) b.quad('wood.nc', s > 0 ? [W / 2 + ov, y1 - th, dp + ov] : [-W / 2 - ov, y0 - th, 0], s > 0 ? [W / 2 + ov, y0 - th, 0] : [-W / 2 - ov, y1 - th, dp + ov], s > 0 ? [W / 2 + ov, y0, 0] : [-W / 2 - ov, y1, dp + ov], s > 0 ? [W / 2 + ov, y1, dp + ov] : [-W / 2 - ov, y0, 0], mul(c, 0.85), { swap: true })
}
