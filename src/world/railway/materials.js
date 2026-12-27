// Shared materials and textures of the railway (track, catenary, buildings, signs).
import * as THREE from 'three'
import { canvasTexture, rng } from './util.js'

const TEX = (import.meta.env?.BASE_URL ?? '/') + 'tex/'

function load(loader, path, { srgb = false, aniso = 8 } = {}) {
  return new Promise((res) => {
    loader.load(TEX + path, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.anisotropy = aniso
      res(t)
    }, undefined, () => { console.warn('railway: texture missing', path); res(null) })
  })
}
async function pbr(loader, asset, res, aniso) {
  const [map, normalMap, roughnessMap] = await Promise.all([
    load(loader, `${asset}/${asset}_diff_${res}.jpg`, { srgb: true, aniso }),
    load(loader, `${asset}/${asset}_nor_gl_${res}.jpg`, { aniso }),
    load(loader, `${asset}/${asset}_rough_${res}.jpg`, { aniso }),
  ])
  return { map, normalMap, roughnessMap }
}

/** The rail: u across the profile picks the band (0 = polished running surface ... 1 = rusty web and foot). */
function railTextures() {
  const W = 64, H = 1024, r = rng(7)
  const map = canvasTexture(W, H, (g) => {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      let c
      if (u < 0.22) c = 'rgb(214,215,216)'                                             // polished steel
      else if (u < 0.36) { const t = (u - 0.22) / 0.14, v = 160 - t * 100; c = `rgb(${v | 0},${v - 6 * t | 0},${v - 16 * t | 0})` } // dull edge of the band
      else { const v = u > 0.86 ? 1.12 : (u > 0.58 && u < 0.72 ? 0.86 : 1); c = `rgb(${70 * v | 0},${47 * v | 0},${35 * v | 0})` } // rust
      g.fillStyle = c; g.fillRect(x, 0, 1, H)
    }
    for (let i = 0; i < 26000; i++) {                                                  // fine mottling along the rail
      const x = r() * W, y = r() * H, d = r()
      g.fillStyle = d < 0.5 ? `rgba(20,12,8,${0.04 + r() * 0.10})` : `rgba(140,92,60,${0.03 + r() * 0.08})`
      g.fillRect(x, y, 1, 1 + r() * 3)
    }
  }, { repeat: true })
  const orm = canvasTexture(W, 4, (g) => {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      let rough, metal
      if (u < 0.22) { rough = 0.36; metal = 1 } else if (u < 0.36) { const t = (u - 0.22) / 0.14; rough = 0.3 + 0.5 * t; metal = 1 - 0.75 * t } else { rough = 0.88; metal = 0.15 }
      g.fillStyle = `rgb(255,${rough * 255 | 0},${metal * 255 | 0})`; g.fillRect(x, 0, 1, 4)
    }
  }, { srgb: false, repeat: true })
  map.wrapS = orm.wrapS = THREE.ClampToEdgeWrapping
  return { map, orm }
}

function galvTexture() {
  const r = rng(11)
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#8f9496'; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 900; i++) { const v = 120 + r() * 60 | 0; g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.35)`; const s = 3 + r() * 10; g.fillRect(r() * w, r() * h, s, s * (0.4 + r())) }
  }, { repeat: true })
}

