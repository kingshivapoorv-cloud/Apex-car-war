import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import {
  abs,
  color,
  float,
  mix,
  positionWorld,
  sin,
  smoothstep,
  time,
} from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  CITY_HALF,
  CITY_SIZE,
  COAST_WATERLINE_X,
  COAST_WATERLINE_Z,
  PLAZA_HALF,
  SIDEWALK_HEIGHT,
  getSharedCityLayout,
} from '../engine/cityLayout';
import {
  getBrutalistFacadeTexture,
  getCoastalTerraceFacadeTexture,
  getCrescentMoonTexture,
  getCyberMarketFacadeTexture,
  getGlassCurtainFacadeTexture,
  getIntersectionMarkingTexture,
  getPlazaHexTexture,
  getPuddlePatchTexture,
  getReactorPlatingFacadeTexture,
  getSeawallTexture,
  getSidewalkConcreteTexture,
  getSkyGradientTexture,
} from '../engine/cityTextures';

// Solid grounded wedge prism geometry for stunt jump ramps
function buildRampWedgeGeometry(w: number, len: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-len * 0.5, 0);
  shape.lineTo(len * 0.5, 0);
  shape.lineTo(len * 0.5, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Animated TSL rolling-wave ocean with moonlit specular glint & glowing cyan shoreline foam
function createOceanNodeMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  const wx = positionWorld.x;
  const wz = positionWorld.z;
  const wave1 = sin(wx.mul(0.085).add(time.mul(1.4)));
  const wave2 = sin(wz.mul(0.115).sub(time.mul(1.1)));
  const crest = wave1.add(wave2).mul(0.5).add(0.5);

  const deepCol = color('#051428');
  const midCol = color('#0e4166');
  const foamCol = color('#22d3ee');

  const distEdgeX = abs(wx.sub(COAST_WATERLINE_X));
  const distEdgeZ = abs(wz.sub(COAST_WATERLINE_Z));
  const edgeNear = smoothstep(float(28.0), float(0.0), distEdgeX.min(distEdgeZ));
  const foamWave = sin(wx.add(wz).mul(0.26).add(time.mul(2.8))).mul(0.5).add(0.5);
  const foamMask = edgeNear.mul(smoothstep(float(0.32), float(0.95), foamWave));

  mat.colorNode = mix(mix(deepCol, midCol, crest.mul(0.68)), foamCol, foamMask.mul(0.88));
  mat.emissiveNode = foamCol.mul(foamMask.mul(0.75).add(crest.mul(0.1)));
  mat.roughness = 0.12;
  mat.metalness = 0.78;
  mat.envMapIntensity = 2.1;
  return mat;
}

export interface CityWorldProps {
  roadColorMap: THREE.Texture;
  roadNormalMap: THREE.Texture;
}

