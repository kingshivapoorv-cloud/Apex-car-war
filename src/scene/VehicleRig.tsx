import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { useFrame } from '@react-three/fiber';
import type { AeroKitId, ModelAlignConfig, PaintProfile, RimFinishId } from '../store/gameStore';
import {
  applyProfileToNodeMaterial,
  createCarbonFiberMaterial,
  createCarPaintNodeMaterial,
  createChromeMaterial,
  createEnemyMeltNodeMaterial,
  createSmokedGlassMaterial,
  createTrimCarbonMaterial,
  getContactShadowTexture,
  getHeadlightConeTexture,
  getUnderglowTexture,
  RIM_FINISHES,
  type EnemyMeltMaterialHandle,
} from '../engine/paintSystem';
import { getPlayerEvolution, MUTATION_TIERS } from '../engine/combatSystem';

const TARGET_CAR_LENGTH = 4.65;
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
export const CAR_GLB_URL =
  'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/car.glb';

export type MaterialCategory = 'BodyPaint' | 'DarkGlass' | 'TrimCarbon' | 'EmissiveLights';

export interface MergedWheelTemplate {
  label: 'FL' | 'FR' | 'RL' | 'RR';
  tireGeometry: THREE.BufferGeometry | null;
  caliperGeometry: THREE.BufferGeometry | null;
  center: THREE.Vector3;
  isFront: boolean;
  isLeft: boolean;
  tireCount: number;
  caliperCount: number;
}

export type SubMeshZone =
  | 'FrontBumper'
  | 'Hood'
  | 'LeftDoor'
  | 'RightDoor'
  | 'RearDeck'
  | 'Roof'
  | 'Wheels';

export interface SubMeshClusterEntry {
  name: string;
  center: [number, number, number];
  size: [number, number, number];
  materialName: string;
}

export type SubMeshClusterMap = Record<SubMeshZone, SubMeshClusterEntry[]>;

export interface MergedCarTemplate {
  categories: Record<MaterialCategory, THREE.BufferGeometry | null>;
  wheels: MergedWheelTemplate[]; // max 4 merged wheel groups
  fastWheelGeo: THREE.BufferGeometry; // low-tri matching cylinder for non-boss minion pools
  clusterMap: SubMeshClusterMap; // pre-indexed for Sprint 2 physical part destruction
  isFallback: boolean;
}

function normalizeGeoForMerge(raw: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const g = raw.clone();
  if (!g.index) {
    const count = g.attributes.position.count;
    const idx = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.applyMatrix4(matrix);
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const posCount = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMergeList(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of list) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idx = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of list) {
    const pArr = g.attributes.position.array as Float32Array;
    const nArr = g.attributes.normal.array as Float32Array;
    const uArr = g.attributes.uv.array as Float32Array;
    const vCount = g.attributes.position.count;
    pos.set(pArr, vOffset * 3);
    norm.set(nArr, vOffset * 3);
    uv.set(uArr, vOffset * 2);

    if (g.index) {
      const sIdx = g.index.array;
      for (let k = 0; k < sIdx.length; k++) {
        idx[iOffset + k] = sIdx[k] + vOffset;
      }
      iOffset += sIdx.length;
    } else {
      for (let k = 0; k < vCount; k++) {
        idx[iOffset + k] = k + vOffset;
      }
      iOffset += vCount;
    }
    vOffset += vCount;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeBoundingSphere();
  return merged;
}

function buildFastWheelGeometry(radius = 0.35, width = 0.28): THREE.BufferGeometry {
  const ident = new THREE.Matrix4();
  const tire = new THREE.CylinderGeometry(radius, radius, width, 16);
  tire.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.02, 12);
  rim.rotateZ(Math.PI / 2);
  const geo = safeMergeList([normalizeGeoForMerge(tire, ident), normalizeGeoForMerge(rim, ident)])!;
  tire.dispose();
  rim.dispose();
  return geo;
}

function isHiddenInteriorOrEngineMesh(mesh: THREE.Mesh): boolean {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = (mat?.name || '').toLowerCase();
  if (!matName) return false;
  return (
    matName.startsWith('int_plastic') ||
    matName.startsWith('int_leather') ||
    matName.startsWith('int_1leather') ||
    matName.startsWith('int_metal') ||
    matName.startsWith('engine_') ||
    matName === 'intake' ||
    matName === 'grid' ||
    matName === 'gird_2' ||
    matName.startsWith('logo')
  );
}

function classifyMeshCategory(mesh: THREE.Mesh): MaterialCategory {
  const name = (mesh.name || '').toLowerCase();
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = (mat?.name || '').toLowerCase();

  if (
    matName.includes('glass') ||
    matName.includes('window') ||
    matName.includes('wind_') ||
    name.includes('glass') ||
    name.includes('windshield') ||
    name.includes('window')
  ) {
    return 'DarkGlass';
  }
  if (
    matName.includes('r_light') ||
    matName.includes('f_turn') ||
    matName.includes('int_light') ||
    matName.includes('shikuodeng') ||
    matName.includes('lamp') ||
    matName.includes('emissive') ||
    name.includes('headlight') ||
    name.includes('taillight') ||
    name.includes('brakelight') ||
    name.includes('drl')
  ) {
    return 'EmissiveLights';
  }
  if (
    matName.includes('car_paint') ||
    matName.includes('paint') ||
    matName.includes('body_paint') ||
    matName.includes('exterior') ||
    name.includes('body') ||
    name.includes('chassis') ||
    name.includes('hood') ||
    name.includes('door') ||
    name.includes('bumper') ||
    name.includes('fender') ||
    name.includes('roof') ||
    name.includes('panel')
  ) {
    return 'BodyPaint';
  }
  return 'TrimCarbon';
}

