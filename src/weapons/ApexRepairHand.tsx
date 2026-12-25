import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import {
  REPAIR_BAY_LOCAL,
  REPAIR_FOREARM_LEN,
  REPAIR_MIN_ELBOW_Y,
  REPAIR_UPPER_LEN,
  solveRepairHandPose,
} from '../engine/repairChoreography';
import { getCinematicTextures } from '../cinematic/CinematicTextures';
import { createUnifiedHardwareMaterials } from './unifiedWeaponMaterials';

export interface ApexRepairHandRefs {
  activeRef: { current: boolean };
  progressRef: { current: number }; // 0.00 .. 1.00 across 5.0s
  hatchOpenRef: { current: number }; // optional override
  weldPhaseRef: { current: number }; // optional override
  tipLocalRef?: { current: { x: number; y: number; z: number } };
  headlightRestoredRef?: { current: boolean };
  hoodSmokeScaleRef?: { current: number };
}

export interface ApexRepairHandProps {
  refs: ApexRepairHandRefs;
  carbonMat?: THREE.MeshStandardNodeMaterial;
  chromeMat?: THREE.MeshStandardNodeMaterial;
}

// Module-scope scratch vectors (ZERO allocations inside useFrame!)
const _shoulderPos = new THREE.Vector3(REPAIR_BAY_LOCAL.x, REPAIR_BAY_LOCAL.y, REPAIR_BAY_LOCAL.z);
const _elbowPos = new THREE.Vector3();
const _tipPos = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();

