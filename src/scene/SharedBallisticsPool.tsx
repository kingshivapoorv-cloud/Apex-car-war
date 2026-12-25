import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { VULCAN_SPRING } from '../engine/weaponPhysics';

// Single-source-of-truth pooled ballistic tracer bolts (48) & spinning brass shell casings (32).
// Zero allocations inside useFrame; shared identically by Live Gameplay and Entry Cinematic!

export interface TracerBoltItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: 'amber' | 'red' | 'cyan';
}

export interface ShellCasingItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  life: number;
}

export interface SharedBallisticsHandle {
  spawnTracer: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    speed?: number,
    color?: 'amber' | 'red' | 'cyan'
  ) => void;
  spawnShell: (
    ox: number,
    oy: number,
    oz: number,
    rightX: number,
    rightZ: number,
    side: number
  ) => void;
  reset: () => void;
}

const _dummy = new THREE.Object3D();
const _dir = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _colAmber = new THREE.Color('#ffaa2b');
const _colRed = new THREE.Color('#ff3344');
const _colCyan = new THREE.Color('#38f5ff');

export interface SharedBallisticsPoolProps {
  apiRef: { current: SharedBallisticsHandle | null };
}

export function SharedBallisticsPool({ apiRef }: SharedBallisticsPoolProps) {
  const coreMeshRef = useRef<THREE.InstancedMesh>(null);
  const haloMeshRef = useRef<THREE.InstancedMesh>(null);
  const shellMeshRef = useRef<THREE.InstancedMesh>(null);

  const tracerPoolRef = useRef<TracerBoltItem[]>(
    Array.from({ length: VULCAN_SPRING.tracerPoolSize }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.7,
      color: 'amber',
    }))
  );
  const shellPoolRef = useRef<ShellCasingItem[]>(
    Array.from({ length: VULCAN_SPRING.shellPoolSize }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      life: 0,
    }))
  );
  const cursorTRef = useRef(0);
  const cursorSRef = useRef(0);

  const assets = useMemo(() => {
    const coreGeo = new THREE.CylinderGeometry(
      VULCAN_SPRING.tracerRadius * 0.65,
      VULCAN_SPRING.tracerRadius * 0.65,
      VULCAN_SPRING.tracerLength,
      6
    );
    const haloGeo = new THREE.CylinderGeometry(
      VULCAN_SPRING.tracerRadius * 1.9,
      VULCAN_SPRING.tracerRadius * 1.35,
      VULCAN_SPRING.tracerLength * 1.18,
      6
    );
    const shellGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.14, 6);

    const coreMat = new THREE.MeshBasicNodeMaterial();
    coreMat.color.set('#fffbe8');
    coreMat.transparent = true;
    coreMat.opacity = 0.98;
    coreMat.depthWrite = false;
    coreMat.blending = THREE.AdditiveBlending;

    const haloMat = new THREE.MeshBasicNodeMaterial();
    haloMat.color.set('#ffaa2b');
    haloMat.transparent = true;
    haloMat.opacity = 0.56;
    haloMat.depthWrite = false;
    haloMat.blending = THREE.AdditiveBlending;

    const shellMat = new THREE.MeshStandardNodeMaterial();
    shellMat.color.set('#eab308');
    shellMat.emissive.set('#854d0e');
    shellMat.emissiveIntensity = 0.35;
    shellMat.metalness = 0.95;
    shellMat.roughness = 0.25;

    return { coreGeo, haloGeo, shellGeo, coreMat, haloMat, shellMat };
  }, []);

  useEffect(() => {
    apiRef.current = {
      spawnTracer: (ox, oy, oz, dx, dy, dz, speed = VULCAN_SPRING.tracerSpeed, color = 'amber') => {
        const pool = tracerPoolRef.current;
        const idx = cursorTRef.current % pool.length;
        cursorTRef.current = (idx + 1) % pool.length;
        const b = pool[idx];
        const len = Math.hypot(dx, dy, dz) || 1;
        b.active = true;
        b.x = ox;
        b.y = oy;
        b.z = oz;
        b.vx = (dx / len) * speed;
        b.vy = (dy / len) * speed;
        b.vz = (dz / len) * speed;
        b.life = 0;
        b.maxLife = 0.85;
        b.color = color;
      },
      spawnShell: (ox, oy, oz, rightX, rightZ, side) => {
        const pool = shellPoolRef.current;
        const idx = cursorSRef.current % pool.length;
        cursorSRef.current = (idx + 1) % pool.length;
        const s = pool[idx];
        s.active = true;
        s.x = ox;
        s.y = oy;
        s.z = oz;
        const spread = 0.8 + Math.random() * 0.5;
        s.vx = rightX * side * (4.2 * spread) + (Math.random() - 0.5) * 1.4;
        s.vy = 3.8 + Math.random() * 2.2;
        s.vz = rightZ * side * (4.2 * spread) + (Math.random() - 0.5) * 1.4;
        s.rx = Math.random() * Math.PI;
        s.ry = Math.random() * Math.PI;
        s.rz = Math.random() * Math.PI;
        s.vrx = 14 + Math.random() * 14;
        s.vry = 10 + Math.random() * 10;
        s.life = 0;
      },
      reset: () => {
        for (const b of tracerPoolRef.current) b.active = false;
        for (const s of shellPoolRef.current) s.active = false;
      },
    };
    return () => {
      apiRef.current = null;
      assets.coreGeo.dispose();
      assets.haloGeo.dispose();
      assets.shellGeo.dispose();
      assets.coreMat.dispose();
      assets.haloMat.dispose();
      assets.shellMat.dispose();
    };
  }, [apiRef, assets]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const core = coreMeshRef.current;
    const halo = haloMeshRef.current;
    const shell = shellMeshRef.current;

    if (core && halo) {
      const pool = tracerPoolRef.current;
      let anyColor = false;
      for (let i = 0; i < pool.length; i++) {
        const b = pool[i];
        if (!b.active) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          core.setMatrixAt(i, _dummy.matrix);
          halo.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        b.life += dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.life >= b.maxLife) {
          b.active = false;
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          core.setMatrixAt(i, _dummy.matrix);
          halo.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dir.set(b.vx, b.vy, b.vz).normalize();
        _quat.setFromUnitVectors(_yAxis, _dir);
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.quaternion.copy(_quat);
        const fade = Math.max(0.15, 1 - b.life / b.maxLife);
        _dummy.scale.set(1, fade, 1);
        _dummy.updateMatrix();
        core.setMatrixAt(i, _dummy.matrix);
        halo.setMatrixAt(i, _dummy.matrix);
        halo.setColorAt(i, b.color === 'red' ? _colRed : b.color === 'cyan' ? _colCyan : _colAmber);
        anyColor = true;
      }
      core.instanceMatrix.needsUpdate = true;
      halo.instanceMatrix.needsUpdate = true;
      if (anyColor && halo.instanceColor) halo.instanceColor.needsUpdate = true;
    }

    if (shell) {
      const pool = shellPoolRef.current;
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        if (!s.active) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          shell.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        s.life += dt;
        s.vy -= 22.0 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y <= 0.05) {
          s.y = 0.05;
          s.vy = Math.abs(s.vy) * 0.34;
          s.vx *= 0.72;
          s.vz *= 0.72;
        }
        s.rx += s.vrx * dt;
        s.ry += s.vry * dt;
        if (s.life > 1.35) {
          s.active = false;
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          shell.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(s.rx, s.ry, s.rz);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        shell.setMatrixAt(i, _dummy.matrix);
      }
      shell.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="shared-ballistics-pool">
      <instancedMesh
        ref={coreMeshRef}
        args={[assets.coreGeo, assets.coreMat, VULCAN_SPRING.tracerPoolSize]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={haloMeshRef}
        args={[assets.haloGeo, assets.haloMat, VULCAN_SPRING.tracerPoolSize]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shellMeshRef}
        args={[assets.shellGeo, assets.shellMat, VULCAN_SPRING.shellPoolSize]}
        frustumCulled={false}
      />
    </group>
  );
}