export async function createMaterials(renderer) {
  const loader = new THREE.TextureLoader()
  const aniso = Math.min(16, renderer?.capabilities?.getMaxAnisotropy?.() ?? 8)
  const [ballastT, concreteT, wallT, paversT, corrT, masonryT, liningT, timberT] = await Promise.all([
    pbr(loader, 'gravel_stones', '2k', aniso), pbr(loader, 'concrete_floor_worn_001', '1k', aniso),
    pbr(loader, 'concrete_wall_008', '1k', aniso), pbr(loader, 'concrete_pavers', '1k', aniso), pbr(loader, 'corrugated_iron_03', '1k', aniso),
    pbr(loader, 'stone_brick_wall_001', '1k', aniso), pbr(loader, 'rough_concrete', '1k', aniso), pbr(loader, 'weathered_planks', '1k', aniso),
  ])
  const rail = railTextures()
  const galv = galvTexture()
  const M = {}
  const std = (o) => new THREE.MeshStandardMaterial(o)

  // Ballast: the texture is a dark basalt; the vertex colour brightens the shoulders and browns the four-foot.
  M.ballast = std({ ...ballastT, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(1.6, 1.6), color: 0xffffff })
  M.concrete = std({ ...concreteT, vertexColors: true, roughness: 1, color: 0xffffff })           // sleepers + fastenings (vertex colour)
  M.slab = std({ ...concreteT, vertexColors: true, roughness: 1, color: 0xffffff, envMapIntensity: 0.45 })               // apron, floors (world uv)
  M.wall = std({ ...wallT, vertexColors: true, roughness: 1 })
  M.pavers = std({ ...paversT, vertexColors: true, roughness: 1 })
  M.corrugated = std({ ...corrT, vertexColors: true, roughness: 1, metalness: 0.12, side: THREE.DoubleSide, envMapIntensity: 0.6 })
  M.rail = std({ map: rail.map, roughnessMap: rail.orm, metalnessMap: rail.orm, roughness: 1, metalness: 1, vertexColors: true })
  M.steel = std({ map: galv, vertexColors: true, roughness: 0.62, metalness: 0.55 })              // galvanised / painted steel, colour by vertex
  M.paint = std({ vertexColors: true, roughness: 0.7, metalness: 0.0 })                           // painted things, plastics
  M.paintDS = std({ vertexColors: true, roughness: 0.7, metalness: 0.0, side: THREE.DoubleSide })
  M.rubber = std({ vertexColors: true, roughness: 0.95, metalness: 0 })
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xbfd4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 })
  M.rooflight = std({ color: 0xe9efe6, roughness: 0.6, transparent: true, opacity: 0.72, side: THREE.DoubleSide, emissive: 0xdfe8dc, emissiveIntensity: 0.35, depthWrite: false })
  M.insulator = std({ color: 0x6a3a22, roughness: 0.25, metalness: 0 })                           // brown glazed porcelain
  M.dark = new THREE.MeshBasicMaterial({ color: 0x030303 })                                       // tunnel end, groove bottoms
  // Wires: constant minimum on-screen width so they never alias away (see catenary.js).
  M.wire = wireMaterial(0x2b2a28)
  // round 2: structures
  M.masonry = std({ ...masonryT, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(1.4, 1.4) })   // uv in metres / 2.5
  M.timber = std({ ...timberT, vertexColors: true, roughness: 1 })                                               // uv in metres / 2.0
  M.bridgeSteel = std({ map: rivetTexture(), vertexColors: true, roughness: 0.62, metalness: 0.3 })              // uv in metres / 0.5 (rivet rows)
  // Tunnels: nothing inside may be lit by the sky (see tunnelize)
  M.lining = tunnelize(std({ ...liningT, vertexColors: true, roughness: 0.95, normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.DoubleSide }))   // uv metres / 3
  M.railDark = tunnelize(M.rail.clone()); M.ballastDark = tunnelize(M.ballast.clone()); M.concreteDark = tunnelize(M.concrete.clone())
  M.steelDark = tunnelize(M.steel.clone()); M.wallDark = tunnelize(M.wall.clone()); M.paintDark = tunnelize(M.paint.clone()); M.slabDark = tunnelize(M.slab.clone())
  M.wireDark = tunnelize(wireMaterial(M.wire.color.getHex()), 'wire'); M.wireDark.userData.px = M.wire.userData.px
  M.lampOn = (color, intensity = 2.5) => std({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.4 })
  M.lampGlass = std({ color: 0xdadfd8, roughness: 0.3, emissive: 0xfff2d0, emissiveIntensity: 0.0 })
  return M
}

/** Painted riveted steel: one 0.5 m tile with a row of rivet heads along two edges. */
function rivetTexture() {
  const r = rng(31)
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#9a9d98'; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 700; i++) { const v = 130 + r() * 50 | 0; g.fillStyle = `rgba(${v},${v + 2},${v - 2},0.3)`; const s = 2 + r() * 7; g.fillRect(r() * w, r() * h, s, s * (0.5 + r())) }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(110,70,40,${0.05 + r() * 0.12})`; g.fillRect(r() * w, r() * h, 2 + r() * 3, 10 + r() * 40) }   // rust runs
    for (const y of [12, h - 12]) for (let x = 16; x < w; x += 32) {
      g.fillStyle = 'rgba(40,42,40,0.55)'; g.beginPath(); g.arc(x + 1.5, y + 1.5, 6, 0, 7); g.fill()
      g.fillStyle = '#b3b6b0'; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill()
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 2.2, 0, 7); g.fill()
    }
  }, { repeat: true })
}

/**
 * Make a standard material blind to daylight for use inside a tunnel. A vertex (or instance) attribute `day`
 * (1 at a portal mouth ... 0 inside; a geometry without it reads 0) scales the sun, the ambient and hemisphere light,
 * the environment and the fog, so only spot and point lights (headlamps, lamps) reach the surface further in.
 * A second attribute `lamp` adds the glow of the tunnel's own emergency lamps (baked per vertex).
 */
export function tunnelize(m, key = '') {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float day;\nattribute float lamp;\nvarying float vDay;\nvarying float vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDay = day; vLamp = lamp;')
    const begin = THREE.ShaderChunk.lights_fragment_begin
      .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= vDay;')
      .replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) * vDay;')
      .replace(/irradiance \+= (getHemisphereLightIrradiance\([^;]*\));/, 'irradiance += $1 * vDay;')
      .replace(/irradiance \+= (getLightProbeIrradiance\([^;]*\));/, 'irradiance += $1 * vDay;')
    if (begin === THREE.ShaderChunk.lights_fragment_begin) console.warn('railway: tunnel light patch did not apply')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDay;\nvarying float vLamp;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vLamp * vec3( 1.0, 0.84, 0.58 );')
      .replace('#include <lights_fragment_begin>', begin)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )\n iblIrradiance *= vDay;\n#endif\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\n radiance *= vDay;\n#endif')
      .replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('fogColor, fogFactor )', 'fogColor, fogFactor * vDay )'))
  }
  m.customProgramCacheKey = () => 'tunnel' + key
  return m
}

/**
 * Wire material: the geometry is a thin tube whose normals point radially; the vertex shader pushes the surface out so
 * the tube is never thinner than ~1.2 px on screen.
 */
export function wireMaterial(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.6 })
  m.userData.px = { value: 0.0011 } // world metres per metre of distance for 0.6 px (set from the camera in update)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPx = m.userData.px
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPx;\nattribute float wr;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 mvp = modelViewMatrix * vec4(position, 1.0);
          float need = uPx * max(0.0, -mvp.z);
          float have = wr;
          if (need > have) transformed += normalize(normal) * (need - have); }`)
  }
  return m
}
