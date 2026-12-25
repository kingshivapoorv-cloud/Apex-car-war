import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  TOTAL_CINEMATIC_DURATION,
  getNextActStartTime,
  getNextShotStartTime,
  sampleCinematic,
  type MonumentMode,
} from './CinematicTimeline';
import { getCinematicTextures } from './CinematicTextures';
import { ApexMonumentTitle, type ApexMonumentApi } from './ApexMonumentTitle';
import { HighwayMonumentStage } from './HighwayMonumentStage';
import { CinematicVfxPool, type CinematicVfxApi } from './CinematicVfxPool';
import { ClimaxSwarmFleet, type ClimaxSwarmState } from './ClimaxSwarmFleet';
import { WindRushLines } from '../vfx/WindRushLines';
import { speedBlurBridge } from '../vfx/SpeedBlurOverlay';
import { audioEngine } from '../engine/audioEngine';
import { useGameStore } from '../store/gameStore';
import { VehicleRig, type MergedCarTemplate } from '../scene/VehicleRig';
import type { WeaponRigRefs } from '../scene/WeaponRig';
import type { ApexRepairHandRefs } from '../weapons/ApexRepairHand';
import { SharedLaserSystem, type SharedLaserState } from '../scene/SharedLaserSystem';
import { SharedBallisticsPool, type SharedBallisticsHandle } from '../scene/SharedBallisticsPool';
import { QuantumPortalMesh, portalBridge, type QuantumPortalState } from '../scene/QuantumPortalMesh';
import { VULCAN_SPRING } from '../engine/weaponPhysics';
import {
  HULL_FLASH_DURATION_S,
  IMPACT_LIGHT_DECAY_S,
  IMPACT_SPARK_COUNT,
  clampBeamToVehicles,
  type HullBox,
} from '../engine/hitLock';
import {
  PORTAL_SPAWN_DISTANCE,
  samplePortalTransition,
} from '../engine/portalMath';
import {
  CAMERA_CUT_PRESETS,
  addImpactTrauma,
  createCameraTraumaState,
  resetCameraTrauma,
  sampleTraumaOffset,
  stepCameraTrauma,
} from '../engine/cameraTrauma';
import { createRocketLauncherState } from '../engine/rocketLauncher';
import { getSharedCityLayout } from '../engine/cityLayout';
import { structuralBridge } from '../scene/StructuralCollapseLayer';
import { WORLD_ANCHORS } from '../world/WorldAnchors';

