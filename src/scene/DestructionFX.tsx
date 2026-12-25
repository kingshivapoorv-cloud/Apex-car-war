import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import {
  BLACKOUT_DARK_SECONDS,
  BLACKOUT_STROBE_SECONDS,
  MAX_DAMAGED_BUILDINGS,
  MAX_DEBRIS_BODIES,
  THERMAL_FIRE_SECONDS,
  allocateRingSlot,
  computeBuildingFaceNormal,
  createRingPoolState,
  type CarDetachZone,
} from '../engine/destructionSystem';
import { getSharedCityLayout } from '../engine/cityLayout';
import {
  getBlastCraterDecalTexture,
  getGlassBreachDecalTexture,
  getMoltenScorchDecalTexture,
} from '../engine/cityTextures';
import { getCinematicTextures } from '../cinematic/CinematicTextures';

export interface LightningArcRequest {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  ttl: number;
  color: string;
}

export interface DestructionApi {
  spawnGlassBurst: (x: number, y: number, z: number, nx: number, nz: number, count?: number) => void;
  spawnSparks: (x: number, y: number, z: number, nx: number, ny: number, nz: number, count?: number, colorHex?: number, speed?: number) => void;
  spawnFireSmoke: (x: number, y: number, z: number, count?: number, includeSmoke?: boolean) => void;
  spawnMarbleDust: (x: number, y: number, z: number, count?: number) => void;
  spawnShockwave: (x: number, y: number, z: number, maxRadius: number) => void;
  spawnExplosion: (x: number, y: number, z: number, scale?: number) => void;
  spawnDebris: (x: number, y: number, z: number, vx: number, vy: number, vz: number, sx: number, sy: number, sz: number, colorHex: string) => void;
  spawnCarPart: (x: number, y: number, z: number, vx: number, vy: number, vz: number, zone: CarDetachZone, colorHex: string) => void;
  damageBuilding: (
    buildingId: string,
    kind: 'glass' | 'blast' | 'thermal' | 'blackout',
    hitX: number,
    hitY: number,
    hitZ: number
  ) => void;
  spawnLightningArc: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ttl?: number) => void;
  setThermalBeam: (active: boolean, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void;
  spawnQuantumCore: (x: number, z: number) => void;
  collectCoresNear: (px: number, pz: number, dt: number) => number;
  triggerExplosionFlash: (x: number, y: number, z: number) => void;
  triggerMuzzleFlashLight: (x: number, y: number, z: number) => void;
}

const GLASS_POOL = 192;
const SPARK_POOL = 320;
const FIRE_POOL = 240;
const SHOCKWAVE_POOL = 12;
const EXP_POOL = 12;
const CORE_POOL = 12;
const LIGHTNING_MAX_SEGS = 160;

interface GlassParticle {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  rvx: number; rvy: number;
  life: number;
  scale: number;
}

interface SparkParticle {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface FireParticle {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  isSmoke: boolean;
}

interface ShockwaveState {
  active: boolean;
  x: number; y: number; z: number;
  age: number;
  dur: number;
  maxRadius: number;
}

interface ExplosionState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  scale: number;
}

interface BuildingDamageSlot {
  active: boolean;
  buildingId: string;
  kind: 'glass' | 'blast' | 'thermal' | 'blackout';
  faceX: number;
  faceY: number;
  faceZ: number;
  rotY: number;
  nx: number;
  nz: number;
  // Building box bounds for blackout overlay & climbing fire
  bx: number;
  bz: number;
  bw: number;
  bd: number;
  bh: number;
  age: number;
  fireTimer: number;
  blackoutTimer: number;
  arcTimer: number;
}

interface DebrisMeta {
  active: boolean;
  age: number;
  colorHex: string;
  sx: number; sy: number; sz: number;
}

interface QuantumCoreState {
  active: boolean;
  x: number;
  z: number;
  age: number;
}

export interface DestructionFXProps {
  apiRef: { current: DestructionApi | null };
}

