// Ultra-lightweight client-side 3-minute entry movie recorder (minimum file size).
// Downscales the live WebGL/WebGPU <canvas> to ~480p @ 20 fps, VP9/Opus (fallback VP8/MP4),
// ~320 kbps video + ~32 kbps audio (~7.5-8.0 MB total for the entire 180-second loop).

import { TOTAL_CINEMATIC_DURATION } from '../cinematic/CinematicTimeline';
import { audioEngine } from './audioEngine';

export interface RecorderProgress {
  recording: boolean;
  elapsedSec: number;
  durationSec: number;
  statusText: string;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

function pickMimeType(withAudio: boolean): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    if (!withAudio && mime.includes('opus')) continue;
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported query
    }
  }
  return '';
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class CinematicVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private drawRafId = 0;
  private progressTimer = 0;
  private autoStopTimer = 0;
  private startMs = 0;
  private offscreen: HTMLCanvasElement | null = null;
  private active = false;
  private onProgress: ((p: RecorderProgress) => void) | null = null;

  public isRecording(): boolean {
    return this.active;
  }

  public start(
    onProgress: (p: RecorderProgress) => void,
    durationSec = TOTAL_CINEMATIC_DURATION
  ): boolean {
    if (this.active) return false;
    if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
      onProgress({
        recording: false,
        elapsedSec: 0,
        durationSec,
        statusText: 'NOT SUPPORTED',
      });
      return false;
    }

    const srcCanvas = document.querySelector('canvas');
    if (!srcCanvas || typeof srcCanvas.captureStream !== 'function') {
      onProgress({
        recording: false,
        elapsedSec: 0,
        durationSec,
        statusText: 'NO CANVAS',
      });
      return false;
    }

    // Rewind the 180s entry cinematic to exact t = 0.0s before capturing
    const win = window as unknown as { __apexSeekCinematic?: (sec: number) => void };
    win.__apexSeekCinematic?.(0);

    // Compact 480p even-dimension offscreen canvas for tiny file size (~7-8 MB for 3 min)
    const srcW = Math.max(320, srcCanvas.width || srcCanvas.clientWidth || 854);
    const srcH = Math.max(180, srcCanvas.height || srcCanvas.clientHeight || 480);
    const scale = Math.min(1, 854 / srcW, 480 / srcH);
    const outW = Math.max(2, Math.floor(srcW * scale) & ~1);
    const outH = Math.max(2, Math.floor(srcH * scale) & ~1);

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const ctx = offscreen.getContext('2d', { alpha: false });
    if (!ctx) return false;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    this.offscreen = offscreen;

    // 20 fps keeps cinema look crisp while minimizing final video size
    const videoStream = offscreen.captureStream(20);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    audioEngine.unlock();
    const audioStream = audioEngine.getRecordingAudioStream();
    const audioTracks = audioStream ? audioStream.getAudioTracks() : [];
    const hasAudio = audioTracks.length > 0;
    if (hasAudio) tracks.push(...audioTracks);

    const combined = new MediaStream(tracks);
    this.stream = combined;

    const mimeType = pickMimeType(hasAudio);
    const opts: MediaRecorderOptions = {
      videoBitsPerSecond: 320_000,
      ...(hasAudio ? { audioBitsPerSecond: 32_000 } : {}),
      ...(mimeType ? { mimeType } : {}),
    };

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combined, opts);
    } catch {
      try {
        recorder = new MediaRecorder(combined);
      } catch {
        this.cleanupTracks();
        return false;
      }
    }

    this.chunks = [];
    this.recorder = recorder;
    this.onProgress = onProgress;
    this.active = true;
    this.startMs = performance.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const actualMime = recorder.mimeType || mimeType || 'video/webm';
      const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
      if (this.chunks.length > 0) {
        const blob = new Blob(this.chunks, { type: actualMime });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `apex-car-war-intro-3min.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        const mb = (blob.size / (1024 * 1024)).toFixed(1);
        this.onProgress?.({
          recording: false,
          elapsedSec: 0,
          durationSec,
          statusText: `SAVED ${mb}MB`,
        });
      } else {
        this.onProgress?.({
          recording: false,
          elapsedSec: 0,
          durationSec,
          statusText: 'DOWNLOAD 3M',
        });
      }
      this.cleanupTracks();
    };

    // Draw loop throttled to ~20 fps with subtle cinematic 2.39:1 black bars baked in
    let lastDraw = 0;
    const barH = Math.round(outH * 0.11);
    const drawFrame = (now: number) => {
      if (!this.active) return;
      this.drawRafId = requestAnimationFrame(drawFrame);
      if (now - lastDraw < 48) return;
      lastDraw = now;
      try {
        ctx.drawImage(srcCanvas, 0, 0, outW, outH);
        ctx.fillStyle = '#05070B';
        ctx.fillRect(0, 0, outW, barH);
        ctx.fillRect(0, outH - barH, outW, barH);
      } catch {
        // ignore transient frame read error
      }
    };
    this.drawRafId = requestAnimationFrame(drawFrame);

    recorder.start(1000);

    const emitProgress = () => {
      const elapsed = Math.min(durationSec, (performance.now() - this.startMs) / 1000);
      this.onProgress?.({
        recording: true,
        elapsedSec: elapsed,
        durationSec,
        statusText: `SAVE ${formatMMSS(elapsed)}/${formatMMSS(durationSec)}`,
      });
    };
    emitProgress();
    this.progressTimer = window.setInterval(emitProgress, 500);
    this.autoStopTimer = window.setTimeout(() => this.stop(), durationSec * 1000);

    return true;
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.drawRafId);
    window.clearInterval(this.progressTimer);
    window.clearTimeout(this.autoStopTimer);
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.stop();
      } else {
        this.cleanupTracks();
      }
    } catch {
      this.cleanupTracks();
    }
  }

  private cleanupTracks(): void {
    this.active = false;
    cancelAnimationFrame(this.drawRafId);
    window.clearInterval(this.progressTimer);
    window.clearTimeout(this.autoStopTimer);
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    this.stream = null;
    this.recorder = null;
    this.offscreen = null;
    this.chunks = [];
  }
}

export const cinematicRecorder = new CinematicVideoRecorder();
