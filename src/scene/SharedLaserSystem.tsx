import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import {
  LASER_HELIX_SPEC,
  getLaserTierSpec,
} from '../engine/weaponPhysics';
import { getCinematicTextures } from '../cinematic/CinematicTextures';

// Single-source-of-truth 4-Tier Thermal-Plasma Laser + 3D Counter-Rotating Helix Vortex
// + 32 Swirling Cryo-Plasma Mist Sprites + Muzzle/Impact Vortex Rings + Live PointLights.
// Used identically by BOTH Live Gameplay (WorldScene) and Entry Cinematic Director!

export interface SharedLaserState {
  active: boolean;
  firing: boolean;
  chargeIntensity: number; // 0.0 .. 1.0 -> Tier 1 Red, 2 Yellow, 3 Purple, 4 Electric Blue Vortex
  origin: [number, number, number];
  target: [number, number, number];
}

export interface SharedLaserSystemProps {
  stateRef: { current: SharedLaserState };
}

function buildHelixTubeGeometry(
  turns: number,
  radius: number,
  phaseOffset: number,
  tubeRadius: number
): THREE.TubeGeometry {
  const segs = 120;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs; // 0 at muzzle -> 1 at target
    const angle = u * turns * Math.PI * 2 + phaseOffset;
    // Tight at muzzle, flaring slightly outward toward target for vortex energy look
    const r = radius * (0.38 + 0.62 * Math.pow(u, 0.72));
    pts.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, u));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 96, tubeRadius, 6, false);
}

// Module-scope scratch math objects (zero allocations inside useFrame!)
const _origin = new THREE.Vector3();
const _target = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3(1, 0, 0);
const _localUp = new THREE.Vector3();
const _cCore = new THREE.Color();
const _cOuter = new THREE.Color();
const _cSecondary = new THREE.Color();
const _cMist = new THREE.Color();

