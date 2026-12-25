// Universal Pillar-by-Pillar Structural Collapse Engine
// Applies identically to the Extreme Grand Central Palace (16 marble columns, 220 HP each, 92m dome & chandeliers)
// AND every destructible building (Skyscrapers, Hospital, School, Apartments, Luxury Villas).
// Pure headless math so unit tests run directly via node:test.

export type CollapsePhase =
  | 'INTACT'
  | 'STRESSED_TILTING'
  | 'COLLAPSE_WARNING' // 3.2s playable Boost-Escape window!
  | 'FALLING'          // Active falling crush OBB + raining slabs
  | 'RUBBLE_SETTLED';

export type StructureKind =
  | 'CENTRAL_PALACE'
  | 'SKYSCRAPER'
  | 'HOSPITAL'
  | 'SCHOOL'
  | 'APARTMENT'
  | 'VILLA';

export type CollapseMode = 'DIRECTIONAL_TOPPLE' | 'VERTICAL_CRUSH';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface Vec2Like {
  x: number;
  y: number;
}

export interface StructuralPillar {
  id: string;
  structureId: string;
  localOffset: Vec3Like;
  worldPos: Vec3Like;
  radius: number;
  height: number;
  hp: number;
  maxHp: number; // Palace=220, Skyscraper/Hospital/School=180, Apartment=145, Villa=110
  destroyed: boolean;
  crackStage: 0 | 1 | 2; // 0=clean, 1=<65% HP chipped, 2=<30% HP rebar/sparks
  colliderHandle: number;
}

export interface DestructibleStructure {
  id: string;
  kind: StructureKind;
  centerPos: Vec3Like;
  footprintHalfExtents: Vec3Like;
  pillars: StructuralPillar[];
  superstructureColliderHandle: number;
  phase: CollapsePhase;
  intactRatio: number; // 1.0 -> 0.0
  leanDirXZ: Vec2Like; // unit vector pointing AWAY from surviving pillars toward damaged side
  leanMagnitude: number; // 0..1
  currentTiltRad: number;
  targetTiltRad: number;
  shakeTimer: number;
  warningTimer: number; // counts 0.0 -> 3.2s during COLLAPSE_WARNING
  fallAngleRad: number; // 0 -> 1.46 rad directional topple
  fallDropY: number; // vertical pancake/dome crush drop
  fallVelocity: number;
  collapseMode: CollapseMode;
  chandeliersDropped: boolean;
}

export const COLLAPSE_WARNING_SECONDS = 3.2;
export const TOPPLE_MAX_RAD = 1.46; // ~83.6 degrees

export function getPillarMaxHp(kind: StructureKind): number {
  if (kind === 'CENTRAL_PALACE') return 220;
  if (kind === 'SKYSCRAPER' || kind === 'HOSPITAL' || kind === 'SCHOOL') return 180;
  if (kind === 'APARTMENT') return 145;
  return 110;
}

export function createDestructibleStructure(
  id: string,
  kind: StructureKind,
  centerX: number,
  centerY: number,
  centerZ: number,
  halfW: number,
  height: number,
  halfD: number,
  pillarOffsets: Array<{ x: number; z: number; radius?: number; height?: number }>
): DestructibleStructure {
  const maxHp = getPillarMaxHp(kind);
  const defRadius = kind === 'CENTRAL_PALACE' ? 2.2 : kind === 'VILLA' ? 1.1 : 1.45;
  const defH = kind === 'CENTRAL_PALACE' ? 24.0 : 7.0;

  const pillars: StructuralPillar[] = pillarOffsets.map((off, idx) => ({
    id: `${id}-p${idx}`,
    structureId: id,
    localOffset: { x: off.x, y: 0, z: off.z },
    worldPos: { x: centerX + off.x, y: centerY, z: centerZ + off.z },
    radius: off.radius ?? defRadius,
    height: off.height ?? defH,
    hp: maxHp,
    maxHp,
    destroyed: false,
    crackStage: 0,
    colliderHandle: -1,
  }));

  return {
    id,
    kind,
    centerPos: { x: centerX, y: centerY, z: centerZ },
    footprintHalfExtents: { x: halfW, y: height, z: halfD },
    pillars,
    superstructureColliderHandle: -1,
    phase: 'INTACT',
    intactRatio: 1.0,
    leanDirXZ: { x: 1, y: 0 },
    leanMagnitude: 0,
    currentTiltRad: 0,
    targetTiltRad: 0,
    shakeTimer: 0,
    warningTimer: 0,
    fallAngleRad: 0,
    fallDropY: 0,
    fallVelocity: 0,
    collapseMode: 'VERTICAL_CRUSH',
    chandeliersDropped: false,
  };
}

