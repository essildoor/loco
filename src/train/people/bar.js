// The things from the bar: wine cooler, bottle and glasses; the ice-cream freezer; the glass and the cone as they are
// carried and handed over. BAR-ANCHOR frame: origin on the counter top, +Y up, +Z towards the customer.
import * as THREE from 'three'
import { Sculpt, Rig, lin, lerp, clamp, sstep, curve, noise3, fbm, tint, paint, rnd } from './sculpt.js'
import { figureMaterial, canvas, canvasTexture } from './materials.js'

const WH = [488 / 512, 1 - 488 / 512]
/** the atlas of the props: bottle label 256 x 192 at (0, 0), freezer sign 256 x 128 at (256, 0), white at (464..512, 464..512) */
function propAtlas() {
  const [c, g] = canvas(512, 512)
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512)
  // the label: plain, of our own design
  g.fillStyle = '#f1ead8'; g.fillRect(0, 0, 256, 192)
  g.strokeStyle = '#6f7f3a'; g.lineWidth = 3; g.strokeRect(9, 9, 238, 174); g.lineWidth = 1; g.strokeRect(15, 15, 226, 162)
  g.fillStyle = '#5e6f2e'
  // a vine leaf and a bunch of grapes, drawn simply
  g.save(); g.translate(128, 52)
  g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = 20 * (0.72 + 0.28 * Math.abs(Math.cos(a * 2.5))) * (1 - 0.25 * Math.max(0, Math.sin(a))); const x = Math.sin(a) * r, y = -Math.cos(a) * r * 0.95 + 2; i ? g.lineTo(x, y) : g.moveTo(x, y) } g.fill()
  g.restore()
  g.fillStyle = '#2f3320'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = '600 25px Georgia, serif'; g.fillText('Grüner', 128, 96); g.fillText('Veltliner', 128, 123)
  g.font = 'italic 13px Georgia, serif'; g.fillStyle = '#4c4f3a'; g.fillText('Niederösterreich · trocken', 128, 150)
  g.font = '11px Georgia, serif'; g.fillText('0,75 l · 12,5 % vol', 128, 167)
  // the sign of the freezer
  g.fillStyle = '#b3261e'; g.fillRect(256, 0, 256, 128)
  g.fillStyle = '#fff6e4'; g.font = '700 74px Helvetica, Arial, sans-serif'; g.textAlign = 'left'; g.fillText('EIS', 286, 58)
  g.font = '500 15px Helvetica, Arial, sans-serif'; g.fillText('Vanille · Erdbeere · Schoko', 286, 106)
  g.save(); g.translate(462, 60)
  g.fillStyle = '#e0a860'; g.beginPath(); g.moveTo(-15, 2); g.lineTo(15, 2); g.lineTo(0, 46); g.closePath(); g.fill()
  g.fillStyle = '#f3b6bd'; g.beginPath(); g.arc(0, -6, 17, 0, 7); g.fill(); g.fillStyle = '#fbeec2'; g.beginPath(); g.arc(0, -27, 14, 0, 7); g.fill()
  g.restore()
  return canvasTexture(c)
}