// Module-scope scratch math objects (zero allocations inside useFrame!)
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _boltA = new THREE.Vector3();
const _boltB = new THREE.Vector3();
const _boltDir = new THREE.Vector3();
const _boltQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _traumaOut = { ox: 0, oy: 0, oz: 0, roll: 0 };
const _shotDir = new THREE.Vector3();
const _villainHullPool: HullBox[] = Array.from({ length: 6 }, (_, i) => ({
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
const _activeVillainHulls: HullBox[] = [];

const VILLAIN_STYLE_PRESETS = [
  { color: '#dc2626', accent: '#f87171', label: 'scout' }, // 0 Crimson Striker
  { color: '#334155', accent: '#f97316', label: 'rammer' }, // 1 Iron Juggernaut (1.30x)
  { color: '#d97706', accent: '#fbbf24', label: 'rocketeer' }, // 2 Amber Siege Rocketeer
  { color: '#6d28d9', accent: '#c084fc', label: 'stalker' }, // 3 Violet Volt Stalker Boss
  { color: '#dc2626', accent: '#f87171', label: 'scout' }, // 4 Crimson Striker
  { color: '#dc2626', accent: '#f87171', label: 'scout' }, // 5 Crimson Striker
] as const;

export interface EntryCinematicDirectorProps {
  carTemplate: MergedCarTemplate;
  roadColorMap: THREE.Texture;
  roadNormalMap: THREE.Texture;
  onStageChange?: (stage: 'monument' | 'city') => void;
  onPortalExitStart?: (exited: boolean) => void;
}

export function EntryCinematicDirector({
  carTemplate,
  roadColorMap,
  roadNormalMap,
  onStageChange,
  onPortalExitStart,
}: EntryCinematicDirectorProps) {
  const { camera } = useThree();
  const gameMode = useGameStore((s) => s.gameMode);
  const paint = useGameStore((s) => s.paint);
  const aeroKit = useGameStore((s) => s.aeroKit);
  const rimFinish = useGameStore((s) => s.rimFinish);
  const underglowEnabled = useGameStore((s) => s.underglowEnabled);
  const underglowColor = useGameStore((s) => s.underglowColor);
  const modelAlign = useGameStore((s) => s.modelAlign);
  const cinematicResetSignal = useGameStore((s) => s.cinematicResetSignal);
  const cinematicSeekSignal = useGameStore((s) => s.cinematicSeekSignal);

  const texPack = useMemo(() => getCinematicTextures(), []);
  const vfxRef = useRef<CinematicVfxApi>(null);
  const monumentApiRef = useRef<ApexMonumentApi>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const damageScorchRef = useRef<THREE.Mesh>(null);
  const scanWaveRef = useRef<THREE.Mesh>(null);
  const surgeLightRef = useRef<THREE.PointLight>(null);
  const flickerLightRef = useRef<THREE.PointLight>(null);
  const boltMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const villainGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const villainSpinRefs = useMemo(
    () => Array.from({ length: VILLAIN_STYLE_PRESETS.length }, () => ({ current: 0 })),
    []
  );

  // Refs driving real 48-part WeaponRig inside hero VehicleRig
  const activeWeaponRef = useRef<'vulcan' | 'missile' | 'laser' | 'shock'>('vulcan');
  const turretYawRef = useRef(0);
  const turretPitchRef = useRef(0);
  const barrelSpinRef = useRef(0);
  const muzzleFlashLRef = useRef(0);
  const muzzleFlashRRef = useRef(0);
  const laserFiringRef = useRef(false);
  const laserChargeRef = useRef(0);
  const missileRecoilRef = useRef(0);
  const missileTubeUsedRef = useRef(0);
  const rocketLauncherStateRef = useRef(createRocketLauncherState());
  const rocketOverdriveRef = useRef(false);
  const cineRocketRefs = useRef<Array<THREE.Group | null>>([null, null, null, null, null, null]);
  const swarmStateRef = useRef<ClimaxSwarmState>({ visible: false, leadZ: -180, firing: false });
  const heroXRef = useRef(0);
  const heroZRef = useRef(0);
  const heroSpeedAnchorRef = useRef({ x: 0, y: 0, z: 0, yaw: 0 });
  const frontWheelSpinRef = useRef(0);
  const rearWheelSpinRef = useRef(0);
  const frontBrakeGlowRef = useRef(0);
  const chassisVibeRef = useRef(0);
  const collapseFiredRef = useRef(false);
  const showcaseTowerIdRef = useRef<string | null>(null);
  const shockRecoilRef = useRef(0);
  const shockSlideZRef = useRef(0.05);
  const shockDriftBiasRef = useRef(0);
  const shockFarLiftRef = useRef(0);
  const aimSightDistRef = useRef(55);
  const wheelSpinRef = useRef(0);
  const steerRef = useRef(0);
  const brakingRef = useRef(false);
  const nitroRef = useRef(false);
  const muzzleFlashRef = useRef(0);
  const missilePodRef = useRef(0);

  const repairActiveRef = useRef(false);
  const repairProgressRef = useRef(0);
  const repairHatchOpenRef = useRef(0);
  const repairWeldPhaseRef = useRef(0);
  const repairTipLocalRef = useRef({ x: 0, y: 1.1, z: 0.8 });
  const headlightRestoredRef = useRef(false);
  const hoodSmokeScaleRef = useRef(1);
  const rightHeadlightFlickerRef = useRef(false);
  const headlightBoostRef = useRef(1);
  const heroHitFlashRef = useRef(0);
  const villainHitFlashRefs = useMemo(
    () => Array.from({ length: VILLAIN_STYLE_PRESETS.length }, () => ({ current: 0 })),
    []
  );
  const cineImpactLightRef = useRef<THREE.PointLight>(null);
  const cineImpactTimerRef = useRef(0);
  const laserSparkAccumRef = useRef(0);

  const entryPortalStateRef = useRef<QuantumPortalState>({
    visible: false,
    scale: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
  });
  const portalHeroStartRef = useRef({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
  const portalCamStartPosRef = useRef(new THREE.Vector3());
  const portalCamStartTargetRef = useRef(new THREE.Vector3());
  const portalCamStartFovRef = useRef(54);
  const portalElapsedRef = useRef(0);
  const portalBreachPlayedRef = useRef(false);
  const [hideDuringExit, setHideDuringExit] = useState(false);

  const repairHandRefs = useMemo<ApexRepairHandRefs>(
    () => ({
      activeRef: repairActiveRef,
      progressRef: repairProgressRef,
      hatchOpenRef: repairHatchOpenRef,
      weldPhaseRef: repairWeldPhaseRef,
      tipLocalRef: repairTipLocalRef,
      headlightRestoredRef,
      hoodSmokeScaleRef,
    }),
    []
  );

  const leftMuzzleWorldRef = useRef(new THREE.Vector3());
  const rightMuzzleWorldRef = useRef(new THREE.Vector3());
  const railgunMuzzleWorldRef = useRef(new THREE.Vector3());
  const breechWorldRef = useRef(new THREE.Vector3());
  const sharedLaserRef = useRef<SharedLaserState>({
    active: false,
    firing: false,
    chargeIntensity: 0,
    origin: [0, 0, 0],
    target: [0, 0, 0],
  });
  const sharedBallisticsRef = useRef<SharedBallisticsHandle | null>(null);
  const traumaStateRef = useRef(createCameraTraumaState());
  const tracerAccumRef = useRef(0);
  const tracerSideRef = useRef(0);

  const weaponRigRefs = useMemo<WeaponRigRefs>(
    () => ({
      activeWeaponRef,
      turretYawRef,
      turretPitchRef,
      barrelSpinRef,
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
    }),
    []
  );

  const monumentModeRef = useRef<MonumentMode>('STANDING');
  const crackProgressRef = useRef(0);
  const smashElapsedRef = useRef(0);
  const headlightIntensityRef = useRef(0.25);
  const assemblyProgressRef = useRef(1.0); // Hook ready for Prompt 4!
  const helicopterRef = useRef({
    visible: true,
    x: -18,
    y: 12.8,
    z: -36,
    yaw: Math.PI * 0.48,
    roll: -0.14,
    rotorAngle: 0,
  });

  const [stage, setStage] = useState<'monument' | 'city'>('monument');
  const stageRef = useRef<'monument' | 'city'>('monument');
  const clockRef = useRef(0);
  const firedEventsRef = useRef<Set<string>>(new Set());
  const lastAudioCueRef = useRef('');
  const smokeAccumRef = useRef(0);
  const telemetryAccumRef = useRef(0);
  const transitionElapsedRef = useRef(0);
  const lastModeRef = useRef(gameMode);
  const transStartPos = useRef(new THREE.Vector3(0, 1.45, 16.5));
  const transStartTarget = useRef(new THREE.Vector3(0, 2.85, 0));
  const transStartFov = useRef(48);

  const applyStage = (nextStage: 'monument' | 'city') => {
    if (stageRef.current === nextStage) return;
    stageRef.current = nextStage;
    setStage(nextStage);
    onStageChange?.(nextStage);
  };

  useEffect(() => {
    clockRef.current = 0;
    firedEventsRef.current.clear();
    lastAudioCueRef.current = '';
    vfxRef.current?.clear();
    applyStage('monument');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cinematicResetSignal]);

  useEffect(() => {
    const targetSec = useGameStore.getState().pendingCinematicSeekSec;
    if (targetSec === null || targetSec === undefined) return;
    clockRef.current =
      ((targetSec % TOTAL_CINEMATIC_DURATION) + TOTAL_CINEMATIC_DURATION) % TOTAL_CINEMATIC_DURATION;
    firedEventsRef.current.clear();
    lastAudioCueRef.current = '';
    vfxRef.current?.clear();
    sharedBallisticsRef.current?.reset();
    resetCameraTrauma(traumaStateRef.current);
    collapseFiredRef.current = false;
    structuralBridge.api?.resetAll();
    const s = sampleCinematic(clockRef.current);
    applyStage(s.stage);
    useGameStore.getState().clearPendingCinematicSeek();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cinematicSeekSignal]);

  useEffect(() => {
    const win = window as unknown as {
      __apexSeekCinematic?: (sec: number) => void;
      __apexSkipShot?: () => number;
      __apexSkipAct?: () => number;
    };
    win.__apexSeekCinematic = (sec: number) => {
      clockRef.current =
        ((sec % TOTAL_CINEMATIC_DURATION) + TOTAL_CINEMATIC_DURATION) % TOTAL_CINEMATIC_DURATION;
      firedEventsRef.current.clear();
      lastAudioCueRef.current = '';
      vfxRef.current?.clear();
      sharedBallisticsRef.current?.reset();
      resetCameraTrauma(traumaStateRef.current);
      collapseFiredRef.current = false;
      structuralBridge.api?.resetAll();
      const s = sampleCinematic(clockRef.current);
      applyStage(s.stage);
    };
    win.__apexSkipShot = () => {
      const next = getNextShotStartTime(clockRef.current);
      win.__apexSeekCinematic?.(next);
      return next;
    };
    win.__apexSkipAct = () => {
      const next = getNextActStartTime(clockRef.current);
      win.__apexSeekCinematic?.(next);
      return next;
    };
    return () => {
      delete win.__apexSeekCinematic;
      delete win.__apexSkipShot;
      delete win.__apexSkipAct;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const store = useGameStore.getState();

    // Detect mode transition into PORTAL_DEPLOY_TRANSITION (freeze cinematic & tear open 18u ahead!)
    if (lastModeRef.current === 'ENTRY_CINEMATIC' && store.gameMode === 'PORTAL_DEPLOY_TRANSITION') {
      const hObj = heroGroupRef.current;
      const hx = hObj ? hObj.position.x : 0;
      const hy = hObj ? hObj.position.y : 0;
      const hz = hObj ? hObj.position.z : 0;
      const hYaw = hObj ? hObj.rotation.y : 0;
      const hPitch = hObj ? hObj.rotation.x : 0;
      const hRoll = hObj ? hObj.rotation.z : 0;
      portalHeroStartRef.current = { x: hx, y: hy, z: hz, yaw: hYaw, pitch: hPitch, roll: hRoll };
      const fwdX = Math.sin(hYaw);
      const fwdZ = Math.cos(hYaw);
      entryPortalStateRef.current = {
        visible: true,
        scale: 0.01,
        x: hx + fwdX * PORTAL_SPAWN_DISTANCE,
        y: hy,
        z: hz + fwdZ * PORTAL_SPAWN_DISTANCE,
        yaw: hYaw + Math.PI, // faces straight back at the hero car
      };
      portalCamStartPosRef.current.copy(camera.position);
      const lookFwd = _targetGoal.set(0, 0, -1).applyQuaternion(camera.quaternion);
      portalCamStartTargetRef.current.copy(camera.position).addScaledVector(lookFwd, 18);
      portalCamStartFovRef.current = (camera as THREE.PerspectiveCamera).fov || 54;
      portalElapsedRef.current = 0;
      portalBreachPlayedRef.current = false;
      portalBridge.active = true;
      portalBridge.elapsed = 0;
      portalBridge.phase = 'ENTRY_DIVE';
      portalBridge.flashAlpha = 0;
      portalBridge.warpSpeedLines = 0;
      portalBridge.barSlide = 0;
      portalBridge.hudRevealAlpha = 0;
      sharedLaserRef.current.active = false;
      sharedLaserRef.current.firing = false;
      laserFiringRef.current = false;
      setHideDuringExit(false);
      onPortalExitStart?.(false);
      if (!store.audioMuted) audioEngine.playPortalCrack();
    }

    // Legacy fallback TRANSITION_TO_PLAY support
    if (lastModeRef.current === 'ENTRY_CINEMATIC' && store.gameMode === 'TRANSITION_TO_PLAY') {
      transitionElapsedRef.current = 0;
      transStartPos.current.copy(camera.position);
      const fwd = _targetGoal.set(0, 0, -1).applyQuaternion(camera.quaternion);
      transStartTarget.current.copy(camera.position).addScaledVector(fwd, 18);
      transStartFov.current = (camera as THREE.PerspectiveCamera).fov || 52;
      vfxRef.current?.clear();
      applyStage('city');
    }
    if (lastModeRef.current !== 'ENTRY_CINEMATIC' && store.gameMode === 'ENTRY_CINEMATIC') {
      entryPortalStateRef.current.visible = false;
      portalBridge.active = false;
      portalBridge.phase = 'IDLE';
      setHideDuringExit(false);
      onPortalExitStart?.(false);
    }
    lastModeRef.current = store.gameMode;

    if (store.gameMode === 'LIVE_GAMEPLAY' || store.gameMode === 'EXPORTING_HIGHLIGHT_REEL') return;

    if (store.gameMode === 'PORTAL_DEPLOY_TRANSITION') {
      if (portalBridge.phase === 'EXIT_HANDOFF') {
        entryPortalStateRef.current.visible = false;
        return;
      }
      portalElapsedRef.current += dt;
      const ps = samplePortalTransition(portalElapsedRef.current);
      portalBridge.elapsed = ps.elapsed;
      portalBridge.flashAlpha = ps.warpFlashAlpha;
      portalBridge.warpSpeedLines = ps.warpSpeedLinesAlpha;
      portalBridge.barSlide = ps.widescreenBarSlide;
      portalBridge.hudRevealAlpha = ps.hudRevealAlpha;

      const hs = portalHeroStartRef.current;
      const fwdX = Math.sin(hs.yaw);
      const fwdZ = Math.cos(hs.yaw);
      entryPortalStateRef.current.visible = ps.entryPortalScale > 0.01;
      entryPortalStateRef.current.scale = ps.entryPortalScale;

      const curX = hs.x + fwdX * ps.carAdvanceDist;
      const curZ = hs.z + fwdZ * ps.carAdvanceDist;
      if (heroGroupRef.current) {
        heroGroupRef.current.position.set(curX, hs.y, curZ);
        heroGroupRef.current.rotation.set(hs.pitch + ps.carPitchSquatRad, hs.yaw, hs.roll);
      }
      wheelSpinRef.current += dt * (ps.afterburnerIntensity > 0.1 ? 38 : 6);
      nitroRef.current = ps.afterburnerIntensity > 0.15;
      headlightBoostRef.current = ps.headlightBoost;
      rightHeadlightFlickerRef.current = false;

      // Swoop camera tightly into low rear chase while diving into the glowing portal
      const swoopU = Math.min(1, ps.elapsed / 0.85);
      const swoopE = swoopU * swoopU * (3 - 2 * swoopU);
      _camGoal.set(curX - fwdX * 7.1, hs.y + 2.35, curZ - fwdZ * 7.1);
      _targetGoal.set(entryPortalStateRef.current.x, hs.y + 1.85, entryPortalStateRef.current.z);
      camera.position.lerpVectors(portalCamStartPosRef.current, _camGoal, swoopE);
      camera.lookAt(
        portalCamStartTargetRef.current.x + (_targetGoal.x - portalCamStartTargetRef.current.x) * swoopE,
        portalCamStartTargetRef.current.y + (_targetGoal.y - portalCamStartTargetRef.current.y) * swoopE,
        portalCamStartTargetRef.current.z + (_targetGoal.z - portalCamStartTargetRef.current.z) * swoopE
      );
      const pCam = camera as THREE.PerspectiveCamera;
      pCam.fov = portalCamStartFovRef.current + (ps.fov - portalCamStartFovRef.current) * Math.min(1, ps.elapsed / 0.35);
      pCam.updateProjectionMatrix();

      if (ps.shouldResetWorld && !portalBreachPlayedRef.current) {
        portalBreachPlayedRef.current = true;
        if (!store.audioMuted) audioEngine.playPortalBreachWhoosh();
        vfxRef.current?.clear();
        sharedBallisticsRef.current?.reset();
        entryPortalStateRef.current.visible = false;
        headlightBoostRef.current = 1.0;
        portalBridge.phase = 'EXIT_HANDOFF';
        setHideDuringExit(true);
        onPortalExitStart?.(true);
      }
      return;
    }

    if (store.gameMode === 'TRANSITION_TO_PLAY') {
      transitionElapsedRef.current += dt;
      const u = Math.min(1, transitionElapsedRef.current / 0.85);
      const eased = u * u * (3 - 2 * u);
      const pTel = store.telemetry;
      _camGoal.set(
        pTel.playerX - Math.sin(pTel.playerYaw) * 6.6,
        2.5,
        pTel.playerZ - Math.cos(pTel.playerYaw) * 6.6
      );
      _targetGoal.set(pTel.playerX, 1.35, pTel.playerZ + Math.cos(pTel.playerYaw) * 8);
      camera.position.lerpVectors(transStartPos.current, _camGoal, eased);
      camera.lookAt(
        transStartTarget.current.x + (_targetGoal.x - transStartTarget.current.x) * eased,
        transStartTarget.current.y + (_targetGoal.y - transStartTarget.current.y) * eased,
        transStartTarget.current.z + (_targetGoal.z - transStartTarget.current.z) * eased
      );
      const pCam = camera as THREE.PerspectiveCamera;
      pCam.fov = transStartFov.current + (64 - transStartFov.current) * eased;
      pCam.updateProjectionMatrix();
      if (u >= 1) store.setGameMode('LIVE_GAMEPLAY');
      return;
    }

    // ENTRY_CINEMATIC active
    const curSample = sampleCinematic(clockRef.current);
    const nextT = clockRef.current + dt * curSample.timeScale;
    if (nextT >= TOTAL_CINEMATIC_DURATION) {
      clockRef.current = nextT % TOTAL_CINEMATIC_DURATION;
      firedEventsRef.current.clear();
      lastAudioCueRef.current = '';
      collapseFiredRef.current = false;
      structuralBridge.api?.resetAll();
      vfxRef.current?.clear();
    } else {
      clockRef.current = nextT;
    }

    const frame = sampleCinematic(clockRef.current);
    applyStage(frame.stage);

    // Sync Monument state refs AND apply immediately to eliminate 1-frame mount-order lag
    monumentModeRef.current = frame.monument.mode;
    crackProgressRef.current = frame.monument.crackProgress;
    smashElapsedRef.current = frame.monument.smashElapsed;
    headlightIntensityRef.current = frame.monument.headlightIntensity;
    assemblyProgressRef.current = frame.monument.assemblyProgress;
    monumentApiRef.current?.sync(
      frame.monument.mode,
      frame.monument.crackProgress,
      frame.monument.smashElapsed,
      frame.monument.headlightIntensity,
      assemblyProgressRef.current
    );
    // Sync Act 4 120-car swarm, speed-blur HUD bridge, WindRushLines anchor & line-lock burnout refs
    swarmStateRef.current.visible = frame.swarm.visible;
    swarmStateRef.current.leadZ = frame.swarm.leadZ;
    swarmStateRef.current.firing = frame.swarm.firing;
    heroXRef.current = frame.hero.x;
    heroZRef.current = frame.hero.z;
    heroSpeedAnchorRef.current.x = frame.hero.x;
    heroSpeedAnchorRef.current.y = frame.hero.y;
    heroSpeedAnchorRef.current.z = frame.hero.z;
    heroSpeedAnchorRef.current.yaw = frame.hero.yaw;
    speedBlurBridge.intensity = frame.speedIntensity;
    speedBlurBridge.speedKmh = frame.hero.speedKmh;
    speedBlurBridge.boostActive = frame.hero.nitroActive;
    rocketOverdriveRef.current = frame.allSixSalvo;
    if (frame.lineLock.active) {
      frontWheelSpinRef.current = frame.lineLock.frontSpin;
      rearWheelSpinRef.current = frame.lineLock.rearSpin;
      frontBrakeGlowRef.current = frame.lineLock.brakeGlow;
      chassisVibeRef.current = frame.lineLock.chassisVibe;
    } else {
      frontWheelSpinRef.current = frame.hero.wheelSpin;
      rearWheelSpinRef.current = frame.hero.wheelSpin;
      frontBrakeGlowRef.current = 0;
      chassisVibeRef.current = 0;
    }
    helicopterRef.current = frame.helicopter;

    // Sync Hero Lamborghini + 48-part WeaponRig (including extreme rocket rear-squat pitch!)
    if (heroGroupRef.current) {
      heroGroupRef.current.position.set(frame.hero.x, frame.hero.y, frame.hero.z);
      heroGroupRef.current.rotation.set(
        frame.hero.pitch + frame.rockets.recoilPitch,
        frame.hero.yaw,
        frame.hero.roll
      );
    }
    wheelSpinRef.current = frame.hero.wheelSpin;
    steerRef.current = frame.hero.steerAngle;
    nitroRef.current = frame.hero.nitroActive;
    activeWeaponRef.current = frame.hero.weapon;
    turretYawRef.current = frame.hero.turretYaw;
    turretPitchRef.current = frame.hero.turretPitch;
    laserChargeRef.current = frame.hero.laserCharge;
    laserFiringRef.current = frame.hero.weapon === 'laser' && frame.hero.firing;
    barrelSpinRef.current += dt * (frame.hero.firing ? 24 : 2.5);
    const isVulcanShot = frame.hero.firing && frame.hero.weapon === 'vulcan';
    if (isVulcanShot) {
      tracerAccumRef.current += dt;
      if (tracerAccumRef.current >= 0.085) {
        tracerAccumRef.current = 0;
        tracerSideRef.current = 1 - tracerSideRef.current;
        const side = tracerSideRef.current === 0 ? 1 : -1;
        muzzleFlashLRef.current = side > 0 ? 1.0 : 0.0;
        muzzleFlashRRef.current = side < 0 ? 1.0 : 0.0;

        const mWorld = side > 0 ? leftMuzzleWorldRef.current : rightMuzzleWorldRef.current;
        const worldAimYaw = frame.hero.yaw + frame.hero.turretYaw;
        const cosP = Math.cos(frame.hero.turretPitch);
        _shotDir.set(
          Math.sin(worldAimYaw) * cosP,
          -Math.sin(frame.hero.turretPitch),
          Math.cos(worldAimYaw) * cosP
        );
        const ox = mWorld.lengthSq() > 0.01 ? mWorld.x : frame.hero.x;
        const oy = mWorld.lengthSq() > 0.01 ? mWorld.y : frame.hero.y + 1.35;
        const oz = mWorld.lengthSq() > 0.01 ? mWorld.z : frame.hero.z;
        sharedBallisticsRef.current?.spawnTracer(ox, oy, oz, _shotDir.x, _shotDir.y, _shotDir.z, VULCAN_SPRING.tracerSpeed, 'amber');
        const br = breechWorldRef.current;
        sharedBallisticsRef.current?.spawnShell(
          br.lengthSq() > 0.01 ? br.x : frame.hero.x,
          br.lengthSq() > 0.01 ? br.y : frame.hero.y + 1.32,
          br.lengthSq() > 0.01 ? br.z : frame.hero.z,
          Math.cos(frame.hero.yaw),
          -Math.sin(frame.hero.yaw),
          side
        );
      } else {
        muzzleFlashLRef.current *= Math.max(0, 1 - dt * 16);
        muzzleFlashRRef.current *= Math.max(0, 1 - dt * 16);
      }
    } else {
      tracerAccumRef.current = 0;
      muzzleFlashLRef.current = 0;
      muzzleFlashRRef.current = 0;
    }
    muzzleFlashRef.current = frame.hero.firing ? 0.9 : 0;

    // Populate active villain HullBoxes once per frame for strict cinematic hull-lock aiming!
    _activeVillainHulls.length = 0;
    for (let i = 0; i < frame.villains.length; i++) {
      const v = frame.villains[i];
      if (!v.visible) continue;
      const h = _villainHullPool[i];
      h.id = i;
      h.x = v.x;
      h.y = v.y;
      h.z = v.z;
      h.yaw = v.yaw;
      h.scale = v.scale;
      _activeVillainHulls.push(h);
    }

    // Shared 4-Tier Thermal-Plasma Helix-Vortex Laser with STRICT VILLAIN HULL-LOCK!
    const sl = sharedLaserRef.current;
    if (frame.hero.weapon === 'laser' && (frame.hero.firing || frame.hero.laserCharge > 0.05)) {
      const rg = railgunMuzzleWorldRef.current;
      const ox = rg.lengthSq() > 0.01 ? rg.x : frame.hero.x;
      const oy = rg.lengthSq() > 0.01 ? rg.y : frame.hero.y + 1.35;
      const oz = rg.lengthSq() > 0.01 ? rg.z : frame.hero.z;

      // Pick nearest visible villain hull to lock onto (guarantees dead-center impact!)
      let lockIdx = -1;
      let bestDistSq = 72 * 72;
      for (let i = 0; i < frame.villains.length; i++) {
        const v = frame.villains[i];
        if (!v.visible) continue;
        const dx = v.x - ox;
        const dz = v.z - oz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          lockIdx = i;
        }
      }

      let aimDx: number;
      let aimDy: number;
      let aimDz: number;
      if (lockIdx >= 0 && frame.shot.id !== 'act1-shot4-railgun-assembly') {
        const tv = frame.villains[lockIdx];
        aimDx = tv.x - ox;
        aimDy = tv.y + 0.82 * tv.scale - oy;
        aimDz = tv.z - oz;
        const worldLockYaw = Math.atan2(aimDx, aimDz);
        turretYawRef.current = worldLockYaw - frame.hero.yaw;
      } else {
        const worldAimYaw = frame.hero.yaw + frame.hero.turretYaw;
        aimDx = Math.sin(worldAimYaw);
        aimDy = -0.02;
        aimDz = Math.cos(worldAimYaw);
      }

      const maxBeam = frame.shot.id === 'act1-shot4-railgun-assembly' ? 14 : 62;
      const hitRes = clampBeamToVehicles(ox, oy, oz, aimDx, aimDy, aimDz, maxBeam, _activeVillainHulls, maxBeam);

      sl.active = true;
      sl.firing = frame.hero.firing && frame.shot.id !== 'act1-shot4-railgun-assembly';
      sl.chargeIntensity = frame.hero.laserCharge;
      sl.origin[0] = ox; sl.origin[1] = oy; sl.origin[2] = oz;
      sl.target[0] = hitRes.hitX;
      sl.target[1] = hitRes.hitY;
      sl.target[2] = hitRes.hitZ;

      if (frame.hero.firing && hitRes.targetId >= 0) {
        if (villainHitFlashRefs[hitRes.targetId]) {
          villainHitFlashRefs[hitRes.targetId].current = HULL_FLASH_DURATION_S;
        }
        cineImpactTimerRef.current = IMPACT_LIGHT_DECAY_S;
        if (cineImpactLightRef.current) {
          cineImpactLightRef.current.position.set(
            hitRes.hitX + hitRes.normalX * 0.4,
            hitRes.hitY + hitRes.normalY * 0.4,
            hitRes.hitZ + hitRes.normalZ * 0.4
          );
          cineImpactLightRef.current.color.set('#38e8ff');
          cineImpactLightRef.current.intensity = 26;
        }
        laserSparkAccumRef.current += dt;
        if (laserSparkAccumRef.current >= 0.06 && vfxRef.current) {
          laserSparkAccumRef.current = 0;
          vfxRef.current.spawnSparks(hitRes.hitX, hitRes.hitY, hitRes.hitZ, IMPACT_SPARK_COUNT, 15);
        }
      }
    } else {
      sl.active = false;
      sl.firing = false;
      sl.chargeIntensity = 0;
      laserSparkAccumRef.current = 0;
    }

    // Decay pooled cinematic impactBlastLight over 180ms
    if (cineImpactTimerRef.current > 0) {
      cineImpactTimerRef.current = Math.max(0, cineImpactTimerRef.current - dt);
      if (cineImpactLightRef.current) {
        cineImpactLightRef.current.intensity = 26 * (cineImpactTimerRef.current / IMPACT_LIGHT_DECAY_S);
      }
    } else if (cineImpactLightRef.current && cineImpactLightRef.current.intensity > 0) {
      cineImpactLightRef.current.intensity = 0;
    }

    aimSightDistRef.current =
      frame.stage === 'monument' || frame.repair.active || frame.shot.id === 'act2-shot8-evasion-scan'
        ? 0
        : 55;

    // 3-DOF Mantis-Rail Shocker Pod refs (Shots 10 & 11)
    shockSlideZRef.current = frame.shockerSlide.slideZ;
    shockDriftBiasRef.current = frame.shockerSlide.driftBias;
    shockFarLiftRef.current = frame.shockerSlide.farLift;
    shockRecoilRef.current = frame.shockerSlide.firing && Math.sin(clockRef.current * 24) > 0.4 ? 0.7 : 0;

    // Shared 6-Tube Rocket Launcher + 4-Part Articulated Robotic Reload Arm (Act 3 Shots 12-16)
    const rs = rocketLauncherStateRef.current;
    rs.ammo = frame.rockets.ammo;
    rs.reloading = frame.rockets.reloading;
    rs.reloadElapsed = frame.rockets.reloadElapsed;
    for (let ti = 0; ti < 6; ti++) {
      rs.tubesLoaded[ti] = frame.rockets.tubesLoaded[ti];
      rs.tubeSmoke[ti] = frame.rockets.tubesLoaded[ti] ? 0 : 0.72;
    }
    missileTubeUsedRef.current = 6 - frame.rockets.ammo;
    missileRecoilRef.current = Math.abs(frame.rockets.recoilPitch) > 0.01 ? Math.min(1, Math.abs(frame.rockets.recoilPitch) / 0.145) : 0;

    // Update 6 pooled spinning 3D rockets (Shot 1A 6-missile breach, Act 3 Rocket-Cam & Shot 23 Overdrive Salvo!)
    for (let ri = 0; ri < 6; ri++) {
      const rGrp = cineRocketRefs.current[ri];
      if (!rGrp) continue;
      const lr = frame.rockets.launchedRockets[ri];
      rGrp.visible = Boolean(lr && lr.active);
      if (lr && lr.active) {
        rGrp.position.set(lr.x, lr.y, lr.z);
        rGrp.rotation.set(lr.pitch, lr.yaw, clockRef.current * 24 * (ri % 2 === 0 ? 1 : -1));
      }
    }

    // Shot 15: Trigger real structural tilt-collapse on COLLAPSE_SHOWCASE_TOWER!
    if (frame.rockets.collapseTrigger && !collapseFiredRef.current && structuralBridge.api) {
      collapseFiredRef.current = true;
      if (!showcaseTowerIdRef.current) {
        const blocks = getSharedCityLayout().blocks;
        const tx = WORLD_ANCHORS.COLLAPSE_SHOWCASE_TOWER.x;
        const tz = WORLD_ANCHORS.COLLAPSE_SHOWCASE_TOWER.z;
        let bestId: string | null = null;
        let bestD = Infinity;
        for (let bi = 0; bi < blocks.length; bi++) {
          const b = blocks[bi];
          if (b.h < 28) continue;
          const d = Math.hypot(b.x - tx, b.z - tz);
          if (d < bestD) { bestD = d; bestId = b.id; }
        }
        showcaseTowerIdRef.current = bestId;
      }
      if (showcaseTowerIdRef.current) {
        const hp = frame.rockets.collapseHitPoint;
        structuralBridge.api.hitBuilding(showcaseTowerIdRef.current, hp[0], hp[1], hp[2], 'blast', 240);
        structuralBridge.api.hitBuilding(showcaseTowerIdRef.current, hp[0], hp[1], hp[2], 'blast', 240);
      }
    } else if (!frame.rockets.collapseTrigger && frame.shot.actIndex < 3 && collapseFiredRef.current) {
      collapseFiredRef.current = false;
      structuralBridge.api?.resetAll();
    }

    // Shared 6-DOF Cyber-Surgeon Repair Hand refs (Act 2 Shot 9)
    repairActiveRef.current = frame.repair.active;
    repairProgressRef.current = frame.repair.progress;
    repairHatchOpenRef.current = frame.repair.hatchOpen;
    repairWeldPhaseRef.current = frame.repair.weldPhase;
    headlightBoostRef.current = 1.0;

    // Tie Act 2 damaged right headlight flicker to exact repair restoration stage!
    rightHeadlightFlickerRef.current =
      frame.hero.headlightFlicker && !headlightRestoredRef.current;

    // Diegetic cyan nose-to-tail auto-repair scan wave (Shot 8)
    if (scanWaveRef.current) {
      const sc = frame.repair.chassisScan;
      scanWaveRef.current.visible = sc > 0.01 && sc < 0.99;
      scanWaveRef.current.position.set(0, 0.92, 2.35 - sc * 4.7);
    }

    // Cyan underglow surge light after Shot 9 restoration
    if (surgeLightRef.current) {
      surgeLightRef.current.intensity = frame.hero.underglowSurge * 26;
    }

    // Shot 6..9 battle-damage scorch decals (fading cleanly during Shot 9 hood weld!)
    if (damageScorchRef.current) {
      const scFactor = frame.repair.active ? hoodSmokeScaleRef.current : 1.0;
      damageScorchRef.current.visible = frame.hero.damageLevel * scFactor > 0.06;
      const mat = damageScorchRef.current.material as THREE.MeshBasicMaterial;
      if (mat) mat.opacity = Math.min(0.88, frame.hero.damageLevel * scFactor * 0.92);
    }
    if (flickerLightRef.current) {
      const flick = rightHeadlightFlickerRef.current && Math.sin(clockRef.current * 55) > 0.1;
      flickerLightRef.current.intensity = flick ? 22 : 0;
    }

    // Synchronized jagged cyan chain-lightning bolt segments (Shot 11)
    for (let bi = 0; bi < 12; bi++) {
      const bm = boltMeshRefs.current[bi];
      if (!bm) continue;
      const boltIdx = Math.floor(bi / 4);
      const segIdx = bi % 4;
      const bolt = frame.lightningBolts[boltIdx];
      if (!bolt || !bolt.active) {
        bm.visible = false;
        continue;
      }
      const f0 = segIdx / 4;
      const f1 = (segIdx + 1) / 4;
      const jx0 = segIdx === 0 ? 0 : Math.sin(clockRef.current * 65 + bi * 3.1) * 0.65;
      const jy0 = segIdx === 0 ? 0 : Math.cos(clockRef.current * 72 + bi * 2.3) * 0.55;
      const jx1 = segIdx === 3 ? 0 : Math.sin(clockRef.current * 65 + (bi + 1) * 3.1) * 0.65;
      const jy1 = segIdx === 3 ? 0 : Math.cos(clockRef.current * 72 + (bi + 1) * 2.3) * 0.55;
      _boltA.set(
        bolt.from[0] + (bolt.to[0] - bolt.from[0]) * f0 + jx0,
        bolt.from[1] + (bolt.to[1] - bolt.from[1]) * f0 + jy0,
        bolt.from[2] + (bolt.to[2] - bolt.from[2]) * f0
      );
      _boltB.set(
        bolt.from[0] + (bolt.to[0] - bolt.from[0]) * f1 + jx1,
        bolt.from[1] + (bolt.to[1] - bolt.from[1]) * f1 + jy1,
        bolt.from[2] + (bolt.to[2] - bolt.from[2]) * f1
      );
      _boltDir.subVectors(_boltB, _boltA);
      const len = Math.max(0.1, _boltDir.length());
      bm.visible = true;
      bm.position.addVectors(_boltA, _boltB).multiplyScalar(0.5);
      _boltQuat.setFromUnitVectors(_yAxis, _boltDir.normalize());
      bm.quaternion.copy(_boltQuat);
      bm.scale.set(0.16, len, 0.16);
    }

    // Tire smoke plumes during explicit sideways drifts & engine smoke in Shot 6
    smokeAccumRef.current += dt;
    if (smokeAccumRef.current >= 0.09) {
      smokeAccumRef.current = 0;
      if (frame.hero.driftIntensity > 0.45 && vfxRef.current) {
        vfxRef.current.spawnSmokePuff(
          frame.hero.x - Math.sin(frame.hero.yaw) * 1.9,
          frame.hero.y + 0.35,
          frame.hero.z - Math.cos(frame.hero.yaw) * 1.9,
          1.45 * frame.hero.driftIntensity
        );
      }
      if (frame.repair.weldingSparks && vfxRef.current) {
        const tip = repairTipLocalRef.current;
        const cosY = Math.cos(frame.hero.yaw);
        const sinY = Math.sin(frame.hero.yaw);
        const wx = frame.hero.x + tip.x * cosY + tip.z * sinY;
        const wy = frame.hero.y + tip.y;
        const wz = frame.hero.z - tip.x * sinY + tip.z * cosY;
        vfxRef.current.spawnWeldingSparks(wx, wy, wz, 12);
      } else if (frame.hero.damageLevel > 0.2 && vfxRef.current) {
        vfxRef.current.spawnSmokePuff(
          frame.hero.x + Math.sin(frame.hero.yaw) * 1.4,
          frame.hero.y + 1.15,
          frame.hero.z + Math.cos(frame.hero.yaw) * 1.4,
          1.6
        );
        if (Math.random() > 0.45) {
          vfxRef.current.spawnSparks(
            frame.hero.x + Math.sin(frame.hero.yaw) * 1.5,
            frame.hero.y + 0.95,
            frame.hero.z + Math.cos(frame.hero.yaw) * 1.5,
            6,
            9
          );
        }
      }
    }

    // Sync Stunt Villain Clones
    for (let i = 0; i < frame.villains.length; i++) {
      const v = frame.villains[i];
      const grp = villainGroupRefs.current[i];
      if (!grp) continue;
      grp.visible = v.visible;
      if (!v.visible) continue;
      grp.position.set(v.x, v.y, v.z);
      grp.rotation.set(v.pitch, v.yaw, v.roll);
      grp.scale.setScalar(v.scale);
      villainSpinRefs[i].current = v.spin;
    }

    // Fire deterministic soft billboard sprite VFX events once per shot trigger key
    if (vfxRef.current) {
      for (let i = 0; i < frame.vfxEvents.length; i++) {
        const ev = frame.vfxEvents[i];
        if (firedEventsRef.current.has(ev.key)) continue;
        firedEventsRef.current.add(ev.key);
        if (ev.kind === 'explosion' || ev.kind === 'railgun_blast') {
          vfxRef.current.spawnExplosion(ev.x, ev.y, ev.z, ev.intensity);
        } else if (ev.kind === 'muzzle_burst') {
          vfxRef.current.spawnMuzzleBurst(ev.x, ev.y, ev.z);
        } else if (ev.kind === 'sparks') {
          vfxRef.current.spawnSparks(ev.x, ev.y, ev.z, 24, 16);
        } else if (ev.kind === 'pillar_shatter') {
          vfxRef.current.spawnExplosion(ev.x, ev.y, ev.z, 0.9);
        } else if (ev.kind === 'shield_break') {
          vfxRef.current.spawnShieldBreak(ev.x, ev.y, ev.z);
        }
      }
    }

    // Shared Zero-Wobble CameraTraumaSystem (strictly 0.0 offset when no real impact fires!)
    if (frame.camera.shake > 0.01) {
      addImpactTrauma(traumaStateRef.current, frame.camera.shake);
    }
    stepCameraTrauma(traumaStateRef.current, dt);
    const preset =
      frame.camera.fov <= 36
        ? CAMERA_CUT_PRESETS.MACRO_WEAPON_CLOSEUP
        : frame.camera.fov >= 70
          ? CAMERA_CUT_PRESETS.LOW_ASPHALT_SPEED
          : CAMERA_CUT_PRESETS.WIDE_ACTION_TRACK;
    sampleTraumaOffset(traumaStateRef.current, preset, _traumaOut);
    camera.position.set(
      frame.camera.pos[0] + _traumaOut.ox,
      frame.camera.pos[1] + _traumaOut.oy,
      frame.camera.pos[2] + _traumaOut.oz
    );
    camera.lookAt(frame.camera.target[0], frame.camera.target[1], frame.camera.target[2]);
    const totalRoll = frame.camera.rollRad + _traumaOut.roll;
    if (Math.abs(totalRoll) > 0.0005) camera.rotateZ(totalRoll);
    const pCam = camera as THREE.PerspectiveCamera;
    if (Math.abs(pCam.fov - frame.camera.fov) > 0.05) {
      pCam.fov = frame.camera.fov;
      pCam.updateProjectionMatrix();
    }

    // 130 BPM multi-layered dark-cyber soundtrack & synced combat foley
    audioEngine.updateCinematicScore(frame.t, frame.timeScale, store.audioMuted);
    if (frame.audioCue !== 'none' && frame.audioCue !== lastAudioCueRef.current) {
      lastAudioCueRef.current = frame.audioCue;
      if (!store.audioMuted) {
        if (frame.audioCue === 'title_smash') audioEngine.playCinematicHit('smash');
        else if (frame.audioCue === 'railgun_fire') audioEngine.playCinematicHit('railgun');
        else if (frame.audioCue === 'shield_shatter') audioEngine.playCinematicHit('shield_break');
        else if (frame.audioCue === 'railgun_morph') audioEngine.playCinematicHit('morph');
        else if (frame.audioCue === 'distant_boom') audioEngine.playCinematicHit('distant_boom');
        else if (frame.audioCue === 'repair_servo') audioEngine.playCinematicHit('servo');
        else if (frame.audioCue === 'repair_weld') audioEngine.playCinematicHit('weld');
        else if (frame.audioCue === 'restore_chime') audioEngine.playCinematicHit('restore_chime');
        else if (frame.audioCue === 'v12_rev') audioEngine.playCinematicHit('v12_rev');
        else if (frame.audioCue === 'lightning_strike') audioEngine.playCinematicHit('lightning');
        else if (frame.audioCue === 'car_explosion') audioEngine.playCinematicHit('smash');
        else if (frame.audioCue === 'rocket_launch') audioEngine.playMissileLaunch();
        else if (frame.audioCue === 'reload_clunk') audioEngine.playReloadClunk();
        else if (frame.audioCue === 'building_groan') audioEngine.playBuildingGroan();
        else if (frame.audioCue === 'building_collapse') audioEngine.playBuildingCollapse();
      }
    }

    // Throttle telemetry writes to <= 20 Hz (zero React re-renders inside useFrame!)
    telemetryAccumRef.current += dt;
    if (telemetryAccumRef.current >= 0.05) {
      telemetryAccumRef.current = 0;
      const ct = store.cinematicTelemetry;
      ct.t = frame.t;
      ct.chapterLabel = frame.chapterLabel;
      ct.timeFormatted = frame.timeFormatted;
      ct.timeScale = frame.timeScale;
      ct.actIndex = frame.shot.actIndex;
      ct.bwImpactFlash = false;
    }
  });

  if (gameMode === 'LIVE_GAMEPLAY' || gameMode === 'EXPORTING_HIGHLIGHT_REEL' || hideDuringExit) return null;

  return (
    <group>
      {/* Dynamic Quantum Entry Portal (spawns 18u ahead on TAP TO DEPLOY) */}
      <QuantumPortalMesh stateRef={entryPortalStateRef} name="entry-quantum-portal" />

      {/* Pooled Dynamic Cinematic Impact Blast Light (26 -> 0 decay over 180ms) */}
      <pointLight
        ref={cineImpactLightRef}
        color="#38e8ff"
        distance={26}
        decay={2}
        intensity={0}
      />

      {/* Shot 1 Dedicated AAA Cover-Shot Highway Stage + Monumental 3D Sculpted "APEX CAR WAR" Title */}
      <HighwayMonumentStage
        visible={stage === 'monument'}
        roadColorMap={roadColorMap}
        roadNormalMap={roadNormalMap}
        helicopterRef={helicopterRef}
      />
      <ApexMonumentTitle
        ref={monumentApiRef}
        visible={stage === 'monument' && gameMode !== 'PORTAL_DEPLOY_TRANSITION'}
        modeRef={monumentModeRef}
        crackProgressRef={crackProgressRef}
        smashElapsedRef={smashElapsedRef}
        headlightIntensityRef={headlightIntensityRef}
        assemblyProgressRef={assemblyProgressRef}
      />

      {/* Soft Billboard Sprite VFX Pool + Shared 4-Tier Vortex Laser + Shared Ballistics Pool */}
      <CinematicVfxPool ref={vfxRef} />
      <SharedLaserSystem stateRef={sharedLaserRef} />
      <SharedBallisticsPool apiRef={sharedBallisticsRef} />
      {/* Act 4 120-Car Villain Swarm (3 InstancedMesh draw calls) & Flank Wind-Rush Streaks */}
      <ClimaxSwarmFleet swarmRef={swarmStateRef} heroXRef={heroXRef} heroZRef={heroZRef} />
      <WindRushLines anchorRef={heroSpeedAnchorRef} />

      {/* Hero Lamborghini with real centered 4-wheel rig + 48-part WeaponRig + Contact Shadow */}
      <group ref={heroGroupRef} position={[0, 0, -12.5]}>
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.4, 6.2]} />
          <meshBasicMaterial
            map={texPack.contactShadowColor}
            transparent
            opacity={0.78}
            depthWrite={false}
          />
        </mesh>

        {/* Battle scorch marks on hood/roof revealed in Shot 6 */}
        <mesh
          ref={damageScorchRef}
          position={[0.1, 0.96, 0.95]}
          rotation={[-Math.PI / 2, 0, 0.25]}
          visible={false}
        >
          <planeGeometry args={[1.35, 1.9]} />
          <meshBasicMaterial
            map={texPack.smokeTex}
            color="#0b0d11"
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>

        {/* Flickering damaged right headlight electrical burst */}
        <pointLight
          ref={flickerLightRef}
          position={[0.7, 0.65, 2.25]}
          color="#fbbf24"
          distance={12}
          decay={2}
          intensity={0}
        />

        {/* Diegetic Cyan Nose-to-Tail Auto-Repair Scan Wave (Shot 8) */}
        <mesh ref={scanWaveRef} position={[0, 0.92, 0]} visible={false}>
          <boxGeometry args={[2.35, 1.35, 0.14]} />
          <meshBasicMaterial color="#00e5ff" transparent opacity={0.55} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>

        {/* Cyan Underglow Restoration Surge Light (Shot 9C+) */}
        <pointLight
          ref={surgeLightRef}
          position={[0, 0.25, 0]}
          color="#00e5ff"
          distance={10}
          decay={2}
          intensity={0}
        />

        <VehicleRig
          carTemplate={carTemplate}
          paint={paint}
          aeroKit={aeroKit}
          rimFinish={rimFinish}
          underglowEnabled={underglowEnabled}
          underglowColor={underglowColor}
          modelAlign={modelAlign}
          wheelSpinRef={wheelSpinRef}
          steeringAngleRef={steerRef}
          brakingRef={brakingRef}
          nitroActiveRef={nitroRef}
          isPlayer={true}
          weaponRigRefs={weaponRigRefs}
          repairHandRefs={repairHandRefs}
          muzzleFlashRef={muzzleFlashRef}
          missilePodRef={missilePodRef}
          hitFlashRef={heroHitFlashRef}
          rightHeadlightFlickerRef={rightHeadlightFlickerRef}
          headlightBoostRef={headlightBoostRef}
          frontWheelSpinRef={frontWheelSpinRef}
          rearWheelSpinRef={rearWheelSpinRef}
          frontBrakeGlowRef={frontBrakeGlowRef}
          chassisVibeRef={chassisVibeRef}
        />
      </group>

      {/* Jagged Cyan Chain-Lightning Bolt Segments (3 bolts x 4 segments, Shot 11) */}
      {Array.from({ length: 12 }).map((_, bi) => (
        <mesh
          key={`cine-bolt-${bi}`}
          ref={(el) => {
            boltMeshRefs.current[bi] = el;
          }}
          visible={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#7deeff" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}

      {/* Pooled 6 Spinning 3D Rockets with Crimson Warheads & Glowing Booster Cones */}
      {[0, 1, 2, 3, 4, 5].map((ri) => (
        <group
          key={`cine-rocket-${ri}`}
          ref={(el) => {
            cineRocketRefs.current[ri] = el;
          }}
          visible={false}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 1.35, 8]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0, 0.85]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.12, 0.45, 8]} />
            <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={2.8} />
          </mesh>
          <mesh position={[0, 0, -1.15]} rotation={[-Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.24, 1.15, 8]} />
            <meshBasicMaterial color="#ffb020" transparent opacity={0.92} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Cloned car.glb Stunt Villain Fleet (Juggernaut 1.3x plow, Rocketeer battery, Stalker Tesla coils!) */}
      {VILLAIN_STYLE_PRESETS.map((preset, i) => (
        <group
          key={`cine-v-${i}`}
          ref={(el) => {
            villainGroupRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.4, 6.2]} />
            <meshBasicMaterial
              map={texPack.contactShadowColor}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>

          <VehicleRig
            carTemplate={carTemplate}
            paint={{
              presetId: `cine-${preset.label}-${i}`,
              name: preset.label,
              h: 0,
              s: 0.9,
              l: 0.5,
              metalness: 0.72,
              roughness: 0.34,
              clearcoat: 0.85,
              iridescence: 0.05,
              iridescenceIOR: 1.4,
            }}
            aeroKit={preset.label === 'rammer' ? 'hyper-aero' : 'gt-track'}
            rimFinish="stealth-black"
            underglowEnabled={true}
            underglowColor={preset.accent}
            modelAlign={modelAlign}
            wheelSpinRef={villainSpinRefs[i]}
            steeringAngleRef={steerRef}
            brakingRef={brakingRef}
            nitroActiveRef={nitroRef}
            isPlayer={false}
            isEnemy={true}
            enemyClass={preset.label}
            hitFlashRef={villainHitFlashRefs[i]}
          />

          {/* Spiked Hazard-Orange Ram Plow for Iron Juggernaut */}
          {preset.label === 'rammer' && (
            <mesh position={[0, 0.45, 2.55]}>
              <boxGeometry args={[2.55, 0.72, 0.65]} />
              <meshStandardMaterial color="#f97316" metalness={0.55} roughness={0.38} />
            </mesh>
          )}
          {/* Elevated Rear Missile Battery for Amber Siege Rocketeer */}
          {preset.label === 'rocketeer' && (
            <mesh position={[0, 1.55, -0.85]}>
              <boxGeometry args={[1.4, 0.65, 1.25]} />
              <meshStandardMaterial color="#fbbf24" metalness={0.62} roughness={0.36} />
            </mesh>
          )}
          {/* Tall Crackling Purple Roof Tesla Coils for Violet Volt Stalker Boss */}
          {preset.label === 'stalker' && (
            <group position={[0, 1.45, -0.35]}>
              <mesh position={[-0.45, 0.55, 0]}>
                <cylinderGeometry args={[0.09, 0.14, 1.2, 8]} />
                <meshBasicMaterial color="#c084fc" />
              </mesh>
              <mesh position={[0.45, 0.55, 0]}>
                <cylinderGeometry args={[0.09, 0.14, 1.2, 8]} />
                <meshBasicMaterial color="#c084fc" />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
}
