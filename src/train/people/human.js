// A seated person as one skinned mesh, sculpted in the seated pose (the bind pose), in the SEAT-ANCHOR frame:
// origin on the cushion top where it meets the backrest, +Z = the way the sitter faces, +Y up, +X = the sitter's left.
// Real proportions come from the spec (joint positions and girths in metres); the head is sculpted in "design units"
// (eye line y = 0, face towards +Z) and scaled to the person's head height.
import * as THREE from 'three'
import { Sculpt, Rig, lin, lerp, clamp, sstep, mixc, curve, noise3, fbm, one, two, paint, tint, rnd, reach, cushionY } from './sculpt.js'
import { ATLAS } from './materials.js'

const DEG = Math.PI / 180
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const arr = v => [v.x, v.y, v.z]
const NS = 2.25                      // squareness of the head's cross-section

// ---- the head's outline ---------------------------------------------------------------------------------------------
/** rows [t, y, half width, z front, z back] -> { at(t, out), atY(y, out), halfWidth(y, z), frontZ(x, y), inside(x, y, z) } */
function makeProfile(rows) {
  const cv = curve(rows), o = [], N = 240, tab = []
  for (let i = 0; i <= N; i++) { cv(i / N, o); tab.push([o[0], Math.max(0, o[1]), o[2], o[3]]) }
  const top = rows[0][1], bot = rows[rows.length - 1][1], q = []
  const zc = (zf, zb) => Math.max(-0.012, zb + 0.35 * (zf - zb))
  const P = {
    top, bot, zc,
    at: (t, out) => { cv(t, out); out[1] = Math.max(0, out[1]); return out },
    atY(y, out) {
      if (y >= top || y <= bot) return null
      let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m][0] > y) lo = m; else hi = m }
      const a = tab[lo], b = tab[hi], f = (a[0] - y) / ((a[0] - b[0]) || 1)
      out[0] = lerp(a[1], b[1], f); out[1] = lerp(a[2], b[2], f); out[2] = lerp(a[3], b[3], f); return out
    },
    halfWidth(y, z) {
      if (!P.atY(y, q)) return 0
      const c = zc(q[1], q[2]), tz = z > c ? (z - c) / Math.max(1e-6, q[1] - c) : (c - z) / Math.max(1e-6, c - q[2])
      return tz >= 1 ? 0 : q[0] * (1 - tz ** NS) ** (1 / NS)
    },
    frontZ(x, y) {
      if (!P.atY(y, q)) return 0
      const c = zc(q[1], q[2]), tx = Math.abs(x) / Math.max(1e-6, q[0])
      return tx >= 1 ? c : c + (q[1] - c) * (1 - tx ** NS) ** (1 / NS)
    },
    inside: (x, y, z) => Math.abs(x) < P.halfWidth(y, z),
  }
  return P
}

/** the face, pushed out of and into the front of the head (design units) */
function sculptFace(P, f) {
  const fr = sstep(0.015, 0.045, P.z); if (fr <= 0) return
  const x = P.x, y = P.y, G = (dx, rx, dy, ry) => Math.exp(-((dx / rx) ** 2) - (dy / ry) ** 2)
  let dz = 0, dxo = 0
  for (const s of [1, -1]) {
    dz -= f.socket * G(x - s * f.eyeX, 0.0205, y - f.eyeY, 0.0135)
    dz += 0.0016 * G(x - s * 0.031, 0.026, y - f.browY, 0.008)
    const ch = f.cheek * G(x - s * f.cheekX, 0.026, y - f.cheekY, 0.024); dz += ch; dxo += s * ch * 0.5
    dz += f.ala * G(x - s * f.noseW, 0.0062, y - (f.noseY - 0.0015), 0.0058)
    dz -= 0.0014 * G(x - s * f.mouthW / 2, 0.005, y - f.mouthY, 0.004)
  }
  // the nose: a ridge that grows from the bridge to the tip
  {
    const yb = 0.006, tt = clamp((yb - y) / (yb - f.noseY))
    const r = lerp(0.0095, f.noseW * 1.08, tt ** 1.3), m = lerp(0.0012, f.noseOut, tt ** 1.8)
    const fade = y > yb ? Math.exp(-(((y - yb) / 0.012) ** 2)) : y < f.noseY ? Math.exp(-(((y - f.noseY) / 0.0062) ** 2)) : 1
    dz += m * fade * Math.exp(-((x / r) ** 2)) + f.noseOut * 0.2 * G(x, f.noseW * 0.95, y - (f.noseY + 0.003), 0.008)
  }
  const my = f.mouthY, mw = f.mouthW
  dz += f.lipOut * G(x, mw * 0.42, y - (my + f.lipUp * 0.8), f.lipUp * 0.85)
  dz += f.lipOut * 1.1 * G(x, mw * 0.36, y - (my - f.lipLow * 0.72), f.lipLow * 0.8)
  dz -= f.lipOut * 0.7 * G(x, mw * 0.56, y - my, 0.0024)
  dz -= 0.0016 * G(x, 0.02, y - (my - f.lipLow * 1.95), 0.006)
  dz += f.chinOut * G(x, 0.017, y - f.chinY, 0.013)
  P.z += dz * fr; P.x += dxo * fr
}

