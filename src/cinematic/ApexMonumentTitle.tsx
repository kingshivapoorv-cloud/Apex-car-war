import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { getCinematicTextures } from './CinematicTextures';
import type { MonumentMode } from './CinematicTimeline';

// Module-scope scratch math objects (zero allocations inside useFrame!)
const _tmpV3 = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _tmpMat4 = new THREE.Matrix4();

export interface ApexMonumentApi {
  sync: (mode: MonumentMode, crackP: number, smashT: number, hl: number, asmP?: number) => void;
}

export interface ApexMonumentTitleProps {
  visible: boolean;
  modeRef: { current: MonumentMode };
  crackProgressRef: { current: number };
  smashElapsedRef: { current: number };
  headlightIntensityRef: { current: number };
  assemblyProgressRef?: { current: number }; // Pre-wired hook for Prompt 4 slow-mo formation!
}

// Helper: italicized motorsport forward slant (~10 degrees)
const SLANT = 0.175;
function pt(x: number, y: number, h: number): [number, number] {
  return [x + (y - h * 0.5) * SLANT, y];
}

function makeShape(
  outer: Array<[number, number]>,
  holes?: Array<Array<[number, number]>>
): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < outer.length; i++) s.lineTo(outer[i][0], outer[i][1]);
  s.closePath();
  if (holes) {
    for (const h of holes) {
      const p = new THREE.Path();
      p.moveTo(h[0][0], h[0][1]);
      for (let i = 1; i < h.length; i++) p.lineTo(h[i][0], h[i][1]);
      p.closePath();
      s.holes.push(p);
    }
  }
  return s;
}

// Bespoke razor-sharp italicized heavy motorsport vector shapes (normalized per width w, height h)
function buildLetterA(w: number, h: number, withOpenVoid: boolean): THREE.Shape {
  const t = w * 0.28;
  const outer: Array<[number, number]> = [
    pt(0, 0, h),
    pt(t, 0, h),
    pt(w * 0.34, h * 0.27, h),
    pt(w * 0.66, h * 0.27, h),
    pt(w - t, 0, h),
    pt(w, 0, h),
    pt(w * 0.62, h, h),
    pt(w * 0.38, h, h),
  ];
  if (withOpenVoid) {
    const hole: Array<[number, number]> = [
      pt(w * 0.37, h * 0.43, h),
      pt(w * 0.63, h * 0.43, h),
      pt(w * 0.5, h * 0.78, h),
    ];
    return makeShape(outer, [hole]);
  }
  const smallHole: Array<[number, number]> = [
    pt(w * 0.41, h * 0.44, h),
    pt(w * 0.59, h * 0.44, h),
    pt(w * 0.5, h * 0.73, h),
  ];
  return makeShape(outer, [smallHole]);
}

function buildLetterP(w: number, h: number): THREE.Shape {
  const t = w * 0.29;
  const outer: Array<[number, number]> = [
    pt(0, 0, h),
    pt(t, 0, h),
    pt(t, h * 0.36, h),
    pt(w * 0.84, h * 0.36, h),
    pt(w, h * 0.52, h),
    pt(w, h * 0.86, h),
    pt(w * 0.84, h, h),
    pt(0, h, h),
  ];
  const hole: Array<[number, number]> = [
    pt(t, h * 0.56, h),
    pt(w - t * 0.82, h * 0.56, h),
    pt(w - t * 0.82, h * 0.79, h),
    pt(t, h * 0.79, h),
  ];
  return makeShape(outer, [hole]);
}

function buildLetterE(w: number, h: number): THREE.Shape {
  const t = w * 0.28;
  const bar = h * 0.21;
  return makeShape([
    pt(0, 0, h),
    pt(w, 0, h),
    pt(w * 0.94, bar, h),
    pt(t, bar, h),
    pt(t, h * 0.4, h),
    pt(w * 0.82, h * 0.4, h),
    pt(w * 0.76, h * 0.6, h),
    pt(t, h * 0.6, h),
    pt(t, h - bar, h),
    pt(w, h - bar, h),
    pt(w, h, h),
    pt(0, h, h),
  ]);
}

