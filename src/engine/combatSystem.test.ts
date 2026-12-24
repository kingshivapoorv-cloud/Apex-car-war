import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMixedWavePlan,
  getEnemyStatsForLevel,
  getPlayerEvolution,
  getPlayerStatsForLevel,
  getTierForLevel,
  MAX_ACTIVE_ENEMIES,
  MUTATION_TIERS,
} from './combatSystem';

test('level 1 parity matches starter combat Lamborghini with level 1 scout minion', () => {
  const p = getPlayerStatsForLevel(1);
  const e = getEnemyStatsForLevel(1, false, false);
  assert.ok(Math.abs(p.maxHp - e.maxHp) <= 20);
  assert.equal(getTierForLevel(1, false).name, 'Corrupted Scout');
  assert.equal(getTierForLevel(100, true).name, 'OMEGA SOVEREIGN');
  assert.equal(MUTATION_TIERS[10].scale, 1.65);
});

test('recursive boss wave spawns previous boss tier as elite escort fleet within pool limit', () => {
  const wave20 = buildMixedWavePlan(20);
  assert.ok(wave20.length <= MAX_ACTIVE_ENEMIES);
  const boss = wave20.find((x) => x.role === 'boss');
  const elites = wave20.filter((x) => x.role === 'elite');
  assert.equal(boss?.tier.tier, 2);
  assert.equal(boss?.tier.name, 'VIPER OVERSEER');
  assert.ok(elites.length >= 2);
  assert.equal(elites[0].tier.tier, 1);
  assert.equal(elites[0].tier.name, 'VANGUARD MK-I');

  const wave100 = buildMixedWavePlan(100);
  const omega = wave100.find((x) => x.role === 'boss');
  const harbingers = wave100.filter((x) => x.role === 'elite');
  assert.equal(omega?.tier.name, 'OMEGA SOVEREIGN');
  assert.equal(harbingers[0].tier.name, 'APEX HARBINGER');
});

test('player chassis evolves turrets, armor, plasma wings, and sovereign aura from Lv 1 to 100', () => {
  assert.equal(getPlayerEvolution(1).turretCount, 1);
  assert.equal(getPlayerEvolution(10).turretCount, 2);
  assert.equal(getPlayerEvolution(20).hasCarbonArmor, true);
  assert.equal(getPlayerEvolution(30).hasPlasmaWings, true);
  assert.equal(getPlayerEvolution(50).turretCount, 4);
  assert.equal(getPlayerEvolution(80).hasSovereignAura, true);
  assert.equal(getPlayerEvolution(80).droneCount, 2);
});
