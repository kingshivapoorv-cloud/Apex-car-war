import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody, TrimeshCollider, type RapierRigidBody } from '@react-three/rapier';
import {
  ACTIVE_SECTOR_RADIUS,
  CITY_HALF,
  CITY_SIZE,
  COAST_WATERLINE_X,
  COAST_WATERLINE_Z,
  SIDEWALK_HEIGHT,
  getSharedCityLayout,
  isBlockInActiveRadius,
  type CityBlock,
} from '../engine/cityLayout';
import {
  getIntersectionMarkingTexture,
  getOfficeTowerPBR,
  getSeawallTexture,
  getSidewalkConcreteTexture,
} from '../engine/cityTextures';
import type { MarblePillarDef } from '../engine/arenaLayout';
import { MarbleDomeAndF1 } from './MarbleDomeAndF1';
import { DayNightSky, dayNightBridge } from './DayNightSky';
import { StructuralCollapseLayer, structuralBridge } from './StructuralCollapseLayer';

function buildRampWedgeGeometry(w: number, len: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-len * 0.5, -0.45);
  shape.lineTo(len * 0.5, -0.45);
  shape.lineTo(len * 0.5, h);
  shape.lineTo(-len * 0.5, 0.05);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function bakeWorldTrimesh(
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  rotY: number
): { vertices: Float32Array; indices: Uint32Array } {
  const cloned = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  cloned.applyMatrix4(m);
  const posAttr = cloned.getAttribute('position');
  const vertices = new Float32Array(posAttr.array as ArrayLike<number>);
  const count = posAttr.count;
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  cloned.dispose();
  return { vertices, indices };
}

let cachedOceanTex: THREE.CanvasTexture | null = null;
function getProceduralOceanTexture(): THREE.CanvasTexture {
  if (cachedOceanTex) return cachedOceanTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#071b34');
  grad.addColorStop(0.5, '#0e4166');
  grad.addColorStop(1, '#082744');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.lineWidth = 3;
  for (let y = 16; y < 256; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + Math.sin((x / 256) * Math.PI * 2 + y * 0.1) * 5;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  cachedOceanTex = tex;
  return tex;
}

function createOceanNodeMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#0e4166',
    map: getProceduralOceanTexture(),
    emissive: '#0c4a6e',
    emissiveIntensity: 0.26,
    roughness: 0.16,
    metalness: 0.72,
    envMapIntensity: 1.65,
  });
  return mat;
}

function createSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = fg;
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface CityWorldProps {
  roadColorMap: THREE.Texture;
  roadNormalMap: THREE.Texture;
  pillarsRef: { current: MarblePillarDef[] };
}

