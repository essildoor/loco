// Grass and dry herbs of the verges, meadows and clearings near the line: tufts of crossed cards, instanced in 48 m
// cells; only the cells around the camera are shown, and the tufts shrink to nothing 65 m away.
import * as THREE from 'three'
import { groundHeight, groundInfo, lineDistance, rockiness, pondE, fpondE, builtDistance, siteMask, POND, FORMATION_HALF } from './height.js'
import { hash2 } from './noise.js'

const CELL = 48, LAT = 6, NL = CELL / LAT + 1, STEP = 0.8, FAR = 70

function tuftTexture() {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  let seed = 77
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let t = 0; t < 2; t++) {                                  // two tufts side by side: grass, and taller dry stalks
    const cx = 128 + t * 256
    for (let i = 0; i < (t ? 70 : 120); i++) {
      const x0 = cx + (rnd() - 0.5) * (rnd() < 0.7 ? 90 : 170), lean = (rnd() - 0.5) * 1.0, len = (t ? 0.55 + rnd() * 0.45 : 0.35 + rnd() * 0.5) * H
      const w = 1.3 + rnd() * 2.2, k = rnd()
      const col = k < 0.6 ? [186 + rnd() * 40, 166 + rnd() * 30, 96 + rnd() * 30] : k < 0.85 ? [140 + rnd() * 30, 142 + rnd() * 30, 66 + rnd() * 20] : [172 + rnd() * 30, 128 + rnd() * 20, 70 + rnd() * 20]
      const g = c.createLinearGradient(0, H, 0, H - len)
      g.addColorStop(0, `rgb(${col[0] * 0.68 | 0},${col[1] * 0.66 | 0},${col[2] * 0.6 | 0})`); g.addColorStop(0.5, `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`); g.addColorStop(1, `rgb(${Math.min(255, col[0] * 1.15) | 0},${Math.min(255, col[1] * 1.1) | 0},${col[2] | 0})`)
      c.fillStyle = g
      const x1 = x0 + lean * len * 0.5, x2 = x0 + lean * len
      c.beginPath(); c.moveTo(x0 - w, H); c.quadraticCurveTo(x1 - w * 0.6, H - len * 0.55, x2, H - len); c.quadraticCurveTo(x1 + w * 0.6, H - len * 0.55, x0 + w, H); c.closePath(); c.fill()
      if (t && rnd() < 0.5) { c.fillStyle = `rgb(${120 + rnd() * 40 | 0},${90 + rnd() * 30 | 0},${50 + rnd() * 20 | 0})`; c.beginPath(); c.ellipse(x2, H - len, 3, 7, lean, 0, 6.3); c.fill() }
    }
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  return tex
}

function tuftGeometry() {
  const pos = [], uv = [], idx = []
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3 + 0.2, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5, b = k * 4
    pos.push(-cx, 0, -cz, cx, 0, cz, -cx, 1, -cz, cx, 1, cz); uv.push(0, 0, 1, 0, 0, 1, 1, 1)
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2)
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx }
}