// Stylish 6-DOF Cyber-Surgeon Repair Hand (shared identically by Live Gameplay & Act 2 Cinematic!)
// Materials: forged carbon-fiber struts (#171b22), anodized bronze-gold servo joint rings (#c79a52),
// glowing electric-cyan micro-hydraulic rods, and Tri-Finger Cyber-Hand Emitter Head.
// Hard clearance constraint: elbowY >= roofY + 0.38 so it arches gracefully OVER the cabin.
export function ApexRepairHand({ refs }: ApexRepairHandProps) {
  const hatchPivotRef = useRef<THREE.Group>(null);
  const armGroupRef = useRef<THREE.Group>(null);
  const shoulderJointRef = useRef<THREE.Group>(null);
  const upperArmRef = useRef<THREE.Group>(null);
  const elbowJointRef = useRef<THREE.Group>(null);
  const forearmRef = useRef<THREE.Group>(null);
  const wristGimbalRef = useRef<THREE.Group>(null);
  const triClawHeadRef = useRef<THREE.Group>(null);
  const fingerRefs = useRef<Array<THREE.Group | null>>([]);
  const scanFanRef = useRef<THREE.Mesh>(null);
  const naniteWaveRef = useRef<THREE.Mesh>(null);
  const arcCoreRef = useRef<THREE.Sprite>(null);
  const dockStripRef = useRef<THREE.Mesh>(null);

  const textures = useMemo(() => getCinematicTextures(), []);

  const hw = useMemo(() => createUnifiedHardwareMaterials(), []);

  const mats = useMemo(() => {
    const cyanHydraulic = new THREE.MeshBasicNodeMaterial();
    cyanHydraulic.color.set('#00e5ff');
    cyanHydraulic.transparent = true;
    cyanHydraulic.opacity = 0.92;

    const lensCrystal = new THREE.MeshBasicNodeMaterial();
    lensCrystal.color.set('#b8f6ff');
    lensCrystal.transparent = true;
    lensCrystal.opacity = 0.95;
    lensCrystal.blending = THREE.AdditiveBlending;
    lensCrystal.depthWrite = false;

    const scanFan = new THREE.MeshBasicNodeMaterial();
    scanFan.color.set('#00e5ff');
    scanFan.transparent = true;
    scanFan.opacity = 0.3;
    scanFan.blending = THREE.AdditiveBlending;
    scanFan.depthWrite = false;
    scanFan.side = THREE.DoubleSide;

    const naniteWave = new THREE.MeshBasicNodeMaterial();
    naniteWave.color.set('#00f0ff');
    naniteWave.transparent = true;
    naniteWave.opacity = 0.42;
    naniteWave.blending = THREE.AdditiveBlending;
    naniteWave.depthWrite = false;
    naniteWave.side = THREE.DoubleSide;

    const arcSprite = new THREE.SpriteNodeMaterial();
    arcSprite.map = textures.sparkTex;
    arcSprite.color.set('#7deeff');
    arcSprite.transparent = true;
    arcSprite.opacity = 0.95;
    arcSprite.blending = THREE.AdditiveBlending;
    arcSprite.depthWrite = false;

    return {
      forgedCarbon: hw.armorObsidian,
      bronzeServo: hw.servoBronze,
      titanium: hw.frameTitanium,
      chrome: hw.hydraulicChrome,
      cyanHydraulic,
      lensCrystal,
      scanFan,
      naniteWave,
      arcSprite,
    };
  }, [textures, hw]);

  useEffect(() => {
    return () => {
      hw.dispose();
      mats.cyanHydraulic.dispose();
      mats.lensCrystal.dispose();
      mats.scanFan.dispose();
      mats.naniteWave.dispose();
      mats.arcSprite.dispose();
    };
  }, [mats, hw]);

  useFrame(() => {
    const active = refs.activeRef.current;
    const rawP = refs.progressRef.current > 0 ? refs.progressRef.current : refs.weldPhaseRef.current;
    const pose = solveRepairHandPose(rawP, active);

    // Export choreography flags for headlight restoration & hood smoke extinguishing
    if (refs.headlightRestoredRef) refs.headlightRestoredRef.current = pose.headlightRestored;
    if (refs.hoodSmokeScaleRef) refs.hoodSmokeScaleRef.current = pose.hoodSmokeScale;

    // 1. Hinged carbon-fiber bayHatch (0 -> 105 deg) + cyan dock strip glow
    if (hatchPivotRef.current) {
      hatchPivotRef.current.rotation.z = -pose.hatchAngleRad;
    }
    if (dockStripRef.current) {
      dockStripRef.current.visible = pose.hatchAngleRad > 0.08;
    }

    // 2. Arm visibility & 2-bone scorpion-arch kinematics clearing roofY + 0.38!
    const armGrp = armGroupRef.current;
    if (!armGrp) return;
    if (!pose.armVisible) {
      armGrp.visible = false;
      if (scanFanRef.current) scanFanRef.current.visible = false;
      if (naniteWaveRef.current) naniteWaveRef.current.visible = false;
      if (arcCoreRef.current) arcCoreRef.current.visible = false;
      return;
    }
    armGrp.visible = true;

    _tipPos.set(pose.tipX, pose.tipY, pose.tipZ);
    // Compute elevated scorpion-arch elbow midpoint guaranteed above roof clearance!
    const midX = (_shoulderPos.x + _tipPos.x) * 0.5 - 0.14;
    const midZ = (_shoulderPos.z + _tipPos.z) * 0.5 - 0.12;
    const midY = Math.max(pose.elbowY, REPAIR_MIN_ELBOW_Y);
    _elbowPos.set(midX, midY, midZ);

    if (shoulderJointRef.current) {
      shoulderJointRef.current.position.copy(_shoulderPos);
      shoulderJointRef.current.rotation.y = pose.shoulderYaw;
    }

    // Upper Arm strut positioned & oriented from shoulder -> elbow
    if (upperArmRef.current) {
      _segDir.subVectors(_elbowPos, _shoulderPos);
      const len = Math.max(0.15, _segDir.length());
      _segDir.multiplyScalar(1 / len);
      upperArmRef.current.position.copy(_shoulderPos);
      _quat.setFromUnitVectors(_upAxis, _segDir);
      upperArmRef.current.quaternion.copy(_quat);
      upperArmRef.current.scale.set(1, len / REPAIR_UPPER_LEN, 1);
    }

    if (elbowJointRef.current) {
      elbowJointRef.current.position.copy(_elbowPos);
      elbowJointRef.current.rotation.y = pose.shoulderYaw;
    }

    // Forearm strut positioned & oriented from elbow -> tip
    if (forearmRef.current) {
      _segDir.subVectors(_tipPos, _elbowPos);
      const len = Math.max(0.15, _segDir.length());
      _segDir.multiplyScalar(1 / len);
      forearmRef.current.position.copy(_elbowPos);
      _quat.setFromUnitVectors(_upAxis, _segDir);
      forearmRef.current.quaternion.copy(_quat);
      forearmRef.current.scale.set(1, len / REPAIR_FOREARM_LEN, 1);
    }

    // Wrist Gimbal + Tri-Finger Cyber-Hand Emitter Head at exact tip
    if (wristGimbalRef.current) {
      wristGimbalRef.current.position.copy(_tipPos);
      // Tilt nozzle straight down toward car panel surface
      wristGimbalRef.current.rotation.set(Math.PI * 0.5, pose.shoulderYaw * 0.4, pose.wristSpinRad);
    }
    if (triClawHeadRef.current) {
      triClawHeadRef.current.rotation.z = pose.headSpinRad;
    }
    for (let i = 0; i < 3; i++) {
      const f = fingerRefs.current[i];
      if (!f) continue;
      const spreadAngle = 0.16 + pose.fingerSpread * 0.56;
      f.rotation.x = spreadAngle;
    }

    // Stage 1: Translucent Cyan Laser Scan Fan sweeping nose-to-tail
    if (scanFanRef.current) {
      scanFanRef.current.visible = pose.scanActive;
      if (pose.scanActive) {
        scanFanRef.current.position.set(0, 1.05, 2.2 - pose.scanProgress * 4.4);
      }
    }

    // Stage 4: Electric-Cyan Nanite-Grid Restoration Wave washing across chassis
    if (naniteWaveRef.current) {
      const showWave = pose.naniteWaveProgress > 0.01 && pose.naniteWaveProgress < 0.99;
      naniteWaveRef.current.visible = showWave;
      if (showWave) {
        naniteWaveRef.current.position.set(0, 0.85, 2.35 - pose.naniteWaveProgress * 4.7);
      }
    }

    // Plasma welding arc flare sprite right at emitter nozzle
    if (arcCoreRef.current) {
      arcCoreRef.current.visible = pose.arcActive;
      if (pose.arcActive) {
        arcCoreRef.current.position.set(pose.tipX, pose.tipY - 0.04, pose.tipZ);
        const s = 0.36 + pose.arcIntensity * 0.42;
        arcCoreRef.current.scale.set(s, s, 1);
      }
    }

    // Export exact local welding tip for spark showers & pooled cyan muzzleActionLight
    if (refs.tipLocalRef) {
      refs.tipLocalRef.current.x = pose.tipX;
      refs.tipLocalRef.current.y = pose.tipY;
      refs.tipLocalRef.current.z = pose.tipZ;
    }
  });

  // Unused import guard for _zAxis
  void _zAxis;

  return (
    <group name="apex-6dof-repair-hand">
      {/* Recessed Rear-Left Deck Spine Bay Collar + Cyan Dock Strip */}
      <mesh position={[REPAIR_BAY_LOCAL.x, REPAIR_BAY_LOCAL.y - 0.02, REPAIR_BAY_LOCAL.z]} material={mats.forgedCarbon}>
        <boxGeometry args={[0.38, 0.04, 0.56]} />
      </mesh>
      <mesh
        ref={dockStripRef}
        position={[REPAIR_BAY_LOCAL.x, REPAIR_BAY_LOCAL.y + 0.005, REPAIR_BAY_LOCAL.z]}
        material={mats.cyanHydraulic}
        visible={false}
      >
        <boxGeometry args={[0.24, 0.015, 0.42]} />
      </mesh>

      {/* Hinged Carbon-Fiber Bay Hatch (snaps open 0° -> 105°) */}
      <group
        ref={hatchPivotRef}
        position={[REPAIR_BAY_LOCAL.x - 0.18, REPAIR_BAY_LOCAL.y + 0.01, REPAIR_BAY_LOCAL.z]}
      >
        <mesh position={[0.18, 0, 0]} material={mats.forgedCarbon}>
          <boxGeometry args={[0.36, 0.032, 0.54]} />
        </mesh>
        <mesh position={[0.18, 0.018, 0]} material={mats.bronzeServo}>
          <boxGeometry args={[0.28, 0.008, 0.05]} />
        </mesh>
      </group>

      {/* 6-DOF Articulated Cyber-Surgeon Arm Assembly */}
      <group ref={armGroupRef} visible={false}>
        {/* Shoulder Turret with Anodized Bronze-Gold Servo Ring */}
        <group ref={shoulderJointRef}>
          <mesh material={mats.forgedCarbon}>
            <cylinderGeometry args={[0.1, 0.12, 0.14, 12]} />
          </mesh>
          <mesh position={[0, 0.05, 0]} material={mats.bronzeServo}>
            <torusGeometry args={[0.105, 0.018, 8, 18]} />
          </mesh>
        </group>

        {/* Upper Arm Strut (0.85m forged carbon + twin cyan micro-hydraulic rods) */}
        <group ref={upperArmRef}>
          <mesh position={[0, REPAIR_UPPER_LEN * 0.5, 0]} material={mats.forgedCarbon}>
            <boxGeometry args={[0.075, REPAIR_UPPER_LEN, 0.088]} />
          </mesh>
          <mesh position={[0.052, REPAIR_UPPER_LEN * 0.48, 0]} material={mats.cyanHydraulic}>
            <cylinderGeometry args={[0.011, 0.011, REPAIR_UPPER_LEN * 0.84, 6]} />
          </mesh>
          <mesh position={[-0.052, REPAIR_UPPER_LEN * 0.48, 0]} material={mats.cyanHydraulic}>
            <cylinderGeometry args={[0.011, 0.011, REPAIR_UPPER_LEN * 0.84, 6]} />
          </mesh>
          <mesh position={[0, REPAIR_UPPER_LEN * 0.25, 0]} material={mats.bronzeServo}>
            <boxGeometry args={[0.092, 0.036, 0.102]} />
          </mesh>
        </group>

        {/* Elbow Servo Joint (Anodized Bronze-Gold Ring!) */}
        <group ref={elbowJointRef}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={mats.bronzeServo}>
            <cylinderGeometry args={[0.068, 0.068, 0.13, 12]} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} material={mats.cyanHydraulic}>
            <torusGeometry args={[0.074, 0.012, 8, 16]} />
          </mesh>
        </group>

        {/* Forearm Strut (0.95m tapered carbon + bronze servo collar + glowing cyan rod) */}
        <group ref={forearmRef}>
          <mesh position={[0, REPAIR_FOREARM_LEN * 0.5, 0]} material={mats.forgedCarbon}>
            <boxGeometry args={[0.058, REPAIR_FOREARM_LEN, 0.068]} />
          </mesh>
          <mesh position={[0, REPAIR_FOREARM_LEN * 0.5, 0.044]} material={mats.cyanHydraulic}>
            <cylinderGeometry args={[0.01, 0.01, REPAIR_FOREARM_LEN * 0.86, 6]} />
          </mesh>
          <mesh position={[0, REPAIR_FOREARM_LEN * 0.78, 0]} material={mats.bronzeServo}>
            <boxGeometry args={[0.078, 0.034, 0.088]} />
          </mesh>
        </group>

        {/* Wrist Gimbal + Tri-Finger Cyber-Hand Emitter Head */}
        <group ref={wristGimbalRef}>
          <mesh material={mats.bronzeServo}>
            <torusGeometry args={[0.055, 0.014, 8, 16]} />
          </mesh>
          <group ref={triClawHeadRef}>
            {/* Central crystalline plasma emitter lens */}
            <mesh position={[0, 0, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={mats.lensCrystal}>
              <octahedronGeometry args={[0.038, 1]} />
            </mesh>
            {/* 3 Sharp Curved Metallic Claw Fingers dynamically flaring/pinching */}
            {[0, 1, 2].map((idx) => (
              <group key={idx} rotation={[0, 0, (idx * Math.PI * 2) / 3]}>
                <group
                  ref={(el) => {
                    fingerRefs.current[idx] = el;
                  }}
                  position={[0, 0.048, 0.015]}
                >
                  <mesh position={[0, 0.015, 0.065]} rotation={[-0.22, 0, 0]} material={mats.forgedCarbon}>
                    <boxGeometry args={[0.02, 0.024, 0.13]} />
                  </mesh>
                  <mesh position={[0, 0.004, 0.128]} rotation={[0.38, 0, 0]} material={mats.bronzeServo}>
                    <coneGeometry args={[0.014, 0.055, 5]} />
                  </mesh>
                </group>
              </group>
            ))}
          </group>
        </group>

        {/* Plasma Welding Arc Soft Flare Sprite */}
        <sprite ref={arcCoreRef} material={mats.arcSprite} visible={false} />
      </group>

      {/* Stage 1: Translucent Cyan Laser Scan Fan */}
      <mesh ref={scanFanRef} rotation={[-Math.PI / 4, 0, 0]} material={mats.scanFan} visible={false}>
        <planeGeometry args={[2.45, 0.72]} />
      </mesh>

      {/* Stage 4: Electric-Cyan Nanite-Grid Restoration Wave */}
      <mesh ref={naniteWaveRef} material={mats.naniteWave} visible={false}>
        <boxGeometry args={[2.28, 1.15, 0.16]} />
      </mesh>
    </group>
  );
}
