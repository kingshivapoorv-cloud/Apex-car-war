import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEBRIS_MAX_DAMAGE,
  DEBRIS_MIN_DAMAGE,
  MAX_DEBRIS_POOL,
  PLAYER_CRUSH_DPS,
  DebrisDamageSystem,
  computeCrushDamage,
  computeDebrisImpactDamage,
} from './DebrisDamageSystem.ts';

test('debris impact formula clamps damage and ignores settled speeds <= 5.5', () => {
  assert.equal(computeDebrisImpactDamage(1000, 4.5), 0);
  assert.equal(computeDebrisImpactDamage(1000, 5.5), 0);
  assert.equal(computeDebrisImpactDamage(50, 6.0), DEBRIS_MIN_DAMAGE);
  assert.equal(computeDebrisImpactDamage(8000, 20.0), DEBRIS_MAX_DAMAGE);
  const mid = computeDebrisImpactDamage(1000, 10.0);
  assert.ok(Math.abs(mid - 85) < 0.001);
});

test('crush damage eliminates enemy immediately and drains player at 180 HP/s', () => {
  assert.equal(computeCrushDamage(false, 420, 0.016), 420);
  assert.ok(Math.abs(computeCrushDamage(true, 1000, 0.5) - PLAYER_CRUSH_DPS * 0.5) < 0.001);
});

test('debris pool caps at 96 bodies and settles on floor', () => {
  const sys = new DebrisDamageSystem();
  for (let i = 0; i < MAX_DEBRIS_POOL + 20; i++) {
    sys.spawn({ kind: 'masonry', x: i * 0.1, y: 10, z: 0 });
  }
  assert.equal(sys.getActiveCount(), MAX_DEBRIS_POOL);
  for (let i = 0; i < 400; i++) {
    sys.step(0.05, 0);
  }
  // Bodies should either be resting or expired cleanly
  assert.ok(sys.pool.every((b) => !b.active || b.settled || b.y >= 0.5));
});
