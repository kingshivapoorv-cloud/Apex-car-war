// Zero-FPS-drop 30 Hz State-Stream Highlight Recorder + Non-POV Movie Director Exporter.
// - During live gameplay: records compact ring-buffer snapshots (up to 90s) + Highlight Event Tags
//   with ZERO extra camera render!
// - On STOP & EXPORT MOVIE: auto-curates action windows (-1.8s .. +2.2s around tagged events,
//   trimming dead idle < 20 KM/H with no combat), replays with specialized movie-director cameras
//   (NEVER player chase POV!), slows playbackRate to 0.35x for 1.3s on ENEMY_KILL / TIER4_BLUE_LASER,
//   draws 2.39:1 widescreen bars onto the export stream, and downloads apex-car-war-highlight.webm.

export type HighlightEventTag =
  | 'ENEMY_KILL'
  | 'BIG_DRIFT'
  | 'STUNT_AIRTIME'
  | 'TIER4_BLUE_LASER'
  | 'ROCKET_SALVO'
  | 'REPAIR_ACTIVE';

export type DirectorCameraId =
  | 'FRONT_3Q_DRIFT_HERO'
  | 'LOW_ASPHALT_WHEEL_CAM'
  | 'MACRO_TURRET_RECOIL_CAM'
  | 'LOW_BELLY_STUNT_CAM'
  | 'ORBIT_EXPLOSION_SLOWMO_CAM';

export interface HighlightEnemyState {
  id: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
  enemyClass: 'scout' | 'rammer' | 'rocketeer' | 'stalker';
  hp: number;
  alive: boolean;
}

export interface HighlightSnapshot {
  t: number; // seconds since capture start
  heroX: number;
  heroY: number;
  heroZ: number;
  heroPitch: number;
  heroYaw: number;
  heroRoll: number;
  steer: number;
  wheelSpin: number;
  speedKmh: number;
  weaponSlot: 'vulcan' | 'missile' | 'laser' | 'shock';
  firing: boolean;
  laserIntensity: number;
  damageLevel: number;
  repairProgress: number;
  airtimeSec: number;
  driftDeg: number;
  enemies: HighlightEnemyState[];
  tags: HighlightEventTag[];
}

export interface CuratedSegment {
  startIdx: number;
  endIdx: number;
  triggerTag: HighlightEventTag | null;
}

export interface DirectorCameraPose {
  cameraId: DirectorCameraId;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  playbackRate: number;
}

export const HIGHLIGHT_SAMPLE_HZ = 30;
export const HIGHLIGHT_MAX_SECONDS = 90;
export const HIGHLIGHT_MAX_SAMPLES = HIGHLIGHT_SAMPLE_HZ * HIGHLIGHT_MAX_SECONDS; // 2700
export const HIGHLIGHT_PRE_PAD_S = 1.8;
export const HIGHLIGHT_POST_PAD_S = 2.2;

/**
 * Auto-curate exciting action windows around every tagged highlight event (-1.8s .. +2.2s),
 * trimming dead idle seconds where speed < 20 KM/H with no combat/repair.
 * Always returns at least a short reel if samples exist.
 */
export function curateHighlightFrames(samples: HighlightSnapshot[]): HighlightSnapshot[] {
  if (samples.length === 0) return [];

  const intervals: Array<[number, number]> = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.tags.length > 0) {
      intervals.push([s.t - HIGHLIGHT_PRE_PAD_S, s.t + HIGHLIGHT_POST_PAD_S]);
    }
  }

  // Fallback if player recorded driving without triggering specific tags: keep active driving frames
  if (intervals.length === 0) {
    return samples.filter((s) => s.speedKmh >= 20 || s.firing || s.repairProgress > 0.01);
  }

  // Sort & merge overlapping windows
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const cur = intervals[i];
    const last = merged[merged.length - 1];
    if (cur[0] <= last[1] + 0.15) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      merged.push(cur);
    }
  }

  const out: HighlightSnapshot[] = [];
  let cursor = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    while (cursor < merged.length && merged[cursor][1] < s.t) cursor++;
    if (cursor >= merged.length) break;
    const [a, b] = merged[cursor];
    if (s.t >= a && s.t <= b) {
      const deadIdle =
        s.speedKmh < 20 && !s.firing && s.repairProgress <= 0.01 && s.tags.length === 0;
      if (!deadIdle) out.push(s);
    }
  }

  return out.length > 0 ? out : samples.slice(Math.max(0, samples.length - 90));
}

