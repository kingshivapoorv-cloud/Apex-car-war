import { useEffect, useRef, useState } from 'react';
import { useGameStore, type WeatherMode } from '../store/gameStore';
import { liveTouchInput } from '../scene/WorldScene';
import { getSharedCityLayout } from '../engine/cityLayout';
import { audioEngine } from '../engine/audioEngine';

const WEATHER_LABELS: Record<WeatherMode, string> = {
  midnight: 'MIDNIGHT',
  sunset: 'SUNSET',
  overcast: 'OVERCAST',
  rain: 'RAIN',
};

const QUICK_BOSS_LEVELS = [1, 10, 20, 30, 50, 80, 100];

export function GameHUD() {
  const phase = useGameStore((s) => s.phase);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const weather = useGameStore((s) => s.weather);
  const garageOpen = useGameStore((s) => s.garageOpen);
  const photoMode = useGameStore((s) => s.photoMode);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const autoFire = useGameStore((s) => s.autoFire);
  const defeated = useGameStore((s) => s.defeated);
  const alertStripe = useGameStore((s) => s.alertStripe);
  const perfTelemetryEnabled = useGameStore((s) => s.perfTelemetryEnabled);
  const gpuBackend = useGameStore((s) => s.gpuBackend);
  const worldLevel = useGameStore((s) => s.worldLevel);
  const fallbackAssetsActive = useGameStore((s) => s.fallbackAssetsActive);
  const fallbackAssetLabel = useGameStore((s) => s.fallbackAssetLabel);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const cycleWeather = useGameStore((s) => s.cycleWeather);
  const setGarageOpen = useGameStore((s) => s.setGarageOpen);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const toggleAutoFire = useGameStore((s) => s.toggleAutoFire);
  const togglePause = useGameStore((s) => s.togglePause);
  const triggerRestart = useGameStore((s) => s.triggerRestart);
  const clearAlert = useGameStore((s) => s.clearAlert);
  const setPerfTelemetryEnabled = useGameStore((s) => s.setPerfTelemetryEnabled);
  const jumpToThreatLevel = useGameStore((s) => s.jumpToThreatLevel);

  const [pauseTab, setPauseTab] = useState<'main' | 'settings'>('main');
  const [sliderLevel, setSliderLevel] = useState(worldLevel);

  // Direct DOM refs updated at <= 25 Hz via rAF (ZERO React setState per frame!)
  const speedRef = useRef<HTMLDivElement>(null);
  const gearRef = useRef<HTMLDivElement>(null);
  const hpBarRef = useRef<HTMLDivElement>(null);
  const shieldBarRef = useRef<HTMLDivElement>(null);
  const xpBarRef = useRef<HTMLDivElement>(null);
  const hpTextRef = useRef<HTMLSpanElement>(null);
  const shieldTextRef = useRef<HTMLSpanElement>(null);
  const playerLvlRef = useRef<HTMLSpanElement>(null);
  const threatLvlRef = useRef<HTMLSpanElement>(null);
  const districtRef = useRef<HTMLDivElement>(null);
  const killsRef = useRef<HTMLSpanElement>(null);
  const streakRef = useRef<HTMLDivElement>(null);
  const repairingBadgeRef = useRef<HTMLDivElement>(null);
  const railCdRef = useRef<HTMLDivElement>(null);
  const boostCdRef = useRef<HTMLDivElement>(null);
  const bossWrapRef = useRef<HTMLDivElement>(null);
  const bossNameRef = useRef<HTMLDivElement>(null);
  const bossHpRef = useRef<HTMLDivElement>(null);
  const bossShieldRef = useRef<HTMLDivElement>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement>(null);
  const markersLayerRef = useRef<HTMLDivElement>(null);
  const perfTextRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSliderLevel(worldLevel);
  }, [worldLevel]);

  // Auto-clear top alert stripe after 3.2s
  useEffect(() => {
    if (!alertStripe) return;
    const id = alertStripe.id;
    const timer = window.setTimeout(() => clearAlert(id), 3200);
    return () => clearTimeout(timer);
  }, [alertStripe, clearAlert]);

  // Direct DOM telemetry updater (<= 25 Hz, zero React re-renders)
  useEffect(() => {
    if (phase !== 'playing') return;
    const layout = getSharedCityLayout();
    let rafId = 0;
    let lastTick = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTick < 40) return;
      lastTick = now;

      const s = useGameStore.getState();
      const t = s.telemetry;

      if (speedRef.current) speedRef.current.textContent = String(Math.round(t.speedKmh)).padStart(3, '0');
      if (gearRef.current) gearRef.current.textContent = t.gear;
      if (hpBarRef.current) hpBarRef.current.style.width = `${Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100))}%`;
      if (shieldBarRef.current) shieldBarRef.current.style.width = `${Math.max(0, Math.min(100, (t.shield / Math.max(1, t.maxShield)) * 100))}%`;
      if (xpBarRef.current) xpBarRef.current.style.width = `${Math.max(0, Math.min(100, (t.playerXp / Math.max(1, t.playerXpNext)) * 100))}%`;
      if (hpTextRef.current) hpTextRef.current.textContent = `${Math.round(t.hp)}/${Math.round(t.maxHp)}`;
      if (shieldTextRef.current) shieldTextRef.current.textContent = `${Math.round(t.shield)}`;
      if (playerLvlRef.current) playerLvlRef.current.textContent = `LV.${t.playerLevel}`;
      if (threatLvlRef.current) threatLvlRef.current.textContent = `THREAT LV.${t.worldLevel}`;
      if (districtRef.current) districtRef.current.textContent = t.districtName;
      if (killsRef.current) killsRef.current.textContent = String(t.kills);
      if (streakRef.current) {
        streakRef.current.style.opacity = t.killStreak > 1 ? '1' : '0';
        streakRef.current.textContent = `STREAK x${t.killStreak}`;
      }
      if (repairingBadgeRef.current) {
        repairingBadgeRef.current.style.opacity = t.repairing ? '1' : '0';
      }
      if (railCdRef.current) {
        railCdRef.current.style.width = `${Math.round((1 - Math.max(0, Math.min(1, t.railCooldown))) * 100)}%`;
      }
      if (boostCdRef.current) {
        boostCdRef.current.style.width = `${Math.round((1 - Math.max(0, Math.min(1, t.shieldBoostCooldown))) * 100)}%`;
      }

      // Boss Health & Shield Bar
      if (bossWrapRef.current) {
        if (t.activeBoss) {
          bossWrapRef.current.style.opacity = '1';
          if (bossNameRef.current) bossNameRef.current.textContent = t.activeBoss.name;
          if (bossHpRef.current) bossHpRef.current.style.width = `${Math.max(0, (t.activeBoss.hp / Math.max(1, t.activeBoss.maxHp)) * 100)}%`;
          if (bossShieldRef.current) {
            const sf = t.activeBoss.maxShield > 0 ? (t.activeBoss.shield / t.activeBoss.maxShield) * 100 : 0;
            bossShieldRef.current.style.width = `${Math.max(0, sf)}%`;
          }
        } else {
          bossWrapRef.current.style.opacity = '0';
        }
      }

      // Open-City Radar Minimap (Canvas 2D)
      const rc = radarCanvasRef.current;
      if (rc) {
        const ctx = rc.getContext('2d');
        if (ctx) {
          const W = rc.width;
          const H = rc.height;
          const cx = W / 2;
          const cy = H / 2;
          const scale = 0.24; // world meters -> px
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
          ctx.fillRect(0, 0, W, H);

          // Draw nearby city blocks
          ctx.fillStyle = 'rgba(56, 78, 112, 0.55)';
          for (let i = 0; i < layout.blocks.length; i++) {
            const b = layout.blocks[i];
            const bx = cx + (b.x - t.playerX) * scale;
            const bz = cy + (b.z - t.playerZ) * scale;
            const bw = b.w * scale;
            const bd = b.d * scale;
            if (bx + bw < 0 || bx - bw > W || bz + bd < 0 || bz - bd > H) continue;
            ctx.fillRect(bx - bw / 2, bz - bd / 2, bw, bd);
          }

          // Radar blips (Repair pads, Quantum cores, Minions, Elites, Boss diamond)
          for (let i = 0; i < t.radarBlips.length; i++) {
            const bl = t.radarBlips[i];
            const rx = Math.max(5, Math.min(W - 5, cx + (bl.x - t.playerX) * scale));
            const rz = Math.max(5, Math.min(H - 5, cy + (bl.z - t.playerZ) * scale));
            if (bl.kind === 'pad') {
              ctx.fillStyle = '#10b981';
              ctx.fillRect(rx - 2.5, rz - 2.5, 5, 5);
            } else if (bl.kind === 'core') {
              ctx.fillStyle = '#22d3ee';
              ctx.fillRect(rx - 1.5, rz - 1.5, 3, 3);
            } else if (bl.kind === 'boss') {
              ctx.fillStyle = '#ff2a44';
              ctx.save();
              ctx.translate(rx, rz);
              ctx.rotate(Math.PI / 4);
              ctx.fillRect(-4, -4, 8, 8);
              ctx.restore();
            } else {
              ctx.fillStyle = bl.kind === 'elite' ? '#f59e0b' : '#ff3355';
              ctx.beginPath();
              ctx.arc(rx, rz, bl.kind === 'elite' ? 3 : 2.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Center player triangle
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-t.playerYaw + Math.PI);
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(3.5, 4);
          ctx.lineTo(-3.5, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Screen-Space Projected Enemy Bars & Auto-Lock Diamond Reticle
      const layer = markersLayerRef.current;
      if (layer) {
        const list = t.projectedEnemies;
        let html = '';
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          const lx = (e.screenX * 100).toFixed(2);
          const ly = (e.screenY * 100).toFixed(2);
          const hpW = (e.hpFrac * 100).toFixed(0);
          const shW = (e.shieldFrac * 100).toFixed(0);
          const barCol = e.isBoss ? '#ff2a44' : '#fb7185';
          const borderCol = e.isLocked ? '#00e5ff' : 'rgba(255,255,255,0.22)';
          html += `<div style="position:absolute;left:${lx}%;top:${ly}%;transform:translate(-50%,-100%);pointer-events:none;text-align:center;">`;
          if (e.isLocked) {
            html += `<div style="width:28px;height:28px;border:2px solid #00e5ff;transform:rotate(45deg);margin:0 auto 10px auto;box-shadow:0 0 10px rgba(0,229,255,0.65);"></div>`;
          }
          html += `<div style="display:inline-block;padding:1px 5px;background:rgba(7,10,15,0.84);border:1px solid ${borderCol};font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:0.08em;color:${e.isBoss ? '#ff6b81' : '#f8fafc'};white-space:nowrap;">${e.label} · ${e.distM}M</div>`;
          html += `<div style="width:${e.isBoss ? 86 : 56}px;height:4px;background:rgba(7,10,15,0.88);border:1px solid ${borderCol};margin:2px auto 0 auto;position:relative;">`;
          html += `<div style="height:100%;width:${hpW}%;background:${barCol};"></div>`;
          html += `</div>`;
          if (e.shieldFrac > 0) {
            html += `<div style="width:${e.isBoss ? 86 : 56}px;height:2px;background:rgba(7,10,15,0.7);margin:1px auto 0 auto;"><div style="height:100%;width:${shW}%;background:#38bdf8;"></div></div>`;
          }
          html += `</div>`;
        }
        layer.innerHTML = html;
      }

      if (perfTextRef.current && s.perfTelemetryEnabled) {
        const ps = s.perfStats;
        perfTextRef.current.textContent = `${ps.fps} FPS | ${ps.drawCalls} CALLS | ${Math.round(ps.triangles / 1000)}K TRIS | ${ps.backend}`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  if (phase === 'title') return null;

  const showDrivingHud = phase === 'playing' && !garageOpen && !photoMode;

  return (
    <>
      {/* Projected Screen-Space Enemy Reticles & Health/Shield Bars */}
      {showDrivingHud && (
        <div
          ref={markersLayerRef}
          className="fixed inset-0 z-10 pointer-events-none overflow-hidden"
        />
      )}

      {/* Main Non-Blocking Horizontal AAA Combat HUD */}
      {!photoMode && (
        <div className="fixed inset-0 z-20 pointer-events-none safe-hud flex flex-col justify-between">
          {/* TOP BAR */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-Left: Open-City Radar + District + Threat Level */}
            <div className="flex items-start gap-2">
              {showDrivingHud && (
                <div className="hud-surface chamfer-sm p-1 overflow-hidden hidden sm:block">
                  <canvas ref={radarCanvasRef} width={116} height={90} className="block" />
                </div>
              )}
              <div className="hud-surface chamfer-sm px-3 py-2 min-w-[148px]">
                <div ref={districtRef} className="hud-label text-[10px] tracking-[0.16em] text-[#00E5FF]">
                  Nexus Core Plaza
                </div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span ref={threatLvlRef} className="font-mono-num text-xs font-bold text-[#F8FAFC]">
                    THREAT LV.{worldLevel}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#94A3B8]">
                    KO <span ref={killsRef} className="text-[#F8FAFC]">0</span>
                  </span>
                </div>
                <div ref={streakRef} className="font-mono-num text-[9px] text-[#F59E0B] tracking-[0.12em] opacity-0 transition-opacity">
                  STREAK x2
                </div>
                <div ref={repairingBadgeRef} className="font-mono-num text-[9px] text-[#10B981] tracking-[0.12em] opacity-0 transition-opacity">
                  NANITE REPAIRING
                </div>
              </div>
            </div>

            {/* Top-Center: Active Boss HP/Shield Bar + Alert Stripe */}
            <div className="flex-1 flex flex-col items-center gap-1.5 max-w-md mx-2">
              <div
                ref={bossWrapRef}
                className="w-full hud-surface chamfer-sm px-3 py-1.5 opacity-0 transition-opacity"
                style={{ borderColor: 'rgba(255,42,68,0.55)' }}
              >
                <div ref={bossNameRef} className="hud-label text-[10px] tracking-[0.18em] text-[#FF4D6A] text-center truncate">
                  BOSS
                </div>
                <div className="w-full h-2 bg-black/70 border border-white/15 mt-1">
                  <div ref={bossHpRef} className="h-full bg-[#FF2A44]" style={{ width: '100%' }} />
                </div>
                <div className="w-full h-1 bg-black/60 mt-0.5">
                  <div ref={bossShieldRef} className="h-full bg-[#38BDF8]" style={{ width: '100%' }} />
                </div>
              </div>

              {alertStripe && (
                <div
                  className="w-full hud-surface chamfer-sm px-3 py-1.5 text-center"
                  style={{
                    borderColor:
                      alertStripe.tone === 'red'
                        ? 'rgba(255,42,68,0.7)'
                        : alertStripe.tone === 'amber'
                          ? 'rgba(245,158,11,0.7)'
                          : 'rgba(0,229,255,0.65)',
                  }}
                >
                  <div className="hud-label text-[9px] tracking-[0.2em] text-[#94A3B8]">{alertStripe.tag}</div>
                  <div className="font-display italic font-bold text-sm text-[#F8FAFC] leading-tight">
                    {alertStripe.headline}
                  </div>
                </div>
              )}

              {fallbackAssetsActive && (
                <div className="hud-surface chamfer-sm px-2.5 py-0.5 text-[9px] font-mono-num text-[#F59E0B]">
                  {fallbackAssetLabel}
                </div>
              )}
            </div>

            {/* Top-Right: Monochrome SVG Icon Bar */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleAutoFire}
                title="Toggle Auto-Fire"
                aria-label="Toggle Auto-Fire"
                className={`hud-surface chamfer-sm px-2 h-9 text-[9px] font-mono-num tracking-[0.1em] border cursor-pointer ${
                  autoFire ? 'text-[#00E5FF] border-[#00E5FF]/60' : 'text-[#94A3B8]'
                }`}
              >
                AUTO {autoFire ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={cycleCameraMode}
                title={`Camera (${cameraMode.toUpperCase()})`}
                aria-label="Switch Camera"
                className="hud-surface chamfer-sm w-9 h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 7h4l2-2h4l2 2h4v12H4z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
              </button>
              <button
                type="button"
                onClick={cycleWeather}
                title={`Weather (${WEATHER_LABELS[weather]})`}
                aria-label="Cycle Weather"
                className="hud-surface chamfer-sm w-9 h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setGarageOpen(!garageOpen)}
                title="Garage"
                aria-label="Open Garage"
                className={`hud-surface chamfer-sm w-9 h-9 flex items-center justify-center cursor-pointer ${
                  garageOpen ? 'text-[#00E5FF] border-[#00E5FF]' : 'text-[#F8FAFC]'
                }`}
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setPhotoMode(true)}
                title="Photo Mode"
                aria-label="Open Photo Mode"
                className="hud-surface chamfer-sm w-9 h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="3" y="5" width="18" height="14" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
              <button
                type="button"
                onClick={toggleAudioMuted}
                title="Mute Audio"
                aria-label="Toggle Mute"
                className="hud-surface chamfer-sm w-9 h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M11 5L6 9H3v6h3l5 4z" />
                  {audioMuted ? <path d="M22 9l-6 6M16 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
                </svg>
              </button>
              <button
                type="button"
                onClick={() => { setPauseTab('main'); togglePause(); }}
                title="Pause / Threat Level"
                aria-label="Pause"
                className="hud-surface chamfer-sm w-9 h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M8 5v14M16 5v14" />
                </svg>
              </button>
            </div>
          </div>

          {/* Perf Telemetry Bar (opt-in inside Settings) */}
          {perfTelemetryEnabled && (
            <div className="fixed top-[60px] right-4 z-30 hud-surface chamfer-sm px-2.5 py-1">
              <div ref={perfTextRef} className="font-mono-num text-[10px] text-[#00E5FF] tracking-[0.08em]">
                0 FPS | 0 CALLS | 0K TRIS | {gpuBackend}
              </div>
            </div>
          )}

          {/* BOTTOM BAR: Multi-touch Controls + Player Armor/Shield/Speed Cluster */}
          {showDrivingHud && (
            <div className="flex items-end justify-between gap-2">
              {/* Left Touch Steering */}
              <div className="pointer-events-auto flex items-center gap-2 sm:opacity-90">
                <button
                  type="button"
                  onPointerDown={() => { audioEngine.unlock(); liveTouchInput.steer = -1; }}
                  onPointerUp={() => { liveTouchInput.steer = 0; }}
                  onPointerLeave={() => { liveTouchInput.steer = 0; }}
                  aria-label="Steer Left"
                  className="hud-surface chamfer-sm w-12 h-12 flex items-center justify-center text-[#F8FAFC] active:border-[#00E5FF] cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 6l-6 6 6 6" /></svg>
                </button>
                <button
                  type="button"
                  onPointerDown={() => { audioEngine.unlock(); liveTouchInput.steer = 1; }}
                  onPointerUp={() => { liveTouchInput.steer = 0; }}
                  onPointerLeave={() => { liveTouchInput.steer = 0; }}
                  aria-label="Steer Right"
                  className="hud-surface chamfer-sm w-12 h-12 flex items-center justify-center text-[#F8FAFC] active:border-[#00E5FF] cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>
                </button>
              </div>

              {/* Right Cluster: Abilities + Armor/Shield/XP + Speed/Gear + Gas/Brake */}
              <div className="flex items-end gap-2">
                {/* Weapon & Ability Triggers */}
                <div className="pointer-events-auto flex items-end gap-1.5">
                  <button
                    type="button"
                    onPointerDown={() => { audioEngine.unlock(); liveTouchInput.fire = true; }}
                    onPointerUp={() => { liveTouchInput.fire = false; }}
                    onPointerLeave={() => { liveTouchInput.fire = false; }}
                    className="hud-surface chamfer-sm px-2.5 h-11 flex flex-col items-center justify-center text-[#00E5FF] hover:border-[#00E5FF] cursor-pointer"
                  >
                    <span className="font-mono-num text-[10px] font-bold">FIRE</span>
                    <span className="hud-label text-[8px] text-[#94A3B8]">[F]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { audioEngine.unlock(); liveTouchInput.railTrigger = true; }}
                    className="hud-surface chamfer-sm px-2.5 h-11 flex flex-col items-center justify-center text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer relative overflow-hidden min-w-[54px]"
                  >
                    <span className="font-mono-num text-[10px] font-bold relative z-10">RAIL</span>
                    <span className="hud-label text-[8px] text-[#94A3B8] relative z-10">[E]</span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                      <div ref={railCdRef} className="h-full bg-[#38BDF8]" style={{ width: '100%' }} />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => { audioEngine.unlock(); liveTouchInput.shieldTrigger = true; }}
                    className="hud-surface chamfer-sm px-2.5 h-11 flex flex-col items-center justify-center text-[#FACC15] hover:border-[#FACC15] cursor-pointer relative overflow-hidden min-w-[58px]"
                  >
                    <span className="font-mono-num text-[10px] font-bold relative z-10">SHIELD</span>
                    <span className="hud-label text-[8px] text-[#94A3B8] relative z-10">[SHIFT]</span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                      <div ref={boostCdRef} className="h-full bg-[#FACC15]" style={{ width: '100%' }} />
                    </div>
                  </button>
                </div>

                {/* Armor HP, Shield, Level/XP & Speedometer */}
                <div className="hud-surface chamfer-sm px-3 py-2 min-w-[180px]">
                  <div className="flex items-center justify-between text-[9px] font-mono-num">
                    <span ref={playerLvlRef} className="text-[#00E5FF] font-bold">LV.{worldLevel}</span>
                    <span className="text-[#E2E8F0]">HP <span ref={hpTextRef}>100/100</span></span>
                  </div>
                  <div className="w-full h-2 bg-black/70 border border-white/15 mt-0.5">
                    <div ref={hpBarRef} className="h-full bg-[#10B981]" style={{ width: '100%' }} />
                  </div>
                  <div className="flex items-center justify-between text-[9px] font-mono-num mt-1">
                    <span className="text-[#38BDF8]">SHIELD</span>
                    <span ref={shieldTextRef} className="text-[#38BDF8]">50</span>
                  </div>
                  <div className="w-full h-1.5 bg-black/70 border border-white/10 mt-0.5">
                    <div ref={shieldBarRef} className="h-full bg-[#38BDF8]" style={{ width: '100%' }} />
                  </div>
                  <div className="w-full h-1 bg-black/60 mt-1">
                    <div ref={xpBarRef} className="h-full bg-[#FACC15]" style={{ width: '0%' }} />
                  </div>

                  <div className="flex items-baseline justify-between mt-1.5">
                    <div className="flex items-baseline gap-1">
                      <div ref={speedRef} className="font-mono-num font-bold text-2xl leading-none text-[#F8FAFC]">000</div>
                      <span className="hud-label text-[9px] text-[#94A3B8]">KM/H</span>
                    </div>
                    <div ref={gearRef} className="font-display italic font-bold text-xl leading-none text-[#00E5FF]">N</div>
                  </div>
                </div>

                {/* Touch Gas & Brake Pedals */}
                <div className="pointer-events-auto flex items-end gap-1.5">
                  <button
                    type="button"
                    onPointerDown={() => { audioEngine.unlock(); liveTouchInput.brake = 1; }}
                    onPointerUp={() => { liveTouchInput.brake = 0; }}
                    onPointerLeave={() => { liveTouchInput.brake = 0; }}
                    className="hud-surface chamfer-sm w-11 h-12 flex items-center justify-center font-mono-num text-[9px] font-bold text-[#FF4D6A] active:border-[#FF2A44] cursor-pointer"
                  >
                    BRK
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => { audioEngine.unlock(); liveTouchInput.throttle = 1; }}
                    onPointerUp={() => { liveTouchInput.throttle = 0; }}
                    onPointerLeave={() => { liveTouchInput.throttle = 0; }}
                    className="hud-surface chamfer-sm w-12 h-16 flex items-center justify-center font-mono-num text-[10px] font-bold text-[#10B981] active:border-[#10B981] cursor-pointer"
                  >
                    GAS
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Defeated Respawn Overlay */}
      {defeated && phase === 'playing' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60">
          <div className="hud-surface chamfer-sm p-6 text-center max-w-sm border-[#FF2A44]/70">
            <div className="hud-label text-[10px] tracking-[0.24em] text-[#FF4D6A]">Chassis Destroyed</div>
            <div className="font-display italic font-bold text-3xl text-[#F8FAFC] mt-1">OVERWHELMED</div>
            <button
              type="button"
              onClick={triggerRestart}
              className="mt-5 chamfer-cta px-7 py-3 bg-[#F8FAFC] text-[#080B10] font-display italic font-bold uppercase tracking-[0.12em] hover:bg-[#00E5FF] cursor-pointer"
            >
              Redeploy
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal + Threat Level Selector (LV 1..100) + Settings */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="hud-surface chamfer-sm w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
              <div>
                <div className="hud-label text-[10px] tracking-[0.2em] text-[#00E5FF]">Apex Warlord</div>
                <div className="font-display italic font-bold text-2xl text-[#F8FAFC] leading-none">
                  {pauseTab === 'settings' ? 'SETTINGS' : 'TACTICAL PAUSE'}
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPauseTab('main')}
                  className={`chamfer-sm px-2.5 py-1 text-[10px] font-mono-num border cursor-pointer ${
                    pauseTab === 'main' ? 'border-[#00E5FF] text-[#00E5FF]' : 'border-white/15 text-[#94A3B8]'
                  }`}
                >
                  MAIN
                </button>
                <button
                  type="button"
                  onClick={() => setPauseTab('settings')}
                  className={`chamfer-sm px-2.5 py-1 text-[10px] font-mono-num border cursor-pointer ${
                    pauseTab === 'settings' ? 'border-[#00E5FF] text-[#00E5FF]' : 'border-white/15 text-[#94A3B8]'
                  }`}
                >
                  SETTINGS
                </button>
              </div>
            </div>

            {pauseTab === 'main' ? (
              <div className="flex flex-col gap-4">
                {/* Threat Level Selector */}
                <div className="border border-white/12 bg-black/30 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="hud-label text-[10px] tracking-[0.18em] text-[#94A3B8]">Threat Level Selector</span>
                    <span className="font-mono-num text-xs font-bold text-[#00E5FF]">LV.{sliderLevel}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    step={1}
                    value={sliderLevel}
                    onChange={(e) => setSliderLevel(Number(e.target.value))}
                    className="apex-slider w-full"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {QUICK_BOSS_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          setSliderLevel(lvl);
                          jumpToThreatLevel(lvl);
                          togglePause();
                        }}
                        className="chamfer-sm px-2 py-1 border border-white/15 text-[10px] font-mono-num text-[#E2E8F0] hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
                      >
                        LV.{lvl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      jumpToThreatLevel(sliderLevel);
                      togglePause();
                    }}
                    className="mt-2.5 w-full chamfer-sm py-2 bg-[#00E5FF]/20 border border-[#00E5FF]/60 font-mono-num text-xs font-bold text-[#F8FAFC] hover:bg-[#00E5FF]/35 cursor-pointer"
                  >
                    DEPLOY AT LV.{sliderLevel}
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={togglePause}
                    className="flex-1 chamfer-cta py-3 bg-[#F8FAFC] text-[#080B10] font-display italic font-bold uppercase tracking-[0.12em] hover:bg-[#00E5FF] cursor-pointer"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={triggerRestart}
                    className="chamfer-sm px-4 py-3 border border-white/25 font-mono-num text-xs text-[#F8FAFC] hover:border-[#FF2A44] cursor-pointer"
                  >
                    Restart
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between border border-white/12 p-3 bg-black/25">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">GPU Backend</div>
                    <div className="font-mono-num text-xs text-[#00E5FF]">{gpuBackend}</div>
                  </div>
                </div>
                <label className="flex items-center justify-between border border-white/12 p-3 bg-black/25 cursor-pointer">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">Performance Telemetry</div>
                    <div className="text-[10px] text-[#94A3B8]">Show live FPS, draw calls &amp; triangles</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={perfTelemetryEnabled}
                    onChange={(e) => setPerfTelemetryEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#00E5FF]"
                  />
                </label>
                <label className="flex items-center justify-between border border-white/12 p-3 bg-black/25 cursor-pointer">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">Auto-Fire Lock Turret</div>
                    <div className="text-[10px] text-[#94A3B8]">Fire pulse lasers automatically on lock-on</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoFire}
                    onChange={toggleAutoFire}
                    className="w-4 h-4 accent-[#00E5FF]"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
