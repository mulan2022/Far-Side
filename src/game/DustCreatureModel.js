import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

function cloneCreatureMaterial(material) {
  const cloned = material.clone();
  cloned.roughness = 0.94;
  cloned.metalness = 0.02;
  if ('emissive' in cloned) {
    cloned.emissive.setHex(0x101820);
    cloned.emissiveIntensity = 0.32;
  }
  return cloned;
}

export class DustCreatureModel extends THREE.Group {
  constructor(source, visionLayer, height) {
    super();
    this.name = 'DustCreatureModel';
    const sourceMesh = source.meshes?.[0] || source.scene?.getObjectByProperty('isMesh', true);
    if (!sourceMesh?.geometry?.attributes?.position) throw new Error('怪物 GLB 中没有可用网格');
    const geometry = sourceMesh.geometry.clone();
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const centerX = (bounds.min.x + bounds.max.x) * 0.5;
    const centerZ = (bounds.min.z + bounds.max.z) * 0.5;
    const sourceHeight = Math.max(0.001, bounds.max.y - bounds.min.y);
    const scale = height / sourceHeight;
    geometry.translate(-centerX, -bounds.min.y, -centerZ);
    geometry.scale(scale, scale, scale);

    const root = new THREE.Bone();
    root.name = 'DustRoot';
    const spine = new THREE.Bone();
    spine.name = 'DustSpine';
    spine.position.y = height * 0.38;
    const head = new THREE.Bone();
    head.name = 'DustHead';
    head.position.y = height * 0.32;
    root.add(spine);
    spine.add(head);

    const positions = geometry.attributes.position;
    const skinIndices = new Uint16Array(positions.count * 4);
    const skinWeights = new Float32Array(positions.count * 4);
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      const spineBlend = THREE.MathUtils.smoothstep(y, height * 0.28, height * 0.55);
      const headBlend = THREE.MathUtils.smoothstep(y, height * 0.58, height * 0.84);
      skinWeights[i * 4] = 1 - spineBlend;
      skinWeights[i * 4 + 1] = spineBlend * (1 - headBlend);
      skinWeights[i * 4 + 2] = spineBlend * headBlend;
      skinIndices[i * 4 + 1] = 1;
      skinIndices[i * 4 + 2] = 2;
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const sourceMaterials = Array.isArray(sourceMesh.material) ? sourceMesh.material : [sourceMesh.material];
    const materials = sourceMaterials.map(cloneCreatureMaterial);
    const material = Array.isArray(sourceMesh.material) ? materials : materials[0];
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = 'DustCreatureSkin';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const skeleton = new THREE.Skeleton([root, spine, head]);
    this.add(root, mesh);
    this.updateMatrixWorld(true);
    mesh.bind(skeleton);
    this.bones = { root, spine, head };
    this.mesh = mesh;
    this.traverse((object) => object.layers.set(visionLayer));
  }

  static async load(visionLayer, height = 2.15) {
    const gltf = await new GLTFLoader().loadAsync('/models/creatures/dust.glb');
    const scene = gltf.scene;
    const meshes = [];
    scene.traverse((object) => {
      if (object.isMesh) meshes.push(object);
    });
    return new DustCreatureModel({ scene, meshes }, visionLayer, height);
  }

  updateRig(time, state, gesture = 0) {
    const attack = THREE.MathUtils.smoothstep(gesture, 0, 1);
    const anticipation = state === 'windup' ? Math.sin(Math.min(1, gesture) * Math.PI) : 0;
    this.bones.root.position.y = Math.sin(time * 1.35) * 0.025;
    this.bones.root.rotation.z = Math.sin(time * 0.72) * 0.026;
    this.bones.spine.rotation.x = Math.sin(time * 1.08) * 0.025 + attack * 0.32 - anticipation * 0.12;
    this.bones.spine.rotation.z = Math.sin(time * 0.58) * 0.018;
    this.bones.head.rotation.x = -attack * 0.16 + Math.sin(time * 0.91) * 0.018;
    this.bones.head.rotation.y = Math.sin(time * 0.46) * 0.12;
  }
}
