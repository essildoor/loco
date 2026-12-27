// Shared measures, colours and geometry helpers of the coach kit (OeBB Railjet first-generation intermediate coach,
// Siemens Viaggio Comfort). Everything was measured off Wikimedia Commons photographs (out/coaches/ref/, not in git):
// the side elevation with the "2.50 m" wheelbase mark as the scale (q_poertschach1108, f_poertschach), the Bmpz from
// across the tracks (d_bmpz_stvalentin), the Ampz (h_ampz_zurich, i_stp236), the door end (a_bmpz_stpoelten).
// Body frame = coach frame: origin on the track centre at rail top in the middle of the coach, +Z = the display end.
import * as THREE from 'three'
import { Geo, mat4 } from '../../loco/exterior/geo.js'
export { Geo, mat4 }

/** The operator is made up (no real names or logos on the train): "Firntalbahn". The word is drawn from the strokes in
 *  lettering.js (GLYPH), so it can only use letters that are there, and about seven of them fit. */
export const BRAND = { word: 'firntal', initials: 'FTB' }

export const D = {
  HB: 13.2,                 // half length over buffers / coupling plane (contract)
  ZE: 12.92,                // body end wall: the gap between two bodies is 0.56 m (bellows)
  BOGIE: 9.5, AX: 1.25, RW: 0.46, XB: 0.68,
  FLOOR: 1.25, Y0: 0.88, YC: 3.45, YTOP: 4.05,
  DOOR: { z0: 11.51, z1: 12.57, y0: 0.63, y1: 3.10, travel: 0.93, plug: 0.07, win: { w: 0.41, y0: 1.34, y1: 2.81, r: 0.12 } },
  WIN: { w: 1.50, pitch: 1.90, y0: 1.957, y1: 2.79, by0: 1.928, by1: 2.826, m: 0.04, r: 0.075 },
  DISP: { z0: 10.02, z1: 10.52, y0: 2.145, y1: 2.62 },
  STRIPE: { y0: 1.855, y1: 2.145 }, LIGHT: 1.71,
  TUB: 7.25,                // underfloor containers reach to z = +-TUB
  APRON: 11.12,             // silver end skirts from here to the body end
}
/** wz: +Z edge of the first window, n: windows per side (towards -Z). */
export const TYPES = {
  B: { wz: 9.72, n: 10, cls: 2, code: 'Bmpz', word: 'economy' },        // blind (toilet) end at -Z: 4.0 m
  A: { wz: 10.07, n: 11, cls: 1, code: 'Ampz', word: 'first' },
  AR: { wz: 10.07, n: 11, cls: 1, code: 'ARbmpz', word: 'first' },      // first class and bistro: the Ampz shell (ASSUMPTION)
}
export const winZ = (T, j) => { const z1 = T.wz - j * D.WIN.pitch; return [z1 - D.WIN.w, z1] }

// sRGB hex; the body paint goes through the locomotive's clear-coat material
export const K = {
  crimson: 0x80061e, stripe: 0xc4170a, grey: 0x2c2e31, light: 0x353a40, band: 0x07080a, roof: 0x8a8e92,
  silver: 0x70716d, endGrey: 0x2a2c2f, orange: 0xd06a04, yellow: 0xd9a90a, rubber: 0x0f0f10, gasket: 0x2b2d30,
  doorGlass: 0x040506, white: 0xd9d9d6, frame: 0x34373a, steel: 0x8c8f93, steelDark: 0x45484b, stainless: 0xb9bcc0,
  hoseRed: 0xb31d1d, emerg: 0xb5140f,
}
const P = (c, r = 1, m = 0) => ({ c, r, m })
/** paint looks: r multiplies the clear-coat base roughness (0.42); r > 1.5 switches the clear coat off */
export const LOOK = {
  crimson: P(K.crimson), stripe: P(K.stripe), grey: P(K.grey), light: P(K.light), band: P(K.band, 0.25), display: P(0x030304, 0.2),
  roof: P(K.roof, 1.7, 0.3), silver: P(K.silver, 1.65, 0.2), orange: P(K.orange, 1.1), gasket: P(K.gasket, 2.0), doorGlass: P(K.doorGlass, 0.12),
  white: P(K.white, 1.9), endGrey: P(K.endGrey, 1.8), yellow: P(K.yellow, 1.1),
}

