// The forest: a small pool of tree, shrub and boulder models (threejs-tree-gen), each instanced thousands of times.
//   near    two mesh levels per model, drawn as instanced meshes whose instance lists are refilled from a 16 m grid
//           whenever the camera moves or turns (typed-array copies only, nothing allocated; culled to the view cone)
//   beyond  depth impostors (two triangles each) in static 2 km sectors; the impostor shader itself drops the instances
//           that are inside the mesh radius, so the two sets are complementary without any per-instance bookkeeping
// The switch distances scale with the height of each plant, so a shrub becomes an impostor a few metres away and a
// tall spruce stays a mesh for 110 m. Shadows of all plants come from the impostors (cheap, and good enough at
// shadow-map resolution), and only from those that stand near open ground and near the camera.
// No plant may be seen to change (owner, 2026-12-27: "the trees are being swapped as I approach them"), so:
//   - nothing is cut over: in a band inside each switch distance both representations are drawn and share the pixels
//     by a screen-door pattern (DISSOLVE), the share following the distance;
//   - both are lit by one model (LIGHT, FAR_SHADE, SHADOW1, the crown-shaped normal BALL): same ambient, same sun term,
//     same shadow map with the same fade, same highlight; the coarse mesh is as full as the atlas (COARSE, CUTOFF);
//   - towards the band a mesh gives up the play of its branches and leaves and only leans, as its impostor does;
//   - the species of a plant is decided once, where it stands (FAR_MODEL), never by where the camera is.
// dev/landscape.html: ?lodAB=1 draws every other plant inside the mesh radius as an impostor, for comparing.
import * as THREE from 'three'
import { createForestModel, bakeImpostor, createImpostor } from 'threejs-tree-gen'
import { groundHeight, groundInfo, lineDistance, bridgeDistance, rockiness, lakeR, pondE, fpondE, builtDistance, clearing, riverInfo, LAKE, POND, RIVER_HALF, SUN, FORMATION_HALF } from './height.js'
import { noise2, hash2, sstep } from './noise.js'
import { AMBIENT_SKY, AMBIENT_GROUND } from './sky.js'

// kind: 0 broadleaf, 1 conifer, 2 shrub, 3 rock.  r = crown radius (m) at scale 1, for the clearance from the track.
const MODELS = [
  { id: 'birch1', kind: 0, r: 3.2, recipe: { species: 'Silver Birch', seed: 11, height: 19, autumn: 0.52, autumnColour: '#d2a31c' } },
  { id: 'birch2', kind: 0, r: 3.0, recipe: { species: 'Silver Birch', seed: 27, height: 16, autumn: 0.68, autumnColour: '#d9a514' } },
  { id: 'beech1', kind: 0, r: 6.5, recipe: { species: 'European Beech', seed: 5, height: 25, autumn: 0.6, autumnColour: '#a8601c' } },
  { id: 'beech2', kind: 0, r: 6.0, recipe: { species: 'European Beech', seed: 19, height: 22, autumn: 0.46, autumnColour: '#b88a22' } },
  { id: 'maple', kind: 0, r: 6.0, recipe: { species: 'Norway Maple', seed: 8, height: 20, autumn: 0.66, autumnColour: '#bf4a1c' } },
  { id: 'aspen', kind: 0, r: 3.6, recipe: { species: 'European Aspen', seed: 3, height: 20, autumn: 0.62, autumnColour: '#dcb21a' } },
  { id: 'larch', kind: 1, r: 4.2, recipe: { species: 'European Larch', seed: 14, height: 26, leaf: '#a98522', tips: '#cfa430' } },
  { id: 'spruce1', kind: 1, r: 4.6, recipe: { species: 'Norway Spruce', seed: 4, height: 30 } },
  { id: 'spruce2', kind: 1, r: 4.0, recipe: { species: 'Norway Spruce', seed: 31, height: 24 } },
  { id: 'pine', kind: 1, r: 5.0, recipe: { species: 'Scots Pine', seed: 9, height: 22 } },
  { id: 'hazel', kind: 2, r: 1.8, recipe: { species: 'Common Hazel', seed: 2, autumn: 0.3, autumnColour: '#8f7a2c' }, dim: 0.72 },
  { id: 'boulder', kind: 3, r: 1.0, recipe: { species: 'Granite Boulder', seed: 3 }, rock: true, dim: 0.62 },
  { id: 'erratic', kind: 3, r: 1.0, recipe: { species: 'Glacial Erratic', seed: 7 }, rock: true, dim: 0.66 },
]
const M = Object.fromEntries(MODELS.map((m, i) => [m.id, i]))
const FAR_MODEL = [0, 0, 2, 2, 2, 0, 6, 7, 7, 7]   // fewer kinds far from the line: fewer draw calls
const DBG = globalThis.__LANDSCAPE_DEBUG ?? {}
const REF_H = 22                             // a plant this tall changes its representation at these distances (m)
// impostor | coarse mesh | full mesh. Nothing is cut over: inside each radius lies a band (W of the radius
// wide) in which both representations are drawn and each drops a complementary share of its pixels (a screen-door
// pattern with an offset of the plant's own), the share following the distance.
const RI = +(DBG.ri ?? 70), R0 = +(DBG.r0 ?? 15)
const WI = +(DBG.wi ?? 0.25), W0 = 0.3
const CAP = [60, 600]                        // instances per model per level
// The coarse level keeps the crown as full as the atlas shows it (a sparser one reads as another tree where the two meet),
// and the atlas is cut a little harder than the library's 0.39 for the same reason.
const COARSE = +(DBG.lv ?? 0.12), CUTOFF = +(DBG.cut ?? 0.55)
const COARSE_LARCH = +(DBG.lvl ?? 0.18)       // (a larch's short shoots thin out faster than leaves do)
// Every plant takes the sun's shadow map out to SH0 and none of it beyond SH1 (the map ends about there); beyond, the
// sun reaches the lower part of a crown less, as it does in a stand (FAR_SHADE of the height on the crown's ball).
const SH0 = +(DBG.sh0 ?? 80), SH1 = +(DBG.sh1 ?? 130)
const FAR_SHADE = 'mix(.3, 1., smoothstep(-.8, .1, BALL_Y))'
const SECTOR = 2048, CELL = 16
const BELTS = [40]                       // distance from the line (m) at which one belt of impostors ends and the next begins
const ORDER = DBG.noOrder ? 0 : 1            // render order: after the trains, the railway and the buildings (0), which hide much of the forest
const CAST_R = 160                           // plants further than this from the camera cast no shadow
const CAST_EDGE = 42                         // nor do trees deeper than this inside the forest (the ground there is shaded anyway)
const SPACING = 7.0                          // one tree site per 7 m square
const CLEAR = 10.0                           // no nominal crown (the table's r) closer than this to a track centre line (masts stand at 3.2 m)
const EDGE = 9.0                             // and no leaf or twig at all (the model's real reach) closer than this: the vegetation line a railway keeps
// the ambient light of every plant, mesh or impostor: the sky's colour from above, the ground's from below (as irradiance / pi)
const LIGHT = `
vec3 tgHemi(float up){ return mix(uAmbG, uAmbS, .5 + .5 * up); }
`
const BALL = +(DBG.ball ?? 0.7)                // how far a leaf's normal is turned towards the crown's own shape (away from its middle)
const SHEEN = '.014'                          // what a leaf or a needle mirrors of that light (a rough dielectric: about 4.5 % / pi)
// Foliage takes the shadow map with one filtered tap (three's five, each on a rotated disc, are for smooth surfaces: on
// leaves the difference cannot be seen, and a crown is many layers of them).
const SHADOW1 = `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
float tgShadow(sampler2DShadow m, vec2 size, float intensity, float bias, float radius, vec4 c){
  c.xyz /= c.w;
  #ifdef USE_REVERSED_DEPTH_BUFFER
  c.z -= bias;
  #else
  c.z += bias;
  #endif
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  return mix(1., texture(m, c.xyz), intensity);
}
#else
#define tgShadow getShadow
#endif
`
// the screen-door pattern (interleaved gradient noise on the pixel grid, shifted by the plant's seed) and the seed
const DISSOLVE = `
float tgScreen(vec2 fc, float seed){ return fract(52.9829189 * fract(dot(floor(fc), vec2(.06711056, .00583715))) + seed); }
float tgSeed(vec2 p){ vec2 q = fract(p * vec2(.1031, .11369)); q += dot(q, q.yx + 19.19); return fract((q.x + q.y) * q.x); }
`

