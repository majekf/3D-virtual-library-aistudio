import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOM_BOUNDS } from './sceneConfig';
import {
  BOOK_COVER_PALETTE,
  DEFAULT_BOOKCASE_DIMS,
  createRng,
  type BookcaseDimensions,
  type ReservedSlot,
} from './bookLayout';
import {
  BOOKCASE_CONFIGS,
  EXTRA_BOOKCASE_SPOTS,
  createInitialLibraryCatalog,
  type BookRecord,
  type BookcaseId,
  type ComputedBookSlot,
  type ExtraBookcaseId,
} from './bookModel';
import {
  SIDE_TABLE_LEATHER_BOOKS,
  buildSpineLabelAtlas,
  createTableBookMaterials,
  type SpineLabelAtlas,
} from './bookTextures';
import type { LibraryTexturePack } from './textures';
import type { LoadedModels } from './gltfLoader';
import {
  createCandleFlameMaterial,
  createCharcoalEmberMaterial,
  createEmberBedMaterial,
  createFireplaceFlameMaterial,
  createLightShaftMaterial,
  createSteamMaterial,
  createWindowBackdropMaterial,
  createWindowRainGlassMaterial,
} from './shaders';

export interface BookcaseHandle {
  id: BookcaseId;
  group: THREE.Group;
  booksContainer: THREE.Group;
  bayOffsetX: number;
  dims: BookcaseDimensions;
  rebuildBooks: (
    books: readonly BookRecord[],
    slots: ReadonlyMap<string, ComputedBookSlot>,
    excludeIds: ReadonlySet<string>,
  ) => void;
  getBookLocalPose: (slot: ComputedBookSlot) => {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
  };
  dispose: () => void;
}

export interface AnimatedRig {
  fireFlames: THREE.ShaderMaterial[];
  candleFlames: THREE.ShaderMaterial[];
  emberShader: THREE.ShaderMaterial;
  emberBedShader: THREE.ShaderMaterial;
  windowBackdrop: THREE.ShaderMaterial;
  windowRain: THREE.ShaderMaterial;
  steamMaterials: THREE.ShaderMaterial[];
  curtains: THREE.Mesh[];
  dustPoints: THREE.Points;
  dustBasePositions: Float32Array;
  dustPhases: Float32Array;
  emberPoints: THREE.Points;
  emberSeeds: Float32Array;
  fireLightAnchor: THREE.Vector3;
  lampLightAnchor: THREE.Vector3;
  /** Reflective metal/clearcoat meshes temporarily hidden when capturing room CubeCamera */
  reflectiveMeshes: THREE.Object3D[];
}

export interface LibraryMaterials {
  walnut: THREE.MeshPhysicalMaterial;
  walnutVertical: THREE.MeshPhysicalMaterial;
  walnutCarved: THREE.MeshPhysicalMaterial;
  walnutMantel: THREE.MeshStandardMaterial;
  walnutFloor: THREE.MeshPhysicalMaterial;
  plaster: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  hearthStone: THREE.MeshStandardMaterial;
  mortar: THREE.MeshStandardMaterial;
  fireBrick: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  goldLeaf: THREE.MeshStandardMaterial;
  wax: THREE.MeshStandardMaterial;
  ceramic: THREE.MeshStandardMaterial;
  teaLiquid: THREE.MeshPhysicalMaterial;
  rug: THREE.MeshStandardMaterial;
  sofaVelvet: THREE.MeshPhysicalMaterial;
  pillowBurgundy: THREE.MeshPhysicalMaterial;
  pillowRust: THREE.MeshPhysicalMaterial;
  pillowOchre: THREE.MeshPhysicalMaterial;
  knitThrow: THREE.MeshPhysicalMaterial;
  curtainVelvet: THREE.MeshPhysicalMaterial;
  lampShadeMat: THREE.MeshStandardMaterial;
  bookSpines: THREE.MeshStandardMaterial[];
  bookCovers: THREE.MeshStandardMaterial[];
  bookPaperEdge: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createMaterials(tex: LibraryTexturePack): LibraryMaterials {
  // Cooler chocolate-umber European walnut with honey waxed satin sheen (ZERO pinkish/red cast)
  const walnut = new THREE.MeshPhysicalMaterial({
    color: 0x4b3b2b,
    map: tex.walnut.map,
    normalMap: tex.walnut.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.walnut.roughnessMap,
    aoMap: tex.walnut.aoMap,
    aoMapIntensity: 0.48,
    roughness: 0.72,
    metalness: 0.03,
    clearcoat: 0.40,
    clearcoatRoughness: 0.28,
  });

  const walnutVertical = new THREE.MeshPhysicalMaterial({
    color: 0x4b3b2b,
    map: tex.walnutVertical.map,
    normalMap: tex.walnutVertical.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.walnutVertical.roughnessMap,
    roughness: 0.72,
    metalness: 0.03,
    clearcoat: 0.40,
    clearcoatRoughness: 0.28,
  });

  const walnutCarved = new THREE.MeshPhysicalMaterial({
    color: 0x584532,
    map: tex.walnutFine.map,
    normalMap: tex.walnutFine.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: tex.walnutFine.roughnessMap,
    roughness: 0.66,
    metalness: 0.04,
    clearcoat: 0.48,
    clearcoatRoughness: 0.26,
  });

  // Aged matte dark European walnut exclusively for mantel beam & corbels (ZERO copper/white plastic streak!)
  const walnutMantel = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.walnutMantel.map,
    bumpMap: tex.walnutMantel.bumpMap,
    bumpScale: 0.032,
    roughnessMap: tex.walnutMantel.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });

  const walnutFloor = new THREE.MeshPhysicalMaterial({
    color: 0x514132,
    map: tex.floor.map,
    normalMap: tex.floor.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.floor.roughnessMap,
    roughness: 0.80,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.36,
  });

  const plaster = new THREE.MeshStandardMaterial({
    color: 0xe6dccb,
    map: tex.plaster.map,
    bumpMap: tex.plaster.bumpMap,
    bumpScale: 0.022,
    roughnessMap: tex.plaster.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
  });

  // Real castle_wall_varriation scan — neutral weathered grey-brown fieldstone (world-UV scaled!)
  const stone = new THREE.MeshStandardMaterial({
    color: 0x998e82,
    map: tex.stone.map,
    normalMap: tex.stone.normalMap,
    normalScale: new THREE.Vector2(2.1, 2.1),
    roughnessMap: tex.stone.roughnessMap,
    roughness: 0.98,
    metalness: 0.0,
  });

  const hearthStone = new THREE.MeshStandardMaterial({
    color: 0x80766a,
    map: tex.hearthStone.map,
    normalMap: tex.hearthStone.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughnessMap: tex.hearthStone.roughnessMap,
    roughness: 0.93,
    metalness: 0.0,
  });

  const mortar = new THREE.MeshStandardMaterial({
    color: 0x1b1713,
    roughness: 0.99,
    metalness: 0.0,
  });

  const fireBrick = new THREE.MeshStandardMaterial({
    color: 0xb8a694,
    map: tex.fireBrick.map,
    bumpMap: tex.fireBrick.bumpMap,
    bumpScale: 0.038,
    roughness: 0.98,
    metalness: 0.0,
  });

  const wroughtIron = new THREE.MeshStandardMaterial({
    color: 0x1e1b1a,
    roughness: 0.56,
    metalness: 0.80,
    bumpMap: tex.brassBump,
    bumpScale: 0.006,
  });

  // True patinated brass reflecting the actual room CubeCamera PMREM
  const brass = new THREE.MeshStandardMaterial({
    color: 0xb08a49,
    roughness: 0.30,
    metalness: 0.90,
    bumpMap: tex.brassBump,
    bumpScale: 0.005,
  });

  const goldLeaf = new THREE.MeshStandardMaterial({
    color: 0xb8934e,
    roughness: 0.34,
    metalness: 0.86,
    bumpMap: tex.brassBump,
    bumpScale: 0.008,
  });

  const wax = new THREE.MeshStandardMaterial({
    color: 0xf0e4cc,
    roughness: 0.50,
    metalness: 0.0,
    emissive: 0x452a12,
    emissiveIntensity: 0.38,
  });

  const ceramic = new THREE.MeshStandardMaterial({
    color: 0xe8dec9,
    roughness: 0.22,
    metalness: 0.04,
  });

  const teaLiquid = new THREE.MeshPhysicalMaterial({
    color: 0x3b1a09,
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  // Antique Persian rug overlaid with real wool_boucle normal pile detail (matte wool, neutral tint!)
  const rug = new THREE.MeshStandardMaterial({
    color: 0xd2c8be,
    map: tex.rug.map,
    normalMap: tex.woolPile.normalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    bumpMap: tex.rug.bumpMap,
    bumpScale: 0.015,
    roughness: 0.98,
    metalness: 0.0,
  });

  // Velvet materials use normal+ARM ONLY (no bright raspberry diffuse) for authentic dark tones
  const sofaVelvet = new THREE.MeshPhysicalMaterial({
    color: 0x4d3426,
    normalMap: tex.velvet.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.velvet.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.82,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(0x9a6d4e),
  });

  const pillowBurgundy = new THREE.MeshPhysicalMaterial({
    color: 0x4a201f,
    normalMap: tex.velvet.normalMap,
    roughness: 0.92,
    sheen: 0.78,
    sheenRoughness: 0.56,
    sheenColor: new THREE.Color(0x8a423c),
  });

  const pillowRust = new THREE.MeshPhysicalMaterial({
    color: 0x623624,
    normalMap: tex.velvet.normalMap,
    roughness: 0.92,
    sheen: 0.76,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(0xa66442),
  });

  const pillowOchre = new THREE.MeshPhysicalMaterial({
    color: 0x7c5e34,
    normalMap: tex.velvet.normalMap,
    roughness: 0.90,
    sheen: 0.76,
    sheenRoughness: 0.60,
    sheenColor: new THREE.Color(0xbda068),
  });

  // Chunky braided cable-knit wool blanket in warm oatmeal-cream-taupe (vrkočový vzor)
  const knitThrow = new THREE.MeshPhysicalMaterial({
    color: 0xdccab2,
    map: tex.cableKnit.map,
    bumpMap: tex.cableKnit.bumpMap,
    bumpScale: 0.022,
    roughness: 0.96,
    metalness: 0.0,
    sheen: 0.62,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xe6d4bc),
  });

  // Deep muted burgundy wine heavy velvet curtains (zero bright orange)
  const curtainVelvet = new THREE.MeshPhysicalMaterial({
    color: 0x26090c,
    normalMap: tex.velvet.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.velvet.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
    sheen: 0.62,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(0x4f181d),
    side: THREE.DoubleSide,
  });

  // Warm 2700 K linen lampshade with real rough_linen texture
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.lampShade,
    normalMap: tex.linen.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    emissive: 0xffd7a1,
    emissiveMap: tex.lampShade,
    emissiveIntensity: 1.18,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Book spines & covers with real leather/linen normals + metallic/roughness foil masks
  // (No undefined bumpMap properties so console stays 100% warning-free!)
  const bookSpines = tex.bookBindings.map((bind, idx) => {
    const pal = BOOK_COVER_PALETTE[idx % BOOK_COVER_PALETTE.length];
    const normalSrc = pal.isCloth ? tex.linen.normalMap : (idx % 2 === 0 ? tex.leather.normalMap : tex.leatherAlt.normalMap);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bind.spineMap,
      metalnessMap: bind.spineMetalnessMap,
      roughnessMap: bind.spineRoughnessMap,
      metalness: 1.0,
      roughness: 0.92,
      envMapIntensity: 1.15,
    });
    if (normalSrc) {
      mat.normalMap = normalSrc;
      mat.normalScale = new THREE.Vector2(0.58, 0.58);
    } else {
      mat.bumpMap = tex.bookLeatherBump;
      mat.bumpScale = 0.006;
    }
    return mat;
  });

  const bookCovers = tex.bookBindings.map((bind, idx) => {
    const pal = BOOK_COVER_PALETTE[idx % BOOK_COVER_PALETTE.length];
    const normalSrc = pal.isCloth ? tex.linen.normalMap : tex.leather.normalMap;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bind.coverMap,
      metalnessMap: bind.coverMetalnessMap,
      roughnessMap: bind.coverRoughnessMap,
      metalness: 1.0,
      roughness: 0.94,
    });
    if (normalSrc) {
      mat.normalMap = normalSrc;
      mat.normalScale = new THREE.Vector2(0.5, 0.5);
    }
    return mat;
  });

  const bookPaperEdge = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.paperEdge,
    roughness: 0.94,
    metalness: 0.0,
  });

  const all: THREE.Material[] = [
    walnut, walnutVertical, walnutCarved, walnutMantel, walnutFloor, plaster, stone, hearthStone, mortar,
    fireBrick, wroughtIron, brass, goldLeaf, wax, ceramic, teaLiquid, rug,
    sofaVelvet, pillowBurgundy, pillowRust, pillowOchre, knitThrow, curtainVelvet,
    lampShadeMat, bookPaperEdge, ...bookSpines, ...bookCovers,
  ];

  return {
    walnut, walnutVertical, walnutCarved, walnutMantel, walnutFloor, plaster, stone, hearthStone, mortar,
    fireBrick, wroughtIron, brass, goldLeaf, wax, ceramic, teaLiquid, rug,
    sofaVelvet, pillowBurgundy, pillowRust, pillowOchre, knitThrow, curtainVelvet,
    lampShadeMat, bookSpines, bookCovers, bookPaperEdge,
    dispose: () => all.forEach((m) => m.dispose()),
  };
}

function addContactShadow(
  parent: THREE.Object3D,
  tex: LibraryTexturePack,
  x: number,
  z: number,
  w: number,
  d: number,
  y = 0.014,
  opacity = 0.62,
) {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 1;
  parent.add(mesh);
}

/**
 * Projects triplanar world-space UVs onto box-like masonry geometry so every stone
 * course (upper chimney, lower piers, side cheeks, hearth edge) matches identical
 * real-world 15-40 cm stone proportions with zero stretching.
 */
