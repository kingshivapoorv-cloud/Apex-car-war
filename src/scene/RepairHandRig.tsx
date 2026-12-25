import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';

export interface RepairHandRefs {
  activeRef: { current: boolean };
  progressRef: { current: number }; // 0..1 overall weld sweep
  hatchOpenRef: { current: number }; // 0..1 hatch slide progress
  weldPhaseRef: { current: number }; // 0 = unfolding/ignite, 0.25..0.85 = welding sweep, 0.85..1 = retract
  tipLocalRef?: { current: { x: number; y: number; z: number } };
}

export interface RepairHandRigProps {
  refs: RepairHandRefs;
  carbonMat: THREE.MeshStandardNodeMaterial;
  chromeMat: THREE.MeshStandardNodeMaterial;
}

function damp(cur: number, target: number, rate: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

// Shared 3-Joint Articulated Mechanical Repair Hand mounted inside the rear-left deck pocket.
// Reused by BOTH the Minute 2 Cinematic (Shot 9 Macro Showcase) AND live gameplay 5s auto-repair!
// Hierarchy: hatchSlide + basePivot -> upperArm -> forearm -> plasmaWelderClaw + flickering PointLight
export function RepairHandRig({ refs, carbonMat, chromeMat }: RepairHandRigProps) {
  const hatchRef = useRef<THREE.Mesh>(null);
  const armRootRef = useRef<THREE.Group>(null);
  const basePivotRef = useRef<THREE.Group>(null);
  const upperArmRef = useRef<THREE.Group>(null);
  const forearmRef = useRef<THREE.Group>(null);
  const clawRef = useRef<THREE.Group>(null);
  const plasmaTipRef = useRef<THREE.Mesh>(null);
  const plasmaHaloRef = useRef<THREE.Mesh>(null);
  const weldLightRef = useRef<THREE.PointLight>(null);

  const animRef = useRef({
    hatch: 0,
    unfold: 0,
    baseYaw: 0,
    upperPitch: 0,
    forePitch: 0,
    clawOpen: 0,
    arcOn: 0,
  });

  const mats = useMemo(() => {
    const housing = new THREE.MeshStandardNodeMaterial();
    housing.color.set('#202630');
    housing.metalness = 0.86;
    housing.roughness = 0.28;

    const accentTrim = new THREE.MeshStandardNodeMaterial();
    accentTrim.color.set('#0284c7');
    accentTrim.emissive.set('#00e5ff');
    accentTrim.emissiveIntensity = 1.6;
    accentTrim.metalness = 0.6;
    accentTrim.roughness = 0.25;

    const plasmaCore = new THREE.MeshBasicNodeMaterial();
    plasmaCore.color.set('#e0faff');
    plasmaCore.transparent = true;
    plasmaCore.opacity = 0.96;
    plasmaCore.blending = THREE.AdditiveBlending;
    plasmaCore.depthWrite = false;

    const plasmaHalo = new THREE.MeshBasicNodeMaterial();
    plasmaHalo.color.set('#00e5ff');
    plasmaHalo.transparent = true;
    plasmaHalo.opacity = 0.72;
    plasmaHalo.blending = THREE.AdditiveBlending;
    plasmaHalo.depthWrite = false;

    return { housing, accentTrim, plasmaCore, plasmaHalo };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const active = refs.activeRef.current;
    const prog = refs.progressRef.current;
    const hatchTarget = active ? Math.max(0.0, Math.min(1.0, refs.hatchOpenRef.current)) : 0;
    const weldPhase = refs.weldPhaseRef.current;
    const s = animRef.current;

    if (!active && hatchTarget <= 0.01 && s.hatch < 0.05) {
      s.hatch = 0;
      s.unfold = 0;
      s.arcOn = 0;
    } else {
      s.hatch = damp(s.hatch, hatchTarget, 9.0, dt);
    }

    // Determine target kinematics across unfold -> sweep hood/fender/roof -> retract
    let tgtUnfold = 0;
    let tgtYaw = 0;
    let tgtUpper = -0.3;
    let tgtFore = 0.8;
    let tgtArc = 0;
    let tgtClaw = 0;

    if (active && s.hatch > 0.2) {
      if (weldPhase < 0.22) {
        // Beat 9A: Arm unfolds vertically out of bay and aims plasma head forward
        const u = Math.min(1, weldPhase / 0.22);
        tgtUnfold = u;
        tgtYaw = 0.35 * u;
        tgtUpper = 0.2 + u * 0.55;
        tgtFore = 0.7 - u * 0.1;
        tgtClaw = u * 0.4;
        tgtArc = u > 0.65 ? 0.8 : 0;
      } else if (weldPhase < 0.86) {
        // Beat 9B: Dynamic precision sweep reaching clearly across hood, front fender & roofline!
        const sw = (weldPhase - 0.22) / 0.64;
        tgtUnfold = 1.0;
        const arcSweep = Math.sin(sw * Math.PI * 2.5);
        tgtYaw = 0.32 + sw * 0.36 + arcSweep * 0.22;
        tgtUpper = 0.92 + Math.sin(sw * Math.PI * 1.4) * 0.18; // leans forward over cabin!
        tgtFore = 0.82 + Math.cos(sw * Math.PI * 3.0) * 0.16; // points welder down onto paint!
        tgtClaw = 0.55 + Math.sin(performance.now() * 0.03) * 0.12;
        tgtArc = 1.35;
      } else {
        // Beat 9C: Final flash & clean fold flush back into pocket
        const r = Math.min(1, (weldPhase - 0.86) / 0.14);
        tgtUnfold = 1.0 - r;
        tgtYaw = (1 - r) * 0.25;
        tgtUpper = 0.4 * (1 - r) - 0.2 * r;
        tgtFore = 0.8 + r * 0.45;
        tgtClaw = (1 - r) * 0.4;
        tgtArc = r < 0.25 ? 1.45 : 0;
      }
    }

    if (!active && hatchTarget <= 0.01) {
      s.unfold = 0;
      s.arcOn = 0;
    } else {
      s.unfold = damp(s.unfold, tgtUnfold, 10.0, dt);
      s.baseYaw = damp(s.baseYaw, tgtYaw, 9.0, dt);
      s.upperPitch = damp(s.upperPitch, tgtUpper, 9.0, dt);
      s.forePitch = damp(s.forePitch, tgtFore, 9.0, dt);
      s.clawOpen = damp(s.clawOpen, tgtClaw, 12.0, dt);
      s.arcOn = damp(s.arcOn, tgtArc, 18.0, dt);
    }

    // Rear-left recessed pocket sliding hatch
    if (hatchRef.current) {
      hatchRef.current.position.set(-0.56 - s.hatch * 0.34, 0.86 + s.hatch * 0.03, -0.92);
    }

    const showArm = s.hatch > 0.08 || s.unfold > 0.04;
    if (armRootRef.current) {
      armRootRef.current.visible = showArm;
      armRootRef.current.position.set(-0.54, 0.62 + s.unfold * 0.42, -0.92);
    }
    if (basePivotRef.current) {
      basePivotRef.current.rotation.y = s.baseYaw;
    }
    if (upperArmRef.current) {
      upperArmRef.current.rotation.x = s.upperPitch;
    }
    if (forearmRef.current) {
      forearmRef.current.rotation.x = s.forePitch;
    }
    if (clawRef.current) {
      const spread = 0.055 + s.clawOpen * 0.05;
      if (clawRef.current.children[0]) clawRef.current.children[0].position.x = spread;
      if (clawRef.current.children[1]) clawRef.current.children[1].position.x = -spread;
    }

    const flick = 0.72 + Math.sin(performance.now() * 0.085) * 0.28;
    const arcVisible = showArm && s.arcOn > 0.15;
    if (plasmaTipRef.current) {
      plasmaTipRef.current.visible = arcVisible;
      const sc = 0.7 + s.arcOn * flick * 0.85;
      plasmaTipRef.current.scale.setScalar(sc);
    }
    if (plasmaHaloRef.current) {
      plasmaHaloRef.current.visible = arcVisible;
      const hs = 0.9 + s.arcOn * flick * 1.4;
      plasmaHaloRef.current.scale.setScalar(hs);
    }
    if (weldLightRef.current) {
      weldLightRef.current.intensity = arcVisible ? 38 * s.arcOn * flick : 0;
    }

    // Export approximate local welding tip coords for synchronized cyan-white spark emission
    if (refs.tipLocalRef) {
      const sweepU = Math.max(0, Math.min(1, prog));
      refs.tipLocalRef.current.x = -0.35 + Math.sin(sweepU * Math.PI * 2.5) * 0.55;
      refs.tipLocalRef.current.y = 1.05 + Math.sin(sweepU * Math.PI) * 0.22;
      refs.tipLocalRef.current.z = 0.35 + sweepU * 1.35;
    }
  });

  return (
    <group name="mechanical-repair-hand-rig">
      {/* Recessed Rear-Left Deck Hatch Cover (slides outward on repair deploy) */}
      <mesh ref={hatchRef} position={[-0.56, 0.86, -0.92]} material={mats.housing}>
        <boxGeometry args={[0.38, 0.04, 0.56]} />
      </mesh>

      {/* Articulated 3-Joint Robotic Repair Arm */}
      <group ref={armRootRef} position={[-0.54, 0.62, -0.92]} visible={false}>
        {/* Base Turntable Pedestal */}
        <group ref={basePivotRef}>
          <mesh material={mats.housing}>
            <cylinderGeometry args={[0.14, 0.17, 0.24, 10]} />
          </mesh>
          <mesh position={[0, 0.08, 0]} material={mats.accentTrim}>
            <cylinderGeometry args={[0.148, 0.148, 0.03, 10]} />
          </mesh>

          {/* Upper Arm Segment */}
          <group ref={upperArmRef} position={[0, 0.14, 0]}>
            <mesh position={[0, 0.34, 0]} material={carbonMat}>
              <boxGeometry args={[0.11, 0.68, 0.13]} />
            </mesh>
            <mesh position={[0.075, 0.28, 0]} material={chromeMat}>
              <cylinderGeometry args={[0.022, 0.022, 0.52, 6]} />
            </mesh>
            <mesh position={[0, 0.68, 0]} rotation={[0, 0, Math.PI / 2]} material={chromeMat}>
              <cylinderGeometry args={[0.075, 0.075, 0.16, 10]} />
            </mesh>

            {/* Forearm Segment */}
            <group ref={forearmRef} position={[0, 0.68, 0]}>
              <mesh position={[0, 0, 0.42]} material={mats.housing}>
                <boxGeometry args={[0.095, 0.1, 0.84]} />
              </mesh>
              <mesh position={[0, 0.06, 0.42]} material={mats.accentTrim}>
                <boxGeometry args={[0.035, 0.02, 0.72]} />
              </mesh>

              {/* Twin Precision Articulated Welder Claws + Plasma Arc Tip */}
              <group ref={clawRef} position={[0, -0.02, 0.88]}>
                <mesh position={[0.06, 0, 0.12]} rotation={[0, -0.18, 0]} material={chromeMat}>
                  <boxGeometry args={[0.03, 0.05, 0.26]} />
                </mesh>
                <mesh position={[-0.06, 0, 0.12]} rotation={[0, 0.18, 0]} material={chromeMat}>
                  <boxGeometry args={[0.03, 0.05, 0.26]} />
                </mesh>
                {/* Nozzle Collar */}
                <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]} material={mats.housing}>
                  <cylinderGeometry args={[0.042, 0.056, 0.12, 8]} />
                </mesh>
                {/* White-hot Cyan Plasma Welding Tip + Halo + Flickering Light */}
                <mesh ref={plasmaTipRef} position={[0, 0, 0.24]} material={mats.plasmaCore} visible={false}>
                  <octahedronGeometry args={[0.085, 1]} />
                </mesh>
                <mesh ref={plasmaHaloRef} position={[0, 0, 0.24]} material={mats.plasmaHalo} visible={false}>
                  <sphereGeometry args={[0.16, 10, 10]} />
                </mesh>
                <pointLight
                  ref={weldLightRef}
                  position={[0, -0.05, 0.26]}
                  color="#38e8ff"
                  distance={9}
                  decay={2}
                  intensity={0}
                />
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