// ---- the wine glass -------------------------------------------------------------------------------------------------
const bowl = curve([[0.090, 0.0042], [0.097, 0.015], [0.109, 0.029], [0.128, 0.0378], [0.148, 0.0385], [0.178, 0.0345], [0.205, 0.0312]])
const bowlR = y => bowl(y, [])[0]
const Y0 = 0.0935, YFULL = 0.150, NU = 20, NL = 5
/** glass with its wine in one mesh; setLevel(0..1) moves the surface of the wine */
export function makeGlass(mat) {
  const S = new Sculpt(), clear = lin('#e9f2f1'), wine = lin('#e6d67c')
  S.set({ c: clear, rough: 0.05, bump: 0, warm: 0, rim: 0.085, u: WH[0], v: WH[1] })
  const prof = [[0.0, 0.0001], [0.0006, 0.033], [0.003, 0.0335], [0.005, 0.02], [0.008, 0.0048], [0.03, 0.0037], [0.085, 0.0038]]
  for (let y = 0.09; y <= 0.2051; y += 0.0115) prof.push([y, bowlR(y)])
  S.grid(NU, prof.length - 1, (u, v, P, i, j) => { const a = u * Math.PI * 2, p = prof[j]; P.x = Math.cos(a) * p[1]; P.y = p[0]; P.z = Math.sin(a) * p[1]; if (j === prof.length - 1) P.rim = 0.4 }, { closeU: true, orient: [0, 0.1, 0] })
  const base = S.count
  S.set({ c: wine, rough: 0.08, rim: 0.62 })
  S.grid(NU, NL + 2, (u, v, P, i, j) => { const a = u * Math.PI * 2, y = j <= NL ? lerp(Y0, YFULL, j / NL) : YFULL, r = j === 0 || j === NL + 2 ? 0 : bowlR(y) - 0.0011; P.x = Math.cos(a) * r; P.y = y; P.z = Math.sin(a) * r }, { closeU: true, orient: [0, 0.12, 0] })
  const geo = S.geometry(), mesh = new THREE.Mesh(geo, mat), pos = geo.attributes.position
  mesh.receiveShadow = true          // or the sun would light it through the coach roof
  mesh.renderOrder = 5
  let cur = -1
  mesh.userData.setLevel = L => {
    L = clamp(L); if (Math.abs(L - cur) < 0.004) return; cur = L
    const yl = lerp(Y0 + 0.003, YFULL, L), W = NU + 1
    for (let j = 0; j <= NL + 2; j++) for (let i = 0; i < W; i++) {
      const a = i / NU * Math.PI * 2, y = j <= NL ? lerp(Y0, yl, j / NL) : yl, r = L <= 0.001 ? 0 : j === 0 || j === NL + 2 ? 0 : bowlR(y) - 0.0011
      pos.setXYZ(base + j * W + i, Math.cos(a) * r, L <= 0.001 ? Y0 : y, Math.sin(a) * r)
    }
    pos.needsUpdate = true
  }
  mesh.userData.setLevel(0)
  return mesh
}

// ---- the cone ---------------------------------------------------------------------------------------------------------
/** a waffle cone with a scoop of strawberry and one of vanilla on top: a skinned mesh so that the scoops can be eaten away */
export function makeCone(mat) {
  const S = new Sculpt(), R = new Rig()
  R.add('cone', null, [0, 0, 0]); R.add('s1', 'cone', [0, 0.106, 0]); R.add('s2', 's1', [0, 0.148, 0.003]); R.add('wafer', 'cone', [0, 0.112, 0])
  const B = R.ix, waffle = lin('#c98d45'), wd = lin('#a56a2c')
  S.set({ c: waffle, rough: 0.8, bump: 1.0, sel: 1, warm: 0.3, rim: 0.25, bone: B.cone, u: WH[0], v: WH[1] })
  S.tube([{ p: [0, 0.0, 0], rx: 0.0045 }, { p: [0, 0.05, 0], rx: 0.0138 }, { p: [0, 0.108, 0], rx: 0.0262 }, { p: [0, 0.114, 0], rx: 0.0272 }], { side: [1, 0, 0], nu: 18, nv: 12, nc: 2, cap1: 'open', fn: (P, v, ang) => { P.s = ang / 6.283 * 3; P.t = v * 2.2; tint(P, wd, 0.35 * (0.5 + 0.5 * Math.sin(ang * 3 + v * 9))); if (v > 0.96) tint(P, wd, 0.3) } })
  const scoop = (c, r, col, col2, bone, seed) => {
    S.set({ c: col, rough: 0.5, bump: 0.55, sel: 3, warm: 0.8, rim: 0.3, bone })
    S.ball(c, [r, r * 0.95, r], { nu: 22, nv: 16, fn: (P, dx, dy, dz) => {
      // lumpy from the scoop, with the ragged skirt it leaves at the bottom
      const n = fbm(dx * 2.2 + seed, dy * 2.2, dz * 2.2, 3) - 0.5, skirt = Math.exp(-(((dy + 0.42) / 0.2) ** 2))
      const k = 1 + 0.1 * n + skirt * (0.11 + 0.1 * (noise3(Math.atan2(dz, dx) * 2.3 + seed, 1, 2) - 0.5))
      P.x = c[0] + (P.x - c[0]) * k; P.z = c[2] + (P.z - c[2]) * k; P.y = c[1] + (P.y - c[1]) * (1 + 0.06 * n)
      if (dy < -0.5) { const q = (-dy - 0.5) * 2; P.x = lerp(P.x, c[0] + (P.x - c[0]) * 0.72, q); P.z = lerp(P.z, c[2] + (P.z - c[2]) * 0.72, q) }
      tint(P, col2, clamp(0.5 + 3 * n)); P.s = dx * 2; P.t = dy * 2
    } })
  }
  scoop([0, 0.128, 0], 0.0305, lin('#eea4ad'), lin('#d97f8d'), B.s1, 1.5)
  scoop([0.002, 0.171, 0.003], 0.0285, lin('#f6ebc3'), lin('#ecd9a0'), B.s2, 6.5)
  const geo = S.geometry(), mesh = new THREE.SkinnedMesh(geo, mat), g = new THREE.Group()
  g.add(R.bones[0], mesh); g.updateMatrixWorld(true); mesh.bind(R.skeleton()); mesh.frustumCulled = false; mesh.receiveShadow = true
  /** eaten: 0 = untouched, 0.45 = the vanilla gone, 0.85 = the strawberry down to the cone, 1 = all gone */
  g.userData.setEaten = e => {
    const a = clamp(e / 0.45), b = clamp((e - 0.4) / 0.45), c = clamp((e - 0.85) / 0.15)
    R.s2.scale.setScalar(Math.max(0.001, 1 - a)); R.s2.position.y = R.s2.userData.rest.y - 0.02 * a
    R.s1.scale.set(1 - 0.25 * b, Math.max(0.001, 1 - 0.93 * b), 1 - 0.25 * b); R.s1.position.y = R.s1.userData.rest.y - 0.012 * b
    R.cone.scale.setScalar(Math.max(0.001, 1 - c))
  }
  g.userData.mesh = mesh
  return g
}