// rows over t so that the face (above all the mouth, the nose and the eyes) gets the detail
function rowMap(prof, f, n) {
  const N = 600, w = [], o = []
  for (let i = 0; i <= N; i++) {
    prof.at(i / N, o); const y = o[0], g = (c, r) => Math.exp(-(((y - c) / r) ** 2))
    w.push(0.55 + 1.3 * sstep(0.06, 0.03, y) * sstep(f.chinY - 0.02, f.chinY, y) + 2.6 * g(f.mouthY, 0.011) + 1.2 * g(f.noseY, 0.012) + 0.9 * g(f.eyeY, 0.016))
  }
  const acc = [0]; for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + (w[i] + w[i - 1]) / 2)
  const out = []; let k = 0
  for (let j = 0; j <= n; j++) { const a = acc[N] * j / n; while (k < N - 1 && acc[k + 1] < a) k++; out.push((k + (a - acc[k]) / ((acc[k + 1] - acc[k]) || 1)) / N) }
  out[0] = 0; out[n] = 1
  return out
}

function buildHead(S, R, spec, prof) {
  const f = spec.face, B = R.ix, skin = spec.c.skin, o = []
  const nu = spec.lod ? 44 : 84, nv = spec.lod ? 36 : 66, tm = rowMap(prof, f, nv)
  S.set({ c: skin, rough: 0.6, bump: 0.22, sel: 3, warm: 1, rim: 0.10, bone: B.head })
  const wh = ATLAS.white
  S.grid(nu, nv, (u, v, P, i, j) => {
    prof.at(tm[j], o); const y = o[0], w = o[1], zf = o[2], zb = o[3], zc = prof.zc(zf, zb)
    const t = 2 * u - 1, a = Math.PI * (0.3 * t + 0.7 * t * Math.abs(t)), c = Math.cos(a), s = Math.sin(a), e = 2 / NS
    P.x = w * Math.sign(s) * Math.abs(s) ** e; P.y = y; P.z = c > 0 ? zc + (zf - zc) * c ** e : zc - (zc - zb) * (-c) ** e
    const bx = P.x, by = P.y, front = P.z > 0
    sculptFace(P, f)
    // the face is projected flat onto the atlas; behind the ears the plain edge of the face sheet is used
    const ux = front ? bx : Math.sign(bx || 1) * Math.max(Math.abs(bx), 0.074), q = ATLAS.face(clamp(ux, -0.0785, 0.0785), clamp(by, -0.118, 0.118))
    P.u = q[0]; P.v = q[1]; P.s = bx * 34 + P.z * 9; P.t = by * 34
    // under the hair the scalp takes the colour of the roots
    const hl = spec.hairline(Math.abs(a), bx), k = sstep(hl - 0.005, hl + 0.004, by)
    if (k > 0) { tint(P, spec.c.hairRoot, k * 0.92); P.warm = 1 - k; P.rough = lerp(0.6, 0.5, k) }
    // mouth corners ride on their own bones (a smile lifts them)
    if (front) for (const sg of [1, -1]) {
      const g = Math.exp(-(((bx - sg * f.mouthW * 0.5) / 0.0135) ** 2) - (((by - f.mouthY) / 0.012) ** 2)) * 0.85
      if (g > 0.02) { const bi = sg > 0 ? B.mouthL : B.mouthR; if (P.w1 < g) { P.b1 = bi; P.w1 = g; P.w0 = 1 - g } }
    }
    if (front && B.jaw != null) { const g = sstep(f.mouthY - 0.001, f.mouthY - 0.012, by) * sstep(0.058, 0.03, Math.abs(bx)) * 0.9; if (g > 0.01) { P.b2 = B.jaw; P.w2 = g; const r = 1 - g; P.w0 *= r; P.w1 *= r } }
  }, { closeU: true, orient: [0, 0, -0.01] })

  // eyes: balls on their own bones, the iris from the atlas; lids as shells round them
  for (const sg of [1, -1]) {
    const ex = sg * f.eyeX, ey = f.eyeY, r = f.eyeR, ez = prof.frontZ(ex, ey) - f.socket - r + f.proud
    const eb = sg > 0 ? B.eyeL : B.eyeR, lb = sg > 0 ? B.lidL : B.lidR
    spec.eyes[sg > 0 ? 'L' : 'R'] = [ex, ey, ez]
    S.set({ c: [1, 1, 1], rough: 0.09, bump: 0, warm: 0.35, rim: 0, bone: eb })
    S.with(new THREE.Matrix4().makeTranslation(ex, ey, ez).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), () => {
      S.ball([0, 0, 0], [r, r, r], { nu: spec.lod ? 10 : 18, nv: spec.lod ? 5 : 9, v1: 0.6, fn: (P, dx, dy, dz) => {
        let ix = dx, iy = -dz; if (dy < 0.05) { const l = Math.hypot(ix, iy) || 1; ix /= l; iy /= l }
        const q = ATLAS.iris(ix, iy); P.u = q[0]; P.v = q[1]
      } })
    })
    const rl = r * 1.10, azc = 70 * DEG, c0 = [ex, ey, ez]
    const edge = (az, up) => { const k = Math.max(0, 1 - (az / azc) ** 2) ** 0.72, tilt = f.tilt * DEG * (sg * az / azc); return up ? f.lidUp * DEG * k + tilt : -f.lidLow * DEG * k + tilt }
    const lidC = mixc(skin, lin('#c98f7f'), 0.22)
    const lid = (up) => {
      S.set({ c: lidC, rough: 0.55, bump: 0, warm: 1, rim: 0.1, bone: up ? lb : B.head })
      const na = spec.lod ? 8 : 16, ne = spec.lod ? 4 : 7
      S.grid(na, ne, (u, v, P, i, j) => {
        const az = lerp(-84, 84, u) * DEG, e0 = edge(az, up), el = up ? lerp(e0, 128 * DEG, v ** 1.5) : lerp(e0, -128 * DEG, v ** 1.5)
        const rr = rl * (up ? 1.025 : 1) * (1 + 0.03 * Math.exp(-v * 9))
        P.x = ex + rr * Math.cos(el) * Math.sin(az); P.y = ey + rr * Math.sin(el); P.z = ez + rr * Math.cos(el) * Math.cos(az)
        P.u = wh[0]; P.v = wh[1]
        if (j === 0) tint(P, up ? spec.c.lash : lin('#b98174'), up ? spec.lashTint : 0.35)
        if (j === 1 && up) tint(P, spec.c.lash, spec.lashTint * 0.3)
      }, { orient: c0 })
      if (up && spec.lashLen) {
        S.set({ c: spec.c.lash, rough: 0.5, warm: 0, rim: 0 })
        S.grid(na, 1, (u, v, P) => {
          const az = lerp(-64, 64, u) * DEG, e0 = edge(az, true), k = Math.max(0, 1 - (az / azc) ** 2) ** 0.5
          const rr = rl * 1.03 + v * spec.lashLen * k * (1 + 0.5 * sg * az), el = e0 + v * 0.12
          P.x = ex + rr * Math.cos(el) * Math.sin(az); P.y = ey + rr * Math.sin(el) + v * 0.0006; P.z = ez + rr * Math.cos(el) * Math.cos(az)
          P.u = wh[0]; P.v = wh[1]
        }, { orient: [ex, ey - 0.05, ez] })
      }
    }
    lid(true); lid(false)
  }

  // ears
  S.set({ c: skin, rough: 0.6, bump: 0.15, sel: 3, warm: 1, rim: 0.12, bone: B.head })
  for (const sg of [1, -1]) {
    const e = spec.ear, hw = prof.halfWidth(e.y, e.z)
    const M = new THREE.Matrix4().makeTranslation(sg * (hw + 0.001), e.y, e.z).multiply(new THREE.Matrix4().makeRotationY(-sg * e.flare * DEG)).multiply(new THREE.Matrix4().makeRotationX(-0.16))
    S.with(M, () => S.ball([0, 0, 0], [0.0062, e.h, e.d], { nu: spec.lod ? 8 : 14, nv: spec.lod ? 6 : 10, fn: (P, dx, dy, dz) => {
      const out = sg * dx
      // the rim stands, the bowl is pressed in; narrower towards the lobe
      const bowl = Math.exp(-(((dy - 0.05) / 0.52) ** 2) - (((dz - 0.12) / 0.5) ** 2)) * sstep(0.0, 0.5, out)
      P.x -= sg * 0.0085 * bowl; P.z *= 1 - 0.28 * sstep(-0.1, -1, dy); P.z -= 0.004 * dy
      tint(P, lin('#a9604f'), 0.45 * bowl); P.u = wh[0]; P.v = wh[1]
    } }))
  }
}

