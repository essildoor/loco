// Deterministic 2D gradient noise (pure, no three.js): the relief, the vegetation masks and the placement all use it.
const P = new Uint8Array(512)
{
  let s = 20261227
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255]
}
const GX = new Float32Array(16), GZ = new Float32Array(16)
for (let i = 0; i < 16; i++) { GX[i] = Math.cos((i / 16) * Math.PI * 2); GZ[i] = Math.sin((i / 16) * Math.PI * 2) }

/** Perlin noise, about -1 ... 1 (in practice +-0.8), period 256. */
export function noise2(x, z) {
  const xf = Math.floor(x), zf = Math.floor(z)
  const xi = xf & 255, zi = zf & 255
  const fx = x - xf, fz = z - zf
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  const a = P[xi] + zi, b = P[xi + 1] + zi
  const g00 = P[a] & 15, g10 = P[b] & 15, g01 = P[a + 1] & 15, g11 = P[b + 1] & 15
  const n00 = GX[g00] * fx + GZ[g00] * fz
  const n10 = GX[g10] * (fx - 1) + GZ[g10] * fz
  const n01 = GX[g01] * fx + GZ[g01] * (fz - 1)
  const n11 = GX[g11] * (fx - 1) + GZ[g11] * (fz - 1)
  const nx0 = n00 + (n10 - n00) * u, nx1 = n01 + (n11 - n01) * u
  return (nx0 + (nx1 - nx0) * v) * 1.5
}

/** Fractal sum, about -1 ... 1. */
export function fbm2(x, z, oct) {
  let a = 0.5, s = 0, n = 0
  for (let i = 0; i < oct; i++) { s += a * noise2(x, z); n += a; a *= 0.5; const t = x * 1.6 + z * 1.2; z = (z * 1.6 - x * 1.2) + 7.3; x = t + 3.1 }
  return s / n
}

/** Ridged multifractal, 0 ... 1: sharp crests, smooth valleys. */
export function ridged2(x, z, oct) {
  let a = 0.5, s = 0, n = 0, w = 1
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise2(x, z)); r *= r
    s += a * r * w; n += a
    w = Math.min(1, Math.max(0, r * 1.6)); a *= 0.5
    const t = x * 1.62 + z * 1.18; z = (z * 1.62 - x * 1.18) + 11.7; x = t + 5.3
  }
  return s / n
}

/** Cheap integer hash to 0 ... 1 (for placement jitter). */
export function hash2(i, j, k = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
