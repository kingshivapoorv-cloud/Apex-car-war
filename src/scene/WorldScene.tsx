import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { Canvas, extend, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  CuboidCollider,
  Physics,
  RigidBody,
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier';
import {
  CITY_SIZE,
  findOpenSpawnPoint,
  getDistrictAt,
  getSharedCityLayout,
  raycastCityBuildings,
  resolveCityCollision,
  type CityLayout,
} from '../engine/cityLayout';
import {
  MAX_ACTIVE_ENEMIES,
  buildMixedWavePlan,
  getEnemyStatsForLevel,
  getPlayerStatsForLevel,
  getXpToNextLevel,
  type MutationTierSpec,
} from '../engine/combatSystem';
import { evaluateTorqueCurve } from '../engine/physics';
import { getSharedVelocityUniforms } from '../engine/paintSystem';
import { audioEngine } from '../engine/audioEngine';
import {
  useGameStore,
  type ActiveBossHud,
  type ProjectedEnemyHud,
  type RadarBlip,
  type WeatherMode,
} from '../store/gameStore';
import { detectSoftwareGl } from '../utils/isSoftwareGl';
import { CityWorld } from './CityWorld';
import {
  VehicleRig,
  loadMergedCarTemplateOnce,
  type MergedCarTemplate,
} from './VehicleRig';

// Register Three.js WebGPU NodeMaterials for R3F JSX tags
extend({
  MeshStandardNodeMaterial: THREE.MeshStandardNodeMaterial,
  MeshPhysicalNodeMaterial: THREE.MeshPhysicalNodeMaterial,
  MeshBasicNodeMaterial: THREE.MeshBasicNodeMaterial,
});

declare module '@react-three/fiber' {
  interface ThreeElements {
    meshStandardNodeMaterial: Record<string, unknown>;
    meshPhysicalNodeMaterial: Record<string, unknown>;
    meshBasicNodeMaterial: Record<string, unknown>;
  }
}

export interface CombatTouchInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  fire: boolean;
  railTrigger: boolean;
  shieldTrigger: boolean;
}

// Live touch/pedal/weapon input read directly inside useFrame (zero React re-renders)
export const liveTouchInput: CombatTouchInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitro: false,
  fire: false,
  railTrigger: false,
  shieldTrigger: false,
};

interface AtmospherePreset {
  fogColor: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  envIntensity: number;
}

const ATMOSPHERES: Record<WeatherMode, AtmospherePreset> = {
  midnight: {
    fogColor: '#161b3a',
    fogDensity: 0.00145,
    hemiSky: '#6b94e0',
    hemiGround: '#101626',
    hemiIntensity: 0.55,
    sunColor: '#a8cbff',
    sunIntensity: 2.35,
    envIntensity: 1.2,
  },
  sunset: {
    fogColor: '#5c3b4c',
    fogDensity: 0.00135,
    hemiSky: '#f5b384',
    hemiGround: '#242029',
    hemiIntensity: 0.58,
    sunColor: '#ffbe82',
    sunIntensity: 2.6,
    envIntensity: 1.25,
  },
  overcast: {
    fogColor: '#48566e',
    fogDensity: 0.0016,
    hemiSky: '#c7d2df',
    hemiGround: '#2b3038',
    hemiIntensity: 0.62,
    sunColor: '#dfe7f0',
    sunIntensity: 2.1,
    envIntensity: 1.05,
  },
  rain: {
    fogColor: '#1c2a3f',
    fogDensity: 0.0021,
    hemiSky: '#7d92a8',
    hemiGround: '#131922',
    hemiIntensity: 0.52,
    sunColor: '#b8cae0',
    sunIntensity: 2.0,
    envIntensity: 1.25,
  },
};

const GEAR_MAX_SPEED_MS = [0, 22, 35, 49, 63, 77, 94.5];
const AUTO_LOCK_COS = Math.cos((42 * Math.PI) / 180); // 42-degree forward cone

// Reusable scratch vectors (never alias _fwd/_up/_right with _vA/_vB!)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();

// Studio PMREM Environment Reflections
function StudioEnvironment({ envIntensity, ready }: { envIntensity: number; ready: boolean }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    if (!ready) return;
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#131b33');

    const strips: Array<{ pos: [number, number, number]; rot: [number, number, number]; size: [number, number, number]; color: string }> = [
      { pos: [0, 12, 0], rot: [Math.PI / 2, 0, 0], size: [28, 4.5, 1], color: '#f8fbff' },
      { pos: [16, 3.2, 4], rot: [0, -Math.PI / 2, 0], size: [26, 3.6, 1], color: '#ffb873' },
      { pos: [-16, 3.5, -4], rot: [0, Math.PI / 2, 0], size: [24, 3.2, 1], color: '#00e5ff' },
      { pos: [0, 8, -14], rot: [0.35, 0, 0], size: [22, 2.2, 1], color: '#dceeff' },
      { pos: [0, -6, 0], rot: [-Math.PI / 2, 0, 0], size: [30, 30, 1], color: '#182032' },
    ];
    const disposables: Array<{ dispose: () => void }> = [];
    for (const st of strips) {
      const g = new THREE.PlaneGeometry(st.size[0], st.size[1]);
      const m = new THREE.MeshBasicMaterial({ color: st.color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(...st.pos);
      mesh.rotation.set(...st.rot);
      envScene.add(mesh);
      disposables.push(g, m);
    }

    let envRT: THREE.RenderTarget | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(gl as unknown as THREE.WebGPURenderer);
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch {
      // safe fallback on restricted GL contexts
    }
    return () => {
      disposables.forEach((d) => d.dispose());
      if (envRT) envRT.dispose();
    };
  }, [gl, scene, ready]);

  useEffect(() => {
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = envIntensity;
  }, [scene, envIntensity]);

  return null;
}

// Runtime enemy state slot (pooled MAX_ACTIVE_ENEMIES = 8)
interface EnemySlot {
  id: number;
  active: boolean;
  level: number;
  role: 'minion' | 'elite' | 'boss';
  displayName: string;
  tier: MutationTierSpec;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  dmg: number;
  topSpeed: number;
  xpValue: number;
  wheelSpin: number;
  fireTimer: number;
  telegraphTimer: number; // >0 = charging 0.75s red sightline before heavy laser beam
  beamActiveTimer: number;
  beamEndX: number;
  beamEndZ: number;
  flankSide: number;
  respawnTimer: number;
  shieldActiveRef: { current: boolean };
  spinRef: { current: number };
}

interface LaserBolt {
  active: boolean;
  fromPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  dmg: number;
  life: number;
  color: string;
}

interface QuantumCore {
  active: boolean;
  x: number;
  y: number;
  z: number;
  xp: number;
  heal: number;
  life: number;
}

interface ExplosionFx {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  radius: number;
  color: string;
}

interface SparkTrigger {
  x: number;
  y: number;
  z: number;
  intensity: number;
  color?: string;
}

