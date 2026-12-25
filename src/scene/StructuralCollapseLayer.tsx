import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import {
  DEBRIS_PER_COLLAPSE_MAX,
  DEBRIS_PER_COLLAPSE_MIN,
  MAX_COLLAPSE_DEBRIS_POOL,
  applyStructuralDamage,
  createBuildingStructuralState,
  stepBuildingStructuralState,
  type BuildingStructuralState,
  type StructuralWeaponKind,
} from '../engine/structuralDestruction';
import { getSharedCityLayout, type CityBlock } from '../engine/cityLayout';
import { getOfficeTowerPBR } from '../engine/cityTextures';
import { audioEngine } from '../engine/audioEngine';
import { useGameStore } from '../store/gameStore';
import {
  FLOOR_GRID_X,
  FLOOR_GRID_Y,
  FLOOR_GRID_Z,
  SHARED_VOXEL_BUDGET,
  UnifiedDestructionEngine,
  type QuadrantKey,
} from '../physics/UnifiedDestructionEngine';
import { DebrisDamageSystem } from '../physics/DebrisDamageSystem';

export const unifiedDestructionEngine = new UnifiedDestructionEngine();
export const debrisDamageSystem = new DebrisDamageSystem();

const _voxDummy = new THREE.Object3D();
const _voxColorMasonry = new THREE.Color('#64748b');
const _voxColorSteel = new THREE.Color('#cbd5e1');
const QUAD_KEYS: readonly QuadrantKey[] = ['NE', 'NW', 'SE', 'SW'];

// Global zero-alloc structural destruction bridge shared by WorldScene, CityWorld & EntryCinematicDirector
export interface StructuralHitCallbackPayload {
  x: number;
  y: number;
  z: number;
  buildingId: string;
  stage: BuildingStructuralState['stage'];
  collapseKind: 'none' | 'topple' | 'pancake';
}

export interface StructuralCollapseApi {
  hitBuilding: (
    buildingId: string,
    hitX: number,
    hitY: number,
    hitZ: number,
    kind: StructuralWeaponKind,
    damage?: number
  ) => StructuralHitCallbackPayload | null;
  getState: (buildingId: string) => BuildingStructuralState | undefined;
  isCollapsed: (buildingId: string) => boolean;
  resetAll: () => void;
  spawnRubbleAt: (x: number, y: number, z: number, dirX: number, dirZ: number, count: number) => void;
}

export const structuralBridge: {
  states: Map<string, BuildingStructuralState>;
  collapsedIds: Set<string>;
  api: StructuralCollapseApi | null;
} = {
  states: new Map(),
  collapsedIds: new Set(),
  api: null,
};

interface DebrisBodyMeta {
  active: boolean;
  sx: number;
  sy: number;
  sz: number;
  age: number;
}