// ---- hair -----------------------------------------------------------------------------------------------------------
/**
 * a shell of hair over the skull: every column is a strand that leaves its root, follows the skull (with a lift) to
 * the release angle and hangs from there to its end height. strand(u) -> { ox, oz, dx, dz, yEnd, th, phr, tuck, amp }
 */
function hairShell(S, prof, spec, { nu, nv, U0 = 0, U1 = 1, strand, lift = 0, shade = 1, seed = 1, closeU = false, bone }) {
  const yq = 0.012, cols = [], hc = spec.c.hair, hr = spec.c.hairRoot
  const surf = (st, ph) => {   // distance from (ox, yq, oz) to the skull along the strand's plane at angle ph from straight up
    const sx = st.dx * Math.sin(ph), sy = Math.cos(ph), sz = st.dz * Math.sin(ph)
    let lo = 0, hi = 0.3
    for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (prof.inside(st.ox + sx * m, yq + sy * m, st.oz + sz * m)) lo = m; else hi = m }
    return lo
  }
  const capPoint = (st, ph, th, out) => { const d = surf(st, ph) + th, sp = Math.sin(ph); out[0] = st.ox + st.dx * sp * d; out[1] = yq + Math.cos(ph) * d; out[2] = st.oz + st.dz * sp * d; return out }
  for (let i = 0; i <= nu; i++) {
    const st = strand(i / nu), p = []
    st.th += lift
    capPoint(st, st.phr, st.th, p); st.rel = p.slice()
    if (st.yEnd >= p[1]) { let lo = 0, hi = st.phr; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (capPoint(st, m, st.th, p)[1] > st.yEnd) lo = m; else hi = m } st.phEnd = lo; st.hang = 0 } else { st.phEnd = st.phr; st.hang = p[1] - st.yEnd }
    st.capLen = 0.11 * st.phEnd; st.len = st.capLen + st.hang
    cols.push(st)
  }
  const q = []
  S.set({ c: hc, rough: 0.4, bump: 0.75, sel: 2, warm: 0, rim: 0.55, bone })
  return S.grid(nu, nv, (u, v, P, i, j) => {
    const st = cols[closeU && i === nu ? 0 : i], l = v * st.len, U = lerp(U0, U1, u)
    const tipIn = st.tipIn * sstep(0.72, 1, v)
    if (l <= st.capLen || st.hang === 0) {
      const ph = st.hang === 0 ? v * st.phEnd : l / st.capLen * st.phEnd, th = st.th * (0.3 + 0.7 * sstep(0, 0.22, v)) * (1 - tipIn)
      capPoint(st, ph, Math.max(0.0012, th), q)
    } else {
      const s = (l - st.capLen) / st.hang
      q[0] = st.rel[0] - st.dx * st.tuck * s * s; q[1] = lerp(st.rel[1], st.yEnd, s); q[2] = st.rel[2] - st.dz * st.tuck * s * s - (st.back || 0) * s
    }
    // locks: broad waves that open towards the ends, and a little disorder
    const grow = sstep(0.1, 0.9, v), lw = Math.sin(U * 61 + seed * 1.7 + 2.2 * Math.sin(U * 17 + seed)) * 0.6 + Math.sin(U * 139 + seed * 3.1) * 0.4
    const dis = (fbm(U * 14 + seed * 7, v * 3, seed, 2) - 0.5) * 2
    const off = (st.amp * lw * grow + st.amp * 0.8 * dis * grow) * (1 - tipIn)
    P.x = q[0] + st.dx * off; P.y = q[1]; P.z = q[2] + st.dz * off
    const a = ATLAS.hair(U, v); P.u = a[0]; P.v = a[1]; P.s = U * (spec.hairTiles ?? 9); P.t = v * st.len * 3.2
    const lum = shade * (0.88 + 0.12 * lw * grow) * (1 + 0.07 * sstep(0.6, 1, v))
    const root = sstep(0.16, 0.0, v) * 0.75
    P.r = lerp(hc[0], hr[0], root) * lum; P.g = lerp(hc[1], hr[1], root) * lum; P.b = lerp(hc[2], hr[2], root) * lum
  }, { closeU, orient: [0, 0.0, -0.01] })
}

