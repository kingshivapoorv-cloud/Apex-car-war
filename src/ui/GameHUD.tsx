import { useEffect, useRef, useState } from 'react';
import {
  useGameStore,
  type WeaponSlotId,
  type WeatherMode,
} from '../store/gameStore';
import { applyCameraSwipeDelta, liveCameraInput, liveTouchInput } from '../scene/WorldScene';
import { getSharedCityLayout } from '../engine/cityLayout';
import { audioEngine } from '../engine/audioEngine';
import { UtilityMenuButton } from './UtilityMenuButton';

const WEATHER_LABELS: Record<WeatherMode, string> = {
  midnight: 'MIDNIGHT',
  sunset: 'SUNSET',
  overcast: 'OVERCAST',
  rain: 'RAIN',
};

const WEAPON_SLOTS: Array<{ id: WeaponSlotId; label: string }> = [
  { id: 'vulcan', label: 'VULCAN' },
  { id: 'laser', label: 'LASER' },
  { id: 'missile', label: 'MISSILE' },
  { id: 'shock', label: 'SHOCK' },
];

const QUICK_BOSS_LEVELS = [1, 10, 20, 30, 50, 80, 100];
const JOYSTICK_RADIUS = 52;

export function GameHUD() {
  const phase = useGameStore((s) => s.phase);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const weather = useGameStore((s) => s.weather);
  const controlMode = useGameStore((s) => s.controlMode);
  const activeWeapon = useGameStore((s) => s.activeWeapon);
  const freeLook = useGameStore((s) => s.freeLook);
  const garageOpen = useGameStore((s) => s.garageOpen);
  const photoMode = useGameStore((s) => s.photoMode);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const hapticsEnabled = useGameStore((s) => s.hapticsEnabled);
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
  const setControlMode = useGameStore((s) => s.setControlMode);
  const setActiveWeapon = useGameStore((s) => s.setActiveWeapon);
  const toggleFreeLook = useGameStore((s) => s.toggleFreeLook);
  const triggerCamReset = useGameStore((s) => s.triggerCamReset);
  const setGarageOpen = useGameStore((s) => s.setGarageOpen);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const toggleAutoFire = useGameStore((s) => s.toggleAutoFire);
  const togglePause = useGameStore((s) => s.togglePause);
  const triggerRestart = useGameStore((s) => s.triggerRestart);
  const replayIntroMovie = useGameStore((s) => s.replayIntroMovie);
  const clearAlert = useGameStore((s) => s.clearAlert);
  const setPerfTelemetryEnabled = useGameStore((s) => s.setPerfTelemetryEnabled);
  const jumpToThreatLevel = useGameStore((s) => s.jumpToThreatLevel);

  const [pauseTab, setPauseTab] = useState<'main' | 'settings'>('main');
  const [sliderLevel, setSliderLevel] = useState(worldLevel);

  // Direct DOM refs updated at <= 25 Hz via rAF (ZERO React setState per frame)
  const speedRef = useRef<HTMLDivElement>(null);
  const gearRef = useRef<HTMLDivElement>(null);
  const hpBarRef = useRef<HTMLDivElement>(null);
  const shieldBarRef = useRef<HTMLDivElement>(null);
  const nitroBarRef = useRef<HTMLDivElement>(null);
  const districtRef = useRef<HTMLDivElement>(null);
  const waveBadgeRef = useRef<HTMLDivElement>(null);
  const hitVignetteRef = useRef<HTMLDivElement>(null);
  const shieldBreakRef = useRef<HTMLDivElement>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement>(null);
  const markersLayerRef = useRef<HTMLDivElement>(null);
  const damagePopupsLayerRef = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const calloutTextRef = useRef<HTMLDivElement>(null);
  const crosshairRef = useRef<HTMLDivElement>(null);
  const hitMarkerRef = useRef<HTMLDivElement>(null);
  const lastHitSeqRef = useRef<number>(0);
  const hitFlashUntilRef = useRef<number>(0);
  const hitIsCritRef = useRef<boolean>(false);
  const weaponBarRefs = useRef<Record<WeaponSlotId, HTMLDivElement | null>>({
    vulcan: null,
    missile: null,
    laser: null,
    shock: null,
  });
  const laserChargeWrapRef = useRef<HTMLDivElement>(null);
  const laserChargeBarRef = useRef<HTMLDivElement>(null);
  const perfTextRef = useRef<HTMLDivElement>(null);
  const fireBtnRef = useRef<HTMLButtonElement>(null);

  // Floating Analog Drive Joystick direct DOM refs (zero React re-renders during drag)
  const joyActiveRef = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const joyRingRef = useRef<HTMLDivElement>(null);
  const joyPuckRef = useRef<HTMLDivElement>(null);
  const joyGhostRef = useRef<HTMLDivElement>(null);

  // Drag-sensitive FIRE pointer state
  const firePtrRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setSliderLevel(worldLevel);
  }, [worldLevel]);

  useEffect(() => {
    if (!alertStripe) return;
    const id = alertStripe.id;
    const timer = window.setTimeout(() => clearAlert(id), 3200);
    return () => clearTimeout(timer);
  }, [alertStripe, clearAlert]);

  // Reset floating joystick & drag fire when phase or mode changes
  useEffect(() => {
    joyActiveRef.current = null;
    firePtrRef.current = null;
    liveTouchInput.throttle = 0;
    liveTouchInput.brake = 0;
    liveTouchInput.steer = 0;
    liveTouchInput.fire = false;
    liveTouchInput.nitro = false;
    liveTouchInput.handbrake = false;
    if (joyRingRef.current) joyRingRef.current.style.opacity = '0';
    if (joyGhostRef.current) joyGhostRef.current.style.opacity = '0.52';
  }, [phase, controlMode]);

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

      if (speedRef.current) {
        speedRef.current.textContent = String(Math.round(t.speedKmh)).padStart(3, '0');
      }
      if (gearRef.current) gearRef.current.textContent = t.gear;
      if (hpBarRef.current) {
        hpBarRef.current.style.width = `${Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100))}%`;
      }
      if (shieldBarRef.current) {
        shieldBarRef.current.style.width = `${Math.max(0, Math.min(100, (t.shield / Math.max(1, t.maxShield)) * 100))}%`;
      }
      if (nitroBarRef.current) {
        nitroBarRef.current.style.width = `${Math.max(0, Math.min(100, t.nitro * 100))}%`;
      }
      if (districtRef.current) districtRef.current.textContent = t.districtName.toUpperCase();
      if (waveBadgeRef.current) waveBadgeRef.current.textContent = `WAVE ${Math.max(1, t.wave)}`;

      // Directional crimson hit vignette (zero backdrop-filter)
      const hv = hitVignetteRef.current;
      if (hv) {
        const a = t.hitFlashAlpha;
        if (a > 0.01) {
          const gx = (50 + Math.sin(t.hitDirAngle) * 48).toFixed(0);
          const gy = (50 - Math.cos(t.hitDirAngle) * 48).toFixed(0);
          const edgeA = Math.min(0.68, a * 0.65).toFixed(2);
          hv.style.opacity = '1';
          hv.style.background = `radial-gradient(circle at ${gx}% ${gy}%, rgba(220,38,38,${edgeA}) 0%, rgba(220,38,38,0) 50%)`;
        } else {
          hv.style.opacity = '0';
        }
      }

      // Shield-break warning pulse border (zero backdrop-filter)
      const sb = shieldBreakRef.current;
      if (sb) {
        const sf = t.shieldBreakFlash;
        if (sf > 0.01) {
          const pulse = 0.55 + 0.45 * Math.sin(now * 0.032);
          const borderAlpha = Math.min(1, sf * pulse).toFixed(2);
          sb.style.opacity = '1';
          sb.style.borderColor = `rgba(255,42,68,${borderAlpha})`;
          sb.style.background = `radial-gradient(circle at 50% 50%, rgba(255,42,68,0) 56%, rgba(255,42,68,${(sf * 0.16 * pulse).toFixed(2)}) 100%)`;
        } else {
          sb.style.opacity = '0';
        }
      }

      // Upper-center motorsport crosshair color toggle (cyan -> crimson on target)
      const ch = crosshairRef.current;
      if (ch) {
        const hot = t.crosshairOnEnemy;
        ch.dataset.hot = hot ? '1' : '0';
        const col = hot ? '#FF2A44' : '#00E5FF';
        const ticks = ch.querySelectorAll<HTMLElement>('[data-tick]');
        for (let i = 0; i < ticks.length; i++) {
          ticks[i].style.backgroundColor = col;
        }
        const ring = ch.querySelector<HTMLElement>('[data-ring]');
        if (ring) {
          ring.style.borderColor = hot ? 'rgba(255,42,68,0.88)' : 'rgba(248,250,252,0.45)';
          ring.style.transform = hot ? 'translate(-50%,-50%) scale(1.16) rotate(45deg)' : 'translate(-50%,-50%) scale(1) rotate(45deg)';
        }
      }

      // Diagonal X crosshair hit-marker flash (white normal, crimson crit/tire-burst/part-break)
      if (t.hitMarkerSeq !== lastHitSeqRef.current) {
        lastHitSeqRef.current = t.hitMarkerSeq;
        hitFlashUntilRef.current = now + 150;
        hitIsCritRef.current = t.hitMarkerCrit;
      }
      const hm = hitMarkerRef.current;
      if (hm) {
        const rem = hitFlashUntilRef.current - now;
        if (rem > 0) {
          const frac = Math.min(1, rem / 150);
          const col = hitIsCritRef.current ? '#FF2A44' : '#FFFFFF';
          const sc = (1 + (1 - frac) * 0.28).toFixed(2);
          hm.style.opacity = frac.toFixed(2);
          hm.style.transform = `translate(-50%, -50%) scale(${sc})`;
          const segs = hm.querySelectorAll<HTMLElement>('[data-xseg]');
          for (let i = 0; i < segs.length; i++) {
            segs[i].style.backgroundColor = col;
          }
        } else {
          hm.style.opacity = '0';
        }
      }

      // Compact Thermal Overheat bar & Missile/Shock cooldown thin strips on weapon slots
      const missileBar = weaponBarRefs.current.missile;
      if (missileBar) {
        const readyFrac = Math.max(0, Math.min(1, 1 - t.missileCooldown));
        missileBar.style.width = `${(readyFrac * 100).toFixed(0)}%`;
        missileBar.style.backgroundColor = t.missileCooldown > 0.01 ? '#F97316' : '#00E5FF';
      }
      const laserBar = weaponBarRefs.current.laser;
      if (laserBar) {
        const heatPct = Math.max(0, Math.min(100, t.thermalHeat * 100));
        laserBar.style.width = `${heatPct.toFixed(0)}%`;
        laserBar.style.backgroundColor = t.thermalOverheated
          ? '#FF2A44'
          : t.thermalHeat > 0.65
            ? '#F97316'
            : '#FACC15';
      }
      const shockBar = weaponBarRefs.current.shock;
      if (shockBar) {
        const readyFrac = Math.max(0, Math.min(1, 1 - t.shockCooldown));
        shockBar.style.width = `${(readyFrac * 100).toFixed(0)}%`;
        shockBar.style.backgroundColor = t.shockCooldown > 0.01 ? '#38BDF8' : '#00E5FF';
      }
      if (laserChargeWrapRef.current && laserChargeBarRef.current) {
        const c = t.laserCharge ?? 0;
        const show = s.activeWeapon === 'laser' && c > 0.02;
        laserChargeWrapRef.current.style.opacity = show ? '1' : '0';
        laserChargeBarRef.current.style.width = `${Math.min(100, c * 100).toFixed(0)}%`;
      }

      // Concise 1.5s tactical callout banner (TIRE BURST / GLASS BREACH / BLACKOUT CHAIN / BARREL ROLL KILL)
      const co = calloutRef.current;
      const coTxt = calloutTextRef.current;
      if (co && coTxt) {
        const tc = t.tacticalCallout;
        if (tc && tc.remaining > 0) {
          co.style.opacity = tc.remaining < 0.3 ? (tc.remaining / 0.3).toFixed(2) : '1';
          const toneBorder =
            tc.tone === 'red'
              ? 'rgba(255,42,68,0.82)'
              : tc.tone === 'amber'
                ? 'rgba(249,115,22,0.82)'
                : tc.tone === 'cyan'
                  ? 'rgba(56,189,248,0.82)'
                  : 'rgba(248,250,252,0.72)';
          const toneColor =
            tc.tone === 'red'
              ? '#FF4D6A'
              : tc.tone === 'amber'
                ? '#FDBA74'
                : tc.tone === 'cyan'
                  ? '#7DD3FC'
                  : '#F8FAFC';
          co.style.borderColor = toneBorder;
          coTxt.style.color = toneColor;
          coTxt.textContent = tc.text;
        } else {
          co.style.opacity = '0';
        }
      }

      // Open-City Radar Minimap (actual 960x960 street grid + heading arrow + enemy blips)
      const rc = radarCanvasRef.current;
      if (rc) {
        const ctx = rc.getContext('2d');
        if (ctx) {
          const W = rc.width;
          const H = rc.height;
          const cx = W / 2;
          const cy = H / 2;
          const scale = 0.22;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(7, 10, 18, 0.90)';
          ctx.fillRect(0, 0, W, H);

          // Crisp street lines (Layer A road grid)
          ctx.fillStyle = 'rgba(100, 128, 168, 0.34)';
          for (let i = 0; i < layout.roads.length; i++) {
            const r = layout.roads[i];
            const rw = Math.max(2, r.width * scale);
            if (r.axis === 'x') {
              const ry = cy + (r.coord - t.playerZ) * scale;
              if (ry + rw < 0 || ry - rw > H) continue;
              ctx.fillRect(0, ry - rw / 2, W, rw);
            } else {
              const rx = cx + (r.coord - t.playerX) * scale;
              if (rx + rw < 0 || rx - rw > W) continue;
              ctx.fillRect(rx - rw / 2, 0, rw, H);
            }
          }

          // City blocks inside view
          ctx.fillStyle = 'rgba(30, 46, 72, 0.85)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 0.75;
          for (let i = 0; i < layout.blocks.length; i++) {
            const b = layout.blocks[i];
            const bx = cx + (b.x - t.playerX) * scale;
            const bz = cy + (b.z - t.playerZ) * scale;
            const bw = b.w * scale;
            const bd = b.d * scale;
            if (bx + bw < 0 || bx - bw > W || bz + bd < 0 || bz - bd > H) continue;
            ctx.fillRect(bx - bw / 2, bz - bd / 2, bw, bd);
            ctx.strokeRect(bx - bw / 2, bz - bd / 2, bw, bd);
          }

          // Subtle radar range ring
          ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.min(W, H) * 0.42, 0, Math.PI * 2);
          ctx.stroke();

          // Enemy & landmark blips
          for (let i = 0; i < t.radarBlips.length; i++) {
            const bl = t.radarBlips[i];
            const rx = Math.max(5, Math.min(W - 5, cx + (bl.x - t.playerX) * scale));
            const rz = Math.max(5, Math.min(H - 5, cy + (bl.z - t.playerZ) * scale));
            if (bl.kind === 'pad') {
              ctx.fillStyle = '#10b981';
              ctx.fillRect(rx - 2, rz - 2, 4, 4);
            } else if (bl.kind === 'core') {
              ctx.fillStyle = '#22d3ee';
              ctx.fillRect(rx - 1.5, rz - 1.5, 3, 3);
            } else {
              ctx.fillStyle = bl.kind === 'boss' ? '#ff2a44' : '#ff3d5a';
              ctx.save();
              ctx.translate(rx, rz);
              ctx.rotate(Math.PI / 4);
              const sz = bl.kind === 'boss' ? 3.5 : 2.6;
              ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
              ctx.restore();
            }
          }

          // Player heading arrow
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-t.playerYaw + Math.PI);
          ctx.fillStyle = '#00E5FF';
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.lineTo(4, 4.5);
          ctx.lineTo(0, 2.2);
          ctx.lineTo(-4, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Color-coded villain class markers with Shield bar above HP bar (within 110m)
      const layer = markersLayerRef.current;
      if (layer) {
        const list = t.projectedEnemies;
        let html = '';
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (e.distM > 110) continue;
          const lx = (e.screenX * 100).toFixed(2);
          const ly = (e.screenY * 100).toFixed(2);
          const hpW = Math.max(0, Math.min(100, e.hpFrac * 100)).toFixed(0);
          const shW = Math.max(0, Math.min(100, (e.shieldFrac ?? 0) * 100)).toFixed(0);
          const isHot = e.isLocked;
          const accent = e.accentHex || '#FF3D5A';
          const barCol = isHot ? '#FF2A44' : accent;
          const barW = e.isBoss || e.enemyClass === 'stalker' ? 48 : e.enemyClass === 'rammer' ? 40 : 34;
          let iconHtml = '';
          if (e.enemyClass === 'rammer') {
            iconHtml = `<div style="width:9px;height:9px;border:2px solid ${barCol};background:rgba(7,10,15,0.6);margin-top:1px;"></div>`;
          } else if (e.enemyClass === 'rocketeer') {
            iconHtml = `<svg viewBox="0 0 12 10" width="10" height="9" style="margin-top:1px;"><polygon points="6,1 11,9 1,9" fill="rgba(7,10,15,0.6)" stroke="${barCol}" stroke-width="1.6"/></svg>`;
          } else if (e.enemyClass === 'stalker') {
            iconHtml = `<svg viewBox="0 0 14 14" width="12" height="12" style="margin-top:1px;"><polygon points="7,1 13,7 7,13 1,7" fill="rgba(7,10,15,0.65)" stroke="${barCol}" stroke-width="1.6"/><polygon points="7,4 10,7 7,10 4,7" fill="${barCol}"/></svg>`;
          } else {
            iconHtml = `<div style="width:7px;height:7px;border:1.5px solid ${barCol};transform:rotate(45deg);margin-top:2px;"></div>`;
          }
          html += `<div style="position:absolute;left:${lx}%;top:${ly}%;transform:translate(-50%,-100%);pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:1.5px;">`;
          html += `<span style="font-family:'JetBrains Mono',monospace;font-size:8px;letter-spacing:0.08em;color:${isHot ? '#FFFFFF' : accent};background:rgba(7,10,15,0.82);padding:0 3px;line-height:11px;border:1px solid ${isHot ? '#FF2A44' : accent};white-space:nowrap;">${e.label}</span>`;
          html += `<div style="width:${barW}px;height:2px;background:rgba(7,10,15,0.9);border:1px solid rgba(56,189,248,0.28);"><div style="height:100%;width:${shW}%;background:#38BDF8;"></div></div>`;
          html += `<div style="width:${barW}px;height:3px;background:rgba(7,10,15,0.92);border:1px solid rgba(255,255,255,0.2);"><div style="height:100%;width:${hpW}%;background:${barCol};"></div></div>`;
          html += iconHtml;
          html += `</div>`;
        }
        layer.innerHTML = html;
      }

      // Fast-fading tabular damage popups (white Kinetic, orange Explosive/Thermal, cyan Shock)
      const popLayer = damagePopupsLayerRef.current;
      if (popLayer) {
        const pops = t.damagePopups;
        let popHtml = '';
        for (let i = 0; i < pops.length; i++) {
          const p = pops[i];
          const px = (p.screenX * 100).toFixed(2);
          const py = ((p.screenY - p.age * 0.055) * 100).toFixed(2);
          const op = Math.max(0, 1 - p.age * p.age).toFixed(2);
          const fs = p.isCrit ? 14 : 11;
          popHtml += `<span style="position:absolute;left:${px}%;top:${py}%;transform:translate(-50%,-50%);opacity:${op};font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums;font-weight:700;font-size:${fs}px;color:${p.color};text-shadow:0 1px 2px rgba(0,0,0,0.95);letter-spacing:0.04em;pointer-events:none;white-space:nowrap;">${Math.round(p.value)}</span>`;
        }
        popLayer.innerHTML = popHtml;
      }

      if (perfTextRef.current && s.perfTelemetryEnabled) {
        const ps = s.perfStats;
        perfTextRef.current.textContent = `${ps.fps} FPS | ${ps.drawCalls} CALLS | ${Math.round(ps.triangles / 1000)}K TRIS | ${ps.backend}`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  // Floating Analog Drive Joystick handlers (bottom-left quadrant)
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioEngine.unlock();
    const cx = e.clientX;
    const cy = e.clientY;
    joyActiveRef.current = { id: e.pointerId, cx, cy };
    e.currentTarget.setPointerCapture(e.pointerId);

    if (joyGhostRef.current) joyGhostRef.current.style.opacity = '0';
    if (joyRingRef.current) {
      joyRingRef.current.style.opacity = '1';
      joyRingRef.current.style.left = `${cx}px`;
      joyRingRef.current.style.top = `${cy}px`;
    }
    if (joyPuckRef.current) {
      joyPuckRef.current.style.transform = 'translate(-50%, -50%) translate(0px, 0px)';
    }
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const j = joyActiveRef.current;
    if (!j || j.id !== e.pointerId) return;
    const dx = e.clientX - j.cx;
    const dy = e.clientY - j.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_RADIUS);
    const nx = dist > 0.001 ? (dx / dist) * (clamped / JOYSTICK_RADIUS) : 0;
    const ny = dist > 0.001 ? (dy / dist) * (clamped / JOYSTICK_RADIUS) : 0;

    if (joyPuckRef.current) {
      const px = nx * JOYSTICK_RADIUS;
      const py = ny * JOYSTICK_RADIUS;
      joyPuckRef.current.style.transform = `translate(-50%, -50%) translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    }

    // Small deadzone for clean straight-line tracking
    const steerDead = Math.abs(nx) < 0.08 ? 0 : (nx - Math.sign(nx) * 0.08) / 0.92;
    liveTouchInput.steer = Math.max(-1, Math.min(1, steerDead));
    if (ny < -0.08) {
      liveTouchInput.throttle = Math.min(1, (-ny - 0.08) / 0.92);
      liveTouchInput.brake = 0;
    } else if (ny > 0.08) {
      liveTouchInput.brake = Math.min(1, (ny - 0.08) / 0.92);
      liveTouchInput.throttle = 0;
    } else {
      liveTouchInput.throttle = 0;
      liveTouchInput.brake = 0;
    }
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyActiveRef.current?.id !== e.pointerId) return;
    joyActiveRef.current = null;
    liveTouchInput.throttle = 0;
    liveTouchInput.brake = 0;
    liveTouchInput.steer = 0;
    if (joyRingRef.current) joyRingRef.current.style.opacity = '0';
    if (joyGhostRef.current) joyGhostRef.current.style.opacity = '0.52';
    if (joyPuckRef.current) {
      joyPuckRef.current.style.transform = 'translate(-50%, -50%) translate(0px, 0px)';
    }
  };

  // Drag-sensitive FIRE button: holding fires continuously while dragging aims camera & crosshair
  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    audioEngine.unlock();
    firePtrRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    liveTouchInput.fire = true;
    liveCameraInput.isSwiping = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (fireBtnRef.current) fireBtnRef.current.dataset.active = '1';
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const f = firePtrRef.current;
    if (!f || f.id !== e.pointerId) return;
    e.stopPropagation();
    applyCameraSwipeDelta(e.clientX - f.x, e.clientY - f.y);
    f.x = e.clientX;
    f.y = e.clientY;
  };

  const handleFireEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePtrRef.current?.id !== e.pointerId) return;
    e.stopPropagation();
    firePtrRef.current = null;
    liveTouchInput.fire = false;
    liveCameraInput.isSwiping = false;
    if (fireBtnRef.current) fireBtnRef.current.dataset.active = '0';
  };

  if (phase === 'title') return null;

  const showDrivingHud = phase === 'playing' && !garageOpen && !photoMode;

  return (
    <>
      {/* Directional Crimson Hit Vignette & Shield-Break Pulse (zero backdrop-filter) */}
      {showDrivingHud && (
        <>
          <div
            ref={hitVignetteRef}
            className="fixed inset-0 z-12 pointer-events-none"
            style={{ opacity: 0, transition: 'opacity 60ms linear' }}
          />
          <div
            ref={shieldBreakRef}
            className="fixed inset-0 z-12 pointer-events-none border-[3px]"
            style={{ opacity: 0, borderColor: 'rgba(255,42,68,0)' }}
          />
        </>
      )}

      {/* Projected Color-Coded Enemy Class Markers */}
      {showDrivingHud && (
        <div
          ref={markersLayerRef}
          className="fixed inset-0 z-10 pointer-events-none overflow-hidden"
        />
      )}

      {/* Fast-Fading Tabular Damage Popups Layer */}
      {showDrivingHud && (
        <div
          ref={damagePopupsLayerRef}
          className="fixed inset-0 z-15 pointer-events-none overflow-hidden"
        />
      )}

      {/* Upper-Center Minimal Motorsport Crosshair Reticle at (50% X, 42% Y) */}
      {showDrivingHud && (
        <div
          ref={crosshairRef}
          data-hot="0"
          className="fixed z-20 pointer-events-none"
          style={{ left: '50%', top: '42%', width: 0, height: 0 }}
        >
          {/* Outer subtle rotated diamond frame */}
          <div
            data-ring="1"
            className="absolute transition-transform duration-75"
            style={{
              width: '18px',
              height: '18px',
              border: '1.5px solid rgba(248,250,252,0.45)',
              transform: 'translate(-50%,-50%) rotate(45deg)',
            }}
          />
          {/* 4 minimal motorsport ticks */}
          <span
            data-tick="1"
            className="absolute"
            style={{
              width: '8px',
              height: '1.5px',
              backgroundColor: '#00E5FF',
              left: '-20px',
              top: '-0.75px',
            }}
          />
          <span
            data-tick="1"
            className="absolute"
            style={{
              width: '8px',
              height: '1.5px',
              backgroundColor: '#00E5FF',
              left: '12px',
              top: '-0.75px',
            }}
          />
          <span
            data-tick="1"
            className="absolute"
            style={{
              width: '1.5px',
              height: '6px',
              backgroundColor: '#00E5FF',
              left: '-0.75px',
              top: '-18px',
            }}
          />
          <span
            data-tick="1"
            className="absolute"
            style={{
              width: '1.5px',
              height: '6px',
              backgroundColor: '#00E5FF',
              left: '-0.75px',
              top: '12px',
            }}
          />
          {/* Center dot */}
          <span
            data-tick="1"
            className="absolute rounded-full"
            style={{
              width: '3px',
              height: '3px',
              backgroundColor: '#00E5FF',
              left: '-1.5px',
              top: '-1.5px',
            }}
          />
          {/* Diagonal X Hit-Marker Flash (white normal / crimson crit) */}
          <div
            ref={hitMarkerRef}
            className="absolute pointer-events-none"
            style={{
              left: 0,
              top: 0,
              width: '30px',
              height: '30px',
              transform: 'translate(-50%, -50%)',
              opacity: 0,
            }}
          >
            <span
              data-xseg="1"
              className="absolute"
              style={{
                width: '8px',
                height: '2px',
                left: '2px',
                top: '5px',
                transform: 'rotate(45deg)',
                backgroundColor: '#FFFFFF',
              }}
            />
            <span
              data-xseg="1"
              className="absolute"
              style={{
                width: '8px',
                height: '2px',
                right: '2px',
                top: '5px',
                transform: 'rotate(-45deg)',
                backgroundColor: '#FFFFFF',
              }}
            />
            <span
              data-xseg="1"
              className="absolute"
              style={{
                width: '8px',
                height: '2px',
                left: '2px',
                bottom: '5px',
                transform: 'rotate(-45deg)',
                backgroundColor: '#FFFFFF',
              }}
            />
            <span
              data-xseg="1"
              className="absolute"
              style={{
                width: '8px',
                height: '2px',
                right: '2px',
                bottom: '5px',
                transform: 'rotate(45deg)',
                backgroundColor: '#FFFFFF',
              }}
            />
          </div>
          {/* Concise 1.5s Tactical Callout Banner right above crosshair */}
          <div
            ref={calloutRef}
            className="absolute chamfer-sm px-2.5 py-0.5 pointer-events-none"
            style={{
              left: 0,
              top: '-42px',
              transform: 'translate(-50%, -100%)',
              opacity: 0,
              backgroundColor: 'rgba(7, 10, 15, 0.86)',
              border: '1px solid rgba(255,255,255,0.2)',
              whiteSpace: 'nowrap',
            }}
          >
            <div
              ref={calloutTextRef}
              className="font-display italic font-bold text-xs tracking-[0.16em] uppercase"
            />
          </div>
          {/* Compact Railgun Charge Bar below crosshair (zero backdrop-filter) */}
          <div
            ref={laserChargeWrapRef}
            className="absolute pointer-events-none"
            style={{
              left: 0,
              top: '28px',
              transform: 'translate(-50%, 0)',
              width: '74px',
              height: '5px',
              backgroundColor: 'rgba(7, 10, 15, 0.9)',
              border: '1px solid rgba(255, 138, 42, 0.72)',
              opacity: 0,
              transition: 'opacity 60ms linear',
            }}
          >
            <div
              ref={laserChargeBarRef}
              className="h-full bg-[#FF6B1A]"
              style={{ width: '0%' }}
            />
          </div>
        </div>
      )}

      {/* Invisible Left-Thumb Floating Analog Drive Joystick Quadrant (Default Mode) */}
      {showDrivingHud && controlMode === 'joystick' && (
        <>
          <div
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            aria-label="Analog Drive Joystick Zone"
            className="fixed left-0 bottom-0 z-20 touch-none select-none cursor-grab active:cursor-grabbing"
            style={{ width: '44%', height: '52%' }}
          />

          {/* Subtle resting chamfered anchor indicator */}
          <div
            ref={joyGhostRef}
            className="fixed z-10 pointer-events-none transition-opacity duration-150"
            style={{
              left: 'max(76px, calc(76px + env(safe-area-inset-left)))',
              bottom: 'max(76px, calc(76px + env(safe-area-inset-bottom)))',
              transform: 'translate(-50%, 50%)',
              opacity: 0.52,
            }}
          >
            <div className="w-[84px] h-[84px] chamfer-sm border border-white/25 bg-black/25 flex items-center justify-center relative">
              <div className="w-8 h-8 chamfer-sm border border-[#00E5FF]/55 bg-[#00E5FF]/12" />
              <span className="absolute top-1 text-[7px] font-mono-num tracking-[0.14em] text-[#94A3B8]">
                DRIVE
              </span>
            </div>
          </div>

          {/* Active floating joystick spawned under thumb */}
          <div
            ref={joyRingRef}
            className="fixed z-30 pointer-events-none"
            style={{
              left: '96px',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              opacity: 0,
              transition: 'opacity 90ms ease',
            }}
          >
            <div
              className="chamfer-sm border-2 border-[#00E5FF]/80 bg-[#070A0F]/60 relative"
              style={{ width: `${JOYSTICK_RADIUS * 2}px`, height: `${JOYSTICK_RADIUS * 2}px` }}
            >
              <div
                ref={joyPuckRef}
                className="absolute left-1/2 top-1/2 w-11 h-11 chamfer-sm border border-[#00E5FF] bg-[#00E5FF]/28"
                style={{ transform: 'translate(-50%, -50%) translate(0px, 0px)' }}
              />
            </div>
          </div>
        </>
      )}

      {/* Main Non-Blocking Horizontal AAA Combat HUD */}
      {!photoMode && (
        <div
          className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-3 pt-3 sm:px-4 sm:pt-4"
          style={{ paddingBottom: 'max(26px, calc(26px + env(safe-area-inset-bottom)))' }}
        >
          {/* TOP BAR */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-Left: Open-City Radar Minimap + District Name underneath */}
            <div className="flex flex-col gap-1">
              {showDrivingHud && (
                <>
                  <div className="hud-surface chamfer-sm p-1 overflow-hidden">
                    <canvas
                      ref={radarCanvasRef}
                      width={108}
                      height={84}
                      className="block w-[92px] h-[72px] sm:w-[116px] sm:h-[90px]"
                    />
                    <div
                      ref={districtRef}
                      className="hud-label text-[9px] tracking-[0.14em] text-[#00E5FF] text-center pt-1 pb-0.5 truncate max-w-[92px] sm:max-w-[116px]"
                    >
                      CENTRAL NEXUS
                    </div>
                  </div>
                  <div
                    ref={waveBadgeRef}
                    className="hud-surface chamfer-sm px-2 py-0.5 text-[9px] font-mono-num font-bold tracking-[0.14em] text-[#F8FAFC] text-center border-white/15"
                  >
                    WAVE 1
                  </div>
                </>
              )}
              {fallbackAssetsActive && (
                <div className="hud-surface chamfer-sm px-2 py-0.5 text-[9px] font-mono-num text-[#F59E0B] max-w-[180px] truncate">
                  {fallbackAssetLabel}
                </div>
              )}
            </div>

            {/* Top-Center: Transient Alert Stripe */}
            <div className="flex-1 flex flex-col items-center gap-1.5 max-w-sm mx-2">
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
                  <div className="hud-label text-[9px] tracking-[0.2em] text-[#94A3B8]">
                    {alertStripe.tag}
                  </div>
                  <div className="font-display italic font-bold text-sm text-[#F8FAFC] leading-tight">
                    {alertStripe.headline}
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Compact Monochrome SVG Icon Bar */}
            <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={toggleAutoFire}
                title="Toggle Auto-Fire"
                aria-label="Toggle Auto-Fire"
                className={`hud-surface chamfer-sm px-2 h-8 sm:h-9 text-[9px] font-mono-num tracking-[0.1em] border cursor-pointer ${
                  autoFire ? 'text-[#00E5FF] border-[#00E5FF]/65' : 'text-[#94A3B8]'
                }`}
              >
                AUTO {autoFire ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={cycleCameraMode}
                title={`Camera (${cameraMode.toUpperCase()})`}
                aria-label="Switch Camera"
                className="hud-surface chamfer-sm w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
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
                className="hud-surface chamfer-sm w-8 h-8 sm:w-9 sm:h-9 hidden sm:flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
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
                className={`hud-surface chamfer-sm w-8 h-8 sm:w-9 sm:h-9 hidden sm:flex items-center justify-center cursor-pointer ${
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
                className="hud-surface chamfer-sm w-8 h-8 sm:w-9 sm:h-9 hidden md:flex items-center justify-center text-[#F8FAFC] hover:border-[#00E5FF]/60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="3" y="5" width="18" height="14" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
              <UtilityMenuButton
                variant="hud"
                onOpenPause={() => {
                  setPauseTab('main');
                  togglePause();
                }}
              />
            </div>
          </div>

          {/* Perf Telemetry Bar (opt-in inside Settings) */}
          {perfTelemetryEnabled && (
            <div className="fixed top-[56px] right-3 sm:right-4 z-30 hud-surface chamfer-sm px-2.5 py-1">
              <div ref={perfTextRef} className="font-mono-num text-[10px] text-[#00E5FF] tracking-[0.08em]">
                0 FPS | 0 CALLS | 0K TRIS | {gpuBackend}
              </div>
            </div>
          )}

          {/* BOTTOM BAR: Raised safe-area ergonomic two-thumb combat controls */}
          {showDrivingHud && (
            <div className="flex items-end justify-between gap-2">
              {/* Left Side: Empty spacer for floating joystick OR Classic Steer Pads */}
              <div className="flex items-end gap-2">
                {controlMode === 'pads' ? (
                  <div className="pointer-events-auto flex items-center gap-2">
                    <button
                      type="button"
                      onPointerDown={() => {
                        audioEngine.unlock();
                        liveTouchInput.steer = -1;
                      }}
                      onPointerUp={() => {
                        liveTouchInput.steer = 0;
                      }}
                      onPointerLeave={() => {
                        liveTouchInput.steer = 0;
                      }}
                      onPointerCancel={() => {
                        liveTouchInput.steer = 0;
                      }}
                      aria-label="Steer Left"
                      className="hud-surface chamfer-sm w-14 h-14 flex items-center justify-center text-[#F8FAFC] active:border-[#00E5FF] cursor-pointer"
                    >
                      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <path d="M15 6l-6 6 6 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => {
                        audioEngine.unlock();
                        liveTouchInput.steer = 1;
                      }}
                      onPointerUp={() => {
                        liveTouchInput.steer = 0;
                      }}
                      onPointerLeave={() => {
                        liveTouchInput.steer = 0;
                      }}
                      onPointerCancel={() => {
                        liveTouchInput.steer = 0;
                      }}
                      aria-label="Steer Right"
                      className="hud-surface chamfer-sm w-14 h-14 flex items-center justify-center text-[#F8FAFC] active:border-[#00E5FF] cursor-pointer"
                    >
                      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <div className="w-24 sm:w-32" />
                )}
              </div>

              {/* Center-Compact Speed / Gear / Armor / Shield / Boost Cluster */}
              <div className="hud-surface chamfer-sm px-2.5 py-1.5 min-w-[144px] sm:min-w-[172px]">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <div
                      ref={speedRef}
                      className="font-mono-num font-bold text-xl sm:text-2xl leading-none text-[#F8FAFC]"
                    >
                      000
                    </div>
                    <span className="hud-label text-[8px] text-[#94A3B8]">KM/H</span>
                  </div>
                  <div
                    ref={gearRef}
                    className="font-display italic font-bold text-lg sm:text-xl leading-none text-[#00E5FF]"
                  >
                    N
                  </div>
                </div>
                <div className="flex items-center gap-1 mt-1">
                  <div className="flex-1 h-1.5 bg-black/70 border border-white/10">
                    <div ref={hpBarRef} className="h-full bg-[#10B981]" style={{ width: '100%' }} />
                  </div>
                  <div className="w-10 h-1.5 bg-black/70 border border-white/10">
                    <div ref={shieldBarRef} className="h-full bg-[#38BDF8]" style={{ width: '100%' }} />
                  </div>
                </div>
                <div className="w-full h-1 bg-black/60 mt-1">
                  <div ref={nitroBarRef} className="h-full bg-[#FACC15]" style={{ width: '100%' }} />
                </div>
              </div>

              {/* Right Thumb Zone: 4-Slot Weapon Selector + Arc Utility Buttons + Drag-Sensitive FIRE */}
              <div className="pointer-events-auto flex flex-col items-end gap-2">
                {/* 4-Slot Weapon Selector Strip (VULCAN / LASER / MISSILE / SHOCK) + Thermal Overheat & Cooldown Strips */}
                <div className="flex items-center gap-1">
                  {WEAPON_SLOTS.map((w) => {
                    const selected = activeWeapon === w.id;
                    const hasStrip = w.id === 'missile' || w.id === 'laser' || w.id === 'shock';
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          audioEngine.unlock();
                          setActiveWeapon(w.id);
                        }}
                        className={`relative overflow-hidden hud-surface chamfer-sm px-2 pt-1 pb-1.5 text-[8px] sm:text-[9px] font-mono-num tracking-[0.08em] cursor-pointer transition-colors ${
                          selected
                            ? 'text-[#00E5FF] border-[#00E5FF] bg-[#00E5FF]/15'
                            : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                        }`}
                      >
                        {w.label}
                        {hasStrip && (
                          <div className="absolute left-0 right-0 bottom-0 h-[2px] bg-black/70">
                            <div
                              ref={(el) => {
                                weaponBarRefs.current[w.id] = el;
                              }}
                              className="h-full"
                              style={{
                                width: w.id === 'laser' ? '0%' : '100%',
                                backgroundColor: w.id === 'laser' ? '#FACC15' : '#00E5FF',
                              }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-end gap-2">
                  {/* Classic Pads Gas/Brake fallback */}
                  {controlMode === 'pads' && (
                    <div className="flex items-end gap-1.5 mr-1">
                      <button
                        type="button"
                        onPointerDown={() => {
                          audioEngine.unlock();
                          liveTouchInput.brake = 1;
                        }}
                        onPointerUp={() => {
                          liveTouchInput.brake = 0;
                        }}
                        onPointerLeave={() => {
                          liveTouchInput.brake = 0;
                        }}
                        onPointerCancel={() => {
                          liveTouchInput.brake = 0;
                        }}
                        className="hud-surface chamfer-sm w-11 h-12 flex items-center justify-center font-mono-num text-[9px] font-bold text-[#FF4D6A] active:border-[#FF2A44] cursor-pointer"
                      >
                        BRK
                      </button>
                      <button
                        type="button"
                        onPointerDown={() => {
                          audioEngine.unlock();
                          liveTouchInput.throttle = 1;
                        }}
                        onPointerUp={() => {
                          liveTouchInput.throttle = 0;
                        }}
                        onPointerLeave={() => {
                          liveTouchInput.throttle = 0;
                        }}
                        onPointerCancel={() => {
                          liveTouchInput.throttle = 0;
                        }}
                        className="hud-surface chamfer-sm w-12 h-16 flex items-center justify-center font-mono-num text-[10px] font-bold text-[#10B981] active:border-[#10B981] cursor-pointer"
                      >
                        GAS
                      </button>
                    </div>
                  )}

                  {/* Angled Arc Action Buttons around FIRE (zero keyboard hint labels!) */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={toggleFreeLook}
                      aria-label="Toggle Free Look"
                      className={`hud-surface chamfer-sm px-2.5 h-10 flex items-center justify-center font-mono-num text-[9px] font-bold tracking-[0.08em] cursor-pointer ${
                        freeLook ? 'text-[#00E5FF] border-[#00E5FF]' : 'text-[#CBD5E1]'
                      }`}
                    >
                      FREE LOOK
                    </button>
                    <button
                      type="button"
                      onClick={triggerCamReset}
                      aria-label="Reset Camera"
                      className="hud-surface chamfer-sm px-2.5 h-10 flex items-center justify-center font-mono-num text-[9px] font-bold tracking-[0.08em] text-[#CBD5E1] active:border-[#00E5FF] cursor-pointer"
                    >
                      CAM RESET
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => {
                        audioEngine.unlock();
                        liveTouchInput.nitro = true;
                      }}
                      onPointerUp={() => {
                        liveTouchInput.nitro = false;
                      }}
                      onPointerLeave={() => {
                        liveTouchInput.nitro = false;
                      }}
                      onPointerCancel={() => {
                        liveTouchInput.nitro = false;
                      }}
                      aria-label="Boost"
                      className="hud-surface chamfer-sm px-2.5 h-10 col-span-2 flex items-center justify-center font-mono-num text-[10px] font-bold tracking-[0.12em] text-[#FACC15] active:border-[#FACC15] cursor-pointer"
                    >
                      BOOST
                    </button>
                  </div>

                  {/* Large Drag-Sensitive FIRE Trigger (Hold = Shoot, Drag = Aim Camera) */}
                  <button
                    ref={fireBtnRef}
                    type="button"
                    data-active="0"
                    onPointerDown={handleFireDown}
                    onPointerMove={handleFireMove}
                    onPointerUp={handleFireEnd}
                    onPointerCancel={handleFireEnd}
                    aria-label="Fire and Aim"
                    className="hud-surface chamfer-sm w-[78px] h-[78px] sm:w-[86px] sm:h-[86px] flex flex-col items-center justify-center text-[#FF4D6A] border-[#FF2A44]/75 touch-none select-none cursor-crosshair data-[active=1]:bg-[#FF2A44]/28 data-[active=1]:border-[#FF2A44] data-[active=1]:text-[#FFFFFF]"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="w-6 h-6 mb-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                    >
                      <circle cx="12" cy="12" r="6" />
                      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                    </svg>
                    <span className="font-mono-num text-[11px] font-bold tracking-[0.12em]">
                      FIRE
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Defeated Respawn Overlay */}
      {defeated && phase === 'playing' && (() => {
        const dt = useGameStore.getState().telemetry;
        const deadWave = Math.max(1, dt.playerDeadWave || dt.wave || 1);
        const deadKills = Math.max(0, dt.playerDeadKills || dt.kills || 0);
        return (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72">
            <div className="hud-surface chamfer-sm p-6 text-center max-w-sm border-[#FF2A44]/80">
              <div className="hud-label text-[10px] tracking-[0.24em] text-[#FF4D6A]">
                Combat Terminated
              </div>
              <div className="font-display italic font-bold text-2xl sm:text-3xl text-[#F8FAFC] mt-1">
                CHASSIS DESTROYED
              </div>
              <div className="mt-3 px-3 py-2 border border-white/15 bg-black/50 font-mono-num text-xs tracking-[0.12em] text-[#E2E8F0]">
                SURVIVED WAVE <span className="text-[#00E5FF] font-bold">{deadWave}</span> / KILLS{' '}
                <span className="text-[#FF4D6A] font-bold">{deadKills}</span>
              </div>
              <button
                type="button"
                onClick={triggerRestart}
                className="mt-5 chamfer-cta px-8 py-3 bg-[#F8FAFC] text-[#080B10] font-display italic font-bold uppercase tracking-[0.12em] hover:bg-[#00E5FF] cursor-pointer"
              >
                Redeploy
              </button>
            </div>
          </div>
        );
      })()}

      {/* Pause Modal + Control Mode + Perf Telemetry + Threat Selector */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="hud-surface chamfer-sm w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
              <div>
                <div className="hud-label text-[10px] tracking-[0.2em] text-[#00E5FF]">
                  Apex Warlord
                </div>
                <div className="font-display italic font-bold text-2xl text-[#F8FAFC] leading-none">
                  {pauseTab === 'settings' ? 'SETTINGS' : 'TACTICAL PAUSE'}
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPauseTab('main')}
                  className={`chamfer-sm px-2.5 py-1 text-[10px] font-mono-num border cursor-pointer ${
                    pauseTab === 'main'
                      ? 'border-[#00E5FF] text-[#00E5FF]'
                      : 'border-white/15 text-[#94A3B8]'
                  }`}
                >
                  MAIN
                </button>
                <button
                  type="button"
                  onClick={() => setPauseTab('settings')}
                  className={`chamfer-sm px-2.5 py-1 text-[10px] font-mono-num border cursor-pointer ${
                    pauseTab === 'settings'
                      ? 'border-[#00E5FF] text-[#00E5FF]'
                      : 'border-white/15 text-[#94A3B8]'
                  }`}
                >
                  SETTINGS
                </button>
              </div>
            </div>

            {pauseTab === 'main' ? (
              <div className="flex flex-col gap-4">
                <div className="border border-white/12 bg-black/30 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="hud-label text-[10px] tracking-[0.18em] text-[#94A3B8]">
                      Threat Level Selector
                    </span>
                    <span className="font-mono-num text-xs font-bold text-[#00E5FF]">
                      LV.{sliderLevel}
                    </span>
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

                <button
                  type="button"
                  onClick={replayIntroMovie}
                  className="w-full chamfer-sm py-2 border border-[#FF6B1A]/60 bg-[#FF6B1A]/12 font-mono-num text-[11px] font-bold tracking-[0.14em] text-[#FDBA74] hover:bg-[#FF6B1A]/25 cursor-pointer"
                >
                  REPLAY INTRO MOVIE
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* Control Mode Toggle: Analog Joystick vs Classic Pads */}
                <div className="border border-white/12 p-3 bg-black/25">
                  <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC] mb-2">
                    Control Mode
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setControlMode('joystick')}
                      className={`chamfer-sm py-2 text-[10px] font-mono-num font-bold border cursor-pointer ${
                        controlMode === 'joystick'
                          ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                          : 'border-white/15 text-[#94A3B8]'
                      }`}
                    >
                      ANALOG JOYSTICK
                    </button>
                    <button
                      type="button"
                      onClick={() => setControlMode('pads')}
                      className={`chamfer-sm py-2 text-[10px] font-mono-num font-bold border cursor-pointer ${
                        controlMode === 'pads'
                          ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                          : 'border-white/15 text-[#94A3B8]'
                      }`}
                    >
                      CLASSIC PADS
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border border-white/12 p-3 bg-black/25">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">
                      GPU Backend
                    </div>
                    <div className="font-mono-num text-xs text-[#00E5FF]">{gpuBackend}</div>
                  </div>
                </div>

                <label className="flex items-center justify-between border border-white/12 p-3 bg-black/25 cursor-pointer">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">
                      Performance Telemetry
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      Show live FPS, draw calls &amp; triangles
                    </div>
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
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">
                      Auto-Fire Lock Turret
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      Off by default for manual turret aim
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoFire}
                    onChange={toggleAutoFire}
                    className="w-4 h-4 accent-[#00E5FF]"
                  />
                </label>

                <label className="flex items-center justify-between border border-white/12 p-3 bg-black/25 cursor-pointer">
                  <div>
                    <div className="hud-label text-[10px] tracking-[0.16em] text-[#F8FAFC]">
                      Haptics Vibration
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      Android tactile recoil, blasts &amp; stunt landings
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={hapticsEnabled}
                    onChange={toggleHaptics}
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