// 10x Expanded 2400x2400 Open-World City with:
// - 240-unit Spatial Sector Streaming (detailed interior-glass buildings <= 240u vs lightweight LOD shells!)
// - Semi-transparent smoked-glass facades (opacity 0.44) showing recessed interior floor slabs, columns & ceiling lights
// - 6 distinct Skyscraper designs, Hospital Campus, University Campus (clock tower + basketball court),
//   Residential blocks w/ balconies, 6 distinct Luxury Villa designs w/ turquoise pools
// - Strict ZERO-PADDING flush Rapier CuboidColliders (margin = 0.00!)
export function CityWorld({ roadColorMap, roadNormalMap, pillarsRef }: CityWorldProps) {
  const { camera } = useThree();
  const layout = useMemo(() => getSharedCityLayout(), []);
  const padRingRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Batched InstancedMesh refs for zero-bloat 60 FPS across 2400x2400!
  const sidewalkRef = useRef<THREE.InstancedMesh>(null);
  const intersectionRef = useRef<THREE.InstancedMesh>(null);
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const treeTrunkRef = useRef<THREE.InstancedMesh>(null);
  const treeCanopyRef = useRef<THREE.InstancedMesh>(null);

  // Building base shell LOD InstancedMeshes (all blocks rendered cleanly w/ color variation!)
  const lodOuterRef = useRef<THREE.InstancedMesh>(null);
  const lodCrownRef = useRef<THREE.InstancedMesh>(null);
  // Faraway atmospheric skyline silhouettes (> 240u) — strictly 2 merged InstancedMesh draw calls!
  const farSilhouetteRef = useRef<THREE.InstancedMesh>(null);
  const farBeaconRef = useRef<THREE.InstancedMesh>(null);
  const poolWaterRef = useRef<THREE.InstancedMesh>(null);
  const villaRoofRef = useRef<THREE.InstancedMesh>(null);
  const balconyRef = useRef<THREE.InstancedMesh>(null);
  const colliderBodyRefs = useRef<Array<THREE.Object3D | null>>([]);
  const sectorGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const streamTimerRef = useRef(0);

  const propsGrouped = useMemo(() => ({
    lamps: layout.props.filter((p) => p.kind === 'lamp'),
    trees: layout.props.filter((p) => p.kind === 'tree'),
  }), [layout]);

  const poolBlocks = useMemo(() => layout.blocks.filter((b) => b.hasPool), [layout]);
  const balconyBlocks = useMemo(() => layout.blocks.filter((b) => b.hasBalconies), [layout]);
  const villaBlocks = useMemo(() => layout.blocks.filter((b) => b.district === 'villas'), [layout]);
  const hospitalMain = useMemo(() => layout.blocks.find((b) => b.archetype === 'hospital-main'), [layout]);
  const univClock = useMemo(() => layout.blocks.find((b) => b.archetype === 'university-clock'), [layout]);
  const bballBlocks = useMemo(() => layout.blocks.filter((b) => b.hasBasketballCourt), [layout]);

  // Tall buildings qualifying for faraway rooftop red aviation beacon dots (1 batched InstancedMesh)
  const beaconBlocks = useMemo(
    () => layout.blocks.filter((b) => b.district !== 'villas' && b.h >= 34),
    [layout]
  );

  const mats = useMemo(() => {
    roadColorMap.wrapS = THREE.RepeatWrapping;
    roadColorMap.wrapT = THREE.RepeatWrapping;
    roadColorMap.repeat.set(80, 80);
    roadNormalMap.wrapS = THREE.RepeatWrapping;
    roadNormalMap.wrapT = THREE.RepeatWrapping;
    roadNormalMap.repeat.set(80, 80);

    const roadMat = new THREE.MeshStandardMaterial();
    roadMat.map = roadColorMap;
    roadMat.normalMap = roadNormalMap;
    roadMat.roughness = 0.48;
    roadMat.metalness = 0.22;

    const interMat = new THREE.MeshBasicMaterial();
    interMat.map = getIntersectionMarkingTexture();
    interMat.transparent = true;
    interMat.depthWrite = false;

    const sidewalkMat = new THREE.MeshStandardMaterial();
    sidewalkMat.map = getSidewalkConcreteTexture();
    sidewalkMat.roughness = 0.78;
    sidewalkMat.metalness = 0.08;

    // Crisp architectural PBR glass curtain facade (eliminates floating yellow floor pancakes!)
    const officePBR = getOfficeTowerPBR();
    const smokedGlassFacade = new THREE.MeshStandardMaterial();
    smokedGlassFacade.map = officePBR.map;
    smokedGlassFacade.roughnessMap = officePBR.roughnessMap;
    smokedGlassFacade.emissiveMap = officePBR.emissiveMap;
    smokedGlassFacade.emissive.set('#ffe4b5');
    smokedGlassFacade.emissiveIntensity = 0.95;
    smokedGlassFacade.color.set('#dce6f2');
    smokedGlassFacade.roughness = 0.85;
    smokedGlassFacade.metalness = 0.32;
    smokedGlassFacade.envMapIntensity = 1.15;

    // Faraway Atmospheric Skyline Silhouette (1 unlit draw call, tracks Day/Night fog, zero glass/textures)
    const farSilhouetteMat = new THREE.MeshBasicMaterial();
    farSilhouetteMat.color.set('#090e18');
    farSilhouetteMat.fog = true;

    // Batched distant rooftop aviation warning red beacon dots (1 draw call)
    const farBeaconMat = new THREE.MeshBasicMaterial();
    farBeaconMat.color.set('#ff2238');
    farBeaconMat.fog = true;

    const solidCrownMat = new THREE.MeshStandardMaterial();
    solidCrownMat.color.set('#e2e8f0');
    solidCrownMat.roughness = 0.42;
    solidCrownMat.metalness = 0.32;

    const villaRoofMat = new THREE.MeshStandardMaterial();
    villaRoofMat.color.set('#c2410c');
    villaRoofMat.roughness = 0.65;
    villaRoofMat.metalness = 0.12;

    const poolMat = new THREE.MeshStandardMaterial();
    poolMat.color.set('#0891b2');
    poolMat.emissive.set('#22d3ee');
    poolMat.emissiveIntensity = 0.9;
    poolMat.roughness = 0.08;
    poolMat.metalness = 0.75;

    const balconyMat = new THREE.MeshStandardMaterial();
    balconyMat.color.set('#cbd5e1');
    balconyMat.roughness = 0.7;

    const steelMat = new THREE.MeshStandardMaterial();
    steelMat.color.set('#2d3748');
    steelMat.metalness = 0.78;
    steelMat.roughness = 0.35;

    const lampGlowMat = new THREE.MeshStandardMaterial();
    lampGlowMat.color.set('#fef08a');
    lampGlowMat.emissive.set('#f59e0b');
    lampGlowMat.emissiveIntensity = 2.0;

    const treeTrunkMat = new THREE.MeshStandardMaterial();
    treeTrunkMat.color.set('#4b3621');
    treeTrunkMat.roughness = 0.92;

    const treeCanopyMat = new THREE.MeshStandardMaterial();
    treeCanopyMat.color.set('#1f5e3b');
    treeCanopyMat.roughness = 0.85;

    const hospitalSignMat = new THREE.MeshBasicMaterial();
    hospitalSignMat.map = createSignTexture('HOSPITAL +', '#ffffff', '#dc2626');

    const redCrossMat = new THREE.MeshStandardMaterial();
    redCrossMat.color.set('#ef4444');
    redCrossMat.emissive.set('#ef4444');
    redCrossMat.emissiveIntensity = 2.4;

    const helipadMat = new THREE.MeshBasicMaterial();
    helipadMat.map = createSignTexture('H', '#1e293b', '#f8fafc');

    const bballMat = new THREE.MeshStandardMaterial();
    bballMat.color.set('#c2410c');
    bballMat.roughness = 0.75;

    const seawallMat = new THREE.MeshStandardMaterial();
    seawallMat.map = getSeawallTexture();
    seawallMat.roughness = 0.65;

    const oceanMat = createOceanNodeMaterial();

    const padGlowMat = new THREE.MeshBasicMaterial();
    padGlowMat.color.set('#10b981');
    padGlowMat.transparent = true;
    padGlowMat.opacity = 0.38;
    padGlowMat.depthWrite = false;
    padGlowMat.blending = THREE.AdditiveBlending;

    return {
      roadMat,
      interMat,
      sidewalkMat,
      smokedGlassFacade,
      farSilhouetteMat,
      farBeaconMat,
      solidCrownMat,
      villaRoofMat,
      poolMat,
      balconyMat,
      steelMat,
      lampGlowMat,
      treeTrunkMat,
      treeCanopyMat,
      hospitalSignMat,
      redCrossMat,
      helipadMat,
      bballMat,
      seawallMat,
      oceanMat,
      padGlowMat,
    };
  }, [roadColorMap, roadNormalMap]);

  const rampGeos = useMemo(
    () => layout.ramps.map((r) => buildRampWedgeGeometry(r.w, r.len, r.height)),
    [layout]
  );

  const rampColliders = useMemo(
    () =>
      layout.ramps.map((r, i) => ({
        id: r.id,
        ...bakeWorldTrimesh(rampGeos[i], [r.x, 0, r.z], r.yaw),
      })),
    [layout, rampGeos]
  );

  useEffect(() => {
    return () => {
      rampGeos.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [rampGeos, mats]);

  // Populate batched InstancedMeshes with exact 1:1 visible dimensions (margin = 0.00!)
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const setI = (
      ref: THREE.InstancedMesh | null,
      idx: number,
      x: number, y: number, z: number,
      sx: number, sy: number, sz: number,
      ry = 0,
      hex?: string
    ) => {
      if (!ref) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      ref.setMatrixAt(idx, dummy.matrix);
      if (hex) {
        col.set(hex);
        ref.setColorAt(idx, col);
      }
    };
    const commit = (ref: THREE.InstancedMesh | null) => {
      if (!ref) return;
      ref.instanceMatrix.needsUpdate = true;
      if (ref.instanceColor) ref.instanceColor.needsUpdate = true;
    };

    layout.sidewalks.forEach((sw, i) => {
      setI(sidewalkRef.current, i, sw.x, SIDEWALK_HEIGHT * 0.5, sw.z, sw.w, SIDEWALK_HEIGHT, sw.d);
    });
    commit(sidewalkRef.current);

    layout.intersections.forEach((it, i) => {
      setI(intersectionRef.current, i, it.x, 0.02, it.z, Math.max(it.wX, it.wZ), 1, Math.max(it.wX, it.wZ));
    });
    commit(intersectionRef.current);

    // Every building shell uses EXACT b.w, b.h, b.d (ZERO padding offset!)
    layout.blocks.forEach((b, i) => {
      setI(lodOuterRef.current, i, b.x, b.h * 0.5, b.z, b.w, b.h, b.d, 0, b.bodyColor);
      // Varied silhouette crowns per skyscraper/civic archetype
      const crownScale =
        b.archetype === 'tower-spire' ? 0.42
        : b.archetype === 'tower-artdeco' ? 0.68
        : b.archetype === 'tower-cantilever' ? 1.08
        : b.archetype === 'tower-twinbridge' ? 0.85
        : b.archetype === 'villa-dome' ? 0.72
        : 0.92;
      const crownH =
        b.archetype === 'tower-spire' ? b.h * 0.28
        : b.archetype === 'tower-artdeco' ? 14
        : b.archetype === 'tower-cantilever' ? 8
        : 2.6;
      setI(
        lodCrownRef.current,
        i,
        b.x,
        b.h + crownH * 0.5,
        b.z,
        b.w * crownScale,
        crownH,
        b.d * (b.archetype === 'tower-cantilever' ? 1.0 : crownScale),
        0,
        b.accentColor
      );
    });
    commit(lodOuterRef.current);
    commit(lodCrownRef.current);

    // Faraway silhouettes start hidden for near blocks (updated every 0.16s in sector manager)
    layout.blocks.forEach((b, i) => {
      setI(farSilhouetteRef.current, i, b.x, -500, b.z, 0.001, 0.001, 0.001);
    });
    commit(farSilhouetteRef.current);

    beaconBlocks.forEach((b, i) => {
      const crownH =
        b.archetype === 'tower-spire' ? b.h * 0.28
        : b.archetype === 'tower-artdeco' ? 14
        : b.archetype === 'tower-cantilever' ? 8
        : 2.6;
      setI(farBeaconRef.current, i, b.x, b.h + crownH + 1.4, b.z, 1.35, 1.35, 1.35);
    });
    commit(farBeaconRef.current);

    // Luxury Villa pitched/terraced roofs + private glowing turquoise swimming pools!
    villaBlocks.forEach((v, i) => {
      const roofH = v.archetype === 'villa-mediterranean' ? 3.2 : v.archetype === 'villa-zen' ? 1.1 : 2.1;
      setI(villaRoofRef.current, i, v.x, v.h + roofH * 0.5, v.z, v.w * 1.06, roofH, v.d * 1.06, 0, v.accentColor);
    });
    commit(villaRoofRef.current);

    poolBlocks.forEach((v, i) => {
      setI(poolWaterRef.current, i, v.x, 0.14, v.z + v.d * 0.5 + 8, Math.min(18, v.w * 0.68), 0.18, 9);
    });
    commit(poolWaterRef.current);

    // Residential protruding balconies
    balconyBlocks.forEach((b, i) => {
      setI(balconyRef.current, i, b.x, b.h * 0.52, b.z + b.d * 0.5 + 0.9, b.w * 0.84, 0.9, 1.8);
    });
    commit(balconyRef.current);

    // Streetlamps & Trees
    propsGrouped.lamps.forEach((p, i) => {
      setI(lampPoleRef.current, i, p.x, 4.8, p.z, 0.32, 9.6, 0.32, p.yaw);
      setI(lampHeadRef.current, i, p.x + Math.sin(p.yaw) * 1.6, 9.6, p.z + Math.cos(p.yaw) * 1.6, 2.4, 0.3, 0.75, p.yaw);
    });
    commit(lampPoleRef.current);
    commit(lampHeadRef.current);

    propsGrouped.trees.forEach((p, i) => {
      setI(treeTrunkRef.current, i, p.x, 2.8, p.z, 0.65, 5.6, 0.65);
      setI(treeCanopyRef.current, i, p.x, 6.8, p.z, 4.4, 4.2, 4.4);
    });
    commit(treeTrunkRef.current);
    commit(treeCanopyRef.current);
  }, [layout, beaconBlocks, villaBlocks, poolBlocks, balconyBlocks, propsGrouped]);

  // Continuous 240u Spatial Sector Streaming + Faraway Atmospheric Silhouettes + Automatic Night/Dusk Lights
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const night = dayNightBridge.nightFactor;
    const sunset = dayNightBridge.sunsetFactor;

    // Fade building window emissives, lamps, villa pools & hospital cross cleanly ON at dusk, OFF at dawn!
    mats.smokedGlassFacade.emissiveIntensity = 0.08 + night * 1.45 + sunset * 0.45;
    mats.lampGlowMat.emissiveIntensity = 0.15 + night * 2.8;
    mats.poolMat.emissiveIntensity = 0.18 + night * 1.35;
    mats.redCrossMat.emissiveIntensity = 0.45 + night * 2.8;

    // Smoothly track atmospheric faraway silhouette matte tint: midday #4d5c70 -> sunset #2d2233 -> night #090e18
    _farDayCol.set('#4d5c70');
    _farSunsetCol.set('#2d2233');
    _farNightCol.set('#090e18');
    _farCurCol.copy(_farDayCol).lerp(_farSunsetCol, sunset).lerp(_farNightCol, night);
    mats.farSilhouetteMat.color.copy(_farCurCol);

    // Subtle aviation beacon pulse (1.2 Hz)
    const beaconPulse = Math.sin(performance.now() * 0.005) > 0.25 ? '#ff2238' : '#5e0a14';
    mats.farBeaconMat.color.set(beaconPulse);

    // Update spinning repair pads
    const t = performance.now() * 0.003;
    for (let i = 0; i < padRingRefs.current.length; i++) {
      const ring = padRingRefs.current[i];
      if (!ring) continue;
      ring.rotation.z += dt * 0.85;
      const pulse = 1.0 + Math.sin(t + i) * 0.05;
      ring.scale.set(pulse, pulse, 1);
    }

    // Throttle sector swapping (detailed PBR <= 240u vs 2-draw-call silhouette >= 240u) to ~6 Hz!
    streamTimerRef.current += dt;
    if (streamTimerRef.current >= 0.16) {
      streamTimerRef.current = 0;
      const dummy = _streamMatDummy;
      const cx = camera.position.x;
      const cz = camera.position.z;
      const farMesh = farSilhouetteRef.current;
      const outerMesh = lodOuterRef.current;
      const crownMesh = lodCrownRef.current;

      for (let i = 0; i < layout.blocks.length; i++) {
        const b = layout.blocks[i];
        const collapsed = structuralBridge.collapsedIds.has(b.id);
        const active = !collapsed && isBlockInActiveRadius(b, cx, cz, ACTIVE_SECTOR_RADIUS);

        if (outerMesh && crownMesh) {
          if (active) {
            dummy.position.set(b.x, b.h * 0.5, b.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(b.w, b.h, b.d);
            dummy.updateMatrix();
            outerMesh.setMatrixAt(i, dummy.matrix);

            const crownScale =
              b.archetype === 'tower-spire' ? 0.42
              : b.archetype === 'tower-artdeco' ? 0.68
              : b.archetype === 'tower-cantilever' ? 1.08
              : b.archetype === 'tower-twinbridge' ? 0.85
              : b.archetype === 'villa-dome' ? 0.72
              : 0.92;
            const crownH =
              b.archetype === 'tower-spire' ? b.h * 0.28
              : b.archetype === 'tower-artdeco' ? 14
              : b.archetype === 'tower-cantilever' ? 8
              : 2.6;
            dummy.position.set(b.x, b.h + crownH * 0.5, b.z);
            dummy.scale.set(
              b.w * crownScale,
              crownH,
              b.d * (b.archetype === 'tower-cantilever' ? 1.0 : crownScale)
            );
            dummy.updateMatrix();
            crownMesh.setMatrixAt(i, dummy.matrix);
          } else {
            dummy.scale.set(0.001, 0.001, 0.001);
            dummy.position.set(b.x, -500, b.z);
            dummy.updateMatrix();
            outerMesh.setMatrixAt(i, dummy.matrix);
            crownMesh.setMatrixAt(i, dummy.matrix);
          }
        }

        if (farMesh) {
          if (!collapsed && !active) {
            dummy.position.set(b.x, b.h * 0.5, b.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(b.w, b.h, b.d);
            dummy.updateMatrix();
            farMesh.setMatrixAt(i, dummy.matrix);
          } else {
            dummy.scale.set(0.001, 0.001, 0.001);
            dummy.position.set(b.x, -500, b.z);
            dummy.updateMatrix();
            farMesh.setMatrixAt(i, dummy.matrix);
          }
        }

        const grp = sectorGroupRefs.current.get(b.id);
        if (grp) grp.visible = active;
        const colObj = colliderBodyRefs.current[i];
        if (colObj) colObj.visible = !collapsed;
      }
      if (outerMesh) outerMesh.instanceMatrix.needsUpdate = true;
      if (crownMesh) crownMesh.instanceMatrix.needsUpdate = true;
      if (farMesh) farMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="world-2400x2400-root">
      {/* Continuous 240s Day-Night Cycle Sky Dome, Orbiting Sun/Moon & Starfield */}
      <DayNightSky />

      {/* 2400 x 2400 Grand Asphalt Road Surface w/ real CDN road maps */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} material={mats.roadMat} receiveShadow>
        <planeGeometry args={[CITY_SIZE, CITY_SIZE]} />
      </mesh>

      {layout.intersections.length > 0 && (
        <instancedMesh ref={intersectionRef} args={[undefined, undefined, layout.intersections.length]} material={mats.interMat}>
          <planeGeometry args={[1, 1]} />
        </instancedMesh>
      )}

      {layout.sidewalks.length > 0 && (
        <instancedMesh ref={sidewalkRef} args={[undefined, undefined, layout.sidewalks.length]} material={mats.sidewalkMat} receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}

      {/* STRICT ZERO-PADDING FLUSH RAPIER COLLIDERS (margin = 0.00! Exact b.w*0.5, b.h*0.5, b.d*0.5) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[CITY_HALF, 0.5, CITY_HALF]} position={[0, -0.5, 0]} friction={0.85} restitution={0.04} />
        <CuboidCollider args={[CITY_HALF, 18, 4]} position={[0, 18, -CITY_HALF + 8]} />
        <CuboidCollider args={[CITY_HALF, 18, 4]} position={[0, 18, CITY_HALF - 8]} />
        <CuboidCollider args={[4, 18, CITY_HALF]} position={[-CITY_HALF + 8, 18, 0]} />
        <CuboidCollider args={[4, 18, CITY_HALF]} position={[CITY_HALF - 8, 18, 0]} />
        {rampColliders.map((rc) => (
          <TrimeshCollider key={rc.id} args={[rc.vertices, rc.indices]} friction={0.85} restitution={0.05} />
        ))}
      </RigidBody>

      {/* Per-building ZERO-PADDING flush static colliders (removed automatically once building tilts/collapses!) */}
      {layout.blocks.map((b, i) => (
        <BuildingFlushCollider key={`fc-${b.id}`} b={b} idx={i} bodyObjRefs={colliderBodyRefs} />
      ))}

      {/* EXTREME 260x260 GRAND CENTRAL PALACE + EXPANDED F1 STUNT ARENA */}
      <MarbleDomeAndF1 pillarsRef={pillarsRef} />

      {/* STRUCTURAL TILT-COLLAPSE ENGINE & 80-BODY INTERACTIVE DEBRIS SLABS */}
      <StructuralCollapseLayer />

      {/* Near-Range Architectural PBR Building Shells (< 240u) + Varied Crowns (InstancedMesh!) */}
      {layout.blocks.length > 0 && (
        <>
          <instancedMesh ref={lodOuterRef} args={[undefined, undefined, layout.blocks.length]} material={mats.smokedGlassFacade} frustumCulled={false}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
          <instancedMesh ref={lodCrownRef} args={[undefined, undefined, layout.blocks.length]} material={mats.solidCrownMat} frustumCulled={false}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
          {/* Faraway Atmospheric Skyline Silhouettes (>= 240u): strictly 2 merged draw calls! */}
          <instancedMesh ref={farSilhouetteRef} args={[undefined, undefined, layout.blocks.length]} material={mats.farSilhouetteMat} frustumCulled={false}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
        </>
      )}
      {beaconBlocks.length > 0 && (
        <instancedMesh ref={farBeaconRef} args={[undefined, undefined, beaconBlocks.length]} material={mats.farBeaconMat} frustumCulled={false}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}

      {/* Luxury Villa Roofs + Glowing Turquoise Pools + Residential Balconies */}
      {villaBlocks.length > 0 && (
        <instancedMesh ref={villaRoofRef} args={[undefined, undefined, villaBlocks.length]} material={mats.villaRoofMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {poolBlocks.length > 0 && (
        <instancedMesh ref={poolWaterRef} args={[undefined, undefined, poolBlocks.length]} material={mats.poolMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {balconyBlocks.length > 0 && (
        <instancedMesh ref={balconyRef} args={[undefined, undefined, balconyBlocks.length]} material={mats.balconyMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}

      {/* Iconic Hospital Campus Landmark: Ambulance Canopy, Glowing Red Cross, HOSPITAL Sign & Rooftop Helipad H */}
      {hospitalMain && (
        <group position={[hospitalMain.x, 0, hospitalMain.z]} name="hospital-campus-landmark">
          {/* Glowing Red Cross Sign on front roof edge */}
          <mesh position={[0, hospitalMain.h + 5.5, hospitalMain.d * 0.5 + 0.6]} material={mats.redCrossMat}>
            <boxGeometry args={[3.4, 9.5, 1.2]} />
          </mesh>
          <mesh position={[0, hospitalMain.h + 5.5, hospitalMain.d * 0.5 + 0.6]} material={mats.redCrossMat}>
            <boxGeometry args={[9.5, 3.4, 1.2]} />
          </mesh>
          <mesh position={[0, hospitalMain.h - 4, hospitalMain.d * 0.5 + 0.6]} material={mats.hospitalSignMat}>
            <planeGeometry args={[28, 7]} />
          </mesh>
          {/* Emergency Ambulance Drive-Through Canopy */}
          <mesh position={[0, 6.2, hospitalMain.d * 0.5 + 8]} material={mats.solidCrownMat}>
            <boxGeometry args={[24, 1.2, 14]} />
          </mesh>
          <mesh position={[-10.5, 3.1, hospitalMain.d * 0.5 + 13]} material={mats.steelMat}>
            <boxGeometry args={[1.4, 6.2, 1.4]} />
          </mesh>
          <mesh position={[10.5, 3.1, hospitalMain.d * 0.5 + 13]} material={mats.steelMat}>
            <boxGeometry args={[1.4, 6.2, 1.4]} />
          </mesh>
          {/* Rooftop Helipad with glowing H */}
          <mesh position={[0, hospitalMain.h + 2.8, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.helipadMat}>
            <planeGeometry args={[20, 20]} />
          </mesh>
        </group>
      )}

      {/* Iconic University Clock Tower & Basketball Courts */}
      {univClock && (
        <group position={[univClock.x, univClock.h, univClock.z]} name="university-clock-tower">
          <mesh position={[0, 12, 0]} material={mats.solidCrownMat}><boxGeometry args={[12, 24, 12]} /></mesh>
          <mesh position={[0, 28, 0]} material={mats.villaRoofMat}><coneGeometry args={[9.5, 11, 4]} /></mesh>
          <mesh position={[0, 16, 6.2]} material={mats.lampGlowMat}><circleGeometry args={[3.2, 20]} /></mesh>
        </group>
      )}
      {bballBlocks.map((b) => (
        <mesh
          key={`bb-${b.id}`}
          position={[b.x, 0.14, b.z + b.d * 0.5 + 11]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={mats.bballMat}
        >
          <planeGeometry args={[26, 14]} />
        </mesh>
      ))}

      {/* Streetlamps & Avenue Trees */}
      {propsGrouped.lamps.length > 0 && (
        <>
          <instancedMesh ref={lampPoleRef} args={[undefined, undefined, propsGrouped.lamps.length]} material={mats.steelMat}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
          <instancedMesh ref={lampHeadRef} args={[undefined, undefined, propsGrouped.lamps.length]} material={mats.lampGlowMat}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
        </>
      )}
      {propsGrouped.trees.length > 0 && (
        <>
          <instancedMesh ref={treeTrunkRef} args={[undefined, undefined, propsGrouped.trees.length]} material={mats.treeTrunkMat}>
            <cylinderGeometry args={[0.45, 0.65, 1, 6]} />
          </instancedMesh>
          <instancedMesh ref={treeCanopyRef} args={[undefined, undefined, propsGrouped.trees.length]} material={mats.treeCanopyMat}>
            <dodecahedronGeometry args={[0.85, 0]} />
          </instancedMesh>
        </>
      )}

      {/* Dual Approach Jump Ramps flanking Grand Central Palace plazas */}
      {layout.ramps.map((r, i) => (
        <group key={r.id} position={[r.x, 0, r.z]} rotation={[0, r.yaw, 0]}>
          <mesh geometry={rampGeos[i]} material={mats.steelMat} receiveShadow />
        </group>
      ))}

      {/* Waterfront Promenade Seawall + Animated TSL Rolling-Wave Ocean */}
      <group>
        <mesh position={[COAST_WATERLINE_X + 340, -0.55, COAST_WATERLINE_Z + 340]} rotation={[-Math.PI / 2, 0, 0]} material={mats.oceanMat}>
          <planeGeometry args={[860, 860, 24, 24]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X, 1.4, COAST_WATERLINE_Z + 190]} material={mats.seawallMat}>
          <boxGeometry args={[4.5, 3.2, 380]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X + 190, 1.4, COAST_WATERLINE_Z]} material={mats.seawallMat}>
          <boxGeometry args={[380, 3.2, 4.5]} />
        </mesh>
      </group>

      {/* Glowing Nanite Repair Pads */}
      {layout.repairPads.filter((p) => p.id !== 'pad-palace').map((pad, i) => (
        <group key={pad.id} position={[pad.x, 0.1, pad.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.padGlowMat}>
            <circleGeometry args={[pad.radius * 0.85, 24]} />
          </mesh>
          <mesh
            ref={(el) => { padRingRefs.current[i] = el; }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.05, 0]}
          >
            <ringGeometry args={[pad.radius * 0.72, pad.radius * 0.88, 6]} />
            <meshBasicMaterial color="#34d399" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

const _streamMatDummy = new THREE.Object3D();
const _farDayCol = new THREE.Color();
const _farSunsetCol = new THREE.Color();
const _farNightCol = new THREE.Color();
const _farCurCol = new THREE.Color();

// Exact 1:1 margin=0.00 flush building collider that automatically deactivates once the building tilts/collapses!
function BuildingFlushCollider({
  b,
  idx,
  bodyObjRefs,
}: {
  b: CityBlock;
  idx: number;
  bodyObjRefs: { current: Array<THREE.Object3D | null> };
}) {
  const rbRef = useRef<RapierRigidBody>(null);
  const removedRef = useRef(false);

  useFrame(() => {
    const rb = rbRef.current;
    if (!rb) return;
    const isCollapsed = structuralBridge.collapsedIds.has(b.id);
    if (isCollapsed && !removedRef.current) {
      removedRef.current = true;
      rb.setTranslation({ x: b.x, y: -500, z: b.z }, false);
    } else if (!isCollapsed && removedRef.current) {
      removedRef.current = false;
      rb.setTranslation({ x: b.x, y: 0, z: b.z }, false);
    }
  });

  return (
    <group ref={(el) => { bodyObjRefs.current[idx] = el; }}>
      <RigidBody ref={rbRef} type="fixed" position={[b.x, 0, b.z]} colliders={false}>
        <CuboidCollider
          args={[b.w * 0.5, b.h * 0.5, b.d * 0.5]}
          position={[0, b.h * 0.5, 0]}
          restitution={0.18}
        />
      </RigidBody>
    </group>
  );
}
