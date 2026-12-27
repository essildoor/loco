// Underfloor equipment between the bogies: main transformer with its oil pumps, battery boxes, main air reservoirs;
// and the brake callipers at the wheels.
import * as THREE from 'three'
import { PB, C } from './build.js'
import { UNDER } from './layout.js'

function transformer(ctx) {
  const T = UNDER.transformer, b = new PB(ctx.mats), h = T.y1 - T.y0, yc = (T.y0 + T.y1) / 2
  b.box('p', C.graphite, 2 * T.x, h, 2 * T.z, 0, yc, 0)                                   // oil tank
  b.box('p', C.graphite, 2 * T.x + 0.08, 0.03, 2 * T.z + 0.08, 0, T.y1 - 0.02, 0)          // bolted cover flange
  for (let k = 0; k < 16; k++) for (const s of [-1, 1]) b.cyl('m', C.steel, 0.012, 0.012, 'y', s * (T.x + 0.025), T.y1, -T.z + 0.1 + k * (2 * T.z - 0.2) / 15, 6)
  for (let k = 0; k < 8; k++) for (const s of [-1, 1]) b.box('p', C.graphite, 0.05, h - 0.1, 0.04, s * (T.x + 0.025), yc - 0.03, -T.z + 0.2 + k * (2 * T.z - 0.4) / 7)   // stiffening ribs
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) b.box('p', C.graphite, 0.04, h - 0.1, 0.05, -T.x + 0.3 + k * (2 * T.x - 0.6) / 4, yc - 0.03, s * (T.z + 0.025))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('p', C.graphite, 0.12, 0.1, 0.3, sx * (T.x + 0.06), T.y1 + 0.0, sz * (T.z - 0.35))   // suspension lugs
  // high-voltage plug-in bushing, secondary bushings for the two converters, earth terminal
  b.cyl('p', C.cream, 0.085, 0.03, 'y', -0.9, T.y1 + 0.015, 0.9, 16); b.cyl('r', C.black, 0.06, 0.05, 'y', -0.9, T.y1 + 0.045, 0.9, 12)
  for (const [x, z] of [[0.5, 1.15], [-0.5, -1.15]]) for (const o of [-0.075, -0.025, 0.025, 0.075]) b.cyl('p', C.ceramic, 0.02, 0.04, 'y', x + o, T.y1 + 0.02, z, 8)
  b.cyl('m', C.copper, 0.025, 0.03, 'y', 0.3, T.y1 + 0.015, -0.9, 8)
  // fittings: pressure relief, oil level gauge, thermometer pocket, drain valve, rating plate
  b.cyl('p', C.cast, 0.06, 0.04, 'y', 0.2, T.y1 + 0.02, 0.2, 12)
  b.cyl('p', C.black, 0.07, 0.03, 'x', T.x + 0.02, yc + 0.15, 0.6, 16); b.cyl('p', C.white, 0.06, 0.004, 'x', T.x + 0.037, yc + 0.15, 0.6, 16)
  b.cyl('m', C.brass, 0.02, 0.08, 'x', T.x + 0.04, yc + 0.15, 0.3, 8)
  b.cyl('m', C.brass, 0.025, 0.1, 'x', T.x + 0.05, T.y0 + 0.08, -1.0, 8); b.box('p', C.red, 0.02, 0.1, 0.02, T.x + 0.1, T.y0 + 0.12, -1.0)
  b.box('m', C.alu, 0.004, 0.2, 0.3, T.x + 0.003, yc, -0.2)
  return b.build('transformer', 'hv')
}

function oilPump(ctx, n) {
  const [x, y, z] = UNDER.oilPump[n - 1], s = n === 1 ? 1 : -1, b = new PB(ctx.mats), T = UNDER.transformer
  // glandless pump: motor and pump head in line, flanged between the tank's end wall and the pipe to the cooler
  b.cyl('p', C.motor, 0.085, 0.26, 'x', x - s * 0.2, y, z, 14); b.cyl('p', C.cast, 0.1, 0.1, 'x', x - s * 0.02, y, z, 14)
  for (const o of [-0.34, 0.04]) b.cyl('m', C.steel, 0.07, 0.014, 'x', x + s * o, y, z, 12)
  b.tube('p', C.graphite, [[x - s * 0.02, y, z], [x - s * 0.02, y, -(T.z - 0.02)]], 0.04, 0.03)
  b.cyl('m', C.steel, 0.06, 0.014, 'z', x - s * 0.02, y, -(T.z + 0.01), 12)
  return b.build('oilPump' + n, 'cooling')
}