function applyWorldBoxUVs(geo: THREE.BufferGeometry, tileSizeMeters = 1.65): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ax >= ay && ax >= az) {
      uv[i * 2] = z / tileSizeMeters;
      uv[i * 2 + 1] = y / tileSizeMeters;
    } else if (ay >= ax && ay >= az) {
      uv[i * 2] = x / tileSizeMeters;
      uv[i * 2 + 1] = z / tileSizeMeters;
    } else {
      uv[i * 2] = x / tileSizeMeters;
      uv[i * 2 + 1] = y / tileSizeMeters;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * Enclosed historic reading room shell with wide worn floorboards, antique Persian rug
 * with wool fringes, warm taupe-umber Venetian plaster, wainscot, and coffered beams.
 */
function buildRoomShell(mats: LibraryMaterials, tex: LibraryTexturePack): THREE.Group {
  const g = new THREE.Group();
  const { width, depth, height, halfWidth, halfDepth, wainscotHeight } = ROOM_BOUNDS;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mats.walnutFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);

  // Antique muted burgundy Persian wool rug
  const rugW = 4.65;
  const rugD = 3.25;
  const rugMesh = new THREE.Mesh(new RoundedBoxGeometry(rugW, 0.016, rugD, 2, 0.005), mats.rug);
  rugMesh.position.set(0.06, 0.010, -0.35);
  rugMesh.receiveShadow = true;
  g.add(rugMesh);

  // Subtle twisted cream-linen fringe tassels along both rug ends
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xb09b7c, roughness: 0.96 });
  for (const dir of [-1, 1]) {
    const baseBand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.005, rugD - 0.08), fringeMat);
    baseBand.position.set(0.06 + dir * (rugW / 2 + 0.025), 0.005, -0.35);
    g.add(baseBand);
    const tasselCount = 34;
    const tasselGeo = new THREE.BoxGeometry(0.072, 0.004, 0.018);
    const inst = new THREE.InstancedMesh(tasselGeo, fringeMat, tasselCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tasselCount; i++) {
      const z = -0.35 - (rugD / 2 - 0.08) + (i / (tasselCount - 1)) * (rugD - 0.16);
      dummy.position.set(0.06 + dir * (rugW / 2 + 0.042), 0.004, z);
      dummy.rotation.y = (Math.sin(i * 4.3) * 0.12);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    g.add(inst);
  }

  // Walls
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mats.plaster);
  backWall.position.set(0, height / 2, -halfDepth);
  backWall.receiveShadow = true;
  g.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), mats.plaster);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-halfWidth, height / 2, 0);
  leftWall.receiveShadow = true;
  g.add(leftWall);

  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mats.plaster);
  frontWall.rotation.y = Math.PI;
  frontWall.position.set(0, height / 2, halfDepth);
  g.add(frontWall);

  // Right wall around tall recessed mullioned window
  const winCenterZ = -1.28;
  const winW = 1.54;
  const winBottom = 0.76;
  const winTop = 3.26;
  const wallX = halfWidth;

  const rightSegments: Array<[number, number, number, number]> = [
    [(-halfDepth + (winCenterZ - winW / 2)) / 2, (winCenterZ - winW / 2) - (-halfDepth), height / 2, height],
    [(halfDepth + (winCenterZ + winW / 2)) / 2, halfDepth - (winCenterZ + winW / 2), height / 2, height],
    [winCenterZ, winW, winBottom / 2, winBottom],
    [winCenterZ, winW, (winTop + height) / 2, height - winTop],
  ];
  for (const [cz, wz, cy, hy] of rightSegments) {
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(wz, hy), mats.plaster);
    seg.rotation.y = -Math.PI / 2;
    seg.position.set(wallX, cy, cz);
    seg.receiveShadow = true;
    g.add(seg);
  }

  // Dark warm plaster ceiling + coffered walnut beams (never pitch-black void)
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ color: 0x261e18, roughness: 0.96 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, height, 0);
  ceiling.receiveShadow = true;
  g.add(ceiling);

  const beamGeo = new RoundedBoxGeometry(width, 0.17, 0.21, 2, 0.015);
  for (const bz of [-2.4, -0.8, 0.8, 2.4]) {
    const beam = new THREE.Mesh(beamGeo, mats.walnut);
    beam.position.set(0, height - 0.085, bz);
    beam.receiveShadow = true;
    g.add(beam);
  }
  const crossGeo = new RoundedBoxGeometry(0.17, 0.13, depth, 2, 0.015);
  for (const bx of [-2.1, 0, 2.1]) {
    const cross = new THREE.Mesh(crossGeo, mats.walnut);
    cross.position.set(bx, height - 0.065, 0);
    g.add(cross);
  }

  // Deeper molded wainscot paneling with raised shadowbox frames & ogee rails
  const buildWainscotRun = (len: number, x: number, z: number, rotY: number, panelCount: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, 0, z);
    wg.rotation.y = rotY;

    const back = new THREE.Mesh(new THREE.BoxGeometry(len, wainscotHeight, 0.036), mats.walnut);
    back.position.set(0, wainscotHeight / 2, 0.022);
    back.receiveShadow = true;
    wg.add(back);

    const base = new THREE.Mesh(new RoundedBoxGeometry(len, 0.145, 0.072, 2, 0.010), mats.walnutCarved);
    base.position.set(0, 0.072, 0.040);
    wg.add(base);

    const rail = new THREE.Mesh(new RoundedBoxGeometry(len, 0.068, 0.092, 3, 0.014), mats.walnutCarved);
    rail.position.set(0, wainscotHeight + 0.018, 0.050);
    const railStep = new THREE.Mesh(new RoundedBoxGeometry(len, 0.028, 0.066, 2, 0.008), mats.walnut);
    railStep.position.set(0, wainscotHeight - 0.024, 0.040);
    wg.add(rail, railStep);

    const slotW = len / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const px = -len / 2 + slotW * (i + 0.5);
      const pw = slotW * 0.68;
      const ph = wainscotHeight - 0.36;
      const py = 0.145 + (wainscotHeight - 0.21) / 2;

      // Deep recessed shadow backing + beveled raised center field
      const field = new THREE.Mesh(new RoundedBoxGeometry(pw - 0.065, ph - 0.065, 0.022, 2, 0.012), mats.walnutCarved);
      field.position.set(px, py, 0.046);
      field.receiveShadow = true;
      wg.add(field);

      // Thick stepped outer stiles and rails (butt cleanly at corners with zero z-fighting!)
      const barThick = 0.036;
      const topB = new THREE.Mesh(new RoundedBoxGeometry(pw + 0.068, barThick, 0.042, 2, 0.009), mats.walnut);
      topB.position.set(px, py + ph / 2 + barThick / 2, 0.060);
      topB.castShadow = true;
      const botB = topB.clone();
      botB.position.y = py - ph / 2 - barThick / 2;
      const leftB = new THREE.Mesh(new RoundedBoxGeometry(barThick, ph, 0.042, 2, 0.009), mats.walnutVertical);
      leftB.position.set(px - pw / 2 - barThick / 2, py, 0.060);
      leftB.castShadow = true;
      const rightB = leftB.clone();
      rightB.position.x = px + pw / 2 + barThick / 2;
      wg.add(topB, botB, leftB, rightB);
    }
    return wg;
  };

  g.add(buildWainscotRun(width, 0, -halfDepth, 0, 8));
  g.add(buildWainscotRun(depth, -halfWidth, 0, Math.PI / 2, 7));

  // Right wall wainscot split strictly outside window + curtain width (zero overlap with winLowRail!)
  const winLowLen = 3.40; // spans z = -2.85 to +0.55 strictly between the two wainscot runs
  const winLowRail = new THREE.Mesh(new RoundedBoxGeometry(winLowLen, 0.14, 0.06, 2, 0.008), mats.walnutCarved);
  winLowRail.position.set(halfWidth - 0.036, 0.07, -1.15);
  winLowRail.rotation.y = -Math.PI / 2;
  g.add(winLowRail);
  g.add(buildWainscotRun(0.85, halfWidth, -halfDepth + 0.425, -Math.PI / 2, 1));
  g.add(buildWainscotRun(3.15, halfWidth, halfDepth - 1.575, -Math.PI / 2, 4));
  g.add(buildWainscotRun(width, 0, halfDepth, Math.PI, 8));

  // Crown molding
  const crownRuns: Array<[number, number, number, number]> = [
    [width, 0, -halfDepth + 0.04, 0],
    [width, 0, halfDepth - 0.04, Math.PI],
    [depth, -halfWidth + 0.04, 0, Math.PI / 2],
    [depth, halfWidth - 0.04, 0, -Math.PI / 2],
  ];
  for (const [len, x, z, ry] of crownRuns) {
    const cg = new THREE.Group();
    cg.position.set(x, height - 0.12, z);
    cg.rotation.y = ry;
    const upper = new THREE.Mesh(new RoundedBoxGeometry(len, 0.095, 0.13, 2, 0.012), mats.walnut);
    upper.position.set(0, 0.06, 0.035);
    const lower = new THREE.Mesh(new RoundedBoxGeometry(len, 0.06, 0.08, 2, 0.01), mats.walnutCarved);
    lower.position.set(0, -0.02, 0.02);
    cg.add(upper, lower);
    g.add(cg);
  }

  addContactShadow(g, tex, 0, -halfDepth + 0.35, width, 0.9, 0.008, 0.38);
  return g;
}

/**
 * Irregular hand-laid fieldstone fireplace using rounded varied stone blocks over deep
 * mortar, realistic soot gradient above firebox, carved lintel/corbels, Poly Haven mantel
 * clock + brass vase + candlesticks, charred logs, glowing embers, and wispy soft flames.
 */
