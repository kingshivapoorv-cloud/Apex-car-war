import * as THREE from 'three/webgpu';

// Single-Source-of-Truth modular weapon & repair-arm hardware palette.
// Vulcan Machine Gun, Cuboid Railgun Laser, 6-Tube Rocket Launcher, Twin Flank Shocker Pods,
// and the 6-DOF Apex Repair Hand ALL share these exact forged materials & metallic accents
// so the entire car arsenal reads as one unified, engineered transformer chassis system.
export interface UnifiedHardwareMaterials {
  armorObsidian: THREE.MeshStandardNodeMaterial;
  frameTitanium: THREE.MeshStandardNodeMaterial;
  barrelGunmetal: THREE.MeshStandardNodeMaterial;
  hydraulicChrome: THREE.MeshStandardNodeMaterial;
  servoBronze: THREE.MeshStandardNodeMaterial;
  accentStrip: THREE.MeshBasicNodeMaterial;
  warheadWhite: THREE.MeshStandardNodeMaterial;
  warheadCrimson: THREE.MeshStandardNodeMaterial;
  dispose: () => void;
}

export function createUnifiedHardwareMaterials(): UnifiedHardwareMaterials {
  const armorObsidian = new THREE.MeshStandardNodeMaterial();
  armorObsidian.color.set('#181d26');
  armorObsidian.metalness = 0.80;
  armorObsidian.roughness = 0.34;

  const frameTitanium = new THREE.MeshStandardNodeMaterial();
  frameTitanium.color.set('#96a6ba');
  frameTitanium.metalness = 0.88;
  frameTitanium.roughness = 0.25;

  const barrelGunmetal = new THREE.MeshStandardNodeMaterial();
  barrelGunmetal.color.set('#354152');
  barrelGunmetal.metalness = 0.84;
  barrelGunmetal.roughness = 0.28;

  const hydraulicChrome = new THREE.MeshStandardNodeMaterial();
  hydraulicChrome.color.set('#dce6f2');
  hydraulicChrome.metalness = 0.95;
  hydraulicChrome.roughness = 0.16;

  const servoBronze = new THREE.MeshStandardNodeMaterial();
  servoBronze.color.set('#c98b44');
  servoBronze.metalness = 0.90;
  servoBronze.roughness = 0.23;

  const accentStrip = new THREE.MeshBasicNodeMaterial();
  accentStrip.color.set('#ff6a1a');
  accentStrip.transparent = true;
  accentStrip.opacity = 0.94;

  const warheadWhite = new THREE.MeshStandardNodeMaterial();
  warheadWhite.color.set('#e2e8f0');
  warheadWhite.metalness = 0.42;
  warheadWhite.roughness = 0.30;

  const warheadCrimson = new THREE.MeshStandardNodeMaterial();
  warheadCrimson.color.set('#ff2438');
  warheadCrimson.emissive.set('#ff2438');
  warheadCrimson.emissiveIntensity = 2.6;
  warheadCrimson.metalness = 0.45;
  warheadCrimson.roughness = 0.26;

  const all: THREE.Material[] = [
    armorObsidian,
    frameTitanium,
    barrelGunmetal,
    hydraulicChrome,
    servoBronze,
    accentStrip,
    warheadWhite,
    warheadCrimson,
  ];

  return {
    armorObsidian,
    frameTitanium,
    barrelGunmetal,
    hydraulicChrome,
    servoBronze,
    accentStrip,
    warheadWhite,
    warheadCrimson,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}
