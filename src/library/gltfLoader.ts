import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface LoadedModels {
  sofa02: THREE.Group | null;
  sofa03: THREE.Group | null;
  throwPillows: THREE.Group | null;
  pictureFrame: THREE.Group | null;
  mantelClock: THREE.Group | null;
  brassVase: THREE.Group | null;
  ceramicVase: THREE.Group | null;
  encyclopediaSet: THREE.Group | null;
  vintageOilLamp: THREE.Group | null;
  loadedIds: string[];
  dispose: () => void;
}

function normalizeAndGround(root: THREE.Group, targetWidth?: number, targetHeight?: number): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale = 1;
  if (targetHeight && size.y > 0.001) {
    scale = targetHeight / size.y;
  } else if (targetWidth && size.x > 0.001) {
    scale = targetWidth / size.x;
  }

  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  // Center X/Z and place bottom flush at y = 0
  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y;
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function prepMeshes(group: THREE.Object3D, anisotropy: number): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map) m.map.anisotropy = anisotropy;
          if (m.normalMap) m.normalMap.anisotropy = anisotropy;
          if (m.roughnessMap) m.roughnessMap.anisotropy = anisotropy;
          if (m.metalnessMap) m.metalnessMap.anisotropy = anisotropy;
        }
      }
    }
  });
}

async function loadOne(
  loader: GLTFLoader,
  id: string,
  anisotropy: number,
  opts: { targetWidth?: number; targetHeight?: number } = {},
): Promise<THREE.Group | null> {
  try {
    const gltf = await loader.loadAsync(`/assets/polyhaven/models/${id}/${id}_1k.gltf`);
    prepMeshes(gltf.scene, anisotropy);
    return normalizeAndGround(gltf.scene, opts.targetWidth, opts.targetHeight);
  } catch {
    return null;
  }
}

export async function loadPolyHavenModels(anisotropy: number): Promise<LoadedModels> {
  const loader = new GLTFLoader();
  const [
    sofa02,
    sofa03,
    throwPillows,
    pictureFrame,
    mantelClock,
    brassVase,
    ceramicVase,
    encyclopediaSet,
    vintageOilLamp,
  ] = await Promise.all([
    loadOne(loader, 'sofa_02', anisotropy, { targetWidth: 2.02 }),
    loadOne(loader, 'sofa_03', anisotropy, { targetWidth: 2.08 }),
    loadOne(loader, 'throw_pillows_01', anisotropy, { targetWidth: 0.72 }),
    loadOne(loader, 'fancy_picture_frame_02', anisotropy, { targetHeight: 1.24 }),
    loadOne(loader, 'mantel_clock_01', anisotropy, { targetWidth: 0.36 }),
    loadOne(loader, 'brass_vase_01', anisotropy, { targetHeight: 0.32 }),
    loadOne(loader, 'antique_ceramic_vase_01', anisotropy, { targetHeight: 0.25 }),
    loadOne(loader, 'book_encyclopedia_set_01', anisotropy, { targetHeight: 0.25 }),
    loadOne(loader, 'vintage_oil_lamp', anisotropy, { targetHeight: 0.29 }),
  ]);

  const entries: Array<[string, THREE.Group | null]> = [
    ['sofa_02', sofa02],
    ['sofa_03', sofa03],
    ['throw_pillows_01', throwPillows],
    ['fancy_picture_frame_02', pictureFrame],
    ['mantel_clock_01', mantelClock],
    ['brass_vase_01', brassVase],
    ['antique_ceramic_vase_01', ceramicVase],
    ['book_encyclopedia_set_01', encyclopediaSet],
    ['vintage_oil_lamp', vintageOilLamp],
  ];

  const loadedIds = entries.filter(([, g]) => g !== null).map(([id]) => id);

  return {
    sofa02,
    sofa03,
    throwPillows,
    pictureFrame,
    mantelClock,
    brassVase,
    ceramicVase,
    encyclopediaSet,
    vintageOilLamp,
    loadedIds,
    dispose: () => {
      // Geometry & material disposal handled by scene root traversal
    },
  };
}