function buildStoneFireplace(
  mats: LibraryMaterials,
  tex: LibraryTexturePack,
  models: LoadedModels,
): {
  group: THREE.Group;
  fireFlames: THREE.ShaderMaterial[];
  candleFlames: THREE.ShaderMaterial[];
  emberShader: THREE.ShaderMaterial;
  emberBedShader: THREE.ShaderMaterial;
  fireAnchor: THREE.Vector3;
  reflectiveMeshes: THREE.Object3D[];
} {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const wallX = -ROOM_BOUNDS.halfWidth;
  const centerZ = -1.30;
  g.position.set(wallX, 0, centerZ);

  const rng = createRng(404);
  const breastW = 2.12;
  const breastD = 0.68;
  const fireboxW = 1.06;
  const fireboxH = 1.06;
  const mantelY = 1.48;

  // Raised flagstone hearth slab with world-UV stone edge (NO black rim strip!)
  const hearthD = 0.72;
  const hearthW = 2.52;
  const hearthEdgeGeo = applyWorldBoxUVs(new RoundedBoxGeometry(breastD + hearthD, 0.11, hearthW, 2, 0.016), 1.65);
  const hearthBase = new THREE.Mesh(hearthEdgeGeo, mats.stone);
  hearthBase.position.set((breastD + hearthD) / 2, 0.055, 0);
  hearthBase.receiveShadow = true;
  g.add(hearthBase);

  const tileRows = 4;
  const tileCols = 5;
  for (let r = 0; r < tileRows; r++) {
    for (let c = 0; c < tileCols; c++) {
      const tw = (breastD + hearthD - 0.05) / tileRows;
      const td = (hearthW - 0.06) / tileCols;
      const tileGeo = applyWorldBoxUVs(new RoundedBoxGeometry(tw - 0.016, 0.036 + rng() * 0.008, td - 0.016, 2, 0.010), 1.45);
      const tile = new THREE.Mesh(tileGeo, mats.hearthStone);
      tile.position.set(
        0.045 + tw * (r + 0.5) + (rng() - 0.5) * 0.006,
        0.11 + rng() * 0.004,
        -hearthW / 2 + 0.03 + td * (c + 0.5),
      );
      tile.receiveShadow = true;
      g.add(tile);
    }
  }

  // Deep recessed chimney structural core + soot-darkened firebrick firebox
  const coreLowerLeft = new THREE.Mesh(
    new THREE.BoxGeometry(breastD, mantelY, (breastW - fireboxW) / 2),
    mats.mortar,
  );
  coreLowerLeft.position.set(breastD / 2, mantelY / 2, -(fireboxW + (breastW - fireboxW) / 2) / 2);
  g.add(coreLowerLeft);
  const coreLowerRight = coreLowerLeft.clone();
  coreLowerRight.position.z = (fireboxW + (breastW - fireboxW) / 2) / 2;
  g.add(coreLowerRight);

  // Refractory firebrick firebox extending smoothly past reveal top (zero horizontal shadow seam!)
  const fireboxWallH = fireboxH + 0.34;
  const coreBackGeo = new THREE.BoxGeometry(0.16, fireboxWallH, fireboxW + 0.08);
  const coreBack = new THREE.Mesh(coreBackGeo, mats.fireBrick);
  coreBack.position.set(0.08, 0.12 + fireboxWallH / 2, 0);
  coreBack.receiveShadow = true;
  g.add(coreBack);

  const sideBrickGeo = new THREE.BoxGeometry(breastD - 0.10, fireboxWallH, 0.06);
  const sideBrickL = new THREE.Mesh(sideBrickGeo, mats.fireBrick);
  sideBrickL.position.set(0.36, 0.12 + fireboxWallH / 2, -fireboxW / 2 + 0.02);
  sideBrickL.receiveShadow = true;
  const sideBrickR = sideBrickL.clone();
  sideBrickR.position.z = fireboxW / 2 - 0.02;
  g.add(sideBrickL, sideBrickR);

  // Dark soot-dusted hearth floor bed under grate
  const ashMat = new THREE.MeshStandardMaterial({ color: 0x1a1613, roughness: 1.0, metalness: 0.0 });
  const ashBed = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.032, 0.88, 2, 0.014), ashMat);
  ashBed.position.set(0.34, 0.132, 0);
  ashBed.receiveShadow = true;
  g.add(ashBed);

  const upperH = ROOM_BOUNDS.height - mantelY;
  const upperCore = new THREE.Mesh(new THREE.BoxGeometry(breastD - 0.04, upperH, breastW - 0.04), mats.mortar);
  upperCore.position.set((breastD - 0.04) / 2, mantelY + upperH / 2, 0);
  g.add(upperCore);

  // Uniform world-space 15-40cm masonry stone scale on piers, upper breast & side cheeks!
  const pierW = (breastW - fireboxW) / 2 - 0.01;
  const pierH = mantelY - 0.24;
  const lowerPierGeo = applyWorldBoxUVs(new RoundedBoxGeometry(0.095, pierH, pierW, 3, 0.020), 1.65);
  const frontStoneLowerL = new THREE.Mesh(lowerPierGeo, mats.stone);
  frontStoneLowerL.position.set(breastD - 0.008, 0.12 + pierH / 2, -(fireboxW / 2 + (breastW - fireboxW) / 4));
  frontStoneLowerL.receiveShadow = true;
  frontStoneLowerL.castShadow = true;
  const frontStoneLowerR = frontStoneLowerL.clone();
  frontStoneLowerR.position.z = -frontStoneLowerL.position.z;
  g.add(frontStoneLowerL, frontStoneLowerR);

  const upperBreastGeo = applyWorldBoxUVs(new RoundedBoxGeometry(0.095, upperH - 0.04, breastW - 0.01, 3, 0.022), 1.65);
  const upperBreastPanel = new THREE.Mesh(upperBreastGeo, mats.stone);
  upperBreastPanel.position.set(breastD - 0.012, mantelY + upperH / 2 + 0.01, 0);
  upperBreastPanel.receiveShadow = true;
  upperBreastPanel.castShadow = true;
  g.add(upperBreastPanel);

  // Side chimney breast cheeks dressed in the SAME world-UV masonry stone (zero flat black slabs!)
  const sideGeo = applyWorldBoxUVs(new RoundedBoxGeometry(breastD + 0.01, ROOM_BOUNDS.height - 0.12, 0.09, 2, 0.020), 1.65);
  for (const sDir of [-1, 1]) {
    const sideFace = new THREE.Mesh(sideGeo, mats.stone);
    sideFace.position.set(breastD / 2, 0.12 + (ROOM_BOUNDS.height - 0.12) / 2, sDir * (breastW / 2 - 0.015));
    sideFace.receiveShadow = true;
    sideFace.castShadow = true;
    g.add(sideFace);
  }

  // Organic corner quoin stones breaking up straight vertical silhouettes at outer & reveal corners
  const makePerturbedQuoin = (w: number, h: number, d: number, seedOff: number) => {
    const qg = new RoundedBoxGeometry(w, h, d, 3, 0.026);
    const p = qg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const jitter = Math.sin(vx * 18 + seedOff) * Math.cos(vy * 21 + vz * 16) * 0.009;
      p.setXYZ(i, vx + jitter, vy + jitter * 0.5, vz + jitter * 0.7);
    }
    return applyWorldBoxUVs(qg, 1.65);
  };
  const quoinRows = [0.22, 0.42, 0.64, 0.88, 1.12];
  quoinRows.forEach((qy, idx) => {
    const qh = 0.165 + (idx % 2) * 0.032;
    const qd = 0.19 + (idx % 2) * 0.05;
    for (const sDir of [-1, 1]) {
      const q = new THREE.Mesh(makePerturbedQuoin(0.11, qh, qd, idx * 3.1 + sDir), mats.stone);
      q.position.set(breastD - 0.005, qy, sDir * (fireboxW / 2 + qd / 2 - 0.012));
      q.castShadow = true;
      q.receiveShadow = true;
      g.add(q);
    }
  });

  // Natural rising soot staining across firebox top reveal and chimney breast above opening
  const sootMat = new THREE.MeshBasicMaterial({
    map: tex.sootOverlay,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const sootPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.78), sootMat);
  sootPlane.rotation.y = Math.PI / 2;
  sootPlane.position.set(breastD + 0.038, mantelY - 0.02, 0);
  g.add(sootPlane);

  // Massive hand-hewn matte aged dark walnut mantel beam + corbels with horizontal Z-aligned wood grain
  const agedBeamGeo = new RoundedBoxGeometry(0.30, 0.20, breastW + 0.30, 4, 0.028);
  const bPos = agedBeamGeo.attributes.position;
  const bUv = agedBeamGeo.attributes.uv;
  for (let i = 0; i < bPos.count; i++) {
    const bx = bPos.getX(i), by = bPos.getY(i), bz = bPos.getZ(i);
    const wear = Math.sin(bz * 5.2) * Math.cos(by * 14.0) * 0.004;
    bPos.setXYZ(i, bx + wear, by + Math.sin(bz * 3.1) * 0.003, bz);
    bUv.setXY(i, (bz + (breastW + 0.30) * 0.5) * 0.42, (by + bx * 0.55 + 0.24) * 1.45);
  }
  agedBeamGeo.computeVertexNormals();
  const mantelBeam = new THREE.Mesh(agedBeamGeo, mats.walnutMantel);
  mantelBeam.position.set(breastD + 0.075, mantelY - 0.01, 0);
  mantelBeam.castShadow = true;
  mantelBeam.receiveShadow = true;
  g.add(mantelBeam);

  // Matte dark-walnut under-apron moulding + wrought iron peg studs
  const apronGeo = new RoundedBoxGeometry(0.18, 0.085, breastW + 0.14, 3, 0.018);
  const aPos = apronGeo.attributes.position;
  const aUv = apronGeo.attributes.uv;
  for (let i = 0; i < aPos.count; i++) {
    aUv.setXY(i, (aPos.getZ(i) + 1.2) * 0.42, (aPos.getY(i) + 0.1) * 2.2);
  }
  const beamApron = new THREE.Mesh(apronGeo, mats.walnutMantel);
  beamApron.position.set(breastD + 0.025, mantelY - 0.14, 0);
  g.add(beamApron);

  for (const pz of [-0.78, 0, 0.78]) {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 8), mats.wroughtIron);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(breastD + 0.228, mantelY - 0.01, pz);
    g.add(peg);
  }

  // Smooth rounded hand-carved matte walnut corbel brackets supporting the beam
  const corbelShape = new THREE.Shape();
  corbelShape.moveTo(0, 0);
  corbelShape.lineTo(0.24, 0);
  corbelShape.bezierCurveTo(0.26, -0.10, 0.15, -0.19, 0.12, -0.34);
  corbelShape.quadraticCurveTo(0.06, -0.38, 0, -0.38);
  corbelShape.closePath();
  const corbelGeo = new THREE.ExtrudeGeometry(corbelShape, {
    depth: 0.13,
    curveSegments: 20,
    bevelEnabled: true,
    bevelSize: 0.016,
    bevelThickness: 0.016,
    bevelSegments: 3,
  });
  const cPos = corbelGeo.attributes.position;
  const cUv = corbelGeo.attributes.uv;
  for (let i = 0; i < cPos.count; i++) {
    cUv.setXY(i, cPos.getY(i) * 1.4, (cPos.getX(i) + cPos.getZ(i)) * 1.8);
  }
  for (const cz of [-0.74, 0.74]) {
    const corbel = new THREE.Mesh(corbelGeo, mats.walnutMantel);
    corbel.position.set(breastD - 0.02, mantelY - 0.08, cz - 0.065);
    corbel.castShadow = true;
    corbel.receiveShadow = true;
    g.add(corbel);
  }

  // Wrought-iron fire grate & brass-topped andirons
  for (const az of [-0.28, 0.28]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.36, 12), mats.wroughtIron);
    post.position.set(0.46, 0.30, az);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), mats.brass);
    finial.position.set(0.46, 0.49, az);
    reflectiveMeshes.push(finial);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.025), mats.wroughtIron);
    bar.position.set(0.32, 0.17, az);
    g.add(post, finial, bar);
  }
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.68), mats.wroughtIron);
    slat.position.set(0.24 + (i + 2) * 0.055, 0.20, 0);
    g.add(slat);
  }

  // Glowing ash-and-ember bed beneath irregular black charcoal chunks with orange fissures
  const emberBedShader = createEmberBedMaterial();
  const emberBedMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.76), emberBedShader);
  emberBedMesh.rotation.x = -Math.PI / 2;
  emberBedMesh.position.set(0.35, 0.152, 0);
  g.add(emberBedMesh);

  const emberShader = createCharcoalEmberMaterial();
  const coalGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 42; i++) {
    const rBase = 0.028 + rng() * 0.026;
    const coalGeo = new THREE.IcosahedronGeometry(rBase, 1);
    const cp = coalGeo.attributes.position;
    for (let k = 0; k < cp.count; k++) {
      const vx = cp.getX(k), vy = cp.getY(k), vz = cp.getZ(k);
      const jag = 0.72 + 0.44 * Math.abs(Math.sin(vx * 36 + i * 2.1) * Math.cos(vz * 32 - i * 1.3));
      cp.setXYZ(k, vx * jag * (0.9 + rng() * 0.25), vy * 0.56 * jag, vz * jag * (0.9 + rng() * 0.25));
    }
    coalGeo.computeVertexNormals();
    const coalM = new THREE.Matrix4().compose(
      new THREE.Vector3(0.22 + rng() * 0.26, 0.158 + rng() * 0.036, (rng() - 0.5) * 0.52),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3)),
      new THREE.Vector3(1, 1, 1),
    );
    coalGeo.applyMatrix4(coalM);
    coalGeos.push(coalGeo.index ? coalGeo.toNonIndexed() : coalGeo);
  }
  const mergedCoals = mergeGeometries(coalGeos, false);
  if (mergedCoals) {
    const coalsMesh = new THREE.Mesh(mergedCoals, emberShader);
    g.add(coalsMesh);
  }
  coalGeos.forEach((cg) => cg.dispose());

  // Deeply charred oak bark firewood logs with blackened glowing end caps
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x38281c,
    map: tex.bark.map,
    bumpMap: tex.bark.bumpMap,
    bumpScale: 0.032,
    roughness: 0.98,
    metalness: 0.0,
  });
  const charredEndMat = new THREE.MeshStandardMaterial({
    color: 0x18100c,
    map: tex.charcoalEmber.map,
    emissive: 0xff7014,
    emissiveMap: tex.charcoalEmber.emissiveMap,
    emissiveIntensity: 2.2,
    roughness: 1.0,
  });
  const logSpecs: Array<[number, number, number, number, number, number]> = [
    [0.32, 0.25, -0.02, 0.58, 0.072, 0.12],
    [0.38, 0.24, 0.13, 0.52, 0.066, -0.22],
    [0.34, 0.33, -0.09, 0.48, 0.062, 0.42],
    [0.31, 0.34, 0.06, 0.46, 0.056, -0.46],
  ];
  for (const [lx, ly, lz, len, rad, rotX] of logSpecs) {
    const lGeo = new THREE.CylinderGeometry(rad * 0.88, rad, len, 14, 4);
    const lp = lGeo.attributes.position;
    for (let k = 0; k < lp.count; k++) {
      const vx = lp.getX(k), vy = lp.getY(k), vz = lp.getZ(k);
      const rScale = 1 + Math.sin(Math.atan2(vz, vx) * 5 + vy * 12) * 0.08;
      lp.setXYZ(k, vx * rScale, vy, vz * rScale);
    }
    lGeo.computeVertexNormals();
    const log = new THREE.Mesh(lGeo, [barkMat, charredEndMat, charredEndMat]);
    log.rotation.x = Math.PI / 2 + rotX;
    log.rotation.z = (rng() - 0.5) * 0.28;
    log.position.set(lx, ly, lz);
    g.add(log);
  }

  // Larger focal hearth flames (~1/3 bigger) with richer darker orange base
  const fireFlames: THREE.ShaderMaterial[] = [];
  const flameConfigs: Array<[number, number, number, number, number, number]> = [
    [0.34, 0.58, 0.0, 0.60, 0.76, 0],
    [0.32, 0.64, -0.16, 0.44, 0.82, 0.85],
    [0.36, 0.60, 0.16, 0.42, 0.72, 2.2],
    [0.31, 0.52, 0.04, 0.36, 0.62, 3.6],
    [0.36, 0.56, -0.06, 0.40, 0.68, Math.PI * 0.5],
    [0.34, 0.62, 0.06, 0.36, 0.74, Math.PI * 0.32],
    [0.33, 0.52, -0.20, 0.30, 0.56, -0.55],
    [0.35, 0.54, 0.21, 0.30, 0.58, 0.62],
  ];
  flameConfigs.forEach(([fx, fy, fz, fw, fh, ry], idx) => {
    const mat = createFireplaceFlameMaterial(idx * 3.71);
    fireFlames.push(mat);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), mat);
    plane.position.set(fx, fy, fz);
    plane.rotation.y = Math.PI / 2 + ry;
    plane.renderOrder = 3;
    g.add(plane);
  });

  // Soft hearth ambient glow halo
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex.softGlow,
      color: 0xffa65e,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.set(0.39, 0.45, 0);
  glow.scale.set(1.02, 0.88, 1);
  g.add(glow);

  const mantelTopY = mantelY + 0.102;

  // Mantelpiece Poly Haven mantel_clock_01 centered!
  if (models.mantelClock) {
    const clock = models.mantelClock.clone();
    clock.position.set(0.62, mantelTopY, 0.02);
    clock.rotation.y = Math.PI / 2;
    g.add(clock);
  }

  // Mantelpiece Poly Haven brass_vase_01 on left side
  if (models.brassVase) {
    const vase = models.brassVase.clone();
    vase.position.set(0.58, mantelTopY, -0.72);
    g.add(vase);
    reflectiveMeshes.push(vase);
  }

  // Mantelpiece candlesticks + melted wax tapers on right side
  const candleFlames: THREE.ShaderMaterial[] = [];
  const addCandle = (cx: number, cy: number, cz: number, height: number, holderH: number, seed: number) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    if (holderH > 0) {
      const profile = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.064, 0),
        new THREE.Vector2(0.058, 0.018),
        new THREE.Vector2(0.020, 0.045),
        new THREE.Vector2(0.013, holderH * 0.52),
        new THREE.Vector2(0.026, holderH * 0.62),
        new THREE.Vector2(0.013, holderH * 0.78),
        new THREE.Vector2(0.042, holderH),
      ];
      const holder = new THREE.Mesh(new THREE.LatheGeometry(profile, 22), mats.brass);
      cg.add(holder);
      reflectiveMeshes.push(holder);
    }
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, height, 14), mats.wax);
    candle.position.y = holderH + height / 2;
    cg.add(candle);

    const flameMat = createCandleFlameMaterial(seed);
    candleFlames.push(flameMat);
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.040, 0.084), flameMat);
    f1.position.y = holderH + height + 0.036;
    const f2 = f1.clone();
    f2.rotation.y = Math.PI / 2;
    cg.add(f1, f2);

    const cGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softGlow,
        color: 0xffc67d,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    cGlow.position.y = holderH + height + 0.042;
    cGlow.scale.set(0.18, 0.18, 1);
    cg.add(cGlow);
    g.add(cg);
  };

  addCandle(0.58, mantelTopY, 0.66, 0.24, 0.24, 1.3);
  addCandle(0.64, mantelTopY, 0.48, 0.14, 0.12, 2.7);
  addCandle(0.56, mantelTopY, -0.44, 0.16, 0.0, 4.1);

  // Iron fireplace tool stand beside hearth
  const tools = new THREE.Group();
  tools.position.set(0.95, 0, -1.16);
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.025, 18), mats.wroughtIron);
  tBase.position.y = 0.012;
  const tRod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.72, 10), mats.wroughtIron);
  tRod.position.y = 0.37;
  const tKnob = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), mats.brass);
  tKnob.position.y = 0.74;
  tools.add(tBase, tRod, tKnob);
  g.add(tools);

  return {
    group: g,
    fireFlames,
    candleFlames,
    emberShader,
    emberBedShader,
    fireAnchor: new THREE.Vector3(wallX + 0.56, 0.48, centerZ),
    reflectiveMeshes,
  };
}

/**
 * Helper to create a realistic standing hardcover book mesh with a rounded ribbed
 * spine cap, slightly overhanging cover boards, and recessed cream page block.
 */
function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  const normalized = geos.map(normalizeForMerge);
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

function pushTransformedGeo(
  bucket: THREE.BufferGeometry[],
  baseGeo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): void {
  const cloned = normalizeForMerge(baseGeo);
  cloned.applyMatrix4(matrix);
  bucket.push(cloned);
}

/**
 * Builds a realistic composite rounded-spine hardcover book (used for hero tabletop stack).
 */
function createRoundedBookMesh(
  width: number,
  height: number,
  depth: number,
  spineMat: THREE.Material,
  coverMat: THREE.Material,
  paperMat: THREE.Material,
  hasRaisedBands: boolean,
): THREE.Group {
  const bg = new THREE.Group();

  const pageBlock = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.006, width - 0.006), height - 0.008, depth - 0.008),
    paperMat,
  );
  pageBlock.position.set(0, height / 2, -0.002);
  pageBlock.receiveShadow = true;
  bg.add(pageBlock);

  const boardGeo = new THREE.BoxGeometry(0.0038, height, depth);
  const leftBoard = new THREE.Mesh(boardGeo, coverMat);
  leftBoard.position.set(-width / 2 + 0.0019, height / 2, 0);
  const rightBoard = new THREE.Mesh(boardGeo, coverMat);
  rightBoard.position.set(width / 2 - 0.0019, height / 2, 0);
  bg.add(leftBoard, rightBoard);

  const spineGeo = new THREE.CylinderGeometry(0.5, 0.5, height, 12, 1, true, -Math.PI * 0.48, Math.PI * 0.96);
  const spine = new THREE.Mesh(spineGeo, spineMat);
  const curveDepth = Math.min(0.015, width * 0.38);
  spine.scale.set(width, 1, curveDepth * 2);
  spine.position.set(0, height / 2, depth / 2 - 0.003);
  spine.castShadow = true;
  spine.receiveShadow = true;
  bg.add(spine);

  if (hasRaisedBands && width > 0.022) {
    const bandGeo = new THREE.TorusGeometry(0.5, 0.026, 6, 12, Math.PI * 0.9);
    for (const fy of [0.20, 0.39, 0.61, 0.80]) {
      const band = new THREE.Mesh(bandGeo, spineMat);
      band.rotation.x = Math.PI / 2;
      band.rotation.z = -Math.PI * 0.45;
      band.scale.set(width * 1.03, curveDepth * 2.18, 0.72);
      band.position.set(0, height * fy, depth / 2 - 0.003);
      bg.add(band);
    }
  }

  return bg;
}

/**
 * Hand-carved heirloom walnut bookcase with recessed molded panel doors,
 * pierced openwork frieze band, connected acanthus crest volutes,
 * merged per-palette rounded book geometries (~25 draw calls total), and toned curios.
 */
