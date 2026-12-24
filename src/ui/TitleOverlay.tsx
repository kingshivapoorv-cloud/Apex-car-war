import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { audioEngine } from '../engine/audioEngine';

const THREAT_PRESETS = [
  { level: 1, label: 'LV 1', desc: 'SCOUT' },
  { level: 10, label: 'LV 10', desc: 'VANGUARD' },
  { level: 20, label: 'LV 20', desc: 'OVERSEER' },
  { level: 30, label: 'LV 30', desc: 'REAPER' },
  { level: 60, label: 'LV 60', desc: 'STALKER' },
  { level: 100, label: 'LV 100', desc: 'SOVEREIGN' },
];

export function TitleOverlay() {
  const enterHighway = useGameStore((s) => s.enterHighway);
  const worldLevel = useGameStore((s) => s.worldLevel);
  const jumpToThreatLevel = useGameStore((s) => s.jumpToThreatLevel);
  const [isFs, setIsFs] = useState(false);

  const handleEnter = () => {
    audioEngine.unlock();
    enterHighway();
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFs(true);
      } else {
        await document.exitFullscreen();
        setIsFs(false);
      }
    } catch {
      // ignore if unsupported in iframe
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-hud flex flex-col justify-between">
      {/* Top Row: Bold Title Lockup + Fullscreen Button */}
      <div className="flex items-start justify-between">
        <div className="max-w-lg">
          <h1
            className="font-display italic font-bold uppercase tracking-wider text-5xl md:text-6xl leading-none text-[#F8FAFC]"
            style={{ textShadow: '0 4px 28px rgba(0, 0, 0, 0.82)' }}
          >
            APEX WARLORD
          </h1>
          <div className="mt-2 h-[2px] w-56 bg-gradient-to-r from-[#FF2A44] via-[#00E5FF] to-transparent" />
          <p className="mt-2 hud-label text-xs text-[#E2E8F0] tracking-[0.24em]">
            100-Tier Open-World Supercar War
          </p>
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFs ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="pointer-events-auto hud-surface chamfer-sm w-10 h-10 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            {isFs ? (
              <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
            ) : (
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            )}
          </svg>
        </button>
      </div>

      {/* Bottom Row: Threat Level Selector + Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="pointer-events-auto hud-surface chamfer-sm p-2">
            <div className="hud-label text-[10px] tracking-[0.2em] text-[#94A3B8] mb-1.5 px-1">
              Starting Threat Level
            </div>
            <div className="flex flex-wrap gap-1.5">
              {THREAT_PRESETS.map((p) => {
                const active = worldLevel === p.level;
                return (
                  <button
                    key={p.level}
                    type="button"
                    onClick={() => jumpToThreatLevel(p.level)}
                    className={`chamfer-sm px-2.5 py-1.5 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#F8FAFC]'
                        : 'border-white/15 bg-black/30 text-[#CBD5E1] hover:border-white/40'
                    }`}
                  >
                    <div className="font-mono-num text-[11px] font-bold leading-none">{p.label}</div>
                    <div className="hud-label text-[8px] tracking-[0.14em] text-[#94A3B8] mt-0.5">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="hud-surface chamfer-sm px-3 py-1 font-mono-num text-[11px] tracking-[0.12em] uppercase text-[#E2E8F0] hidden md:block">
            WASD Drive · F Fire · E Railbeam · Shift Shield Boost · Space Drift · C Cam
          </p>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={handleEnter}
          className="pointer-events-auto chamfer-cta px-8 py-4 bg-[#F8FAFC] text-[#080B10] font-display italic font-bold uppercase tracking-[0.14em] text-lg md:text-xl hover:bg-[#00E5FF] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          style={{ boxShadow: '0 10px 30px rgba(0, 0, 0, 0.55)' }}
        >
          Deploy to War
        </button>
      </div>
    </div>
  );
}