// ---- the bar ----------------------------------------------------------------------------------------------------------
export function makeBar() {
  const map = propAtlas()
  const solid = figureMaterial('prop', { map, side: THREE.DoubleSide })
  const glassMat = figureMaterial('prop', { map, side: THREE.DoubleSide, transparent: true, depthWrite: false })
  const food = figureMaterial('figure', { side: THREE.FrontSide })
  const lab = (fx, fy) => [fx * 0.5, 1 - (1 - fy) * 0.375], sign = (fx, fy) => [0.5 + fx * 0.5, 1 - (1 - fy) * 0.25]

  // ---------------- wine
  const wine = new THREE.Group(); wine.name = 'barWine'
  const CO = [-0.078, 0, -0.07]          // the cooler
  {
    const S = new Sculpt(), steel = lin('#aeb3b8')
    S.set({ c: steel, rough: 0.24, bump: 0.25, sel: 2, warm: 1, rim: 0, u: WH[0], v: WH[1] })       // warm = metalness for a prop
    const pr = [[0.0, 0.0001], [0.0, 0.066], [0.004, 0.069], [0.1, 0.0725], [0.19, 0.076], [0.196, 0.0795], [0.2, 0.077], [0.194, 0.0735], [0.1, 0.07], [0.03, 0.067], [0.026, 0.0001]]
    S.grid(28, pr.length - 1, (u, v, P, i, j) => { const a = u * Math.PI * 2, p = pr[j]; P.x = CO[0] + Math.cos(a) * p[1]; P.y = p[0]; P.z = CO[2] + Math.sin(a) * p[1]; P.s = u * 3; P.t = p[0] * 60; if (j > 6) P.rough = 0.4 }, { closeU: true, orient: [CO[0], 0.1, CO[2]] })
    // ice: a lumpy white surface and a few cubes proud of it
    S.set({ c: lin('#dfe9ee'), rough: 0.18, bump: 0.3, sel: 3, warm: 0, rim: 0 })
    S.grid(18, 8, (u, v, P) => { const a = u * Math.PI * 2, r = v * 0.0725; P.x = CO[0] + Math.cos(a) * r; P.z = CO[2] + Math.sin(a) * r; P.y = 0.158 + 0.02 * fbm(P.x * 60, P.z * 60, 2.2, 2) }, { closeU: true, orient: [CO[0], 0, CO[2]] })
    const rr = rnd(4)
    for (let i = 0; i < 9; i++) { const a = rr() * 6.28, r = 0.02 + rr() * 0.042, c = [CO[0] + Math.cos(a) * r, 0.172 + rr() * 0.008, CO[2] + Math.sin(a) * r], M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rr() * 3, rr() * 3, rr() * 3)).setPosition(...c); S.with(M, () => S.ball([0, 0, 0], [0.013, 0.011, 0.012], { nu: 6, nv: 4, fn: (P, dx, dy, dz) => { const m = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)); P.x *= 0.82 / m ** 0.6; P.y *= 0.82 / m ** 0.6; P.z *= 0.82 / m ** 0.6 } })) }
    const m = new THREE.Mesh(S.geometry(), solid); m.castShadow = m.receiveShadow = true; wine.add(m)
  }
  // the bottle: green glass, the label and the band on the neck in the same mesh (opaque parts have alpha 1)
  const bottle = new THREE.Group()
  {
    const S = new Sculpt(), green = lin('#3c5a2b')
    S.set({ c: green, rough: 0.07, bump: 0, warm: 0, rim: 0.9, u: WH[0], v: WH[1] })
    const pr = [[0.0, 0.0001], [0.002, 0.034], [0.008, 0.0372], [0.16, 0.0372], [0.195, 0.033], [0.222, 0.021], [0.24, 0.0152], [0.285, 0.0142], [0.288, 0.0165], [0.297, 0.0165], [0.299, 0.012]]
    S.grid(24, pr.length - 1, (u, v, P, i, j) => { const a = u * Math.PI * 2, p = pr[j]; P.x = Math.cos(a) * p[1]; P.y = p[0]; P.z = Math.sin(a) * p[1] }, { closeU: true, orient: [0, 0.15, 0] })
    S.set({ c: [1, 1, 1], rough: 0.75, rim: 1 })
    S.grid(14, 2, (u, v, P) => { const a = Math.PI / 2 + (u - 0.5) * 2.5, q = lab(1 - u, v); P.x = Math.cos(a) * 0.0377; P.z = Math.sin(a) * 0.0377; P.y = lerp(0.052, 0.142, v); P.u = q[0]; P.v = q[1] }, { orient: [0, 0.1, 0] })
    S.set({ c: lin('#b7a04e'), rough: 0.35, rim: 1 })
    S.grid(16, 1, (u, v, P) => { const a = u * Math.PI * 2; P.x = Math.cos(a) * 0.0149; P.z = Math.sin(a) * 0.0149; P.y = lerp(0.262, 0.284, v) }, { closeU: true, orient: [0, 0.27, 0] })
    const m = new THREE.Mesh(S.geometry(), glassMat); m.renderOrder = 4; m.receiveShadow = true; bottle.add(m)
  }
  const BREST = { p: new THREE.Vector3(CO[0] + 0.012, 0.03, CO[2] + 0.008), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0.6, -0.16)) }
  bottle.position.copy(BREST.p); bottle.quaternion.copy(BREST.q); wine.add(bottle)
  // clean glasses, and the one that is filled
  const GL = [[0.092, 0, -0.095], [0.118, 0, 0.012]], POUR = new THREE.Vector3(0.012, 0, 0.085)
  {
    const g0 = makeGlass(glassMat).geometry, S = new THREE.Group()
    for (const p of GL) { const m = new THREE.Mesh(g0, glassMat); m.position.set(...p); m.renderOrder = 5; m.receiveShadow = true; wine.add(m) }
  }
  const pourGlass = makeGlass(glassMat); pourGlass.position.copy(POUR); wine.add(pourGlass)
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0028, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xe9dc8c, transparent: true, opacity: 0.75, depthWrite: false })); stream.visible = false; stream.renderOrder = 6; wine.add(stream)

  // ---------------- ice cream: a small display freezer with a sliding glass lid, a rack of cones beside it
  const ice = new THREE.Group(); ice.name = 'barIceCream'
  const lid = new THREE.Group()
  {
    const S = new Sculpt(), body = lin('#eceae4'), dark = lin('#3a3d42')
    const box = (x0, x1, y0, y1, z0, z1, c, rough = 0.5, metal = 0) => {
      S.set({ c, rough, bump: 0, warm: metal, rim: 0, u: WH[0], v: WH[1] })
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2
      for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) S.grid(1, 1, (u, v, P) => { const a = (u - 0.5) * 2, b = (v - 0.5) * 2; if (ax === 0) { P.x = cx + sg * hx; P.y = cy + a * hy; P.z = cz + b * hz } else if (ax === 1) { P.y = cy + sg * hy; P.x = cx + a * hx; P.z = cz + b * hz } else { P.z = cz + sg * hz; P.x = cx + a * hx; P.y = cy + b * hy } }, { orient: [cx, cy, cz] })
    }
    const X = 0.16, Z0 = -0.165, Z1 = 0.045, HB = 0.185, HF = 0.125
    box(-X, X, 0, 0.012, Z0, Z1, dark, 0.5)                                               // plinth
    box(-X, X, 0.012, HF - 0.02, Z1 - 0.012, Z1, body); box(-X, X, 0.012, HB - 0.02, Z0, Z0 + 0.012, body)   // front, back
    for (const s of [1, -1]) {                                                             // sides, cut to the slope of the lid
      S.set({ c: body, rough: 0.5, bump: 0, warm: 0, rim: 0, u: WH[0], v: WH[1] })
      for (const off of [0, 0.012]) S.grid(1, 1, (u, v, P) => { P.x = s * (X - off); P.z = lerp(Z0, Z1, u); P.y = v ? lerp(HB, HF, u) - 0.02 : 0.012 }, { orient: [0, 0.08, -0.06] })
    }
    box(-X + 0.012, X - 0.012, 0.03, 0.036, Z0 + 0.012, Z1 - 0.012, lin('#c9ccd0'), 0.4, 0.8)    // the well
    // the frame of the lid
    S.set({ c: lin('#b9bcc0'), rough: 0.35, bump: 0, warm: 0.9, rim: 0, u: WH[0], v: WH[1] })
    for (const s of [1, -1]) S.tube([{ p: [s * (X - 0.006), HB - 0.016, Z0 + 0.006], rx: 0.006 }, { p: [s * (X - 0.006), HF - 0.016, Z1 - 0.006], rx: 0.006 }], { side: [1, 0, 0], nu: 6, nv: 1, nc: 1 })
    S.tube([{ p: [-X, HB - 0.016, Z0 + 0.006], rx: 0.006 }, { p: [X, HB - 0.016, Z0 + 0.006], rx: 0.006 }], { side: [0, 1, 0], nu: 6, nv: 1, nc: 1 })
    S.tube([{ p: [-X, HF - 0.016, Z1 - 0.006], rx: 0.006 }, { p: [X, HF - 0.016, Z1 - 0.006], rx: 0.006 }], { side: [0, 1, 0], nu: 6, nv: 1, nc: 1 })
    // the sign on the front
    S.set({ c: [1, 1, 1], rough: 0.45, warm: 0, rim: 0 })
    S.grid(1, 1, (u, v, P) => { const q = sign(u, v); P.x = lerp(-0.105, 0.105, u); P.y = lerp(0.02, 0.098, v); P.z = Z1 + 0.0012; P.u = q[0]; P.v = q[1] }, { orient: [0, 0.05, -1] })
    // three tubs: vanilla, strawberry, chocolate, each scooped into
    const tubs = [['#f3e6ba', '#e6d091'], ['#eda3ac', '#d67d8b'], ['#6c4630', '#4f3020']]
    tubs.forEach((tc, i) => {
      const x0 = -X + 0.022 + i * 0.094, x1 = x0 + 0.086, c0 = lin(tc[0]), c1 = lin(tc[1])
      box(x0 - 0.003, x1 + 0.003, 0.036, 0.072, Z0 + 0.02, Z1 - 0.02, lin('#d7dadd'), 0.35, 0.85)
      S.set({ c: c0, rough: 0.5, bump: 0.6, sel: 3, warm: 0, rim: 0 })
      S.grid(10, 12, (u, v, P) => { P.x = lerp(x0, x1, u); P.z = lerp(Z0 + 0.023, Z1 - 0.023, v); const n = fbm(P.x * 40 + i * 7, P.z * 40, i, 3), dig = Math.exp(-(((u - 0.6) / 0.3) ** 2) - (((v - 0.7) / 0.22) ** 2)); P.y = 0.092 + 0.018 * (n - 0.5) - 0.02 * dig; tint(P, c1, clamp(1.4 * n - 0.3 + dig * 0.4)); P.s = u * 2; P.t = v * 2 }, { orient: [(x0 + x1) / 2, -1, -0.06] })
    })
    // the rack of cones
    const RK = [0.118, 0, 0.112]
    S.set({ c: lin('#b9bcc0'), rough: 0.3, bump: 0, warm: 0.9, rim: 0 })
    S.ball([RK[0], 0.004, RK[2]], [0.05, 0.004, 0.036], { nu: 14, nv: 4 })
    for (const s of [1, -1]) S.tube([{ p: [RK[0] + s * 0.044, 0.004, RK[2]], rx: 0.0028 }, { p: [RK[0] + s * 0.044, 0.07, RK[2]], rx: 0.0028 }], { side: [1, 0, 0], nu: 5, nv: 1, nc: 1 })
    S.grid(1, 1, (u, v, P) => { P.x = RK[0] + lerp(-0.05, 0.05, u); P.z = RK[2] + lerp(-0.03, 0.03, v); P.y = 0.07 }, { orient: [RK[0], -1, RK[2]] })
    const wf = lin('#c98d45'), wd = lin('#a56a2c')
    for (const s of [1, -1]) { S.set({ c: wf, rough: 0.8, bump: 1, sel: 1, warm: 0, rim: 0 }); S.tube([{ p: [RK[0] + s * 0.022, 0.012, RK[2]], rx: 0.0045 }, { p: [RK[0] + s * 0.022, 0.07, RK[2]], rx: 0.0155 }, { p: [RK[0] + s * 0.022, 0.122, RK[2]], rx: 0.0265 }], { side: [1, 0, 0], nu: 14, nv: 8, nc: 2, cap1: 'open', fn: (P, v, ang) => { P.s = ang / 6.283 * 3; P.t = v * 2.2; tint(P, wd, 0.35 * (0.5 + 0.5 * Math.sin(ang * 3 + v * 9))) } }) }
    const m = new THREE.Mesh(S.geometry(), solid); m.castShadow = m.receiveShadow = true; ice.add(m)
    // the lid: two panes of glass on the slope, the front one slides up under the back one
    const L = new Sculpt()
    L.set({ c: lin('#dfeaea'), rough: 0.05, bump: 0, warm: 0, rim: 0.12, u: WH[0], v: WH[1] })
    L.grid(1, 1, (u, v, P) => { P.x = lerp(-X + 0.008, X - 0.008, u); const t = lerp(0.5, 1, v); P.z = lerp(Z0 + 0.006, Z1 - 0.006, t); P.y = lerp(HB, HF, t) - 0.012 }, { orient: [0, -1, -0.06] })
    lid.add(new THREE.Mesh(L.geometry(), glassMat)); lid.children[0].renderOrder = 4; lid.children[0].receiveShadow = true
    const L2 = new Sculpt()
    L2.set({ c: lin('#dfeaea'), rough: 0.05, bump: 0, warm: 0, rim: 0.12, u: WH[0], v: WH[1] })
    L2.grid(1, 1, (u, v, P) => { P.x = lerp(-X + 0.008, X - 0.008, u); const t = lerp(0, 0.52, v); P.z = lerp(Z0 + 0.006, Z1 - 0.006, t); P.y = lerp(HB, HF, t) - 0.008 }, { orient: [0, -1, -0.06] })
    ice.add(new THREE.Mesh(L2.geometry(), glassMat)); ice.children[ice.children.length - 1].renderOrder = 4; ice.children[ice.children.length - 1].receiveShadow = true
    lid.userData.slide = new THREE.Vector3(0, (HB - HF) * 0.46, -(Z1 - Z0) * 0.46)
    ice.add(lid)
  }
  const cone = makeCone(food); cone.visible = false; ice.add(cone)

  return { wine, ice, bottle, BREST, pourGlass, POUR, stream, lid, cone, glassMat, solid, food, mats: [solid, glassMat, food] }
}
