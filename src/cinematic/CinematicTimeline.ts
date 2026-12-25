// Pure headless modular 4-Act Cinematic Timeline Foundation (Prompt 1 of 4: Minute 1 = 00:00..01:00)
// Expandable design: Prompt 2 appends ACT_2_SHOTS (120s), Prompt 3 appends ACT_3_SHOTS (180s),
// Prompt 4 appends ACT_4_SHOTS (240s) WITHOUT rewriting Act 1!
// Zero Three.js or DOM imports so unit tests run directly via node:test.

import { MARBLE_DOME, sampleMarbleDomeHeight } from '../engine/arenaLayout';
import { WORLD_ANCHORS } from '../world/WorldAnchors';
import {
  ROCKET_EXTREME_RECOIL_PITCH,
  ROCKET_RELOAD_CYCLE_S,
} from '../engine/rocketLauncher';

export type CinematicWeaponId = 'vulcan' | 'laser' | 'missile' | 'shock';
export type CinematicEnemyClass = 'scout' | 'rammer' | 'rocketeer' | 'stalker';
export type MonumentMode = 'STANDING' | 'REAR_FIRE_CRACKING' | 'SMASH_SHATTER' | 'HIDDEN';

export interface CinematicShotDef {
  id: string;
  actIndex: number; // 1..4
  actRoman: string;
  title: string;
  startS: number;
  endS: number;
  stage: 'monument' | 'city';
}

// ── ACT 1 (00:00.0 - 01:00.0) — 8 Hard-Cut Cinema Shots (Fixed 6-Missile Opening + 4-Module Showcase) ──
export const ACT_1_SHOTS: CinematicShotDef[] = [
  {
    id: 'act1-shot1a-missile-breach',
    actIndex: 1,
    actRoman: 'ACT I',
    title: '6-MISSILE BREACH',
    startS: 0.0,
    endS: 5.8,
    stage: 'monument',
  },
  {
    id: 'act1-shot1b-4module-showcase',
    actIndex: 1,
    actRoman: 'ACT I',
    title: '0.18x ARSENAL ORBIT',
    startS: 5.8,
    endS: 15.2,
    stage: 'monument',
  },
  {
    id: 'act1-shot1c-palace-launch',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'SPEED-BLUR LAUNCH',
    startS: 15.2,
    endS: 18.5,
    stage: 'monument',
  },
  {
    id: 'act1-shot2-marble-dome-drift',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'MARBLE DOME DRIFT',
    startS: 18.5,
    endS: 24.0,
    stage: 'city',
  },
  {
    id: 'act1-shot3-juggernaut-leap',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'JUGGERNAUT LEAP',
    startS: 24.0,
    endS: 34.5,
    stage: 'city',
  },
  {
    id: 'act1-shot4-railgun-assembly',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'CUBOID RAILGUN CHARGE',
    startS: 34.5,
    endS: 44.0,
    stage: 'city',
  },
  {
    id: 'act1-shot5-drift-railgun-blast',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'BLUE VORTEX BLAST',
    startS: 44.0,
    endS: 52.5,
    stage: 'city',
  },
  {
    id: 'act1-shot6-pincer-damage',
    actIndex: 1,
    actRoman: 'ACT I',
    title: 'PINCER AMBUSH',
    startS: 52.5,
    endS: 60.0,
    stage: 'city',
  },
];

// ── ACT 2 (01:00.0 - 02:00.0) — 5 Hard-Cut Comeback Shots ──
export const ACT_2_SHOTS: CinematicShotDef[] = [
  {
    id: 'act2-shot7-cover-drift',
    actIndex: 2,
    actRoman: 'ACT II',
    title: 'MARBLE DOME COVER',
    startS: 60.0,
    endS: 71.0,
    stage: 'city',
  },
  {
    id: 'act2-shot8-evasion-scan',
    actIndex: 2,
    actRoman: 'ACT II',
    title: 'AUTO-REPAIR SCAN',
    startS: 71.0,
    endS: 79.0,
    stage: 'city',
  },
  {
    id: 'act2-shot9-repair-hand',
    actIndex: 2,
    actRoman: 'ACT II',
    title: 'MECHANICAL REPAIR HAND',
    startS: 79.0,
    endS: 96.0,
    stage: 'city',
  },
  {
    id: 'act2-shot10-shocker-pods',
    actIndex: 2,
    actRoman: 'ACT II',
    title: 'MANTIS-RAIL SHOCKERS',
    startS: 96.0,
    endS: 108.0,
    stage: 'city',
  },
  {
    id: 'act2-shot11-lightning-comeback',
    actIndex: 2,
    actRoman: 'ACT II',
    title: 'CHAIN-LIGHTNING COMEBACK',
    startS: 108.0,
    endS: 120.0,
    stage: 'city',
  },
];

// ── ACT 3 (02:00.0 - 03:00.0) — 5 Hard-Cut Rocket Showcase & Building Collapse Shots ──
export const ACT_3_SHOTS: CinematicShotDef[] = [
  {
    id: 'act3-shot12-rocket-deploy',
    actIndex: 3,
    actRoman: 'ACT III',
    title: '6-TUBE BATTERY DEPLOY',
    startS: 120.0,
    endS: 130.0,
    stage: 'city',
  },
  {
    id: 'act3-shot13-rocket-cam-salvo1',
    actIndex: 3,
    actRoman: 'ACT III',
    title: 'ROCKET-CAM SALVO I',
    startS: 130.0,
    endS: 145.0,
    stage: 'city',
  },
  {
    id: 'act3-shot14-drift-barrage',
    actIndex: 3,
    actRoman: 'ACT III',
    title: 'VILLA DRIFT BARRAGE',
    startS: 145.0,
    endS: 155.5,
    stage: 'city',
  },
  {
    id: 'act3-shot15-tower-collapse',
    actIndex: 3,
    actRoman: 'ACT III',
    title: 'SKYSCRAPER COLLAPSE',
    startS: 155.5,
    endS: 167.0,
    stage: 'city',
  },
  {
    id: 'act3-shot16-reload-showcase',
    actIndex: 3,
    actRoman: 'ACT III',
    title: 'ROBOTIC RELOAD SHOWCASE',
    startS: 167.0,
    endS: 180.0,
    stage: 'city',
  },
];

// ── ACT 4 (03:00.0 - 04:00.0) — 7 Hard-Cut Climax Shots (120-Car Swarm, Hood-Cam Forging, Line-Lock Burnout & Loop Seam) ──
export const ACT_4_SHOTS: CinematicShotDef[] = [
  {
    id: 'act4-shot17-f1-exit-sprint',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'F1 EXIT SPRINT',
    startS: 180.0,
    endS: 190.0,
    stage: 'city',
  },
  {
    id: 'act4-shot18-swarm-chase',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: '120-CAR SWARM CHASE',
    startS: 190.0,
    endS: 200.0,
    stage: 'city',
  },
  {
    id: 'act4-shot19-hood-cam-forge',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'MONUMENT FORGING',
    startS: 200.0,
    endS: 211.5,
    stage: 'monument',
  },
  {
    id: 'act4-shot20-dual-threat-frame',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'TRAPPED BOTH SIDES',
    startS: 211.5,
    endS: 218.0,
    stage: 'monument',
  },
  {
    id: 'act4-shot21-line-lock-burnout',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'LINE-LOCK BURNOUT',
    startS: 218.0,
    endS: 226.5,
    stage: 'monument',
  },
  {
    id: 'act4-shot22-arsenal-prelaunch',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'FULL ARSENAL STRIKE',
    startS: 226.5,
    endS: 232.5,
    stage: 'monument',
  },
  {
    id: 'act4-shot23-six-missile-loop',
    actIndex: 4,
    actRoman: 'ACT IV',
    title: 'OVERDRIVE SALVO',
    startS: 232.5,
    endS: 240.0,
    stage: 'monument',
  },
];

// Modular registry: Acts I, II, III & IV (240.0s seamless loop!)
export const CINEMATIC_ACTS: CinematicShotDef[][] = [
  ACT_1_SHOTS,
  ACT_2_SHOTS,
  ACT_3_SHOTS,
  ACT_4_SHOTS,
];

export const ALL_CINEMATIC_SHOTS: CinematicShotDef[] = CINEMATIC_ACTS.flat();

export const TOTAL_CINEMATIC_DURATION: number = ALL_CINEMATIC_SHOTS.reduce(
  (maxEnd, shot) => Math.max(maxEnd, shot.endS),
  0
);

// Single source of truth for floor elevation across Monument Stage & Live City
export function getVerifiedFloorY(x: number, z: number, stage: 'monument' | 'city'): number {
  if (stage === 'monument') return 0.0;
  return sampleMarbleDomeHeight(x, z);
}

export interface CinematicVillainPose {
  id: number;
  enemyClass: CinematicEnemyClass;
  visible: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  scale: number;
  spin: number;
  firing: boolean;
  destroyed: boolean;
}

