import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  CAM_START_FOV,
  CAM_START_POS,
  CAM_START_TARGET,
  CINEMATIC_DURATION_S,
  sampleEntryCinematic,
} from '../engine/entryCinematicTimeline';
import { DEBRIS_TITLE_CENTER } from '../engine/debrisTitleLayout';
import { audioEngine } from '../engine/audioEngine';
import { useGameStore } from '../store/gameStore';
import { VehicleRig, type MergedCarTemplate } from './VehicleRig';
import type { WeaponRigRefs } from './WeaponRig';
import { Procedural3DDebrisTitle } from './Procedural3DDebrisTitle';
import type { DestructionApi } from './DestructionFX';

const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();

export interface EntryCinematicDirectorProps {
  carTemplate: MergedCarTemplate;
  fxApiRef: { current: DestructionApi | null };
  onTransitionComplete?: () => void;
}

// 180-Second Seamless Action-Movie Entry Loop Director
// Drives real car.glb hero rig (with centered 4-wheel rig + 48-part WeaponRig),
// up to 8 stunt villain clones, Procedural3DDebrisTitle ("APEX CAR WAR"),
// explosion/lightning/thermal beam cues, and 0.85s swoop transition into live Chase Cam!
export function EntryCinematicDirector({
  carTemplate,
  fxApiRef,
  onTransitionComplete,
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

  const heroGroupRef = useRef<THREE.Group>(null);
  const villainGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const villainSpinRefs = useMemo(
    () => Array.from({ length: 8 }, () => ({ current: 0 })),
    []
  );

  // Refs driving the real 48-part WeaponRig inside VehicleRig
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
  const shockRecoilRef = useRef(0);
  const aimSightDistRef = useRef(55);
  const wheelSpinRef = useRef(0);
  const steerRef = useRef(0);
  const brakingRef = useRef(false);
  const nitroRef = useRef(false);
  const muzzleFlashRef = useRef(0);
  const missilePodRef = useRef(0);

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
      shockRecoilRef,
      aimSightDistRef,
    }),
    []
  );

  const clockRef = useRef(0);
  const transitionElapsedRef = useRef(0);
  const transStartPos = useRef(new THREE.Vector3(...CAM_START_POS));
  const transStartTarget = useRef(new THREE.Vector3(...CAM_START_TARGET));
  const transStartFov = useRef(CAM_START_FOV);
  const lastModeRef = useRef(gameMode);
  const lastExplosionKeyRef = useRef('');
  const telemetryAccumRef = useRef(0);
  const headlightsPierceRef = useRef(false);
  const towerCollapseRef = useRef(0);
  const crackBurstAccumRef = useRef(0);

  // Reset clock when user taps "REPLAY INTRO MOVIE" + lightweight inspection hook
  useEffect(() => {
    clockRef.current = 0;
    lastExplosionKeyRef.current = '';
  }, [cinematicResetSignal]);

  useEffect(() => {
    const win = window as unknown as { __apexSeekCinematic?: (sec: number) => void };
    win.__apexSeekCinematic = (sec: number) => {
      clockRef.current = ((sec % CINEMATIC_DURATION_S) + CINEMATIC_DURATION_S) % CINEMATIC_DURATION_S;
      lastExplosionKeyRef.current = '';
    };
    return () => {
      delete win.__apexSeekCinematic;
    };
  }, []);

  // Capture camera pose right when entering TRANSITION_TO_PLAY for a seamless 0.85s swoop
  useEffect(() => {
    if (lastModeRef.current === 'ENTRY_CINEMATIC' && gameMode === 'TRANSITION_TO_PLAY') {
      transitionElapsedRef.current = 0;
      transStartPos.current.copy(camera.position);
      const sample = sampleEntryCinematic(clockRef.current);
      transStartTarget.current.set(...sample.camera.target);
      transStartFov.current = (camera as THREE.PerspectiveCamera).fov || CAM_START_FOV;
      fxApiRef.current?.setThermalBeam(false, 0, 0, 0, 0, 0, 0);
    }
    lastModeRef.current = gameMode;
  }, [gameMode, camera, fxApiRef]);

  useFrame((_, rawDt) => {
    const store = useGameStore.getState();
    const mode = store.gameMode;
    if (mode === 'LIVE_GAMEPLAY') return;

    const dt = Math.min(rawDt, 0.05);
    const perspCam = camera as THREE.PerspectiveCamera;
    const fx = fxApiRef.current;

    if (mode === 'TRANSITION_TO_PLAY') {
      transitionElapsedRef.current += dt;
      const u = Math.min(1, transitionElapsedRef.current / 0.85);
      const ease = 1 - Math.pow(1 - u, 3);

      // Swoop smoothly right into the live Chase Cam behind player Lamborghini on Marble Dome [0, 2.6, 22]!
      _camGoal.set(0, 4.9, 28.2);
      _targetGoal.set(0, 2.7, -8);
      camera.position.lerpVectors(transStartPos.current, _camGoal, ease);
      _targetGoal.lerpVectors(transStartTarget.current, _targetGoal, ease);
      camera.lookAt(_targetGoal);
      perspCam.fov = THREE.MathUtils.lerp(transStartFov.current, 64, ease);
      perspCam.updateProjectionMatrix();

      if (u >= 1) {
        store.setGameMode('LIVE_GAMEPLAY');
        onTransitionComplete?.();
      }
      return;
    }

    // ENTRY_CINEMATIC: deterministic 180.0s seamless loop!
    const currentPreview = sampleEntryCinematic(clockRef.current);
    // Advance clock respecting dramatic slow-motion timeScale dips!
    // During Act 1 title smash (5.2..7.4) debris layout handles internal slow-mo so clock flows smoothly.
    clockRef.current = (clockRef.current + dt) % CINEMATIC_DURATION_S;
    const frame = sampleEntryCinematic(clockRef.current);

    headlightsPierceRef.current = frame.fx.headlightsPierce;
    towerCollapseRef.current = frame.fx.towerCollapseProgress;

    // Position Hero Lamborghini
    if (heroGroupRef.current) {
      heroGroupRef.current.position.set(frame.hero.x, frame.hero.y, frame.hero.z);
      heroGroupRef.current.rotation.set(frame.hero.pitch, frame.hero.yaw, frame.hero.roll);
    }

    // Animate 48-part WeaponRig & centered 4 wheels
    activeWeaponRef.current = frame.hero.weapon;
    turretYawRef.current = frame.hero.turretYaw;
    turretPitchRef.current = frame.hero.turretPitch;
    wheelSpinRef.current = frame.hero.wheelSpin;
    steerRef.current = frame.hero.steerAngle;
    nitroRef.current = frame.hero.nitroActive;
    brakingRef.current = frame.hero.speedKmh < 30;
    laserChargeRef.current = frame.hero.laserCharge;
    laserFiringRef.current = frame.hero.weapon === 'laser' && frame.hero.firing;
    missilePodRef.current = frame.hero.weapon === 'missile' ? 0.16 : 0;

    if (frame.hero.firing && frame.hero.weapon === 'vulcan') {
      barrelSpinRef.current += dt * 42;
      const alt = Math.sin(clockRef.current * 44) > 0;
      muzzleFlashLRef.current = alt ? 1 : 0.1;
      muzzleFlashRRef.current = alt ? 0.1 : 1;
      muzzleFlashRef.current = 1;
    } else {
      muzzleFlashLRef.current = Math.max(0, muzzleFlashLRef.current - dt * 10);
      muzzleFlashRRef.current = Math.max(0, muzzleFlashRRef.current - dt * 10);
      muzzleFlashRef.current = Math.max(0, muzzleFlashRef.current - dt * 10);
    }
    missileRecoilRef.current = frame.hero.firing && frame.hero.weapon === 'missile' ? 0.85 : Math.max(0, missileRecoilRef.current - dt * 4);
    shockRecoilRef.current = frame.hero.firing && frame.hero.weapon === 'shock' ? 0.85 : Math.max(0, shockRecoilRef.current - dt * 4);

    // Position up to 8 stunt villain clones
    for (let i = 0; i < frame.villains.length; i++) {
      const v = frame.villains[i];
      const grp = villainGroupRefs.current[i];
      if (!grp) continue;
      grp.visible = v.visible;
      if (v.visible) {
        grp.position.set(v.x, v.y, v.z);
        grp.rotation.set(v.pitch, v.yaw, v.roll);
        villainSpinRefs[i].current = v.spin;
      }
    }

    // Visual FX Triggers (Cracks, Explosions, Thermal Beam, Shock Bolts)
    if (fx) {
      // Gunfire chipping & sparking the center letters before smash (3.8s -> 5.2s)
      if (frame.fx.gunCrackTitle) {
        crackBurstAccumRef.current += dt;
        if (crackBurstAccumRef.current >= 0.08) {
          crackBurstAccumRef.current = 0;
          fx.spawnSparks(
            (Math.random() - 0.5) * 6,
            2.2 + Math.random() * 5.2,
            DEBRIS_TITLE_CENTER.z + 0.4,
            0, 0.3, 1, 7, 0xff9d2e, 14
          );
          fx.spawnMarbleDust((Math.random() - 0.5) * 5, 3.8, DEBRIS_TITLE_CENTER.z + 0.5, 4);
        }
      }

      // Thermal Laser Beam during Acts 3, 7, 8, 11
      if (frame.hero.weapon === 'laser' && frame.hero.firing) {
        const fwdX = Math.sin(frame.hero.yaw + frame.hero.turretYaw);
        const fwdZ = Math.cos(frame.hero.yaw + frame.hero.turretYaw);
        const tx = frame.act.index === 7 ? frame.hero.x : frame.hero.x + fwdX * 52;
        const ty = frame.act.index === 7 ? 0.5 : frame.hero.y + 1.2;
        const tz = frame.act.index === 7 ? frame.hero.z : frame.hero.z + fwdZ * 52;
        fx.setThermalBeam(true, frame.hero.x, frame.hero.y + 1.4, frame.hero.z, tx, ty, tz);
      } else {
        fx.setThermalBeam(false, 0, 0, 0, 0, 0, 0);
      }

      // Dual Flank Shock Arcs in Act 6 & Act 9
      if (frame.hero.weapon === 'shock' && frame.hero.firing && Math.random() < dt * 8) {
        const v0 = frame.villains[Math.floor(Math.random() * 4)];
        if (v0 && v0.visible) {
          fx.spawnLightningArc(frame.hero.x - 1.3, frame.hero.y + 0.9, frame.hero.z, v0.x, v0.y + 1.1, v0.z, 0.18);
          fx.spawnLightningArc(frame.hero.x + 1.3, frame.hero.y + 0.9, frame.hero.z, v0.x, v0.y + 1.1, v0.z, 0.18);
        }
      }

      // Key Explosion & Skyscraper Collapse Roars
      const cue = frame.fx.explosionCue;
      if (cue !== 'none') {
        const cueKey = `${frame.act.index}-${cue}`;
        if (lastExplosionKeyRef.current !== cueKey) {
          lastExplosionKeyRef.current = cueKey;
          if (cue === 'smash') {
            fx.spawnExplosion(0, 3.8, DEBRIS_TITLE_CENTER.z + 1, 1.85);
            fx.spawnMarbleDust(0, 4.2, DEBRIS_TITLE_CENTER.z, 24);
            audioEngine.playExplosion(true);
          } else if (cue === 'cataclysm') {
            fx.spawnExplosion(-24, 18, DEBRIS_TITLE_CENTER.z - 12, 2.2);
            fx.spawnExplosion(24, 18, DEBRIS_TITLE_CENTER.z - 12, 2.2);
            fx.spawnMarbleDust(0, 14, DEBRIS_TITLE_CENTER.z - 8, 30);
            audioEngine.playExplosion(true);
          } else {
            fx.spawnExplosion(frame.hero.x, Math.max(1.2, frame.hero.y), frame.hero.z + 8, 1.35);
            audioEngine.playExplosion(true);
          }
        }
      } else if (frame.act.index === 1 && frame.t < 2.0) {
        lastExplosionKeyRef.current = '';
      }
    }

    // Apply Camera Matrix with Damped Shake & Loop Roll
    const sAmt = frame.camera.shake * 0.35;
    const sx = Math.sin(clockRef.current * 47.0) * sAmt;
    const sy = Math.cos(clockRef.current * 39.0) * sAmt;
    camera.position.set(frame.camera.pos[0] + sx, frame.camera.pos[1] + sy, frame.camera.pos[2]);
    _targetGoal.set(...frame.camera.target);
    camera.lookAt(_targetGoal);
    if (Math.abs(frame.camera.rollRad) > 0.001) camera.rotateZ(frame.camera.rollRad);
    perspCam.fov = frame.camera.fov;
    perspCam.updateProjectionMatrix();

    // Feed dynamic dark-cyber action score & slow-mo audio dip
    audioEngine.updateCinematicScore(frame.t, frame.timeScale, store.audioMuted);
    audioEngine.update({
      rpm: THREE.MathUtils.clamp(0.2 + frame.hero.speedKmh / 260, 0.16, 0.98),
      speedKmh: frame.hero.speedKmh,
      throttle: frame.hero.speedKmh > 20 ? 0.95 : 0.15,
      nitroActive: frame.hero.nitroActive,
      driftIntensity: Math.abs(frame.hero.steerAngle) > 0.3 ? 0.65 : 0,
      muted: store.audioMuted,
      active: !store.audioMuted,
    });
    void currentPreview;

    // Update non-reactive cinematic telemetry ref at <= 25 Hz (ZERO setState in useFrame!)
    telemetryAccumRef.current += dt;
    if (telemetryAccumRef.current >= 0.04) {
      telemetryAccumRef.current = 0;
      const ct = store.cinematicTelemetry;
      ct.t = frame.t;
      ct.actIndex = frame.act.index;
      ct.chapterLabel = frame.chapterLabel;
      ct.timeFormatted = frame.timeFormatted;
      ct.timeScale = frame.timeScale;
      ct.bwImpactFlash = frame.fx.bwImpactFlash;
    }
  });

  if (gameMode === 'LIVE_GAMEPLAY') return null;

  const villainClasses: Array<'scout' | 'rammer' | 'rocketeer' | 'stalker'> = [
    'scout',
    'rammer',
    'rocketeer',
    'stalker',
    'scout',
    'rammer',
    'rocketeer',
    'stalker',
  ];

  return (
    <group>
      {/* Procedural 3D Explosion-Forged "APEX CAR WAR" Debris Title + Twin Collapsible Skyscrapers */}
      <Procedural3DDebrisTitle
        clockRef={clockRef}
        active={gameMode === 'ENTRY_CINEMATIC'}
        headlightsPierceRef={headlightsPierceRef}
        towerCollapseRef={towerCollapseRef}
      />

      {/* Cinematic Hero Lamborghini driven by deterministic 12-Act spline director */}
      <group ref={heroGroupRef} position={[0, 0.25, -36]}>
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
          brakingRef={brakingRef}
          nitroActiveRef={nitroRef}
          wheelSpinRef={wheelSpinRef}
          steeringAngleRef={steerRef}
          turretYawRef={turretYawRef}
          turretPitchRef={turretPitchRef}
          muzzleFlashRef={muzzleFlashRef}
          barrelSpinRef={barrelSpinRef}
          activeWeaponRef={activeWeaponRef}
          missilePodRef={missilePodRef}
          weaponRigRefs={weaponRigRefs}
        />
      </group>

      {/* Up to 8 Choreographed Stunt Villain Clones (real car.glb!) */}
      {villainClasses.map((vc, idx) => (
        <group
          key={idx}
          ref={(el) => {
            villainGroupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <VehicleRig
            paint={paint}
            aeroKit="stock"
            rimFinish="stealth-black"
            carTemplate={carTemplate}
            isEnemy
            enemyClass={vc}
            mutationTier={idx % 3}
            wheelSpinRef={villainSpinRefs[idx]}
          />
        </group>
      ))}
    </group>
  );
}
