export interface MutationTierSpec {
  tier: number; // 0..10
  level: number; // signature boss level (0 -> Lv 1 minion, 1 -> Lv 10, ..., 10 -> Lv 100)
  name: string;
  scale: number;
  paintHex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
  hasRamBumper: boolean;
  turretCount: 1 | 2 | 3 | 4;
  hasWidebodyBlades: boolean;
  hasShieldDome: boolean;
  hasHoverWheels: boolean;
  hasDualWings: boolean;
  droneCount: number; // orbiting laser pylons
  hasExposedPlasma: boolean;
  hasWarWings: boolean; // Tier 10 unfolding crimson-gold holo wings
  beamType: 'pulse' | 'burst' | 'sweep' | 'twin-super';
}

// 11 Tiers: Tier 0 (Lv 1-9 Minion) through Tier 10 (Lv 100 OMEGA SOVEREIGN)
// Implements Recursive "Previous Boss Becomes Next Minion Fleet" hierarchy!
export const MUTATION_TIERS: MutationTierSpec[] = [
  {
    tier: 0,
    level: 1,
    name: 'Corrupted Scout',
    scale: 1.0,
    paintHex: '#230d12',
    accentHex: '#FF2A44',
    metalness: 0.35,
    roughness: 0.56,
    hasRamBumper: false,
    turretCount: 1,
    hasWidebodyBlades: false,
    hasShieldDome: false,
    hasHoverWheels: false,
    hasDualWings: false,
    droneCount: 0,
    hasExposedPlasma: false,
    hasWarWings: false,
    beamType: 'pulse',
  },
  {
    tier: 1,
    level: 10,
    name: 'VANGUARD MK-I',
    scale: 1.15,
    paintHex: '#2f1018',
    accentHex: '#FF3355',
    metalness: 0.72,
    roughness: 0.32,
    hasRamBumper: true,
    turretCount: 2,
    hasWidebodyBlades: false,
    hasShieldDome: false,
    hasHoverWheels: false,
    hasDualWings: false,
    droneCount: 0,
    hasExposedPlasma: false,
    hasWarWings: false,
    beamType: 'pulse',
  },
  {
    tier: 2,
    level: 20,
    name: 'VIPER OVERSEER',
    scale: 1.22,
    paintHex: '#3b0b28',
    accentHex: '#FF1F7A',
    metalness: 0.82,
    roughness: 0.24,
    hasRamBumper: true,
    turretCount: 3,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: false,
    hasDualWings: false,
    droneCount: 0,
    hasExposedPlasma: false,
    hasWarWings: false,
    beamType: 'burst',
  },
  {
    tier: 3,
    level: 30,
    name: 'PHANTOM REAPER',
    scale: 1.28,
    paintHex: '#1f0d3d',
    accentHex: '#A855F7',
    metalness: 0.88,
    roughness: 0.18,
    hasRamBumper: true,
    turretCount: 3,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: false,
    droneCount: 0,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'sweep',
  },
  {
    tier: 4,
    level: 40,
    name: 'IRON JUGGERNAUT',
    scale: 1.34,
    paintHex: '#26201a',
    accentHex: '#F59E0B',
    metalness: 0.9,
    roughness: 0.22,
    hasRamBumper: true,
    turretCount: 3,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 1,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'sweep',
  },
  {
    tier: 5,
    level: 50,
    name: 'SOLAR INCINERATOR',
    scale: 1.38,
    paintHex: '#421a09',
    accentHex: '#FF6B00',
    metalness: 0.88,
    roughness: 0.18,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 2,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'sweep',
  },
  {
    tier: 6,
    level: 60,
    name: 'VOID STALKER',
    scale: 1.42,
    paintHex: '#0b0e24',
    accentHex: '#818CF8',
    metalness: 0.92,
    roughness: 0.14,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 2,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'sweep',
  },
  {
    tier: 7,
    level: 70,
    name: 'AEGIS DREADNOUGHT',
    scale: 1.48,
    paintHex: '#0a1f29',
    accentHex: '#00E5FF',
    metalness: 0.92,
    roughness: 0.15,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 3,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'twin-super',
  },
  {
    tier: 8,
    level: 80,
    name: 'CHRONO VALKYRIE',
    scale: 1.52,
    paintHex: '#1b1130',
    accentHex: '#E879F9',
    metalness: 0.94,
    roughness: 0.13,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 3,
    hasExposedPlasma: true,
    hasWarWings: false,
    beamType: 'twin-super',
  },
  {
    tier: 9,
    level: 90,
    name: 'APEX HARBINGER',
    scale: 1.58,
    paintHex: '#1e0b10',
    accentHex: '#FF2A44',
    metalness: 0.94,
    roughness: 0.12,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 4,
    hasExposedPlasma: true,
    hasWarWings: true,
    beamType: 'twin-super',
  },
  {
    tier: 10,
    level: 100,
    name: 'OMEGA SOVEREIGN',
    scale: 1.65,
    paintHex: '#18100a',
    accentHex: '#FACC15',
    metalness: 0.96,
    roughness: 0.11,
    hasRamBumper: true,
    turretCount: 4,
    hasWidebodyBlades: true,
    hasShieldDome: true,
    hasHoverWheels: true,
    hasDualWings: true,
    droneCount: 4,
    hasExposedPlasma: true,
    hasWarWings: true,
    beamType: 'twin-super',
  },
];