function buildBookcase(
  id: BookcaseId,
  mats: LibraryMaterials,
  tex: LibraryTexturePack,
  models: LoadedModels,
  curioSlots: ReadonlyArray<ReservedSlot & { kind: 'ceramicVase' | 'brassVase' | 'oilLamp' | 'encyclopedia' }>,
): { handle: BookcaseHandle; reflectiveMeshes: THREE.Object3D[] } {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const dims = DEFAULT_BOOKCASE_DIMS;
  const totalW = 1.62;
  const totalD = 0.39;
  const caseH = 2.74;
  const bayOffsetX = 0.39;

  // Rounded solid plinth base
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(totalW + 0.08, 0.095, totalD + 0.07, 2, 0.012), mats.walnut);
  plinth.position.set(0, 0.0475, 0.01);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Lower cabinet carcass
  const cabH = 0.56;
  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(totalW, cabH, totalD, 2, 0.012), mats.walnut);
  cabinet.position.set(0, 0.095 + cabH / 2, 0);
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  g.add(cabinet);

  // Four recessed molded frame cabinet doors with carved acanthus medallions & antique brass ring pulls
  const doorW = (totalW - 0.16) / 4;
  const doorH = cabH - 0.11;
  const doorBaseY = 0.095 + cabH / 2;
  const rosetteGeo = new THREE.OctahedronGeometry(0.014, 1);
  for (let d = 0; d < 4; d++) {
    const dx = -totalW / 2 + 0.08 + doorW * (d + 0.5);
    const doorZ = totalD / 2 + 0.014;

    // Recessed inner panel
    const innerPanel = new THREE.Mesh(
      new RoundedBoxGeometry(doorW - 0.088, doorH - 0.09, 0.018, 2, 0.005),
      mats.walnutVertical,
    );
    innerPanel.position.set(dx, doorBaseY, doorZ - 0.004);
    innerPanel.receiveShadow = true;
    g.add(innerPanel);

    // Outer stepped molded rail & stile frame
    const railW = 0.036;
    for (const sy of [-1, 1]) {
      const hRail = new THREE.Mesh(
        new RoundedBoxGeometry(doorW - 0.022, railW, 0.030, 2, 0.006),
        mats.walnutCarved,
      );
      hRail.position.set(dx, doorBaseY + sy * (doorH / 2 - railW / 2), doorZ + 0.004);
      hRail.castShadow = true;
      hRail.receiveShadow = true;
      g.add(hRail);
    }
    for (const sx of [-1, 1]) {
      const vStile = new THREE.Mesh(
        new RoundedBoxGeometry(railW, doorH - 0.018, 0.030, 2, 0.006),
        mats.walnutCarved,
      );
      vStile.position.set(dx + sx * ((doorW - 0.022) / 2 - railW / 2), doorBaseY, doorZ + 0.004);
      vStile.castShadow = true;
      vStile.receiveShadow = true;
      g.add(vStile);
    }

    // Inner raised beveled diamond/frame molding
    const innerW = doorW - 0.118;
    const innerH = doorH - 0.125;
    for (const sy of [-1, 1]) {
      const molding = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.014, 0.014, 1, 0.004), mats.walnutCarved);
      molding.position.set(dx, doorBaseY + sy * (innerH / 2), doorZ + 0.008);
      g.add(molding);
    }
    for (const sx of [-1, 1]) {
      const molding = new THREE.Mesh(new RoundedBoxGeometry(0.014, innerH, 0.014, 1, 0.004), mats.walnutCarved);
      molding.position.set(dx + sx * (innerW / 2), doorBaseY, doorZ + 0.008);
      g.add(molding);
    }

    // Four carved corner acanthus rosettes
    for (const cx of [-1, 1]) {
      for (const cy of [-1, 1]) {
        const ros = new THREE.Mesh(rosetteGeo, mats.walnutCarved);
        ros.scale.set(1.0, 1.0, 0.55);
        ros.position.set(dx + cx * (innerW / 2 - 0.002), doorBaseY + cy * (innerH / 2 - 0.002), doorZ + 0.015);
        g.add(ros);
      }
    }

    // Central carved walnut medallion / escutcheon
    const medBase = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.012, 16), mats.walnutCarved);
    medBase.rotation.x = Math.PI / 2;
    medBase.scale.set(0.88, 1, 1.18);
    medBase.position.set(dx, doorBaseY, doorZ + 0.010);
    g.add(medBase);

    for (let k = 0; k < 4; k++) {
      const petal = new THREE.Mesh(rosetteGeo, mats.walnutCarved);
      const ang = (k * Math.PI) / 2;
      petal.scale.set(0.9, 1.4, 0.45);
      petal.rotation.z = ang;
      petal.position.set(dx + Math.sin(ang) * 0.022, doorBaseY + Math.cos(ang) * 0.026, doorZ + 0.016);
      g.add(petal);
    }

    // Antique brass oval backplate & hanging ring pull
    const pullSide = d % 2 === 0 ? 1 : -1;
    const px = dx + pullSide * (doorW * 0.31);
    const py = doorBaseY + 0.025;
    const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 0.006, 14), mats.brass);
    backplate.rotation.x = Math.PI / 2;
    backplate.scale.set(0.85, 1, 1.25);
    backplate.position.set(px, py, doorZ + 0.019);
    const ringPull = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0036, 8, 18), mats.brass);
    ringPull.position.set(px, py - 0.010, doorZ + 0.025);
    g.add(backplate, ringPull);
    reflectiveMeshes.push(backplate, ringPull);
  }

  // Overhanging rounded counter ledge
  const ledge = new THREE.Mesh(
    new RoundedBoxGeometry(totalW + 0.09, 0.044, totalD + 0.08, 2, 0.010),
    mats.walnutCarved,
  );
  ledge.position.set(0, 0.66, 0.02);
  ledge.receiveShadow = true;
  g.add(ledge);

  // Backboard & rounded vertical side walls
  const upperBottom = 0.68;
  const upperH = caseH - upperBottom;
  const back = new THREE.Mesh(new THREE.BoxGeometry(totalW - 0.04, upperH, 0.03), mats.walnutVertical);
  back.position.set(0, upperBottom + upperH / 2, -totalD / 2 + 0.015);
  back.receiveShadow = true;
  g.add(back);

  for (const sx of [-totalW / 2 + 0.028, totalW / 2 - 0.028]) {
    const side = new THREE.Mesh(
      new RoundedBoxGeometry(0.058, upperH, totalD, 2, 0.010),
      mats.walnutVertical,
    );
    side.position.set(sx, upperBottom + upperH / 2, 0);
    side.castShadow = true;
    side.receiveShadow = true;
    g.add(side);
  }

  const divider = new THREE.Mesh(
    new RoundedBoxGeometry(0.052, upperH, totalD - 0.03, 2, 0.008),
    mats.walnutVertical,
  );
  divider.position.set(0, upperBottom + upperH / 2, -0.01);
  g.add(divider);

  // Fluted vertical pilasters with carved corbel capitals & plinth bases
  for (const px of [-totalW / 2 + 0.036, 0, totalW / 2 - 0.036]) {
    const pil = new THREE.Mesh(new RoundedBoxGeometry(0.072, upperH, 0.052, 2, 0.012), mats.walnutVertical);
    pil.position.set(px, upperBottom + upperH / 2, totalD / 2 + 0.006);
    pil.castShadow = true;
    g.add(pil);

    for (const fx of [-0.016, 0, 0.016]) {
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, upperH - 0.24, 6), mats.walnutCarved);
      flute.position.set(px + fx, upperBottom + upperH / 2, totalD / 2 + 0.032);
      g.add(flute);
    }

    const cap = new THREE.Mesh(new RoundedBoxGeometry(0.102, 0.082, 0.082, 2, 0.012), mats.walnutCarved);
    cap.position.set(px, caseH - 0.082, totalD / 2 + 0.018);
    const pBase = new THREE.Mesh(new RoundedBoxGeometry(0.098, 0.068, 0.074, 2, 0.010), mats.walnutCarved);
    pBase.position.set(px, upperBottom + 0.034, totalD / 2 + 0.014);
    g.add(cap, pBase);
  }

  // Thick beveled shelves
  for (const sy of dims.shelfBottomYs) {
    if (sy > upperBottom + 0.05) {
      const shelf = new THREE.Mesh(
        new RoundedBoxGeometry(totalW - 0.08, 0.036, dims.shelfDepth + 0.035, 2, 0.008),
        mats.walnut,
      );
      shelf.position.set(0, sy - 0.018, 0.012);
      shelf.receiveShadow = true;
      shelf.castShadow = true;
      g.add(shelf);
    }
  }

  // Pierced openwork carved frieze band directly under crown cornice (visible dark recess behind!)
  const friezeBack = new THREE.Mesh(new THREE.BoxGeometry(totalW - 0.02, 0.135, totalD - 0.02), new THREE.MeshStandardMaterial({ color: 0x160f0b, roughness: 0.96 }));
  friezeBack.position.set(0, caseH - 0.035, 0.002);
  g.add(friezeBack);

  const friezeTopRail = new THREE.Mesh(new RoundedBoxGeometry(totalW + 0.06, 0.032, totalD + 0.04, 2, 0.008), mats.walnut);
  friezeTopRail.position.set(0, caseH + 0.020, 0.016);
  const friezeBotRail = new THREE.Mesh(new RoundedBoxGeometry(totalW + 0.05, 0.026, totalD + 0.034, 2, 0.008), mats.walnutCarved);
  friezeBotRail.position.set(0, caseH - 0.086, 0.014);
  g.add(friezeTopRail, friezeBotRail);

  // Scrolled openwork lattice brackets + tiny carved arch rings
  const friezeArchGeo = new THREE.TorusGeometry(0.034, 0.009, 8, 12, Math.PI);
  for (let i = -8; i <= 8; i++) {
    const ax = i * 0.090;
    const arch = new THREE.Mesh(friezeArchGeo, mats.walnutCarved);
    arch.position.set(ax, caseH - 0.052, totalD / 2 + 0.026);
    g.add(arch);

    const drop = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.056, 0.026, 1, 0.005), mats.walnutCarved);
    drop.position.set(ax + 0.045, caseH - 0.042, totalD / 2 + 0.025);
    g.add(drop);
  }

  for (let i = -9; i <= 9; i++) {
    const dentil = new THREE.Mesh(new RoundedBoxGeometry(0.040, 0.036, 0.028, 2, 0.006), mats.walnutCarved);
    dentil.position.set(i * 0.082, caseH + 0.016, totalD / 2 + 0.034);
    g.add(dentil);
  }

  // Overhanging stepped rounded crown cornice
  const cornice1 = new THREE.Mesh(
    new RoundedBoxGeometry(totalW + 0.17, 0.058, totalD + 0.13, 3, 0.014),
    mats.walnutCarved,
  );
  cornice1.position.set(0, caseH + 0.056, 0.048);
  cornice1.castShadow = true;
  const cornice2 = new THREE.Mesh(
    new RoundedBoxGeometry(totalW + 0.26, 0.072, totalD + 0.19, 3, 0.016),
    mats.walnut,
  );
  cornice2.position.set(0, caseH + 0.118, 0.07);
  cornice2.castShadow = true;
  g.add(cornice1, cornice2);

  // Unified, fuller, more sculptural baroque broken-arch walnut pediment fused flush onto cornice
  const crestGroup = new THREE.Group();
  crestGroup.position.set(0, caseH + 0.145, totalD / 2 + 0.044);

  const pedShape = new THREE.Shape();
  pedShape.moveTo(-0.74, 0);
  pedShape.lineTo(0.74, 0);
  pedShape.lineTo(0.74, 0.056);
  pedShape.bezierCurveTo(0.64, 0.068, 0.58, 0.148, 0.44, 0.155);
  pedShape.bezierCurveTo(0.28, 0.162, 0.22, 0.285, 0, 0.312);
  pedShape.bezierCurveTo(-0.22, 0.285, -0.28, 0.162, -0.44, 0.155);
  pedShape.bezierCurveTo(-0.58, 0.148, -0.64, 0.068, -0.74, 0.056);
  pedShape.closePath();

  const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.072,
    curveSegments: 24,
    bevelEnabled: true,
    bevelSize: 0.014,
    bevelThickness: 0.016,
    bevelSegments: 3,
  });
  const pedMesh = new THREE.Mesh(pedGeo, mats.walnutCarved);
  pedMesh.position.set(0, -0.008, -0.024);
  pedMesh.castShadow = true;
  pedMesh.receiveShadow = true;
  crestGroup.add(pedMesh);

  // Lower stepped molding apron locking pediment seamlessly into cornice rail
  const baseMold = new THREE.Mesh(new RoundedBoxGeometry(1.54, 0.046, 0.098, 2, 0.010), mats.walnut);
  baseMold.position.set(0, 0.010, 0.012);
  baseMold.castShadow = true;
  crestGroup.add(baseMold);

  // Full sculpted 9-lobe layered acanthus fan crowning the central pediment arch
  const acanthusAngles = [-1.10, -0.82, -0.54, -0.26, 0, 0.26, 0.54, 0.82, 1.10];
  const lobeShape = new THREE.Shape();
  lobeShape.moveTo(-0.028, 0);
  lobeShape.bezierCurveTo(-0.062, 0.07, -0.050, 0.165, 0, 0.225);
  lobeShape.bezierCurveTo(0.050, 0.165, 0.062, 0.07, 0.028, 0);
  lobeShape.closePath();
  const lobeGeo = new THREE.ExtrudeGeometry(lobeShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelSize: 0.011,
    bevelThickness: 0.012,
    bevelSegments: 3,
  });
  for (let i = 0; i < acanthusAngles.length; i++) {
    const a = acanthusAngles[i];
    const centerBias = 1 - Math.abs(i - 4) / 4;
    const leaf = new THREE.Mesh(lobeGeo, mats.walnutCarved);
    leaf.rotation.z = a;
    leaf.rotation.x = -0.10 - centerBias * 0.06;
    leaf.scale.set(0.88 + centerBias * 0.26, 0.72 + centerBias * 0.42, 1.0 + centerBias * 0.25);
    leaf.position.set(Math.sin(a) * -0.055, 0.095 + centerBias * 0.036, 0.036 + centerBias * 0.018);
    leaf.castShadow = true;
    crestGroup.add(leaf);
  }

  // Deep central sculpted oval cartouche medallion + carved ring boss
  const cartouche = new THREE.Mesh(new THREE.SphereGeometry(0.096, 18, 14), mats.walnutCarved);
  cartouche.scale.set(1.16, 1.24, 0.56);
  cartouche.position.set(0, 0.145, 0.054);
  crestGroup.add(cartouche);

  const bossRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 10, 24), mats.walnut);
  bossRing.position.set(0, 0.145, 0.078);
  crestGroup.add(bossRing);

  // Integrated carved shoulder volute scrolls seated directly onto pediment flanks
  for (const dir of [-1, 1]) {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.054, 0.058, 14), mats.walnutCarved);
    boss.rotation.x = Math.PI / 2;
    boss.position.set(dir * 0.44, 0.105, 0.044);
    crestGroup.add(boss);

    const endBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.050, 12), mats.walnutCarved);
    endBoss.rotation.x = Math.PI / 2;
    endBoss.position.set(dir * 0.64, 0.060, 0.038);
    crestGroup.add(endBoss);

    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.14, 0.215, 0.056),
      new THREE.Vector3(dir * 0.28, 0.175, 0.058),
      new THREE.Vector3(dir * 0.44, 0.118, 0.058),
      new THREE.Vector3(dir * 0.58, 0.078, 0.052),
    ]);
    const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 20, 0.019, 10, false), mats.walnutCarved);
    crestGroup.add(rib);
  }
  g.add(crestGroup);

  const booksContainer = new THREE.Group();
  booksContainer.name = `booksContainer-${id}`;
  g.add(booksContainer);

  // Shared unit prototype geometries for fast merging
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitSpineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true, -Math.PI * 0.48, Math.PI * 0.96);
  const unitBandGeo = new THREE.TorusGeometry(0.5, 0.025, 5, 10, Math.PI * 0.9);
  const _mParent = new THREE.Matrix4();
  const _mPart = new THREE.Matrix4();
  const _mFinal = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();
  const _pPos = new THREE.Vector3();
  const _pQuat = new THREE.Quaternion();
  const _pEuler = new THREE.Euler();
  const _pScl = new THREE.Vector3();

  const makeStandingHelper = (
    paperBucket: THREE.BufferGeometry[],
    coverBuckets: Map<number, THREE.BufferGeometry[]>,
    spineBuckets: Map<number, THREE.BufferGeometry[]>,
    getBucket: (map: Map<number, THREE.BufferGeometry[]>, idx: number) => THREE.BufferGeometry[],
    bayCenterX: number,
    bx: number,
    by: number,
    bz: number,
    w: number,
    h: number,
    d: number,
    palIdx: number,
    tiltZ: number,
    yawY: number,
    hasBands: boolean,
  ) => {
    const liftY = Math.abs(Math.sin(tiltZ)) * (w * 0.42);
    _euler.set(0, yawY, tiltZ);
    _quat.setFromEuler(_euler);
    _pos.set(bayCenterX + bx, by + liftY, bz);
    _scl.set(1, 1, 1);
    _mParent.compose(_pos, _quat, _scl);

    // Cream page block
    _pPos.set(0, h / 2, -0.002);
    _pQuat.identity();
    _pScl.set(Math.max(0.006, w - 0.006), h - 0.008, d - 0.008);
    _mPart.compose(_pPos, _pQuat, _pScl);
    _mFinal.multiplyMatrices(_mParent, _mPart);
    pushTransformedGeo(paperBucket, unitBoxGeo, _mFinal);

    // Left & right boards
    const cBucket = getBucket(coverBuckets, palIdx);
    for (const sideX of [-w / 2 + 0.0019, w / 2 - 0.0019]) {
      _pPos.set(sideX, h / 2, 0);
      _pScl.set(0.0038, h, d);
      _mPart.compose(_pPos, _pQuat, _pScl);
      _mFinal.multiplyMatrices(_mParent, _mPart);
      pushTransformedGeo(cBucket, unitBoxGeo, _mFinal);
    }

    // Rounded leather spine
    const sBucket = getBucket(spineBuckets, palIdx);
    const curveDepth = Math.min(0.014, w * 0.36);
    _pPos.set(0, h / 2, d / 2 - 0.003);
    _pScl.set(w, h, curveDepth * 2);
    _mPart.compose(_pPos, _pQuat, _pScl);
    _mFinal.multiplyMatrices(_mParent, _mPart);
    pushTransformedGeo(sBucket, unitSpineGeo, _mFinal);

    if (hasBands && w > 0.024) {
      _pEuler.set(Math.PI / 2, 0, -Math.PI * 0.45);
      _pQuat.setFromEuler(_pEuler);
      for (const fy of [0.22, 0.40, 0.62, 0.80]) {
        _pPos.set(0, h * fy, d / 2 - 0.003);
        _pScl.set(w * 1.02, curveDepth * 2.15, 0.65);
        _mPart.compose(_pPos, _pQuat, _pScl);
        _mFinal.multiplyMatrices(_mParent, _mPart);
        pushTransformedGeo(sBucket, unitBandGeo, _mFinal);
      }
    }
  };

  // Place static decorative encyclopedias/curios inside reserved shelf pockets
  const curioPaper: THREE.BufferGeometry[] = [];
  const curioCovers = new Map<number, THREE.BufferGeometry[]>();
  const curioSpines = new Map<number, THREE.BufferGeometry[]>();
  const getCurioBucket = (map: Map<number, THREE.BufferGeometry[]>, idx: number) => {
    let arr = map.get(idx);
    if (!arr) {
      arr = [];
      map.set(idx, arr);
    }
    return arr;
  };
  const halfBayW = dims.bayInnerWidth / 2 - 0.012;
  for (const curio of curioSlots) {
    const bayCenterX = curio.bay === 0 ? -bayOffsetX : bayOffsetX;
    const rawC = -halfBayW + curio.width / 2 + curio.frac * Math.max(0, dims.bayInnerWidth - curio.width - 0.04);
    const cx = Math.max(-halfBayW + curio.width / 2, Math.min(halfBayW - curio.width / 2, rawC));
    const sy = dims.shelfBottomYs[curio.shelf];

    if (curio.kind === 'encyclopedia') {
      const specs: Array<[number, number, number, number, number, number]> = [
        [-0.078, 0.025, 0.275, 0.195, 1, 0.02],
        [-0.048, 0.032, 0.298, 0.205, 2, 0.0],
        [-0.015, 0.022, 0.252, 0.185, 4, -0.015],
        [0.012, 0.029, 0.286, 0.200, 0, 0.01],
        [0.042, 0.024, 0.244, 0.182, 3, -0.025],
        [0.072, 0.030, 0.278, 0.198, 5, -0.14],
      ];
      for (const [ox, w, h, d, pal, tilt] of specs) {
        makeStandingHelper(curioPaper, curioCovers, curioSpines, getCurioBucket, bayCenterX, cx + ox, sy, 0.015 + Math.sin(ox * 40) * 0.012, w, h, d, pal % mats.bookSpines.length, tilt, 0.04 * Math.cos(ox * 28), w > 0.025);
      }
      continue;
    }

    let src: THREE.Group | null = null;
    if (curio.kind === 'ceramicVase') src = models.ceramicVase;
    else if (curio.kind === 'brassVase') src = models.brassVase;
    else if (curio.kind === 'oilLamp') src = models.vintageOilLamp;

    if (src) {
      const prop = src.clone();
      if (curio.kind === 'brassVase') {
        prop.scale.multiplyScalar(0.76);
      } else if (curio.kind === 'ceramicVase') {
        prop.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
            const cm = o.material.clone();
            cm.color.multiply(new THREE.Color(0x5e4d3c));
            cm.roughness = Math.max(0.46, cm.roughness);
            cm.envMapIntensity = 0.42;
            o.material = cm;
          }
        });
      }
      prop.position.set(bayCenterX + cx, sy, 0.02);
      g.add(prop);
      if (curio.kind === 'brassVase' || curio.kind === 'oilLamp') reflectiveMeshes.push(prop);
    }
  }
  const mergedCurioPaper = safeMerge(curioPaper);
  if (mergedCurioPaper) {
    const pm = new THREE.Mesh(mergedCurioPaper, mats.bookPaperEdge);
    pm.receiveShadow = true;
    g.add(pm);
  }
  for (const [palIdx, arr] of curioCovers) {
    const merged = safeMerge(arr);
    if (merged) {
      const cm = new THREE.Mesh(merged, mats.bookCovers[palIdx]);
      cm.receiveShadow = true;
      g.add(cm);
    }
  }
  for (const [palIdx, arr] of curioSpines) {
    const merged = safeMerge(arr);
    if (merged) {
      const sm = new THREE.Mesh(merged, mats.bookSpines[palIdx]);
      sm.receiveShadow = true;
      g.add(sm);
    }
  }
  for (const arr of curioSpines.values()) arr.forEach((geo) => geo.dispose());
  for (const arr of curioCovers.values()) arr.forEach((geo) => geo.dispose());
  curioPaper.forEach((geo) => geo.dispose());

  const getBookLocalPose = (slot: ComputedBookSlot) => {
    const bayCenterX = slot.bayIndex === 0 ? -bayOffsetX : bayOffsetX;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    if (slot.mode === 'display') {
      quat.setFromEuler(new THREE.Euler(-0.14, slot.yawY, 0));
      pos.set(bayCenterX + slot.x, slot.y + slot.height / 2, slot.z);
    } else if (slot.mode === 'stacked') {
      quat.setFromEuler(new THREE.Euler(0, slot.yawY, 0));
      pos.set(bayCenterX + slot.x, slot.y + slot.height / 2, slot.z);
    } else {
      const liftY = Math.abs(Math.sin(slot.tiltZ)) * (slot.width * 0.42);
      quat.setFromEuler(new THREE.Euler(0, slot.yawY, slot.tiltZ));
      pos.set(bayCenterX + slot.x, slot.y + liftY + slot.height / 2, slot.z);
    }
    return { pos, quat };
  };

  addContactShadow(g, tex, 0, 0.08, totalW + 0.36, totalD + 0.36, 0.009, 0.58);

  const handle: BookcaseHandle = {
    id,
    group: g,
    booksContainer,
    bayOffsetX,
    dims,
    rebuildBooks: () => {
      // Replaced with shared multi-bookcase merger inside buildLibraryRoom()
    },
    getBookLocalPose,
    dispose: () => {
      unitBoxGeo.dispose();
      unitSpineGeo.dispose();
      unitBandGeo.dispose();
    },
  };

  return { handle, reflectiveMeshes };
}

