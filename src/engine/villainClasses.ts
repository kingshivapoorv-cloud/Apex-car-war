// Highly recognizable, high-contrast silhouette villain fleet (all built on real car.glb).
// Zero generic dark blobs, zero passive idle driving — 5 to 7 coordinated hunters.

export type VillainClassId = 'striker' | 'juggernaut' | 'rocketeer' | 'stalker';

export interface VillainClassSpec {
  id: VillainClassId;
  displayName: string;
  tag: string;
  scale: number;
  paintHex: string;
  stripeHex: string;
  accentHex: string; // bright emissive rim / underglow / weapon glow
  metalness: number;
  roughness: number;
  hpBase: number;
  shieldBase: number;
  cruiseSpeed: number;
  engageMinM: number;
  engageMaxM: number;
  role: 'flank-drift' | 'ram-charge' | 'siege-kite' | 'volt-dash';
}

export const VILLAIN_CLASSES: Record<VillainClassId, VillainClassSpec> = {
  striker: {
    id: 'striker',
    displayName: 'CRIMSON STRIKER',
    tag: 'STRIKER',
    scale: 1.0,
    paintHex: '#dc143c', // glossy metallic crimson
    stripeHex: '#f8fafc', // crisp white racing stripes
    accentHex: '#ff2a44', // bright red underglow & wing blades
    metalness: 0.72,
    roughness: 0.16,
    hpBase: 72,
    shieldBase: 26,
    cruiseSpeed: 28,
    engageMinM: 25,
    engageMaxM: 50,
    role: 'flank-drift',
  },
  juggernaut: {
    id: 'juggernaut',
    displayName: 'IRON JUGGERNAUT',
    tag: 'JUGGERNAUT',
    scale: 1.3,
    paintHex: '#475569', // matte gunmetal steel
    stripeHex: '#ff6a00', // blazing hazard-orange armor plates
    accentHex: '#ff7a00', // glowing orange grille & exhaust stacks
    metalness: 0.45,
    roughness: 0.56,
    hpBase: 145,
    shieldBase: 48,
    cruiseSpeed: 22,
    engageMinM: 12,
    engageMaxM: 68,
    role: 'ram-charge',
  },
  rocketeer: {
    id: 'rocketeer',
    displayName: 'AMBER ROCKETEER',
    tag: 'ROCKETEER',
    scale: 1.18,
    paintHex: '#d49b28', // industrial desert-gold
    stripeHex: '#0f172a', // matte black tactical contrast
    accentHex: '#facc15', // bright amber beacon bar & warheads
    metalness: 0.52,
    roughness: 0.38,
    hpBase: 98,
    shieldBase: 36,
    cruiseSpeed: 20,
    engageMinM: 45,
    engageMaxM: 85,
    role: 'siege-kite',
  },
  stalker: {
    id: 'stalker',
    displayName: 'VOLT STALKER',
    tag: 'BOSS STALKER',
    scale: 1.38,
    paintHex: '#7c3aed', // iridescent chrome-violet
    stripeHex: '#22d3ee', // electric cyan contrast
    accentHex: '#c084fc', // electric cyan-purple arcs
    metalness: 0.92,
    roughness: 0.14,
    hpBase: 195,
    shieldBase: 92,
    cruiseSpeed: 30,
    engageMinM: 22,
    engageMaxM: 78,
    role: 'volt-dash',
  },
};

// 6 coordinated pack hunters active simultaneously across the city, Marble Dome & F1 Arena
export const ACTIVE_VILLAIN_PACK: VillainClassId[] = [
  'striker',
  'juggernaut',
  'rocketeer',
  'striker',
  'juggernaut',
  'stalker',
];