function disposeGltfResources(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      materials.add(m);
      for (const val of Object.values(m)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          textures.add(val as THREE.Texture);
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

function buildMergedTemplateFromGltf(root: THREE.Group): MergedCarTemplate {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxHoriz = Math.max(size.x, size.z, 0.001);
  const scale = TARGET_CAR_LENGTH / maxHoriz;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= scaledBox.min.y;
  root.updateMatrixWorld(true);

  // Inverse root matrix so every cloned geometry is baked into exact normalized car-local space
  const invRootMat = root.matrixWorld.clone().invert();

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
  });

  const NON_WHEEL_EXCLUDE_RE =
    /(steering|steer|interior|int_|cabin|dash|seat|mirror|lamp|light|frame|fender|bumper|glass|window|door|hood|roof|logo|intake|exhaust|engine)/i;
  const WHEEL_NAME_RE =
    /(^|[^a-z])(wheel|tire|tyre|rim|alloy|caliper|brake|disc|rotor|hub|front_l|front_r|rear_l|rear_r|fl|fr|rl|rr)([^a-z]|$)/i;
  const WHEEL_MAT_RE = /(tire|tyre|rim|wheel_black|caliper|brake|disc|rotor|alloy)/i;
  const CALIPER_RE = /(caliper|brake)/i;
  const SPIN_DISC_RE = /(disc|rotor)/i;

  interface ExtractedLocalMesh {
    mesh: THREE.Mesh;
    geom: THREE.BufferGeometry;
    cx: number;
    cy: number;
    cz: number;
    sx: number;
    sy: number;
    sz: number;
    isCaliper: boolean;
    matName: string;
  }

  const bucketLabels: Array<'FL' | 'FR' | 'RL' | 'RR'> = ['FL', 'FR', 'RL', 'RR'];
  const tireBuckets: ExtractedLocalMesh[][] = [[], [], [], []];
  const caliperBuckets: ExtractedLocalMesh[][] = [[], [], [], []];
  const wheelMeshes = new Set<THREE.Mesh>();

  const clusterMap: SubMeshClusterMap = {
    FrontBumper: [],
    Hood: [],
    LeftDoor: [],
    RightDoor: [],
    RearDeck: [],
    Roof: [],
    Wheels: [],
  };

  for (const m of meshes) {
    if (isHiddenInteriorOrEngineMesh(m)) continue;

    const name = m.name || '';
    const parentName = m.parent?.name || '';
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const matName = (mat?.name || '').toLowerCase();
    const combinedLabel = `${name} ${parentName} ${matName}`;

    // Transform geometry into exact normalized car-local coordinates before classification
    const localMat = invRootMat.clone().multiply(m.matrixWorld);
    const localGeom = normalizeGeoForMerge(m.geometry, localMat);
    localGeom.computeBoundingBox();
    const lBox = localGeom.boundingBox!;
    const lCenter = new THREE.Vector3();
    const lSize = new THREE.Vector3();
    lBox.getCenter(lCenter);
    lBox.getSize(lSize);
    const { x: cx, y: cy, z: cz } = lCenter;
    const { x: sx, y: sy, z: sz } = lSize;
    const maxDim = Math.max(sx, sy, sz);

    const excluded = NON_WHEEL_EXCLUDE_RE.test(combinedLabel);
    const inWheelWellZone =
      cy < 0.72 &&
      Math.abs(cx) > 0.55 &&
      Math.abs(cz) > 0.85 &&
      Math.abs(cz) < 1.85;

    const nameMatched =
      !excluded &&
      inWheelWellZone &&
      (WHEEL_NAME_RE.test(name) || WHEEL_NAME_RE.test(parentName) || WHEEL_MAT_RE.test(matName)) &&
      maxDim < 1.05;

    const spatialMatched =
      !excluded &&
      inWheelWellZone &&
      sx < 0.65 &&
      sy < 0.95 &&
      sz < 0.95;

    const entry: SubMeshClusterEntry = {
      name: name || 'part',
      center: [cx, cy, cz],
      size: [sx, sy, sz],
      materialName: mat?.name || '',
    };

    if (nameMatched || spatialMatched) {
      wheelMeshes.add(m);
      clusterMap.Wheels.push(entry);

      const isFront = cz >= 0;
      const isLeft = cx >= 0;
      const idx = (isFront ? 0 : 2) + (isLeft ? 0 : 1);

      const isCaliper = CALIPER_RE.test(combinedLabel) && !SPIN_DISC_RE.test(combinedLabel);

      const record: ExtractedLocalMesh = {
        mesh: m,
        geom: localGeom,
        cx,
        cy,
        cz,
        sx,
        sy,
        sz,
        isCaliper,
        matName,
      };
      if (isCaliper) {
        caliperBuckets[idx].push(record);
      } else {
        tireBuckets[idx].push(record);
      }
      continue;
    }

    // Drop stray non-wheel disc_ parts from static body merge
    if (matName.startsWith('disc_')) {
      localGeom.dispose();
      continue;
    }

    localGeom.dispose();

    if (cz > 1.55) {
      clusterMap.FrontBumper.push(entry);
    } else if (cz > 0.45 && cy < 0.92) {
      clusterMap.Hood.push(entry);
    } else if (cz < -0.75) {
      clusterMap.RearDeck.push(entry);
    } else if (cy > 0.88) {
      clusterMap.Roof.push(entry);
    } else if (cx >= 0) {
      clusterMap.LeftDoor.push(entry);
    } else {
      clusterMap.RightDoor.push(entry);
    }
  }

  const catLists: Record<MaterialCategory, THREE.BufferGeometry[]> = {
    BodyPaint: [],
    DarkGlass: [],
    TrimCarbon: [],
    EmissiveLights: [],
  };

  for (const m of meshes) {
    if (wheelMeshes.has(m) || isHiddenInteriorOrEngineMesh(m)) continue;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const matName = (mat?.name || '').toLowerCase();
    if (matName.startsWith('disc_')) continue;
    const cat = classifyMeshCategory(m);
    const localMat = invRootMat.clone().multiply(m.matrixWorld);
    catLists[cat].push(normalizeGeoForMerge(m.geometry, localMat));
  }

  if (catLists.BodyPaint.length === 0 && catLists.TrimCarbon.length > 0) {
    let bestIdx = 0;
    let maxVerts = 0;
    catLists.TrimCarbon.forEach((g, idx) => {
      if (g.attributes.position.count > maxVerts) {
        maxVerts = g.attributes.position.count;
        bestIdx = idx;
      }
    });
    catLists.BodyPaint.push(catLists.TrimCarbon.splice(bestIdx, 1)[0]);
  }

  // Mathematical recentering per corner bucket (prioritizing tire/rim meshes for exact hub center)
  const mergedWheelMap: Array<MergedWheelTemplate | null> = [null, null, null, null];
  for (let idx = 0; idx < 4; idx++) {
    const tList = tireBuckets[idx];
    const cList = caliperBuckets[idx];
    if (tList.length === 0 && cList.length === 0) continue;

    const hubSource = tList.length > 0 ? tList : cList;
    const hubBox = new THREE.Box3();
    for (const item of hubSource) {
      item.geom.computeBoundingBox();
      if (item.geom.boundingBox) hubBox.union(item.geom.boundingBox);
    }
    const wCenter = new THREE.Vector3();
    hubBox.getCenter(wCenter);

    const recenteredTires = tList.map((item) => {
      item.geom.translate(-wCenter.x, -wCenter.y, -wCenter.z);
      return item.geom;
    });
    const recenteredCalipers = cList.map((item) => {
      item.geom.translate(-wCenter.x, -wCenter.y, -wCenter.z);
      return item.geom;
    });

    mergedWheelMap[idx] = {
      label: bucketLabels[idx],
      tireGeometry: safeMergeList(recenteredTires),
      caliperGeometry: safeMergeList(recenteredCalipers),
      center: wCenter,
      isFront: idx < 2,
      isLeft: idx % 2 === 0,
      tireCount: tList.length,
      caliperCount: cList.length,
    };
  }

  // Fail-safe: if either front bucket (FL=0, FR=1) found 0 meshes, mirror detected rear wheel to front X/Z
  const mirrorWheelToFront = (frontIdx: 0 | 1, rearIdx: 2 | 3) => {
    if (mergedWheelMap[frontIdx]) return;
    const donor = mergedWheelMap[rearIdx] ?? mergedWheelMap[rearIdx === 2 ? 3 : 2];
    if (!donor) return;
    const isLeft = frontIdx === 0;
    const mirroredX = isLeft ? Math.abs(donor.center.x) : -Math.abs(donor.center.x);
    const mirroredZ = Math.abs(donor.center.z);
    mergedWheelMap[frontIdx] = {
      label: bucketLabels[frontIdx],
      tireGeometry: donor.tireGeometry ? donor.tireGeometry.clone() : null,
      caliperGeometry: donor.caliperGeometry ? donor.caliperGeometry.clone() : null,
      center: new THREE.Vector3(mirroredX, donor.center.y, mirroredZ),
      isFront: true,
      isLeft,
      tireCount: donor.tireCount,
      caliperCount: donor.caliperCount,
    };
    console.warn(
      `[ApexWheelRig] Fail-safe mirrored ${donor.label} geometry to missing ${bucketLabels[frontIdx]} at (${mirroredX.toFixed(3)}, ${donor.center.y.toFixed(3)}, ${mirroredZ.toFixed(3)})`
    );
  };
  mirrorWheelToFront(0, 2);
  mirrorWheelToFront(1, 3);

  const mergedWheels: MergedWheelTemplate[] = mergedWheelMap.filter(
    (w): w is MergedWheelTemplate => w !== null
  );

  // One-time verification log of the 4 wheel bucket counts & hub centers
  console.info(
    '[ApexWheelRig] Extracted car.glb wheels:',
    mergedWheels.map((w) => ({
      bucket: w.label,
      tireMeshes: w.tireCount,
      caliperMeshes: w.caliperCount,
      hub: [
        Number(w.center.x.toFixed(3)),
        Number(w.center.y.toFixed(3)),
        Number(w.center.z.toFixed(3)),
      ],
    }))
  );

  disposeGltfResources(root);

  return {
    categories: {
      BodyPaint: safeMergeList(catLists.BodyPaint),
      DarkGlass: safeMergeList(catLists.DarkGlass),
      TrimCarbon: safeMergeList(catLists.TrimCarbon),
      EmissiveLights: safeMergeList(catLists.EmissiveLights),
    },
    wheels: mergedWheels,
    fastWheelGeo: buildFastWheelGeometry(0.35, 0.28),
    clusterMap,
    isFallback: false,
  };
}

