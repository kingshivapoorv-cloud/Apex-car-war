import { create } from 'zustand';
import { getPlayerStatsForLevel, getXpToNextLevel } from '../engine/combatSystem';
import type { TimeOfDayMode } from '../engine/dayNightCycle';
import { tryLockLandscapeOrientation } from '../engine/localAssetLoader';

export type GamePhase = 'title' | 'playing' | 'paused';
export type GameMode =
  | 'ENTRY_CINEMATIC'
  | 'PORTAL_DEPLOY_TRANSITION'
  | 'TRANSITION_TO_PLAY'
  | 'EXPORTING_HIGHLIGHT_REEL'
  | 'LIVE_GAMEPLAY';
export type CameraMode = 'chase' | 'far' | 'hood' | 'orbit';
export type WeatherMode = 'midnight' | 'sunset' | 'overcast' | 'rain';
export type ControlLayout = 'buttons' | 'slider';
export type ControlMode = 'joystick' | 'pads';
export type WeaponSlotId = 'vulcan' | 'missile' | 'laser' | 'shock';
export type AeroKitId = 'stock' | 'gt-track' | 'midnight-street' | 'hyper-aero' | 'interceptor';
export type RimFinishId = 'satin-bronze' | 'machined-silver' | 'stealth-black' | 'titanium-grey';
export type GpuBackendLabel = 'INITIALIZING' | 'WEBGL2 HIGHP' | 'WEBGPU' | 'WEBGL2 FALLBACK';

export interface PaintProfile {
  presetId: string;
  name: string;
  h: number;
  s: number;
  l: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence: number;
  iridescenceIOR: number;
}

export interface ModelAlignConfig {
  rotateYDeg: number;
  scaleOffset: number;
  groundYOffset: number;
}

export interface PerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  backend: GpuBackendLabel;
}

export type EnemyClassId = 'scout' | 'rammer' | 'rocketeer' | 'stalker';

export interface ProjectedEnemyHud {
  id: number;
  screenX: number; // 0..1 viewport fraction
  screenY: number;
  hpFrac: number;
  shieldFrac: number;
  label: string;
  enemyClass: EnemyClassId;
  accentHex: string;
  isBoss: boolean;
  isLocked: boolean;
  distM: number;
}

export interface ActiveBossHud {
  name: string;
  level: number;
  tier: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  accentHex: string;
}

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'minion' | 'elite' | 'boss' | 'core' | 'pad';
}

export interface DamagePopupHud {
  id: number;
  screenX: number; // 0..1
  screenY: number; // 0..1
  value: number;
  color: string;
  age: number; // 0..1 normalized lifetime
  isCrit: boolean;
}

export interface TacticalCalloutHud {
  id: number;
  text: string;
  tone: 'cyan' | 'amber' | 'red' | 'white';
  remaining: number;
}

export interface TelemetrySnapshot {
  speedKmh: number;
  rpm: number;
  gear: string;
  nitro: number;
  driftAngleDeg: number;
  driftScore: number;
  driftActive: boolean;

  // Combat telemetry (mutated in-place at <= 30 Hz, zero React re-renders inside useFrame)
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  playerLevel: number;
  playerXp: number;
  playerXpNext: number;
  worldLevel: number;
  kills: number;
  killStreak: number;
  railCooldown: number; // 0 = ready, 1 = just fired
  shieldBoostCooldown: number; // 0 = ready, 1 = recharging
  shieldBoostActive: boolean;
  repairing: boolean;

  // Sprint 2 & Overhaul weapon, stunt & combat juice telemetry
  thermalHeat: number; // 0..1
  thermalOverheated: boolean;
  laserCharge: number; // 0..1 charge-up for cuboid railgun
  airtimeSec: number;
  inLoop: boolean;
  missileCooldown: number; // 0..1 (0 = ready)
  rocketAmmo: number; // 0..6
  rocketReloading: boolean;
  shockCooldown: number; // 0..1 (0 = ready)
  hitMarkerSeq: number;
  hitMarkerCrit: boolean;
  damagePopups: DamagePopupHud[];
  tacticalCallout: TacticalCalloutHud | null;

  districtName: string;
  districtId: 'palace' | 'downtown' | 'hospital' | 'university' | 'residential' | 'villas' | 'f1' | 'nexus' | 'shinjuku' | 'foundry' | 'coast';
  playerX: number;
  playerZ: number;
  playerYaw: number;
  distanceTraveled: number;
  throttle: number;
  steering: number;
  braking: boolean;
  nitroActive: boolean;

