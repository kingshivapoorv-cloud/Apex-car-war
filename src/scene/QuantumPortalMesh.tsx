import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { PORTAL_HEIGHT, PORTAL_WIDTH } from '../engine/portalMath';
import { getCinematicTextures } from '../cinematic/CinematicTextures';

// Dramatic 4-Layer Sculpted Quantum Portal Mesh (width 7.2, height 4.8):
// 1. Outer jagged crackling energy rings (electric cyan #00e5ff & molten gold #ffae2b TorusGeometry arcs)
// 2. Swirling translucent spiral vortex core (CircleGeometry + procedural spiral CanvasTexture at 9 rad/s)
// 3. 24 fast inward-pulled glowing plasma sparks orbiting the rim
// 4. Attached live cyan-gold PointLight illuminating wet asphalt & Lamborghini nose

export interface QuantumPortalState {
  visible: boolean;
  scale: number; // 0..1
  x: number;
  y: number;
  z: number;
  yaw: number; // faces straight back at the hero car
}

export interface QuantumPortalMeshProps {
  stateRef: { current: QuantumPortalState };
  name?: string;
}

// Mutable bridge shared by EntryCinematicDirector, WorldScene, and CinematicOverlay
// (zero React setState inside useFrame!)
export const portalBridge = {
  active: false,
  elapsed: 0,
  phase: 'IDLE' as 'IDLE' | 'ENTRY_DIVE' | 'EXIT_HANDOFF',
  flashAlpha: 0,
  warpSpeedLines: 0,
  barSlide: 0,
  hudRevealAlpha: 1,
};

function createSpiralVortexTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Deep luminous center glow
  const baseGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  baseGrad.addColorStop(0.0, 'rgba(235, 255, 255, 0.95)');
  baseGrad.addColorStop(0.24, 'rgba(0, 229, 255, 0.78)');
  baseGrad.addColorStop(0.58, 'rgba(0, 119, 255, 0.48)');
  baseGrad.addColorStop(0.84, 'rgba(255, 174, 43, 0.36)');
  baseGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // 6 curved spiral plasma ribbons
  for (let arm = 0; arm < 6; arm++) {
    const startAng = (arm / 6) * Math.PI * 2;
    ctx.beginPath();
    for (let i = 0; i <= 54; i++) {
      const u = i / 54;
      const r = 6 + u * (cx - 10);
      const a = startAng + u * 4.4;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(0, 240, 255, 0.85)' : 'rgba(255, 196, 86, 0.75)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildJaggedRingGeo(majorR: number, tubeR: number, wobble: number, seed: number): THREE.TorusGeometry {
  const geo = new THREE.TorusGeometry(majorR, tubeR, 6, 32);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(y, x);
    const jag = Math.sin(ang * 9 + seed) * wobble + Math.cos(ang * 15 - seed * 1.7) * wobble * 0.55;
    pos.setXYZ(i, x * (1 + jag * 0.08), y * (1 + jag * 0.08), z + jag * 0.14);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const SPARK_COUNT = 24;

export function QuantumPortalMesh({ stateRef, name = 'quantum-portal' }: QuantumPortalMeshProps) {
  const rootRef = useRef<THREE.Group>(null);
  const vortexRef = useRef<THREE.Mesh>(null);
  const cyanArcRef = useRef<THREE.Mesh>(null);
  const goldArcRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const sparkRefs = useRef<Array<THREE.Sprite | null>>([]);
  const phaseRef = useRef(0);

  const textures = useMemo(() => getCinematicTextures(), []);
  const assets = useMemo(() => {
    const spiralTex = createSpiralVortexTexture();
    const cyanArcGeo = buildJaggedRingGeo(1.0, 0.055, 0.75, 1.3);
    const goldArcGeo = buildJaggedRingGeo(1.08, 0.038, 0.95, 3.7);
    const vortexGeo = new THREE.CircleGeometry(1.0, 40);

    const cyanMat = new THREE.MeshBasicNodeMaterial();
    cyanMat.color.set('#00e5ff');
    cyanMat.transparent = true;
    cyanMat.opacity = 0.92;
    cyanMat.blending = THREE.AdditiveBlending;
    cyanMat.depthWrite = false;
    cyanMat.side = THREE.DoubleSide;

    const goldMat = new THREE.MeshBasicNodeMaterial();
    goldMat.color.set('#ffae2b');
    goldMat.transparent = true;
    goldMat.opacity = 0.88;
    goldMat.blending = THREE.AdditiveBlending;
    goldMat.depthWrite = false;
    goldMat.side = THREE.DoubleSide;

    const vortexMat = new THREE.MeshBasicNodeMaterial();
    vortexMat.map = spiralTex;
    vortexMat.transparent = true;
    vortexMat.opacity = 0.88;
    vortexMat.blending = THREE.AdditiveBlending;
    vortexMat.depthWrite = false;
    vortexMat.side = THREE.DoubleSide;

    const sparkMat = new THREE.SpriteNodeMaterial();
    sparkMat.map = textures.sparkTex;
    sparkMat.color.set('#6df2ff');
    sparkMat.transparent = true;
    sparkMat.opacity = 0.92;
    sparkMat.blending = THREE.AdditiveBlending;
    sparkMat.depthWrite = false;

    const sparkGoldMat = new THREE.SpriteNodeMaterial();
    sparkGoldMat.map = textures.sparkTex;
    sparkGoldMat.color.set('#ffbe55');
    sparkGoldMat.transparent = true;
    sparkGoldMat.opacity = 0.92;
    sparkGoldMat.blending = THREE.AdditiveBlending;
    sparkGoldMat.depthWrite = false;

    return { spiralTex, cyanArcGeo, goldArcGeo, vortexGeo, cyanMat, goldMat, vortexMat, sparkMat, sparkGoldMat };
  }, [textures]);

  useEffect(() => {
    return () => {
      assets.spiralTex.dispose();
      assets.cyanArcGeo.dispose();
      assets.goldArcGeo.dispose();
      assets.vortexGeo.dispose();
      assets.cyanMat.dispose();
      assets.goldMat.dispose();
      assets.vortexMat.dispose();
      assets.sparkMat.dispose();
      assets.sparkGoldMat.dispose();
    };
  }, [assets]);

  useFrame((_, rawDt) => {
    const root = rootRef.current;
    if (!root) return;
    const st = stateRef.current;
    if (!st.visible || st.scale <= 0.01) {
      root.visible = false;
      return;
    }
    root.visible = true;
    const dt = Math.min(rawDt, 0.05);
    phaseRef.current += dt;
    const ph = phaseRef.current;

    const rx = (PORTAL_WIDTH * 0.5) * st.scale;
    const ry = (PORTAL_HEIGHT * 0.5) * st.scale;
    root.position.set(st.x, st.y + ry * 0.96, st.z);
    root.rotation.set(0, st.yaw, 0);
    root.scale.set(rx, ry, Math.max(0.25, st.scale));

    if (vortexRef.current) vortexRef.current.rotation.z = ph * 9.0; // exact 9 rad/s vortex spin
    if (cyanArcRef.current) cyanArcRef.current.rotation.z = -ph * 3.4;
    if (goldArcRef.current) goldArcRef.current.rotation.z = ph * 4.8;

    if (lightRef.current) {
      lightRef.current.intensity = 28 * st.scale * (0.88 + Math.sin(ph * 26) * 0.12);
    }

    // 24 fast inward-pulled glowing plasma sparks orbiting the rim
    for (let i = 0; i < SPARK_COUNT; i++) {
      const sp = sparkRefs.current[i];
      if (!sp) continue;
      const u = (ph * 1.45 + i / SPARK_COUNT) % 1;
      const ang = i * 1.15 + ph * (i % 2 === 0 ? 5.2 : -4.4) + u * 2.2;
      const r = 1.32 * (1 - u * 0.72);
      sp.position.set(Math.cos(ang) * r, Math.sin(ang) * r, (u - 0.5) * 0.45);
      const sz = (0.14 + (1 - u) * 0.16) * (0.85 + Math.sin(ph * 24 + i) * 0.15);
      sp.scale.set(sz, sz, 1);
    }
  });

  return (
    <group ref={rootRef} visible={false} name={name}>
      <mesh ref={vortexRef} geometry={assets.vortexGeo} material={assets.vortexMat} />
      <mesh ref={cyanArcRef} geometry={assets.cyanArcGeo} material={assets.cyanMat} />
      <mesh ref={goldArcRef} geometry={assets.goldArcGeo} material={assets.goldMat} />
      {Array.from({ length: SPARK_COUNT }, (_, i) => (
        <sprite
          key={i}
          ref={(el) => {
            sparkRefs.current[i] = el;
          }}
          material={i % 3 === 0 ? assets.sparkGoldMat : assets.sparkMat}
        />
      ))}
      <pointLight
        ref={lightRef}
        color="#38e8ff"
        distance={22}
        decay={2}
        intensity={0}
        position={[0, 0, 0.45]}
      />
    </group>
  );
}