// ---- cross-section ------------------------------------------------------------------------------------------------
/** half width of the body skin at height y: tumblehome below 1.30, widest to 1.95, leaning in above the waist */
export const xAt = y => y <= 1.30 ? 1.4125 - 0.16 * ((1.30 - y) / 0.88) ** 2 : y <= 1.95 ? 1.4125 : 1.4125 - 0.0675 * (y - 1.95) / 1.5
export const SIDE_Y = [0.88, 1.0, 1.15, 1.30, 1.71, 1.855, 1.928, 1.957, 2.145, 2.62, 2.79, 2.826, 3.10, 3.45]
const KNEES = [0.5, 0.63, 0.75, 0.88, 1.0, 1.15, 1.30, 1.95]
const CR = 0.42, CA = 68 * Math.PI / 180, CX = xAt(D.YC) - CR
const P1 = [CX + CR * Math.cos(CA), D.YC + CR * Math.sin(CA)], RR = P1[0] / Math.cos(CA), CY2 = P1[1] - RR * Math.sin(CA)
const L1 = CR * CA
export const CANT_L = L1 + RR * (Math.PI / 2 - CA)
/** cant rail and roof, by arc length s from the top of the side wall to the centre line */
export function cantAt(s) {
  if (s <= L1) { const a = s / CR; return { x: CX + CR * Math.cos(a), y: D.YC + CR * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) } }
  const a = Math.min(Math.PI / 2, CA + (s - L1) / RR)
  return { x: RR * Math.cos(a), y: CY2 + RR * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }
}
const RIB = { s0: 0.05, pitch: 0.072, n: 14, h: 0.011, red: 4 }
/** the half profile from the lower edge of the side wall to the roof centre, with the roof corrugations */
export function halfProfile() {
  const pts = SIDE_Y.map(y => ({ x: xAt(y), y })), tags = SIDE_Y.slice(1).map(() => null)
  const st = []
  for (let k = 0; k < RIB.n; k++) { const s = RIB.s0 + k * RIB.pitch; st.push([s, 0], [s + 0.008, RIB.h], [s + 0.030, RIB.h], [s + 0.038, 0]) }
  for (let s = RIB.s0 + RIB.n * RIB.pitch + 0.06; s < CANT_L - 0.05; s += 0.11) st.push([s, 0])
  st.push([CANT_L, 0])
  const redTo = RIB.s0 + RIB.red * RIB.pitch - 0.02
  let prev = 0
  for (const [s, h] of st) {
    const c = cantAt(s); pts.push({ x: Math.max(0, c.x + c.nx * h), y: c.y + c.ny * h })
    tags.push((prev + s) / 2 < redTo ? LOOK.crimson : LOOK.roof); prev = s
  }
  return { pts, tags }
}

// ---- surfaces -------------------------------------------------------------------------------------------------------
/**
 * extruded skin on the +X side (mirror the Geo for the other side). pts: profile [{x, y}], tags[k]: fixed look of
 * segment k or null to ask cell(yMid, zMid) -> look | null (opening). Equal neighbours along z are merged.
 * inward: face the inside (linings).
 */