  activeBoss: ActiveBossHud | null;
  lockedEnemy: ProjectedEnemyHud | null;
  projectedEnemies: ProjectedEnemyHud[];
  radarBlips: RadarBlip[];
  rivals: Array<{ x: number; z: number; yaw: number; isInterceptor: boolean }>;
  crosshairOnEnemy: boolean;
  defeated: boolean;
  wave: number;
  hitDirAngle: number; // radians relative to player heading (0 = ahead, PI = behind)
  hitFlashAlpha: number; // 0..1 directional crimson vignette opacity
  shieldBreakFlash: number; // 0..1 warning pulse when shield hits 0
  playerDeadWave: number;
  playerDeadKills: number;
}

export interface AlertStripe {
  id: number;
  tag: string;
  headline: string;
  detail: string;
  tone: 'cyan' | 'amber' | 'red';
}

export interface CinematicTelemetry {
  t: number;
  actIndex: number;
  chapterLabel: string;
  timeFormatted: string;
  timeScale: number;
  bwImpactFlash: boolean;
}

export interface GameStore {
  gameMode: GameMode;
  phase: GamePhase;
  cameraMode: CameraMode;
  weather: WeatherMode;
  controlLayout: ControlLayout;
  controlMode: ControlMode;
  activeWeapon: WeaponSlotId;
  freeLook: boolean;
  garageOpen: boolean;
  photoMode: boolean;
  audioMuted: boolean;
  hapticsEnabled: boolean;
  autoFire: boolean;
  timeOfDayMode: TimeOfDayMode;
  portraitDismissed: boolean;
  fallbackAssetsActive: boolean;
  fallbackAssetLabel: string;

  worldLevel: number;
  playerLevel: number;
  defeated: boolean;

  gpuBackend: GpuBackendLabel;
  perfTelemetryEnabled: boolean;
  perfStats: PerfStats;

  paint: PaintProfile;
  aeroKit: AeroKitId;
  rimFinish: RimFinishId;
  underglowEnabled: boolean;
  underglowColor: string;

  photoSunAngle: number;
  photoFov: number;
  modelAlign: ModelAlignConfig;

  alertStripe: AlertStripe | null;
  resetSignal: number;
  threatJumpSignal: number;
  camResetSignal: number;
  cinematicResetSignal: number;
  cinematicSeekSignal: number;
  pendingCinematicSeekSec: number | null;
  cinematicTelemetry: CinematicTelemetry;
  telemetry: TelemetrySnapshot;

  highlightRecording: boolean;
  highlightExportProgress: number;
  portalFlashAlpha: number;
  portalWarpSpeedLines: number;
  portalBarSlide: number;
  portalHudAlpha: number;

  setGameMode: (mode: GameMode) => void;
  setHighlightRecording: (on: boolean) => void;
  setHighlightExportProgress: (pct: number) => void;
  deployFromCinematic: () => void;
  replayIntroMovie: () => void;
  jumpToCinematicAct: (actIndex: 0 | 1 | 2 | 3) => void;
  clearPendingCinematicSeek: () => void;
  setPhase: (phase: GamePhase) => void;
  enterHighway: () => void;
  togglePause: () => void;
  cycleCameraMode: () => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleWeather: () => void;
  setWeather: (weather: WeatherMode) => void;
  setControlLayout: (layout: ControlLayout) => void;
  setControlMode: (mode: ControlMode) => void;
  setActiveWeapon: (weapon: WeaponSlotId) => void;
  toggleFreeLook: () => void;
  triggerCamReset: () => void;
  setGarageOpen: (open: boolean) => void;
  setPhotoMode: (open: boolean) => void;
  toggleAudioMuted: () => void;
  toggleHaptics: () => void;
  toggleAutoFire: () => void;
  setTimeOfDayMode: (mode: TimeOfDayMode) => void;
  cycleTimeOfDayMode: () => void;
  setPortraitDismissed: (dismissed: boolean) => void;
  setFallbackAssets: (active: boolean, label?: string) => void;
  setGpuBackend: (backend: GpuBackendLabel) => void;
  setPerfTelemetryEnabled: (enabled: boolean) => void;
  setWorldLevel: (level: number) => void;
  jumpToThreatLevel: (level: number) => void;
  setPlayerLevelState: (level: number) => void;
  setDefeated: (defeated: boolean) => void;
  setPaint: (partial: Partial<PaintProfile>) => void;
  applyPaintPreset: (preset: PaintProfile) => void;
  setAeroKit: (kit: AeroKitId) => void;
  setRimFinish: (rim: RimFinishId) => void;
  setUnderglowEnabled: (enabled: boolean) => void;
  setUnderglowColor: (color: string) => void;
  setPhotoSunAngle: (deg: number) => void;
  setPhotoFov: (fov: number) => void;
  setModelAlign: (partial: Partial<ModelAlignConfig>) => void;
  resetModelAlign: () => void;
  pushAlert: (alert: Omit<AlertStripe, 'id'>) => void;
  clearAlert: (id?: number) => void;
  triggerRestart: () => void;
}

