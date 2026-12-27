// The buildings that are one of a kind: the church of Hirschbach, the inn, the station building, the lake chapel.
import * as THREE from 'three'
import { rgb, mul, mix, rectColliders } from './kit.js'
import { tint, decalUV } from './materials.js'
import { wall, windowFill, doorFill, gableRoof, house, flowerBox } from './buildings.js'

const D2R = Math.PI / 180
const GOLD = 0xb39236

/** A wall from P to Q ([x, z] in the current frame; the outside is to the right of P -> Q seen from above with +Z down). */
function wallSeg(b, P, Q, y, H, key, ops, colAt, fills, lines = []) {
  const W = Math.hypot(Q[0] - P[0], Q[1] - P[1])
  b.sub(P[0], y, P[1], Math.atan2(Q[1] - P[1], Q[0] - P[0]), () => { wall(b, key, W, H, ops, colAt, { lines, uo: P[0] + P[1], vo: y }); fills?.(W) })
}

/** A roof plane with thickness: pts counter-clockwise seen from above. */
export function roofSlab(b, key, pts, col, th = 0.14, under = null) {
  b.poly(key, pts, col, { uAxis: [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]] })
  const low = pts.map(p => [p[0], p[1] - th, p[2]]), uc = under ?? tint('wood', 0x33261c)
  b.poly('wood.nc', low.slice().reverse(), uc)
  for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; b.quad('wood.nc', low[i], low[j], pts[j], pts[i], uc, { swap: true }) }
}

function louvres(b, o, r = 0.3) {
  const R = o.w / 2, cx = o.x + R, ys_ = o.y + o.h - R, rc = tint('plaster', 0xbdb9ac)
  b.quad('plaster.nc', [o.x, o.y, 0], [o.x, o.y, -r], [o.x, ys_, -r], [o.x, ys_, 0], rc)
  b.quad('plaster.nc', [o.x + o.w, o.y, -r], [o.x + o.w, o.y, 0], [o.x + o.w, ys_, 0], [o.x + o.w, ys_, -r], rc)
  b.quad('plaster.nc', [o.x, o.y, 0], [o.x + o.w, o.y, 0], [o.x + o.w, o.y, -r], [o.x, o.y, -r], rc)
  for (let k = 0; k < 8; k++) {
    const t0 = Math.PI * k / 8, t1 = Math.PI * (k + 1) / 8, p0 = [cx - R * Math.cos(t0), ys_ + R * Math.sin(t0)], p1 = [cx - R * Math.cos(t1), ys_ + R * Math.sin(t1)]
    b.quad('plaster.nc', [p0[0], p0[1], -r], [p1[0], p1[1], -r], [p1[0], p1[1], 0], [p0[0], p0[1], 0], mul(rc, 0.85))
  }
  b.quad('matte.nc', [o.x, o.y, -r], [o.x + o.w, o.y, -r], [o.x + o.w, o.y + o.h, -r], [o.x, o.y + o.h, -r], rgb(0x0c0b0a))
  const lc = tint('wood', 0x3a2c20)
  for (let y = o.y + 0.18; y < o.y + o.h - 0.25; y += 0.3) {
    const half = y > ys_ ? Math.sqrt(Math.max(0, R * R - (y - ys_) ** 2)) : R
    if (half > 0.1) b.obox('wood.nc', [cx, y, -r + 0.12], [half, 0, 0], [0, 0.09, -0.06], [0, 0.012, 0.018], lc, { grain: 0 })
  }
}

