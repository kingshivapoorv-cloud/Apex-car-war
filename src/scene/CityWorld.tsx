import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import {
  abs,
  color,
  float,
  mix,
  positionWorld,
  sin,
  smoothstep,
  time,
} from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  CITY_HALF,
  CITY_SIZE,
  COAST_WATERLINE_X,
  COAST_WATERLINE_Z,
  getSharedCityLayout,
  PLAZA_HALF,
} from '../engine/cityLayout';
import {
  getCityGridAsphaltTexture,
  getCoastFacadeTexture,
  getFoundryFacadeTexture,
  getNexusGlassFacadeTexture,
  getPlazaHexTexture,
  getSeawallTexture,
  getShinjukuFacadeTexture,
  getSkyGradientTexture,
} from '../engine/cityTextures';

// Solid grounded wedge prism geometry for stunt jump ramps (zero floating gaps!)
function buildRampWedgeGeometry(w: number, len: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-len * 0.5, 0);
  shape.lineTo(len * 0.5, 0);
  shape.lineTo(len * 0.5, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function getMoonHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.16, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0.0, 'rgba(186, 230, 253, 0.55)');
  grad.addColorStop(0.35, 'rgba(56, 189, 248, 0.24)');
  grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.06)');
  grad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Rich TSL animated rolling-wave ocean with moonlit specular glint & cyan shoreline foam
function createOceanNodeMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  const wx = positionWorld.x;
  const wz = positionWorld.z;

  const wave1 = sin(wx.mul(0.08).add(time.mul(1.35)));
  const wave2 = sin(wz.mul(0.11).sub(time.mul(1.05)));
  const crest = wave1.add(wave2).mul(0.5).add(0.5);

  const deepCol = color('#051428');
  const midCol = color('#0c3b5e');
  const foamCol = color('#22d3ee');

  // Shoreline distance glow near SE seawall edges
  const distEdgeX = abs(wx.sub(COAST_WATERLINE_X));
  const distEdgeZ = abs(wz.sub(COAST_WATERLINE_Z));
  const edgeNear = smoothstep(float(28.0), float(0.0), distEdgeX.min(distEdgeZ));
  const foamWave = sin(wx.add(wz).mul(0.28).add(time.mul(2.8))).mul(0.5).add(0.5);
  const foamMask = edgeNear.mul(smoothstep(float(0.35), float(0.95), foamWave));

  mat.colorNode = mix(mix(deepCol, midCol, crest.mul(0.65)), foamCol, foamMask.mul(0.85));
  mat.emissiveNode = foamCol.mul(foamMask.mul(0.65).add(crest.mul(0.08)));
  mat.roughness = 0.14;
  mat.metalness = 0.72;
  mat.envMapIntensity = 2.0;
  return mat;
}

