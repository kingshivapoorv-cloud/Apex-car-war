import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
  ENEMY_CLASS_SPECS,
  VehicleRig,
  loadMergedCarTemplateOnce,
  type EnemyArchetypeClass,
  type MergedCarTemplate,
} from './VehicleRig';
import type { WeaponRigRefs } from './WeaponRig';
import type { ApexRepairHandRefs } from '../weapons/ApexRepairHand';
import { DestructionFX, type DestructionApi } from './DestructionFX';
import { SharedLaserSystem, type SharedLaserState } from './SharedLaserSystem';
import { SharedBallisticsPool, type SharedBallisticsHandle } from './SharedBallisticsPool';
import { QuantumPortalMesh, portalBridge, type QuantumPortalState } from './QuantumPortalMesh';
import { LASER_HELIX_SPEC, VULCAN_SPRING, WRECK_GRAVITY, getLaserTierSpec } from '../engine/weaponPhysics';
import { TRAUMA_DECAY_PER_SEC } from '../engine/cameraTrauma';
import {
  HULL_FLASH_DURATION_S,
  IMPACT_LIGHT_DECAY_S,
  IMPACT_LIGHT_FLASH_S,
  IMPACT_SPARK_COUNT,
  clampBeamToVehicles,
  findNearestSweptHullHit,
  intersectSegmentWithHull,
  type HullBox,
} from '../engine/hitLock';
import {
  PORTAL_EXIT_SPEED_MS,
  PORTAL_TRANSITION_DURATION_S,
  samplePortalTransition,
} from '../engine/portalMath';
import { REPAIR_INTERRUPT_SPEED_MULT, REPAIR_TOTAL_SECONDS } from '../engine/repairChoreography';
import { highlightReelRecorder } from '../cinematic/HighlightReelRecorder';
import { EntryCinematicDirector } from '../cinematic/EntryCinematicDirector';
import {
  ENEMY_LASER_TELEGRAPH_S,
  HITSTOP_SECONDS,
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
import {
  F1_ARENA,
  MARBLE_DOME,
  createMarblePillars,
  getStuntDamageMultiplier,
  isInsidePitLane,
  isOnBoostPad,
  sampleBankedBowl,
  sampleMarbleDomeHeight,
  sampleStuntRamp,
  stepLoopTraversal,
  type MarblePillarDef,
} from '../engine/arenaLayout';
import { ACTIVE_VILLAIN_PACK, type VillainClassId } from '../engine/villainClasses';
import { triggerHaptic } from '../engine/haptics';
import {
  ROCKET_LAUNCH_HAPTIC_MS,
  ROCKET_LAUNCH_TRAUMA,
  ROCKET_OVERDRIVE_HOLD_S,
  ROCKET_OVERDRIVE_TRAUMA,
  ROCKET_RELOAD_CLUNK_HAPTIC_MS,
  ROCKET_TUBE_LOCAL_OFFSETS,
  computeOverdriveLaunchSchedule,
  createRocketLauncherState,
  fireAllSixRockets,
  fireRocketSalvo,
  stepRocketLauncher,
} from '../engine/rocketLauncher';
import {
  debrisDamageSystem,
  structuralBridge,
  unifiedDestructionEngine,
} from './StructuralCollapseLayer';
import {
  computeWeaponFlipBlast,
  stepInvertedRecovery,
} from '../physics/WeaponFlipPhysics';
import { computeCrushDamage } from '../physics/DebrisDamageSystem';
import {
  computeSpeedFovBoost,
  computeSpeedIntensity,
  speedBlurBridge,
} from '../vfx/SpeedBlurOverlay';
import { WindRushLines } from '../vfx/WindRushLines';
import { resolveLocalFirstAssetUrl, tryLockLandscapeOrientation } from '../engine/localAssetLoader';

// Register Three.js standard WebGL2 materials for R3F JSX tags
extend({
  MeshStandardMaterial: THREE.MeshStandardMaterial,
  MeshPhysicalMaterial: THREE.MeshPhysicalMaterial,
  MeshBasicMaterial: THREE.MeshBasicMaterial,
});

declare module '@react-three/fiber' {
  interface ThreeElements {
    meshStandardMaterial: Record<string, unknown>;
    meshPhysicalMaterial: Record<string, unknown>;
    meshBasicMaterial: Record<string, unknown>;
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
    fogColor: '#192136',
    fogDensity: 0.00145,
    hemiSky: '#6f96cc',
    hemiGround: '#1d222b',
    hemiIntensity: 0.88,
    sunColor: '#ffe0b2',
    sunIntensity: 1.85,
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
const PATROL_COUNT = ACTIVE_VILLAIN_PACK.length; // 6 high-contrast silhouette hunters
const CROSSHAIR_NDC_X = 0.0; // 50% X
const CROSSHAIR_NDC_Y = 0.16; // 42% Y (upper-center motorsport reticle)
const AIM_ASSIST_COS = Math.cos((6 * Math.PI) / 180); // snappy 6-degree magnetic reticle cone
const MISSILE_SOFTLOCK_COS = Math.cos((MISSILE_SOFTLOCK_DEG * Math.PI) / 180);
const MISSILE_POOL = 16;
const ENEMY_LASER_MAX_COUNT = ACTIVE_VILLAIN_PACK.length;

function mapVillainToRigClass(id: VillainClassId): EnemyArchetypeClass {
  if (id === 'striker') return 'scout';
  if (id === 'juggernaut') return 'rammer';
  if (id === 'rocketeer') return 'rocketeer';
  return 'stalker';
}

const INITIAL_VILLAIN_SPOTS: Array<[number, number, number]> = [
  [24, -48, 0.25],
  [-26, -48, -0.3],
  [54, -22, Math.PI * 0.5],
  [-54, -22, -Math.PI * 0.5],
  [26, -84, Math.PI],
  [-26, -84, Math.PI],
];

// Reusable scratch vectors (never alias _fwd/_up/_right!)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _localTarget = new THREE.Vector3();
const _patrolHullPool: HullBox[] = Array.from({ length: PATROL_COUNT }, (_, i) => ({
  id: i,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  halfWidth: 1.05,
  halfHeight: 0.72,
  halfLength: 2.35,
  scale: 1,
}));
const _activePatrolHulls: HullBox[] = [];
const _playerHullScratch: HullBox = {
  id: -100,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  halfWidth: 1.02,
  halfHeight: 0.7,
  halfLength: 2.3,
  scale: 1,
};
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
  return (async () => {
    const [colorUrl, normalUrl] = await Promise.all([
      resolveLocalFirstAssetUrl('roadColor'),
      resolveLocalFirstAssetUrl('roadNormal'),
    ]);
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
        const maxAniso = isSoftwareGl ? 1 : 8;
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

      loader.load(colorUrl, (t) => { colorTex = t; if (++done === 2) finish(true); }, undefined, () => finish(false));
      loader.load(normalUrl, (t) => { normalTex = t; if (++done === 2) finish(true); }, undefined, () => finish(false));
    });
  })();
}

