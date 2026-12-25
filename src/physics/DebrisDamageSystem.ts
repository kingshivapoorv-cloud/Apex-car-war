// 96-body pooled Debris Damage System for falling masonry, marble pillar chunks,
// golden chandeliers, and collapsed upper floors hitting player & enemy cars.

export const MAX_DEBRIS_POOL = 96;
export const DEBRIS_DAMAGE_MIN_SPEED = 5.5;
export const DEBRIS_SETTLED_SPEED = 4.5;
export const DEBRIS_MIN_DAMAGE = 14;
export const DEBRIS_MAX_DAMAGE = 185;
export const DEBRIS_DAMAGE_FACTOR = 0.0085;
export const PLAYER_CRUSH_DPS = 180;

export type DebrisKind = 'masonry' | 'pillar' | 'chandelier' | 'floor_slab' | 'dome_chunk';

export interface DebrisBody {
  id: number;
  active: boolean;
  settled: boolean;
  kind: DebrisKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  massKg: number;
  radius: number;
  ageSec: number;
  maxAgeSec: number;
  colorHex: string;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  angX: number;
  angY: number;
  angZ: number;
}

export function computeDebrisImpactDamage(massKg: number, relSpeed: number): number {
  if (relSpeed <= DEBRIS_SETTLED_SPEED || relSpeed <= DEBRIS_DAMAGE_MIN_SPEED) {
    return 0;
  }
  const raw = massKg * relSpeed * DEBRIS_DAMAGE_FACTOR;
  return Math.min(DEBRIS_MAX_DAMAGE, Math.max(DEBRIS_MIN_DAMAGE, raw));
}

export function computeCrushDamage(isPlayer: boolean, currentHp: number, dt: number): number {
  if (!isPlayer) return currentHp; // Instant crush on enemy cars
  return Math.min(currentHp, Math.max(0, PLAYER_CRUSH_DPS * Math.max(0, dt)));
}

export class DebrisDamageSystem {
  public readonly pool: DebrisBody[];
  private cursor = 0;

  constructor(capacity = MAX_DEBRIS_POOL) {
    this.pool = new Array<DebrisBody>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.pool[i] = {
        id: i,
        active: false,
        settled: false,
        kind: 'masonry',
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        massKg: 420,
        radius: 0.9,
        ageSec: 0,
        maxAgeSec: 12,
        colorHex: '#94a3b8',
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        angX: 0,
        angY: 0,
        angZ: 0,
      };
    }
  }

  public spawn(opts: {
    kind: DebrisKind;
    x: number;
    y: number;
    z: number;
    vx?: number;
    vy?: number;
    vz?: number;
    massKg?: number;
    radius?: number;
    colorHex?: string;
    scaleX?: number;
    scaleY?: number;
    scaleZ?: number;
    maxAgeSec?: number;
  }): DebrisBody {
    const slot = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;

    slot.active = true;
    slot.settled = false;
    slot.kind = opts.kind;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.z = opts.z;
    slot.vx = opts.vx ?? 0;
    slot.vy = opts.vy ?? 0;
    slot.vz = opts.vz ?? 0;
    slot.massKg = opts.massKg ?? (opts.kind === 'chandelier' ? 1450 : opts.kind === 'dome_chunk' ? 2800 : 520);
    slot.radius = opts.radius ?? 0.95;
    slot.ageSec = 0;
    slot.maxAgeSec = opts.maxAgeSec ?? 12;
    slot.colorHex = opts.colorHex ?? '#94a3b8';
    slot.scaleX = opts.scaleX ?? 1;
    slot.scaleY = opts.scaleY ?? 1;
    slot.scaleZ = opts.scaleZ ?? 1;
    slot.rotX = 0;
    slot.rotY = 0;
    slot.rotZ = 0;
    slot.angX = ((slot.id * 37) % 10 - 5) * 0.4;
    slot.angY = ((slot.id * 19) % 10 - 5) * 0.35;
    slot.angZ = ((slot.id * 53) % 10 - 5) * 0.4;
    return slot;
  }

  public step(dt: number, floorY = 0): void {
    const cDt = Math.min(0.05, Math.max(0, dt));
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active) continue;
      b.ageSec += cDt;
      if (b.ageSec >= b.maxAgeSec) {
        b.active = false;
        b.settled = false;
        continue;
      }
      if (b.settled) continue;

      b.vy -= 9.81 * 1.35 * cDt;
      b.x += b.vx * cDt;
      b.y += b.vy * cDt;
      b.z += b.vz * cDt;
      b.rotX += b.angX * cDt;
      b.rotY += b.angY * cDt;
      b.rotZ += b.angZ * cDt;

      const restY = floorY + b.scaleY * 0.5;
      if (b.y <= restY) {
        b.y = restY;
        if (Math.abs(b.vy) > 2.2) {
          b.vy = -b.vy * 0.24;
          b.vx *= 0.62;
          b.vz *= 0.62;
          b.angX *= 0.55;
          b.angY *= 0.55;
          b.angZ *= 0.55;
        } else {
          b.vy = 0;
          b.vx *= 0.45;
          b.vz *= 0.45;
          if (Math.hypot(b.vx, b.vz) <= 0.35) {
            b.vx = 0;
            b.vz = 0;
            b.settled = true;
          }
        }
      }
    }
  }

  public evaluateVehicleHit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    vehicleRadius: number
  ): { totalDamage: number; hitCount: number } {
    let totalDamage = 0;
    let hitCount = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active || b.settled) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dz = b.z - z;
      const maxD = b.radius + vehicleRadius;
      if (dx * dx + dy * dy + dz * dz > maxD * maxD) continue;
      const relSpeed = Math.hypot(b.vx - vx, b.vy - vy, b.vz - vz);
      const dmg = computeDebrisImpactDamage(b.massKg, relSpeed);
      if (dmg > 0) {
        totalDamage += dmg;
        hitCount++;
      }
    }
    return { totalDamage, hitCount };
  }

  public getActiveCount(): number {
    let n = 0;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].active) n++;
    }
    return n;
  }

  public reset(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
      this.pool[i].settled = false;
    }
    this.cursor = 0;
  }
}