/**
 * Pure non-POV Movie Director Camera Solver.
 * NEVER uses player chase POV! Cycles every 2.0–3.2s or immediately on dramatic events.
 */
export function solveDirectorCamera(
  snap: HighlightSnapshot,
  reelElapsedSec: number,
  slowMoRemainingSec: number
): DirectorCameraPose {
  const fx = Math.sin(snap.heroYaw);
  const fz = Math.cos(snap.heroYaw);
  const rx = Math.cos(snap.heroYaw);
  const rz = -Math.sin(snap.heroYaw);

  const inSlowMo = slowMoRemainingSec > 0;
  let camId: DirectorCameraId;

  if (inSlowMo) {
    camId = 'ORBIT_EXPLOSION_SLOWMO_CAM';
  } else if (snap.airtimeSec > 0.35 || snap.tags.includes('STUNT_AIRTIME')) {
    camId = 'LOW_BELLY_STUNT_CAM';
  } else if (snap.repairProgress > 0.04 || snap.tags.includes('REPAIR_ACTIVE')) {
    camId = 'MACRO_TURRET_RECOIL_CAM';
  } else if (Math.abs(snap.driftDeg) > 14 || snap.tags.includes('BIG_DRIFT')) {
    camId = 'FRONT_3Q_DRIFT_HERO';
  } else {
    // Auto-cut cleanly every 2.6s across non-POV movie-director angles
    const slot = Math.floor(reelElapsedSec / 2.6) % 3;
    camId =
      slot === 0
        ? 'FRONT_3Q_DRIFT_HERO'
        : slot === 1
          ? 'LOW_ASPHALT_WHEEL_CAM'
          : 'MACRO_TURRET_RECOIL_CAM';
  }

  const playbackRate = inSlowMo ? 0.35 : 1.0;

  if (camId === 'FRONT_3Q_DRIFT_HERO') {
    // Looking BACK at the front 3/4 of the hero Lamborghini drifting sideways
    return {
      cameraId: camId,
      pos: [
        snap.heroX + fx * 6.8 + rx * 4.4,
        Math.max(1.0, snap.heroY + 1.85),
        snap.heroZ + fz * 6.8 + rz * 4.4,
      ],
      target: [snap.heroX - fx * 0.4, snap.heroY + 0.85, snap.heroZ - fz * 0.4],
      fov: 48,
      playbackRate,
    };
  }

  if (camId === 'LOW_ASPHALT_WHEEL_CAM') {
    // Skimming asphalt beside the front wheel (y = 0.65, fov = 72)
    return {
      cameraId: camId,
      pos: [
        snap.heroX + rx * 2.95 + fx * 2.2,
        Math.max(0.65, snap.heroY + 0.65),
        snap.heroZ + rz * 2.95 + fz * 2.2,
      ],
      target: [snap.heroX - fx * 1.4, snap.heroY + 0.72, snap.heroZ - fz * 1.4],
      fov: 72,
      playbackRate,
    };
  }

  if (camId === 'MACRO_TURRET_RECOIL_CAM') {
    // Tight close-up on roof turret weapons firing or cyber-surgeon Repair Hand welding
    return {
      cameraId: camId,
      pos: [
        snap.heroX + rx * 2.4 + fx * 1.5,
        snap.heroY + 2.05,
        snap.heroZ + rz * 2.4 + fz * 1.5,
      ],
      target: [snap.heroX, snap.heroY + 1.28, snap.heroZ - fz * 0.2],
      fov: 36,
      playbackRate,
    };
  }

  if (camId === 'LOW_BELLY_STUNT_CAM') {
    // Heroic upward angle right beneath airborne stunt car
    return {
      cameraId: camId,
      pos: [
        snap.heroX + rx * 6.4 - fx * 2.2,
        Math.max(0.85, snap.heroY - 1.8),
        snap.heroZ + rz * 6.4 - fz * 2.2,
      ],
      target: [snap.heroX, snap.heroY + 0.6, snap.heroZ],
      fov: 62,
      playbackRate,
    };
  }

  // ORBIT_EXPLOSION_SLOWMO_CAM — dynamic 0.35x sweeping arc around hero impact
  const orbitAng = snap.heroYaw + 0.65 + reelElapsedSec * 1.15;
  return {
    cameraId: camId,
    pos: [
      snap.heroX + Math.sin(orbitAng) * 8.2,
      Math.max(1.5, snap.heroY + 2.8),
      snap.heroZ + Math.cos(orbitAng) * 8.2,
    ],
    target: [snap.heroX, snap.heroY + 1.0, snap.heroZ],
    fov: 52,
    playbackRate,
  };
}

