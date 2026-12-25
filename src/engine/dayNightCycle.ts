// Pure headless Day-Night Cycle math (240s continuous real-time orbit)
// Supports AUTO continuous cycle plus manual overrides (DAY / SUNSET / NIGHT).
// Zero Three.js or DOM imports so unit tests run directly via node:test.

export type TimeOfDayMode = 'auto' | 'day' | 'sunset' | 'night';

export const FULL_DAY_DURATION_S = 240.0;

export interface DayNightState {
  phase: number; // 0..1 (0.0=midnight, 0.25=dawn, 0.50=midday, 0.75=sunset/dusk)
  sunElevation: number; // -1..+1
  moonElevation: number; // -1..+1
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  activeKeyDir: [number, number, number];
  activeKeyColor: string;
  activeKeyIntensity: number;
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  nightFactor: number; // 0 = full bright day, 1 = deep starry night (drives headlights, windows, lamps, palace glow!)
  sunsetFactor: number; // 0..1 golden dusk / dawn glow peak
  starOpacity: number; // 0..1
  exposure: number;
  label: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export function lerpColorHex(a: string, b: string, u: number): string {
  const c = clamp01(u);
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex(lerp(ra[0], rb[0], c), lerp(ra[1], rb[1], c), lerp(ra[2], rb[2], c));
}

export function resolvePhaseForMode(mode: TimeOfDayMode, autoClockSec: number): number {
  if (mode === 'day') return 0.5;
  if (mode === 'sunset') return 0.76;
  if (mode === 'night') return 0.04;
  return ((autoClockSec % FULL_DAY_DURATION_S) + FULL_DAY_DURATION_S) % FULL_DAY_DURATION_S / FULL_DAY_DURATION_S;
}

// Smooth phase mapping for the 3-minute Entry Cinematic:
// Act 1 (0..60s): bright dramatic day/late-afternoon -> golden glint
// Act 2 (60..120s): rich amber golden sunset deepening toward dusk
// Act 3 (120..180s): golden dusk -> blazing starry neon night!
export function getCinematicDayPhase(cinematicT: number): number {
  const u = clamp01(cinematicT / 180.0);
  // 0.44 (crisp bright day) -> 0.73 (golden sunset) -> 0.94 (deep starry neon night)
  return lerp(0.44, 0.94, u);
}

export function sampleDayNightState(phaseInput: number): DayNightState {
  const phase = ((phaseInput % 1) + 1) % 1;
  // Angle so phase=0.50 -> sun zenith (elevation=+1), phase=0.0 -> sun nadir (-1)
  const sunAng = (phase - 0.25) * Math.PI * 2;
  const sunX = Math.cos(sunAng) * 0.78;
  const sunY = Math.sin(sunAng);
  const sunZ = -0.62 * Math.cos(sunAng * 0.5 + 0.4);
  const sLen = Math.max(1e-4, Math.hypot(sunX, sunY, sunZ));
  const sunDir: [number, number, number] = [sunX / sLen, sunY / sLen, sunZ / sLen];
  const moonDir: [number, number, number] = [-sunDir[0], -sunDir[1], -sunDir[2]];

  const sunElev = sunDir[1];
  const moonElev = moonDir[1];

  // Smooth factors: day, golden sunset/dawn, starry night
  const dayAmount = clamp01((sunElev + 0.08) / 0.45);
  const nightFactor = clamp01((-sunElev + 0.1) / 0.36);
  const sunsetFactor = clamp01(1 - Math.abs(sunElev - 0.04) / 0.28);
  const starOpacity = clamp01((nightFactor - 0.25) / 0.6);

  // Sky dome & horizon fog colors blended cleanly across Night <-> Sunset <-> Midday
  let skyTop = lerpColorHex('#0a1026', '#2563a8', dayAmount);
  skyTop = lerpColorHex(skyTop, '#3b2459', sunsetFactor * 0.62);

  let skyHorizon = lerpColorHex('#162038', '#89c4f4', dayAmount);
  skyHorizon = lerpColorHex(skyHorizon, '#f58c42', sunsetFactor * 0.92);

  let fogColor = lerpColorHex('#131b2c', '#98b8d6', dayAmount);
  fogColor = lerpColorHex(fogColor, '#c46f43', sunsetFactor * 0.78);

  const fogDensity = lerp(0.00145, 0.00072, dayAmount) + sunsetFactor * 0.00028;

  // Hand off single DirectionalLight cleanly between Sun and Moon (zero extra shadow passes!)
  const useSun = sunElev >= -0.04;
  const activeKeyDir: [number, number, number] = useSun
    ? [sunDir[0], Math.max(0.18, sunDir[1]), sunDir[2]]
    : [moonDir[0], Math.max(0.28, moonDir[1]), moonDir[2]];

  let activeKeyColor = useSun
    ? lerpColorHex('#ff9b52', '#fff4df', clamp01((sunElev - 0.05) / 0.45))
    : '#9dc2f5';
  if (useSun && sunsetFactor > 0.5) {
    activeKeyColor = lerpColorHex(activeKeyColor, '#ff8e42', (sunsetFactor - 0.5) * 0.9);
  }
  const activeKeyIntensity = useSun
    ? lerp(0.95, 2.25, clamp01((sunElev + 0.04) / 0.42))
    : lerp(0.75, 1.48, clamp01((moonElev + 0.1) / 0.5));

  const hemiSkyColor = lerpColorHex(
    lerpColorHex('#5d86c2', '#a8d4ff', dayAmount),
    '#ffaa78',
    sunsetFactor * 0.55
  );
  const hemiGroundColor = lerpColorHex('#1c222e', '#4f4a44', dayAmount);
  const hemiIntensity = lerp(0.76, 1.05, dayAmount) + sunsetFactor * 0.1;

  const exposure = lerp(1.08, 0.98, dayAmount);

  let label = 'MIDDAY';
  if (nightFactor >= 0.65) label = 'STARRY NIGHT';
  else if (sunsetFactor >= 0.45) label = phase < 0.5 ? 'DAWN' : 'GOLDEN SUNSET';
  else if (dayAmount >= 0.5) label = 'DAYLIGHT';
  else label = 'TWILIGHT';

  return {
    phase,
    sunElevation: sunElev,
    moonElevation: moonElev,
    sunDir,
    moonDir,
    activeKeyDir,
    activeKeyColor,
    activeKeyIntensity,
    skyTopColor: skyTop,
    skyHorizonColor: skyHorizon,
    fogColor,
    fogDensity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    nightFactor,
    sunsetFactor,
    starOpacity,
    exposure,
    label,
  };
}