function buildLetterX(w: number, h: number): THREE.Shape {
  const arm = w * 0.27;
  return makeShape([
    pt(0, 0, h),
    pt(arm, 0, h),
    pt(w * 0.5, h * 0.34, h),
    pt(w - arm, 0, h),
    pt(w, 0, h),
    pt(w * 0.67, h * 0.5, h),
    pt(w, h, h),
    pt(w - arm, h, h),
    pt(w * 0.5, h * 0.66, h),
    pt(arm, h, h),
    pt(0, h, h),
    pt(w * 0.33, h * 0.5, h),
  ]);
}

function buildLetterC(w: number, h: number): THREE.Shape {
  const t = w * 0.27;
  return makeShape([
    pt(w * 0.14, 0, h),
    pt(w, 0, h),
    pt(w * 0.94, h * 0.24, h),
    pt(t * 1.05, h * 0.24, h),
    pt(t * 1.05, h * 0.76, h),
    pt(w * 0.98, h * 0.76, h),
    pt(w, h, h),
    pt(w * 0.14, h, h),
    pt(0, h * 0.82, h),
    pt(0, h * 0.18, h),
  ]);
}

function buildLetterR(w: number, h: number): THREE.Shape {
  const t = w * 0.28;
  const outer: Array<[number, number]> = [
    pt(0, 0, h),
    pt(t, 0, h),
    pt(t, h * 0.36, h),
    pt(w * 0.44, h * 0.36, h),
    pt(w * 0.72, 0, h),
    pt(w * 1.02, 0, h),
    pt(w * 0.72, h * 0.4, h),
    pt(w * 0.96, h * 0.54, h),
    pt(w * 0.96, h * 0.85, h),
    pt(w * 0.8, h, h),
    pt(0, h, h),
  ];
  const hole: Array<[number, number]> = [
    pt(t, h * 0.57, h),
    pt(w * 0.69, h * 0.57, h),
    pt(w * 0.69, h * 0.79, h),
    pt(t, h * 0.79, h),
  ];
  return makeShape(outer, [hole]);
}

function buildLetterW(w: number, h: number): THREE.Shape {
  const t = w * 0.19;
  return makeShape([
    pt(0, h, h),
    pt(t, h, h),
    pt(w * 0.28, h * 0.32, h),
    pt(w * 0.43, h * 0.76, h),
    pt(w * 0.57, h * 0.76, h),
    pt(w * 0.72, h * 0.32, h),
    pt(w - t, h, h),
    pt(w, h, h),
    pt(w * 0.82, 0, h),
    pt(w * 0.64, 0, h),
    pt(w * 0.5, h * 0.44, h),
    pt(w * 0.36, 0, h),
    pt(w * 0.18, 0, h),
  ]);
}

function buildTornFlagShape(mirror: boolean): THREE.Shape {
  const dir = mirror ? 1 : -1;
  const pts: Array<[number, number]> = [
    [0, 0.2],
    [dir * 2.1, -0.1],
    [dir * 3.45, 0.35],
    [dir * 2.75, 0.92],
    [dir * 3.7, 1.5],
    [dir * 2.95, 2.05],
    [dir * 3.9, 2.75],
    [dir * 1.9, 2.95],
    [0, 2.55],
  ];
  if (mirror) return makeShape(pts);
  return makeShape(pts.slice().reverse());
}

