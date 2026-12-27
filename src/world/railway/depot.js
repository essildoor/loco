// The depot: a through locomotive shed over the depot road (steel portal frames, corrugated cladding, roof lights,
// inspection pit), the concrete apron in front of it, the staff cabin, the sand tower, yard lamps and yard things.
import * as THREE from 'three'
import { PLACES, DEPOT_ROAD_Z } from '../../sim/track.js'
import { pose, RAIL_L, sleeperBody, RAIL_PROFILE } from './trackwork.js'
import { merge, box, cyl, rod, mesh, quad, place, paint, instanced, sweep, rng, canvasTexture } from './util.js'

export const SHED = { halfW: 4.8, eaves: 7.7, ridge: 9.3, doorHalfW: 2.4, doorH: 6.8, plinth: 0.9 }
const Z0 = DEPOT_ROAD_Z
const xAt = (s) => pose('spur', s).x
const TINT_CLAD = [0.86, 0.96, 0.74], TINT_ROOF = [0.84, 0.84, 0.78], SLAB = [1.5, 1.4, 1.24], PLINTH = [1.12, 1.04, 0.98]
const tint = (g, t) => { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, t[0], t[1], t[2]); return g }

function shapeWall(pts, x, uvScale = 2) { // polygon in (z, y), standing at world x
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))))
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / uvScale, uv.getY(i) / uvScale)
  paint(g, 0xffffff)
  return place(g, [x, 0, 0], [0, -Math.PI / 2, 0])
}