export function buildChurch(S, F) {
  const { b } = S
  const uc = 44, vc = 129
  const [wx, wz] = F.p(uc, vc), h = F.head(1, 0)        // local +X = east along the line, +Z = towards the railway (south)
  const Wn = 11, Ln = 21, Hn = 8.2, pitch = 52, T = 5.6, Ht = 23.6
  const white = tint('plaster', 0xf3f0e7), foot = tint('plaster', 0x8a8778), shade = mul(white, 0.74)
  const xt = -Ln / 2 - T / 2 + 0.25                                                // tower centre
  const g = S.groundUnder(wx, wz, h, Ln / 2 + 8, Wn / 2 + 1), yF = g.max + 0.45
  S.touch(wx, wz, 30)
  const colAt = (Htop) => (y) => { let q = white; if (y < 0.9) q = mix(foot, white, Math.max(0, y - 0.1) / 0.8); if (y > Htop - 0.6) q = mix(q, shade, (y - Htop + 0.6) / 0.6); return q }
  let vanePos = null
  b.at(wx, yF, wz, h, () => {
    // ---- nave: kit frame turned so that its ridge (kit Z) lies along the church's X, front gable to the west ----
    b.sub(0, 0, 0, Math.PI / 2, () => {
      b.box('stone', 0, -1.4, 0, Wn + 0.3, 2.8, Ln + 0.3, tint('stone', 0x8f8b80), { skip: 'y' })
      const arches = (W, n, w, hh, y) => Array.from({ length: n }, (_, k) => ({ x: W * (k + 0.5) / n - w / 2, y, w, h: hh, arch: true }))
      const fill = (ops) => () => { for (const o of ops) windowFill(b, o, { key: 'plaster', col: white, reveal: 0.28 }) }
      const sideOps = arches(Ln - 3, 4, 1.3, 4.5, 2.5).map(o => ({ ...o, x: o.x + 0.2 }))
      const sideOps2 = sideOps.map(o => ({ ...o, x: Ln - o.x - o.w }))
      wallSeg(b, [-Wn / 2, Ln / 2], [Wn / 2, Ln / 2], 0, Hn, 'plaster', [], colAt(Hn), null, [0.1, 0.9, Hn - 0.6])                 // west front
      wallSeg(b, [Wn / 2, Ln / 2], [Wn / 2, -Ln / 2], 0, Hn, 'plaster', sideOps, colAt(Hn), fill(sideOps), [0.1, 0.9, Hn - 0.6])
      wallSeg(b, [Wn / 2, -Ln / 2], [-Wn / 2, -Ln / 2], 0, Hn, 'plaster', [], colAt(Hn), null, [0.1, 0.9, Hn - 0.6])
      wallSeg(b, [-Wn / 2, -Ln / 2], [-Wn / 2, Ln / 2], 0, Hn, 'plaster', sideOps2, colAt(Hn), fill(sideOps2), [0.1, 0.9, Hn - 0.6])
      const rise = (Wn / 2) * Math.tan(pitch * D2R)
      for (const s of [1, -1]) b.sub(-s * Wn / 2, Hn, s * Ln / 2, s > 0 ? 0 : Math.PI, () => {
        b.poly('plaster', [[0, 0, 0], [Wn, 0, 0], [Wn / 2, rise, 0]], white, { uAxis: [1, 0, 0], vo: Hn })
        if (s < 0) b.disc('matte.nc', Wn / 2, rise * 0.42, 0.02, 0.55, 16, rgb(0x0e0f12))                                           // a round light over the choir
      })
      gableRoof(b, Wn, Ln, Hn, { pitch, oe: 0.55, og: 0.3, key: 'roof', col: tint('roof', 0x74483a), wood: tint('wood', 0x3a2c20), gutterCol: 0x5d5245, plinth: 0.45 })
      // ---- choir: narrower, lower, three-sided end -------------------------------------------------------------
      const hc = 3.9, Hc = 6.6, zb = -Ln / 2, z1 = zb - 4.4, z2 = zb - 7.0, k = 0.44
      const P = [[hc, zb], [hc, z1], [hc * k, z2], [-hc * k, z2], [-hc, z1], [-hc, zb]]
      b.poly('stone', [[hc + 0.12, -2.8, zb], [hc + 0.12, -2.8, z1 - 0.05], [hc * k + 0.07, -2.8, z2 - 0.12], [-hc * k - 0.07, -2.8, z2 - 0.12], [-hc - 0.12, -2.8, z1 - 0.05], [-hc - 0.12, -2.8, zb]].reverse(), tint('stone', 0x8f8b80))
      for (let i = 0; i < 5; i++) {
        const W = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])
        const ops = i === 0 || i === 4 ? [{ x: W / 2 - 0.5, y: 2.2, w: 1.0, h: 3.3, arch: true }] : [{ x: W / 2 - 0.5, y: 2.2, w: 1.0, h: 3.3, arch: true }]
        wallSeg(b, P[i], P[i + 1], 0, Hc, 'plaster', ops, colAt(Hc), () => { for (const o of ops) windowFill(b, o, { key: 'plaster', col: white, reveal: 0.26 }) }, [0.1, 0.9, Hc - 0.6])
        wallSeg(b, P[i], P[i + 1], -2.8, 2.8, 'stone', [], () => tint('stone', 0x8f8b80), null)
      }
      const ov = 0.4, t = Math.tan(pitch * D2R), yE = Hc - ov * t, yA = Hc + hc * t, f = (hc + ov) / hc
      const E = [[hc + ov, yE, zb], [hc + ov, yE, z1 - ov * 0.3], [hc * k * f, yE, z2 - ov], [-hc * k * f, yE, z2 - ov], [-hc - ov, yE, z1 - ov * 0.3], [-hc - ov, yE, zb]]
      const A = [0, yA, z1], R0 = [0, yA, zb], rc = tint('roof', 0x74483a)
      roofSlab(b, 'roof', [E[0], E[1], A, R0], rc); roofSlab(b, 'roof', [E[1], E[2], A], rc); roofSlab(b, 'roof', [E[2], E[3], A], rc)
      roofSlab(b, 'roof', [E[3], E[4], A], rc); roofSlab(b, 'roof', [E[4], E[5], R0, A], rc)
      b.cyl('roof.nc', [0, yA + 0.04, zb], [0, yA + 0.04, z1], 0.11, 0.11, 6, mul(rc, 0.8), { caps: 'b' })
      // a small sacristy against the choir's north side
      b.sub(-hc - 1.6, 0, zb - 2.3, 0, () => {
        const end = (z, flip) => b.poly('plaster', [[-1.6, -2.5, z], [1.6, -2.5, z], [1.6, 3.8, z], [-1.6, 2.6, z]], white, { uAxis: [1, 0, 0], flip })
        end(2.1, false); end(-2.1, true)
        b.quad('plaster', [-1.6, -2.5, -2.1], [-1.6, -2.5, 2.1], [-1.6, 2.6, 2.1], [-1.6, 2.6, -2.1], white)
        roofSlab(b, 'roof', [[-1.95, 2.52, 2.45], [1.6, 3.9, 2.45], [1.6, 3.9, -2.45], [-1.95, 2.52, -2.45]], rc)
      })
    })
    // ---- tower ------------------------------------------------------------------------------------------------
    b.sub(xt, 0, 0, 0, () => {
      b.box('stone', 0, -1.4 + 0.5, 0, T + 0.3, 2.8 + 1.0, T + 0.3, tint('stone', 0x8f8b80), { skip: 'y' })
      const belfry = [{ x: T / 2 - 1.3, y: 18.4, w: 1.05, h: 2.7, arch: true }, { x: T / 2 + 0.25, y: 18.4, w: 1.05, h: 2.7, arch: true }]
      const slit = (y) => ({ x: T / 2 - 0.22, y, w: 0.44, h: 1.3 })
      const frames = [
        { name: 'south', P: [-T / 2, T / 2], Q: [T / 2, T / 2], ops: [slit(6.5), slit(11.2), ...belfry], clock: true },
        { name: 'east', P: [T / 2, T / 2], Q: [T / 2, -T / 2], ops: [...belfry], clock: true },
        { name: 'north', P: [T / 2, -T / 2], Q: [-T / 2, -T / 2], ops: [slit(6.5), slit(11.2), ...belfry], clock: true },
        { name: 'west', P: [-T / 2, -T / 2], Q: [-T / 2, T / 2], ops: [{ x: T / 2 - 0.9, y: 0, w: 1.8, h: 3.3, arch: true, door: true }, slit(8.2), ...belfry], clock: true },
      ]
      const tcol = (y) => { let q = white; if (y < 1.0) q = mix(foot, white, Math.max(0, y - 0.1) / 0.9); if (y > Ht - 0.5) q = mix(q, shade, (y - Ht + 0.5) / 0.5); return q }
      for (const f of frames) wallSeg(b, f.P, f.Q, 0, Ht, 'plaster', f.ops, tcol, () => {
        for (const o of f.ops) {
          if (o.door) doorFill(b, o, { key: 'plaster', col: white, reveal: 0.35, doorCol: tint('wood', 0x3d2a1c) })
          else if (o.arch) louvres(b, o)
          else windowFill(b, o, { key: 'plaster', col: white, reveal: 0.3, frame: 0x3a3028, bars: false })
        }
        if (f.clock) { b.disc('gloss.nc', T / 2, 15.9, 0.04, 1.42, 28, rgb(GOLD)); b.disc('decal.nc', T / 2, 15.9, 0.07, 1.32, 28, 0xffffff, decalUV('clockChurch')) }
        // string courses and the cornice
        for (const [y, hh, out] of [[14.0, 0.18, 0.06], [17.9, 0.18, 0.06], [Ht - 0.18, 0.36, 0.16]]) b.box('plaster.nc', T / 2, y, out / 2, T + 2 * out, hh, out, tint('plaster', 0xd4d0c2), { skip: 'z' })
        if (f.name === 'west') { b.box('stone.nc', T / 2, -0.12, 0.5, 2.6, 0.2, 1.0, tint('stone', 0xa29e93)); b.box('stone.nc', T / 2, -0.3, 1.15, 2.6, 0.2, 0.4, tint('stone', 0xa29e93)) }
      }, [0.1, 1.0, Ht - 0.5])
      // the spire: square at the eaves, eight-sided above, shingled in dark red
      const sc = tint('shingle', 0x612c22), a = T / 2 + 0.32, y0 = Ht, hb = 2.6, r8 = 2.15, y1 = y0 + hb, yTop = y0 + 16.5
      const o8 = (ang) => [Math.cos(ang) * r8 / Math.cos(22.5 * D2R), y1, Math.sin(ang) * r8 / Math.cos(22.5 * D2R)]
      const V8 = Array.from({ length: 8 }, (_, k) => o8((k * 45 + 22.5) * D2R))     // V8[k] at k * 45 + 22.5 degrees (from +X towards +Z)
      const apex = [0, yTop, 0]
      for (let k = 0; k < 8; k++) b.tri('shingle', V8[(k + 1) % 8], V8[k], apex, sc)
      const cornersSq = [[a, y0, a], [-a, y0, a], [-a, y0, -a], [a, y0, -a]]         // at 45, 135, 225, 315 degrees
      for (let c = 0; c < 4; c++) {
        const C0 = cornersSq[c], C1 = cornersSq[(c + 1) % 4]
        const va = V8[(2 * c) % 8], vb = V8[(2 * c + 1) % 8], vc2 = V8[(2 * c + 2) % 8]
        b.tri('shingle', C0, va, vb, sc)                                               // the broach over the corner
        b.quad('shingle', C1, C0, vb, vc2, sc)                                         // the face between two corners
      }
      // eaves board under the spire
      b.box('wood.nc', 0, y0 - 0.06, 0, 2 * a, 0.12, 2 * a, tint('wood', 0x33261c))
      // ball and cross
      const gc = rgb(GOLD)
      b.geom('gloss.nc', new THREE.SphereGeometry(0.34, 12, 8), gc, new THREE.Matrix4().makeTranslation(0, yTop + 0.1, 0))
      b.box('gloss.nc', 0, yTop + 1.25, 0, 0.08, 1.9, 0.08, gc); b.box('gloss.nc', 0, yTop + 1.5, 0, 0.08, 0.08, 0.9, gc)
      vanePos = b.world(0, yTop + 2.35, 0)
    })
  })
  // colliders: nave, tower, choir
  const c = Math.cos(h), s = Math.sin(h), at = (lx, lz) => [wx + c * lx - s * lz, wz + s * lx + c * lz]
  rectColliders(S.colliders, wx, wz, h, Ln / 2, Wn / 2, yF - 3, yF + 8)
  { const p = at(xt, 0); rectColliders(S.colliders, p[0], p[1], h, T / 2, T / 2, yF - 3, yF + 8) }
  { const p = at(Ln / 2 + 3.4, 0); rectColliders(S.colliders, p[0], p[1], h, 3.6, 3.9, yF - 3, yF + 8) }
  // far stand-in
  S.lod.at(wx, yF, wz, h, () => {
    const L = S.lod, w = rgb(0xf3f0e7), r = rgb(0x74483a), rise = (Wn / 2) * Math.tan(pitch * D2R)
    L.box('proxy', 0, Hn / 2 - 1, 0, Ln, Hn + 2, Wn, w, { skip: 'yY' })
    L.quad('proxy', [-Ln / 2, Hn, Wn / 2 + 0.5], [Ln / 2, Hn, Wn / 2 + 0.5], [Ln / 2, Hn + rise, 0], [-Ln / 2, Hn + rise, 0], r)
    L.quad('proxy', [Ln / 2, Hn, -Wn / 2 - 0.5], [-Ln / 2, Hn, -Wn / 2 - 0.5], [-Ln / 2, Hn + rise, 0], [Ln / 2, Hn + rise, 0], r)
    L.tri('proxy', [Ln / 2, Hn, -Wn / 2], [Ln / 2, Hn, Wn / 2], [Ln / 2, Hn + rise, 0], w)
    L.box('proxy', Ln / 2 + 3.3, 2.5, 0, 6.6, 9, 7.8, w, { skip: 'yY' })
    L.box('proxy', xt, Ht / 2 - 1, 0, T, Ht + 2, T, w, { skip: 'yY' })
    const a = T / 2 + 0.3, sc = rgb(0x612c22), ap = [xt, Ht + 16.5, 0]
    const q = [[xt + a, Ht, a], [xt - a, Ht, a], [xt - a, Ht, -a], [xt + a, Ht, -a]]
    for (let k = 0; k < 4; k++) L.tri('proxy', q[(k + 1) % 4], q[k], ap, sc)
  })
  S.vane = vanePos
  S.church = { wx, wz, h, yF, at }
}