function patchImpostor(mesh, shared, height, rock, through) {
  const m = mesh.material, dm = mesh.customDepthMaterial
  m.uniforms.cutoff.value = CUTOFF
  Object.assign(m.uniforms, shared, { uTreeH: { value: height / REF_H }, uAOH: { value: rock ? -1 : height * 0.5 } })
  const cull = (test, more = '') => `uniform vec3 uLodEye; uniform float uLodR, uCastR, uTreeH, uLodAB; attribute float aCast; flat varying vec3 vTg;
${DISSOLVE}
void main(){
 #ifdef USE_INSTANCING
 { vec4 lp = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float ld = distance(lp.xz, uLodEye.xz);
   float lr = uLodR * clamp(uTreeH * length(instanceMatrix[1].xyz), .12, 1.6);
   ${more}
   if (${test}) { gl_Position = vec4(2., 2., 2., 1.); return; } }
 #endif`
  // colour pass: inside the mesh radius the plant is a mesh; in the band before it both are drawn, the mesh taking the
  // share vTg.x of the pixels and the impostor the rest (vTg.y = the plant's seed, vTg.z = how much of the shadow map it takes)
  m.vertexShader = m.vertexShader.replace('void main(){', cull('vTg.x >= 1.', `float tgM = 1. - smoothstep(lr * ${(1 - WI).toFixed(4)}, lr, ld);
   if (uLodAB > .5 && ld < lr) tgM = uLodAB > 2.5 && uLodAB < 3.5 ? 0. : uLodAB > 1.5 ? 1. : mod(floor(instanceMatrix[3].x), 2.) < .5 ? 1. : 0.;
   vTg = vec3(tgM, tgSeed(instanceMatrix[3].xz), 1. - smoothstep(${SH0.toFixed(1)}, ${SH1.toFixed(1)}, ld));`))
  // One lighting model for both representations (LIGHT below is its ambient part, patchMesh gives the meshes the same):
  // the sky's and the ground's light by where the point lies on the crown (its top sees the sky, its underside the ground), the sun by n.l through the shadow map, the light that comes through
  // a leaf from behind, a faint sheen of the sky, and the shade the plants stand in among each other by height.
  m.fragmentShader = m.fragmentShader
    .replace('uniform int diagnostic;', `uniform int diagnostic; uniform vec3 uAmbS, uAmbG, center; uniform float uAOH; flat varying vec3 vTg;
vec3 tgTrans = vec3(0.); float tgLeaf = 0., tgShd = 1.;${DISSOLVE}${LIGHT}`)
    .replace(/if\(fade<1\.\)\{[\s\S]*?discard;\s*\}/, '')
    .replace(/void main\(\)\s*\{/, 'void main(){\n if(vTg.x>0.&&tgScreen(gl_FragCoord.xy,vTg.y)<vTg.x)discard;')
    .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>' + SHADOW1)
    .replace(/sh=getShadow(\(directionalShadowMap\[i\][^;]*);/, 'sh=tgFar;if(vTg.z>0.)sh=mix(tgFar,tgShadow$1,vTg.z);tgShd=sh;')
    .replace(/float nl=max\(0\.,dot\(n,direction\)\);\s*light\+=[^;]*;/, `float nl=max(0.,dot(n,direction));
 light+=color*nl;
 tgTrans+=color*${through.toFixed(3)}*(.42*max(0.,-dot(n,direction))+.024*pow(max(0.,-dot(V,direction)),4.));`)
    .replace('s.a=mix(.88,.62,leaves);', 'tgLeaf+=leaves*w;s.a=mix(.88,.62,leaves);')
    .replace('vec3 light=ambientLightColor,spec=vec3(0);', `vec3 tgP=point+ray*(depthSum/coverage);
 n=normalize(mix(n,normalize(rotation*tgP),${BALL.toFixed(3)}*tgLeaf/coverage));
 vec3 tgSky=tgHemi(tgP.y/max(length(tgP),.05));
 float tgFar=${FAR_SHADE.replace('BALL_Y', 'tgP.y')};
 vec3 light=ambientLightColor+tgSky,spec=vec3(0);`)
    .replace('gl_FragColor=vec4(graphUnlit?base:base*light*.31831+spec*specularScale,1.);', `if(uAOH>0.)base*=mix(.42,1.,smoothstep(0.,uAOH,center.y+radius*(point.y+ray.y*(depthSum/coverage))));
 gl_FragColor=vec4(base*light*.31831+mix(base,sqrt(base),.33)*tgTrans*(tgLeaf/coverage)+spec*specularScale+tgSky*${SHEEN},1.);
 ${DBG.dbgOut ? `gl_FragColor.rgb = ${['', 'n*.5+.5', 'base', 'vec3(tgShd)', 'vec3(tgLeaf/coverage)', 'light*.05', 'tgTrans*.1'][+DBG.dbgOut]};` : ''}`)
    .replace('gl_FragDepth=gl_FragCoord.z;', '')
  // shadow pass: one view, no parallax, flat depth; only the plants near open ground and near the camera cast
  dm.defines = { ...dm.defines, FAST_VIEW: 1, PLANE_DEPTH: 1, PARALLAX_STEPS: 0 }
  delete dm.defines.ADAPTIVE_VIEW; delete dm.defines.TG_RECEIVE_SHADOW; delete dm.defines.BILINEAR_VIEW
  dm.vertexShader = dm.vertexShader.replace('void main(){', cull('aCast < .5 || ld > uCastR').replace('flat varying vec3 vTg;', ''))
  dm.fragmentShader = dm.fragmentShader.replace('gl_FragDepth=gl_FragCoord.z;', '').replace('gl_FragColor=vec4(vec3(gl_FragDepth),1.);', 'gl_FragColor=vec4(vec3(gl_FragCoord.z),1.);')
  m.needsUpdate = dm.needsUpdate = true
}

/**
 * Mesh plants: the dissolve (aFade = the share of pixels this level's instance keeps against its outer and its inner
 * neighbour), and for trees the shade they stand in among each other: trunks and lower crowns darker by height.
 */
function patchMesh(material, height, rock, shared, rough, ball) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material) ?? (() => ''), uH = { value: height * 0.5 }
  material.onBeforeCompile = function (sh, r) {
    prev?.call(this, sh, r)
    sh.uniforms.uAOH = uH; sh.uniforms.uAmbS = shared.uAmbS; sh.uniforms.uAmbG = shared.uAmbG; sh.uniforms.uBall = ball
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAOy; varying vec3 vBall, vBallN; uniform vec4 uBall; attribute vec3 aFade; flat varying vec4 vTg;' + DISSOLVE)
      .replace('#include <project_vertex>', 'vAOy = position.y; vBall = (position - uBall.xyz) / uBall.w;\n#ifdef USE_INSTANCING\nvTg = vec4(aFade.xy, tgSeed(instanceMatrix[3].xz), 1. - smoothstep(' + SH0.toFixed(1) + ', ' + SH1.toFixed(1) + ', distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz, cameraPosition.xz))); vBallN = normalMatrix * (mat3(instanceMatrix) * vBall);\n#else\nvTg = vec4(1., -1., 0., 1.); vBallN = normalMatrix * vBall;\n#endif\n#include <project_vertex>')
    // wind: an impostor only leans as a whole, so towards the band (aFade.z: 1 near, 0 from the band on) a mesh gives up the
    // play of its branches and leaves and leans the same way
    sh.vertexShader = sh.vertexShader
      .replace('float tgLocalFlutter=tgFlutter;', 'float tgLocalFlutter=tgFlutter*aFade.z;')
      .replace('dot(tgRest.xz,vec2(.35,.22))', 'dot(tgRest.xz,vec2(.35,.22))*aFade.z')
      .replace('float tgSway=tgForce*tgWeight*tgWeight*', 'float tgSway=tgForce*tgWeight*mix(1.,tgWeight,aFade.z)*')
      .replace('sin(tgAngle(2.45)+tgRest.y+tgOffset)', 'sin(tgAngle(2.45)+mix(tgHeight,tgRest.y,aFade.z)+tgOffset)')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAOy; varying vec3 vBall, vBallN; uniform float uAOH; uniform vec3 uAmbS, uAmbG; flat varying vec4 vTg; vec3 tgSpec = vec3(0.), tgSky; float tgShd = 1.;' + DISSOLVE + LIGHT)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${rough < 0.7 && !rock ? `normal = normalize(mix(normal, normalize(vBallN), ${BALL.toFixed(3)}));` : ''}`)
      // (the sky's light as the impostors have it, not the scene's environment map: or the two would differ in the shade)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
tgSky = tgHemi(vBall.y / max(length(vBall), .05)); iblIrradiance = tgSky; radiance = vec3(0.);`)
      .replace(/void main\(\)\s*\{/, 'void main() {\n{ float tgT = tgScreen(gl_FragCoord.xy, vTg.z); if (tgT >= vTg.x || tgT < vTg.y) discard; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
${rock ? '' : 'diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, uAOH, vAOy));'}`)
      // (and the impostors' plain highlight in place of the physical one, whose glancing reflections of the sky an atlas cannot follow)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>' + SHADOW1)
      .replace('getShadow( directionalShadowMap[ i ]', 'tgShadow( directionalShadowMap[ i ]')
      .replace(/(getDirectionalLightInfo\([\s\S]*?)(RE_Direct\()/, `$1
  tgShd = mix(${FAR_SHADE.replace('BALL_Y', 'vBall.y')}, directLight.color.g / max(directionalLight.color.g, 1e-4), vTg.w);
  directLight.color = directionalLight.color * tgShd;
  tgSpec += directLight.color * .014 * max(0., dot(geometryNormal, directLight.direction)) * pow(max(0., dot(geometryNormal, normalize(geometryViewDir + directLight.direction))), ${(2 / rough ** 4).toFixed(2)});
  $2`)
      .replace('vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;',
        `vec3 totalSpecular = tgSpec + tgSky * ${SHEEN};`)
      .replace('#include <opaque_fragment>', (DBG.dbgOut ? `outgoingLight = ${['', 'normal*.5+.5', 'diffuseColor.rgb', 'vec3(tgShd)', 'vec3(${rough < 0.7 ? 1 : 0}.)', '(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.001))*3.14159*.05', 'vec3(0.)'][+DBG.dbgOut]};\n` : '') + '#include <opaque_fragment>')
      // autumn leaves glow when the sun is behind them: more of the library's transmitted light
      .replace('(.098 * max(0.,-dot(geometryNormal,directLight.direction))', '(.42 * max(0.,-dot(geometryNormal,directLight.direction))')
  }
  material.customProgramCacheKey = () => key() + (rock ? '-rk' : '-ao') + rough
  material.needsUpdate = true
}

/** The wind uniforms of a tree model, taken out once so update() can set them without calling into the library. */
function windState(tree) {
  const fake = { onBeforeCompile() {}, customProgramCacheKey() { return '' }, needsUpdate: false }
  tree.bindImpostorWind({ material: fake, customDepthMaterial: { onBeforeCompile() {}, customProgramCacheKey() { return '' } } })
  const sh = { uniforms: {}, vertexShader: '' }
  fake.onBeforeCompile(sh, null)
  return { clock: sh.uniforms.tgTime, force: sh.uniforms.tgStrength, breeze: sh.uniforms.tgBreeze, flutter: sh.uniforms.tgFlutter }
}

const yieldNow = () => new Promise(r => setTimeout(r, 0))

export async function createForest({ renderer, onProgress }) {
  const group = new THREE.Group(); group.name = 'forest'
  const shared = { uLodEye: { value: new THREE.Vector3(1e9, 0, 1e9) }, uLodR: { value: RI }, uLodAB: { value: DBG.lodAB ? 1 : 0 }, uCastR: { value: CAST_R }, uAmbS: { value: AMBIENT_SKY.clone() }, uAmbG: { value: AMBIENT_GROUND.clone() } }

  // ---- models: two mesh levels and an impostor atlas each -- -------------------------------------------------------
  const models = []
  for (const [i, def] of MODELS.entries()) {
    const tree = createForestModel(def.recipe, def.rock ? { detail: 0.25, resolution: 256, meshlets: false, levels: [0.3] } : { detail: 0.12, resolution: 256, meshlets: false, levels: [def.id === 'larch' ? COARSE_LARCH : COARSE] })
    const height = tree.bounds.max.y
    if (!def.rock) tree.updateWind(0, 0.4)
    const atlas = bakeImpostor(renderer, tree, { system: 'depth', grid: 5, tile: def.kind >= 2 ? 96 : 192, leafMask: !def.rock, backlight: def.rock ? 0 : 0.5, depthMode: 'plane', parallax: 'none' })
    const levels = [tree, tree.reductions[0]]
    const ball = { value: new THREE.Vector4(atlas.center.x, atlas.center.y, atlas.center.z, atlas.radius) }
    for (const part of tree.children) { part.material.envMapIntensity = 0.8; patchMesh(part.material, height, !!def.rock, shared, part.name === 'leaf' ? 0.62 : 0.88, ball) }
    const near = levels.map((lv, L) => {
      const im = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 16), 16); im.setUsage(THREE.DynamicDrawUsage)
      const ic = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 3), 3); ic.setUsage(THREE.DynamicDrawUsage)
      const fa = new THREE.InstancedBufferAttribute(new Float32Array(CAP[L] * 3), 3); fa.setUsage(THREE.DynamicDrawUsage)
      const meshes = []
      for (const part of lv.children) {
        if (!part.geometry.index.count) continue
        part.geometry.setAttribute('aFade', fa)
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, CAP[L])
        mesh.instanceMatrix = im
        if (part.name === 'leaf' || def.rock) mesh.instanceColor = ic
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false
        mesh.castShadow = false; mesh.receiveShadow = true
        mesh.name = `${def.id}-L${L}-${part.name}`
        mesh.renderOrder = ORDER + L
        group.add(mesh); meshes.push(mesh)
      }
      return { im, ic, fa, meshes, n: 0, tris: lv.stats?.triangles ?? tree.stats.triangles }
    })
    // the real reach of the crown from the trunk axis (the table's r is only the nominal one), for the clearances
    let crownR = 0
    for (const part of tree.children) { const p = part.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const d = Math.hypot(p.getX(k), p.getZ(k)); if (d > crownR) crownR = d } }
    models.push({ def, tree, atlas, near, wind: def.rock ? null : windState(tree), height, crownR })
    onProgress?.((i + 1) / MODELS.length * 0.6, 'trees')
    await yieldNow()
  }

  // ---- placement -------------------------------------------------------------------------------------------------
  const X0 = -2500, X1 = 7400, Z0 = -1900, Z1 = 2250
  const info = { h: 0, D: 0, forest: 0, s: 0, side: 1 }, river = { r: 0, level: 0, rim: 0 }
  const P = [], F = 11                        // x, y, z, yaw, sxz, sy, model, tint (r, g, b), casts a shadow
  // how deep in the forest a tree stands: the first open ground found down-sun of it tells whether its shadow matters
  const sunX = -Math.sin(SUN.azimuth * Math.PI / 180), sunZ = Math.cos(SUN.azimuth * Math.PI / 180), probe = { h: 0, D: 0, forest: 0, s: 0, side: 1 }
  const edgeDepth = (x, z, here) => {
    if (here.forest < 0.8 || here.D < 40) return 0
    for (let d = 14; d <= 56; d += 14) { groundInfo(x - sunX * d, z - sunZ * d, probe); if (probe.forest < 0.5) return d - 14 }
    return 99
  }
  const slopeAt = (x, z) => { const e = 0.6; return Math.hypot(groundHeight(x + e, z) - groundHeight(x - e, z), groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e) }
  let minClear = 1e9
  const put = (x, z, m, s, i, j, cast, sink) => {
    if (info.D < minClear) minClear = info.D
    const b = (0.80 + 0.34 * hash2(i, j, 6)) * (MODELS[m].dim ?? 1), hue = (hash2(i, j, 7) - 0.5) * 0.2
    // (stones are not balls: each lies flatter or stands taller than the model, and wider one way than the other does not matter at their size)
    const sy = MODELS[m].rock ? s * (0.45 + 0.6 * hash2(i, j, 12)) : s
    P.push(x, info.h - sink * (MODELS[m].rock ? sy / s : 1), z, hash2(i, j, 8) * 6.2832, s * (0.88 + 0.24 * hash2(i, j, 9)), sy, m, b * (1 + hue), b, b * (1 - hue * 0.6), cast)
  }
  let last = performance.now()
  // 1. the trees
  let nx = Math.ceil((X1 - X0) / SPACING), nz = Math.ceil((Z1 - Z0) / SPACING)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const h1 = hash2(i, j, 1)
      const x = X0 + (i + hash2(i, j, 2)) * SPACING, z = Z0 + (j + hash2(i, j, 3)) * SPACING
      const dF = lineDistance(x, z)
      // thinner stands far from the line: there the ground itself is coloured as canopy
      const keep = dF < 110 ? 1 : dF < 260 ? 0.62 : dF < 560 ? 0.34 : dF < 1400 ? 0.15 : 0
      if (h1 >= keep) continue
      groundInfo(x, z, info)
      if (h1 >= keep * info.forest) continue
      if (info.h < POND.level + 0.6 && pondE(x, z) < 1.6) continue
      // species: conifers gain with height and stand in their own groves; birch and aspen at the edges
      // (and by stretch: dark spruce on the north-facing slopes south of the line, beech in the valley by the depot,
      // pine and larch about the rock passage, golden birch and larch round the lake)
      const south = sstep(470, 640, z) * (1 - sstep(4300, 4900, x)), valley = (1 - sstep(80, 320, z)) * (1 - sstep(1800, 2300, x))
      const crag = sstep(2150, 2300, x) * (1 - sstep(2750, 2950, x)) * (1 - sstep(60, 200, z))
      const conif = noise2(x / 330 + 17.1, z / 330 - 4.2) * 0.9 + noise2(x / 90, z / 90) * 0.35 + (info.h - 120) / 450 + 0.8 * south - 0.3 * valley + 0.35 * crag
      const grove = noise2(x / 150 - 8.8, z / 150 + 2.6) + noise2(x / 45 + 1.1, z / 45) * 0.5
      const edge = info.forest < 0.7 || info.D < 28
      const r = hash2(i, j, 4), r2 = hash2(i, j, 10)
      let m
      if (conif + (r2 - 0.5) * 0.7 > 0.12) m = grove > 0.3 ? M.larch : r < 0.42 ? M.spruce1 : r < 0.78 ? M.spruce2 : M.pine
      else if (edge && r < 0.5) m = r < 0.26 ? M.birch1 : r < 0.4 ? M.birch2 : M.aspen
      else m = grove > 0.3 ? (r < 0.55 ? M.beech1 : r < 0.9 ? M.beech2 : M.maple) : grove < -0.3 ? (r < 0.45 ? M.birch1 : r < 0.75 ? M.birch2 : M.aspen)
        : r < 0.26 ? M.beech1 : r < 0.5 ? M.beech2 : r < 0.6 ? M.maple : r < 0.8 ? M.birch1 : r < 0.9 ? M.larch : M.aspen
      if (x > LAKE.x - 760 && x < LAKE.x + 760 && z > LAKE.z - 760 && z < LAKE.z + 760) {
        const rl = lakeR(x, z)
        if (rl < 700 && r2 < 1 - sstep(520, 700, rl) * 0.8) m = r < 0.36 ? M.birch1 : r < 0.62 ? M.birch2 : r < 0.86 ? M.larch : M.aspen
      }
      if (crag > 0.5 && m === M.spruce1 && r2 < 0.5) m = M.pine
      let small = 1
      riverInfo(x, z, river)
      if (river.r < river.rim) { m = r < 0.5 ? M.birch2 : r < 0.8 ? M.aspen : M.birch1; small = 0.42 + 0.25 * r2 }   // on the gravel: young growth only
      if (dF > 450) m = FAR_MODEL[m]
      const def = MODELS[m]
      const s = (0.8 + 0.42 * hash2(i, j, 5)) * (keep < 1 ? 1.15 : 1) * small
      if (info.D - def.r * s < CLEAR) continue
      // the railway's cut edge: the real reach of this tree's crown (put() scales it the same way) stays EDGE clear of
      // every track centre line, unless the tree stands wholly above the wire (over a portal, on top of the rock wall)
      const cr = models[m].crownR * s * (0.88 + 0.24 * hash2(i, j, 9))
      if (info.D - cr < EDGE && info.h < 9) continue
      if (bridgeDistance(x, z) < EDGE + cr) continue                      // and of a bridge's centre line, wherever the tree's foot is
      if (builtDistance(x, z) < Math.max(3.5, 0.6 * cr)) continue         // off roads, yards and roofs (a crown may hang over a lane)
      const sl = slopeAt(x, z)
      if (sl > 0.95) continue
      put(x, z, m, s, i, j, edgeDepth(x, z, info) < CAST_EDGE ? 1 : 0, 0.12 + sl * 0.4)
    }
    if (performance.now() - last > 40) { onProgress?.(0.6 + 0.2 * j / nz, 'forest'); await yieldNow(); last = performance.now() }
  }
  const trees = P.length / F
  // 2. the understorey near the line: hazel, saplings, young spruce, thickest along the forest edge; boulders
  const US = 3.6, UX0 = -760, UX1 = 6130, UZ0 = -640, UZ1 = 980
  nx = Math.ceil((UX1 - UX0) / US); nz = Math.ceil((UZ1 - UZ0) / US)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const h1 = hash2(i, j, 21)
      if (h1 > 0.6) continue
      const x = UX0 + (i + hash2(i, j, 22)) * US, z = UZ0 + (j + hash2(i, j, 23)) * US
      if (lineDistance(x, z) > 210) continue
      groundInfo(x, z, info)
      if (info.D < FORMATION_HALF + 0.6 || (info.h < POND.level + 0.4 && pondE(x, z) < 1.6)) continue
      const bd = builtDistance(x, z)
      if (bd < 1.5 || fpondE(x, z) < 1.12) continue
      const r = hash2(i, j, 24)
      // the river bed and its gravel bars: stones, the bigger ones standing in the stream
      riverInfo(x, z, river)
      if (river.r < river.rim + 6) {
        const inStream = river.r < RIVER_HALF + 1
        if (h1 < (inStream ? 0.035 : 0.06) && slopeAt(x, z) < 1.1) {
          const big = hash2(i, j, 25)
          put(x, z, r < 0.5 ? M.boulder : M.erratic, inStream ? 0.7 + 1.5 * big : 0.3 + 1.6 * big * big, i, j, 1, inStream ? 0.5 : 0.1 + 0.3 * big)
        }
        if (river.r < RIVER_HALF + 8 || h1 > 0.1) continue
      }
      const edgeZone = info.forest > 0.03 && (info.forest < 0.93 || info.D < 30)
      const sl = slopeAt(x, z)
      // boulders: on cut slopes, in the open, and here and there in the forest
      const scree = rockiness(x, z)
      if (h1 < (scree > 0.3 ? 0.03 : sl > 0.25 && info.D < 60 ? 0.05 : 0.004) && sl < 1.3 && info.D > (scree > 0.3 ? 7.2 : FORMATION_HALF + 2.5)) {
        const big = hash2(i, j, 25)
        // now and then a rock the size of a hut: an outcrop
        const s = hash2(i, j, 26) < 0.06 && info.D > 20 ? 2.4 + 2.6 * big : 0.35 + 1.5 * big * big
        if (info.D - s * 1.2 > 6.2 && bd > 1.5 + 1.2 * s) put(x, z, r < 0.5 ? M.boulder : M.erratic, s, i, j, 1, 0.1 + 0.25 * big + (s > 2 ? 0.5 : 0))
        continue
      }
      if (scree > 0.5) continue
      if (sl > 0.8) continue
      let p = info.forest < 0.03 ? 0.004 : edgeZone ? 0.42 : info.forest > 0.9 ? 0.07 : 0.012 + 0.05 * info.forest
      const cl = clearing(x, z); if (cl < 0.9) p = Math.min(p, 0.004 + 0.4 * Math.max(0, cl - 0.5))     // a clearing is kept open: no thicket round its edge
      if (h1 >= p) continue
      let m, s
      if (r < 0.3) { m = M.hazel; s = 0.5 + 0.6 * hash2(i, j, 5) }
      else if (r < 0.62) { m = M.spruce2; s = 0.09 + 0.2 * hash2(i, j, 5) }
      else if (r < 0.84) { m = M.birch2; s = 0.18 + 0.28 * hash2(i, j, 5) }
      else { m = M.beech2; s = 0.13 + 0.2 * hash2(i, j, 5) }
      if (info.D - models[m].crownR * s * 1.12 < FORMATION_HALF || bd < 1.5 + models[m].crownR * s) continue
      put(x, z, m, s, i, j, edgeZone ? 1 : 0, 0.05)
    }
    if (performance.now() - last > 40) { onProgress?.(0.8 + 0.12 * j / nz, 'undergrowth'); await yieldNow(); last = performance.now() }
  }
  // 3. rocks on the shore of the lake
  for (let k = 0; k < 54; k++) {
    const a = (hash2(Math.floor(k / 3), 3, 61) + 0.012 * (k % 3) * hash2(k, 3, 64)) * 6.2832        // in twos and threes
    let r = LAKE.radius
    for (let it = 0; it < 5; it++) r -= lakeR(LAKE.x + Math.cos(a) * r, LAKE.z + Math.sin(a) * r) - LAKE.radius
    r += (hash2(k, 3, 62) - 0.6) * 9
    const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r, big = hash2(k, 3, 63)
    groundInfo(x, z, info)
    if (builtDistance(x, z) < 4) continue
    put(x, z, k % 2 ? M.boulder : M.erratic, 0.4 + 1.9 * big * big, k, 977, 1, 0.3 + 0.4 * big)
  }
  const count = P.length / F

  // ---- instance matrices, sorted into grid cells -------------------------------------------------------------------
  const gnx = Math.ceil((X1 - X0) / CELL), gnz = Math.ceil((Z1 - Z0) / CELL)
  const cellOf = new Int32Array(count), cellStart = new Uint32Array(gnx * gnz + 1)
  for (let k = 0; k < count; k++) {
    const c = Math.floor((P[k * F + 2] - Z0) / CELL) * gnx + Math.floor((P[k * F] - X0) / CELL)
    cellOf[k] = c; cellStart[c + 1]++
  }
  for (let c = 0; c < gnx * gnz; c++) cellStart[c + 1] += cellStart[c]
  const fill = cellStart.slice(0, gnx * gnz)
  const MAT = new Float32Array(count * 16), TINT = new Float32Array(count * 3), MODEL = new Uint8Array(count), CASTER = new Uint8Array(count)
  const PX = new Float32Array(count), PY = new Float32Array(count), PZ = new Float32Array(count), HS = new Float32Array(count)
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0)
  for (let k = 0; k < count; k++) {
    const o = k * F, t = fill[cellOf[k]]++
    mtx.compose(v3.set(P[o], P[o + 1], P[o + 2]), qt.setFromAxisAngle(yAxis, P[o + 3]), sc.set(P[o + 4], P[o + 5], P[o + 4]))
    mtx.toArray(MAT, t * 16)
    TINT[t * 3] = P[o + 7]; TINT[t * 3 + 1] = P[o + 8]; TINT[t * 3 + 2] = P[o + 9]
    MODEL[t] = P[o + 6]; PX[t] = P[o]; PY[t] = P[o + 1]; PZ[t] = P[o + 2]; CASTER[t] = P[o + 10]
    HS[t] = Math.min(1.6, Math.max(0.12, models[P[o + 6]].height * P[o + 5] / REF_H))
  }

  // ---- impostor sectors --------------------------------------------------------------------------------------------
  // Drawn from the line outwards (the camera is on it or beside it): the rows by the track first, every model's, then the
  // belts behind, and within a batch nearest the line first, so what stands behind is rejected by depth before it is
  // shaded. A forest is many layers deep and an impostor's pixel is dear, above all into a multisampled float target.
  const buckets = new Map(), LD = new Float32Array(count)
  for (let t = 0; t < count; t++) {
    const ld = LD[t] = lineDistance(PX[t], PZ[t]), belt = DBG.noBelts ? 0 : ld < BELTS[0] ? 0 : ld < BELTS[1] ? 1 : ld < BELTS[2] ? 2 : 3
    const key = MODEL[t] + ':' + belt + ':' + Math.floor(PX[t] / SECTOR) + ':' + Math.floor(PZ[t] / SECTOR)
    let b = buckets.get(key); if (!b) buckets.set(key, b = { model: MODEL[t], belt, ids: [] })
    b.ids.push(t)
  }
  if (!DBG.noBelts) for (const b of buckets.values()) b.ids.sort((p, q) => LD[p] - LD[q])
  const col = new THREE.Color(), sectors = []
  let impostors = 0
  for (const b of buckets.values()) {
    const n = b.ids.length, mats = new Float32Array(n * 16), cast = new Float32Array(n)
    for (let i = 0; i < n; i++) { mats.set(MAT.subarray(b.ids[i] * 16, b.ids[i] * 16 + 16), i * 16); cast[i] = CASTER[b.ids[i]] }
    const md = models[b.model]
    const mesh = createImpostor(md.atlas, { matrices: mats, castShadow: true, receiveShadow: !DBG.impNoShadow, adaptive: !DBG.impFast, fast: !!DBG.impFast })
    mesh.geometry.setAttribute('aCast', new THREE.InstancedBufferAttribute(cast, 1))
    for (let i = 0; i < n; i++) mesh.setColorAt(i, col.fromArray(TINT, b.ids[i] * 3))
    patchImpostor(mesh, shared, md.height, !!md.def.rock, md.def.rock ? 0 : md.tree.recipe.transmission ?? 1)
    if (md.wind) md.tree.bindImpostorWind(mesh)
    mesh.computeBoundingBox(); mesh.computeBoundingSphere()
    mesh.matrixAutoUpdate = false
    mesh.name = 'impostors-' + md.def.id
    mesh.renderOrder = ORDER + 2 + b.belt
    group.add(mesh); impostors++; sectors.push(mesh)
  }
  onProgress?.(1, 'forest')

  // ---- run time ----------------------------------------------------------------------------------------------------
  const eye = shared.uLodEye.value
  const camPos = new THREE.Vector3(), fwd = new THREE.Vector3(), lastPos = new THREE.Vector3(1e9, 0, 0), lastFwd = new THREE.Vector3()
  const r2 = RI * RI, RMAX = RI * 1.6
  const I0 = RI * (1 - WI), B0 = R0 * (1 - W0), W_CALM = RI * 0.4
  let lastTan = 0, overflow = 0
  // only the used part of an instance buffer goes to the GPU
  const send = (a, n) => { a.updateRanges.length = 0; a.updateRanges.push(range(a, n)); a.needsUpdate = true }
  const range = (a, n) => { const r = a.tgRange ?? (a.tgRange = { start: 0, count: 0 }); r.count = n * a.itemSize; return r }
  // one instance of plant t at level L, keeping the pixels whose pattern value is in [inner, outer)
  const add = (L, t, outer, inner, calm) => {
    const lv = models[MODEL[t]].near[L]
    if (lv.n >= CAP[L]) { overflow++; return }
    const a = lv.im.array, o = lv.n * 16, s = t * 16
    for (let q = 0; q < 16; q++) a[o + q] = MAT[s + q]
    const cc = lv.ic.array
    cc[lv.n * 3] = TINT[t * 3]; cc[lv.n * 3 + 1] = TINT[t * 3 + 1]; cc[lv.n * 3 + 2] = TINT[t * 3 + 2]
    lv.fa.array[lv.n * 3] = outer; lv.fa.array[lv.n * 3 + 1] = inner; lv.fa.array[lv.n * 3 + 2] = calm
    lv.n++
  }
  function refill(camera) {
    const cx = camPos.x, cy = camPos.y, cz = camPos.z
    lastPos.copy(camPos); lastFwd.copy(fwd); eye.set(cx, 0, cz)
    // only the sectors within shadow-casting range of the camera go into the shadow pass
    for (let k = 0; k < sectors.length; k++) {
      const bb = sectors[k].boundingBox, dx = Math.max(bb.min.x - cx, 0, cx - bb.max.x), dz = Math.max(bb.min.z - cz, 0, cz - bb.max.z)
      sectors[k].castShadow = dx * dx + dz * dz < (CAST_R + 30) * (CAST_R + 30)
    }
    // the view cone, a little wider than the frustum's diagonal
    const pe = camera.projectionMatrix.elements, tanH = Math.hypot(1 / pe[0], 1 / pe[5])
    lastTan = tanH
    const ang = Math.atan(tanH) + 0.1, cosA = Math.cos(ang)
    for (const md of models) for (const lv of md.near) lv.n = 0
    const i0 = Math.max(0, Math.floor((cx - RMAX - X0) / CELL)), i1 = Math.min(gnx - 1, Math.floor((cx + RMAX - X0) / CELL))
    const j0 = Math.max(0, Math.floor((cz - RMAX - Z0) / CELL)), j1 = Math.min(gnz - 1, Math.floor((cz + RMAX - Z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * gnx + i
      for (let t = cellStart[c], e = cellStart[c + 1]; t < e; t++) {
        const dx = PX[t] - cx, dz = PZ[t] - cz, hs = HS[t], d2 = (dx * dx + dz * dz) / (hs * hs)
        if (d2 >= r2) continue
        // outside the view cone? (the plant as a sphere about its middle)
        const rad = hs * REF_H * 0.62, dy = PY[t] + rad - cy
        const along = dx * fwd.x + dy * fwd.y + dz * fwd.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (along < dist * cosA - rad * 1.2 && dist > rad) continue
        // the share of the pixels the mesh has against the impostor, the full level against the coarse one
        const dn = Math.sqrt(d2)
        const ab = shared.uLodAB.value, mI = ab === 0 ? 1 - sstep(I0, RI, dn) : ab === 3 ? 0 : ab === 2 ? 1 : (Math.floor(PX[t]) & 1) === 0 ? 1 : 0
        if (mI <= 0) continue
        if (ab > 3) { add(0, t, 1, -1, 1); continue }
        const m0 = dn >= R0 ? 0 : 1 - sstep(B0, R0, dn)
        const lively = ab === 0 ? 1 - sstep(W_CALM, I0, dn) : 0
        if (m0 < 1) add(1, t, mI, m0, lively)
        if (m0 > 0) add(0, t, Math.min(mI, m0), -1, lively)
      }
    }
    for (const md of models) for (const lv of md.near) {
      for (const mesh of lv.meshes) { mesh.count = lv.n; mesh.visible = lv.n > 0 }
      if (lv.n) { send(lv.im, lv.n); send(lv.ic, lv.n); send(lv.fa, lv.n) }
    }
  }
  const WIND_DIR = 35 * Math.PI / 180
  for (const md of models) md.wind?.breeze.value.set(Math.cos(WIND_DIR), Math.sin(WIND_DIR))
  const stats = {
    plants: count, trees, models: models.length, impostorBatches: impostors, nearestToTrack: +minClear.toFixed(2),
    levelTriangles: models.map(md => md.def.id + ' ' + md.near.map(lv => lv.tris).join('/')).join(', '),
    near: () => models.reduce((a, md) => a + md.near.reduce((b, lv) => b + lv.n, 0), 0),
    overflow: () => overflow,
    nearTriangles: () => models.reduce((a, md) => a + md.near.reduce((b, lv) => b + lv.n * lv.tris, 0), 0),
  }
  return {
    group, stats, models,
    /** Every plant as placed (for checks): position of the foot, model index, horizontal scale; models[m].crownR, .height at scale 1. */
    /** For comparisons: 0 as it is, 1 every other plant inside the mesh radius a mesh and the rest impostors, 2 all meshes there, 3 all impostors, 4 all meshes of the full level. */
    lodForce(mode) { shared.uLodAB.value = mode; lastPos.set(1e9, 0, 0) },
    /** The dissolve bands of plant t: [far, near] ground distances (m) of impostor / coarse, coarse / full. */
    lodBands: (t) => [[RI * HS[t], I0 * HS[t]], [R0 * HS[t], B0 * HS[t]]],
    plants: { count, x: PX, y: PY, z: PZ, model: MODEL, scale: (t) => Math.hypot(MAT[t * 16], MAT[t * 16 + 2]), scaleY: (t) => MAT[t * 16 + 5] },
    /** For a view from anywhere (the reflection captures): every plant as an impostor; undone by the next update(). */
    allImpostors(on) {
      if (on) { eye.set(1e9, 0, 1e9); lastPos.set(1e9, 0, 0) }
      for (const md of models) for (const lv of md.near) for (const mesh of lv.meshes) mesh.visible = !on && lv.n > 0
    },
    setDaylight(k) { shared.uAmbS.value.copy(AMBIENT_SKY).multiplyScalar(k); shared.uAmbG.value.copy(AMBIENT_GROUND).multiplyScalar(k) },
    update(camera, time) {
      camera.getWorldPosition(camPos); camera.getWorldDirection(fwd)
      const pe = camera.projectionMatrix.elements
      if (camPos.distanceToSquared(lastPos) > 0.09 || fwd.dot(lastFwd) < 0.9997 || Math.hypot(1 / pe[0], 1 / pe[5]) !== lastTan) refill(camera)
      // a light, gusty breeze
      const gust = 0.34 + 0.12 * Math.sin(time * 0.31) + 0.07 * Math.sin(time * 0.83 + 1.3)
      for (let i = 0; i < models.length; i++) { const w = models[i].wind; if (w) { w.clock.value = time; w.force.value = gust } }
    },
    /** Compile the mesh-level programs now (behind the loading screen) instead of on first approach. */
    prewarm(camera, scene) {
      const saved = []
      for (const md of models) for (const lv of md.near) for (const mesh of lv.meshes) { saved.push([mesh, mesh.visible, mesh.count]); mesh.visible = true; mesh.count = 1 }
      try { renderer.compile(scene, camera) } finally { for (const [mesh, v, c] of saved) { mesh.visible = v; mesh.count = c } }
    },
  }
}
