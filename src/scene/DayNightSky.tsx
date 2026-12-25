import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame, useThree } from '@react-three/fiber';
import {
  getCinematicDayPhase,
  resolvePhaseForMode,
  sampleDayNightState,
  type DayNightState,
} from '../engine/dayNightCycle';
import { getCrescentMoonTexture } from '../engine/cityTextures';
import { useGameStore } from '../store/gameStore';

// Zero-alloc mutable bridge shared across CityWorld, MarbleDomeAndF1, VehicleRig & WorldScene
export const dayNightBridge = {
  state: sampleDayNightState(0.04) as DayNightState,
  nightFactor: 1.0,
  sunsetFactor: 0.0,
  autoClockSec: 18, // starts right in golden dusk/early twilight for dramatic mood!
};

function createStarfieldGeometry(count = 650): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  let seed = 918273645;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(rand() * 0.92); // upper hemisphere only
    const r = 1880;
    positions[i * 3 + 0] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geo;
}

function createSkyCanvasTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { canvas, ctx, tex };
}

export function DayNightSky() {
  const { scene, gl } = useThree();
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const sunMeshRef = useRef<THREE.Mesh>(null);
  const moonMeshRef = useRef<THREE.Mesh>(null);
  const starsRef = useRef<THREE.Points>(null);

  const lastSkyPaintRef = useRef(-1);
  const skyBundle = useMemo(() => createSkyCanvasTexture(), []);
  const starGeo = useMemo(() => createStarfieldGeometry(650), []);

  const mats = useMemo(() => {
    const skyMat = new THREE.MeshBasicNodeMaterial();
    skyMat.map = skyBundle.tex;
    skyMat.side = THREE.BackSide;
    skyMat.depthWrite = false;
    skyMat.fog = false;

    const sunMat = new THREE.MeshBasicNodeMaterial();
    sunMat.color.set('#fff3c4');
    sunMat.fog = false;
    sunMat.depthWrite = false;

    const moonMat = new THREE.MeshBasicNodeMaterial();
    moonMat.map = getCrescentMoonTexture();
    moonMat.transparent = true;
    moonMat.fog = false;
    moonMat.depthWrite = false;
    moonMat.side = THREE.DoubleSide;

    const starMat = new THREE.PointsMaterial({
      color: '#dbeafe',
      size: 4.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    });

    return { skyMat, sunMat, moonMat, starMat };
  }, [skyBundle]);

  useEffect(() => {
    return () => {
      skyBundle.tex.dispose();
      starGeo.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [skyBundle, starGeo, mats]);

  const _bgCol = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const store = useGameStore.getState();

    // Sync sky clock seamlessly with both Live Gameplay (240s cycle) & 3-min Intro Cinematic!
    let phase: number;
    if (store.gameMode === 'ENTRY_CINEMATIC' && store.timeOfDayMode === 'auto') {
      phase = getCinematicDayPhase(store.cinematicTelemetry.t);
    } else {
      if (store.timeOfDayMode === 'auto') {
        dayNightBridge.autoClockSec = (dayNightBridge.autoClockSec + dt) % 240.0;
      }
      phase = resolvePhaseForMode(store.timeOfDayMode, dayNightBridge.autoClockSec);
    }

    const state = sampleDayNightState(phase);
    dayNightBridge.state = state;
    dayNightBridge.nightFactor = state.nightFactor;
    dayNightBridge.sunsetFactor = state.sunsetFactor;

    // Paint lightweight 4x128 gradient canvas only when phase moves meaningfully (<= 20 Hz feel, zero GC!)
    if (Math.abs(state.phase - lastSkyPaintRef.current) > 0.0025 || lastSkyPaintRef.current < 0) {
      lastSkyPaintRef.current = state.phase;
      const g = skyBundle.ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0.0, state.skyTopColor);
      g.addColorStop(0.48, state.skyHorizonColor);
      g.addColorStop(0.56, state.fogColor);
      g.addColorStop(1.0, '#0a0f18');
      skyBundle.ctx.fillStyle = g;
      skyBundle.ctx.fillRect(0, 0, 4, 128);
      skyBundle.tex.needsUpdate = true;
    }

    // Sync scene fog, background & ACES exposure seamlessly
    _bgCol.set(state.fogColor);
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(_bgCol);
    }
    if (scene.fog && 'color' in scene.fog && scene.fog.color instanceof THREE.Color) {
      scene.fog.color.copy(_bgCol);
      if ('density' in scene.fog) {
        (scene.fog as THREE.FogExp2).density = state.fogDensity;
      }
    }
    gl.toneMappingExposure = state.exposure;

    // Hand off single shadowless key DirectionalLight cleanly from Sun -> Moon
    if (keyLightRef.current) {
      keyLightRef.current.position.set(
        state.activeKeyDir[0] * 600,
        state.activeKeyDir[1] * 600,
        state.activeKeyDir[2] * 600
      );
      keyLightRef.current.color.set(state.activeKeyColor);
      keyLightRef.current.intensity = state.activeKeyIntensity;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(state.hemiSkyColor);
      hemiLightRef.current.groundColor.set(state.hemiGroundColor);
      hemiLightRef.current.intensity = state.hemiIntensity;
    }

    // Orbit sun disk & moon sprite
    if (sunMeshRef.current) {
      sunMeshRef.current.visible = state.sunElevation > -0.1;
      sunMeshRef.current.position.set(state.sunDir[0] * 1700, state.sunDir[1] * 1700, state.sunDir[2] * 1700);
      mats.sunMat.color.set(state.sunsetFactor > 0.35 ? '#ffb35c' : '#fff5cf');
    }
    if (moonMeshRef.current) {
      moonMeshRef.current.visible = state.moonElevation > -0.06;
      moonMeshRef.current.position.set(state.moonDir[0] * 1650, state.moonDir[1] * 1650, state.moonDir[2] * 1650);
      moonMeshRef.current.lookAt(0, 0, 0);
    }
    if (starsRef.current) {
      starsRef.current.visible = state.starOpacity > 0.02;
      mats.starMat.opacity = state.starOpacity * 0.92;
    }
  });

  return (
    <group name="day-night-sky-system">
      <directionalLight ref={keyLightRef} position={[220, 320, -240]} intensity={1.85} color="#ffe0b2" />
      <hemisphereLight ref={hemiLightRef} args={['#6f96cc', '#1d222b', 0.88]} />

      <mesh material={mats.skyMat}>
        <sphereGeometry args={[2100, 24, 16]} />
      </mesh>

      <mesh ref={sunMeshRef} material={mats.sunMat}>
        <sphereGeometry args={[52, 12, 12]} />
      </mesh>

      <mesh ref={moonMeshRef} material={mats.moonMat}>
        <planeGeometry args={[220, 220]} />
      </mesh>

      {/* Lightweight 1-draw-call starry sky dome visible at night */}
      <points ref={starsRef} geometry={starGeo} material={mats.starMat} />
    </group>
  );
}