// Emergency CDN failure fallback ONLY (normal operation always clones car.glb!)
export function buildProceduralMergedTemplate(): MergedCarTemplate {
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-2.3, 0.24);
  sideProfile.lineTo(2.22, 0.2);
  sideProfile.quadraticCurveTo(2.34, 0.34, 2.26, 0.48);
  sideProfile.quadraticCurveTo(1.75, 0.66, 1.05, 0.74);
  sideProfile.lineTo(0.3, 1.02);
  sideProfile.quadraticCurveTo(-0.38, 1.06, -1.04, 0.94);
  sideProfile.lineTo(-1.82, 0.84);
  sideProfile.lineTo(-2.28, 0.82);
  sideProfile.lineTo(-2.34, 0.46);
  sideProfile.closePath();

  const bodyHull = new THREE.ExtrudeGeometry(sideProfile, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 14,
  });
  bodyHull.translate(0, 0, -0.86);
  bodyHull.rotateY(-Math.PI / 2);

  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.18, 0.9);
  canopyShape.lineTo(1.16, 0.72);
  canopyShape.lineTo(0.36, 1.24);
  canopyShape.quadraticCurveTo(-0.34, 1.3, -1.04, 1.09);
  canopyShape.closePath();

  const canopyGlass = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 12,
  });
  canopyGlass.translate(0, 0, -0.78);
  canopyGlass.rotateY(-Math.PI / 2);

  const ident = new THREE.Matrix4();
  const trimParts: THREE.BufferGeometry[] = [];
  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    trimParts.push(normalizeGeoForMerge(b, m));
    b.dispose();
  };
  addBox(0.16, 0.32, 0.92, 0.98, 0.56, -0.32);
  addBox(0.16, 0.32, 0.92, -0.98, 0.56, -0.32);
  addBox(1.76, 0.18, 0.32, 0, 0.28, -2.28);

  const fastWheel = buildFastWheelGeometry(0.36, 0.28);
  const wheelDefs: Array<[number, number, number, boolean, boolean]> = [
    [0.91, 0.36, 1.38, true, true],
    [-0.91, 0.36, 1.38, true, false],
    [0.95, 0.36, -1.34, false, true],
    [-0.95, 0.36, -1.34, false, false],
  ];

  const hlParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.64, 0.64]) {
    const blade = new THREE.BoxGeometry(0.46, 0.065, 0.14);
    hlParts.push(normalizeGeoForMerge(blade, new THREE.Matrix4().makeTranslation(sx, 0.52, 2.24)));
    blade.dispose();
  }

  return {
    categories: {
      BodyPaint: safeMergeList([normalizeGeoForMerge(bodyHull, ident)]),
      DarkGlass: safeMergeList([normalizeGeoForMerge(canopyGlass, ident)]),
      TrimCarbon: safeMergeList(trimParts),
      EmissiveLights: safeMergeList(hlParts),
    },
    wheels: wheelDefs.map(([x, y, z, isFront, isLeft]) => ({
      label: isFront ? (isLeft ? 'FL' : 'FR') : (isLeft ? 'RL' : 'RR'),
      tireGeometry: fastWheel,
      caliperGeometry: null,
      center: new THREE.Vector3(x, y, z),
      isFront,
      isLeft,
      tireCount: 1,
      caliperCount: 0,
    })),
    fastWheelGeo: fastWheel,
    clusterMap: {
      FrontBumper: [], Hood: [], LeftDoor: [], RightDoor: [], RearDeck: [], Roof: [], Wheels: [],
    },
    isFallback: true,
  };
}

let cachedCarPromise: Promise<MergedCarTemplate> | null = null;

export function loadMergedCarTemplateOnce(): Promise<MergedCarTemplate> {
  if (cachedCarPromise) return cachedCarPromise;
  const promise = new Promise<MergedCarTemplate>((resolve) => {
    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_DECODER_PATH);
    loader.setDRACOLoader(draco);
    loader.load(
      CAR_GLB_URL,
      (gltf) => {
        draco.dispose();
        try {
          resolve(buildMergedTemplateFromGltf(gltf.scene));
        } catch {
          resolve(buildProceduralMergedTemplate());
        }
      },
      undefined,
      () => {
        draco.dispose();
        resolve(buildProceduralMergedTemplate());
      }
    );
  });
  cachedCarPromise = promise;
  return promise;
}

export interface VehicleRigProps {
  paint: PaintProfile;
  aeroKit: AeroKitId;
  rimFinish: RimFinishId;
  underglowEnabled?: boolean;
  underglowColor?: string;
  enableVelocityBands?: boolean;
  modelAlign?: ModelAlignConfig;
  carTemplate: MergedCarTemplate;
  isPlayer?: boolean;
  isEnemy?: boolean;
  isBoss?: boolean;
  mutationTier?: number; // 0..10 for enemies
  playerLevel?: number; // 1..100 for player live chassis evolution
  shieldActive?: boolean;
  brakingRef?: { current: boolean };
  nitroActiveRef?: { current: boolean };
  wheelSpinRef?: { current: number };
  steeringAngleRef?: { current: number };
  shieldActiveRef?: { current: boolean };
  turretYawRef?: { current: number };
  turretPitchRef?: { current: number };
  muzzleFlashRef?: { current: number };
  barrelSpinRef?: { current: number };
  activeWeaponRef?: { current: 'vulcan' | 'missile' | 'laser' | 'shock' };
  missilePodRef?: { current: number };
  // Enemy Sprint 2 destruction & status refs (zero React re-renders!)
  burstTiresRef?: { current: { FL: boolean; FR: boolean; RL: boolean; RR: boolean } };
  stunTimerRef?: { current: number };
  meltTargetRef?: { current: { x: number; y: number; z: number; intensity: number; scorch: number } };
  interceptorActive?: boolean;
}

