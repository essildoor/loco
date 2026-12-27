// The planted trees: the apple trees of the Sonnhof orchard and of the village gardens, the lime at Lindenhof and the
// limes by the church and the inn. Made with the same tree generator as the forest (threejs-tree-gen), at a reduced
// mesh level, instanced per site (two draw calls per kind and site: bark and leaves).
import * as THREE from 'three'
import { createForestModel } from 'threejs-tree-gen'

const KINDS = {
  apple: { recipe: { species: 'Apple Tree', seed: 12, height: 5.5, autumn: 0.45, autumnColour: '#c9a227' }, level: 1 },
  lime: { recipe: { species: 'Small-leaved Lime', seed: 7, height: 17, autumn: 0.62, autumnColour: '#d6ae1c' }, level: 0 },
}
const models = {}
function model(kind) {
  if (models[kind] !== undefined) return models[kind]
  try {
    const K = KINDS[kind], tree = createForestModel(K.recipe, { detail: 0.12, resolution: 256, meshlets: false, levels: [0.2, 0.06] })
    tree.updateWind?.(0, 0.3)
    const lv = tree.reductions?.[K.level] ?? tree
    for (const part of tree.children) if (part.material) part.material.envMapIntensity = 0.8
    models[kind] = { parts: lv.children.filter(p => p.geometry?.index?.count), height: tree.bounds?.max?.y ?? K.recipe.height }
  } catch (e) { console.warn('scenery: no ' + kind + ' trees: ' + e.message); models[kind] = null }
  return models[kind]
}

/**
 * Instanced trees for one site. list: [[x, y, z, yaw, scale]...] in world coordinates. Returns meshes to add to the
 * site's detail group (which sits at (ox, 0, oz)).
 */
export function plantTrees(kind, list, ox, oz) {
  const m = model(kind); if (!m || !list.length) return []
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3()
  return m.parts.map((part) => {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length)
    list.forEach(([x, y, z, yaw, k], i) => { mesh.setMatrixAt(i, mat.compose(p.set(x - ox, y - 0.05, z - oz), q.setFromAxisAngle(up, yaw), s.set(k, k, k))) })
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true; mesh.receiveShadow = true
    mesh.name = `scenery-tree-${kind}-${part.name}`
    mesh.computeBoundingSphere()
    return mesh
  })
}
