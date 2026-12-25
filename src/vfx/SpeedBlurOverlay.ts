// Pure headless 60 FPS Speed-Blur intensity & FOV warp math
// Shared between Live Gameplay AND Entry Cinematic (ZERO post-processing passes, ZERO backdrop-filter!)

export const SPEED_BLUR_MIN_KMH = 150;
export const SPEED_BLUR_MAX_KMH = 250;
export const SPEED_BLUR_MAX_FOV_BOOST = 18; // e.g. 58 -> 76 deg!

// Mutable zero-alloc bridge written in useFrame and sampled by SpeedBlurHud canvas overlay
export const speedBlurBridge = {
  intensity: 0, // 0..1
  speedKmh: 0,
  boostActive: false,
  warningText: '', // optional collapse warning countdown synced <= 5 Hz
  warningRemainingS: 0,
};

export function computeSpeedIntensity(speedKmh: number, boostActive = false): number {
  const raw = (speedKmh - SPEED_BLUR_MIN_KMH) / (SPEED_BLUR_MAX_KMH - SPEED_BLUR_MIN_KMH);
  const clamped = Math.max(0, Math.min(1, raw));
  if (boostActive) {
    return Math.max(clamped, 0.55);
  }
  return clamped;
}

export function computeSpeedFovBoost(intensity: number): number {
  const c = Math.max(0, Math.min(1, intensity));
  return c * SPEED_BLUR_MAX_FOV_BOOST;
}
