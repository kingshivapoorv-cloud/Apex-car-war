import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { getCinematicTextures } from './CinematicTextures';

// Zero-allocation cinema-grade soft billboard sprite VFX pool (ZERO flat low-poly octagon shapes!)
// Every explosion spawns: 90ms white-hot flash + dynamic PointLight + 7 fireballTex billows
// + 8 rising dark smokeTex plumes + 26 elongated sparkTex streaks + 8 tumbling angular shards.

const FIRE_POOL = 56;
const SMOKE_POOL = 72;
const SPARK_POOL = 140;
const SHARD_POOL = 48;

interface SpriteParticle {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sizeStart: number;
  sizeEnd: number;
  rot: number;
  rotVel: number;
}

interface ShardParticle {
  active: boolean;
  age: number;
  maxAge: number;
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
  vrz: number;
  scale: number;
}

export interface CinematicVfxApi {
  spawnExplosion: (x: number, y: number, z: number, intensity?: number) => void;
  spawnSparks: (x: number, y: number, z: number, count?: number, spread?: number) => void;
  spawnWeldingSparks: (x: number, y: number, z: number, count?: number) => void;
  spawnSmokePuff: (x: number, y: number, z: number, size?: number) => void;
  spawnMuzzleBurst: (x: number, y: number, z: number) => void;
  spawnShieldBreak: (x: number, y: number, z: number) => void;
  clear: () => void;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();

export const CinematicVfxPool = forwardRef<CinematicVfxApi>((_, ref) => {
  const texPack = useMemo(() => getCinematicTextures(), []);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const flashTimerRef = useRef(0);
  const flashMaxRef = useRef(90);

  const fireSpritesRef = useRef<Array<THREE.Sprite | null>>([]);
  const smokeSpritesRef = useRef<Array<THREE.Sprite | null>>([]);
  const sparkSpritesRef = useRef<Array<THREE.Sprite | null>>([]);
  const shardMeshRef = useRef<THREE.InstancedMesh>(null);

  const firePool = useRef<SpriteParticle[]>(
    Array.from({ length: FIRE_POOL }, () => ({
      active: false, age: 0, maxAge: 1, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0,
      sizeStart: 1, sizeEnd: 3, rot: 0, rotVel: 0,
    }))
  );
  const smokePool = useRef<SpriteParticle[]>(
    Array.from({ length: SMOKE_POOL }, () => ({
      active: false, age: 0, maxAge: 2, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0,
      sizeStart: 1, sizeEnd: 4, rot: 0, rotVel: 0,
    }))
  );
  const sparkPool = useRef<SpriteParticle[]>(
    Array.from({ length: SPARK_POOL }, () => ({
      active: false, age: 0, maxAge: 0.6, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0,
      sizeStart: 1, sizeEnd: 0.2, rot: 0, rotVel: 0,
    }))
  );
  const shardPool = useRef<ShardParticle[]>(
    Array.from({ length: SHARD_POOL }, () => ({
      active: false, age: 0, maxAge: 2.2, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 0.5,
    }))
  );

  const fireCur = useRef(0);
  const smokeCur = useRef(0);
  const sparkCur = useRef(0);
  const shardCur = useRef(0);

  const shardGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.35, -0.2);
    s.lineTo(0.28, -0.32);
    s.lineTo(0.42, 0.14);
    s.lineTo(-0.18, 0.34);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false });
  }, []);

  useEffect(() => {
    return () => {
      shardGeo.dispose();
    };
  }, [shardGeo]);

  useImperativeHandle(ref, () => ({
    spawnExplosion(x, y, z, intensity = 1.0) {
      // 90ms white-hot flash + dynamic PointLight
      if (flashLightRef.current) {
        flashLightRef.current.position.set(x, y + 1.2, z);
        flashLightRef.current.color.set('#fff3d1');
        flashMaxRef.current = 110 * intensity;
        flashLightRef.current.intensity = flashMaxRef.current;
      }
      flashTimerRef.current = 0.11;

      // 7 overlapping expanding fireballTex billows
      for (let i = 0; i < 7; i++) {
        const p = firePool.current[fireCur.current];
        fireCur.current = (fireCur.current + 1) % FIRE_POOL;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.42 + Math.random() * 0.38;
        p.x = x + (Math.random() - 0.5) * 1.8 * intensity;
        p.y = y + (Math.random() - 0.5) * 1.2 * intensity;
        p.z = z + (Math.random() - 0.5) * 1.8 * intensity;
        p.vx = (Math.random() - 0.5) * 4.5 * intensity;
        p.vy = (1.5 + Math.random() * 4.5) * intensity;
        p.vz = (Math.random() - 0.5) * 4.5 * intensity;
        p.sizeStart = 1.6 * intensity;
        p.sizeEnd = (5.2 + Math.random() * 3.8) * intensity;
        p.rot = Math.random() * Math.PI * 2;
        p.rotVel = (Math.random() - 0.5) * 2.5;
      }

      // 8 rising dark smokeTex plumes
      for (let i = 0; i < 8; i++) {
        const p = smokePool.current[smokeCur.current];
        smokeCur.current = (smokeCur.current + 1) % SMOKE_POOL;
        p.active = true;
        p.age = 0;
        p.maxAge = 1.6 + Math.random() * 1.1;
        p.x = x + (Math.random() - 0.5) * 2.6 * intensity;
        p.y = y + 0.4 + Math.random() * 1.4;
        p.z = z + (Math.random() - 0.5) * 2.6 * intensity;
        p.vx = (Math.random() - 0.5) * 2.4;
        p.vy = 2.6 + Math.random() * 3.2;
        p.vz = (Math.random() - 0.5) * 2.4;
        p.sizeStart = 1.8 * intensity;
        p.sizeEnd = (6.8 + Math.random() * 3.8) * intensity;
        p.rot = Math.random() * Math.PI * 2;
        p.rotVel = (Math.random() - 0.5) * 0.8;
      }

      // 26 fast sparkTex streaks
      for (let i = 0; i < 26; i++) {
        const p = sparkPool.current[sparkCur.current];
        sparkCur.current = (sparkCur.current + 1) % SPARK_POOL;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.28 + Math.random() * 0.42;
        p.x = x;
        p.y = y;
        p.z = z;
        const speed = (10 + Math.random() * 18) * intensity;
        const theta = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.2) * 1.3;
        p.vx = Math.cos(theta) * speed;
        p.vy = Math.abs(Math.sin(elev) * speed) + 3;
        p.vz = Math.sin(theta) * speed;
        p.sizeStart = 1.6 + Math.random() * 1.5;
        p.sizeEnd = 0.35;
        p.rot = Math.atan2(p.vy, p.vx);
        p.rotVel = 0;
      }

      // 8 tumbling angular metal/concrete shards
      for (let i = 0; i < 8; i++) {
        const s = shardPool.current[shardCur.current];
        shardCur.current = (shardCur.current + 1) % SHARD_POOL;
        s.active = true;
        s.age = 0;
        s.maxAge = 1.6 + Math.random() * 0.9;
        s.x = x;
        s.y = y + 0.3;
        s.z = z;
        s.vx = (Math.random() - 0.5) * 14 * intensity;
        s.vy = (5 + Math.random() * 10) * intensity;
        s.vz = (Math.random() - 0.5) * 14 * intensity;
        s.rx = Math.random() * Math.PI;
        s.ry = Math.random() * Math.PI;
        s.rz = Math.random() * Math.PI;
        s.vrx = (Math.random() - 0.5) * 16;
        s.vry = (Math.random() - 0.5) * 16;
        s.vrz = (Math.random() - 0.5) * 14;
        s.scale = (0.65 + Math.random() * 0.9) * intensity;
      }
    },

    spawnSparks(x, y, z, count = 12, spread = 12) {
      for (let i = 0; i < count; i++) {
        const p = sparkPool.current[sparkCur.current];
        sparkCur.current = (sparkCur.current + 1) % SPARK_POOL;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.22 + Math.random() * 0.3;
        p.x = x + (Math.random() - 0.5) * 0.6;
        p.y = y + (Math.random() - 0.5) * 0.4;
        p.z = z + (Math.random() - 0.5) * 0.6;
        p.vx = (Math.random() - 0.5) * spread;
        p.vy = 2 + Math.random() * (spread * 0.65);
        p.vz = (Math.random() - 0.5) * spread + 4;
        p.sizeStart = 1.45;
        p.sizeEnd = 0.25;
        p.rot = Math.atan2(p.vy, p.vx);
        p.rotVel = 0;
        const sp = sparkSpritesRef.current[(sparkCur.current - 1 + SPARK_POOL) % SPARK_POOL];
        if (sp) sp.material.color.set('#ffffff');
      }
    },

    spawnWeldingSparks(x, y, z, count = 14) {
      for (let i = 0; i < count; i++) {
        const p = sparkPool.current[sparkCur.current];
        sparkCur.current = (sparkCur.current + 1) % SPARK_POOL;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.14 + Math.random() * 0.18;
        p.x = x + (Math.random() - 0.5) * 0.14;
        p.y = y + (Math.random() - 0.5) * 0.08;
        p.z = z + (Math.random() - 0.5) * 0.14;
        p.vx = (Math.random() - 0.5) * 5.2;
        p.vy = 1.4 + Math.random() * 3.4;
        p.vz = (Math.random() - 0.5) * 5.2;
        p.sizeStart = 0.34;
        p.sizeEnd = 0.07;
        p.rot = Math.atan2(p.vy, p.vx);
        p.rotVel = 0;
        const sp = sparkSpritesRef.current[(sparkCur.current - 1 + SPARK_POOL) % SPARK_POOL];
        if (sp) sp.material.color.set('#b8f4ff');
      }
    },

    spawnSmokePuff(x, y, z, size = 1.6) {
      const p = smokePool.current[smokeCur.current];
      smokeCur.current = (smokeCur.current + 1) % SMOKE_POOL;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.95 + Math.random() * 0.55;
      p.x = x + (Math.random() - 0.5) * 0.55;
      p.y = y;
      p.z = z + (Math.random() - 0.5) * 0.55;
      p.vx = (Math.random() - 0.5) * 1.1;
      p.vy = 1.3 + Math.random() * 1.5;
      p.vz = (Math.random() - 0.5) * 1.1;
      p.sizeStart = size;
      p.sizeEnd = size * 2.85;
      p.rot = Math.random() * Math.PI * 2;
      p.rotVel = (Math.random() - 0.5) * 0.6;
    },

    spawnMuzzleBurst(x, y, z) {
      const p = firePool.current[fireCur.current];
      fireCur.current = (fireCur.current + 1) % FIRE_POOL;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.16;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = 0;
      p.vy = 0.4;
      p.vz = 5.5;
      p.sizeStart = 1.4;
      p.sizeEnd = 3.2;
      p.rot = Math.random() * Math.PI * 2;
      p.rotVel = 2;
      this.spawnSparks(x, y, z, 10, 14);
    },

    spawnShieldBreak(x, y, z) {
      if (flashLightRef.current) {
        flashLightRef.current.position.set(x, y + 0.8, z);
        flashLightRef.current.color.set('#38bdf8');
        flashMaxRef.current = 85;
        flashLightRef.current.intensity = 85;
      }
      flashTimerRef.current = 0.14;
      this.spawnSparks(x, y, z, 28, 18);
    },

    clear() {
      for (let i = 0; i < FIRE_POOL; i++) {
        firePool.current[i].active = false;
        const sp = fireSpritesRef.current[i];
        if (sp) sp.visible = false;
      }
      for (let i = 0; i < SMOKE_POOL; i++) {
        smokePool.current[i].active = false;
        const sp = smokeSpritesRef.current[i];
        if (sp) sp.visible = false;
      }
      for (let i = 0; i < SPARK_POOL; i++) {
        sparkPool.current[i].active = false;
        const sp = sparkSpritesRef.current[i];
        if (sp) sp.visible = false;
      }
      const sm = shardMeshRef.current;
      _pos.set(0, -100, 0);
      _scale.setScalar(0.001);
      _quat.identity();
      _mat4.compose(_pos, _quat, _scale);
      for (let i = 0; i < SHARD_POOL; i++) {
        shardPool.current[i].active = false;
        if (sm) sm.setMatrixAt(i, _mat4);
      }
      if (sm) sm.instanceMatrix.needsUpdate = true;
      flashTimerRef.current = 0;
      if (flashLightRef.current) flashLightRef.current.intensity = 0;
    },
  }));

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);

    if (flashTimerRef.current > 0) {
      flashTimerRef.current = Math.max(0, flashTimerRef.current - dt);
      if (flashLightRef.current) {
        flashLightRef.current.intensity = (flashTimerRef.current / 0.14) * flashMaxRef.current;
      }
    }

    // Update Fireball billboard sprites
    for (let i = 0; i < FIRE_POOL; i++) {
      const p = firePool.current[i];
      const sp = fireSpritesRef.current[i];
      if (!sp) continue;
      if (!p.active) {
        sp.visible = false;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        sp.visible = false;
        continue;
      }
      const u = p.age / p.maxAge;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.rotVel * dt;
      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(u, 0.65);
      sp.visible = true;
      sp.position.set(p.x, p.y, p.z);
      sp.scale.set(sz, sz, 1);
      sp.material.rotation = p.rot;
      sp.material.opacity = (1 - u) * (1 - u);
    }

    // Update Smoke billboard sprites
    for (let i = 0; i < SMOKE_POOL; i++) {
      const p = smokePool.current[i];
      const sp = smokeSpritesRef.current[i];
      if (!sp) continue;
      if (!p.active) {
        sp.visible = false;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        sp.visible = false;
        continue;
      }
      const u = p.age / p.maxAge;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.rotVel * dt;
      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * u;
      sp.visible = true;
      sp.position.set(p.x, p.y, p.z);
      sp.scale.set(sz, sz, 1);
      sp.material.rotation = p.rot;
      sp.material.opacity = Math.sin(u * Math.PI) * 0.68;
    }

    // Update Spark streak billboard sprites
    for (let i = 0; i < SPARK_POOL; i++) {
      const p = sparkPool.current[i];
      const sp = sparkSpritesRef.current[i];
      if (!sp) continue;
      if (!p.active) {
        sp.visible = false;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        sp.visible = false;
        continue;
      }
      const u = p.age / p.maxAge;
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * u;
      sp.visible = true;
      sp.position.set(p.x, p.y, p.z);
      sp.scale.set(sz * 1.4, sz * 0.38, 1);
      sp.material.rotation = p.rot;
      sp.material.opacity = 1 - u;
    }

    // Update Tumbling Angular Shards InstancedMesh
    const sm = shardMeshRef.current;
    if (sm) {
      let any = false;
      for (let i = 0; i < SHARD_POOL; i++) {
        const s = shardPool.current[i];
        if (!s.active) {
          _pos.set(0, -100, 0);
          _scale.setScalar(0.001);
          _quat.identity();
        } else {
          s.age += dt;
          if (s.age >= s.maxAge) {
            s.active = false;
            _pos.set(0, -100, 0);
            _scale.setScalar(0.001);
            _quat.identity();
          } else {
            any = true;
            s.vy -= 22 * dt;
            s.x += s.vx * dt;
            s.y = Math.max(0.1, s.y + s.vy * dt);
            if (s.y <= 0.12 && s.vy < 0) s.vy = -s.vy * 0.35;
            s.z += s.vz * dt;
            s.rx += s.vrx * dt;
            s.ry += s.vry * dt;
            s.rz += s.vrz * dt;
            _pos.set(s.x, s.y, s.z);
            _euler.set(s.rx, s.ry, s.rz);
            _quat.setFromEuler(_euler);
            _scale.setScalar(s.scale * (1 - (s.age / s.maxAge) * 0.35));
          }
        }
        _mat4.compose(_pos, _quat, _scale);
        sm.setMatrixAt(i, _mat4);
      }
      if (any) sm.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <pointLight ref={flashLightRef} color="#fff3d1" distance={45} decay={2} intensity={0} />

      {Array.from({ length: FIRE_POOL }).map((_, i) => (
        <sprite
          key={`fire-${i}`}
          ref={(el) => {
            fireSpritesRef.current[i] = el;
          }}
          visible={false}
        >
          <spriteMaterial
            map={texPack.fireballTex}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      ))}

      {Array.from({ length: SMOKE_POOL }).map((_, i) => (
        <sprite
          key={`smoke-${i}`}
          ref={(el) => {
            smokeSpritesRef.current[i] = el;
          }}
          visible={false}
        >
          <spriteMaterial
            map={texPack.smokeTex}
            transparent
            depthWrite={false}
          />
        </sprite>
      ))}

      {Array.from({ length: SPARK_POOL }).map((_, i) => (
        <sprite
          key={`spark-${i}`}
          ref={(el) => {
            sparkSpritesRef.current[i] = el;
          }}
          visible={false}
        >
          <spriteMaterial
            map={texPack.sparkTex}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      ))}

      <instancedMesh
        ref={shardMeshRef}
        args={[shardGeo, undefined, SHARD_POOL]}
        frustumCulled={false}
      >
        <meshStandardNodeMaterial color="#4b5563" roughness={0.78} metalness={0.45} />
      </instancedMesh>
    </group>
  );
});
CinematicVfxPool.displayName = 'CinematicVfxPool';
