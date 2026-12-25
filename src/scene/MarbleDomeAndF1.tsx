import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, TrimeshCollider } from '@react-three/rapier';
import {
  F1_ARENA,
  MARBLE_DOME,
  WING_PALACES,
  type MarblePillarDef,
} from '../engine/arenaLayout';
import {
  getBoostChevronTexture,
  getF1CheckeredTexture,
  getF1KerbTexture,
  getVeinedMarbleTexture,
} from '../engine/cityTextures';
import { dayNightBridge } from './DayNightSky';
import { unifiedDestructionEngine } from './StructuralCollapseLayer';

function bakeWorldTrimesh(
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  rotY = 0
): { vertices: Float32Array; indices: Uint32Array } {
  const clone = geo.clone();
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  clone.applyMatrix4(mat);
  const posAttr = clone.getAttribute('position');
  const vertices = new Float32Array(posAttr.array.length);
  vertices.set(posAttr.array as Float32Array);
  let indices: Uint32Array;
  const idxAttr = clone.getIndex();
  if (idxAttr) {
    indices = new Uint32Array(idxAttr.array.length);
    for (let i = 0; i < idxAttr.array.length; i++) indices[i] = idxAttr.getX(i);
  } else {
    indices = new Uint32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) indices[i] = i;
  }
  clone.dispose();
  return { vertices, indices };
}