/**
 * Romantic autumn twilight oil painting mounted in Poly Haven fancy_picture_frame_02,
 * flanked cleanly by two clearly visible patinated brass candle wall sconces.
 */
function buildPaintingAndSconces(
  mats: LibraryMaterials,
  tex: LibraryTexturePack,
  models: LoadedModels,
): { group: THREE.Group; candleFlames: THREE.ShaderMaterial[]; reflectiveMeshes: THREE.Object3D[] } {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const wallZ = -ROOM_BOUNDS.halfDepth;
  const centerX = 0.04;
  const centerY = 2.04;

  const pW = 0.84;
  const pH = 1.02;

  const canvasMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.painting,
    bumpMap: tex.paintingBump,
    bumpScale: 0.009,
    roughness: 0.48,
    metalness: 0.02,
  });
  const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(pW, pH), canvasMat);
  canvasMesh.position.set(centerX, centerY, wallZ + 0.056);
  g.add(canvasMesh);

  if (models.pictureFrame) {
    const frame = models.pictureFrame.clone();
    frame.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        const cm = obj.material.clone();
        cm.color.multiply(new THREE.Color(0xa68956));
        cm.roughness = Math.max(0.32, cm.roughness);
        obj.material = cm;
      }
    });
    const fBox = new THREE.Box3().setFromObject(frame);
    const fH = fBox.max.y - fBox.min.y;
    frame.position.set(centerX, centerY - fH / 2, wallZ + 0.068);
    g.add(frame);
    reflectiveMeshes.push(frame);
  } else {
    const frameDepth = 0.08;
    const frameThick = 0.092;
    const addBar = (w: number, h: number, x: number, y: number, z: number, mat = mats.goldLeaf) => {
      const bar = new THREE.Mesh(new RoundedBoxGeometry(w, h, frameDepth, 2, 0.015), mat);
      bar.position.set(x, y, z);
      g.add(bar);
    };
    addBar(pW + frameThick * 2, frameThick, centerX, centerY + pH / 2 + frameThick / 2, wallZ + 0.055);
    addBar(pW + frameThick * 2, frameThick, centerX, centerY - pH / 2 - frameThick / 2, wallZ + 0.055);
    addBar(frameThick, pH, centerX - pW / 2 - frameThick / 2, centerY, wallZ + 0.055);
    addBar(frameThick, pH, centerX + pW / 2 + frameThick / 2, centerY, wallZ + 0.055);
  }

  const candleFlames: THREE.ShaderMaterial[] = [];
  for (const [idx, sx] of [-0.72, 0.80].entries()) {
    const sg = new THREE.Group();
    sg.position.set(sx, centerY - 0.02, wallZ + 0.012);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.045, 0.026, 20), mats.brass);
    plate.rotation.x = Math.PI / 2;
    plate.scale.set(0.84, 1, 1.55);
    sg.add(plate);
    reflectiveMeshes.push(plate);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0.01),
      new THREE.Vector3(0, -0.08, 0.10),
      new THREE.Vector3(0, -0.02, 0.17),
      new THREE.Vector3(0, 0.04, 0.175),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 20, 0.010, 10, false), mats.brass);
    sg.add(arm);
    reflectiveMeshes.push(arm);

    const bobeche = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.022, 0.020, 18), mats.brass);
    bobeche.position.set(0, 0.05, 0.175);
    sg.add(bobeche);

    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.20, 12), mats.wax);
    candle.position.set(0, 0.155, 0.175);
    sg.add(candle);

    const flameMat = createCandleFlameMaterial(idx * 5.1 + 7.2);
    candleFlames.push(flameMat);
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.040, 0.084), flameMat);
    f1.position.set(0, 0.29, 0.175);
    const f2 = f1.clone();
    f2.rotation.y = Math.PI / 2;
    sg.add(f1, f2);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softGlow,
        color: 0xffc67d,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.position.set(0, 0.295, 0.175);
    glow.scale.set(0.28, 0.28, 1);
    sg.add(glow);

    g.add(sg);
  }

  return { group: g, candleFlames, reflectiveMeshes };
}

/**
 * Generates a closed solid volumetric draped throw blanket with stitched thickness
 * (zero single-sided backfaces, zero holes!) curved cleanly outside the left rolled sofa arm.
 */
function buildThickThrowGeometry(
  curve: THREE.CatmullRomCurve3,
  width: number,
  thickness: number,
  segsU: number,
  segsV: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfT = thickness * 0.5;
  const cols = segsU + 1;
  const rows = segsV + 1;

  const evalPoint = (uNorm: number, tNorm: number, side: number): THREE.Vector3 => {
    const pt = curve.getPoint(tNorm);
    const tang = curve.getTangent(tNorm).normalize();
    // Outward normal pointing along arm outer/top surface perpendicular to Z width axis
    const zAxis = new THREE.Vector3(0, 0, 1);
    const nrm = new THREE.Vector3().crossVectors(zAxis, tang).normalize();
    if (nrm.y < -0.15 && tNorm < 0.6) nrm.negate();

    const fold = Math.sin(uNorm * Math.PI * 5.0 + tNorm * 1.4) * 0.016 + Math.sin(uNorm * Math.PI * 9.0) * 0.005;
    const flare = 1 + (tNorm > 0.48 ? (tNorm - 0.48) * 0.14 : 0);
    return new THREE.Vector3(
      pt.x + nrm.x * (fold + side * halfT),
      pt.y + nrm.y * (fold + side * halfT),
      pt.z + uNorm * width * flare + Math.sin(tNorm * Math.PI * 2.0) * 0.014,
    );
  };

  // Top sheet (+1) & Bottom sheet (-1)
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = sideIdx === 0 ? 1 : -1;
    const baseOffset = positions.length / 3;
    for (let iv = 0; iv <= segsV; iv++) {
      const tNorm = iv / segsV;
      for (let iu = 0; iu <= segsU; iu++) {
        const uNorm = iu / segsU - 0.5;
        const p = evalPoint(uNorm, tNorm, side);
        positions.push(p.x, p.y, p.z);
        uvs.push(iu / segsU, tNorm * 1.6);
      }
    }
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = baseOffset + iv * cols + iu;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (side === 1) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  // Stitch perimeter edges so blanket looks thick and plush from every angle
  const botStart = rows * cols;
  for (let iu = 0; iu < segsU; iu++) {
    // Top hem (iv = 0)
    const ta = iu, tb = iu + 1, ba = botStart + iu, bb = botStart + iu + 1;
    indices.push(ta, tb, ba, tb, bb, ba);
    // Bottom hem (iv = segsV)
    const te = segsV * cols + iu, tf = te + 1, be = botStart + te, bf = be + 1;
    indices.push(te, be, tf, tf, be, bf);
  }
  for (let iv = 0; iv < segsV; iv++) {
    // Left edge (iu = 0)
    const ta = iv * cols, tb = (iv + 1) * cols, ba = botStart + ta, bb = botStart + tb;
    indices.push(ta, ba, tb, tb, ba, bb);
    // Right edge (iu = segsU)
    const te = iv * cols + segsU, tf = (iv + 1) * cols + segsU, be = botStart + te, bf = botStart + tf;
    indices.push(te, tf, be, tf, bf, be);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Plush seating island: real Poly Haven CC0 sofa_03 lifted for readable amber light folds,
 * real throw_pillows_01, thick sculpted cable-knit wool blanket with braided tassels,
 * and brass floor lamp with glowing linen shade.
 */
function buildSofaAndLamp(
  mats: LibraryMaterials,
  tex: LibraryTexturePack,
  models: LoadedModels,
): {
  group: THREE.Group;
  lampAnchor: THREE.Vector3;
  reflectiveMeshes: THREE.Object3D[];
} {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];

  const sofa = new THREE.Group();
  sofa.position.set(1.22, 0, -1.08);
  sofa.rotation.y = -0.46;

  let armTopY = 0.72;
  let armOuterX = -1.02;
  let armCenterZ = 0.06;

  if (models.sofa03) {
    const gltfSofa = models.sofa03.clone();
    // Lifted warm espresso-cognac tint so fire (left) & lamp (right) pools kiss the folds & rim
    gltfSofa.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        const cloned = obj.material.clone();
        cloned.color.multiply(new THREE.Color(0xa88f76));
        cloned.roughness = Math.min(0.80, Math.max(0.68, cloned.roughness));
        cloned.envMapIntensity = 0.90;
        obj.material = cloned;
      }
    });
    sofa.add(gltfSofa);

    gltfSofa.updateMatrixWorld(true);
    const sBox = new THREE.Box3().setFromObject(gltfSofa);
    armOuterX = sBox.min.x;
    armTopY = sBox.max.y * 0.71;
    armCenterZ = (sBox.min.z + sBox.max.z) * 0.5 + 0.14;
  } else {
    const deck = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.25, 0.90, 3, 0.05), mats.sofaVelvet);
    deck.position.set(0, 0.21, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    sofa.add(deck);

    for (const sx of [-0.43, 0.43]) {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.18, 0.78, 4, 0.065), mats.sofaVelvet);
      seat.position.set(sx, 0.41, 0.05);
      seat.castShadow = true;
      seat.receiveShadow = true;
      sofa.add(seat);

      const back = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.46, 0.22, 4, 0.07), mats.sofaVelvet);
      back.position.set(sx, 0.67, -0.25);
      back.rotation.x = -0.15;
      back.castShadow = true;
      sofa.add(back);
    }
    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.54, 0.90, 4, 0.09), mats.sofaVelvet);
      arm.position.set(dir * 0.94, 0.44, 0);
      arm.castShadow = true;
      sofa.add(arm);
    }
  }

  if (models.throwPillows) {
    const p1 = models.throwPillows.clone();
    p1.position.set(-0.46, 0.36, -0.04);
    p1.rotation.set(0, 0.36, 0);
    p1.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        const cm = o.material.clone();
        cm.color.multiply(new THREE.Color(0x7c4e40));
        cm.envMapIntensity = 0.75;
        o.material = cm;
      }
    });
    sofa.add(p1);
  } else {
    const pGeo = new RoundedBoxGeometry(0.38, 0.35, 0.13, 4, 0.055);
    const p1 = new THREE.Mesh(pGeo, mats.pillowBurgundy);
    p1.position.set(-0.54, 0.60, -0.02);
    p1.rotation.set(-0.22, 0.38, -0.14);
    const p2 = new THREE.Mesh(pGeo, mats.pillowOchre);
    p2.position.set(0.52, 0.59, -0.02);
    p2.rotation.set(-0.20, -0.32, 0.16);
    sofa.add(p1, p2);
  }

  // Thick closed cable-knit wool blanket draped outside left rolled arm with ZERO clipping or holes!
  const throwPts = [
    new THREE.Vector3(armOuterX + 0.30, armTopY - 0.24, armCenterZ),
    new THREE.Vector3(armOuterX + 0.24, armTopY - 0.02, armCenterZ),
    new THREE.Vector3(armOuterX + 0.14, armTopY + 0.068, armCenterZ),
    new THREE.Vector3(armOuterX + 0.01, armTopY + 0.055, armCenterZ),
    new THREE.Vector3(armOuterX - 0.065, armTopY - 0.06, armCenterZ),
    new THREE.Vector3(armOuterX - 0.088, armTopY - 0.26, armCenterZ),
    new THREE.Vector3(armOuterX - 0.072, armTopY - 0.46, armCenterZ),
  ];
  const throwCurve = new THREE.CatmullRomCurve3(throwPts);
  const throwW = 0.46;
  const throwGeo = buildThickThrowGeometry(throwCurve, throwW, 0.022, 16, 26);
  const knitMesh = new THREE.Mesh(throwGeo, mats.knitThrow);
  knitMesh.castShadow = true;
  knitMesh.receiveShadow = true;
  sofa.add(knitMesh);

  // Braided wool tassels hanging naturally along outer bottom hem
  const fEnd = throwCurve.getPoint(1);
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xccb89c, roughness: 0.94 });
  for (let i = 0; i < 12; i++) {
    const uNorm = i / 11 - 0.5;
    const fz = fEnd.z + uNorm * throwW * 1.07;
    const fx = fEnd.x + Math.sin(uNorm * Math.PI * 5.0 + 1.4) * 0.012;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), fringeMat);
    knot.position.set(fx, fEnd.y - 0.004, fz);
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.0085, 0.072, 7), fringeMat);
    tassel.position.set(fx, fEnd.y - 0.042, fz);
    tassel.rotation.z = Math.sin(i * 2.3) * 0.08;
    sofa.add(knot, tassel);
  }

  addContactShadow(sofa, tex, 0, 0, 2.55, 1.38, 0.009, 0.68);
  g.add(sofa);

  // Turned-brass floor lamp beside right arm of sofa
  const lamp = new THREE.Group();
  lamp.position.set(2.38, 0, -0.92);

  const lampProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.185, 0),
    new THREE.Vector2(0.175, 0.025),
    new THREE.Vector2(0.135, 0.055),
    new THREE.Vector2(0.048, 0.09),
    new THREE.Vector2(0.028, 0.18),
    new THREE.Vector2(0.017, 0.22),
    new THREE.Vector2(0.015, 0.92),
    new THREE.Vector2(0.028, 0.96),
    new THREE.Vector2(0.014, 1.00),
    new THREE.Vector2(0.013, 1.46),
    new THREE.Vector2(0.032, 1.50),
  ];
  const stand = new THREE.Mesh(new THREE.LatheGeometry(lampProfile, 28), mats.brass);
  stand.castShadow = true;
  lamp.add(stand);
  reflectiveMeshes.push(stand);

  const shadeH = 0.36;
  const shadeTopR = 0.17;
  const shadeBotR = 0.34;
  const shadeY = 1.62;
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(shadeTopR, shadeBotR, shadeH, 36, 1, true),
    mats.lampShadeMat,
  );
  shade.position.y = shadeY;
  lamp.add(shade);

  const topRing = new THREE.Mesh(new THREE.TorusGeometry(shadeTopR, 0.008, 8, 36), mats.brass);
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = shadeY + shadeH / 2;
  const botRing = new THREE.Mesh(new THREE.TorusGeometry(shadeBotR, 0.008, 8, 36), mats.brass);
  botRing.rotation.x = Math.PI / 2;
  botRing.position.y = shadeY - shadeH / 2;
  lamp.add(topRing, botRing);

  const fringeGeo = new THREE.CylinderGeometry(shadeBotR, shadeBotR * 1.01, 0.044, 36, 1, true);
  const fringeShadeMat = new THREE.MeshStandardMaterial({
    color: 0xc8a468,
    roughness: 0.80,
    metalness: 0.20,
    emissive: 0x734a1c,
    emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const fringe = new THREE.Mesh(fringeGeo, fringeShadeMat);
  fringe.position.y = shadeY - shadeH / 2 - 0.022;
  lamp.add(fringe);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 16, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff4dc }),
  );
  bulb.position.y = shadeY - 0.05;
  lamp.add(bulb);

  const coneMat = createLightShaftMaterial(0xffd7a8, 0.072);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 1.08, 1.40, 28, 1, true), coneMat);
  cone.position.y = shadeY - shadeH / 2 - 0.69;
  cone.renderOrder = 2;
  lamp.add(cone);

  addContactShadow(lamp, tex, 0, 0, 0.64, 0.64, 0.009, 0.58);
  g.add(lamp);

  return { group: g, lampAnchor: new THREE.Vector3(2.38, 1.54, -0.92), reflectiveMeshes };
}

