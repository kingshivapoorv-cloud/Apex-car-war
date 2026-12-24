import { useGameStore, type AeroKitId, type RimFinishId } from '../store/gameStore';
import { FACTORY_FINISH_PRESETS, RIM_FINISHES } from '../engine/paintSystem';

const AERO_KITS: Array<{ id: AeroKitId; name: string; desc: string }> = [
  { id: 'stock', name: 'Stock Spec', desc: 'Clean factory supercar silhouette' },
  { id: 'gt-track', name: 'GT Track Spec', desc: 'Swan-neck carbon wing & splitter' },
  { id: 'midnight-street', name: 'Midnight Street', desc: 'Roof scoop, underglow & ducktail lip' },
  { id: 'hyper-aero', name: 'Hyper Aero Spec', desc: 'LMP shark fin, skirts & blade wing' },
  { id: 'interceptor', name: 'Interceptor Spec', desc: 'Lightbar & front push bumper' },
];

const UNDERGLOW_SWATCHES = ['#00E5FF', '#F59E0B', '#FF2A44', '#A78BFA', '#F8FAFC'];

export function GarageDrawer() {
  const garageOpen = useGameStore((s) => s.garageOpen);
  const setGarageOpen = useGameStore((s) => s.setGarageOpen);
  const paint = useGameStore((s) => s.paint);
  const setPaint = useGameStore((s) => s.setPaint);
  const applyPaintPreset = useGameStore((s) => s.applyPaintPreset);
  const aeroKit = useGameStore((s) => s.aeroKit);
  const setAeroKit = useGameStore((s) => s.setAeroKit);
  const rimFinish = useGameStore((s) => s.rimFinish);
  const setRimFinish = useGameStore((s) => s.setRimFinish);
  const underglowEnabled = useGameStore((s) => s.underglowEnabled);
  const setUnderglowEnabled = useGameStore((s) => s.setUnderglowEnabled);
  const underglowColor = useGameStore((s) => s.underglowColor);
  const setUnderglowColor = useGameStore((s) => s.setUnderglowColor);

  if (!garageOpen) return null;

  return (
    <aside
      aria-label="Garage customization drawer"
      className="fixed top-0 right-0 bottom-0 w-[34vw] min-w-[290px] max-w-[440px] z-30 hud-surface-deep border-l border-white/16 flex flex-col safe-hud overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-white/16 pb-3 mb-4">
        <div>
          <h2 className="font-display italic font-bold uppercase tracking-wider text-xl text-[#F8FAFC]">
            Garage Studio
          </h2>
          <div className="hud-label text-[10px]">{paint.name}</div>
        </div>
        <button
          type="button"
          onClick={() => setGarageOpen(false)}
          className="chamfer-sm bg-[#F8FAFC] text-[#080B10] px-3 py-1.5 font-display italic font-bold uppercase text-xs hover:bg-[#00E5FF] cursor-pointer"
        >
          Done
        </button>
      </div>

      {/* Custom HSL Paint Sliders */}
      <div className="mb-4 flex flex-col gap-2.5">
        <div className="hud-label text-[10px]">Bespoke Paint Finish</div>
        <div>
          <div className="flex justify-between text-[11px] text-[#CBD5E1]">
            <span>Hue</span>
            <span className="font-mono-num">{Math.round(paint.h)}°</span>
          </div>
          <input
            type="range"
            className="apex-slider apex-slider-hue"
            min={0}
            max={360}
            step={1}
            value={paint.h}
            onChange={(e) => setPaint({ h: Number(e.target.value) })}
          />
        </div>
        <div>
          <div className="flex justify-between text-[11px] text-[#CBD5E1]">
            <span>Saturation</span>
            <span className="font-mono-num">{Math.round(paint.s)}%</span>
          </div>
          <input
            type="range"
            className="apex-slider"
            min={0}
            max={88}
            step={1}
            value={paint.s}
            onChange={(e) => setPaint({ s: Number(e.target.value) })}
          />
        </div>
        <div>
          <div className="flex justify-between text-[11px] text-[#CBD5E1]">
            <span>Lightness</span>
            <span className="font-mono-num">{Math.round(paint.l)}%</span>
          </div>
          <input
            type="range"
            className="apex-slider"
            min={6}
            max={72}
            step={1}
            value={paint.l}
            onChange={(e) => setPaint({ l: Number(e.target.value) })}
          />
        </div>
      </div>

      {/* 8 Curated Luxury Factory Finishes */}
      <div className="mb-4">
        <div className="hud-label text-[10px] mb-2">Factory Finish Presets</div>
        <div className="grid grid-cols-2 gap-1.5">
          {FACTORY_FINISH_PRESETS.map((preset) => {
            const active = paint.presetId === preset.presetId;
            return (
              <button
                key={preset.presetId}
                type="button"
                onClick={() => applyPaintPreset(preset)}
                className={`chamfer-sm p-2 flex items-center gap-2 text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-white/15 border border-[#00E5FF]'
                    : 'bg-white/5 border border-white/10 hover:bg-white/10'
                }`}
              >
                <span
                  className="w-4 h-4 shrink-0 border border-white/30"
                  style={{ backgroundColor: `hsl(${preset.h}, ${preset.s}%, ${preset.l}%)` }}
                />
                <span className="text-[11px] text-[#F8FAFC] leading-tight truncate">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Modular Aero Kit Cards (Stock, GT Track, Midnight Street, Hyper Aero, Interceptor) */}
      <div className="mb-4">
        <div className="hud-label text-[10px] mb-2">Aero Kit</div>
        <div className="flex flex-col gap-1.5">
          {AERO_KITS.map((kit) => {
            const active = aeroKit === kit.id;
            return (
              <button
                key={kit.id}
                type="button"
                onClick={() => setAeroKit(kit.id)}
                className={`chamfer-sm px-3 py-2 text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#00E5FF]/15 border border-[#00E5FF]'
                    : 'bg-white/5 border border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-xs font-display italic font-bold uppercase text-[#F8FAFC]">
                  {kit.name}
                </div>
                <div className="text-[10px] text-[#94A3B8]">{kit.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rim Finish */}
      <div className="mb-4">
        <div className="hud-label text-[10px] mb-2">Rim Finish</div>
        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(RIM_FINISHES) as RimFinishId[]).map((id) => {
            const rf = RIM_FINISHES[id];
            const active = rimFinish === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setRimFinish(id)}
                className={`chamfer-sm px-2.5 py-2 flex items-center gap-2 text-left cursor-pointer ${
                  active
                    ? 'bg-white/15 border border-[#00E5FF]'
                    : 'bg-white/5 border border-white/10 hover:bg-white/10'
                }`}
              >
                <span className="w-3.5 h-3.5 border border-white/30" style={{ backgroundColor: rf.color }} />
                <span className="text-[11px] text-[#F8FAFC] truncate">{rf.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Underglow Toggle & Swatches */}
      <div className="mt-auto pt-3 border-t border-white/10">
        <div className="flex items-center justify-between mb-2">
          <span className="hud-label text-[10px]">Chassis Underglow</span>
          <button
            type="button"
            onClick={() => setUnderglowEnabled(!underglowEnabled)}
            className={`chamfer-sm px-2.5 py-1 text-[10px] font-mono-num uppercase cursor-pointer ${
              underglowEnabled ? 'bg-[#00E5FF] text-[#080B10]' : 'bg-white/10 text-[#CBD5E1]'
            }`}
          >
            {underglowEnabled ? 'On' : 'Off'}
          </button>
        </div>
        {underglowEnabled && (
          <div className="flex gap-2">
            {UNDERGLOW_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set underglow color ${hex}`}
                onClick={() => setUnderglowColor(hex)}
                className={`w-7 h-7 border cursor-pointer ${
                  underglowColor === hex ? 'border-white scale-110' : 'border-white/25'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