interface ShardSeed {
  origin: [number, number, number];
  vel: [number, number, number];
  spin: [number, number, number];
  scale: [number, number, number];
  isCrimson: boolean;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ApexMonumentTitle = forwardRef<ApexMonumentApi, ApexMonumentTitleProps>(function ApexMonumentTitle(
  {
    visible,
    modeRef,
    crackProgressRef,
    smashElapsedRef,
    headlightIntensityRef,
    assemblyProgressRef,
  },
  ref
) {
  const rootRef = useRef<THREE.Group>(null);
  const plinthRef = useRef<THREE.Mesh>(null);
  const dividerGroupRef = useRef<THREE.Group>(null);
  const crackGlowRef = useRef<THREE.Group>(null);
  const beamGroupRef = useRef<THREE.Group>(null);
  const redLightRef = useRef<THREE.PointLight>(null);
  const shardSilverRef = useRef<THREE.InstancedMesh>(null);
  const shardCrimsonRef = useRef<THREE.InstancedMesh>(null);
  const letterRefs = useRef<Record<string, THREE.Object3D | null>>({});

  const texPack = useMemo(() => getCinematicTextures(), []);

  // Multi-material PBR setup matching exact battle-scarred brushed silver, gunmetal, and WAR crimson specs
  const mats = useMemo(() => {
    const gunmetalFace = new THREE.MeshStandardNodeMaterial({
      color: '#1c2026',
      map: texPack.gunmetalColor,
      bumpMap: texPack.steelBump,
      bumpScale: 0.06,
      metalness: 0.86,
      roughness: 0.44,
    });
    const silverFace = new THREE.MeshStandardNodeMaterial({
      color: '#d4dce4',
      map: texPack.silverSteelColor,
      bumpMap: texPack.steelBump,
      bumpScale: 0.08,
      metalness: 0.88,
      roughness: 0.27,
    });
    const darkBevel = new THREE.MeshStandardNodeMaterial({
      color: '#20252d',
      metalness: 0.92,
      roughness: 0.24,
    });
    const warCrimsonFace = new THREE.MeshStandardNodeMaterial({
      color: '#cc141c',
      map: texPack.warCrimsonColor,
      bumpMap: texPack.warCrimsonBump,
      bumpScale: 0.09,
      metalness: 0.65,
      roughness: 0.35,
    });
    const wornSteelBevel = new THREE.MeshStandardNodeMaterial({
      color: '#9aa4b0',
      metalness: 0.9,
      roughness: 0.26,
    });
    const flagMat = new THREE.MeshStandardNodeMaterial({
      color: '#d8dce2',
      map: texPack.checkeredFlagColor,
      metalness: 0.35,
      roughness: 0.56,
      side: THREE.DoubleSide,
    });
    const dividerCore = new THREE.MeshBasicNodeMaterial({
      color: '#ff2229',
    });
    const dividerFlare = new THREE.MeshBasicNodeMaterial({
      color: '#ff2b33',
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const crackMat = new THREE.MeshBasicNodeMaterial({
      color: '#ff7a18',
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const beamMat = new THREE.MeshBasicNodeMaterial({
      color: '#fff4cc',
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shadowMat = new THREE.MeshBasicNodeMaterial({
      map: texPack.contactShadowColor,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    return {
      gunmetalFace,
      silverFace,
      darkBevel,
      warCrimsonFace,
      wornSteelBevel,
      flagMat,
      dividerCore,
      dividerFlare,
      crackMat,
      beamMat,
      shadowMat,
    };
  }, [texPack]);

  // Sculpted extruded geometries for ALL 6 layers + 48 sharp beveled armor shards
  const geos = useMemo(() => {
    // Layer 1: Trapezoidal armored gunmetal plinth
    const plinthShape = makeShape([
      [-10.7, 0.0],
      [10.7, 0.0],
      [8.6, 3.55],
      [7.8, 3.55],
      [7.35, 6.45],
      [-7.35, 6.45],
      [-7.8, 3.55],
      [-8.6, 3.55],
    ]);
    const plinth = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 1.9,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.22,
      bevelSegments: 2,
    });

    const upperExtrude = {
      depth: 1.55,
      bevelEnabled: true,
      bevelThickness: 0.24,
      bevelSize: 0.16,
      bevelSegments: 3,
    };
    const lowerExtrude = {
      depth: 1.35,
      bevelEnabled: true,
      bevelThickness: 0.2,
      bevelSize: 0.14,
      bevelSegments: 3,
    };

    // Upper row "APEX" (height 3.15u, y = 3.70..6.85)
    const uh = 3.15;
    const A = new THREE.ExtrudeGeometry(buildLetterA(3.3, uh, true), upperExtrude);
    const P = new THREE.ExtrudeGeometry(buildLetterP(2.9, uh), upperExtrude);
    const E = new THREE.ExtrudeGeometry(buildLetterE(2.85, uh), upperExtrude);
    const X = new THREE.ExtrudeGeometry(buildLetterX(3.2, uh), upperExtrude);

    // Signature thick beveled crimson inner chevron triangle inside "A"
    const chevShape = makeShape([
      pt(0.95, 0.22, uh),
      pt(2.35, 0.22, uh),
      pt(1.65, 1.85, uh),
    ]);
    const aChevron = new THREE.ExtrudeGeometry(chevShape, {
      depth: 0.9,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.09,
      bevelSegments: 2,
    });

    // Lower row "CAR" + "WAR" (height 2.55u, y = 0.45..3.00)
    const lh = 2.55;
    const C = new THREE.ExtrudeGeometry(buildLetterC(2.25, lh), lowerExtrude);
    const A2 = new THREE.ExtrudeGeometry(buildLetterA(2.45, lh, false), lowerExtrude);
    const R = new THREE.ExtrudeGeometry(buildLetterR(2.35, lh), lowerExtrude);
    const W = new THREE.ExtrudeGeometry(buildLetterW(3.15, lh), lowerExtrude);
    const A3 = new THREE.ExtrudeGeometry(buildLetterA(2.45, lh, false), lowerExtrude);
    const R2 = new THREE.ExtrudeGeometry(buildLetterR(2.35, lh), lowerExtrude);

    // Layer 5: Torn checkered battle-ripped wings
    const flagL = new THREE.ExtrudeGeometry(buildTornFlagShape(false), {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 1,
    });
    const flagR = new THREE.ExtrudeGeometry(buildTornFlagShape(true), {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 1,
    });

    // Irregular sharp beveled steel-and-crimson armor shard plate (ZERO cubes/spheres!)
    const shardShape = makeShape([
      [-0.55, -0.32],
      [0.42, -0.45],
      [0.68, 0.08],
      [0.14, 0.52],
      [-0.48, 0.28],
    ]);
    const shardGeo = new THREE.ExtrudeGeometry(shardShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 1,
    });

    return { plinth, A, aChevron, P, E, X, C, A2, R, W, A3, R2, flagL, flagR, shardGeo };
  }, []);

  // Precompute 52 deterministic flat angular armor shard trajectories (30 silver + 22 crimson)
  const { silverShards, crimsonShards } = useMemo(() => {
    const rng = makeRng(20260601);
    const all: ShardSeed[] = [];
    for (let i = 0; i < 52; i++) {
      const isCrimson = i >= 30;
      const ox = (rng() - 0.5) * 11.5;
      const oy = 0.8 + rng() * 5.6;
      const oz = 0.6 + rng() * 1.1;
      const dirX = ox * 1.15 + (rng() - 0.5) * 8;
      const dirY = 2.0 + rng() * 9.5;
      const dirZ = 10 + rng() * 24; // blasts violently forward toward & past the camera lens!
      all.push({
        origin: [ox, oy, oz],
        vel: [dirX, dirY, dirZ],
        spin: [(rng() - 0.5) * 14, (rng() - 0.5) * 14, (rng() - 0.5) * 12],
        scale: [0.55 + rng() * 1.25, 0.45 + rng() * 1.15, 0.65 + rng() * 0.9],
        isCrimson,
      });
    }
    return {
      silverShards: all.filter((s) => !s.isCrimson),
      crimsonShards: all.filter((s) => s.isCrimson),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geos, mats]);

  // Exact standing rest coordinates for every letter (supports Prompt 4 ASSEMBLY_HOOK cleanly!)
  const letterLayouts = useMemo(
    () => [
      { id: 'letter_A', geo: geos.A, pos: [-7.0, 3.68, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_P', geo: geos.P, pos: [-3.15, 3.68, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_E', geo: geos.E, pos: [0.25, 3.68, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_X', geo: geos.X, pos: [3.65, 3.68, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_C', geo: geos.C, pos: [-8.05, 0.45, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_A2', geo: geos.A2, pos: [-5.45, 0.45, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_R', geo: geos.R, pos: [-2.68, 0.45, 0.52] as [number, number, number], isWar: false },
      { id: 'letter_W', geo: geos.W, pos: [0.35, 0.45, 0.52] as [number, number, number], isWar: true },
      { id: 'letter_A3', geo: geos.A3, pos: [3.8, 0.45, 0.52] as [number, number, number], isWar: true },
      { id: 'letter_R2', geo: geos.R2, pos: [6.55, 0.45, 0.52] as [number, number, number], isWar: true },
    ],
    [geos]
  );

  const applyMonumentState = (
    mode: MonumentMode,
    crackP: number,
    smashT: number,
    hl: number,
    asmP: number
  ) => {
    if (!rootRef.current) return;

    // 1. Update subtle headlight beams piercing behind gaps ONLY during REAR_FIRE_CRACKING
    if (beamGroupRef.current) {
      beamGroupRef.current.visible = mode === 'REAR_FIRE_CRACKING' && hl > 0.08;
      mats.beamMat.opacity = Math.min(0.09, hl * 0.08);
    }

    // 2. Progressive magma crack network spreading from center P/E/R/W seam across ALL letters
    if (crackGlowRef.current) {
      crackGlowRef.current.visible = mode === 'REAR_FIRE_CRACKING' && crackP > 0.04;
      const sx = 0.2 + crackP * 1.45;
      crackGlowRef.current.scale.set(sx, 0.5 + crackP * 0.55, 1);
      mats.crackMat.opacity = Math.min(1, crackP * 1.25);
    }

    // 3. Divider energy bar pulse & red bounce light
    if (dividerGroupRef.current) {
      dividerGroupRef.current.visible = mode !== 'SMASH_SHATTER';
    }
    if (redLightRef.current) {
      redLightRef.current.intensity =
        mode === 'SMASH_SHATTER'
          ? Math.max(0, 65 - smashT * 30)
          : 22 + crackP * 38;
    }

    // 4. Individual letter state transforms (rattling cracks, smash opening, or Prompt 4 assembly drop)
    const centerIds = new Set(['letter_P', 'letter_E', 'letter_R', 'letter_W']);
    for (let i = 0; i < letterLayouts.length; i++) {
      const l = letterLayouts[i];
      const obj = letterRefs.current[l.id];
      if (!obj) continue;

      const isCenter = centerIds.has(l.id);
      if (mode === 'SMASH_SHATTER') {
        if (isCenter) {
          obj.visible = false;
        } else {
          // Outer armor letters recoil outward & stay framing the violent breach!
          obj.visible = true;
          const side = l.pos[0] < 0 ? -1 : 1;
          const push = Math.min(1, smashT * 1.4);
          obj.position.set(l.pos[0] + side * push * 1.35, l.pos[1] + push * 0.18, l.pos[2] + push * 0.45);
          obj.rotation.set(push * 0.12, side * push * 0.24, side * -push * 0.14);
        }
      } else {
        obj.visible = true;
        let ox = l.pos[0];
        let oy = l.pos[1];
        let oz = l.pos[2];
        let rx = 0;
        let ry = 0;
        let rz = 0;

        if (mode === 'REAR_FIRE_CRACKING' && isCenter) {
          const jitter = Math.sin(performance.now() * 0.048 + i * 2.1) * crackP * 0.22;
          ox += (l.pos[0] < 0 ? -1 : 1) * crackP * 0.26 + jitter * 0.5;
          oy += Math.abs(jitter) * 0.35;
          oz += crackP * 0.45;
          rz = jitter * 0.16;
        }

        // Pre-wired Prompt 4 assembly hook (drops smoothly from skyscraper height onto exact rest coords)
        if (asmP < 0.999) {
          const rem = 1 - asmP;
          oy += rem * (26 + i * 2.5);
          oz -= rem * (i % 2 === 0 ? 8 : -6);
          rx += rem * 1.2 * (i % 2 === 0 ? 1 : -1);
          ry += rem * 0.9;
        }

        obj.position.set(ox, oy, oz);
        obj.rotation.set(rx, ry, rz);
      }
    }

    // 5. Backing plinth splits/opens cleanly behind the breach during SMASH_SHATTER
    if (plinthRef.current) {
      plinthRef.current.visible = mode !== 'SMASH_SHATTER' || smashT < 0.08;
    }

    // 6. 48 sharp flat angular extruded steel-and-crimson armor shard plates blasting past camera!
    const showShards = mode === 'SMASH_SHATTER' && smashT < 5.5;
    if (shardSilverRef.current) {
      shardSilverRef.current.visible = showShards;
      if (showShards) {
        const g = 14.5;
        for (let i = 0; i < silverShards.length; i++) {
          const s = silverShards[i];
          const px = s.origin[0] + s.vel[0] * smashT;
          const py = Math.max(0.14, s.origin[1] + s.vel[1] * smashT - 0.5 * g * smashT * smashT);
          const pz = s.origin[2] + s.vel[2] * smashT;
          _tmpV3.set(px, py, pz);
          _tmpEuler.set(s.spin[0] * smashT, s.spin[1] * smashT, s.spin[2] * smashT);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s.scale[0], s.scale[1], s.scale[2]);
          _tmpMat4.compose(_tmpV3, _tmpQuat, _tmpScale);
          shardSilverRef.current.setMatrixAt(i, _tmpMat4);
        }
        shardSilverRef.current.instanceMatrix.needsUpdate = true;
      }
    }
    if (shardCrimsonRef.current) {
      shardCrimsonRef.current.visible = showShards;
      if (showShards) {
        const g = 14.5;
        for (let i = 0; i < crimsonShards.length; i++) {
          const s = crimsonShards[i];
          const px = s.origin[0] + s.vel[0] * smashT;
          const py = Math.max(0.14, s.origin[1] + s.vel[1] * smashT - 0.5 * g * smashT * smashT);
          const pz = s.origin[2] + s.vel[2] * smashT;
          _tmpV3.set(px, py, pz);
          _tmpEuler.set(s.spin[0] * smashT, s.spin[1] * smashT, s.spin[2] * smashT);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s.scale[0], s.scale[1], s.scale[2]);
          _tmpMat4.compose(_tmpV3, _tmpQuat, _tmpScale);
          shardCrimsonRef.current.setMatrixAt(i, _tmpMat4);
        }
        shardCrimsonRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  };

  useImperativeHandle(ref, () => ({
    sync(mode, crackP, smashT, hl, asmP = 1.0) {
      applyMonumentState(mode, crackP, smashT, hl, asmP);
    },
  }));

  useFrame(() => {
    if (!visible) return;
    applyMonumentState(
      modeRef.current,
      crackProgressRef.current,
      smashElapsedRef.current,
      headlightIntensityRef.current,
      assemblyProgressRef ? assemblyProgressRef.current : 1.0
    );
  });

  if (!visible) return null;

  return (
    <group ref={rootRef} position={[0, 0, 0]}>
      {/* Grounded Monument Contact Shadow */}
      <mesh position={[0, 0.03, 0.4]} rotation={[-Math.PI / 2, 0, 0]} material={mats.shadowMat}>
        <planeGeometry args={[28, 9]} />
      </mesh>

      {/* LAYER 1: Heavy Trapezoidal Dark Gunmetal Armored Steel Plinth */}
      <mesh
        ref={plinthRef}
        geometry={geos.plinth}
        position={[0, 0, -1.55]}
        material={[mats.gunmetalFace, mats.darkBevel]}
      />

      {/* LAYER 2 & 4: Razor-Sharp Chiseled "APEX" (Silver + Red 'A' Chevron) & "CAR" (Silver) / "WAR" (Crimson) */}
      {letterLayouts.map((l) => (
        <group
          key={l.id}
          ref={(el) => {
            letterRefs.current[l.id] = el;
          }}
          position={l.pos}
        >
          <mesh
            geometry={l.geo}
            material={
              l.isWar
                ? [mats.warCrimsonFace, mats.wornSteelBevel]
                : [mats.silverFace, mats.darkBevel]
            }
          />
          {l.id === 'letter_A' && (
            <mesh
              geometry={geos.aChevron}
              position={[0, 0, 0.56]}
              material={[mats.warCrimsonFace, mats.darkBevel]}
            />
          )}
        </group>
      ))}

      {/* LAYER 3: Razor-Thin Glowing Crimson Horizontal Energy Divider (y = 3.38) */}
      <group ref={dividerGroupRef} position={[0, 3.38, 0.85]}>
        <mesh>
          <boxGeometry args={[16.8, 0.24, 0.42]} />
          <primitive object={mats.darkBevel} attach="material" />
        </mesh>
        <mesh position={[0, 0, 0.22]}>
          <boxGeometry args={[16.4, 0.08, 0.08]} />
          <primitive object={mats.dividerCore} attach="material" />
        </mesh>
        <mesh position={[0, 0, 0.28]}>
          <planeGeometry args={[14.5, 0.34]} />
          <primitive object={mats.dividerFlare} attach="material" />
        </mesh>
      </group>

      {/* Warm crimson metallic bevel bounce light */}
      <pointLight
        ref={redLightRef}
        position={[0, 3.4, 3.8]}
        color="#ff1e24"
        distance={16}
        decay={2}
        intensity={22}
      />

      {/* LAYER 5: Twin Swept Battle-Ripped Checkered Racing Flag Wings */}
      <mesh
        geometry={geos.flagL}
        position={[-7.25, 3.1, -0.15]}
        rotation={[0, 0.22, 0.06]}
        material={mats.flagMat}
      />
      <mesh
        geometry={geos.flagR}
        position={[7.25, 3.1, -0.15]}
        rotation={[0, -0.22, -0.06]}
        material={mats.flagMat}
      />

      {/* Progressive Multi-Letter Glowing Magma Fracture Network (creeping hairline -> wide rupture) */}
      <group ref={crackGlowRef} visible={false} position={[0, 3.3, 2.12]}>
        <mesh rotation={[0, 0, 0.06]}>
          <planeGeometry args={[0.42, 6.4]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        <mesh position={[0.45, -0.35, 0.02]} rotation={[0, 0, -0.26]}>
          <planeGeometry args={[0.24, 4.2]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        <mesh position={[-0.45, 0.45, 0.02]} rotation={[0, 0, 0.32]}>
          <planeGeometry args={[0.24, 3.9]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        {/* Outer branching magma veins radiating into A, X, C, A, R */}
        <mesh position={[-3.2, 1.35, 0.03]} rotation={[0, 0, 1.18]}>
          <planeGeometry args={[0.16, 4.8]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        <mesh position={[3.3, 1.1, 0.03]} rotation={[0, 0, -1.12]}>
          <planeGeometry args={[0.16, 4.8]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        <mesh position={[-3.6, -1.45, 0.03]} rotation={[0, 0, -1.28]}>
          <planeGeometry args={[0.15, 4.4]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
        <mesh position={[3.5, -1.55, 0.03]} rotation={[0, 0, 1.24]}>
          <planeGeometry args={[0.15, 4.4]} />
          <primitive object={mats.crackMat} attach="material" />
        </mesh>
      </group>

      {/* Twin Volumetric Supercar Headlight Beams piercing behind gaps during REAR_FIRE_CRACKING */}
      <group ref={beamGroupRef} visible={false} position={[0, 1.3, -1.8]}>
        <mesh position={[-1.05, 0, 7.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[2.1, 15, 16, 1, true]} />
          <primitive object={mats.beamMat} attach="material" />
        </mesh>
        <mesh position={[1.05, 0, 7.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[2.1, 15, 16, 1, true]} />
          <primitive object={mats.beamMat} attach="material" />
        </mesh>
      </group>

      {/* 48 Sharp Beveled Silver-and-Crimson Armor Shard Plates (ZERO cubes/spheres!) */}
      <instancedMesh
        ref={shardSilverRef}
        args={[geos.shardGeo, mats.silverFace, silverShards.length]}
        visible={false}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shardCrimsonRef}
        args={[geos.shardGeo, mats.warCrimsonFace, crimsonShards.length]}
        visible={false}
        frustumCulled={false}
      />
    </group>
  );
});
