import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/gameStore';
import { audioEngine } from '../engine/audioEngine';
import { portalBridge } from '../scene/QuantumPortalMesh';

// Clean, zero-clutter full-screen loading intro overlay (ZERO CSS backdrop-filter blur!).
// No Act numbers, no timers, no skip clutter — just watch the full-screen live 3D intro or press PLAY.
export function CinematicOverlay() {
  const gameMode = useGameStore((s) => s.gameMode);
  const highlightExportProgress = useGameStore((s) => s.highlightExportProgress);
  const deployFromCinematic = useGameStore((s) => s.deployFromCinematic);

  const flashRef = useRef<HTMLDivElement>(null);
  const portalFlashRef = useRef<HTMLDivElement>(null);
  const warpLinesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (gameMode === 'LIVE_GAMEPLAY') return;
    let rafId = 0;
    let lastTick = 0;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTick < 16) return;
      lastTick = now;

      const s = useGameStore.getState();
      const ct = s.cinematicTelemetry;
      if (flashRef.current) {
        flashRef.current.style.opacity = ct.bwImpactFlash ? '0.88' : '0';
      }

      if (s.gameMode === 'PORTAL_DEPLOY_TRANSITION') {
        if (portalFlashRef.current) {
          portalFlashRef.current.style.opacity = portalBridge.flashAlpha.toFixed(3);
        }
        if (warpLinesRef.current) {
          warpLinesRef.current.style.opacity = portalBridge.warpSpeedLines.toFixed(3);
        }
      } else {
        if (portalFlashRef.current) portalFlashRef.current.style.opacity = '0';
        if (warpLinesRef.current) warpLinesRef.current.style.opacity = '0';
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [gameMode]);

  if (gameMode === 'LIVE_GAMEPLAY') return null;

  const isExporting = gameMode === 'EXPORTING_HIGHLIGHT_REEL';
  const isPortal = gameMode === 'PORTAL_DEPLOY_TRANSITION';

  const handleCancelExport = () => {
    const win = window as unknown as { __apexCancelHighlightExport?: () => void };
    win.__apexCancelHighlightExport?.();
  };

  return (
    <div className="fixed inset-0 z-40 pointer-events-none overflow-hidden">
      {/* Subtle Radial Warp Speed-Lines during Portal Dive (ZERO backdrop-filter!) */}
      <div
        ref={warpLinesRef}
        className="fixed inset-0 pointer-events-none"
        style={{
          opacity: 0,
          background:
            'repeating-conic-gradient(from 0deg at 50% 50%, rgba(0,229,255,0.22) 0deg 1.4deg, transparent 1.4deg 11deg)',
          maskImage: 'radial-gradient(circle at 50% 50%, transparent 28%, black 88%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 50%, transparent 28%, black 88%)',
        }}
      />

      {/* Crisp 220ms Cyan-White Dimensional Breach Flash during Portal Deploy */}
      <div
        ref={portalFlashRef}
        className="fixed inset-0 pointer-events-none"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at 50% 50%, #F5FFFF 0%, #9EF4FF 42%, #00C8FF 100%)',
        }}
      />

      {/* High-Contrast Impact Frame Flash */}
      <div
        ref={flashRef}
        className="fixed inset-0 bg-[#F8FAFC] pointer-events-none"
        style={{ opacity: 0, mixBlendMode: 'difference' }}
      />

      {/* Minimal Floating PLAY Action — full-screen unobstructed intro cinema */}
      {!isExporting && !isPortal && (
        <div className="fixed bottom-6 right-6 sm:bottom-8 sm:right-8 z-50">
          <button
            type="button"
            onClick={() => {
              audioEngine.unlock();
              deployFromCinematic();
            }}
            data-testid="deploy-btn"
            className="pointer-events-auto chamfer-cta px-8 sm:px-10 py-3 bg-[#F8FAFC] text-[#05070B] font-display italic font-bold text-base sm:text-lg uppercase tracking-[0.16em] hover:bg-[#00E5FF] active:scale-[0.97] transition-colors cursor-pointer"
          >
            PLAY
          </button>
        </div>
      )}

      {/* Minimal Export Progress Pill with CANCEL Button (during EXPORTING_HIGHLIGHT_REEL) */}
      {isExporting && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-3 px-4 py-2 bg-[#090D16] border border-[#00E5FF]/50">
          <span className="w-2 h-2 rounded-full bg-[#FF2A44] animate-pulse" />
          <span className="font-mono-num text-xs font-bold tracking-[0.16em] text-[#F8FAFC] uppercase">
            {`RENDERING... ${highlightExportProgress}%`}
          </span>
          <button
            type="button"
            onClick={handleCancelExport}
            className="px-2.5 py-1 border border-white/25 bg-[#111827] text-[10px] font-mono-num tracking-[0.12em] text-[#E2E8F0] hover:border-[#FF5555] hover:text-[#FF5555] cursor-pointer"
          >
            CANCEL
          </button>
        </div>
      )}
    </div>
  );
}