export const DEFAULT_PAINT: PaintProfile = {
  presetId: 'satin-smoked-emerald',
  name: 'Satin Smoked Emerald',
  h: 158,
  s: 42,
  l: 22,
  metalness: 0.85,
  roughness: 0.18,
  clearcoat: 1.0,
  iridescence: 0,
  iridescenceIOR: 1.5,
};

const starterStats = getPlayerStatsForLevel(1);
let alertCounter = 1;

export const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speedKmh: 0,
  rpm: 0.14,
  gear: 'N',
  nitro: 1,
  driftAngleDeg: 0,
  driftScore: 0,
  driftActive: false,

  hp: starterStats.maxHp,
  maxHp: starterStats.maxHp,
  shield: starterStats.maxShield,
  maxShield: starterStats.maxShield,
  playerLevel: 1,
  playerXp: 0,
  playerXpNext: getXpToNextLevel(1),
  worldLevel: 1,
  kills: 0,
  killStreak: 0,
  railCooldown: 0,
  shieldBoostCooldown: 0,
  shieldBoostActive: false,
  repairing: false,

  thermalHeat: 0,
  thermalOverheated: false,
  laserCharge: 0,
  airtimeSec: 0,
  inLoop: false,
  missileCooldown: 0,
  rocketAmmo: 6,
  rocketReloading: false,
  shockCooldown: 0,
  hitMarkerSeq: 0,
  hitMarkerCrit: false,
  damagePopups: [],
  tacticalCallout: null,

  districtName: 'Imperial Grand Central Palace',
  districtId: 'palace',
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  distanceTraveled: 0,
  throttle: 0,
  steering: 0,
  braking: false,
  nitroActive: false,

  activeBoss: null,
  lockedEnemy: null,
  projectedEnemies: [],
  radarBlips: [],
  rivals: [],
  crosshairOnEnemy: false,
  defeated: false,
  wave: 1,
  hitDirAngle: 0,
  hitFlashAlpha: 0,
  shieldBreakFlash: 0,
  playerDeadWave: 1,
  playerDeadKills: 0,
};

const isAutoStart =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('autostart') === '1';

const initialThreat = (() => {
  if (typeof window === 'undefined') return 1;
  const q = Number(new URLSearchParams(window.location.search).get('level'));
  return Number.isFinite(q) && q >= 1 && q <= 100 ? Math.round(q) : 1;
})();

