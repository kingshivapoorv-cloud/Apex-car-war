// Safe Android Smartphone Haptic Feedback Engine (navigator.vibrate)
// Feature-detected, zero crashes on desktop/iOS/headless browsers, cleanly throttled.

export type HapticPattern =
  | 'vulcan-shot'
  | 'weapon-morph'
  | 'laser-charge-tick'
  | 'railgun-blast'
  | 'missile-launch'
  | 'heavy-impact'
  | 'stunt-landing'
  | 'building-collapse';

export const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  'vulcan-shot': 12,
  'weapon-morph': [18, 25, 35],
  'laser-charge-tick': 15,
  'railgun-blast': 130,
  'missile-launch': 65,
  'heavy-impact': [45, 30, 110],
  'stunt-landing': [70, 20, 50],
  'building-collapse': [70, 20, 50],
};

let lastVulcanPulseAt = 0;
let lastChargePulseAt = 0;
let lastImpactPulseAt = 0;

export function triggerHaptic(pattern: HapticPattern, enabled: boolean, nowMs = Date.now()): boolean {
  if (!enabled) return false;
  if (pattern === 'vulcan-shot') {
    if (nowMs - lastVulcanPulseAt < 65) return false;
    lastVulcanPulseAt = nowMs;
  } else if (pattern === 'laser-charge-tick') {
    if (nowMs - lastChargePulseAt < 110) return false;
    lastChargePulseAt = nowMs;
  } else if (pattern === 'heavy-impact') {
    if (nowMs - lastImpactPulseAt < 120) return false;
    lastImpactPulseAt = nowMs;
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return Boolean(navigator.vibrate(HAPTIC_PATTERNS[pattern]));
    }
  } catch {
    // ignore unsupported environments
  }
  return false;
}

export function resetHapticThrottles(): void {
  lastVulcanPulseAt = 0;
  lastChargePulseAt = 0;
  lastImpactPulseAt = 0;
}