/**
 * Turned walnut pedestal side table holding open book with smoothly undulating Slovak pages
 * & silk ribbon, real rounded-spine bound stacked trio, recognizable round antique-brass
 * glasses with reflective glass lenses & folded temples, and ceramic teacup with steam.
 */
function buildSideTable(
  mats: LibraryMaterials,
  tex: LibraryTexturePack,
): {
  group: THREE.Group;
  steamMaterials: THREE.ShaderMaterial[];
  reflectiveMeshes: THREE.Object3D[];
  disposables: Array<() => void>;
} {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const disposables: Array<() => void> = [];
  g.position.set(-0.34, 0, -0.18);
  const topY = 0.56;

  const pedProfile = [
    new THREE.Vector2(0, 0.04),
    new THREE.Vector2(0.055, 0.04),
    new THREE.Vector2(0.068, 0.12),
    new THREE.Vector2(0.042, 0.22),
    new THREE.Vector2(0.064, 0.30),
    new THREE.Vector2(0.036, 0.42),
    new THREE.Vector2(0.048, 0.51),
    new THREE.Vector2(0.095, 0.54),
  ];
  const ped = new THREE.Mesh(new THREE.LatheGeometry(pedProfile, 26), mats.walnutCarved);
  ped.castShadow = true;
  ped.receiveShadow = true;
  g.add(ped);

  const legShape = new THREE.Shape();
  legShape.moveTo(0, 0.16);
  legShape.bezierCurveTo(0.11, 0.13, 0.16, 0.04, 0.27, 0.02);
  legShape.lineTo(0.27, 0.0);
  legShape.lineTo(0.21, 0.0);
  legShape.bezierCurveTo(0.13, 0.02, 0.08, 0.09, 0, 0.10);
  legShape.closePath();
  const legGeo = new THREE.ExtrudeGeometry(legShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
  });
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(legGeo, mats.walnutCarved);
    leg.rotation.y = (i * Math.PI * 2) / 3 + 0.35;
    leg.castShadow = true;
    g.add(leg);
  }

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.38, 0.032, 40), mats.walnut);
  top.position.y = topY - 0.016;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.012, 12, 42), mats.walnutCarved);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = topY - 0.004;
  g.add(rim);

  // Open cream-paged book with smoothly undulating 20x8 pages & readable Slovak text
  const openBook = new THREE.Group();
  openBook.position.set(0.02, topY + 0.004, 0.09);
  openBook.rotation.y = 0.28;

  const cover = new THREE.Mesh(new RoundedBoxGeometry(0.35, 0.012, 0.235, 2, 0.003), mats.bookCovers[0]);
  cover.position.y = 0.006;
  openBook.add(cover);

  // Thin cream page block steps beneath curved top pages
  for (const sx of [-0.082, 0.082]) {
    const pageSlab = new THREE.Mesh(new RoundedBoxGeometry(0.158, 0.012, 0.215, 2, 0.002), mats.bookPaperEdge);
    pageSlab.position.set(sx, 0.015, 0);
    openBook.add(pageSlab);
  }

  const makeCurvedPage = (isRight: boolean, map: THREE.CanvasTexture) => {
    const pGeo = new THREE.PlaneGeometry(0.162, 0.218, 20, 8);
    const attr = pGeo.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const px = attr.getX(i);
      const py = attr.getY(i);
      const rawNorm = isRight ? (px + 0.081) / 0.162 : 1 - (px + 0.081) / 0.162;
      const norm = Math.max(0, Math.min(1, rawNorm));
      const arch = Math.sin(Math.pow(norm, 0.85) * Math.PI) * 0.020 + norm * 0.004;
      const cornerWave = Math.sin(py * 16.0) * 0.0018 * norm;
      attr.setZ(i, arch + cornerWave);
    }
    pGeo.computeVertexNormals();
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      roughness: 0.90,
      side: THREE.DoubleSide,
    });
    const page = new THREE.Mesh(pGeo, pMat);
    page.rotation.x = -Math.PI / 2;
    page.position.set(isRight ? 0.083 : -0.083, 0.021, 0);
    page.receiveShadow = true;
    return page;
  };
  openBook.add(makeCurvedPage(false, tex.openPageLeft));
  openBook.add(makeCurvedPage(true, tex.openPageRight));

  // Curving burgundy silk bookmark ribbon draping off page edge onto table
  const ribCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.002, 0.023, -0.095),
    new THREE.Vector3(0.005, 0.024, 0.015),
    new THREE.Vector3(0.014, 0.023, 0.095),
    new THREE.Vector3(0.020, 0.013, 0.135),
    new THREE.Vector3(0.028, 0.004, 0.185),
  ]);
  const ribGeo = new THREE.TubeGeometry(ribCurve, 20, 0.006, 4, false);
  ribGeo.scale(1.0, 0.25, 1.0);
  const ribbon = new THREE.Mesh(
    ribGeo,
    new THREE.MeshStandardMaterial({ color: 0x6e1f21, roughness: 0.62, metalness: 0.05 }),
  );
  openBook.add(ribbon);
  g.add(openBook);

  // Trio of vivid, non-dark-multiplied leather & gold-leaf volumes for the side table
  const stackSpecs: Array<[number, number, number, number]> = [
    [0.038, 0.175, 0.245, -0.32],
    [0.032, 0.160, 0.220, -0.14],
    [0.028, 0.145, 0.198, -0.44],
  ];
  let curY = topY;
  stackSpecs.forEach(([thickness, depth, length, ry], idx) => {
    const leather = createTableBookMaterials(SIDE_TABLE_LEATHER_BOOKS[idx], tex.bookLeatherBump, 4);
    disposables.push(leather.dispose);
    const flatBook = createRoundedBookMesh(
      thickness,
      length,
      depth,
      leather.spineMat,
      leather.coverMat,
      mats.bookPaperEdge,
      true,
    );
    const holder = new THREE.Group();
    flatBook.rotation.z = -Math.PI / 2;
    flatBook.position.set(-length / 2, thickness / 2, 0);
    holder.add(flatBook);
    holder.position.set(-0.14, curY, -0.14);
    holder.rotation.y = ry;
    g.add(holder);
    curY += thickness;
  });

  // Round antique-brass reading glasses with crystal-clear transparent lenses & crisp thin brass frame
  const glasses = new THREE.Group();
  glasses.position.set(0.252, topY + 0.008, 0.095);
  glasses.rotation.y = -0.82;
  const lensR = 0.028;
  const glassesBrassMat = new THREE.MeshStandardMaterial({
    color: 0xd0a552,
    roughness: 0.22,
    metalness: 0.94,
  });
  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.02,
    metalness: 0.0,
    transparent: true,
    opacity: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const dir of [-1, 1]) {
    const lx = dir * 0.038;
    const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(lensR, 0.0031, 10, 28), glassesBrassMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.x = lx;
    glasses.add(rimMesh);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(lensR - 0.001, 24), lensGlassMat);
    lens.rotation.x = -Math.PI / 2;
    lens.position.set(lx, 0.0005, 0);
    glasses.add(lens);

    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 8, 6), glassesBrassMat);
    pad.scale.set(0.7, 0.5, 1.3);
    pad.position.set(dir * 0.014, 0.002, -0.008);
    glasses.add(pad);

    const templeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(lx + dir * lensR, 0.002, 0.0),
      new THREE.Vector3(lx + dir * (lensR - 0.004), 0.004, -0.055),
      new THREE.Vector3(lx + dir * (lensR - 0.014), 0.003, -0.098),
      new THREE.Vector3(lx + dir * (lensR - 0.022), -0.001, -0.114),
    ]);
    const temple = new THREE.Mesh(new THREE.TubeGeometry(templeCurve, 14, 0.0022, 8, false), glassesBrassMat);
    glasses.add(temple);
  }
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.012, 0.002, 0.0),
    new THREE.Vector3(0.0, 0.008, 0.005),
    new THREE.Vector3(0.012, 0.002, 0.0),
  ]);
  const bridge = new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 10, 0.0022, 8, false), glassesBrassMat);
  glasses.add(bridge);
  g.add(glasses);
  reflectiveMeshes.push(glasses);

  // Ceramic teacup & saucer with amber tea + gentle steam
  const cupGroup = new THREE.Group();
  cupGroup.position.set(0.15, topY, -0.13);
  const saucerProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.045, 0),
    new THREE.Vector2(0.072, 0.016),
    new THREE.Vector2(0.068, 0.019),
    new THREE.Vector2(0.038, 0.008),
    new THREE.Vector2(0, 0.008),
  ];
  cupGroup.add(new THREE.Mesh(new THREE.LatheGeometry(saucerProfile, 26), mats.ceramic));

  const cupProfile = [
    new THREE.Vector2(0, 0.008),
    new THREE.Vector2(0.028, 0.008),
    new THREE.Vector2(0.040, 0.038),
    new THREE.Vector2(0.044, 0.068),
    new THREE.Vector2(0.040, 0.068),
    new THREE.Vector2(0.035, 0.040),
    new THREE.Vector2(0.024, 0.015),
    new THREE.Vector2(0, 0.015),
  ];
  cupGroup.add(new THREE.Mesh(new THREE.LatheGeometry(cupProfile, 26), mats.ceramic));

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0042, 8, 16, Math.PI * 1.4), mats.ceramic);
  handle.rotation.z = -Math.PI * 0.7;
  handle.position.set(0.044, 0.042, 0);
  cupGroup.add(handle);

  const teaDisk = new THREE.Mesh(new THREE.CircleGeometry(0.038, 22), mats.teaLiquid);
  teaDisk.rotation.x = -Math.PI / 2;
  teaDisk.position.y = 0.056;
  cupGroup.add(teaDisk);

  const steamMaterials: THREE.ShaderMaterial[] = [];
  for (let i = 0; i < 2; i++) {
    const sMat = createSteamMaterial(i * 3.5);
    steamMaterials.push(sMat);
    const sPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.24), sMat);
    sPlane.position.set(0, 0.17, 0);
    sPlane.rotation.y = i * Math.PI * 0.45 + 0.3;
    sPlane.renderOrder = 4;
    cupGroup.add(sPlane);
  }
  g.add(cupGroup);

  addContactShadow(g, tex, 0, 0, 0.74, 0.74, 0.010, 0.58);
  return { group: g, steamMaterials, reflectiveMeshes, disposables };
}

/**
 * Tall mullioned window with deep evening blue sky, bare tree silhouettes, wet rain glass,
 * deep walnut casing, antique brass rod WITH hanging brass rings, and deep burgundy velvet
 * drapes gathered with braided tie-back cords & tassels.
 */