export function createStandardCornerPillars(halfW: number, halfD: number): Array<{ x: number; z: number }> {
  const ox = Math.max(2, halfW - 1.6);
  const oz = Math.max(2, halfD - 1.6);
  return [
    { x: ox, z: oz },
    { x: -ox, z: oz },
    { x: ox, z: -oz },
    { x: -ox, z: -oz },
  ];
}

export function damagePillar(
  s: DestructibleStructure,
  pillarIndex: number,
  damage: number
): {
  destroyedPillar: boolean;
  crackStageChanged: boolean;
  enteredWarning: boolean;
  droppedChandeliers: boolean;
} {
  const out = {
    destroyedPillar: false,
    crackStageChanged: false,
    enteredWarning: false,
    droppedChandeliers: false,
  };
  const p = s.pillars[pillarIndex];
  if (!p || p.destroyed || s.phase === 'FALLING' || s.phase === 'RUBBLE_SETTLED') return out;

  const prevStage = p.crackStage;
  p.hp = Math.max(0, p.hp - Math.max(0, damage));
  const hpRatio = p.hp / Math.max(1, p.maxHp);
  if (hpRatio <= 0) {
    p.destroyed = true;
    p.crackStage = 2;
    out.destroyedPillar = true;
  } else if (hpRatio < 0.3) {
    p.crackStage = 2;
  } else if (hpRatio < 0.65) {
    p.crackStage = 1;
  }
  out.crackStageChanged = p.crackStage !== prevStage;

  // Recompute surviving centroid & lean vector AWAY from surviving pillars toward damaged side
  let intactCount = 0;
  let dmgVecX = 0;
  let dmgVecZ = 0;
  for (let i = 0; i < s.pillars.length; i++) {
    const pl = s.pillars[i];
    const lostWeight = 1 - pl.hp / Math.max(1, pl.maxHp);
    if (!pl.destroyed) intactCount++;
    if (lostWeight > 0) {
      dmgVecX += pl.localOffset.x * lostWeight;
      dmgVecZ += pl.localOffset.z * lostWeight;
    }
  }
  s.intactRatio = s.pillars.length > 0 ? intactCount / s.pillars.length : 0;

  const maxSpan = Math.max(1, Math.hypot(s.footprintHalfExtents.x, s.footprintHalfExtents.z));
  const rawMag = Math.hypot(dmgVecX, dmgVecZ);
  if (rawMag > 0.05) {
    s.leanDirXZ.x = dmgVecX / rawMag;
    s.leanDirXZ.y = dmgVecZ / rawMag;
    s.leanMagnitude = Math.min(1, rawMag / (maxSpan * Math.max(1, s.pillars.length * 0.28)));
  } else {
    s.leanMagnitude = 0;
  }

  // Palace drops interior golden chandeliers when < 65% pillars stand!
  if (s.kind === 'CENTRAL_PALACE' && !s.chandeliersDropped && s.intactRatio < 0.65) {
    s.chandeliersDropped = true;
    out.droppedChandeliers = true;
  }

  // Collapse threshold: <= 50% pillars standing (or <= 1 corner left on 4-pillar structures)
  const triggerCollapse = s.pillars.length <= 4 ? intactCount <= 1 : s.intactRatio <= 0.45;
  if (triggerCollapse && s.phase !== 'COLLAPSE_WARNING') {
    s.phase = 'COLLAPSE_WARNING';
    s.warningTimer = 0;
    s.collapseMode = s.leanMagnitude >= 0.3 ? 'DIRECTIONAL_TOPPLE' : 'VERTICAL_CRUSH';
    s.targetTiltRad = Math.min(0.24, 0.1 + s.leanMagnitude * 0.14);
    s.shakeTimer = 1.1;
    out.enteredWarning = true;
  } else if (s.intactRatio < 0.99 && s.phase === 'INTACT' && (out.destroyedPillar || s.leanMagnitude > 0.12)) {
    s.phase = 'STRESSED_TILTING';
    s.targetTiltRad = Math.min(0.18, s.leanMagnitude * 0.18);
    s.shakeTimer = 0.7;
  }

  return out;
}