export function buildDepot(ctx) {
  const { M, signs } = ctx
  const group = new THREE.Group(); group.name = 'depot'
  const xs0 = xAt(PLACES.shed.s0), xs1 = xAt(PLACES.shed.s1), xa1 = xAt(PLACES.apron.s1)
  const { halfW: HW, eaves: EH, ridge: RH, doorHalfW: DW, doorH: DH, plinth: PL } = SHED
  const clad = [], steel = [], conc = [], wall = [], paintP = [], glassy = [], signFaces = []
  const col = (x0, z0, x1, z1, y0 = -0.6, y1 = 8) => ctx.colliders.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)] })

  // ================= shed =================
  const L = xs1 - xs0, nb = 8, bay = L / nb
  const roofY = (dz) => EH + (RH - EH) * (1 - Math.abs(dz) / HW)
  // portal frames
  for (let i = 0; i <= nb; i++) {
    const x = xs0 + i * bay
    for (const sg of [-1, 1]) {
      const zc = Z0 + sg * (HW - 0.17)
      steel.push(box(0.012, EH + 0.6, 0.30, [x - 0.14, (EH - 0.6) / 2, zc], 0x5d6a63), box(0.012, EH + 0.6, 0.30, [x + 0.14, (EH - 0.6) / 2, zc], 0x5d6a63), box(0.27, EH + 0.6, 0.010, [x, (EH - 0.6) / 2, zc], 0x5d6a63))
      // rafter: from the eaves to the ridge
      const len = Math.hypot(HW - 0.17, RH - EH), ang = Math.atan2(RH - EH, HW - 0.17)
      const r = box(0.20, 0.34, len, [0, 0, 0], 0x5d6a63)
      place(r, [x, (EH + RH) / 2 - 0.30, Z0 + sg * (HW - 0.17) / 2], [sg * ang, 0, 0]); steel.push(r)
      steel.push(box(0.22, 0.5, 0.5, [x, EH - 0.42, zc - sg * 0.3], 0x5d6a63))                                       // haunch
    }
    steel.push(box(0.22, 0.4, 0.5, [x, RH - 0.52, Z0], 0x5d6a63))                                                   // apex
  }
  // purlins and side rails
  for (const sg of [-1, 1]) {
    for (let j = 0; j <= 4; j++) { const dz = 0.25 + j * (HW - 0.4) / 4; steel.push(box(L, 0.14, 0.07, [(xs0 + xs1) / 2, roofY(dz) - 0.09, Z0 + sg * dz], 0x7c8782)) }
    for (const y of [2.4, 4.4, 6.4]) steel.push(box(L, 0.07, 0.12, [(xs0 + xs1) / 2, y, Z0 + sg * (HW - 0.06)], 0x7c8782))
    // wind bracing in the end bays (crossed rods)
    for (const xb of [xs0, xs1 - bay]) { steel.push(rod([xb, 0.2, Z0 + sg * (HW - 0.2)], [xb + bay, EH - 0.5, Z0 + sg * (HW - 0.2)], 0.012, 0x7c8782, 5), rod([xb + bay, 0.2, Z0 + sg * (HW - 0.2)], [xb, EH - 0.5, Z0 + sg * (HW - 0.2)], 0.012, 0x7c8782, 5)) }
  }
  // long walls: plinth + cladding (south wall has the personnel door in bay 4)
  const pdx0 = xs0 + 4 * bay + 1.6, pdx1 = pdx0 + 1.0
  for (const sg of [-1, 1]) {
    const z = Z0 + sg * HW
    const plinth = (x0, x1) => wall.push(tint(box(x1 - x0, PL + 0.75, 0.24, [(x0 + x1) / 2, (PL - 0.75) / 2, z - sg * 0.12], 0xffffff, null, 2.7), PLINTH))
    if (sg < 0) plinth(xs0, xs1); else { plinth(xs0, pdx0); plinth(pdx1, xs1) }
    const a = (x0, x1, y0, y1) => clad.push(tint(sg > 0 ? quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], 0xffffff, [x0 / 2, y0 / 2, x1 / 2, y1 / 2]) : quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], 0xffffff, [x1 / 2, y0 / 2, x0 / 2, y1 / 2]), TINT_CLAD))
    if (sg < 0) { a(xs0, xs1, PL, EH); col(xs0, z - 0.1, xs1, z + 0.3) }
    else {
      a(xs0, pdx0, PL, EH); a(pdx1, xs1, PL, EH); a(pdx0, pdx1, 2.12, EH)
      col(xs0, z - 0.3, pdx0, z + 0.1); col(pdx1, z - 0.3, xs1, z + 0.1)
    }
    // eaves gutter and downpipes
    steel.push(box(L, 0.12, 0.14, [(xs0 + xs1) / 2, EH - 0.05, z + sg * 0.09], 0x8f9692))
    for (const x of [xs0 + 0.4, xs1 - 0.4]) steel.push(cyl(0.05, EH + 0.5, [x, (EH - 0.5) / 2, z + sg * 0.09], 0x8f9692, 8))
  }
  // personnel door (south wall): frame, the leaf standing open inwards, landing and steps outside
  {
    const z = Z0 + HW
    wall.push(tint(box(1.0, 0.75, 0.24, [pdx0 + 0.5, -0.379, z - 0.12], 0xffffff), PLINTH)) // threshold
    steel.push(box(0.08, 2.16, 0.16, [pdx0 - 0.04, 1.08, z - 0.06], 0x3f4d55), box(0.08, 2.16, 0.16, [pdx1 + 0.04, 1.08, z - 0.06], 0x3f4d55), box(1.16, 0.08, 0.16, [pdx0 + 0.5, 2.16, z - 0.06], 0x3f4d55))
    paintP.push(box(0.05, 2.05, 0.96, [pdx0 + 0.03, 1.04, z - 0.62], 0x4d6470))                                   // open leaf
    paintP.push(box(0.03, 0.03, 0.12, [pdx0 + 0.07, 1.05, z - 1.0], 0x202020))                                    // handle
    conc.push(tint(box(1.8, 0.62, 1.3, [pdx0 + 0.5, -0.31, z + 0.65], 0xffffff, null, 3), SLAB))
    for (let i = 1; i <= 2; i++) conc.push(tint(box(1.8, 0.62 - i * 0.2, 0.32, [pdx0 + 0.5, (-0.62 - i * 0.2) / 2 + 0.0 - 0.0, z + 1.3 + (i - 0.5) * 0.32], 0xffffff, null, 3), SLAB))
    ctx.floors.push({ min: [pdx0 - 0.4, z - 0.3], max: [pdx1 + 0.4, z + 1.3], y: 0 }, { min: [pdx0 - 0.4, z + 1.3], max: [pdx1 + 0.4, z + 1.62], y: -0.2 }, { min: [pdx0 - 0.4, z + 1.62], max: [pdx1 + 0.4, z + 1.94], y: -0.4 })
    steel.push(...[0, 1].flatMap(k => [rod([pdx0 - 0.35 + k * 1.7, 0, z + 0.1], [pdx0 - 0.35 + k * 1.7, 1.0, z + 0.1], 0.02, 0xd8b400, 6), rod([pdx0 - 0.35 + k * 1.7, 1.0, z + 0.1], [pdx0 - 0.35 + k * 1.7, 1.0, z + 1.25], 0.02, 0xd8b400, 6), rod([pdx0 - 0.35 + k * 1.7, 0, z + 1.25], [pdx0 - 0.35 + k * 1.7, 1.0, z + 1.25], 0.02, 0xd8b400, 6)]))
  }
  // gables with the tall door openings, doors folded back against the wall outside
  for (const [x, out] of [[xs1, 1], [xs0, -1]]) {
    const zl = Z0 - HW, zr = Z0 + HW, dl = Z0 - DW, dr = Z0 + DW
    const yd = roofY(DW)
    clad.push(tint(shapeWall([[zl, PL], [dl, PL], [dl, yd], [zl, EH]], x), TINT_CLAD), tint(shapeWall([[dr, PL], [zr, PL], [zr, EH], [dr, yd]], x), TINT_CLAD),
      tint(shapeWall([[dl, DH], [dr, DH], [dr, yd], [Z0, RH], [dl, yd]], x), TINT_CLAD))
    for (const sg of [-1, 1]) {
      wall.push(tint(box(0.24, PL + 0.75, HW - DW, [x - out * 0.12, (PL - 0.75) / 2, Z0 + sg * (HW + DW) / 2], 0xffffff, null, 2.7), PLINTH))
      col(x - 0.3, Z0 + sg * DW, x + 0.3, Z0 + sg * HW)
      steel.push(box(0.22, DH + 0.2, 0.2, [x, DH / 2 - 0.1, Z0 + sg * (DW + 0.1)], 0x4f5d56))                       // door posts
      // door leaf, opened right round against the gable; ribbed sheet on a frame
      const zc = Z0 + sg * (DW + 0.22 + (HW - DW - 0.3) / 2 + 0.55), lw = 2.36
      const leafZ = Z0 + sg * (DW + 0.25 + lw / 2)
      const xo = x + out * 0.22
      paintP.push(box(0.06, DH - 0.1, lw, [xo, DH / 2, leafZ], 0x5f7068))
      for (const y of [0.25, DH / 3, 2 * DH / 3, DH - 0.25]) paintP.push(box(0.10, 0.10, lw, [xo + out * 0.02, y, leafZ], 0x4f5d56))
      for (const dz of [-lw / 2 + 0.05, lw / 2 - 0.05]) paintP.push(box(0.10, DH - 0.1, 0.10, [xo + out * 0.02, DH / 2, leafZ + dz], 0x4f5d56))
      paintP.push(box(0.11, 0.4, 0.5, [xo + out * 0.03, 1.2, leafZ], 0xd8b400))                                    // hazard panel
      void zc
    }
    steel.push(box(0.22, 0.24, 2 * DW + 0.6, [x, DH + 0.12, Z0], 0x4f5d56))                                         // lintel
  }
  // roof: corrugated sheets with translucent roof lights
  {
    const slope = Math.hypot(HW + 0.25, (RH - EH) * (HW + 0.25) / HW), over = 0.25
    const P = (x, t, sg) => { const dz = (HW + over) * (1 - t); return [x, roofY(dz) + 0.03, Z0 + sg * dz] } // t = 0 eaves ... 1 ridge
    for (const sg of [-1, 1]) {
      const q = (x0, x1, t0, t1, arr, tn) => {
        const a = P(x0, t0, sg), b = P(x1, t0, sg), c = P(x1, t1, sg), d = P(x0, t1, sg)
        const g = sg > 0 ? quad(a, b, c, d, 0xffffff, [x0 / 2, t0 * slope / 2, x1 / 2, t1 * slope / 2]) : quad(b, a, d, c, 0xffffff, [x1 / 2, t0 * slope / 2, x0 / 2, t1 * slope / 2])
        arr.push(tn ? tint(g, tn) : g)
      }
      q(xs0 - 0.3, xs0, 0, 1, clad, TINT_ROOF); q(xs1, xs1 + 0.3, 0, 1, clad, TINT_ROOF)
      for (let i = 0; i < nb; i++) {
        const x0 = xs0 + i * bay, a = x0 + 1.7, b = x0 + 3.3
        q(x0, a, 0, 1, clad, TINT_ROOF); q(b, x0 + bay, 0, 1, clad, TINT_ROOF)
        q(a, b, 0, 0.22, clad, TINT_ROOF); q(a, b, 0.86, 1, clad, TINT_ROOF); q(a, b, 0.22, 0.86, glassy, null)
      }
    }
    steel.push(box(L + 0.6, 0.06, 0.5, [(xs0 + xs1) / 2, RH + 0.06, Z0], 0x8f9692))                                 // ridge capping
  }
  // floor: concrete, rails let in, flangeway grooves, inspection pit between the rails
  const px0 = xs0 + 7, px1 = xs1 - 9, PW = 0.56, PD = 1.3
  {
    const yT = -0.004, th = 0.7, slab = (x0, x1, z0, z1, t = SLAB) => conc.push(tint(box(x1 - x0, th, z1 - z0, [(x0 + x1) / 2, yT - th / 2, (z0 + z1) / 2], 0xffffff, null, 3), t))
    for (let i = 0; i < nb; i++) { const x0 = xs0 + i * bay + 0.01, x1 = x0 + bay - 0.02, v = 0.94 + 0.1 * ((i * 7) % 5) / 5; for (const sg of [-1, 1]) slab(x0, x1, Z0 + sg * 0.80 + (sg < 0 ? -(HW - 0.80) : 0), Z0 + sg * 0.80 + (sg < 0 ? 0 : HW - 0.80), SLAB.map(c => c * v)) }
    slab(xs0, px0, Z0 - 0.655, Z0 + 0.655); slab(px1, xs1, Z0 - 0.655, Z0 + 0.655)
    slab(px0, px1, Z0 - 0.655, Z0 - PW); slab(px0, px1, Z0 + PW, Z0 + 0.655)
    ctx.floors.push({ min: [xs0, Z0 - HW + 0.2], max: [xs1, Z0 + HW - 0.2], y: 0 })
  }
  // groove bottoms under both rails through shed and apron (dark, so the flangeway reads as a slot)
  const dark = []
  for (const sg of [-1, 1]) dark.push(box(xa1 - xs0, 0.02, 0.17, [(xs0 + xa1) / 2, -0.065, Z0 + sg * 0.73], 0x000000))
  dark.push(box(xa1 - xs1 - 0.1, 0.02, 10.2, [(xs1 + xa1) / 2, -0.09, Z0 + 2.85], 0x000000), box(xs1 - xs0 - 0.1, 0.02, 4.0, [(xs0 + xs1) / 2, -0.09, Z0 - 2.8], 0x000000), box(xs1 - xs0 - 0.1, 0.02, 4.0, [(xs0 + xs1) / 2, -0.09, Z0 + 2.8], 0x000000))
  group.add(mesh(merge(dark), M.dark, { cast: false, receive: false, name: 'grooves' }))
  // pit: walls, floor, steps at the west end, strip lights; drawn first, then a depth-only cap so that a ground
  // surface passing through the pit (the terrain is at -0.60) does not show inside it.
  {
    const pit = []
    const yTop = -0.004
    pit.push(tint(quad([px0, -PD, Z0 - PW], [px1, -PD, Z0 - PW], [px1, yTop, Z0 - PW], [px0, yTop, Z0 - PW], 0xffffff, [0, 0, (px1 - px0) / 2.7, PD / 2.7]), PLINTH))
    pit.push(tint(quad([px1, -PD, Z0 + PW], [px0, -PD, Z0 + PW], [px0, yTop, Z0 + PW], [px1, yTop, Z0 + PW], 0xffffff, [0, 0, (px1 - px0) / 2.7, PD / 2.7]), PLINTH))
    pit.push(tint(quad([px1, -PD, Z0 - PW], [px1, -PD, Z0 + PW], [px1, yTop, Z0 + PW], [px1, yTop, Z0 - PW], 0xffffff, [0, 0, 0.4, 0.5]), PLINTH))
    pit.push(tint(quad([px0, -PD, Z0 + PW], [px0, -PD, Z0 - PW], [px0, yTop, Z0 - PW], [px0, yTop, Z0 + PW], 0xffffff, [0, 0, 0.4, 0.5]), PLINTH))
    pit.push(tint(quad([px0, -PD, Z0 + PW], [px1, -PD, Z0 + PW], [px1, -PD, Z0 - PW], [px0, -PD, Z0 - PW], 0xffffff, [0, 0, (px1 - px0) / 2.7, 0.4]), [0.8, 0.78, 0.74]))
    for (let i = 0; i < 6; i++) pit.push(tint(box(0.28, PD - (i + 1) * PD / 7, 2 * PW, [px0 + 0.14 + i * 0.28, -PD + (PD - (i + 1) * PD / 7) / 2, Z0], 0xffffff, null, 2.7), PLINTH))
    const pm = mesh(merge(pit), M.wall, { cast: false, name: 'pit' }); pm.renderOrder = -3; group.add(pm)
    const lights = []
    for (let x = px0 + 3; x < px1 - 1; x += 4) for (const sg of [-1, 1]) lights.push(box(1.2, 0.06, 0.03, [x, -0.45, Z0 + sg * (PW - 0.02)], 0xffffff))
    const lm = mesh(merge(lights), M.lampOn(0xfff0d0, 1.6), { cast: false, receive: false, name: 'pit-lights' }); lm.renderOrder = -3; group.add(lm)
    const capG = new THREE.PlaneGeometry(px1 - px0, 2 * PW); capG.rotateX(-Math.PI / 2); capG.translate((px0 + px1) / 2, -0.585, Z0)
    const cap = new THREE.Mesh(capG, new THREE.MeshBasicMaterial({ colorWrite: false }))
    cap.renderOrder = -2; cap.name = 'pit-depth-cap'; cap.userData.depthOnly = true
    group.add(cap)
    ctx.pit = { min: [px0, Z0 - PW], max: [px1, Z0 + PW], depth: PD }
  }
  // strip lights under the roof, two real lights so the inside is not flat
  {
    const lamps = []
    for (let i = 0; i < nb; i++) for (const sg of [-1, 1]) {
      const x = xs0 + (i + 0.5) * bay, z = Z0 + sg * 3.1
      lamps.push(box(1.5, 0.05, 0.16, [x, 7.02, z], 0xffffff))
      steel.push(box(1.56, 0.06, 0.2, [x, 7.07, z], 0x9aa09c), rod([x - 0.6, 7.1, z], [x - 0.6, roofY(3.1) - 0.1, z], 0.006, 0x555555, 4), rod([x + 0.6, 7.1, z], [x + 0.6, roofY(3.1) - 0.1, z], 0.006, 0x555555, 4))
    }
    group.add(mesh(merge(lamps), M.lampOn(0xf4f7ff, 2.2), { cast: false, receive: false, name: 'shed-lights' }))
    for (const fx of [0.27, 0.73]) { const l = new THREE.PointLight(0xf0f4ff, 55, 26, 1.8); l.position.set(xs0 + L * fx, 6.6, Z0); group.add(l) }
  }
  // shed name board over the east door
  signFaces.push(place(signs.face('bw', 3.2, 0.8), [xs1 + 0.05, DH + 0.9, Z0], [0, Math.PI / 2, 0]))
  signFaces.push(place(signs.face('hv', 0.4, 0.5), [xs1 + 0.14, 2.2, Z0 - DW - 0.1], [0, Math.PI / 2, 0]))

  // ================= apron =================
  const AN = 2.3, AS = 8.0, RS = 12.0
  {
    const yT = -0.004, th = 0.66, r = rng(5)
    const slab = (x0, x1, z0, z1) => { const v = 0.96 + 0.07 * r(); conc.push(tint(box(x1 - x0 - 0.008, th, z1 - z0 - 0.008, [(x0 + x1) / 2, yT - th / 2, (z0 + z1) / 2], 0xffffff, null, 3), SLAB.map(c => c * v))) }
    const n = Math.round((xa1 - xs1) / 4.75), dx = (xa1 - xs1) / n
    for (let i = 0; i < n; i++) {
      const x0 = xs1 + i * dx, x1 = x0 + dx
      slab(x0, x1, Z0 - AN, Z0 - 0.79); slab(x0, x1, Z0 - 0.645, Z0 + 0.645); slab(x0, x1, Z0 + 0.79, Z0 + 4.4); slab(x0, x1, Z0 + 4.4, Z0 + AS)
      // ramp down to yard level on the south side
      const rl = Math.hypot(RS - AS, 0.62), ra = Math.atan2(0.62, RS - AS)
      const g = box(dx - 0.02, 0.3, rl, [0, -0.15, 0], 0xffffff, null, 3)
      conc.push(tint(place(g, [(x0 + x1) / 2, yT - 0.31, Z0 + (AS + RS) / 2], [ra, 0, 0]), SLAB.map(c => c * (0.9 + 0.1 * r()))))
    }
    { // east end: ramp south of the track
      const rl = Math.hypot(3.6, 0.62), ra = Math.atan2(0.62, 3.6)
      const g = box(rl, 0.3, AS - 2.6, [0, -0.15, 0], 0xffffff, null, 3)
      conc.push(tint(place(g, [xa1 + 1.8, yT - 0.31, Z0 + (2.6 + AS) / 2], [0, 0, -ra]), SLAB))
    }
    ctx.floors.push({ min: [xs1, Z0 - AN], max: [xa1, Z0 + AS], y: 0 })
    for (let i = 0; i < 6; i++) {
      const y = -0.62 * (i + 0.5) / 6
      ctx.floors.push({ min: [xs1, Z0 + AS + i * (RS - AS) / 6], max: [xa1 + (i < 6 ? 0 : 0), Z0 + AS + (i + 1) * (RS - AS) / 6], y })
      ctx.floors.push({ min: [xa1 + i * 0.6, Z0 + 2.6], max: [xa1 + (i + 1) * 0.6, Z0 + AS], y })
    }
    // yellow safety line 2.3 m south of the track centre, along the apron
    paintP.push(box(xa1 - xs1 - 1, 0.004, 0.10, [(xs1 + xa1) / 2, 0.0, Z0 + 2.3], 0xd9b21a))
    // walkway along the south wall of the shed to the personnel door is the landing; a strip joins apron and door
    conc.push(tint(box(xs1 - pdx1 - 0.4, 0.62, 1.3, [(xs1 + pdx1 + 0.4) / 2, -0.314, Z0 + HW + 0.65], 0xffffff, null, 3), SLAB.map(c => c * 0.96)))
    ctx.floors.push({ min: [pdx1 + 0.4, Z0 + HW], max: [xs1 + 0.01, Z0 + HW + 1.3], y: 0 })
  }

  // ================= yard =================
  const lampHeads = []
  // lamp posts along the south side of the apron
  for (const x of [xs1 - 6, xs1 + 20, xs1 + 46, xa1 - 4]) {
    const z = Z0 + RS + 0.8
    steel.push(cyl(0.07, 8.6, [x, 3.7, z], 0x9aa1a3, 8, null, 0.045), box(0.4, 0.3, 0.4, [x, -0.5, z], 0xb0aca2), rod([x, 7.95, z], [x, 8.05, z - 1.3], 0.035, 0x9aa1a3, 6), box(0.26, 0.07, 0.6, [x, 8.03, z - 1.5], 0x2c2f31))
    lampHeads.push(box(0.2, 0.012, 0.5, [x, 7.99, z - 1.5], 0xffffff))
    col(x - 0.15, z - 0.15, x + 0.15, z + 0.15)
  }
  // staff cabin (office container) south of the apron
  {
    const cx = xs1 + 32, cz = Z0 + RS + 3.2, w = 6.06, d = 2.44, h = 2.6, y0 = -0.42
    const body = box(w, h, d, [cx, y0 + h / 2, cz], 0xffffff, null, 2)
    clad.push(tint(body, [1.45, 1.42, 1.28]))
    paintP.push(box(w + 0.06, 0.12, d + 0.06, [cx, y0 + h + 0.03, cz], 0x8b9094), box(w + 0.04, 0.14, d + 0.04, [cx, y0 + 0.04, cz], 0x565b5e))
    for (const dx of [-2.6, 2.6]) for (const dz of [-0.9, 0.9]) conc.push(box(0.4, 0.2, 0.4, [cx + dx, y0 - 0.1, cz + dz], 0xcfcabf))
    // north face (towards the track): door at the east end, two windows
    const zf = cz - d / 2 - 0.012
    paintP.push(box(0.9, 2.0, 0.04, [cx + 2.2, y0 + 1.08, zf], 0x44535c), box(0.04, 0.12, 0.05, [cx + 1.85, y0 + 1.05, zf - 0.03], 0x1c1c1c))
    for (const dx of [-1.9, 0.2]) { paintP.push(box(1.3, 1.0, 0.03, [cx + dx, y0 + 1.5, zf], 0xdfe2e3)); glassy.push(place(new THREE.PlaneGeometry(1.16, 0.86), [cx + dx, y0 + 1.5, zf - 0.02], [0, Math.PI, 0])) }
    conc.push(box(1.2, 0.2, 0.7, [cx + 2.2, -0.5, zf - 0.4], 0xcfcabf))
    // south face: two windows; east end: one window; rainwater pipe, wall lamp over the door
    const zb = cz + d / 2 + 0.012
    for (const dx of [-1.6, 1.4]) { paintP.push(box(1.3, 1.0, 0.03, [cx + dx, y0 + 1.5, zb], 0xdfe2e3)); glassy.push(place(new THREE.PlaneGeometry(1.16, 0.86), [cx + dx, y0 + 1.5, zb + 0.02], [0, 0, 0])) }
    paintP.push(box(0.03, 0.9, 1.0, [cx + w / 2 + 0.012, y0 + 1.5, cz], 0xdfe2e3)); glassy.push(place(new THREE.PlaneGeometry(0.86, 0.76), [cx + w / 2 + 0.032, y0 + 1.5, cz], [0, Math.PI / 2, 0]))
    steel.push(cyl(0.035, h, [cx - w / 2 - 0.04, y0 + h / 2, cz + d / 2 - 0.1], 0x8b9094, 8), box(0.25, 0.08, 0.12, [cx + 2.2, y0 + 2.25, zf - 0.06], 0x2c2f31))
    for (const k of [-1, 0, 1]) paintP.push(box(0.03, h - 0.1, 0.05, [cx + k * (w / 2 - 0.02), y0 + h / 2, zf - 0.01], 0x8b9094), box(0.03, h - 0.1, 0.05, [cx + k * (w / 2 - 0.02), y0 + h / 2, zb + 0.01], 0x8b9094))
    signFaces.push(place(signs.face('buero', 1.0, 0.36), [cx - 0.8, y0 + 2.3, zf - 0.02], [0, Math.PI, 0]))
    col(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, -0.6, 2.4)
    ctx.floors.push({ min: [cx + 1.6, zf - 0.75], max: [cx + 2.8, zf - 0.05], y: -0.4 })
  }
  // sand tower north of the depot road: silo on four legs, filling hose on a swing arm
  {
    const tx = xs1 + 44, tz = Z0 - 4.6
    for (const dx of [-0.75, 0.75]) for (const dz of [-0.75, 0.75]) { steel.push(box(0.12, 4.9, 0.12, [tx + dx, 1.85, tz + dz], 0x6f7d86)); conc.push(box(0.4, 0.3, 0.4, [tx + dx, -0.55, tz + dz], 0xcfcabf)) }
    for (const y of [0.8, 2.4, 4.0]) { steel.push(box(1.6, 0.07, 0.07, [tx, y, tz - 0.75], 0x6f7d86), box(1.6, 0.07, 0.07, [tx, y, tz + 0.75], 0x6f7d86), box(0.07, 0.07, 1.6, [tx - 0.75, y, tz], 0x6f7d86), box(0.07, 0.07, 1.6, [tx + 0.75, y, tz], 0x6f7d86)) }
    steel.push(cyl(1.05, 2.6, [tx, 5.9, tz], 0xc9cdc9, 20), cyl(0.16, 1.1, [tx, 4.05, tz], 0xc9cdc9, 20, null, 1.05), cyl(1.05, 0.35, [tx, 7.37, tz], 0xc9cdc9, 20, null, 0.3))
    steel.push(rod([tx, 3.5, tz], [tx, 3.2, tz + 1.2], 0.06, 0x3c3c3c, 8), rod([tx, 3.2, tz + 1.2], [tx, 1.5, tz + 2.2], 0.045, 0x2b2b2b, 8), rod([tx, 3.4, tz + 0.75], [tx, 3.25, tz + 2.1], 0.03, 0x6f7d86, 6))
    // ladder with hoops
    for (const dz of [-0.22, 0.22]) steel.push(rod([tx - 1.12, -0.5, tz + dz], [tx - 1.12, 7.3, tz + dz], 0.018, 0xd8b400, 5))
    for (let y = -0.2; y < 7.2; y += 0.3) steel.push(rod([tx - 1.12, y, tz - 0.22], [tx - 1.12, y, tz + 0.22], 0.012, 0xd8b400, 4))
    signFaces.push(place(signs.face('sand', 1.1, 0.4), [tx, 5.9, tz + 1.06], [0, 0, 0]))
    col(tx - 1.2, tz - 0.9, tx + 0.9, tz + 0.9)
  }
  // pallets, drums, crate on the apron near the shed door
  {
    const r = rng(21)
    const pallet = (x, y, z, ry) => { const p = []; for (const dz of [-0.34, 0, 0.34]) p.push(box(1.2, 0.022, 0.1, [0, 0.011, dz], 0xb89a6a), box(1.2, 0.022, 0.145, [0, 0.133, dz * 1.0], 0xb89a6a)); for (const dx of [-0.53, 0, 0.53]) { for (const dz of [-0.34, 0, 0.34]) p.push(box(0.145, 0.078, 0.1, [dx, 0.061, dz], 0xa98c5f)); p.push(box(0.1, 0.022, 0.8, [dx, 0.111, 0], 0xb89a6a)) } for (let k = 0; k < 2; k++) p.push(box(1.2, 0.022, 0.1, [0, 0.133, -0.17 + k * 0.34], 0xc2a472)); return p.map(g => place(g, [x, y, z], [0, ry, 0])) }
    const bx = xs1 + 5.2, bz = Z0 + 6.4
    for (let i = 0; i < 5; i++) paintP.push(pallet(bx, i * 0.144, bz, (r() - 0.5) * 0.06))
    paintP.push(pallet(bx + 1.7, 0, bz + 0.1, 0.05))
    for (const [dx, dz, c] of [[1.45, -0.1, 0x27507a], [2.0, -0.12, 0x27507a], [1.72, 0.38, 0x3a3f3a], [3.0, 0.2, 0x27507a]]) {
      const y = dx < 2.5 ? 0.144 : 0
      steel.push(cyl(0.29, 0.88, [bx + dx, y + 0.44, bz + dz], c, 16), cyl(0.297, 0.02, [bx + dx, y + 0.3, bz + dz], c, 16), cyl(0.297, 0.02, [bx + dx, y + 0.6, bz + dz], c, 16))
    }
    col(bx - 0.7, bz - 0.5, bx + 3.4, bz + 0.7, -0.1, 1.1)
  }
  // a spare wheelset on a short length of track on timber packing
  {
    const wx = xs1 + 13.5, wz = Z0 + 6.6
    const prof = [[0.10, -0.09], [0.11, -0.085], [0.13, -0.03], [0.50, -0.02], [0.53, -0.068], [0.625, -0.068], [0.625, 0.052], [0.655, 0.058], [0.655, 0.068], [0.53, 0.068], [0.50, 0.02], [0.13, 0.03], [0.11, 0.085], [0.10, 0.09]]
    const wheel = (z) => { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 28); paint(g, 0x4a4039); return place(g, [wx, 0.957, z], [Math.PI / 2, 0, 0]) }
    const RT = 0.332, AY = RT + 0.625
    steel.push(wheel(wz - 0.748))
    const w2 = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], -p[1])).reverse(), 28); paint(w2, 0x4a4039); steel.push(place(w2, [wx, AY, wz + 0.748], [Math.PI / 2, 0, 0]))
    steel.push(place(cyl(0.085, 2.2, [0, 0, 0], 0x57504a, 14), [wx, AY, wz], [Math.PI / 2, 0, 0]))
    for (const dz of [-0.36, 0.36]) steel.push(place(cyl(0.32, 0.11, [0, 0, 0], 0x6b625b, 22), [wx, AY, wz + dz], [Math.PI / 2, 0, 0]))
    for (const dz of [-0.754, 0.754]) {
      const st = [{ x: wx - 1.1, y: RT, z: wz + dz, rx: 0, rz: 1, v: 0 }, { x: wx + 1.1, y: RT, z: wz + dz, rx: 0, rz: 1, v: 1 }]
      group.add(mesh(sweep(RAIL_PROFILE, st, { mirror: dz < 0, caps: true }), M.rail, { name: 'stub-rail' }))
      steel.push(box(0.12, 0.08, 0.06, [wx - 0.66, RT + 0.04, wz + dz], 0xd8b400), box(0.12, 0.08, 0.06, [wx + 0.66, RT + 0.04, wz + dz], 0xd8b400))  // chocks
    }
    for (const dx of [-0.75, 0.75]) paintP.push(box(0.2, 0.16, 2.3, [wx + dx, 0.08, wz], 0x5a4330))
    col(wx - 1.2, wz - 1.2, wx + 1.2, wz + 1.2, -0.1, 1.5)
  }
  // a stack of spare sleepers and two spare rails at the east end of the apron
  {
    const sx = xa1 - 9, sz = Z0 + 6.2, body = sleeperBody(false), mats = []
    for (let lay = 0; lay < 3; lay++) for (let k = 0; k < 4; k++) mats.push(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(sx + k * 0.34 - 0.5, 0.47 + lay * 0.29, sz))
    group.add(instanced(body, M.concrete, mats, { cast: true, name: 'spare-sleepers' }))
    for (let lay = 0; lay < 3; lay++) for (const dz of [-0.8, 0.8]) paintP.push(box(1.5, 0.07, 0.09, [sx, 0.035 + lay * 0.29, sz + dz], 0x6b4e33))
    col(sx - 0.8, sz - 1.4, sx + 0.8, sz + 1.4, -0.1, 1.2)
    for (const dz of [0, 0.22]) {
      const st = [{ x: sx - 14, y: 0.21, z: Z0 + 7.5 + dz, rx: 0, rz: 1, v: 0 }, { x: sx - 2, y: 0.21, z: Z0 + 7.5 + dz, rx: 0, rz: 1, v: 5 }]
      group.add(mesh(sweep(RAIL_PROFILE, st, { caps: true }), M.rail, { name: 'spare-rail' }))
    }
    for (const dx of [-13, -8, -3]) paintP.push(box(0.12, 0.04, 0.6, [sx + dx, 0.02, Z0 + 7.6], 0x6b4e33))
  }
  // hand trolley leaning by the cabin
  {
    const hx = xs1 + 27.6, hz = Z0 + RS + 2.2
    steel.push(rod([hx, -0.45, hz - 0.2], [hx + 0.25, 0.65, hz - 0.2], 0.014, 0x2f5fa0, 5), rod([hx, -0.45, hz + 0.2], [hx + 0.25, 0.65, hz + 0.2], 0.014, 0x2f5fa0, 5), rod([hx + 0.25, 0.65, hz - 0.2], [hx + 0.25, 0.65, hz + 0.2], 0.014, 0x2f5fa0, 5),
      box(0.26, 0.012, 0.44, [hx - 0.12, -0.5, hz], 0x2f5fa0), place(cyl(0.12, 0.05, [0, 0, 0], 0x1a1a1a, 12), [hx + 0.05, -0.48, hz - 0.26], [Math.PI / 2, 0, 0]), place(cyl(0.12, 0.05, [0, 0, 0], 0x1a1a1a, 12), [hx + 0.05, -0.48, hz + 0.26], [Math.PI / 2, 0, 0]))
  }
  // fence along the south edge of the yard with a notice
  {
    const zf = 57, x0 = -393, x1 = -122, posts = []
    for (let x = x0; x <= x1 + 0.01; x += 2.5) posts.push(new THREE.Matrix4().makeTranslation(x, 0, zf))
    group.add(instanced(merge([box(0.06, 2.1, 0.04, [0, 0.45, 0], 0x4e6b55)]), M.steel, posts, { cast: true, name: 'fence-posts' }))
    const tex = canvasTexture(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#4e6b55'; g.lineWidth = 3; for (let x = 4; x < w; x += 12.8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() } g.lineWidth = 5; for (const y of [10, 20, 64, 108, 118]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() } }, { repeat: true })
    const fg = new THREE.PlaneGeometry(x1 - x0, 2.0); const uv = fg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (x1 - x0) / 0.64)
    fg.translate((x0 + x1) / 2, 0.45, zf)
    const fm = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }))
    fm.name = 'fence'; fm.matrixAutoUpdate = false; group.add(fm)
    col(x0, zf - 0.1, x1, zf + 0.1, -0.6, 1.6)
    signFaces.push(place(signs.face('verbot', 1.4, 0.44), [xs1 + 30, 1.0, zf - 0.05], [0, Math.PI, 0]), place(signs.face('verbot', 1.4, 0.44), [xs1 + 30, 1.0, zf + 0.05], [0, 0, 0]))
  }

  group.add(mesh(merge(clad), M.corrugated, { name: 'depot-cladding' }))
  group.add(mesh(merge(steel.filter(Boolean)), M.steel, { name: 'depot-steel' }))
  group.add(mesh(merge(conc), M.slab, { name: 'depot-concrete' }))
  group.add(mesh(merge(wall), M.wall, { name: 'depot-plinth' }))
  group.add(mesh(merge(paintP), M.paint, { name: 'depot-painted' }))
  const rl = mesh(merge(glassy.slice(0, 2 * nb)), M.rooflight, { cast: false, receive: false, name: 'roof-lights' }); group.add(rl)
  const gl = mesh(merge(glassy.slice(2 * nb)), M.glass, { cast: false, receive: false, name: 'cabin-glass' }); group.add(gl)
  group.add(mesh(merge(lampHeads), M.lampOn(0xfff4e0, 1.2), { cast: false, receive: false, name: 'yard-lamps' }))
  group.add(mesh(merge(signFaces), signs.material, { cast: false, name: 'depot-signs' }))
  return { group, xs0, xs1, xa1 }
}