export function skin(g, pts, tags, zs, cell, inward = false) {
  const n = pts.length, sn = [], cosC = Math.cos(0.45)
  for (let k = 0; k < n - 1; k++) { const dx = pts[k + 1].x - pts[k].x, dy = pts[k + 1].y - pts[k].y, l = Math.hypot(dx, dy) || 1; sn.push([dy / l, -dx / l]) }
  for (let k = 0; k < n - 1; k++) {
    const nn = [sn[k], sn[k]]
    for (let e = 0; e < 2; e++) {
      const o = e ? k + 1 : k - 1
      if (o >= 0 && o < n - 1 && sn[k][0] * sn[o][0] + sn[k][1] * sn[o][1] > cosC) { const ax = sn[k][0] + sn[o][0], ay = sn[k][1] + sn[o][1], l = Math.hypot(ax, ay); nn[e] = [ax / l, ay / l] }
    }
    const a = pts[k], b = pts[k + 1], ym = (a.y + b.y) / 2, sg = inward ? -1 : 1
    const n0 = [sg * nn[0][0], sg * nn[0][1], 0], n1 = [sg * nn[1][0], sg * nn[1][1], 0]
    let run = null
    const flush = () => {
      if (!run) return
      const o = run.o, z0 = run.z0, z1 = run.z1
      if (inward) g.quadN([a.x, a.y, z0], [a.x, a.y, z1], [b.x, b.y, z1], [b.x, b.y, z0], n0, n0, n1, n1, o.c, o.r, o.m || 0)
      else g.quadN([a.x, a.y, z1], [a.x, a.y, z0], [b.x, b.y, z0], [b.x, b.y, z1], n0, n0, n1, n1, o.c, o.r, o.m || 0)
      run = null
    }
    for (let j = 0; j < zs.length - 1; j++) {
      const o = (tags && tags[k]) || cell(ym, (zs[j] + zs[j + 1]) / 2)
      const key = o ? `${o.c}|${o.r}|${o.m || 0}` : null
      if (run && run.key === key) run.z1 = zs[j + 1]
      else { flush(); if (o) run = { key, o, z0: zs[j], z1: zs[j + 1] } }
    }
    flush()
  }
}
/** rectangle lying on the +X skin, `off` proud of it */
export function rectSkin(g, z0, z1, y0, y1, o, off = 0.001) {
  if (z0 > z1) [z0, z1] = [z1, z0]
  const ys = [y0, ...KNEES.filter(y => y > y0 + 1e-4 && y < y1 - 1e-4), y1]
  for (let k = 0; k < ys.length - 1; k++) {
    const a = ys[k], b = ys[k + 1], xa = xAt(a) + off, xb = xAt(b) + off, l = Math.hypot(xb - xa, b - a), n = [(b - a) / l, -(xb - xa) / l, 0]
    g.quadN([xa, a, z1], [xa, a, z0], [xb, b, z0], [xb, b, z1], n, n, n, n, o.c, o.r, o.m || 0)
  }
}
/** polygon [[z, y], ...] on the +X skin (fan from the first point) */
export function polySkin(g, pts, o, off = 0.001) {
  let A = 0
  for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; A += -a[0] * b[1] + b[0] * a[1] }
  const q = A > 0 ? pts : [pts[0], ...pts.slice(1).reverse()], V = p => [xAt(p[1]) + off, p[1], p[0]]
  for (let k = 1; k < q.length - 1; k++) g.tri(V(q[0]), V(q[k]), V(q[k + 1]), o.c, o.r, o.m || 0)
}
/** outline of a rounded rectangle in (z, y) */
export function rrOutline(zc, yc, w, h, r, n = 5) {
  const pts = [], cs = [[zc - w / 2 + r, yc - h / 2 + r, Math.PI], [zc + w / 2 - r, yc - h / 2 + r, 1.5 * Math.PI], [zc + w / 2 - r, yc + h / 2 - r, 0], [zc - w / 2 + r, yc + h / 2 - r, 0.5 * Math.PI]]
  for (const [cz, cy, a0] of cs) for (let k = 0; k <= n; k++) { const a = a0 + k / n * Math.PI / 2; pts.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]) }
  return pts
}
/** filled rounded rectangle on the +X skin, in horizontal slices so it follows the section */
export function rrectSkin(g, zc, yc, w, h, r, o, off = 0.001) {
  const y0 = yc - h / 2, y1 = yc + h / 2, set = new Set([y0, y1]), N = 6
  for (let k = 1; k <= N; k++) { const t = r * (1 - Math.cos(k / N * Math.PI / 2)); set.add(y0 + t); set.add(y1 - t) }
  for (const k of KNEES) if (k > y0 && k < y1) set.add(k)
  const Y = [...set].sort((a, b) => a - b), n = [1, 0, 0]
  const hw = y => { const d = Math.min(y - y0, y1 - y); if (d >= r) return w / 2; const e = r - d; return w / 2 - r + Math.sqrt(Math.max(0, r * r - e * e)) }
  for (let k = 0; k < Y.length - 1; k++) {
    const a = Y[k], b = Y[k + 1], ha = hw(a), hb = hw(b), xa = xAt(a) + off, xb = xAt(b) + off
    g.quadN([xa, a, zc + ha], [xa, a, zc - ha], [xb, b, zc - hb], [xb, b, zc + hb], n, n, n, n, o.c, o.r, o.m || 0)
  }
}
/** ring of width t outside a rounded rectangle, on the +X skin */
export function rringSkin(g, zc, yc, w, h, r, t, o, off = 0.0016) {
  const A = rrOutline(zc, yc, w, h, r), B = rrOutline(zc, yc, w + 2 * t, h + 2 * t, r + t)
  for (let k = 0; k < A.length; k++) { const j = (k + 1) % A.length; polySkin(g, [A[k], A[j], B[j], B[k]], o, off) }
}
/** surface through a grid of points grid[i][j] = [x, y, z], smooth normals; `want` picks the facing side */
export function gridSurface(g, grid, want, col, rough, metal = 0) {
  const ni = grid.length, nj = grid[0].length, N = []
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  for (let i = 0; i < ni; i++) {
    N.push([])
    for (let j = 0; j < nj; j++) {
      const du = sub(grid[Math.min(ni - 1, i + 1)][j], grid[Math.max(0, i - 1)][j]), dv = sub(grid[i][Math.min(nj - 1, j + 1)], grid[i][Math.max(0, j - 1)])
      let n = cross(du, dv); const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l]
      N[i].push(n)
    }
  }
  const mi = ni >> 1, mj = nj >> 1, t = N[mi][mj], flip = t[0] * want[0] + t[1] * want[1] + t[2] * want[2] < 0
  const nn = (i, j) => flip ? [-N[i][j][0], -N[i][j][1], -N[i][j][2]] : N[i][j]
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
    const a = [i, j], b = [i + 1, j], c = [i + 1, j + 1], d = [i, j + 1], q = flip ? [a, d, c, b] : [a, b, c, d]
    g.quadN(...q.map(e => grid[e[0]][e[1]]), ...q.map(e => nn(e[0], e[1])), col, rough, metal)
  }
}
/** damper: dark body from a, bright rod to b */
export function damper(g, a, b, r) {
  const m = [a[0] + (b[0] - a[0]) * 0.56, a[1] + (b[1] - a[1]) * 0.56, a[2] + (b[2] - a[2]) * 0.56]
  g.cylAB(a, m, r, r, 0x25282c, 0.5, 0.5, 10); g.cylAB(m, b, r * 0.72, r * 0.72, 0x7d8083, 0.4, 1, 8)
  g.sphere(r * 0.95, ...a, K.rubber, 0.7, 0, 6); g.sphere(r * 0.95, ...b, K.rubber, 0.7, 0, 6)
}
/** extrusion basis: shape (z, y), thickness towards -x from x */
export const ZY = x => new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(x, 0, 0)
export const toX = (x, y, z) => mat4(x, y, z, 0, 0, -Math.PI / 2)
export const MIRX = new THREE.Matrix4().makeScale(-1, 1, 1), MIRZ = new THREE.Matrix4().makeScale(1, 1, -1), TURN = new THREE.Matrix4().makeRotationY(Math.PI)
/** plain box (12 triangles) */
export const bx = (g, sx, sy, sz, x, y, z, col, rough = 0.6, metal = 0, o) => g.box(sx, sy, sz, x, y, z, col, rough, metal, { r: 0, ...o })

