import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  DEBRIS_TITLE_CENTER,
  buildDebrisTitleChunks,
  evaluateDebrisChunkPose,
} from '../engine/debrisTitleLayout';

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _tmpColor = new THREE.Color();

export interface Procedural3DDebrisTitleProps {
  clockRef: { current: number };
  active: boolean;
  headlightsPierceRef: { current: boolean };
  towerCollapseRef: { current: number };
}

// 400-chunk procedural 3D "APEX CAR WAR" rubble monument + twin collapsible boulevard skyscrapers
// Zero external font files, 2 InstancedMesh layers (~300 dark concrete/marble/steel + ~100 molten magma core)
export function Procedural3DDebrisTitle({
  clockRef,
  active,
  headlightsPierceRef,
  towerCollapseRef,
}: Procedural3DDebrisTitleProps) {
  const shellMeshRef = useRef<THREE.InstancedMesh>(null);
  const coreMeshRef = useRef<THREE.InstancedMesh>(null);
  const smokeMeshRef = useRef<THREE.InstancedMesh>(null);
  const beamGroupRef = useRef<THREE.Group>(null);
  const towerLRef = useRef<THREE.Group>(null);
  const towerRRef = useRef<THREE.Group>(null);
  const monumentGlowRef = useRef<THREE.PointLight>(null);
  const initializedColorsRef = useRef(false);

  const { shellChunks, coreChunks, shellGeo, coreGeo, smokeGeo, smokeSeeds } = useMemo(() => {
    const all = buildDebrisTitleChunks(400);
    const shell = all.filter((c) => c.layer === 'shell');
    const core = all.filter((c) => c.layer === 'core');

    // Slightly faceted chamfered slab geometry reads as heavy interlocking rubble under directional light
    const sGeo = new THREE.DodecahedronGeometry(0.76, 0);
    const cGeo = new THREE.BoxGeometry(1.04, 0.96, 1.04);

    const smGeo = new THREE.IcosahedronGeometry(1, 0);
    const seeds = Array.from({ length: 28 }, (_, i) => ({
      x: (i / 27 - 0.5) * 20,
      baseY: 1.4 + (i % 5) * 1.9,
      z: DEBRIS_TITLE_CENTER.z + ((i * 7) % 5 - 2) * 0.7,
      phase: i * 1.37,
      speed: 0.35 + (i % 4) * 0.14,
      size: 1.1 + (i % 3) * 0.55,
    }));

    return {
      shellChunks: shell,
      coreChunks: core,
      shellGeo: sGeo,
      coreGeo: cGeo,
      smokeGeo: smGeo,
      smokeSeeds: seeds,
    };
  }, []);

  useEffect(() => {
    return () => {
      shellGeo.dispose();
      coreGeo.dispose();
      smokeGeo.dispose();
    };
  }, [shellGeo, coreGeo, smokeGeo]);

  useFrame(() => {
    const shellMesh = shellMeshRef.current;
    const coreMesh = coreMeshRef.current;
    const smokeMesh = smokeMeshRef.current;
    if (!shellMesh || !coreMesh) return;

    const t = clockRef.current;
    const showTitle = active && (t <= 12.0 || t >= 156.0);
    shellMesh.visible = showTitle;
    coreMesh.visible = showTitle;
    if (smokeMesh) smokeMesh.visible = showTitle && (t < 9.5 || t >= 158.0);

    // One-time per-instance color seeding for dark concrete, ivory marble, charred steel, & molten orange magma
    if (!initializedColorsRef.current) {
      for (let i = 0; i < shellChunks.length; i++) {
        _tmpColor.set(shellChunks[i].colorHex);
        shellMesh.setColorAt(i, _tmpColor);
      }
      if (shellMesh.instanceColor) shellMesh.instanceColor.needsUpdate = true;

      for (let i = 0; i < coreChunks.length; i++) {
        _tmpColor.set(coreChunks[i].colorHex);
        coreMesh.setColorAt(i, _tmpColor);
      }
      if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;
      initializedColorsRef.current = true;
    }

    if (showTitle) {
      for (let i = 0; i < shellChunks.length; i++) {
        const pose = evaluateDebrisChunkPose(shellChunks[i], t);
        if (!pose.visible) {
          _pos.set(0, -140, 0);
          _scale.setScalar(0.001);
          _quat.identity();
        } else {
          _pos.set(pose.x, pose.y, pose.z);
          _euler.set(pose.rx, pose.ry, pose.rz);
          _quat.setFromEuler(_euler);
          _scale.set(pose.sx, pose.sy, pose.sz);
        }
        _mat4.compose(_pos, _quat, _scale);
        shellMesh.setMatrixAt(i, _mat4);
      }
      shellMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < coreChunks.length; i++) {
        const pose = evaluateDebrisChunkPose(coreChunks[i], t);
        if (!pose.visible) {
          _pos.set(0, -140, 0);
          _scale.setScalar(0.001);
          _quat.identity();
        } else {
          _pos.set(pose.x, pose.y, pose.z);
          _euler.set(pose.rx, pose.ry, pose.rz);
          _quat.setFromEuler(_euler);
          const pulseScale = 1 + pose.glowBoost * 0.14;
          _scale.set(pose.sx * pulseScale, pose.sy * pulseScale, pose.sz * pulseScale);
        }
        _mat4.compose(_pos, _quat, _scale);
        coreMesh.setMatrixAt(i, _mat4);
      }
      coreMesh.instanceMatrix.needsUpdate = true;

      // Dark charcoal rising smoke billows (zero white cloud artifacts)
      if (smokeMesh && smokeMesh.visible) {
        for (let i = 0; i < smokeSeeds.length; i++) {
          const sd = smokeSeeds[i];
          const cycle = ((t * sd.speed + sd.phase) % 3.2) / 3.2;
          _pos.set(sd.x + Math.sin(t + sd.phase) * 1.1, sd.baseY + cycle * 7.5, sd.z);
          const sc = sd.size * (0.45 + Math.sin(cycle * Math.PI) * 0.95);
          _scale.setScalar(Math.max(0.05, sc));
          _quat.identity();
          _mat4.compose(_pos, _quat, _scale);
          smokeMesh.setMatrixAt(i, _mat4);
        }
        smokeMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Twin headlight volumetric beams piercing forward through the 3D title cracks at t=2.8s!
    if (beamGroupRef.current) {
      beamGroupRef.current.visible = active && headlightsPierceRef.current;
    }

    // Warm orange molten glow light behind/inside the monument
    if (monumentGlowRef.current) {
      const glowOn = active && (t < 7.5 || t >= 158.0);
      monumentGlowRef.current.intensity = glowOn
        ? 45 + Math.sin(t * 9.0) * 12 + (t >= 5.2 && t <= 6.2 ? 95 : 0)
        : 0;
    }

    // Twin flanking boulevard skyscrapers collapse inward across the street during Act 11 (154-171s)
    const cp = active ? towerCollapseRef.current : 0;
    if (towerLRef.current) {
      towerLRef.current.rotation.z = -cp * 0.56;
      towerLRef.current.position.y = -cp * 18;
      towerLRef.current.position.x = -34 + cp * 6.5;
    }
    if (towerRRef.current) {
      towerRRef.current.rotation.z = cp * 0.58;
      towerRRef.current.position.y = -cp * 19;
      towerRRef.current.position.x = 34 - cp * 6.5;
    }
  });

  if (!active) return null;

  return (
    <group>
      {/* Layer A: ~300 Jagged Dark Concrete, Ivory Marble & Charred Steel Debris Chunks */}
      <instancedMesh
        ref={shellMeshRef}
        args={[shellGeo, undefined, shellChunks.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.86} metalness={0.22} />
      </instancedMesh>

      {/* Layer B: ~100 Glowing Molten-Orange Magma Seams & Burning Ember Rebar Core Chunks */}
      <instancedMesh
        ref={coreMeshRef}
        args={[coreGeo, undefined, coreChunks.length]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color="#ff7a18"
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Dark Charcoal Smoke Billows rising from the rubble monument */}
      <instancedMesh
        ref={smokeMeshRef}
        args={[smokeGeo, undefined, smokeSeeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          color="#1d2129"
          roughness={1.0}
          transparent
          opacity={0.44}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Warm Molten Fire Core Illumination */}
      <pointLight
        ref={monumentGlowRef}
        position={[0, 4.8, DEBRIS_TITLE_CENTER.z + 1.5]}
        color="#ff6b1a"
        distance={38}
        decay={2}
        intensity={45}
      />

      {/* Sleek Volumetric Supercar Headlight Beams piercing forward through 3D letters at t=2.8s */}
      <group ref={beamGroupRef} visible={false} position={[0, 0.72, DEBRIS_TITLE_CENTER.z - 2]}>
        <mesh position={[-0.95, 0, 9.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[1.55, 16, 16, 1, true]} />
          <meshBasicMaterial
            color="#fef3c7"
            transparent
            opacity={0.1}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0.95, 0, 9.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[1.55, 16, 16, 1, true]} />
          <meshBasicMaterial
            color="#fef3c7"
            transparent
            opacity={0.1}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Twin Flanking Colossal Boulevard Skyscrapers that collapse in Act 11 to forge the 3D Title */}
      <group ref={towerLRef} position={[-34, 0, DEBRIS_TITLE_CENTER.z - 12]}>
        <mesh position={[0, 32, 0]}>
          <boxGeometry args={[18, 64, 18]} />
          <meshStandardMaterial color="#1e293b" roughness={0.44} metalness={0.65} />
        </mesh>
        <mesh position={[9.08, 32, -4.5]}>
          <boxGeometry args={[0.18, 58, 0.65]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
        </mesh>
        <mesh position={[9.08, 32, 4.5]}>
          <boxGeometry args={[0.18, 58, 0.65]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
        </mesh>
      </group>

      <group ref={towerRRef} position={[34, 0, DEBRIS_TITLE_CENTER.z - 12]}>
        <mesh position={[0, 32, 0]}>
          <boxGeometry args={[18, 64, 18]} />
          <meshStandardMaterial color="#232836" roughness={0.44} metalness={0.65} />
        </mesh>
        <mesh position={[-9.08, 32, -4.5]}>
          <boxGeometry args={[0.18, 58, 0.65]} />
          <meshBasicMaterial color="#fb923c" transparent opacity={0.85} />
        </mesh>
        <mesh position={[-9.08, 32, 4.5]}>
          <boxGeometry args={[0.18, 58, 0.65]} />
          <meshBasicMaterial color="#fb923c" transparent opacity={0.85} />
        </mesh>
      </group>
    </group>
  );
}