function buildWindowAndCurtains(mats: LibraryMaterials): {
  group: THREE.Group;
  windowBackdrop: THREE.ShaderMaterial;
  windowRain: THREE.ShaderMaterial;
  curtains: THREE.Mesh[];
  reflectiveMeshes: THREE.Object3D[];
} {
  const g = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const wallX = ROOM_BOUNDS.halfWidth;
  const centerZ = -1.28;
  const winW = 1.54;
  const winBottom = 0.76;
  const winTop = 3.26;
  const winH = winTop - winBottom;
  const midY = (winBottom + winTop) / 2;

  const windowBackdrop = createWindowBackdropMaterial();
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.14, winH + 0.14), windowBackdrop);
  skyPlane.rotation.y = -Math.PI / 2;
  skyPlane.position.set(wallX + 0.24, midY, centerZ);
  g.add(skyPlane);

  // Dark walnut backing shell behind window recess so zero blue sky ray leaks outside casing
  const recessShellMat = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.98 });
  const recessTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, winW + 0.28), recessShellMat);
  recessTop.position.set(wallX + 0.12, winTop + 0.06, centerZ);
  const recessBot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, winW + 0.28), recessShellMat);
  recessBot.position.set(wallX + 0.12, winBottom - 0.06, centerZ);
  g.add(recessTop, recessBot);

  const windowRain = createWindowRainGlassMaterial();
  const glassPlane = new THREE.Mesh(new THREE.PlaneGeometry(winW - 0.04, winH - 0.04), windowRain);
  glassPlane.rotation.y = -Math.PI / 2;
  glassPlane.position.set(wallX + 0.09, midY, centerZ);
  glassPlane.renderOrder = 2;
  g.add(glassPlane);

  const sill = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.068, winW + 0.24, 2, 0.012), mats.walnutCarved);
  sill.position.set(wallX + 0.04, winBottom - 0.01, centerZ);
  g.add(sill);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.095, winW + 0.24, 2, 0.012), mats.walnutCarved);
  head.position.set(wallX + 0.04, winTop + 0.02, centerZ);
  g.add(head);

  for (const dir of [-1, 1]) {
    const jamb = new THREE.Mesh(new RoundedBoxGeometry(0.26, winH + 0.08, 0.09, 2, 0.012), mats.walnutCarved);
    jamb.position.set(wallX + 0.04, midY, centerZ + dir * (winW / 2 + 0.02));
    g.add(jamb);
  }

  for (let c = 1; c < 3; c++) {
    const mz = centerZ - winW / 2 + (winW / 3) * c;
    const vBar = new THREE.Mesh(new RoundedBoxGeometry(0.055, winH, 0.036, 2, 0.006), mats.walnutVertical);
    vBar.position.set(wallX + 0.11, midY, mz);
    g.add(vBar);
  }
  for (let r = 1; r < 5; r++) {
    const my = winBottom + (winH / 5) * r;
    const hBar = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.032, winW, 2, 0.006), mats.walnut);
    hBar.position.set(wallX + 0.11, my, centerZ);
    g.add(hBar);
  }

  const rodY = winTop + 0.16;
  const rodLen = winW + 1.24;
  const rodX = wallX - 0.21;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, rodLen, 18), mats.brass);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(rodX, rodY, centerZ);
  g.add(rod);
  reflectiveMeshes.push(rod);

  // Rod mounting brackets & finials
  for (const dir of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 14), mats.brass);
    finial.position.set(rodX, rodY, centerZ + dir * (rodLen / 2 + 0.02));
    const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.22, 10), mats.brass);
    bracket.rotation.z = Math.PI / 2;
    bracket.position.set(wallX - 0.10, rodY, centerZ + dir * (rodLen / 2 - 0.10));
    g.add(finial, bracket);
    reflectiveMeshes.push(finial, bracket);
  }

  const cordMat = new THREE.MeshStandardMaterial({ color: 0x8f6b32, roughness: 0.56, metalness: 0.35 });

  // Heavy irregular floor-length burgundy velvet drapes with brass rings & braided tie-back cords
  const makeCurtain = (sideSign: number) => {
    const cw = 0.78;
    const ch = rodY - 0.032;
    const geo = new THREE.PlaneGeometry(cw, ch, 30, 32);
    const attr = geo.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const lx = attr.getX(i);
      const ly = attr.getY(i);
      const vNorm = (ly + ch / 2) / ch;
      const uNorm = lx / cw;
      const pinch = Math.exp(-Math.pow((vNorm - 0.34) / 0.17, 2));
      // Irregular layered multi-frequency pleat drapery (never uniform sine pipes!)
      const pleat =
        Math.sin(uNorm * Math.PI * 6.8 + sideSign * 0.5 + Math.sin(uNorm * 3.1) * 0.65) * (0.068 + (1 - vNorm) * 0.024) +
        Math.sin(uNorm * Math.PI * 13.4 + vNorm * 2.6 + sideSign) * 0.018 +
        Math.cos(uNorm * Math.PI * 4.2 - vNorm * 1.4) * 0.015;
      const gatherShift = sideSign * pinch * 0.14 * (1 - Math.abs(uNorm));
      const gatherScale = 1.0 - pinch * 0.24;
      const puddle = (1 - Math.min(1, vNorm / 0.08)) * 0.038;
      attr.setZ(i, pleat * (1.0 - pinch * 0.22) + puddle);
      attr.setX(i, lx * gatherScale + gatherShift);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats.curtainVelvet);
    const cz = centerZ + sideSign * (winW / 2 + 0.19);
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(rodX - 0.01, ch / 2 + 0.004, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // 10 antique brass hanging rings encircling the rod at the top hem
    for (let r = 0; r < 10; r++) {
      const rz = cz + ((r / 9) - 0.5) * (cw - 0.08);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0048, 8, 18), mats.brass);
      ring.position.set(rodX, rodY, rz);
      g.add(ring);
      reflectiveMeshes.push(ring);
    }

    // Double-strand helically twisted cord wrapping tightly around drape to brass wall hook + paired tassels
    const tieY = ch * 0.34 + 0.004;
    const hookZ = cz + sideSign * 0.31;
    const hookPos = new THREE.Vector3(wallX - 0.02, tieY + 0.04, hookZ);

    const rosette = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.014, 14), mats.brass);
    rosette.rotation.z = Math.PI / 2;
    rosette.position.set(wallX - 0.008, hookPos.y, hookPos.z);
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.068, 10), mats.brass);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(wallX - 0.040, hookPos.y, hookPos.z);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), mats.brass);
    knob.position.set(wallX - 0.074, hookPos.y, hookPos.z);
    g.add(rosette, peg, knob);
    reflectiveMeshes.push(rosette, knob);

    const loopPoints = [
      new THREE.Vector3(wallX - 0.056, hookPos.y - 0.004, hookPos.z),
      new THREE.Vector3(rodX - 0.044, tieY + 0.012, cz + sideSign * 0.24),
      new THREE.Vector3(rodX - 0.082, tieY - 0.012, cz + sideSign * 0.12),
      new THREE.Vector3(rodX - 0.086, tieY - 0.020, cz - sideSign * 0.04),
      new THREE.Vector3(rodX - 0.048, tieY - 0.012, cz - sideSign * 0.19),
      new THREE.Vector3(rodX + 0.056, tieY - 0.004, cz - sideSign * 0.18),
      new THREE.Vector3(rodX + 0.074, tieY + 0.006, cz + sideSign * 0.06),
      new THREE.Vector3(wallX - 0.054, hookPos.y - 0.010, hookPos.z - sideSign * 0.008),
    ];
    const baseLoop = new THREE.CatmullRomCurve3(loopPoints, true);
    const segs = 56;
    const strandPtsA: THREE.Vector3[] = [];
    const strandPtsB: THREE.Vector3[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const p = baseLoop.getPointAt(t);
      const ang = t * Math.PI * 2 * 14;
      const offX = Math.cos(ang) * 0.0055;
      const offY = Math.sin(ang) * 0.0055;
      strandPtsA.push(new THREE.Vector3(p.x + offX, p.y + offY, p.z));
      strandPtsB.push(new THREE.Vector3(p.x - offX, p.y - offY, p.z));
    }
    const cordA = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsA, true), 64, 0.0075, 6, true),
      cordMat,
    );
    const cordB = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsB, true), 64, 0.0075, 6, true),
      cordMat,
    );
    g.add(cordA, cordB);

    for (const [tzOff, tyDrop] of [[-0.025, 0.095], [0.022, 0.135]]) {
      const tAnchorX = rodX - 0.062;
      const tAnchorZ = cz + sideSign * 0.25 + tzOff;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, tyDrop, 6), cordMat);
      stem.position.set(tAnchorX, tieY - tyDrop * 0.5, tAnchorZ);
      const collar = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), cordMat);
      collar.position.set(tAnchorX, tieY - tyDrop, tAnchorZ);
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.024, 0.095, 10), cordMat);
      skirt.position.set(tAnchorX, tieY - tyDrop - 0.052, tAnchorZ);
      g.add(stem, collar, skirt);
    }

    return mesh;
  };

  const curtainL = makeCurtain(-1);
  const curtainR = makeCurtain(1);
  g.add(curtainL, curtainR);

  return { group: g, windowBackdrop, windowRain, curtains: [curtainL, curtainR], reflectiveMeshes };
}

function buildAtmosphere(
  tex: LibraryTexturePack,
  dustCount: number,
  emberCount: number,
  fireAnchor: THREE.Vector3,
  lampAnchor: THREE.Vector3,
): {
  group: THREE.Group;
  dustPoints: THREE.Points;
  dustBasePositions: Float32Array;
  dustPhases: Float32Array;
  emberPoints: THREE.Points;
  emberSeeds: Float32Array;
} {
  const g = new THREE.Group();
  const rng = createRng(2026);

  const dustBasePositions = new Float32Array(dustCount * 3);
  const dustPos = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    const cluster = i % 3;
    let x = 0;
    let y = 0;
    let z = 0;
    if (cluster === 0) {
      x = lampAnchor.x + (rng() - 0.5) * 2.0;
      y = 0.55 + rng() * 1.9;
      z = lampAnchor.z + (rng() - 0.5) * 2.0;
    } else if (cluster === 1) {
      x = fireAnchor.x + rng() * 2.2;
      y = 0.45 + rng() * 2.1;
      z = fireAnchor.z + (rng() - 0.5) * 2.2;
    } else {
      x = (rng() - 0.5) * 5.0;
      y = 0.6 + rng() * 2.4;
      z = (rng() - 0.5) * 4.4;
    }
    dustBasePositions[i * 3] = dustPos[i * 3] = x;
    dustBasePositions[i * 3 + 1] = dustPos[i * 3 + 1] = y;
    dustBasePositions[i * 3 + 2] = dustPos[i * 3 + 2] = z;
    dustPhases[i] = rng() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: tex.dustSprite,
    color: 0xffdfba,
    size: 0.032,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  g.add(dustPoints);

  const emberPos = new Float32Array(emberCount * 3);
  const emberSeeds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    emberSeeds[i] = rng();
    emberPos[i * 3] = fireAnchor.x - 0.12 + (rng() - 0.5) * 0.22;
    emberPos[i * 3 + 1] = 0.24 + rng() * 0.9;
    emberPos[i * 3 + 2] = fireAnchor.z + (rng() - 0.5) * 0.54;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    map: tex.dustSprite,
    color: 0xff9a4d,
    size: 0.022,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  g.add(emberPoints);

  return { group: g, dustPoints, dustBasePositions, dustPhases, emberPoints, emberSeeds };
}

