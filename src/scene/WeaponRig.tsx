import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WeaponSlotId } from '../store/gameStore';
import {
  VULCAN_SPRING,
  getLaserTierSpec,
  stepSpring1D,
  type Spring1D,
} from '../engine/weaponPhysics';
import {
  ROCKET_TUBE_LOCAL_OFFSETS,
  sampleReloadArmPose,
  type RocketLauncherState,
} from '../engine/rocketLauncher';
import { createUnifiedHardwareMaterials } from '../weapons/unifiedWeaponMaterials';
import {
  RAILGUN_BLOOM_PART_COUNT,
  createWeaponTransformState,
  requestWeaponSwitch,
  sampleRailgunBloomPartPose,
  stepWeaponTransformState,
} from '../weapons/WeaponTransformRig';

const _bloomDummy = new THREE.Object3D();

export interface WeaponRigRefs {
  activeWeaponRef: { current: WeaponSlotId };
  turretYawRef: { current: number };
  turretPitchRef: { current: number };
  barrelSpinRef: { current: number };
  muzzleFlashLRef: { current: number }; // 0..1 alternating left barrel flash & recoil trigger
  muzzleFlashRRef: { current: number }; // 0..1 alternating right barrel flash & recoil trigger
  laserFiringRef: { current: boolean };
  laserChargeRef?: { current: number }; // 0..1 escalating 4-tier thermal-plasma charge
  missileRecoilRef: { current: number }; // 0..1 kickback on launch
  missileTubeUsedRef: { current: number }; // 0..6 cycling indicator
  rocketLauncherStateRef?: { current: RocketLauncherState }; // Shared 6-tube salvo + 3-cycle reload arm state
  rocketOverdriveRef?: { current: boolean }; // All-6 simultaneous salvo overdrive glow/punch
  shockRecoilRef: { current: number }; // 0..1 dual side recoil
  shockSlideZRef?: { current: number }; // -0.95..+0.72 3-DOF Mantis-Rail sweep
  shockDriftBiasRef?: { current: number }; // -1..+1 sideways drift bias
  shockFarLiftRef?: { current: number }; // 0..1 far pod elevates over roofline
  aimSightDistRef?: { current: number }; // subtle barrel sightline length
  // Optional world-space output nodes written zero-alloc each frame for tracers/shells/laser origin
  leftMuzzleWorldRef?: { current: THREE.Vector3 };
  rightMuzzleWorldRef?: { current: THREE.Vector3 };
  railgunMuzzleWorldRef?: { current: THREE.Vector3 };
  breechWorldRef?: { current: THREE.Vector3 };
  recoilChassisPitchRef?: { current: number };
  recoilChassisRollRef?: { current: number };
}

export interface WeaponRigProps {
  refs: WeaponRigRefs;
  carbonMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  accentHex?: string;
}