function battery(ctx) {
  const B = UNDER.battery, b = new PB(ctx.mats), w = B.x1 - B.x0, h = B.y1 - B.y0, l = B.z1 - B.z0
  const xc = (B.x0 + B.x1) / 2, yc = (B.y0 + B.y1) / 2, zc = (B.z0 + B.z1) / 2
  for (const s of [-1, 1]) {
    b.box('e', C.graphite, w, h, l, s * xc, yc, zc)
    b.box('e', C.graphite, 0.02, h - 0.06, l - 0.06, s * (B.x1 + 0.006), yc, zc)                 // side cover
    for (let k = 0; k < 5; k++) b.box('e', C.black, 0.012, 0.012, l - 0.3, s * (B.x1 + 0.016), B.y1 - 0.1 - k * 0.03, zc)
    for (const z of [-1, 1]) b.box('m', C.steel, 0.02, 0.07, 0.04, s * (B.x1 + 0.02), yc - 0.12, zc + z * (l / 2 - 0.12))
    for (const z of [-1, 1]) b.box('p', C.graphite, 0.08, 1.05 - B.y1, 0.06, s * xc, (1.05 + B.y1) / 2, zc + z * (l / 2 - 0.1))   // hangers
    // nickel-cadmium cells in two trays: 4 x 10 per box, 80 cells of 1.2 V in series = 96 V nominal, floated at 110 V
    for (let i = 0; i < 4; i++) for (let j = 0; j < 10; j++) {
      const x = s * (B.x0 + 0.08 + (i + 0.5) * (w - 0.16) / 4), z = B.z0 + 0.06 + (j + 0.5) * (l - 0.12) / 10
      b.box('p', C.white, 0.15, 0.36, 0.085, x, B.y0 + 0.22, z)
      b.cyl('p', (i + j) % 2 ? C.red : C.blue, 0.014, 0.03, 'y', x - 0.04, B.y0 + 0.415, z, 6)
      b.cyl('p', (i + j) % 2 ? C.blue : C.red, 0.014, 0.03, 'y', x + 0.04, B.y0 + 0.415, z, 6)
    }
    for (let i = 0; i < 4; i++) b.box('m', C.copper, 0.02, 0.006, l - 0.2, s * (B.x0 + 0.08 + (i + 0.5) * (w - 0.16) / 4 + 0.04), B.y0 + 0.435, zc)
  }
  return b.build('battery', 'aux')
}

function reservoir(ctx, n) {
  const z = UNDER.mainRes[n - 1].z, r = UNDER.resR, y = UNDER.resY, b = new PB(ctx.mats)
  b.vessel('p', C.graphite, r, UNDER.resLen, 'x', 0, y, z, 22)
  for (const x of [-0.7, 0.7]) { b.torus('m', C.steel, r + 0.006, 0.012, 'x', x, y, z, 22); b.box('p', C.graphite, 0.06, 1.05 - y - r + 0.02, 0.1, x, (1.05 + y + r) / 2, z) }
  b.cyl('m', C.brass, 0.02, 0.06, 'y', 0, y - r - 0.03, z, 8); b.box('p', C.red, 0.08, 0.015, 0.015, 0.03, y - r - 0.06, z)      // drain cock
  for (const x of [0.85, 1.05]) b.cyl('m', C.steel, 0.03, 0.04, 'y', x, y + r - 0.01, z, 8)
  b.box('m', C.alu, 0.16, 0.1, 0.004, -0.3, y, z + (n === 1 ? 1 : -1) * (r + 0.001))
  return b.build('mainRes' + n, 'air')
}

export function buildUnderfloor(ctx) {
  const root = new THREE.Group(); root.name = 'underfloor'
  root.add(transformer(ctx), oilPump(ctx, 1), oilPump(ctx, 2), battery(ctx), reservoir(ctx, 1), reservoir(ctx, 2))
  return { root }
}