/** The weather vane on the spire: a cockerel on an arrow, its own little mesh so it can turn in the wind. */
export function makeVane(mat) {
  const sh = new THREE.Shape()
  // arrow shaft with a head, and a cockerel standing on it (outline, metres)
  const pts = [[-0.75, -0.02], [0.5, -0.02], [0.5, -0.1], [0.78, 0], [0.5, 0.1], [0.5, 0.02], [0.2, 0.02], [0.24, 0.14], [0.34, 0.2], [0.42, 0.34], [0.4, 0.44], [0.46, 0.5], [0.38, 0.52], [0.36, 0.6], [0.3, 0.56], [0.26, 0.46], [0.16, 0.36], [0.02, 0.34], [-0.12, 0.42], [-0.3, 0.62], [-0.34, 0.44], [-0.3, 0.28], [-0.2, 0.16], [-0.1, 0.1], [-0.08, 0.02], [-0.75, 0.02]]
  sh.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) sh.lineTo(p[0], p[1])
  const g = new THREE.ShapeGeometry(sh)
  const n = g.attributes.position.count, col = new Float32Array(n * 3); const c = rgb(GOLD)
  for (let i = 0; i < n; i++) col.set(c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const m = mat.clone(); m.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(g, m); mesh.name = 'scenery-vane'; mesh.castShadow = false
  return mesh
}