function CollisionSparksPool({ queueRef }: { queueRef: { current: SparkTrigger[] } }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 80;
  const cursor = useRef(0);
  const pool = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35,
      })),
    []
  );

  useFrame((_, rawDt) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);

    while (queueRef.current.length > 0) {
      const burst = queueRef.current.pop()!;
      const n = Math.min(20, Math.ceil(burst.intensity * 18));
      for (let i = 0; i < n; i++) {
        const p = pool[cursor.current];
        cursor.current = (cursor.current + 1) % count;
        p.x = burst.x;
        p.y = burst.y;
        p.z = burst.z;
        p.vx = (Math.random() - 0.5) * 18 * (0.5 + burst.intensity);
        p.vy = 2.5 + Math.random() * 10 * (0.5 + burst.intensity);
        p.vz = (Math.random() - 0.5) * 18 * (0.5 + burst.intensity);
        p.life = 0.25 + Math.random() * 0.32;
        p.maxLife = p.life;
      }
    }

    for (let i = 0; i < count; i++) {
      const p = pool[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 22 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const frac = Math.max(0.01, p.life / p.maxLife);
        _vA.set(p.x, p.y, p.z);
        _scale.set(0.08, 0.08, 0.45 * frac);
        _vB.set(p.vx, p.vy, p.vz).normalize();
        _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
        _mat4.compose(_vA, _qA, _scale);
      } else {
        _vA.set(0, -120, 0);
        _scale.setScalar(0.001);
        _qA.identity();
        _mat4.compose(_vA, _qA, _scale);
      }
      mesh.setMatrixAt(i, _mat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicNodeMaterial color="#ff9d2e" blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

// Rain streaks (when weather === 'rain')
function RainOverlay({
  active,
  anchorRef,
}: {
  active: boolean;
  anchorRef: { current: { x: number; y: number; z: number } };
}) {
  const linesRef = useRef<THREE.LineSegments>(null);
  const count = 180;
  const { geo, seeds } = useMemo(() => {
    const pos = new Float32Array(count * 2 * 3);
    const s = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      s[i * 4] = (Math.random() - 0.5) * 48;
      s[i * 4 + 1] = Math.random() * 22;
      s[i * 4 + 2] = (Math.random() - 0.5) * 48;
      s[i * 4 + 3] = 24 + Math.random() * 14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { geo: g, seeds: s };
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame((_, rawDt) => {
    if (!active || !linesRef.current) return;
    const dt = Math.min(rawDt, 0.05);
    const arr = geo.attributes.position.array as Float32Array;
    const { x: ax, y: ay, z: az } = anchorRef.current;
    for (let i = 0; i < count; i++) {
      seeds[i * 4 + 1] -= seeds[i * 4 + 3] * dt;
      if (seeds[i * 4 + 1] < 0) seeds[i * 4 + 1] = 22;
      const x = ax + seeds[i * 4];
      const y = ay + seeds[i * 4 + 1];
      const z = az + seeds[i * 4 + 2];
      const idx = i * 6;
      arr[idx] = x; arr[idx + 1] = y; arr[idx + 2] = z;
      arr[idx + 3] = x + 0.28; arr[idx + 4] = y - 1.4; arr[idx + 5] = z + 0.24;
    }
    geo.attributes.position.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <lineSegments ref={linesRef} geometry={geo} frustumCulled={false}>
      <lineBasicMaterial color="#cbd5e1" transparent opacity={0.34} />
    </lineSegments>
  );
}

// Helper to orient a thin cylinder/box beam between two world points
function orientBeamMesh(
  mesh: THREE.Mesh | null,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  thickness: number
) {
  if (!mesh) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const len = Math.max(0.05, Math.hypot(dx, dy, dz));
  mesh.visible = true;
  mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
  _vB.set(dx / len, dy / len, dz / len);
  _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
  mesh.quaternion.copy(_qA);
  mesh.scale.set(thickness, len, thickness);
}

// Main Open-World Vehicular Combat Simulation
function CombatSimulationRig({
  layout,
  carTemplate,
}: {
  layout: CityLayout;
  carTemplate: MergedCarTemplate;
}) {
  const { camera, gl, scene } = useThree();
  const { world, rapier } = useRapier();

  const playerBodyRef = useRef<RapierRigidBody>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);

  // Enemy group refs (real car.glb VehicleRig clones, max 8 active!)
  const enemyGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const enemyTelegraphRefs = useRef<Array<THREE.Mesh | null>>([]);
  const enemyBeamRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Combat VFX Instanced/Mesh Refs
  const boltsMeshRef = useRef<THREE.InstancedMesh>(null);
  const coresMeshRef = useRef<THREE.InstancedMesh>(null);
  const explosionsMeshRef = useRef<THREE.InstancedMesh>(null);
  const railBeamMeshRef = useRef<THREE.Mesh>(null);

  const weather = useGameStore((s) => s.weather);
  const paint = useGameStore((s) => s.paint);
  const aeroKit = useGameStore((s) => s.aeroKit);
  const rimFinish = useGameStore((s) => s.rimFinish);
  const underglowEnabled = useGameStore((s) => s.underglowEnabled);
  const underglowColor = useGameStore((s) => s.underglowColor);
  const modelAlign = useGameStore((s) => s.modelAlign);
  const photoMode = useGameStore((s) => s.photoMode);
  const resetSignal = useGameStore((s) => s.resetSignal);
  const threatJumpSignal = useGameStore((s) => s.threatJumpSignal);
  const playerLevel = useGameStore((s) => s.playerLevel);
  const worldLevel = useGameStore((s) => s.worldLevel);

  // React mirror of enemy slot tier/role so VehicleRig updates visuals only on spawn/wave changes (zero per-frame setState!)
  const [enemyRoster, setEnemyRoster] = useState<Array<{ id: number; tier: number; role: 'minion' | 'elite' | 'boss'; active: boolean }>>(() =>
    Array.from({ length: MAX_ACTIVE_ENEMIES }, (_, i) => ({
      id: i,
      tier: 0,
      role: 'minion',
      active: false,
    }))
  );

  const enemiesRef = useRef<EnemySlot[]>(
    Array.from({ length: MAX_ACTIVE_ENEMIES }, (_, i) => ({
      id: i,
      active: false,
      level: 1,
      role: 'minion',
      displayName: '',
      tier: buildMixedWavePlan(1)[0].tier,
      x: 0,
      y: 0,
      z: -60 - i * 10,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 90,
      maxHp: 90,
      shield: 0,
      maxShield: 0,
      dmg: 8,
      topSpeed: 46,
      xpValue: 34,
      wheelSpin: 0,
      fireTimer: 1.5 + i * 0.4,
      telegraphTimer: 0,
      beamActiveTimer: 0,
      beamEndX: 0,
      beamEndZ: 0,
      flankSide: i % 2 === 0 ? 1 : -1,
      respawnTimer: 0,
      shieldActiveRef: { current: false },
      spinRef: { current: 0 },
    }))
  );

  const BOLT_POOL_SIZE = 48;
  const boltsRef = useRef<LaserBolt[]>(
    Array.from({ length: BOLT_POOL_SIZE }, () => ({
      active: false, fromPlayer: true, x: 0, y: -100, z: 0, vx: 0, vz: 0, dmg: 0, life: 0, color: '#00e5ff',
    }))
  );
  const boltCursor = useRef(0);

  const CORE_POOL_SIZE = 24;
  const coresRef = useRef<QuantumCore[]>(
    Array.from({ length: CORE_POOL_SIZE }, () => ({
      active: false, x: 0, y: -100, z: 0, xp: 0, heal: 0, life: 0,
    }))
  );
  const coreCursor = useRef(0);

  const EXP_POOL_SIZE = 12;
  const explosionsRef = useRef<ExplosionFx[]>(
    Array.from({ length: EXP_POOL_SIZE }, () => ({
      active: false, x: 0, y: -100, z: 0, age: 0, maxAge: 0.65, radius: 6, color: '#ff7b00',
    }))
  );
  const expCursor = useRef(0);

  const simRef = useRef({
    gear: 1,
    gearLabel: 'N',
    rpm: 0.14,
    nitro: 1,
    nitroActive: false,
    steeringAngle: 0,
    wheelSpin: 0,
    speedMs: 0,
    speedKmh: 0,
    driftAngleDeg: 0,
    driftActive: false,
    driftScore: 0,
    distanceTraveled: 0,
    cameraTrauma: 0,
    wheelCompression: [0, 0, 0, 0],
    lastImpactTime: 0,

    // Combat state
    hp: getPlayerStatsForLevel(worldLevel).maxHp,
    maxHp: getPlayerStatsForLevel(worldLevel).maxHp,
    shield: getPlayerStatsForLevel(worldLevel).maxShield,
    maxShield: getPlayerStatsForLevel(worldLevel).maxShield,
    playerLevel: worldLevel,
    playerXp: 0,
    playerXpNext: getXpToNextLevel(worldLevel),
    worldLevel,
    kills: 0,
    killStreak: 0,
    streakTimer: 0,
    fireCooldown: 0,
    railCooldown: 0, // seconds remaining
    railMaxCd: 4.5,
    railBeamTimer: 0,
    railEndX: 0,
    railEndZ: 0,
    shieldBoostCooldown: 0,
    shieldBoostMaxCd: 7.0,
    shieldBoostTimer: 0,
    shieldRegenDelay: 0,
    repairing: false,
    defeated: false,
    lockedEnemyIdx: -1,
    bossPending: false,
  });

  const playerWheelSpinRef = useRef(0);
  const playerSteerRef = useRef(0);
  const playerBrakingRef = useRef(false);
  const playerNitroRef = useRef(false);
  const playerShieldRef = useRef(false);
  const carPosRef = useRef({ x: 0, y: 0.9, z: 32 });
  const sparkQueueRef = useRef<SparkTrigger[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const telemetryAccum = useRef(0);
  const perfAccum = useRef(0);
  const perfFrames = useRef(0);
  const titleOrbitAngle = useRef(0.55);
  const lastPhaseRef = useRef<string>('title');

  const syncEnemyRoster = useCallback(() => {
    setEnemyRoster(
      enemiesRef.current.map((e) => ({
        id: e.id,
        tier: e.tier.tier,
        role: e.role,
        active: e.active,
      }))
    );
  }, []);

  // Spawn an entire simultaneous mixed-level wave around player
  const spawnWaveAtLevel = useCallback(
    (level: number, cx: number, cz: number, alertBoss = true) => {
      const plan = buildMixedWavePlan(level);
      const slots = enemiesRef.current;
      let spawnedBossName = '';

      for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
        const slot = slots[i];
        if (i >= plan.length) {
          slot.active = false;
          slot.respawnTimer = 4.0;
          continue;
        }
        const item = plan[i];
        const stats = getEnemyStatsForLevel(item.level, item.role === 'boss', item.role === 'elite');
        const isBoss = item.role === 'boss';
        const pt = isBoss
          ? { x: cx, z: cz - 46 }
          : findOpenSpawnPoint(layout, cx, cz, 34, 74, i * 0.27 + level * 0.03);

        slot.active = true;
        slot.level = item.level;
        slot.role = item.role;
        slot.displayName = item.displayName;
        slot.tier = item.tier;
        slot.x = pt.x;
        slot.y = 0;
        slot.z = pt.z;
        slot.vx = 0;
        slot.vz = 0;
        slot.yaw = Math.atan2(cx - pt.x, cz - pt.z);
        slot.hp = stats.maxHp;
        slot.maxHp = stats.maxHp;
        slot.shield = stats.maxShield;
        slot.maxShield = stats.maxShield;
        slot.dmg = stats.laserDamage;
        slot.topSpeed = stats.topSpeedMs;
        slot.xpValue = stats.xpValue;
        slot.fireTimer = 1.2 + i * 0.38;
        slot.telegraphTimer = 0;
        slot.beamActiveTimer = 0;
        slot.respawnTimer = 0;
        slot.shieldActiveRef.current = stats.maxShield > 0;
        if (item.role === 'boss') spawnedBossName = item.displayName;
      }

      syncEnemyRoster();
      if (spawnedBossName && alertBoss) {
        useGameStore.getState().pushAlert({
          tag: 'BOSS INBOUND',
          headline: spawnedBossName,
          detail: 'ESCORT FLEET DEPLOYED · SHATTER SHIELD TO DESTROY',
          tone: 'red',
        });
        audioEngine.playEnemyChargeWhine();
      }
    },
    [layout, syncEnemyRoster]
  );

  // Initial spawn right on Nexus Core plaza
  useEffect(() => {
    spawnWaveAtLevel(useGameStore.getState().worldLevel, 0, 32, false);
  }, [spawnWaveAtLevel]);

  const spawnExplosion = useCallback((x: number, y: number, z: number, radius: number, color = '#ff7b00') => {
    const e = explosionsRef.current[expCursor.current];
    expCursor.current = (expCursor.current + 1) % EXP_POOL_SIZE;
    e.active = true;
    e.x = x;
    e.y = y;
    e.z = z;
    e.age = 0;
    e.maxAge = radius > 9 ? 0.95 : 0.6;
    e.radius = radius;
    e.color = color;
    sparkQueueRef.current.push({ x, y: y + 0.8, z, intensity: radius > 9 ? 1.4 : 0.9 });
  }, []);

  const spawnCore = useCallback((x: number, z: number, xp: number, heal: number) => {
    const c = coresRef.current[coreCursor.current];
    coreCursor.current = (coreCursor.current + 1) % CORE_POOL_SIZE;
    c.active = true;
    c.x = x;
    c.y = 1.1;
    c.z = z;
    c.xp = xp;
    c.heal = heal;
    c.life = 18;
  }, []);

  const spawnBolt = useCallback(
    (fromPlayer: boolean, x: number, y: number, z: number, dirX: number, dirZ: number, speed: number, dmg: number, color: string) => {
      const b = boltsRef.current[boltCursor.current];
      boltCursor.current = (boltCursor.current + 1) % BOLT_POOL_SIZE;
      b.active = true;
      b.fromPlayer = fromPlayer;
      b.x = x;
      b.y = y;
      b.z = z;
      b.vx = dirX * speed;
      b.vz = dirZ * speed;
      b.dmg = dmg;
      b.life = 1.65;
      b.color = color;
    },
    []
  );

  // Handle restarts & Threat Level Jumps (LV 1..100)
  useEffect(() => {
    if (resetSignal === 0 && threatJumpSignal === 0) return;
    const store = useGameStore.getState();
    const L = store.worldLevel;
    const pStats = getPlayerStatsForLevel(L);
    const sim = simRef.current;

    const body = playerBodyRef.current;
    if (body) {
      body.setTranslation({ x: 0, y: 0.95, z: 32 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    }

    sim.hp = pStats.maxHp;
    sim.maxHp = pStats.maxHp;
    sim.shield = pStats.maxShield;
    sim.maxShield = pStats.maxShield;
    sim.playerLevel = L;
    sim.playerXp = 0;
    sim.playerXpNext = getXpToNextLevel(L);
    sim.worldLevel = L;
    sim.defeated = false;
    sim.railCooldown = 0;
    sim.shieldBoostCooldown = 0;
    sim.shieldBoostTimer = 0;
    sim.cameraTrauma = 0;
    sim.bossPending = false;
    if (resetSignal > 0 && threatJumpSignal === 0) {
      sim.kills = 0;
      sim.killStreak = 0;
    }

    for (const b of boltsRef.current) b.active = false;
    for (const c of coresRef.current) c.active = false;
    spawnWaveAtLevel(L, 0, 32, true);
  }, [resetSignal, threatJumpSignal, spawnWaveAtLevel]);

  // Unified keyboard listener (WASD + Space Fire/Drift + E Railbeam + Shift Shield Boost + C Cam + P Pause + M Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const store = useGameStore.getState();
      if (store.phase === 'title' && (code === 'Enter' || code === 'Space')) {
        e.preventDefault();
        audioEngine.unlock();
        store.enterHighway();
        return;
      }
      if (code === 'KeyP' || code === 'Escape') {
        e.preventDefault();
        store.togglePause();
        return;
      }
      if (code === 'KeyC' && store.phase === 'playing' && !store.photoMode) {
        store.cycleCameraMode();
        return;
      }
      if (code === 'KeyM') {
        store.toggleAudioMuted();
        return;
      }
      if (code === 'KeyE' && store.phase === 'playing') {
        liveTouchInput.railTrigger = true;
      }
      if ((code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ') && store.phase === 'playing') {
        liveTouchInput.shieldTrigger = true;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      audioEngine.unlock();
      keysRef.current.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    const clearKeys = () => {
      keysRef.current.clear();
      liveTouchInput.throttle = 0;
      liveTouchInput.brake = 0;
      liveTouchInput.steer = 0;
      liveTouchInput.handbrake = false;
      liveTouchInput.nitro = false;
      liveTouchInput.fire = false;
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
    };
  }, []);

  const wheelMounts = useMemo(
    () => [
      new THREE.Vector3(0.92, 0.52, 1.38),
      new THREE.Vector3(-0.92, 0.52, 1.38),
      new THREE.Vector3(0.94, 0.52, -1.34),
      new THREE.Vector3(-0.94, 0.52, -1.34),
    ],
    []
  );

  // Damage helper for player
  const damagePlayer = useCallback((rawDmg: number, sim: typeof simRef.current) => {
    if (sim.defeated) return;
    if (sim.shieldBoostTimer > 0) {
      // Phase Boost Shield deflects 85% of laser fire!
      rawDmg *= 0.15;
      audioEngine.playShieldPing();
    }
    sim.shieldRegenDelay = 3.2;
    let remaining = rawDmg;
    if (sim.shield > 0) {
      const absorbed = Math.min(sim.shield, remaining);
      sim.shield -= absorbed;
      remaining -= absorbed;
      if (absorbed > 0) audioEngine.playShieldPing();
    }
    if (remaining > 0) {
      sim.hp = Math.max(0, sim.hp - remaining);
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.25);
    }
    if (sim.hp <= 0) {
      sim.defeated = true;
      audioEngine.playExplosion(true);
      spawnExplosion(carPosRef.current.x, carPosRef.current.y + 1.2, carPosRef.current.z, 12, '#ff2a44');
      useGameStore.getState().setDefeated(true);
    }
  }, [spawnExplosion]);

  // Damage & kill helper for enemies
  const damageEnemy = useCallback(
    (slot: EnemySlot, rawDmg: number, sim: typeof simRef.current, shredShield = false) => {
      if (!slot.active) return;
      let dmg = rawDmg;
      if (shredShield && slot.shield > 0) {
        slot.shield = Math.max(0, slot.shield - dmg * 1.8);
      }
      if (slot.shield > 0) {
        const ab = Math.min(slot.shield, dmg);
        slot.shield -= ab;
        dmg -= ab;
        if (slot.shield <= 0) slot.shieldActiveRef.current = false;
      }
      if (dmg > 0) slot.hp = Math.max(0, slot.hp - dmg);

      if (slot.hp <= 0) {
        const isBoss = slot.role === 'boss';
        slot.active = false;
        slot.telegraphTimer = 0;
        slot.beamActiveTimer = 0;
        slot.respawnTimer = isBoss ? 5.5 : 3.2;
        sim.kills += 1;
        sim.killStreak += 1;
        sim.streakTimer = 6.5;
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (isBoss ? 0.85 : 0.35));

        spawnExplosion(slot.x, 1.0, slot.z, isBoss ? 15 : 7.5, slot.tier.accentHex);
        audioEngine.playExplosion(isBoss);

        // Drop magnetized Quantum Upgrade Cores
        const coreCount = isBoss ? 4 : slot.role === 'elite' ? 2 : 1;
        for (let i = 0; i < coreCount; i++) {
          spawnCore(
            slot.x + (Math.random() - 0.5) * 4,
            slot.z + (Math.random() - 0.5) * 4,
            Math.round(slot.xpValue / coreCount),
            isBoss ? 22 : 6
          );
        }

        if (isBoss) {
          useGameStore.getState().pushAlert({
            tag: 'BOSS ELIMINATED',
            headline: `${slot.displayName} DESTROYED`,
            detail: `QUANTUM CORES DROPPED · STREAK x${sim.killStreak}`,
            tone: 'amber',
          });
          // Advance world level slightly on boss takedown
          const nextW = Math.min(100, sim.worldLevel + 1);
          sim.worldLevel = nextW;
          useGameStore.getState().setWorldLevel(nextW);
        }
        syncEnemyRoster();
      }
    },
    [spawnExplosion, spawnCore, syncEnemyRoster]
  );

  // Grant XP & trigger live level-ups + Boss milestone waves every 10 levels!
  const grantPlayerXp = useCallback(
    (amount: number, sim: typeof simRef.current) => {
      sim.playerXp += amount;
      let leveled = false;
      while (sim.playerLevel < 100 && sim.playerXp >= sim.playerXpNext) {
        sim.playerXp -= sim.playerXpNext;
        sim.playerLevel += 1;
        sim.playerXpNext = getXpToNextLevel(sim.playerLevel);
        const pStats = getPlayerStatsForLevel(sim.playerLevel);
        sim.maxHp = pStats.maxHp;
        sim.hp = Math.min(sim.maxHp, sim.hp + Math.round(pStats.maxHp * 0.45));
        sim.maxShield = pStats.maxShield;
        sim.shield = sim.maxShield;
        leveled = true;
      }
      if (leveled) {
        audioEngine.playLevelUp();
        const store = useGameStore.getState();
        store.setPlayerLevelState(sim.playerLevel);
        if (sim.playerLevel > sim.worldLevel) {
          sim.worldLevel = sim.playerLevel;
          store.setWorldLevel(sim.playerLevel);
        }
        const milestone = sim.playerLevel % 10 === 0;
        store.pushAlert({
          tag: milestone ? 'EVOLUTION MILESTONE' : 'LEVEL UP',
          headline: `PLAYER LV.${sim.playerLevel}`,
          detail: milestone ? 'CHASSIS EVOLVED · BOSS WAVE ENGAGED' : 'WEAPONS & ARMOR UPGRADED',
          tone: milestone ? 'amber' : 'cyan',
        });
        if (milestone) {
          spawnWaveAtLevel(sim.playerLevel, carPosRef.current.x, carPosRef.current.z, true);
        }
      }
    },
    [spawnWaveAtLevel]
  );

  const handlePlayerCollision = useCallback(() => {
    const body = playerBodyRef.current;
    if (!body) return;
    const now = performance.now();
    const sim = simRef.current;
    if (sim.speedKmh < 32 || now - sim.lastImpactTime < 180) return;
    sim.lastImpactTime = now;
    const lv = body.linvel();
    const strength = THREE.MathUtils.clamp(Math.hypot(lv.x, lv.z) / 42, 0.2, 1.0);
    body.setLinvel({ x: lv.x * 0.8, y: Math.min(2.0, lv.y * 0.5), z: lv.z * 0.8 }, true);
    sim.cameraTrauma = Math.min(1, sim.cameraTrauma + strength * 0.45);
    const p = body.translation();
    sparkQueueRef.current.push({ x: p.x, y: p.y + 0.4, z: p.z, intensity: strength });
    audioEngine.playGuardrailHit(strength);
  }, []);

  // Main 60Hz Simulation Loop
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.033);
    const store = useGameStore.getState();
    const atmo = ATMOSPHERES[store.weather];
    const sim = simRef.current;
    const body = playerBodyRef.current;
    if (!body) return;

    const keys = keysRef.current;
    const throttle = Math.max(liveTouchInput.throttle, keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const brake = Math.max(liveTouchInput.brake, keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let steer = liveTouchInput.steer;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) steer = -1;
    else if (keys.has('KeyD') || keys.has('ArrowRight')) steer = 1;
    const handbrake = liveTouchInput.handbrake || keys.has('Space');
    const wantsFire = liveTouchInput.fire || keys.has('KeyF') || store.autoFire;

    const pos = body.translation();
    const rot = body.rotation();
    _qA.set(rot.x, rot.y, rot.z, rot.w);

    const chassisFwd = _fwd.set(0, 0, 1).applyQuaternion(_qA).normalize();
    const chassisUp = _up.set(0, 1, 0).applyQuaternion(_qA).normalize();
    const chassisRight = _right.set(-1, 0, 0).applyQuaternion(_qA).normalize();
    const lv = body.linvel();
    const pYaw = Math.atan2(chassisFwd.x, chassisFwd.z);

    const physicsActive =
      store.phase === 'playing' && !store.photoMode && !store.garageOpen && !sim.defeated;
    const mass = Math.max(800, body.mass() || 1450);

    // 4-Wheel Rapier Raycast Suspension
    const restLen = 0.62;
    const springK = 28500;
    const damperC = 5200;
    const downDir = { x: -chassisUp.x, y: -chassisUp.y, z: -chassisUp.z };
    let groundedWheels = 0;
    for (let i = 0; i < 4; i++) {
      _vD.copy(wheelMounts[i]).applyQuaternion(_qA);
      const wx = pos.x + _vD.x;
      const wy = pos.y + _vD.y;
      const wz = pos.z + _vD.z;
      const ray = new rapier.Ray({ x: wx, y: wy, z: wz }, downDir);
      const hit = world.castRay(ray, restLen + 0.14, true, undefined, undefined, undefined, body);
      if (hit && hit.timeOfImpact <= restLen + 0.14) {
        groundedWheels++;
        const compression = Math.max(0, restLen - hit.timeOfImpact);
        const compVel = (compression - sim.wheelCompression[i]) / Math.max(0.016, dt);
        sim.wheelCompression[i] = compression;
        const forceMag = Math.max(0, compression * springK + compVel * damperC);
        const impulseMag = Math.min(forceMag * dt, mass * 3.8 * dt);
        body.applyImpulseAtPoint(
          { x: chassisUp.x * impulseMag, y: chassisUp.y * impulseMag, z: chassisUp.z * impulseMag },
          { x: wx, y: wy, z: wz },
          true
        );
      } else {
        sim.wheelCompression[i] *= 0.85;
      }
    }

    // Cooldowns & Phase Shield Boost
    sim.fireCooldown = Math.max(0, sim.fireCooldown - dt);
    sim.railCooldown = Math.max(0, sim.railCooldown - dt);
    sim.railBeamTimer = Math.max(0, sim.railBeamTimer - dt);
    sim.shieldBoostCooldown = Math.max(0, sim.shieldBoostCooldown - dt);
    sim.shieldBoostTimer = Math.max(0, sim.shieldBoostTimer - dt);
    sim.shieldRegenDelay = Math.max(0, sim.shieldRegenDelay - dt);
    if (sim.streakTimer > 0) {
      sim.streakTimer -= dt;
      if (sim.streakTimer <= 0) sim.killStreak = 0;
    }

    if (liveTouchInput.shieldTrigger) {
      liveTouchInput.shieldTrigger = false;
      if (physicsActive && sim.shieldBoostCooldown <= 0) {
        sim.shieldBoostTimer = 2.4;
        sim.shieldBoostCooldown = sim.shieldBoostMaxCd;
        sim.nitroActive = true;
        audioEngine.playShieldPing();
      }
    }
    const boostOn = sim.shieldBoostTimer > 0;
    sim.nitroActive = boostOn || (liveTouchInput.nitro && sim.nitro > 0.05);
    playerShieldRef.current = boostOn;

    // Passive Shield regen
    if (physicsActive && sim.shieldRegenDelay <= 0 && sim.shield < sim.maxShield) {
      sim.shield = Math.min(sim.maxShield, sim.shield + sim.maxShield * 0.14 * dt);
    }

    // 5 Glowing Nanite Repair Pads
    let onPad = false;
    for (let i = 0; i < layout.repairPads.length; i++) {
      const pad = layout.repairPads[i];
      if (Math.hypot(pos.x - pad.x, pos.z - pad.z) <= pad.radius) {
        onPad = true;
        if (physicsActive) {
          sim.hp = Math.min(sim.maxHp, sim.hp + sim.maxHp * 0.28 * dt);
          sim.shield = Math.min(sim.maxShield, sim.shield + sim.maxShield * 0.45 * dt);
        }
        break;
      }
    }
    sim.repairing = onPad;

    // Driving physics
    let fwdVel = lv.x * chassisFwd.x + lv.z * chassisFwd.z;
    let latVel = lv.x * chassisRight.x + lv.z * chassisRight.z;
    const speedAbs = Math.hypot(lv.x, lv.z);
    const gripMult = store.weather === 'rain' ? 0.84 : 1.0;

    const maxSteerRad = (28 * Math.PI) / 180;
    const steerScale = 1.0 - THREE.MathUtils.clamp(speedAbs / 110, 0, 0.42);
    const targetSteer = -steer * maxSteerRad * steerScale;
    sim.steeringAngle += (targetSteer - sim.steeringAngle) * (1 - Math.exp(-12 * dt));

    // Gearbox & RPM
    if (fwdVel < -0.8 && brake > 0.1 && throttle < 0.1) {
      sim.gear = -1;
      sim.gearLabel = 'R';
    } else if (speedAbs < 0.4 && throttle < 0.05 && brake < 0.05) {
      sim.gear = 0;
      sim.gearLabel = 'N';
    } else {
      if (sim.gear <= 0) sim.gear = 1;
      if (sim.gear < 6 && fwdVel > GEAR_MAX_SPEED_MS[sim.gear] * 0.91) sim.gear++;
      else if (sim.gear > 1 && fwdVel < GEAR_MAX_SPEED_MS[sim.gear - 1] * 0.72) sim.gear--;
      sim.gearLabel = String(sim.gear);
    }
    const targetRpm =
      sim.gear === 0
        ? 0.14 + throttle * 0.62
        : THREE.MathUtils.clamp(0.24 + (speedAbs / GEAR_MAX_SPEED_MS[Math.max(1, sim.gear)]) * 0.74, 0.16, 0.99);
    sim.rpm += (targetRpm - sim.rpm) * (1 - Math.exp(-10 * dt));

    if (physicsActive && groundedWheels > 0) {
      const torque = evaluateTorqueCurve(sim.rpm);
      const gearBoost = sim.gear >= 1 ? 1.38 - sim.gear * 0.07 : 0.75;
      const pStats = getPlayerStatsForLevel(sim.playerLevel);
      let longAccel = 0;
      if (throttle > 0.01 || boostOn) {
        const effThr = Math.max(throttle, boostOn ? 1 : 0);
        longAccel += effThr * (26 * gearBoost * torque + (boostOn ? 24 : 0));
      }
      if (brake > 0.01) {
        longAccel -= fwdVel > 0.8 ? brake * 36 * gripMult : brake * 14;
      }
      const maxSpd = boostOn ? 94.5 : Math.max(66, pStats.topSpeedMs);
      if (fwdVel > maxSpd && longAccel > 0) longAccel = 0;

      const lateralGrip = (handbrake ? 2.4 : 8.8) * gripMult;
      const dLat = -latVel * (1 - Math.exp(-lateralGrip * dt));
      body.applyImpulse(
        {
          x: (chassisFwd.x * longAccel * dt + chassisRight.x * dLat) * mass,
          y: 0,
          z: (chassisFwd.z * longAccel * dt + chassisRight.z * dLat) * mass,
        },
        true
      );

      // Gentle upward launch on jump ramps
      for (let i = 0; i < layout.ramps.length; i++) {
        const r = layout.ramps[i];
        if (Math.hypot(pos.x - r.x, pos.z - r.z) < 9.5 && speedAbs > 18 && pos.y < 2.2) {
          body.applyImpulse({ x: 0, y: mass * 12.5 * dt, z: 0 }, true);
        }
      }

      const dirSign = fwdVel >= -0.25 ? 1 : -1;
      const turnRamp = THREE.MathUtils.clamp(speedAbs / 5.0, 0, 1);
      const targetYawRate = sim.steeringAngle * 2.6 * dirSign * turnRamp;
      const av = body.angvel();
      body.setAngvel(
        {
          x: THREE.MathUtils.clamp(av.x * 0.85, -0.45, 0.45),
          y: THREE.MathUtils.clamp(THREE.MathUtils.lerp(av.y, targetYawRate, 1 - Math.exp(-12 * dt)), -2.5, 2.5),
          z: THREE.MathUtils.clamp(av.z * 0.85, -0.45, 0.45),
        },
        true
      );
    } else if (!physicsActive) {
      body.setLinvel({ x: lv.x * 0.72, y: THREE.MathUtils.clamp(lv.y, -4, 4), z: lv.z * 0.72 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Clamp player cleanly outside SE coastline seawall & skyscraper footprints
    const clampedP = resolveCityCollision(layout, pos.x, pos.z, 2.3);
    if (clampedP.collided && physicsActive) {
      body.setTranslation({ x: clampedP.x, y: pos.y, z: clampedP.z }, true);
    }

    const newLv = body.linvel();
    sim.speedMs = Math.hypot(newLv.x, newLv.z);
    sim.speedKmh = sim.speedMs * 3.6;
    sim.distanceTraveled += sim.speedMs * dt;
    sim.wheelSpin += ((newLv.x * chassisFwd.x + newLv.z * chassisFwd.z) / 0.36) * dt;
    sim.cameraTrauma = Math.max(0, sim.cameraTrauma - dt * 1.4);

    // ── Auto-Lock Target Selection (42° Forward Cone) ──
    const slots = enemiesRef.current;
    let lockedIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
      const e = slots[i];
      if (!e.active) continue;
      const dx = e.x - pos.x;
      const dz = e.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 145 || dist < 1) continue;
      const dot = (dx * chassisFwd.x + dz * chassisFwd.z) / dist;
      if (dot >= AUTO_LOCK_COS) {
        const wall = raycastCityBuildings(layout, pos.x, pos.z, dx / dist, dz / dist, dist);
        if (!wall.hit && dist < bestScore) {
          bestScore = dist;
          lockedIdx = i;
        }
      }
    }
    sim.lockedEnemyIdx = lockedIdx;

    // ── Player Primary Auto-Lock Pulse Laser ──
    const pStats = getPlayerStatsForLevel(sim.playerLevel);
    if (physicsActive && wantsFire && sim.fireCooldown <= 0 && lockedIdx >= 0) {
      const tgt = slots[lockedIdx];
      const dx = tgt.x - pos.x;
      const dz = tgt.z - pos.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      sim.fireCooldown = 1 / pStats.fireRate;
      const boltColor = sim.playerLevel >= 80 ? '#facc15' : sim.playerLevel >= 50 ? '#c084fc' : '#00e5ff';
      const turretPairs = sim.playerLevel >= 50 ? 2 : 1;
      for (let t = 0; t < turretPairs; t++) {
        const side = turretPairs === 1 ? 0 : t === 0 ? 0.52 : -0.52;
        spawnBolt(
          true,
          pos.x + chassisFwd.x * 1.8 + chassisRight.x * side,
          pos.y + 0.95,
          pos.z + chassisFwd.z * 1.8 + chassisRight.z * side,
          dx / dist,
          dz / dist,
          135,
          pStats.laserDamage * (turretPairs === 2 ? 0.65 : 1),
          boltColor
        );
      }
      audioEngine.playLaserPew(true);
    }

    // ── Player Heavy Charged Rail-Laser Beam (piercing + knockback + armor shatter!) ──
    if (liveTouchInput.railTrigger) {
      liveTouchInput.railTrigger = false;
      if (physicsActive && sim.railCooldown <= 0) {
        sim.railCooldown = sim.railMaxCd;
        sim.railBeamTimer = 0.28;
        let aimX = chassisFwd.x;
        let aimZ = chassisFwd.z;
        if (lockedIdx >= 0) {
          const tgt = slots[lockedIdx];
          const d = Math.max(1, Math.hypot(tgt.x - pos.x, tgt.z - pos.z));
          aimX = (tgt.x - pos.x) / d;
          aimZ = (tgt.z - pos.z) / d;
        }
        const wallHit = raycastCityBuildings(layout, pos.x, pos.z, aimX, aimZ, 165);
        sim.railEndX = wallHit.x;
        sim.railEndZ = wallHit.z;
        const beamLen = wallHit.dist;
        const railDmg = pStats.laserDamage * 5.2;

        // Piercing line check against all enemies
        for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
          const e = slots[i];
          if (!e.active) continue;
          const rx = e.x - pos.x;
          const rz = e.z - pos.z;
          const along = rx * aimX + rz * aimZ;
          if (along < 0 || along > beamLen) continue;
          const perp = Math.abs(rx * -aimZ + rz * aimX);
          if (perp <= 4.2 * e.tier.scale) {
            damageEnemy(e, railDmg, sim, true);
            e.vx += aimX * 26;
            e.vz += aimZ * 26;
            sparkQueueRef.current.push({ x: e.x, y: 1.2, z: e.z, intensity: 1.1 });
          }
        }
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.55);
        audioEngine.playHeavyRailbeam();
      }
    }

    // Update Railgun Beam Visual
    if (railBeamMeshRef.current) {
      if (sim.railBeamTimer > 0) {
        orientBeamMesh(
          railBeamMeshRef.current,
          pos.x + chassisFwd.x * 2.0,
          pos.y + 1.05,
          pos.z + chassisFwd.z * 2.0,
          sim.railEndX,
          pos.y + 1.05,
          sim.railEndZ,
          0.42 * (sim.railBeamTimer / 0.28) + 0.14
        );
      } else {
        railBeamMeshRef.current.visible = false;
      }
    }

    // ── Enemy AI, Flanking, Skyscraper-Blocked Lasers & Ram Takedowns ──
    let activeCount = 0;
    let activeBoss: ActiveBossHud | null = null;
    for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
      const e = slots[i];
      const grp = enemyGroupRefs.current[i];
      const teleMesh = enemyTelegraphRefs.current[i];
      const beamMesh = enemyBeamRefs.current[i];

      if (!e.active) {
        if (grp) grp.visible = false;
        if (teleMesh) teleMesh.visible = false;
        if (beamMesh) beamMesh.visible = false;
        if (physicsActive) {
          e.respawnTimer -= dt;
          if (e.respawnTimer <= 0) {
            const pt = findOpenSpawnPoint(layout, pos.x, pos.z, 48, 88, Math.random() * 5);
            const lvl = Math.max(1, Math.min(100, sim.worldLevel + (i % 3) - 1));
            const planItem = buildMixedWavePlan(lvl)[i % 6] || buildMixedWavePlan(lvl)[0];
            const stats = getEnemyStatsForLevel(planItem.level, false, planItem.role === 'elite');
            e.active = true;
            e.level = planItem.level;
            e.role = planItem.role === 'boss' ? 'elite' : planItem.role;
            e.tier = planItem.tier;
            e.displayName = `LV.${planItem.level} · ${planItem.tier.name}`;
            e.x = pt.x; e.z = pt.z; e.vx = 0; e.vz = 0;
            e.hp = stats.maxHp; e.maxHp = stats.maxHp;
            e.shield = stats.maxShield; e.maxShield = stats.maxShield;
            e.dmg = stats.laserDamage; e.topSpeed = stats.topSpeedMs; e.xpValue = stats.xpValue;
            e.shieldActiveRef.current = stats.maxShield > 0;
            e.fireTimer = 1.6; e.telegraphTimer = 0; e.beamActiveTimer = 0;
            syncEnemyRoster();
          }
        }
        continue;
      }

      activeCount++;
      if (e.role === 'boss') {
        activeBoss = {
          name: e.displayName,
          level: e.level,
          tier: e.tier.tier,
          hp: e.hp,
          maxHp: e.maxHp,
          shield: e.shield,
          maxShield: e.maxShield,
          accentHex: e.tier.accentHex,
        };
      }

      const dxP = pos.x - e.x;
      const dzP = pos.z - e.z;
      const distP = Math.max(0.1, Math.hypot(dxP, dzP));
      const toPX = dxP / distP;
      const toPZ = dzP / distP;

      if (physicsActive) {
        // Flanking navigation: close gap until ~26m, then orbit around player flanks
        const desiredSpeed = distP > 28 ? e.topSpeed * 0.72 : e.topSpeed * 0.42;
        const flankMix = distP < 38 ? 0.65 : 0.22;
        const steerX = toPX * (1 - flankMix) + (-toPZ * e.flankSide) * flankMix;
        const steerZ = toPZ * (1 - flankMix) + (toPX * e.flankSide) * flankMix;
        const sLen = Math.max(0.01, Math.hypot(steerX, steerZ));

        e.vx += ((steerX / sLen) * desiredSpeed - e.vx) * Math.min(1, dt * 3.0);
        e.vz += ((steerZ / sLen) * desiredSpeed - e.vz) * Math.min(1, dt * 3.0);
        e.x += e.vx * dt;
        e.z += e.vz * dt;

        // Avoid skyscrapers & slide cleanly around city blocks
        const cRes = resolveCityCollision(layout, e.x, e.z, 2.5 * e.tier.scale);
        if (cRes.collided) {
          e.x = cRes.x;
          e.z = cRes.z;
          e.flankSide *= -1;
          e.vx = cRes.nx * 14 - cRes.nz * 10 * e.flankSide;
          e.vz = cRes.nz * 14 + cRes.nx * 10 * e.flankSide;
        }

        // Player Ram Takedown vs Enemy Collision
        if (distP < 3.6 + e.tier.scale * 1.4) {
          const pushX = (e.x - pos.x) / distP;
          const pushZ = (e.z - pos.z) / distP;
          e.x += pushX * 2.2;
          e.z += pushZ * 2.2;
          e.vx += pushX * 24;
          e.vz += pushZ * 24;
          const ramDmg = boostOn ? pStats.laserDamage * 3.8 : sim.speedKmh > 120 ? pStats.laserDamage * 1.4 : 0;
          if (ramDmg > 0) {
            damageEnemy(e, ramDmg, sim, boostOn);
            sparkQueueRef.current.push({ x: (e.x + pos.x) * 0.5, y: 0.9, z: (e.z + pos.z) * 0.5, intensity: 1.0 });
            audioEngine.playGuardrailHit(0.95);
          }
        }

        // Smooth heading facing movement or player when aiming
        const spd = Math.hypot(e.vx, e.vz);
        const targetYaw = e.telegraphTimer > 0 ? Math.atan2(toPX, toPZ) : spd > 1.5 ? Math.atan2(e.vx, e.vz) : Math.atan2(toPX, toPZ);
        let dYaw = targetYaw - e.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        e.yaw += dYaw * Math.min(1, dt * 6);
        e.wheelSpin += (spd / 0.36) * dt;
        e.spinRef.current = e.wheelSpin;

        // Telegraph & Firing (blocked by skyscrapers!)
        const wallCheck = raycastCityBuildings(layout, e.x, e.z, toPX, toPZ, distP);
        if (e.beamActiveTimer > 0) {
          e.beamActiveTimer -= dt;
        } else if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          e.beamEndX = wallCheck.x;
          e.beamEndZ = wallCheck.z;
          if (e.telegraphTimer <= 0) {
            e.beamActiveTimer = 0.24;
            if (!wallCheck.hit && distP < 120) {
              damagePlayer(e.dmg * (e.role === 'boss' ? 1.8 : 1.15), sim);
            }
            audioEngine.playLaserPew(false);
            e.fireTimer = e.role === 'boss' ? 2.4 : 3.2;
          }
        } else {
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && distP < 115 && !wallCheck.hit) {
            if (e.role === 'boss' || e.role === 'elite') {
              e.telegraphTimer = 0.75;
              e.beamEndX = wallCheck.x;
              e.beamEndZ = wallCheck.z;
              audioEngine.playEnemyChargeWhine();
            } else {
              spawnBolt(false, e.x + toPX * 2.2, 0.95, e.z + toPZ * 2.2, toPX, toPZ, 76, e.dmg, e.tier.accentHex);
              audioEngine.playLaserPew(false);
              e.fireTimer = 1.9 + Math.random() * 0.9;
            }
          }
        }
      }

      if (grp) {
        grp.visible = true;
        grp.position.set(e.x, 0.04, e.z);
        grp.rotation.set(0, e.yaw, 0);
      }
      if (teleMesh) {
        if (e.telegraphTimer > 0) {
          orientBeamMesh(teleMesh, e.x, 1.1, e.z, e.beamEndX, 1.1, e.beamEndZ, 0.09);
        } else {
          teleMesh.visible = false;
        }
      }
      if (beamMesh) {
        if (e.beamActiveTimer > 0) {
          orientBeamMesh(beamMesh, e.x, 1.1, e.z, e.beamEndX, 1.1, e.beamEndZ, e.role === 'boss' ? 0.55 : 0.34);
        } else {
          beamMesh.visible = false;
        }
      }
    }

    // ── Update Pooled Laser Bolts ──
    const bMesh = boltsMeshRef.current;
    if (bMesh) {
      for (let i = 0; i < BOLT_POOL_SIZE; i++) {
        const b = boltsRef.current[i];
        if (!b.active) {
          _vA.set(0, -120, 0);
          _scale.setScalar(0.001);
          _qA.identity();
          _mat4.compose(_vA, _qA, _scale);
          bMesh.setMatrixAt(i, _mat4);
          continue;
        }
        b.life -= dt;
        const nx = b.x + b.vx * dt;
        const nz = b.z + b.vz * dt;
        const colCheck = resolveCityCollision(layout, nx, nz, 0.4);
        if (colCheck.collided || b.life <= 0) {
          b.active = false;
        } else {
          b.x = nx; b.z = nz;
          if (b.fromPlayer) {
            for (let j = 0; j < MAX_ACTIVE_ENEMIES; j++) {
              const e = slots[j];
              if (!e.active) continue;
              if (Math.hypot(e.x - b.x, e.z - b.z) < 2.6 * e.tier.scale) {
                damageEnemy(e, b.dmg, sim, false);
                sparkQueueRef.current.push({ x: b.x, y: b.y, z: b.z, intensity: 0.42 });
                b.active = false;
                break;
              }
            }
          } else if (Math.hypot(pos.x - b.x, pos.z - b.z) < 2.35) {
            damagePlayer(b.dmg, sim);
            b.active = false;
          }
        }
        if (b.active) {
          _vA.set(b.x, b.y, b.z);
          _vB.set(b.vx, 0, b.vz).normalize();
          _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
          _scale.set(0.22, 3.4, 0.22);
          _mat4.compose(_vA, _qA, _scale);
          bMesh.setMatrixAt(i, _mat4);
        }
      }
      bMesh.instanceMatrix.needsUpdate = true;
    }

    // ── Update Magnetized Quantum Upgrade Cores ──
    const cMesh = coresMeshRef.current;
    if (cMesh) {
      const spin = performance.now() * 0.004;
      for (let i = 0; i < CORE_POOL_SIZE; i++) {
        const c = coresRef.current[i];
        if (!c.active) {
          _vA.set(0, -120, 0);
          _scale.setScalar(0.001);
          _qA.identity();
          _mat4.compose(_vA, _qA, _scale);
          cMesh.setMatrixAt(i, _mat4);
          continue;
        }
        c.life -= dt;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 28 && physicsActive) {
          // Smooth magnetic pull into player car!
          const pull = Math.min(1, dt * (8 + (28 - dist) * 0.6));
          c.x += dx * pull;
          c.z += dz * pull;
        }
        if (dist < 3.4 && physicsActive) {
          c.active = false;
          grantPlayerXp(c.xp, sim);
          sim.hp = Math.min(sim.maxHp, sim.hp + c.heal);
          audioEngine.playCorePickup();
        } else if (c.life <= 0) {
          c.active = false;
        }
        if (c.active) {
          _vA.set(c.x, 1.15 + Math.sin(spin + i) * 0.35, c.z);
          _qA.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, spin + i);
          _scale.setScalar(0.85);
          _mat4.compose(_vA, _qA, _scale);
          cMesh.setMatrixAt(i, _mat4);
        }
      }
      cMesh.instanceMatrix.needsUpdate = true;
    }

    // ── Update Pooled Explosions ──
    const eMesh = explosionsMeshRef.current;
    if (eMesh) {
      for (let i = 0; i < EXP_POOL_SIZE; i++) {
        const ex = explosionsRef.current[i];
        if (!ex.active) {
          _vA.set(0, -120, 0);
          _scale.setScalar(0.001);
          _qA.identity();
          _mat4.compose(_vA, _qA, _scale);
          eMesh.setMatrixAt(i, _mat4);
          continue;
        }
        ex.age += dt;
        if (ex.age >= ex.maxAge) {
          ex.active = false;
          continue;
        }
        const f = ex.age / ex.maxAge;
        _vA.set(ex.x, ex.y + f * 2.2, ex.z);
        _qA.identity();
        _scale.setScalar(ex.radius * (0.35 + f * 1.1) * (1 - f * 0.35));
        _mat4.compose(_vA, _qA, _scale);
        eMesh.setMatrixAt(i, _mat4);
      }
      eMesh.instanceMatrix.needsUpdate = true;
    }

    // Update car visual refs & velocity uniforms
    carPosRef.current.x = pos.x;
    carPosRef.current.y = pos.y;
    carPosRef.current.z = pos.z;
    playerWheelSpinRef.current = sim.wheelSpin;
    playerSteerRef.current = sim.steeringAngle;
    playerBrakingRef.current = brake > 0.08;
    playerNitroRef.current = sim.nitroActive;

    const velU = getSharedVelocityUniforms();
    velU.uSpeed.value = sim.speedMs;
    velU.uDist.value = sim.distanceTraveled;
    velU.uRainWetness.value = store.weather === 'rain' ? 0.96 : 0.24;

    if (sunLightRef.current) {
      sunLightRef.current.position.set(pos.x + 36, pos.y + 52, pos.z - 28);
      sunLightRef.current.target.position.set(pos.x, pos.y, pos.z);
      sunLightRef.current.target.updateMatrixWorld();
    }

    // ── Camera Framing (Dedicated _fwd/_up/_right — never overlaps garage or looks sideways!) ──
    const justEntered = lastPhaseRef.current === 'title' && store.phase === 'playing';
    lastPhaseRef.current = store.phase;
    const perspCam = camera as THREE.PerspectiveCamera;

    if (!store.photoMode) {
      const shake = sim.cameraTrauma * sim.cameraTrauma * 0.45;
      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;

      if (store.phase === 'title') {
        titleOrbitAngle.current += dt * 0.24;
        const a = pYaw + 0.55 + Math.sin(titleOrbitAngle.current * 0.4) * 0.65;
        const r = 10.6;
        camera.position.set(pos.x + Math.sin(a) * r, pos.y + 2.85, pos.z + Math.cos(a) * r);
        camera.lookAt(pos.x, pos.y + 0.85, pos.z);
        perspCam.fov += (54 - perspCam.fov) * (1 - Math.exp(-4 * dt));
      } else if (store.garageOpen) {
        _vA.set(
          pos.x + chassisFwd.x * 5.8 + chassisRight.x * 3.8,
          pos.y + 2.15,
          pos.z + chassisFwd.z * 5.8 + chassisRight.z * 3.8
        );
        camera.position.lerp(_vA, 1 - Math.exp(-6 * dt));
        camera.lookAt(pos.x + chassisRight.x * 1.4, pos.y + 0.72, pos.z + chassisRight.z * 1.4);
      } else {
        const mode = store.cameraMode;
        const backDist = mode === 'far' ? 12.2 : mode === 'hood' ? -0.4 : 8.6;
        const height = mode === 'far' ? 4.4 : mode === 'hood' ? 1.5 : 3.25;
        _vA.set(
          pos.x - chassisFwd.x * backDist + sx,
          pos.y + height + sy,
          pos.z - chassisFwd.z * backDist
        );
        if (justEntered) camera.position.copy(_vA);
        else camera.position.lerp(_vA, 1 - Math.exp(-9.5 * dt));

        _vC.set(pos.x + chassisFwd.x * 16, pos.y + 1.05, pos.z + chassisFwd.z * 16);
        camera.lookAt(_vC);

        const targetFov = 58 + (sim.speedKmh / 340) * 14 + (boostOn ? 8 : 0);
        perspCam.fov += (targetFov - perspCam.fov) * (1 - Math.exp(-6 * dt));
      }
      perspCam.updateProjectionMatrix();
    }

    // Audio synth update
    audioEngine.update({
      rpm: sim.rpm,
      speedKmh: sim.speedKmh,
      throttle: physicsActive ? Math.max(throttle, boostOn ? 1 : 0) : 0,
      nitroActive: boostOn,
      driftIntensity: handbrake && sim.speedMs > 6 ? 0.85 : 0,
      muted: store.audioMuted,
      active: store.phase === 'playing',
    });

    // ── Throttled Telemetry & Screen-Space HUD Projection (<= 20 Hz, zero React re-renders!) ──
    telemetryAccum.current += dt;
    if (telemetryAccum.current >= 0.05) {
      telemetryAccum.current = 0;
      const distInfo = getDistrictAt(pos.x, pos.z);
      const t = store.telemetry;
      t.speedKmh = sim.speedKmh;
      t.rpm = sim.rpm;
      t.gear = sim.gearLabel;
      t.nitro = sim.nitro;
      t.hp = sim.hp;
      t.maxHp = sim.maxHp;
      t.shield = sim.shield;
      t.maxShield = sim.maxShield;
      t.playerLevel = sim.playerLevel;
      t.playerXp = sim.playerXp;
      t.playerXpNext = sim.playerXpNext;
      t.worldLevel = sim.worldLevel;
      t.kills = sim.kills;
      t.killStreak = sim.killStreak;
      t.railCooldown = sim.railCooldown / sim.railMaxCd;
      t.shieldBoostCooldown = sim.shieldBoostCooldown / sim.shieldBoostMaxCd;
      t.shieldBoostActive = boostOn;
      t.repairing = sim.repairing;
      t.districtName = distInfo.name;
      t.districtId = distInfo.id;
      t.playerX = pos.x;
      t.playerZ = pos.z;
      t.playerYaw = pYaw;
      t.activeBoss = activeBoss;
      t.defeated = sim.defeated;

      // Project enemies & locked reticle to screen coords (0..1)
      const projected: ProjectedEnemyHud[] = [];
      let lockedHud: ProjectedEnemyHud | null = null;
      const blips: RadarBlip[] = [];

      for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
        const e = slots[i];
        if (!e.active) continue;
        blips.push({ x: e.x, z: e.z, kind: e.role === 'boss' ? 'boss' : e.role === 'elite' ? 'elite' : 'minion' });
        const dist = Math.hypot(e.x - pos.x, e.z - pos.z);
        if (dist > 140) continue;
        _proj.set(e.x, 2.55 * e.tier.scale, e.z).project(camera);
        if (_proj.z >= -1 && _proj.z <= 1) {
          const sx = (_proj.x + 1) * 0.5;
          const sy = (1 - _proj.y) * 0.5;
          if (sx >= -0.05 && sx <= 1.05 && sy >= -0.05 && sy <= 1.05) {
            const hud: ProjectedEnemyHud = {
              id: e.id,
              screenX: sx,
              screenY: sy,
              hpFrac: Math.max(0, Math.min(1, e.hp / e.maxHp)),
              shieldFrac: e.maxShield > 0 ? Math.max(0, Math.min(1, e.shield / e.maxShield)) : 0,
              label: e.displayName,
              isBoss: e.role === 'boss',
              isLocked: i === lockedIdx,
              distM: Math.round(dist),
            };
            projected.push(hud);
            if (i === lockedIdx) lockedHud = hud;
          }
        }
      }

      for (let i = 0; i < CORE_POOL_SIZE; i++) {
        const c = coresRef.current[i];
        if (c.active) blips.push({ x: c.x, z: c.z, kind: 'core' });
      }
      for (let i = 0; i < layout.repairPads.length; i++) {
        const p = layout.repairPads[i];
        blips.push({ x: p.x, z: p.z, kind: 'pad' });
      }

      t.projectedEnemies = projected;
      t.lockedEnemy = lockedHud;
      t.radarBlips = blips;
    }

    // Perf telemetry sampler (post-render setTimeout prevents WebGPURenderer autoReset returning 0!)
    perfAccum.current += rawDt;
    perfFrames.current += 1;
    if (perfAccum.current >= 0.5) {
      const fps = Math.round(perfFrames.current / perfAccum.current);
      perfAccum.current = 0;
      perfFrames.current = 0;
      window.setTimeout(() => {
        const info = (gl as unknown as { info?: { render?: { calls?: number; drawCalls?: number; triangles?: number } } }).info?.render;
        const ps = useGameStore.getState().perfStats;
        ps.fps = fps;
        ps.drawCalls = info?.drawCalls ?? info?.calls ?? 0;
        ps.triangles = info?.triangles ?? 0;
      }, 0);
    }

    // Ensure atmospheric fog responds to weather mode
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(atmo.fogColor);
      scene.fog.density = atmo.fogDensity;
    }
    void activeCount;
  });

  const atmo = ATMOSPHERES[weather];

  return (
    <>
      <directionalLight
        ref={sunLightRef}
        color={atmo.sunColor}
        intensity={atmo.sunIntensity}
        position={[36, 52, -28]}
      />

      {/* Player Lamborghini on real Rapier WASM chassis (mass={1450} on CuboidCollider!) */}
      <RigidBody
        ref={playerBodyRef}
        position={[0, 0.95, 32]}
        rotation={[0, Math.PI, 0]}
        colliders={false}
        linearDamping={0.28}
        angularDamping={1.8}
        onCollisionEnter={handlePlayerCollision}
      >
        <CuboidCollider args={[0.96, 0.48, 2.24]} position={[0, 0.52, 0]} mass={1450} restitution={0.18} friction={0.4} />
        <VehicleRig
          paint={paint}
          aeroKit={aeroKit}
          rimFinish={rimFinish}
          underglowEnabled={underglowEnabled}
          underglowColor={underglowColor}
          modelAlign={modelAlign}
          carTemplate={carTemplate}
          isPlayer
          playerLevel={playerLevel}
          brakingRef={playerBrakingRef}
          nitroActiveRef={playerNitroRef}
          wheelSpinRef={playerWheelSpinRef}
          steeringAngleRef={playerSteerRef}
          shieldActiveRef={playerShieldRef}
        />
      </RigidBody>

      {/* Player Heavy Cobalt-White Charged Rail-Laser Beam */}
      <mesh ref={railBeamMeshRef} visible={false} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshBasicNodeMaterial color="#dbeafe" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Pooled MAX 8 Active Enemy Cars — EVERY single one clones & mutates car.glb! */}
      {enemyRoster.map((slot, idx) => (
        <group key={idx}>
          <group
            ref={(el) => { enemyGroupRefs.current[idx] = el; }}
            visible={slot.active}
          >
            <VehicleRig
              paint={paint}
              aeroKit="stock"
              rimFinish="stealth-black"
              carTemplate={carTemplate}
              isEnemy
              isBoss={slot.role === 'boss'}
              mutationTier={slot.tier}
              wheelSpinRef={enemiesRef.current[idx].spinRef}
              shieldActiveRef={enemiesRef.current[idx].shieldActiveRef}
            />
          </group>
          {/* 0.75s Red Targeting Sightline Telegraph */}
          <mesh ref={(el) => { enemyTelegraphRefs.current[idx] = el; }} visible={false} frustumCulled={false}>
            <cylinderGeometry args={[1, 1, 1, 6]} />
            <meshBasicNodeMaterial color="#ff2a44" transparent opacity={0.72} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          {/* Enemy Laser Beam */}
          <mesh ref={(el) => { enemyBeamRefs.current[idx] = el; }} visible={false} frustumCulled={false}>
            <cylinderGeometry args={[1, 1, 1, 8]} />
            <meshBasicNodeMaterial color="#ff2a6d" transparent opacity={0.92} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Pooled Laser Bolts */}
      <instancedMesh ref={boltsMeshRef} args={[undefined, undefined, BOLT_POOL_SIZE]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicNodeMaterial color="#00e5ff" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Pooled Magnetized Quantum Upgrade Cores */}
      <instancedMesh ref={coresMeshRef} args={[undefined, undefined, CORE_POOL_SIZE]} frustumCulled={false}>
        <octahedronGeometry args={[0.75, 0]} />
        <meshStandardNodeMaterial color="#22d3ee" emissive="#00e5ff" emissiveIntensity={3.5} metalness={0.5} roughness={0.2} />
      </instancedMesh>

      {/* Pooled Explosion Shockwaves */}
      <instancedMesh ref={explosionsMeshRef} args={[undefined, undefined, EXP_POOL_SIZE]} frustumCulled={false}>
        <sphereGeometry args={[1, 14, 12]} />
        <meshBasicNodeMaterial color="#ff6b00" transparent opacity={0.72} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      <CollisionSparksPool queueRef={sparkQueueRef} />
      <RainOverlay active={weather === 'rain'} anchorRef={carPosRef} />

      {photoMode && (
        <OrbitControls
          target={[carPosRef.current.x, carPosRef.current.y + 0.85, carPosRef.current.z]}
          enablePan={false}
          minDistance={3.8}
          maxDistance={18}
          maxPolarAngle={Math.PI / 2 - 0.05}
        />
      )}
    </>
  );
}