export const useGameStore = create<GameStore>((set, get) => ({
  gameMode: isAutoStart ? 'LIVE_GAMEPLAY' : 'ENTRY_CINEMATIC',
  phase: isAutoStart ? 'playing' : 'playing',
  cameraMode: 'chase',
  weather: 'midnight',
  controlLayout: 'buttons',
  controlMode: 'joystick',
  activeWeapon: 'vulcan',
  freeLook: false,
  garageOpen: false,
  photoMode: false,
  audioMuted: false,
  hapticsEnabled: true,
  autoFire: false,
  timeOfDayMode: 'auto',
  portraitDismissed: false,
  fallbackAssetsActive: false,
  fallbackAssetLabel: 'Procedural assets active',

  worldLevel: initialThreat,
  playerLevel: initialThreat,
  defeated: false,

  gpuBackend: 'INITIALIZING',
  perfTelemetryEnabled: false,
  perfStats: {
    fps: 0,
    drawCalls: 0,
    triangles: 0,
    backend: 'INITIALIZING',
  },

  paint: { ...DEFAULT_PAINT },
  aeroKit: 'stock',
  rimFinish: 'satin-bronze',
  underglowEnabled: false,
  underglowColor: '#00E5FF',

  photoSunAngle: 32,
  photoFov: 58,
  modelAlign: { rotateYDeg: 0, scaleOffset: 1, groundYOffset: 0 },

  alertStripe: null,
  resetSignal: 0,
  threatJumpSignal: 0,
  camResetSignal: 0,
  cinematicResetSignal: 0,
  cinematicSeekSignal: 0,
  pendingCinematicSeekSec: null,
  cinematicTelemetry: {
    t: 0,
    actIndex: 1,
    chapterLabel: 'ACT I // DEBRIS MONUMENT — 00:00',
    timeFormatted: '00:00',
    timeScale: 1.0,
    bwImpactFlash: false,
  },
  telemetry: { ...INITIAL_TELEMETRY, worldLevel: initialThreat, playerLevel: initialThreat },

  highlightRecording: false,
  highlightExportProgress: 0,
  portalFlashAlpha: 0,
  portalWarpSpeedLines: 0,
  portalBarSlide: 0,
  portalHudAlpha: 1,

  setGameMode: (gameMode) => set({ gameMode }),
  setHighlightRecording: (highlightRecording) => set({ highlightRecording }),
  setHighlightExportProgress: (highlightExportProgress) => set({ highlightExportProgress }),

  deployFromCinematic: () => {
    tryLockLandscapeOrientation();
    const cur = get().gameMode;
    if (
      cur === 'LIVE_GAMEPLAY' ||
      cur === 'PORTAL_DEPLOY_TRANSITION' ||
      cur === 'TRANSITION_TO_PLAY' ||
      cur === 'EXPORTING_HIGHLIGHT_REEL'
    ) {
      return;
    }
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'playing';
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    set({
      gameMode: 'PORTAL_DEPLOY_TRANSITION',
      phase: 'playing',
      garageOpen: false,
      photoMode: false,
      defeated: false,
      alertStripe: null,
      portalFlashAlpha: 0,
      portalWarpSpeedLines: 0,
      portalBarSlide: 0,
      portalHudAlpha: 0,
    });
  },

  replayIntroMovie: () => {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'cinematic';
    }
    set((s) => ({
      gameMode: 'ENTRY_CINEMATIC',
      phase: 'playing',
      garageOpen: false,
      photoMode: false,
      defeated: false,
      pendingCinematicSeekSec: 0,
      cinematicSeekSignal: s.cinematicSeekSignal + 1,
      cinematicResetSignal: s.cinematicResetSignal + 1,
    }));
  },

  jumpToCinematicAct: (actIndex) => {
    const seekSec = actIndex * 60.0;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'cinematic';
    }
    set((s) => ({
      gameMode: 'ENTRY_CINEMATIC',
      phase: 'playing',
      garageOpen: false,
      photoMode: false,
      defeated: false,
      portalFlashAlpha: 0,
      portalWarpSpeedLines: 0,
      portalBarSlide: 0,
      portalHudAlpha: 0,
      pendingCinematicSeekSec: seekSec,
      cinematicSeekSignal: s.cinematicSeekSignal + 1,
    }));
  },

  clearPendingCinematicSeek: () => set({ pendingCinematicSeekSec: null }),

  setPhase: (phase) => {
    if (typeof document !== 'undefined') document.body.dataset.state = phase;
    set({ phase });
  },

  enterHighway: () => {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'playing';
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    set({ phase: 'playing', garageOpen: false, photoMode: false, defeated: false });
  },

  togglePause: () => {
    const { phase, garageOpen, photoMode } = get();
    if (phase === 'title') return;
    if (photoMode) { set({ photoMode: false }); return; }
    if (garageOpen) { set({ garageOpen: false }); return; }
    const next: GamePhase = phase === 'paused' ? 'playing' : 'paused';
    if (typeof document !== 'undefined') document.body.dataset.state = next;
    set({ phase: next });
  },

  cycleCameraMode: () => {
    const order: CameraMode[] = ['chase', 'far', 'hood', 'orbit'];
    const cur = get().cameraMode;
    set({ cameraMode: order[(order.indexOf(cur) + 1) % order.length] });
  },
  setCameraMode: (cameraMode) => set({ cameraMode }),

  cycleWeather: () => {
    const order: WeatherMode[] = ['midnight', 'sunset', 'overcast', 'rain'];
    const cur = get().weather;
    set({ weather: order[(order.indexOf(cur) + 1) % order.length] });
  },
  setWeather: (weather) => set({ weather }),
  setControlLayout: (controlLayout) => set({ controlLayout }),
  setControlMode: (controlMode) => set({ controlMode }),
  setActiveWeapon: (activeWeapon) => set({ activeWeapon }),
  toggleFreeLook: () => set((s) => ({ freeLook: !s.freeLook })),
  triggerCamReset: () => set((s) => ({ camResetSignal: s.camResetSignal + 1 })),
  setGarageOpen: (open) => set({ garageOpen: open, photoMode: open ? false : get().photoMode }),
  setPhotoMode: (open) => set({ photoMode: open, garageOpen: open ? false : get().garageOpen }),
  toggleAudioMuted: () => set({ audioMuted: !get().audioMuted }),
  toggleHaptics: () => set({ hapticsEnabled: !get().hapticsEnabled }),
  toggleAutoFire: () => set({ autoFire: !get().autoFire }),
  setTimeOfDayMode: (timeOfDayMode) => set({ timeOfDayMode }),
  cycleTimeOfDayMode: () => {
    const order: TimeOfDayMode[] = ['auto', 'day', 'sunset', 'night'];
    const cur = get().timeOfDayMode;
    set({ timeOfDayMode: order[(order.indexOf(cur) + 1) % order.length] });
  },
  setPortraitDismissed: (portraitDismissed) => set({ portraitDismissed }),

  setFallbackAssets: (active, label) =>
    set({ fallbackAssetsActive: active, fallbackAssetLabel: label ?? 'Procedural assets active' }),

  setGpuBackend: (gpuBackend) => {
    get().perfStats.backend = gpuBackend;
    set({ gpuBackend });
  },
  setPerfTelemetryEnabled: (perfTelemetryEnabled) => set({ perfTelemetryEnabled }),

  setWorldLevel: (level) => {
    const L = Math.max(1, Math.min(100, Math.round(level)));
    get().telemetry.worldLevel = L;
    set({ worldLevel: L });
  },

  jumpToThreatLevel: (level) => {
    const L = Math.max(1, Math.min(100, Math.round(level)));
    const pStats = getPlayerStatsForLevel(L);
    const t = get().telemetry;
    t.worldLevel = L;
    t.playerLevel = L;
    t.playerXp = 0;
    t.playerXpNext = getXpToNextLevel(L);
    t.maxHp = pStats.maxHp;
    t.hp = pStats.maxHp;
    t.maxShield = pStats.maxShield;
    t.shield = pStats.maxShield;
    t.defeated = false;
    set((s) => ({
      worldLevel: L,
      playerLevel: L,
      defeated: false,
      threatJumpSignal: s.threatJumpSignal + 1,
    }));
  },

  setPlayerLevelState: (level) => {
    const L = Math.max(1, Math.min(100, Math.round(level)));
    set({ playerLevel: L });
  },

  setDefeated: (defeated) => {
    get().telemetry.defeated = defeated;
    set({ defeated });
  },

  setPaint: (partial) =>
    set((s) => ({ paint: { ...s.paint, ...partial, presetId: 'custom', name: 'Custom Finish' } })),
  applyPaintPreset: (preset) => set({ paint: { ...preset } }),
  setAeroKit: (aeroKit) => set({ aeroKit }),
  setRimFinish: (rimFinish) => set({ rimFinish }),
  setUnderglowEnabled: (underglowEnabled) => set({ underglowEnabled }),
  setUnderglowColor: (underglowColor) => set({ underglowColor }),
  setPhotoSunAngle: (photoSunAngle) => set({ photoSunAngle }),
  setPhotoFov: (photoFov) => set({ photoFov }),
  setModelAlign: (partial) => set((s) => ({ modelAlign: { ...s.modelAlign, ...partial } })),
  resetModelAlign: () => set({ modelAlign: { rotateYDeg: 0, scaleOffset: 1, groundYOffset: 0 } }),

  pushAlert: (alert) => {
    const id = alertCounter++;
    set({ alertStripe: { ...alert, id } });
  },
  clearAlert: (id) => {
    if (id === undefined || get().alertStripe?.id === id) set({ alertStripe: null });
  },

  triggerRestart: () => {
    if (typeof document !== 'undefined') document.body.dataset.state = 'playing';
    const L = get().worldLevel;
    const pStats = getPlayerStatsForLevel(L);
    const t = get().telemetry;
    t.hp = pStats.maxHp;
    t.maxHp = pStats.maxHp;
    t.shield = pStats.maxShield;
    t.maxShield = pStats.maxShield;
    t.defeated = false;
    set((s) => ({
      phase: 'playing',
      garageOpen: false,
      photoMode: false,
      defeated: false,
      alertStripe: null,
      resetSignal: s.resetSignal + 1,
    }));
  },
}));
