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
  COAST_WATERLINE_X,
  COAST_WATERLINE_Z,
  getDistrictAt,
  getSharedCityLayout,
  raycastCityBuildings,
  resolveCityCollision,
  type CityLayout,
} from '../engine/cityLayout';
import { evaluateTorqueCurve } from '../engine/physics';
import {
  getProceduralAsphaltColorMap,
  getProceduralAsphaltNormalMap,
  getSharedVelocityUniforms,
} from '../engine/paintSystem';
import { MUTATION_TIERS } from '../engine/combatSystem';
import { audioEngine } from '../engine/audioEngine';
import {
  useGameStore,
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
import { DestructionFX, type DestructionApi } from './DestructionFX';
import {
  ENEMY_LASER_TELEGRAPH_S,
  HITSTOP_SECONDS,
  MAX_ACTIVE_PATROLS,
  MISSILE_RELOAD_SECONDS,
  MISSILE_SALVO_COUNT,
  MISSILE_SOFTLOCK_DEG,
  SHOCK_CHAIN_MAX_TARGETS,
  SHOCK_CHAIN_RADIUS,
  SHOCK_FIRE_INTERVAL,
  SHOCK_STUN_SECONDS,
  SLOWMO_SECONDS,
  VULCAN_FIRE_INTERVAL,
  VULCAN_SPREAD_DEG,
  detectCarHitZone,
  findShockChainTargets,
  stepHitstopAndSlowmo,
  stepThermalHeat,
  type CarDetachZone,
} from '../engine/destructionSystem';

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

const ROAD_COLOR_URL =
  'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/road_color.jpg';
const ROAD_NORMAL_URL =
  'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/road_normal.jpg';

export interface CombatTouchInput {
  throttle: number; // 0..1 forward
  brake: number; // 0..1 brake/reverse
  steer: number; // -1..1 smooth analog
  handbrake: boolean;
  nitro: boolean;
  fire: boolean;
  railTrigger: boolean;
  shieldTrigger: boolean;
}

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

// Shared 360-degree Finger-Swipe Camera state mutated directly by canvas & drag-sensitive FIRE button
export const liveCameraInput = {
  yawOffset: 0, // continuous 360 deg radians
  pitchDeg: 14, // clamped strictly between +6 deg and +44 deg
  lastSwipeMs: 0,
  isSwiping: false,
};

export function applyCameraSwipeDelta(dxPx: number, dyPx: number): void {
  liveCameraInput.yawOffset -= dxPx * 0.0068;
  liveCameraInput.pitchDeg = Math.max(6, Math.min(44, liveCameraInput.pitchDeg + dyPx * 0.16));
  liveCameraInput.lastSwipeMs = performance.now();
}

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
    fogColor: '#191b3e',
    fogDensity: 0.00145,
    hemiSky: '#7ca2ea',
    hemiGround: '#111829',
    hemiIntensity: 0.58,
    sunColor: '#b0d0ff',
    sunIntensity: 2.35,
    envIntensity: 1.25,
  },
  sunset: {
    fogColor: '#5c3b4c',
    fogDensity: 0.00135,
    hemiSky: '#f5b384',
    hemiGround: '#242029',
    hemiIntensity: 0.58,
    sunColor: '#ffbe82',
    sunIntensity: 2.6,
    envIntensity: 1.28,
  },
  overcast: {
    fogColor: '#48566e',
    fogDensity: 0.00155,
    hemiSky: '#c7d2df',
    hemiGround: '#2b3038',
    hemiIntensity: 0.62,
    sunColor: '#dfe7f0',
    sunIntensity: 2.1,
    envIntensity: 1.1,
  },
  rain: {
    fogColor: '#1c2a3f',
    fogDensity: 0.00205,
    hemiSky: '#7d92a8',
    hemiGround: '#131922',
    hemiIntensity: 0.54,
    sunColor: '#b8cae0',
    sunIntensity: 2.0,
    envIntensity: 1.28,
  },
};

const GEAR_MAX_SPEED_MS = [0, 22, 35, 49, 63, 77, 94.5];
const PATROL_COUNT = MAX_ACTIVE_PATROLS; // 5 active evil cloned Lamborghinis
const CROSSHAIR_NDC_X = 0.0; // 50% X
const CROSSHAIR_NDC_Y = 0.16; // 42% Y (upper-center motorsport reticle)
const AIM_ASSIST_COS = Math.cos((5 * Math.PI) / 180); // subtle 5-degree magnetic cone
const MISSILE_SOFTLOCK_COS = Math.cos((MISSILE_SOFTLOCK_DEG * Math.PI) / 180);
const MISSILE_POOL = 12;
const ENEMY_LASER_MAX_COUNT = 5;

// Reusable scratch vectors (never alias _fwd/_up/_right!)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _localTarget = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _ndc = new THREE.Vector2(CROSSHAIR_NDC_X, CROSSHAIR_NDC_Y);
const _raycaster = new THREE.Raycaster();

function loadRoadTexturesOnce(isSoftwareGl: boolean): Promise<{
  color: THREE.Texture;
  normal: THREE.Texture;
  fallback: boolean;
}> {
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');

    let colorTex: THREE.Texture | null = null;
    let normalTex: THREE.Texture | null = null;
    let settled = false;
    let done = 0;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (!ok || !colorTex || !normalTex) {
        resolve({
          color: getProceduralAsphaltColorMap(),
          normal: getProceduralAsphaltNormalMap(),
          fallback: true,
        });
        return;
      }
      const maxAniso = isSoftwareGl ? 1 : 16;
      colorTex.colorSpace = THREE.SRGBColorSpace;
      colorTex.wrapS = THREE.RepeatWrapping;
      colorTex.wrapT = THREE.RepeatWrapping;
      colorTex.anisotropy = maxAniso;

      normalTex.colorSpace = THREE.NoColorSpace;
      normalTex.wrapS = THREE.RepeatWrapping;
      normalTex.wrapT = THREE.RepeatWrapping;
      normalTex.anisotropy = maxAniso;

      resolve({ color: colorTex, normal: normalTex, fallback: false });
    };

    loader.load(ROAD_COLOR_URL, (t) => { colorTex = t; if (++done === 2) finish(true); }, undefined, () => finish(false));
    loader.load(ROAD_NORMAL_URL, (t) => { normalTex = t; if (++done === 2) finish(true); }, undefined, () => finish(false));
  });
}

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
      // safe fallback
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

// Street-lane patrol waypoints circling real avenues around Central Nexus Plaza
const PATROL_ROUTES: Array<Array<[number, number]>> = [
  [[0, -120], [120, -120], [120, 0], [0, 0]],
  [[-120, 0], [-120, -120], [0, -120], [0, 0]],
  [[120, 0], [120, 120], [0, 120], [0, 0]],
  [[-120, 120], [0, 120], [0, 0], [-120, 0]],
  [[0, -120], [-120, -120], [-120, 0], [120, 0]],
];

interface PatrolCar {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  roll: number;
  pitch: number;
  angRoll: number;
  angPitch: number;
  angYaw: number;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  level: number;
  routeIdx: number;
  wpIdx: number;
  respawnTimer: number;
  dyingTimer: number; // > 0 during barrel-roll burning wreck choreography
  wheelSpin: number;
  spinRef: { current: number };
  burstTiresRef: { current: { FL: boolean; FR: boolean; RL: boolean; RR: boolean } };
  stunTimerRef: { current: number };
  meltTargetRef: { current: { x: number; y: number; z: number; intensity: number; scorch: number } };
  detachedZones: Set<CarDetachZone>;
  fireTimer: number;
  telegraphTimer: number;
  telegraphActive: boolean;
  telegraphLockedX: number;
  telegraphLockedZ: number;
  paintHex: string;
}

interface VulcanTracer {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  isEnemy: boolean;
}

interface MissileProj {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetIdx: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  age: number;
  life: number;
}

interface ActivePopup {
  id: number;
  wx: number;
  wy: number;
  wz: number;
  value: number;
  color: string;
  age: number;
  dur: number;
  isCrit: boolean;
}

interface SparkTrigger {
  x: number;
  y: number;
  z: number;
  intensity: number;
}