// Renders active Stage-1 / Stage-2 collapsing building superstructures (shaking, leaning 6-14°,
// accelerating into 85° directional topple or vertical pancake collapse!) + 80-body pooled
// interactive Rapier dynamic concrete debris slabs that cars can smash or ramp off!
export function StructuralCollapseLayer() {
  const layout = useMemo(() => getSharedCityLayout(), []);
  const blockMap = useMemo(() => {
    const m = new Map<string, CityBlock>();
    for (const b of layout.blocks) m.set(b.id, b);
    return m;
  }, [layout]);

  const debrisBodyRefs = useRef<Array<RapierRigidBody | null>>([]);
  const debrisMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const debrisCursorRef = useRef(0);
  const debrisMetaRef = useRef<DebrisBodyMeta[]>(
    Array.from({ length: MAX_COLLAPSE_DEBRIS_POOL }, () => ({
      active: false,
      sx: 2.2,
      sy: 0.9,
      sz: 2.6,
      age: 0,
    }))
  );

  // Up to 6 simultaneous active collapsing/tilted skyscraper proxy groups
  const ACTIVE_SLOTS = 6;
  const activeSlotIdsRef = useRef<Array<string | null>>(Array(ACTIVE_SLOTS).fill(null));
  const activePivotRefs = useRef<Array<THREE.Group | null>>([]);
  const activeUpperBodyRefs = useRef<Array<RapierRigidBody | null>>([]);
  const activeQuadBodyRefs = useRef<Array<RapierRigidBody | null>>([]);
  const voxelInstancedRef = useRef<THREE.InstancedMesh>(null);
  const voxelDirtyRef = useRef(true);
  const activeBodyRefs = useRef<Array<THREE.Mesh | null>>([]);
  const activeCoreRefs = useRef<Array<THREE.Mesh | null>>([]);

  const mats = useMemo(() => {
    const towerPBR = getOfficeTowerPBR();
    const shell = new THREE.MeshStandardMaterial();
    shell.color.set('#2b3648');
    shell.roughness = 0.72;
    shell.metalness = 0.35;
    const glass = new THREE.MeshStandardMaterial();
    glass.color.set('#c4d4e6');
    glass.map = towerPBR.map;
    glass.roughnessMap = towerPBR.roughnessMap;
    glass.emissiveMap = towerPBR.emissiveMap;
    glass.emissive.set('#ffd28a');
    glass.emissiveIntensity = 0.72;
    glass.roughness = 0.32;
    glass.metalness = 0.58;
    const concrete = new THREE.MeshStandardMaterial();
    concrete.color.set('#64748b');
    concrete.roughness = 0.88;
    concrete.metalness = 0.12;
    const rebar = new THREE.MeshStandardMaterial();
    rebar.color.set('#334155');
    rebar.metalness = 0.78;
    rebar.roughness = 0.42;
    return { shell, glass, concrete, rebar };
  }, []);

  useEffect(() => {
    // Initialize clean structural state map for every destructible building in the 2400x2400 city
    structuralBridge.states.clear();
    structuralBridge.collapsedIds.clear();
    unifiedDestructionEngine.buildings.clear();
    debrisDamageSystem.reset();
    for (const b of layout.blocks) {
      structuralBridge.states.set(
        b.id,
        createBuildingStructuralState(b.id, b.x, b.z, b.w, b.d, b.h, b.district === 'villas' ? 60 : 100)
      );
      unifiedDestructionEngine.registerBuilding({
        id: b.id,
        centerX: b.x,
        centerZ: b.z,
        width: b.w,
        depth: b.d,
        totalFloors: Math.max(2, Math.round(b.h / 4.2)),
        floorHeight: 4.2,
      });
    }

    const spawnRubbleAt = (x: number, y: number, z: number, dirX: number, dirZ: number, count: number) => {
      const clamped = Math.max(1, Math.min(24, count));
      for (let i = 0; i < clamped; i++) {
        const idx = debrisCursorRef.current;
        debrisCursorRef.current = (idx + 1) % MAX_COLLAPSE_DEBRIS_POOL;
        const body = debrisBodyRefs.current[idx];
        const mesh = debrisMeshRefs.current[idx];
        const meta = debrisMetaRef.current[idx];
        const sx = 1.4 + Math.random() * 2.2;
        const sy = 0.55 + Math.random() * 0.85;
        const sz = 1.6 + Math.random() * 2.0;
        meta.active = true;
        meta.sx = sx;
        meta.sy = sy;
        meta.sz = sz;
        meta.age = 0;
        if (mesh) {
          mesh.visible = true;
          mesh.scale.set(sx, sy, sz);
        }
        if (body) {
          const spread = (Math.random() - 0.5) * 28;
          const along = 6 + Math.random() * 24;
          const rx = x + dirX * along - dirZ * spread;
          const rz = z + dirZ * along + dirX * spread;
          const ry = Math.max(2.0, y + 3.0 + Math.random() * 14);
          body.setTranslation({ x: rx, y: ry, z: rz }, true);
          const vx = dirX * (4 + Math.random() * 8) + (Math.random() - 0.5) * 6;
          const vy = 2 + Math.random() * 5;
          const vz = dirZ * (4 + Math.random() * 8) + (Math.random() - 0.5) * 6;
          body.setLinvel({ x: vx, y: vy, z: vz }, true);
          body.setAngvel(
            {
              x: (Math.random() - 0.5) * 3.5,
              y: (Math.random() - 0.5) * 2.5,
              z: (Math.random() - 0.5) * 3.5,
            },
            true
          );
          debrisDamageSystem.spawn({
            kind: 'masonry',
            x: rx,
            y: ry,
            z: rz,
            vx,
            vy,
            vz,
            massKg: 420 + sx * sy * sz * 180,
            radius: Math.max(sx, sz) * 0.55,
            scaleX: sx,
            scaleY: sy,
            scaleZ: sz,
          });
        }
      }
    };

    const claimVisualSlot = (buildingId: string) => {
      const slots = activeSlotIdsRef.current;
      if (slots.includes(buildingId)) return;
      const free = slots.indexOf(null);
      if (free >= 0) {
        slots[free] = buildingId;
      } else {
        slots[0] = buildingId;
      }
    };

    structuralBridge.api = {
      hitBuilding(buildingId, hitX, hitY, hitZ, kind, damage) {
        const s = structuralBridge.states.get(buildingId);
        const b = blockMap.get(buildingId);
        if (!s || !b) return null;
        // Lazily pixelate hit floor (8x3x8 hollow perimeter + steel corner pillars + NE/NW/SE/SW quadrant colliders)
        unifiedDestructionEngine.damageBuildingAt(buildingId, hitX, hitY, hitZ, kind === 'blast' ? 7.5 : 4.2, damage ?? 95);
        voxelDirtyRef.current = true;
        claimVisualSlot(buildingId);
        const res = applyStructuralDamage(s, hitX, hitZ, kind, damage);
        const muted = useGameStore.getState().audioMuted;

        if (res.enteredTilt) {
          claimVisualSlot(buildingId);
          structuralBridge.collapsedIds.add(buildingId); // hide static rigid upright mesh & swap to tilted mesh!
          if (!muted) audioEngine.playBuildingGroan();
          spawnRubbleAt(b.x, 2, b.z, s.tiltDirX, s.tiltDirZ, 6);
        } else if (res.enteredCollapse) {
          claimVisualSlot(buildingId);
          structuralBridge.collapsedIds.add(buildingId);
          if (!muted) audioEngine.playBuildingCollapse();
          if (!s.debrisSpawned) {
            s.debrisSpawned = true;
            const cnt =
              DEBRIS_PER_COLLAPSE_MIN +
              Math.floor(Math.random() * (DEBRIS_PER_COLLAPSE_MAX - DEBRIS_PER_COLLAPSE_MIN + 1));
            spawnRubbleAt(b.x, 4, b.z, s.tiltDirX || 1, s.tiltDirZ, cnt);
          }
        }
        return {
          x: hitX,
          y: hitY,
          z: hitZ,
          buildingId,
          stage: s.stage,
          collapseKind: res.collapseKind,
        };
      },
      getState(buildingId) {
        return structuralBridge.states.get(buildingId);
      },
      isCollapsed(buildingId) {
        return structuralBridge.collapsedIds.has(buildingId);
      },
      resetAll() {
        structuralBridge.collapsedIds.clear();
        activeSlotIdsRef.current.fill(null);
        unifiedDestructionEngine.buildings.forEach((ub) => {
          ub.activeFloors.clear();
          ub.lowestIntactFloor = 0;
          ub.upperDropY = 0;
          ub.upperVelY = 0;
          ub.upperTiltX = 0;
          ub.upperTiltZ = 0;
          ub.collapsing = false;
          ub.collapsed = false;
        });
        debrisDamageSystem.reset();
        voxelDirtyRef.current = true;
        for (const b of layout.blocks) {
          structuralBridge.states.set(
            b.id,
            createBuildingStructuralState(b.id, b.x, b.z, b.w, b.d, b.h, b.district === 'villas' ? 60 : 100)
          );
        }
        for (let i = 0; i < MAX_COLLAPSE_DEBRIS_POOL; i++) {
          debrisMetaRef.current[i].active = false;
          const m = debrisMeshRefs.current[i];
          if (m) m.visible = false;
          const body = debrisBodyRefs.current[i];
          if (body) {
            body.setTranslation({ x: 0, y: -40 - i, z: 0 }, false);
            body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          }
        }
      },
      spawnRubbleAt,
    };

    return () => {
      structuralBridge.api = null;
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [layout, blockMap, mats]);

  const _axis = useMemo(() => new THREE.Vector3(), []);
  const _quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    unifiedDestructionEngine.step(dt);
    debrisDamageSystem.step(dt, 0);
    const slots = activeSlotIdsRef.current;

    for (let i = 0; i < ACTIVE_SLOTS; i++) {
      const id = slots[i];
      const piv = activePivotRefs.current[i];
      if (!id || !piv) {
        if (piv) piv.visible = false;
        continue;
      }
      const s = structuralBridge.states.get(id);
      const b = blockMap.get(id);
      if (!s || !b || s.stage === 'INTACT') {
        piv.visible = false;
        continue;
      }

      const step = stepBuildingStructuralState(s, dt);
      piv.visible = true;
      piv.position.set(b.x + step.shakeOffsetX, Math.max(-b.h + 2.2, -s.collapseDropY), b.z + step.shakeOffsetZ);

      // Rotate superstructure strictly toward the weak-side lean vector (tiltDirX, 0, tiltDirZ)
      const tiltAxisX = -s.tiltDirZ;
      const tiltAxisZ = s.tiltDirX;
      if (Math.hypot(tiltAxisX, tiltAxisZ) > 0.01 && s.currentTiltRad > 0.001) {
        _axis.set(tiltAxisX, 0, tiltAxisZ).normalize();
        _quat.setFromAxisAngle(_axis, s.currentTiltRad);
        piv.quaternion.copy(_quat);
      } else {
        piv.quaternion.identity();
      }

      const outer = activeBodyRefs.current[i];
      const core = activeCoreRefs.current[i];
      if (outer) {
        outer.scale.set(b.w, b.h, b.d);
        outer.position.set(0, b.h * 0.5, 0);
      }
      if (core) {
        core.scale.set(b.w * 0.78, b.h * 0.94, b.d * 0.78);
        core.position.set(0, b.h * 0.47, 0);
      }

      const upperBody = activeUpperBodyRefs.current[i];
      if (upperBody) {
        const cy = Math.max(-b.h + 2.2, -s.collapseDropY) + b.h * 0.5;
        upperBody.setNextKinematicTranslation({ x: b.x + step.shakeOffsetX, y: cy, z: b.z + step.shakeOffsetZ });
        upperBody.setNextKinematicRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      }

      // Sync 4 lightweight NE/NW/SE/SW sub-quadrant colliders for any lazily pixelated Floor 0
      const ub = unifiedDestructionEngine.buildings.get(id);
      const firstFloor = ub?.activeFloors.values().next().value;
      for (let qi = 0; qi < 4; qi++) {
        const qb = activeQuadBodyRefs.current[i * 4 + qi];
        if (!qb) continue;
        const qKey = QUAD_KEYS[qi];
        if (!ub || !firstFloor || !firstFloor.quadrantsActive[qKey]) {
          qb.setNextKinematicTranslation({ x: 0, y: -240 - i * 8 - qi, z: 0 });
        } else {
          const sx = qKey === 'NE' || qKey === 'SE' ? 1 : -1;
          const sz = qKey === 'NE' || qKey === 'NW' ? 1 : -1;
          qb.setNextKinematicTranslation({
            x: b.x + sx * b.w * 0.25,
            y: firstFloor.floorIndex * ub.floorHeight + ub.floorHeight * 0.5,
            z: b.z + sz * b.d * 0.25,
          });
        }
      }

      if (step.justFinishedCollapse && !s.crushChecked) {
        s.crushChecked = true;
        structuralBridge.api?.spawnRubbleAt(b.x, 2, b.z, s.tiltDirX || 1, s.tiltDirZ, 12);
      }
    }

    // Dirty-flag rebuild of the single shared 1,800-voxel InstancedMesh (zero per-frame rebuild when idle!)
    const vMesh = voxelInstancedRef.current;
    if (vMesh && voxelDirtyRef.current) {
      voxelDirtyRef.current = false;
      let cursor = 0;
      for (const ub of unifiedDestructionEngine.buildings.values()) {
        if (ub.activeFloors.size === 0) continue;
        const cellW = ub.width / FLOOR_GRID_X;
        const cellH = ub.floorHeight / FLOOR_GRID_Y;
        const cellD = ub.depth / FLOOR_GRID_Z;
        const halfW = ub.width * 0.5;
        const halfD = ub.depth * 0.5;
        for (const fl of ub.activeFloors.values()) {
          for (let vy = 0; vy < FLOOR_GRID_Y; vy++) {
            const cy = fl.floorIndex * ub.floorHeight + (vy + 0.5) * cellH;
            for (let vz = 0; vz < FLOOR_GRID_Z; vz++) {
              const cz = ub.centerZ - halfD + (vz + 0.5) * cellD;
              for (let vx = 0; vx < FLOOR_GRID_X; vx++) {
                const hp = fl.hpGrid[vx + FLOOR_GRID_X * (vz + FLOOR_GRID_Z * vy)];
                if (hp === 0 || cursor >= SHARED_VOXEL_BUDGET) continue;
                const cx = ub.centerX - halfW + (vx + 0.5) * cellW;
                _voxDummy.position.set(cx, cy, cz);
                _voxDummy.scale.set(cellW * 0.94, cellH * 0.94, cellD * 0.94);
                _voxDummy.rotation.set(0, 0, 0);
                _voxDummy.updateMatrix();
                vMesh.setMatrixAt(cursor, _voxDummy.matrix);
                const isCorner = (vx === 0 || vx === FLOOR_GRID_X - 1) && (vz === 0 || vz === FLOOR_GRID_Z - 1);
                vMesh.setColorAt(cursor, isCorner ? _voxColorSteel : _voxColorMasonry);
                cursor++;
              }
            }
          }
        }
      }
      vMesh.count = cursor;
      vMesh.instanceMatrix.needsUpdate = true;
      if (vMesh.instanceColor) vMesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group name="structural-collapse-layer">
      {/* Single Shared 1,800-Voxel InstancedMesh for Lazy Floor-by-Floor Hollow Walls & Steel Corner Pillars */}
      <instancedMesh
        ref={voxelInstancedRef}
        args={[undefined, undefined, SHARED_VOXEL_BUDGET]}
        frustumCulled={false}
        material={mats.concrete}
      >
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>

      {/* Up to 6 active shaking/tilting/toppling building proxy superstructures + kinematicPositionBased Rapier collider */}
      {Array.from({ length: ACTIVE_SLOTS }).map((_, i) => (
        <group key={`col-slot-wrap-${i}`}>
          <RigidBody
            ref={(el) => { activeUpperBodyRefs.current[i] = el; }}
            type="kinematicPosition"
            position={[0, -180 - i * 40, 0]}
            colliders={false}
          >
            <CuboidCollider args={[9, 14, 9]} friction={0.6} restitution={0.18} />
          </RigidBody>
          {/* 4 Sub-Quadrant Rapier Colliders (NE/NW/SE/SW) dropped below ground when <20% solid */}
          {[0, 1, 2, 3].map((qi) => (
            <RigidBody
              key={`quad-${i}-${qi}`}
              ref={(el) => { activeQuadBodyRefs.current[i * 4 + qi] = el; }}
              type="kinematicPosition"
              position={[0, -240 - i * 8 - qi, 0]}
              colliders={false}
            >
              <CuboidCollider args={[4.5, 2.1, 4.5]} friction={0.75} restitution={0.12} />
            </RigidBody>
          ))}
          <group
            ref={(el) => { activePivotRefs.current[i] = el; }}
            visible={false}
          >
            <mesh ref={(el) => { activeBodyRefs.current[i] = el; }} material={mats.glass}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
            <mesh ref={(el) => { activeCoreRefs.current[i] = el; }} material={mats.shell}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Pooled 80 Interactive Rapier Dynamic Concrete Debris Slabs (drive into / ramp off!) */}
      {Array.from({ length: MAX_COLLAPSE_DEBRIS_POOL }).map((_, i) => (
        <RigidBody
          key={`deb-rb-${i}`}
          ref={(el) => { debrisBodyRefs.current[i] = el; }}
          type="dynamic"
          position={[0, -40 - i, 0]}
          mass={14}
          linearDamping={0.45}
          angularDamping={0.5}
          colliders={false}
        >
          <CuboidCollider args={[1.1, 0.45, 1.3]} friction={0.85} restitution={0.12} />
          <mesh
            ref={(el) => { debrisMeshRefs.current[i] = el; }}
            visible={false}
            material={i % 3 === 0 ? mats.rebar : mats.concrete}
          >
            <boxGeometry args={[1, 1, 1]} />
          </mesh>
        </RigidBody>
      ))}
    </group>
  );
}