/**
 * Runtime state-stream recorder & MediaRecorder exporter (browser only when exporting).
 */
export class HighlightReelRecorder {
  private buffer: HighlightSnapshot[] = [];
  private curated: HighlightSnapshot[] = [];
  private capturing = false;
  private exporting = false;
  private startMs = 0;
  private sampleAccum = 0;
  private pendingTags: Set<HighlightEventTag> = new Set();

  // Export replay cursor
  private replayIdx = 0;
  private replayElapsed = 0;
  private slowMoRemaining = 0;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private offscreen: HTMLCanvasElement | null = null;
  private offCtx: CanvasRenderingContext2D | null = null;
  private exportStream: MediaStream | null = null;
  private onProgressCb: ((pct: number) => void) | null = null;
  private onDoneCb: ((saved: boolean) => void) | null = null;

  public isCapturing(): boolean {
    return this.capturing;
  }

  public isExporting(): boolean {
    return this.exporting;
  }

  public startCapture(): void {
    this.buffer = [];
    this.curated = [];
    this.pendingTags.clear();
    this.sampleAccum = 0;
    this.startMs = typeof performance !== 'undefined' ? performance.now() : 0;
    this.capturing = true;
  }

  public tagEvent(tag: HighlightEventTag): void {
    if (!this.capturing) return;
    this.pendingTags.add(tag);
  }

  public recordTick(dt: number, snapshotFactory: (t: number, tags: HighlightEventTag[]) => HighlightSnapshot): void {
    if (!this.capturing) return;
    this.sampleAccum += dt;
    const step = 1 / HIGHLIGHT_SAMPLE_HZ;
    if (this.sampleAccum < step) return;
    this.sampleAccum -= step;

    const now = typeof performance !== 'undefined' ? performance.now() : this.startMs;
    const t = Math.max(0, (now - this.startMs) / 1000);
    const tags = Array.from(this.pendingTags);
    this.pendingTags.clear();

    const snap = snapshotFactory(t, tags);
    if (this.buffer.length >= HIGHLIGHT_MAX_SAMPLES) {
      this.buffer.shift();
    }
    this.buffer.push(snap);
  }