function CollisionSparksPool({ queueRef }: { queueRef: { current: SparkTrigger[] } }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 90;
  const cursor = useRef(0);
  const pool = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.3,
      })),
    []
  );

  useFrame((_, rawDt) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);

    while (queueRef.current.length > 0) {
      const burst = queueRef.current.pop()!;
      const n = Math.min(18, Math.ceil(burst.intensity * 14));
      for (let i = 0; i < n; i++) {
        const p = pool[cursor.current];
        cursor.current = (cursor.current + 1) % count;
        p.x = burst.x; p.y = burst.y; p.z = burst.z;
        p.vx = (Math.random() - 0.5) * 18 * (0.5 + burst.intensity);
        p.vy = 2.2 + Math.random() * 9 * (0.5 + burst.intensity);
        p.vz = (Math.random() - 0.5) * 18 * (0.5 + burst.intensity);
        p.life = 0.22 + Math.random() * 0.28;
        p.maxLife = p.life;
      }
    }

    for (let i = 0; i < count; i++) {
      const p = pool[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 22 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const frac = Math.max(0.01, p.life / p.maxLife);
        _vA.set(p.x, p.y, p.z);
        _scale.set(0.07, 0.07, 0.42 * frac);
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

// Main Sprint 1 Simulation Rig (Hero Chase Cam, 360 Swipe, Manual Vulcan Turret, Street Patrols)
function SprintOneRig({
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
  const patrolGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const tracersMeshRef = useRef<THREE.InstancedMesh>(null);
  const missilesMeshRef = useRef<THREE.InstancedMesh>(null);
  const enemyLaserRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fxApiRef = useRef<DestructionApi | null>(null);

  const weather = useGameStore((s) => s.weather);
  const paint = useGameStore((s) => s.paint);
  const aeroKit = useGameStore((s) => s.aeroKit);
  const rimFinish = useGameStore((s) => s.rimFinish);
  const underglowEnabled = useGameStore((s) => s.underglowEnabled);
  const underglowColor = useGameStore((s) => s.underglowColor);
  const modelAlign = useGameStore((s) => s.modelAlign);
  const photoMode = useGameStore((s) => s.photoMode);
  const resetSignal = useGameStore((s) => s.resetSignal);
  const camResetSignal = useGameStore((s) => s.camResetSignal);

  // 5 Active Evil Cloned Lamborghinis patrolling intersections & engaging at 25–95 m
  const patrolsRef = useRef<PatrolCar[]>(
    Array.from({ length: PATROL_COUNT }, (_, i) => {
      const route = PATROL_ROUTES[i % PATROL_ROUTES.length];
      const start = route[0];
      const tierColors = ['#450a0a', '#31102a', '#2c1810', '#1e1b38', '#3f0f1e'];
      return {
        id: i,
        x: start[0] + (i - 2) * 14,
        y: 0.04,
        z: start[1] + (i < 2 ? -24 : 24),
        yaw: 0,
        vx: 0, vy: 0, vz: 0,
        roll: 0, pitch: 0, angRoll: 0, angPitch: 0, angYaw: 0,
        speed: 14 + (i % 3) * 2.5,
        hp: 150,
        maxHp: 150,
        shield: 60,
        maxShield: 60,
        level: 1 + i * 2,
        routeIdx: i % PATROL_ROUTES.length,
        wpIdx: 1,
        respawnTimer: 0,
        dyingTimer: 0,
        wheelSpin: 0,
        spinRef: { current: 0 },
        burstTiresRef: { current: { FL: false, FR: false, RL: false, RR: false } },
        stunTimerRef: { current: 0 },
        meltTargetRef: { current: { x: 0, y: -100, z: 0, intensity: 0, scorch: 0 } },
        detachedZones: new Set<CarDetachZone>(),
        fireTimer: 1.5 + i * 0.65,
        telegraphTimer: 0,
        telegraphActive: false,
        telegraphLockedX: 0,
        telegraphLockedZ: 0,
        paintHex: tierColors[i % tierColors.length],
      };
    })
  );

  // Spawn initial cars right in view along avenues flanking Central Nexus Plaza
  useEffect(() => {
    const spots: Array<[number, number, number]> = [
      [14, -22, 0.25],
      [-18, -32, -0.3],
      [34, -48, Math.PI * 0.5],
      [-32, -18, -Math.PI * 0.5],
      [2, -62, Math.PI],
    ];
    patrolsRef.current.forEach((p, i) => {
      p.x = spots[i][0];
      p.z = spots[i][1];
      p.yaw = spots[i][2];
    });
  }, []);

  const TRACER_POOL = 56;
  const tracersRef = useRef<VulcanTracer[]>(
    Array.from({ length: TRACER_POOL }, () => ({
      active: false, x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0, life: 0, isEnemy: false,
    }))
  );
  const tracerCursor = useRef(0);

  const missilesRef = useRef<MissileProj[]>(
    Array.from({ length: MISSILE_POOL }, () => ({
      active: false, x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0,
      targetIdx: -1, targetX: 0, targetY: 1, targetZ: 0, age: 0, life: 0,
    }))
  );
  const missileCursor = useRef(0);

  const popupsRef = useRef<ActivePopup[]>([]);
  const popupIdRef = useRef(1);
  const calloutIdRef = useRef(1);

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
    distanceTraveled: 0,
    cameraTrauma: 0,
    traumaX: 0,
    traumaY: 0,
    wheelCompression: [0, 0, 0, 0],
    lastImpactTime: 0,
    kills: 0,
    vulcanCd: 0,
    missileCd: 0,
    shockCd: 0,
    thermalHeat: 0,
    thermalOverheated: false,
    thermalDmgAccum: 0,
    muzzleToggle: 0,
    turretYaw: 0,
    turretPitch: 0,
    muzzleFlash: 0,
    barrelSpin: 0,
    missilePodLift: 0,
    hitstopTimer: 0,
    slowmoTimer: 0,
    hp: 100,
    maxHp: 100,
    shield: 50,
    maxShield: 50,
  });

  const playerWheelSpinRef = useRef(0);
  const playerSteerRef = useRef(0);
  const playerBrakingRef = useRef(false);
  const playerNitroRef = useRef(false);
  const playerTurretYawRef = useRef(0);
  const playerTurretPitchRef = useRef(0);
  const playerMuzzleFlashRef = useRef(0);
  const playerBarrelSpinRef = useRef(0);
  const playerMissilePodRef = useRef(0);
  const playerActiveWeaponRef = useRef<'vulcan' | 'missile' | 'laser' | 'shock'>('vulcan');
  const carPosRef = useRef({ x: 0, y: 0.9, z: 18 });
  const sparkQueueRef = useRef<SparkTrigger[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const telemetryAccum = useRef(0);
  const perfAccum = useRef(0);
  const perfFrames = useRef(0);
  const titleOrbitAngle = useRef(0.55);
  const lastPhaseRef = useRef<string>('title');

  // One-tap CAM RESET snaps camera immediately behind car
  useEffect(() => {
    if (camResetSignal === 0) return;
    liveCameraInput.yawOffset = 0;
    liveCameraInput.pitchDeg = 14;
    liveCameraInput.lastSwipeMs = 0;
  }, [camResetSignal]);

  // Reset player position on Restart
  useEffect(() => {
    if (resetSignal === 0) return;
    const body = playerBodyRef.current;
    if (body) {
      body.setTranslation({ x: 0, y: 0.95, z: 18 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    }
    liveCameraInput.yawOffset = 0;
    liveCameraInput.pitchDeg = 14;
    simRef.current.kills = 0;
  }, [resetSignal]);

  // Desktop keyboard & mouse-drag camera look + left-click fire support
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
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      audioEngine.unlock();
      keysRef.current.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    const clearAll = () => {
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
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', clearAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
      document.removeEventListener('visibilitychange', clearAll);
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

  const handlePlayerCollision = useCallback(() => {
    const body = playerBodyRef.current;
    if (!body) return;
    const now = performance.now();
    const sim = simRef.current;
    if (sim.speedKmh < 30 || now - sim.lastImpactTime < 180) return;
    sim.lastImpactTime = now;
    const lv = body.linvel();
    const strength = THREE.MathUtils.clamp(Math.hypot(lv.x, lv.z) / 42, 0.2, 1.0);
    body.setLinvel({ x: lv.x * 0.8, y: Math.min(2.0, lv.y * 0.5), z: lv.z * 0.8 }, true);
    sim.cameraTrauma = Math.min(1, sim.cameraTrauma + strength * 0.4);
    const p = body.translation();
    sparkQueueRef.current.push({ x: p.x, y: p.y + 0.4, z: p.z, intensity: strength });
    audioEngine.playGuardrailHit(strength);
  }, []);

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
    const boostKey = liveTouchInput.nitro || keys.has('ShiftLeft') || keys.has('ShiftRight');

    const pos = body.translation();
    const rot = body.rotation();
    _qA.set(rot.x, rot.y, rot.z, rot.w);

    const chassisFwd = _fwd.set(0, 0, 1).applyQuaternion(_qA).normalize();
    const chassisUp = _up.set(0, 1, 0).applyQuaternion(_qA).normalize();
    const chassisRight = _right.set(-1, 0, 0).applyQuaternion(_qA).normalize();
    const lv = body.linvel();
    const pYaw = Math.atan2(chassisFwd.x, chassisFwd.z);

    const physicsActive = store.phase === 'playing' && !store.photoMode && !store.garageOpen;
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

    // Driving dynamics with smooth speed-sensitive stability damping
    let fwdVel = lv.x * chassisFwd.x + lv.z * chassisFwd.z;
    let latVel = lv.x * chassisRight.x + lv.z * chassisRight.z;
    const speedAbs = Math.hypot(lv.x, lv.z);
    const gripMult = store.weather === 'rain' ? 0.85 : 1.0;

    const maxSteerRad = (28 * Math.PI) / 180;
    const stabilityDamp = 1.0 - THREE.MathUtils.clamp(speedAbs / 100, 0, 0.48);
    const targetSteer = -steer * maxSteerRad * stabilityDamp;
    sim.steeringAngle += (targetSteer - sim.steeringAngle) * (1 - Math.exp(-13 * dt));

    const wantsBoost = physicsActive && boostKey && sim.nitro > 0.05 && throttle > 0.05;
    sim.nitroActive = wantsBoost;
    sim.nitro = wantsBoost ? Math.max(0, sim.nitro - 0.28 * dt) : Math.min(1, sim.nitro + 0.14 * dt);

    // 6-speed gearbox & RPM
    if (fwdVel < -0.8 && brake > 0.1 && throttle < 0.1) {
      sim.gear = -1; sim.gearLabel = 'R';
    } else if (speedAbs < 0.4 && throttle < 0.05 && brake < 0.05) {
      sim.gear = 0; sim.gearLabel = 'N';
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
      let longAccel = 0;
      if (throttle > 0.01) {
        longAccel += throttle * (25.5 * gearBoost * torque + (wantsBoost ? 22 : 0));
      }
      if (brake > 0.01) {
        longAccel -= fwdVel > 0.8 ? brake * 36 * gripMult : brake * 14;
      }
      const maxSpd = wantsBoost ? 94.5 : 74;
      if (fwdVel > maxSpd && longAccel > 0) longAccel = 0;

      const lateralGrip = (handbrake ? 2.4 : 9.2) * gripMult;
      const dLat = -latVel * (1 - Math.exp(-lateralGrip * dt));
      body.applyImpulse(
        {
          x: (chassisFwd.x * longAccel * dt + chassisRight.x * dLat) * mass,
          y: 0,
          z: (chassisFwd.z * longAccel * dt + chassisRight.z * dLat) * mass,
        },
        true
      );

      // Gentle upward kick on dual Nexus jump ramps
      for (let i = 0; i < layout.ramps.length; i++) {
        const r = layout.ramps[i];
        if (Math.hypot(pos.x - r.x, pos.z - r.z) < 9.2 && speedAbs > 16 && pos.y < 2.2) {
          body.applyImpulse({ x: 0, y: mass * 12.2 * dt, z: 0 }, true);
        }
      }

      const dirSign = fwdVel >= -0.25 ? 1 : -1;
      const turnRamp = THREE.MathUtils.clamp(speedAbs / 4.8, 0, 1);
      const targetYawRate = sim.steeringAngle * 2.55 * dirSign * turnRamp;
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

    // ── Hitstop & 0.35x Slow-Motion Kill Choreography Step ──
    const hs = stepHitstopAndSlowmo(sim.hitstopTimer, sim.slowmoTimer, rawDt);
    sim.hitstopTimer = hs.hitstopTimer;
    sim.slowmoTimer = hs.slowmoTimer;
    const combatDt = dt * hs.timeScale;
    const fx = fxApiRef.current;

    const pushDamageFeedback = (
      wx: number, wy: number, wz: number,
      value: number, color: string, isCrit: boolean
    ) => {
      const storeT = useGameStore.getState().telemetry;
      storeT.hitMarkerSeq += 1;
      storeT.hitMarkerCrit = isCrit;
      if (popupsRef.current.length >= 16) popupsRef.current.shift();
      popupsRef.current.push({
        id: popupIdRef.current++,
        wx, wy, wz,
        value: Math.round(value),
        color,
        age: 0,
        dur: 0.65,
        isCrit,
      });
      audioEngine.playHitMarker(isCrit);
    };

    const pushCallout = (text: string, tone: 'cyan' | 'amber' | 'red' | 'white' = 'amber') => {
      const storeT = useGameStore.getState().telemetry;
      storeT.tacticalCallout = {
        id: calloutIdRef.current++,
        text,
        tone,
        remaining: 1.5,
      };
    };

    // Helper: Apply damage, localized part detachment, tire burst & barrel-roll death to an enemy
    const applyEnemyHit = (
      p: PatrolCar,
      hitX: number, hitY: number, hitZ: number,
      dmg: number,
      kind: 'kinetic' | 'blast' | 'thermal' | 'shock',
      blastDirX = 0, blastDirZ = 0
    ) => {
      if (p.respawnTimer > 0 || p.dyingTimer > 0) return;

      // Convert hit point into enemy car's local space to classify zone + tire burst!
      const dx = hitX - p.x;
      const dz = hitZ - p.z;
      const cosY = Math.cos(-p.yaw);
      const sinY = Math.sin(-p.yaw);
      const lx = dx * cosY + dz * sinY;
      const lz = -dx * sinY + dz * cosY;
      const zoneInfo = detectCarHitZone(lx, hitY, lz);

      let isCrit = false;

      // Shield strips extra fast against Electric Shock
      if (p.shield > 0) {
        const sDmg = kind === 'shock' ? dmg * 2.4 : dmg;
        const absorbed = Math.min(p.shield, sDmg);
        p.shield -= absorbed;
        const remain = Math.max(0, dmg - absorbed * (kind === 'shock' ? 0.5 : 1));
        p.hp -= remain;
      } else {
        p.hp -= dmg;
      }

      // Tire Burst mechanic on kinetic/explosive lower-flank hits
      if ((kind === 'kinetic' || kind === 'blast') && zoneInfo.tireCorner) {
        const corner = zoneInfo.tireCorner;
        if (!p.burstTiresRef.current[corner]) {
          p.burstTiresRef.current[corner] = true;
          isCrit = true;
          audioEngine.playTireBurst();
          fx?.spawnFireSmoke(hitX, 0.35, hitZ, 4, true);
          fx?.spawnSparks(hitX, 0.35, hitZ, lx > 0 ? 1 : -1, 0.4, 0, 14, 0xfff3c4, 11);
          pushCallout('TIRE BURST', 'amber');
        }
      }

      // Dual-state car part detachment (into 24-body Rapier debris ring buffer!)
      if (
        (kind === 'blast' || p.hp < p.maxHp * 0.65 || p.hp <= 0) &&
        !p.detachedZones.has(zoneInfo.zone)
      ) {
        p.detachedZones.add(zoneInfo.zone);
        isCrit = true;
        fx?.spawnCarPart(
          hitX, Math.max(0.85, hitY), hitZ,
          lx * 3.5 + blastDirX * 8 + (Math.random() - 0.5) * 6,
          6.5 + Math.random() * 5.5,
          lz * 2.5 + blastDirZ * 8 + (Math.random() - 0.5) * 6,
          zoneInfo.zone,
          p.paintHex
        );
      }

      // TSL Thermal Metal Melting world-space hit point + scorch
      if (kind === 'thermal') {
        p.meltTargetRef.current.x = hitX;
        p.meltTargetRef.current.y = hitY;
        p.meltTargetRef.current.z = hitZ;
        p.meltTargetRef.current.intensity = Math.min(1.0, p.meltTargetRef.current.intensity + 0.55);
        p.meltTargetRef.current.scorch = Math.min(1.0, p.meltTargetRef.current.scorch + 0.35);
      }

      // Electric Shock stun for 2.2 seconds
      if (kind === 'shock') {
        p.stunTimerRef.current = SHOCK_STUN_SECONDS;
        p.telegraphActive = false;
      }

      const dmgColor =
        kind === 'kinetic' ? '#F8FAFC' : kind === 'shock' ? '#38BDF8' : '#FB923C';
      pushDamageFeedback(hitX, hitY + 0.9, hitZ, dmg, dmgColor, isCrit || kind === 'blast');

      // Dramatic Kill Choreography: upward barrel-roll + ejected hood/doors + 65ms hitstop + 0.35x slowmo!
      if (p.hp <= 0) {
        p.hp = 0;
        p.dyingTimer = 1.4;
        p.telegraphActive = false;
        const upPower = kind === 'blast' ? 14.5 : 10.5;
        p.vx = blastDirX * 14 + (Math.random() - 0.5) * 8;
        p.vy = upPower;
        p.vz = blastDirZ * 14 + (Math.random() - 0.5) * 8;
        p.angRoll = (Math.random() > 0.5 ? 1 : -1) * 7.8;
        p.angPitch = (Math.random() - 0.5) * 4.5;
        p.angYaw = (Math.random() - 0.5) * 5.0;

        // Eject Hood + Doors upward
        const eject: CarDetachZone[] = ['Hood', 'LeftDoor', 'RightDoor'];
        for (const z of eject) {
          if (!p.detachedZones.has(z)) {
            p.detachedZones.add(z);
            fx?.spawnCarPart(
              p.x, 1.15, p.z,
              (Math.random() - 0.5) * 12,
              8.5 + Math.random() * 5.5,
              (Math.random() - 0.5) * 12,
              z,
              p.paintHex
            );
          }
        }

        sim.kills += 1;
        sim.hitstopTimer = HITSTOP_SECONDS;
        sim.slowmoTimer = SLOWMO_SECONDS;
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (kind === 'blast' ? 0.95 : 0.65));
        audioEngine.playExplosion(kind === 'blast');
        fx?.spawnFireSmoke(p.x, 1.0, p.z, 18, true);
        fx?.spawnShockwave(p.x, 0.8, p.z, kind === 'blast' ? 10 : 6.5);
        fx?.triggerExplosionFlash(p.x, 1.1, p.z);
        fx?.spawnQuantumCore(p.x, p.z);
        pushCallout('BARREL ROLL KILL', 'red');
      }
    };

    // ── Active 5-Car Patrol Skirmishes + Tire Rim-Drag + Return Fire + Laser Sightlines ──
    const patrols = patrolsRef.current;
    let maxRimGrind = 0;
    for (let i = 0; i < PATROL_COUNT; i++) {
      const p = patrols[i];
      const grp = patrolGroupRefs.current[i];

      if (p.respawnTimer > 0) {
        if (grp) grp.visible = false;
        const em = enemyLaserRefs.current[i];
        if (em) em.visible = false;
        p.respawnTimer -= combatDt;
        if (p.respawnTimer <= 0) {
          // Respawn cleanly 2 blocks away
          const route = PATROL_ROUTES[p.routeIdx];
          const wp = route[0];
          const angle = Math.atan2(wp[0] - pos.x, wp[1] - pos.z);
          p.x = pos.x + Math.sin(angle) * 115;
          p.z = pos.z + Math.cos(angle) * 115;
          const safe = resolveCityCollision(layout, p.x, p.z, 3.0);
          p.x = safe.x; p.z = safe.z;
          p.y = 0.04; p.roll = 0; p.pitch = 0;
          p.hp = p.maxHp; p.shield = p.maxShield;
          p.dyingTimer = 0;
          p.burstTiresRef.current = { FL: false, FR: false, RL: false, RR: false };
          p.stunTimerRef.current = 0;
          p.meltTargetRef.current = { x: 0, y: -100, z: 0, intensity: 0, scorch: 0 };
          p.detachedZones.clear();
          p.telegraphActive = false;
        }
        continue;
      }

      // Cool down Thermal Metal Melting glow slowly over time
      p.meltTargetRef.current.intensity = Math.max(0, p.meltTargetRef.current.intensity - combatDt * 0.42);

      // Barrel-roll burning wreck choreography when dyingTimer > 0
      if (p.dyingTimer > 0) {
        p.dyingTimer -= combatDt;
        p.vy -= 22 * combatDt;
        p.x += p.vx * combatDt;
        p.y += p.vy * combatDt;
        p.z += p.vz * combatDt;
        if (p.y < 0.25) {
          p.y = 0.25;
          p.vy = Math.abs(p.vy) * 0.32;
          p.vx *= 0.72; p.vz *= 0.72;
          fx?.spawnSparks(p.x, 0.3, p.z, 0, 1, 0, 4, 0xff9d2e, 7);
        }
        p.roll += p.angRoll * combatDt;
        p.pitch += p.angPitch * combatDt;
        p.yaw += p.angYaw * combatDt;
        if (Math.random() < combatDt * 18) {
          fx?.spawnFireSmoke(p.x, p.y + 0.6, p.z, 2, true);
        }
        const wall = resolveCityCollision(layout, p.x, p.z, 2.3);
        if (wall.collided) {
          p.x = wall.x; p.z = wall.z;
          p.vx = -p.vx * 0.4; p.vz = -p.vz * 0.4;
          fx?.spawnSparks(p.x, p.y + 0.6, p.z, 0, 0.6, 0, 8, 0xff9d2e, 9);
        }
        if (grp) {
          grp.visible = true;
          grp.position.set(p.x, p.y, p.z);
          grp.rotation.set(p.pitch, p.yaw, p.roll);
        }
        const em = enemyLaserRefs.current[i];
        if (em) em.visible = false;
        if (p.dyingTimer <= 0) {
          p.respawnTimer = 4.5;
        }
        continue;
      }

      // Check tire bursts for suspension drop tilt + erratic drag + white-hot rim-grind sparks!
      const bt = p.burstTiresRef.current;
      const anyLeftPopped = bt.FL || bt.RL;
      const anyRightPopped = bt.FR || bt.RR;
      const tireCountPopped = (bt.FL ? 1 : 0) + (bt.FR ? 1 : 0) + (bt.RL ? 1 : 0) + (bt.RR ? 1 : 0);
      const targetTiltZ = (anyLeftPopped ? -0.14 : 0) + (anyRightPopped ? 0.14 : 0);
      const targetTiltX = (bt.FL || bt.FR ? 0.08 : 0) - (bt.RL || bt.RR ? 0.08 : 0);
      const dropY = tireCountPopped > 0 ? -0.25 : 0;
      p.roll += (targetTiltZ - p.roll) * Math.min(1, combatDt * 8);
      p.pitch += (targetTiltX - p.pitch) * Math.min(1, combatDt * 8);

      const isStunned = p.stunTimerRef.current > 0;
      if (isStunned) {
        p.stunTimerRef.current = Math.max(0, p.stunTimerRef.current - combatDt);
      }

      if (physicsActive && !isStunned) {
        const distToPlayer = Math.hypot(pos.x - p.x, pos.z - p.z);
        const route = PATROL_ROUTES[p.routeIdx];
        const wp = route[p.wpIdx];
        let tgtX = wp[0];
        let tgtZ = wp[1];

        // Engage player dynamically within 25–95 meters so combat stays close & visceral!
        if (distToPlayer < 95 && distToPlayer > 28) {
          tgtX = pos.x + Math.sin(i * 1.4 + performance.now() * 0.0005) * 24;
          tgtZ = pos.z + Math.cos(i * 1.4 + performance.now() * 0.0005) * 24;
        } else if (Math.hypot(wp[0] - p.x, wp[1] - p.z) < 10) {
          p.wpIdx = (p.wpIdx + 1) % route.length;
        }

        const tYaw = Math.atan2(tgtX - p.x, tgtZ - p.z);
        let dYaw = tYaw - p.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        // Erratic steering drag when a tire is popped!
        const erraticDrag = ((anyLeftPopped ? -0.45 : 0) + (anyRightPopped ? 0.45 : 0)) * combatDt;
        p.yaw += dYaw * Math.min(1, combatDt * 3.8) + erraticDrag;

        const moveSpd = p.speed * (1 - tireCountPopped * 0.14);
        const vx = Math.sin(p.yaw) * moveSpd;
        const vz = Math.cos(p.yaw) * moveSpd;
        const nx = p.x + vx * combatDt;
        const nz = p.z + vz * combatDt;
        const col = resolveCityCollision(layout, nx, nz, 2.5);
        if (col.collided) {
          p.x = col.x; p.z = col.z;
          p.wpIdx = (p.wpIdx + 1) % route.length;
          // Heavy orange wall-grind sparks when damaged cars scrape skyscrapers!
          fx?.spawnSparks(p.x, 0.75, p.z, 0, 0.4, 0, 5, 0xff8a2a, 8);
        } else {
          p.x = nx; p.z = nz;
        }
        p.wheelSpin += (moveSpd / 0.36) * combatDt;
        p.spinRef.current = p.wheelSpin;

        // Continuous white-hot rooster-tail spark stream grinding from bare metal rim
        if (tireCountPopped > 0 && Math.random() < combatDt * 24) {
          const sx = p.x + (anyLeftPopped ? Math.cos(p.yaw) * 0.9 : -Math.cos(p.yaw) * 0.9);
          const sz = p.z + (anyLeftPopped ? -Math.sin(p.yaw) * 0.9 : Math.sin(p.yaw) * 0.9);
          fx?.spawnSparks(sx, 0.12, sz, -Math.sin(p.yaw), 0.35, -Math.cos(p.yaw), 2, 0xfff8dc, 9);
          const dProx = Math.max(0, 1 - distToPlayer / 55);
          if (dProx > maxRimGrind) maxRimGrind = dProx;
        }

        // Enemy Return Fire: red kinetic bursts + telegraphed 0.75s laser sightline blocked by buildings
        p.fireTimer -= combatDt;
        const laserMesh = enemyLaserRefs.current[i];
        if (distToPlayer < 95 && distToPlayer > 14) {
          const dxP = pos.x - p.x;
          const dzP = pos.z - p.z;
          const dP = Math.max(0.1, Math.hypot(dxP, dzP));
          const losBlocked = raycastCityBuildings(layout, p.x, p.z, dxP / dP, dzP / dP, dP).hit;

          if (p.telegraphActive) {
            p.telegraphTimer -= combatDt;
            if (laserMesh) {
              if (losBlocked) {
                laserMesh.visible = false;
              } else {
                laserMesh.visible = true;
                _vA.set((p.x + pos.x) * 0.5, 1.05, (p.z + pos.z) * 0.5);
                _vB.set(dxP / dP, 0, dzP / dP);
                _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
                laserMesh.position.copy(_vA);
                laserMesh.quaternion.copy(_qA);
                laserMesh.scale.set(0.04, dP, 0.04);
              }
            }
            if (p.telegraphTimer <= 0) {
              p.telegraphActive = false;
              if (laserMesh) laserMesh.visible = false;
              if (!losBlocked) {
                // Fire red kinetic burst toward player
                const tr = tracersRef.current[tracerCursor.current];
                tracerCursor.current = (tracerCursor.current + 1) % TRACER_POOL;
                tr.active = true; tr.isEnemy = true;
                tr.x = p.x; tr.y = 1.15; tr.z = p.z;
                tr.vx = (dxP / dP) * 95;
                tr.vy = 0;
                tr.vz = (dzP / dP) * 95;
                tr.life = 1.25;
                audioEngine.playVulcanShot(true);
              }
            }
          } else if (p.fireTimer <= 0 && !losBlocked) {
            p.fireTimer = 2.6 + Math.random() * 1.4;
            p.telegraphActive = true;
            p.telegraphTimer = ENEMY_LASER_TELEGRAPH_S;
            audioEngine.playEnemyTelegraph();
          } else if (laserMesh) {
            laserMesh.visible = false;
          }
        } else if (laserMesh) {
          laserMesh.visible = false;
          p.telegraphActive = false;
        }
      } else {
        const em = enemyLaserRefs.current[i];
        if (em) em.visible = false;
      }

      if (grp) {
        grp.visible = true;
        grp.position.set(p.x, Math.max(-0.2, 0.04 + dropY), p.z);
        grp.rotation.set(p.pitch, p.yaw, p.roll);
      }
    }
    audioEngine.updateRimGrind(maxRimGrind);

    // Collect nearby magnetized Quantum Cores
    if (fx) {
      const picked = fx.collectCoresNear(pos.x, pos.z, dt);
      if (picked > 0) {
        audioEngine.playCorePickup();
        sim.nitro = Math.min(1, sim.nitro + 0.35 * picked);
        sim.shield = Math.min(sim.maxShield, sim.shield + 15 * picked);
        pushCallout('QUANTUM CORE', 'cyan');
      }
    }

    // ── Hero 360-Degree Finger-Swipe Camera + Rapier Spring-Arm Raycast + Directional Trauma ──
    const justEntered = lastPhaseRef.current === 'title' && store.phase === 'playing';
    lastPhaseRef.current = store.phase;
    const perspCam = camera as THREE.PerspectiveCamera;

    if (!store.photoMode) {
      if (store.phase === 'title') {
        titleOrbitAngle.current += dt * 0.22;
        const a = pYaw + 0.52 + Math.sin(titleOrbitAngle.current * 0.4) * 0.6;
        const r = 7.4;
        camera.position.set(pos.x + Math.sin(a) * r, pos.y + 2.05, pos.z + Math.cos(a) * r);
        camera.lookAt(pos.x, pos.y + 0.85, pos.z);
        perspCam.fov += (58 - perspCam.fov) * (1 - Math.exp(-4 * dt));
      } else if (store.garageOpen) {
        _vA.set(
          pos.x + chassisFwd.x * 5.2 + chassisRight.x * 3.4,
          pos.y + 1.9,
          pos.z + chassisFwd.z * 5.2 + chassisRight.z * 3.4
        );
        camera.position.lerp(_vA, 1 - Math.exp(-6 * dt));
        camera.lookAt(pos.x + chassisRight.x * 1.1, pos.y + 0.72, pos.z + chassisRight.z * 1.1);
      } else {
        const idleMs = performance.now() - liveCameraInput.lastSwipeMs;
        if (!store.freeLook && !liveCameraInput.isSwiping && sim.speedKmh > 20 && idleMs > 2400) {
          liveCameraInput.yawOffset *= Math.exp(-2.8 * dt);
          liveCameraInput.pitchDeg += (14 - liveCameraInput.pitchDeg) * (1 - Math.exp(-2.2 * dt));
        }

        const mode = store.cameraMode;
        const baseDist = mode === 'far' ? 8.2 : mode === 'hood' ? -0.35 : 5.2;
        const pitchRad = (liveCameraInput.pitchDeg * Math.PI) / 180;
        const totalYaw = pYaw + Math.PI + liveCameraInput.yawOffset;

        const armX = Math.sin(totalYaw) * Math.cos(pitchRad);
        const armY = Math.sin(pitchRad);
        const armZ = Math.cos(totalYaw) * Math.cos(pitchRad);

        const pivotX = pos.x;
        const pivotY = pos.y + 1.18;
        const pivotZ = pos.z;

        let effectiveDist = baseDist;
        if (baseDist > 1.0) {
          const armRay = new rapier.Ray({ x: pivotX, y: pivotY, z: pivotZ }, { x: armX, y: armY, z: armZ });
          const armHit = world.castRay(armRay, baseDist + 0.4, true, undefined, undefined, undefined, body);
          if (armHit && armHit.timeOfImpact < baseDist + 0.4) {
            effectiveDist = Math.max(1.8, armHit.timeOfImpact - 0.55);
          }
          const bCheck = raycastCityBuildings(layout, pivotX, pivotZ, armX, armZ, effectiveDist);
          if (bCheck.hit && bCheck.dist < effectiveDist) {
            effectiveDist = Math.max(1.8, bCheck.dist - 0.6);
          }
        }

        const shake = sim.cameraTrauma * sim.cameraTrauma * 0.36;
        _vA.set(
          pivotX + armX * effectiveDist + (Math.random() - 0.5) * shake + sim.traumaX,
          Math.max(0.85, pivotY + armY * effectiveDist + (baseDist === 5.2 ? 0.6 : 0) + sim.traumaY),
          pivotZ + armZ * effectiveDist
        );
        sim.traumaX *= Math.exp(-16 * dt);
        sim.traumaY *= Math.exp(-16 * dt);

        if (justEntered) camera.position.copy(_vA);
        else camera.position.lerp(_vA, 1 - Math.exp(-12 * dt));

        _vC.set(pivotX - armX * 26, pos.y + 1.05 + (pitchRad < 0.25 ? 0.5 : -armY * 8), pivotZ - armZ * 26);
        camera.lookAt(_vC);

        const targetFov = wantsBoost ? 76 : 64 + Math.min(6, (sim.speedKmh / 240) * 6);
        perspCam.fov += (targetFov - perspCam.fov) * (1 - Math.exp(-6 * dt));
      }
      perspCam.updateProjectionMatrix();
    }

    // ── Crosshair World Aim + 5-Deg Subtle Magnetic Cone + Roof Turret Tracking ──
    _raycaster.setFromCamera(_ndc, camera);
    _rayOrigin.copy(_raycaster.ray.origin);
    _rayDir.copy(_raycaster.ray.direction).normalize();

    let crosshairOnEnemy = false;
    let assistedIdx = -1;
    let bestCos = AIM_ASSIST_COS;
    let softLockIdx = -1;
    let softBestCos = MISSILE_SOFTLOCK_COS;

    for (let i = 0; i < PATROL_COUNT; i++) {
      const p = patrols[i];
      if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
      _vB.set(p.x - _rayOrigin.x, 0.9 - _rayOrigin.y, p.z - _rayOrigin.z);
      const d = _vB.length();
      if (d < 3 || d > 155) continue;
      _vB.divideScalar(d);
      const dot = _vB.dot(_rayDir);
      if (dot > bestCos) {
        bestCos = dot;
        assistedIdx = i;
        crosshairOnEnemy = true;
      }
      if (dot > softBestCos) {
        softBestCos = dot;
        softLockIdx = i;
      }
    }

    let aimBuildingId: string | null = null;
    if (assistedIdx >= 0) {
      const tgt = patrols[assistedIdx];
      _targetWorld.set(tgt.x, 0.95, tgt.z);
    } else {
      const bHit = raycastCityBuildings(layout, _rayOrigin.x, _rayOrigin.z, _rayDir.x, _rayDir.z, 150);
      if (bHit.hit) {
        aimBuildingId = bHit.buildingId;
        _targetWorld.copy(_rayOrigin).addScaledVector(_rayDir, bHit.dist);
      } else {
        _targetWorld.copy(_rayOrigin).addScaledVector(_rayDir, 130);
      }
      if (_targetWorld.y < 0.2) _targetWorld.y = 0.2;
    }

    const turretWorldX = pos.x - chassisFwd.x * 0.58;
    const turretWorldY = pos.y + 1.24;
    const turretWorldZ = pos.z - chassisFwd.z * 0.58;
    _localTarget.set(_targetWorld.x - turretWorldX, _targetWorld.y - turretWorldY, _targetWorld.z - turretWorldZ);
    _qInv.copy(_qA).invert();
    _localTarget.applyQuaternion(_qInv);

    const desiredTYaw = Math.atan2(_localTarget.x, _localTarget.z);
    const horizDist = Math.max(0.1, Math.hypot(_localTarget.x, _localTarget.z));
    const desiredTPitch = THREE.MathUtils.clamp(-Math.atan2(_localTarget.y, horizDist), -0.45, 0.25);
    let dyaw = desiredTYaw - sim.turretYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    sim.turretYaw += dyaw * Math.min(1, dt * 16);
    sim.turretPitch += (desiredTPitch - sim.turretPitch) * Math.min(1, dt * 16);
    sim.muzzleFlash = Math.max(0, sim.muzzleFlash - dt * 12);

    const activeWeapon = store.activeWeapon;
    playerActiveWeaponRef.current = activeWeapon;
    const wantsFire = liveTouchInput.fire || keys.has('KeyF') || (store.autoFire && crosshairOnEnemy);

    // ── Cooldowns & Thermal Laser Overheat Gauge ──
    sim.vulcanCd = Math.max(0, sim.vulcanCd - dt);
    sim.missileCd = Math.max(0, sim.missileCd - dt);
    sim.shockCd = Math.max(0, sim.shockCd - dt);
    const thermalStep = stepThermalHeat(
      sim.thermalHeat,
      sim.thermalOverheated,
      physicsActive && wantsFire && activeWeapon === 'laser',
      dt
    );
    sim.thermalHeat = thermalStep.heat;
    sim.thermalOverheated = thermalStep.overheated;

    // Spin up twin Vulcan barrels while firing
    if (physicsActive && wantsFire && activeWeapon === 'vulcan') {
      sim.barrelSpin += dt * 38;
    } else if (sim.barrelSpin > 0) {
      sim.barrelSpin += dt * 2.5;
    }

    playerTurretYawRef.current = sim.turretYaw;
    playerTurretPitchRef.current = sim.turretPitch;
    playerMuzzleFlashRef.current = sim.muzzleFlash;
    playerBarrelSpinRef.current = sim.barrelSpin;
    playerMissilePodRef.current = activeWeapon === 'missile' ? 0.16 : 0;

    // ── SLOT 1: VULCAN (14 rps, 1.2° spread, 40ms muzzle light, micro-recoil) ──
    if (physicsActive && wantsFire && activeWeapon === 'vulcan' && sim.vulcanCd <= 0) {
      sim.vulcanCd = VULCAN_FIRE_INTERVAL;
      sim.muzzleFlash = 1.0;
      sim.muzzleToggle = 1 - sim.muzzleToggle;
      const side = sim.muzzleToggle === 0 ? 0.19 : -0.19;
      const mx = turretWorldX + chassisRight.x * side + (_targetWorld.x - turretWorldX) * 0.02;
      const my = turretWorldY;
      const mz = turretWorldZ + chassisRight.z * side + (_targetWorld.z - turretWorldZ) * 0.02;

      const dX = _targetWorld.x - mx;
      const dY = _targetWorld.y - my;
      const dZ = _targetWorld.z - mz;
      const dLen = Math.max(0.1, Math.hypot(dX, dY, dZ));
      const spreadRad = (VULCAN_SPREAD_DEG * Math.PI) / 180;
      const tr = tracersRef.current[tracerCursor.current];
      tracerCursor.current = (tracerCursor.current + 1) % TRACER_POOL;
      tr.active = true; tr.isEnemy = false;
      tr.x = mx; tr.y = my; tr.z = mz;
      const spd = 175;
      tr.vx = (dX / dLen + (Math.random() - 0.5) * spreadRad) * spd;
      tr.vy = (dY / dLen + (Math.random() - 0.5) * spreadRad) * spd;
      tr.vz = (dZ / dLen + (Math.random() - 0.5) * spreadRad) * spd;
      tr.life = 1.05;

      sim.traumaY += 0.025;
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.06);
      fx?.triggerMuzzleFlashLight(mx, my, mz);
      audioEngine.playVulcanShot(false);
    }

    // ── SLOT 2: MISSILE (0.85s salvo of 2 rockets, outward arc -> 7° soft-lock homing) ──
    if (physicsActive && wantsFire && activeWeapon === 'missile' && sim.missileCd <= 0) {
      sim.missileCd = MISSILE_RELOAD_SECONDS;
      for (let s = 0; s < MISSILE_SALVO_COUNT; s++) {
        const m = missilesRef.current[missileCursor.current];
        missileCursor.current = (missileCursor.current + 1) % MISSILE_POOL;
        const side = s === 0 ? 0.72 : -0.72;
        m.active = true;
        m.x = pos.x + chassisRight.x * side - chassisFwd.x * 1.4;
        m.y = pos.y + 1.1;
        m.z = pos.z + chassisRight.z * side - chassisFwd.z * 1.4;
        m.vx = chassisRight.x * side * 14 + chassisFwd.x * 16;
        m.vy = 9.5;
        m.vz = chassisRight.z * side * 14 + chassisFwd.z * 16;
        m.targetIdx = softLockIdx;
        m.targetX = _targetWorld.x;
        m.targetY = _targetWorld.y;
        m.targetZ = _targetWorld.z;
        m.age = 0;
        m.life = 3.2;
      }
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.22);
      audioEngine.playMissileLaunch();
    }

    // ── SLOT 3: THERMAL LASER (continuous white-core beam, overheat, metal melt + tower fire) ──
    const thermalActive = physicsActive && wantsFire && activeWeapon === 'laser' && thermalStep.canFire;
    let thermalHitting = false;
    if (thermalActive) {
      // Find first hit: enemy car vs building wall
      const hitPtX = _targetWorld.x;
      const hitPtY = _targetWorld.y;
      const hitPtZ = _targetWorld.z;
      fx?.setThermalBeam(true, turretWorldX, turretWorldY, turretWorldZ, hitPtX, hitPtY, hitPtZ);

      sim.thermalDmgAccum += dt;
      if (assistedIdx >= 0) {
        thermalHitting = true;
        const tgt = patrols[assistedIdx];
        fx?.spawnSparks(tgt.x, 1.0, tgt.z, 0, 0.7, 0, 3, 0xfff3c4, 11);
        tgt.meltTargetRef.current.x = hitPtX;
        tgt.meltTargetRef.current.y = Math.max(0.4, hitPtY);
        tgt.meltTargetRef.current.z = hitPtZ;
        tgt.meltTargetRef.current.intensity = Math.min(1.0, tgt.meltTargetRef.current.intensity + dt * 2.2);
        if (sim.thermalDmgAccum >= 0.09) {
          sim.thermalDmgAccum = 0;
          applyEnemyHit(tgt, hitPtX, Math.max(0.5, hitPtY), hitPtZ, 11, 'thermal', _rayDir.x, _rayDir.z);
        }
      } else if (aimBuildingId) {
        thermalHitting = true;
        fx?.spawnSparks(hitPtX, hitPtY, hitPtZ, -_rayDir.x, 0.4, -_rayDir.z, 3, 0xfff3c4, 10);
        if (sim.thermalDmgAccum >= 0.16) {
          sim.thermalDmgAccum = 0;
          fx?.damageBuilding(aimBuildingId, 'thermal', hitPtX, hitPtY, hitPtZ);
        }
      }
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + dt * 0.18);
    } else {
      fx?.setThermalBeam(false, 0, 0, 0, 0, 0, 0);
    }
    audioEngine.updateThermalLaser(thermalActive, thermalHitting);

    // ── SLOT 4: ELECTRIC SHOCK (0.55s cadence, jagged bolts, 16u environmental chain + blackout) ──
    if (physicsActive && wantsFire && activeWeapon === 'shock' && sim.shockCd <= 0) {
      sim.shockCd = SHOCK_FIRE_INTERVAL;
      const hx = _targetWorld.x;
      const hy = _targetWorld.y;
      const hz = _targetWorld.z;
      fx?.spawnLightningArc(turretWorldX, turretWorldY + 0.25, turretWorldZ, hx, hy, hz, 0.22);
      audioEngine.playShockArc(false);
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.28);

      let directHitId: number | null = null;
      if (assistedIdx >= 0) {
        const tgt = patrols[assistedIdx];
        directHitId = tgt.id;
        applyEnemyHit(tgt, tgt.x, 1.0, tgt.z, 26, 'shock', _rayDir.x, _rayDir.z);
      } else if (aimBuildingId) {
        fx?.damageBuilding(aimBuildingId, 'blackout', hx, hy, hz);
        audioEngine.playBuildingBlackout();
        pushCallout('BLACKOUT CHAIN', 'cyan');
      } else {
        // Wet road puddle electric splash
        fx?.spawnSparks(hx, 0.15, hz, 0, 1, 0, 12, 0x7dd3fc, 10);
      }

      // Environmental chain-reaction: arc to up to 2 additional hostile cars within 16 units!
      const chainIds = findShockChainTargets(
        hx,
        hz,
        patrols.map((p) => ({ id: p.id, x: p.x, z: p.z, alive: p.respawnTimer <= 0 && p.dyingTimer <= 0 })),
        directHitId,
        SHOCK_CHAIN_RADIUS,
        SHOCK_CHAIN_MAX_TARGETS
      );
      for (const cid of chainIds) {
        const cp = patrols[cid];
        if (!cp) continue;
        fx?.spawnLightningArc(hx, Math.max(0.8, hy), hz, cp.x, 1.1, cp.z, 0.28);
        audioEngine.playShockArc(true);
        applyEnemyHit(cp, cp.x, 1.0, cp.z, 18, 'shock', 0, 0);
      }
      if (chainIds.length > 0 && directHitId !== null) {
        pushCallout('BLACKOUT CHAIN', 'cyan');
      }
    }

    // ── Update Vulcan & Enemy Kinetic Tracer Pool ──
    const tMesh = tracersMeshRef.current;
    if (tMesh) {
      for (let i = 0; i < TRACER_POOL; i++) {
        const tr = tracersRef.current[i];
        if (!tr.active) {
          _vA.set(0, -120, 0); _scale.setScalar(0.001); _qA.identity();
          _mat4.compose(_vA, _qA, _scale); tMesh.setMatrixAt(i, _mat4);
          continue;
        }
        tr.life -= combatDt;
        const nx = tr.x + tr.vx * combatDt;
        const ny = tr.y + tr.vy * combatDt;
        const nz = tr.z + tr.vz * combatDt;

        // Building wall collision -> glass shard shatter burst + breach decal!
        const bHit = raycastCityBuildings(
          layout,
          tr.x, tr.z,
          tr.vx / Math.max(1, Math.hypot(tr.vx, tr.vz)),
          tr.vz / Math.max(1, Math.hypot(tr.vx, tr.vz)),
          Math.hypot(nx - tr.x, nz - tr.z) + 0.35
        );
        if (bHit.hit || ny <= 0.05 || tr.life <= 0) {
          if (bHit.hit && !tr.isEnemy && bHit.buildingId) {
            fx?.damageBuilding(bHit.buildingId, 'glass', nx, Math.max(1.5, ny), nz);
            audioEngine.playGlassShatter();
            if (Math.random() < 0.2) pushCallout('GLASS BREACH', 'white');
          } else if (bHit.hit) {
            fx?.spawnSparks(nx, Math.max(0.5, ny), nz, 0, 0.5, 0, 6, 0xff9d2e, 8);
          }
          tr.active = false;
          continue;
        }

        if (tr.isEnemy) {
          if (Math.hypot(pos.x - nx, pos.z - nz) < 2.35 && Math.abs(ny - (pos.y + 0.6)) < 1.6) {
            tr.active = false;
            sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.16);
            fx?.spawnSparks(nx, ny, nz, 0, 0.7, 0, 7, 0xff3355, 8);
            if (sim.shield > 0) sim.shield = Math.max(0, sim.shield - 6);
            else sim.hp = Math.max(10, sim.hp - 5);
            continue;
          }
        } else {
          let hitCar = false;
          for (let j = 0; j < PATROL_COUNT; j++) {
            const p = patrols[j];
            if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
            if (Math.hypot(p.x - nx, p.z - nz) < 2.65 && Math.abs(ny - 0.85) < 1.65) {
              hitCar = true;
              fx?.spawnSparks(nx, ny, nz, 0, 0.7, 0, 7, 0xffb347, 10);
              applyEnemyHit(p, nx, ny, nz, 12, 'kinetic', tr.vx / 175, tr.vz / 175);
              break;
            }
          }
          if (hitCar) { tr.active = false; continue; }
        }

        tr.x = nx; tr.y = ny; tr.z = nz;
        _vA.set(tr.x, tr.y, tr.z);
        _vB.set(tr.vx, tr.vy, tr.vz).normalize();
        _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
        _scale.set(tr.isEnemy ? 0.11 : 0.085, tr.isEnemy ? 3.2 : 2.8, tr.isEnemy ? 0.11 : 0.085);
        _mat4.compose(_vA, _qA, _scale);
        tMesh.setMatrixAt(i, _mat4);
        _vC.set(tr.isEnemy ? 2.5 : 2.2, tr.isEnemy ? 0.25 : 1.75, tr.isEnemy ? 0.35 : 0.55);
        tMesh.setColorAt(i, new THREE.Color(_vC.x, _vC.y, _vC.z));
      }
      tMesh.instanceMatrix.needsUpdate = true;
      if (tMesh.instanceColor) tMesh.instanceColor.needsUpdate = true;
    }

    // ── Update Homing Swarm Missiles + Fiery Detonations ──
    const mMesh = missilesMeshRef.current;
    if (mMesh) {
      for (let i = 0; i < MISSILE_POOL; i++) {
        const m = missilesRef.current[i];
        if (!m.active) {
          _vA.set(0, -120, 0); _scale.setScalar(0.001); _qA.identity();
          _mat4.compose(_vA, _qA, _scale); mMesh.setMatrixAt(i, _mat4);
          continue;
        }
        m.age += combatDt;
        m.life -= combatDt;

        // Track soft-locked enemy car cleanly after brief outward arc
        if (m.targetIdx >= 0) {
          const tp = patrols[m.targetIdx];
          if (tp && tp.respawnTimer <= 0 && tp.dyingTimer <= 0) {
            m.targetX = tp.x; m.targetY = 0.9; m.targetZ = tp.z;
          }
        }
        if (m.age > 0.12) {
          const dx = m.targetX - m.x;
          const dy = m.targetY - m.y;
          const dz = m.targetZ - m.z;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          const spd = 62;
          const steer = Math.min(1, combatDt * 7.5);
          m.vx += ((dx / len) * spd - m.vx) * steer;
          m.vy += ((dy / len) * spd - m.vy) * steer;
          m.vz += ((dz / len) * spd - m.vz) * steer;
        }

        const nx = m.x + m.vx * combatDt;
        const ny = m.y + m.vy * combatDt;
        const nz = m.z + m.vz * combatDt;
        if (Math.random() < 0.72) {
          fx?.spawnFireSmoke(m.x, m.y, m.z, 1, true);
        }

        const spdNow = Math.max(1, Math.hypot(m.vx, m.vz));
        const bHit = raycastCityBuildings(layout, m.x, m.z, m.vx / spdNow, m.vz / spdNow, Math.hypot(nx - m.x, nz - m.z) + 0.6);
        let hitCar = false;
        for (let j = 0; j < PATROL_COUNT; j++) {
          const p = patrols[j];
          if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
          if (Math.hypot(p.x - nx, p.z - nz) < 3.4) { hitCar = true; break; }
        }

        if (hitCar || bHit.hit || ny < 0.2 || m.life <= 0) {
          m.active = false;
          // Massive fiery shockwave sphere + 150ms orange flash + radial blast impulse + concrete debris!
          fx?.spawnShockwave(nx, Math.max(0.8, ny), nz, 12.5);
          fx?.spawnFireSmoke(nx, Math.max(0.8, ny), nz, 16, true);
          fx?.spawnSparks(nx, Math.max(0.8, ny), nz, 0, 0.8, 0, 22, 0xffaa33, 14);
          fx?.triggerExplosionFlash(nx, Math.max(0.8, ny), nz);
          audioEngine.playExplosion(true);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.72);
          if (bHit.hit && bHit.buildingId) {
            fx?.damageBuilding(bHit.buildingId, 'blast', nx, Math.max(2.0, ny), nz);
          }
          // Radial blast damage & car flipping across nearby enemies!
          for (let j = 0; j < PATROL_COUNT; j++) {
            const p = patrols[j];
            if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
            const d = Math.hypot(p.x - nx, p.z - nz);
            if (d < 15) {
              const bdx = (p.x - nx) / Math.max(0.5, d);
              const bdz = (p.z - nz) / Math.max(0.5, d);
              applyEnemyHit(p, p.x, 1.0, p.z, 82 * (1 - d / 18), 'blast', bdx, bdz);
            }
          }
          continue;
        }

        m.x = nx; m.y = ny; m.z = nz;
        _vA.set(m.x, m.y, m.z);
        _vB.set(m.vx, m.vy, m.vz).normalize();
        _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
        _scale.set(0.18, 0.85, 0.18);
        _mat4.compose(_vA, _qA, _scale);
        mMesh.setMatrixAt(i, _mat4);
      }
      mMesh.instanceMatrix.needsUpdate = true;
    }

    // Update vehicle visuals & uniforms
    carPosRef.current.x = pos.x; carPosRef.current.y = pos.y; carPosRef.current.z = pos.z;
    playerWheelSpinRef.current = sim.wheelSpin;
    playerSteerRef.current = sim.steeringAngle;
    playerBrakingRef.current = brake > 0.08;
    playerNitroRef.current = wantsBoost;

    const velU = getSharedVelocityUniforms();
    velU.uSpeed.value = sim.speedMs;
    velU.uDist.value = sim.distanceTraveled;
    velU.uRainWetness.value = store.weather === 'rain' ? 0.96 : 0.24;

    if (sunLightRef.current) {
      sunLightRef.current.position.set(pos.x + 36, pos.y + 52, pos.z - 28);
      sunLightRef.current.target.position.set(pos.x, pos.y, pos.z);
      sunLightRef.current.target.updateMatrixWorld();
    }

    audioEngine.update({
      rpm: sim.rpm,
      speedKmh: sim.speedKmh,
      throttle: physicsActive ? throttle : 0,
      nitroActive: wantsBoost,
      driftIntensity: handbrake && sim.speedMs > 6 ? 0.85 : 0,
      muted: store.audioMuted,
      active: store.phase === 'playing',
    });

    // Throttled telemetry, damage popups, tactical callout & diamond enemy projections (<= 25 Hz)
    telemetryAccum.current += dt;
    if (telemetryAccum.current >= 0.04) {
      const tDt = telemetryAccum.current;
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
      t.kills = sim.kills;
      t.districtName = distInfo.name;
      t.districtId = distInfo.id;
      t.playerX = pos.x;
      t.playerZ = pos.z;
      t.playerYaw = pYaw;
      t.crosshairOnEnemy = crosshairOnEnemy;
      t.thermalHeat = sim.thermalHeat;
      t.thermalOverheated = sim.thermalOverheated;
      t.missileCooldown = Math.min(1, sim.missileCd / MISSILE_RELOAD_SECONDS);
      t.shockCooldown = Math.min(1, sim.shockCd / SHOCK_FIRE_INTERVAL);

      if (t.tacticalCallout) {
        t.tacticalCallout.remaining -= tDt;
        if (t.tacticalCallout.remaining <= 0) t.tacticalCallout = null;
      }

      // Project fast-fading damage numbers
      const outPopups = [];
      for (let i = popupsRef.current.length - 1; i >= 0; i--) {
        const dp = popupsRef.current[i];
        dp.age += tDt;
        dp.wy += tDt * 2.8;
        if (dp.age >= dp.dur) { popupsRef.current.splice(i, 1); continue; }
        _proj.set(dp.wx, dp.wy, dp.wz).project(camera);
        if (_proj.z >= -1 && _proj.z <= 1) {
          outPopups.push({
            id: dp.id,
            screenX: (_proj.x + 1) * 0.5,
            screenY: (1 - _proj.y) * 0.5,
            value: dp.value,
            color: dp.color,
            age: dp.age / dp.dur,
            isCrit: dp.isCrit,
          });
        }
      }
      t.damagePopups = outPopups;

      const projected: ProjectedEnemyHud[] = [];
      const blips: RadarBlip[] = [];
      for (let i = 0; i < PATROL_COUNT; i++) {
        const p = patrols[i];
        if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
        blips.push({ x: p.x, z: p.z, kind: 'minion' });
        const dist = Math.hypot(p.x - pos.x, p.z - pos.z);
        if (dist > 120) continue;
        _proj.set(p.x, 2.2, p.z).project(camera);
        if (_proj.z >= -1 && _proj.z <= 1) {
          const sx = (_proj.x + 1) * 0.5;
          const sy = (1 - _proj.y) * 0.5;
          if (sx >= 0.02 && sx <= 0.98 && sy >= 0.02 && sy <= 0.98) {
            projected.push({
              id: p.id,
              screenX: sx,
              screenY: sy,
              hpFrac: Math.max(0, Math.min(1, p.hp / p.maxHp)),
              shieldFrac: Math.max(0, Math.min(1, p.shield / p.maxShield)),
              label: `LV.${p.level}`,
              isBoss: false,
              isLocked: i === assistedIdx || i === softLockIdx,
              distM: Math.round(dist),
            });
          }
        }
      }
      t.projectedEnemies = projected;
      t.radarBlips = blips;
    }

    // Perf telemetry sampler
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

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(atmo.fogColor);
      scene.fog.density = atmo.fogDensity;
    }
    void COAST_WATERLINE_X; void COAST_WATERLINE_Z;
  });

  const atmo = ATMOSPHERES[weather];
  void MUTATION_TIERS;

  return (
    <>
      <directionalLight
        ref={sunLightRef}
        color={atmo.sunColor}
        intensity={atmo.sunIntensity}
        position={[36, 52, -28]}
      />

      {/* Player Hero Lamborghini with Rotating Vulcan Barrels, Missile Pods & Tesla Emitter */}
      <RigidBody
        ref={playerBodyRef}
        position={[0, 0.95, 18]}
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
          playerLevel={1}
          brakingRef={playerBrakingRef}
          nitroActiveRef={playerNitroRef}
          wheelSpinRef={playerWheelSpinRef}
          steeringAngleRef={playerSteerRef}
          turretYawRef={playerTurretYawRef}
          turretPitchRef={playerTurretPitchRef}
          muzzleFlashRef={playerMuzzleFlashRef}
          barrelSpinRef={playerBarrelSpinRef}
          activeWeaponRef={playerActiveWeaponRef}
          missilePodRef={playerMissilePodRef}
        />
      </RigidBody>

      {/* 5 Active Evil Cloned Lamborghinis with Thermal Melt, Tire Burst & Electric Stun */}
      {patrolsRef.current.map((p, idx) => (
        <group
          key={p.id}
          ref={(el) => { patrolGroupRefs.current[idx] = el; }}
        >
          <VehicleRig
            paint={paint}
            aeroKit="stock"
            rimFinish="stealth-black"
            carTemplate={carTemplate}
            isEnemy
            mutationTier={idx % 3}
            wheelSpinRef={p.spinRef}
            burstTiresRef={p.burstTiresRef}
            stunTimerRef={p.stunTimerRef}
            meltTargetRef={p.meltTargetRef}
          />
        </group>
      ))}

      {/* Telegraphed 0.75s Enemy Red Laser Sightlines */}
      {Array.from({ length: ENEMY_LASER_MAX_COUNT }).map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => { enemyLaserRefs.current[idx] = el; }}
          visible={false}
        >
          <cylinderGeometry args={[1, 1, 1, 6]} />
          <meshBasicNodeMaterial color="#ff1a35" transparent opacity={0.78} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}

      {/* Glowing Amber-White Vulcan & Crimson Enemy Tracers */}
      <instancedMesh ref={tracersMeshRef} args={[undefined, undefined, TRACER_POOL]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicNodeMaterial color="#fde047" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Swarm Homing Rockets */}
      <instancedMesh ref={missilesMeshRef} args={[undefined, undefined, MISSILE_POOL]} frustumCulled={false}>
        <coneGeometry args={[1, 2.2, 6]} />
        <meshBasicNodeMaterial color="#ffedd5" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Sprint 2 GPU-Budgeted Destruction FX, Lightning Bolts, Thermal Beam & 24-Body Rapier Debris */}
      <DestructionFX apiRef={fxApiRef} />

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
        // fallback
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
  const [roadTextures, setRoadTextures] = useState<{ color: THREE.Texture; normal: THREE.Texture }>(() => ({
    color: getProceduralAsphaltColorMap(),
    normal: getProceduralAsphaltNormalMap(),
  }));

  // 360-degree Finger-Swipe & Mouse-Drag Orbit Handler on open canvas
  const dragPtrRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const store = useGameStore.getState();
    if (store.phase !== 'playing' || store.photoMode || store.garageOpen) return;
    if (e.button === 0 && e.pointerType === 'mouse') {
      // Allow desktop left-click drag to look AND click to fire manually
      liveTouchInput.fire = true;
    }
    dragPtrRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    liveCameraInput.isSwiping = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragPtrRef.current;
    if (!d || d.id !== e.pointerId) return;
    applyCameraSwipeDelta(e.clientX - d.x, e.clientY - d.y);
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const handleCanvasPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') liveTouchInput.fire = false;
    if (dragPtrRef.current?.id === e.pointerId) {
      dragPtrRef.current = null;
      liveCameraInput.isSwiping = false;
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([loadMergedCarTemplateOnce(), loadRoadTexturesOnce(isSoftwareGl)]).then(([carTpl, roadRes]) => {
      if (!active) return;
      setCarTemplate(carTpl);
      setRoadTextures({ color: roadRes.color, normal: roadRes.normal });
      const parts: string[] = [];
      if (carTpl.isFallback) parts.push('procedural chassis');
      if (roadRes.fallback) parts.push('procedural asphalt');
      useGameStore.getState().setFallbackAssets(
        parts.length > 0,
        parts.length ? `Fallback active: ${parts.join(' + ')}` : ''
      );
    });
    return () => {
      active = false;
    };
  }, [isSoftwareGl]);

  return (
    <div
      className="fixed inset-0 w-full h-full z-0"
      data-testid="world-canvas-container"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerEnd}
      onPointerCancel={handleCanvasPointerEnd}
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        frameloop={frameloop}
        camera={{ fov: 64, near: 0.25, far: 1850, position: [4, 2.5, 25] }}
        gl={(props) => {
          const renderer = new THREE.WebGPURenderer({
            canvas: props.canvas as HTMLCanvasElement,
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            alpha: false,
            stencil: false,
          });
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.2;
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

        <ambientLight intensity={0.24} />
        <hemisphereLight args={[atmo.hemiSky, atmo.hemiGround, atmo.hemiIntensity]} />

        <StudioEnvironment envIntensity={atmo.envIntensity} ready={frameloop !== 'never'} />

        <Suspense fallback={null}>
          <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
            <CityWorld roadColorMap={roadTextures.color} roadNormalMap={roadTextures.normal} />
            {carTemplate && (
              <SprintOneRig layout={layout} carTemplate={carTemplate} />
            )}
          </Physics>
        </Suspense>

        {isSoftwareGl && frameloop === 'demand' && <SoftwareGlPacer />}
      </Canvas>
    </div>
  );
}
