import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { getCinematicTextures } from './CinematicTextures';

export interface HelicopterPoseRef {
  current: {
    visible: boolean;
    x: number;
    y: number;
    z: number;
    yaw: number;
    roll: number;
    rotorAngle: number;
  };
}

export interface HighwayMonumentStageProps {
  visible: boolean;
  roadColorMap: THREE.Texture;
  roadNormalMap: THREE.Texture;
  helicopterRef: HelicopterPoseRef;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Matching AAA Cover-Shot Stage for Shot 1 (00:00 - 00:11.5):
// Wet reflective foreground asphalt, 18 low angular rubble chunks, yellow-black jersey barriers,
// left concrete highway overpass, right green ↑ ↑ gantry sign, golden storm-break sky dome,
// distant spire skyline, smoke column, and banking helicopter silhouette!
export function HighwayMonumentStage({
  visible,
  roadColorMap,
  roadNormalMap,
  helicopterRef,
}: HighwayMonumentStageProps) {
  const heliGroupRef = useRef<THREE.Group>(null);
  const mainRotorRef = useRef<THREE.Mesh>(null);
  const tailRotorRef = useRef<THREE.Mesh>(null);
  const smokeRefs = useRef<Array<THREE.Sprite | null>>([]);
  const texPack = useMemo(() => getCinematicTextures(), []);

  // 18 jagged angular low-profile foreground concrete rubble chunks (z = 5..14)
  const rubbleData = useMemo(() => {
    const rng = makeRng(3030);
    return Array.from({ length: 18 }, (_, i) => ({
      x: (i / 17 - 0.5) * 18.5 + (rng() - 0.5) * 1.4,
      z: 5.0 + rng() * 9.0,
      sx: 0.28 + rng() * 0.65,
      sy: 0.08 + rng() * 0.16,
      sz: 0.24 + rng() * 0.55,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.18,
    }));
  }, []);

  // Angular concrete slab geometry (flat jagged rock, NEVER sphere/cube)
  const rubbleGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, -0.35);
    shape.lineTo(0.35, -0.45);
    shape.lineTo(0.6, 0.1);
    shape.lineTo(0.1, 0.45);
    shape.lineTo(-0.45, 0.28);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.75, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  // Far neo-futuristic spire skyline silhouettes (z = -120)
  const spires = useMemo(() => {
    const rng = makeRng(4040);
    return Array.from({ length: 24 }, (_, i) => {
      const rightCluster = i >= 10;
      const x = rightCluster ? 4 + (i - 10) * 6.5 + (rng() - 0.5) * 3 : -62 + i * 6.2;
      const h = rightCluster ? 34 + rng() * 58 : 16 + rng() * 28;
      return {
        x,
        w: 4.5 + rng() * 4.5,
        d: 4.5 + rng() * 4.5,
        h,
        z: -112 - rng() * 26,
        hasSpire: rng() > 0.45,
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      rubbleGeo.dispose();
    };
  }, [rubbleGeo]);

  useFrame(({ clock }) => {
    if (!visible) return;
    const h = helicopterRef.current;
    if (heliGroupRef.current) {
      heliGroupRef.current.visible = h.visible;
      if (h.visible) {
        heliGroupRef.current.position.set(h.x, h.y, h.z);
        heliGroupRef.current.rotation.set(0, h.yaw, h.roll);
      }
    }
    if (mainRotorRef.current) mainRotorRef.current.rotation.y = h.rotorAngle;
    if (tailRotorRef.current) tailRotorRef.current.rotation.x = h.rotorAngle * 1.8;

    // Gentle rising dark smoke column behind monument right side
    const now = clock.getElapsedTime();
    for (let i = 0; i < smokeRefs.current.length; i++) {
      const sp = smokeRefs.current[i];
      if (!sp) continue;
      const cycle = ((now * 0.22 + i * 0.165) % 1);
      sp.position.set(15.5 + Math.sin(now * 0.6 + i) * 1.2 + cycle * 3.8, 1.5 + cycle * 19, -28);
      const sc = 4.2 + cycle * 8.5;
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = (1 - cycle) * 0.46;
    }
  });

  if (!visible) return null;

  return (
    <group>
      {/* Dramatic Backlit Storm-Break Sky Dome (slate-gray clouds parting for warm golden sun break!) */}
      <mesh position={[0, 12, -92]}>
        <planeGeometry args={[280, 120]} />
        <meshBasicNodeMaterial map={texPack.stormSkyColor} fog={false} />
      </mesh>
      <mesh position={[0, 2, 0]} scale={[-1, 1, 1]}>
        <sphereGeometry args={[220, 24, 16]} />
        <meshBasicNodeMaterial color="#212936" fog={false} />
      </mesh>

      {/* Golden Sun Break Rim Light casting dazzling specular gold reflections down wet asphalt & steel bevels */}
      <directionalLight
        position={[-25, 28, -35]}
        color="#ffd28a"
        intensity={4.2}
      />
      {/* Crisp Cool Front Fill Light keeping silver brushed faces razor readable */}
      <directionalLight
        position={[14, 10, 28]}
        color="#c6d9f2"
        intensity={2.1}
      />
      <hemisphereLight args={['#7c8fa6', '#332920', 0.85]} />

      {/* Cracked Wet Reflective Foreground Asphalt Highway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -10]}>
        <planeGeometry args={[120, 180]} />
        <meshStandardNodeMaterial
          color="#383e48"
          map={roadColorMap}
          normalMap={roadNormalMap}
          roughness={0.62}
          metalness={0.28}
        />
      </mesh>

      {/* Specular Wet Puddle Reflection Strip right in front of the monument */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.4, 0.015, 7.8]}>
        <planeGeometry args={[12.5, 16]} />
        <meshStandardNodeMaterial
          color="#1e242c"
          roughness={0.14}
          metalness={0.72}
          transparent
          opacity={0.78}
        />
      </mesh>

      {/* Faded White Diagonal Lane Stripe on right foreground */}
      <mesh rotation={[-Math.PI / 2, 0, -0.28]} position={[6.2, 0.022, 10.2]}>
        <planeGeometry args={[0.38, 13]} />
        <meshBasicNodeMaterial color="#cbd5e1" transparent opacity={0.58} />
      </mesh>

      {/* 18 Jagged Low-Profile Foreground Concrete Rubble Chunks */}
      {rubbleData.map((r, idx) => (
        <mesh
          key={`fg-rubble-${idx}`}
          geometry={rubbleGeo}
          position={[r.x, 0.01, r.z]}
          rotation={[0, r.ry, r.rz]}
          scale={[r.sx, r.sy, r.sz]}
        >
          <meshStandardNodeMaterial color={idx % 2 === 0 ? '#4f5560' : '#3a3f48'} roughness={0.92} metalness={0.08} />
        </mesh>
      ))}

      {/* Flanking Weathered Yellow-and-Black Hazard Chevron Jersey Barriers */}
      <group>
        {[-1, 1].map((side) => (
          <group key={`barrier-${side}`}>
            <mesh position={[side * 16.5, 0.72, -0.4]} rotation={[0, side * -0.14, 0]}>
              <boxGeometry args={[13.5, 1.44, 0.95]} />
              <meshStandardNodeMaterial map={texPack.hazardBarrierColor} roughness={0.86} metalness={0.12} />
            </mesh>
            <mesh position={[side * 16.5, 0.22, 0.2]} rotation={[0, side * -0.14, 0]}>
              <boxGeometry args={[13.5, 0.44, 1.35]} />
              <meshStandardNodeMaterial color="#4b5058" roughness={0.92} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Left Mid-Ground Elevated Concrete Highway Overpass Bridge on Heavy Piers */}
      <group position={[-24, 0, -14]} rotation={[0, 0.34, 0]}>
        <mesh position={[0, 8.2, 0]}>
          <boxGeometry args={[36, 1.85, 8.5]} />
          <meshStandardNodeMaterial color="#4a505a" roughness={0.88} metalness={0.1} />
        </mesh>
        <mesh position={[0, 9.35, 4.05]}>
          <boxGeometry args={[36, 0.72, 0.45]} />
          <meshStandardNodeMaterial color="#626973" roughness={0.9} />
        </mesh>
        {[-11, 0, 11].map((px) => (
          <mesh key={`pier-${px}`} position={[px, 4.1, 0]}>
            <boxGeometry args={[2.1, 8.2, 2.2]} />
            <meshStandardNodeMaterial color="#3c424b" roughness={0.94} />
          </mesh>
        ))}
      </group>

      {/* Right Mid-Ground Distressed Steel Highway Sign Gantry with Green ↑ ↑ Directional Sign */}
      <group position={[15.5, 0, -9]} rotation={[0, -0.12, 0]}>
        <mesh position={[4.8, 5.2, 0]}>
          <boxGeometry args={[0.52, 10.4, 0.52]} />
          <meshStandardNodeMaterial color="#232830" roughness={0.55} metalness={0.78} />
        </mesh>
        <mesh position={[0.2, 9.2, 0]}>
          <boxGeometry args={[10.5, 0.42, 0.42]} />
          <meshStandardNodeMaterial color="#262b33" roughness={0.55} metalness={0.78} />
        </mesh>
        <mesh position={[-1.4, 8.15, 0.32]}>
          <boxGeometry args={[6.4, 3.05, 0.22]} />
          <meshStandardNodeMaterial map={texPack.highwaySignColor} roughness={0.52} metalness={0.28} />
        </mesh>
      </group>

      {/* Distant Neo-Futuristic Spire Skyline Silhouettes */}
      {spires.map((sp, i) => (
        <group key={`spire-${i}`} position={[sp.x, 0, sp.z]}>
          <mesh position={[0, sp.h * 0.5, 0]}>
            <boxGeometry args={[sp.w, sp.h, sp.d]} />
            <meshStandardNodeMaterial color="#181f2b" roughness={0.65} metalness={0.45} />
          </mesh>
          {sp.hasSpire && (
            <mesh position={[0, sp.h + 5.5, 0]}>
              <cylinderGeometry args={[0.12, 0.42, 11, 6]} />
              <meshBasicNodeMaterial color="#131822" />
            </mesh>
          )}
        </group>
      ))}

      {/* Subtle distant smoke plume (soft low opacity, no harsh oval rings) */}
      {[0, 1, 2].map((i) => (
        <sprite
          key={`stage-smoke-${i}`}
          ref={(el) => {
            smokeRefs.current[i] = el;
          }}
          position={[18, 5 + i * 3.0, -34]}
        >
          <spriteMaterial
            map={texPack.smokeTex}
            transparent
            opacity={0.14}
            depthWrite={false}
          />
        </sprite>
      ))}

      {/* Sleek Dark Military/News Helicopter Silhouette Banking Through the Golden Cloud Break */}
      <group ref={heliGroupRef} position={[-14, 12.8, -36]}>
        <mesh>
          <boxGeometry args={[1.35, 0.92, 3.4]} />
          <meshBasicNodeMaterial color="#0d1218" />
        </mesh>
        <mesh position={[0, 0.16, -2.85]}>
          <boxGeometry args={[0.38, 0.42, 3.1]} />
          <meshBasicNodeMaterial color="#0d1218" />
        </mesh>
        <mesh position={[0, 0.52, -4.3]}>
          <boxGeometry args={[0.28, 0.95, 0.55]} />
          <meshBasicNodeMaterial color="#0d1218" />
        </mesh>
        <mesh ref={mainRotorRef} position={[0, 0.62, 0]}>
          <boxGeometry args={[6.4, 0.06, 0.24]} />
          <meshBasicNodeMaterial color="#151c24" />
        </mesh>
        <mesh ref={tailRotorRef} position={[0.22, 0.72, -4.35]}>
          <boxGeometry args={[0.05, 1.35, 0.16]} />
          <meshBasicNodeMaterial color="#151c24" />
        </mesh>
      </group>
    </group>
  );
}