export function buildLibraryRoom(
  tex: LibraryTexturePack,
  models: LoadedModels,
  dustCount: number,
  emberCount: number,
): {
  root: THREE.Group;
  materials: LibraryMaterials;
  rig: AnimatedRig;
  bookcases: Map<BookcaseId, BookcaseHandle>;
  addExtraBookcase: (id: ExtraBookcaseId) => BookcaseHandle;
  removeExtraBookcase: (id: ExtraBookcaseId) => void;
  refreshSpineAtlas: (allBooks: readonly BookRecord[]) => void;
  initialCatalog: { books: BookRecord[]; initialSlots: Map<string, ComputedBookSlot> };
} {
  const mats = createMaterials(tex);
  const root = new THREE.Group();
  const reflectiveMeshes: THREE.Object3D[] = [];
  const initialCatalog = createInitialLibraryCatalog();

  root.add(buildRoomShell(mats, tex));

  const fireplace = buildStoneFireplace(mats, tex, models);
  root.add(fireplace.group);
  reflectiveMeshes.push(...fireplace.reflectiveMeshes);

  // Bookcases spaced slightly further apart so BOTH brass wall sconces beside the painting are 100% clear!
  const leftBookcase = buildBookcase(
    'left',
    mats,
    tex,
    models,
    BOOKCASE_CONFIGS.left.curioSlots,
  );
  leftBookcase.handle.group.position.set(-1.78, 0, -3.14);
  leftBookcase.handle.group.rotation.y = 0.13;
  root.add(leftBookcase.handle.group);
  reflectiveMeshes.push(...leftBookcase.reflectiveMeshes);

  const rightBookcase = buildBookcase(
    'right',
    mats,
    tex,
    models,
    BOOKCASE_CONFIGS.right.curioSlots,
  );
  rightBookcase.handle.group.position.set(1.86, 0, -3.10);
  rightBookcase.handle.group.rotation.y = -0.15;
  root.add(rightBookcase.handle.group);
  reflectiveMeshes.push(...rightBookcase.reflectiveMeshes);

  // Single shared container & single shared spine-label atlas for ALL resting books across both bookcases!
  const sharedBooksContainer = new THREE.Group();
  sharedBooksContainer.name = 'sharedRestingBooks';
  root.add(sharedBooksContainer);

  const atlasBooksInit = initialCatalog.books.filter(
    (b) => b.isFeaturedClassic && b.placement.mode !== 'stacked' && b.placement.mode !== 'display',
  );
  let sharedSpineAtlas: SpineLabelAtlas | null = atlasBooksInit.length > 0 ? buildSpineLabelAtlas(atlasBooksInit, 4) : null;
  let sharedSpineLabelMat = sharedSpineAtlas
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: sharedSpineAtlas.texture,
        emissive: new THREE.Color(0x3b2a10),
        emissiveIntensity: 0.16,
        transparent: true,
        alphaTest: 0.05,
        roughness: 0.44,
        metalness: 0.34,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : null;

  const refreshSpineAtlas = (allBooks: readonly BookRecord[]) => {
    const labeled = allBooks.filter(
      (b) => b.isFeaturedClassic && b.placement.mode !== 'stacked' && b.placement.mode !== 'display',
    );
    const nextAtlas = labeled.length > 0 ? buildSpineLabelAtlas(labeled, 4) : null;
    if (sharedSpineAtlas) sharedSpineAtlas.dispose();
    sharedSpineAtlas = nextAtlas;
    if (nextAtlas) {
      if (!sharedSpineLabelMat) {
        sharedSpineLabelMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: nextAtlas.texture,
          emissive: new THREE.Color(0x3b2a10),
          emissiveIntensity: 0.16,
          transparent: true,
          alphaTest: 0.05,
          roughness: 0.44,
          metalness: 0.34,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
      } else {
        sharedSpineLabelMat.map = nextAtlas.texture;
        sharedSpineLabelMat.needsUpdate = true;
      }
    }
  };

  const sUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const sUnitSpineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true, -Math.PI * 0.48, Math.PI * 0.96);
  const sUnitBandGeo = new THREE.TorusGeometry(0.5, 0.025, 5, 10, Math.PI * 0.9);
  const _sbRootInv = new THREE.Matrix4();
  const _sbCaseMat = new THREE.Matrix4();
  const _sbParent = new THREE.Matrix4();
  const _sbPart = new THREE.Matrix4();
  const _sbFinal = new THREE.Matrix4();
  const _sbPos = new THREE.Vector3();
  const _sbQuat = new THREE.Quaternion();
  const _sbEuler = new THREE.Euler();
  const _sbScl = new THREE.Vector3();
  const _sbPPos = new THREE.Vector3();
  const _sbPQuat = new THREE.Quaternion();
  const _sbPEuler = new THREE.Euler();
  const _sbPScl = new THREE.Vector3();

  const clearSharedBooks = () => {
    while (sharedBooksContainer.children.length > 0) {
      const child = sharedBooksContainer.children[0];
      sharedBooksContainer.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  };

  const bookcaseMap = new Map<BookcaseId, BookcaseHandle>([
    ['left', leftBookcase.handle],
    ['right', rightBookcase.handle],
  ]);

  const rebuildSharedBooks = (
    allBooks: readonly BookRecord[],
    slots: ReadonlyMap<string, ComputedBookSlot>,
    excludeIds: ReadonlySet<string>,
  ) => {
    clearSharedBooks();
    root.updateMatrixWorld(true);
    _sbRootInv.copy(root.matrixWorld).invert();

    const spineBuckets = new Map<number, THREE.BufferGeometry[]>();
    const coverBuckets = new Map<number, THREE.BufferGeometry[]>();
    const paperBucket: THREE.BufferGeometry[] = [];
    const labelBucket: THREE.BufferGeometry[] = [];
    const getBucket = (map: Map<number, THREE.BufferGeometry[]>, idx: number) => {
      let arr = map.get(idx);
      if (!arr) {
        arr = [];
        map.set(idx, arr);
      }
      return arr;
    };

    for (const book of allBooks) {
      if (excludeIds.has(book.id)) continue;
      const b = slots.get(book.id);
      if (!b) continue;
      const bc = bookcaseMap.get(b.bookcaseId);
      if (!bc) continue;
      _sbCaseMat.multiplyMatrices(_sbRootInv, bc.group.matrixWorld);

      const bayCenterX = b.bayIndex === 0 ? -bc.bayOffsetX : bc.bayOffsetX;
      const palIdx = book.binding.paletteIndex % mats.bookSpines.length;

      if (b.mode === 'display') {
        _sbEuler.set(-0.14, b.yawY, 0);
        _sbQuat.setFromEuler(_sbEuler);
        _sbPos.set(bayCenterX + b.x, b.y + b.height / 2, b.z);
        _sbScl.set(b.width, b.height, b.depth);
        _sbParent.compose(_sbPos, _sbQuat, _sbScl);
        _sbParent.premultiply(_sbCaseMat);
        pushTransformedGeo(getBucket(coverBuckets, palIdx), sUnitBoxGeo, _sbParent);
        _sbPQuat.identity();
        _sbPPos.set(-0.46, 0, 0);
        _sbPScl.set(0.08, 1.0, 1.04);
        _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
        _sbFinal.multiplyMatrices(_sbParent, _sbPart);
        pushTransformedGeo(getBucket(spineBuckets, palIdx), sUnitBoxGeo, _sbFinal);
      } else if (b.mode === 'stacked') {
        _sbEuler.set(0, b.yawY, 0);
        _sbQuat.setFromEuler(_sbEuler);
        _sbPos.set(bayCenterX + b.x, b.y + b.height / 2, b.z);
        _sbScl.set(1, 1, 1);
        _sbParent.compose(_sbPos, _sbQuat, _sbScl);
        _sbParent.premultiply(_sbCaseMat);
        _sbPPos.set(0, 0, 0);
        _sbPQuat.identity();
        _sbPScl.set(b.width, b.height, b.depth);
        _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
        _sbFinal.multiplyMatrices(_sbParent, _sbPart);
        pushTransformedGeo(paperBucket, sUnitBoxGeo, _sbFinal);
        for (const cy of [-b.height / 2 + 0.002, b.height / 2 - 0.002]) {
          _sbPPos.set(0, cy, 0);
          _sbPScl.set(b.width + 0.004, 0.004, b.depth + 0.004);
          _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
          _sbFinal.multiplyMatrices(_sbParent, _sbPart);
          pushTransformedGeo(getBucket(coverBuckets, palIdx), sUnitBoxGeo, _sbFinal);
        }
        _sbPEuler.set(0, 0, Math.PI / 2);
        _sbPQuat.setFromEuler(_sbPEuler);
        _sbPPos.set(0, 0, b.depth / 2 - 0.002);
        _sbPScl.set(b.height, b.width + 0.002, Math.min(0.014, b.height * 0.45) * 2);
        _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
        _sbFinal.multiplyMatrices(_sbParent, _sbPart);
        pushTransformedGeo(getBucket(spineBuckets, palIdx), sUnitSpineGeo, _sbFinal);
      } else {
        const liftY = Math.abs(Math.sin(b.tiltZ)) * (b.width * 0.42);
        _sbEuler.set(0, b.yawY, b.tiltZ);
        _sbQuat.setFromEuler(_sbEuler);
        _sbPos.set(bayCenterX + b.x, b.y + liftY, b.z);
        _sbScl.set(1, 1, 1);
        _sbParent.compose(_sbPos, _sbQuat, _sbScl);
        _sbParent.premultiply(_sbCaseMat);

        _sbPPos.set(0, b.height / 2, -0.002);
        _sbPQuat.identity();
        _sbPScl.set(Math.max(0.006, b.width - 0.006), b.height - 0.008, b.depth - 0.008);
        _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
        _sbFinal.multiplyMatrices(_sbParent, _sbPart);
        pushTransformedGeo(paperBucket, sUnitBoxGeo, _sbFinal);

        const cBucket = getBucket(coverBuckets, palIdx);
        for (const sideX of [-b.width / 2 + 0.0019, b.width / 2 - 0.0019]) {
          _sbPPos.set(sideX, b.height / 2, 0);
          _sbPScl.set(0.0038, b.height, b.depth);
          _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
          _sbFinal.multiplyMatrices(_sbParent, _sbPart);
          pushTransformedGeo(cBucket, sUnitBoxGeo, _sbFinal);
        }

        const sBucket = getBucket(spineBuckets, palIdx);
        const curveDepth = Math.min(0.014, b.width * 0.36);
        _sbPPos.set(0, b.height / 2, b.depth / 2 - 0.003);
        _sbPScl.set(b.width, b.height, curveDepth * 2);
        _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
        _sbFinal.multiplyMatrices(_sbParent, _sbPart);
        pushTransformedGeo(sBucket, sUnitSpineGeo, _sbFinal);

        if (book.binding.hasRaisedBands && b.width > 0.024) {
          _sbPEuler.set(Math.PI / 2, 0, -Math.PI * 0.45);
          _sbPQuat.setFromEuler(_sbPEuler);
          for (const fy of [0.22, 0.40, 0.62, 0.80]) {
            _sbPPos.set(0, b.height * fy, b.depth / 2 - 0.003);
            _sbPScl.set(b.width * 1.02, curveDepth * 2.15, 0.65);
            _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
            _sbFinal.multiplyMatrices(_sbParent, _sbPart);
            pushTransformedGeo(sBucket, sUnitBandGeo, _sbFinal);
          }
        }

        if (sharedSpineAtlas && sharedSpineLabelMat) {
          const rect = sharedSpineAtlas.uvRects.get(book.id);
          if (rect) {
            const strip = new THREE.PlaneGeometry(b.width * 0.94, b.height * 0.88);
            const uv = strip.attributes.uv;
            for (let i = 0; i < uv.count; i++) {
              const u = rect.u0 + uv.getX(i) * (rect.u1 - rect.u0);
              const v = rect.v0 + uv.getY(i) * (rect.v1 - rect.v0);
              uv.setXY(i, u, v);
            }
            uv.needsUpdate = true;
            _sbPPos.set(0, b.height / 2, b.depth / 2 - 0.002 + curveDepth + 0.0022);
            _sbPQuat.identity();
            _sbPScl.set(1, 1, 1);
            _sbPart.compose(_sbPPos, _sbPQuat, _sbPScl);
            _sbFinal.multiplyMatrices(_sbParent, _sbPart);
            strip.applyMatrix4(_sbFinal);
            const nonIdx = strip.index ? strip.toNonIndexed() : strip.clone();
            strip.dispose();
            labelBucket.push(nonIdx);
          }
        }
      }
    }

    const mergedPaper = safeMerge(paperBucket);
    if (mergedPaper) {
      const pm = new THREE.Mesh(mergedPaper, mats.bookPaperEdge);
      pm.receiveShadow = true;
      sharedBooksContainer.add(pm);
    }
    for (const [palIdx, arr] of coverBuckets) {
      const merged = safeMerge(arr);
      if (merged) {
        const cm = new THREE.Mesh(merged, mats.bookCovers[palIdx]);
        cm.receiveShadow = true;
        sharedBooksContainer.add(cm);
      }
    }
    for (const [palIdx, arr] of spineBuckets) {
      const merged = safeMerge(arr);
      if (merged) {
        const sm = new THREE.Mesh(merged, mats.bookSpines[palIdx]);
        sm.receiveShadow = true;
        sharedBooksContainer.add(sm);
      }
    }
    if (sharedSpineLabelMat && labelBucket.length > 0) {
      const mergedLabels = safeMerge(labelBucket);
      if (mergedLabels) {
        const lm = new THREE.Mesh(mergedLabels, sharedSpineLabelMat);
        lm.renderOrder = 1;
        sharedBooksContainer.add(lm);
      }
    }

    for (const arr of spineBuckets.values()) arr.forEach((geo) => geo.dispose());
    for (const arr of coverBuckets.values()) arr.forEach((geo) => geo.dispose());
    paperBucket.forEach((geo) => geo.dispose());
    labelBucket.forEach((geo) => geo.dispose());
  };

  leftBookcase.handle.rebuildBooks = rebuildSharedBooks;
  rightBookcase.handle.rebuildBooks = rebuildSharedBooks;
  rebuildSharedBooks(initialCatalog.books, initialCatalog.initialSlots, new Set());

  const extraSconceFlames = new Map<ExtraBookcaseId, THREE.ShaderMaterial>();

  const addExtraBookcase = (id: ExtraBookcaseId): BookcaseHandle => {
    const existing = bookcaseMap.get(id);
    if (existing) return existing;
    const spot = EXTRA_BOOKCASE_SPOTS[id];
    const built = buildBookcase(id, mats, tex, models, BOOKCASE_CONFIGS[id].curioSlots);
    built.handle.group.position.set(spot.position.x, spot.position.y, spot.position.z);
    built.handle.group.rotation.y = spot.rotationY;
    built.handle.rebuildBooks = rebuildSharedBooks;

    // Dedicated brass wall candle sconce + subtle warm light illuminating ONLY this extra bookcase
    const sconce = new THREE.Group();
    sconce.name = `extra-sconce-${id}`;
    sconce.position.set(0, 2.94, -0.22);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.014, 18), mats.brass);
    plate.rotation.x = Math.PI / 2;
    sconce.add(plate);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0.01),
      new THREE.Vector3(0, -0.08, 0.14),
      new THREE.Vector3(0, -0.02, 0.25),
      new THREE.Vector3(0, 0.04, 0.26),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 18, 0.010, 8, false), mats.brass);
    sconce.add(arm);

    const bobeche = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.022, 0.020, 16), mats.brass);
    bobeche.position.set(0, 0.05, 0.26);
    sconce.add(bobeche);

    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.18, 10), mats.wax);
    candle.position.set(0, 0.145, 0.26);
    sconce.add(candle);

    const flameMat = createCandleFlameMaterial(id === 'extra-1' ? 14.3 : 21.7);
    extraSconceFlames.set(id, flameMat);
    painting.candleFlames.push(flameMat);

    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.038, 0.080), flameMat);
    f1.position.set(0, 0.27, 0.26);
    const f2 = f1.clone();
    f2.rotation.y = Math.PI / 2;
    sconce.add(f1, f2);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.softGlow,
        color: 0xffc67d,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.position.set(0, 0.275, 0.26);
    glow.scale.set(0.28, 0.28, 1);
    sconce.add(glow);

    const extraLight = new THREE.PointLight(0xffdf8d, 6.2, 4.2, 1.8);
    extraLight.position.set(0, -0.18, 0.78);
    extraLight.castShadow = false;
    sconce.add(extraLight);

    // Dedicated local shelf wash light that exists only when this extra bookcase is built
    const shelfWashLight = new THREE.PointLight(0xffe0a2, 4.6, 3.2, 1.7);
    shelfWashLight.name = `extra-shelf-wash-${id}`;
    shelfWashLight.position.set(0, 1.45, 0.72);
    shelfWashLight.castShadow = false;
    built.handle.group.add(shelfWashLight);

    built.handle.group.add(sconce);

    root.add(built.handle.group);
    bookcaseMap.set(id, built.handle);
    return built.handle;
  };

  const removeExtraBookcase = (id: ExtraBookcaseId): void => {
    const handle = bookcaseMap.get(id);
    if (!handle) return;
    const flameMat = extraSconceFlames.get(id);
    if (flameMat) {
      const idx = painting.candleFlames.indexOf(flameMat);
      if (idx !== -1) painting.candleFlames.splice(idx, 1);
      flameMat.dispose();
      extraSconceFlames.delete(id);
    }
    root.remove(handle.group);
    handle.group.traverse((obj) => {
      if ((obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) && obj.geometry) {
        obj.geometry.dispose();
      }
      if (obj instanceof THREE.Sprite && obj.material) {
        obj.material.dispose();
      }
    });
    handle.dispose();
    bookcaseMap.delete(id);
  };

  const painting = buildPaintingAndSconces(mats, tex, models);
  root.add(painting.group);
  reflectiveMeshes.push(...painting.reflectiveMeshes);

  const sofaAndLamp = buildSofaAndLamp(mats, tex, models);
  root.add(sofaAndLamp.group);
  reflectiveMeshes.push(...sofaAndLamp.reflectiveMeshes);

  const table = buildSideTable(mats, tex);
  root.add(table.group);
  reflectiveMeshes.push(...table.reflectiveMeshes);

  const win = buildWindowAndCurtains(mats);
  root.add(win.group);
  reflectiveMeshes.push(...win.reflectiveMeshes);

  const atmosphere = buildAtmosphere(tex, dustCount, emberCount, fireplace.fireAnchor, sofaAndLamp.lampAnchor);
  root.add(atmosphere.group);

  // Zero-visual-change static batching: merge opaque static meshes while keeping interactive book container separate
  const excludeObjects = new Set<THREE.Object3D>([
    ...win.curtains,
    ...reflectiveMeshes,
    atmosphere.group,
    sharedBooksContainer,
    leftBookcase.handle.booksContainer,
    rightBookcase.handle.booksContainer,
  ].filter(Boolean));
  mergeStaticRoomMeshes(root, excludeObjects);

  const baseDispose = mats.dispose;
  mats.dispose = () => {
    clearSharedBooks();
    sUnitBoxGeo.dispose();
    sUnitSpineGeo.dispose();
    sUnitBandGeo.dispose();
    sharedSpineAtlas?.dispose();
    sharedSpineLabelMat?.dispose();
    table.disposables.forEach((fn) => fn());
    baseDispose();
  };

  return {
    root,
    materials: mats,
    bookcases: bookcaseMap,
    addExtraBookcase,
    removeExtraBookcase,
    refreshSpineAtlas,
    initialCatalog,
    rig: {
      fireFlames: fireplace.fireFlames,
      candleFlames: [...fireplace.candleFlames, ...painting.candleFlames],
      emberShader: fireplace.emberShader,
      emberBedShader: fireplace.emberBedShader,
      windowBackdrop: win.windowBackdrop,
      windowRain: win.windowRain,
      steamMaterials: table.steamMaterials,
      curtains: win.curtains,
      dustPoints: atmosphere.dustPoints,
      dustBasePositions: atmosphere.dustBasePositions,
      dustPhases: atmosphere.dustPhases,
      emberPoints: atmosphere.emberPoints,
      emberSeeds: atmosphere.emberSeeds,
      fireLightAnchor: fireplace.fireAnchor,
      lampLightAnchor: sofaAndLamp.lampAnchor,
      reflectiveMeshes,
    },
  };
}

function flipNonIndexedWinding(geo: THREE.BufferGeometry): void {
  const names = Object.keys(geo.attributes);
  for (const name of names) {
    const attr = geo.getAttribute(name);
    if (!attr) continue;
    const itemSize = attr.itemSize;
    for (let i = 0; i < attr.count; i += 3) {
      for (let c = 0; c < itemSize; c++) {
        const tmp = attr.array[(i + 1) * itemSize + c];
        attr.array[(i + 1) * itemSize + c] = attr.array[(i + 2) * itemSize + c];
        attr.array[(i + 2) * itemSize + c] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Merges static opaque meshes sharing the exact same material, shadow flags, renderOrder,
 * and vertex attribute layout into single draw calls with zero visual difference.
 */
function mergeStaticRoomMeshes(root: THREE.Group, exclude: Set<THREE.Object3D>): void {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();

  const isExcluded = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (exclude.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    meshes: THREE.Mesh[];
  }
  const buckets = new Map<string, Bucket>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (obj instanceof THREE.SkinnedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (isExcluded(obj)) return;
    const mat = obj.material;
    if (mat instanceof THREE.ShaderMaterial) return;
    if (mat.transparent) return;
    if (!obj.visible) return;
    const geo = obj.geometry;
    if (!geo || !geo.attributes.position) return;

    const attrKeys = Object.keys(geo.attributes).sort().join(',');
    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}|${attrKeys}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        material: mat,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        meshes: [],
      };
      buckets.set(key, b);
    }
    b.meshes.push(obj);
  });

  const mergedGroup = new THREE.Group();
  mergedGroup.name = 'mergedStaticRoom';
  const relMatrix = new THREE.Matrix4();

  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.meshes) {
      const gClone = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMatrix.multiplyMatrices(rootInv, m.matrixWorld);
      gClone.applyMatrix4(relMatrix);
      if (relMatrix.determinant() < 0) {
        flipNonIndexedWinding(gClone);
      }
      geos.push(gClone);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;

    const batchMesh = new THREE.Mesh(merged, b.material);
    batchMesh.castShadow = b.castShadow;
    batchMesh.receiveShadow = b.receiveShadow;
    batchMesh.renderOrder = b.renderOrder;
    batchMesh.frustumCulled = true;
    mergedGroup.add(batchMesh);

    for (const m of b.meshes) {
      m.parent?.remove(m);
    }
  }

  root.add(mergedGroup);
}