export function CityWorld({ roadColorMap, roadNormalMap }: CityWorldProps) {
  const layout = useMemo(() => getSharedCityLayout(), []);
  const padRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const archHoloRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.InstancedMesh>(null);

  // Separate InstancedMesh refs for all 5 multi-part archetypes & urban furniture
  const glassBaseRef = useRef<THREE.InstancedMesh>(null);
  const glassMidRef = useRef<THREE.InstancedMesh>(null);
  const glassSpireRef = useRef<THREE.InstancedMesh>(null);
  const glassHeliRef = useRef<THREE.InstancedMesh>(null);
  const glassBeaconRef = useRef<THREE.InstancedMesh>(null);

  const brutBaseRef = useRef<THREE.InstancedMesh>(null);
  const brutDeckRef = useRef<THREE.InstancedMesh>(null);
  const brutBraceLRef = useRef<THREE.InstancedMesh>(null);
  const brutBraceRRef = useRef<THREE.InstancedMesh>(null);
  const brutHvacRef = useRef<THREE.InstancedMesh>(null);

  const marketBaseRef = useRef<THREE.InstancedMesh>(null);
  const marketUpperRef = useRef<THREE.InstancedMesh>(null);
  const marketAwningRef = useRef<THREE.InstancedMesh>(null);
  const marketSignRef = useRef<THREE.InstancedMesh>(null);
  const marketBillRef = useRef<THREE.InstancedMesh>(null);

  const reactBaseRef = useRef<THREE.InstancedMesh>(null);
  const reactSiloLRef = useRef<THREE.InstancedMesh>(null);
  const reactSiloRRef = useRef<THREE.InstancedMesh>(null);
  const reactDomeRef = useRef<THREE.InstancedMesh>(null);
  const reactPipeRef = useRef<THREE.InstancedMesh>(null);

  const coastTier1Ref = useRef<THREE.InstancedMesh>(null);
  const coastTier2Ref = useRef<THREE.InstancedMesh>(null);
  const coastTier3Ref = useRef<THREE.InstancedMesh>(null);
  const coastAtriumRef = useRef<THREE.InstancedMesh>(null);

  const sidewalkRef = useRef<THREE.InstancedMesh>(null);
  const curbRef = useRef<THREE.InstancedMesh>(null);
  const intersectionRef = useRef<THREE.InstancedMesh>(null);
  const puddleRef = useRef<THREE.InstancedMesh>(null);

  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const signalPoleRef = useRef<THREE.InstancedMesh>(null);
  const signalHeadRef = useRef<THREE.InstancedMesh>(null);
  const kioskRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const transformerRef = useRef<THREE.InstancedMesh>(null);
  const skylineRef = useRef<THREE.InstancedMesh>(null);

  const groups = useMemo(() => {
    const glass = layout.blocks.filter((b) => b.archetype === 'glass-spire');
    const brutal = layout.blocks.filter((b) => b.archetype === 'brutalist-truss');
    const market = layout.blocks.filter((b) => b.archetype === 'cyber-market');
    const reactor = layout.blocks.filter((b) => b.archetype === 'reactor-complex');
    const coast = layout.blocks.filter((b) => b.archetype === 'coastal-terrace');
    const lamps = layout.props.filter((p) => p.kind === 'lamp');
    const signals = layout.props.filter((p) => p.kind === 'signal');
    const kiosks = layout.props.filter((p) => p.kind === 'kiosk');
    const bollards = layout.props.filter((p) => p.kind === 'bollard');
    const transformers = layout.props.filter((p) => p.kind === 'transformer');
    return { glass, brutal, market, reactor, coast, lamps, signals, kiosks, bollards, transformers };
  }, [layout]);

  const mats = useMemo(() => {
    // Layer A: Real CDN asphalt maps tiled cleanly across the 960x960 street grid
    roadColorMap.wrapS = THREE.RepeatWrapping;
    roadColorMap.wrapT = THREE.RepeatWrapping;
    roadColorMap.repeat.set(32, 32);
    roadNormalMap.wrapS = THREE.RepeatWrapping;
    roadNormalMap.wrapT = THREE.RepeatWrapping;
    roadNormalMap.repeat.set(32, 32);

    const roadMat = new THREE.MeshStandardNodeMaterial();
    roadMat.map = roadColorMap;
    roadMat.normalMap = roadNormalMap;
    roadMat.roughness = 0.44;
    roadMat.metalness = 0.24;
    roadMat.envMapIntensity = 1.35;

    // Layer B: Intersections & puddle specular decals
    const interMat = new THREE.MeshBasicNodeMaterial();
    interMat.map = getIntersectionMarkingTexture();
    interMat.transparent = true;
    interMat.depthWrite = false;

    const puddleMat = new THREE.MeshBasicNodeMaterial();
    puddleMat.map = getPuddlePatchTexture();
    puddleMat.transparent = true;
    puddleMat.opacity = 0.48;
    puddleMat.depthWrite = false;
    puddleMat.blending = THREE.AdditiveBlending;

    // Layer C: Lighter concrete pedestrian sidewalks + darker beveled curbs
    const sidewalkMat = new THREE.MeshStandardNodeMaterial();
    sidewalkMat.map = getSidewalkConcreteTexture();
    sidewalkMat.roughness = 0.72;
    sidewalkMat.metalness = 0.14;

    const curbMat = new THREE.MeshStandardNodeMaterial();
    curbMat.color.set('#334155');
    curbMat.roughness = 0.65;
    curbMat.metalness = 0.25;

    // Dark obsidian Nexus hex plaza with crisp emissive cyan grooves
    const plazaTex = getPlazaHexTexture();
    const plazaMat = new THREE.MeshStandardNodeMaterial();
    plazaMat.color.set('#0c1424');
    plazaMat.map = plazaTex;
    plazaMat.emissive.set('#00e5ff');
    plazaMat.emissiveMap = plazaTex;
    plazaMat.emissiveIntensity = 0.56;
    plazaMat.roughness = 0.28;
    plazaMat.metalness = 0.64;
    plazaMat.envMapIntensity = 1.45;

    // 5 Distinct Procedural Facade Materials
    const glassTex = getGlassCurtainFacadeTexture();
    const glassMat = new THREE.MeshStandardNodeMaterial();
    glassMat.map = glassTex;
    glassMat.emissive.set('#7dd3fc');
    glassMat.emissiveMap = glassTex;
    glassMat.emissiveIntensity = 0.65;
    glassMat.roughness = 0.16;
    glassMat.metalness = 0.82;
    glassMat.envMapIntensity = 1.8;

    const brutTex = getBrutalistFacadeTexture();
    const brutMat = new THREE.MeshStandardNodeMaterial();
    brutMat.map = brutTex;
    brutMat.emissive.set('#fde68a');
    brutMat.emissiveMap = brutTex;
    brutMat.emissiveIntensity = 0.26;
    brutMat.roughness = 0.72;
    brutMat.metalness = 0.36;

    const marketTex = getCyberMarketFacadeTexture();
    const marketMat = new THREE.MeshStandardNodeMaterial();
    marketMat.map = marketTex;
    marketMat.emissive.set('#ff66b2');
    marketMat.emissiveMap = marketTex;
    marketMat.emissiveIntensity = 0.78;
    marketMat.roughness = 0.32;
    marketMat.metalness = 0.45;

    const reactTex = getReactorPlatingFacadeTexture();
    const reactMat = new THREE.MeshStandardNodeMaterial();
    reactMat.map = reactTex;
    reactMat.emissive.set('#f59e0b');
    reactMat.emissiveMap = reactTex;
    reactMat.emissiveIntensity = 0.48;
    reactMat.roughness = 0.48;
    reactMat.metalness = 0.72;

    const coastTex = getCoastalTerraceFacadeTexture();
    const coastMat = new THREE.MeshStandardNodeMaterial();
    coastMat.map = coastTex;
    coastMat.emissive.set('#67e8f9');
    coastMat.emissiveMap = coastTex;
    coastMat.emissiveIntensity = 0.56;
    coastMat.roughness = 0.22;
    coastMat.metalness = 0.62;

    const steelMat = new THREE.MeshStandardNodeMaterial();
    steelMat.color.set('#334155');
    steelMat.metalness = 0.82;
    steelMat.roughness = 0.34;

    const cyanNeonMat = new THREE.MeshStandardNodeMaterial();
    cyanNeonMat.color.set('#00e5ff');
    cyanNeonMat.emissive.set('#00e5ff');
    cyanNeonMat.emissiveIntensity = 2.6;

    const pinkNeonMat = new THREE.MeshStandardNodeMaterial();
    pinkNeonMat.color.set('#ff2e93');
    pinkNeonMat.emissive.set('#ff2e93');
    pinkNeonMat.emissiveIntensity = 2.8;

    const amberNeonMat = new THREE.MeshStandardNodeMaterial();
    amberNeonMat.color.set('#f59e0b');
    amberNeonMat.emissive.set('#f59e0b');
    amberNeonMat.emissiveIntensity = 2.4;

    const redBeaconMat = new THREE.MeshBasicNodeMaterial();
    redBeaconMat.color.set('#ff2a44');

    const warmLampMat = new THREE.MeshStandardNodeMaterial();
    warmLampMat.color.set('#fef08a');
    warmLampMat.emissive.set('#fde047');
    warmLampMat.emissiveIntensity = 3.0;

    const seawallMat = new THREE.MeshStandardNodeMaterial();
    seawallMat.map = getSeawallTexture();
    seawallMat.roughness = 0.62;
    seawallMat.metalness = 0.22;

    const oceanMat = createOceanNodeMaterial();

    const skyMat = new THREE.MeshBasicNodeMaterial();
    skyMat.map = getSkyGradientTexture();
    skyMat.side = THREE.BackSide;
    skyMat.depthWrite = false;
    skyMat.fog = false;

    const moonMat = new THREE.MeshBasicNodeMaterial();
    moonMat.map = getCrescentMoonTexture();
    moonMat.transparent = true;
    moonMat.depthWrite = false;
    moonMat.fog = false;
    moonMat.side = THREE.DoubleSide;

    const skylineMat = new THREE.MeshStandardNodeMaterial();
    skylineMat.color.set('#141c38');
    skylineMat.emissive.set('#283466');
    skylineMat.emissiveIntensity = 0.38;
    skylineMat.roughness = 0.55;
    skylineMat.metalness = 0.35;

    const padGlowMat = new THREE.MeshBasicNodeMaterial();
    padGlowMat.color.set('#10b981');
    padGlowMat.transparent = true;
    padGlowMat.opacity = 0.35;
    padGlowMat.depthWrite = false;
    padGlowMat.blending = THREE.AdditiveBlending;

    return {
      roadMat,
      interMat,
      puddleMat,
      sidewalkMat,
      curbMat,
      plazaMat,
      glassMat,
      brutMat,
      marketMat,
      reactMat,
      coastMat,
      steelMat,
      cyanNeonMat,
      pinkNeonMat,
      amberNeonMat,
      redBeaconMat,
      warmLampMat,
      seawallMat,
      oceanMat,
      skyMat,
      moonMat,
      skylineMat,
      padGlowMat,
    };
  }, [roadColorMap, roadNormalMap]);

  const rampGeos = useMemo(
    () => layout.ramps.map((r) => buildRampWedgeGeometry(r.w, r.len, r.height)),
    [layout]
  );

  useEffect(() => {
    return () => {
      rampGeos.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [rampGeos, mats]);

  // Populate all InstancedMesh transforms once cleanly
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const setI = (ref: THREE.InstancedMesh | null, idx: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rz = 0) => {
      if (!ref) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      ref.setMatrixAt(idx, dummy.matrix);
    };
    const commit = (ref: THREE.InstancedMesh | null) => {
      if (ref) ref.instanceMatrix.needsUpdate = true;
    };

    // Layer C: Raised sidewalks + beveled curbs
    layout.sidewalks.forEach((sw, i) => {
      setI(sidewalkRef.current, i, sw.x, SIDEWALK_HEIGHT * 0.5, sw.z, sw.w, SIDEWALK_HEIGHT, sw.d);
      setI(curbRef.current, i, sw.x, 0.08, sw.z, sw.w + 0.5, 0.16, sw.d + 0.5);
    });
    commit(sidewalkRef.current); commit(curbRef.current);

    // Layer B: Intersections & specular rain puddles
    layout.intersections.forEach((it, i) => {
      setI(intersectionRef.current, i, it.x, 0.015, it.z, Math.max(it.wX, it.wZ), 1, Math.max(it.wX, it.wZ));
      setI(puddleRef.current, i, it.x + ((i % 3) - 1) * 6, 0.018, it.z + ((i % 2) ? 5 : -5), 11, 1, 7);
    });
    commit(intersectionRef.current); commit(puddleRef.current);

    // Archetype A — Corporate Glass Spire (colonnade podium + mid-tower + tapered spire + helipad + beacon)
    groups.glass.forEach((b, i) => {
      const y0 = SIDEWALK_HEIGHT;
      setI(glassBaseRef.current, i, b.x, y0 + 6, b.z, b.w, 12, b.d);
      setI(glassMidRef.current, i, b.x, y0 + 12 + b.h * 0.36, b.z, b.w * 0.78, b.h * 0.72, b.d * 0.78);
      setI(glassSpireRef.current, i, b.x, y0 + 12 + b.h * 0.72 + b.h * 0.2, b.z, b.w * 0.42, b.h * 0.4, b.d * 0.42);
      setI(glassHeliRef.current, i, b.x, y0 + 12 + b.h * 0.73, b.z, b.w * 0.6, 0.7, b.d * 0.6);
      setI(glassBeaconRef.current, i, b.x, y0 + 12 + b.h * 0.94 + 8, b.z, 0.95, 1.8, 0.95);
    });
    commit(glassBaseRef.current); commit(glassMidRef.current); commit(glassSpireRef.current); commit(glassHeliRef.current); commit(glassBeaconRef.current);

    // Archetype B — Brutalist Truss Tower (exposed diagonal braces + overhanging sky-deck + rooftop HVAC)
    groups.brutal.forEach((b, i) => {
      const y0 = SIDEWALK_HEIGHT;
      setI(brutBaseRef.current, i, b.x, y0 + b.h * 0.5, b.z, b.w * 0.86, b.h, b.d * 0.86);
      setI(brutDeckRef.current, i, b.x, y0 + b.h * 0.66, b.z, b.w * 1.04, 6.5, b.d * 1.04);
      setI(brutBraceLRef.current, i, b.x, y0 + b.h * 0.45, b.z + b.d * 0.46, 1.8, b.h * 0.78, 1.4, 0, 0.34);
      setI(brutBraceRRef.current, i, b.x, y0 + b.h * 0.45, b.z + b.d * 0.46, 1.8, b.h * 0.78, 1.4, 0, -0.34);
      setI(brutHvacRef.current, i, b.x + b.w * 0.14, y0 + b.h + 2.8, b.z, b.w * 0.38, 5.6, b.d * 0.34);
    });
    commit(brutBaseRef.current); commit(brutDeckRef.current); commit(brutBraceLRef.current); commit(brutBraceRRef.current); commit(brutHvacRef.current);

    // Archetype C — Cyber-Market Mid-Rise (shopfront awning + stepped upper + vertical neon signs + rooftop billboard)
    groups.market.forEach((b, i) => {
      const y0 = SIDEWALK_HEIGHT;
      setI(marketBaseRef.current, i, b.x, y0 + b.h * 0.32, b.z, b.w * 0.96, b.h * 0.64, b.d * 0.96);
      setI(marketUpperRef.current, i, b.x, y0 + b.h * 0.64 + b.h * 0.24, b.z, b.w * 0.72, b.h * 0.48, b.d * 0.72);
      setI(marketAwningRef.current, i, b.x, y0 + 5.2, b.z, b.w * 1.06, 1.2, b.d * 1.06);
      setI(marketSignRef.current, i, b.x + b.w * 0.51, y0 + b.h * 0.48, b.z + b.d * 0.28, 1.3, b.h * 0.52, 4.4);
      setI(marketBillRef.current, i, b.x, y0 + b.h * 0.88 + 6, b.z + b.d * 0.32, b.w * 0.54, 9.5, 1.2);
    });
    commit(marketBaseRef.current); commit(marketUpperRef.current); commit(marketAwningRef.current); commit(marketSignRef.current); commit(marketBillRef.current);

    // Archetype D — Industrial Reactor Complex (armored yard + twin plasma silos + cooling dome + elevated pipe gantry)
    groups.reactor.forEach((b, i) => {
      const y0 = SIDEWALK_HEIGHT;
      setI(reactBaseRef.current, i, b.x, y0 + b.h * 0.38, b.z, b.w * 0.92, b.h * 0.76, b.d * 0.92);
      setI(reactSiloLRef.current, i, b.x - b.w * 0.24, y0 + b.h * 0.65, b.z - b.d * 0.22, b.w * 0.18, b.h * 1.3, b.w * 0.18);
      setI(reactSiloRRef.current, i, b.x + b.w * 0.24, y0 + b.h * 0.65, b.z - b.d * 0.22, b.w * 0.18, b.h * 1.3, b.w * 0.18);
      setI(reactDomeRef.current, i, b.x, y0 + b.h * 0.76 + 6, b.z + b.d * 0.14, b.w * 0.3, 12, b.w * 0.3);
      setI(reactPipeRef.current, i, b.x, y0 + 13.5, b.z + b.d * 0.56, b.w * 0.14, 1.8, 22);
    });
    commit(reactBaseRef.current); commit(reactSiloLRef.current); commit(reactSiloRRef.current); commit(reactDomeRef.current); commit(reactPipeRef.current);

    // Archetype E — Terraced Coastal Tower (3-stepped wedding-cake balconies + glowing atrium lobby)
    groups.coast.forEach((b, i) => {
      const y0 = SIDEWALK_HEIGHT;
      setI(coastAtriumRef.current, i, b.x, y0 + 5.5, b.z, b.w * 0.98, 11, b.d * 0.98);
      setI(coastTier1Ref.current, i, b.x, y0 + 11 + b.h * 0.2, b.z, b.w * 0.88, b.h * 0.4, b.d * 0.88);
      setI(coastTier2Ref.current, i, b.x, y0 + 11 + b.h * 0.4 + b.h * 0.18, b.z, b.w * 0.68, b.h * 0.36, b.d * 0.68);
      setI(coastTier3Ref.current, i, b.x, y0 + 11 + b.h * 0.76 + b.h * 0.14, b.z, b.w * 0.46, b.h * 0.28, b.d * 0.46);
    });
    commit(coastAtriumRef.current); commit(coastTier1Ref.current); commit(coastTier2Ref.current); commit(coastTier3Ref.current);

    // Urban Street Furniture on sidewalks
    groups.lamps.forEach((p, i) => {
      setI(lampPoleRef.current, i, p.x, SIDEWALK_HEIGHT + 4.4, p.z, 0.28, 8.8, 0.28, p.yaw);
      setI(lampHeadRef.current, i, p.x + Math.sin(p.yaw) * 1.4, SIDEWALK_HEIGHT + 8.8, p.z + Math.cos(p.yaw) * 1.4, 2.2, 0.25, 0.65, p.yaw);
    });
    commit(lampPoleRef.current); commit(lampHeadRef.current);

    groups.signals.forEach((p, i) => {
      setI(signalPoleRef.current, i, p.x, SIDEWALK_HEIGHT + 3.6, p.z, 0.28, 7.2, 0.28, p.yaw);
      setI(signalHeadRef.current, i, p.x + Math.sin(p.yaw) * 1.8, SIDEWALK_HEIGHT + 6.8, p.z + Math.cos(p.yaw) * 1.8, 3.6, 0.55, 0.55, p.yaw);
    });
    commit(signalPoleRef.current); commit(signalHeadRef.current);

    groups.kiosks.forEach((p, i) => {
      setI(kioskRef.current, i, p.x, SIDEWALK_HEIGHT + 1.6, p.z, 5.2, 3.2, 2.1, p.yaw);
    });
    commit(kioskRef.current);

    groups.bollards.forEach((p, i) => {
      setI(bollardRef.current, i, p.x, SIDEWALK_HEIGHT + 0.5, p.z, 0.36, 1.0, 0.36);
    });
    commit(bollardRef.current);

    groups.transformers.forEach((p, i) => {
      setI(transformerRef.current, i, p.x, SIDEWALK_HEIGHT + 1.15, p.z, 2.8, 2.3, 1.6, p.yaw);
    });
    commit(transformerRef.current);

    // Distant horizon skyline silhouette ring
    for (let i = 0; i < 48; i++) {
      const ang = (i / 48) * Math.PI * 2;
      const r = 680 + (i % 3) * 55;
      const h = 110 + ((i * 37) % 165);
      setI(skylineRef.current, i, Math.cos(ang) * r, h * 0.5 - 8, Math.sin(ang) * r, 46 + (i % 4) * 14, h, 38 + (i % 3) * 10, -ang);
    }
    commit(skylineRef.current);
  }, [layout, groups]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = performance.now() * 0.003;
    for (let i = 0; i < padRingRefs.current.length; i++) {
      const ring = padRingRefs.current[i];
      if (!ring) continue;
      ring.rotation.z += dt * 0.85;
      const pulse = 1.0 + Math.sin(t + i) * 0.05;
      ring.scale.set(pulse, pulse, 1);
    }
    if (archHoloRef.current) archHoloRef.current.rotation.y += dt * 0.12;
    if (beaconRef.current) {
      beaconRef.current.visible = Math.sin(t * 2.2) > -0.2;
    }
  });

  return (
    <group>
      {/* Twilight-indigo-to-violet atmospheric sky dome + glowing crescent moon */}
      <mesh material={mats.skyMat}>
        <sphereGeometry args={[1450, 24, 16]} />
      </mesh>
      <mesh position={[380, 240, -640]} rotation={[0, -0.45, 0]} material={mats.moonMat}>
        <planeGeometry args={[280, 280]} />
      </mesh>

      {/* Distant atmospheric skyline silhouette ring */}
      <instancedMesh ref={skylineRef} args={[undefined, undefined, 48]} material={mats.skylineMat}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>

      {/* LAYER A (y = 0.00): Asphalt 960x960 road grid with real CDN road_color.jpg & road_normal.jpg */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} material={mats.roadMat} receiveShadow>
        <planeGeometry args={[CITY_SIZE, CITY_SIZE]} />
      </mesh>

      {/* LAYER B (y = 0.015): Crosswalk Intersections & Specular Rain Puddles */}
      {layout.intersections.length > 0 && (
        <>
          <instancedMesh ref={intersectionRef} args={[undefined, undefined, layout.intersections.length]} material={mats.interMat}>
            <planeGeometry args={[1, 1]} />
          </instancedMesh>
          <instancedMesh ref={puddleRef} args={[undefined, undefined, layout.intersections.length]} material={mats.puddleMat}>
            <planeGeometry args={[1, 1]} />
          </instancedMesh>
        </>
      )}

      {/* LAYER C (y = 0.22): Raised Concrete Sidewalks & Curbs */}
      {layout.sidewalks.length > 0 && (
        <>
          <instancedMesh ref={sidewalkRef} args={[undefined, undefined, layout.sidewalks.length]} material={mats.sidewalkMat} receiveShadow>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
          <instancedMesh ref={curbRef} args={[undefined, undefined, layout.sidewalks.length]} material={mats.curbMat}>
            <boxGeometry args={[1, 1, 1]} />
          </instancedMesh>
        </>
      )}

      {/* Solid Fixed Rapier Ground & Skyscraper Colliders */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[CITY_HALF, 0.5, CITY_HALF]} position={[0, -0.5, 0]} friction={0.85} restitution={0.04} />
        {layout.blocks.map((b) => (
          <CuboidCollider
            key={b.id}
            args={[b.w * 0.5, (b.podiumH + b.h) * 0.5, b.d * 0.5]}
            position={[b.x, SIDEWALK_HEIGHT + (b.podiumH + b.h) * 0.5, b.z]}
            restitution={0.2}
          />
        ))}
        <CuboidCollider args={[CITY_HALF, 14, 4]} position={[0, 14, -CITY_HALF + 8]} />
        <CuboidCollider args={[CITY_HALF, 14, 4]} position={[0, 14, CITY_HALF - 8]} />
        <CuboidCollider args={[4, 14, CITY_HALF]} position={[-CITY_HALF + 8, 14, 0]} />
        <CuboidCollider args={[4, 14, CITY_HALF]} position={[CITY_HALF - 8, 14, 0]} />
      </RigidBody>

      {/* CENTRAL NEXUS PLAZA (Center 2x2 Blocks) — dark obsidian hex floor, colonnades, sky-arches */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={mats.plazaMat} receiveShadow>
        <circleGeometry args={[PLAZA_HALF * 0.94, 6]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
        <ringGeometry args={[PLAZA_HALF * 0.9, PLAZA_HALF * 0.94, 6]} />
        <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.82} depthWrite={false} />
      </mesh>
      <group ref={archHoloRef}>
        <mesh position={[0, 34, 0]}>
          <torusGeometry args={[96, 0.75, 8, 48, Math.PI]} />
          <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.42} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh position={[0, 34, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[96, 0.75, 8, 48, Math.PI]} />
          <meshBasicNodeMaterial color="#a855f7" transparent opacity={0.36} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>

      {/* 5 MULTI-PART ARCHITECTURAL ARCHETYPES */}
      {groups.glass.length > 0 && (
        <>
          <instancedMesh ref={glassBaseRef} args={[undefined, undefined, groups.glass.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={glassMidRef} args={[undefined, undefined, groups.glass.length]} material={mats.glassMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={glassSpireRef} args={[undefined, undefined, groups.glass.length]} material={mats.glassMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={glassHeliRef} args={[undefined, undefined, groups.glass.length]} material={mats.cyanNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={glassBeaconRef} args={[undefined, undefined, groups.glass.length]} material={mats.redBeaconMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}

      {groups.brutal.length > 0 && (
        <>
          <instancedMesh ref={brutBaseRef} args={[undefined, undefined, groups.brutal.length]} material={mats.brutMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={brutDeckRef} args={[undefined, undefined, groups.brutal.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={brutBraceLRef} args={[undefined, undefined, groups.brutal.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={brutBraceRRef} args={[undefined, undefined, groups.brutal.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={brutHvacRef} args={[undefined, undefined, groups.brutal.length]} material={mats.curbMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}

      {groups.market.length > 0 && (
        <>
          <instancedMesh ref={marketBaseRef} args={[undefined, undefined, groups.market.length]} material={mats.marketMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={marketUpperRef} args={[undefined, undefined, groups.market.length]} material={mats.marketMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={marketAwningRef} args={[undefined, undefined, groups.market.length]} material={mats.pinkNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={marketSignRef} args={[undefined, undefined, groups.market.length]} material={mats.cyanNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={marketBillRef} args={[undefined, undefined, groups.market.length]} material={mats.pinkNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}

      {groups.reactor.length > 0 && (
        <>
          <instancedMesh ref={reactBaseRef} args={[undefined, undefined, groups.reactor.length]} material={mats.reactMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={reactSiloLRef} args={[undefined, undefined, groups.reactor.length]} material={mats.amberNeonMat}><cylinderGeometry args={[0.5, 0.5, 1, 12]} /></instancedMesh>
          <instancedMesh ref={reactSiloRRef} args={[undefined, undefined, groups.reactor.length]} material={mats.steelMat}><cylinderGeometry args={[0.5, 0.5, 1, 12]} /></instancedMesh>
          <instancedMesh ref={reactDomeRef} args={[undefined, undefined, groups.reactor.length]} material={mats.steelMat}><sphereGeometry args={[0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} /></instancedMesh>
          <instancedMesh ref={reactPipeRef} args={[undefined, undefined, groups.reactor.length]} material={mats.amberNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}

      {groups.coast.length > 0 && (
        <>
          <instancedMesh ref={coastAtriumRef} args={[undefined, undefined, groups.coast.length]} material={mats.cyanNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={coastTier1Ref} args={[undefined, undefined, groups.coast.length]} material={mats.coastMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={coastTier2Ref} args={[undefined, undefined, groups.coast.length]} material={mats.coastMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={coastTier3Ref} args={[undefined, undefined, groups.coast.length]} material={mats.coastMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}

      {/* Urban Street Furniture */}
      {groups.lamps.length > 0 && (
        <>
          <instancedMesh ref={lampPoleRef} args={[undefined, undefined, groups.lamps.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={lampHeadRef} args={[undefined, undefined, groups.lamps.length]} material={mats.warmLampMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}
      {groups.signals.length > 0 && (
        <>
          <instancedMesh ref={signalPoleRef} args={[undefined, undefined, groups.signals.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
          <instancedMesh ref={signalHeadRef} args={[undefined, undefined, groups.signals.length]} material={mats.amberNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
        </>
      )}
      {groups.kiosks.length > 0 && (
        <instancedMesh ref={kioskRef} args={[undefined, undefined, groups.kiosks.length]} material={mats.cyanNeonMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      )}
      {groups.bollards.length > 0 && (
        <instancedMesh ref={bollardRef} args={[undefined, undefined, groups.bollards.length]} material={mats.curbMat}><cylinderGeometry args={[0.45, 0.5, 1, 6]} /></instancedMesh>
      )}
      {groups.transformers.length > 0 && (
        <instancedMesh ref={transformerRef} args={[undefined, undefined, groups.transformers.length]} material={mats.steelMat}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      )}

      {/* Neon Shinjuku Overhead Elevated Monorail Track */}
      <group position={[240, layout.monorailY, -240]}>
        <mesh material={mats.steelMat}><boxGeometry args={[4.6, 1.8, 360]} /></mesh>
        <mesh position={[2.4, 0, 0]} material={mats.pinkNeonMat}><boxGeometry args={[0.3, 0.45, 360]} /></mesh>
        <mesh position={[-2.4, 0, 0]} material={mats.cyanNeonMat}><boxGeometry args={[0.3, 0.45, 360]} /></mesh>
        {[-120, 0, 120].map((pz) => (
          <mesh key={pz} position={[0, -layout.monorailY * 0.5, pz]} material={mats.curbMat}>
            <boxGeometry args={[2.6, layout.monorailY, 2.6]} />
          </mesh>
        ))}
      </group>

      {/* Dual Solid Grounded Nexus Plaza Jump Ramps */}
      {layout.ramps.map((r, i) => {
        const slopeAngle = Math.atan2(r.height, r.len);
        return (
          <group key={r.id} position={[r.x, 0, r.z]} rotation={[0, r.yaw, 0]}>
            <mesh geometry={rampGeos[i]} material={mats.steelMat} receiveShadow />
            <mesh position={[r.w * 0.5 - 0.25, r.height * 0.5, 0]} rotation={[-slopeAngle, 0, 0]} material={mats.amberNeonMat}>
              <boxGeometry args={[0.32, 0.28, Math.hypot(r.len, r.height)]} />
            </mesh>
            <mesh position={[-r.w * 0.5 + 0.25, r.height * 0.5, 0]} rotation={[-slopeAngle, 0, 0]} material={mats.amberNeonMat}>
              <boxGeometry args={[0.32, 0.28, Math.hypot(r.len, r.height)]} />
            </mesh>
          </group>
        );
      })}

      {/* Waterfront Promenade Seawall + Animated TSL Rolling-Wave Ocean */}
      <group>
        <mesh position={[COAST_WATERLINE_X + 180, -0.55, COAST_WATERLINE_Z + 180]} rotation={[-Math.PI / 2, 0, 0]} material={mats.oceanMat}>
          <planeGeometry args={[480, 480, 28, 28]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X, 1.4, COAST_WATERLINE_Z + 105]} material={mats.seawallMat}>
          <boxGeometry args={[4.5, 3.2, 210]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X + 105, 1.4, COAST_WATERLINE_Z]} material={mats.seawallMat}>
          <boxGeometry args={[210, 3.2, 4.5]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X, 6.2, COAST_WATERLINE_Z]} material={mats.cyanNeonMat}>
          <cylinderGeometry args={[0.6, 1.1, 10, 8]} />
        </mesh>
      </group>

      {/* Glowing Nanite Repair Pads */}
      {layout.repairPads.map((pad, i) => (
        <group key={pad.id} position={[pad.x, 0.04, pad.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.padGlowMat}>
            <circleGeometry args={[pad.radius * 0.85, 24]} />
          </mesh>
          <mesh
            ref={(el) => { padRingRefs.current[i] = el; }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.05, 0]}
          >
            <ringGeometry args={[pad.radius * 0.72, pad.radius * 0.88, 6]} />
            <meshBasicNodeMaterial color="#34d399" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
