import { useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { speedBlurBridge } from './SpeedBlurOverlay';

const RIBBON_COUNT = 24;
const _m4 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

// 24 pooled thin translucent white-cyan 3D wind-rush streak lines zipping past car flanks above 185 KM/H
export function WindRushLines({
  anchorRef,
}: {
  anchorRef: { current: { x: number; y: number; z: number; yaw?: number } };
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const ribbons = useMemo(
    () =>
      Array.from({ length: RIBBON_COUNT }, (_, i) => {
        const side = i % 2 === 0 ? 1 : -1;
        return {
          lat: side * (2.6 + ((i * 17) % 11) * 0.65),
          yOff: 0.45 + ((i * 23) % 9) * 0.38,
          zPhase: (i / RIBBON_COUNT) * 32,
          speed: 38 + ((i * 11) % 7) * 6,
          len: 2.8 + ((i * 5) % 4) * 0.9,
        };
      }),
    []
  );

  useFrame((_, rawDt) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);
    const active = speedBlurBridge.speedKmh >= 185 || speedBlurBridge.intensity > 0.35;
    mesh.visible = active;
    if (!active) return;

    const a = anchorRef.current;
    const yaw = a.yaw ?? 0;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    const alphaScale = Math.min(1, Math.max(0.25, speedBlurBridge.intensity));

    for (let i = 0; i < RIBBON_COUNT; i++) {
      const r = ribbons[i];
      r.zPhase = (r.zPhase + dt * r.speed * (0.8 + alphaScale * 0.9)) % 36;
      const localZ = 18 - r.zPhase;
      _p.set(
        a.x + r.lat * cosY + localZ * sinY,
        a.y + r.yOff,
        a.z - r.lat * sinY + localZ * cosY
      );
      _s.set(0.032, 0.032, r.len * (0.7 + alphaScale * 0.8));
      _m4.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, RIBBON_COUNT]} frustumCulled={false} visible={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicNodeMaterial
        color="#d8f8ff"
        transparent
        opacity={0.48}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </instancedMesh>
  );
}