export function buildInn(S, F) {
  const { b, rnd } = S
  const [wx, wz] = F.p(-16, 121.5), h = F.face(0, -1)                   // gable towards the valley
  const P = { w: 13, d: 17, storeys: 3, sh: 2.9, knee: 0.5, pitch: 26, oe: 1.4, og: 1.7, plaster: 0xeee3c6, timber: 0x3b2a1e, upper: 'plaster', gable: 'wood', roofKey: 'roof', roofCol: 0x7c4d3a,
    shutters: 0x2f4a36, balcony: 2, balconyStorey: 2, flowers: true, chimneys: 2, smoke: true, door: 'front', woodpile: 'left', spacing: 2.5, winH: 1.3, plinth: 0.4, litShare: 0.5 }
  S.place(wx, wz, h, P.w, P.d, P.plinth, (drop) => {
    house(b, S, { ...P, drop })
    b.sub(0, 0, P.d / 2, 0, () => {
      // the painted name board, the wrought-iron sign with the stag, a lamp over the door
      b.box('wood.nc', 0, 2.62, 0.03, 6.3, 0.72, 0.05, tint('wood', 0x3a2617), { skip: 'z', grain: 0 })
      b.sign('decal.nc', 0, 2.62, 0.062, 6.1, 0.56, decalUV('inn'))
      const x = P.w / 2 - 0.25, bl = rgb(0x18181a)
      b.cyl('gloss.nc', [x, 4.6, 0], [x, 4.6, 1.7], 0.025, 0.025, 5, bl, { caps: 'b' })
      b.cyl('gloss.nc', [x, 5.3, 0], [x, 4.62, 1.3], 0.018, 0.018, 5, bl, { caps: '' })
      for (const z of [0.9, 1.5]) b.cyl('gloss.nc', [x, 4.6, z], [x, 4.3, z], 0.012, 0.012, 4, bl, { caps: '' })
      b.sub(x, 3.82, 1.2, Math.PI / 2, () => {
        b.cyl('gloss.nc', [0, 0, -0.025], [0, 0, 0.025], 0.5, 0.5, 20, rgb(GOLD), { caps: '' })
        b.disc('decal.nc', 0, 0, 0.026, 0.48, 20, 0xffffff, decalUV('stag')); b.disc('decal.nc', 0, 0, -0.026, 0.48, 20, 0xffffff, decalUV('stag'), true)
      })
      // benches and tables in front
      for (const tx of [-4.2, 3.6]) beerTable(b, tx, -P.plinth, 2.4, rnd)
    })
  })
}