export function VehicleRig({
  paint,
  aeroKit,
  rimFinish,
  underglowEnabled = false,
  underglowColor = '#00E5FF',
  enableVelocityBands = true,
  modelAlign,
  carTemplate,
  isPlayer = false,
  isEnemy = false,
  isBoss = false,
  mutationTier = 0,
  playerLevel = 1,
  shieldActive = false,
  brakingRef,
  nitroActiveRef,
  wheelSpinRef,
  steeringAngleRef,
  shieldActiveRef,
  turretYawRef,
  turretPitchRef,
  muzzleFlashRef,
  barrelSpinRef,
  activeWeaponRef,
  missilePodRef,
  burstTiresRef,
  stunTimerRef,
  meltTargetRef,
  interceptorActive = false,
}: VehicleRigProps) {
  const wheelPivotRefs = useRef<Array<THREE.Group | null>>([]);
  const wheelSpinRefs = useRef<Array<THREE.Group | null>>([]);
  const wheelOuterRefs = useRef<Array<THREE.Mesh | null>>([]);
  const taillightMatRef = useRef<THREE.MeshStandardNodeMaterial>(null);
  const spotTargetLRef = useRef<THREE.Object3D>(null);
  const spotTargetRRef = useRef<THREE.Object3D>(null);
  const spotLRef = useRef<THREE.SpotLight>(null);
  const spotRRef = useRef<THREE.SpotLight>(null);
  const flameLRef = useRef<THREE.Mesh>(null);
  const flameRRef = useRef<THREE.Mesh>(null);
  const shieldMeshRef = useRef<THREE.Mesh>(null);
  const droneGroupRef = useRef<THREE.Group>(null);
  const wingLRef = useRef<THREE.Mesh>(null);
  const wingRRef = useRef<THREE.Mesh>(null);
  const auraRingRef = useRef<THREE.Mesh>(null);
  const turretYawGroupRef = useRef<THREE.Group>(null);
  const turretPitchGroupRef = useRef<THREE.Group>(null);
  const barrelSpinLRef = useRef<THREE.Group>(null);
  const barrelSpinRRef = useRef<THREE.Group>(null);
  const missilePodLRef = useRef<THREE.Group>(null);
  const missilePodRRef = useRef<THREE.Group>(null);
  const teslaEmitterRef = useRef<THREE.Group>(null);
  const stunBandsRef = useRef<THREE.Group>(null);
  const muzzleLRef = useRef<THREE.Mesh>(null);
  const muzzleRRef = useRef<THREE.Mesh>(null);
  const meltHandleRef = useRef<EnemyMeltMaterialHandle | null>(null);

  const tierSpec = isEnemy
    ? MUTATION_TIERS[Math.max(0, Math.min(MUTATION_TIERS.length - 1, mutationTier))]
    : null;
  const playerEvo = isPlayer ? getPlayerEvolution(playerLevel) : null;
  const accentHex = tierSpec ? tierSpec.accentHex : playerEvo ? playerEvo.accentHex : underglowColor;

  // Player uses velocity-banded TSL clearcoat paint; enemies use TSL Thermal Metal Melting material
  const bodyPaintMat = useMemo(() => {
    if (isEnemy && tierSpec) {
      const handle = createEnemyMeltNodeMaterial(
        tierSpec.paintHex,
        tierSpec.metalness,
        tierSpec.roughness
      );
      meltHandleRef.current = handle;
      return handle.material;
    }
    meltHandleRef.current = null;
    return createCarPaintNodeMaterial(paint, enableVelocityBands);
  }, [isEnemy, enableVelocityBands]);

  useEffect(() => {
    if (isEnemy && tierSpec) {
      const m = bodyPaintMat as THREE.MeshStandardNodeMaterial;
      m.color.set(tierSpec.paintHex);
      m.metalness = tierSpec.metalness;
      m.roughness = tierSpec.roughness;
    } else {
      applyProfileToNodeMaterial(bodyPaintMat as THREE.MeshPhysicalNodeMaterial, paint);
    }
  }, [bodyPaintMat, paint, isEnemy, tierSpec?.tier]);

  useEffect(() => {
    return () => {
      bodyPaintMat.dispose();
    };
  }, [bodyPaintMat]);

  const sharedMats = useMemo(() => {
    const glass = createSmokedGlassMaterial();
    const trim = createTrimCarbonMaterial();
    const carbon = createCarbonFiberMaterial();
    const chrome = createChromeMaterial();

    const emissiveLight = new THREE.MeshStandardNodeMaterial();
    emissiveLight.color.set(isEnemy ? accentHex : '#eef6ff');
    emissiveLight.emissive.set(isEnemy ? accentHex : '#e8f5ff');
    emissiveLight.emissiveIntensity = isEnemy ? 4.2 : 3.2;

    const accentEmissive = new THREE.MeshStandardNodeMaterial();
    accentEmissive.color.set(accentHex);
    accentEmissive.emissive.set(accentHex);
    accentEmissive.emissiveIntensity = 4.6;

    const rimMat = new THREE.MeshStandardNodeMaterial();
    const rf = RIM_FINISHES[rimFinish];
    rimMat.color.set(isEnemy ? '#20242d' : rf.color);
    rimMat.metalness = isEnemy ? 0.85 : rf.metalness;
    rimMat.roughness = isEnemy ? 0.28 : rf.roughness;
    rimMat.envMapIntensity = 1.8;

    const contactShadow = new THREE.MeshBasicNodeMaterial();
    contactShadow.map = getContactShadowTexture();
    contactShadow.transparent = true;
    contactShadow.depthWrite = false;
    contactShadow.opacity = 0.84;

    const coneTex = getHeadlightConeTexture();
    const headlightCone = new THREE.MeshBasicNodeMaterial();
    headlightCone.map = coneTex;
    headlightCone.color.set('#e8f4ff');
    headlightCone.transparent = true;
    headlightCone.opacity = 0.08;
    headlightCone.depthWrite = false;
    headlightCone.blending = THREE.AdditiveBlending;
    headlightCone.side = THREE.DoubleSide;

    const underglowMat = new THREE.MeshBasicNodeMaterial();
    underglowMat.map = getUnderglowTexture();
    underglowMat.color.set(isEnemy ? accentHex : underglowColor);
    underglowMat.transparent = true;
    underglowMat.opacity = isEnemy ? (isBoss ? 0.72 : 0.45) : 0.44;
    underglowMat.depthWrite = false;
    underglowMat.blending = THREE.AdditiveBlending;

    const shieldMat = new THREE.MeshBasicNodeMaterial();
    shieldMat.color.set(isEnemy ? accentHex : '#00e5ff');
    shieldMat.transparent = true;
    shieldMat.opacity = 0.13;
    shieldMat.wireframe = true;
    shieldMat.depthWrite = false;
    shieldMat.blending = THREE.AdditiveBlending;

    const wingHoloMat = new THREE.MeshBasicNodeMaterial();
    wingHoloMat.color.set(tierSpec?.tier === 10 ? '#facc15' : accentHex);
    wingHoloMat.transparent = true;
    wingHoloMat.opacity = 0.62;
    wingHoloMat.side = THREE.DoubleSide;
    wingHoloMat.depthWrite = false;
    wingHoloMat.blending = THREE.AdditiveBlending;

    return {
      glass,
      trim,
      carbon,
      chrome,
      emissiveLight,
      accentEmissive,
      rimMat,
      contactShadow,
      headlightCone,
      underglowMat,
      shieldMat,
      wingHoloMat,
    };
  }, [isEnemy]);

  useEffect(() => {
    const rf = RIM_FINISHES[rimFinish];
    if (!isEnemy) {
      sharedMats.rimMat.color.set(rf.color);
      sharedMats.rimMat.metalness = rf.metalness;
      sharedMats.rimMat.roughness = rf.roughness;
    }
  }, [rimFinish, isEnemy, sharedMats]);

  useEffect(() => {
    sharedMats.accentEmissive.color.set(accentHex);
    sharedMats.accentEmissive.emissive.set(accentHex);
    sharedMats.underglowMat.color.set(isEnemy ? accentHex : underglowColor);
    sharedMats.shieldMat.color.set(isEnemy ? accentHex : '#00e5ff');
    sharedMats.wingHoloMat.color.set(tierSpec?.tier === 10 ? '#facc15' : accentHex);
    if (isEnemy) {
      sharedMats.emissiveLight.color.set(accentHex);
      sharedMats.emissiveLight.emissive.set(accentHex);
    }
  }, [accentHex, underglowColor, isEnemy, tierSpec?.tier, sharedMats]);

  useEffect(() => {
    return () => {
      Object.values(sharedMats).forEach((m) => m.dispose());
    };
  }, [sharedMats]);

  useEffect(() => {
    if (!isPlayer) return;
    if (spotLRef.current && spotTargetLRef.current) spotLRef.current.target = spotTargetLRef.current;
    if (spotRRef.current && spotTargetRRef.current) spotRRef.current.target = spotTargetRRef.current;
  }, [isPlayer]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const spinVal = wheelSpinRef?.current ?? 0;
    const steerVal = steeringAngleRef?.current ?? 0;

    const clampedSteer = THREE.MathUtils.clamp(steerVal, -0.48, 0.48);

    for (let i = 0; i < carTemplate.wheels.length; i++) {
      const steerPivot = wheelPivotRefs.current[i];
      const spinPivot = wheelSpinRefs.current[i];
      const wm = wheelOuterRefs.current[i];
      const wInfo = carTemplate.wheels[i];
      if (spinPivot) spinPivot.rotation.x = spinVal;
      if (steerPivot) {
        if (wInfo.isFront) {
          steerPivot.rotation.y += (clampedSteer - steerPivot.rotation.y) * Math.min(1, dt * 16);
        } else {
          steerPivot.rotation.y = 0;
        }
      }

      // Popped tire hides rubber ring & clamps vertical offset strictly to baseCy +/- 0.08
      if (steerPivot) {
        const popped = burstTiresRef
          ? (wInfo.isFront
              ? (wInfo.isLeft ? burstTiresRef.current.FL : burstTiresRef.current.FR)
              : (wInfo.isLeft ? burstTiresRef.current.RL : burstTiresRef.current.RR))
          : false;
        if (wm) wm.scale.setScalar(popped ? 0.62 : 1.0);
        const suspOffset = THREE.MathUtils.clamp(popped ? -0.08 : 0, -0.08, 0.08);
        steerPivot.position.y = wInfo.center.y + suspOffset;
      }
    }

    // Update TSL Thermal Metal Melting uniforms on struck enemy cars
    const mh = meltHandleRef.current;
    if (mh && meltTargetRef) {
      const mt = meltTargetRef.current;
      mh.uMeltPoint.value.set(mt.x, mt.y, mt.z);
      mh.uMeltIntensity.value = mt.intensity;
      mh.uScorchMix.value = mt.scorch;
    }

    // Electric stun lightning bands + flickering dead headlights
    const stunT = stunTimerRef?.current ?? 0;
    const isStunned = stunT > 0;
    if (stunBandsRef.current) {
      stunBandsRef.current.visible = isStunned;
      if (isStunned) {
        stunBandsRef.current.rotation.y += dt * 11;
        stunBandsRef.current.rotation.z = Math.sin(performance.now() * 0.04) * 0.22;
      }
    }
    if (isEnemy) {
      const flickerDead = isStunned && Math.sin(performance.now() * 0.08) > -0.15;
      sharedMats.emissiveLight.emissiveIntensity = flickerDead ? 0.08 : 4.2;
    }

    if (taillightMatRef.current) {
      taillightMatRef.current.emissiveIntensity = brakingRef?.current ? 6.5 : 1.5;
    }

    const nitroOn = nitroActiveRef?.current ?? false;
    if (flameLRef.current && flameRRef.current) {
      const sc = nitroOn ? 1.0 + Math.sin(performance.now() * 0.045) * 0.3 : 0.001;
      flameLRef.current.visible = nitroOn;
      flameRRef.current.visible = nitroOn;
      flameLRef.current.scale.set(1, 1, sc);
      flameRRef.current.scale.set(1, 1, sc);
    }

    if (shieldMeshRef.current) {
      const showShield =
        shieldActive || (shieldActiveRef?.current ?? false) || Boolean(tierSpec?.hasShieldDome);
      shieldMeshRef.current.visible = showShield;
      if (showShield) {
        shieldMeshRef.current.rotation.y += dt * 1.1;
        const pulse = 1.0 + Math.sin(performance.now() * 0.008) * 0.03;
        shieldMeshRef.current.scale.set(pulse, pulse, pulse);
      }
    }

    if (droneGroupRef.current) {
      droneGroupRef.current.rotation.y += dt * 2.2;
    }

    if (wingLRef.current && wingRRef.current) {
      const flap = Math.sin(performance.now() * 0.004) * 0.08;
      wingLRef.current.rotation.z = 0.24 + flap;
      wingRRef.current.rotation.z = -0.24 - flap;
    }

    if (auraRingRef.current) {
      auraRingRef.current.rotation.z += dt * 1.4;
    }

    // Smoothly rotate player twin-barrel roof turret toward crosshair world target
    if (turretYawGroupRef.current && turretYawRef) {
      turretYawGroupRef.current.rotation.y = turretYawRef.current;
    }
    if (turretPitchGroupRef.current && turretPitchRef) {
      turretPitchGroupRef.current.rotation.x = turretPitchRef.current;
    }
    // Rotate twin Vulcan Gatling barrels when firing
    const bSpin = barrelSpinRef?.current ?? 0;
    if (barrelSpinLRef.current && barrelSpinRRef.current) {
      barrelSpinLRef.current.rotation.z = bSpin;
      barrelSpinRRef.current.rotation.z = -bSpin;
    }
    // Pop-up rear deck missile pods when Slot 2 MISSILE is selected
    const podLift = activeWeaponRef?.current === 'missile' ? 0.16 : 0.0;
    const podAnim = missilePodRef?.current ?? podLift;
    if (missilePodLRef.current && missilePodRRef.current) {
      missilePodLRef.current.position.y += (0.86 + podAnim - missilePodLRef.current.position.y) * Math.min(1, dt * 10);
      missilePodRRef.current.position.y += (0.86 + podAnim - missilePodRRef.current.position.y) * Math.min(1, dt * 10);
    }
    // Glow Tesla coil when Slot 4 ELECTRIC SHOCK is active
    if (teslaEmitterRef.current) {
      teslaEmitterRef.current.visible = activeWeaponRef?.current === 'shock' || activeWeaponRef?.current === 'laser';
      teslaEmitterRef.current.rotation.y += dt * (activeWeaponRef?.current === 'shock' ? 6.0 : 1.5);
    }

    const flash = muzzleFlashRef?.current ?? 0;
    if (muzzleLRef.current && muzzleRRef.current) {
      const show = flash > 0.05;
      muzzleLRef.current.visible = show;
      muzzleRRef.current.visible = show;
      if (show) {
        const s = 0.7 + flash * 1.1;
        muzzleLRef.current.scale.set(s, s, s * 1.8);
        muzzleRRef.current.scale.set(s, s, s * 1.8);
      }
    }
  });

  const alignRotY = ((modelAlign?.rotateYDeg ?? 0) * Math.PI) / 180;
  const baseScale = tierSpec ? tierSpec.scale : 1;
  const alignScale = (modelAlign?.scaleOffset ?? 1) * baseScale;
  const alignGroundY = modelAlign?.groundYOffset ?? 0;
  const showUnderglow =
    underglowEnabled || aeroKit === 'midnight-street' || isEnemy || Boolean(playerEvo?.hasSovereignAura);

  // Turret / armor / wing counts driven by tier (enemies) or player level (player)
  const turretCount = tierSpec ? tierSpec.turretCount : playerEvo ? playerEvo.turretCount : 0;
  const hasRamBumper = tierSpec ? tierSpec.hasRamBumper : Boolean(playerEvo?.hasCarbonArmor);
  const hasWidebody = tierSpec ? tierSpec.hasWidebodyBlades : Boolean(playerEvo?.hasCarbonArmor);
  const hasHoverWheels = Boolean(tierSpec?.hasHoverWheels);
  const hasDualWings = tierSpec ? tierSpec.hasDualWings : Boolean(playerEvo?.hasPlasmaWings);
  const hasWarWings = Boolean(tierSpec?.hasWarWings);
  const hasExposedPlasma = Boolean(tierSpec?.hasExposedPlasma);
  const droneCount = tierSpec ? tierSpec.droneCount : playerEvo ? playerEvo.droneCount : 0;
  // Always use the exact recentered car.glb wheel pivot rig on both player and all cloned enemies
  const showRealWheels = true;

  // Offset arrays for 1..4 roof/fender turrets
  const turretOffsets: Array<[number, number, number]> =
    turretCount === 1
      ? [[0, 1.24, -0.05]]
      : turretCount === 2
        ? [[0.48, 1.18, 0.0], [-0.48, 1.18, 0.0]]
        : turretCount === 3
          ? [[0, 1.28, -0.15], [0.64, 1.04, 0.55], [-0.64, 1.04, 0.55]]
          : [
              [0.44, 1.24, -0.18],
              [-0.44, 1.24, -0.18],
              [0.86, 0.88, 0.72],
              [-0.86, 0.88, 0.72],
            ];

  return (
    <group>
      {/* Grounded contact shadow */}
      <mesh
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={sharedMats.contactShadow}
        renderOrder={2}
      >
        <planeGeometry args={[3.4 * baseScale, 5.9 * baseScale]} />
      </mesh>

      {/* Emissive underglow / aura pool */}
      {showUnderglow && (
        <mesh
          position={[0, 0.035, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={sharedMats.underglowMat}
          renderOrder={1}
        >
          <planeGeometry args={[2.35 * baseScale, 4.4 * baseScale]} />
        </mesh>
      )}

      {/* Sovereign rotating ground aura ring for Lv 80+ player or Bosses */}
      {(isBoss || playerEvo?.hasSovereignAura) && (
        <mesh
          ref={auraRingRef}
          position={[0, 0.06, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={sharedMats.accentEmissive}
        >
          <ringGeometry args={[2.55 * baseScale, 2.72 * baseScale, 6]} />
        </mesh>
      )}

      {/* Scaled real car.glb body + mutations */}
      <group
        rotation={[0, alignRotY, 0]}
        scale={[alignScale, alignScale, alignScale]}
        position={[0, alignGroundY, 0]}
      >
        {/* 4 Merged Static Body Category Meshes (real car.glb on EVERY enemy & player!) */}
        {carTemplate.categories.BodyPaint && (
          <mesh geometry={carTemplate.categories.BodyPaint} material={bodyPaintMat} castShadow={isPlayer || isBoss} receiveShadow />
        )}
        {carTemplate.categories.DarkGlass && (
          <mesh geometry={carTemplate.categories.DarkGlass} material={sharedMats.glass} />
        )}
        {carTemplate.categories.TrimCarbon && (
          <mesh geometry={carTemplate.categories.TrimCarbon} material={sharedMats.trim} />
        )}
        {carTemplate.categories.EmissiveLights && (
          <mesh geometry={carTemplate.categories.EmissiveLights} material={sharedMats.emissiveLight} />
        )}

        {/* Two-node recentered wheel pivot hierarchy: steerPivot (hub + caliper) -> spinPivot (tire/rim/disc) */}
        {carTemplate.wheels.map((w, idx) => (
          <group
            key={w.label}
            ref={(el) => { wheelPivotRefs.current[idx] = el; }}
            position={[w.center.x, w.center.y, w.center.z]}
            rotation={[0, 0, hasHoverWheels ? (w.isLeft ? -0.32 : 0.32) : 0]}
          >
            {/* Non-spinning brake caliper mounted directly inside steerPivot */}
            {w.caliperGeometry && (
              <mesh
                geometry={w.caliperGeometry}
                material={sharedMats.accentEmissive}
              />
            )}
            {/* Spinning tire/rim/disc mounted inside spinPivot at local (0, 0, 0) */}
            <group ref={(el) => { wheelSpinRefs.current[idx] = el; }}>
              {showRealWheels && w.tireGeometry ? (
                <mesh
                  ref={(el) => { wheelOuterRefs.current[idx] = el; }}
                  geometry={w.tireGeometry}
                  material={sharedMats.rimMat}
                />
              ) : (
                <mesh
                  ref={(el) => { wheelOuterRefs.current[idx] = el; }}
                  geometry={carTemplate.fastWheelGeo}
                  material={sharedMats.rimMat}
                />
              )}
            </group>
            {/* Plasma hover rings for Tier 3+ hover-wheel mutated Lamborghinis */}
            {hasHoverWheels && (
              <mesh position={[w.isLeft ? 0.08 : -0.08, -0.1, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.accentEmissive}>
                <torusGeometry args={[0.34, 0.045, 6, 16]} />
              </mesh>
            )}
          </group>
        ))}

        {/* Rear taillight blade */}
        <mesh position={[0, 0.68, -2.14]}>
          <boxGeometry args={[1.48, 0.055, 0.06]} />
          <meshStandardNodeMaterial
            ref={taillightMatRef}
            color={isEnemy ? accentHex : '#ff1a35'}
            emissive={isEnemy ? accentHex : '#ff1a35'}
            emissiveIntensity={1.5}
          />
        </mesh>

        {/* Player Visible Twin-Rotating Vulcan Turret + Pop-Up Missile Pods + Tesla Emitter */}
        {isPlayer && (
          <>
            <group position={[0, 1.08, -0.58]} name="player-cyber-turret">
              {/* Fixed armored base ring */}
              <mesh material={sharedMats.carbon}>
                <cylinderGeometry args={[0.42, 0.48, 0.14, 8]} />
              </mesh>
              <mesh position={[0, 0.08, 0]} material={sharedMats.accentEmissive}>
                <torusGeometry args={[0.38, 0.025, 6, 16]} />
              </mesh>
              {/* Rotating Yaw Head */}
              <group ref={turretYawGroupRef} position={[0, 0.16, 0]}>
                <mesh material={sharedMats.carbon}>
                  <boxGeometry args={[0.64, 0.2, 0.62]} />
                </mesh>
                <mesh position={[0.33, 0.02, 0]} material={sharedMats.accentEmissive}>
                  <boxGeometry args={[0.04, 0.08, 0.54]} />
                </mesh>
                <mesh position={[-0.33, 0.02, 0]} material={sharedMats.accentEmissive}>
                  <boxGeometry args={[0.04, 0.08, 0.54]} />
                </mesh>
                {/* Rooftop Tesla / Thermal Emitter Coil */}
                <group ref={teslaEmitterRef} position={[0, 0.24, -0.06]} visible={false}>
                  <mesh material={sharedMats.chrome}>
                    <cylinderGeometry args={[0.04, 0.07, 0.34, 8]} />
                  </mesh>
                  <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.16, 0.024, 6, 14]} />
                    <meshBasicNodeMaterial color="#7dd3fc" />
                  </mesh>
                  <mesh position={[0, 0.2, 0]}>
                    <sphereGeometry args={[0.085, 8, 8]} />
                    <meshBasicNodeMaterial color="#e0f2fe" />
                  </mesh>
                </group>
                {/* Pitching Twin Rotating Gatling Barrels + Muzzle Flashes */}
                <group ref={turretPitchGroupRef} position={[0, 0.02, 0.12]}>
                  <group ref={barrelSpinLRef} position={[0.19, 0, 0.58]}>
                    <mesh position={[0.032, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[-0.032, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[0, 0.032, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[0, 0, 0.44]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.carbon}>
                      <cylinderGeometry args={[0.068, 0.068, 0.08, 8]} />
                    </mesh>
                  </group>
                  <group ref={barrelSpinRRef} position={[-0.19, 0, 0.58]}>
                    <mesh position={[0.032, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[-0.032, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[0, 0.032, 0]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.chrome}>
                      <cylinderGeometry args={[0.024, 0.026, 1.05, 6]} />
                    </mesh>
                    <mesh position={[0, 0, 0.44]} rotation={[Math.PI / 2, 0, 0]} material={sharedMats.carbon}>
                      <cylinderGeometry args={[0.068, 0.068, 0.08, 8]} />
                    </mesh>
                  </group>
                  <mesh position={[0.19, 0.075, 0.55]} material={sharedMats.accentEmissive}>
                    <boxGeometry args={[0.026, 0.026, 0.92]} />
                  </mesh>
                  <mesh position={[-0.19, 0.075, 0.55]} material={sharedMats.accentEmissive}>
                    <boxGeometry args={[0.026, 0.026, 0.92]} />
                  </mesh>
                  <mesh ref={muzzleLRef} position={[0.19, 0, 1.38]} rotation={[Math.PI / 2, 0, 0]} visible={false}>
                    <coneGeometry args={[0.085, 0.58, 4]} />
                    <meshBasicNodeMaterial color="#fff3c4" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
                  </mesh>
                  <mesh ref={muzzleRRef} position={[-0.19, 0, 1.38]} rotation={[Math.PI / 2, 0, 0]} visible={false}>
                    <coneGeometry args={[0.085, 0.58, 4]} />
                    <meshBasicNodeMaterial color="#fff3c4" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
                  </mesh>
                </group>
              </group>
            </group>

            {/* Compact Twin Pop-Up Missile Pods on Rear Deck Shoulders */}
            <group ref={missilePodLRef} position={[0.72, 0.86, -1.55]} name="missile-pod-l">
              <mesh material={sharedMats.carbon}>
                <boxGeometry args={[0.28, 0.18, 0.52]} />
              </mesh>
              <mesh position={[0.06, 0.02, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.045, 0.045, 0.04, 8]} />
                <meshBasicNodeMaterial color="#fb923c" />
              </mesh>
              <mesh position={[-0.06, 0.02, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.045, 0.045, 0.04, 8]} />
                <meshBasicNodeMaterial color="#fb923c" />
              </mesh>
            </group>
            <group ref={missilePodRRef} position={[-0.72, 0.86, -1.55]} name="missile-pod-r">
              <mesh material={sharedMats.carbon}>
                <boxGeometry args={[0.28, 0.18, 0.52]} />
              </mesh>
              <mesh position={[0.06, 0.02, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.045, 0.045, 0.04, 8]} />
                <meshBasicNodeMaterial color="#fb923c" />
              </mesh>
              <mesh position={[-0.06, 0.02, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.045, 0.045, 0.04, 8]} />
                <meshBasicNodeMaterial color="#fb923c" />
              </mesh>
            </group>
          </>
        )}

        {/* Electric Stun Overlay: 3 crackling blue-white arcing bands wrapped around stunned cars */}
        {isEnemy && (
          <group ref={stunBandsRef} position={[0, 0.68, 0]} visible={false}>
            <mesh rotation={[Math.PI / 2, 0.25, 0]}>
              <torusGeometry args={[1.42, 0.04, 6, 20]} />
              <meshBasicNodeMaterial color="#e0f2fe" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2 - 0.35, -0.45, 0]} position={[0, 0.16, 0.35]}>
              <torusGeometry args={[1.28, 0.036, 6, 18]} />
              <meshBasicNodeMaterial color="#38bdf8" transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2 + 0.32, 0.5, 0]} position={[0, -0.05, -0.35]}>
              <torusGeometry args={[1.34, 0.038, 6, 18]} />
              <meshBasicNodeMaterial color="#7dd3fc" transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        )}

        {/* Enemy Combat Weapon Turrets (1..4 roof/fender railguns) */}
        {!isPlayer && turretCount > 0 && (
          <group name="combat-turrets">
            {turretOffsets.map(([tx, ty, tz], i) => (
              <group key={i} position={[tx, ty, tz]}>
                <mesh material={sharedMats.carbon}>
                  <boxGeometry args={[0.26, 0.16, 0.42]} />
                </mesh>
                <mesh material={sharedMats.chrome} position={[0, 0.03, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.042, 0.052, 0.56, 8]} />
                </mesh>
                <mesh material={sharedMats.accentEmissive} position={[0, 0.03, 0.63]}>
                  <boxGeometry args={[0.085, 0.085, 0.09]} />
                </mesh>
              </group>
            ))}
          </group>
        )}

        {/* Heavy Ram Bumper & Splitter Fangs */}
        {hasRamBumper && (
          <group name="ram-bumper">
            <mesh material={sharedMats.carbon} position={[0, 0.25, 2.34]}>
              <boxGeometry args={[2.12, 0.18, 0.36]} />
            </mesh>
            <mesh material={sharedMats.accentEmissive} position={[0, 0.19, 2.52]}>
              <boxGeometry args={[1.92, 0.045, 0.05]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[0.92, 0.34, 2.38]} rotation={[0, -0.3, 0]}>
              <boxGeometry args={[0.14, 0.24, 0.38]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[-0.92, 0.34, 2.38]} rotation={[0, 0.3, 0]}>
              <boxGeometry args={[0.14, 0.24, 0.38]} />
            </mesh>
          </group>
        )}

        {/* Widebody Aero Side Blades */}
        {hasWidebody && (
          <group name="widebody-blades">
            <mesh material={sharedMats.carbon} position={[1.08, 0.22, 0]}>
              <boxGeometry args={[0.2, 0.08, 2.65]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[-1.08, 0.22, 0]}>
              <boxGeometry args={[0.2, 0.08, 2.65]} />
            </mesh>
            <mesh material={sharedMats.accentEmissive} position={[1.19, 0.22, 0]}>
              <boxGeometry args={[0.03, 0.04, 2.35]} />
            </mesh>
            <mesh material={sharedMats.accentEmissive} position={[-1.19, 0.22, 0]}>
              <boxGeometry args={[0.03, 0.04, 2.35]} />
            </mesh>
          </group>
        )}

        {/* Dual Plasma Rear Wings (Tier 4+ / Player Lv 30+) */}
        {hasDualWings && (
          <group name="dual-wings">
            <mesh material={sharedMats.carbon} position={[0, 1.24, -2.02]} rotation={[0.12, 0, 0]}>
              <boxGeometry args={[2.32, 0.055, 0.44]} />
            </mesh>
            <mesh material={sharedMats.accentEmissive} position={[0, 1.26, -2.23]}>
              <boxGeometry args={[2.36, 0.04, 0.05]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[0.62, 0.98, -1.96]} rotation={[-0.2, 0, 0]}>
              <boxGeometry args={[0.06, 0.52, 0.2]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[-0.62, 0.98, -1.96]} rotation={[-0.2, 0, 0]}>
              <boxGeometry args={[0.06, 0.52, 0.2]} />
            </mesh>
          </group>
        )}

        {/* Exposed Plasma Reactor Core (Tier 3+) */}
        {hasExposedPlasma && (
          <mesh material={sharedMats.accentEmissive} position={[0, 0.92, -1.25]}>
            <boxGeometry args={[0.48, 0.14, 0.95]} />
          </mesh>
        )}

        {/* Tier 9/10 Unfolding Crimson-Gold Holographic War Wings */}
        {hasWarWings && (
          <group name="war-wings" position={[0, 1.18, -1.1]}>
            <mesh ref={wingLRef} position={[1.45, 0.42, -0.35]} rotation={[0.18, -0.25, 0.24]} material={sharedMats.wingHoloMat}>
              <boxGeometry args={[2.35, 0.06, 0.92]} />
            </mesh>
            <mesh ref={wingRRef} position={[-1.45, 0.42, -0.35]} rotation={[0.18, 0.25, -0.24]} material={sharedMats.wingHoloMat}>
              <boxGeometry args={[2.35, 0.06, 0.92]} />
            </mesh>
          </group>
        )}

        {/* Orbiting Laser Pylon Drones */}
        {droneCount > 0 && (
          <group ref={droneGroupRef} position={[0, 1.85, 0]}>
            {Array.from({ length: droneCount }).map((_, i) => {
              const ang = (i / droneCount) * Math.PI * 2;
              const r = 2.05;
              return (
                <group key={i} position={[Math.cos(ang) * r, 0, Math.sin(ang) * r]}>
                  <mesh material={sharedMats.carbon}>
                    <octahedronGeometry args={[0.22, 0]} />
                  </mesh>
                  <mesh material={sharedMats.accentEmissive} position={[0, -0.1, 0]}>
                    <sphereGeometry args={[0.12, 8, 8]} />
                  </mesh>
                </group>
              );
            })}
          </group>
        )}

        {/* Translucent Hex Energy Shield Dome */}
        <mesh ref={shieldMeshRef} position={[0, 0.72, 0]} visible={false} material={sharedMats.shieldMat}>
          <icosahedronGeometry args={[2.95, 1]} />
        </mesh>

        {/* Player SpotLights + headlight cones + nitro exhaust */}
        {isPlayer && (
          <>
            <object3D ref={spotTargetLRef} position={[1.4, 0.05, 42]} />
            <object3D ref={spotTargetRRef} position={[-1.4, 0.05, 42]} />
            <spotLight ref={spotLRef} color="#fff6e8" intensity={20} distance={60} angle={0.44} penumbra={0.65} decay={1.35} position={[0.65, 0.58, 2.25]} />
            <spotLight ref={spotRRef} color="#fff6e8" intensity={20} distance={60} angle={0.44} penumbra={0.65} decay={1.35} position={[-0.65, 0.58, 2.25]} />
            <mesh position={[0.72, 0.12, 8.2]} rotation={[-Math.PI / 2, 0, Math.PI]} material={sharedMats.headlightCone}>
              <planeGeometry args={[2.6, 12.2]} />
            </mesh>
            <mesh position={[-0.72, 0.12, 8.2]} rotation={[-Math.PI / 2, 0, Math.PI]} material={sharedMats.headlightCone}>
              <planeGeometry args={[2.6, 12.2]} />
            </mesh>
            <mesh ref={flameLRef} position={[0.26, 0.36, -2.75]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
              <coneGeometry args={[0.1, 1.05, 8]} />
              <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh ref={flameRRef} position={[-0.26, 0.36, -2.75]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
              <coneGeometry args={[0.1, 1.05, 8]} />
              <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
          </>
        )}

        {/* Garage optional Aero Kits (player customization still works seamlessly!) */}
        {isPlayer && aeroKit === 'gt-track' && !hasDualWings && (
          <group name="aero-gt-track">
            <mesh material={sharedMats.carbon} position={[0, 1.18, -2.02]} rotation={[0.14, 0, 0]}>
              <boxGeometry args={[1.98, 0.05, 0.38]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[0.42, 0.96, -1.9]} rotation={[-0.22, 0, 0]}>
              <boxGeometry args={[0.055, 0.44, 0.14]} />
            </mesh>
            <mesh material={sharedMats.carbon} position={[-0.42, 0.96, -1.9]} rotation={[-0.22, 0, 0]}>
              <boxGeometry args={[0.055, 0.44, 0.14]} />
            </mesh>
          </group>
        )}
        {isPlayer && (aeroKit === 'interceptor' || interceptorActive) && (
          <group name="aero-interceptor">
            <mesh position={[0.3, 1.32, -0.32]} material={sharedMats.accentEmissive}>
              <boxGeometry args={[0.36, 0.08, 0.2]} />
            </mesh>
            <mesh position={[-0.3, 1.32, -0.32]}>
              <boxGeometry args={[0.36, 0.08, 0.2]} />
              <meshStandardNodeMaterial color="#ff2a44" emissive="#ff2a44" emissiveIntensity={4.5} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
}