export function getTierForLevel(level: number, isBoss: boolean): MutationTierSpec {
  const clamped = Math.max(1, Math.min(100, Math.round(level)));
  if (isBoss) {
    const bossIdx = Math.max(1, Math.min(10, Math.round(clamped / 10)));
    return MUTATION_TIERS[bossIdx];
  }
  if (clamped < 10) return MUTATION_TIERS[0];
  const tierIdx = Math.max(0, Math.min(9, Math.floor((clamped - 1) / 10)));
  return MUTATION_TIERS[tierIdx];
}

export interface CombatStats {
  maxHp: number;
  maxShield: number;
  laserDamage: number;
  fireRate: number; // shots per second
  topSpeedMs: number;
  xpValue: number;
}

// Level 1 parity: starter Player Lamborghini === Level 1 Corrupted Scout Minion!
export function getPlayerStatsForLevel(level: number): CombatStats {
  const L = Math.max(1, Math.min(100, level));
  return {
    maxHp: Math.round(100 + (L - 1) * 18),
    maxShield: Math.round(50 + (L - 1) * 12),
    laserDamage: Math.round(18 + (L - 1) * 4.5),
    fireRate: Math.min(12, 4.5 + (L - 1) * 0.08),
    topSpeedMs: Math.min(94.5, 58 + (L - 1) * 0.38), // up to ~340 km/h on boost
    xpValue: 0,
  };
}

export function getEnemyStatsForLevel(level: number, isBoss: boolean, isElite: boolean): CombatStats {
  const L = Math.max(1, Math.min(100, level));
  // Parity at L=1 for base scout minions
  const baseHp = 90 + (L - 1) * 16;
  const baseShield = L >= 10 ? 35 + (L - 1) * 9 : 0;
  const baseDmg = 8 + (L - 1) * 1.45;
  const mult = isBoss ? 4.2 : isElite ? 1.65 : 1.0;

  return {
    maxHp: Math.round(baseHp * mult),
    maxShield: isBoss ? Math.round((80 + L * 14)) : Math.round(baseShield * (isElite ? 1.4 : 1.0)),
    laserDamage: Math.round(baseDmg * (isBoss ? 1.45 : isElite ? 1.15 : 0.85)),
    fireRate: isBoss ? 1.4 : isElite ? 1.1 : 0.85,
    topSpeedMs: Math.min(72, 46 + (L - 1) * 0.28 + (isBoss ? 4 : 0)),
    xpValue: Math.round((28 + L * 6.5) * (isBoss ? 4.5 : isElite ? 1.8 : 1.0)),
  };
}

// Fast satisfying XP curve so Boss 1 (Lv 10) triggers within ~45-60 seconds of combat!
export function getXpToNextLevel(level: number): number {
  const L = Math.max(1, Math.min(100, level));
  return Math.round(40 + (L - 1) * 14);
}