export function stepDestructibleStructure(
  s: DestructibleStructure,
  dt: number
): {
  startedFalling: boolean;
  justSettled: boolean;
  warningRemainingS: number;
} {
  let startedFalling = false;
  let justSettled = false;

  if (s.shakeTimer > 0) {
    s.shakeTimer = Math.max(0, s.shakeTimer - dt);
  }

  if (s.phase === 'STRESSED_TILTING') {
    s.currentTiltRad += (s.targetTiltRad - s.currentTiltRad) * (1 - Math.exp(-3.2 * dt));
  } else if (s.phase === 'COLLAPSE_WARNING') {
    s.warningTimer += dt;
    s.currentTiltRad += (s.targetTiltRad * 1.35 - s.currentTiltRad) * (1 - Math.exp(-4.0 * dt));
    if (s.warningTimer >= COLLAPSE_WARNING_SECONDS) {
      s.phase = 'FALLING';
      s.fallVelocity = 0.4;
      startedFalling = true;
    }
  } else if (s.phase === 'FALLING') {
    if (s.collapseMode === 'DIRECTIONAL_TOPPLE') {
      s.fallVelocity += 2.6 * dt;
      s.fallAngleRad = Math.min(TOPPLE_MAX_RAD, s.fallAngleRad + s.fallVelocity * dt);
      s.currentTiltRad = Math.max(s.currentTiltRad, s.fallAngleRad);
      if (s.fallAngleRad >= TOPPLE_MAX_RAD - 0.005) {
        s.phase = 'RUBBLE_SETTLED';
        justSettled = true;
      }
    } else {
      s.fallVelocity += 22.0 * dt;
      const maxDrop = Math.max(4, s.footprintHalfExtents.y - 2.4);
      s.fallDropY = Math.min(maxDrop, s.fallDropY + s.fallVelocity * dt);
      if (s.fallDropY >= maxDrop - 0.01) {
        s.phase = 'RUBBLE_SETTLED';
        justSettled = true;
      }
    }
  }

  const warningRemainingS =
    s.phase === 'COLLAPSE_WARNING' ? Math.max(0, COLLAPSE_WARNING_SECONDS - s.warningTimer) : 0;

  return { startedFalling, justSettled, warningRemainingS };
}

// Compute active falling debris/crush hazard damage against ANY car (hero OR villain!)
export function evaluateStructureCrushDamage(
  s: DestructibleStructure,
  carX: number,
  carY: number,
  carZ: number
): { hit: boolean; damage: number; pushX: number; pushZ: number } {
  if (s.phase !== 'FALLING') {
    return { hit: false, damage: 0, pushX: 0, pushZ: 0 };
  }
  const dx = carX - s.centerPos.x;
  const dz = carZ - s.centerPos.z;
  const horizR = Math.hypot(dx, dz);

  if (s.collapseMode === 'VERTICAL_CRUSH') {
    const coverR = Math.max(s.footprintHalfExtents.x, s.footprintHalfExtents.z) * 1.05;
    if (horizR <= coverR && carY < s.footprintHalfExtents.y * 0.65) {
      const d = Math.max(0.5, horizR);
      return { hit: true, damage: 65, pushX: (dx / d) * 14, pushZ: (dz / d) * 14 };
    }
  } else if (s.fallAngleRad > 0.35) {
    // Sweeping directional topple crush corridor along leanDirXZ
    const proj = dx * s.leanDirXZ.x + dz * s.leanDirXZ.y;
    const perp = Math.abs(-dx * s.leanDirXZ.y + dz * s.leanDirXZ.x);
    const sweepLen = Math.sin(s.fallAngleRad) * s.footprintHalfExtents.y;
    const halfSpan = Math.max(s.footprintHalfExtents.x, s.footprintHalfExtents.z) * 0.95;
    if (proj >= -4 && proj <= sweepLen + 4 && perp <= halfSpan && carY < 16) {
      return {
        hit: true,
        damage: 85,
        pushX: s.leanDirXZ.x * 20,
        pushZ: s.leanDirXZ.y * 20,
      };
    }
  }
  return { hit: false, damage: 0, pushX: 0, pushZ: 0 };
}
