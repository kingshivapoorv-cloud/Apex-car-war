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
  spawnShockwave: (x: number, y: number, z: number, maxRadius: number) => void;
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
const SPARK_POOL = 280;
const FIRE_POOL = 180;
const SHOCKWAVE_POOL = 8;
const CORE_POOL = 10;
const LIGHTNING_MAX_SEGS = 128;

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

  // InstancedMesh refs
  const glassMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);
  const fireMeshRef = useRef<THREE.InstancedMesh>(null);
  const shockRefs = useRef<Array<THREE.Mesh | null>>([]);
  const coreRefs = useRef<Array<THREE.Mesh | null>>([]);
  const debrisBodyRefs = useRef<Array<RapierRigidBody | null>>([]);
  const debrisMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bDecalRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bBlackoutRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Continuous Thermal Laser beam meshes
  const beamCoreRef = useRef<THREE.Mesh>(null);
  const beamOuterRef = useRef<THREE.Mesh>(null);
  const beamStateRef = useRef({ active: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 });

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
    };
  }, [lightningGeo, lightningMat, decalMats]);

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
        p.rvx = (Math.random() - 0.5) * 14; p.rvy = (Math.random() - 0.5) * 14;
        p.life = 1.6 + Math.random() * 0.9;
        p.scale = 0.22 + Math.random() * 0.28;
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
        const isSmoke = includeSmoke && i % 3 === 0;
        p.active = true;
        p.isSmoke = isSmoke;
        p.x = x + (Math.random() - 0.5) * 1.1;
        p.y = y + (Math.random() - 0.5) * 0.6;
        p.z = z + (Math.random() - 0.5) * 1.1;
        p.vx = (Math.random() - 0.5) * (isSmoke ? 1.8 : 2.6);
        p.vy = isSmoke ? 3.5 + Math.random() * 3.2 : 2.5 + Math.random() * 4.5;
        p.vz = (Math.random() - 0.5) * (isSmoke ? 1.8 : 2.6);
        p.maxLife = isSmoke ? 1.4 + Math.random() * 0.8 : 0.45 + Math.random() * 0.45;
        p.life = p.maxLife;
        p.baseScale = isSmoke ? 0.9 + Math.random() * 0.9 : 0.55 + Math.random() * 0.65;
      }
    };

    const spawnShockwave = (x: number, y: number, z: number, maxRadius: number) => {
      const sw = shockPool.current[shockCursor.current];
      shockCursor.current = (shockCursor.current + 1) % SHOCKWAVE_POOL;
      sw.active = true;
      sw.x = x; sw.y = y; sw.z = z;
      sw.age = 0;
      sw.dur = 0.42;
      sw.maxRadius = maxRadius;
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
        spawnGlassBurst(face.faceX, clampedY, face.faceZ, face.nx, face.nz, 20);
        spawnFireSmoke(face.faceX + face.nx * 0.6, clampedY, face.faceZ + face.nz * 0.6, 14, true);
        // 8 pooled dynamic Rapier concrete rubble chunks blasted outward into the street
        for (let i = 0; i < 8; i++) {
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
        blastLightRef.current.position.set(x, y + 1.4, z);
        blastLightRef.current.intensity = 42;
      }
      blastLightTimer.current = 0.15; // exact 150ms bright orange flash
    };

    const triggerMuzzleFlashLight = (x: number, y: number, z: number) => {
      if (muzzleLightRef.current) {
        muzzleLightRef.current.position.set(x, y + 0.5, z);
        muzzleLightRef.current.intensity = 14;
      }
      muzzleLightTimer.current = 0.04; // exact 40ms warm flash
    };

    apiRef.current = {
      spawnGlassBurst,
      spawnSparks,
      spawnFireSmoke,
      spawnShockwave,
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
        _scale.set(s, s, s * 0.25);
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

    // ── Fire Flames & Dark Smoke Plumes ──
    const fMesh = fireMeshRef.current;
    if (fMesh) {
      const pool = firePool.current;
      for (let i = 0; i < FIRE_POOL; i++) {
        const p = pool[i];
        if (!p.active) {
          _pos.set(0, -100, 0); _scale.setScalar(0.001); _quat.identity();
          _m4.compose(_pos, _quat, _scale); fMesh.setMatrixAt(i, _m4);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const frac = 1 - p.life / p.maxLife;
        const s = p.isSmoke
          ? p.baseScale * (0.7 + frac * 1.4) * (1 - frac * 0.5)
          : p.baseScale * (1 - frac * 0.72);
        _pos.set(p.x, p.y, p.z);
        _quat.identity();
        _scale.setScalar(Math.max(0.01, s));
        _m4.compose(_pos, _quat, _scale);
        fMesh.setMatrixAt(i, _m4);
        if (p.isSmoke) {
          _col.setRGB(0.14, 0.14, 0.16);
        } else {
          _col.setRGB(2.0, 0.55 + (1 - frac) * 0.9, 0.08 + (1 - frac) * 0.28);
        }
        fMesh.setColorAt(i, _col);
      }
      fMesh.instanceMatrix.needsUpdate = true;
      if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
    }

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
      mat.opacity = (1 - p) * 0.78;
    }

    // ── Continuous Thermal Laser Beam ──
    const bs = beamStateRef.current;
    if (beamCoreRef.current && beamOuterRef.current) {
      beamCoreRef.current.visible = bs.active;
      beamOuterRef.current.visible = bs.active;
      if (bs.active) {
        const dx = bs.x1 - bs.x0;
        const dy = bs.y1 - bs.y0;
        const dz = bs.z1 - bs.z0;
        const len = Math.max(0.2, Math.hypot(dx, dy, dz));
        _pos.set((bs.x0 + bs.x1) * 0.5, (bs.y0 + bs.y1) * 0.5, (bs.z0 + bs.z1) * 0.5);
        _dir.set(dx / len, dy / len, dz / len);
        _quat.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _dir);
        const pulse = 0.88 + Math.sin(performance.now() * 0.06) * 0.24;
        beamCoreRef.current.position.copy(_pos);
        beamCoreRef.current.quaternion.copy(_quat);
        beamCoreRef.current.scale.set(0.08 * pulse, len, 0.08 * pulse);
        beamOuterRef.current.position.copy(_pos);
        beamOuterRef.current.quaternion.copy(_quat);
        beamOuterRef.current.scale.set(0.24 * pulse, len, 0.24 * pulse);
      }
    }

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

      {/* Instanced Glittering Glass Shard Triangles */}
      <instancedMesh ref={glassMeshRef} args={[undefined, undefined, GLASS_POOL]} frustumCulled={false}>
        <coneGeometry args={[0.6, 1.0, 3]} />
        <meshStandardNodeMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={0.4} metalness={0.95} roughness={0.08} />
      </instancedMesh>

      {/* Instanced Sparks / Rim-Grind / Thermal Sear Fountain */}
      <instancedMesh ref={sparkMeshRef} args={[undefined, undefined, SPARK_POOL]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicNodeMaterial color="#ffffff" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Instanced Fire Flames & Dark Smoke Plumes */}
      <instancedMesh ref={fireMeshRef} args={[undefined, undefined, FIRE_POOL]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.55, 0]} />
        <meshBasicNodeMaterial color="#ffffff" transparent opacity={0.86} depthWrite={false} />
      </instancedMesh>

      {/* Fiery Expanding Shockwave Spheres */}
      {Array.from({ length: SHOCKWAVE_POOL }).map((_, idx) => (
        <mesh key={idx} ref={(el) => { shockRefs.current[idx] = el; }} visible={false}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshBasicNodeMaterial
            color="#ff8a2a"
            transparent
            opacity={0.7}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Continuous Thermal Laser White-Core Crimson-Orange Beam */}
      <mesh ref={beamCoreRef} visible={false}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshBasicNodeMaterial color="#fff8e1" blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={beamOuterRef} visible={false}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshBasicNodeMaterial color="#ff4500" transparent opacity={0.62} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Procedural Jagged Branching Electric Lightning Bolts */}
      <lineSegments geometry={lightningGeo} material={lightningMat} frustumCulled={false} />

      {/* Magnetized Quantum Cores dropped by destroyed enemies */}
      {Array.from({ length: CORE_POOL }).map((_, idx) => (
        <mesh key={idx} ref={(el) => { coreRefs.current[idx] = el; }} visible={false}>
          <octahedronGeometry args={[0.45, 0]} />
          <meshBasicNodeMaterial color="#00e5ff" blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}