export function createGrass() {
  const group = new THREE.Group(); group.name = 'grass'
  const uTime = { value: 0 }
  const mat = new THREE.MeshStandardMaterial({ map: tuftTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTuft; attribute vec3 aTint; uniform float uTime; varying vec3 vTint;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = (vMapUv.x + step(0.5, fract(aTuft.w * 7.31))) * 0.5;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        float gs = fract(aTuft.w) * 0.9 + 0.35, ga = floor(aTuft.w) * 0.001 * 6.2832;
        float gd = distance(aTuft.xyz, cameraPosition), gf = 1.0 - smoothstep(${(FAR * 0.66).toFixed(1)}, ${FAR.toFixed(1)}, gd);
        vec3 gp = vec3(position.x * cos(ga) - position.z * sin(ga), position.y, position.x * sin(ga) + position.z * cos(ga));
        gp *= vec3(1.0, 0.56, 1.0) * gs * gf;
        float sway = sin(uTime * 1.7 + aTuft.x * 0.71 + aTuft.z * 0.53) * 0.05 + sin(uTime * 3.3 + aTuft.x * 1.37) * 0.02;
        gp.xz += uv.y * uv.y * sway * vec2(0.82, 0.57);
        vec3 transformed = gp + aTuft.xyz;
        vTint = aTint;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTint;')
      // lit as the ground is, from whichever side a card is seen (a double-sided material turns the normal of a back face down)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
  }
  mat.customProgramCacheKey = () => 'loco-grass'
  const tuft = tuftGeometry()

  const cells = new Map()
  const info = { h: 0, D: 0, forest: 0, s: 0, side: 1 }
  const lh = new Float32Array(NL * NL), lf = new Float32Array(NL * NL), lD = new Float32Array(NL * NL)
  let total = 0
  const key = (i, j) => (i + 2048) * 4096 + (j + 2048)
  function buildCell(ci, cj) {
    const x0 = ci * CELL, z0 = cj * CELL
    if (lineDistance(x0 + CELL / 2, z0 + CELL / 2) > 150) return
    let any = false
    for (let b = 0; b < NL; b++) for (let a = 0; a < NL; a++) {
      groundInfo(x0 + a * LAT, z0 + b * LAT, info)
      const k = b * NL + a; lh[k] = info.h; lD[k] = Math.min(64, info.D)
      lf[k] = Math.max(info.forest, rockiness(x0 + a * LAT, z0 + b * LAT))                // no grass on rock, scree and river gravel
      if (info.forest < 0.75 && info.D > 5) any = true
    }
    if (!any) return
    const out = [], tint = []
    const n = Math.floor(CELL / STEP)
    let minY = 1e9, maxY = -1e9
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = ci * n + i, gj = cj * n + j
      const fx = (i + hash2(gi, gj, 31)) * STEP, fz = (j + hash2(gi, gj, 32)) * STEP
      const a = Math.min(NL - 2, Math.floor(fx / LAT)), b = Math.min(NL - 2, Math.floor(fz / LAT)), u = fx / LAT - a, v = fz / LAT - b, k = b * NL + a
      const lerp = (arr) => arr[k] * (1 - u) * (1 - v) + arr[k + 1] * u * (1 - v) + arr[k + NL] * (1 - u) * v + arr[k + NL + 1] * u * v
      const forest = lerp(lf), D = lerp(lD)
      // thin on the formation's edge, thick on verge and meadow, thinning again under the trees
      // (out in the open meadows fewer and bigger tufts do: nobody walks there, and the eye is on the view)
      const p = (D < 5.2 ? 0 : D < FORMATION_HALF ? 0.5 * (D - 5.2) / (FORMATION_HALF - 5.2) : D < 22 ? 1 : D < 40 ? 1 - 0.55 * (D - 22) / 18 : 0.45) * (1 - Math.min(1, forest * 1.2))
      const r = hash2(gi, gj, 33)
      if (r >= p * 0.92) continue
      let h = lerp(lh)
      // where the ground jumps between two lattice points (a portal wall with the mountain on top of it, a rock face, an
      // abutment) the height in between is not on any ground: take the real one, and leave steep places bare
      const h00 = lh[k], h10 = lh[k + 1], h01 = lh[k + NL], h11 = lh[k + NL + 1]
      if (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11) > 2.4 || Math.abs(h00 + h11 - h10 - h01) > 0.8) {
        const x = x0 + fx, z = z0 + fz, e = 1.2
        h = groundHeight(x, z)
        if (Math.max(Math.abs(groundHeight(x + e, z) - h), Math.abs(groundHeight(x - e, z) - h), Math.abs(groundHeight(x, z + e) - h), Math.abs(groundHeight(x, z - e) - h)) > 1.1) continue
      }
      if (h < POND.level + 0.15 && pondE(x0 + fx, z0 + fz) < 1.6) continue
      // not on roads, yards and floors (in a village or a farm yard not on the pavement beside the road either, and
      // the grass there is kept short); not in the forester's pond
      const bd = builtDistance(x0 + fx, z0 + fz), kept = bd < 12 ? siteMask(x0 + fx, z0 + fz) : 0
      if (bd < 0.75 + 1.9 * kept || fpondE(x0 + fx, z0 + fz) < 1.02 || (kept > 0.5 && hash2(gi, gj, 38) < 0.45)) continue
      const size = Math.min(0.999, (0.25 + 0.75 * hash2(gi, gj, 34) * (D < FORMATION_HALF ? 0.6 : 1)) * (D > 40 ? 1.25 : 1) * (1 - 0.5 * kept))
      out.push(x0 + fx, h - 0.03, z0 + fz, Math.floor(hash2(gi, gj, 35) * 1000) + Math.min(0.999, size))
      const br = 0.72 + 0.4 * hash2(gi, gj, 36), wm = hash2(gi, gj, 37)
      tint.push(br * (1.0 + 0.12 * wm), br, br * (0.9 - 0.2 * wm))
      if (h < minY) minY = h; if (h > maxY) maxY = h
    }
    if (out.length < 40) return
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(tuft.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(tuft.uv, 2)); g.setIndex(tuft.idx)
    g.setAttribute('aTuft', new THREE.InstancedBufferAttribute(new Float32Array(out), 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3))
    g.instanceCount = out.length / 4
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + CELL / 2, (minY + maxY) / 2, z0 + CELL / 2), Math.hypot(CELL * 0.7072, (maxY - minY) / 2 + 1))
    const mesh = new THREE.Mesh(g, mat)
    mesh.visible = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'grass-cell'; mesh.renderOrder = 8
    group.add(mesh); cells.set(key(ci, cj), mesh); total += out.length / 4
  }
  const shown = new Array(16).fill(null)
  let lastI = 1e9, lastJ = 1e9
  return {
    group,
    /** Build the cells (a few hundred milliseconds), in slices. */
    async build(onProgress) {
      let last = performance.now()
      const i0 = Math.floor(-800 / CELL), i1 = Math.ceil(6100 / CELL), j0 = Math.floor(-600 / CELL), j1 = Math.ceil(950 / CELL)
      for (let ci = i0; ci <= i1; ci++) {
        for (let cj = j0; cj <= j1; cj++) buildCell(ci, cj)
        if (performance.now() - last > 40) { onProgress?.((ci - i0) / (i1 - i0)); await new Promise(r => setTimeout(r, 0)); last = performance.now() }
      }
      return { tufts: total, cells: cells.size }
    },
    update(camPos, time) {
      uTime.value = time
      const ci = Math.round(camPos.x / CELL), cj = Math.round(camPos.z / CELL)       // the 4 x 4 cells about the nearest cell corner: 72 m or more every way
      if (ci === lastI && cj === lastJ) return
      lastI = ci; lastJ = cj
      for (let k = 0; k < shown.length; k++) if (shown[k]) { shown[k].visible = false; shown[k] = null }
      let k = 0
      for (let j = -2; j <= 1; j++) for (let i = -2; i <= 1; i++) {
        const m = cells.get(key(ci + i, cj + j))
        if (m) { m.visible = true; shown[k++] = m }
      }
    },
  }
}