// Software-WebGL frame pacer compatible with WebGPURenderer (WebGL2 fallback backend)
function SoftwareGlPacer() {
  const { gl, invalidate } = useThree();
  const pendingRef = useRef(false);
  const timerRef = useRef(0);
  const aliveRef = useRef(true);

  const scheduleAfterFrame = useCallback(() => {
    if (!aliveRef.current || pendingRef.current) return;
    pendingRef.current = true;
    const rawCtx =
      typeof gl.getContext === 'function'
        ? (gl.getContext() as WebGL2RenderingContext | null)
        : ((gl as unknown as { backend?: { gl?: WebGL2RenderingContext } }).backend?.gl ?? null);

    const queueNext = () => {
      timerRef.current = window.setTimeout(() => {
        pendingRef.current = false;
        if (!aliveRef.current) return;
        invalidate();
      }, 220);
    };

    if (rawCtx && typeof rawCtx.fenceSync === 'function') {
      try {
        const sync = rawCtx.fenceSync(rawCtx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        rawCtx.flush();
        const start = performance.now();
        const poll = () => {
          if (!aliveRef.current) {
            if (sync) rawCtx.deleteSync(sync);
            return;
          }
          const status = sync ? rawCtx.getSyncParameter(sync, rawCtx.SYNC_STATUS) : rawCtx.SIGNALED;
          if (status === rawCtx.UNSIGNALED && performance.now() - start < 1500) {
            timerRef.current = window.setTimeout(poll, 16);
          } else {
            if (sync) rawCtx.deleteSync(sync);
            queueNext();
          }
        };
        timerRef.current = window.setTimeout(poll, 16);
        return;
      } catch {
        // fallback to cooldown timer
      }
    }
    queueNext();
  }, [gl, invalidate]);

  useEffect(() => {
    aliveRef.current = true;
    timerRef.current = window.setTimeout(() => {
      if (aliveRef.current) invalidate();
    }, 60);
    return () => {
      aliveRef.current = false;
      clearTimeout(timerRef.current);
    };
  }, [invalidate]);

  useFrame(() => {
    scheduleAfterFrame();
  });

  return null;
}

export function WorldScene() {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const layout = useMemo(() => getSharedCityLayout(), []);
  const weather = useGameStore((s) => s.weather);
  const atmo = ATMOSPHERES[weather];

  const [frameloop, setFrameloop] = useState<'never' | 'always' | 'demand'>('never');
  const [carTemplate, setCarTemplate] = useState<MergedCarTemplate | null>(null);

  useEffect(() => {
    let active = true;
    loadMergedCarTemplateOnce().then((carTpl) => {
      if (!active) return;
      setCarTemplate(carTpl);
      useGameStore.getState().setFallbackAssets(
        carTpl.isFallback,
        carTpl.isFallback ? 'Fallback active: procedural chassis' : ''
      );
    });
    return () => {
      active = false;
    };
  }, []);

  void CITY_SIZE;

  return (
    <div className="fixed inset-0 w-full h-full z-0" data-testid="world-canvas-container">
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        frameloop={frameloop}
        camera={{ fov: 58, near: 0.25, far: 1850, position: [8, 3.2, 42] }}
        gl={(props) => {
          const renderer = new THREE.WebGPURenderer({
            canvas: props.canvas as HTMLCanvasElement,
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            alpha: false,
            stencil: false,
          });
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.18;
          renderer.shadowMap.type = THREE.PCFShadowMap;
          renderer.init().then(() => {
            const backendObj = renderer.backend as { isWebGPUBackend?: boolean } | undefined;
            const label = backendObj?.isWebGPUBackend === true ? 'WEBGPU' : 'WEBGL2 FALLBACK';
            useGameStore.getState().setGpuBackend(label);
            setFrameloop(isSoftwareGl ? 'demand' : 'always');
          }).catch(() => {
            useGameStore.getState().setGpuBackend('WEBGL2 FALLBACK');
            setFrameloop(isSoftwareGl ? 'demand' : 'always');
          });
          return renderer;
        }}
      >
        <color attach="background" args={[atmo.fogColor]} />
        <fogExp2 attach="fog" args={[atmo.fogColor, atmo.fogDensity]} />

        <ambientLight intensity={0.22} />
        <hemisphereLight args={[atmo.hemiSky, atmo.hemiGround, atmo.hemiIntensity]} />

        <StudioEnvironment envIntensity={atmo.envIntensity} ready={frameloop !== 'never'} />

        <Suspense fallback={null}>
          <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
            <CityWorld />
            {carTemplate && (
              <CombatSimulationRig layout={layout} carTemplate={carTemplate} />
            )}
          </Physics>
        </Suspense>

        {isSoftwareGl && frameloop === 'demand' && <SoftwareGlPacer />}
      </Canvas>
    </div>
  );
}