export interface EnemySpawnPlanItem {
  level: number;
  tier: MutationTierSpec;
  role: 'minion' | 'elite' | 'boss';
  displayName: string;
}

export const MAX_ACTIVE_ENEMIES = 8;

// Recursive "Previous Boss Becomes Next Minion Fleet" simultaneous mixed-level wave builder
export function buildMixedWavePlan(worldLevel: number): EnemySpawnPlanItem[] {
  const L = Math.max(1, Math.min(100, Math.round(worldLevel)));
  const plan: EnemySpawnPlanItem[] = [];

  const isBossMilestone = L % 10 === 0;
  if (isBossMilestone) {
    const bossTierIdx = Math.max(1, Math.min(10, Math.round(L / 10)));
    const bossTier = MUTATION_TIERS[bossTierIdx];
    plan.push({
      level: L,
      tier: bossTier,
      role: 'boss',
      displayName: `LV.${L} BOSS · ${bossTier.name}`,
    });

    // Previous Boss tier acts as its elite escort fleet!
    const prevTierIdx = Math.max(0, bossTierIdx - 1);
    const prevTier = MUTATION_TIERS[prevTierIdx];
    const eliteLevel = Math.max(1, L - 5);
    for (let i = 0; i < 2; i++) {
      plan.push({
        level: Math.max(1, eliteLevel + i * 2),
        tier: prevTier,
        role: 'elite',
        displayName: `LV.${Math.max(1, eliteLevel + i * 2)} · ${prevTier.name}`,
      });
    }

    // Two tiers back fill the minion pack
    const minionTierIdx = Math.max(0, bossTierIdx - 2);
    const minionTier = MUTATION_TIERS[minionTierIdx];
    const minionLvl = Math.max(1, L - 10);
    for (let i = 0; i < 3; i++) {
      const ml = Math.max(1, Math.min(L - 1, minionLvl + i));
      plan.push({
        level: ml,
        tier: minionTier,
        role: 'minion',
        displayName: `LV.${ml} · ${minionTier.name}`,
      });
    }
    return plan.slice(0, MAX_ACTIVE_ENEMIES);
  }

  // Standard mixed-level skirmish around World Level L: minions (L-3..L) + elites (L+1..L+3)
  const eliteCount = L >= 5 ? 2 : 1;
  const minionCount = Math.min(MAX_ACTIVE_ENEMIES - eliteCount, 4 + Math.floor(L / 35));

  for (let i = 0; i < minionCount; i++) {
    const ml = Math.max(1, L - (i % 4));
    const tier = getTierForLevel(ml, false);
    plan.push({
      level: ml,
      tier,
      role: 'minion',
      displayName: `LV.${ml} · ${tier.name}`,
    });
  }

  for (let i = 0; i < eliteCount; i++) {
    const el = Math.min(100, L + 1 + (i % 3));
    const tier = getTierForLevel(el, false);
    plan.push({
      level: el,
      tier,
      role: 'elite',
      displayName: `LV.${el} ELITE · ${tier.name}`,
    });
  }

  return plan.slice(0, MAX_ACTIVE_ENEMIES);
}

// Compute player chassis live visual evolution flags from Level 1..100
export interface PlayerEvolutionSpec {
  turretCount: 1 | 2 | 4;
  hasCarbonArmor: boolean;
  hasPlasmaWings: boolean;
  droneCount: number;
  hasSovereignAura: boolean;
  accentHex: string;
}

export function getPlayerEvolution(level: number): PlayerEvolutionSpec {
  const L = Math.max(1, Math.min(100, level));
  return {
    turretCount: L >= 50 ? 4 : L >= 10 ? 2 : 1,
    hasCarbonArmor: L >= 20,
    hasPlasmaWings: L >= 30,
    droneCount: L >= 80 ? 2 : L >= 60 ? 1 : 0,
    hasSovereignAura: L >= 80,
    accentHex: L >= 80 ? '#FACC15' : L >= 50 ? '#A855F7' : '#00E5FF',
  };
}
