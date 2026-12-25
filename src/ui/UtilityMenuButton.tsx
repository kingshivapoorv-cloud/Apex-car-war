import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { audioEngine } from '../engine/audioEngine';

export interface UtilityMenuButtonProps {
  onOpenPause?: () => void;
  variant?: 'cinematic' | 'hud';
}

// Matte-obsidian 3-dot (⋮) Utility Menu Button (ZERO CSS backdrop-filter!)
// Consolidates Highlight Recording, Replay Intro, Sound, Haptics, and Pause/Settings
// cleanly in the top-right safe area during BOTH Intro Cinematic and Live Gameplay.
export function UtilityMenuButton({ onOpenPause, variant = 'hud' }: UtilityMenuButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const gameMode = useGameStore((s) => s.gameMode);
  const highlightRecording = useGameStore((s) => s.highlightRecording);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const hapticsEnabled = useGameStore((s) => s.hapticsEnabled);
  const timeOfDayMode = useGameStore((s) => s.timeOfDayMode);
  const perfTelemetryEnabled = useGameStore((s) => s.perfTelemetryEnabled);
  const perfStats = useGameStore((s) => s.perfStats);

  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const cycleTimeOfDayMode = useGameStore((s) => s.cycleTimeOfDayMode);
  const setPerfTelemetryEnabled = useGameStore((s) => s.setPerfTelemetryEnabled);
  const replayIntroMovie = useGameStore((s) => s.replayIntroMovie);
  const jumpToCinematicAct = useGameStore((s) => s.jumpToCinematicAct);
  const togglePause = useGameStore((s) => s.togglePause);
  const deployFromCinematic = useGameStore((s) => s.deployFromCinematic);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const handleHighlightToggle = () => {
    audioEngine.unlock();
    setOpen(false);
    const win = window as unknown as {
      __apexStartHighlightCapture?: () => void;
      __apexStopAndExportHighlights?: () => boolean;
    };
    if (highlightRecording) {
      win.__apexStopAndExportHighlights?.();
    } else if (gameMode === 'LIVE_GAMEPLAY') {
      win.__apexStartHighlightCapture?.();
    } else {
      // From intro, deploy straight into live gameplay & begin capturing
      deployFromCinematic();
      window.setTimeout(() => {
        win.__apexStartHighlightCapture?.();
      }, 1750);
    }
  };

  const handleReplayIntro = () => {
    audioEngine.unlock();
    setOpen(false);
    replayIntroMovie();
  };

  const handleToggleSound = () => {
    audioEngine.unlock();
    toggleAudioMuted();
  };

  const handleToggleHaptics = () => {
    audioEngine.unlock();
    toggleHaptics();
  };

  const handlePauseSettings = () => {
    audioEngine.unlock();
    setOpen(false);
    if (onOpenPause) {
      onOpenPause();
    } else if (gameMode === 'LIVE_GAMEPLAY') {
      togglePause();
    } else {
      deployFromCinematic();
    }
  };

  const btnSize =
    variant === 'cinematic'
      ? 'w-8 h-8 border border-white/20 bg-[#0A0F18]'
      : 'hud-surface chamfer-sm w-8 h-8 sm:w-9 sm:h-9 border border-white/15 bg-[#0A0F18]';

  return (
    <div ref={wrapRef} className="relative pointer-events-auto">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Utility Menu"
        title="Menu"
        data-testid="utility-menu-btn"
        className={`${btnSize} relative flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF] cursor-pointer`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
          <circle cx="12" cy="5.5" r="1.9" />
          <circle cx="12" cy="12" r="1.9" />
          <circle cx="12" cy="18.5" r="1.9" />
        </svg>
        {highlightRecording && (
          <span
            className="absolute top-1 right-1 w-[6px] h-[6px] rounded-full bg-[#FF2A44] animate-pulse"
            aria-label="Recording highlight"
          />
        )}
      </button>

      {open && (
        <div
          role="menu"
          data-testid="utility-menu-dropdown"
          className="absolute right-0 mt-2 w-60 bg-[#090D16] border border-white/20 z-50 py-1 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleHighlightToggle}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-mono-num tracking-[0.12em] uppercase hover:bg-[#131C2D] cursor-pointer"
          >
            <span className={highlightRecording ? 'text-[#FF5555]' : 'text-[#F8FAFC]'}>
              {highlightRecording ? 'STOP & EXPORT MOVIE' : 'RECORD CINEMATIC HIGHLIGHT'}
            </span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ml-2 ${
                highlightRecording ? 'bg-[#FF2A44] animate-pulse' : 'bg-[#64748B]'
              }`}
            />
          </button>

          <div className="h-px bg-white/10 mx-2" />

          <button
            type="button"
            role="menuitem"
            onClick={handleReplayIntro}
            className="w-full px-3.5 py-2.5 text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] hover:text-[#00E5FF] cursor-pointer"
          >
            REPLAY INTRO MOVIE
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleToggleSound}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] cursor-pointer"
          >
            <span>SOUND</span>
            <span className={audioMuted ? 'text-[#94A3B8]' : 'text-[#00E5FF]'}>
              {audioMuted ? 'OFF' : 'ON'}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleToggleHaptics}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] cursor-pointer"
          >
            <span>HAPTICS</span>
            <span className={hapticsEnabled ? 'text-[#00E5FF]' : 'text-[#94A3B8]'}>
              {hapticsEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              audioEngine.unlock();
              cycleTimeOfDayMode();
            }}
            data-testid="time-of-day-toggle"
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] cursor-pointer"
          >
            <span>TIME</span>
            <span className="text-[#FACC15]">{timeOfDayMode.toUpperCase()}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              audioEngine.unlock();
              setPerfTelemetryEnabled(!perfTelemetryEnabled);
            }}
            data-testid="perf-toggle-btn"
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] cursor-pointer"
          >
            <span>FPS | CALLS</span>
            <span className={perfTelemetryEnabled ? 'text-[#00E5FF]' : 'text-[#94A3B8]'}>
              {perfTelemetryEnabled ? `${perfStats.fps} | ${perfStats.drawCalls}` : 'OFF'}
            </span>
          </button>

          <div className="h-px bg-white/10 mx-2" />

          <div className="px-3.5 pt-2 pb-1.5">
            <div className="text-[9px] font-mono-num tracking-[0.14em] uppercase text-[#94A3B8] mb-1.5">
              JUMP TO ACT
            </div>
            <div className="grid grid-cols-4 gap-1">
              {([0, 1, 2, 3] as const).map((idx) => (
                <button
                  key={`jump-act-${idx}`}
                  type="button"
                  data-testid={`jump-act-${idx + 1}`}
                  onClick={() => {
                    audioEngine.unlock();
                    setOpen(false);
                    jumpToCinematicAct(idx);
                  }}
                  className="py-1.5 text-[10px] font-mono-num font-bold tracking-[0.08em] bg-[#131C2D] border border-white/15 text-[#E2E8F0] hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
                >
                  {`A${idx + 1}`}
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-white/10 mx-2" />

          <button
            type="button"
            role="menuitem"
            onClick={handlePauseSettings}
            className="w-full px-3.5 py-2.5 text-left text-[11px] font-mono-num tracking-[0.12em] uppercase text-[#E2E8F0] hover:bg-[#131C2D] hover:text-[#00E5FF] cursor-pointer"
          >
            PAUSE / SETTINGS
          </button>
        </div>
      )}
    </div>
  );
}
