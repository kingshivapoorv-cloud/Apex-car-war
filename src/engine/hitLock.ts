// Pure headless strict hit-lock ray & swept-segment intersection math.
// Guarantees 100% visual-to-physical impact symmetry: beams clamp strictly to nearest
// hull surface, and projectiles terminate at exact hitPoint with surface normal.
// Zero Three.js or DOM imports so unit tests run directly via node:test.

export interface HullBox {
  id: number;
  x: number;
  y: number; // ground / base Y of vehicle
  z: number;
  yaw: number; // radians, +Z forward
  halfWidth: number;
  halfHeight: number;
  halfLength: number;
  scale?: number;
}

export interface HitLockResult {
  hit: boolean;
  targetId: number;
  distance: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  t: number; // 0..1 along segment or distance along unit ray
}

export const HULL_HIT_PADDING = 0.3;
export const HULL_FLASH_DURATION_S = 0.075; // 75 ms metallic hull hit-flash
export const IMPACT_LIGHT_FLASH_S = 0.09; // 90 ms impact light snap
export const IMPACT_LIGHT_DECAY_S = 0.18; // 180 ms exponential decay
export const IMPACT_SPARK_COUNT = 14;

/**
 * Intersect a ray/segment P(t) = A + (B - A) * t (t in [0, 1]) against an oriented
 * vehicle bounding box (yaw around Y axis) padded by HULL_HIT_PADDING (+0.30).
 */
export function intersectSegmentWithHull(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  hull: HullBox,
  padding = HULL_HIT_PADDING
): HitLockResult | null {
  const s = hull.scale ?? 1.0;
  const hw = hull.halfWidth * s + padding;
  const hh = hull.halfHeight * s + padding * 0.65;
  const hl = hull.halfLength * s + padding;
  const centerY = hull.y + hh * 0.85;

  // Transform segment endpoints into hull-local space (inverse yaw around Y)
  const cosY = Math.cos(-hull.yaw);
  const sinY = Math.sin(-hull.yaw);

  const dax = ax - hull.x;
  const daz = az - hull.z;
  const dbx = bx - hull.x;
  const dbz = bz - hull.z;

  const lax = dax * cosY + daz * sinY;
  const lay = ay - centerY;
  const laz = -dax * sinY + daz * cosY;

  const lbx = dbx * cosY + dbz * sinY;
  const lby = by - centerY;
  const lbz = -dbx * sinY + dbz * cosY;

  const dx = lbx - lax;
  const dy = lby - lay;
  const dz = lbz - laz;

  // Slab method in local OBB space
  let tMin = 0.0;
  let tMax = 1.0;
  let lnx = 0;
  let lny = 0;
  let lnz = 1;

  // X slab
  if (Math.abs(dx) < 1e-6) {
    if (lax < -hw || lax > hw) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (-hw - lax) * inv;
    let t2 = (hw - lax) * inv;
    let n1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n1 = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      lnx = n1;
      lny = 0;
      lnz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-6) {
    if (lay < -hh || lay > hh) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (-hh - lay) * inv;
    let t2 = (hh - lay) * inv;
    let n1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n1 = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      lnx = 0;
      lny = n1;
      lnz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-6) {
    if (laz < -hl || laz > hl) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (-hl - laz) * inv;
    let t2 = (hl - laz) * inv;
    let n1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n1 = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      lnx = 0;
      lny = 0;
      lnz = n1;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMin < 0 || tMin > 1) return null;

  // If segment starts inside box, compute outward normal pointing toward segment start
  if (tMin === 0) {
    const segLen = Math.hypot(dx, dy, dz) || 1;
    lnx = -dx / segLen;
    lny = -dy / segLen;
    lnz = -dz / segLen;
  }

  // Rotate local normal back to world space (+hull.yaw)
  const wCos = Math.cos(hull.yaw);
  const wSin = Math.sin(hull.yaw);
  const nx = lnx * wCos + lnz * wSin;
  const ny = lny;
  const nz = -lnx * wSin + lnz * wCos;

  const hitX = ax + (bx - ax) * tMin;
  const hitY = ay + (by - ay) * tMin;
  const hitZ = az + (bz - az) * tMin;
  const dist = Math.hypot(hitX - ax, hitY - ay, hitZ - az);

  return {
    hit: true,
    targetId: hull.id,
    distance: dist,
    hitX,
    hitY,
    hitZ,
    normalX: nx,
    normalY: ny,
    normalZ: nz,
    t: tMin,
  };
}

/**
 * Clamp a beam starting at (ox, oy, oz) along direction (dx, dy, dz) with maxDist
 * strictly against the nearest active hull (and optional precomputed environment hit distance).
 */
export function clampBeamToVehicles(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  hulls: HullBox[],
  envHitDist = Infinity
): HitLockResult {
  const dirLen = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / dirLen;
  const uy = dy / dirLen;
  const uz = dz / dirLen;
  const limit = Math.max(0.1, Math.min(maxDist, envHitDist));
  const ex = ox + ux * limit;
  const ey = oy + uy * limit;
  const ez = oz + uz * limit;

  let best: HitLockResult | null = null;
  for (let i = 0; i < hulls.length; i++) {
    const res = intersectSegmentWithHull(ox, oy, oz, ex, ey, ez, hulls[i]);
    if (res && (!best || res.distance < best.distance)) {
      best = res;
    }
  }

  if (best) return best;

  return {
    hit: envHitDist < maxDist,
    targetId: -1,
    distance: limit,
    hitX: ex,
    hitY: ey,
    hitZ: ez,
    normalX: -ux,
    normalY: -uy,
    normalZ: -uz,
    t: 1.0,
  };
}

/**
 * Test a swept projectile segment (prevPos -> nextPos) against all valid target hulls.
 * Returns the nearest hit so the projectile can be immediately despawned at hitPoint.
 */
export function findNearestSweptHullHit(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  hulls: HullBox[],
  padding = HULL_HIT_PADDING
): HitLockResult | null {
  let best: HitLockResult | null = null;
  for (let i = 0; i < hulls.length; i++) {
    const res = intersectSegmentWithHull(ax, ay, az, bx, by, bz, hulls[i], padding);
    if (res && (!best || res.t < best.t)) {
      best = res;
    }
  }
  return best;
}