function beerTable(b, x, y, z, rnd) {
  const wc = tint('wood', 0x6b4f36), a = (rnd() - 0.5) * 0.3
  b.sub(x, y, z, a, () => {
    b.box('wood.nc', 0, 0.74, 0, 2.2, 0.05, 0.7, wc, { grain: 0 })
    for (const s of [-1, 1]) { b.box('wood.nc', 0, 0.44, s * 0.62, 2.2, 0.04, 0.26, wc, { grain: 0 }); for (const e of [-0.9, 0.9]) { b.box('wood.nc', e, 0.21, s * 0.62, 0.06, 0.43, 0.22, mul(wc, 0.8)); } }
    for (const e of [-0.9, 0.9]) b.box('wood.nc', e, 0.36, 0, 0.07, 0.72, 0.5, mul(wc, 0.8))
  })
}

/** The station building at the back edge of the platform. HALT: { mid, back, top, side }. */
export function buildStation(S, F, HALT) {
  const { b, rnd } = S
  const W = 8.0, L = 17.0, vFront = HALT.back + 0.15                    // platform-side wall
  const [wx, wz] = F.p(0, vFront + W / 2), h = F.head(0, 1)             // local +X = towards the village, +Z = along the line (east)
  const yF = HALT.top
  const g = S.groundUnder(wx, wz, h, W / 2, L / 2)
  const P = { w: W, d: L, storeys: 2, sh: 3.0, knee: 0.5, pitch: 29, oe: 1.25, og: 1.3, plaster: 0xe7d9ad, timber: 0x3d2c1f, upper: 'wood', gable: 'wood', roofKey: 'roof', roofCol: 0x6b4a3c,
    shutters: 0x2f4a36, doors: ['right', 'left'], chimneys: 2, smoke: true, spacing: 2.9, winW: 1.05, winH: 1.5, sill: 0.9, plinth: yF - g.min + 0.1, drop: 1.6, flowers: true, litShare: 0.5, blank: { back: 0.3, front: 0.3, left: 0, right: 0 } }
  S.touch(wx, wz, 14)
  b.at(wx, yF, wz, h, () => {
    const built = house(b, S, { ...P, steps: false })
    const wc = tint('wood', 0x3d2c1f), wd = mul(wc, 0.75)
    // platform side (the kit's left wall): canopy on brackets, name board, clock, bench, timetable
    b.sub(-W / 2, 0, -L / 2, Math.PI / 2, () => {
      const dp = 2.1, y0 = 3.55, y1 = 3.22
      roofSlab(b, 'roof', [[-0.6, y1, dp], [L + 0.6, y1, dp], [L + 0.6, y0, 0.02], [-0.6, y0, 0.02]], tint('roof', 0x6b4a3c), 0.12, wd)
      for (let x = 0.5; x < L; x += (L - 1) / 5) { b.beam('wood.nc', [x, 2.35, 0.02], [x, y1 - 0.12 + (dp - 1.55) * 0.02, 1.55], 0.12, 0.14, wc); b.beam('wood.nc', [x, y0 - 0.2, 0.02], [x, y1 - 0.17, dp - 0.1], 0.12, 0.14, wc) }
      b.cyl('gloss.nc', [-0.6, y1 - 0.04, dp + 0.07], [L + 0.6, y1 - 0.04, dp + 0.07], 0.06, 0.06, 6, rgb(0x7d8284), { caps: 'ab' })
      // the name on the canopy's edge, readable from the platform and from the train
      b.box('matte.nc', L / 2, y1 - 0.46, dp + 0.03, 4.3, 0.74, 0.05, rgb(0x16181c))
      b.sign('decal.nc', L / 2, y1 - 0.46, dp + 0.06, 4.14, 0.69, decalUV('station'))
      // the clock on a bracket, readable along the platform
      b.cyl('gloss.nc', [3.2, 3.0, 0.02], [3.2, 3.0, 0.95], 0.03, 0.03, 5, rgb(0x1c1c1e), { caps: '' })
      b.sub(3.2, 2.72, 0.95, Math.PI / 2, () => {
        b.cyl('gloss.nc', [0, 0, -0.07], [0, 0, 0.07], 0.36, 0.36, 20, rgb(0x1c1c1e), { caps: '' })
        b.disc('decal.nc', 0, 0, 0.071, 0.34, 20, 0xffffff, decalUV('clock')); b.disc('decal.nc', 0, 0, -0.071, 0.34, 20, 0xffffff, decalUV('clock'), true)
      })
      for (const x of [5.6, 12.6]) bench(b, x, 0, 0.42)
      b.box('matte.nc', 9.6, 1.55, 0.06, 1.0, 1.3, 0.08, rgb(0x2a3440), { skip: 'z' }); b.sign('decal.nc', 9.6, 1.55, 0.105, 0.86, 1.1, decalUV('timetable'))
      void rnd; void flowerBox
    })
    // gable ends: the name again
    for (const s of [1, -1]) b.sub(-s * W / 2, 0, s * L / 2, s > 0 ? 0 : Math.PI, () => { b.box('matte.nc', W / 2, 3.44, 0.085, 3.5, 0.62, 0.05, rgb(0x16181c), { skip: 'z' }); b.sign('decal.nc', W / 2, 3.44, 0.115, 3.36, 0.56, decalUV('station')) })
    // street side: steps down to the forecourt
    b.sub(W / 2, 0, L / 2, -Math.PI / 2, () => {
      const hgt = P.plinth, n = Math.max(2, Math.ceil(hgt / 0.17)), hs = hgt / n, st = tint('stone', 0xa29e93), x = built.doorAt.right ?? L / 2
      for (let k = 0; k < n; k++) {
        const yk = -k * hs, z0 = k === 0 ? 0 : 1.0 + (k - 1) * 0.3, z1 = 1.0 + k * 0.3
        b.box('stone.nc', x, (yk - hgt - 0.3) / 2, (z0 + z1) / 2, 3.4, yk + hgt + 0.3, z1 - z0, st)
      }
      for (const s of [-1, 1]) { b.post('gloss.nc', x + s * 1.6, 0, 0.9, 0.02, 0.95, rgb(0x2a2c2e), 5); b.cyl('gloss.nc', [x + s * 1.6, 0.95, 0.9], [x + s * 1.6, 0.95 - hgt, 1.0 + (n - 1) * 0.3], 0.02, 0.02, 5, rgb(0x2a2c2e)); b.post('gloss.nc', x + s * 1.6, -hgt, 1.0 + (n - 1) * 0.3, 0.02, 0.95, rgb(0x2a2c2e), 5) }
    })
  })
}

/** A wooden bench against a wall (in wall space) or free-standing: seat along x at (x, y, z). */
export function bench(b, x, y, z, L = 1.8, col = 0x5a4632) {
  const wc = tint('wood', col), fr = rgb(0x2a2c2e)
  for (const k of [-0.13, 0, 0.13]) b.box('wood.nc', x, y + 0.45, z + k, L, 0.035, 0.11, wc, { grain: 0 })
  for (const k of [0.62, 0.8]) b.box('wood.nc', x, y + k, z - 0.22, L, 0.11, 0.03, wc, { grain: 0 })
  for (const s of [-1, 1]) { const ex = x + s * (L / 2 - 0.15); b.box('gloss.nc', ex, y + 0.22, z, 0.05, 0.44, 0.4, fr); b.box('gloss.nc', ex, y + 0.65, z - 0.22, 0.05, 0.45, 0.04, fr) }
}
