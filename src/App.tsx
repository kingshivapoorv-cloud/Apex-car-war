import { useEffect, useState } from 'react';
import { WorldScene } from './scene/WorldScene';
import { CinematicOverlay } from './ui/CinematicOverlay';
import { GameHUD } from './ui/GameHUD';
import { GarageDrawer } from './ui/GarageDrawer';
import { SpeedBlurHud } from './vfx/SpeedBlurHud';
import { useGameStore } from './store/gameStore';

function PortraitRotateOverlay() {
  const portraitDismissed = useGameStore((s) => s.portraitDismissed);
  const setPortraitDismissed = useGameStore((s) => s.setPortraitDismissed);
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth
  );

  useEffect(() => {
    const check = () => setIsPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortrait || portraitDismissed) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#07090E] flex flex-col items-center justify-center p-8 text-center">
      <svg
        viewBox="0 0 64 64"
        className="w-16 h-16 text-[#00E5FF] animate-phone-rotate mb-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      >
        <rect x="20" y="8" width="24" height="48" rx="3" />
        <line x1="28" y1="50" x2="36" y2="50" />
      </svg>
      <h2 className="font-display italic font-bold uppercase tracking-wider text-2xl text-[#F8FAFC] mb-2">
        Rotate Device to Landscape
      </h2>
      <p className="text-sm text-[#94A3B8] max-w-xs mb-8">
        Apex Warlord is designed for horizontal widescreen driving controls.
      </p>
      <button
        type="button"
        onClick={() => setPortraitDismissed(true)}
        className="text-xs hud-label text-[#CBD5E1] underline underline-offset-4 hover:text-[#00E5FF] cursor-pointer"
      >
        Continue Anyway
      </button>
    </div>
  );
}

export default function App() {
  const phase = useGameStore((s) => s.phase);
  const gameMode = useGameStore((s) => s.gameMode);

  useEffect(() => {
    document.body.dataset.state = gameMode === 'LIVE_GAMEPLAY' ? phase : 'cinematic';
  }, [phase, gameMode]);

  return (
    <main className="relative w-[100dvw] h-[100dvh] overflow-hidden bg-[#07090E]">
      <WorldScene />
      <SpeedBlurHud />
      {gameMode !== 'LIVE_GAMEPLAY' && <CinematicOverlay />}
      {gameMode === 'LIVE_GAMEPLAY' && <GameHUD />}
      {gameMode === 'LIVE_GAMEPLAY' && <GarageDrawer />}
      <PortraitRotateOverlay />
    </main>
  );
}