// Studio PMREM Environment Reflections
function StudioEnvironment({ envIntensity, ready }: { envIntensity: number; ready: boolean }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    if (!ready) return;
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#283448');

    // Golden storm-break sky dome PMREM strips matching Shot 1 & dusk city reflections
    const strips: Array<{ pos: [number, number, number]; rot: [number, number, number]; size: [number, number, number]; color: string }> = [
      { pos: [0, 12, 0], rot: [Math.PI / 2, 0, 0], size: [28, 6.5, 1], color: '#6d8fb8' }, // overcast sky zenith
      { pos: [16, 3.4, -6], rot: [0, -Math.PI / 2, 0], size: [28, 4.2, 1], color: '#ffdfb0' }, // golden horizon storm break
      { pos: [-16, 3.6, 6], rot: [0, Math.PI / 2, 0], size: [24, 3.4, 1], color: '#9bb4d4' }, // cool fill reflection
      { pos: [0, 6.5, -15], rot: [0.3, 0, 0], size: [26, 3.6, 1], color: '#ffe4be' }, // rear warm break
      { pos: [0, -6, 0], rot: [-Math.PI / 2, 0, 0], size: [30, 30, 1], color: '#262b33' }, // dark asphalt bounce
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

    let envRT: THREE.WebGLRenderTarget | null = null;
    let roomEnv: THREE.Scene | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(gl);
      pmrem.compileEquirectangularShader();
      roomEnv = new RoomEnvironment();
      // Merge warm golden storm-break highlight strips into RoomEnvironment for glossy metallic car & palace sheen
      for (const st of strips) {
        const g = new THREE.PlaneGeometry(st.size[0], st.size[1]);
        const m = new THREE.MeshBasicMaterial({ color: st.color, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(...st.pos);
        mesh.rotation.set(...st.rot);
        roomEnv.add(mesh);
        disposables.push(g, m);
      }
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch {
      // safe fallback
    }
    return () => {
      disposables.forEach((d) => d.dispose());
      if (envRT) envRT.dispose();
      roomEnv = null;
    };
  }, [gl, scene, ready]);

  useEffect(() => {
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = envIntensity;
  }, [scene, envIntensity]);

  return null;
}

// Street-lane patrol waypoints flanking Marble Dome & extending into F1 Stunt Arena
const PATROL_ROUTES: Array<Array<[number, number]>> = [
  [[0, -120], [120, -120], [120, 0], [0, -68]],
  [[-120, 0], [-120, -120], [0, -120], [-68, 0]],
  [[206, 215], [295, 215], [295, 130], [120, 120]],
  [[-120, 120], [0, 120], [68, 0], [-120, 0]],
  [[0, -120], [-120, -120], [-120, 0], [120, 0]],
  [[246, 270], [344, 165], [295, 215], [160, 120]],
];

interface PatrolCar {
  id: number;
  enemyClass: EnemyArchetypeClass;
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
  hitFlashRef: { current: number };
  detachedZones: Set<CarDetachZone>;
  fireTimer: number;
  ramCd: number;
  dashCd: number;
  dashTimer: number;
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
  damage: number;
}

interface MissileProj {
  active: boolean;
  isEnemy: boolean;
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
      <meshBasicMaterial color="#ff9d2e" blending={THREE.AdditiveBlending} depthWrite={false} />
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

// Main Simulation Rig (Hero Chase Cam, 360 Swipe, Manual Weapons, Marble Dome, F1 Stunt Arena, 6 Villains)
function SprintOneRig({
  layout,
  carTemplate,
  pillarsRef,
  roadColorMap,
  roadNormalMap,
  onCinematicStageChange,
  onPortalExitStart,
}: {
  layout: CityLayout;
  carTemplate: MergedCarTemplate;
  pillarsRef: { current: MarblePillarDef[] };
  roadColorMap: THREE.Texture;
  roadNormalMap: THREE.Texture;
  onCinematicStageChange: (stage: 'monument' | 'city') => void;
  onPortalExitStart: (exited: boolean) => void;
}) {
  const { camera, gl, scene } = useThree();
  const { world, rapier } = useRapier();

  const playerBodyRef = useRef<RapierRigidBody>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const patrolGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const tracersMeshRef = useRef<THREE.InstancedMesh>(null);
  const missilesMeshRef = useRef<THREE.InstancedMesh>(null);
  const enemyLaserRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rocketeerRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fxApiRef = useRef<DestructionApi | null>(null);

  const weather = useGameStore((s) => s.weather);
  const paint = useGameStore((s) => s.paint);
  const aeroKit = useGameStore((s) => s.aeroKit);
  const rimFinish = useGameStore((s) => s.rimFinish);
  const underglowEnabled = useGameStore((s) => s.underglowEnabled);
  const underglowColor = useGameStore((s) => s.underglowColor);
  const modelAlign = useGameStore((s) => s.modelAlign);
  const gameMode = useGameStore((s) => s.gameMode);
  const photoMode = useGameStore((s) => s.photoMode);
  const resetSignal = useGameStore((s) => s.resetSignal);
  const camResetSignal = useGameStore((s) => s.camResetSignal);

  // 6 Active High-Contrast Cloned Lamborghinis covering all 4 silhouette villain classes
  const patrolsRef = useRef<PatrolCar[]>(
    ACTIVE_VILLAIN_PACK.map((villainId, i) => {
      const ec = mapVillainToRigClass(villainId);
      const spec = ENEMY_CLASS_SPECS[ec];
      const spot = INITIAL_VILLAIN_SPOTS[i % INITIAL_VILLAIN_SPOTS.length];
      const hpBase = ec === 'stalker' ? 240 : ec === 'rammer' ? 195 : ec === 'rocketeer' ? 165 : 135;
      const shBase = ec === 'stalker' ? 110 : ec === 'rocketeer' ? 70 : ec === 'rammer' ? 60 : 45;
      return {
        id: i,
        enemyClass: ec,
        x: spot[0],
        y: 0.04,
        z: spot[1],
        yaw: spot[2],
        vx: 0, vy: 0, vz: 0,
        roll: 0, pitch: 0, angRoll: 0, angPitch: 0, angYaw: 0,
        speed: ec === 'scout' ? 18.5 : ec === 'rammer' ? 19.5 : ec === 'rocketeer' ? 14.0 : 16.5,
        hp: hpBase,
        maxHp: hpBase,
        shield: shBase,
        maxShield: shBase,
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
        hitFlashRef: { current: 0 },
        detachedZones: new Set<CarDetachZone>(),
        fireTimer: 1.4 + i * 0.55,
        ramCd: 0,
        dashCd: 2.2,
        dashTimer: 0,
        telegraphTimer: 0,
        telegraphActive: false,
        telegraphLockedX: 0,
        telegraphLockedZ: 0,
        paintHex: spec.paintHex,
      };
    })
  );

  // Spawn initial cars right in view flanking the Marble Dome Rotunda & entry ramps
  useEffect(() => {
    patrolsRef.current.forEach((p, i) => {
      const spot = INITIAL_VILLAIN_SPOTS[i % INITIAL_VILLAIN_SPOTS.length];
      p.x = spot[0];
      p.z = spot[1];
      p.yaw = spot[2];
    });
  }, []);

  const TRACER_POOL = 64;
  const tracersRef = useRef<VulcanTracer[]>(
    Array.from({ length: TRACER_POOL }, () => ({
      active: false, x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0, life: 0, isEnemy: false, damage: 10,
    }))
  );
  const tracerCursor = useRef(0);

  const missilesRef = useRef<MissileProj[]>(
    Array.from({ length: MISSILE_POOL }, () => ({
      active: false, isEnemy: false, x: 0, y: -120, z: 0, vx: 0, vy: 0, vz: 0,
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
    wave: 1,
    vulcanCd: 0,
    missileCd: 0,
    shockCd: 0,
    thermalHeat: 0,
    thermalOverheated: false,
    thermalDmgAccum: 0,
    laserWasActive: false,
    laserCharge: 0,
    railDischargeTimer: 0,
    railBeamX0: 0,
    railBeamY0: 0,
    railBeamZ0: 0,
    railBeamX1: 0,
    railBeamY1: 0,
    railBeamZ1: 0,
    airtimeSec: 0,
    inLoop: false,
    loopProgress: 0,
    prevGrounded: true,
    prevPosY: 2.6,
    stuntCooldown: 0,
    boostPadCd: 0,
    traumaBack: 0,
    traumaRoll: 0,
    traumaPitch: 0,
    traumaOscPhase: 0,
    fovKick: 0,
    muzzleToggle: 0,
    turretYaw: 0,
    turretPitch: 0,
    muzzleFlash: 0,
    muzzleFlashL: 0,
    muzzleFlashR: 0,
    missileRecoil: 0,
    missileTubeUsed: 0,
    shockRecoil: 0,
    barrelSpin: 0,
    missilePodLift: 0,
    hitstopTimer: 0,
    slowmoTimer: 0,
    hp: 100,
    maxHp: 100,
    shield: 60,
    maxShield: 60,
    shieldRegenDelay: 0,
    outOfCombatTimer: 0,
    repairWeldClock: 0,
    hitFlashAlpha: 0,
    hitDirAngle: 0,
    shieldBreakFlash: 0,
    prevWeapon: 'vulcan' as 'vulcan' | 'laser' | 'missile' | 'shock',
    playerDead: false,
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
  const muzzleFlashLRef = useRef(0);
  const muzzleFlashRRef = useRef(0);
  const laserFiringRef = useRef(false);
  const laserChargeRef = useRef(0);
  const missileRecoilRef = useRef(0);
  const missileTubeUsedRef = useRef(0);
  const rocketLauncherStateRef = useRef(createRocketLauncherState());
  const rocketOverdriveRef = useRef(false);
  const missileHoldSecRef = useRef(0);
  const invertedTimerRef = useRef(0);
  const overdriveQueueRef = useRef<Array<{ tube: number; fireAtS: number; targetIdx: number; targetX: number; targetY: number; targetZ: number }>>([]);
  const overdriveElapsedRef = useRef(0);
  const liveSpeedAnchorRef = useRef({ x: 0, y: 0, z: 0, yaw: 0 });
  const shockRecoilRef = useRef(0);
  const shockSlideZRef = useRef(0.05);
  const shockDriftBiasRef = useRef(0);
  const shockFarLiftRef = useRef(0);
  const aimSightDistRef = useRef(45);

  const repairActiveRef = useRef(false);
  const repairProgressRef = useRef(0);
  const repairHatchOpenRef = useRef(0);
  const repairWeldPhaseRef = useRef(0);
  const repairTipLocalRef = useRef({ x: 0, y: 1.1, z: 0.8 });
  const repairWasActiveRef = useRef(false);
  const playerHitFlashRef = useRef(0);
  const muzzleActionLightRef = useRef<THREE.PointLight>(null);
  const impactBlastLightRef = useRef<THREE.PointLight>(null);
  const muzzleLightTimerRef = useRef(0);
  const impactLightTimerRef = useRef(0);
  const impactLightPeakRef = useRef(26);
  const exitPortalStateRef = useRef<QuantumPortalState>({
    visible: false,
    scale: 0,
    x: 0,
    y: 0,
    z: 25.5,
    yaw: Math.PI,
  });
  const portalExitInitRef = useRef(false);
  const prevAirborneTaggedRef = useRef(false);
  const prevDriftTaggedRef = useRef(false);

  const repairHandRefs = useMemo<ApexRepairHandRefs>(
    () => ({
      activeRef: repairActiveRef,
      progressRef: repairProgressRef,
      hatchOpenRef: repairHatchOpenRef,
      weldPhaseRef: repairWeldPhaseRef,
      tipLocalRef: repairTipLocalRef,
    }),
    []
  );

  const leftMuzzleWorldRef = useRef(new THREE.Vector3());
  const rightMuzzleWorldRef = useRef(new THREE.Vector3());
  const railgunMuzzleWorldRef = useRef(new THREE.Vector3());
  const breechWorldRef = useRef(new THREE.Vector3());
  const recoilChassisPitchRef = useRef(0);
  const recoilChassisRollRef = useRef(0);

  const sharedLaserRef = useRef<SharedLaserState>({
    active: false,
    firing: false,
    chargeIntensity: 0,
    origin: [0, 0, 0],
    target: [0, 0, 0],
  });
  const sharedBallisticsRef = useRef<SharedBallisticsHandle | null>(null);

  const weaponRigRefs = useMemo<WeaponRigRefs>(
    () => ({
      activeWeaponRef: playerActiveWeaponRef,
      turretYawRef: playerTurretYawRef,
      turretPitchRef: playerTurretPitchRef,
      barrelSpinRef: playerBarrelSpinRef,
      muzzleFlashLRef,
      muzzleFlashRRef,
      laserFiringRef,
      laserChargeRef,
      missileRecoilRef,
      missileTubeUsedRef,
      rocketLauncherStateRef,
      rocketOverdriveRef,
      shockRecoilRef,
      shockSlideZRef,
      shockDriftBiasRef,
      shockFarLiftRef,
      aimSightDistRef,
      leftMuzzleWorldRef,
      rightMuzzleWorldRef,
      railgunMuzzleWorldRef,
      breechWorldRef,
      recoilChassisPitchRef,
      recoilChassisRollRef,
    }),
    []
  );

  const carPosRef = useRef({ x: 0, y: 2.6, z: 22 });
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

  // Reset player position, Marble Dome pillars, HP/Shield, wave, and patrols on Restart / Redeploy
  useEffect(() => {
    if (resetSignal === 0) return;
    const body = playerBodyRef.current;
    if (body) {
      body.setTranslation({ x: 0, y: 2.6, z: 22 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    }
    liveCameraInput.yawOffset = 0;
    liveCameraInput.pitchDeg = 14;
    pillarsRef.current.forEach((pl) => {
      pl.hp = pl.maxHp;
    });
    const sim = simRef.current;
    sim.kills = 0;
    sim.wave = 1;
    sim.hp = sim.maxHp;
    sim.shield = sim.maxShield;
    sim.playerDead = false;
    sim.hitFlashAlpha = 0;
    sim.shieldBreakFlash = 0;
    sim.slowmoTimer = 0;
    sim.hitstopTimer = 0;
    sim.laserCharge = 0;
    sim.railDischargeTimer = 0;
    sim.airtimeSec = 0;
    sim.inLoop = false;
    sim.loopProgress = 0;
    sim.traumaBack = 0;
    sim.traumaRoll = 0;
    sim.traumaPitch = 0;
    sim.fovKick = 0;
    rocketLauncherStateRef.current = createRocketLauncherState();
    overdriveQueueRef.current.length = 0;
    overdriveElapsedRef.current = 0;
    invertedTimerRef.current = 0;
    const ps = unifiedDestructionEngine.palace;
    ps.warningTimerSec = 0;
    ps.domeCollapsing = false;
    ps.domeCollapsed = false;
    ps.domeDropY = 0;
    ps.domeVelY = 0;
    ps.pillars.forEach((pl) => { pl.hpGrid = null; pl.collapsed = false; pl.survivingVoxels = 54; });
    ps.chandeliers.forEach((ch, ci) => { ch.y = ci === 0 ? 44 : 29; ch.vy = 0; ch.dropped = false; ch.landed = false; });
    structuralBridge.api?.resetAll();
    patrolsRef.current.forEach((p, i) => {
      const spot = INITIAL_VILLAIN_SPOTS[i % INITIAL_VILLAIN_SPOTS.length];
      p.x = spot[0];
      p.z = spot[1];
      p.yaw = spot[2];
      p.y = 0.04; p.roll = 0; p.pitch = 0;
      p.hp = p.maxHp; p.shield = p.maxShield;
      p.respawnTimer = 0; p.dyingTimer = 0;
      p.telegraphActive = false;
      p.dashCd = 2.2; p.dashTimer = 0;
      p.burstTiresRef.current = { FL: false, FR: false, RL: false, RR: false };
      p.detachedZones.clear();
    });
  }, [resetSignal, pillarsRef]);

  // Lightweight inspection & Highlight Reel Recorder window hooks
  useEffect(() => {
    const win = window as unknown as {
      __apexTeleport?: (x: number, y: number, z: number, yawRad?: number, vx?: number, vz?: number) => void;
      __apexSetCamera?: (yawOffset: number, pitchDeg: number) => void;
      __apexStartHighlightCapture?: () => void;
      __apexStopAndExportHighlights?: () => boolean;
      __apexCancelHighlightExport?: () => void;
    };
    win.__apexTeleport = (x: number, y: number, z: number, yawRad = Math.PI, vx = 0, vz = 0) => {
      const body = playerBodyRef.current;
      if (!body) return;
      body.setTranslation({ x, y, z }, true);
      body.setLinvel({ x: vx, y: 0, z: vz }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawRad, 0));
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      simRef.current.inLoop = false;
      simRef.current.loopProgress = 0;
    };
    win.__apexSetCamera = (yawOffset: number, pitchDeg: number) => {
      liveCameraInput.yawOffset = yawOffset;
      liveCameraInput.pitchDeg = Math.max(6, Math.min(44, pitchDeg));
      liveCameraInput.lastSwipeMs = performance.now();
    };
    win.__apexStartHighlightCapture = () => {
      highlightReelRecorder.startCapture();
      useGameStore.getState().setHighlightRecording(true);
    };
    win.__apexStopAndExportHighlights = () => {
      const st = useGameStore.getState();
      st.setHighlightRecording(false);
      const srcCanvas = gl.domElement as HTMLCanvasElement | null;
      const started = highlightReelRecorder.stopAndBeginExport(
        srcCanvas,
        (pct) => {
          useGameStore.getState().setHighlightExportProgress(pct);
        },
        () => {
          const s2 = useGameStore.getState();
          s2.setHighlightExportProgress(0);
          if (s2.gameMode === 'EXPORTING_HIGHLIGHT_REEL') s2.setGameMode('LIVE_GAMEPLAY');
        }
      );
      if (started) {
        st.setHighlightExportProgress(0);
        st.setGameMode('EXPORTING_HIGHLIGHT_REEL');
      }
      return started;
    };
    win.__apexCancelHighlightExport = () => {
      highlightReelRecorder.cancelExport();
      const st = useGameStore.getState();
      st.setHighlightExportProgress(0);
      if (st.gameMode === 'EXPORTING_HIGHLIGHT_REEL') st.setGameMode('LIVE_GAMEPLAY');
    };
    return () => {
      delete win.__apexTeleport;
      delete win.__apexSetCamera;
      delete win.__apexStartHighlightCapture;
      delete win.__apexStopAndExportHighlights;
      delete win.__apexCancelHighlightExport;
    };
  }, [gl]);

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
      if (store.phase === 'playing' && !store.photoMode) {
        if (code === 'Digit1') { store.setActiveWeapon('vulcan'); return; }
        if (code === 'Digit2') { store.setActiveWeapon('laser'); return; }
        if (code === 'Digit3') { store.setActiveWeapon('missile'); return; }
        if (code === 'Digit4') { store.setActiveWeapon('shock'); return; }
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
    sim.cameraTrauma = Math.min(1, sim.cameraTrauma + strength * 0.45);
    sim.traumaBack = Math.min(0.85, sim.traumaBack + strength * 0.35);
    triggerHaptic('heavy-impact', useGameStore.getState().hapticsEnabled);
    const p = body.translation();
    sparkQueueRef.current.push({ x: p.x, y: p.y + 0.4, z: p.z, intensity: strength });
    audioEngine.playGuardrailHit(strength);
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.033);
    const store = useGameStore.getState();

    // ── Exit Quantum Portal Burst (t = 1.15 -> 1.65s) handing live 115 KM/H velocity to Rapier! ──
    if (store.gameMode === 'PORTAL_DEPLOY_TRANSITION') {
      if (portalBridge.phase !== 'EXIT_HANDOFF') {
        portalExitInitRef.current = false;
        exitPortalStateRef.current.visible = false;
        return;
      }
      const body = playerBodyRef.current;
      if (!portalExitInitRef.current) {
        portalExitInitRef.current = true;
        // Reset Marble Dome, Wave 1, HP/Shield=100%, and launch straight out at 115 KM/H!
        pillarsRef.current.forEach((pl) => { pl.hp = pl.maxHp; });
        const sim0 = simRef.current;
        sim0.kills = 0;
        sim0.wave = 1;
        sim0.hp = sim0.maxHp;
        sim0.shield = sim0.maxShield;
        sim0.playerDead = false;
        sim0.hitFlashAlpha = 0;
        sim0.shieldBreakFlash = 0;
        sim0.outOfCombatTimer = 0;
        sim0.repairWeldClock = 0;
        sim0.laserCharge = 0;
        sim0.railDischargeTimer = 0;
        sim0.airtimeSec = 0;
        sim0.inLoop = false;
        sim0.loopProgress = 0;
        rocketLauncherStateRef.current = createRocketLauncherState();
        structuralBridge.api?.resetAll();
        patrolsRef.current.forEach((p, i) => {
          const spot = INITIAL_VILLAIN_SPOTS[i % INITIAL_VILLAIN_SPOTS.length];
          p.x = spot[0]; p.z = spot[1]; p.yaw = spot[2]; p.y = 0.04;
          p.roll = 0; p.pitch = 0;
          p.hp = p.maxHp; p.shield = p.maxShield;
          p.respawnTimer = 0; p.dyingTimer = 0;
          p.telegraphActive = false;
          p.hitFlashRef.current = 0;
          p.burstTiresRef.current = { FL: false, FR: false, RL: false, RR: false };
          p.detachedZones.clear();
        });
        if (body) {
          body.setTranslation({ x: 0, y: 0.95, z: 22 }, true);
          body.setLinvel({ x: 0, y: 0, z: -PORTAL_EXIT_SPEED_MS }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
          body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        }
        liveCameraInput.yawOffset = 0;
        liveCameraInput.pitchDeg = 14;
        exitPortalStateRef.current = { visible: true, scale: 1.0, x: 0, y: 0.1, z: 25.5, yaw: Math.PI };
      }

      portalBridge.elapsed = Math.min(PORTAL_TRANSITION_DURATION_S, portalBridge.elapsed + dt);
      const ps = samplePortalTransition(portalBridge.elapsed);
      portalBridge.flashAlpha = ps.warpFlashAlpha;
      portalBridge.warpSpeedLines = ps.warpSpeedLinesAlpha;
      portalBridge.barSlide = ps.widescreenBarSlide;
      portalBridge.hudRevealAlpha = ps.hudRevealAlpha;
      exitPortalStateRef.current.visible = ps.exitPortalScale > 0.01;
      exitPortalStateRef.current.scale = ps.exitPortalScale;
      playerNitroRef.current = ps.afterburnerIntensity > 0.1;

      if (body) {
        const bp = body.translation();
        carPosRef.current.x = bp.x; carPosRef.current.y = bp.y; carPosRef.current.z = bp.z;
        camera.position.set(bp.x, bp.y + 2.55, bp.z + 7.2);
        camera.lookAt(bp.x, bp.y + 1.1, bp.z - 14);
        const pCam = camera as THREE.PerspectiveCamera;
        pCam.fov = ps.fov;
        pCam.updateProjectionMatrix();
        playerWheelSpinRef.current += dt * 36;
      }

      if (portalBridge.elapsed >= PORTAL_TRANSITION_DURATION_S) {
        exitPortalStateRef.current.visible = false;
        portalExitInitRef.current = false;
        portalBridge.active = false;
        portalBridge.phase = 'IDLE';
        portalBridge.flashAlpha = 0;
        portalBridge.warpSpeedLines = 0;
        portalBridge.barSlide = 1;
        portalBridge.hudRevealAlpha = 1;
        store.setGameMode('LIVE_GAMEPLAY');
      }
      return;
    }

    // ── Non-POV Cinematic Highlight Reel Export Loop (pauses physics!) ──
    if (store.gameMode === 'EXPORTING_HIGHLIGHT_REEL') {
      const step = highlightReelRecorder.stepExportFrame(dt, gl.domElement as HTMLCanvasElement);
      if (!step) return;
      const { snap, pose } = step;
      const body = playerBodyRef.current;
      if (body) {
        body.setTranslation({ x: snap.heroX, y: snap.heroY, z: snap.heroZ }, false);
        body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(snap.heroPitch, snap.heroYaw, snap.heroRoll));
        body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
      }
      playerActiveWeaponRef.current = snap.weaponSlot;
      playerTurretYawRef.current = 0;
      repairActiveRef.current = snap.repairProgress > 0.01 && snap.repairProgress < 0.99;
      repairProgressRef.current = snap.repairProgress;
      playerWheelSpinRef.current = snap.wheelSpin;

      for (let i = 0; i < patrolsRef.current.length; i++) {
        const g = patrolGroupRefs.current[i];
        const vs = snap.enemies[i];
        if (!g || !vs) continue;
        g.visible = vs.alive;
        g.position.set(vs.x, vs.y, vs.z);
        g.rotation.set(vs.pitch, vs.yaw, vs.roll);
      }

      camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
      camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      const pCam = camera as THREE.PerspectiveCamera;
      if (Math.abs(pCam.fov - pose.fov) > 0.1) {
        pCam.fov = pose.fov;
        pCam.updateProjectionMatrix();
      }
      return;
    }

    if (store.gameMode !== 'LIVE_GAMEPLAY') return;
    const atmo = ATMOSPHERES[store.weather];
    const sim = simRef.current;
    const body = playerBodyRef.current;
    if (!body) return;

    // Decay pooled dynamic combat lights
    if (muzzleLightTimerRef.current > 0) {
      muzzleLightTimerRef.current = Math.max(0, muzzleLightTimerRef.current - dt);
      if (muzzleActionLightRef.current) {
        muzzleActionLightRef.current.intensity = 18 * (muzzleLightTimerRef.current / IMPACT_LIGHT_FLASH_S);
      }
    } else if (muzzleActionLightRef.current && muzzleActionLightRef.current.intensity > 0) {
      muzzleActionLightRef.current.intensity = 0;
    }
    if (impactLightTimerRef.current > 0) {
      impactLightTimerRef.current = Math.max(0, impactLightTimerRef.current - dt);
      if (impactBlastLightRef.current) {
        impactBlastLightRef.current.intensity =
          impactLightPeakRef.current * (impactLightTimerRef.current / IMPACT_LIGHT_DECAY_S);
      }
    } else if (impactBlastLightRef.current && impactBlastLightRef.current.intensity > 0) {
      impactBlastLightRef.current.intensity = 0;
    }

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

    const physicsActive =
      store.phase === 'playing' && !store.photoMode && !store.garageOpen && !sim.playerDead;
    const mass = Math.max(800, body.mass() || 1450);

    // Inverted auto-righting recovery (> 2.0s upside down when carUpDot < -0.2)
    let didAutoRight = false;
    if (physicsActive) {
      const inv = stepInvertedRecovery(invertedTimerRef.current, chassisUp.y, dt);
      invertedTimerRef.current = inv.invertedTimerSec;
      if (inv.shouldTipRight) {
        invertedTimerRef.current = 0;
        body.applyImpulse({ x: 0, y: mass * 9.5, z: 0 }, true);
        body.applyTorqueImpulse({ x: 0, y: 0, z: mass * 16.0 }, true);
        didAutoRight = true;
      }
    } else {
      invertedTimerRef.current = 0;
    }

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
        // Extend wheels downward smoothly when airborne off stunt ramps
        sim.wheelCompression[i] += (-0.06 - sim.wheelCompression[i]) * Math.min(1, dt * 8);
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

      // F1 Stunt Arena: Boost Chevron Pads
      sim.boostPadCd = Math.max(0, sim.boostPadCd - dt);
      if (isOnBoostPad(pos.x, pos.z) && sim.boostPadCd <= 0) {
        sim.boostPadCd = 0.65;
        sim.nitro = Math.min(1, sim.nitro + 0.35);
        sim.fovKick = Math.min(9, sim.fovKick + 5.5);
        body.applyImpulse({ x: chassisFwd.x * mass * 14, y: 0, z: chassisFwd.z * mass * 14 }, true);
        triggerHaptic('stunt-landing', store.hapticsEnabled);
        useGameStore.getState().telemetry.tacticalCallout = {
          id: calloutIdRef.current++,
          text: 'BOOST PAD',
          tone: 'cyan',
          remaining: 1.0,
        };
      }

      // F1 Stunt Arena: 360-degree Vertical Loop-the-Loop entry check (magnetic assist > 105 KM/H)
      const loopDef = F1_ARENA.loop;
      if (
        !sim.inLoop &&
        sim.stuntCooldown <= 0 &&
        Math.abs(pos.x - loopDef.x) < 10 &&
        Math.abs(pos.z - loopDef.entryZ) < 12 &&
        pos.y < 4.5 &&
        sim.speedKmh >= loopDef.minSpeedKmh &&
        lv.z < -10
      ) {
        sim.inLoop = true;
        sim.loopProgress = 0;
        triggerHaptic('stunt-landing', store.hapticsEnabled);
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

    // ── F1 Stunt Surfaces, Magnetic Loop-the-Loop, Banked Bowl & Aerial Overdrive ──
    sim.stuntCooldown = Math.max(0, sim.stuntCooldown - dt);
    let supportSurfaceH = sampleMarbleDomeHeight(pos.x, pos.z);
    if (physicsActive && sim.inLoop) {
      const pose = stepLoopTraversal(sim.loopProgress, Math.max(30, speedAbs), dt);
      sim.loopProgress = pose.progress;
      body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
      body.setLinvel({ x: 0, y: 0, z: -Math.max(30, speedAbs) }, true);
      const loopQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pose.pitchRad, Math.PI, 0));
      body.setRotation({ x: loopQ.x, y: loopQ.y, z: loopQ.z, w: loopQ.w }, true);
      sim.airtimeSec = 0;
      sim.fovKick = Math.max(sim.fovKick, 6.0);
      if (pose.completed) {
        sim.inLoop = false;
        sim.loopProgress = 0;
        sim.stuntCooldown = 1.6;
        sim.nitro = 1;
        sim.shield = sim.maxShield;
        body.setTranslation({ x: pose.x, y: 1.0, z: F1_ARENA.loop.entryZ - 4 }, true);
        body.setLinvel({ x: 0, y: 0, z: -42 }, true);
        const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
        body.setRotation({ x: flatQ.x, y: flatQ.y, z: flatQ.z, w: flatQ.w }, true);
        triggerHaptic('stunt-landing', store.hapticsEnabled);
        useGameStore.getState().telemetry.tacticalCallout = {
          id: calloutIdRef.current++,
          text: 'LOOP CLEARED +BOOST',
          tone: 'cyan',
          remaining: 1.8,
        };
      }
    } else if (physicsActive) {
      const rampSample = sampleStuntRamp(pos.x, pos.z);
      if (rampSample.kind === 'sky-jump' || rampSample.kind === 'corkscrew') {
        supportSurfaceH = Math.max(supportSurfaceH, rampSample.height);
        if (pos.y < rampSample.height + 0.55 && speedAbs > 10) {
          body.setTranslation({ x: pos.x, y: rampSample.height + 0.48, z: pos.z }, true);
          const launchVy = Math.max(lv.y, speedAbs * rampSample.slopeVy * 0.65);
          body.setLinvel({ x: lv.x, y: launchVy, z: lv.z }, true);
          if (rampSample.rollTorque > 0.1) {
            body.setAngvel({ x: 0, y: body.angvel().y, z: rampSample.rollTorque }, true);
          }
        }
      }
      const bowl = sampleBankedBowl(pos.x, pos.z);
      if (bowl.inside) {
        supportSurfaceH = Math.max(supportSurfaceH, bowl.height);
        if (pos.y < bowl.height + 0.5) {
          body.setTranslation({ x: pos.x, y: bowl.height + 0.46, z: pos.z }, true);
          body.setLinvel({ x: lv.x + bowl.nx * 3.5 * dt, y: Math.max(0, lv.y), z: lv.z + bowl.nz * 3.5 * dt }, true);
        }
      }

      // Track airborne time for Aerial Overdrive (+35% damage, landing punch & callout)
      const isGroundNear = groundedWheels > 0 || pos.y <= supportSurfaceH + 1.05;
      if (!isGroundNear) {
        sim.airtimeSec += dt;
      } else {
        if (!sim.prevGrounded && sim.airtimeSec > 0.8) {
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + Math.min(0.7, sim.airtimeSec * 0.32));
          sim.traumaPitch -= Math.min(0.08, sim.airtimeSec * 0.045);
          triggerHaptic('stunt-landing', store.hapticsEnabled);
          audioEngine.playGuardrailHit(0.7);
          fxApiRef.current?.spawnSparks(pos.x, pos.y + 0.15, pos.z, 0, 0.9, 0, 12, 0xffaa33, 11);
          useGameStore.getState().telemetry.tacticalCallout = {
            id: calloutIdRef.current++,
            text: Math.abs(body.angvel().z) > 2.2 ? 'BARREL ROLL' : 'SKY JUMP',
            tone: 'amber',
            remaining: 1.5,
          };
        } else if (!sim.prevGrounded && sim.prevPosY - pos.y > 0.15) {
          sim.traumaPitch -= 0.03;
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.16);
          audioEngine.playGuardrailHit(0.38);
          fxApiRef.current?.spawnSparks(pos.x, pos.y + 0.15, pos.z, 0, 0.7, 0, 6, 0xff9d2e, 8);
        }
        sim.airtimeSec = 0;
      }
      sim.prevGrounded = isGroundNear;
      sim.prevPosY = pos.y;

      // Zero idle camera shake/wobble: trauma stays strictly 0.0 during smooth cruising.

      // Marble Dome Central Golden Core Repair/Supercharge Pad & F1 Pit Lane Repair
      const distCore = Math.hypot(pos.x, pos.z);
      if ((distCore < MARBLE_DOME.corePadRadius && pos.y > 1.0) || isInsidePitLane(pos.x, pos.z)) {
        sim.hp = Math.min(sim.maxHp, sim.hp + 18 * dt);
        sim.shield = Math.min(sim.maxShield, sim.shield + 28 * dt);
        sim.nitro = Math.min(1, sim.nitro + 0.45 * dt);
      }
    }

    // Smooth Wall-Slide Deflection using surface normal (prevents trapping at 7 km/h!)
    const clampedP = resolveCityCollision(layout, pos.x, pos.z, 2.3, structuralBridge.collapsedIds);
    if (clampedP.collided && physicsActive) {
      body.setTranslation({ x: clampedP.x, y: pos.y, z: clampedP.z }, true);
      const vn = lv.x * clampedP.nx + lv.z * clampedP.nz;
      if (vn < 0) {
        // Project velocity along wall tangent, keeping 88% sliding momentum
        const tx = (lv.x - vn * clampedP.nx) * 0.88 + clampedP.nx * 0.8;
        const tz = (lv.z - vn * clampedP.nz) * 0.88 + clampedP.nz * 0.8;
        body.setLinvel({ x: tx, y: lv.y, z: tz }, true);
        if (-vn > 5.0) {
          fxApiRef.current?.spawnSparks(clampedP.x, pos.y + 0.35, clampedP.z, clampedP.nx, 0.4, clampedP.nz, 6, 0xff9d2e, 9);
          audioEngine.playGuardrailHit(Math.min(1, -vn / 28));
        }
      }
    }

    const newLv = body.linvel();
    sim.speedMs = Math.hypot(newLv.x, newLv.z);
    sim.speedKmh = sim.speedMs * 3.6;
    sim.distanceTraveled += sim.speedMs * dt;
    sim.wheelSpin += ((newLv.x * chassisFwd.x + newLv.z * chassisFwd.z) / 0.36) * dt;
    sim.cameraTrauma = Math.max(0, sim.cameraTrauma - dt * TRAUMA_DECAY_PER_SEC);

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
    if (didAutoRight) {
      pushCallout('AUTO-RIGHTING', 'cyan');
    }

    // Decay directional crimson hit vignette, shield break warning & slow shield regen out of combat
    sim.hitFlashAlpha = Math.max(0, sim.hitFlashAlpha - dt * 2.4);
    sim.shieldBreakFlash = Math.max(0, sim.shieldBreakFlash - dt * 1.4);
    sim.shieldRegenDelay = Math.max(0, sim.shieldRegenDelay - dt);
    if (physicsActive && sim.shieldRegenDelay <= 0 && sim.shield < sim.maxShield) {
      sim.shield = Math.min(sim.maxShield, sim.shield + 6 * dt);
    }

    // Shared 5-Second Out-of-Combat Auto-Repair using stylish 6-DOF ApexRepairHand!
    // Retracts 3.5x faster (~0.22s) immediately if player takes damage or starts firing!
    const playerTriggerHeld = liveTouchInput.fire || keys.has('KeyF');
    const repairInterrupted = sim.outOfCombatTimer < 5.0 || playerTriggerHeld;
    if (physicsActive && sim.hp < sim.maxHp) {
      if (playerTriggerHeld) sim.outOfCombatTimer = Math.min(sim.outOfCombatTimer, 2.0);
      else sim.outOfCombatTimer += dt;

      if (sim.outOfCombatTimer >= 5.0 && !repairInterrupted) {
        if (!repairWasActiveRef.current) {
          repairWasActiveRef.current = true;
          audioEngine.playHatchClunk();
          audioEngine.playRepairScan();
          highlightReelRecorder.tagEvent('REPAIR_ACTIVE');
        }
        sim.repairWeldClock = Math.min(1.0, sim.repairWeldClock + dt / REPAIR_TOTAL_SECONDS);
        const p = sim.repairWeldClock;
        repairActiveRef.current = true;
        repairHatchOpenRef.current = Math.min(1, p / 0.1);
        repairWeldPhaseRef.current = p;
        repairProgressRef.current = p;
        sim.hp = Math.min(sim.maxHp, sim.hp + (sim.maxHp / REPAIR_TOTAL_SECONDS) * 0.68 * dt);
        if (Math.random() < dt * 16) {
          const tip = repairTipLocalRef.current;
          const tx = pos.x + chassisRight.x * -tip.x + chassisFwd.x * tip.z;
          const tz = pos.z + chassisRight.z * -tip.x + chassisFwd.z * tip.z;
          fxApiRef.current?.spawnSparks(tx, pos.y + tip.y, tz, 0, 1.0, 0, 4, 0x7deeff, 7);
        }
        if (p >= 1.0) {
          sim.hp = sim.maxHp;
          sim.repairWeldClock = 0;
          repairWasActiveRef.current = false;
          audioEngine.playHatchClunk();
        }
      } else {
        if (repairWasActiveRef.current) {
          repairWasActiveRef.current = false;
          audioEngine.playHatchClunk();
        }
        sim.repairWeldClock = Math.max(0, sim.repairWeldClock - (dt * REPAIR_INTERRUPT_SPEED_MULT) / REPAIR_TOTAL_SECONDS);
        repairActiveRef.current = sim.repairWeldClock > 0.02;
        repairProgressRef.current = sim.repairWeldClock;
        repairWeldPhaseRef.current = sim.repairWeldClock;
        repairHatchOpenRef.current = Math.min(1, sim.repairWeldClock * 4);
      }
    } else {
      if (repairWasActiveRef.current) {
        repairWasActiveRef.current = false;
        audioEngine.playHatchClunk();
      }
      sim.outOfCombatTimer = 0;
      sim.repairWeldClock = Math.max(0, sim.repairWeldClock - (dt * REPAIR_INTERRUPT_SPEED_MULT) / REPAIR_TOTAL_SECONDS);
      repairActiveRef.current = sim.repairWeldClock > 0.02;
      repairProgressRef.current = sim.repairWeldClock;
      repairHatchOpenRef.current = 0;
    }

    // Drive 3-DOF Mantis-Rail Shocker Pod sweep/drift tilt dynamically in live gameplay
    shockSlideZRef.current = Math.max(-0.95, Math.min(0.72, 0.1 + (sim.speedKmh / 220) * 0.45));
    const latBias = Math.max(-1, Math.min(1, latVel / 14));
    shockDriftBiasRef.current = latBias;
    shockFarLiftRef.current = Math.abs(latBias);

    // Real Lethal Player Damage helper (Shield first -> Armor HP -> 0 HP slow-mo explosion!)
    const applyPlayerHit = (
      dmg: number,
      fromX: number,
      fromZ: number,
      heavy = false
    ) => {
      if (sim.playerDead || !physicsActive) return;
      const toSrcX = fromX - pos.x;
      const toSrcZ = fromZ - pos.z;
      const worldAngle = Math.atan2(toSrcX, toSrcZ);
      let relAngle = worldAngle - pYaw;
      while (relAngle > Math.PI) relAngle -= Math.PI * 2;
      while (relAngle < -Math.PI) relAngle += Math.PI * 2;
      sim.hitDirAngle = relAngle;
      sim.hitFlashAlpha = heavy ? 1.0 : 0.78;
      sim.shieldRegenDelay = 3.5;
      sim.outOfCombatTimer = 0;

      const dLen = Math.max(0.1, Math.hypot(toSrcX, toSrcZ));
      // Knockback impulse away from attacker
      const kb = (heavy ? 5.2 : 1.6) * mass;
      body.applyImpulse({ x: -(toSrcX / dLen) * kb, y: 0, z: -(toSrcZ / dLen) * kb }, true);

      const prevShield = sim.shield;
      playerHitFlashRef.current = HULL_FLASH_DURATION_S;
      impactLightPeakRef.current = heavy ? 26 : 16;
      impactLightTimerRef.current = heavy ? IMPACT_LIGHT_DECAY_S : IMPACT_LIGHT_FLASH_S;
      if (impactBlastLightRef.current) {
        impactBlastLightRef.current.position.set(pos.x, pos.y + 0.9, pos.z);
        impactBlastLightRef.current.color.set(prevShield > 0 ? '#38bdf8' : '#ff6b2b');
        impactBlastLightRef.current.intensity = impactLightPeakRef.current;
      }
      if (sim.shield > 0) {
        const absorbed = Math.min(sim.shield, dmg);
        sim.shield -= absorbed;
        const remain = dmg - absorbed;
        fx?.spawnSparks(pos.x, pos.y + 0.85, pos.z, 0, 0.8, 0, IMPACT_SPARK_COUNT, 0x38bdf8, 11);
        if (prevShield > 0 && sim.shield <= 0) {
          sim.shieldBreakFlash = 1.0;
          sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.055);
          triggerHaptic('heavy-impact', store.hapticsEnabled);
          audioEngine.playShieldBreak();
          pushCallout('SHIELD BREAK', 'red');
        } else {
          audioEngine.playShieldAbsorb();
        }
        if (remain > 0) {
          sim.hp = Math.max(0, sim.hp - remain);
          audioEngine.playPlayerArmorHit(heavy);
        }
      } else {
        sim.hp = Math.max(0, sim.hp - dmg);
        fx?.spawnSparks(pos.x, pos.y + 0.75, pos.z, 0, 0.8, 0, IMPACT_SPARK_COUNT, 0xff5722, 12);
        audioEngine.playPlayerArmorHit(heavy);
      }

      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (heavy ? 0.55 : 0.24));

      if (sim.hp <= 0 && !sim.playerDead) {
        sim.playerDead = true;
        sim.slowmoTimer = 1.25;
        sim.cameraTrauma = 1.0;
        fx?.spawnExplosion(pos.x, pos.y + 0.9, pos.z, 1.55);
        audioEngine.playExplosion(true);
        const st = useGameStore.getState();
        st.telemetry.playerDeadWave = sim.wave;
        st.telemetry.playerDeadKills = sim.kills;
        st.setDefeated(true);
      }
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
      p.hitFlashRef.current = HULL_FLASH_DURATION_S;
      if (p.hp - dmg <= 0) highlightReelRecorder.tagEvent('ENEMY_KILL');

      // Convert hit point into enemy car's local space to classify zone + tire burst!
      const dx = hitX - p.x;
      const dz = hitZ - p.z;
      const cosY = Math.cos(-p.yaw);
      const sinY = Math.sin(-p.yaw);
      const lx = dx * cosY + dz * sinY;
      const lz = -dx * sinY + dz * cosY;
      const zoneInfo = detectCarHitZone(lx, hitY, lz);

      let isCrit = false;

      // Apply Aerial Overdrive +35% damage multiplier while airborne (>0.8s)
      const boostedDmg = dmg * getStuntDamageMultiplier(sim.airtimeSec > 0.8);

      // Shield strips extra fast against Electric Shock
      if (p.shield > 0) {
        const sDmg = kind === 'shock' ? boostedDmg * 2.4 : boostedDmg;
        const absorbed = Math.min(p.shield, sDmg);
        p.shield -= absorbed;
        const remain = Math.max(0, boostedDmg - absorbed * (kind === 'shock' ? 0.5 : 1));
        p.hp -= remain;
      } else {
        p.hp -= boostedDmg;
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
        const nextWave = Math.floor(sim.kills / 5) + 1;
        if (nextWave > sim.wave) {
          sim.wave = nextWave;
          pushCallout(`WAVE ${sim.wave}`, 'amber');
          useGameStore.getState().pushAlert({
            tag: 'ESCALATION',
            headline: `WAVE ${sim.wave} HOSTILES`,
            detail: 'Hostile armor & damage increased',
            tone: 'amber',
          });
        } else if (sim.airtimeSec > 0.8) {
          pushCallout('AERIAL OVERDRIVE KILL', 'cyan');
        } else {
          pushCallout('BARREL ROLL KILL', 'red');
        }
        sim.hitstopTimer = HITSTOP_SECONDS;
        sim.slowmoTimer = sim.airtimeSec > 0.8 ? 0.75 : SLOWMO_SECONDS;
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (kind === 'blast' ? 0.95 : 0.65));
        triggerHaptic('heavy-impact', store.hapticsEnabled);
        audioEngine.playExplosion(kind === 'blast');
        fx?.spawnExplosion(p.x, 1.0, p.z, kind === 'blast' ? 1.25 : 0.95);
        fx?.spawnQuantumCore(p.x, p.z);
      }
    };

    // ── Active 5-Car Villain Squad (SCOUT / RAMMER / ROCKETEER / STALKER) ──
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
          const waveScale = 1 + (sim.wave - 1) * 0.14;
          const route = PATROL_ROUTES[p.routeIdx];
          const wp = route[0];
          const angle = Math.atan2(wp[0] - pos.x, wp[1] - pos.z);
          p.x = pos.x + Math.sin(angle) * 115;
          p.z = pos.z + Math.cos(angle) * 115;
          const safe = resolveCityCollision(layout, p.x, p.z, 3.0);
          p.x = safe.x; p.z = safe.z;
          const spec = ENEMY_CLASS_SPECS[p.enemyClass];
          const hpBase = p.enemyClass === 'stalker' ? 240 : p.enemyClass === 'rammer' ? 195 : p.enemyClass === 'rocketeer' ? 165 : 135;
          const shBase = p.enemyClass === 'stalker' ? 110 : p.enemyClass === 'rocketeer' ? 70 : p.enemyClass === 'rammer' ? 60 : 45;
          p.level = 1 + (sim.wave - 1) * 3 + i;
          p.maxHp = Math.round(hpBase * waveScale);
          p.maxShield = Math.round(shBase * waveScale);
          p.paintHex = spec.paintHex;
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
        p.vy += WRECK_GRAVITY * combatDt;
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
        let speedBoost = 1.0;

        // Distinct AI behavior per villain class!
        if (p.enemyClass === 'rammer' && distToPlayer < 90) {
          // IRON RAMMER charges straight into the player!
          tgtX = pos.x;
          tgtZ = pos.z;
          speedBoost = 1.38;
          p.ramCd = Math.max(0, p.ramCd - combatDt);
          if (distToPlayer < 4.6 && p.ramCd <= 0) {
            p.ramCd = 1.65;
            applyPlayerHit(24 + sim.wave * 2, p.x, p.z, true);
            pushCallout('RAM IMPACT', 'red');
          }
        } else if (p.enemyClass === 'rocketeer' && distToPlayer < 105) {
          // SIEGE ROCKETEER maintains 50-85m standoff artillery range
          const ang = i * 1.4 + performance.now() * 0.00035;
          tgtX = pos.x + Math.sin(ang) * 58;
          tgtZ = pos.z + Math.cos(ang) * 58;
        } else if (p.enemyClass === 'stalker' && distToPlayer < 105) {
          // VOLT STALKER circles smoothly with periodic high-speed volt-dash lunges!
          p.dashCd = Math.max(0, p.dashCd - combatDt);
          if (p.dashCd <= 0 && distToPlayer > 18 && distToPlayer < 68) {
            p.dashCd = 4.2;
            p.dashTimer = 0.55;
          }
          if (p.dashTimer > 0) {
            p.dashTimer -= combatDt;
            tgtX = pos.x;
            tgtZ = pos.z;
            speedBoost = 2.05;
          } else {
            const ang = i * 1.2 + performance.now() * 0.0006;
            tgtX = pos.x + Math.sin(ang) * 42;
            tgtZ = pos.z + Math.cos(ang) * 42;
          }
        } else if (distToPlayer < 95 && distToPlayer > 24) {
          // CRIMSON STRIKER flanks dynamically at 26-48m
          tgtX = pos.x + Math.sin(i * 1.4 + performance.now() * 0.0007) * 28;
          tgtZ = pos.z + Math.cos(i * 1.4 + performance.now() * 0.0007) * 28;
        } else if (Math.hypot(wp[0] - p.x, wp[1] - p.z) < 10) {
          p.wpIdx = (p.wpIdx + 1) % route.length;
        }

        const tYaw = Math.atan2(tgtX - p.x, tgtZ - p.z);
        let dYaw = tYaw - p.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        const erraticDrag = ((anyLeftPopped ? -0.45 : 0) + (anyRightPopped ? 0.45 : 0)) * combatDt;
        p.yaw += dYaw * Math.min(1, combatDt * (p.enemyClass === 'rammer' ? 5.2 : 3.8)) + erraticDrag;

        const moveSpd = p.speed * speedBoost * (1 - tireCountPopped * 0.14);
        const vx = Math.sin(p.yaw) * moveSpd;
        const vz = Math.cos(p.yaw) * moveSpd;
        const nx = p.x + vx * combatDt;
        const nz = p.z + vz * combatDt;
        const col = resolveCityCollision(layout, nx, nz, 2.5, structuralBridge.collapsedIds);
        if (col.collided) {
          p.x = col.x; p.z = col.z;
          p.wpIdx = (p.wpIdx + 1) % route.length;
          fx?.spawnSparks(p.x, 0.75, p.z, col.nx, 0.4, col.nz, 5, 0xff8a2a, 8);
        } else {
          p.x = nx; p.z = nz;
        }

        // ── TANGIBLE SOLID CAR-VS-CAR COLLISION: Enemy vs Player (ZERO ghosting!) ──
        const dxPE = pos.x - p.x;
        const dzPE = pos.z - p.z;
        const distPE = Math.hypot(dxPE, dzPE);
        const minCarSep = 3.95; // solid bumper-to-bumper clearance
        if (distPE < minCarSep && distPE > 0.001 && Math.abs(pos.y - 0.65) < 2.2) {
          const nX = dxPE / distPE;
          const nZ = dzPE / distPE;
          const overlap = minCarSep - distPE;
          // Push enemy and player cleanly apart so cars NEVER pass through each other
          p.x -= nX * overlap * 0.58;
          p.z -= nZ * overlap * 0.58;
          body.setTranslation(
            { x: pos.x + nX * overlap * 0.42, y: pos.y, z: pos.z + nZ * overlap * 0.42 },
            true
          );
          const pVel = body.linvel();
          const relVn = (pVel.x - vx) * nX + (pVel.z - vz) * nZ;
          if (relVn < 0) {
            const jImp = Math.max(4.5, -relVn * 0.72) * mass;
            body.applyImpulse({ x: nX * jImp, y: mass * 0.35, z: nZ * jImp }, true);
            sim.cameraTrauma = Math.min(1, sim.cameraTrauma + Math.min(0.42, Math.abs(relVn) * 0.015));
            const hitX = (pos.x + p.x) * 0.5;
            const hitZ = (pos.z + p.z) * 0.5;
            fx?.spawnSparks(hitX, 0.78, hitZ, nX, 0.45, nZ, 12, 0xffaa33, 14);
            if (Math.abs(relVn) > 10) {
              audioEngine.playGuardrailHit(Math.min(1, Math.abs(relVn) / 36));
              if (p.ramCd <= 0 && Math.abs(relVn) > 14) {
                p.ramCd = 0.75;
                applyEnemyHit(p, hitX, 0.85, hitZ, Math.min(58, Math.abs(relVn) * 1.4), 'kinetic', -nX, -nZ);
              }
            }
          }
        }

        // ── TANGIBLE SOLID CAR-VS-CAR COLLISION: Enemy vs Enemy pairwise separation ──
        for (let j = 0; j < i; j++) {
          const o = patrols[j];
          if (!o || o.respawnTimer > 0 || o.dyingTimer > 0) continue;
          const ex = p.x - o.x;
          const ez = p.z - o.z;
          const ed = Math.hypot(ex, ez);
          const eMinSep = 3.85;
          if (ed < eMinSep && ed > 0.001) {
            const enX = ex / ed;
            const enZ = ez / ed;
            const eOver = (eMinSep - ed) * 0.5;
            p.x += enX * eOver;
            p.z += enZ * eOver;
            o.x -= enX * eOver;
            o.z -= enZ * eOver;
          }
        }

        p.wheelSpin += (moveSpd / 0.36) * combatDt;
        p.spinRef.current = p.wheelSpin;

        if (tireCountPopped > 0 && Math.random() < combatDt * 24) {
          const sx = p.x + (anyLeftPopped ? Math.cos(p.yaw) * 0.9 : -Math.cos(p.yaw) * 0.9);
          const sz = p.z + (anyLeftPopped ? -Math.sin(p.yaw) * 0.9 : Math.sin(p.yaw) * 0.9);
          fx?.spawnSparks(sx, 0.12, sz, -Math.sin(p.yaw), 0.35, -Math.cos(p.yaw), 2, 0xfff8dc, 9);
          const dProx = Math.max(0, 1 - distToPlayer / 55);
          if (dProx > maxRimGrind) maxRimGrind = dProx;
        }

        // Enemy Return Fire per archetype!
        p.fireTimer -= combatDt;
        const laserMesh = enemyLaserRefs.current[i];
        const maxRange = p.enemyClass === 'rocketeer' ? 110 : 95;
        if (distToPlayer < maxRange && distToPlayer > 12) {
          const dxP = pos.x - p.x;
          const dzP = pos.z - p.z;
          const dP = Math.max(0.1, Math.hypot(dxP, dzP));
          const losBlocked = raycastCityBuildings(layout, p.x, p.z, dxP / dP, dzP / dP, dP, structuralBridge.collapsedIds).hit;

          if (p.telegraphActive) {
            p.telegraphTimer -= combatDt;
            if (laserMesh) {
              if (losBlocked) {
                laserMesh.visible = false;
              } else {
                laserMesh.visible = true;
                _vA.set((p.x + pos.x) * 0.5, 1.15, (p.z + pos.z) * 0.5);
                _vB.set(dxP / dP, 0, dzP / dP);
                _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
                laserMesh.position.copy(_vA);
                laserMesh.quaternion.copy(_qA);
                const beamW = p.enemyClass === 'stalker' ? 0.085 : 0.04;
                laserMesh.scale.set(beamW, dP, beamW);
              }
            }
            if (p.telegraphTimer <= 0) {
              p.telegraphActive = false;
              if (laserMesh) laserMesh.visible = false;
              if (!losBlocked) {
                if (p.enemyClass === 'rocketeer') {
                  // Arcing red-smoke homing enemy missile!
                  const em = missilesRef.current[missileCursor.current];
                  missileCursor.current = (missileCursor.current + 1) % MISSILE_POOL;
                  em.active = true; em.isEnemy = true;
                  em.x = p.x; em.y = 1.9; em.z = p.z;
                  em.vx = (dxP / dP) * 28; em.vy = 11; em.vz = (dzP / dP) * 28;
                  em.targetIdx = -1;
                  em.targetX = pos.x; em.targetY = pos.y + 0.8; em.targetZ = pos.z;
                  em.age = 0; em.life = 3.2;
                  audioEngine.playMissileLaunch();
                } else if (p.enemyClass === 'stalker') {
                  // High-voltage Violet-Crimson laser/shock strike!
                  fx?.spawnLightningArc(p.x, 1.65, p.z, pos.x, pos.y + 0.85, pos.z, 0.25);
                  audioEngine.playShockArc(false);
                  applyPlayerHit(20 + sim.wave * 2, p.x, p.z, true);
                } else {
                  // Rapid kinetic burst
                  const tr = tracersRef.current[tracerCursor.current];
                  tracerCursor.current = (tracerCursor.current + 1) % TRACER_POOL;
                  tr.active = true; tr.isEnemy = true;
                  tr.damage = (p.enemyClass === 'rammer' ? 12 : 10) + Math.min(10, sim.wave);
                  tr.x = p.x; tr.y = 1.15; tr.z = p.z;
                  tr.vx = (dxP / dP) * 95; tr.vy = 0; tr.vz = (dzP / dP) * 95;
                  tr.life = 1.25;
                  audioEngine.playVulcanShot(true);
                }
              }
            }
          } else if (p.fireTimer <= 0 && !losBlocked) {
            p.fireTimer = p.enemyClass === 'scout' ? 1.9 + Math.random() : p.enemyClass === 'rocketeer' ? 3.8 + Math.random() * 1.2 : 2.8 + Math.random();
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
        const groundY = sampleMarbleDomeHeight(p.x, p.z);
        grp.position.set(p.x, Math.max(-0.2, groundY + 0.04 + dropY), p.z);
        grp.rotation.set(p.pitch, p.yaw, p.roll);
      }
      // Update Rocketeer pulsing amber ground target marker under active enemy missiles
      const rRing = rocketeerRingRefs.current[i];
      if (rRing) {
        if (p.enemyClass === 'rocketeer' && p.telegraphActive) {
          rRing.visible = true;
          rRing.position.set(pos.x, sampleMarbleDomeHeight(pos.x, pos.z) + 0.14, pos.z);
          const pulse = 1.0 + Math.sin(performance.now() * 0.025) * 0.25;
          rRing.scale.set(pulse, pulse, 1);
        } else {
          rRing.visible = false;
        }
      }
    }
    audioEngine.updateRimGrind(maxRimGrind);

    // Collect nearby magnetized green Nanite Repair Cores (+30 HP / +40 Shield!)
    if (fx) {
      const picked = fx.collectCoresNear(pos.x, pos.z, dt);
      if (picked > 0) {
        audioEngine.playCorePickup();
        sim.hp = Math.min(sim.maxHp, sim.hp + 30 * picked);
        sim.shield = Math.min(sim.maxShield, sim.shield + 40 * picked);
        sim.nitro = Math.min(1, sim.nitro + 0.35 * picked);
        pushCallout('NANITE REPAIR +30', 'cyan');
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
        const baseDist = mode === 'far' ? 9.2 : mode === 'hood' ? -0.35 : 6.6;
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
          const bCheck = raycastCityBuildings(layout, pivotX, pivotZ, armX, armZ, effectiveDist, structuralBridge.collapsedIds);
          if (bCheck.hit && bCheck.dist < effectiveDist) {
            effectiveDist = Math.max(1.8, bCheck.dist - 0.6);
          }
        }

        // Layer B: Damped multi-frequency directional camera trauma oscillator
        sim.traumaOscPhase += dt * 42;
        const tSq = sim.cameraTrauma * sim.cameraTrauma;
        const oscX = Math.sin(sim.traumaOscPhase * 1.13) * tSq * 0.28;
        const oscY = Math.cos(sim.traumaOscPhase * 1.71) * tSq * 0.24;
        const oscRoll = Math.sin(sim.traumaOscPhase * 0.91) * tSq * 0.048 + sim.traumaRoll;
        const backOff = sim.traumaBack;

        _vA.set(
          pivotX + armX * (effectiveDist + backOff) + oscX + sim.traumaX,
          Math.max(0.85, pivotY + armY * (effectiveDist + backOff) + (baseDist === 6.6 ? 0.6 : 0) + oscY + sim.traumaY),
          pivotZ + armZ * (effectiveDist + backOff)
        );
        sim.traumaX *= Math.exp(-16 * dt);
        sim.traumaY *= Math.exp(-16 * dt);
        sim.traumaBack *= Math.exp(-10 * dt);
        sim.traumaRoll *= Math.exp(-14 * dt);
        sim.traumaPitch *= Math.exp(-14 * dt);
        sim.fovKick *= Math.exp(-8 * dt);

        if (justEntered) camera.position.copy(_vA);
        else camera.position.lerp(_vA, 1 - Math.exp(-12 * dt));

        _vC.set(pivotX - armX * 26, pos.y + 1.05 + (pitchRad < 0.25 ? 0.5 : -armY * 8) + sim.traumaPitch * 12, pivotZ - armZ * 26);
        camera.lookAt(_vC);
        if (Math.abs(oscRoll) > 0.0005) camera.rotateZ(oscRoll);

        const spdInt = computeSpeedIntensity(sim.speedKmh, wantsBoost);
        speedBlurBridge.intensity = spdInt;
        speedBlurBridge.speedKmh = sim.speedKmh;
        speedBlurBridge.boostActive = wantsBoost;
        liveSpeedAnchorRef.current.x = pos.x;
        liveSpeedAnchorRef.current.y = pos.y;
        liveSpeedAnchorRef.current.z = pos.z;
        liveSpeedAnchorRef.current.yaw = pYaw;

        const targetFov = 58 + computeSpeedFovBoost(spdInt) + sim.fovKick;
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
      const bHit = raycastCityBuildings(layout, _rayOrigin.x, _rayOrigin.z, _rayDir.x, _rayDir.z, 150, structuralBridge.collapsedIds);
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
    if (activeWeapon !== sim.prevWeapon) {
      sim.prevWeapon = activeWeapon;
      sim.laserCharge = 0;
      audioEngine.playWeaponDeploy();
      triggerHaptic('weapon-morph', store.hapticsEnabled);
    }
    playerActiveWeaponRef.current = activeWeapon;
    const wantsFire = liveTouchInput.fire || keys.has('KeyF') || (store.autoFire && crosshairOnEnemy);

    // ── Cooldowns & Thermal Laser Overheat Gauge ──
    sim.vulcanCd = Math.max(0, sim.vulcanCd - dt);
    sim.missileCd = Math.max(0, sim.missileCd - dt);
    sim.shockCd = Math.max(0, sim.shockCd - dt);
    sim.muzzleFlashL = Math.max(0, sim.muzzleFlashL - dt * 11.5);
    sim.muzzleFlashR = Math.max(0, sim.muzzleFlashR - dt * 11.5);
    sim.missileRecoil = Math.max(0, sim.missileRecoil - dt * 4.5);
    sim.shockRecoil = Math.max(0, sim.shockRecoil - dt * 5.2);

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
      sim.barrelSpin += dt * 40;
    } else if (sim.barrelSpin > 0) {
      sim.barrelSpin += dt * 2.2;
    }

    playerTurretYawRef.current = sim.turretYaw;
    playerTurretPitchRef.current = sim.turretPitch;
    playerMuzzleFlashRef.current = sim.muzzleFlash;
    playerBarrelSpinRef.current = sim.barrelSpin;
    playerMissilePodRef.current = activeWeapon === 'missile' ? 0.16 : 0;
    muzzleFlashLRef.current = sim.muzzleFlashL;
    muzzleFlashRRef.current = sim.muzzleFlashR;
    missileRecoilRef.current = sim.missileRecoil;
    missileTubeUsedRef.current = sim.missileTubeUsed;
    shockRecoilRef.current = sim.shockRecoil;
    aimSightDistRef.current = Math.min(72, Math.hypot(_targetWorld.x - turretWorldX, _targetWorld.z - turretWorldZ));

    // Helper: Turret fire direction unit vector for Layer A physical recoil impulses
    const aimDx = _targetWorld.x - turretWorldX;
    const aimDy = _targetWorld.y - turretWorldY;
    const aimDz = _targetWorld.z - turretWorldZ;
    const aimLen = Math.max(0.1, Math.hypot(aimDx, aimDy, aimDz));
    const tFwdX = aimDx / aimLen;
    const tFwdY = aimDy / aimLen;
    const tFwdZ = aimDz / aimLen;

    // Helper: Check hit on any intact destructible Marble Dome pillar
    const checkMarblePillarHit = (hx: number, hy: number, hz: number, dmg: number, radius = 2.6): boolean => {
      const list = pillarsRef.current;
      for (let k = 0; k < list.length; k++) {
        const pl = list[k];
        if (pl.hp <= 0) continue;
        if (hy > pl.height + MARBLE_DOME.plinthHeight + 1.5) continue;
        if (Math.hypot(hx - pl.x, hz - pl.z) < pl.radius + radius) {
          pl.hp = Math.max(0, pl.hp - dmg);
          const upRes = unifiedDestructionEngine.damagePalacePillar(k, dmg);
          if (upRes.warningStarted) {
            pushCallout('DOME COLLAPSE IN 3S', 'red');
            audioEngine.playBuildingGroan();
          }
          if (upRes.chandelierDropped !== null) {
            pushCallout('CHANDELIER DROPPING', 'amber');
          }
          fx?.spawnMarbleDust(pl.x, Math.max(2.2, hy), pl.z, 9);
          if (pl.hp <= 0) {
            fx?.spawnMarbleDust(pl.x, 7.5, pl.z, 22);
            fx?.spawnExplosion(pl.x, 5.5, pl.z, 0.9);
            triggerHaptic('building-collapse', store.hapticsEnabled);
            pushCallout('PILLAR SHATTERED', 'white');
          }
          return true;
        }
      }
      return false;
    };

    // Live falling debris impact damage + Palace 92m Super-Dome vertical crush damage
    if (physicsActive) {
      const pDebHit = debrisDamageSystem.evaluateVehicleHit(pos.x, pos.y + 0.7, pos.z, lv.x, lv.y, lv.z, 2.2);
      if (pDebHit.totalDamage > 0) {
        applyPlayerHit(pDebHit.totalDamage * dt * 8.0, pos.x, pos.z, pDebHit.totalDamage > 35);
      }
      const pState = unifiedDestructionEngine.palace;
      if (pState.domeCollapsing && Math.abs(pState.domeDropY) > 16) {
        if (Math.hypot(pos.x, pos.z) < MARBLE_DOME.domeRadius) {
          applyPlayerHit(computeCrushDamage(true, sim.hp + sim.shield, dt), pos.x, pos.z, true);
        }
        for (let pi = 0; pi < patrols.length; pi++) {
          const ep = patrols[pi];
          if (ep.respawnTimer > 0 || ep.dyingTimer > 0) continue;
          if (Math.hypot(ep.x, ep.z) < MARBLE_DOME.domeRadius) {
            ep.hp = Math.max(0, ep.hp - computeCrushDamage(false, ep.hp, dt));
            if (ep.hp <= 0) {
              ep.dyingTimer = 1.6;
              fx?.spawnExplosion(ep.x, ep.y + 0.9, ep.z, 1.25);
            }
          }
        }
      }
      for (let pi = 0; pi < patrols.length; pi++) {
        const ep = patrols[pi];
        if (ep.respawnTimer > 0 || ep.dyingTimer > 0) continue;
        const eDeb = debrisDamageSystem.evaluateVehicleHit(ep.x, ep.y + 0.7, ep.z, ep.vx, ep.vy, ep.vz, 2.1);
        if (eDeb.totalDamage > 0) {
          applyEnemyHit(ep, ep.x, ep.y + 0.8, ep.z, eDeb.totalDamage * dt * 6.0, 'kinetic', 0, 0);
        }
      }
    }

    // ── SLOT 1: VULCAN (Twin alternating barrels, rapid chatter recoil + Layer C haptics) ──
    if (physicsActive && wantsFire && activeWeapon === 'vulcan' && sim.vulcanCd <= 0) {
      sim.vulcanCd = VULCAN_FIRE_INTERVAL;
      sim.muzzleFlash = 1.0;
      sim.muzzleToggle = 1 - sim.muzzleToggle;
      if (sim.muzzleToggle === 0) sim.muzzleFlashL = 1.0;
      else sim.muzzleFlashR = 1.0;
      const side = sim.muzzleToggle === 0 ? 0.24 : -0.24;
      const mx = turretWorldX + chassisRight.x * side + tFwdX * 0.45;
      const my = turretWorldY + 0.04;
      const mz = turretWorldZ + chassisRight.z * side + tFwdZ * 0.45;

      const spreadRad = (VULCAN_SPREAD_DEG * Math.PI) / 180;
      const mWorld = sim.muzzleToggle === 0 ? leftMuzzleWorldRef.current : rightMuzzleWorldRef.current;
      const useMuzzleWorld = mWorld.lengthSq() > 0.01;
      const bOx = useMuzzleWorld ? mWorld.x : mx;
      const bOy = useMuzzleWorld ? mWorld.y : my;
      const bOz = useMuzzleWorld ? mWorld.z : mz;
      const dx = tFwdX + (Math.random() - 0.5) * spreadRad;
      const dy = tFwdY + (Math.random() - 0.5) * spreadRad;
      const dz = tFwdZ + (Math.random() - 0.5) * spreadRad;

      const tr = tracersRef.current[tracerCursor.current];
      tracerCursor.current = (tracerCursor.current + 1) % TRACER_POOL;
      tr.active = true; tr.isEnemy = false; tr.damage = 12;
      tr.x = bOx; tr.y = bOy; tr.z = bOz;
      const spd = VULCAN_SPRING.tracerSpeed;
      tr.vx = dx * spd;
      tr.vy = dy * spd;
      tr.vz = dz * spd;
      tr.life = 1.05;

      // Spawn shared bright white-core amber-halo tracer bolt + eject spinning brass shell casing
      sharedBallisticsRef.current?.spawnTracer(bOx, bOy, bOz, dx, dy, dz, VULCAN_SPRING.tracerSpeed, 'amber');
      const br = breechWorldRef.current;
      sharedBallisticsRef.current?.spawnShell(
        br.lengthSq() > 0.01 ? br.x : turretWorldX,
        br.lengthSq() > 0.01 ? br.y : turretWorldY + 0.08,
        br.lengthSq() > 0.01 ? br.z : turretWorldZ,
        chassisRight.x,
        chassisRight.z,
        sim.muzzleToggle === 0 ? 1 : -1
      );

      // Layer A: Subtle physical chassis micro-recoil opposite muzzle vector
      body.applyImpulse({ x: -tFwdX * mass * 0.22, y: 0, z: -tFwdZ * mass * 0.22 }, true);
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * mass * 0.05, y: 0, z: side * mass * 0.08 }, true);
      sim.traumaY += 0.022;
      sim.traumaPitch += 0.008;
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.065);
      triggerHaptic('vulcan-shot', store.hapticsEnabled);
      audioEngine.playVulcanShot(false);
      if (Math.random() < 0.45) audioEngine.playBrassShell();
    }

    // Build active patrol HullBox array once per frame for strict beam & swept projectile hit-lock!
    _activePatrolHulls.length = 0;
    for (let i = 0; i < PATROL_COUNT; i++) {
      const p = patrols[i];
      if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
      const h = _patrolHullPool[i];
      h.id = i;
      h.x = p.x;
      h.y = p.y;
      h.z = p.z;
      h.yaw = p.yaw;
      h.scale = ENEMY_CLASS_SPECS[p.enemyClass].scale;
      _activePatrolHulls.push(h);
    }
    _playerHullScratch.x = pos.x;
    _playerHullScratch.y = pos.y;
    _playerHullScratch.z = pos.z;
    _playerHullScratch.yaw = pYaw;

    // ── SLOT 2: CUBOID RAILGUN (Shared 4-Tier Thermal-Plasma Helix-Vortex Laser w/ Strict Hit-Lock!) ──
    sim.railDischargeTimer = Math.max(0, sim.railDischargeTimer - dt);
    const chargingLaser = physicsActive && wantsFire && activeWeapon === 'laser' && thermalStep.canFire;
    const rgM = railgunMuzzleWorldRef.current;
    const rgOx = rgM.lengthSq() > 0.01 ? rgM.x : turretWorldX;
    const rgOy = rgM.lengthSq() > 0.01 ? rgM.y : turretWorldY + 0.04;
    const rgOz = rgM.lengthSq() > 0.01 ? rgM.z : turretWorldZ;
    const sl = sharedLaserRef.current;
    const aimDistEnv = Math.hypot(_targetWorld.x - rgOx, _targetWorld.y - rgOy, _targetWorld.z - rgOz);
    const laserHit = clampBeamToVehicles(
      rgOx, rgOy, rgOz,
      _targetWorld.x - rgOx, _targetWorld.y - rgOy, _targetWorld.z - rgOz,
      Math.max(12, Math.min(120, aimDistEnv)),
      _activePatrolHulls,
      aimDistEnv
    );

    if (chargingLaser) {
      if (!sim.laserWasActive) {
        audioEngine.playLaserPowerUp();
      }
      sim.laserCharge = Math.min(1.0, sim.laserCharge + dt / 0.85);
      laserChargeRef.current = sim.laserCharge;
      if (sim.laserCharge > 0.25) triggerHaptic('laser-charge-tick', store.hapticsEnabled);
      sl.active = true;
      sl.firing = true;
      sl.chargeIntensity = sim.laserCharge;
      sl.origin[0] = rgOx; sl.origin[1] = rgOy; sl.origin[2] = rgOz;
      sl.target[0] = laserHit.hitX; sl.target[1] = laserHit.hitY; sl.target[2] = laserHit.hitZ;
    } else if (sim.laserWasActive && sim.laserCharge >= 0.20) {
      const c = sim.laserCharge;
      const tier = getLaserTierSpec(c);
      const blastDmg = 45 + c * 95;
      sim.railDischargeTimer = 0.28;
      sim.railBeamX0 = rgOx; sim.railBeamY0 = rgOy; sim.railBeamZ0 = rgOz;
      sim.railBeamX1 = laserHit.hitX; sim.railBeamY1 = laserHit.hitY; sim.railBeamZ1 = laserHit.hitZ;
      sim.laserCharge = 0;
      laserChargeRef.current = c;

      const recoilStrength = (8.5 + c * 14.5) * mass;
      body.applyImpulse({ x: -tFwdX * recoilStrength, y: -tFwdY * recoilStrength * 0.45, z: -tFwdZ * recoilStrength }, true);
      body.applyTorqueImpulse({ x: -mass * (1.2 + c * 2.0), y: 0, z: 0 }, true);

      sim.hitstopTimer = Math.max(sim.hitstopTimer, c > 0.7 ? 0.06 : 0.03);
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (tier.tier === 4 ? LASER_HELIX_SPEC.muzzleTrauma : 0.55 + c * 0.35));
      sim.traumaBack = Math.min(0.9, sim.traumaBack + 0.38 + c * 0.38);
      sim.fovKick = Math.min(9, sim.fovKick + 3.5 + c * 4.5);
      triggerHaptic('railgun-blast', store.hapticsEnabled);
      audioEngine.playExplosion(true);

      // Snap pooled combat muzzle & impact lights + 14 normal-aligned sparks right on hitPoint!
      muzzleLightTimerRef.current = IMPACT_LIGHT_FLASH_S;
      if (muzzleActionLightRef.current) {
        muzzleActionLightRef.current.position.set(rgOx, rgOy, rgOz);
        muzzleActionLightRef.current.color.set('#38e8ff');
        muzzleActionLightRef.current.intensity = 18;
      }
      impactLightPeakRef.current = 26;
      impactLightTimerRef.current = IMPACT_LIGHT_DECAY_S;
      if (impactBlastLightRef.current) {
        impactBlastLightRef.current.position.set(laserHit.hitX + laserHit.normalX * 0.4, laserHit.hitY + 0.3, laserHit.hitZ + laserHit.normalZ * 0.4);
        impactBlastLightRef.current.color.set('#38e8ff');
        impactBlastLightRef.current.intensity = 26;
      }

      sl.active = true;
      sl.firing = true;
      sl.chargeIntensity = c;
      sl.origin[0] = sim.railBeamX0; sl.origin[1] = sim.railBeamY0; sl.origin[2] = sim.railBeamZ0;
      sl.target[0] = sim.railBeamX1; sl.target[1] = sim.railBeamY1; sl.target[2] = sim.railBeamZ1;
      fx?.spawnExplosion(laserHit.hitX, Math.max(0.7, laserHit.hitY), laserHit.hitZ, 0.9 + c * 0.65);
      fx?.spawnSparks(laserHit.hitX, laserHit.hitY, laserHit.hitZ, laserHit.normalX, laserHit.normalY + 0.4, laserHit.normalZ, IMPACT_SPARK_COUNT, 0x7deeff, 14);

      if (laserHit.targetId >= 0) {
        const hitPatrol = patrols[laserHit.targetId];
        if (hitPatrol) {
          applyEnemyHit(hitPatrol, laserHit.hitX, laserHit.hitY, laserHit.hitZ, blastDmg, 'thermal', tFwdX, tFwdZ);
        }
      } else if (assistedIdx >= 0) {
        applyEnemyHit(patrols[assistedIdx], laserHit.hitX, Math.max(0.6, laserHit.hitY), laserHit.hitZ, blastDmg, 'thermal', tFwdX, tFwdZ);
      } else if (!checkMarblePillarHit(laserHit.hitX, laserHit.hitY, laserHit.hitZ, blastDmg, 3.4) && aimBuildingId) {
        fx?.damageBuilding(aimBuildingId, 'thermal', laserHit.hitX, laserHit.hitY, laserHit.hitZ);
        const sHit = structuralBridge.api?.hitBuilding(aimBuildingId, laserHit.hitX, laserHit.hitY, laserHit.hitZ, 'thermal', 38 + c * 42);
        if (sHit && sHit.stage === 'SHAKING_TILT') {
          audioEngine.playBuildingGroan();
          pushCallout('STRUCTURE FAILING', 'amber');
        } else if (sHit && sHit.stage === 'COLLAPSED') {
          audioEngine.playBuildingCollapse();
          pushCallout(sHit.collapseKind === 'topple' ? 'TOWER TOPPLING' : 'PANCAKE COLLAPSE', 'amber');
        }
      }
      const flipLaser = computeWeaponFlipBlast({
        carPos: { x: pos.x, y: pos.y, z: pos.z },
        carUpDot: chassisUp.y,
        carRight: { x: chassisRight.x, y: chassisRight.y, z: chassisRight.z },
        muzzlePos: { x: rgOx, y: rgOy, z: rgOz },
        hitPoint: { x: laserHit.hitX, y: laserHit.hitY, z: laserHit.hitZ },
        hitNormal: { x: laserHit.normalX, y: laserHit.normalY, z: laserHit.normalZ },
        hitDist: Math.hypot(laserHit.hitX - pos.x, laserHit.hitY - pos.y, laserHit.hitZ - pos.z),
        floorY: 0,
        weaponKind: 'laser',
        laserTier: Math.max(1, Math.min(4, tier.tier)) as 1 | 2 | 3 | 4,
      });
      if (flipLaser.triggered) {
        body.applyImpulse({ x: flipLaser.lateralPushX * mass, y: flipLaser.impulseY * mass, z: flipLaser.lateralPushZ * mass }, true);
        body.applyTorqueImpulse({ x: flipLaser.torquePitch * mass * 0.4, y: 0, z: flipLaser.torqueRoll * mass * 0.4 }, true);
      }
      if (c > 0.85) {
        highlightReelRecorder.tagEvent('TIER4_BLUE_LASER');
        pushCallout('TIER 4 VORTEX BLAST', 'amber');
      }
    } else if (sim.railDischargeTimer > 0) {
      sl.active = true;
      sl.firing = true;
      sl.origin[0] = sim.railBeamX0; sl.origin[1] = sim.railBeamY0; sl.origin[2] = sim.railBeamZ0;
      sl.target[0] = sim.railBeamX1; sl.target[1] = sim.railBeamY1; sl.target[2] = sim.railBeamZ1;
    } else {
      sim.laserCharge = Math.max(0, sim.laserCharge - dt * 2.5);
      laserChargeRef.current = sim.laserCharge;
      sl.active = false;
      sl.firing = false;
      sl.chargeIntensity = 0;
    }
    fx?.setThermalBeam(false, 0, 0, 0, 0, 0, 0);
    sim.laserWasActive = chargingLaser;
    laserFiringRef.current = chargingLaser || sim.railDischargeTimer > 0;
    audioEngine.updateThermalLaser(chargingLaser, assistedIdx >= 0);

    // ── SLOT 3: 6-TUBE ROCKET LAUNCHER + 4-PART ROBOTIC RELOAD ARM (Shared Single-Source-of-Truth) ──
    const rState = rocketLauncherStateRef.current;
    const rStep = stepRocketLauncher(rState, dt);
    if (rStep.clunkPairIndex >= 0) {
      audioEngine.playReloadClunk();
      if (store.hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(ROCKET_RELOAD_CLUNK_HAPTIC_MS); } catch { /* ignore */ }
      }
      if (rStep.finishedReload) {
        pushCallout('BATTERY RELOADED', 'cyan');
      }
    }
    sim.missileTubeUsed = 6 - rState.ammo;
    // Drain any queued 25ms staggered Overdrive rockets with individual kicks & exhaust smoke
    const odQueue = overdriveQueueRef.current;
    if (odQueue.length > 0) {
      overdriveElapsedRef.current += dt;
      while (odQueue.length > 0 && overdriveElapsedRef.current >= odQueue[0].fireAtS) {
        const item = odQueue.shift()!;
        const off = ROCKET_TUBE_LOCAL_OFFSETS[item.tube];
        const m = missilesRef.current[missileCursor.current];
        missileCursor.current = (missileCursor.current + 1) % MISSILE_POOL;
        m.active = true; m.isEnemy = false;
        m.x = pos.x + chassisRight.x * off[0] - chassisFwd.x * 0.95;
        m.y = pos.y + 1.56 + off[1];
        m.z = pos.z + chassisRight.z * off[0] - chassisFwd.z * 0.95;
        m.vx = chassisRight.x * off[0] * 10 + chassisFwd.x * 96;
        m.vy = 5.2 + off[1] * 6;
        m.vz = chassisRight.z * off[0] * 10 + chassisFwd.z * 96;
        m.targetIdx = item.targetIdx;
        m.targetX = item.targetX; m.targetY = item.targetY; m.targetZ = item.targetZ;
        m.age = 0; m.life = 2.8;
        sim.missileRecoil = 1.0;
        body.applyImpulse({ x: -chassisFwd.x * mass * 1.4, y: -mass * 0.72, z: -chassisFwd.z * mass * 1.4 }, true);
        fx?.spawnFireSmoke(pos.x - chassisFwd.x * 2.15, pos.y + 1.35, pos.z - chassisFwd.z * 2.15, 5, true);
        audioEngine.playMissileLaunch();
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.24);
      }
    }

    if (physicsActive && wantsFire && activeWeapon === 'missile') {
      missileHoldSecRef.current += dt;
      const isOverdriveHold = missileHoldSecRef.current >= ROCKET_OVERDRIVE_HOLD_S && rState.ammo > 2;
      rocketOverdriveRef.current = isOverdriveHold;
      const salvo = isOverdriveHold ? fireAllSixRockets(rState) : fireRocketSalvo(rState);
      if (salvo.fired) {
        if (isOverdriveHold) {
          missileHoldSecRef.current = 0;
          overdriveElapsedRef.current = 0;
          pushCallout('OVERDRIVE 6-SALVO', 'amber');
          const sched = computeOverdriveLaunchSchedule(salvo.tubes);
          for (let si = 0; si < sched.length; si++) {
            odQueue.push({
              tube: sched[si].tube,
              fireAtS: sched[si].delayS,
              targetIdx: softLockIdx,
              targetX: _targetWorld.x,
              targetY: _targetWorld.y,
              targetZ: _targetWorld.z,
            });
          }
          sim.fovKick = Math.min(12, sim.fovKick + 6.5);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + ROCKET_OVERDRIVE_TRAUMA * 0.5);
          if (store.hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate(ROCKET_LAUNCH_HAPTIC_MS); } catch { /* ignore */ }
          }
          triggerHaptic('missile-launch', store.hapticsEnabled);
          highlightReelRecorder.tagEvent('ROCKET_SALVO');
        } else {
          for (let si = 0; si < salvo.tubes.length; si++) {
            const tubeIdx = salvo.tubes[si];
            const off = ROCKET_TUBE_LOCAL_OFFSETS[tubeIdx];
            const m = missilesRef.current[missileCursor.current];
            missileCursor.current = (missileCursor.current + 1) % MISSILE_POOL;
            m.active = true; m.isEnemy = false;
            m.x = pos.x + chassisRight.x * off[0] - chassisFwd.x * 0.95;
            m.y = pos.y + 1.56 + off[1];
            m.z = pos.z + chassisRight.z * off[0] - chassisFwd.z * 0.95;
            m.vx = chassisRight.x * off[0] * 10 + chassisFwd.x * 96;
            m.vy = 5.2 + off[1] * 6;
            m.vz = chassisRight.z * off[0] * 10 + chassisFwd.z * 96;
            m.targetIdx = softLockIdx;
            m.targetX = _targetWorld.x;
            m.targetY = _targetWorld.y;
            m.targetZ = _targetWorld.z;
            m.age = 0;
            m.life = 2.8;
          }
          body.applyImpulse({ x: -chassisFwd.x * mass * 3.8, y: -mass * 2.2, z: -chassisFwd.z * mass * 3.8 }, true);
          body.applyTorqueImpulse({ x: mass * 2.6, y: 0, z: 0 }, true);
          recoilChassisPitchRef.current = -0.145;
          sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.048);
          sim.traumaBack = Math.min(1.0, sim.traumaBack + 0.36);
          sim.fovKick = Math.min(12, sim.fovKick + 3.8);
          if (store.hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate(ROCKET_LAUNCH_HAPTIC_MS); } catch { /* ignore */ }
          }
          triggerHaptic('missile-launch', store.hapticsEnabled);
          fx?.spawnFireSmoke(pos.x - chassisFwd.x * 2.15, pos.y + 1.35, pos.z - chassisFwd.z * 2.15, 8, true);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + ROCKET_LAUNCH_TRAUMA);
          audioEngine.playMissileLaunch();
          highlightReelRecorder.tagEvent('ROCKET_SALVO');
        }
        sim.missileCd = salvo.triggeredReload ? 2.4 : 0.52;
        sim.missileRecoil = 1.0;
      }
    } else {
      missileHoldSecRef.current = 0;
      rocketOverdriveRef.current = false;
    }

    // ── SLOT 4: SHOCK (Dual side-fender prongs + lateral shudder recoil) ──
    if (physicsActive && wantsFire && activeWeapon === 'shock' && sim.shockCd <= 0) {
      sim.shockCd = SHOCK_FIRE_INTERVAL;
      sim.shockRecoil = 1.0;
      const hx = _targetWorld.x;
      const hy = _targetWorld.y;
      const hz = _targetWorld.z;

      const prongLX = pos.x + chassisRight.x * 1.38 + chassisFwd.x * 0.25;
      const prongLY = pos.y + 0.88;
      const prongLZ = pos.z + chassisRight.z * 1.38 + chassisFwd.z * 0.25;
      const prongRX = pos.x - chassisRight.x * 1.38 + chassisFwd.x * 0.25;
      const prongRY = pos.y + 0.88;
      const prongRZ = pos.z - chassisRight.z * 1.38 + chassisFwd.z * 0.25;

      fx?.spawnLightningArc(prongLX, prongLY, prongLZ, hx, hy, hz, 0.24);
      fx?.spawnLightningArc(prongRX, prongRY, prongRZ, hx, hy, hz, 0.24);
      audioEngine.playShockArc(false);
      // Layer A/B/C: Lateral/rearward shudder opposite twin prongs
      body.applyImpulse({ x: -tFwdX * mass * 1.4, y: 0, z: -tFwdZ * mass * 1.4 }, true);
      body.applyTorqueImpulse({ x: 0, y: 0, z: (Math.random() > 0.5 ? 1 : -1) * mass * 1.1 }, true);
      sim.traumaRoll += (Math.random() > 0.5 ? 1 : -1) * 0.032;
      sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.35);
      triggerHaptic('heavy-impact', store.hapticsEnabled);

      let directHitId: number | null = null;
      if (assistedIdx >= 0) {
        const tgt = patrols[assistedIdx];
        directHitId = tgt.id;
        applyEnemyHit(tgt, tgt.x, 1.0, tgt.z, 28, 'shock', tFwdX, tFwdZ);
      } else if (!checkMarblePillarHit(hx, hy, hz, 32, 3.0) && aimBuildingId) {
        fx?.damageBuilding(aimBuildingId, 'blackout', hx, hy, hz);
        audioEngine.playBuildingBlackout();
        pushCallout('BLACKOUT CHAIN', 'cyan');
      } else {
        fx?.spawnSparks(hx, 0.15, hz, 0, 1, 0, 12, 0x7dd3fc, 10);
      }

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
        applyEnemyHit(cp, cp.x, 1.0, cp.z, 20, 'shock', 0, 0);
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
          Math.hypot(nx - tr.x, nz - tr.z) + 0.35,
          structuralBridge.collapsedIds
        );
        if (bHit.hit || ny <= 0.05 || tr.life <= 0) {
          if (bHit.hit && !tr.isEnemy && bHit.buildingId) {
            fx?.damageBuilding(bHit.buildingId, 'glass', nx, Math.max(1.5, ny), nz);
            structuralBridge.api?.hitBuilding(bHit.buildingId, nx, Math.max(1.5, ny), nz, 'vulcan', 4);
            audioEngine.playGlassShatter();
            if (Math.random() < 0.2) pushCallout('GLASS BREACH', 'white');
          } else if (bHit.hit) {
            fx?.spawnSparks(nx, Math.max(0.5, ny), nz, 0, 0.5, 0, 6, 0xff9d2e, 8);
          }
          tr.active = false;
          continue;
        }

        if (tr.isEnemy) {
          const pHit = intersectSegmentWithHull(tr.x, tr.y, tr.z, nx, ny, nz, _playerHullScratch);
          if (pHit) {
            tr.active = false;
            applyPlayerHit(tr.damage || 10, pHit.hitX, pHit.hitZ, false);
            continue;
          }
        } else {
          if (checkMarblePillarHit(nx, ny, nz, 12, 0.8)) {
            tr.active = false;
            continue;
          }
          const eHit = findNearestSweptHullHit(tr.x, tr.y, tr.z, nx, ny, nz, _activePatrolHulls);
          if (eHit) {
            const p = patrols[eHit.targetId];
            if (p) {
              fx?.spawnSparks(eHit.hitX, eHit.hitY, eHit.hitZ, eHit.normalX, eHit.normalY + 0.35, eHit.normalZ, IMPACT_SPARK_COUNT, 0xffb347, 12);
              impactLightPeakRef.current = 18;
              impactLightTimerRef.current = IMPACT_LIGHT_FLASH_S;
              if (impactBlastLightRef.current) {
                impactBlastLightRef.current.position.set(eHit.hitX + eHit.normalX * 0.35, eHit.hitY + 0.25, eHit.hitZ + eHit.normalZ * 0.35);
                impactBlastLightRef.current.color.set('#ffaa44');
                impactBlastLightRef.current.intensity = 18;
              }
              applyEnemyHit(p, eHit.hitX, eHit.hitY, eHit.hitZ, 12, 'kinetic', tr.vx / 175, tr.vz / 175);
            }
            tr.active = false;
            continue;
          }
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

        // Track soft-locked enemy car OR player (if enemy rocketeer missile)
        if (m.isEnemy) {
          m.targetX = pos.x; m.targetY = pos.y + 0.8; m.targetZ = pos.z;
        } else if (m.targetIdx >= 0) {
          const tp = patrols[m.targetIdx];
          if (tp && tp.respawnTimer <= 0 && tp.dyingTimer <= 0) {
            m.targetX = tp.x; m.targetY = 0.9; m.targetZ = tp.z;
          }
        }
        if (m.age > 0.05) {
          const dx = m.targetX - m.x;
          const dy = m.targetY - m.y;
          const dz = m.targetZ - m.z;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          const spd = m.isEnemy ? 85 : 195;
          const steer = Math.min(1, combatDt * (m.isEnemy ? 5.2 : 11.5));
          m.vx += ((dx / len) * spd - m.vx) * steer;
          m.vy += ((dy / len) * spd - m.vy) * steer;
          m.vz += ((dz / len) * spd - m.vz) * steer;
        }

        const nx = m.x + m.vx * combatDt;
        const ny = m.y + m.vy * combatDt;
        const nz = m.z + m.vz * combatDt;
        // Continuous fiery rocket exhaust smoke & flame trail
        fx?.spawnFireSmoke(m.x, m.y, m.z, m.isEnemy ? 1 : 2, true);

        const spdNow = Math.max(1, Math.hypot(m.vx, m.vz));
        const bHit = raycastCityBuildings(layout, m.x, m.z, m.vx / spdNow, m.vz / spdNow, Math.hypot(nx - m.x, nz - m.z) + 0.6, structuralBridge.collapsedIds);
        let detX = nx; let detY = ny; let detZ = nz;
        let hitCar = false;
        let hitPlayer = false;
        if (m.isEnemy) {
          const mpHit = intersectSegmentWithHull(m.x, m.y, m.z, nx, ny, nz, _playerHullScratch, 0.55);
          if (mpHit) {
            hitPlayer = true;
            detX = mpHit.hitX; detY = mpHit.hitY; detZ = mpHit.hitZ;
          }
        } else {
          const meHit = findNearestSweptHullHit(m.x, m.y, m.z, nx, ny, nz, _activePatrolHulls, 0.65);
          if (meHit) {
            hitCar = true;
            detX = meHit.hitX; detY = meHit.hitY; detZ = meHit.hitZ;
          }
        }

        if (hitCar || hitPlayer || bHit.hit || ny < 0.2 || m.life <= 0) {
          m.active = false;
          // High-explosive multi-stage fireball + intense blast light flash + shockwave punch!
          fx?.spawnExplosion(detX, Math.max(0.8, detY), detZ, m.isEnemy ? 1.15 : 1.75);
          fx?.spawnSparks(detX, Math.max(0.8, detY), detZ, 0, 1.0, 0, m.isEnemy ? 16 : 28, 0xffb347, 22);
          impactLightPeakRef.current = m.isEnemy ? 26 : 42;
          impactLightTimerRef.current = IMPACT_LIGHT_DECAY_S * 1.25;
          if (impactBlastLightRef.current) {
            impactBlastLightRef.current.position.set(detX, Math.max(1.2, detY + 0.5), detZ);
            impactBlastLightRef.current.color.set('#ff8822');
            impactBlastLightRef.current.intensity = m.isEnemy ? 26 : 42;
          }
          audioEngine.playExplosion(true);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (m.isEnemy ? 0.65 : 0.85));
          if (!m.isEnemy) {
            const flipM = computeWeaponFlipBlast({
              carPos: { x: pos.x, y: pos.y, z: pos.z },
              carUpDot: chassisUp.y,
              carRight: { x: chassisRight.x, y: chassisRight.y, z: chassisRight.z },
              muzzlePos: { x: pos.x, y: pos.y + 1.4, z: pos.z },
              hitPoint: { x: detX, y: Math.max(0, detY), z: detZ },
              hitNormal: { x: 0, y: 1, z: 0 },
              hitDist: Math.hypot(detX - pos.x, detY - pos.y, detZ - pos.z),
              floorY: 0,
              weaponKind: 'missile',
            });
            if (flipM.triggered) {
              body.applyImpulse({ x: flipM.lateralPushX * mass, y: flipM.impulseY * mass * 0.45, z: flipM.lateralPushZ * mass }, true);
              body.applyTorqueImpulse({ x: flipM.torquePitch * mass * 0.35, y: 0, z: flipM.torqueRoll * mass * 0.35 }, true);
            }
          }
          if (bHit.hit && bHit.buildingId) {
            fx?.damageBuilding(bHit.buildingId, 'blast', detX, Math.max(2.0, detY), detZ);
            const sHit = structuralBridge.api?.hitBuilding(bHit.buildingId, detX, Math.max(2.0, detY), detZ, 'blast', 88);
            if (sHit && sHit.stage === 'SHAKING_TILT') {
              audioEngine.playBuildingGroan();
              pushCallout('STRUCTURE FAILING', 'amber');
            } else if (sHit && sHit.stage === 'COLLAPSED') {
              audioEngine.playBuildingCollapse();
              pushCallout(sHit.collapseKind === 'topple' ? 'TOWER TOPPLING' : 'PANCAKE COLLAPSE', 'amber');
            }
          }
          if (m.isEnemy) {
            const dPlayer = Math.hypot(pos.x - detX, pos.z - detZ);
            if (dPlayer < 12) {
              applyPlayerHit((28 + sim.wave * 2) * (1 - dPlayer / 15), detX, detZ, true);
            }
          } else {
            checkMarblePillarHit(detX, detY, detZ, 110, 7.5);
            for (let j = 0; j < PATROL_COUNT; j++) {
              const p = patrols[j];
              if (p.respawnTimer > 0 || p.dyingTimer > 0) continue;
              const d = Math.hypot(p.x - detX, p.z - detZ);
              if (d < 19) {
                const bdx = (p.x - detX) / Math.max(0.5, d);
                const bdz = (p.z - detZ) / Math.max(0.5, d);
                applyEnemyHit(p, p.x, 1.0, p.z, 115 * (1 - d / 22), 'blast', bdx, bdz);
              }
            }
          }
          continue;
        }

        m.x = nx; m.y = ny; m.z = nz;
        _vA.set(m.x, m.y, m.z);
        _vB.set(m.vx, m.vy, m.vz).normalize();
        _qA.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _vB);
        _scale.set(0.20, 1.38, 0.20);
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
      t.wave = sim.wave;
      t.hitDirAngle = sim.hitDirAngle;
      t.hitFlashAlpha = sim.hitFlashAlpha;
      t.shieldBreakFlash = sim.shieldBreakFlash;
      t.districtName = distInfo.name;
      t.districtId = distInfo.id;
      t.playerX = pos.x;
      t.playerZ = pos.z;
      t.playerYaw = pYaw;
      t.crosshairOnEnemy = crosshairOnEnemy;
      t.thermalHeat = sim.thermalHeat;
      t.thermalOverheated = sim.thermalOverheated;
      t.laserCharge = sim.laserCharge;
      t.airtimeSec = sim.airtimeSec;
      t.inLoop = sim.inLoop;
      t.missileCooldown = Math.min(1, rocketLauncherStateRef.current.reloading ? (2.4 - rocketLauncherStateRef.current.reloadElapsed) / 2.4 : sim.missileCd / MISSILE_RELOAD_SECONDS);
      t.rocketAmmo = rocketLauncherStateRef.current.ammo;
      t.rocketReloading = rocketLauncherStateRef.current.reloading;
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
        blips.push({ x: p.x, z: p.z, kind: p.enemyClass === 'stalker' ? 'boss' : 'minion' });
        const dist = Math.hypot(p.x - pos.x, p.z - pos.z);
        if (dist > 110) continue;
        const spec = ENEMY_CLASS_SPECS[p.enemyClass];
        _proj.set(p.x, 2.35, p.z).project(camera);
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
              label: `${spec.label} L${p.level}`,
              enemyClass: p.enemyClass,
              accentHex: spec.accentHex,
              isBoss: p.enemyClass === 'stalker',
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

    // 30 Hz zero-overhead Highlight Reel Recorder state ring-buffer
    if (highlightReelRecorder.isCapturing()) {
      const driftDegLive = Math.abs(Math.atan2(latVel, Math.max(2, Math.abs(fwdVel))) * (180 / Math.PI));
      if (driftDegLive > 18 && !prevDriftTaggedRef.current) {
        prevDriftTaggedRef.current = true;
        highlightReelRecorder.tagEvent('BIG_DRIFT');
      } else if (driftDegLive < 10) {
        prevDriftTaggedRef.current = false;
      }
      if (sim.airtimeSec > 0.45 && !prevAirborneTaggedRef.current) {
        prevAirborneTaggedRef.current = true;
        highlightReelRecorder.tagEvent('STUNT_AIRTIME');
      } else if (sim.airtimeSec < 0.1) {
        prevAirborneTaggedRef.current = false;
      }
      highlightReelRecorder.recordTick(dt, (t, tags) => ({
        t,
        heroX: pos.x,
        heroY: pos.y,
        heroZ: pos.z,
        heroPitch: 0,
        heroYaw: pYaw,
        heroRoll: 0,
        steer: sim.steeringAngle,
        wheelSpin: sim.wheelSpin,
        speedKmh: sim.speedKmh,
        weaponSlot: activeWeapon,
        firing: wantsFire,
        laserIntensity: sim.laserCharge,
        damageLevel: Math.max(0, 1 - sim.hp / Math.max(1, sim.maxHp)),
        repairProgress: repairActiveRef.current ? repairProgressRef.current : 0,
        airtimeSec: sim.airtimeSec,
        driftDeg: driftDegLive,
        enemies: patrols.map((p) => ({
          id: p.id,
          x: p.x,
          y: p.y,
          z: p.z,
          pitch: p.pitch,
          yaw: p.yaw,
          roll: p.roll,
          enemyClass: p.enemyClass,
          hp: p.hp,
          alive: p.respawnTimer <= 0 && p.dyingTimer <= 0,
        })),
        tags,
      }));
    }
    void COAST_WATERLINE_X; void COAST_WATERLINE_Z;
  });

  const atmo = ATMOSPHERES[weather];
  void MUTATION_TIERS;

  return (
    <>
      {/* Exit Quantum Portal (behind live spawn lane during Portal Deploy Exit Burst) */}
      <QuantumPortalMesh stateRef={exitPortalStateRef} name="exit-quantum-portal" />

      {/* Pooled Dynamic Combat Lights (muzzleActionLight + impactBlastLight) */}
      <pointLight ref={muzzleActionLightRef} color="#38e8ff" distance={16} decay={2} intensity={0} />
      <pointLight ref={impactBlastLightRef} color="#ffaa44" distance={26} decay={2} intensity={0} />
      {gameMode === 'LIVE_GAMEPLAY' && <WindRushLines anchorRef={liveSpeedAnchorRef} />}

      {/* Player Hero Lamborghini starting on the Monumental Marble Dome plinth facing North */}
      <RigidBody
        ref={playerBodyRef}
        position={[0, 2.6, 22]}
        rotation={[0, Math.PI, 0]}
        colliders={false}
        linearDamping={0.28}
        angularDamping={1.8}
        onCollisionEnter={handlePlayerCollision}
      >
        <CuboidCollider args={[0.96, 0.48, 2.24]} position={[0, 0.52, 0]} mass={1450} restitution={0.18} friction={0.4} />
        <group visible={gameMode === 'LIVE_GAMEPLAY' || gameMode === 'EXPORTING_HIGHLIGHT_REEL' || (gameMode === 'PORTAL_DEPLOY_TRANSITION' && portalBridge.phase === 'EXIT_HANDOFF')}>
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
            weaponRigRefs={weaponRigRefs}
            repairHandRefs={repairHandRefs}
            hitFlashRef={playerHitFlashRef}
          />
        </group>
      </RigidBody>

      {/* 6 Active High-Contrast Cloned Lamborghinis — 4 Distinct Silhouette Villain Classes */}
      {patrolsRef.current.map((p, idx) => (
        <group
          key={p.id}
          visible={gameMode === 'LIVE_GAMEPLAY' || gameMode === 'EXPORTING_HIGHLIGHT_REEL' || (gameMode === 'PORTAL_DEPLOY_TRANSITION' && portalBridge.phase === 'EXIT_HANDOFF')}
          ref={(el) => { patrolGroupRefs.current[idx] = el; }}
        >
          <VehicleRig
            paint={paint}
            aeroKit="stock"
            rimFinish="stealth-black"
            carTemplate={carTemplate}
            isEnemy
            enemyClass={p.enemyClass}
            mutationTier={idx % 3}
            wheelSpinRef={p.spinRef}
            burstTiresRef={p.burstTiresRef}
            stunTimerRef={p.stunTimerRef}
            meltTargetRef={p.meltTargetRef}
            hitFlashRef={p.hitFlashRef}
          />
        </group>
      ))}

      {/* Telegraphed 0.75s Enemy Laser Sightlines & Rocketeer Ground Target Rings */}
      {Array.from({ length: ENEMY_LASER_MAX_COUNT }).map((_, idx) => (
        <group key={idx}>
          <mesh
            ref={(el) => { enemyLaserRefs.current[idx] = el; }}
            visible={false}
          >
            <cylinderGeometry args={[1, 1, 1, 6]} />
            <meshBasicMaterial color="#ff1a35" transparent opacity={0.78} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          <mesh
            ref={(el) => { rocketeerRingRefs.current[idx] = el; }}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <ringGeometry args={[3.4, 4.2, 24]} />
            <meshBasicMaterial color="#facc15" transparent opacity={0.82} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}

      {/* Glowing Amber-White Vulcan & Crimson Enemy Tracers */}
      <instancedMesh ref={tracersMeshRef} args={[undefined, undefined, TRACER_POOL]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicMaterial color="#fde047" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Swarm Homing Rockets */}
      <instancedMesh ref={missilesMeshRef} args={[undefined, undefined, MISSILE_POOL]} frustumCulled={false}>
        <coneGeometry args={[1, 2.2, 6]} />
        <meshBasicMaterial color="#ffedd5" blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>

      {/* Sprint 2 GPU-Budgeted Destruction FX, Lightning Bolts, Soft-Sprite Explosions & 24-Body Rapier Debris */}
      <DestructionFX apiRef={fxApiRef} />
      <SharedLaserSystem stateRef={sharedLaserRef} />
      <SharedBallisticsPool apiRef={sharedBallisticsRef} />

      {/* Modular 4-Act Cinematic Director (Prompt 1 of 4: Monumental 3D Title + Minute 1) */}
      <EntryCinematicDirector
        carTemplate={carTemplate}
        roadColorMap={roadColorMap}
        roadNormalMap={roadNormalMap}
        onStageChange={onCinematicStageChange}
        onPortalExitStart={onPortalExitStart}
      />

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

// Software-WebGL frame pacer compatible with pure highp WebGL2 renderer
function SoftwareGlPacer() {
  const { gl, invalidate } = useThree();
  const pendingRef = useRef(false);
  const timerRef = useRef(0);
  const aliveRef = useRef(true);

  const scheduleAfterFrame = useCallback(() => {
    if (!aliveRef.current || pendingRef.current) return;
    pendingRef.current = true;
    const rawCtx = typeof gl.getContext === 'function'
      ? (gl.getContext() as WebGL2RenderingContext | null)
      : null;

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
  const pillarsRef = useRef<MarblePillarDef[]>(createMarblePillars());
  const weather = useGameStore((s) => s.weather);
  const gameMode = useGameStore((s) => s.gameMode);
  const atmo = ATMOSPHERES[weather];

  const [cinematicStage, setCinematicStage] = useState<'monument' | 'city'>('monument');
  const [portalExited, setPortalExited] = useState(false);
  const hideCityForMonument =
    cinematicStage === 'monument' &&
    (gameMode === 'ENTRY_CINEMATIC' || (gameMode === 'PORTAL_DEPLOY_TRANSITION' && !portalExited));

  useEffect(() => {
    if (gameMode === 'ENTRY_CINEMATIC' || gameMode === 'LIVE_GAMEPLAY') {
      setPortalExited(false);
    }
  }, [gameMode]);

  const [frameloop, setFrameloop] = useState<'never' | 'always' | 'demand'>('never');
  const [carTemplate, setCarTemplate] = useState<MergedCarTemplate | null>(null);
  const [roadTextures, setRoadTextures] = useState<{ color: THREE.Texture; normal: THREE.Texture }>(() => ({
    color: getProceduralAsphaltColorMap(),
    normal: getProceduralAsphaltNormalMap(),
  }));

  // 360-degree Finger-Swipe & Mouse-Drag Orbit Handler on open canvas
  const dragPtrRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    tryLockLandscapeOrientation();
    const store = useGameStore.getState();
    if (store.gameMode !== 'LIVE_GAMEPLAY' || store.phase !== 'playing' || store.photoMode || store.garageOpen) return;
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

  const isTouchDevice = useMemo(
    () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window || /Android/i.test(navigator.userAgent)),
    []
  );
  const targetDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.15 : 1.25);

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
        shadows={false}
        dpr={targetDpr}
        frameloop={frameloop}
        camera={{ fov: 48, near: 0.25, far: 1850, position: [0, 1.45, 16.5] }}
        gl={(props) => {
          const renderer = new THREE.WebGLRenderer({
            canvas: props.canvas as HTMLCanvasElement,
            antialias: false,
            powerPreference: 'high-performance',
            alpha: false,
            stencil: false,
            depth: true,
            precision: 'highp',
          });
          renderer.setPixelRatio(targetDpr);
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.08;
          renderer.shadowMap.enabled = false;
          useGameStore.getState().setGpuBackend('WEBGL2 HIGHP');
          queueMicrotask(() => {
            setFrameloop(isSoftwareGl ? 'demand' : 'always');
          });
          return renderer;
        }}
      >
        <color attach="background" args={[hideCityForMonument ? '#202836' : atmo.fogColor]} />
        <fogExp2 attach="fog" args={[hideCityForMonument ? '#202836' : atmo.fogColor, hideCityForMonument ? 0.0011 : atmo.fogDensity]} />

        {hideCityForMonument && (
          <>
            <ambientLight intensity={0.34} />
            <hemisphereLight args={['#7ea8dc', '#1f2530', 0.95]} />
            <directionalLight color="#ffe2bd" intensity={2.15} position={[28, 38, 34]} />
          </>
        )}

        <StudioEnvironment envIntensity={atmo.envIntensity} ready={frameloop !== 'never'} />

        <Suspense fallback={null}>
          <Physics
            gravity={[0, -9.81, 0]}
            timeStep={1 / 60}
            paused={
              gameMode === 'ENTRY_CINEMATIC' ||
              gameMode === 'EXPORTING_HIGHLIGHT_REEL' ||
              (gameMode === 'PORTAL_DEPLOY_TRANSITION' && !portalExited)
            }
          >
            <group visible={!hideCityForMonument}>
              <CityWorld roadColorMap={roadTextures.color} roadNormalMap={roadTextures.normal} pillarsRef={pillarsRef} />
            </group>
            {carTemplate && (
              <SprintOneRig
                layout={layout}
                carTemplate={carTemplate}
                pillarsRef={pillarsRef}
                roadColorMap={roadTextures.color}
                roadNormalMap={roadTextures.normal}
                onCinematicStageChange={setCinematicStage}
                onPortalExitStart={setPortalExited}
              />
            )}
          </Physics>
        </Suspense>

        {isSoftwareGl && frameloop === 'demand' && <SoftwareGlPacer />}
      </Canvas>
    </div>
  );
}