function damp(cur: number, target: number, rate: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

const _tmpVec = new THREE.Vector3();
const _cOuter = new THREE.Color();
const _cCore = new THREE.Color();

// Single-Source-of-Truth 4-Bay Mechanical Weapon Rig (used identically by Live Gameplay & Cinematic):
// - Slot 1 VULCAN: turretYawBase -> elevationCradle -> leftBarrelGroup / rightBarrelGroup
//   (rotary 3-barrel cluster + hydraulic recoil sleeve + breechBolt), spring slam -0.34 Z
//   (k=190, d=18), spin +32 rad/s with smooth spin-down, cradle kick -0.08 Z & +0.05 rad pitch,
//   crossed 3-plane star muzzle flash (0.5 -> 1.55 -> 0 over 50ms, random roll) + pooled amber
//   dynamic PointLight (#ff9d2e, intensity 16, distance 14) illuminating hood & walls.
// - Slot 2 CUBOID RAILGUN (4-Tier Thermal-Plasma Laser): Sleek chamfered dark titanium & obsidian
//   cuboid body on twin hydraulic recoil rails, 4 motorized glowing side heat-sink shrouds sliding
//   outward +0.14, exposed magnetic accelerator core channel shifting exact Red -> Yellow -> Purple
//   -> Electric Blue, carriage recoil -0.12 / -0.22 / -0.34 / -0.48.
// - Slot 3 MISSILE: Hinged rear deck hatch 0° -> 52° + hydraulic scissor arm + 6-tube missile pod.
// - Slot 4 SHOCK: Dual 3-DOF Mantis-Rail flank shocker pods with crackling cyan prongs.
export function WeaponRig({ refs, carbonMat, chromeMat }: WeaponRigProps) {
  const turretRootRef = useRef<THREE.Group>(null);
  const turretYawBaseRef = useRef<THREE.Group>(null);
  const elevationCradleRef = useRef<THREE.Group>(null);

  // Vulcan hierarchical assemblies
  const vulcanGroupRef = useRef<THREE.Group>(null);
  const leftBarrelGroupRef = useRef<THREE.Group>(null);
  const rightBarrelGroupRef = useRef<THREE.Group>(null);
  const barrelSpinLRef = useRef<THREE.Group>(null);
  const barrelSpinRRef = useRef<THREE.Group>(null);
  const sleeveLRef = useRef<THREE.Mesh>(null);
  const sleeveRRef = useRef<THREE.Mesh>(null);
  const breechBoltRef = useRef<THREE.Mesh>(null);
  const leftMuzzleNodeRef = useRef<THREE.Object3D>(null);
  const rightMuzzleNodeRef = useRef<THREE.Object3D>(null);
  const flashStarLRef = useRef<THREE.Group>(null);
  const flashStarRRef = useRef<THREE.Group>(null);
  const muzzlePointLightRef = useRef<THREE.PointLight>(null);

  // Sleek Chamfered Titanium-and-Obsidian Cuboid Railgun (replaces boxy clamp & octahedron!)
  const railgunGroupRef = useRef<THREE.Group>(null);
  const railgunCarriageRef = useRef<THREE.Group>(null);
  const railgunMuzzleNodeRef = useRef<THREE.Object3D>(null);
  const shroudTopLRef = useRef<THREE.Mesh>(null);
  const shroudTopRRef = useRef<THREE.Mesh>(null);
  const shroudBotLRef = useRef<THREE.Mesh>(null);
  const shroudBotRRef = useRef<THREE.Mesh>(null);
  const accelCoreRef = useRef<THREE.Mesh>(null);
  const railMuzzleGlowRef = useRef<THREE.Mesh>(null);
  const sightlineRef = useRef<THREE.Mesh>(null);
  const bloomInstancedRef = useRef<THREE.InstancedMesh>(null);
  const transformStateRef = useRef(createWeaponTransformState('vulcan'));

  // Rear deck twin clam-shell outward doors + vertical elevating 6-tube open-breech rocket pod + zero-clip rear reload arm
  const deckDoorLRef = useRef<THREE.Group>(null);
  const deckDoorRRef = useRef<THREE.Group>(null);
  const missilePodGroupRef = useRef<THREE.Group>(null);
  const scissorArmARef = useRef<THREE.Mesh>(null);
  const scissorArmBRef = useRef<THREE.Mesh>(null);
  const rocketMeshRefs = useRef<Array<THREE.Group | null>>([null, null, null, null, null, null]);
  const tubeSmokeRefs = useRef<Array<THREE.Mesh | null>>([null, null, null, null, null, null]);
  const reloadArmBaseRef = useRef<THREE.Group>(null);
  const reloadArmForearmRef = useRef<THREE.Group>(null);
  const reloadArmRamRef = useRef<THREE.Group>(null);
  const reloadClawRocketsRef = useRef<THREE.Group>(null);
  const reloadMagGlowRef = useRef<THREE.Mesh>(null);

  // Dual 3-DOF Mantis-Rail flank shocker pods
  const sideHatchLRef = useRef<THREE.Mesh>(null);
  const sideHatchRRef = useRef<THREE.Mesh>(null);
  const teslaArmLRef = useRef<THREE.Group>(null);
  const teslaArmRRef = useRef<THREE.Group>(null);
  const idleArcLineLRef = useRef<THREE.Mesh>(null);
  const idleArcLineRRef = useRef<THREE.Mesh>(null);

  // Spring-damper mechanical state (ZERO React state updates or GC allocs in useFrame)
  const springLRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const springRRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const cradleZSpringRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const cradlePitchSpringRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const chassisPitchSpringRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const chassisRollSpringRef = useRef<Spring1D>({ pos: 0, vel: 0 });
  const railCarriageSpringRef = useRef<Spring1D>({ pos: 0, vel: 0 });

  const mechRef = useRef({
    turretY: 1.26,
    laserDeploy: 0,
    hatchAngle: 0,
    missileLift: 0,
    missileFlip: 0,
    sideHatchOpen: 0,
    shockExtend: 0,
    missileRecoilZ: 0,
    shockRecoilZ: 0,
    shockSlideZ: 0.05,
    shockDriftBias: 0,
    shockFarLift: 0,
    prevFlashL: 0,
    prevFlashR: 0,
    flashTimerL: 0,
    flashTimerR: 0,
    flashRollL: 0,
    flashRollR: 0,
    spinL: 0,
    spinR: 0,
    spinVelL: 0,
    spinVelR: 0,
    breechKick: 0,
    arcPhase: 0,
  });

  const hw = useMemo(() => createUnifiedHardwareMaterials(), []);

  const mats = useMemo(() => {
    const railHeatSinkMat = new THREE.MeshStandardMaterial();
    railHeatSinkMat.color.set('#ff1a24');
    railHeatSinkMat.emissive.set('#ff1a24');
    railHeatSinkMat.emissiveIntensity = 2.6;
    railHeatSinkMat.roughness = 0.25;
    railHeatSinkMat.metalness = 0.6;

    const accelCoreMat = new THREE.MeshBasicMaterial();
    accelCoreMat.color.set('#ffcccc');
    accelCoreMat.transparent = true;
    accelCoreMat.opacity = 0.95;
    accelCoreMat.blending = THREE.AdditiveBlending;
    accelCoreMat.depthWrite = false;

    const cyanArc = new THREE.MeshBasicMaterial();
    cyanArc.color.set('#38bdf8');
    cyanArc.transparent = true;
    cyanArc.opacity = 0.92;
    cyanArc.blending = THREE.AdditiveBlending;
    cyanArc.depthWrite = false;

    const starFlashMat = new THREE.MeshBasicMaterial();
    starFlashMat.color.set('#ffcf6e');
    starFlashMat.transparent = true;
    starFlashMat.opacity = 0.96;
    starFlashMat.blending = THREE.AdditiveBlending;
    starFlashMat.depthWrite = false;
    starFlashMat.side = THREE.DoubleSide;

    const sightMat = new THREE.MeshBasicMaterial();
    sightMat.color.set('#ffaa33');
    sightMat.transparent = true;
    sightMat.opacity = 0.2;
    sightMat.blending = THREE.AdditiveBlending;
    sightMat.depthWrite = false;

    const opticGlass = new THREE.MeshBasicMaterial();
    opticGlass.color.set('#38e8ff');
    opticGlass.transparent = true;
    opticGlass.opacity = 0.85;

    return {
      gunmetal: hw.barrelGunmetal,
      titanium: hw.frameTitanium,
      obsidian: hw.armorObsidian,
      copper: hw.servoBronze,
      chrome: hw.hydraulicChrome,
      orangeGlow: hw.accentStrip,
      warheadWhite: hw.warheadWhite,
      warheadRed: hw.warheadCrimson,
      hatchMetal: hw.armorObsidian,
      railHeatSinkMat,
      accelCoreMat,
      cyanArc,
      starFlashMat,
      sightMat,
      opticGlass,
    };
  }, [hw]);

  useEffect(() => {
    return () => {
      hw.dispose();
      mats.railHeatSinkMat.dispose();
      mats.accelCoreMat.dispose();
      mats.cyanArc.dispose();
      mats.starFlashMat.dispose();
      mats.sightMat.dispose();
      mats.opticGlass.dispose();
    };
  }, [mats, hw]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const m = mechRef.current;
    const active = refs.activeWeaponRef.current;
    const trState = transformStateRef.current;
    requestWeaponSwitch(trState, active);
    stepWeaponTransformState(trState, dt);

    const isVulcan = active === 'vulcan';
    const isLaser = active === 'laser';
    const isMissile = active === 'missile';
    const isShock = active === 'shock';

    // Smooth deployment lerps
    const targetTurretY = isVulcan || isLaser ? 1.26 : 0.96;
    m.turretY = damp(m.turretY, targetTurretY, 7.5, dt);
    // Sequential non-clipping deployment:
    // 1. Twin clam-shell bay doors swing wide outward (0 -> 98°) FIRST
    // 2. Scissor lift raises pod vertically above roof line (ONLY when doors clear!)
    // 3. Pod pitches gently forward toward target (NEVER flipping backward into deck!)
    m.hatchAngle = damp(m.hatchAngle, isMissile ? (98 * Math.PI) / 180 : 0.0, 12.0, dt);
    const doorsClear = m.hatchAngle > 0.75;
    m.missileLift = damp(m.missileLift, isMissile && doorsClear ? 0.74 : 0.0, 10.5, dt);
    m.missileFlip = damp(m.missileFlip, isMissile && m.missileLift > 0.42 ? 1.0 : 0.0, 13.0, dt);
    m.sideHatchOpen = damp(m.sideHatchOpen, isShock ? 1.0 : 0.0, 7.0, dt);
    m.shockExtend = damp(m.shockExtend, isShock && m.sideHatchOpen > 0.3 ? 1.0 : 0.0, 7.0, dt);

    // ── Detect new Vulcan left/right shot pulses for mechanical spring recoil ──
    const fL = refs.muzzleFlashLRef.current;
    const fR = refs.muzzleFlashRRef.current;
    if (isVulcan && fL > 0.55 && fL > m.prevFlashL + 0.18) {
      springLRef.current.pos = VULCAN_SPRING.barrelKickZ;
      springLRef.current.vel = -2.4;
      cradleZSpringRef.current.pos = VULCAN_SPRING.cradleKickZ;
      cradlePitchSpringRef.current.pos = VULCAN_SPRING.cradlePitchRad;
      chassisPitchSpringRef.current.pos += VULCAN_SPRING.chassisPitchImpulse;
      chassisRollSpringRef.current.pos += VULCAN_SPRING.chassisRollImpulse;
      m.spinVelL = VULCAN_SPRING.spinImpulseRadS;
      m.flashTimerL = VULCAN_SPRING.muzzleFlashDurationS;
      m.flashRollL = Math.random() * Math.PI * 2;
      m.breechKick = -0.14;
    }
    if (isVulcan && fR > 0.55 && fR > m.prevFlashR + 0.18) {
      springRRef.current.pos = VULCAN_SPRING.barrelKickZ;
      springRRef.current.vel = -2.4;
      cradleZSpringRef.current.pos = VULCAN_SPRING.cradleKickZ;
      cradlePitchSpringRef.current.pos = VULCAN_SPRING.cradlePitchRad;
      chassisPitchSpringRef.current.pos += VULCAN_SPRING.chassisPitchImpulse;
      chassisRollSpringRef.current.pos -= VULCAN_SPRING.chassisRollImpulse;
      m.spinVelR = VULCAN_SPRING.spinImpulseRadS;
      m.flashTimerR = VULCAN_SPRING.muzzleFlashDurationS;
      m.flashRollR = Math.random() * Math.PI * 2;
      m.breechKick = -0.14;
    }
    m.prevFlashL = fL;
    m.prevFlashR = fR;

    // Step crisp recoil springs (k=190, damping=18)
    const kickL = stepSpring1D(springLRef.current, 0, VULCAN_SPRING.stiffness, VULCAN_SPRING.damping, dt);
    const kickR = stepSpring1D(springRRef.current, 0, VULCAN_SPRING.stiffness, VULCAN_SPRING.damping, dt);
    const cradleKickZ = stepSpring1D(cradleZSpringRef.current, 0, 140, 16, dt);
    const cradlePitch = stepSpring1D(cradlePitchSpringRef.current, 0, 140, 16, dt);
    const chPitch = stepSpring1D(chassisPitchSpringRef.current, 0, 95, 14, dt);
    const chRoll = stepSpring1D(chassisRollSpringRef.current, 0, 95, 14, dt);
    m.breechKick = damp(m.breechKick, 0, 24, dt);

    if (refs.recoilChassisPitchRef) refs.recoilChassisPitchRef.current = chPitch;
    if (refs.recoilChassisRollRef) refs.recoilChassisRollRef.current = chRoll;

    // Smooth barrel rotary spin-up / spin-down
    m.spinVelL *= Math.exp(-4.2 * dt);
    m.spinVelR *= Math.exp(-4.2 * dt);
    m.spinL += m.spinVelL * dt;
    m.spinR += m.spinVelR * dt;

    // ── Top Turret Position & Aim Rotation ──
    if (turretRootRef.current) {
      turretRootRef.current.position.y = m.turretY;
    }
    if (turretYawBaseRef.current) {
      turretYawBaseRef.current.rotation.y = isVulcan || isLaser ? refs.turretYawRef.current : 0;
    }
    if (elevationCradleRef.current) {
      const charge = refs.laserChargeRef?.current ?? 0;
      const tier = getLaserTierSpec(charge);
      const vibAmp = isLaser ? (refs.laserFiringRef.current ? 0.018 : charge * 0.014) : 0;
      const vib = vibAmp > 0 ? Math.sin(performance.now() * (0.12 + charge * 0.16)) * vibAmp : 0;
      const targetRailZ = isLaser
        ? (refs.laserFiringRef.current ? tier.carriageRecoilZ : -charge * 0.11)
        : 0;
      const railKickZ = stepSpring1D(railCarriageSpringRef.current, targetRailZ, 210, 20, dt);

      elevationCradleRef.current.position.z = 0.1 + (isVulcan ? cradleKickZ : 0);
      elevationCradleRef.current.rotation.x =
        isVulcan || isLaser ? refs.turretPitchRef.current + (isVulcan ? cradlePitch : vib * 0.35) : 0.12;

      if (railgunCarriageRef.current) {
        railgunCarriageRef.current.position.z = 0.12 + railKickZ + vib;
      }
    }

    // Toggle cleanly between Vulcan Twin Rotary Turret and Cuboid Railgun via 2-phase transform state
    const bloomVal = trState.railgunBloom > 0.001 ? trState.railgunBloom : m.laserDeploy;
    const showVulcan = bloomVal < 0.45 && (isVulcan || isMissile || isShock);
    if (vulcanGroupRef.current) {
      vulcanGroupRef.current.visible = showVulcan;
      const scaleOut = Math.max(0.01, 1 - bloomVal * 2.1);
      vulcanGroupRef.current.scale.set(scaleOut, scaleOut, 1);
    }
    if (railgunGroupRef.current) {
      const showRail = bloomVal > 0.12;
      railgunGroupRef.current.visible = showRail;
      const rs = Math.min(1, bloomVal * 1.15);
      railgunGroupRef.current.scale.set(rs, rs, 0.75 + 0.25 * rs);
    }
    const bloomMesh = bloomInstancedRef.current;
    if (bloomMesh) {
      const showBloom = bloomVal > 0.04 && bloomVal < 0.99;
      bloomMesh.visible = showBloom;
      if (showBloom) {
        for (let bi = 0; bi < RAILGUN_BLOOM_PART_COUNT; bi++) {
          const bp = sampleRailgunBloomPartPose(bi, bloomVal);
          _bloomDummy.position.set(bp.x, bp.y, bp.z);
          _bloomDummy.scale.set(bp.scaleX, bp.scaleY, bp.scaleZ);
          _bloomDummy.rotation.set(0, 0, 0);
          _bloomDummy.updateMatrix();
          bloomMesh.setMatrixAt(bi, _bloomDummy.matrix);
        }
        bloomMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // ── SLOT 1 VULCAN: Barrels, Hydraulic Sleeves, Breech Bolt, 3-Plane Star Flash & Hood Light ──
    if (leftBarrelGroupRef.current) leftBarrelGroupRef.current.position.set(0.24, 0, 0.52 + kickL);
    if (rightBarrelGroupRef.current) rightBarrelGroupRef.current.position.set(-0.24, 0, 0.52 + kickR);
    if (barrelSpinLRef.current) barrelSpinLRef.current.rotation.z = m.spinL + refs.barrelSpinRef.current * 0.35;
    if (barrelSpinRRef.current) barrelSpinRRef.current.rotation.z = -(m.spinR + refs.barrelSpinRef.current * 0.35);
    if (sleeveLRef.current) sleeveLRef.current.position.z = -0.22 - kickL * 0.28;
    if (sleeveRRef.current) sleeveRRef.current.position.z = -0.22 - kickR * 0.28;
    if (breechBoltRef.current) breechBoltRef.current.position.z = -0.18 + m.breechKick;

    // 50ms crossed-star muzzle flash pulsing 0.5 -> 1.55 -> 0.0
    m.flashTimerL = Math.max(0, m.flashTimerL - dt);
    m.flashTimerR = Math.max(0, m.flashTimerR - dt);
    const dur = VULCAN_SPRING.muzzleFlashDurationS;

    if (flashStarLRef.current) {
      const activeL = isVulcan && m.flashTimerL > 0;
      flashStarLRef.current.visible = activeL;
      if (activeL) {
        const u = 1 - m.flashTimerL / dur; // 0 -> 1
        const s = u < 0.3 ? 0.5 + (u / 0.3) * 1.05 : Math.max(0, 1.55 * (1 - (u - 0.3) / 0.7));
        flashStarLRef.current.scale.set(s, s, s);
        flashStarLRef.current.rotation.z = m.flashRollL;
      }
    }
    if (flashStarRRef.current) {
      const activeR = isVulcan && m.flashTimerR > 0;
      flashStarRRef.current.visible = activeR;
      if (activeR) {
        const u = 1 - m.flashTimerR / dur;
        const s = u < 0.3 ? 0.5 + (u / 0.3) * 1.05 : Math.max(0, 1.55 * (1 - (u - 0.3) / 0.7));
        flashStarRRef.current.scale.set(s, s, s);
        flashStarRRef.current.rotation.z = m.flashRollR;
      }
    }

    // Pooled dynamic amber PointLight (#ff9d2e, intensity 16, distance 14) illuminating car hood & walls
    if (muzzlePointLightRef.current) {
      const normL = m.flashTimerL / dur;
      const normR = m.flashTimerR / dur;
      const peak = Math.max(normL, normR);
      if (isVulcan && peak > 0.02) {
        muzzlePointLightRef.current.position.set(normL >= normR ? 0.24 : -0.24, 0.08, 1.38);
        muzzlePointLightRef.current.intensity = 16.0 * peak;
      } else {
        muzzlePointLightRef.current.intensity = 0;
      }
    }

    // ── SLOT 2 CUBOID RAILGUN: 4 Motorized Shrouds (+0.14) & 4-Tier Core Channel ──
    const charge = refs.laserChargeRef?.current ?? 0;
    const tier = getLaserTierSpec(charge);
    const spread = isLaser ? tier.shroudSpread * m.laserDeploy : 0;
    if (shroudTopLRef.current) shroudTopLRef.current.position.set(0.16 + spread, 0.1 + spread * 0.45, 0.34);
    if (shroudTopRRef.current) shroudTopRRef.current.position.set(-(0.16 + spread), 0.1 + spread * 0.45, 0.34);
    if (shroudBotLRef.current) shroudBotLRef.current.position.set(0.16 + spread, -(0.1 + spread * 0.45), 0.34);
    if (shroudBotRRef.current) shroudBotRRef.current.position.set(-(0.16 + spread), -(0.1 + spread * 0.45), 0.34);

    _cOuter.set(tier.outerHex);
    _cCore.set(tier.coreHex);
    mats.railHeatSinkMat.color.copy(_cOuter);
    mats.railHeatSinkMat.emissive.copy(_cOuter);
    mats.railHeatSinkMat.emissiveIntensity = isLaser ? 1.8 + charge * 3.8 : 0.4;
    mats.accelCoreMat.color.copy(_cCore);

    if (accelCoreRef.current) {
      const s = 0.72 + charge * 0.55 + (refs.laserFiringRef.current ? 0.35 : 0);
      accelCoreRef.current.scale.set(s, s, 1);
    }
    if (railMuzzleGlowRef.current) {
      railMuzzleGlowRef.current.visible = isLaser && (charge > 0.08 || refs.laserFiringRef.current);
      const gs = 0.42 + charge * 0.55 + (refs.laserFiringRef.current ? 0.35 : 0);
      railMuzzleGlowRef.current.scale.set(gs, gs, gs * 0.72);
    }

    // Export exact world-space muzzle & breech positions (zero allocs!)
    if (refs.leftMuzzleWorldRef && leftMuzzleNodeRef.current) {
      leftMuzzleNodeRef.current.getWorldPosition(refs.leftMuzzleWorldRef.current);
    }
    if (refs.rightMuzzleWorldRef && rightMuzzleNodeRef.current) {
      rightMuzzleNodeRef.current.getWorldPosition(refs.rightMuzzleWorldRef.current);
    }
    if (refs.railgunMuzzleWorldRef && railgunMuzzleNodeRef.current) {
      railgunMuzzleNodeRef.current.getWorldPosition(refs.railgunMuzzleWorldRef.current);
    }
    if (refs.breechWorldRef && breechBoltRef.current) {
      breechBoltRef.current.getWorldPosition(_tmpVec);
      refs.breechWorldRef.current.copy(_tmpVec);
    }

    // ── Subtle Sightline toward Crosshair Target ──
    if (sightlineRef.current) {
      const dist = refs.aimSightDistRef?.current ?? 0;
      const showSight = dist > 2 && (isVulcan || (isLaser && !refs.laserFiringRef.current));
      sightlineRef.current.visible = showSight;
      if (showSight) {
        const len = Math.min(48, dist);
        sightlineRef.current.scale.set(1, len, 1);
        sightlineRef.current.position.set(0, 0.04, 1.1 + len * 0.5);
        mats.sightMat.color.copy(isLaser ? _cOuter : _cCore.set('#ffbf47'));
      }
    }

    // ── SLOT 3 MISSILE: Twin Clam-Shell Doors + Elevating Open-Breech 6-Tube Pod + Zero-Clip Rear Reload Arm ──
    if (deckDoorLRef.current) deckDoorLRef.current.rotation.z = m.hatchAngle;
    if (deckDoorRRef.current) deckDoorRRef.current.rotation.z = -m.hatchAngle;
    const launcherRecoilZ = refs.missileRecoilRef.current > 0.08 ? -0.22 * refs.missileRecoilRef.current : 0;
    m.missileRecoilZ = damp(m.missileRecoilZ, launcherRecoilZ, 24.0, dt);
    const podVisible = m.missileLift > 0.04 || m.hatchAngle > 0.25;
    const podCenterY = 0.74 + m.missileLift;
    if (missilePodGroupRef.current) {
      missilePodGroupRef.current.visible = podVisible;
      const overdrivePunch = refs.rocketOverdriveRef?.current ? -0.26 : 0;
      missilePodGroupRef.current.position.set(0, podCenterY, -1.30 + m.missileRecoilZ + overdrivePunch);
      // Clean forward elevation ONLY after clearing roof line — zero deck interpenetration!
      const aimPitch = -0.09 + Math.max(-0.18, Math.min(0.14, refs.turretPitchRef.current * 0.4));
      missilePodGroupRef.current.rotation.x = aimPitch * m.missileFlip;
    }
    mats.orangeGlow.color.set(
      isMissile
        ? refs.rocketOverdriveRef?.current
          ? '#ff1a2c'
          : '#ff4e1a'
        : isLaser
        ? '#38e8ff'
        : isShock
        ? '#38bdf8'
        : '#ffaa33'
    );
    if (scissorArmARef.current && scissorArmBRef.current) {
      const showScissor = m.missileLift > 0.04;
      scissorArmARef.current.visible = showScissor;
      scissorArmBRef.current.visible = showScissor;
      const liftRatio = Math.min(1, m.missileLift / 0.74);
      const ang = 0.22 + (1 - liftRatio) * 0.78;
      scissorArmARef.current.position.set(0.32, 0.72 + m.missileLift * 0.48, -1.30);
      scissorArmBRef.current.position.set(-0.32, 0.72 + m.missileLift * 0.48, -1.30);
      scissorArmARef.current.scale.set(1, 0.45 + liftRatio * 0.85, 1);
      scissorArmBRef.current.scale.set(1, 0.45 + liftRatio * 0.85, 1);
      scissorArmARef.current.rotation.x = ang;
      scissorArmBRef.current.rotation.x = -ang;
    }

    const rState = refs.rocketLauncherStateRef?.current;
    const usedFallback = refs.missileTubeUsedRef.current;
    for (let i = 0; i < 6; i++) {
      const loaded = rState ? rState.tubesLoaded[i] : i >= usedFallback;
      const rocketGrp = rocketMeshRefs.current[i];
      if (rocketGrp) {
        rocketGrp.visible = loaded;
      }
      const smokeMesh = tubeSmokeRefs.current[i];
      if (smokeMesh) {
        const sVal = rState ? rState.tubeSmoke[i] : (!loaded && podVisible ? 0.55 : 0);
        smokeMesh.visible = podVisible && !loaded && sVal > 0.05;
        if (smokeMesh.visible) {
          const drift = (1 - sVal) * 0.4;
          smokeMesh.position.z = 0.46 + drift;
          const sc = 0.55 + (1 - sVal) * 0.9;
          smokeMesh.scale.set(sc, sc, sc * 1.45);
        }
      }
    }

    // Zero-Collision Rear Articulated Robotic Reload Arm (stays strictly behind open rear breech z=-1.74!)
    const reloading = rState ? rState.reloading : false;
    const reloadElapsed = rState ? rState.reloadElapsed : 0;
    const armPose = sampleReloadArmPose(reloading && podVisible && m.missileLift > 0.45, reloadElapsed);
    if (reloadArmBaseRef.current) {
      reloadArmBaseRef.current.visible = armPose.visible;
      if (armPose.visible) {
        // Anchored solidly behind bay at z=-2.18 so forearm clears trunk & pod walls at every angle!
        reloadArmBaseRef.current.position.set(0, 0.84, -2.18);
        reloadArmBaseRef.current.rotation.x = 0;
      }
    }
    if (reloadArmForearmRef.current && armPose.visible) {
      // Smoothly lift vertically along rear track straight behind target tube row (0=top, 1=mid, 2=bot)
      const targetRowWorldY = podCenterY + armPose.targetTubeY;
      reloadArmForearmRef.current.position.set(0, Math.max(0.22, targetRowWorldY - 0.84), 0.0);
      reloadArmForearmRef.current.rotation.x = 0;
    }
    if (reloadArmRamRef.current && armPose.visible) {
      // Horizontal straight-line ram stroke into open rear breech (clamped so claw stops cleanly at z=-1.78!)
      const ramStroke = Math.max(-0.28, Math.min(0.18, armPose.ramOffsetZ));
      reloadArmRamRef.current.position.set(0, 0, ramStroke);
    }
    if (reloadClawRocketsRef.current) {
      reloadClawRocketsRef.current.visible = armPose.visible && armPose.holdingRockets;
    }
    if (reloadMagGlowRef.current) {
      reloadMagGlowRef.current.visible = podVisible && reloading;
    }

    // ── SLOT 4 SHOCK: Dual 3-DOF Mantis-Rail Flank Shocker Pods ──
    if (sideHatchLRef.current && sideHatchRRef.current) {
      const slideZ = m.sideHatchOpen * 0.62;
      sideHatchLRef.current.position.z = -0.18 - slideZ;
      sideHatchRRef.current.position.z = -0.18 - slideZ;
      const slideY = 0.52 + m.sideHatchOpen * 0.06;
      sideHatchLRef.current.position.y = slideY;
      sideHatchRRef.current.position.y = slideY;
    }
    m.shockRecoilZ = damp(m.shockRecoilZ, refs.shockRecoilRef.current > 0.15 ? -0.22 : 0, 22.0, dt);
    const tgtSlideZ = isShock ? (refs.shockSlideZRef?.current ?? 0.05) : 0.05;
    const tgtBias = isShock ? (refs.shockDriftBiasRef?.current ?? 0) : 0;
    const tgtFarLift = isShock ? (refs.shockFarLiftRef?.current ?? 0) : 0;
    m.shockSlideZ = damp(m.shockSlideZ, tgtSlideZ, 10.0, dt);
    m.shockDriftBias = damp(m.shockDriftBias, tgtBias, 9.0, dt);
    m.shockFarLift = damp(m.shockFarLift, tgtFarLift, 9.0, dt);

    const baseExtX = 0.85 + m.shockExtend * 0.43;
    const liftL = m.shockFarLift * Math.max(0, -m.shockDriftBias);
    const liftR = m.shockFarLift * Math.max(0, m.shockDriftBias);
    const xL = baseExtX - liftL * 0.56 + Math.max(0, m.shockDriftBias) * 0.1 * m.shockExtend;
    const xR = -(baseExtX - liftR * 0.56 + Math.max(0, -m.shockDriftBias) * 0.1 * m.shockExtend);
    const yL = 0.58 + liftL * 0.66;
    const yR = 0.58 + liftR * 0.66;

    if (teslaArmLRef.current && teslaArmRRef.current) {
      teslaArmLRef.current.visible = m.sideHatchOpen > 0.04;
      teslaArmRRef.current.visible = m.sideHatchOpen > 0.04;
      teslaArmLRef.current.position.set(xL, yL, m.shockSlideZ + m.shockRecoilZ);
      teslaArmRRef.current.position.set(xR, yR, m.shockSlideZ + m.shockRecoilZ);
      teslaArmLRef.current.rotation.z = liftL * 0.34;
      teslaArmRRef.current.rotation.z = -liftR * 0.34;
    }
    m.arcPhase += dt * 36;
    const showIdleArc = m.shockExtend > 0.7;
    if (idleArcLineLRef.current) {
      idleArcLineLRef.current.visible = showIdleArc && Math.sin(m.arcPhase) > -0.25;
      idleArcLineLRef.current.rotation.z = Math.sin(m.arcPhase * 1.9) * 0.45;
      idleArcLineLRef.current.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    }
    if (idleArcLineRRef.current) {
      idleArcLineRRef.current.visible = showIdleArc && Math.cos(m.arcPhase * 1.15) > -0.25;
      idleArcLineRRef.current.rotation.z = Math.cos(m.arcPhase * 2.1) * 0.45;
      idleArcLineRRef.current.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    }
  });

  return (
    <group name="weapon-rig-4bay">
      {/* ── SHARED UNIFIED ARSENAL SPINE MANIFOLD (flush inside engine deck — zero poking!) ── */}
      <group name="unified-spine-manifold">
        <mesh position={[0, 0.78, -1.30]} material={mats.obsidian}>
          <boxGeometry args={[0.96, 0.05, 1.18]} />
        </mesh>
        <mesh position={[0.46, 0.80, -1.30]} material={mats.titanium}>
          <boxGeometry args={[0.045, 0.055, 1.22]} />
        </mesh>
        <mesh position={[-0.46, 0.80, -1.30]} material={mats.titanium}>
          <boxGeometry args={[0.045, 0.055, 1.22]} />
        </mesh>
        <mesh position={[0, 0.78, -1.86]} material={mats.gunmetal}>
          <boxGeometry args={[0.66, 0.055, 0.16]} />
        </mesh>
        {/* Twin bronze busbar power conduits linking turret to rear modules */}
        <mesh position={[0.34, 0.81, -1.04]} material={mats.copper}>
          <boxGeometry args={[0.026, 0.02, 1.04]} />
        </mesh>
        <mesh position={[-0.34, 0.81, -1.04]} material={mats.copper}>
          <boxGeometry args={[0.026, 0.02, 1.04]} />
        </mesh>
      </group>

      {/* ── BAYS 1 & 2: TOP ROOF TURRET (VULCAN <-> CUBOID RAILGUN) ── */}
      <group ref={turretRootRef} position={[0, 1.26, -0.25]} name="roof-turret-rig">
        <mesh material={mats.hatchMetal}>
          <cylinderGeometry args={[0.38, 0.46, 0.14, 8]} />
        </mesh>
        <mesh position={[0, -0.04, 0]} material={carbonMat}>
          <cylinderGeometry args={[0.48, 0.5, 0.06, 8]} />
        </mesh>

        {/* turretYawBase */}
        <group ref={turretYawBaseRef} position={[0, 0.1, 0]} name="turret-yaw-base">
          <mesh material={mats.gunmetal}>
            <boxGeometry args={[0.7, 0.16, 0.54]} />
          </mesh>
          <mesh position={[0.36, 0.04, 0]} material={carbonMat}>
            <boxGeometry args={[0.08, 0.24, 0.36]} />
          </mesh>
          <mesh position={[-0.36, 0.04, 0]} material={carbonMat}>
            <boxGeometry args={[0.08, 0.24, 0.36]} />
          </mesh>

          {/* elevationCradle */}
          <group ref={elevationCradleRef} position={[0, 0.04, 0.1]} name="elevation-cradle">
            {/* Shared Dynamic Amber Muzzle PointLight illuminating car hood & nearby walls */}
            <pointLight
              ref={muzzlePointLightRef}
              color="#ff9d2e"
              intensity={0}
              distance={14}
              decay={2}
            />

            {/* ── VULCAN TWIN ROTARY CLUSTER + HYDRAULIC SLEEVES + BREECH BOLT ── */}
            <group ref={vulcanGroupRef} name="vulcan-twin-rotary">
              <mesh ref={breechBoltRef} position={[0, 0.02, -0.18]} material={mats.titanium}>
                <boxGeometry args={[0.56, 0.14, 0.22]} />
              </mesh>

              {/* Left Barrel Group */}
              <group ref={leftBarrelGroupRef} position={[0.24, 0, 0.52]} name="left-barrel-group">
                <mesh ref={sleeveLRef} position={[0, 0, -0.22]} material={mats.gunmetal}>
                  <boxGeometry args={[0.17, 0.17, 0.44]} />
                </mesh>
                <mesh position={[0, -0.09, -0.15]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                  <cylinderGeometry args={[0.028, 0.028, 0.56, 8]} />
                </mesh>
                <group ref={barrelSpinLRef}>
                  <mesh position={[0.036, 0.02, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[-0.036, 0.02, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[0, -0.036, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[0, 0, 0.48]} rotation={[Math.PI / 2, 0, 0]} material={carbonMat}>
                    <cylinderGeometry args={[0.072, 0.072, 0.1, 8]} />
                  </mesh>
                </group>
                {/* Exact world-space muzzle tip node */}
                <object3D ref={leftMuzzleNodeRef} position={[0, 0, 0.62]} />
                {/* 3-Plane Crossed Star Muzzle Flash */}
                <group ref={flashStarLRef} position={[0, 0, 0.66]} visible={false}>
                  <mesh material={mats.starFlashMat}>
                    <planeGeometry args={[0.62, 0.16]} />
                  </mesh>
                  <mesh rotation={[0, 0, Math.PI / 2]} material={mats.starFlashMat}>
                    <planeGeometry args={[0.62, 0.16]} />
                  </mesh>
                  <mesh rotation={[Math.PI / 2, 0, Math.PI / 4]} material={mats.starFlashMat}>
                    <planeGeometry args={[0.54, 0.22]} />
                  </mesh>
                </group>
              </group>

              {/* Right Barrel Group */}
              <group ref={rightBarrelGroupRef} position={[-0.24, 0, 0.52]} name="right-barrel-group">
                <mesh ref={sleeveRRef} position={[0, 0, -0.22]} material={mats.gunmetal}>
                  <boxGeometry args={[0.17, 0.17, 0.44]} />
                </mesh>
                <mesh position={[0, -0.09, -0.15]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                  <cylinderGeometry args={[0.028, 0.028, 0.56, 8]} />
                </mesh>
                <group ref={barrelSpinRRef}>
                  <mesh position={[0.036, 0.02, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[-0.036, 0.02, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[0, -0.036, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                    <cylinderGeometry args={[0.026, 0.028, 1.12, 6]} />
                  </mesh>
                  <mesh position={[0, 0, 0.48]} rotation={[Math.PI / 2, 0, 0]} material={carbonMat}>
                    <cylinderGeometry args={[0.072, 0.072, 0.1, 8]} />
                  </mesh>
                </group>
                <object3D ref={rightMuzzleNodeRef} position={[0, 0, 0.62]} />
                <group ref={flashStarRRef} position={[0, 0, 0.66]} visible={false}>
                  <mesh material={mats.starFlashMat}>
                    <planeGeometry args={[0.62, 0.16]} />
                  </mesh>
                  <mesh rotation={[0, 0, Math.PI / 2]} material={mats.starFlashMat}>
                    <planeGeometry args={[0.62, 0.16]} />
                  </mesh>
                  <mesh rotation={[Math.PI / 2, 0, Math.PI / 4]} material={mats.starFlashMat}>
                    <planeGeometry args={[0.54, 0.22]} />
                  </mesh>
                </group>
              </group>
            </group>

            {/* ── SLEEK CHAMFERED TITANIUM & OBSIDIAN CUBOID RAILGUN ── */}
            <group ref={railgunGroupRef} visible={false} name="cuboid-railgun">
              {/* Ordered 48-part InstancedMesh Cuboid Bloom Wave (1 draw call!) */}
              <instancedMesh
                ref={bloomInstancedRef}
                args={[undefined, undefined, RAILGUN_BLOOM_PART_COUNT]}
                visible={false}
                material={mats.titanium}
              >
                <boxGeometry args={[1, 1, 1]} />
              </instancedMesh>
              {/* Twin Hydraulic Recoil Guide Rails */}
              <mesh position={[0.18, -0.08, 0.18]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                <cylinderGeometry args={[0.026, 0.026, 1.18, 8]} />
              </mesh>
              <mesh position={[-0.18, -0.08, 0.18]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat}>
                <cylinderGeometry args={[0.026, 0.026, 1.18, 8]} />
              </mesh>

              {/* Recoiling Cuboid Railgun Carriage (-0.12 -> -0.48 slam) */}
              <group ref={railgunCarriageRef} position={[0, 0.02, 0.12]}>
                {/* Armored obsidian breech receiver */}
                <mesh position={[0, 0, -0.2]} material={mats.obsidian}>
                  <boxGeometry args={[0.42, 0.28, 0.68]} />
                </mesh>
                {/* Upper & Lower chamfered titanium rail decks framing the exposed accelerator channel */}
                <mesh position={[0, 0.11, 0.36]} material={mats.titanium}>
                  <boxGeometry args={[0.28, 0.075, 1.18]} />
                </mesh>
                <mesh position={[0, -0.11, 0.36]} material={mats.titanium}>
                  <boxGeometry args={[0.28, 0.075, 1.18]} />
                </mesh>
                {/* Rear cooling fins */}
                <mesh position={[0, 0.16, -0.34]} material={mats.gunmetal}>
                  <boxGeometry args={[0.32, 0.05, 0.38]} />
                </mesh>

                {/* 4 Motorized Glowing Side Heat-Sink Shrouds (slide outward +0.14 with charge) */}
                <mesh ref={shroudTopLRef} position={[0.16, 0.1, 0.34]} material={mats.railHeatSinkMat}>
                  <boxGeometry args={[0.055, 0.068, 0.96]} />
                </mesh>
                <mesh ref={shroudTopRRef} position={[-0.16, 0.1, 0.34]} material={mats.railHeatSinkMat}>
                  <boxGeometry args={[0.055, 0.068, 0.96]} />
                </mesh>
                <mesh ref={shroudBotLRef} position={[0.16, -0.1, 0.34]} material={mats.railHeatSinkMat}>
                  <boxGeometry args={[0.055, 0.068, 0.96]} />
                </mesh>
                <mesh ref={shroudBotRRef} position={[-0.16, -0.1, 0.34]} material={mats.railHeatSinkMat}>
                  <boxGeometry args={[0.055, 0.068, 0.96]} />
                </mesh>

                {/* Exposed Magnetic Accelerator Core Channel (Red -> Yellow -> Purple -> Electric Blue) */}
                <mesh ref={accelCoreRef} position={[0, 0, 0.38]} material={mats.accelCoreMat}>
                  <boxGeometry args={[0.09, 0.11, 1.16]} />
                </mesh>
                <mesh ref={railMuzzleGlowRef} position={[0, 0, 1.04]} material={mats.accelCoreMat} visible={false}>
                  <octahedronGeometry args={[0.075, 1]} />
                </mesh>
                <object3D ref={railgunMuzzleNodeRef} position={[0, 0, 1.08]} />
              </group>
            </group>

            <mesh ref={sightlineRef} rotation={[Math.PI / 2, 0, 0]} material={mats.sightMat} visible={false}>
              <cylinderGeometry args={[0.008, 0.008, 1, 4]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* ── BAY 3: TWIN OUTWARD CLAM-SHELL DOORS + ELEVATING OPEN-BREECH 6-TUBE ROCKET POD + ZERO-CLIP REAR RELOAD ARM ── */}
      {/* Left Bay Door (hinged at x=+0.56, swings outward +98° around Z) */}
      <group position={[0.56, 0.87, -1.30]} ref={deckDoorLRef} name="rear-bay-door-l">
        <mesh position={[-0.27, 0.015, 0]} material={mats.obsidian}>
          <boxGeometry args={[0.54, 0.045, 0.98]} />
        </mesh>
        <mesh position={[-0.08, 0.042, 0]} material={mats.titanium}>
          <boxGeometry args={[0.08, 0.02, 0.92]} />
        </mesh>
        <mesh position={[-0.50, 0.042, 0]} material={mats.copper}>
          <boxGeometry args={[0.035, 0.016, 0.86]} />
        </mesh>
      </group>
      {/* Right Bay Door (hinged at x=-0.56, swings outward -98° around Z) */}
      <group position={[-0.56, 0.87, -1.30]} ref={deckDoorRRef} name="rear-bay-door-r">
        <mesh position={[0.27, 0.015, 0]} material={mats.obsidian}>
          <boxGeometry args={[0.54, 0.045, 0.98]} />
        </mesh>
        <mesh position={[0.08, 0.042, 0]} material={mats.titanium}>
          <boxGeometry args={[0.08, 0.02, 0.92]} />
        </mesh>
        <mesh position={[0.50, 0.042, 0]} material={mats.copper}>
          <boxGeometry args={[0.035, 0.016, 0.86]} />
        </mesh>
      </group>

      {/* Glowing Rear Ammo Dock Slot (visible during reload) */}
      <mesh ref={reloadMagGlowRef} position={[0, 0.88, -2.06]} material={mats.orangeGlow} visible={false}>
        <boxGeometry args={[0.62, 0.035, 0.16]} />
      </mesh>

      {/* Twin Chrome Hydraulic Scissor Lift Struts */}
      <mesh ref={scissorArmARef} position={[0.32, 0.95, -1.30]} material={mats.chrome} visible={false}>
        <boxGeometry args={[0.055, 0.68, 0.055]} />
      </mesh>
      <mesh ref={scissorArmBRef} position={[-0.32, 0.95, -1.30]} material={mats.chrome} visible={false}>
        <boxGeometry args={[0.055, 0.68, 0.055]} />
      </mesh>

      {/* High-Detail Unified Modular 6-Tube Rocket Pod (OPEN FRONT & REAR BREECH — NO SOLID WALL BLOCKING RELOAD ARM!) */}
      <group ref={missilePodGroupRef} position={[0, 1.48, -1.30]} visible={false} name="missile-pod-6tube">
        {/* Outer Armored Top & Bottom Chamfered Shell Plates (shares titanium/obsidian/gunmetal DNA!) */}
        <mesh position={[0, 0.30, 0]} material={mats.obsidian}>
          <boxGeometry args={[0.88, 0.065, 0.86]} />
        </mesh>
        <mesh position={[0, 0.338, 0.06]} material={mats.titanium}>
          <boxGeometry args={[0.74, 0.026, 0.70]} />
        </mesh>
        <mesh position={[0, -0.30, 0]} material={mats.obsidian}>
          <boxGeometry args={[0.88, 0.065, 0.86]} />
        </mesh>

        {/* Left & Right Sculpted Side Armor Cheeks + Cooling Louvers + Layered Mech Trunnion Bearings */}
        <mesh position={[0.42, 0, 0]} material={mats.gunmetal}>
          <boxGeometry args={[0.075, 0.56, 0.84]} />
        </mesh>
        <mesh position={[-0.42, 0, 0]} material={mats.gunmetal}>
          <boxGeometry args={[0.075, 0.56, 0.84]} />
        </mesh>
        {/* Stepped brushed titanium side armor plates */}
        <mesh position={[0.466, 0.02, 0.02]} material={mats.titanium}>
          <boxGeometry args={[0.024, 0.44, 0.70]} />
        </mesh>
        <mesh position={[-0.466, 0.02, 0.02]} material={mats.titanium}>
          <boxGeometry args={[0.024, 0.44, 0.70]} />
        </mesh>
        {/* 3 Armored Horizontal Side Cooling Louvers per flank */}
        {[0.16, 0.0, -0.16].map((ly, li) => (
          <group key={`louver-${li}`}>
            <mesh position={[0.482, ly, 0.21]} material={mats.obsidian}>
              <boxGeometry args={[0.022, 0.065, 0.22]} />
            </mesh>
            <mesh position={[-0.482, ly, 0.21]} material={mats.obsidian}>
              <boxGeometry args={[0.022, 0.065, 0.22]} />
            </mesh>
          </group>
        ))}
        {/* Layered Mech-Grade Trunnion Bearing (bronze ring + recessed gunmetal drum + chrome center cap!) */}
        {[0.482, -0.482].map((sx, si) => (
          <group key={`trun-${si}`} position={[sx, 0, -0.14]} rotation={[0, Math.PI / 2, 0]}>
            <mesh material={mats.copper}>
              <torusGeometry args={[0.092, 0.022, 10, 18]} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.obsidian}>
              <cylinderGeometry args={[0.072, 0.072, 0.032, 12]} />
            </mesh>
            <mesh position={[0, 0, sx > 0 ? 0.018 : -0.018]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.028, 0.028, 0.022, 8]} />
            </mesh>
          </group>
        ))}
        {/* Twin upper & lower chrome hydraulic stabilizer rails */}
        <mesh position={[0.485, 0.23, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.016, 0.016, 0.78, 8]} />
        </mesh>
        <mesh position={[-0.485, 0.23, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.016, 0.016, 0.78, 8]} />
        </mesh>
        <mesh position={[0.485, -0.23, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.016, 0.016, 0.78, 8]} />
        </mesh>
        <mesh position={[-0.485, -0.23, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.016, 0.016, 0.78, 8]} />
        </mesh>

        {/* Central Vertical Spine Divider Rib between Left & Right tube columns */}
        <mesh position={[0, 0, 0]} material={mats.obsidian}>
          <boxGeometry args={[0.075, 0.54, 0.80]} />
        </mesh>
        {/* Horizontal Spacer Ribs separating Top / Mid / Bot pairs */}
        <mesh position={[0, 0.08, 0]} material={mats.gunmetal}>
          <boxGeometry args={[0.78, 0.025, 0.78]} />
        </mesh>
        <mesh position={[0, -0.08, 0]} material={mats.gunmetal}>
          <boxGeometry args={[0.78, 0.025, 0.78]} />
        </mesh>

        {/* Forward Tactical Armor Brow + Overdrive LED Status Strip + Laser Rangefinder Optic Pod */}
        <mesh position={[0, 0.34, 0.38]} material={mats.orangeGlow}>
          <boxGeometry args={[0.74, 0.026, 0.055]} />
        </mesh>
        <group position={[0.28, 0.395, 0.14]} name="launcher-optic-pod">
          <mesh material={mats.obsidian}>
            <boxGeometry args={[0.18, 0.095, 0.28]} />
          </mesh>
          <mesh position={[0, 0.005, 0.145]} material={mats.opticGlass}>
            <boxGeometry args={[0.11, 0.05, 0.015]} />
          </mesh>
          <mesh position={[-0.08, 0.045, 0]} material={mats.copper}>
            <boxGeometry args={[0.02, 0.03, 0.22]} />
          </mesh>
        </group>

        {/* 6 Individual Open Through-Tubes + Forward Chrome Collars + Rear Bronze Breech Rings + Finned White/Crimson Rockets */}
        {ROCKET_TUBE_LOCAL_OFFSETS.map(([tx, ty], i) => (
          <group key={i} position={[tx, ty, 0]}>
            {/* Gunmetal structural tube barrel sleeve */}
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.gunmetal}>
              <cylinderGeometry args={[0.072, 0.072, 0.80, 12, 1, true]} />
            </mesh>
            {/* Outer brushed chrome FORWARD muzzle collar ring */}
            <mesh position={[0, 0, 0.40]} material={mats.chrome}>
              <torusGeometry args={[0.068, 0.012, 8, 16]} />
            </mesh>
            {/* Outer bronze REAR open breech collar ring (matches Reload Arm claw!) */}
            <mesh position={[0, 0, -0.40]} material={mats.copper}>
              <torusGeometry args={[0.068, 0.012, 8, 16]} />
            </mesh>
            {/* Individual High-Contrast Finned Missile pointing strictly FORWARD (+Z) */}
            <group
              ref={(el) => {
                rocketMeshRefs.current[i] = el;
              }}
              position={[0, 0, 0.08]}
            >
              {/* Glossy white-silver missile fuselage */}
              <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.warheadWhite}>
                <cylinderGeometry args={[0.041, 0.041, 0.56, 10]} />
              </mesh>
              {/* Dark metallic exhaust nozzle collar at rear */}
              <mesh position={[0, 0, -0.30]} rotation={[Math.PI / 2, 0, 0]} material={mats.obsidian}>
                <cylinderGeometry args={[0.048, 0.036, 0.08, 10]} />
              </mesh>
              {/* Bronze tactical band */}
              <mesh position={[0, 0, 0.14]} rotation={[Math.PI / 2, 0, 0]} material={mats.copper}>
                <cylinderGeometry args={[0.043, 0.043, 0.045, 10]} />
              </mesh>
              {/* Glowing crimson seeker warhead cone protruding crisply out front collar */}
              <mesh position={[0, 0, 0.37]} rotation={[Math.PI / 2, 0, 0]} material={mats.warheadRed}>
                <coneGeometry args={[0.045, 0.21, 10]} />
              </mesh>
              {/* 4 subtle stabilizing tail fins */}
              <mesh position={[0, 0, -0.22]} material={mats.titanium}>
                <boxGeometry args={[0.115, 0.012, 0.09]} />
              </mesh>
              <mesh position={[0, 0, -0.22]} material={mats.titanium}>
                <boxGeometry args={[0.012, 0.115, 0.09]} />
              </mesh>
            </group>
            {/* Wispy vent smoke drifting out forward collar after launch */}
            <mesh
              ref={(el) => {
                tubeSmokeRefs.current[i] = el;
              }}
              position={[0, 0, 0.46]}
              visible={false}
              material={mats.titanium}
            >
              <sphereGeometry args={[0.055, 6, 6]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Zero-Clipping Vertical-Gantry Rear Robotic Reload Arm (exact same obsidian/titanium/bronze/chrome DNA!) */}
      <group ref={reloadArmBaseRef} position={[0, 0.84, -2.18]} visible={false} name="robotic-reload-arm">
        {/* Twin Vertical Chrome Elevator Guide Posts anchored cleanly behind launcher bay */}
        <mesh position={[-0.31, 0.48, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.022, 0.022, 0.98, 8]} />
        </mesh>
        <mesh position={[0.31, 0.48, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.022, 0.022, 0.98, 8]} />
        </mesh>
        {/* Top titanium cross-bridge */}
        <mesh position={[0, 0.96, 0]} material={mats.titanium}>
          <boxGeometry args={[0.72, 0.05, 0.09]} />
        </mesh>
        {/* Sliding Elevation Carriage aligned with active tube row (0/1/2) */}
        <group ref={reloadArmForearmRef} position={[0, 0.64, 0]}>
          <mesh material={mats.obsidian}>
            <boxGeometry args={[0.70, 0.10, 0.12]} />
          </mesh>
          <mesh position={[-0.31, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.copper}>
            <cylinderGeometry args={[0.055, 0.055, 0.08, 10]} />
          </mesh>
          <mesh position={[0.31, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.copper}>
            <cylinderGeometry args={[0.055, 0.055, 0.08, 10]} />
          </mesh>
          {/* Twin Forward Chrome Ram Pistons driving straight into open rear breech collars */}
          <group ref={reloadArmRamRef} position={[0, 0, -0.20]}>
            <mesh position={[-0.19, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.022, 0.022, 0.34, 8]} />
            </mesh>
            <mesh position={[0.19, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.022, 0.022, 0.34, 8]} />
            </mesh>
            <mesh position={[0, 0, 0.31]} material={mats.copper}>
              <boxGeometry args={[0.50, 0.075, 0.055]} />
            </mesh>
            {/* Fresh twin white/crimson missiles loaded directly into open rear breech! */}
            <group ref={reloadClawRocketsRef} position={[0, 0, 0.56]}>
              {[-0.19, 0.19].map((rx, ri) => (
                <group key={ri} position={[rx, 0, 0]}>
                  <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.warheadWhite}>
                    <cylinderGeometry args={[0.039, 0.039, 0.44, 8]} />
                  </mesh>
                  <mesh position={[0, 0, 0.27]} rotation={[Math.PI / 2, 0, 0]} material={mats.warheadRed}>
                    <coneGeometry args={[0.043, 0.15, 8]} />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        </group>
      </group>

      {/* ── BAY 4: DUAL 3-DOF MANTIS-RAIL FLANK SHOCKER PODS (tucked flush against body line!) ── */}
      <mesh ref={sideHatchLRef} position={[0.88, 0.54, -0.18]} material={mats.hatchMetal}>
        <boxGeometry args={[0.032, 0.18, 0.72]} />
      </mesh>
      <mesh ref={sideHatchRRef} position={[-0.88, 0.54, -0.18]} material={mats.hatchMetal}>
        <boxGeometry args={[0.032, 0.18, 0.72]} />
      </mesh>
      <mesh position={[0.895, 0.55, -0.14]} material={mats.chrome}>
        <boxGeometry args={[0.02, 0.024, 1.48]} />
      </mesh>
      <mesh position={[-0.895, 0.55, -0.14]} material={mats.chrome}>
        <boxGeometry args={[0.02, 0.024, 1.48]} />
      </mesh>
      <group ref={teslaArmLRef} position={[0.85, 0.56, 0.05]} visible={false} name="tesla-arm-l">
        <mesh position={[-0.22, 0, -0.08]} material={mats.gunmetal}>
          <boxGeometry args={[0.48, 0.14, 0.22]} />
        </mesh>
        <mesh position={[0.02, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={mats.copper}>
          <cylinderGeometry args={[0.055, 0.075, 0.62, 8]} />
        </mesh>
        <mesh position={[0.055, 0.035, 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.cyanArc}>
          <coneGeometry args={[0.026, 0.22, 6]} />
        </mesh>
        <mesh position={[-0.055, -0.035, 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.cyanArc}>
          <coneGeometry args={[0.026, 0.22, 6]} />
        </mesh>
        <mesh ref={idleArcLineLRef} position={[0, 0, 0.52]} material={mats.cyanArc} visible={false}>
          <boxGeometry args={[0.16, 0.022, 0.022]} />
        </mesh>
      </group>
      <group ref={teslaArmRRef} position={[-0.85, 0.56, 0.05]} visible={false} name="tesla-arm-r">
        <mesh position={[0.22, 0, -0.08]} material={mats.gunmetal}>
          <boxGeometry args={[0.48, 0.14, 0.22]} />
        </mesh>
        <mesh position={[-0.02, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={mats.copper}>
          <cylinderGeometry args={[0.055, 0.075, 0.62, 8]} />
        </mesh>
        <mesh position={[0.055, 0.035, 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.cyanArc}>
          <coneGeometry args={[0.026, 0.22, 6]} />
        </mesh>
        <mesh position={[-0.055, -0.035, 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.cyanArc}>
          <coneGeometry args={[0.026, 0.22, 6]} />
        </mesh>
        <mesh ref={idleArcLineRRef} position={[0, 0, 0.52]} material={mats.cyanArc} visible={false}>
          <boxGeometry args={[0.16, 0.022, 0.022]} />
        </mesh>
      </group>
    </group>
  );
}