function buildCosineRampGeo(width: number, length: number, height: number): THREE.BufferGeometry {
  const segs = 14;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const y = height * 0.5 * (1 - Math.cos(Math.PI * u));
    shape.lineTo(u * length, Math.max(0.02, y));
  }
  shape.lineTo(length, -0.5);
  shape.lineTo(0, -0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(-length, 0, -width * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildEastLaunchRampGeo(): THREE.BufferGeometry {
  const { width, length, startY, endY } = MARBLE_DOME.eastLaunchRamp;
  const segs = 14;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.lineTo(length, -0.5);
  shape.lineTo(length, endY);
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const y = startY + (endY - startY) * (0.28 * u + 0.72 * u * u);
    shape.lineTo(u * length, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(0, 0, -width * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildParabolicRampGeo(width: number, length: number, height: number): THREE.BufferGeometry {
  const segs = 18;
  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.5, 0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const distFromEntry = u * length;
    const apronBlend = Math.min(1, distFromEntry / 2.5);
    const smoothU = u * u * (0.22 + 0.78 * apronBlend);
    shape.lineTo(-length * 0.5 + distFromEntry, Math.max(0.02, height * smoothU));
  }
  shape.lineTo(length * 0.5, 0);
  shape.lineTo(length * 0.5, -0.45);
  shape.lineTo(-length * 0.5, -0.45);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildBankedBowlGeo(): THREE.BufferGeometry {
  const b = F1_ARENA.bowl;
  const innerR = b.radius * 0.42;
  const maxSlope = Math.tan((b.bankDeg * Math.PI) / 180);
  const pts: THREE.Vector2[] = [new THREE.Vector2(innerR - 4, 0.04)];
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const r = innerR + u * (b.radius - innerR);
    const h = Math.min(b.rimHeight, u * u * (b.radius - innerR) * maxSlope * 0.55);
    pts.push(new THREE.Vector2(r, 0.04 + h));
  }
  pts.push(new THREE.Vector2(b.radius + 2.2, 0.04 + b.rimHeight + 0.65));
  pts.push(new THREE.Vector2(b.radius + 3.4, -0.4));
  pts.push(new THREE.Vector2(innerR - 4, -0.4));
  const geo = new THREE.LatheGeometry(pts, 44);
  geo.computeVertexNormals();
  return geo;
}

function buildThickLoopDeckGeo(loopR: number, loopW: number): THREE.BufferGeometry {
  const segs = 48;
  const thick = 0.95;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const next = i / segs;
    const theta = next * Math.PI * 2;
    const xOff = next * 5.6 - 2.8;
    const cy = loopR - Math.cos(theta) * loopR + 0.16;
    const cz = -Math.sin(theta) * loopR;
    const ny = -Math.cos(theta);
    const nz = -Math.sin(theta);
    const oy = cy + ny * thick;
    const oz = cz + nz * thick;
    verts.push(
      xOff - loopW * 0.5, cy, cz,
      xOff + loopW * 0.5, cy, cz,
      xOff + loopW * 0.5, oy, oz,
      xOff - loopW * 0.5, oy, oz
    );
    uvs.push(0, next * 8, 1, next * 8, 1, next * 8, 0, next * 8);
    if (i < segs) {
      const a = i * 4;
      const b = a + 4;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
      indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
      indices.push(a + 3, a, b + 3, a, b, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function createMarkerBoardTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface MarbleDomeAndF1Props {
  pillarsRef: { current: MarblePillarDef[] };
}

export function MarbleDomeAndF1({ pillarsRef }: MarbleDomeAndF1Props) {
  const coreEmblemRef = useRef<THREE.Group>(null);
  const coreRingRef = useRef<THREE.Mesh>(null);
  const chandelierRefs = useRef<Array<THREE.Group | null>>([]);
  const superDomeGroupRef = useRef<THREE.Group>(null);
  const gantryLightsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const aerialRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const pillarGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const pillarStubRefs = useRef<Array<THREE.Mesh | null>>([]);

  const geos = useMemo(() => {
    const marbleRamp = buildCosineRampGeo(MARBLE_DOME.rampWidth, MARBLE_DOME.rampLength, MARBLE_DOME.plinthHeight);
    const eastLaunchRamp = buildEastLaunchRampGeo();
    const interiorRamp = buildParabolicRampGeo(12, 24, 5.2);
    const skyJump = buildParabolicRampGeo(F1_ARENA.skyJumps[0].w, F1_ARENA.skyJumps[0].len, F1_ARENA.skyJumps[0].height);
    const corkscrew = buildParabolicRampGeo(F1_ARENA.corkscrew.w, F1_ARENA.corkscrew.len, F1_ARENA.corkscrew.height);
    const bowl = buildBankedBowlGeo();
    const loopDeck = buildThickLoopDeckGeo(F1_ARENA.loop.radius, F1_ARENA.loop.width);
    return { marbleRamp, eastLaunchRamp, interiorRamp, skyJump, corkscrew, bowl, loopDeck };
  }, []);

  const worldColliders = useMemo(() => {
    const marbleRampPlacements: Array<{ pos: [number, number, number]; rotY: number }> = [
      { pos: [-MARBLE_DOME.plinthRadius, 0, 0], rotY: 0 },
      { pos: [0, 0, MARBLE_DOME.plinthRadius], rotY: Math.PI * 0.5 },
      { pos: [0, 0, -MARBLE_DOME.plinthRadius], rotY: -Math.PI * 0.5 },
    ];
    const marbleRamps = marbleRampPlacements.map((r) => bakeWorldTrimesh(geos.marbleRamp, r.pos, r.rotY));
    marbleRamps.push(bakeWorldTrimesh(geos.eastLaunchRamp, [MARBLE_DOME.eastLaunchRamp.startX, 0, 0], 0));
    const interiorRamps = MARBLE_DOME.interiorRamps.map((ir) =>
      bakeWorldTrimesh(geos.interiorRamp, [ir.x, MARBLE_DOME.plinthHeight, ir.z], ir.yaw)
    );
    const skyJumps = F1_ARENA.skyJumps.map((j) =>
      bakeWorldTrimesh(geos.skyJump, [j.x, 0, j.z], j.dirZ < 0 ? Math.PI : 0)
    );
    const corkscrew = bakeWorldTrimesh(geos.corkscrew, [F1_ARENA.corkscrew.x, 0, F1_ARENA.corkscrew.z], Math.PI / 2);
    const bowl = bakeWorldTrimesh(geos.bowl, [F1_ARENA.bowl.x, 0, F1_ARENA.bowl.z], 0);
    const loopDeck = bakeWorldTrimesh(geos.loopDeck, [F1_ARENA.loop.x, 0, F1_ARENA.loop.z], 0);
    return { marbleRamps, interiorRamps, skyJumps, corkscrew, bowl, loopDeck };
  }, [geos]);

  const mats = useMemo(() => {
    const marbleTex = getVeinedMarbleTexture();
    const marbleMat = new THREE.MeshPhysicalMaterial();
    marbleMat.map = marbleTex;
    marbleMat.color.set('#faf7f0');
    marbleMat.roughness = 0.16;
    marbleMat.metalness = 0.08;
    marbleMat.clearcoat = 0.85;
    marbleMat.clearcoatRoughness = 0.14;
    marbleMat.envMapIntensity = 1.45;

    const marbleFloorTex = marbleTex.clone();
    marbleFloorTex.needsUpdate = true;
    marbleFloorTex.repeat.set(8, 8);
    const marbleFloorMat = new THREE.MeshPhysicalMaterial();
    marbleFloorMat.map = marbleFloorTex;
    marbleFloorMat.color.set('#f4efe4');
    marbleFloorMat.roughness = 0.16;
    marbleFloorMat.metalness = 0.1;
    marbleFloorMat.clearcoat = 0.9;
    marbleFloorMat.clearcoatRoughness = 0.12;
    marbleFloorMat.envMapIntensity = 1.5;

    const antiqueGold = new THREE.MeshStandardMaterial();
    antiqueGold.color.set('#d4a84f');
    antiqueGold.emissive.set('#966316');
    antiqueGold.emissiveIntensity = 0.38;
    antiqueGold.metalness = 0.92;
    antiqueGold.roughness = 0.22;
    antiqueGold.envMapIntensity = 1.9;

    const goldGlow = new THREE.MeshStandardMaterial();
    goldGlow.color.set('#fde68a');
    goldGlow.emissive.set('#f59e0b');
    goldGlow.emissiveIntensity = 2.2;

    const palaceUplight = new THREE.MeshStandardMaterial();
    palaceUplight.color.set('#ffe4a3');
    palaceUplight.emissive.set('#f59e0b');
    palaceUplight.emissiveIntensity = 1.6;

    const clerestoryGlass = new THREE.MeshStandardMaterial();
    clerestoryGlass.color.set('#bae6fd');
    clerestoryGlass.emissive.set('#7dd3fc');
    clerestoryGlass.emissiveIntensity = 0.95;
    clerestoryGlass.transparent = true;
    clerestoryGlass.opacity = 0.52;
    clerestoryGlass.roughness = 0.1;
    clerestoryGlass.metalness = 0.45;

    const fountainWater = new THREE.MeshStandardMaterial();
    fountainWater.color.set('#0e7490');
    fountainWater.emissive.set('#22d3ee');
    fountainWater.emissiveIntensity = 0.65;
    fountainWater.roughness = 0.08;
    fountainWater.metalness = 0.85;

    const obsidianTrim = new THREE.MeshStandardMaterial();
    obsidianTrim.color.set('#111827');
    obsidianTrim.metalness = 0.72;
    obsidianTrim.roughness = 0.2;

    const domeOuter = new THREE.MeshPhysicalMaterial();
    domeOuter.map = marbleTex;
    domeOuter.color.set('#f8f4ea');
    domeOuter.roughness = 0.2;
    domeOuter.metalness = 0.12;
    domeOuter.clearcoat = 0.75;
    domeOuter.side = THREE.DoubleSide;
    domeOuter.envMapIntensity = 1.4;

    const tarmac = new THREE.MeshStandardMaterial();
    tarmac.color.set('#1b2028');
    tarmac.roughness = 0.46;
    tarmac.metalness = 0.2;

    const kerbTex = getF1KerbTexture();
    kerbTex.repeat.set(16, 1);
    const kerbMat = new THREE.MeshStandardMaterial();
    kerbMat.map = kerbTex;
    kerbMat.roughness = 0.58;
    kerbMat.metalness = 0.08;

    const checkerTex = getF1CheckeredTexture();
    checkerTex.repeat.set(6, 1);
    const checkerMat = new THREE.MeshStandardMaterial();
    checkerMat.map = checkerTex;
    checkerMat.roughness = 0.38;

    const boostTex = getBoostChevronTexture();
    const boostMat = new THREE.MeshBasicMaterial();
    boostMat.map = boostTex;
    boostMat.color.set('#22d3ee');
    boostMat.transparent = true;
    boostMat.opacity = 0.92;
    boostMat.depthWrite = false;
    boostMat.blending = THREE.AdditiveBlending;

    const f1Red = new THREE.MeshStandardMaterial();
    f1Red.color.set('#dc2626');
    f1Red.emissive.set('#991b1b');
    f1Red.emissiveIntensity = 0.45;
    f1Red.roughness = 0.28;
    f1Red.metalness = 0.45;

    const f1White = new THREE.MeshStandardMaterial();
    f1White.color.set('#e5e9f0');
    f1White.roughness = 0.35;
    f1White.metalness = 0.25;

    const darkSteel = new THREE.MeshStandardMaterial();
    darkSteel.color.set('#232934');
    darkSteel.metalness = 0.85;
    darkSteel.roughness = 0.32;

    const vipGlass = new THREE.MeshStandardMaterial();
    vipGlass.color.set('#0e2a42');
    vipGlass.emissive.set('#0284c7');
    vipGlass.emissiveIntensity = 0.28;
    vipGlass.metalness = 0.92;
    vipGlass.roughness = 0.12;

    const cyanRing = new THREE.MeshBasicMaterial();
    cyanRing.color.set('#00e5ff');
    cyanRing.transparent = true;
    cyanRing.opacity = 0.78;
    cyanRing.blending = THREE.AdditiveBlending;
    cyanRing.depthWrite = false;

    const floodWhite = new THREE.MeshBasicMaterial();
    floodWhite.color.set('#f8fafc');

    const loopDeckMat = new THREE.MeshStandardMaterial();
    loopDeckMat.color.set('#1f2631');
    loopDeckMat.emissive.set('#0e7490');
    loopDeckMat.emissiveIntensity = 0.18;
    loopDeckMat.roughness = 0.42;
    loopDeckMat.metalness = 0.52;
    loopDeckMat.side = THREE.DoubleSide;

    const board150 = new THREE.MeshBasicMaterial();
    board150.map = createMarkerBoardTexture('150M');
    const board100 = new THREE.MeshBasicMaterial();
    board100.map = createMarkerBoardTexture('100M');
    const board50 = new THREE.MeshBasicMaterial();
    board50.map = createMarkerBoardTexture('50M');

    return {
      marbleMat,
      marbleFloorMat,
      marbleFloorTex,
      antiqueGold,
      goldGlow,
      palaceUplight,
      clerestoryGlass,
      fountainWater,
      obsidianTrim,
      domeOuter,
      tarmac,
      kerbMat,
      checkerMat,
      boostMat,
      f1Red,
      f1White,
      darkSteel,
      vipGlass,
      cyanRing,
      floodWhite,
      loopDeckMat,
      board150,
      board100,
      board50,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      mats.marbleFloorTex.dispose();
      Object.entries(mats).forEach(([k, v]) => {
        if (k !== 'marbleFloorTex' && 'dispose' in v) (v as THREE.Material).dispose();
      });
    };
  }, [geos, mats]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() * 0.001;
    const night = dayNightBridge.nightFactor;

    // Make the Imperial Palace glow like a jewel at dusk & starry night!
    const pState = unifiedDestructionEngine.palace;
    const warningActive = pState.warningTimerSec > 0 && !pState.domeCollapsing;
    if (warningActive) {
      const flash = 0.5 + 0.5 * Math.sin(now * 16.0);
      mats.palaceUplight.emissive.set('#ff3b1f');
      mats.palaceUplight.emissiveIntensity = 1.6 + flash * 3.8;
    } else {
      mats.palaceUplight.emissive.set('#ffdfb0');
      mats.palaceUplight.emissiveIntensity = 0.25 + night * 2.4;
    }
    mats.goldGlow.emissiveIntensity = 0.9 + night * 2.1;
    mats.clerestoryGlass.emissiveIntensity = 0.2 + night * 1.45;
    mats.fountainWater.emissiveIntensity = 0.22 + night * 0.95;

    if (superDomeGroupRef.current) {
      superDomeGroupRef.current.position.y = pState.domeDropY;
    }

    if (coreEmblemRef.current) {
      coreEmblemRef.current.rotation.y += dt * 0.85;
      coreEmblemRef.current.position.y = MARBLE_DOME.plinthHeight + 6.2 + Math.sin(now * 2.1) * 0.45;
    }
    if (coreRingRef.current) {
      coreRingRef.current.rotation.z -= dt * 0.65;
    }
    for (let i = 0; i < chandelierRefs.current.length; i++) {
      const ch = chandelierRefs.current[i];
      if (!ch) continue;
      const chState = pState.chandeliers[i % pState.chandeliers.length];
      if (chState && chState.dropped) {
        const baseCy = i === 0 ? 44 : 29;
        ch.position.y = Math.max(MARBLE_DOME.plinthHeight + 1.4, chState.y + pState.domeDropY * 0.3);
        if (!chState.landed) ch.rotation.y += dt * 1.8;
        else ch.rotation.z = 0.24 * (i % 2 === 0 ? 1 : -1);
        void baseCy;
      } else {
        ch.position.y = (i === 0 ? 44 : 29) + pState.domeDropY;
        ch.rotation.y += dt * (i % 2 === 0 ? 0.14 : -0.14);
      }
    }

    const cycle = now % 6;
    for (let i = 0; i < gantryLightsRef.current.length; i++) {
      const lm = gantryLightsRef.current[i];
      if (!lm) continue;
      if (cycle < 4.0) {
        const lit = i % 5 <= Math.floor(cycle * 1.25);
        lm.color.set(lit ? '#ff1a35' : '#2a0b10');
        lm.emissive.set(lit ? '#ff1a35' : '#000000');
        lm.emissiveIntensity = lit ? 3.5 : 0;
      } else {
        lm.color.set('#10b981');
        lm.emissive.set('#10b981');
        lm.emissiveIntensity = 3.8;
      }
    }

    for (let i = 0; i < aerialRingRefs.current.length; i++) {
      const rm = aerialRingRefs.current[i];
      if (rm) rm.rotation.z += dt * (i % 2 === 0 ? 1.1 : -1.1);
    }

    const pillars = pillarsRef.current;
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      const pg = pillarGroupRefs.current[i];
      const stub = pillarStubRefs.current[i];
      const broken = p.hp <= 0;
      if (pg) pg.visible = !broken;
      if (stub) stub.visible = broken;
    }
  });

  const domeBaseY = MARBLE_DOME.plinthHeight + MARBLE_DOME.pillarHeight;
  const domeR = MARBLE_DOME.domeRadius;
  const domeScaleY = (MARBLE_DOME.domeHeight - domeBaseY) / domeR;
  const ribAngles = useMemo(
    () => Array.from({ length: MARBLE_DOME.ribCount }, (_, i) => (i / MARBLE_DOME.ribCount) * Math.PI * 2),
    []
  );
  const wingRibAngles = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    []
  );
  const outerColAngles = useMemo(
    () => Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2),
    []
  );
  const initialPillars = useMemo(() => pillarsRef.current, [pillarsRef]);

  return (
    <group name="grand-central-palace-and-f1-arena">
      {/* ════════════════════════════════════════════════════════════════ */}
      {/* 1. EXTREME IMPERIAL MARBLE & GOLD GRAND CENTRAL PALACE (260x260) */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <group name="imperial-grand-central-palace">
        {/* Stepped Monumental Obsidian & Veined Ivory Marble Foundation Terrace (260 x 260) */}
        <mesh position={[0, 0.25, 0]} material={mats.obsidianTrim} receiveShadow>
          <boxGeometry args={[MARBLE_DOME.coreHalf * 2, 0.5, MARBLE_DOME.coreHalf * 2]} />
        </mesh>
        <mesh position={[0, MARBLE_DOME.plinthHeight * 0.5, 0]} material={mats.marbleFloorMat} receiveShadow>
          <cylinderGeometry args={[MARBLE_DOME.plinthRadius, MARBLE_DOME.plinthRadius + 3.0, MARBLE_DOME.plinthHeight, 64]} />
        </mesh>
        {/* Obsidian & Gold Inlaid Royal Rotunda Floor Pattern */}
        <mesh position={[0, MARBLE_DOME.plinthHeight + 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.antiqueGold}>
          <ringGeometry args={[MARBLE_DOME.plinthRadius - 2.6, MARBLE_DOME.plinthRadius - 0.2, 64]} />
        </mesh>
        <mesh position={[0, MARBLE_DOME.plinthHeight + 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.obsidianTrim}>
          <ringGeometry args={[42, 48, 48]} />
        </mesh>
        <mesh position={[0, MARBLE_DOME.plinthHeight + 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.antiqueGold}>
          <ringGeometry args={[26, 28, 48]} />
        </mesh>

        {/* Reflective Water-Fountain Strips flanking outer ceremonial corners (zero collider block!) */}
        {[
          [-92, -92], [92, -92], [-92, 92], [92, 92],
        ].map(([fx, fz], fi) => (
          <group key={`fountain-${fi}`} position={[fx, 0.65, fz]}>
            <mesh material={mats.marbleMat}><boxGeometry args={[42, 0.9, 14]} /></mesh>
            <mesh position={[0, 0.48, 0]} material={mats.fountainWater}><boxGeometry args={[38, 0.14, 10]} /></mesh>
            <mesh position={[0, 1.8, 0]} material={mats.antiqueGold}><cylinderGeometry args={[0.9, 1.6, 2.8, 10]} /></mesh>
            <mesh position={[0, 3.6, 0]} material={mats.palaceUplight}><sphereGeometry args={[0.9, 8, 8]} /></mesh>
          </group>
        ))}

        {/* 3 Giant 28u-Wide Cardinal Entry Ramps (W, S, N) */}
        {[
          { x: -MARBLE_DOME.plinthRadius, z: 0, rotY: 0 },
          { x: 0, z: MARBLE_DOME.plinthRadius, rotY: Math.PI * 0.5 },
          { x: 0, z: -MARBLE_DOME.plinthRadius, rotY: -Math.PI * 0.5 },
        ].map((r, i) => (
          <group key={i} position={[r.x, 0, r.z]} rotation={[0, r.rotY, 0]}>
            <mesh geometry={geos.marbleRamp} material={mats.marbleMat} receiveShadow />
            <mesh position={[-MARBLE_DOME.rampLength * 0.5, MARBLE_DOME.plinthHeight * 0.5 + 0.14, MARBLE_DOME.rampWidth * 0.5 - 0.35]} rotation={[0, 0, Math.atan2(MARBLE_DOME.plinthHeight, MARBLE_DOME.rampLength)]} material={mats.antiqueGold}>
              <boxGeometry args={[MARBLE_DOME.rampLength + 0.6, 0.3, 0.7]} />
            </mesh>
            <mesh position={[-MARBLE_DOME.rampLength * 0.5, MARBLE_DOME.plinthHeight * 0.5 + 0.14, -(MARBLE_DOME.rampWidth * 0.5 - 0.35)]} rotation={[0, 0, Math.atan2(MARBLE_DOME.plinthHeight, MARBLE_DOME.rampLength)]} material={mats.antiqueGold}>
              <boxGeometry args={[MARBLE_DOME.rampLength + 0.6, 0.3, 0.7]} />
            </mesh>
          </group>
        ))}

        {/* Solid Sloped East Grand Arch Launch Ramp (x=112..134, y=2.0 -> 5.4) */}
        <group position={[MARBLE_DOME.eastLaunchRamp.startX, 0, 0]} name="east-marble-launch-ramp">
          <mesh geometry={geos.eastLaunchRamp} material={mats.marbleMat} receiveShadow />
          <mesh
            position={[
              MARBLE_DOME.eastLaunchRamp.length * 0.5,
              (MARBLE_DOME.eastLaunchRamp.startY + MARBLE_DOME.eastLaunchRamp.endY) * 0.5 + 0.16,
              MARBLE_DOME.eastLaunchRamp.width * 0.5 - 0.35,
            ]}
            rotation={[0, 0, Math.atan2(MARBLE_DOME.eastLaunchRamp.endY - MARBLE_DOME.eastLaunchRamp.startY, MARBLE_DOME.eastLaunchRamp.length)]}
            material={mats.goldGlow}
          >
            <boxGeometry args={[MARBLE_DOME.eastLaunchRamp.length + 0.6, 0.32, 0.7]} />
          </mesh>
          <mesh
            position={[
              MARBLE_DOME.eastLaunchRamp.length * 0.5,
              (MARBLE_DOME.eastLaunchRamp.startY + MARBLE_DOME.eastLaunchRamp.endY) * 0.5 + 0.16,
              -(MARBLE_DOME.eastLaunchRamp.width * 0.5 - 0.35),
            ]}
            rotation={[0, 0, Math.atan2(MARBLE_DOME.eastLaunchRamp.endY - MARBLE_DOME.eastLaunchRamp.startY, MARBLE_DOME.eastLaunchRamp.length)]}
            material={mats.goldGlow}
          >
            <boxGeometry args={[MARBLE_DOME.eastLaunchRamp.length + 0.6, 0.32, 0.7]} />
          </mesh>
        </group>

        {/* Interior Sweeping Grand Marble Sky-Ramps inside the Cathedral Hall */}
        {MARBLE_DOME.interiorRamps.map((ir) => (
          <group key={ir.id} position={[ir.x, MARBLE_DOME.plinthHeight, ir.z]} rotation={[0, ir.yaw, 0]}>
            <mesh geometry={geos.interiorRamp} material={mats.marbleMat} receiveShadow />
            <mesh position={[-ir.w * 0.5 + 0.3, ir.height * 0.5, 0]} rotation={[-Math.atan2(ir.height, ir.len), 0, 0]} material={mats.antiqueGold}>
              <boxGeometry args={[0.5, 0.4, Math.hypot(ir.len, ir.height)]} />
            </mesh>
            <mesh position={[ir.w * 0.5 - 0.3, ir.height * 0.5, 0]} rotation={[-Math.atan2(ir.height, ir.len), 0, 0]} material={mats.antiqueGold}>
              <boxGeometry args={[0.5, 0.4, Math.hypot(ir.len, ir.height)]} />
            </mesh>
          </group>
        ))}

        {/* 16 Destructible Massive Fluted Marble Cathedral Columns (34u tall!) */}
        {initialPillars.map((p, idx) => (
          <group key={p.id} position={[p.x, MARBLE_DOME.plinthHeight, p.z]}>
            <group ref={(el) => { pillarGroupRefs.current[idx] = el; }}>
              <mesh position={[0, 1.3, 0]} material={mats.obsidianTrim}>
                <boxGeometry args={[5.2, 2.6, 5.2]} />
              </mesh>
              <mesh position={[0, 2.9, 0]} material={mats.antiqueGold}>
                <boxGeometry args={[4.6, 0.65, 4.6]} />
              </mesh>
              <mesh position={[0, p.height * 0.5, 0]} material={mats.marbleMat} castShadow receiveShadow>
                <cylinderGeometry args={[p.radius * 0.9, p.radius, p.height - 3.6, 14]} />
              </mesh>
              <mesh position={[0, p.height * 0.5, 0]} material={mats.antiqueGold}>
                <cylinderGeometry args={[p.radius * 1.05, p.radius * 1.05, 0.72, 14]} />
              </mesh>
              <mesh position={[0, p.height - 1.6, 0]} material={mats.palaceUplight}>
                <cylinderGeometry args={[p.radius * 1.08, p.radius * 1.08, 0.5, 14]} />
              </mesh>
              <mesh position={[0, p.height - 0.75, 0]} material={mats.marbleMat}>
                <boxGeometry args={[5.6, 1.5, 5.6]} />
              </mesh>
            </group>
            <mesh
              ref={(el) => { pillarStubRefs.current[idx] = el; }}
              position={[0, 1.1, 0]}
              visible={false}
              material={mats.marbleMat}
            >
              <cylinderGeometry args={[1.6, 2.3, 2.2, 8]} />
            </mesh>
          </group>
        ))}

        {/* Outer Tiered Marble Colonnade Ring (skips wide 28u N/S/E/W driving arches!) */}
        {outerColAngles.map((ang, i) => {
          const cx = Math.cos(ang) * (MARBLE_DOME.plinthRadius - 4);
          const cz = Math.sin(ang) * (MARBLE_DOME.plinthRadius - 4);
          if (Math.abs(cx) < 18 || Math.abs(cz) < 18) return null; // keeps 28u vaulted arches completely wide open!
          return (
            <group key={`ocol-${i}`} position={[cx, MARBLE_DOME.plinthHeight, cz]}>
              <mesh position={[0, 11.5, 0]} material={mats.marbleMat}>
                <cylinderGeometry args={[1.15, 1.35, 23, 8]} />
              </mesh>
              <mesh position={[0, 23.2, 0]} material={mats.antiqueGold}>
                <boxGeometry args={[3.1, 0.75, 3.1]} />
              </mesh>
              <mesh position={[0, 1.2, 0]} material={mats.palaceUplight}>
                <boxGeometry args={[2.8, 0.4, 2.8]} />
              </mesh>
            </group>
          );
        })}

        {/* Drum Entablature, Crystal Clerestory Gallery & 92u Super-Dome (drops vertically on collapse!) */}
        <group ref={superDomeGroupRef} name="palace-super-dome-crush-group">
          <mesh position={[0, domeBaseY + 3.2, 0]} material={mats.marbleMat}>
            <cylinderGeometry args={[domeR + 2.4, domeR + 2.8, 6.4, 56, 1, true]} />
          </mesh>
          <mesh position={[0, domeBaseY + 8.5, 0]} material={mats.clerestoryGlass}>
            <cylinderGeometry args={[domeR + 0.8, domeR + 0.8, 5.2, 48, 1, true]} />
          </mesh>
          <mesh position={[0, domeBaseY, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.antiqueGold}>
            <torusGeometry args={[domeR + 1.8, 1.25, 10, 56]} />
          </mesh>
          <mesh position={[0, domeBaseY + 6.4, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.palaceUplight}>
            <torusGeometry args={[domeR + 1.4, 0.55, 8, 56]} />
          </mesh>

          {/* COLOSSAL 92-UNIT CENTRAL SUPER-DOME with 24 Brushed Antique-Gold Arch Ribs & Sky Oculus */}
          <mesh position={[0, domeBaseY + 4.5, 0]} scale={[1, domeScaleY * 0.92, 1]} material={mats.domeOuter}>
            <sphereGeometry args={[domeR, 42, 18, 0, Math.PI * 2, 0.25, Math.PI * 0.5 - 0.25]} />
          </mesh>
          {ribAngles.map((ang, i) => (
            <mesh
              key={`rib-${i}`}
              position={[0, domeBaseY + 4.5, 0]}
              rotation={[0, ang, 0]}
              scale={[1, domeScaleY * 0.92, 1]}
              material={mats.antiqueGold}
            >
              <torusGeometry args={[domeR + 0.45, 0.65, 6, 32, Math.PI * 0.41]} />
            </mesh>
          ))}
          {/* Sunlit Sky Oculus Golden Crown Ring + Tall Imperial Spire */}
          <mesh position={[0, MARBLE_DOME.domeHeight - 0.8, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.goldGlow}>
            <torusGeometry args={[MARBLE_DOME.oculusRadius, 1.25, 10, 36]} />
          </mesh>
        </group>
        {/* Hanging Giant Golden Palace Chandeliers illuminating interior vaults */}
        {[
          [0, 44, 0],
          [0, 29, -38],
          [0, 29, 38],
          [-38, 29, 0],
          [38, 29, 0],
        ].map(([cx, cy, cz], ci) => (
          <group
            key={`chan-${ci}`}
            ref={(el) => { chandelierRefs.current[ci] = el; }}
            position={[cx, cy, cz]}
          >
            <mesh material={mats.antiqueGold}><cylinderGeometry args={[0.3, 0.3, 20, 6]} /></mesh>
            <mesh position={[0, -10, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.palaceUplight}>
              <torusGeometry args={[ci === 0 ? 11 : 5.5, 0.48, 8, 20]} />
            </mesh>
            <mesh position={[0, -12, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.goldGlow}>
              <torusGeometry args={[ci === 0 ? 7.2 : 3.4, 0.36, 8, 16]} />
            </mesh>
          </group>
        ))}

        {/* 4 Symmetrical Wing Palaces & Secondary 48u Gold-Ribbed Domes (N, S, E, W) */}
        {WING_PALACES.map((wing) => {
          const isNS = wing.cardinal === 'N' || wing.cardinal === 'S';
          const archOffset = 22;
          return (
            <group key={wing.id} position={[wing.x, MARBLE_DOME.plinthHeight, wing.z]}>
              {/* Giant 28u-wide vaulted marble entry arch flanking piers (zero blocking inside lane!) */}
              <mesh position={isNS ? [-archOffset, 13, 0] : [0, 13, -archOffset]} material={mats.marbleMat}>
                <boxGeometry args={[12, 26, 12]} />
              </mesh>
              <mesh position={isNS ? [archOffset, 13, 0] : [0, 13, archOffset]} material={mats.marbleMat}>
                <boxGeometry args={[12, 26, 12]} />
              </mesh>
              {/* Ornate gilded cornice entablature spanning cleanly over 28u drivable arch */}
              <mesh position={[0, 27.5, 0]} material={mats.marbleMat}>
                <boxGeometry args={[isNS ? 58 : 16, 4.5, isNS ? 16 : 58]} />
              </mesh>
              <mesh position={[0, 30.2, 0]} material={mats.antiqueGold}>
                <boxGeometry args={[isNS ? 60 : 18, 1.2, isNS ? 18 : 60]} />
              </mesh>
              <mesh position={[0, 25.0, 0]} material={mats.palaceUplight}>
                <boxGeometry args={[isNS ? 52 : 14, 0.55, isNS ? 14 : 52]} />
              </mesh>
              {/* Secondary 48u Gold-Ribbed Marble Dome */}
              <mesh position={[0, 30.5, 0]} material={mats.domeOuter} scale={[1, 0.72, 1]}>
                <sphereGeometry args={[wing.domeRadius, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
              </mesh>
              {wingRibAngles.map((ra, ri) => (
                <mesh
                  key={`wr-${ri}`}
                  position={[0, 30.5, 0]}
                  rotation={[0, ra, 0]}
                  scale={[1, 0.72, 1]}
                  material={mats.antiqueGold}
                >
                  <torusGeometry args={[wing.domeRadius + 0.3, 0.42, 6, 20, Math.PI * 0.5]} />
                </mesh>
              ))}
              {/* Golden Spire Crown */}
              <mesh position={[0, 48.0, 0]} material={mats.goldGlow}>
                <coneGeometry args={[1.6, 10, 8]} />
              </mesh>
            </group>
          );
        })}

        {/* Central Rotating Golden Imperial Core Emblem */}
        <group position={[0, MARBLE_DOME.plinthHeight, 0]}>
          <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.goldGlow}>
            <ringGeometry args={[12.5, 14.0, 40]} />
          </mesh>
          <mesh ref={coreRingRef} position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.cyanRing}>
            <ringGeometry args={[8.5, 9.4, 6]} />
          </mesh>
        </group>
        <group ref={coreEmblemRef} position={[0, MARBLE_DOME.plinthHeight + 6.2, 0]}>
          <mesh material={mats.goldGlow}><octahedronGeometry args={[2.1, 0]} /></mesh>
          <mesh rotation={[Math.PI / 4, 0, 0]} material={mats.antiqueGold}><torusGeometry args={[3.4, 0.2, 8, 28]} /></mesh>
          <mesh rotation={[0, Math.PI / 4, Math.PI / 2]} material={mats.cyanRing}><torusGeometry args={[4.2, 0.12, 6, 32]} /></mesh>
        </group>

        {/* Zero-Padding Flush Physics Colliders for Grand Central Palace Plinth, Ramps, Columns & Arch Piers */}
        <RigidBody type="fixed" colliders={false} friction={1.05} restitution={0.08}>
          <CylinderCollider
            args={[MARBLE_DOME.plinthHeight * 0.5, MARBLE_DOME.plinthRadius]}
            position={[0, MARBLE_DOME.plinthHeight * 0.5 - 0.08, 0]}
          />
          {worldColliders.marbleRamps.map((mr, i) => (
            <TrimeshCollider key={`mr-col-${i}`} args={[mr.vertices, mr.indices]} friction={1.05} restitution={0.08} />
          ))}
          {worldColliders.interiorRamps.map((ir, i) => (
            <TrimeshCollider key={`ir-col-${i}`} args={[ir.vertices, ir.indices]} friction={1.05} restitution={0.08} />
          ))}
          {initialPillars.map((p) => (
            <CylinderCollider
              key={`mp-col-${p.id}`}
              args={[p.height * 0.5, p.radius]}
              position={[p.x, MARBLE_DOME.plinthHeight + p.height * 0.5, p.z]}
              friction={0.6}
              restitution={0.22}
            />
          ))}
          {/* Exact 1:1 flush wing arch piers (leaves 28u-wide driving arches clear!) */}
          {WING_PALACES.map((wing) => {
            const isNS = wing.cardinal === 'N' || wing.cardinal === 'S';
            const off = 22;
            return (
              <group key={`wcol-${wing.id}`}>
                <CuboidCollider
                  args={[6, 13, 6]}
                  position={[wing.x + (isNS ? -off : 0), MARBLE_DOME.plinthHeight + 13, wing.z + (isNS ? 0 : -off)]}
                />
                <CuboidCollider
                  args={[6, 13, 6]}
                  position={[wing.x + (isNS ? off : 0), MARBLE_DOME.plinthHeight + 13, wing.z + (isNS ? 0 : off)]}
                />
              </group>
            );
          })}
        </RigidBody>
      </group>

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* 2. EXPANDED F1 GRAND PRIX STUNT ARENA (EAST / SE DISTRICT)      */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <group name="f1-grand-prix-arena">
        <mesh position={[F1_ARENA.centerX, 0.03, F1_ARENA.centerZ]} rotation={[-Math.PI / 2, 0, 0]} material={mats.tarmac} receiveShadow>
          <planeGeometry args={[F1_ARENA.halfW * 2, F1_ARENA.halfD * 2]} />
        </mesh>

        <mesh position={[F1_ARENA.centerX, 0.08, F1_ARENA.centerZ - F1_ARENA.halfD + 2]} material={mats.kerbMat}>
          <boxGeometry args={[F1_ARENA.halfW * 2 - 4, 0.16, 3.2]} />
        </mesh>
        <mesh position={[F1_ARENA.centerX, 0.08, F1_ARENA.centerZ + F1_ARENA.halfD - 2]} material={mats.kerbMat}>
          <boxGeometry args={[F1_ARENA.halfW * 2 - 4, 0.16, 3.2]} />
        </mesh>
        <mesh position={[F1_ARENA.centerX - F1_ARENA.halfW + 2, 0.08, F1_ARENA.centerZ]} material={mats.kerbMat}>
          <boxGeometry args={[3.2, 0.16, F1_ARENA.halfD * 2 - 4]} />
        </mesh>
        <mesh position={[F1_ARENA.centerX + F1_ARENA.halfW - 2, 0.08, F1_ARENA.centerZ]} material={mats.kerbMat}>
          <boxGeometry args={[3.2, 0.16, F1_ARENA.halfD * 2 - 4]} />
        </mesh>
        <mesh position={[F1_ARENA.loop.x, 0.06, F1_ARENA.centerZ + 44]} rotation={[-Math.PI / 2, 0, 0]} material={mats.checkerMat}>
          <planeGeometry args={[20, 5]} />
        </mesh>

        {/* Illuminated F1 Starting Gantries */}
        {[
          { x: F1_ARENA.gantryNorth.x, z: F1_ARENA.gantryNorth.z, rotY: 0 },
          { x: F1_ARENA.gantryWest.x, z: F1_ARENA.gantryWest.z, rotY: Math.PI / 2 },
        ].map((g, gi) => (
          <group key={gi} position={[g.x, 0, g.z]} rotation={[0, g.rotY, 0]}>
            <mesh position={[-18, 6.2, 0]} material={mats.darkSteel}><boxGeometry args={[1.6, 12.4, 2.2]} /></mesh>
            <mesh position={[18, 6.2, 0]} material={mats.darkSteel}><boxGeometry args={[1.6, 12.4, 2.2]} /></mesh>
            <mesh position={[0, 11.4, 0]} material={mats.f1White}><boxGeometry args={[38, 2.6, 2.6]} /></mesh>
            <mesh position={[0, 12.9, 0]} material={mats.f1Red}><boxGeometry args={[39, 0.65, 2.9]} /></mesh>
            <mesh position={[0, 11.4, 1.35]} material={mats.checkerMat}><boxGeometry args={[32, 1.8, 0.1]} /></mesh>
            {[-6, -3, 0, 3, 6].map((lx, li) => (
              <mesh key={li} position={[lx, 9.8, 1.2]}>
                <boxGeometry args={[1.4, 0.9, 0.6]} />
                <meshStandardMaterial
                  ref={(el: THREE.MeshStandardMaterial | null) => { gantryLightsRef.current[gi * 5 + li] = el; }}
                  color="#ff1a35"
                  emissive="#ff1a35"
                  emissiveIntensity={3.5}
                />
              </mesh>
            ))}
          </group>
        ))}

        {/* Brake-Marker Boards */}
        {[
          { z: F1_ARENA.centerZ + 125, mat: mats.board150 },
          { z: F1_ARENA.centerZ + 90, mat: mats.board100 },
          { z: F1_ARENA.centerZ + 56, mat: mats.board50 },
        ].map((bm, i) => (
          <group key={i} position={[F1_ARENA.loop.x + 15, 0, bm.z]}>
            <mesh position={[0, 1.8, 0]} material={mats.darkSteel}><boxGeometry args={[0.28, 3.6, 0.28]} /></mesh>
            <mesh position={[0, 3.2, 0]} material={bm.mat}><boxGeometry args={[4.2, 2.1, 0.22]} /></mesh>
          </group>
        ))}

        {/* Pit-Lane Repair Bays */}
        <group position={[F1_ARENA.pitLane.x, 0, F1_ARENA.pitLane.z]}>
          <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.kerbMat}>
            <planeGeometry args={[16, 84]} />
          </mesh>
          <mesh position={[-12, 4.6, 0]} material={mats.f1White}><boxGeometry args={[12, 9.2, 76]} /></mesh>
          <mesh position={[-12, 9.6, 0]} material={mats.f1Red}><boxGeometry args={[13.2, 1.0, 78]} /></mesh>
          <mesh position={[-5.8, 5.2, 0]} material={mats.vipGlass}><boxGeometry args={[0.4, 3.6, 70]} /></mesh>
          <mesh position={[0, 6.2, 0]} material={mats.f1White}><boxGeometry args={[17, 0.65, 76]} /></mesh>
          <mesh position={[8.2, 6.2, 0]} material={mats.cyanRing}><boxGeometry args={[0.45, 0.35, 74]} /></mesh>
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[6, 4.6, 38]} position={[-12, 4.6, 0]} />
          </RigidBody>
        </group>

        {/* 360° VERTICAL LOOP-THE-LOOP */}
        <group position={[F1_ARENA.loop.x, 0, F1_ARENA.loop.z]}>
          <mesh geometry={geos.loopDeck} material={mats.loopDeckMat} />
          <mesh position={[-8.2, F1_ARENA.loop.radius + 0.4, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.f1Red}>
            <torusGeometry args={[F1_ARENA.loop.radius + 0.9, 0.72, 8, 48]} />
          </mesh>
          <mesh position={[8.2, F1_ARENA.loop.radius + 0.4, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.f1Red}>
            <torusGeometry args={[F1_ARENA.loop.radius + 0.9, 0.72, 8, 48]} />
          </mesh>
          <mesh position={[0, F1_ARENA.loop.radius + 0.2, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.cyanRing}>
            <torusGeometry args={[F1_ARENA.loop.radius - 0.1, 0.28, 6, 48]} />
          </mesh>
        </group>

        {/* Speed-Boost Chevron Pads */}
        {F1_ARENA.boostPads.map((bp, i) => (
          <mesh
            key={i}
            position={[bp.x, 0.08, bp.z]}
            rotation={[-Math.PI / 2, 0, i === 4 ? -Math.PI / 2 : 0]}
            material={mats.boostMat}
          >
            <planeGeometry args={[bp.w, bp.len]} />
          </mesh>
        ))}

        {/* Twin Sky Jumps */}
        {F1_ARENA.skyJumps.map((j, i) => (
          <group key={j.id} position={[j.x, 0, j.z]} rotation={[0, j.dirZ < 0 ? Math.PI : 0, 0]}>
            <mesh geometry={geos.skyJump} material={mats.darkSteel} receiveShadow />
            <mesh position={[-j.w * 0.5 + 0.4, 0.2, 0]} material={mats.kerbMat}><boxGeometry args={[0.8, 0.4, j.len]} /></mesh>
            <mesh position={[j.w * 0.5 - 0.4, 0.2, 0]} material={mats.kerbMat}><boxGeometry args={[0.8, 0.4, j.len]} /></mesh>
            <mesh position={[0, j.height + 0.08, j.len * 0.5 - 1.2]} material={mats.cyanRing}><boxGeometry args={[j.w, 0.22, 2.2]} /></mesh>
            <mesh ref={(el) => { aerialRingRefs.current[i] = el; }} position={[0, j.ringY, j.len * 0.5 + 22]} material={mats.cyanRing}>
              <torusGeometry args={[8.0, 0.48, 8, 28]} />
            </mesh>
          </group>
        ))}

        {/* 42° Banked Wall-Ride Bowl */}
        <group position={[F1_ARENA.bowl.x, 0, F1_ARENA.bowl.z]}>
          <mesh geometry={geos.bowl} material={mats.tarmac} receiveShadow />
          <mesh position={[0, F1_ARENA.bowl.rimHeight + 0.55, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.kerbMat}>
            <torusGeometry args={[F1_ARENA.bowl.radius + 1.2, 0.68, 8, 44]} />
          </mesh>
          <mesh position={[0, F1_ARENA.bowl.rimHeight - 2.2, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.f1Red}>
            <torusGeometry args={[F1_ARENA.bowl.radius - 1.2, 0.42, 6, 44]} />
          </mesh>
        </group>

        {/* Corkscrew Barrel-Roll Kicker */}
        <group position={[F1_ARENA.corkscrew.x, 0, F1_ARENA.corkscrew.z]} rotation={[0, Math.PI / 2, 0]}>
          <mesh geometry={geos.corkscrew} material={mats.darkSteel} receiveShadow />
          <mesh position={[0, F1_ARENA.corkscrew.height * 0.5, 0]} rotation={[0, 0, 0.28]} material={mats.goldGlow}>
            <boxGeometry args={[F1_ARENA.corkscrew.w, 0.24, F1_ARENA.corkscrew.len * 0.96]} />
          </mesh>
          <mesh ref={(el) => { aerialRingRefs.current[2] = el; }} position={[0, 11.2, F1_ARENA.corkscrew.len * 0.5 + 18]} material={mats.goldGlow}>
            <torusGeometry args={[7.2, 0.42, 8, 24]} />
          </mesh>
        </group>

        <RigidBody type="fixed" colliders={false} friction={1.05} restitution={0.08}>
          {worldColliders.skyJumps.map((sj, i) => (
            <TrimeshCollider key={`sj-col-${i}`} args={[sj.vertices, sj.indices]} friction={1.05} restitution={0.08} />
          ))}
          <TrimeshCollider args={[worldColliders.corkscrew.vertices, worldColliders.corkscrew.indices]} friction={1.05} restitution={0.08} />
          <TrimeshCollider args={[worldColliders.bowl.vertices, worldColliders.bowl.indices]} friction={1.05} restitution={0.08} />
          <TrimeshCollider args={[worldColliders.loopDeck.vertices, worldColliders.loopDeck.indices]} friction={1.05} restitution={0.08} />
          <CuboidCollider args={[0.8, 6.2, 1.1]} position={[F1_ARENA.gantryNorth.x - 18, 6.2, F1_ARENA.gantryNorth.z]} restitution={0.25} />
          <CuboidCollider args={[0.8, 6.2, 1.1]} position={[F1_ARENA.gantryNorth.x + 18, 6.2, F1_ARENA.gantryNorth.z]} restitution={0.25} />
          <CuboidCollider args={[1.1, 6.2, 0.8]} position={[F1_ARENA.gantryWest.x, 6.2, F1_ARENA.gantryWest.z - 18]} restitution={0.25} />
          <CuboidCollider args={[1.1, 6.2, 0.8]} position={[F1_ARENA.gantryWest.x, 6.2, F1_ARENA.gantryWest.z + 18]} restitution={0.25} />
        </RigidBody>
      </group>
    </group>
  );
}