// ---- hands ----------------------------------------------------------------------------------------------------------
const POSES = {
  // curl of the three joints of index / middle / ring / little (degrees), spread, thumb (yaw out, pitch to the palm, bends)
  open: { curl: [[10, 14, 8], [12, 16, 10], [15, 20, 12], [20, 24, 14]], spread: 1, thumb: [40, 10, 10, 8] },
  grip: { curl: [[30, 46, 28], [38, 52, 30], [46, 56, 32], [54, 60, 36]], spread: 0.6, thumb: [13, 30, 34, 30], thumbLen: 0.9 },
}
/** matrix of a hand: origin at the wrist, Z along the fingers, Y out of the back of the hand, X towards the thumb of a right hand */
export function handBasis(w, f, n) {
  const Z = V(...f).normalize(), X = new THREE.Vector3().crossVectors(V(...n), Z).normalize(), Y = new THREE.Vector3().crossVectors(Z, X)
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(w[0], w[1], w[2])
}
function buildHand(S, bone, M, side, pose, sc, skin, lod) {
  // side: +1 = a right hand (thumb at +X), -1 = a left hand
  const p = POSES[pose], wh = ATLAS.white
  S.set({ c: skin, rough: 0.6, bump: 0.2, sel: 3, warm: 1, rim: 0.1, bone, u: wh[0], v: wh[1] })
  const fix = P => { P.u = wh[0]; P.v = wh[1]; P.s = P.x * 40; P.t = P.z * 40 }
  S.with(M, () => {
    S.tube([
      { p: [0, 0, -0.02 * sc], rx: 0.0245 * sc, ry: 0.0175 * sc, n: 2.2 }, { p: [0, -0.001 * sc, 0.012 * sc], rx: 0.0285 * sc, ry: 0.0165 * sc, n: 2.25 },
      { p: [side * 0.001 * sc, -0.002 * sc, 0.05 * sc], rx: 0.0375 * sc, ry: 0.0145 * sc, n: 2.35 }, { p: [0, -0.002 * sc, 0.088 * sc], rx: 0.039 * sc, ry: 0.012 * sc, n: 2.4 },
    ], { side: [1, 0, 0], nu: lod ? 8 : 14, nv: lod ? 4 : 8, nc: 3, capLen: 0.8, fn: (P, v, ang) => {
      fix(P)
      // the ball of the thumb
      const lx = side * P.x, g = Math.exp(-(((lx - 0.022 * sc) / (0.016 * sc)) ** 2) - (((P.z - 0.03 * sc) / (0.024 * sc)) ** 2)); if (P.y < 0) P.y -= 0.007 * sc * g
    } })
    const KX = [0.0275, 0.0092, -0.0092, -0.0265], KZ = [0.089, 0.093, 0.089, 0.081], LEN = [[0.037, 0.022, 0.019], [0.041, 0.025, 0.02], [0.038, 0.023, 0.019], [0.029, 0.017, 0.017]], RAD = [0.0084, 0.0086, 0.0081, 0.0072], SPR = [5, 0.5, -4, -10]
    for (let k = 0; k < 4; k++) {
      const c = p.curl[k], yaw = side * SPR[k] * p.spread * DEG
      let a = 0, x = side * KX[k] * sc, y = -0.0025 * sc, z = KZ[k] * sc - 0.004 * sc
      const st = [{ p: [x, y, z - 0.006 * sc], rx: RAD[k] * sc * 1.04 }]
      for (let s = 0; s < 3; s++) {
        a += c[s] * DEG; const L = LEN[k][s] * sc
        // a point in the bend, then the end of the phalanx
        x += Math.sin(yaw) * Math.cos(a) * L; y -= Math.sin(a) * L; z += Math.cos(yaw) * Math.cos(a) * L
        st.push({ p: [x, y, z], rx: RAD[k] * sc * [0.96, 0.86, 0.74][s] })
      }
      S.tube(st, { side: [1, 0, 0], nu: lod ? 5 : 8, nv: lod ? 5 : 9, nc: 3, capLen: 0.85, fn: fix })
    }
    {
      const [yw, pt, b1, b2] = p.thumb
      let x = side * 0.026 * sc, y = -0.006 * sc, z = 0.012 * sc, yaw = yw * DEG, pit = pt * DEG
      const tl = p.thumbLen || 1, st = [{ p: [x - side * 0.006 * sc, y + 0.002 * sc, z - 0.006 * sc], rx: 0.0118 * sc }], L = [0.036 * tl, 0.029 * tl, 0.024 * tl], Rr = [0.0108, 0.0094, 0.0082], bend = [0, b1, b2]
      for (let s = 0; s < 3; s++) {
        pit += bend[s] * DEG * 0.6; yaw -= bend[s] * DEG * 0.5
        x += side * Math.sin(yaw) * Math.cos(pit) * L[s] * sc; y -= Math.sin(pit) * L[s] * sc; z += Math.cos(yaw) * Math.cos(pit) * L[s] * sc
        st.push({ p: [x, y, z], rx: Rr[s] * sc })
      }
      S.tube(st, { side: [0, 1, 0], nu: lod ? 5 : 8, nv: lod ? 5 : 9, nc: 3, capLen: 0.85, fn: fix })
    }
  })
}