// ---- materials of the kit that the locomotive does not have ----------------------------------------------------------
/**
 * interior surfaces: vertex colour, per-vertex roughness in pbr.x, pbr.y > 1.5 marks a lamp panel. The sky does not
 * reach in (uAmb scales the image-based light). The coach's own light is baked into the shader, not real lights:
 * uLit = light of the ceiling band on the surfaces, uLamp = the lamp panels themselves, uFill = daylight that comes
 * in through the windows (stronger towards the side walls and on what faces up, weaker near the floor).
 * -> { solid, signs (with the sign atlas as map, alpha-tested), glass (alpha in pbr.y, for panes with their frames),
 *      u: the shared uniforms }
 */
export function makeInterior(signTex) {
  const u = { uLit: { value: 0 }, uLamp: { value: 0 }, uFill: { value: 0 }, uAmb: { value: 0.2 }, uWarm: { value: 0 } }
  const DOORMOVE = /* glsl */`
        if (pbr.y > 0.5) {
          float dsx = pbr.y < 2.5 ? 1.0 : -1.0, dez = (pbr.y < 1.5 || (pbr.y > 2.5 && pbr.y < 3.5)) ? 1.0 : -1.0;
          vec2 dd = dsx > 0.0 ? uDoor.xy : uDoor.zw;
          transformed.x += dsx * dd.x; transformed.z -= dez * dd.y;
        }`
  const make = (kind, opt, uDoor) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...opt })
    m.userData.u = u
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u); if (uDoor) sh.uniforms.uDoor = uDoor
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec3 vLn;\nvarying vec2 vLxy;' + (uDoor ? '\nuniform vec4 uDoor;' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr; vLn = normal;' + (uDoor ? DOORMOVE : ''))
        .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
          { vec4 lp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lp = instanceMatrix * lp; vLn = mat3(instanceMatrix) * normal;
          #endif
            vLxy = lp.xy; }`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPbr;\nvarying vec3 vLn;\nvarying vec2 vLxy;\nuniform float uLit;\nuniform float uLamp;\nuniform float uFill;\nuniform float uAmb;\nuniform float uWarm;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vPbr.x, 0.05, 1.0);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = 0.0;')
        .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
          {
            float lamp = ${kind === 'glass' || kind === 'door' ? '0.0' : 'step(1.5, vPbr.y)'}, band = step(2.5, vPbr.y);
            vec3 ln = normalize(vLn);
            float up = ln.y * 0.5 + 0.5, h = vLxy.y - ${D.FLOOR.toFixed(2)}, ax = abs(vLxy.x);
            float low = smoothstep(-0.02, 0.5, h);
            float side = smoothstep(0.15, 1.3, ax);
            // what the seats, the racks and the corners take away (the cross-section is the same along the coach)
            float under = mix(0.5, 1.0, max(smoothstep(0.0, 0.55, h), 1.0 - smoothstep(0.26, 0.42, ax)));
            float rack = mix(0.8, 1.0, max(1.0 - smoothstep(0.85, 1.0, ax), max(smoothstep(1.66, 1.80, h), 1.0 - smoothstep(1.2, 1.6, h))));
            float top = mix(1.0, 0.92, smoothstep(1.75, 2.2, h) * (1.0 - up));
            float occ = under * rack * top;
            vec3 lampLight = uLit * (0.62 + 0.38 * up) * mix(0.72, 1.0, low) * occ * mix(vec3(1.0, 0.97, 0.91), vec3(1.0, 0.88, 0.72), uWarm);
            // daylight comes in sideways through the windows: more on what faces the nearer wall or up, and near the walls
            float toWin = clamp(-ln.x * sign(vLxy.x) * 0.5 + 0.5, 0.0, 1.0);
            vec3 dayLight = uFill * (0.55 + 0.2 * up + 0.35 * (1.0 - toWin)) * mix(0.7, 1.25, side) * mix(0.6, 1.0, low) * occ * vec3(0.94, 0.97, 1.0);
            vec3 glow = mix(mix(vec3(1.0, 0.97, 0.90), vec3(1.0, 0.90, 0.74), uWarm), mix(vec3(0.74, 0.92, 0.90) * 0.26, vec3(1.0, 0.66, 0.22) * 0.5, step(3.5, vPbr.y)), band) * uLamp;
            totalEmissiveRadiance = mix(diffuseColor.rgb * (lampLight + dayLight), glow, lamp)${kind === 'glass' ? ' * mix(0.15, 1.0, smoothstep(0.12, 0.45, vPbr.y))' : ''};   // clear glass takes hardly any light
          }`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= uAmb; reflectedLight.indirectSpecular *= uAmb;')
      if (kind === 'glass') sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vPbr.y;')
    }
    m.customProgramCacheKey = () => 'coach-interior-' + kind
    return m
  }
  return {
    solid: make('solid'),
    signs: make('signs', { map: signTex, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    glass: make('glass', { transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    /** the lining of the outside doors: rides with the leaves like the door panes (code 1..4 in pbr.y, uniform uDoor) */
    door: uDoor => make('door', {}, uDoor),
    u,
  }
}
/**
 * tinted bonded glazing: dark and reflective from outside, nearly clear from inside (the eye inside is adapted to
 * the inside). pbr.y of a vertex says which door leaf the pane rides on (0 = fixed, 1..4 = +X/+Z, +X/-Z, -X/+Z,
 * -X/-Z); uDoor = (plug, slide) of the +X side and of the -X side, in metres. swap: for a body fitted the other way
 * round (its +X is the coach's -X).
 */
export function makeCoachGlass(uDoor) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x060a09, roughness: 0.03, metalness: 0, ior: 1.52, transparent: true, opacity: 0.74, premultipliedAlpha: true, side: THREE.DoubleSide, depthWrite: false })
  m.forceSinglePass = true
  m.onBeforeCompile = sh => {
    sh.uniforms.uDoor = uDoor
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 pbr;\nuniform vec4 uDoor;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        if (pbr.y > 0.5) {
          float sx = pbr.y < 2.5 ? 1.0 : -1.0, ez = (pbr.y < 1.5 || (pbr.y > 2.5 && pbr.y < 3.5)) ? 1.0 : -1.0;
          vec2 d = sx > 0.0 ? uDoor.xy : uDoor.zw;
          transformed.x += sx * d.x; transformed.z -= ez * d.y;
        }`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <premultiplied_alpha_fragment>', '')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= gl_FrontFacing ? 0.55 : 0.12; reflectedLight.directSpecular *= gl_FrontFacing ? 1.0 : 0.0;')
      .replace('#include <opaque_fragment>', `float lfres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);\ndiffuseColor.a = gl_FrontFacing ? mix(diffuseColor.a, 0.9, lfres) : mix(0.1, 0.45, lfres);\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'coach-glass'
  return m
}
/** lamps and the LED displays: additive, one mesh per coach; attribute chan picks the level */
export function makeLamps(texture) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { map: { value: texture }, uLevel: { value: new Float32Array(8) } },
    vertexShader: /* glsl */`attribute float chan; attribute vec3 color; varying vec2 vUv; varying vec3 vC; varying float vCh;
      void main(){ vUv = uv; vC = color; vCh = chan; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform float uLevel[8]; varying vec2 vUv; varying vec3 vC; varying float vCh;
      void main(){
        int c = int(vCh + 0.5); float l = 0.0;
        for (int k = 0; k < 8; k++) if (k == c) l = uLevel[k];
        vec4 t = texture2D(map, vUv);
        gl_FragColor = vec4(vC * t.rgb * t.a * l, 1.0);
      }`,
  })
}
