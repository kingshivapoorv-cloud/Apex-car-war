import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';

export const SWARM_CAR_COUNT = 120;
export const SWARM_HEADLIGHT_COUNT = SWARM_CAR_COUNT * 2; // 240 crimson headlights
export const SWARM_TRACER_COUNT = 80;

export interface ClimaxSwarmState {
  visible: boolean;
  leadZ: number;
  firing: boolean;
}

export interface ClimaxSwarmFleetProps {
  swarmRef: { current: ClimaxSwarmState };
  heroXRef: { current: number };
  heroZRef: { current: number };
}

// Pre-allocated scratch objects at module scope (ZERO GC allocations inside useFrame!)
const _dummy = new THREE.Object3D();

// Strictly 3 InstancedMesh draw calls for the 120-car Act 4 climax swarm:
// 1. 120 dark menacing villain supercars across 6 staggered lanes
// 2. 240 blazing crimson twin headlights attached to front bumpers
// 3. 80 high-velocity incoming crimson tracers whipping past hero flanks
export function ClimaxSwarmFleet({ swarmRef, heroXRef, heroZRef }: ClimaxSwarmFleetProps) {
  const bodiesRef = useRef<THREE.InstancedMesh>(null);
  const lightsRef = useRef<THREE.InstancedMesh>(null);
  const tracersRef = useRef<THREE.InstancedMesh>(null);

  const carMeta = useMemo(() => {
    const arr: Array<{ laneX: number; rowZ: number; phase: number; scaleW: number }> = [];
    const laneCount = 6;
    for (let i = 0; i < SWARM_CAR_COUNT; i++) {
      const lane = i % laneCount;
      const row = Math.floor(i / laneCount);
      const jitterX = (((i * 73) % 19) / 19 - 0.5) * 1.8;
      const jitterZ = (((i * 41) % 17) / 17 - 0.5) * 2.8;
      arr.push({
        laneX: (lane - (laneCount - 1) * 0.5) * 4.4 + jitterX,
        rowZ: row * 7.8 + jitterZ,
        phase: (i * 1.37) % (Math.PI * 2),
        scaleW: 0.96 + ((i * 29) % 11) * 0.015,
      });
    }
    return arr;
  }, []);

  const tracerMeta = useMemo(() => {
    const arr: Array<{ sideX: number; yOff: number; speed: number; offset: number }> = [];
    for (let i = 0; i < SWARM_TRACER_COUNT; i++) {
      arr.push({
        sideX: (((i * 53) % 23) / 23 - 0.5) * 18.0,
        yOff: 0.7 + (((i * 31) % 13) / 13) * 2.2,
        speed: 145 + ((i * 17) % 45),
        offset: ((i * 11) % 100) / 100,
      });
    }
    return arr;
  }, []);

  const mats = useMemo(() => {
    const bodyMat = new THREE.MeshStandardNodeMaterial();
    bodyMat.color.set('#141820');
    bodyMat.metalness = 0.78;
    bodyMat.roughness = 0.28;

    const headlightMat = new THREE.MeshBasicNodeMaterial();
    headlightMat.color.set('#ff1c30');

    const tracerMat = new THREE.MeshBasicNodeMaterial();
    tracerMat.color.set('#ff2a40');
    tracerMat.transparent = true;
    tracerMat.opacity = 0.92;
    tracerMat.blending = THREE.AdditiveBlending;
    tracerMat.depthWrite = false;

    return { bodyMat, headlightMat, tracerMat };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  useFrame(({ clock }) => {
    const state = swarmRef.current;
    const bodies = bodiesRef.current;
    const lights = lightsRef.current;
    const tracers = tracersRef.current;
    if (!bodies || !lights || !tracers) return;

    const show = state.visible;
    bodies.visible = show;
    lights.visible = show;
    tracers.visible = show && state.firing;
    if (!show) return;

    const t = clock.elapsedTime;
    const leadZ = state.leadZ;
    const hx = heroXRef.current;
    const hz = heroZRef.current;

    for (let i = 0; i < SWARM_CAR_COUNT; i++) {
      const m = carMeta[i];
      const bounce = Math.abs(Math.sin(t * 7.5 + m.phase)) * 0.08;
      const cx = m.laneX + Math.sin(t * 1.4 + m.phase) * 0.35;
      const cz = leadZ - m.rowZ; // trailing behind leadZ toward -Z, facing +Z (toward hero!)

      // Car menacing wedge silhouette
      _dummy.position.set(cx, 0.72 + bounce, cz);
      _dummy.rotation.set(0, 0, Math.sin(t * 3.1 + m.phase) * 0.03);
      _dummy.scale.set(1.92 * m.scaleW, 1.05, 4.35);
      _dummy.updateMatrix();
      bodies.setMatrixAt(i, _dummy.matrix);

      // Twin blazing crimson headlights mounted flush on +Z front bumper
      const hlZ = cz + 2.18;
      const hlY = 0.62 + bounce;
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.46, 0.14, 0.14);

      _dummy.position.set(cx - 0.62 * m.scaleW, hlY, hlZ);
      _dummy.updateMatrix();
      lights.setMatrixAt(i * 2, _dummy.matrix);

      _dummy.position.set(cx + 0.62 * m.scaleW, hlY, hlZ);
      _dummy.updateMatrix();
      lights.setMatrixAt(i * 2 + 1, _dummy.matrix);
    }
    bodies.instanceMatrix.needsUpdate = true;
    lights.instanceMatrix.needsUpdate = true;

    if (state.firing) {
      for (let i = 0; i < SWARM_TRACER_COUNT; i++) {
        const tm = tracerMeta[i];
        const span = Math.max(40, Math.abs(hz - leadZ) + 46);
        const travel = ((t * tm.speed + tm.offset * span) % span);
        const tx = hx + tm.sideX * (0.45 + (i % 5) * 0.14);
        const tz = leadZ + travel;
        _dummy.position.set(tx, tm.yOff, tz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.09, 0.09, 4.8);
        _dummy.updateMatrix();
        tracers.setMatrixAt(i, _dummy.matrix);
      }
      tracers.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="climax-swarm-fleet-3-draw-calls">
      {/* Draw Call 1: 120 Villain Supercars */}
      <instancedMesh
        ref={bodiesRef}
        args={[undefined, undefined, SWARM_CAR_COUNT]}
        material={mats.bodyMat}
        frustumCulled={false}
        visible={false}
      >
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      {/* Draw Call 2: 240 Blazing Crimson Headlights */}
      <instancedMesh
        ref={lightsRef}
        args={[undefined, undefined, SWARM_HEADLIGHT_COUNT]}
        material={mats.headlightMat}
        frustumCulled={false}
        visible={false}
      >
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      {/* Draw Call 3: 80 High-Velocity Incoming Crimson Tracers */}
      <instancedMesh
        ref={tracersRef}
        args={[undefined, undefined, SWARM_TRACER_COUNT]}
        material={mats.tracerMat}
        frustumCulled={false}
        visible={false}
      >
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
    </group>
  );
}