// ---- the whole figure -----------------------------------------------------------------------------------------------
/** soft floor: what would sink below y0 is pressed flat (the weight on the seat) */
const press = (P, y0, soft = 0.02) => { const a = y0 + soft; if (P.y < a) P.y = a - soft * (1 - Math.exp(-(a - P.y) / soft)) }

export function buildHuman(spec) {
  const S = new Sculpt(), R = new Rig(), c = spec.c, hs = spec.headScale
  const lean = spec.lean * DEG, C = spec.pelvis, sp = d => [C[0], C[1] + Math.cos(lean) * d, C[2] + Math.sin(lean) * d + spec.round * Math.sin(Math.PI * clamp(d / spec.neckD)) ]
  const neckB = sp(spec.neckD), headC = [neckB[0] + spec.headOff[0], neckB[1] + spec.headOff[1], neckB[2] + spec.headOff[2]]
  const pivot = [headC[0], headC[1] - 0.036 * hs, headC[2] - 0.022 * hs]
  const prof = makeProfile(spec.profile)
  const hp = (x, y, z) => [headC[0] + x * hs, headC[1] + y * hs, headC[2] + z * hs]   // head design units -> figure
  spec.eyes = {}

  // ---- joints and bones
  const T = spec.torso, dS = spec.shoulderD, sh = sp(dS)
  R.add('root', null, C); R.add('spine', 'root', sp(spec.neckD * 0.33)); R.add('chest', 'spine', sp(spec.neckD * 0.62)); R.add('breath', 'chest', sp(spec.neckD * 0.66))
  R.add('neck', 'chest', neckB); R.add('head', 'neck', pivot)
  const f = spec.face
  const ezOf = sg => prof.frontZ(sg * f.eyeX, f.eyeY) - f.socket - f.eyeR + f.proud
  for (const [n, sg] of [['L', 1], ['R', -1]]) { R.add('eye' + n, 'head', hp(sg * f.eyeX, f.eyeY, ezOf(sg))); R.add('lid' + n, 'head', hp(sg * f.eyeX, f.eyeY, ezOf(sg))); R.add('mouth' + n, 'head', hp(sg * f.mouthW * 0.5, f.mouthY, prof.frontZ(sg * f.mouthW * 0.5, f.mouthY))) }
  R.add('jaw', 'head', hp(0, -0.02, -0.02))
  R.add('dab', 'head', hp(0.003, f.noseY + 0.004, prof.frontZ(0, f.noseY) + f.noseOut))
  if (spec.table) R.add('table', 'root', [0, spec.table.top, spec.table.edge])
  const arms = {}, legs = {}
  for (const [n, sg] of [['L', 1], ['R', -1]]) {
    const a = spec.arm[n], Sh = V(sg * spec.shoulderX, sh[1], sh[2] + (spec.shoulderZ || 0)), W = V(...a.wrist), E = V()
    reach(Sh, W, spec.upperArm, spec.foreArm, V(...a.pole), E)
    arms[n] = { S: Sh, E, W, sg, l1: Sh.distanceTo(E), l2: E.distanceTo(W), ...a }
    R.add('armU' + n, 'chest', arr(Sh)); R.add('armF' + n, 'armU' + n, arr(E)); R.add('hand' + n, 'armF' + n, arr(W))
    const l = spec.leg[n]
    legs[n] = { H: V(...l.hip), K: V(...l.knee), A: V(...l.ankle), sg, ...l }
    R.add('thigh' + n, 'root', l.hip); R.add('shin' + n, 'thigh' + n, l.knee); R.add('foot' + n, 'shin' + n, l.ankle)
  }
  const B = R.ix

  // ---- torso
  const dN = spec.neckD, d0 = T[0][0], tw = (P, d) => {
    const a = sstep(dN * 0.2, dN * 0.46, d), b = sstep(dN * 0.5, dN * 0.76, d)
    P.b0 = B.root; P.w0 = 1 - a; P.b1 = B.spine; P.w1 = a * (1 - b); P.b2 = B.chest; P.w2 = b; P.b3 = 0; P.w3 = 0
  }
  const tcv = curve(T)   // [d, rx, ry, n]
  const top = spec.top, tile = top.tile
  S.set({ c: top.c, rough: top.rough, bump: top.bump, sel: top.sel, warm: 0, rim: top.rim, u: ATLAS.white[0], v: ATLAS.white[1] })
  S.tube(T.map(r => ({ p: sp(r[0]), rx: r[1], ry: r[2], n: r[3] })), { side: [1, 0, 0], nu: spec.lod ? 20 : 40, nv: spec.lod ? 14 : 30, cap0: 'round', cap1: 'round', capLen: 0.35, nc: 4, fn: (P, v, ang, info) => {
    const d = lerp(d0, dN, v), X = info.row.X, Y = info.row.Y, lx = (P.x - info.cx) * X.x + (P.y - info.cy) * X.y + (P.z - info.cz) * X.z, ly = (P.x - info.cx) * Y.x + (P.y - info.cy) * Y.y + (P.z - info.cz) * Y.z
    if (spec.bust) for (const s of [1, -1]) { const g = Math.exp(-(((lx - s * spec.bust.x) / spec.bust.r) ** 2) - (((d - spec.bust.d) / spec.bust.r) ** 2)) * sstep(0, 0.04, ly); P.y += Y.y * spec.bust.out * g; P.z += Y.z * spec.bust.out * g }
    // the knitted hem, soft folds across the waist
    const hem = sstep(spec.hemD - 0.012, spec.hemD + 0.004, d), band = Math.exp(-(((d - spec.hemD - 0.025) / 0.02) ** 2))
    const fold = (0.004 * Math.sin(d * 52 + 3 * Math.sin(ang * 2)) + 0.006 * (fbm(ang * 1.3, d * 14, 3.1, 2) - 0.5)) * sstep(dN * 0.75, dN * 0.3, d) * hem
    const k = 1 + (0.035 * band + fold / 0.12) * hem
    P.x = info.cx + (P.x - info.cx) * k; P.y = info.cy + (P.y - info.cy) * k; P.z = info.cz + (P.z - info.cz) * k
    if (hem < 1) { const b = spec.bottom; if (spec.sleeve) paint(P, spec.sleeve); tint(P, b.c, 1 - hem); P.rough = lerp(b.rough, P.rough, hem); P.bump = lerp(b.bump, P.bump, hem); if (hem < 0.5) P.sel = b.sel }
    press(P, spec.seatY + cushionY(P.z))
    tw(P, d)
    // breathing: the front of the chest
    const br = Math.exp(-(((d - dN * 0.66) / (dN * 0.22)) ** 2)) * sstep(-0.02, 0.06, ly) * 0.55
    if (br > 0.02) { P.b3 = B.breath; P.w3 = br; const r = 1 - br; P.w0 *= r; P.w1 *= r; P.w2 *= r }
    const girth = 2 * Math.PI * Math.sqrt((info.row.rx ** 2 + info.row.ry ** 2) / 2)
    P.s = (ang / (2 * Math.PI)) * Math.round(girth / tile); P.t = d / tile
    if (spec.printRect && hem >= 1) { const r = spec.printRect, fx = clamp((lx - r.x0) / (r.x1 - r.x0)), fy = clamp((d - r.d0) / (r.d1 - r.d0)), a = ATLAS.print(ly > 0 ? fx : (lx > 0 ? 1 : 0), fy); P.u = a[0]; P.v = a[1] }
  } })

  // ---- arms (sleeves) and hands
  for (const n of ['L', 'R']) {
    const a = arms[n], dirU = a.E.clone().sub(a.S).normalize(), dirF = a.W.clone().sub(a.E).normalize(), q = (A, d, t) => arr(A.clone().addScaledVector(d, t))
    const rr = spec.armR, ve = a.l1 / (a.l1 + a.l2), bu = B['armU' + n], bf = B['armF' + n], bh = B['hand' + n]
    S.set({ c: spec.sleeve ?? top.c, rough: top.rough, bump: top.bump, sel: top.sel, warm: 0, rim: top.rim, u: ATLAS.white[0], v: ATLAS.white[1] })
    S.tube([
      { p: q(a.S, dirU, -0.012), rx: rr[0] }, { p: q(a.S, dirU, a.l1 * 0.45), rx: rr[1] }, { p: q(a.E, dirU, -a.l1 * 0.12), rx: rr[2] * 1.02 }, { p: q(a.E, dirF, a.l2 * 0.12), rx: rr[2] },
      { p: q(a.E, dirF, a.l2 * 0.5), rx: rr[3] }, { p: q(a.E, dirF, a.l2 * 0.86), rx: rr[4] }, { p: q(a.W, dirF, -0.004), rx: rr[4] * 1.03 },
    ], { side: [0, 1, 0], nu: spec.lod ? 10 : 18, nv: spec.lod ? 10 : 22, capLen: 0.9, nc: 4, cap1: 'round', radial: (v, ang) => 1 + 0.07 * Math.sin(ang * 2 + v * 46) * Math.exp(-(((v - ve) / 0.13) ** 2)) + 0.05 * (fbm(ang * 1.5, v * 9, a.sg * 5 + 9, 2) - 0.5) + 0.07 * sstep(0.9, 0.97, v) * sstep(1.0, 0.985, v), fn: (P, v, ang, info) => {
      two(P, bu, bf, sstep(ve - 0.1, ve + 0.1, v))
      if (v < 0.14 && !info.cap) { const k = 0.55 * (1 - v / 0.14); P.b2 = B.chest; P.w2 = k; P.w0 *= 1 - k; P.w1 *= 1 - k }
      if (info.cap < 0) { P.b2 = B.chest; P.w2 = 0.6; P.w0 *= 0.4; P.w1 *= 0.4 }
      P.s = (ang / (2 * Math.PI)) * Math.round(2 * Math.PI * info.row.rx / tile); P.t = v * (a.l1 + a.l2) / tile
      if (v > 0.93) { P.bump *= 1.3 }
    } })
    // the wrist, then the hand
    S.set({ c: c.skin, rough: 0.6, bump: 0.2, sel: 3, warm: 1, rim: 0.1, u: ATLAS.white[0], v: ATLAS.white[1] })
    const M = handBasis(arr(a.W), a.fingers, a.back), hz = V().setFromMatrixColumn(M, 2), hsz = spec.handScale
    S.tube([{ p: q(a.W, dirF, -0.05 * hsz), rx: 0.0275 * hsz, ry: 0.0225 * hsz }, { p: q(a.W, hz, -0.004), rx: 0.0265 * hsz, ry: 0.0195 * hsz }], { side: arr(V().setFromMatrixColumn(M, 0)), nu: spec.lod ? 6 : 12, nv: 2, cap0: 'open', cap1: 'open', fn: (P, v) => two(P, bf, bh, v) })
    buildHand(S, bh, M, n === 'R' ? 1 : -1, a.pose, hsz, c.skin, spec.lod)
    a.M = M
  }

  // ---- legs and shoes
  for (const n of ['L', 'R']) {
    const l = legs[n], b = spec.bottom, dT = l.K.clone().sub(l.H).normalize(), dSn = l.A.clone().sub(l.K).normalize(), q = (A, d, t) => arr(A.clone().addScaledVector(d, t))
    const lt = l.H.distanceTo(l.K), ls = l.K.distanceTo(l.A), vk = lt / (lt + ls), rr = spec.legR, bt = B['thigh' + n], bs = B['shin' + n], bfo = B['foot' + n]
    S.set({ c: b.c, rough: b.rough, bump: b.bump, sel: b.sel, warm: 0, rim: b.rim, u: ATLAS.white[0], v: ATLAS.white[1] })
    S.tube([
      { p: q(l.H, dT, -0.03), rx: rr[0], ry: rr[0] * 0.92 }, { p: q(l.H, dT, lt * 0.4), rx: rr[1], ry: rr[1] * 0.92 }, { p: q(l.K, dT, -lt * 0.1), rx: rr[2] * 1.04 }, { p: q(l.K, dSn, 0.012), rx: rr[2] },
      { p: q(l.K, dSn, ls * 0.35), rx: rr[3] }, { p: q(l.K, dSn, ls * 0.8), rx: rr[4] }, { p: q(l.A, dSn, spec.cuffDrop), rx: rr[4] * 1.06 },
    ], { side: [1, 0, 0], nu: spec.lod ? 10 : 20, nv: spec.lod ? 10 : 24, capLen: 0.5, nc: 3, radial: (v, ang) => 1 + 0.045 * Math.sin(ang * 2 + v * 40) * Math.exp(-(((v - vk) / 0.1) ** 2)) + 0.04 * (fbm(ang * 1.4, v * 10, l.sg * 3 + 4, 2) - 0.5) + 0.05 * Math.sin(v * 110 + ang) * sstep(0.8, 1, v) * (spec.cuffFolds || 0), fn: (P, v, ang, info) => {
      two(P, bt, bs, sstep(vk - 0.09, vk + 0.09, v))
      if (v < 0.16) { const k = 0.6 * (1 - v / 0.16); P.b2 = B.root; P.w2 = k; P.w0 *= 1 - k; P.w1 *= 1 - k }
      if (info.cap < 0) { P.b2 = B.root; P.w2 = 0.7; P.w0 *= 0.3; P.w1 *= 0.3 }
      const on = 1 - sstep(spec.cushionZ - 0.03, spec.cushionZ + 0.04, P.z); if (on > 0) { const y = P.y; press(P, spec.seatY + cushionY(Math.min(P.z, 0.36))); P.y = lerp(y, P.y, on) }
      P.s = (ang / (2 * Math.PI)) * Math.round(2 * Math.PI * info.row.rx / b.tile); P.t = v * (lt + ls) / b.tile
    } })
    // sock, shoe
    const sh2 = spec.shoe, fd = V(...l.toe).normalize(), down = V(0, -1, 0).addScaledVector(fd, fd.y).normalize(), A = l.A, sc = sh2.len
    const at = (along, drop) => arr(A.clone().addScaledVector(fd, along * sc).addScaledVector(down, drop * sc))
    S.set({ c: sh2.sock, rough: 0.9, bump: 0.5, sel: 3, warm: 0, rim: 0.3, bone: bs })
    S.tube([{ p: q(l.A, dSn, -0.07), rx: rr[4] * 0.8 }, { p: q(l.A, dSn, 0.0), rx: rr[4] * 0.86 }], { side: [1, 0, 0], nu: spec.lod ? 6 : 10, nv: 2, cap0: 'open', cap1: 'open' })
    const soleY = sh2.sole * sc
    S.set({ c: sh2.c, rough: sh2.rough, bump: 0.4, sel: 3, warm: 0, rim: 0.1, bone: bfo })
    S.tube([
      { p: at(-0.25, 0.17), rx: 0.155 * sc, ry: 0.17 * sc, n: 2.4 }, { p: at(-0.12, 0.16), rx: 0.18 * sc, ry: 0.2 * sc, n: 2.4 }, { p: at(0.1, 0.19), rx: 0.19 * sc, ry: 0.17 * sc, n: 2.5 },
      { p: at(0.38, 0.235), rx: 0.2 * sc, ry: 0.125 * sc, n: 2.6 }, { p: at(0.62, 0.26), rx: 0.185 * sc, ry: 0.1 * sc, n: 2.6 }, { p: at(0.72, 0.27), rx: 0.15 * sc, ry: 0.085 * sc, n: 2.5 },
    ], { side: [1, 0, 0], nu: spec.lod ? 8 : 16, nv: spec.lod ? 6 : 12, capLen: 0.85, nc: 4, fn: (P) => {
      // flat underneath; the sole a band of its own colour
      const rel = V(P.x, P.y, P.z).sub(A), dn = rel.dot(down), lim = 0.345 * sc
      if (dn > lim - 0.01) { const over = dn - (lim - 0.01), nd = lim - 0.01 + 0.01 * (1 - Math.exp(-over / 0.01)); P.x += down.x * (nd - dn); P.y += down.y * (nd - dn); P.z += down.z * (nd - dn) }
      const dn2 = Math.min(dn, lim); if (dn2 > lim - soleY) { paint(P, sh2.soleC); P.rough = 0.7; P.bump = 0.1 }
    } })
    // the ankle of a boot or the tongue and collar of a trainer
    S.tube([{ p: q(l.A, dSn, -sh2.shaft), rx: rr[4] * sh2.shaftR }, { p: q(l.A, dSn, 0.01), rx: rr[4] * sh2.shaftR * 0.98 }, { p: at(-0.05, 0.12), rx: 0.17 * sc }], { side: [1, 0, 0], nu: spec.lod ? 6 : 12, nv: 4, cap0: 'open', cap1: 'open', fn: (P, v) => two(P, bs, bfo, sstep(0.3, 0.8, v)) })
  }

  // ---- neck
  S.set({ c: c.skin, rough: 0.6, bump: 0.2, sel: 3, warm: 1, rim: 0.1, u: ATLAS.white[0], v: ATLAS.white[1] })
  {
    const n0 = sp(dN - 0.03), n1 = hp(0, -0.062, -0.02), nr = spec.neckR
    S.tube([{ p: n0, rx: nr * 1.12, ry: nr * 1.05 }, { p: [lerp(n0[0], n1[0], 0.5), lerp(n0[1], n1[1], 0.5), lerp(n0[2], n1[2], 0.5)], rx: nr, ry: nr * 0.95 }, { p: n1, rx: nr * 1.02, ry: nr }, { p: hp(0, -0.02, -0.022), rx: nr * 1.0, ry: nr }], { side: [1, 0, 0], nu: spec.lod ? 10 : 18, nv: 8, cap0: 'open', cap1: 'open', fn: (P, v) => { P.b0 = B.chest; P.w0 = 1 - sstep(0, 0.45, v); P.b1 = B.neck; P.w1 = sstep(0, 0.45, v) * (1 - sstep(0.5, 0.95, v)); P.b2 = B.head; P.w2 = sstep(0.5, 0.95, v); P.s = P.x * 34; P.t = P.y * 34 } })
  }

  // ---- head, hair
  const HM = new THREE.Matrix4().makeScale(hs, hs, hs).setPosition(headC[0], headC[1], headC[2])
  S.with(HM, () => { buildHead(S, R, spec, prof); spec.hairdo(S, prof, spec, B, hairShell) })

  // ---- what they wear round the neck, and other extras
  spec.extras?.(S, { sp, B, R, hp, prof, arms, legs, neckB, headC, spec })

  const geo = S.geometry()
  const mesh = new THREE.SkinnedMesh(geo, spec.material)
  const group = new THREE.Group(); group.name = spec.name
  group.add(R.bones[0]); group.add(mesh)
  group.updateMatrixWorld(true)
  mesh.bind(R.skeleton())
  mesh.castShadow = true; mesh.receiveShadow = true
  mesh.frustumCulled = true
  return { group, mesh, rig: R, arms, legs, headC, pivot, hs, hp, sp, prof, spec, triangles: S.triangles }
}