export function DestructionFX({ apiRef }: DestructionFXProps) {
  const layout = useMemo(() => getSharedCityLayout(), []);
  const blockMap = useMemo(() => {
    const m = new Map<string, (typeof layout.blocks)[number]>();
    for (const b of layout.blocks) m.set(b.id, b);
    return m;
  }, [layout]);

  // Pre-allocated scratch math objects (ZERO GC allocations inside useFrame!)
  const _m4 = useMemo(() => new THREE.Matrix4(), []);
  const _pos = useMemo(() => new THREE.Vector3(), []);
  const _quat = useMemo(() => new THREE.Quaternion(), []);
  const _euler = useMemo(() => new THREE.Euler(), []);
  const _scale = useMemo(() => new THREE.Vector3(), []);
  const _dir = useMemo(() => new THREE.Vector3(), []);
  const _col = useMemo(() => new THREE.Color(), []);

  // InstancedMesh refs + Soft Billboard Sprite VFX pools (ZERO flat orange octagons/icosahedrons!)
  const glassMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);
  const fireSpriteRefs = useRef<Array<THREE.Sprite | null>>([]);
  const smokeSpriteRefs = useRef<Array<THREE.Sprite | null>>([]);
  const shockRefs = useRef<Array<THREE.Mesh | null>>([]);
  const expCoreRefs = useRef<Array<THREE.Sprite | null>>([]);
  const expFireRefs = useRef<Array<THREE.Sprite | null>>([]);
  const expOuterRefs = useRef<Array<THREE.Sprite | null>>([]);
  const expRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const coreRefs = useRef<Array<THREE.Mesh | null>>([]);
  const debrisBodyRefs = useRef<Array<RapierRigidBody | null>>([]);
  const debrisMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bDecalRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bBlackoutRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Shared beam state no-op compatibility (actual 4-tier vortex beam renders via SharedLaserSystem)
  const beamStateRef = useRef({ active: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 });
  const vfxTex = useMemo(() => getCinematicTextures(), []);
  const spriteMats = useMemo(() => {
    const fireBill = new THREE.SpriteNodeMaterial();
    fireBill.map = vfxTex.fireballTex;
    fireBill.color.set('#ff8b30');
    fireBill.transparent = true;
    fireBill.opacity = 0.92;
    fireBill.depthWrite = false;
    fireBill.blending = THREE.AdditiveBlending;

    const smokeBill = new THREE.SpriteNodeMaterial();
    smokeBill.map = vfxTex.smokeTex;
    smokeBill.color.set('#2a2e38');
    smokeBill.transparent = true;
    smokeBill.opacity = 0.68;
    smokeBill.depthWrite = false;

    const coreBill = new THREE.SpriteNodeMaterial();
    coreBill.map = vfxTex.sparkTex;
    coreBill.color.set('#fff4cf');
    coreBill.transparent = true;
    coreBill.opacity = 0.98;
    coreBill.depthWrite = false;
    coreBill.blending = THREE.AdditiveBlending;

    const outerBill = new THREE.SpriteNodeMaterial();
    outerBill.map = vfxTex.fireballTex;
    outerBill.color.set('#d93818');
    outerBill.transparent = true;
    outerBill.opacity = 0.66;
    outerBill.depthWrite = false;

    return { fireBill, smokeBill, coreBill, outerBill };
  }, [vfxTex]);

  // Dynamic Electric Lightning LineSegments refreshing every 35 ms
  const lightningGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array(LIGHTNING_MAX_SEGS * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setDrawRange(0, 0);
    return geo;
  }, []);
  const lightningMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    []
  );
  const arcsRef = useRef<LightningArcRequest[]>([]);
  const arcRefreshAccum = useRef(0);

  // Mobile-safe pooled flash lights (1 muzzle 40ms + 1 explosion 150ms)
  const muzzleLightRef = useRef<THREE.PointLight>(null);
  const muzzleLightTimer = useRef(0);
  const blastLightRef = useRef<THREE.PointLight>(null);
  const blastLightTimer = useRef(0);

  // Decal textures
  const decalMats = useMemo(() => {
    const glass = new THREE.MeshBasicNodeMaterial();
    glass.map = getGlassBreachDecalTexture();
    glass.transparent = true;
    glass.depthWrite = false;

    const blast = new THREE.MeshBasicNodeMaterial();
    blast.map = getBlastCraterDecalTexture();
    blast.transparent = true;
    blast.depthWrite = false;

    const scorch = new THREE.MeshBasicNodeMaterial();
    scorch.map = getMoltenScorchDecalTexture();
    scorch.transparent = true;
    scorch.depthWrite = false;
    scorch.blending = THREE.AdditiveBlending;

    const blackout = new THREE.MeshBasicNodeMaterial();
    blackout.color.set('#02040a');
    blackout.transparent = true;
    blackout.opacity = 0.92;
    blackout.depthWrite = false;

    return { glass, blast, scorch, blackout };
  }, []);

  useEffect(() => {
    return () => {
      lightningGeo.dispose();
      lightningMat.dispose();
      Object.values(decalMats).forEach((m) => m.dispose());
      Object.values(spriteMats).forEach((m) => m.dispose());
    };
  }, [lightningGeo, lightningMat, decalMats, spriteMats]);

  // Ring-buffer pools
  const glassPool = useRef<GlassParticle[]>(
    Array.from({ length: GLASS_POOL }, () => ({
      active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, rvx: 0, rvy: 0, life: 0, scale: 0.25,
    }))
  );
  const glassCursor = useRef(0);

  const sparkPool = useRef<SparkParticle[]>(
    Array.from({ length: SPARK_POOL }, () => ({
      active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, color: new THREE.Color(0xffb347),
    }))
  );
  const sparkCursor = useRef(0);

  const firePool = useRef<FireParticle[]>(
    Array.from({ length: FIRE_POOL }, () => ({
      active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1.0, baseScale: 0.8, isSmoke: false,
    }))
  );
  const fireCursor = useRef(0);

  const shockPool = useRef<ShockwaveState[]>(
    Array.from({ length: SHOCKWAVE_POOL }, () => ({ active: false, x: 0, y: -50, z: 0, age: 0, dur: 0.45, maxRadius: 8 }))
  );
  const shockCursor = useRef(0);

  const expPool = useRef<ExplosionState[]>(
    Array.from({ length: EXP_POOL }, () => ({ active: false, x: 0, y: -50, z: 0, age: 0, scale: 1 }))
  );
  const expCursor = useRef(0);

  const corePool = useRef<QuantumCoreState[]>(
    Array.from({ length: CORE_POOL }, () => ({ active: false, x: 0, z: 0, age: 0 }))
  );
  const coreCursor = useRef(0);

  const buildingPoolState = useRef(createRingPoolState(MAX_DAMAGED_BUILDINGS));
  const buildingSlots = useRef<BuildingDamageSlot[]>(
    Array.from({ length: MAX_DAMAGED_BUILDINGS }, () => ({
      active: false, buildingId: '', kind: 'glass', faceX: 0, faceY: 8, faceZ: 0, rotY: 0, nx: 0, nz: 1,
      bx: 0, bz: 0, bw: 10, bd: 10, bh: 20, age: 0, fireTimer: 0, blackoutTimer: 0, arcTimer: 0,
    }))
  );

  const debrisPoolState = useRef(createRingPoolState(MAX_DEBRIS_BODIES));
  const debrisMeta = useRef<DebrisMeta[]>(
    Array.from({ length: MAX_DEBRIS_BODIES }, () => ({
      active: false, age: 0, colorHex: '#475569', sx: 0.45, sy: 0.35, sz: 0.45,
    }))
  );

  // Wire public imperative API once
  useEffect(() => {
    const spawnGlassBurst = (x: number, y: number, z: number, nx: number, nz: number, count = 24) => {
      const pool = glassPool.current;
      for (let i = 0; i < count; i++) {
        const p = pool[glassCursor.current];
        glassCursor.current = (glassCursor.current + 1) % GLASS_POOL;
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 1.6;
        p.y = y + (Math.random() - 0.5) * 1.8;
        p.z = z + (Math.random() - 0.5) * 1.6;
        const out = 4 + Math.random() * 8;
        p.vx = nx * out + (Math.random() - 0.5) * 6;
        p.vy = 2 + Math.random() * 6;
        p.vz = nz * out + (Math.random() - 0.5) * 6;
        p.rx = Math.random() * 6; p.ry = Math.random() * 6; p.rz = Math.random() * 6;
        p.rvx = (Math.random() - 0.5) * 18; p.rvy = (Math.random() - 0.5) * 18;
        p.life = 1.2 + Math.random() * 0.7;
        p.scale = 0.16 + Math.random() * 0.18;
      }
    };

    const spawnSparks = (
      x: number, y: number, z: number,
      nx: number, ny: number, nz: number,
      count = 12, colorHex = 0xffb347, speed = 10
    ) => {
      const pool = sparkPool.current;
      for (let i = 0; i < count; i++) {
        const p = pool[sparkCursor.current];
        sparkCursor.current = (sparkCursor.current + 1) % SPARK_POOL;
        p.active = true;
        p.x = x; p.y = y; p.z = z;
        const spd = speed * (0.45 + Math.random() * 0.9);
        p.vx = nx * spd * 0.65 + (Math.random() - 0.5) * spd;
        p.vy = ny * spd * 0.55 + Math.random() * spd * 0.7;
        p.vz = nz * spd * 0.65 + (Math.random() - 0.5) * spd;
        p.maxLife = 0.22 + Math.random() * 0.34;
        p.life = p.maxLife;
        p.color.setHex(colorHex);
      }
    };

    const spawnFireSmoke = (x: number, y: number, z: number, count = 6, includeSmoke = true) => {
      const pool = firePool.current;
      for (let i = 0; i < count; i++) {
        const p = pool[fireCursor.current];
        fireCursor.current = (fireCursor.current + 1) % FIRE_POOL;
        const isSmoke = includeSmoke && i % 2 === 0;
        p.active = true;
        p.isSmoke = isSmoke;
        p.x = x + (Math.random() - 0.5) * 1.1;
        p.y = y + (Math.random() - 0.5) * 0.6;
        p.z = z + (Math.random() - 0.5) * 1.1;
        p.vx = (Math.random() - 0.5) * (isSmoke ? 1.8 : 2.6);
        p.vy = isSmoke ? 3.5 + Math.random() * 3.2 : 2.5 + Math.random() * 4.5;
        p.vz = (Math.random() - 0.5) * (isSmoke ? 1.8 : 2.6);
        p.maxLife = isSmoke ? 1.4 + Math.random() * 0.8 : 0.42 + Math.random() * 0.38;
        p.life = p.maxLife;
        p.baseScale = isSmoke ? 0.9 + Math.random() * 0.9 : 0.55 + Math.random() * 0.65;
      }
    };

    const spawnMarbleDust = (x: number, y: number, z: number, count = 14) => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const out = 4 + Math.random() * 10;
        spawnDebris(
          x + Math.cos(ang) * 0.8,
          Math.max(0.8, y) + Math.random() * 4.5,
          z + Math.sin(ang) * 0.8,
          Math.cos(ang) * out,
          3.5 + Math.random() * 7.5,
          Math.sin(ang) * out,
          0.42 + Math.random() * 0.45,
          0.35 + Math.random() * 0.4,
          0.42 + Math.random() * 0.45,
          i % 3 === 0 ? '#d4a84f' : '#e8e0d0'
        );
      }
      spawnSparks(x, y + 1.5, z, 0, 0.8, 0, 14, 0xfde68a, 9);
      spawnFireSmoke(x, y + 1.2, z, 8, true);
    };

    const spawnShockwave = (x: number, y: number, z: number, maxRadius: number) => {
      const sw = shockPool.current[shockCursor.current];
      shockCursor.current = (shockCursor.current + 1) % SHOCKWAVE_POOL;
      sw.active = true;
      sw.x = x; sw.y = y; sw.z = z;
      sw.age = 0;
      sw.dur = 0.48;
      sw.maxRadius = maxRadius;
    };

    const spawnExplosion = (x: number, y: number, z: number, scale = 1.0) => {
      // Layer 1+2+4 handled by dedicated 5-layer explosion pool meshes (12-slot ring buffer)
      const ex = expPool.current[expCursor.current];
      expCursor.current = (expCursor.current + 1) % EXP_POOL;
      ex.active = true;
      ex.x = x;
      ex.y = Math.max(0.55, y);
      ex.z = z;
      ex.age = 0;
      ex.scale = scale;

      // Layer 1: 140 ms bright warm-white PointLight flash
      triggerExplosionFlash(x, Math.max(0.8, y), z);

      // Layer 3: rising dark charcoal smoke billows (2.2s life) + fiery ember puffs
      const pool = firePool.current;
      const puffCount = Math.round(14 + scale * 8);
      for (let i = 0; i < puffCount; i++) {
        const p = pool[fireCursor.current];
        fireCursor.current = (fireCursor.current + 1) % FIRE_POOL;
        const isSmoke = i >= 6;
        p.active = true;
        p.isSmoke = isSmoke;
        p.x = x + (Math.random() - 0.5) * 1.8 * scale;
        p.y = Math.max(0.4, y) + Math.random() * 0.9 * scale;
        p.z = z + (Math.random() - 0.5) * 1.8 * scale;
        p.vx = (Math.random() - 0.5) * (isSmoke ? 3.2 : 6.0) * scale;
        p.vy = (isSmoke ? 3.8 + Math.random() * 4.5 : 3.0 + Math.random() * 5.2) * scale;
        p.vz = (Math.random() - 0.5) * (isSmoke ? 3.2 : 6.0) * scale;
        p.maxLife = isSmoke ? 1.85 + Math.random() * 0.55 : 0.35 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.baseScale = (isSmoke ? 1.35 + Math.random() * 1.05 : 0.8 + Math.random() * 0.7) * scale;
      }

      // Layer 5: 12-16 spinning debris chunks + hot orange spark trails
      spawnSparks(x, Math.max(0.5, y), z, 0, 0.9, 0, Math.round(20 + scale * 10), 0xffa73b, 14 * scale);
      const debrisCount = Math.round(4 + scale * 2);
      for (let i = 0; i < debrisCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const out = (6 + Math.random() * 12) * scale;
        spawnDebris(
          x + Math.cos(ang) * 0.6,
          Math.max(0.6, y) + Math.random() * 0.8,
          z + Math.sin(ang) * 0.6,
          Math.cos(ang) * out,
          5.5 + Math.random() * 9.0,
          Math.sin(ang) * out,
          0.26 + Math.random() * 0.32,
          0.18 + Math.random() * 0.24,
          0.26 + Math.random() * 0.32,
          i % 2 === 0 ? '#1e2430' : '#4a3728'
        );
      }
    };

    const spawnDebris = (
      x: number, y: number, z: number,
      vx: number, vy: number, vz: number,
      sx: number, sy: number, sz: number,
      colorHex: string
    ) => {
      const slot = allocateRingSlot(debrisPoolState.current);
      const m = debrisMeta.current[slot];
      m.active = true;
      m.age = 0;
      m.colorHex = colorHex;
      m.sx = sx; m.sy = sy; m.sz = sz;
      const body = debrisBodyRefs.current[slot];
      const mesh = debrisMeshRefs.current[slot];
      if (mesh) {
        mesh.scale.set(sx, sy, sz);
        (mesh.material as THREE.MeshStandardNodeMaterial).color.set(colorHex);
        mesh.visible = true;
      }
      if (body) {
        body.setTranslation({ x, y, z }, true);
        body.setLinvel({ x: vx, y: vy, z: vz }, true);
        body.setAngvel(
          { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 14, z: (Math.random() - 0.5) * 14 },
          true
        );
        body.wakeUp();
      }
    };

    const spawnCarPart = (
      x: number, y: number, z: number,
      vx: number, vy: number, vz: number,
      zone: CarDetachZone,
      colorHex: string
    ) => {
      let sx = 0.9, sy = 0.14, sz = 0.85;
      if (zone === 'FrontBumper') { sx = 1.65; sy = 0.28; sz = 0.4; }
      else if (zone === 'Hood') { sx = 1.38; sy = 0.12; sz = 1.2; }
      else if (zone === 'LeftDoor' || zone === 'RightDoor') { sx = 0.14; sy = 0.55; sz = 1.15; }
      else if (zone === 'Spoiler') { sx = 1.85; sy = 0.1; sz = 0.34; }
      else { sx = 1.35; sy = 0.18; sz = 0.95; }
      spawnDebris(x, y, z, vx, vy, vz, sx, sy, sz, colorHex);
    };

    const spawnLightningArc = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ttl = 0.18) => {
      if (arcsRef.current.length >= 24) arcsRef.current.shift();
      arcsRef.current.push({ x0, y0, z0, x1, y1, z1, ttl, color: '#bae6fd' });
    };

    const damageBuilding = (
      buildingId: string,
      kind: 'glass' | 'blast' | 'thermal' | 'blackout',
      hitX: number,
      hitY: number,
      hitZ: number
    ) => {
      const blk = blockMap.get(buildingId);
      if (!blk) return;
      const face = computeBuildingFaceNormal(hitX, hitY, blk.x, blk.z, blk.w * 0.5, blk.d * 0.5);
      const clampedY = Math.max(2.6, Math.min(blk.h - 2.2, hitY));

      // Reuse existing slot on same building+kind if active, else allocate ring-buffer slot (cap = 6!)
      let slotIdx = buildingSlots.current.findIndex(
        (s) => s.active && s.buildingId === buildingId && s.kind === kind
      );
      if (slotIdx === -1) slotIdx = allocateRingSlot(buildingPoolState.current);
      const s = buildingSlots.current[slotIdx];
      s.active = true;
      s.buildingId = buildingId;
      s.kind = kind;
      s.faceX = face.faceX;
      s.faceY = clampedY;
      s.faceZ = face.faceZ;
      s.rotY = face.rotY;
      s.nx = face.nx;
      s.nz = face.nz;
      s.bx = blk.x; s.bz = blk.z; s.bw = blk.w; s.bd = blk.d; s.bh = blk.h;
      s.age = 0;

      if (kind === 'glass') {
        spawnGlassBurst(face.faceX, clampedY, face.faceZ, face.nx, face.nz, 24);
      } else if (kind === 'blast') {
        spawnGlassBurst(face.faceX, clampedY, face.faceZ, face.nx, face.nz, 18);
        spawnExplosion(face.faceX + face.nx * 0.8, clampedY, face.faceZ + face.nz * 0.8, 0.9);
        // Pooled concrete rubble chunks blasted outward into the street
        for (let i = 0; i < 6; i++) {
          const out = 6 + Math.random() * 11;
          spawnDebris(
            face.faceX + face.nx * (0.8 + Math.random() * 0.6),
            clampedY + (Math.random() - 0.5) * 2.2,
            face.faceZ + face.nz * (0.8 + Math.random() * 0.6),
            face.nx * out + (Math.random() - 0.5) * 6,
            3.5 + Math.random() * 7.5,
            face.nz * out + (Math.random() - 0.5) * 6,
            0.35 + Math.random() * 0.45,
            0.3 + Math.random() * 0.35,
            0.35 + Math.random() * 0.45,
            '#475569'
          );
        }
      } else if (kind === 'thermal') {
        s.fireTimer = THERMAL_FIRE_SECONDS;
        spawnSparks(face.faceX, clampedY, face.faceZ, face.nx, 0.3, face.nz, 10, 0xfff3c4, 9);
      } else if (kind === 'blackout') {
        s.blackoutTimer = BLACKOUT_STROBE_SECONDS + BLACKOUT_DARK_SECONDS;
        s.arcTimer = 0.01;
        // Rooftop transformer sparks burst blue
        spawnSparks(blk.x, blk.h + 1.2, blk.z, 0, 1, 0, 22, 0x38bdf8, 12);
        // 3 jagged crawling lightning arcs up exterior wall
        for (let i = 0; i < 3; i++) {
          const offset = (i - 1) * (face.faceWidth * 0.25);
          const ox = face.faceX + (face.nz !== 0 ? offset : 0);
          const oz = face.faceZ + (face.nx !== 0 ? offset : 0);
          spawnLightningArc(ox, 1.0, oz, ox + (Math.random() - 0.5) * 2, blk.h * 0.92, oz + (Math.random() - 0.5) * 2, 0.55);
        }
      }
    };

    const setThermalBeam = (active: boolean, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const b = beamStateRef.current;
      b.active = active; b.x0 = x0; b.y0 = y0; b.z0 = z0; b.x1 = x1; b.y1 = y1; b.z1 = z1;
    };

    const spawnQuantumCore = (x: number, z: number) => {
      const c = corePool.current[coreCursor.current];
      coreCursor.current = (coreCursor.current + 1) % CORE_POOL;
      c.active = true; c.x = x; c.z = z; c.age = 0;
    };

    const collectCoresNear = (px: number, pz: number, dt: number): number => {
      let picked = 0;
      for (let i = 0; i < CORE_POOL; i++) {
        const c = corePool.current[i];
        if (!c.active) continue;
        c.age += dt;
        const dx = px - c.x;
        const dz = pz - c.z;
        const d = Math.hypot(dx, dz);
        if (d < 16) {
          // Magnetize toward player
          const pull = Math.min(1, dt * 8.5);
          c.x += dx * pull;
          c.z += dz * pull;
        }
        if (d < 3.0) {
          c.active = false;
          picked += 1;
        } else if (c.age > 22) {
          c.active = false;
        }
      }
      return picked;
    };

    const triggerExplosionFlash = (x: number, y: number, z: number) => {
      if (blastLightRef.current) {
        blastLightRef.current.position.set(x, y + 1.6, z);
        blastLightRef.current.intensity = 55;
      }
      blastLightTimer.current = 0.14; // exact 140ms bright warm-white flash
    };

    const triggerMuzzleFlashLight = (x: number, y: number, z: number) => {
      if (muzzleLightRef.current) {
        muzzleLightRef.current.position.set(x, y + 0.5, z);
        muzzleLightRef.current.intensity = 16;
      }
      muzzleLightTimer.current = 0.04; // exact 40ms warm flash
    };

    apiRef.current = {
      spawnGlassBurst,
      spawnSparks,
      spawnFireSmoke,
      spawnMarbleDust,
      spawnShockwave,
      spawnExplosion,
      spawnDebris,
      spawnCarPart,
      damageBuilding,
      spawnLightningArc,
      setThermalBeam,
      spawnQuantumCore,
      collectCoresNear,
      triggerExplosionFlash,
      triggerMuzzleFlashLight,
    };

    return () => {
      apiRef.current = null;
    };
  }, [apiRef, blockMap]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);

    // ── Flash lights decay ──
    if (muzzleLightTimer.current > 0) {
      muzzleLightTimer.current = Math.max(0, muzzleLightTimer.current - dt);
      if (muzzleLightRef.current) {
        muzzleLightRef.current.intensity = (muzzleLightTimer.current / 0.04) * 14;
      }
    }
    if (blastLightTimer.current > 0) {
      blastLightTimer.current = Math.max(0, blastLightTimer.current - dt);
      if (blastLightRef.current) {
        blastLightRef.current.intensity = (blastLightTimer.current / 0.15) * 42;
      }
    }

    // ── Glass Shard Triangles (bounce across sidewalk & asphalt) ──
    const gMesh = glassMeshRef.current;
    if (gMesh) {
      const pool = glassPool.current;
      for (let i = 0; i < GLASS_POOL; i++) {
        const p = pool[i];
        if (!p.active) {
          _pos.set(0, -100, 0); _scale.setScalar(0.001); _quat.identity();
          _m4.compose(_pos, _quat, _scale); gMesh.setMatrixAt(i, _m4);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.vy -= 19.5 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.06) {
          p.y = 0.06;
          p.vy = -p.vy * 0.42;
          p.vx *= 0.72; p.vz *= 0.72;
        }
        p.rx += p.rvx * dt; p.ry += p.rvy * dt;
        _pos.set(p.x, p.y, p.z);
        _euler.set(p.rx, p.ry, p.rz);
        _quat.setFromEuler(_euler);
        const s = p.scale * Math.min(1, p.life * 2.5);
        _scale.set(s, s, s);
        _m4.compose(_pos, _quat, _scale);
        gMesh.setMatrixAt(i, _m4);
      }
      gMesh.instanceMatrix.needsUpdate = true;
    }

    // ── Sparks / Rim Rooster-Tail / Thermal Sear Fountains ──
    const sMesh = sparkMeshRef.current;
    if (sMesh) {
      const pool = sparkPool.current;
      for (let i = 0; i < SPARK_POOL; i++) {
        const p = pool[i];
        if (!p.active) {
          _pos.set(0, -100, 0); _scale.setScalar(0.001); _quat.identity();
          _m4.compose(_pos, _quat, _scale); sMesh.setMatrixAt(i, _m4);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.vy -= 14 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.04) { p.y = 0.04; p.vy = Math.abs(p.vy) * 0.35; }
        const f = p.life / p.maxLife;
        _pos.set(p.x, p.y, p.z);
        _dir.set(p.vx, p.vy, p.vz);
        if (_dir.lengthSq() > 0.01) _dir.normalize();
        else _dir.set(0, 1, 0);
        _quat.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _dir);
        _scale.set(0.05 * f, 0.34 * f, 0.05 * f);
        _m4.compose(_pos, _quat, _scale);
        sMesh.setMatrixAt(i, _m4);
        sMesh.setColorAt(i, p.color);
      }
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    }

    // ── Split Soft Billboard Sprite Fire Flames & Dark Charcoal Smoke Billows (ZERO flat white/orange polygons!) ──
    const pool = firePool.current;
    let fireIdx = 0;
    let smokeIdx = 0;
    for (let i = 0; i < FIRE_POOL; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const frac = 1 - p.life / p.maxLife;
      if (p.isSmoke) {
        const sp = smokeSpriteRefs.current[smokeIdx++];
        if (sp) {
          const s = p.baseScale * (1.2 + frac * 2.5) * (1 - frac * 0.3);
          sp.visible = true;
          sp.position.set(p.x, p.y, p.z);
          sp.scale.set(s, s, 1);
        }
      } else {
        const sp = fireSpriteRefs.current[fireIdx++];
        if (sp) {
          const s = p.baseScale * (1.45 - frac * 0.72);
          sp.visible = true;
          sp.position.set(p.x, p.y, p.z);
          sp.scale.set(s, s, 1);
        }
      }
    }
    for (let i = fireIdx; i < FIRE_POOL; i++) {
      const sp = fireSpriteRefs.current[i];
      if (sp) sp.visible = false;
    }
    for (let i = smokeIdx; i < FIRE_POOL; i++) {
      const sp = smokeSpriteRefs.current[i];
      if (sp) sp.visible = false;
    }
    void _col;

    // ── Expanding Fiery Shockwave Spheres ──
    for (let i = 0; i < SHOCKWAVE_POOL; i++) {
      const sw = shockPool.current[i];
      const m = shockRefs.current[i];
      if (!m) continue;
      if (!sw.active) { m.visible = false; continue; }
      sw.age += dt;
      if (sw.age >= sw.dur) { sw.active = false; m.visible = false; continue; }
      const p = sw.age / sw.dur;
      m.visible = true;
      m.position.set(sw.x, sw.y, sw.z);
      m.scale.setScalar(0.5 + p * sw.maxRadius);
      const mat = m.material as THREE.MeshBasicNodeMaterial;
      mat.opacity = (1 - p) * 0.55;
    }

    // ── 12-Slot 5-Layer Multi-Stage Explosions (Core Flash, Fireball, Crimson Shell, Ground Ring) ──
    for (let i = 0; i < EXP_POOL; i++) {
      const ex = expPool.current[i];
      const core = expCoreRefs.current[i];
      const fire = expFireRefs.current[i];
      const outer = expOuterRefs.current[i];
      const ring = expRingRefs.current[i];
      if (!ex.active) {
        if (core) core.visible = false;
        if (fire) fire.visible = false;
        if (outer) outer.visible = false;
        if (ring) ring.visible = false;
        continue;
      }
      ex.age += dt;
      if (ex.age >= 0.95) {
        ex.active = false;
        if (core) core.visible = false;
        if (fire) fire.visible = false;
        if (outer) outer.visible = false;
        if (ring) ring.visible = false;
        continue;
      }

      // Layer 1: Bright warm-white soft flash sprite (0 -> 0.14s)
      if (core) {
        if (ex.age < 0.14) {
          const cf = ex.age / 0.14;
          core.visible = true;
          core.position.set(ex.x, ex.y + 0.35, ex.z);
          const cs = (3.4 + cf * 5.2) * ex.scale;
          core.scale.set(cs, cs, 1);
        } else {
          core.visible = false;
        }
      }

      // Layer 2a: Soft billboard fiery orange fireball sprite (0.0 -> 0.68s)
      if (fire) {
        if (ex.age < 0.68) {
          const ff = ex.age / 0.68;
          const rad = (ex.age < 0.12 ? 2.4 + (ex.age / 0.12) * 5.4 : 7.8 + (ff - 0.17) * 3.6) * ex.scale;
          fire.visible = true;
          fire.position.set(ex.x, ex.y + ff * 1.9 * ex.scale, ex.z);
          fire.scale.set(rad, rad, 1);
        } else {
          fire.visible = false;
        }
      }

      // Layer 2b: Crimson billowing soft outer fire sprite
      if (outer) {
        if (ex.age < 0.85) {
          const of = ex.age / 0.85;
          outer.visible = true;
          outer.position.set(ex.x, ex.y + of * 2.8 * ex.scale, ex.z);
          const os = (3.2 + Math.pow(of, 0.55) * 6.8) * ex.scale;
          outer.scale.set(os, os, 1);
        } else {
          outer.visible = false;
        }
      }

      // Layer 4: Translucent ground shockwave ring at y = 0.08
      if (ring) {
        if (ex.age < 0.55) {
          const rf = ex.age / 0.55;
          ring.visible = true;
          ring.position.set(ex.x, 0.08, ex.z);
          ring.scale.setScalar((0.8 + rf * 9.5) * ex.scale);
          (ring.material as THREE.MeshBasicNodeMaterial).opacity = Math.max(0, (1 - rf) * 0.68);
        } else {
          ring.visible = false;
        }
      }
    }
    void beamStateRef.current;

    // ── Procedural Jagged Branching Electric Lightning Bolts (refreshed every 35 ms) ──
    arcRefreshAccum.current += dt;
    const arcs = arcsRef.current;
    for (let i = arcs.length - 1; i >= 0; i--) {
      arcs[i].ttl -= dt;
      if (arcs[i].ttl <= 0) arcs.splice(i, 1);
    }
    if (arcRefreshAccum.current >= 0.035) {
      arcRefreshAccum.current = 0;
      const attr = lightningGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      let segCount = 0;
      for (let i = 0; i < arcs.length && segCount < LIGHTNING_MAX_SEGS; i++) {
        const a = arcs[i];
        const steps = 6;
        let px = a.x0, py = a.y0, pz = a.z0;
        for (let s = 1; s <= steps && segCount < LIGHTNING_MAX_SEGS; s++) {
          const t = s / steps;
          const jitter = s === steps ? 0 : 1.05;
          const nx = a.x0 + (a.x1 - a.x0) * t + (Math.random() - 0.5) * jitter;
          const ny = a.y0 + (a.y1 - a.y0) * t + (Math.random() - 0.5) * jitter;
          const nz = a.z0 + (a.z1 - a.z0) * t + (Math.random() - 0.5) * jitter;
          const o = segCount * 6;
          arr[o] = px; arr[o + 1] = py; arr[o + 2] = pz;
          arr[o + 3] = nx; arr[o + 4] = ny; arr[o + 5] = nz;
          segCount += 1;

          // Subtle secondary branch off mid-segments
          if (s === 2 || s === 4) {
            if (segCount < LIGHTNING_MAX_SEGS) {
              const bo = segCount * 6;
              arr[bo] = nx; arr[bo + 1] = ny; arr[bo + 2] = nz;
              arr[bo + 3] = nx + (Math.random() - 0.5) * 2.4;
              arr[bo + 4] = ny + (Math.random() - 0.5) * 2.0;
              arr[bo + 5] = nz + (Math.random() - 0.5) * 2.4;
              segCount += 1;
            }
          }
          px = nx; py = ny; pz = nz;
        }
      }
      lightningGeo.setDrawRange(0, segCount * 2);
      attr.needsUpdate = true;
    }

    // ── 6-slot Ring-Buffer Damaged Building Zones (decal, climbing fire, strobe blackout) ──
    for (let i = 0; i < MAX_DAMAGED_BUILDINGS; i++) {
      const s = buildingSlots.current[i];
      const dm = bDecalRefs.current[i];
      const bm = bBlackoutRefs.current[i];
      if (!s.active) {
        if (dm) dm.visible = false;
        if (bm) bm.visible = false;
        continue;
      }
      s.age += dt;

      // Surface breach/crater/scorch decal
      if (dm) {
        if (s.kind === 'blackout') {
          dm.visible = false;
        } else {
          dm.visible = true;
          dm.position.set(s.faceX, s.faceY, s.faceZ);
          dm.rotation.set(0, s.rotY, 0);
          const sz = s.kind === 'blast' ? 7.2 : s.kind === 'thermal' ? 5.6 : 4.8;
          dm.scale.set(sz, sz, 1);
          dm.material =
            s.kind === 'blast'
              ? decalMats.blast
              : s.kind === 'thermal'
                ? decalMats.scorch
                : decalMats.glass;
        }
      }

      // Climbing Thermal fire flames & dark smoke plumes for 10s
      if (s.fireTimer > 0) {
        s.fireTimer = Math.max(0, s.fireTimer - dt);
        if (Math.random() < dt * 14) {
          const api = apiRef.current;
          api?.spawnFireSmoke(
            s.faceX + s.nx * 0.45,
            s.faceY + Math.random() * 5.5,
            s.faceZ + s.nz * 0.45,
            1,
            true
          );
        }
      }

      // Building Blackout: violent strobe 0.6s -> dark 8s
      if (s.blackoutTimer > 0 && bm) {
        s.blackoutTimer = Math.max(0, s.blackoutTimer - dt);
        const total = BLACKOUT_STROBE_SECONDS + BLACKOUT_DARK_SECONDS;
        const elapsed = total - s.blackoutTimer;
        bm.position.set(s.bx, s.bh * 0.5, s.bz);
        bm.scale.set(s.bw + 0.55, s.bh + 0.4, s.bd + 0.55);
        if (elapsed < BLACKOUT_STROBE_SECONDS) {
          bm.visible = Math.sin(elapsed * 58) > 0;
        } else {
          bm.visible = s.blackoutTimer > 0;
        }
        s.arcTimer -= dt;
        if (elapsed < BLACKOUT_STROBE_SECONDS && s.arcTimer <= 0) {
          s.arcTimer = 0.16;
          apiRef.current?.spawnSparks(s.bx, s.bh + 1.0, s.bz, 0, 1, 0, 6, 0x38bdf8, 10);
          const span = s.nz !== 0 ? s.bw : s.bd;
          for (let a = 0; a < 3; a++) {
            const offset = (a - 1) * span * 0.26;
            const ox = s.faceX + (s.nz !== 0 ? offset : 0);
            const oz = s.faceZ + (s.nx !== 0 ? offset : 0);
            const yTop = s.bh * (0.62 + Math.random() * 0.34);
            apiRef.current?.spawnLightningArc(
              ox,
              1.2,
              oz,
              ox + (Math.random() - 0.5) * 1.8,
              yTop,
              oz + (Math.random() - 0.5) * 1.8,
              0.22
            );
          }
        }
      } else if (bm) {
        bm.visible = false;
      }
    }

    // ── Quantum Cores idle hover + spin ──
    for (let i = 0; i < CORE_POOL; i++) {
      const c = corePool.current[i];
      const m = coreRefs.current[i];
      if (!m) continue;
      if (!c.active) { m.visible = false; continue; }
      m.visible = true;
      m.position.set(c.x, 0.95 + Math.sin(performance.now() * 0.005 + i) * 0.25, c.z);
      m.rotation.y += dt * 3.2;
      m.rotation.x += dt * 1.4;
    }
  });

  return (
    <>
      {/* Pooled dynamic flash lights (strict mobile budget = 2 pointLights total) */}
      <pointLight ref={muzzleLightRef} color="#ffd37a" intensity={0} distance={18} decay={2} />
      <pointLight ref={blastLightRef} color="#ff7a24" intensity={0} distance={48} decay={1.6} />

      {/* 24-slot Ring-Buffer Dynamic Rapier Physics Debris Pool (car parts + concrete rubble) */}
      {debrisMeta.current.map((_, idx) => (
        <RigidBody
          key={idx}
          ref={(el) => { debrisBodyRefs.current[idx] = el; }}
          position={[0, -40 - idx * 2, 0]}
          colliders={false}
          linearDamping={0.4}
          angularDamping={0.5}
        >
          <CuboidCollider args={[0.3, 0.18, 0.35]} mass={25} restitution={0.35} friction={0.65} />
          <mesh ref={(el) => { debrisMeshRefs.current[idx] = el; }} visible={false}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardNodeMaterial color="#475569" roughness={0.55} metalness={0.45} />
          </mesh>
        </RigidBody>
      ))}

      {/* 6-slot Ring-Buffer Building Surface Decals & Blackout Overlays */}
      {Array.from({ length: MAX_DAMAGED_BUILDINGS }).map((_, idx) => (
        <group key={idx}>
          <mesh ref={(el) => { bDecalRefs.current[idx] = el; }} visible={false} renderOrder={4}>
            <planeGeometry args={[1, 1]} />
          </mesh>
          <mesh
            ref={(el) => { bBlackoutRefs.current[idx] = el; }}
            visible={false}
            material={decalMats.blackout}
            renderOrder={3}
          >
            <boxGeometry args={[1, 1, 1]} />
          </mesh>
        </group>
      ))}

      {/* Flat Small Glittering Triangular Cyan-White Glass Shards (ZERO white sticks!) */}
      <instancedMesh ref={glassMeshRef} args={[undefined, undefined, GLASS_POOL]} frustumCulled={false}>
        <circleGeometry args={[1.0, 3]} />
        <meshStandardNodeMaterial
          color="#bae6fd"
          emissive="#38bdf8"
          emissiveIntensity={0.45}
          metalness={0.92}
          roughness={0.08}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* Instanced Sparks / Rim-Grind / Thermal Sear Fountain */}
      <instancedMesh ref={sparkMeshRef} args={[undefined, undefined, SPARK_POOL]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicNodeMaterial color="#ffffff" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Soft Billboard Sprite Fireball Puffs (ZERO flat orange octagons/icosahedrons!) */}
      {Array.from({ length: FIRE_POOL }).map((_, idx) => (
        <sprite key={`fp-${idx}`} ref={(el) => { fireSpriteRefs.current[idx] = el; }} material={spriteMats.fireBill} visible={false} />
      ))}

      {/* Soft Billboard Sprite Dark Charcoal Smoke Billows */}
      {Array.from({ length: FIRE_POOL }).map((_, idx) => (
        <sprite key={`sp-${idx}`} ref={(el) => { smokeSpriteRefs.current[idx] = el; }} material={spriteMats.smokeBill} visible={false} />
      ))}

      {/* Fiery Expanding Shockwave Spheres */}
      {Array.from({ length: SHOCKWAVE_POOL }).map((_, idx) => (
        <mesh key={idx} ref={(el) => { shockRefs.current[idx] = el; }} visible={false}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshBasicNodeMaterial
            color="#ff8a2a"
            transparent
            opacity={0.42}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* 12-Slot Multi-Layer Soft-Sprite Explosions (Core Flash, Fireball, Crimson Shell, Ground Ring) */}
      {Array.from({ length: EXP_POOL }).map((_, idx) => (
        <group key={idx}>
          <sprite ref={(el) => { expCoreRefs.current[idx] = el; }} material={spriteMats.coreBill} visible={false} />
          <sprite ref={(el) => { expFireRefs.current[idx] = el; }} material={spriteMats.fireBill} visible={false} />
          <sprite ref={(el) => { expOuterRefs.current[idx] = el; }} material={spriteMats.outerBill} visible={false} />
          <mesh ref={(el) => { expRingRefs.current[idx] = el; }} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
            <ringGeometry args={[0.78, 1.0, 28]} />
            <meshBasicNodeMaterial color="#ffba6b" transparent opacity={0.68} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Procedural Jagged Branching Electric Lightning Bolts */}
      <lineSegments geometry={lightningGeo} material={lightningMat} frustumCulled={false} />

      {/* Magnetized Green Nanite Repair Cores dropped by destroyed enemies (+30 HP / +40 Shield) */}
      {Array.from({ length: CORE_POOL }).map((_, idx) => (
        <mesh key={idx} ref={(el) => { coreRefs.current[idx] = el; }} visible={false}>
          <octahedronGeometry args={[0.52, 0]} />
          <meshBasicNodeMaterial color="#34d399" blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}