export function CityWorld() {
  const layout = useMemo(() => getSharedCityLayout(), []);
  const padRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const archHoloRef = useRef<THREE.Group>(null);

  const nexusRef = useRef<THREE.InstancedMesh>(null);
  const shinjukuRef = useRef<THREE.InstancedMesh>(null);
  const foundryRef = useRef<THREE.InstancedMesh>(null);
  const coastRef = useRef<THREE.InstancedMesh>(null);
  const podiumRef = useRef<THREE.InstancedMesh>(null);
  const spireRef = useRef<THREE.InstancedMesh>(null);
  const signRef = useRef<THREE.InstancedMesh>(null);
  const siloRef = useRef<THREE.InstancedMesh>(null);
  const skylineRef = useRef<THREE.InstancedMesh>(null);

  const buckets = useMemo(() => {
    const nexus = layout.blocks.filter((b) => b.district === 'nexus');
    const shinjuku = layout.blocks.filter((b) => b.district === 'shinjuku');
    const foundry = layout.blocks.filter((b) => b.district === 'foundry');
    const coast = layout.blocks.filter((b) => b.district === 'coast');
    const spires = layout.blocks.filter((b) => b.hasSpire);
    const signs = layout.blocks.filter((b) => b.hasNeonSign);
    const silos = layout.blocks.filter((b) => b.hasSilo);
    return { nexus, shinjuku, foundry, coast, spires, signs, silos };
  }, [layout]);

  const mats = useMemo(() => {
    const skyTex = getSkyGradientTexture();
    const skyMat = new THREE.MeshBasicNodeMaterial();
    skyMat.map = skyTex;
    skyMat.side = THREE.BackSide;
    skyMat.depthWrite = false;
    skyMat.fog = false;

    const roadMat = new THREE.MeshStandardNodeMaterial();
    roadMat.map = getCityGridAsphaltTexture();
    roadMat.roughness = 0.42;
    roadMat.metalness = 0.28;
    roadMat.envMapIntensity = 1.25;

    const plazaHexTex = getPlazaHexTexture();
    const plazaMat = new THREE.MeshStandardNodeMaterial();
    plazaMat.color.set('#0e1524');
    plazaMat.map = plazaHexTex;
    plazaMat.roughness = 0.28;
    plazaMat.metalness = 0.62;
    plazaMat.envMapIntensity = 1.45;
    plazaMat.emissive.set('#00e5ff');
    plazaMat.emissiveMap = plazaHexTex;
    plazaMat.emissiveIntensity = 0.52;

    const nexusMat = new THREE.MeshStandardNodeMaterial();
    nexusMat.map = getNexusGlassFacadeTexture();
    nexusMat.roughness = 0.22;
    nexusMat.metalness = 0.72;
    nexusMat.emissive.set('#38bdf8');
    nexusMat.emissiveMap = getNexusGlassFacadeTexture();
    nexusMat.emissiveIntensity = 0.72;

    const shinjukuMat = new THREE.MeshStandardNodeMaterial();
    shinjukuMat.map = getShinjukuFacadeTexture();
    shinjukuMat.roughness = 0.28;
    shinjukuMat.metalness = 0.52;
    shinjukuMat.emissive.set('#ff55aa');
    shinjukuMat.emissiveMap = getShinjukuFacadeTexture();
    shinjukuMat.emissiveIntensity = 0.85;

    const foundryMat = new THREE.MeshStandardNodeMaterial();
    foundryMat.map = getFoundryFacadeTexture();
    foundryMat.roughness = 0.52;
    foundryMat.metalness = 0.65;
    foundryMat.emissive.set('#f59e0b');
    foundryMat.emissiveMap = getFoundryFacadeTexture();
    foundryMat.emissiveIntensity = 0.52;

    const coastMat = new THREE.MeshStandardNodeMaterial();
    coastMat.map = getCoastFacadeTexture();
    coastMat.roughness = 0.26;
    coastMat.metalness = 0.68;
    coastMat.emissive.set('#22d3ee');
    coastMat.emissiveMap = getCoastFacadeTexture();
    coastMat.emissiveIntensity = 0.62;

    const podiumMat = new THREE.MeshStandardNodeMaterial();
    podiumMat.color.set('#1f293b');
    podiumMat.roughness = 0.46;
    podiumMat.metalness = 0.58;

    const spireMat = new THREE.MeshStandardNodeMaterial();
    spireMat.color.set('#00e5ff');
    spireMat.emissive.set('#00e5ff');
    spireMat.emissiveIntensity = 2.4;

    const signMat = new THREE.MeshStandardNodeMaterial();
    signMat.color.set('#ff2e93');
    signMat.emissive.set('#ff2e93');
    signMat.emissiveIntensity = 2.8;

    const siloMat = new THREE.MeshStandardNodeMaterial();
    siloMat.color.set('#f59e0b');
    siloMat.emissive.set('#f59e0b');
    siloMat.emissiveIntensity = 2.0;

    const bridgeMat = new THREE.MeshStandardNodeMaterial();
    bridgeMat.color.set('#253147');
    bridgeMat.metalness = 0.72;
    bridgeMat.roughness = 0.36;

    const rampMat = new THREE.MeshStandardNodeMaterial();
    rampMat.color.set('#334155');
    rampMat.emissive.set('#f59e0b');
    rampMat.emissiveIntensity = 0.35;
    rampMat.metalness = 0.65;
    rampMat.roughness = 0.42;

    const seawallMat = new THREE.MeshStandardNodeMaterial();
    seawallMat.map = getSeawallTexture();
    seawallMat.roughness = 0.58;
    seawallMat.metalness = 0.25;

    const oceanMat = createOceanNodeMaterial();

    const skylineMat = new THREE.MeshStandardNodeMaterial();
    skylineMat.color.set('#141c33');
    skylineMat.emissive.set('#22305c');
    skylineMat.emissiveIntensity = 0.42;
    skylineMat.roughness = 0.5;
    skylineMat.metalness = 0.4;

    const padGlowMat = new THREE.MeshBasicNodeMaterial();
    padGlowMat.color.set('#10b981');
    padGlowMat.transparent = true;
    padGlowMat.opacity = 0.34;
    padGlowMat.depthWrite = false;
    padGlowMat.blending = THREE.AdditiveBlending;

    const moonHaloTex = getMoonHaloTexture();
    const moonHaloMat = new THREE.MeshBasicNodeMaterial();
    moonHaloMat.map = moonHaloTex;
    moonHaloMat.transparent = true;
    moonHaloMat.depthWrite = false;
    moonHaloMat.fog = false;
    moonHaloMat.blending = THREE.AdditiveBlending;
    moonHaloMat.side = THREE.DoubleSide;

    return {
      skyMat,
      roadMat,
      plazaMat,
      nexusMat,
      shinjukuMat,
      foundryMat,
      coastMat,
      podiumMat,
      spireMat,
      signMat,
      siloMat,
      bridgeMat,
      rampMat,
      seawallMat,
      oceanMat,
      skylineMat,
      padGlowMat,
      moonHaloMat,
    };
  }, []);

  const rampGeos = useMemo(
    () => layout.ramps.map((r) => buildRampWedgeGeometry(r.w, r.len, r.height)),
    [layout]
  );

  useEffect(() => {
    return () => {
      rampGeos.forEach((g) => g.dispose());
    };
  }, [rampGeos]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  // Populate all InstancedMesh transform matrices once cleanly
  useEffect(() => {
    const dummy = new THREE.Object3D();

    const fillTowers = (ref: THREE.InstancedMesh | null, list: typeof layout.blocks) => {
      if (!ref) return;
      list.forEach((b, i) => {
        dummy.position.set(b.x, b.podiumH + b.h * 0.5, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w * 0.88, b.h, b.d * 0.88);
        dummy.updateMatrix();
        ref.setMatrixAt(i, dummy.matrix);
      });
      ref.instanceMatrix.needsUpdate = true;
    };

    fillTowers(nexusRef.current, buckets.nexus);
    fillTowers(shinjukuRef.current, buckets.shinjuku);
    fillTowers(foundryRef.current, buckets.foundry);
    fillTowers(coastRef.current, buckets.coast);

    if (podiumRef.current) {
      layout.blocks.forEach((b, i) => {
        dummy.position.set(b.x, b.podiumH * 0.5, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w, b.podiumH, b.d);
        dummy.updateMatrix();
        podiumRef.current!.setMatrixAt(i, dummy.matrix);
      });
      podiumRef.current.instanceMatrix.needsUpdate = true;
    }

    if (spireRef.current) {
      buckets.spires.forEach((b, i) => {
        dummy.position.set(b.x, b.podiumH + b.h + 16, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.4, 32, 1.4);
        dummy.updateMatrix();
        spireRef.current!.setMatrixAt(i, dummy.matrix);
      });
      spireRef.current.instanceMatrix.needsUpdate = true;
    }

    if (signRef.current) {
      buckets.signs.forEach((b, i) => {
        const offsetX = b.w * 0.48;
        dummy.position.set(b.x + offsetX, b.podiumH + b.h * 0.55, b.z + b.d * 0.35);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.2, b.h * 0.58, 3.6);
        dummy.updateMatrix();
        signRef.current!.setMatrixAt(i, dummy.matrix);
      });
      signRef.current.instanceMatrix.needsUpdate = true;
    }

    if (siloRef.current) {
      buckets.silos.forEach((b, i) => {
        dummy.position.set(b.x + b.w * 0.42, 16, b.z - b.d * 0.42);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(6.5, 32, 6.5);
        dummy.updateMatrix();
        siloRef.current!.setMatrixAt(i, dummy.matrix);
      });
      siloRef.current.instanceMatrix.needsUpdate = true;
    }

    if (skylineRef.current) {
      const count = 48;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const r = 740 + (i % 3) * 55;
        const h = 110 + ((i * 37) % 160);
        dummy.position.set(Math.cos(ang) * r, h * 0.5 - 10, Math.sin(ang) * r);
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(42 + (i % 4) * 14, h, 38 + (i % 3) * 12);
        dummy.updateMatrix();
        skylineRef.current.setMatrixAt(i, dummy.matrix);
      }
      skylineRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [layout, buckets]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = performance.now() * 0.003;
    for (let i = 0; i < padRingRefs.current.length; i++) {
      const ring = padRingRefs.current[i];
      if (!ring) continue;
      ring.rotation.z += dt * 0.9;
      const pulse = 1.0 + Math.sin(t + i) * 0.06;
      ring.scale.set(pulse, pulse, 1);
    }
    if (archHoloRef.current) {
      archHoloRef.current.rotation.y += dt * 0.14;
    }
  });

  return (
    <group>
      {/* Twilight-indigo gradient sky dome (no empty black void!) */}
      <mesh material={mats.skyMat}>
        <sphereGeometry args={[1450, 24, 16]} />
      </mesh>

      {/* Glowing mega-moon with soft radial corona halo */}
      <mesh position={[420, 260, -680]}>
        <sphereGeometry args={[64, 24, 24]} />
        <meshBasicNodeMaterial color="#e0f2fe" fog={false} />
      </mesh>
      <mesh position={[420, 260, -675]} material={mats.moonHaloMat}>
        <planeGeometry args={[320, 320]} />
      </mesh>

      {/* Distant atmospheric skyline ring framing every horizon */}
      <instancedMesh ref={skylineRef} args={[undefined, undefined, 48]} material={mats.skylineMat}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>

      {/* Main drivable 1100m x 1100m metropolis asphalt ground plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={mats.roadMat} receiveShadow>
        <planeGeometry args={[CITY_SIZE, CITY_SIZE]} />
      </mesh>

      {/* Solid Rapier ground collider */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[CITY_HALF, 0.5, CITY_HALF]} position={[0, -0.5, 0]} friction={0.8} restitution={0.05} />
        {/* Solid skyscraper colliders matching every footprint */}
        {layout.blocks.map((b) => (
          <CuboidCollider
            key={b.id}
            args={[b.w * 0.5, (b.podiumH + b.h) * 0.5, b.d * 0.5]}
            position={[b.x, (b.podiumH + b.h) * 0.5, b.z]}
            restitution={0.22}
          />
        ))}
        {/* Perimeter energy walls */}
        <CuboidCollider args={[CITY_HALF, 12, 4]} position={[0, 12, -CITY_HALF + 20]} />
        <CuboidCollider args={[CITY_HALF, 12, 4]} position={[0, 12, CITY_HALF - 20]} />
        <CuboidCollider args={[4, 12, CITY_HALF]} position={[-CITY_HALF + 20, 12, 0]} />
        <CuboidCollider args={[4, 12, CITY_HALF]} position={[CITY_HALF - 20, 12, 0]} />
      </RigidBody>

      {/* District 1 — NEXUS CORE Hexagonal Battle Plaza & Holo Sky-Arches */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} material={mats.plazaMat} receiveShadow>
        <circleGeometry args={[PLAZA_HALF * 0.96, 6]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[PLAZA_HALF * 0.92, PLAZA_HALF * 0.96, 6]} />
        <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.72} depthWrite={false} />
      </mesh>

      {/* Holographic Nexus Sky-Arches soaring above central arena */}
      <group ref={archHoloRef} position={[0, 0, 0]}>
        <mesh position={[0, 38, 0]} rotation={[0, 0, 0]}>
          <torusGeometry args={[112, 0.85, 8, 48, Math.PI]} />
          <meshBasicNodeMaterial color="#00e5ff" transparent opacity={0.48} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh position={[0, 38, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[112, 0.85, 8, 48, Math.PI]} />
          <meshBasicNodeMaterial color="#a855f7" transparent opacity={0.42} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>

      {/* Multi-part InstancedMesh District Towers + Podiums + Architectural Details */}
      <instancedMesh ref={podiumRef} args={[undefined, undefined, layout.blocks.length]} material={mats.podiumMat}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      {buckets.nexus.length > 0 && (
        <instancedMesh ref={nexusRef} args={[undefined, undefined, buckets.nexus.length]} material={mats.nexusMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {buckets.shinjuku.length > 0 && (
        <instancedMesh ref={shinjukuRef} args={[undefined, undefined, buckets.shinjuku.length]} material={mats.shinjukuMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {buckets.foundry.length > 0 && (
        <instancedMesh ref={foundryRef} args={[undefined, undefined, buckets.foundry.length]} material={mats.foundryMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {buckets.coast.length > 0 && (
        <instancedMesh ref={coastRef} args={[undefined, undefined, buckets.coast.length]} material={mats.coastMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {buckets.spires.length > 0 && (
        <instancedMesh ref={spireRef} args={[undefined, undefined, buckets.spires.length]} material={mats.spireMat}>
          <cylinderGeometry args={[0.18, 0.9, 1, 6]} />
        </instancedMesh>
      )}
      {buckets.signs.length > 0 && (
        <instancedMesh ref={signRef} args={[undefined, undefined, buckets.signs.length]} material={mats.signMat}>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
      {buckets.silos.length > 0 && (
        <instancedMesh ref={siloRef} args={[undefined, undefined, buckets.silos.length]} material={mats.siloMat}>
          <cylinderGeometry args={[1, 1, 1, 12]} />
        </instancedMesh>
      )}

      {/* Elevated Sky-Bridges with Grounded Steel Support Pylons */}
      {layout.bridges.map((br) => (
        <group key={br.id} position={[br.x, 0, br.z]} rotation={[0, br.yaw, 0]}>
          <mesh position={[0, br.y, 0]} material={mats.bridgeMat}>
            <boxGeometry args={[br.w, 2.2, br.len]} />
          </mesh>
          <mesh position={[br.w * 0.5, br.y, 0]} material={mats.spireMat}>
            <boxGeometry args={[0.35, 0.65, br.len]} />
          </mesh>
          <mesh position={[-br.w * 0.5, br.y, 0]} material={mats.spireMat}>
            <boxGeometry args={[0.35, 0.65, br.len]} />
          </mesh>
          {/* Grounded structural pylons at both ends */}
          <mesh position={[0, br.y * 0.5, br.len * 0.44]} material={mats.podiumMat}>
            <boxGeometry args={[br.w * 0.85, br.y, 3.6]} />
          </mesh>
          <mesh position={[0, br.y * 0.5, -br.len * 0.44]} material={mats.podiumMat}>
            <boxGeometry args={[br.w * 0.85, br.y, 3.6]} />
          </mesh>
          <mesh position={[br.w * 0.44, br.y * 0.5, br.len * 0.44]} material={mats.spireMat}>
            <boxGeometry args={[0.28, br.y, 0.35]} />
          </mesh>
          <mesh position={[br.w * 0.44, br.y * 0.5, -br.len * 0.44]} material={mats.spireMat}>
            <boxGeometry args={[0.28, br.y, 0.35]} />
          </mesh>
        </group>
      ))}

      {/* Solid Grounded Wedge Stunt Jump Ramps */}
      {layout.ramps.map((r, i) => {
        const slopeAngle = Math.atan2(r.height, r.len);
        return (
          <group key={r.id} position={[r.x, 0, r.z]} rotation={[0, r.yaw, 0]}>
            <mesh geometry={rampGeos[i]} material={mats.rampMat} receiveShadow />
            <mesh position={[r.w * 0.5 - 0.25, r.height * 0.5, 0]} rotation={[-slopeAngle, 0, 0]} material={mats.siloMat}>
              <boxGeometry args={[0.32, 0.28, Math.hypot(r.len, r.height)]} />
            </mesh>
            <mesh position={[-r.w * 0.5 + 0.25, r.height * 0.5, 0]} rotation={[-slopeAngle, 0, 0]} material={mats.siloMat}>
              <boxGeometry args={[0.32, 0.28, Math.hypot(r.len, r.height)]} />
            </mesh>
          </group>
        );
      })}

      {/* District 4 — Biomechanical Coastline Seawall & Animated TSL Rolling-Wave Ocean */}
      <group>
        <mesh position={[COAST_WATERLINE_X + 200, -0.55, COAST_WATERLINE_Z + 200]} rotation={[-Math.PI / 2, 0, 0]} material={mats.oceanMat}>
          <planeGeometry args={[520, 520, 28, 28]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X, 1.4, COAST_WATERLINE_Z + 120]} material={mats.seawallMat}>
          <boxGeometry args={[4.5, 3.2, 240]} />
        </mesh>
        <mesh position={[COAST_WATERLINE_X + 120, 1.4, COAST_WATERLINE_Z]} material={mats.seawallMat}>
          <boxGeometry args={[240, 3.2, 4.5]} />
        </mesh>
      </group>

      {/* 5 Glowing Nanite Repair Pads across Nexus Core & all 4 districts */}
      {layout.repairPads.map((pad, i) => (
        <group key={pad.id} position={[pad.x, 0.08, pad.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.padGlowMat}>
            <circleGeometry args={[pad.radius * 0.85, 24]} />
          </mesh>
          <mesh
            ref={(el) => { padRingRefs.current[i] = el; }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.06, 0]}
          >
            <ringGeometry args={[pad.radius * 0.72, pad.radius * 0.88, 6]} />
            <meshBasicNodeMaterial color="#34d399" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          {/* Floating beacon pillar */}
          <mesh position={[0, 7, 0]}>
            <cylinderGeometry args={[0.18, 0.65, 14, 6, 1, true]} />
            <meshBasicNodeMaterial color="#10b981" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