export function SharedLaserSystem({ stateRef }: SharedLaserSystemProps) {
  const rootRef = useRef<THREE.Group>(null);
  const beamGroupRef = useRef<THREE.Group>(null);
  const innerCoreRef = useRef<THREE.Mesh>(null);
  const outerJacketRef = useRef<THREE.Mesh>(null);
  const secondaryJacketRef = useRef<THREE.Mesh>(null);
  const helixOuterRef = useRef<THREE.Mesh>(null);
  const helixInnerRef = useRef<THREE.Mesh>(null);
  const muzzleVortexRef = useRef<THREE.Mesh>(null);
  const craterVortexRef = useRef<THREE.Mesh>(null);
  const muzzleGlowSpriteRef = useRef<THREE.Sprite>(null);
  const impactGlowSpriteRef = useRef<THREE.Sprite>(null);
  const muzzleLightRef = useRef<THREE.PointLight>(null);
  const impactLightRef = useRef<THREE.PointLight>(null);
  const mistRefs = useRef<Array<THREE.Sprite | null>>([]);
  const steamRefs = useRef<Array<THREE.Sprite | null>>([]);
  const phaseRef = useRef(0);

  const textures = useMemo(() => getCinematicTextures(), []);

  const assets = useMemo(() => {
    // Unit-length Z-aligned cylinder (0..1) so scaling Z stretches exactly from muzzle to target
    const coreGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.5);

    const outerGeo = new THREE.CylinderGeometry(1, 1.08, 1, 14, 1, true);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, 0.5);

    const helixOuterGeo = buildHelixTubeGeometry(
      LASER_HELIX_SPEC.turns,
      LASER_HELIX_SPEC.baseRadius,
      0,
      0.115
    );
    const helixInnerGeo = buildHelixTubeGeometry(
      LASER_HELIX_SPEC.turns,
      LASER_HELIX_SPEC.baseRadius * 0.82,
      Math.PI,
      0.085
    );
    const ringGeo = new THREE.TorusGeometry(1.1, 0.14, 8, 28);

    const coreMat = new THREE.MeshBasicNodeMaterial();
    coreMat.color.set('#f0fbff');
    coreMat.transparent = true;
    coreMat.opacity = 0.98;
    coreMat.depthWrite = false;
    coreMat.blending = THREE.AdditiveBlending;

    const outerMat = new THREE.MeshBasicNodeMaterial();
    outerMat.color.set('#0077ff');
    outerMat.transparent = true;
    outerMat.opacity = 0.68;
    outerMat.depthWrite = false;
    outerMat.blending = THREE.AdditiveBlending;
    outerMat.side = THREE.DoubleSide;

    const secondaryMat = new THREE.MeshBasicNodeMaterial();
    secondaryMat.color.set('#00e5ff');
    secondaryMat.transparent = true;
    secondaryMat.opacity = 0.42;
    secondaryMat.depthWrite = false;
    secondaryMat.blending = THREE.AdditiveBlending;
    secondaryMat.side = THREE.DoubleSide;

    const helixOuterMat = new THREE.MeshBasicNodeMaterial();
    helixOuterMat.color.set('#00e5ff');
    helixOuterMat.transparent = true;
    helixOuterMat.opacity = 0.88;
    helixOuterMat.depthWrite = false;
    helixOuterMat.blending = THREE.AdditiveBlending;

    const helixInnerMat = new THREE.MeshBasicNodeMaterial();
    helixInnerMat.color.set('#0077ff');
    helixInnerMat.transparent = true;
    helixInnerMat.opacity = 0.78;
    helixInnerMat.depthWrite = false;
    helixInnerMat.blending = THREE.AdditiveBlending;

    const vortexRingMat = new THREE.MeshBasicNodeMaterial();
    vortexRingMat.color.set('#4de1ff');
    vortexRingMat.transparent = true;
    vortexRingMat.opacity = 0.85;
    vortexRingMat.depthWrite = false;
    vortexRingMat.blending = THREE.AdditiveBlending;

    const mistMat = new THREE.SpriteNodeMaterial();
    mistMat.map = textures.mistTex ?? textures.smokeTex;
    mistMat.color.set('#4de1ff');
    mistMat.transparent = true;
    mistMat.opacity = LASER_HELIX_SPEC.mistOpacity;
    mistMat.depthWrite = false;
    mistMat.blending = THREE.AdditiveBlending;

    const glowMat = new THREE.SpriteNodeMaterial();
    glowMat.map = textures.sparkTex;
    glowMat.color.set('#4de1ff');
    glowMat.transparent = true;
    glowMat.opacity = 0.9;
    glowMat.depthWrite = false;
    glowMat.blending = THREE.AdditiveBlending;

    const steamMat = new THREE.SpriteNodeMaterial();
    steamMat.map = textures.smokeTex;
    steamMat.color.set('#d8f4ff');
    steamMat.transparent = true;
    steamMat.opacity = 0.42;
    steamMat.depthWrite = false;

    return {
      coreGeo,
      outerGeo,
      helixOuterGeo,
      helixInnerGeo,
      ringGeo,
      coreMat,
      outerMat,
      secondaryMat,
      helixOuterMat,
      helixInnerMat,
      vortexRingMat,
      mistMat,
      glowMat,
      steamMat,
    };
  }, [textures]);

  useEffect(() => {
    return () => {
      assets.coreGeo.dispose();
      assets.outerGeo.dispose();
      assets.helixOuterGeo.dispose();
      assets.helixInnerGeo.dispose();
      assets.ringGeo.dispose();
      assets.coreMat.dispose();
      assets.outerMat.dispose();
      assets.secondaryMat.dispose();
      assets.helixOuterMat.dispose();
      assets.helixInnerMat.dispose();
      assets.vortexRingMat.dispose();
      assets.mistMat.dispose();
      assets.glowMat.dispose();
      assets.steamMat.dispose();
    };
  }, [assets]);

  useFrame((_, rawDt) => {
    const root = rootRef.current;
    const beam = beamGroupRef.current;
    if (!root || !beam) return;

    const st = stateRef.current;
    if (!st.active) {
      root.visible = false;
      return;
    }
    root.visible = true;

    const dt = Math.min(rawDt, 0.05);
    phaseRef.current += dt;
    const ph = phaseRef.current;

    const tier = getLaserTierSpec(st.chargeIntensity);
    _cCore.set(tier.coreHex);
    _cOuter.set(tier.outerHex);
    _cSecondary.set(tier.outerSecondaryHex);
    _cMist.set(tier.mistHex);

    assets.coreMat.color.copy(_cCore);
    assets.outerMat.color.copy(_cOuter);
    assets.secondaryMat.color.copy(_cSecondary);
    assets.helixOuterMat.color.copy(_cSecondary);
    assets.helixInnerMat.color.copy(_cOuter);
    assets.vortexRingMat.color.copy(_cMist);
    assets.mistMat.color.copy(_cMist);
    assets.glowMat.color.copy(_cMist);

    _origin.set(st.origin[0], st.origin[1], st.origin[2]);
    _target.set(st.target[0], st.target[1], st.target[2]);
    _dir.subVectors(_target, _origin);
    const dist = Math.max(1.0, _dir.length());
    _dir.multiplyScalar(1 / dist);

    // Orient beam group from origin along +Z toward target
    beam.position.copy(_origin);
    _quat.setFromUnitVectors(_zAxis, _dir);
    beam.quaternion.copy(_quat);

    // Pulse thickness crisply on firing
    const pulse = st.firing ? 1.0 + Math.sin(ph * 48.0) * 0.09 : 0.45 + st.chargeIntensity * 0.35;
    const coreR = st.firing ? tier.coreRadius * pulse : tier.coreRadius * 0.32;
    const outerR = st.firing ? tier.outerRadius * pulse : tier.outerRadius * 0.42;

    // Show beam cylinders when firing (or thin pre-ionize guide shimmer while charging high)
    const showBeam = st.firing;
    if (innerCoreRef.current) {
      innerCoreRef.current.visible = showBeam;
      innerCoreRef.current.scale.set(coreR, coreR, dist);
    }
    if (outerJacketRef.current) {
      outerJacketRef.current.visible = showBeam;
      outerJacketRef.current.scale.set(outerR, outerR, dist);
    }
    if (secondaryJacketRef.current) {
      secondaryJacketRef.current.visible = showBeam && tier.tier >= 3;
      secondaryJacketRef.current.scale.set(outerR * 1.38, outerR * 1.38, dist);
    }

    // Tier 4 Electric Blue Counter-Rotating 3D Helix Ribbons (+22 rad/s & -16 rad/s)
    const showHelix = showBeam && tier.showHelixVortex;
    if (helixOuterRef.current) {
      helixOuterRef.current.visible = showHelix;
      helixOuterRef.current.scale.set(1.0, 1.0, dist);
      helixOuterRef.current.rotation.z = ph * LASER_HELIX_SPEC.spinOuterRadS;
    }
    if (helixInnerRef.current) {
      helixInnerRef.current.visible = showHelix;
      helixInnerRef.current.scale.set(1.0, 1.0, dist);
      helixInnerRef.current.rotation.z = ph * LASER_HELIX_SPEC.spinInnerRadS;
    }

    // Vortex rings at muzzle & impact crater
    if (muzzleVortexRef.current) {
      muzzleVortexRef.current.visible = showBeam && tier.tier >= 3;
      const rs = (tier.tier === 4 ? 0.72 : 0.48) * (0.92 + Math.sin(ph * 36) * 0.14);
      muzzleVortexRef.current.scale.set(rs, rs, rs);
      muzzleVortexRef.current.rotation.z = ph * 14;
    }
    if (craterVortexRef.current) {
      craterVortexRef.current.visible = showBeam && tier.tier >= 3;
      craterVortexRef.current.position.set(0, 0, Math.max(0.5, dist - 0.3));
      const rs = (tier.tier === 4 ? 1.6 : 0.95) * (0.9 + Math.cos(ph * 30) * 0.16);
      craterVortexRef.current.scale.set(rs, rs, rs);
      craterVortexRef.current.rotation.z = -ph * 12;
    }

    // Muzzle & impact bright flare sprites + dynamic PointLights (intensity 22 at Tier 4!)
    if (muzzleGlowSpriteRef.current) {
      muzzleGlowSpriteRef.current.position.copy(_origin);
      const gs = st.firing
        ? (tier.tier === 4 ? 2.6 : 1.3 + st.chargeIntensity * 0.8)
        : 0.45 + st.chargeIntensity * 0.95;
      muzzleGlowSpriteRef.current.scale.set(gs, gs, 1);
    }
    if (impactGlowSpriteRef.current) {
      impactGlowSpriteRef.current.visible = showBeam;
      impactGlowSpriteRef.current.position.copy(_target);
      const is = (tier.tier === 4 ? 5.2 : 2.2 + st.chargeIntensity * 1.4) * (0.92 + Math.sin(ph * 40) * 0.12);
      impactGlowSpriteRef.current.scale.set(is, is, 1);
    }
    if (muzzleLightRef.current) {
      muzzleLightRef.current.position.copy(_origin);
      muzzleLightRef.current.color.copy(_cSecondary);
      muzzleLightRef.current.intensity = st.firing
        ? tier.lightIntensity
        : tier.lightIntensity * 0.45 * st.chargeIntensity;
    }
    if (impactLightRef.current) {
      impactLightRef.current.visible = showBeam;
      impactLightRef.current.position.copy(_target);
      impactLightRef.current.color.copy(_cSecondary);
      impactLightRef.current.intensity = showBeam ? tier.lightIntensity : 0;
    }

    // 32 Pooled Swirling Electric-Blue Mist Sprites spiraling helically around the beam
    const showMist = showBeam && tier.showSwirlingMist;
    for (let i = 0; i < LASER_HELIX_SPEC.mistPoolSize; i++) {
      const sp = mistRefs.current[i];
      if (!sp) continue;
      if (!showMist) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      const u = ((i / LASER_HELIX_SPEC.mistPoolSize) + ph * 0.85) % 1;
      const ang = u * LASER_HELIX_SPEC.turns * Math.PI * 2 + ph * 11.0 + i * 0.65;
      const rad = LASER_HELIX_SPEC.baseRadius * (0.45 + 0.85 * Math.pow(u, 0.72));
      _mid.set(Math.cos(ang) * rad, Math.sin(ang) * rad, u * dist);
      sp.position.copy(_mid);
      const sz = 1.9 + u * 2.8;
      sp.scale.set(sz, sz, 1);
    }

    // Side cooling steam vents at muzzle during Tier 3-4 charge/fire
    _right.crossVectors(_dir, _up);
    if (_right.lengthSq() < 1e-4) _right.set(1, 0, 0);
    _right.normalize();
    _localUp.crossVectors(_right, _dir).normalize();
    const showSteam = tier.tier >= 3;
    for (let i = 0; i < 6; i++) {
      const sp = steamRefs.current[i];
      if (!sp) continue;
      if (!showSteam) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      const side = i % 2 === 0 ? 1 : -1;
      const u = (ph * 2.2 + i * 0.31) % 1;
      sp.position
        .copy(_origin)
        .addScaledVector(_right, side * (0.55 + u * 2.1))
        .addScaledVector(_localUp, 0.2 + u * 0.9)
        .addScaledVector(_dir, -0.5 + (i % 3) * 0.3);
      const sz = 0.6 + u * 1.4;
      sp.scale.set(sz, sz, 1);
    }
  });

  return (
    <group ref={rootRef} visible={false} name="shared-4tier-laser-system">
      <group ref={beamGroupRef}>
        <mesh ref={innerCoreRef} geometry={assets.coreGeo} material={assets.coreMat} />
        <mesh ref={outerJacketRef} geometry={assets.outerGeo} material={assets.outerMat} />
        <mesh ref={secondaryJacketRef} geometry={assets.outerGeo} material={assets.secondaryMat} />
        <mesh ref={helixOuterRef} geometry={assets.helixOuterGeo} material={assets.helixOuterMat} />
        <mesh ref={helixInnerRef} geometry={assets.helixInnerGeo} material={assets.helixInnerMat} />
        <mesh ref={muzzleVortexRef} geometry={assets.ringGeo} material={assets.vortexRingMat} />
        <mesh ref={craterVortexRef} geometry={assets.ringGeo} material={assets.vortexRingMat} />
        {Array.from({ length: LASER_HELIX_SPEC.mistPoolSize }, (_, i) => (
          <sprite
            key={i}
            ref={(el) => { mistRefs.current[i] = el; }}
            material={assets.mistMat}
            visible={false}
          />
        ))}
      </group>

      <sprite ref={muzzleGlowSpriteRef} material={assets.glowMat} />
      <sprite ref={impactGlowSpriteRef} material={assets.glowMat} />
      {Array.from({ length: 6 }, (_, i) => (
        <sprite
          key={`steam-${i}`}
          ref={(el) => { steamRefs.current[i] = el; }}
          material={assets.steamMat}
          visible={false}
        />
      ))}

      <pointLight ref={muzzleLightRef} distance={18} decay={2} intensity={0} color="#00e5ff" />
      <pointLight ref={impactLightRef} distance={26} decay={2} intensity={0} color="#00e5ff" />
    </group>
  );
}