  public stopAndBeginExport(
    srcCanvas: HTMLCanvasElement | null,
    onProgress: (pct: number) => void,
    onDone: (saved: boolean) => void
  ): boolean {
    this.capturing = false;
    this.curated = curateHighlightFrames(this.buffer);
    if (this.curated.length === 0 || !srcCanvas) {
      onDone(false);
      return false;
    }

    this.replayIdx = 0;
    this.replayElapsed = 0;
    this.slowMoRemaining = 0;
    this.onProgressCb = onProgress;
    this.onDoneCb = onDone;
    this.chunks = [];

    // Bake crisp 2.39:1 widescreen bars directly onto the export stream via offscreen 2D canvas
    const w = Math.max(640, Math.min(1280, srcCanvas.width || 960)) & ~1;
    const h = Math.max(360, Math.min(720, srcCanvas.height || 540)) & ~1;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d', { alpha: false });
    if (!ctx) {
      onDone(false);
      return false;
    }
    this.offscreen = off;
    this.offCtx = ctx;

    const stream = off.captureStream(30);
    this.exportStream = stream;

    const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    let mime = '';
    if (typeof MediaRecorder !== 'undefined') {
      for (const c of candidates) {
        try {
          if (MediaRecorder.isTypeSupported(c)) {
            mime = c;
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    try {
      const mr = new MediaRecorder(stream, {
        videoBitsPerSecond: 2_600_000,
        ...(mime ? { mimeType: mime } : {}),
      });
      this.mediaRecorder = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      mr.onstop = () => {
        const finalMime = mr.mimeType || mime || 'video/webm';
        if (this.chunks.length > 0 && typeof document !== 'undefined') {
          const blob = new Blob(this.chunks, { type: finalMime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'apex-car-war-highlight.webm';
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        }
        const cb = this.onDoneCb;
        const saved = this.chunks.length > 0;
        this.cleanupExport();
        cb?.(saved);
      };
      mr.start(500);
      this.exporting = true;
      onProgress(0);
      return true;
    } catch {
      this.cleanupExport();
      onDone(false);
      return false;
    }
  }

  /**
   * Step export replay each frame inside WorldScene useFrame.
   * Returns current snapshot + non-POV DirectorCameraPose, or null when export completes.
   */
  public stepExportFrame(
    dt: number,
    srcCanvas: HTMLCanvasElement | null
  ): { snap: HighlightSnapshot; pose: DirectorCameraPose; pct: number } | null {
    if (!this.exporting || this.curated.length === 0) return null;

    const cur = this.curated[Math.min(this.curated.length - 1, Math.floor(this.replayIdx))];
    if (
      this.slowMoRemaining <= 0 &&
      (cur.tags.includes('ENEMY_KILL') || cur.tags.includes('TIER4_BLUE_LASER'))
    ) {
      this.slowMoRemaining = 1.3;
    }

    const pose = solveDirectorCamera(cur, this.replayElapsed, this.slowMoRemaining);
    if (this.slowMoRemaining > 0) {
      this.slowMoRemaining = Math.max(0, this.slowMoRemaining - dt);
    }

    // Advance replay cursor scaled by director playbackRate (0.35x during impact slow-mo!)
    this.replayElapsed += dt;
    this.replayIdx += dt * HIGHLIGHT_SAMPLE_HZ * pose.playbackRate;

    // Composite live 3D frame + crisp 2.39:1 black bars directly into offscreen MediaRecorder canvas
    if (srcCanvas && this.offscreen && this.offCtx) {
      const w = this.offscreen.width;
      const h = this.offscreen.height;
      const barH = Math.round(h * 0.115);
      try {
        this.offCtx.drawImage(srcCanvas, 0, 0, w, h);
        this.offCtx.fillStyle = '#05070B';
        this.offCtx.fillRect(0, 0, w, barH);
        this.offCtx.fillRect(0, h - barH, w, barH);
      } catch {
        // ignore transient draw frame error
      }
    }

    const pct = Math.min(100, Math.round((this.replayIdx / this.curated.length) * 100));
    this.onProgressCb?.(pct);

    if (this.replayIdx >= this.curated.length) {
      this.finishExport();
      return null;
    }

    return { snap: cur, pose, pct };
  }

  public finishExport(): void {
    if (!this.exporting) return;
    this.exporting = false;
    try {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
        return;
      }
    } catch {
      // ignore
    }
    const cb = this.onDoneCb;
    this.cleanupExport();
    cb?.(false);
  }

  public cancelExport(): void {
    this.chunks = [];
    this.exporting = false;
    try {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.onstop = () => this.cleanupExport();
        this.mediaRecorder.stop();
        return;
      }
    } catch {
      // ignore
    }
    this.cleanupExport();
  }

  private cleanupExport(): void {
    this.exporting = false;
    if (this.exportStream) {
      for (const track of this.exportStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    this.exportStream = null;
    this.mediaRecorder = null;
    this.offscreen = null;
    this.offCtx = null;
    this.chunks = [];
    this.onProgressCb = null;
    this.onDoneCb = null;
  }
}

export const highlightReelRecorder = new HighlightReelRecorder();
