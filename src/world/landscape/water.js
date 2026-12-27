// The lake: a still sheet with small wind ripples that mirrors the sky and the forest band of the environment map.
import * as THREE from 'three'
import { LAKE } from './height.js'

function rippleNormals(size = 256) {
  // tileable height field from a few random lattices, then its slope as a normal map
  let seed = 4242
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const h = new Float32Array(size * size)
  let amp = 1
  for (const G of [16, 32, 64, 128]) {
    const g = new Float32Array(G * G); for (let i = 0; i < G * G; i++) g[i] = rnd()
    const s = G / size
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x * s, fy = y * s, ix = Math.floor(fx), iy = Math.floor(fy)
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
      const x1 = (ix + 1) % G, y1 = (iy + 1) % G
      h[y * size + x] += amp * (g[iy * G + ix] * (1 - u) * (1 - v) + g[iy * G + x1] * u * (1 - v) + g[y1 * G + ix] * (1 - u) * v + g[y1 * G + x1] * u * v)
    }
    amp *= 0.55
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = h[y * size + (x + 1) % size] - h[y * size + (x + size - 1) % size], dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]
    const nx = -dx * 6, ny = -dy * 6, il = 1 / Math.hypot(nx, ny, 1), o = (y * size + x) * 4
    data[o] = 127.5 + 127.5 * nx * il; data[o + 1] = 127.5 + 127.5 * ny * il; data[o + 2] = 127.5 + 127.5 * il; data[o + 3] = 255
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true
  return t
}

export function createWater() {
  const geo = new THREE.CircleGeometry(1, 64)
  geo.rotateX(-Math.PI / 2); geo.scale(LAKE.rx * 1.18, 1, LAKE.rz * 1.18); geo.translate(LAKE.x, LAKE.level, LAKE.z)
  const normalMap = rippleNormals()
  normalMap.repeat.set(70, 40)
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x0b1614, roughness: 0.07, metalness: 0, ior: 1.33, normalMap, normalScale: new THREE.Vector2(0.22, 0.22), envMapIntensity: 1.0 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'water'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false
  return { mesh, update(time) { normalMap.offset.set(time * 0.011, time * 0.004) } }
}