export interface CinematicVfxEvent {
  key: string;
  kind: 'explosion' | 'sparks' | 'railgun_blast' | 'pillar_shatter' | 'shield_break' | 'muzzle_burst';
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export interface CinematicFrameSample {
  t: number;
  shot: CinematicShotDef;
  shotLocalT: number;
  stage: 'monument' | 'city';
  timeScale: number;
  chapterLabel: string;
  timeFormatted: string;
  monument: {
    mode: MonumentMode;
    crackProgress: number; // 0..1 during REAR_FIRE_CRACKING
    smashElapsed: number; // seconds since smash rupture
    headlightIntensity: number; // 0..1
    assemblyProgress: number; // 0..1 during Shot 19 slab-drop forging
  };
  speedIntensity: number; // 0..1 radial speed-blur intensity
  swarm: {
    visible: boolean;
    leadZ: number;
    firing: boolean;
  };
  lineLock: {
    active: boolean;
    frontSpin: number;
    rearSpin: number;
    brakeGlow: number; // 0..1 glowing red-hot front rotors
    chassisVibe: number; // 0..1 engine tremor
  };
  allSixSalvo: boolean;
  camera: {
    pos: [number, number, number];
    target: [number, number, number];
    fov: number;
    rollRad: number;
    shake: number;
  };
  hero: {
    x: number;
    y: number;
    z: number;
    yaw: number; // heading including explicit drift slip
    pitch: number;
    roll: number;
    speedKmh: number;
    wheelSpin: number;
    steerAngle: number; // explicit counter-steer when drifting
    driftIntensity: number; // 0..1 rear tire smoke density
    nitroActive: boolean;
    headlightsOn: boolean;
    weapon: CinematicWeaponId;
    firing: boolean;
    laserCharge: number; // 0..1
    turretYaw: number;
    turretPitch: number;
    damageLevel: number; // 0..1 battle scorch & hood smoke in Shot 6..9
    headlightFlicker: boolean;
    underglowSurge: number; // 0..1 bright cyan surge after Shot 9 repair
  };
  repair: {
    active: boolean;
    progress: number; // 0..1 overall weld completion
    hatchOpen: number; // 0..1 deck hatch slide
    weldPhase: number; // 0..0.22 unfold, 0.22..0.86 weld sweep, 0.86..1 retract
    chassisScan: number; // 0..1 cyan nose-to-tail scan wave (Shot 8)
    weldingSparks: boolean;
  };
  shockerSlide: {
    slideZ: number; // -0.95..+0.72
    driftBias: number; // -1..+1 near pod extends outward
    farLift: number; // 0..1 far pod elevates over roofline
    firing: boolean;
  };
  lightningBolts: Array<{
    from: [number, number, number];
    to: [number, number, number];
    active: boolean;
  }>;
  villains: CinematicVillainPose[];
  helicopter: {
    visible: boolean;
    x: number;
    y: number;
    z: number;
    yaw: number;
    roll: number;
    rotorAngle: number;
  };
  rockets: {
    ammo: number; // 0..6 remaining rockets
    tubesLoaded: [boolean, boolean, boolean, boolean, boolean, boolean];
    reloading: boolean;
    reloadElapsed: number; // 0..2.4s
    recoilPitch: number; // extreme rear squat pitch kick
    launchedRockets: Array<{
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      active: boolean;
    }>;
    collapseTrigger: boolean; // fires structural topple on COLLAPSE_SHOWCASE_TOWER
    collapseHitPoint: [number, number, number];
  };
  vfxEvents: CinematicVfxEvent[];
  audioCue:
    | 'none'
    | 'title_crack'
    | 'title_smash'
    | 'pillar_hit'
    | 'juggernaut_leap'
    | 'railgun_morph'
    | 'railgun_fire'
    | 'shield_shatter'
    | 'distant_boom'
    | 'repair_servo'
    | 'repair_weld'
    | 'restore_chime'
    | 'v12_rev'
    | 'lightning_strike'
    | 'car_explosion'
    | 'rocket_launch'
    | 'reload_clunk'
    | 'building_groan'
    | 'building_collapse';
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth(v: number): number {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  u: number
): [number, number, number] {
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
}

// Analytical strict downward gravity arc (g = -24.0 u/s^2, bounce damping = 0.32) — zero helium float!
function wreckBallisticY(elapsed: number, v0: number, floorY: number): number {
  if (elapsed <= 0) return floorY;
  const g = 24.0;
  const tFlight1 = (2 * v0) / g;
  if (elapsed <= tFlight1) {
    return floorY + Math.max(0, v0 * elapsed - 0.5 * g * elapsed * elapsed);
  }
  const t2 = elapsed - tFlight1;
  const v1 = v0 * 0.32;
  const tFlight2 = (2 * v1) / g;
  if (t2 <= tFlight2) {
    return floorY + Math.max(0, v1 * t2 - 0.5 * g * t2 * t2);
  }
  return floorY;
}

export function formatTimeMMSS(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getShotAtTime(rawT: number): CinematicShotDef {
  const t = ((rawT % TOTAL_CINEMATIC_DURATION) + TOTAL_CINEMATIC_DURATION) % TOTAL_CINEMATIC_DURATION;
  for (let i = 0; i < ALL_CINEMATIC_SHOTS.length; i++) {
    const s = ALL_CINEMATIC_SHOTS[i];
    if (t >= s.startS && t < s.endS) return s;
  }
  return ALL_CINEMATIC_SHOTS[ALL_CINEMATIC_SHOTS.length - 1];
}

export function getNextShotStartTime(rawT: number): number {
  const cur = getShotAtTime(rawT);
  const idx = ALL_CINEMATIC_SHOTS.findIndex((s) => s.id === cur.id);
  const next = ALL_CINEMATIC_SHOTS[(idx + 1) % ALL_CINEMATIC_SHOTS.length];
  return next.startS;
}

export function getNextActStartTime(rawT: number): number {
  const cur = getShotAtTime(rawT);
  const curActIdx = CINEMATIC_ACTS.findIndex((act) => act[0]?.actIndex === cur.actIndex);
  const nextAct = CINEMATIC_ACTS[(curActIdx + 1) % CINEMATIC_ACTS.length];
  return nextAct[0]?.startS ?? 0;
}

const VILLAIN_CLASSES: CinematicEnemyClass[] = [
  'scout', // 0: Crimson Striker
  'rammer', // 1: Spiked Iron Juggernaut (1.30x)
  'rocketeer', // 2: Amber Siege Rocketeer
  'stalker', // 3: Violet Volt Stalker Boss
  'scout', // 4: Secondary Crimson Striker
  'scout', // 5: Third Crimson Striker
];

export function sampleCinematic(rawT: number): CinematicFrameSample {
  const t = ((rawT % TOTAL_CINEMATIC_DURATION) + TOTAL_CINEMATIC_DURATION) % TOTAL_CINEMATIC_DURATION;
  const shot = getShotAtTime(t);
  const lt = t - shot.startS;
  const dur = Math.max(0.01, shot.endS - shot.startS);
  const u = clamp01(lt / dur);

  let timeScale = 1.0;
  let monumentMode: MonumentMode = shot.stage === 'monument' ? 'STANDING' : 'HIDDEN';
  let crackProgress = 0;
  let smashElapsed = 0;
  let headlightIntensity = 0;
  let assemblyProgress = 1.0;
  let speedIntensity = 0;
  let swarmVisible = false;
  let swarmLeadZ = -180;
  let swarmFiring = false;
  let lineLockActive = false;
  let lineLockFrontSpin = 0;
  let lineLockRearSpin = 0;
  let lineLockBrakeGlow = 0;
  let lineLockChassisVibe = 0;
  let allSixSalvo = false;

  let camPos: [number, number, number] = [0, 1.45, 16.5];
  let camTarget: [number, number, number] = [0, 2.85, 0];
  let camFov = 48;
  let camRoll = 0;
  let camShake = 0;

  let hx = 0;
  let hy = getVerifiedFloorY(0, 0, shot.stage);
  let hz = 0;
  let hYaw = 0;
  let hPitch = 0;
  let hRoll = 0;
  let speedKmh = 180;
  let steerAngle = 0;
  let driftIntensity = 0;
  let nitroActive = false;
  let headlightsOn = true;
  let weapon: CinematicWeaponId = 'vulcan';
  let firing = false;
  let laserCharge = 0;
  let turretYaw = 0;
  let turretPitch = 0;
  let damageLevel = 0;
  let headlightFlicker = false;
  let underglowSurge = 0;

  let repairActive = false;
  let repairProgress = 0;
  let repairHatchOpen = 0;
  let repairWeldPhase = 0;
  let chassisScan = 0;
  let weldingSparks = false;

  let shockerSlideZ = 0.05;
  let shockerDriftBias = 0;
  let shockerFarLift = 0;
  let shockerFiring = false;
  const lightningBolts: Array<{
    from: [number, number, number];
    to: [number, number, number];
    active: boolean;
  }> = [];

  let rocketAmmo = 6;
  let tubesLoaded: [boolean, boolean, boolean, boolean, boolean, boolean] = [true, true, true, true, true, true];
  let rocketReloading = false;
  let rocketReloadElapsed = 0;
  let rocketRecoilPitch = 0;
  const launchedRockets: Array<{ x: number; y: number; z: number; yaw: number; pitch: number; active: boolean }> = [];
  let collapseTrigger = false;
  const collapseHitPoint: [number, number, number] = [
    WORLD_ANCHORS.COLLAPSE_SHOWCASE_TOWER.x + 18,
    5.5,
    WORLD_ANCHORS.COLLAPSE_SHOWCASE_TOWER.z + 28,
  ];

  const vfxEvents: CinematicVfxEvent[] = [];
  let audioCue: CinematicFrameSample['audioCue'] = 'none';

  // Default hidden villain pool
  const villains: CinematicVillainPose[] = VILLAIN_CLASSES.map((enemyClass, i) => ({
    id: i,
    enemyClass,
    visible: false,
    x: 0,
    y: 0,
    z: -120,
    yaw: 0,
    pitch: 0,
    roll: 0,
    scale: enemyClass === 'rammer' ? 1.3 : 1.0,
    spin: t * 14,
    firing: false,
    destroyed: false,
  }));

  // Animated banking helicopter silhouette crossing the golden storm break in Shot 1
  const heli = {
    visible: shot.stage === 'monument',
    x: lerp(-18, 22, smooth(u)),
    y: 12.8 + Math.sin(t * 0.9) * 0.55,
    z: -36,
    yaw: Math.PI * 0.48,
    roll: -0.14,
    rotorAngle: t * 28,
  };

  if (shot.id === 'act1-shot1a-missile-breach') {
    // ── SHOT 1A (00:00.0 - 00:05.8): 6-MISSILE REAR BREACH (NO BULLETS!) ──
    weapon = 'missile';
    monumentMode = 'REAR_FIRE_CRACKING';
    camPos = [0, 1.85, 22.8];
    camTarget = [0, 3.1, 0];
    camFov = 50;
    hx = 0;
    hy = 0;
    hz = lerp(-16.0, -3.5, smooth(u));
    hYaw = 0;
    speedKmh = lerp(120, 210, u);
    headlightIntensity = lerp(0.55, 1.0, u);
    nitroActive = t > 2.2;
    crackProgress = smooth(clamp01(t / 4.8));
    // Exact 6 rear missile strikes at 0.4, 1.1, 1.8, 2.5, 3.2, 4.0s
    const strikeTimes = [0.4, 1.1, 1.8, 2.5, 3.2, 4.0];
    let firedCount = 0;
    for (let i = 0; i < strikeTimes.length; i++) {
      const st = strikeTimes[i];
      if (t >= st) {
        firedCount++;
        const dtS = t - st;
        if (dtS < 0.14) {
          camShake = Math.max(camShake, 0.55 * (1 - dtS / 0.14));
          audioCue = 'title_crack';
        }
        vfxEvents.push({
          key: `s1a-rocket-${i}`,
          kind: 'explosion',
          x: (i % 2 === 0 ? -1 : 1) * (1.2 + (i * 0.7) % 2.4),
          y: 2.1 + (i % 3) * 0.85,
          z: 0.6,
          intensity: 1.35,
        });
      }
      if (t >= st - 0.35 && t < st) {
        const fu = (t - (st - 0.35)) / 0.35;
        launchedRockets.push({
          x: (i % 2 === 0 ? -0.45 : 0.45) * (1 + fu * 2.2),
          y: lerp(1.4, 2.1 + (i % 3) * 0.85, fu),
          z: lerp(hz + 1.0, 0.4, fu),
          yaw: 0,
          pitch: -0.08,
          active: true,
        });
      }
    }
    rocketAmmo = 6 - firedCount;
    tubesLoaded = [
      firedCount <= 0, firedCount <= 1, firedCount <= 2,
      firedCount <= 3, firedCount <= 4, firedCount <= 5,
    ];
    if (t >= 4.4) {
      monumentMode = 'SMASH_SHATTER';
      smashElapsed = t - 4.4;
      audioCue = 'title_smash';
      camShake = smashElapsed < 0.18 ? 0.78 : 0.0;
    }
  } else if (shot.id === 'act1-shot1b-4module-showcase') {
    // ── SHOT 1B (00:05.8 - 00:15.2): 0.18x EXTREME SLOW-MO 360° ORBITAL 4-MODULE SHOWCASE ──
    timeScale = 0.18;
    monumentMode = 'SMASH_SHATTER';
    smashElapsed = t - 4.4;
    hx = 0;
    hy = 0;
    hz = lerp(2.0, 12.0, u);
    hYaw = 0;
    speedKmh = 180;
    headlightIntensity = 1.0;
    nitroActive = true;

    // 360° smooth sweeping orbital camera around the hero car showcasing ALL 4 weapon bays!
    const orbitAngle = u * Math.PI * 2.0 + Math.PI * 0.18;
    const orbitR = 5.4;
    camPos = [hx + Math.sin(orbitAngle) * orbitR, 2.15 + Math.sin(u * Math.PI) * 0.45, hz + Math.cos(orbitAngle) * orbitR];
    camTarget = [hx, 1.05, hz];
    camFov = 44;
    camShake = 0.0;

    if (t < 7.8) {
      // 5.8 - 7.8s: 6-Tube Missile Rack Retract
      weapon = 'missile';
      rocketAmmo = 0;
      tubesLoaded = [false, false, false, false, false, false];
      audioCue = 'repair_servo';
    } else if (t < 9.8) {
      // 7.8 - 9.8s: Twin Vulcan Unfold
      weapon = 'vulcan';
      firing = t > 8.6;
      audioCue = 'v12_rev';
    } else if (t < 12.4) {
      // 9.8 - 12.4s: 48-Part Blue-Helix Cuboid Railgun Morph
      weapon = 'laser';
      laserCharge = lerp(0.15, 1.0, (t - 9.8) / 2.6);
      firing = t > 11.4;
      audioCue = 'railgun_morph';
    } else {
      // 12.4 - 15.2s: Twin 3-DOF Mantis-Rail Flank Shockers
      weapon = 'shock';
      const su = (t - 12.4) / 2.8;
      shockerSlideZ = lerp(-0.85, 0.72, smooth(su));
      shockerDriftBias = Math.sin(su * Math.PI) * 0.55;
      shockerFarLift = Math.sin(su * Math.PI) * 0.4;
      shockerFiring = su > 0.45;
      audioCue = 'lightning_strike';
    }
  } else if (shot.id === 'act1-shot1c-palace-launch') {
    // ── SHOT 1C (00:15.2 - 00:18.5): 1.0x SNAP + RADIAL SPEED-BLUR LAUNCH 245 KM/H INTO PALACE ──
    timeScale = 1.0;
    weapon = 'vulcan';
    monumentMode = 'SMASH_SHATTER';
    smashElapsed = t - 4.4;
    const lu = smooth(u);
    hx = 0;
    hy = 0;
    hz = lerp(12.0, 62.0, lu * lu);
    hYaw = 0;
    speedKmh = lerp(180, 245, lu);
    speedIntensity = lerp(0.28, 0.96, lu);
    nitroActive = true;
    headlightIntensity = 1.0;
    camPos = [hx + 1.8, 1.25, hz - 7.4];
    camTarget = [hx, 1.1, hz + 8.0];
    camFov = lerp(52, 68, lu);
    camShake = 0.0;
    audioCue = 'v12_rev';
  } else if (shot.id === 'act1-shot2-marble-dome-drift') {
    // ── SHOT 2 (00:11.5 - 00:24.0): GRAND CENTRAL PALACE DRIFT (y=2.00) — 3 CRISP HARD CUTS ──
    weapon = 'vulcan';
    const angle = u * Math.PI * 1.9;
    const radius = 34.0;
    hx = Math.cos(angle) * radius;
    hz = Math.sin(angle) * radius;
    hy = getVerifiedFloorY(hx, hz, 'city'); // strictly y = MARBLE_DOME.plinthHeight (2.00)!
    const pathTangentYaw = Math.atan2(-Math.sin(angle), Math.cos(angle));
    const driftSlip = 0.68;
    hYaw = pathTangentYaw + driftSlip;
    steerAngle = -0.44;
    driftIntensity = 1.0;
    hRoll = -0.08;
    turretYaw = -0.68;
    speedKmh = 158;
    nitroActive = t >= 19.2;
    firing = t >= 14.2;

    if (t < 15.0) {
      const rx = Math.cos(hYaw);
      const rz = -Math.sin(hYaw);
      camPos = [hx + rx * 2.75 - Math.sin(hYaw) * 2.8, hy + 0.78, hz + rz * 2.75 - Math.cos(hYaw) * 2.8];
      camTarget = [hx, hy + 0.62, hz];
      camFov = 42;
      camShake = 0.0;
    } else if (t < 19.2) {
      camPos = [hx + Math.cos(hYaw) * 2.4 + Math.sin(hYaw) * 2.1, hy + 2.05, hz - Math.sin(hYaw) * 2.4 + Math.cos(hYaw) * 2.1];
      camTarget = [hx, hy + 1.32, hz];
      camFov = 34;
      camShake = 0.0;
    } else {
      camPos = [Math.cos(angle - 0.55) * 52.0, 14.5, Math.sin(angle - 0.55) * 52.0];
      camTarget = [hx, hy + 1.0, hz];
      camFov = 54;
      camShake = Math.abs(t - 20.6) < 0.14 ? 0.42 : 0.0;
    }
    audioCue = t > 18.8 && t < 22.0 ? 'pillar_hit' : 'none';

    const v0 = villains[0];
    v0.visible = true;
    const va = angle + 0.55;
    v0.x = Math.cos(va) * 40.0;
    v0.z = Math.sin(va) * 40.0;
    const vFloor = getVerifiedFloorY(v0.x, v0.z, 'city');
    v0.y = vFloor;
    if (t > 20.5) {
      const ft = t - 20.5;
      v0.y = wreckBallisticY(ft, 7.6, vFloor);
      v0.roll = ft * 7.8;
      v0.pitch = ft * 4.2;
      v0.destroyed = ft > 0.65;
      vfxEvents.push({
        key: 's2-striker-kill',
        kind: 'explosion',
        x: v0.x,
        y: vFloor + 1.2,
        z: v0.z,
        intensity: 1.45,
      });
    }
    v0.yaw = Math.atan2(hx - v0.x, hz - v0.z);

    if (t > 17.5) {
      vfxEvents.push({ key: 's2-pillar-1', kind: 'pillar_shatter', x: 48, y: 5.5, z: 48, intensity: 1.0 });
    }
    if (t > 21.2) {
      vfxEvents.push({ key: 's2-pillar-2', kind: 'pillar_shatter', x: -48, y: 5.5, z: 48, intensity: 1.0 });
    }
  } else if (shot.id === 'act1-shot3-juggernaut-leap') {
    // ── SHOT 3 (00:24.0 - 00:34.5): SOLID EAST PALACE ARCH RAMP (x=112..134, y=2.0->5.4) ──
    weapon = 'vulcan';
    const rampStart = MARBLE_DOME.eastLaunchRamp.startX;
    const rampEnd = MARBLE_DOME.eastLaunchRamp.startX + MARBLE_DOME.eastLaunchRamp.length;
    const rampTopY = MARBLE_DOME.eastLaunchRamp.endY;

    const v1 = villains[1]; // Spiked Iron Juggernaut 1.30x on cleared East Palace Avenue!
    v1.visible = true;
    v1.scale = 1.3;
    v1.x = lerp(rampEnd + 14, rampEnd + 28, u);
    v1.z = 0;
    v1.y = 0.0;
    v1.yaw = -Math.PI * 0.5;
    v1.firing = true;

    hx = lerp(rampStart - 22, rampEnd + 58, u);
    hz = 0;
    const gAir = 24.0;
    const landX = rampEnd + 44;
    if (hx <= rampEnd) {
      hy = getVerifiedFloorY(hx, hz, 'city');
      hPitch = hx > rampStart ? -0.34 : 0.0;
    } else if (hx < landX) {
      const airU = (hx - rampEnd) / (landX - rampEnd);
      const tFlight = airU * 1.18;
      hy = Math.max(0.0, rampTopY + 9.8 * tFlight - 0.5 * gAir * tFlight * tFlight);
      const vyNow = 9.8 - gAir * tFlight;
      hPitch = Math.max(-0.35, Math.min(0.28, -vyNow * 0.028));
    } else {
      hy = 0.0;
      hPitch = 0.0;
    }
    hYaw = Math.PI * 0.5;
    nitroActive = true;
    firing = u > 0.14 && u < 0.85;
    speedKmh = 218;
    turretYaw = Math.PI;
    turretPitch = hx > rampEnd && hx < landX ? 0.52 : 0;

    if (hx >= rampEnd && hx <= rampEnd + 28) {
      timeScale = 0.28;
      camPos = [v1.x + 1.8, 0.72, 13.8];
      camTarget = [(hx + v1.x) * 0.5, hy * 0.45 + 1.5, 0];
      camFov = 62;
      camShake = 0.0;
      audioCue = 'juggernaut_leap';
      vfxEvents.push({
        key: 's3-roof-sparks',
        kind: 'sparks',
        x: v1.x,
        y: 2.2,
        z: 0,
        intensity: 1.15,
      });
    } else {
      camPos = [hx - 8.8, Math.max(2.6, hy + 1.8), 12.6];
      camTarget = [hx + 2.4, hy + 0.8, hz];
      camFov = 54;
      camShake = hx >= landX - 1 && hx <= landX + 2 ? 0.42 : 0.0;
    }
  } else if (shot.id === 'act1-shot4-railgun-assembly') {
    // ── SHOT 4 (00:34.5 - 00:44.0): STEADY MACRO CUBOID RAILGUN (RED -> YELLOW -> PURPLE -> ELECTRIC BLUE) ──
    weapon = 'laser';
    // Exact tier escalation timings:
    // 34.5..36.8 Red (0.05..0.24) | 36.8..38.5 Yellow (0.28..0.52) | 38.5..40.4 Purple (0.58..0.82) | 40.4..44.0 Electric Blue (0.90..1.0)
    if (t < 36.8) laserCharge = lerp(0.08, 0.24, (t - 34.5) / 2.3);
    else if (t < 38.5) laserCharge = lerp(0.28, 0.52, (t - 36.8) / 1.7);
    else if (t < 40.4) laserCharge = lerp(0.58, 0.82, (t - 38.5) / 1.9);
    else laserCharge = lerp(0.9, 1.0, (t - 40.4) / 3.6);
    firing = t >= 35.5;
    hx = 0;
    hz = lerp(-92, -210, u);
    hy = 0;
    hYaw = Math.PI;
    nitroActive = true;
    speedKmh = 218;
    audioCue = 'railgun_morph';
    // Strictly steady MACRO_WEAPON_CLOSEUP (fov=34, ZERO idle camera wobble!)
    const orbit = lerp(-0.48, 0.48, smooth(u));
    camPos = [hx + Math.sin(orbit) * 3.15, 2.25, hz + Math.cos(orbit) * 3.15];
    camTarget = [hx, 1.38, hz - 0.35];
    camFov = 34;
    camShake = 0.0;
  } else if (shot.id === 'act1-shot5-drift-railgun-blast') {
    // ── SHOT 5 (00:44.0 - 00:52.5): CLEAN CENTER-ROAD 75° DRIFT + TIER 4 THICK BLUE VORTEX BLAST ──
    weapon = 'laser';
    const firePhase = u >= 0.2 && u <= 0.68;
    laserCharge = 1.0; // full Tier 4 Electric Blue Vortex & Swirling Mist!
    firing = firePhase;
    // Cleanly centered down the open avenue (ZERO wall scraping!)
    const recoilShift = firePhase ? Math.sin(clamp01((u - 0.2) / 0.48) * Math.PI) * 1.9 : 0;
    hx = -recoilShift;
    hz = lerp(-122, -152, smooth(u));
    hy = 0;
    const driftSlip = 1.3 * Math.sin(clamp01(u * 1.1) * Math.PI); // crisp ~75° center-road drift!
    hYaw = Math.PI + driftSlip;
    steerAngle = -0.46;
    driftIntensity = 1.0;
    turretYaw = -driftSlip;
    speedKmh = 198;
    nitroActive = firePhase;
    timeScale = firePhase && u < 0.42 ? 0.3 : 1.0;
    camPos = [hx + 10.5, 3.1, hz + 10.2];
    camTarget = [hx - 1.2, 1.2, hz - 9];
    camFov = 54;
    camShake = firePhase && u < 0.26 ? 0.85 : 0.0;
    audioCue = firePhase ? 'railgun_fire' : 'none';

    if (firePhase) {
      vfxEvents.push({
        key: 's5-railgun-trench',
        kind: 'railgun_blast',
        x: hx,
        y: 1.0,
        z: hz - 18,
        intensity: 1.55,
      });
    }

    // Two Strikers violently tossed & falling under STRICT downward gravity g = -24.0!
    [0, 4].forEach((idx, k) => {
      const v = villains[idx];
      v.visible = true;
      const baseX = (k === 0 ? -3.0 : 3.0) + hx * 0.35;
      const baseZ = hz - 18 - k * 4.5;
      v.x = baseX;
      v.z = baseZ;
      v.y = 0;
      if (u > 0.26) {
        const ft = (u - 0.26) * 2.2;
        v.x += (k === 0 ? -1 : 1) * ft * 6.5;
        v.z += ft * 7.2;
        v.y = wreckBallisticY(ft, 8.2, 0);
        v.roll = ft * 9.5 * (k === 0 ? 1 : -1);
        v.pitch = ft * 4.8;
        v.destroyed = ft > 0.6;
        vfxEvents.push({
          key: `s5-flip-${idx}`,
          kind: 'explosion',
          x: baseX,
          y: 2.0,
          z: baseZ,
          intensity: 1.4,
        });
      }
      v.yaw = Math.atan2(hx - v.x, hz - v.z);
    });
  } else if (shot.id === 'act1-shot6-pincer-damage') {
    // ── SHOT 6 (00:52.5 - 01:00.0): PINCER AMBUSH & BATTLE DAMAGE HANDOFF INTO ACT 2 ──
    weapon = 'vulcan';
    const hitWindow = u >= 0.38;
    damageLevel = hitWindow ? smooth((u - 0.38) / 0.38) : 0;
    headlightFlicker = hitWindow;

    const slamShift = hitWindow ? Math.sin(clamp01((u - 0.38) / 0.26) * Math.PI) * 2.4 : 0;
    hx = lerp(1.5, -4.0, smooth(u)) - slamShift;
    hz = lerp(-132, -148, smooth(u));
    hy = 0;
    hYaw = Math.PI + (hitWindow ? -0.82 : 0.12);
    hRoll = hitWindow ? Math.sin((u - 0.38) * 18) * 0.12 * (1 - u * 0.6) : 0;
    steerAngle = hitWindow ? 0.44 : 0;
    driftIntensity = hitWindow ? 1.0 : 0.35;
    firing = u < 0.44;
    speedKmh = hitWindow ? 132 : 168;
    camPos = [hx + 9.2, 2.75, hz + 9.8];
    camTarget = [hx, 1.15, hz - 1.5];
    camFov = hitWindow ? 58 : 54;
    camShake = hitWindow && u < 0.44 ? 0.65 : 0.0;
    audioCue = hitWindow && u < 0.6 ? 'shield_shatter' : 'none';

    const rock = villains[2];
    rock.visible = true;
    rock.x = hx - 11.5;
    rock.z = hz - 7;
    rock.y = 0;
    rock.yaw = Math.atan2(hx - rock.x, hz - rock.z);
    rock.firing = true;

    const stalk = villains[3];
    stalk.visible = true;
    stalk.x = hx + 11.5;
    stalk.z = hz - 5;
    stalk.y = 0;
    stalk.yaw = Math.atan2(hx - stalk.x, hz - stalk.z);
    stalk.firing = true;

    if (hitWindow) {
      vfxEvents.push({ key: 's6-shield-break', kind: 'shield_break', x: hx, y: 1.4, z: hz, intensity: 1.4 });
      vfxEvents.push({ key: 's6-blast-left', kind: 'explosion', x: hx - 2.6, y: 1.5, z: hz - 1.8, intensity: 1.25 });
    }
  } else if (shot.id === 'act2-shot7-cover-drift') {
    // ── SHOT 7 (01:00.0 - 01:11.0): DESPERATE SMOKING 40-DEG DRIFT INTO PALACE COLONNADE COVER (y=2.00) ──
    weapon = 'vulcan';
    damageLevel = 0.92;
    headlightFlicker = true;
    const angle = lerp(0.15, 1.38, smooth(u));
    const radius = 36.0;
    hx = Math.cos(angle) * radius;
    hz = Math.sin(angle) * radius;
    hy = getVerifiedFloorY(hx, hz, 'city'); // strictly y = 2.00!
    const pathYaw = Math.atan2(-Math.sin(angle), Math.cos(angle));
    hYaw = pathYaw + 0.70;
    steerAngle = -0.45;
    driftIntensity = 1.0;
    hRoll = -0.09;
    speedKmh = lerp(142, 64, smooth(u));
    camPos = [hx + 12.5, hy + 4.8, hz + 11.5];
    camTarget = [hx, hy + 1.05, hz];
    camFov = 56;
    camShake = 0.0;
    audioCue = u > 0.35 && u < 0.75 ? 'distant_boom' : 'none';

    const rock = villains[2];
    rock.visible = true;
    rock.x = Math.cos(angle - 0.65) * 52.0;
    rock.z = Math.sin(angle - 0.65) * 52.0;
    rock.y = getVerifiedFloorY(rock.x, rock.z, 'city');
    rock.yaw = Math.atan2(hx - rock.x, hz - rock.z);
    rock.firing = true;

    const stalk = villains[3];
    stalk.visible = true;
    stalk.x = Math.cos(angle - 0.95) * 48.0;
    stalk.z = Math.sin(angle - 0.95) * 48.0;
    stalk.y = getVerifiedFloorY(stalk.x, stalk.z, 'city');
    stalk.yaw = Math.atan2(hx - stalk.x, hz - stalk.z);
    stalk.firing = true;

    if (u > 0.25) {
      vfxEvents.push({ key: 's7-pillar-a', kind: 'pillar_shatter', x: 58, y: 5.5, z: 24, intensity: 1.05 });
    }
    if (u > 0.6) {
      vfxEvents.push({ key: 's7-pillar-b', kind: 'explosion', x: 46, y: 5.0, z: 46, intensity: 1.1 });
    }
  } else if (shot.id === 'act2-shot8-evasion-scan') {
    // ── SHOT 8 (01:11.0 - 01:19.0): 5s EVASION TENSION & CYAN AUTO-REPAIR SCAN WAVE (t>=77s) ──
    weapon = 'vulcan';
    damageLevel = 0.95;
    headlightFlicker = t < 77.0;
    hx = WORLD_ANCHORS.PALACE_COLONNADE_COVER.x;
    hz = WORLD_ANCHORS.PALACE_COLONNADE_COVER.z;
    hy = WORLD_ANCHORS.PALACE_COLONNADE_COVER.y; // exact 2.00m palace floor!
    hYaw = WORLD_ANCHORS.PALACE_COLONNADE_COVER.yaw;
    speedKmh = 0;
    driftIntensity = 0;
    const orbit = lerp(-0.65, 0.45, smooth(u));
    camPos = [hx + Math.sin(orbit) * 6.8, hy + 1.18, hz + Math.cos(orbit) * 6.8];
    camTarget = [hx, hy + 0.95, hz];
    camFov = 46;
    camShake = 0.0;
    audioCue = t >= 76.5 ? 'repair_servo' : 'distant_boom';

    if (t >= 77.0) {
      chassisScan = clamp01((t - 77.0) / 2.0);
    }

    const rock = villains[2];
    rock.visible = true;
    rock.x = lerp(-24, -10, u);
    rock.z = 38.0;
    rock.y = getVerifiedFloorY(rock.x, rock.z, 'city');
    rock.yaw = Math.PI * 0.45;
  } else if (shot.id === 'act2-shot9-repair-hand') {
    // ── SHOT 9 (01:19.0 - 01:36.0): MECHANICAL REPAIR HAND MACRO SHOWCASE ──
    weapon = 'vulcan';
    hx = WORLD_ANCHORS.PALACE_COLONNADE_COVER.x;
    hz = WORLD_ANCHORS.PALACE_COLONNADE_COVER.z;
    hy = WORLD_ANCHORS.PALACE_COLONNADE_COVER.y; // exact 2.00m palace floor!
    hYaw = WORLD_ANCHORS.PALACE_COLONNADE_COVER.yaw;
    speedKmh = 0;
    repairActive = true;

    if (t < 84.0) {
      const bu = clamp01((t - 79.0) / 5.0);
      repairHatchOpen = smooth(clamp01(bu / 0.35));
      repairWeldPhase = bu * 0.22;
      repairProgress = 0;
      damageLevel = 0.95;
      headlightFlicker = true;
      camPos = lerp3([hx - 3.6, hy + 2.35, hz + 3.2], [hx - 2.6, hy + 2.15, hz + 2.6], smooth(bu));
      camTarget = [hx - 0.3, hy + 1.12, hz - 0.35];
      camFov = 42;
      audioCue = 'repair_servo';
    } else if (t < 91.5) {
      const bu = clamp01((t - 84.0) / 7.5);
      repairHatchOpen = 1.0;
      repairWeldPhase = 0.22 + bu * 0.64;
      repairProgress = bu;
      damageLevel = 0.95 * (1 - bu);
      headlightFlicker = bu < 0.72;
      weldingSparks = true;
      const orb = lerp(-0.3, 0.75, smooth(bu));
      camPos = [hx - 3.3 + Math.sin(orb) * 1.1, hy + 2.45, hz + 3.0 - Math.cos(orb) * 0.5];
      camTarget = [hx - 0.1, hy + 1.15, hz + lerp(-0.1, 0.65, bu)];
      camFov = 42;
      camShake = 0.0;
      audioCue = 'repair_weld';
    } else {
      const bu = clamp01((t - 91.5) / 4.5);
      repairWeldPhase = 0.86 + bu * 0.14;
      repairHatchOpen = 1.0 - smooth(clamp01((bu - 0.45) / 0.45));
      repairProgress = 1.0;
      damageLevel = 0;
      headlightFlicker = false;
      underglowSurge = smooth(clamp01((bu - 0.3) / 0.55));
      camPos = lerp3([hx - 2.3, hy + 1.95, hz + 3.2], [hx + 3.2, hy + 1.35, hz + 4.9], smooth(bu));
      camTarget = [hx, hy + 0.9, hz + 0.4];
      camFov = lerp(42, 50, smooth(bu));
      audioCue = bu < 0.5 ? 'restore_chime' : 'v12_rev';
    }
  } else if (shot.id === 'act2-shot10-shocker-pods') {
    // ── SHOT 10 (01:36.0 - 01:48.0): 215 KM/H & 3-DOF MANTIS-RAIL SHOCKER PODS ──
    weapon = 'shock';
    damageLevel = 0;
    headlightFlicker = false;
    underglowSurge = 1.0;
    nitroActive = true;
    speedKmh = 215;
    hx = lerp(-3.5, 5.5, smooth(Math.sin(u * Math.PI)));
    hz = lerp(-60, -210, u);
    hy = 0;
    const isDrifting = u > 0.48;
    const driftSlip = isDrifting ? Math.sin(clamp01((u - 0.48) / 0.52) * Math.PI) * 0.62 : 0;
    hYaw = Math.PI + driftSlip;
    steerAngle = isDrifting ? -0.38 : 0;
    driftIntensity = isDrifting ? 0.95 : 0;

    shockerSlideZ = u < 0.36 ? lerp(0.05, 0.72, smooth(u / 0.36)) : u < 0.68 ? lerp(0.72, -0.95, smooth((u - 0.36) / 0.32)) : lerp(-0.95, 0.35, smooth((u - 0.68) / 0.32));
    shockerDriftBias = isDrifting ? smooth(clamp01((u - 0.48) / 0.25)) : 0;
    shockerFarLift = isDrifting ? smooth(clamp01((u - 0.5) / 0.25)) : 0;
    shockerFiring = false;

    const sideOff = 4.6;
    camPos = [hx + sideOff, 1.58 + shockerFarLift * 0.35, hz + 0.75];
    camTarget = [hx, 0.88, hz - 0.15];
    camFov = 48;
    camShake = 0.0;
    audioCue = 'none';
  } else if (shot.id === 'act2-shot11-lightning-comeback') {
    // ── SHOT 11 (01:48.0 - 02:00.0): TWIN CHAIN-LIGHTNING COMEBACK & EXPANDED F1 ARENA SKY-JUMP ──
    weapon = 'shock';
    damageLevel = 0;
    underglowSurge = 1.0;
    nitroActive = true;
    shockerSlideZ = 0.52;
    shockerDriftBias = 0.35;
    shockerFarLift = 0.45;

    const jumpPhase = t >= 114.0;
    shockerFiring = t < 114.0;
    const f1X = WORLD_ANCHORS.F1_ARENA_ENTRY.x;
    const f1Z = WORLD_ANCHORS.F1_ARENA_ENTRY.z;

    if (!jumpPhase) {
      const pu = clamp01((t - 108.0) / 6.0);
      hx = f1X;
      hz = lerp(f1Z - 48, f1Z - 12, pu);
      hy = 0;
      hYaw = 0;
      speedKmh = 212;
      camPos = [hx - 10.5, 4.4, hz - 11.5];
      camTarget = [hx, 1.35, hz + 14];
      camFov = 58;
      camShake = pu > 0.32 && pu < 0.42 ? 0.35 : 0.0;
      audioCue = 'lightning_strike';

      const targets: Array<[number, number, number]> = [
        [hx - 6.5, 1.1, hz + 16],
        [hx + 6.5, 1.1, hz + 18],
        [hx, 1.1, hz + 24],
      ];
      [0, 4, 5].forEach((vid, k) => {
        const v = villains[vid];
        v.visible = true;
        v.x = targets[k][0];
        v.z = targets[k][2];
        const ft = (pu - 0.32 - k * 0.1) * 3.0;
        v.y = ft > 0 ? wreckBallisticY(ft, 7.2 + k * 0.5, 0) : 0;
        v.roll = ft > 0 ? ft * 8.2 * (k % 2 === 0 ? 1 : -1) : 0;
        v.pitch = ft > 0 ? ft * 4.5 : 0;
        v.destroyed = ft > 0.65;
        v.yaw = Math.atan2(hx - v.x, hz - v.z);
        if (ft > 0.1) {
          vfxEvents.push({
            key: `s11-zap-boom-${vid}`,
            kind: 'explosion',
            x: v.x,
            y: Math.max(1.2, v.y + 0.8),
            z: v.z,
            intensity: 1.3,
          });
        }
      });
      lightningBolts.push(
        { from: [hx + 1.1, hy + 0.9, hz + 0.4], to: [villains[0].x, villains[0].y + 1.0, villains[0].z], active: true },
        { from: [hx - 1.1, hy + 0.9, hz + 0.4], to: [villains[4].x, villains[4].y + 1.0, villains[4].z], active: true },
        { from: [villains[0].x, villains[0].y + 1.0, villains[0].z], to: [villains[5].x, villains[5].y + 1.0, villains[5].z], active: pu > 0.15 }
      );
    } else {
      const ju = clamp01((t - 114.0) / 6.0);
      hx = f1X;
      hz = lerp(f1Z - 12, f1Z + 48, ju);
      const inAir = t < 118.0;
      const airT = t - 114.0;
      hy = inAir ? Math.max(0, 1.4 + 14.5 * airT - 0.5 * 8.4 * airT * airT) : 0;
      hYaw = 0;
      hPitch = inAir ? -Math.max(-0.28, Math.min(0.28, (14.5 - 8.4 * airT) * 0.02)) : 0;
      speedKmh = inAir ? 225 : 178;
      timeScale = t > 115.2 && t < 116.8 ? 0.42 : 1.0;
      camPos = [hx - 15.5, Math.max(3.2, hy * 0.55 + 3.0), hz + 3.0];
      camTarget = [hx, Math.max(2.0, hy * 0.5 + 1.6), hz + 6.0];
      camFov = inAir ? 62 : 56;
      camShake = t >= 117.9 && t < 118.18 ? 0.55 : 0.0;
      audioCue = t >= 117.9 ? 'car_explosion' : 'none';

      const w0 = villains[0];
      w0.visible = true;
      w0.x = f1X;
      w0.z = f1Z + 28;
      w0.y = 0;
      w0.roll = Math.PI * 0.9;
      w0.destroyed = true;

      const jug = villains[1];
      jug.visible = true;
      jug.scale = 1.3;
      jug.x = f1X - 4;
      jug.z = f1Z + 66;
      jug.y = 0;
      jug.yaw = Math.PI;
      jug.firing = true;

      const rkt = villains[2];
      rkt.visible = true;
      rkt.x = f1X + 4;
      rkt.z = f1Z + 66;
      rkt.y = 0;
      rkt.yaw = Math.PI;
      rkt.firing = true;

      if (t >= 117.9) {
        vfxEvents.push({ key: 's11-land-sparks', kind: 'sparks', x: hx, y: 0.4, z: hz, intensity: 1.4 });
      }
    }
  } else if (shot.id === 'act3-shot12-rocket-deploy') {
    // ── SHOT 12 (02:00.0 - 02:10.0): REAR HATCH 55° & 180° 6-TUBE LAUNCHER DEPLOYMENT ──
    weapon = 'missile';
    rocketAmmo = 6;
    tubesLoaded = [true, true, true, true, true, true];
    hx = lerp(155, 250, smooth(u));
    hz = 0;
    hy = 0;
    hYaw = Math.PI * 0.5;
    speedKmh = lerp(138, 195, u);
    nitroActive = u > 0.65;
    underglowSurge = 0.85;
    // Steady heroic rear-3/4 macro showing 55° rear deck hatch opening + 180° battery flip revealing 6 crimson rockets!
    const orb = lerp(-0.52, 0.42, smooth(u));
    camPos = [hx - 4.2 + Math.sin(orb) * 1.4, 2.25, hz + Math.cos(orb) * 3.4];
    camTarget = [hx - 0.6, 1.38, hz];
    camFov = 38;
    camShake = 0.0;
    audioCue = u > 0.15 && u < 0.35 ? 'repair_servo' : 'none';
  } else if (shot.id === 'act3-shot13-rocket-cam-salvo1') {
    // ── SHOT 13 (02:10.0 - 02:25.0): SALVO 1 (Tubes 0&1), EXTREME SQUAT, ROCKET-CAM & 0.30x JUGGERNAUT WRECK ──
    weapon = 'missile';
    const fireT = 132.2;
    const hitT = 139.2;
    const hasFired = t >= fireT;
    const hasHit = t >= hitT;
    rocketAmmo = hasFired ? 4 : 6;
    tubesLoaded = [!hasFired, !hasFired, true, true, true, true];

    hx = lerp(230, 310, u);
    hz = 0;
    hy = 0;
    hYaw = Math.PI * 0.5;
    speedKmh = 204;
    nitroActive = true;

    const jug = villains[1];
    jug.visible = true;
    jug.scale = 1.3;
    jug.x = 342;
    jug.z = 0;
    jug.y = 0;
    jug.yaw = -Math.PI * 0.5;

    if (!hasFired) {
      // Launch wind-up rear-side frame
      camPos = [hx - 6.0, 2.4, 5.2];
      camTarget = [hx + 1.8, 1.35, 0];
      camFov = 48;
      camShake = 0.0;
    } else if (!hasHit) {
      const fElapsed = t - fireT;
      const fu = clamp01(fElapsed / (hitT - fireT));
      const rx = lerp(hx, jug.x, fu);
      const ry = 1.55 + Math.sin(fu * Math.PI) * 3.8;
      launchedRockets.push(
        { x: rx, y: ry + 0.25, z: -0.45, yaw: Math.PI * 0.5, pitch: -0.05, active: true },
        { x: rx, y: ry - 0.15, z: 0.45, yaw: Math.PI * 0.5, pitch: -0.05, active: true }
      );
      if (fElapsed < 0.35) {
        rocketRecoilPitch = ROCKET_EXTREME_RECOIL_PITCH * (1 - fElapsed / 0.35);
        camShake = 0.65 * (1 - fElapsed / 0.35);
        audioCue = 'rocket_launch';
      } else {
        camShake = 0.0;
      }
      // Dynamic Rocket-Cam riding right alongside the twin spinning rockets!
      camPos = [rx - 3.6, ry + 0.85, 3.8];
      camTarget = [rx + 6.0, lerp(ry, 1.2, fu), 0];
      camFov = 58;
    } else {
      const ft = t - hitT;
      timeScale = ft < 2.2 ? 0.30 : 1.0;
      jug.y = wreckBallisticY(ft, 9.2, 0);
      jug.roll = ft * 8.4;
      jug.pitch = ft * 4.6;
      jug.destroyed = ft > 0.7;
      camPos = [jug.x - 10.5, 4.2, 12.8];
      camTarget = [jug.x, Math.max(1.2, jug.y + 1.0), 0];
      camFov = 54;
      camShake = ft < 0.18 ? 0.72 : 0.0;
      audioCue = ft < 0.3 ? 'car_explosion' : 'none';
      vfxEvents.push({ key: 's13-jug-boom', kind: 'explosion', x: jug.x, y: 1.8, z: 0, intensity: 1.65 });
    }
  } else if (shot.id === 'act3-shot14-drift-barrage') {
    // ── SHOT 14 (02:25.0 - 02:35.5): SALVO 2 (Tubes 2&3) 40° DRIFT BARRAGE ON LUXURY VILLA BOULEVARD ──
    weapon = 'missile';
    const fireT = 148.5;
    const hitT = 152.0;
    const hasFired = t >= fireT;
    const hasHit = t >= hitT;
    rocketAmmo = hasFired ? 2 : 4;
    tubesLoaded = [false, false, !hasFired, !hasFired, true, true];

    const vzBase = WORLD_ANCHORS.VILLA_BOULEVARD.z;
    hx = lerp(-380, -250, smooth(u));
    hz = vzBase + Math.sin(u * Math.PI) * 10.0;
    hy = 0;
    hYaw = Math.PI * 0.5 + 0.68; // dramatic 40° drift past turquoise villa pools!
    steerAngle = -0.44;
    driftIntensity = 1.0;
    hRoll = -0.09;
    speedKmh = 186;
    nitroActive = true;

    const sA = villains[0];
    const sB = villains[4];
    sA.visible = true; sA.x = -268; sA.z = vzBase - 9; sA.y = 0; sA.yaw = -Math.PI * 0.45;
    sB.visible = true; sB.x = -256; sB.z = vzBase + 11; sB.y = 0; sB.yaw = -Math.PI * 0.55;

    if (hasFired && !hasHit) {
      const fu = clamp01((t - fireT) / (hitT - fireT));
      launchedRockets.push(
        { x: lerp(hx, sA.x, fu), y: 1.8 + Math.sin(fu * Math.PI) * 2.2, z: lerp(hz, sA.z, fu), yaw: Math.PI * 0.45, pitch: 0, active: true },
        { x: lerp(hx, sB.x, fu), y: 1.8 + Math.sin(fu * Math.PI) * 2.2, z: lerp(hz, sB.z, fu), yaw: Math.PI * 0.55, pitch: 0, active: true }
      );
      if (t - fireT < 0.32) {
        rocketRecoilPitch = ROCKET_EXTREME_RECOIL_PITCH * (1 - (t - fireT) / 0.32);
        camShake = 0.58;
        audioCue = 'rocket_launch';
      }
    }
    if (hasHit) {
      const ft = t - hitT;
      sA.y = wreckBallisticY(ft, 7.8, 0); sA.roll = ft * 9.0; sA.destroyed = ft > 0.55;
      sB.y = wreckBallisticY(ft, 8.2, 0); sB.roll = -ft * 8.6; sB.destroyed = ft > 0.55;
      vfxEvents.push({ key: 's14-boom-a', kind: 'explosion', x: sA.x, y: 1.6, z: sA.z, intensity: 1.45 });
      vfxEvents.push({ key: 's14-boom-b', kind: 'explosion', x: sB.x, y: 1.6, z: sB.z, intensity: 1.45 });
      audioCue = ft < 0.25 ? 'car_explosion' : 'none';
    }
    camPos = [hx - 10.5, 4.6, hz + 14.5];
    camTarget = [hx + 10.0, 1.3, hz];
    camFov = 54;
  } else if (shot.id === 'act3-shot15-tower-collapse') {
    // ── SHOT 15 (02:35.5 - 02:47.0): SALVO 3 (Tubes 4&5) TOPPLING SKYSCRAPER + DEBRIS RAMP BOOST ──
    weapon = 'missile';
    const fireT = 157.8;
    const hitT = 160.2;
    const hasFired = t >= fireT;
    const hasHit = t >= hitT;
    rocketAmmo = hasFired ? 0 : 2;
    tubesLoaded = [false, false, false, false, !hasFired, !hasFired];

    const tower = WORLD_ANCHORS.COLLAPSE_SHOWCASE_TOWER;
    hx = lerp(310, 442, u);
    hz = 0;
    // Hero catches subtle ramp hop past concrete rubble slab after tower collapses!
    const hopU = t > 163.4 && t < 165.4 ? (t - 163.4) / 2.0 : 0;
    hy = hopU > 0 ? Math.sin(hopU * Math.PI) * 3.8 : 0;
    hPitch = hopU > 0 ? -Math.cos(hopU * Math.PI) * 0.24 : 0;
    hYaw = Math.PI * 0.5;
    speedKmh = 222;
    nitroActive = t > 162.4;

    const rkt = villains[2];
    rkt.visible = true;
    rkt.x = tower.x + 8;
    rkt.z = -18;
    rkt.y = 0;
    rkt.yaw = 0;
    rkt.destroyed = t > 162.2;

    if (hasFired && !hasHit) {
      const fu = clamp01((t - fireT) / (hitT - fireT));
      launchedRockets.push(
        { x: lerp(hx, tower.x, fu), y: lerp(1.8, 6.2, fu), z: lerp(0, tower.z + 24, fu), yaw: Math.PI, pitch: 0.08, active: true },
        { x: lerp(hx + 1.2, tower.x + 12, fu), y: lerp(1.8, 5.4, fu), z: lerp(0, tower.z + 24, fu), yaw: Math.PI, pitch: 0.08, active: true }
      );
      if (t - fireT < 0.3) {
        rocketRecoilPitch = ROCKET_EXTREME_RECOIL_PITCH * (1 - (t - fireT) / 0.3);
        audioCue = 'rocket_launch';
      }
    }
    if (hasHit) {
      collapseTrigger = true;
      const dtHit = t - hitT;
      audioCue = dtHit < 0.7 ? 'building_groan' : dtHit < 1.3 ? 'building_collapse' : 'none';
      vfxEvents.push({ key: 's15-tower-base', kind: 'explosion', x: tower.x + 12, y: 6.0, z: tower.z + 24, intensity: 1.8 });
      camShake = dtHit < 0.35 ? 0.72 : 0.0;
    }
    // Wide epic dramatic angle framing hero highway + collapsing 96u skyscraper!
    camPos = [hx - 14.0, 9.5, 42.0];
    camTarget = [lerp(hx, tower.x, 0.52), 18.0, lerp(0, tower.z, 0.55)];
    camFov = 58;
  } else if (shot.id === 'act3-shot16-reload-showcase') {
    // ── SHOT 16 (02:47.0 - 03:00.0): STEADY REAR-BAY MACRO — 3-CYCLE ROBOTIC RELOAD ARM SHOWCASE ──
    weapon = 'missile';
    const reloadStartT = 168.0;
    const cycle1End = reloadStartT + ROCKET_RELOAD_CYCLE_S;
    const cycle2End = reloadStartT + ROCKET_RELOAD_CYCLE_S * 2;
    const cycle3End = reloadStartT + ROCKET_RELOAD_CYCLE_S * 3;
    const totalRelElapsed = Math.max(0, t - reloadStartT);
    // Slowed cinematic spacing across 168..178s so every pair ramming CLUNK! reads crisply
    let armReloadElapsed = 0;
    if (t >= reloadStartT && t < 178.0) {
      rocketReloading = true;
      // Map 168..178s (10s) onto 3×0.8s (2.4s) reload cycles evenly!
      if (t < 171.33) armReloadElapsed = ((t - 168.0) / 3.33) * ROCKET_RELOAD_CYCLE_S;
      else if (t < 174.66) armReloadElapsed = ROCKET_RELOAD_CYCLE_S + ((t - 171.33) / 3.33) * ROCKET_RELOAD_CYCLE_S;
      else armReloadElapsed = ROCKET_RELOAD_CYCLE_S * 2 + ((t - 174.66) / 3.34) * ROCKET_RELOAD_CYCLE_S;
      rocketReloadElapsed = armReloadElapsed;
    } else {
      rocketReloading = false;
      rocketReloadElapsed = 0;
    }
    const p0Done = t >= 170.7;
    const p1Done = t >= 174.0;
    const p2Done = t >= 177.4;
    tubesLoaded = [p0Done, p0Done, p1Done, p1Done, p2Done, p2Done];
    rocketAmmo = (p0Done ? 2 : 0) + (p1Done ? 2 : 0) + (p2Done ? 2 : 0);

    const clunkA = Math.abs(t - 170.7) < 0.08;
    const clunkB = Math.abs(t - 174.0) < 0.08;
    const clunkC = Math.abs(t - 177.4) < 0.08;
    if (clunkA || clunkB || clunkC) {
      audioCue = 'reload_clunk';
      camShake = 0.08;
    } else if (t >= 178.2) {
      audioCue = 'v12_rev';
    }
    void cycle1End; void cycle2End; void cycle3End; void totalRelElapsed;

    const launchU = clamp01((t - 178.2) / 1.8);
    hx = lerp(460, 560, launchU * launchU);
    hz = lerp(0, 120, launchU * launchU);
    hy = 0;
    hYaw = lerp(Math.PI * 0.5, 0.35, launchU);
    speedKmh = t < 178.2 ? 0 : lerp(40, 240, launchU);
    nitroActive = t >= 178.2;
    underglowSurge = 1.0;

    // Steady macro rear-bay close-up (zero wobble!) pulling back into V12 launch toward F1 Stunt Arena
    camPos = t < 178.2
      ? [hx - 2.65, 1.88, hz + 1.45]
      : lerp3([hx - 2.65, 1.88, hz + 1.45], [hx - 9.2, 3.8, hz - 9.0], smooth(launchU));
    camTarget = [hx - 1.05, 1.32, hz];
    camFov = lerp(34, 54, smooth(launchU));
  } else if (shot.id === 'act4-shot17-f1-exit-sprint') {
    // ── SHOT 17 (03:00.0 - 03:10.0): F1 ARENA EXIT & SPEED-BLUR SPRINT (265 KM/H) ──
    weapon = 'vulcan';
    const f1X = WORLD_ANCHORS.F1_ARENA_ENTRY.x;
    const f1Z = WORLD_ANCHORS.F1_ARENA_ENTRY.z;
    hx = lerp(f1X, 0, smooth(u));
    hz = lerp(f1Z + 40, -180, u);
    hy = 0;
    hYaw = Math.atan2(-hx, -180 - hz);
    speedKmh = lerp(215, 265, smooth(u));
    speedIntensity = lerp(0.55, 1.0, smooth(u));
    nitroActive = true;
    underglowSurge = 0.9;
    camPos = [hx + 2.4, 1.45, hz - 8.2];
    camTarget = [hx, 1.1, hz + 16];
    camFov = lerp(58, 70, smooth(u));
    camShake = 0.0;
    audioCue = 'v12_rev';
  } else if (shot.id === 'act4-shot18-swarm-chase') {
    // ── SHOT 18 (03:10.0 - 03:20.0): 120+ ENEMY CAR SWARM CHASING & FIRING BEHIND HERO ──
    weapon = 'vulcan';
    hx = Math.sin(u * Math.PI * 2) * 2.5;
    hz = lerp(-180, -42, u);
    hy = 0;
    hYaw = Math.cos(u * Math.PI * 2) * 0.08;
    speedKmh = 258;
    speedIntensity = 0.88;
    nitroActive = true;
    swarmVisible = true;
    swarmLeadZ = hz - 24;
    swarmFiring = true;
    // Dramatic wide reverse-hero angle looking past hero spoiler straight down 6 lanes of crimson headlights!
    camPos = [hx + 4.8, 3.6, hz + 13.5];
    camTarget = [hx, 1.2, hz - 32];
    camFov = 58;
    camShake = Math.sin(t * 2.1) > 0.92 ? 0.25 : 0.0;
    audioCue = 'distant_boom';
  } else if (shot.id === 'act4-shot19-hood-cam-forge') {
    // ── SHOT 19 (03:20.0 - 03:31.5): STRICT CAR-PERSPECTIVE HOOD-CAM TILT & MONUMENT FORGING (0.35x) ──
    weapon = 'vulcan';
    monumentMode = 'STANDING';
    hx = 0;
    hy = 0;
    hz = lerp(-62, -32, smooth(u));
    hYaw = 0;
    speedKmh = lerp(240, 165, smooth(u));
    speedIntensity = lerp(0.75, 0.25, smooth(u));
    swarmVisible = true;
    swarmLeadZ = hz - 22;
    swarmFiring = true;

    // 202.0..204.5s: Sharp hood-cam upward pitch tilt (0° -> +36°) watching slabs fall from the sky!
    const tiltU = smooth(clamp01((t - 202.0) / 2.5));
    const tiltRad = tiltU * (36 * Math.PI) / 180;
    // 204.5..211.5s: 0.35x extreme slow-mo slabs & steel frames forging APEX CAR WAR roadblock!
    if (t >= 204.5) {
      timeScale = 0.35;
      assemblyProgress = smooth(clamp01((t - 204.5) / 7.0));
      audioCue = 'building_collapse';
    } else {
      assemblyProgress = 0.02;
    }
    camPos = [hx, 1.38, hz + 1.15];
    camTarget = [
      hx,
      1.38 + Math.sin(tiltRad) * 28.0,
      hz + 1.15 + Math.cos(tiltRad) * 28.0,
    ];
    camFov = 56;
    camShake = t > 205.0 && Math.sin(t * 9) > 0.85 ? 0.32 : 0.0;
  } else if (shot.id === 'act4-shot20-dual-threat-frame') {
    // ── SHOT 20 (03:31.5 - 03:38.0): EMERGENCY BRAKE + BOTH-THREATS WIDE HERO FRAMING ──
    timeScale = 1.0;
    weapon = 'vulcan';
    monumentMode = 'STANDING';
    assemblyProgress = 1.0;
    hx = 0;
    hy = 0;
    hz = lerp(-32, -26, smooth(u));
    hYaw = 0;
    speedKmh = lerp(165, 0, smooth(u));
    driftIntensity = u < 0.7 ? 0.85 : 0.15;
    swarmVisible = true;
    swarmLeadZ = -48 + smooth(u) * 8;
    swarmFiring = true;
    // Wide sweeping side-hero frame catching 120+ crimson swarm cars behind AND APEX CAR WAR monument ahead!
    camPos = [24.0, 5.8, -28.0];
    camTarget = [0, 2.0, -24.0];
    camFov = 64;
    camShake = 0.0;
  } else if (shot.id === 'act4-shot21-line-lock-burnout') {
    // ── SHOT 21 (03:38.0 - 03:46.5): FRONT-BRAKE LINE-LOCK BURNOUT (front=0, red rotors, rear=+95 rad/s!) ──
    weapon = 'vulcan';
    monumentMode = 'STANDING';
    assemblyProgress = 1.0;
    hx = 0;
    hy = 0;
    hz = -26.0;
    hYaw = 0;
    speedKmh = 0;
    driftIntensity = 1.0;
    lineLockActive = true;
    lineLockFrontSpin = 0.0;
    lineLockRearSpin = t * 95.0;
    lineLockBrakeGlow = smooth(clamp01(lt / 2.2));
    lineLockChassisVibe = 0.65 + 0.35 * smooth(clamp01(lt / 3.5));
    nitroActive = t >= 223.5; // Blue Boost ignites at 223.5s!
    swarmVisible = true;
    swarmLeadZ = -40;
    swarmFiring = true;
    // Low front-quarter wheel close-up showing locked glowing red-hot front rotors & billowing rear tire smoke!
    const orb = lerp(-0.35, 0.32, smooth(u));
    camPos = [2.9 + Math.sin(orb) * 0.9, 0.72, -24.0 + Math.cos(orb) * 1.4];
    camTarget = [0.2, 0.56, -26.1];
    camFov = 42;
    camShake = 0.0;
    audioCue = 'v12_rev';
  } else if (shot.id === 'act4-shot22-arsenal-prelaunch') {
    // ── SHOT 22 (03:46.5 - 03:52.5): FULL ARSENAL PRE-LAUNCH (Blue Vortex Laser + Twin Flank Shockers!) ──
    monumentMode = 'REAR_FIRE_CRACKING';
    assemblyProgress = 1.0;
    crackProgress = lerp(0.05, 0.48, smooth(u));
    hx = 0;
    hy = 0;
    hz = -26.0;
    hYaw = 0;
    speedKmh = 0;
    nitroActive = true;
    swarmVisible = true;
    swarmLeadZ = -39;
    swarmFiring = true;
    if (u < 0.55) {
      weapon = 'laser';
      laserCharge = 1.0;
      firing = true;
      audioCue = 'railgun_fire';
    } else {
      weapon = 'shock';
      shockerSlideZ = 0.68;
      shockerFiring = true;
      audioCue = 'lightning_strike';
      lightningBolts.push(
        { from: [1.2, 0.9, hz - 0.5], to: [-3.5, 0.9, swarmLeadZ + 2], active: true },
        { from: [-1.2, 0.9, hz - 0.5], to: [3.5, 0.9, swarmLeadZ + 2], active: true }
      );
    }
    camPos = [6.8, 2.55, -20.5];
    camTarget = [0, 1.85, -16.0];
    camFov = 54;
    camShake = u > 0.1 && u < 0.25 ? 0.35 : 0.0;
  } else {
    // ── SHOT 23 (03:52.5 - 04:00.0): ALL-6-MISSILE OVERDRIVE SALVO & EXACT 00:00.0 LOOP CUT ──
    monumentMode = 'REAR_FIRE_CRACKING';
    assemblyProgress = 1.0;
    crackProgress = lerp(0.48, 0.92, smooth(u));
    swarmVisible = true;
    swarmLeadZ = lerp(-39, -32, u);
    swarmFiring = true;
    nitroActive = true;
    headlightIntensity = 1.0;

    if (t < 235.8) {
      weapon = 'vulcan';
      firing = true;
      hx = 0;
      hy = 0;
      hz = lerp(-26.0, -17.5, smooth((t - 232.5) / 3.3));
      speedKmh = lerp(120, 255, (t - 232.5) / 3.3);
      speedIntensity = lerp(0.3, 0.95, (t - 232.5) / 3.3);
      camPos = [3.6, 1.75, hz - 6.8];
      camTarget = [0, 2.2, 0];
      camFov = lerp(52, 64, (t - 232.5) / 3.3);
      audioCue = 'v12_rev';
    } else if (t < 239.2) {
      // Point-blank 26u ALL-6-MISSILE OVERDRIVE SALVO!
      weapon = 'missile';
      allSixSalvo = true;
      rocketAmmo = 0;
      tubesLoaded = [false, false, false, false, false, false];
      const su = (t - 235.8) / 3.4;
      hx = 0;
      hy = 0;
      hz = lerp(-17.5, -16.0, smooth(su));
      speedKmh = 215;
      speedIntensity = 0.7;
      rocketRecoilPitch = su < 0.25 ? ROCKET_EXTREME_RECOIL_PITCH * 1.25 * (1 - su / 0.25) : 0;
      for (let i = 0; i < 6; i++) {
        const lane = (i - 2.5) * 0.85;
        launchedRockets.push({
          x: lane * (1 + su * 1.1),
          y: lerp(1.5, 2.6 + (i % 2) * 0.7, su),
          z: lerp(hz + 1.2, 0.4, su),
          yaw: 0,
          pitch: -0.06,
          active: true,
        });
      }
      camPos = lerp3([2.6, 1.9, -22.5], [0, 1.85, 22.8], smooth(clamp01((su - 0.55) / 0.45)));
      camTarget = [0, 3.1, 0];
      camFov = lerp(56, 50, smooth(clamp01((su - 0.55) / 0.45)));
      camShake = su < 0.14 ? 0.92 : 0.0;
      audioCue = su < 0.2 ? 'rocket_launch' : 'title_crack';
    } else {
      // 239.2..240.0s: EXACT FRONT LOOP CUT MATCHING 00:00.0 ([0, 1.85, 22.8], target [0, 3.1, 0], fov=50)!
      weapon = 'missile';
      allSixSalvo = true;
      hx = 0;
      hy = 0;
      hz = -16.0;
      speedKmh = 120;
      camPos = [0, 1.85, 22.8];
      camTarget = [0, 3.1, 0];
      camFov = 50;
      camShake = 0.0;
      crackProgress = 0.0;
    }
  }

  return {
    t,
    shot,
    shotLocalT: lt,
    stage: shot.stage,
    timeScale,
    chapterLabel: `${shot.actRoman} // ${shot.title} — ${formatTimeMMSS(t)} / ${formatTimeMMSS(TOTAL_CINEMATIC_DURATION)}`,
    timeFormatted: `${formatTimeMMSS(t)} / ${formatTimeMMSS(TOTAL_CINEMATIC_DURATION)}`,
    monument: {
      mode: monumentMode,
      crackProgress,
      smashElapsed,
      headlightIntensity,
      assemblyProgress,
    },
    speedIntensity,
    swarm: {
      visible: swarmVisible,
      leadZ: swarmLeadZ,
      firing: swarmFiring,
    },
    lineLock: {
      active: lineLockActive,
      frontSpin: lineLockFrontSpin,
      rearSpin: lineLockRearSpin,
      brakeGlow: lineLockBrakeGlow,
      chassisVibe: lineLockChassisVibe,
    },
    allSixSalvo,
    camera: {
      pos: camPos,
      target: camTarget,
      fov: camFov,
      rollRad: camRoll,
      shake: camShake,
    },
    hero: {
      x: hx,
      y: hy,
      z: hz,
      yaw: hYaw,
      pitch: hPitch,
      roll: hRoll,
      speedKmh,
      wheelSpin: t * (speedKmh * 0.14),
      steerAngle,
      driftIntensity,
      nitroActive,
      headlightsOn,
      weapon,
      firing,
      laserCharge,
      turretYaw,
      turretPitch,
      damageLevel,
      headlightFlicker,
      underglowSurge,
    },
    repair: {
      active: repairActive,
      progress: repairProgress,
      hatchOpen: repairHatchOpen,
      weldPhase: repairWeldPhase,
      chassisScan,
      weldingSparks,
    },
    shockerSlide: {
      slideZ: shockerSlideZ,
      driftBias: shockerDriftBias,
      farLift: shockerFarLift,
      firing: shockerFiring,
    },
    lightningBolts,
    villains,
    helicopter: heli,
    rockets: {
      ammo: rocketAmmo,
      tubesLoaded,
      reloading: rocketReloading,
      reloadElapsed: rocketReloadElapsed,
      recoilPitch: rocketRecoilPitch,
      launchedRockets,
      collapseTrigger,
      collapseHitPoint,
    },
    vfxEvents,
    audioCue,
  };
}
