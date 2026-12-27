// Floor plans of the coach interiors, in the body frame (+Z = the display end, +X = left facing +Z), as plain data:
// the interior builder, the seats, the hit volumes and the walk data of the contract all read the same plan, so that
// what one can walk on fits the furniture. Plans after the photographs in out/coaches/ref/in (economy 2+2 in a
// saloon with one facing bay, first class 2+1, the bistro with red benches and the counter).
import { D, TYPES } from './kit.js'

export const F = D.FLOOR, ZV = 11.30, ZI = D.ZE - 0.06, XW = 1.30, EYE = 1.18
export const SEAT = { 2: { w: 0.445, x: [0.57, 1.04, -0.57, -1.04] }, 1: { w: 0.52, x: [0.92, -0.39, -0.95] } }

/** kind: 'B' | 'Bacc' (2nd class with the wheelchair space and the accessible toilet) | 'A' | 'AR' */
export function plan(kind) {
  const acc = kind === 'Bacc', type = kind === 'Bacc' ? 'B' : kind, T = TYPES[type]
  const P = { kind, type, cls: T.cls, seats: [], tables: [], benches: [], sdoors: [], stacks: [], cabinets: [], rects: [], frost: [], parts: [] }
  const rect = (x0, x1, z0, z1) => P.rects.push({ min: [Math.min(x0, x1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(z0, z1)] })
  const row = (cls, z, f, tray, skip) => { for (const x of SEAT[cls].x) if (!skip || !skip(x)) P.seats.push({ cls, x, z, f, tray, win: Math.abs(x) > 0.9 }) }
  // vestibules, gangway stubs (the caller drops the stub of an outer end)
  for (const ez of [1, -1]) { rect(-1.02, 1.02, ez * 11.60, ez * 12.58); P.rects.push({ gangway: ez, min: [-0.17, ez > 0 ? 12.5 : -13.22], max: [0.17, ez > 0 ? 13.22 : -12.5] }) }
  const toilet = (ez, z0, big) => {
    // cubicle on the +X side from |z| = z0 to the vestibule; the door in the corridor wall slides towards the vestibule
    const t = big
      ? { x0: -0.30, x1: XW, za: ez * z0, zb: ez * 11.24, wallX: -0.30, door: [ez * (z0 + 0.82), ez * (z0 + 1.72)], slide: -ez * 0.80, ez, big }
      : { x0: 0.42, x1: XW, za: ez * z0, zb: ez * 11.24, wallX: 0.42, door: [ez * (z0 + 0.22), ez * (z0 + 0.84)], slide: ez * 0.62, ez, big }
    P.toilet = t
    if (big) {
      rect(-1.02, -0.64, ez * (z0 - 0.4), ez * 11.7); rect(-0.72, 0.9, ez * (z0 + 0.95), ez * (z0 + 1.6)); rect(0.0, 0.92, ez * (z0 + 0.5), ez * (z0 + 1.62))
    } else {
      P.cabinets.push({ x0: -XW, x1: -0.42, za: ez * z0, zb: ez * 11.24 })
      rect(-0.1, 0.1, ez * (z0 - 0.4), ez * 11.7); rect(0.05, 0.8, ez * (z0 + 0.42), ez * (z0 + 0.66)); rect(0.66, 0.84, ez * (z0 + 0.36), ez * (z0 + 1.0))
    }
  }
  if (type === 'B') {
    const p = 0.92, zP = 9.74, zM = -8.55
    P.parts.push({ ez: 1, z: ZV }); P.sdoors.push({ x: 0, z: ZV, w: 0.86, slide: 0.84, ez: 1 })
    for (const s of [1, -1]) P.stacks.push({ x0: s * 0.50, x1: s * XW, za: 10.12, zb: 11.24 })
    toilet(-1, acc ? 9.0 : 9.34, acc)
    P.sdoors.push(acc ? { x: -0.84, z: -9.0, w: 0.84, slide: 0.84, ez: -1 } : { x: 0, z: -9.34, w: 0.86, slide: 0.84, ez: -1 })
    for (let k = 0; k < 10; k++) { row(2, zP - k * p, -1, k > 0); row(2, zM + k * p, 1, k > 0, acc && k < 3 ? x => x < 0 : null) }
    const zm = (zP - 9 * p + zM + 9 * p) / 2
    for (const s of [1, -1]) P.tables.push({ x0: s * 0.40, x1: s * 1.27, z: zm, d: 0.5 })
    rect(-0.1, 0.1, acc ? -8.75 : -9.8, 11.7)
    if (acc) { P.open = { x0: -XW, x1: -0.34, za: -8.9, zb: zM + 3 * p - 0.25 }; rect(-1.0, 0.1, -8.72, -6.3) }
  } else if (type === 'A' && kind === 'A') {
    // the first bay at the display end is a facing bay with a table (the family rides there, on the two-seat side),
    // then rows facing the display end, one more bay in the middle, rows facing the other way
    const p = 1.02, zP = 9.80, zB = zP - 2.2, zQ = zB - 0.78, zM = -9.16
    P.parts.push({ ez: 1, z: ZV }); P.sdoors.push({ x: 0, z: ZV, w: 0.86, slide: 0.84, ez: 1 })
    P.stacks.push({ x0: 0.50, x1: XW, za: 10.20, zb: 11.24 }); P.cabinets.push({ x0: -XW, x1: -0.50, za: 10.20, zb: 11.24 })
    toilet(-1, 9.62, false); P.sdoors.push({ x: 0, z: -9.62, w: 0.86, slide: 0.84, ez: -1 })
    for (const s of [1, -1]) P.frost.push({ sx: s, za: -10.43, zb: -9.62 })
    row(1, zP, -1, false); row(1, zB, 1, false)
    for (let k = 0; k < 7; k++) row(1, zQ - k * p, -1, k > 0)
    for (let k = 0; k < 9; k++) row(1, zM + k * p, 1, k > 0)
    const zm = (zQ - 6 * p + zM + 8 * p) / 2, zf = (zP + zB) / 2
    P.tables.push({ x0: 0.62, x1: 1.27, z: zf, d: 0.5 }, { x0: -0.12, x1: -1.27, z: zf, d: 0.5 }, { x0: 0.62, x1: 1.27, z: zm, d: 0.46 }, { x0: -0.12, x1: -1.27, z: zm, d: 0.46 })
    const at = (x, z) => P.seats.findIndex(s => s.x === x && s.z === z)
    P.family = { mum: at(-0.95, zP), boy: at(-0.95, zB), catBlack: at(-0.39, zP), catTabby: at(-0.39, zB), table: 1 }
    for (const k of ['mum', 'boy', 'catBlack', 'catTabby']) P.seats[P.family[k]].taken = true
    rect(-0.12, 0.37, 10.0, 11.7); rect(0.13, 0.37, -9.0, 10.3); rect(-0.1, 0.37, -10.0, -8.8)
  } else {
    // first class behind the display end, then the bistro: benches with tables, the bar, the galley wall
    const p = 1.06, zP = 9.17
    toilet(1, 9.62, false); P.sdoors.push({ x: 0, z: 9.62, w: 0.86, slide: 0.84, ez: 1 })
    for (const s of [1, -1]) P.frost.push({ sx: s, za: 9.62, zb: 10.07 })
    for (let k = 0; k < 5; k++) row(1, zP - k * p, -1, k > 0)
    row(1, 3.19, 1, false)
    P.tables.push({ x0: 0.62, x1: 1.27, z: 4.06, d: 0.5 }, { x0: -0.12, x1: -1.27, z: 4.06, d: 0.5 })
    P.parts.push({ ez: 1, z: 2.75, mid: true }, { ez: -1, z: -ZV }); P.sdoors.push({ x: 0, z: 2.75, w: 0.86, slide: 0.84, ez: 1, mid: true }, { x: 0, z: -ZV, w: 0.86, slide: 0.84, ez: -1 })
    for (let k = 0; k < 4; k++) {
      const zt = 1.55 - k * 1.9
      P.tables.push({ x0: 0.36, x1: 1.27, z: zt, d: 0.62, bistro: true }, { x0: -0.80, x1: -1.27, z: zt, d: 0.50, bistro: true })
      P.benches.push({ x0: 0.34, x1: 1.28, z: zt + 0.78, f: -1 }, { x0: 0.34, x1: 1.28, z: zt - 0.78, f: 1 }, { x0: -0.80, x1: -1.28, z: zt + 0.72, f: -1 }, { x0: -0.80, x1: -1.28, z: zt - 0.72, f: 1 })
    }
    // the bar: counter front xf .. its back edge xc, staff aisle, galley units from xs to the wall; worktop at F + top.
    // Two places on the worktop are kept clear (wine, ice cream): x across the counter, z along it.
    P.bar = { za: -10.25, zb: -6.55, xf: 0.16, xc: 0.62, xs: 1.00, top: 1.08, wine: [0.39, -8.62], iceCream: [0.39, -8.12] }
    rect(-0.1, 0.37, 9.2, 9.5); rect(0.13, 0.37, 3.3, 9.4); rect(0.0, 0.37, 2.6, 3.6)
    rect(-0.5, 0.06, -5.3, 2.72); rect(-0.52, -0.14, -10.6, -5.0); rect(-0.5, 0.1, -11.7, -10.3)
  }
  P.seats.forEach((s, k) => { s.no = 11 + k + Math.floor(k / 8) * 2 })
  return P
}

/** door thresholds of the body frame: [{ side, z, width }] */
export const outerDoors = () => [1, -1].flatMap(sx => [1, -1].map(ez => ({ side: sx, z: ez * (D.DOOR.z0 + D.DOOR.z1) / 2, width: D.DOOR.z1 - D.DOOR.z0 })))
