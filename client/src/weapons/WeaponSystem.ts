import * as THREE from 'three';
import {
  SKIN_MAP,
  WEAPONS,
  computeEffectiveWeaponStats,
  type EffectiveWeaponStats,
  type WeaponConfig,
  type WeaponId,
  type WeaponLoadout,
  type WeaponUpgradeState
} from '@operation-strike/shared';
import { getWeaponTextureSet } from './WeaponPBR.js';

interface TracerEffect {
  mesh: THREE.Mesh;
  expiresAt: number;
}

interface SparkEffect {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  expiresAt: number;
}

interface ExplosionEffect {
  mesh: THREE.Mesh;
  maxScale: number;
  startedAt: number;
  durationMs: number;
}

interface SmokePuffEffect {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  startedAt: number;
  durationMs: number;
}

function addTriggerAndGuard(
  group: THREE.Group,
  darkMetal: THREE.Material,
  y = -0.025,
  z = 0.01
): void {
  const guardBot = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.055), darkMetal);
  guardBot.position.set(0, y - 0.022, z);
  group.add(guardBot);
  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.028, 0.008), darkMetal);
  guardFront.position.set(0, y - 0.01, z - 0.024);
  group.add(guardFront);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.01), darkMetal);
  trigger.position.set(0, y - 0.004, z + 0.002);
  trigger.rotation.x = 0.35;
  group.add(trigger);
}

function addPicatinnyRail(
  group: THREE.Group,
  mat: THREE.Material,
  y: number,
  zCenter: number,
  length: number
): void {
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.009, length), mat);
  base.position.set(0, y, zCenter);
  group.add(base);
  const teeth = Math.max(3, Math.floor(length / 0.028));
  const toothGeo = new THREE.BoxGeometry(0.032, 0.005, 0.012);
  for (let i = 0; i < teeth; i++) {
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0, y + 0.005, zCenter - length / 2 + 0.014 + i * (length / teeth));
    group.add(t);
  }
}

export function buildWeaponMesh(
  weaponId: WeaponId,
  upgradeState?: WeaponUpgradeState
): THREE.Group {
  const cfg = WEAPONS[weaponId];
  const skin = upgradeState?.equippedSkinId ? SKIN_MAP[upgradeState.equippedSkinId] : null;
  const primaryColor = skin && skin.id !== 'default' ? skin.primaryColor : cfg.color;
  const accentColor = skin && skin.id !== 'default' ? skin.accentColor : cfg.accentColor;

  const group = new THREE.Group();
  const metalTex = getWeaponTextureSet('gunmetal', primaryColor);
  const polyTex = getWeaponTextureSet(
    weaponId === 'revolver' || weaponId === 'shotgun' ? 'wood' : 'polymer',
    accentColor
  );
  const darkTex = getWeaponTextureSet('gunmetal', '#1d2023');

  const bodyMat = new THREE.MeshStandardMaterial({
    map: metalTex.map,
    normalMap: metalTex.normalMap,
    roughnessMap: metalTex.roughnessMap,
    aoMap: metalTex.aoMap,
    aoMapIntensity: 0.65,
    metalnessMap: metalTex.metalnessMap,
    roughness: 0.42,
    metalness: 0.78
  });
  const accentMat = new THREE.MeshStandardMaterial({
    map: polyTex.map,
    normalMap: polyTex.normalMap,
    roughnessMap: polyTex.roughnessMap,
    aoMap: polyTex.aoMap,
    aoMapIntensity: 0.6,
    roughness: 0.66,
    metalness: 0.14
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    map: darkTex.map,
    normalMap: darkTex.normalMap,
    roughnessMap: darkTex.roughnessMap,
    aoMap: darkTex.aoMap,
    aoMapIntensity: 0.7,
    metalnessMap: darkTex.metalnessMap,
    roughness: 0.34,
    metalness: 0.86
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.5
  });
  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#2d687d',
    emissive: '#0c2630',
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    ior: 1.52,
    envMapIntensity: 1.85,
    transparent: true,
    opacity: 0.78
  });

  if (weaponId === 'pistol') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.028, 0.22), darkMetal);
    frame.position.set(0, 0.018, -0.05);
    group.add(frame);

    const slideGroup = new THREE.Group();
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.23), bodyMat);
    slide.position.set(0, 0.046, -0.055);
    slideGroup.add(slide);
    // Front & rear iron sights
    const fSight = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.012), glowMat);
    fSight.position.set(0, 0.068, -0.155);
    slideGroup.add(fSight);
    const rSight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.014), darkMetal);
    rSight.position.set(0, 0.068, 0.04);
    slideGroup.add(rSight);
    group.add(slideGroup);
    group.userData.slide = slideGroup;

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.125, 0.062), accentMat);
    grip.position.set(0, -0.042, 0.035);
    grip.rotation.x = 0.24;
    group.add(grip);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.045), darkMetal);
    mag.position.set(0, -0.055, 0.038);
    mag.rotation.x = 0.24;
    group.add(mag);
    group.userData.magazine = mag;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, -0.185);
    group.add(barrel);
    addTriggerAndGuard(group, darkMetal, 0.004, -0.015);
  } else if (weaponId === 'revolver') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.056, 0.18), bodyMat);
    frame.position.set(0, 0.035, -0.04);
    group.add(frame);

    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.072, 12), darkMetal);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.04, -0.06);
    group.add(cylinder);
    group.userData.magazine = cylinder;

    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.036, 0.23), bodyMat);
    barrel.position.set(0, 0.05, -0.2);
    group.add(barrel);
    const underLug = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 8), darkMetal);
    underLug.rotation.x = Math.PI / 2;
    underLug.position.set(0, 0.026, -0.19);
    group.add(underLug);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.058), accentMat);
    grip.position.set(0, -0.045, 0.052);
    grip.rotation.x = 0.34;
    group.add(grip);
    addTriggerAndGuard(group, darkMetal, 0.005, 0.0);
  } else if (weaponId === 'smg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.082, 0.36), bodyMat);
    receiver.position.set(0, 0.022, -0.08);
    group.add(receiver);
    addPicatinnyRail(group, darkMetal, 0.066, -0.08, 0.3);

    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, 0.06), darkMetal);
    bolt.position.set(0.028, 0.038, -0.08);
    group.add(bolt);
    group.userData.slide = bolt;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.18, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.33);
    group.add(barrel);
    const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.045, 10), darkMetal);
    comp.rotation.x = Math.PI / 2;
    comp.position.set(0, 0.03, -0.43);
    group.add(comp);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.052), accentMat);
    grip.position.set(0, -0.048, 0.04);
    grip.rotation.x = 0.25;
    group.add(grip);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.19, 0.046), darkMetal);
    mag.position.set(0, -0.095, -0.12);
    mag.rotation.x = 0.14;
    group.add(mag);
    group.userData.magazine = mag;

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.055, 0.18), darkMetal);
    stock.position.set(0, 0.02, 0.18);
    group.add(stock);
    addTriggerAndGuard(group, darkMetal, -0.012, -0.01);
  } else if (weaponId === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.082, 0.34), bodyMat);
    receiver.position.set(0, 0.02, -0.04);
    group.add(receiver);
    addPicatinnyRail(group, darkMetal, 0.064, -0.04, 0.22);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.09, 0.28), accentMat);
    stock.position.set(0, -0.012, 0.22);
    stock.rotation.x = -0.08;
    group.add(stock);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.018, 0.58, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.042, -0.45);
    group.add(barrel);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 10), bodyMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.008, -0.4);
    group.add(tube);

    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), accentMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, 0.005, -0.38);
    group.add(pump);
    group.userData.slide = pump;
    addTriggerAndGuard(group, darkMetal, -0.012, 0.04);
  } else if (weaponId === 'sniper_rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.078, 0.5), bodyMat);
    receiver.position.set(0, 0.02, -0.06);
    group.add(receiver);
    addPicatinnyRail(group, darkMetal, 0.062, -0.06, 0.34);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095, 0.3), accentMat);
    stock.position.set(0, 0, 0.28);
    group.add(stock);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.14), darkMetal);
    cheek.position.set(0, 0.055, 0.26);
    group.add(cheek);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.74, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, -0.62);
    group.add(barrel);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.034, 0.075), darkMetal);
    muzzleBrake.position.set(0, 0.035, -1.0);
    group.add(muzzleBrake);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.12, 0.085), darkMetal);
    mag.position.set(0, -0.065, -0.1);
    group.add(mag);
    group.userData.magazine = mag;

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 12), darkMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.102, -0.1);
    group.add(scopeTube);
    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.085, 12), darkMetal);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.102, -0.29);
    group.add(scopeBell);
    const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 12), lensGlassMat);
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.102, -0.33);
    group.add(scopeLens);
    addTriggerAndGuard(group, darkMetal, -0.012, 0.05);
  } else if (weaponId === 'lmg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.105, 0.5), bodyMat);
    receiver.position.set(0, 0.025, -0.08);
    group.add(receiver);
    addPicatinnyRail(group, darkMetal, 0.08, -0.06, 0.34);

    const boxMag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.14), accentMat);
    boxMag.position.set(0, -0.09, -0.12);
    group.add(boxMag);
    group.userData.magazine = boxMag;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.48, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, -0.54);
    group.add(barrel);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.28, 10), darkMetal);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.035, -0.44);
    group.add(shroud);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.105, 0.26), darkMetal);
    stock.position.set(0, 0.01, 0.28);
    group.add(stock);
    addTriggerAndGuard(group, darkMetal, -0.02, 0.06);
  } else if (weaponId === 'grenade_launcher') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.088, 0.36), bodyMat);
    frame.position.set(0, 0.03, -0.06);
    group.add(frame);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 14), accentMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.01, -0.1);
    group.add(drum);
    group.userData.magazine = drum;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.36, 14), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.4);
    group.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.24), darkMetal);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
    addTriggerAndGuard(group, darkMetal, -0.015, 0.06);
  } else if (weaponId === 'rocket_launcher') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.068, 1.15, 16), bodyMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.04, -0.2);
    group.add(tube);

    const frontBell = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.065, 0.14, 16), accentMat);
    frontBell.rotation.x = Math.PI / 2;
    frontBell.position.set(0, 0.04, -0.8);
    group.add(frontBell);

    const rearBell = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.086, 0.14, 16), darkMetal);
    rearBell.rotation.x = Math.PI / 2;
    rearBell.position.set(0, 0.04, 0.42);
    group.add(rearBell);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.11, 0.055), darkMetal);
    grip.position.set(0, -0.06, -0.22);
    group.add(grip);

    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.12), darkMetal);
    sight.position.set(-0.075, 0.07, -0.28);
    group.add(sight);
  } else if (weaponId === 'energy_rifle') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.56), bodyMat);
    chassis.position.set(0, 0.025, -0.14);
    group.add(chassis);
    addPicatinnyRail(group, darkMetal, 0.078, -0.1, 0.28);

    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.08), darkMetal);
    cell.position.set(0, -0.06, -0.12);
    group.add(cell);
    group.userData.magazine = cell;

    const coilTop = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.018, 0.38), glowMat);
    coilTop.position.set(0, 0.08, -0.24);
    group.add(coilTop);
    const coilSideL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.34), glowMat);
    coilSideL.position.set(-0.04, 0.03, -0.24);
    group.add(coilSideL);
    const coilSideR = coilSideL.clone();
    coilSideR.position.x = 0.04;
    group.add(coilSideR);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.1, 0.24), darkMetal);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
    addTriggerAndGuard(group, darkMetal, -0.02, 0.02);
  } else if (weaponId === 'special_railgun') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.108, 0.5), bodyMat);
    body.position.set(0, 0.025, -0.08);
    group.add(body);
    addPicatinnyRail(group, darkMetal, 0.082, -0.08, 0.32);

    const railUpper = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.64), darkMetal);
    railUpper.position.set(0, 0.065, -0.58);
    group.add(railUpper);
    const railLower = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.64), darkMetal);
    railLower.position.set(0, 0.005, -0.58);
    group.add(railLower);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.58), glowMat);
    core.position.set(0, 0.035, -0.56);
    group.add(core);

    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.12, 0.09), darkMetal);
    cell.position.set(0, -0.07, -0.1);
    group.add(cell);
    group.userData.magazine = cell;

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.28), darkMetal);
    stock.position.set(0, 0.01, 0.28);
    group.add(stock);
    addTriggerAndGuard(group, darkMetal, -0.02, 0.04);
  } else {
    // Assault Rifle / Advanced Rifle
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.09, 0.42), bodyMat);
    receiver.position.set(0, 0.02, -0.06);
    group.add(receiver);
    addPicatinnyRail(group, darkMetal, 0.068, -0.16, 0.56);

    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.07), darkMetal);
    bolt.position.set(0.028, 0.035, -0.06);
    group.add(bolt);
    group.userData.slide = bolt;

    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.068, 0.29), accentMat);
    handguard.position.set(0, 0.024, -0.38);
    group.add(handguard);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.28, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.62);
    group.add(barrel);
    const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.014, 0.055, 10), darkMetal);
    flashHider.rotation.x = Math.PI / 2;
    flashHider.position.set(0, 0.03, -0.76);
    group.add(flashHider);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.052), accentMat);
    grip.position.set(0, -0.055, 0.07);
    grip.rotation.x = 0.28;
    group.add(grip);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095, 0.24), accentMat);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
    const buttpad = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.105, 0.025), darkMetal);
    buttpad.position.set(0, 0.008, 0.365);
    group.add(buttpad);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.19, 0.066), darkMetal);
    mag.position.set(0, -0.11, -0.12);
    mag.rotation.x = 0.18;
    group.add(mag);
    group.userData.magazine = mag;

    // Front iron sight post
    const fPost = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.016), darkMetal);
    fPost.position.set(0, 0.076, -0.49);
    group.add(fPost);
    addTriggerAndGuard(group, darkMetal, -0.018, 0.01);
  }

  // Visual Gunsmith attachments
  const atts = upgradeState?.equippedAttachments;
  if (atts?.muzzle) {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.19, 12), darkMetal);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.035, weaponId === 'pistol' || weaponId === 'revolver' ? -0.3 : -0.82);
    group.add(sup);
  }
  if (atts?.underbarrel) {
    const fg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.11, 10), darkMetal);
    fg.position.set(0, -0.065, -0.34);
    group.add(fg);
  }
  if (atts?.optic && weaponId !== 'sniper_rifle') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.09), darkMetal);
    base.position.set(0, 0.082, -0.08);
    group.add(base);
    const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.038, 0.08), darkMetal);
    hoodL.position.set(-0.02, 0.105, -0.08);
    group.add(hoodL);
    const hoodR = hoodL.clone();
    hoodR.position.x = 0.02;
    group.add(hoodR);
    const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.007, 0.08), darkMetal);
    hoodTop.position.set(0, 0.125, -0.08);
    group.add(hoodTop);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.032, 0.006), lensGlassMat);
    glass.position.set(0, 0.105, -0.095);
    group.add(glass);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 6), glowMat);
    dot.position.set(0, 0.105, -0.092);
    group.add(dot);
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return group;
}

const WEAPON_VIEW_OFFSETS: Record<
  WeaponId,
  { hip: [number, number, number]; ads: [number, number, number]; muzzleZ: number }
> = {
  pistol: { hip: [0.21, -0.19, -0.4], ads: [0.0, -0.125, -0.32], muzzleZ: -0.28 },
  revolver: { hip: [0.21, -0.19, -0.41], ads: [0.0, -0.13, -0.33], muzzleZ: -0.34 },
  smg: { hip: [0.23, -0.21, -0.44], ads: [0.0, -0.14, -0.34], muzzleZ: -0.42 },
  assault_rifle: { hip: [0.24, -0.22, -0.46], ads: [0.0, -0.145, -0.36], muzzleZ: -0.58 },
  advanced_rifle: { hip: [0.24, -0.22, -0.46], ads: [0.0, -0.145, -0.36], muzzleZ: -0.6 },
  shotgun: { hip: [0.25, -0.23, -0.47], ads: [0.0, -0.15, -0.37], muzzleZ: -0.64 },
  sniper_rifle: { hip: [0.26, -0.23, -0.49], ads: [0.0, -0.155, -0.35], muzzleZ: -0.82 },
  lmg: { hip: [0.26, -0.24, -0.48], ads: [0.0, -0.155, -0.38], muzzleZ: -0.68 },
  grenade_launcher: { hip: [0.25, -0.24, -0.46], ads: [0.0, -0.15, -0.36], muzzleZ: -0.48 },
  rocket_launcher: { hip: [0.27, -0.21, -0.42], ads: [0.04, -0.14, -0.32], muzzleZ: -0.65 },
  energy_rifle: { hip: [0.24, -0.22, -0.46], ads: [0.0, -0.145, -0.36], muzzleZ: -0.58 },
  special_railgun: { hip: [0.26, -0.23, -0.49], ads: [0.0, -0.15, -0.35], muzzleZ: -0.78 }
};

export class WeaponSystem {
  readonly viewModelRoot = new THREE.Group();
  private currentMesh: THREE.Group | null = null;
  private muzzleFlashMesh: THREE.Mesh;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;

  private slots: [WeaponId, WeaponId, WeaponId] = ['pistol', 'pistol', 'pistol'];
  private activeSlot: 0 | 1 | 2 = 0;
  private upgrades: Partial<Record<WeaponId, WeaponUpgradeState>> = {};

  private ammoState = {} as Record<WeaponId, { mag: number; reserve: number }>;

  private lastFireTime = 0;
  private lastEmptyClickAt = 0;
  private triggerReleased = true;
  reloading = false;
  private reloadStartTime = 0;
  private reloadEndTime = 0;
  private reloadStage = 0;
  onReloadStage?: (stage: 'mag_out' | 'mag_in' | 'bolt_rack') => void;
  onEmptyClick?: () => void;
  private recoilOffsetZ = 0;
  private recoilRotX = 0;
  private recoilRotY = 0;
  private recoilRotZ = 0;
  private slideKick = 0;
  private meleeKick = 0;
  private equipDropOffset = 0;
  private magBaseY = 0;
  private bobTime = 0;
  heat = 0;

  private tracers: TracerEffect[] = [];
  private tracerPool: THREE.Mesh[] = [];
  private readonly sharedTracerGeo = (() => {
    const g = new THREE.CylinderGeometry(0.011, 0.011, 1, 4);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private readonly sharedSmokeGeo = new THREE.SphereGeometry(0.08, 6, 5);
  private readonly sharedExplosionGeo = new THREE.SphereGeometry(0.5, 12, 10);
  private readonly sharedDecalGeo = new THREE.CircleGeometry(0.055, 10);
  private readonly sharedDecalMat = new THREE.MeshBasicMaterial({
    color: '#151718',
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  private readonly sharedShellGeo = (() => {
    const g = new THREE.CylinderGeometry(0.006, 0.006, 0.026, 6);
    g.rotateZ(Math.PI / 2);
    return g;
  })();
  private readonly sharedShellMat = new THREE.MeshStandardMaterial({
    color: '#d4a63a',
    roughness: 0.3,
    metalness: 0.85
  });
  private decalRing: THREE.Mesh[] = [];
  private decalCursor = 0;
  private sparks: SparkEffect[] = [];
  private smokePuffs: SmokePuffEffect[] = [];
  private smokePool: THREE.Mesh[] = [];
  private shells: Array<{ mesh: THREE.Mesh; velocity: THREE.Vector3; expiresAt: number }> = [];
  private shellPool: THREE.Mesh[] = [];
  private explosions: ExplosionEffect[] = [];
  private explosionPool: THREE.Mesh[] = [];
  private projectiles: Array<{
    mesh: THREE.Object3D;
    velocity: THREE.Vector3;
    gravity: number;
    tumble: boolean;
    elapsed: number;
    maxTime: number;
    onImpact?: (pos: THREE.Vector3) => void;
  }> = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    camera.add(this.viewModelRoot);

    // Multi-fin star muzzle flash for realistic crisp flash silhouette
    const flashGeo = new THREE.ConeGeometry(0.048, 0.16, 4);
    flashGeo.rotateX(-Math.PI / 2);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffd478',
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    const crossFin = new THREE.Mesh(flashGeo, flashMat);
    crossFin.rotation.z = Math.PI / 4;
    crossFin.scale.set(1.25, 1.25, 0.72);
    this.muzzleFlashMesh.add(crossFin);
    this.muzzleFlashMesh.visible = false;
    this.viewModelRoot.add(this.muzzleFlashMesh);

    this.muzzleLight = new THREE.PointLight('#ffaa33', 0, 8);
    this.viewModelRoot.add(this.muzzleLight);

    this.resetAmmo();
    this.equipSlot(0);
  }

  setUpgrades(upgrades: Partial<Record<WeaponId, WeaponUpgradeState>>): void {
    this.upgrades = upgrades || {};
    this.resetAmmo();
    this.equipSlot(this.activeSlot);
  }

  setLoadout(loadout: WeaponLoadout): void {
    this.slots = [loadout.primary, loadout.secondary, loadout.tacticalSlot];
    this.resetAmmo();
    this.equipSlot(0);
  }

  resetAmmo(): void {
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const upg = this.upgrades[id];
      const eff = computeEffectiveWeaponStats(id, upg?.level, upg?.equippedAttachments);
      this.ammoState[id] = {
        mag: eff.magSize,
        reserve: WEAPONS[id].reserveAmmo
      };
    }
    this.reloading = false;
    this.heat = 0;
  }

  syncAuthoritativeAmmo(weaponId: WeaponId, mag: number, reserve: number, reloading: boolean): void {
    this.ammoState[weaponId] = { mag, reserve };
    if (weaponId === this.getActiveWeaponId()) {
      this.reloading = reloading;
    }
  }

  exportSnapshot(): { activeSlot: 0 | 1 | 2; ammo: Record<string, { mag: number; reserve: number }> } {
    const ammo: Record<string, { mag: number; reserve: number }> = {};
    for (const id of this.slots) {
      const st = this.ammoState[id];
      if (st) ammo[id] = { mag: st.mag, reserve: st.reserve };
    }
    return { activeSlot: this.activeSlot, ammo };
  }

  restoreSnapshot(snap: {
    activeSlot?: 0 | 1 | 2;
    ammo?: Record<string, { mag: number; reserve: number }>;
  }): void {
    if (snap.ammo) {
      for (const id of this.slots) {
        const saved = snap.ammo[id];
        if (saved && Number.isFinite(saved.mag) && Number.isFinite(saved.reserve)) {
          this.ammoState[id] = {
            mag: Math.max(0, Math.floor(saved.mag)),
            reserve: Math.max(0, Math.floor(saved.reserve))
          };
        }
      }
    }
    if (snap.activeSlot === 0 || snap.activeSlot === 1 || snap.activeSlot === 2) {
      this.equipSlot(snap.activeSlot);
    }
    this.reloading = false;
  }

  getActiveWeaponId(): WeaponId {
    return this.slots[this.activeSlot];
  }

  getActiveConfig(): WeaponConfig {
    return WEAPONS[this.getActiveWeaponId()];
  }

  getActiveEffectiveStats(): EffectiveWeaponStats {
    const id = this.getActiveWeaponId();
    const upg = this.upgrades[id];
    return computeEffectiveWeaponStats(id, upg?.level, upg?.equippedAttachments);
  }

  getActiveSlot(): 0 | 1 | 2 {
    return this.activeSlot;
  }

  getSlots(): [WeaponId, WeaponId, WeaponId] {
    return this.slots;
  }

  getAmmo(): { mag: number; reserve: number; magSize: number } {
    const id = this.getActiveWeaponId();
    const upg = this.upgrades[id];
    const eff = computeEffectiveWeaponStats(id, upg?.level, upg?.equippedAttachments);
    return {
      mag: this.ammoState[id]?.mag ?? eff.magSize,
      reserve: this.ammoState[id]?.reserve ?? WEAPONS[id].reserveAmmo,
      magSize: eff.magSize
    };
  }

  equipSlot(slot: 0 | 1 | 2): WeaponId {
    this.activeSlot = slot;
    this.reloading = false;
    const weaponId = this.slots[slot];

    if (this.currentMesh) {
      this.viewModelRoot.remove(this.currentMesh);
    }
    this.currentMesh = buildWeaponMesh(weaponId, this.upgrades[weaponId]);
    this.viewModelRoot.add(this.currentMesh);
    const magObj = this.currentMesh.userData.magazine as THREE.Object3D | undefined;
    this.magBaseY = magObj ? magObj.position.y : 0;
    const viewCfg = WEAPON_VIEW_OFFSETS[weaponId] ?? WEAPON_VIEW_OFFSETS.assault_rifle;
    this.muzzleFlashMesh.position.z = viewCfg.muzzleZ;
    this.muzzleLight.position.z = viewCfg.muzzleZ;
    this.equipDropOffset = -0.26;
    this.slideKick = 0;

    const muzzleZ =
      weaponId === 'sniper_rifle' || weaponId === 'special_railgun'
        ? -1.02
        : weaponId === 'pistol' || weaponId === 'revolver'
          ? -0.28
          : -0.78;
    this.muzzleFlashMesh.position.set(0, 0.035, muzzleZ);
    this.muzzleLight.position.set(0, 0.05, muzzleZ);

    const isEnergy = weaponId === 'energy_rifle' || weaponId === 'special_railgun';
    (this.muzzleFlashMesh.material as THREE.MeshBasicMaterial).color.set(
      isEnergy ? '#38bdf8' : '#ffcf66'
    );
    this.muzzleLight.color.set(isEnergy ? '#38bdf8' : '#ffaa33');

    return weaponId;
  }

  setViewModelVisible(visible: boolean): void {
    this.viewModelRoot.visible = visible;
  }

  tryFire(isTriggerHeld: boolean): boolean {
    if (!isTriggerHeld) {
      this.triggerReleased = true;
      return false;
    }

    if (this.reloading) return false;

    const cfg = this.getActiveConfig();
    const eff = this.getActiveEffectiveStats();
    if (!cfg.automatic && !this.triggerReleased) return false;

    if (cfg.overheatPerShot > 0 && this.heat >= 0.98) {
      return false;
    }

    const now = performance.now();
    const minInterval = (60 / eff.fireRateRpm) * 1000;
    if (now - this.lastFireTime < minInterval) return false;

    const state = this.ammoState[cfg.id];
    if (state.mag <= 0) {
      if (state.reserve > 0) {
        this.startReload();
      } else if (now - this.lastEmptyClickAt >= 260) {
        this.lastEmptyClickAt = now;
        this.onEmptyClick?.();
      }
      return false;
    }

    this.lastFireTime = now;
    this.triggerReleased = false;
    state.mag -= 1;

    if (cfg.overheatPerShot > 0) {
      this.heat = Math.min(1, this.heat + cfg.overheatPerShot);
    }

    // Multi-axis recoil kick + slide/bolt blowback + muzzle flash
    this.recoilOffsetZ = Math.min(0.14, this.recoilOffsetZ + 0.068);
    this.recoilRotX = Math.min(0.3, this.recoilRotX + eff.recoilPitch * 2.8);
    this.recoilRotY = THREE.MathUtils.clamp(
      this.recoilRotY + (Math.random() - 0.5) * eff.recoilYaw * 2.4,
      -0.08,
      0.08
    );
    this.recoilRotZ = THREE.MathUtils.clamp(
      this.recoilRotZ + (Math.random() - 0.5) * 0.07,
      -0.1,
      0.1
    );
    this.slideKick = 0.048;
    this.muzzleFlashTimer = 0.042;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    const fScale = cfg.weaponClass === 'sniper' || cfg.weaponClass === 'shotgun' ? 1.25 : 0.88;
    this.muzzleFlashMesh.scale.setScalar(fScale);
    this.muzzleLight.intensity = 4.5;

    // Eject spinning brass shell casing for ballistic firearms
    if (
      cfg.id !== 'energy_rifle' &&
      cfg.id !== 'special_railgun' &&
      cfg.id !== 'rocket_launcher' &&
      cfg.id !== 'grenade_launcher'
    ) {
      this.spawnShellCasing();
    }

    // Muzzle smoke puff in world space
    if (this.effectsQuality !== 'low') {
      const mWorld = new THREE.Vector3();
      this.muzzleFlashMesh.getWorldPosition(mWorld);
      let puff = this.smokePool.pop();
      if (!puff) {
        const puffMat = new THREE.MeshBasicMaterial({
          color: '#c9ccc7',
          transparent: true,
          opacity: 0.34,
          depthWrite: false
        });
        puff = new THREE.Mesh(this.sharedSmokeGeo, puffMat);
      } else {
        (puff.material as THREE.MeshBasicMaterial).color.set('#c9ccc7');
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.34;
        puff.scale.setScalar(0.8);
        puff.visible = true;
      }
      puff.position.copy(mWorld);
      if (!puff.parent) this.scene.add(puff);
      this.smokePuffs.push({
        mesh: puff,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.55 + Math.random() * 0.35, (Math.random() - 0.5) * 0.35),
        startedAt: performance.now(),
        durationMs: 320
      });
    }

    if (state.mag === 0 && state.reserve > 0) {
      this.startReload();
    }
    return true;
  }

  startReload(): boolean {
    if (this.reloading) return false;
    const cfg = this.getActiveConfig();
    const eff = this.getActiveEffectiveStats();
    const state = this.ammoState[cfg.id];
    if (state.mag >= eff.magSize || state.reserve <= 0) return false;
    this.reloading = true;
    this.reloadStage = 0;
    this.reloadStartTime = performance.now();
    this.reloadEndTime = this.reloadStartTime + eff.reloadTimeMs;
    return true;
  }

  triggerMeleeLunge(): void {
    this.meleeKick = 1.0;
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color = '#ffdd88'): void {
    const dist = start.distanceTo(end);
    if (dist < 0.4) return;
    let mesh = this.tracerPool.pop();
    if (!mesh) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.78
      });
      mesh = new THREE.Mesh(this.sharedTracerGeo, mat);
    } else {
      (mesh.material as THREE.MeshBasicMaterial).color.set(color);
      mesh.visible = true;
    }
    mesh.scale.set(1, 1, Math.min(dist, 120));
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    if (!mesh.parent) this.scene.add(mesh);
    this.tracers.push({ mesh, expiresAt: performance.now() + 80 });
  }

  spawnProjectile(
    start: THREE.Vector3,
    target: THREE.Vector3,
    kind: 'rocket' | 'grenade40' | 'frag',
    speed = 38,
    onImpact?: (pos: THREE.Vector3) => void
  ): void {
    const group = new THREE.Group();
    if (kind === 'rocket') {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: '#47553d', roughness: 0.48, metalness: 0.55 })
      );
      body.rotation.x = Math.PI / 2;
      group.add(body);
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.042, 0.12, 8),
        new THREE.MeshStandardMaterial({ color: '#8a2b22', roughness: 0.45, metalness: 0.4 })
      );
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.22;
      group.add(tip);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.035, 0.18, 6),
        new THREE.MeshBasicMaterial({ color: '#ff8c2a' })
      );
      flame.rotation.x = -Math.PI / 2;
      flame.position.z = -0.25;
      group.add(flame);
    } else if (kind === 'grenade40') {
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.11, 8),
        new THREE.MeshStandardMaterial({ color: '#4d5d3b', roughness: 0.5, metalness: 0.45 })
      );
      shell.rotation.x = Math.PI / 2;
      group.add(shell);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#d4a63a', roughness: 0.38, metalness: 0.72 })
      );
      cap.position.z = 0.055;
      group.add(cap);
    } else {
      const frag = new THREE.Mesh(
        new THREE.SphereGeometry(0.058, 10, 8),
        new THREE.MeshStandardMaterial({ color: '#3b4a33', roughness: 0.65, metalness: 0.35 })
      );
      group.add(frag);
      const spoon = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.04, 0.03),
        new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.35, metalness: 0.8 })
      );
      spoon.position.y = 0.055;
      group.add(spoon);
    }

    const delta = target.clone().sub(start);
    const dist = Math.max(0.5, delta.length());
    const flightTime = THREE.MathUtils.clamp(dist / speed, 0.06, 0.9);
    const gravity = kind === 'rocket' ? 0 : kind === 'grenade40' ? 9.5 : 15.5;
    const velocity = new THREE.Vector3(
      delta.x / flightTime,
      delta.y / flightTime + 0.5 * gravity * flightTime,
      delta.z / flightTime
    );

    group.position.copy(start);
    group.lookAt(target);
    this.scene.add(group);
    this.projectiles.push({
      mesh: group,
      velocity,
      gravity,
      tumble: kind === 'frag',
      elapsed: 0,
      maxTime: flightTime,
      onImpact
    });
  }

  spawnExplosion(point: THREE.Vector3, radius: number): void {
    let mesh = this.explosionPool.pop();
    if (!mesh) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ff6b2b',
        transparent: true,
        opacity: 0.78
      });
      mesh = new THREE.Mesh(this.sharedExplosionGeo, mat);
    } else {
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.78;
      mesh.scale.setScalar(1);
      mesh.visible = true;
    }
    mesh.position.copy(point);
    if (!mesh.parent) this.scene.add(mesh);
    this.explosions.push({
      mesh,
      maxScale: Math.max(2, radius * 1.4),
      startedAt: performance.now(),
      durationMs: 320
    });
  }

  private sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private sparkMatFlesh = new THREE.MeshBasicMaterial({ color: '#d93829' });
  private sparkMatEnv = new THREE.MeshBasicMaterial({ color: '#ffd27d' });
  private sparkPool: THREE.Mesh[] = [];
  private effectsQuality: 'low' | 'medium' | 'high' = 'medium';
  private particleQuality: 'low' | 'medium' | 'high' = 'medium';
  private weaponBobScale = 0.7;

  setVisualSettings(
    effectsQuality: 'low' | 'medium' | 'high',
    particleQuality: 'low' | 'medium' | 'high',
    weaponBobIntensity: number
  ): void {
    this.effectsQuality = effectsQuality;
    this.particleQuality = particleQuality;
    this.weaponBobScale = Math.max(0, Math.min(1, weaponBobIntensity));
  }

  private spawnShellCasing(): void {
    const cam = this.viewModelRoot.parent;
    if (!cam) return;
    const mesh = this.shellPool.pop() || new THREE.Mesh(this.sharedShellGeo, this.sharedShellMat);
    mesh.visible = true;
    const portLocal = new THREE.Vector3(
      this.viewModelRoot.position.x + 0.05,
      this.viewModelRoot.position.y + 0.03,
      this.viewModelRoot.position.z - 0.14
    );
    cam.localToWorld(portLocal);
    mesh.position.copy(portLocal);

    const rightWorld = new THREE.Vector3(1, 0.55, 0.15)
      .applyQuaternion(cam.quaternion)
      .normalize()
      .multiplyScalar(2.4 + Math.random() * 0.9);
    if (!mesh.parent) this.scene.add(mesh);
    this.shells.push({
      mesh,
      velocity: rightWorld,
      expiresAt: performance.now() + 650
    });
  }

  spawnFootstepDust(pos: { x: number; y: number; z: number }, count = 2): void {
    if (this.effectsQuality === 'low') return;
    for (let i = 0; i < count; i++) {
      let puff = this.smokePool.pop();
      if (!puff) {
        const puffMat = new THREE.MeshBasicMaterial({
          color: '#a8a293',
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        });
        puff = new THREE.Mesh(this.sharedSmokeGeo, puffMat);
      } else {
        (puff.material as THREE.MeshBasicMaterial).color.set('#a8a293');
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.28;
        puff.scale.setScalar(0.9);
        puff.visible = true;
      }
      puff.position.set(
        pos.x + (Math.random() - 0.5) * 0.35,
        Math.max(0.08, pos.y + 0.08),
        pos.z + (Math.random() - 0.5) * 0.35
      );
      if (!puff.parent) this.scene.add(puff);
      this.smokePuffs.push({
        mesh: puff,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5),
        startedAt: performance.now(),
        durationMs: 380
      });
    }
  }

  spawnImpactSparks(point: THREE.Vector3, isFlesh: boolean): void {
    const count =
      this.particleQuality === 'high'
        ? isFlesh ? 8 : 6
        : this.particleQuality === 'medium'
          ? isFlesh ? 5 : 4
          : 2;
    const mat = isFlesh ? this.sparkMatFlesh : this.sparkMatEnv;

    for (let i = 0; i < count; i++) {
      const mesh = this.sparkPool.pop() || new THREE.Mesh(this.sparkGeo, mat);
      mesh.material = mat;
      mesh.visible = true;
      mesh.position.copy(point);
      if (!mesh.parent) this.scene.add(mesh);
      this.sparks.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 5,
          1.5 + Math.random() * 3.5,
          (Math.random() - 0.5) * 5
        ),
        expiresAt: performance.now() + (this.effectsQuality === 'low' ? 180 : 260 + Math.random() * 140)
      });
    }

    // Subtle dust/smoke puff + impact decal on environment impact
    if (!isFlesh && this.effectsQuality !== 'low') {
      let puff = this.smokePool.pop();
      if (!puff) {
        const puffMat = new THREE.MeshBasicMaterial({
          color: '#b8b5ab',
          transparent: true,
          opacity: 0.42,
          depthWrite: false
        });
        puff = new THREE.Mesh(this.sharedSmokeGeo, puffMat);
      } else {
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.42;
        puff.scale.setScalar(1);
        puff.visible = true;
      }
      puff.position.copy(point);
      if (!puff.parent) this.scene.add(puff);
      this.smokePuffs.push({
        mesh: puff,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6),
        startedAt: performance.now(),
        durationMs: 360
      });

      // Ring-buffered flat bullet-hole decal oriented toward the shooter camera
      let decal = this.decalRing[this.decalCursor];
      if (!decal) {
        decal = new THREE.Mesh(this.sharedDecalGeo, this.sharedDecalMat);
        this.scene.add(decal);
        this.decalRing[this.decalCursor] = decal;
      }
      decal.position.copy(point);
      const cam = this.viewModelRoot.parent;
      if (cam) {
        const camWorld = new THREE.Vector3();
        cam.getWorldPosition(camWorld);
        decal.lookAt(camWorld);
        const dirToCam = camWorld.sub(point).normalize();
        decal.position.addScaledVector(dirToCam, 0.015);
      }
      this.decalCursor = (this.decalCursor + 1) % 48;
    }
  }

  update(dt: number, aiming: boolean, moveSpeed: number, grounded: boolean): void {
    const now = performance.now();

    if (this.heat > 0) {
      this.heat = Math.max(0, this.heat - dt * 0.35);
    }

    // Reload completion
    if (this.reloading && now >= this.reloadEndTime) {
      const cfg = this.getActiveConfig();
      const eff = this.getActiveEffectiveStats();
      const state = this.ammoState[cfg.id];
      const needed = eff.magSize - state.mag;
      const loaded = Math.min(needed, state.reserve);
      state.mag += loaded;
      state.reserve -= loaded;
      this.reloading = false;
    }

    // Muzzle flash decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Recoil, slide blowback & weapon switch raise recovery
    const kRec = Math.min(1, dt * 16);
    this.recoilOffsetZ = THREE.MathUtils.lerp(this.recoilOffsetZ, 0, kRec);
    this.recoilRotX = THREE.MathUtils.lerp(this.recoilRotX, 0, Math.min(1, dt * 14));
    this.recoilRotY = THREE.MathUtils.lerp(this.recoilRotY, 0, Math.min(1, dt * 14));
    this.recoilRotZ = THREE.MathUtils.lerp(this.recoilRotZ, 0, Math.min(1, dt * 14));
    this.slideKick = THREE.MathUtils.lerp(this.slideKick, 0, Math.min(1, dt * 24));
    this.meleeKick = THREE.MathUtils.lerp(this.meleeKick, 0, Math.min(1, dt * 11));
    this.equipDropOffset = THREE.MathUtils.lerp(this.equipDropOffset, 0, Math.min(1, dt * 12));

    // Slide / bolt blowback animation
    const slideObj = this.currentMesh?.userData.slide as THREE.Object3D | undefined;
    if (slideObj) {
      slideObj.position.z = this.slideKick;
    }

    // Multi-stage magazine drop & reinsert during reload
    let reloadDropY = 0;
    let reloadTiltX = 0;
    let reloadTiltZ = 0;
    const magObj = this.currentMesh?.userData.magazine as THREE.Object3D | undefined;
    if (this.reloading) {
      const total = Math.max(1, this.reloadEndTime - this.reloadStartTime);
      const t = THREE.MathUtils.clamp((now - this.reloadStartTime) / total, 0, 1);
      if (this.reloadStage === 0 && t >= 0.06) {
        this.reloadStage = 1;
        this.onReloadStage?.('mag_out');
      } else if (this.reloadStage === 1 && t >= 0.52) {
        this.reloadStage = 2;
        this.onReloadStage?.('mag_in');
      } else if (this.reloadStage === 2 && t >= 0.82) {
        this.reloadStage = 3;
        this.onReloadStage?.('bolt_rack');
      }
      reloadDropY = -0.11 * Math.sin(t * Math.PI);
      reloadTiltX = -0.42 * Math.sin(t * Math.PI);
      reloadTiltZ = 0.36 * Math.sin(t * Math.PI);
      if (magObj) {
        const magOut = t < 0.25 ? t / 0.25 : t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.22);
        magObj.position.y = this.magBaseY - magOut * 0.24;
      }
    } else if (magObj) {
      magObj.position.y = THREE.MathUtils.lerp(magObj.position.y, this.magBaseY, Math.min(1, dt * 18));
    }

    // Viewmodel idle breathing + movement bob & ADS positioning
    const isMoving = grounded && moveSpeed > 0.3;
    this.bobTime += dt * (isMoving ? (moveSpeed > 7 ? 12 : 8) : 1.7);
    const bobAmp = isMoving
      ? (aiming ? 0.0025 : Math.min(0.015, moveSpeed * 0.002)) * this.weaponBobScale
      : (aiming ? 0.0008 : 0.0032) * this.weaponBobScale;
    const bobX = Math.cos(this.bobTime) * bobAmp;
    const bobY = isMoving ? Math.abs(Math.sin(this.bobTime)) * bobAmp : Math.sin(this.bobTime * 1.1) * bobAmp;

    const viewCfg = WEAPON_VIEW_OFFSETS[this.getActiveWeaponId()] ?? WEAPON_VIEW_OFFSETS.assault_rifle;
    const isSprinting = isMoving && moveSpeed > 7.2 && !aiming && !this.reloading;
    const sprintX = isSprinting ? -0.04 : 0;
    const sprintY = isSprinting ? -0.035 : 0;
    const sprintRoll = isSprinting ? 0.24 : 0;
    const sprintPitch = isSprinting ? -0.14 : 0;

    const [hx, hy, hz] = viewCfg.hip;
    const [ax, ay, az] = viewCfg.ads;
    const targetX = (aiming ? ax : hx) + sprintX;
    const targetY = (aiming ? ay : hy) + sprintY;
    const targetZ = aiming ? az : hz;

    this.viewModelRoot.position.x = THREE.MathUtils.lerp(
      this.viewModelRoot.position.x,
      targetX + bobX,
      Math.min(1, dt * 16)
    );
    this.viewModelRoot.position.y = THREE.MathUtils.lerp(
      this.viewModelRoot.position.y,
      targetY - bobY + reloadDropY + this.equipDropOffset,
      Math.min(1, dt * 14)
    );
    this.viewModelRoot.position.z = THREE.MathUtils.lerp(
      this.viewModelRoot.position.z,
      targetZ + this.recoilOffsetZ - this.meleeKick * 0.28,
      Math.min(1, dt * 18)
    );

    this.viewModelRoot.rotation.x = THREE.MathUtils.lerp(
      this.viewModelRoot.rotation.x,
      this.recoilRotX + reloadTiltX + this.equipDropOffset * 1.2 - this.meleeKick * 0.35 + sprintPitch,
      Math.min(1, dt * 14)
    );
    this.viewModelRoot.rotation.y = THREE.MathUtils.lerp(
      this.viewModelRoot.rotation.y,
      this.recoilRotY + this.meleeKick * 0.55 + (isSprinting ? 0.32 : 0),
      Math.min(1, dt * 14)
    );
    this.viewModelRoot.rotation.z = THREE.MathUtils.lerp(
      this.viewModelRoot.rotation.z,
      this.recoilRotZ + reloadTiltZ + this.meleeKick * 0.45 + sprintRoll,
      Math.min(1, dt * 12)
    );

    // Update impact smoke puffs (object-pooled)
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i];
      const progress = (now - p.startedAt) / p.durationMs;
      if (progress >= 1) {
        p.mesh.visible = false;
        if (this.smokePool.length < 32) {
          this.smokePool.push(p.mesh);
        } else {
          this.scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
        }
        this.smokePuffs.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.velocity, dt);
        p.mesh.scale.setScalar(1 + progress * 2.4);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - progress);
      }
    }

    // Update tracers (object-pooled)
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      if (now >= this.tracers[i].expiresAt) {
        const t = this.tracers[i];
        t.mesh.visible = false;
        if (this.tracerPool.length < 32) {
          this.tracerPool.push(t.mesh);
        } else {
          this.scene.remove(t.mesh);
          (t.mesh.material as THREE.Material).dispose();
        }
        this.tracers.splice(i, 1);
      }
    }

    // Update explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      const progress = (now - e.startedAt) / e.durationMs;
      if (progress >= 1) {
        e.mesh.visible = false;
        if (this.explosionPool.length < 16) {
          this.explosionPool.push(e.mesh);
        } else {
          this.scene.remove(e.mesh);
          (e.mesh.material as THREE.Material).dispose();
        }
        this.explosions.splice(i, 1);
      } else {
        const s = 0.5 + progress * e.maxScale;
        e.mesh.scale.setScalar(s);
        (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - progress));
      }
    }

    // Update flying projectiles (rockets, 40mm grenades, thrown frags)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      p.velocity.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.tumble) {
        p.mesh.rotation.x += dt * 11;
        p.mesh.rotation.z += dt * 8;
      } else {
        const lookTarget = p.mesh.position.clone().add(p.velocity);
        p.mesh.lookAt(lookTarget);
      }
      if (p.elapsed >= p.maxTime || p.mesh.position.y <= 0.08) {
        const impactPos = p.mesh.position.clone();
        this.scene.remove(p.mesh);
        p.mesh.traverse((obj) => {
          if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (m) (Array.isArray(m) ? m : [m]).forEach((mat) => mat.dispose());
        });
        this.projectiles.splice(i, 1);
        p.onImpact?.(impactPos);
      }
    }

    // Update ejected brass shell casings
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      if (now >= sh.expiresAt || sh.mesh.position.y <= 0.02) {
        sh.mesh.visible = false;
        if (this.shellPool.length < 24) {
          this.shellPool.push(sh.mesh);
        } else {
          this.scene.remove(sh.mesh);
        }
        this.shells.splice(i, 1);
      } else {
        sh.velocity.y -= 14 * dt;
        sh.mesh.position.addScaledVector(sh.velocity, dt);
        sh.mesh.rotation.x += dt * 22;
        sh.mesh.rotation.y += dt * 16;
      }
    }

    // Update impact sparks (return to object pool instead of disposing every frame)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      if (now >= s.expiresAt) {
        s.mesh.visible = false;
        if (this.sparkPool.length < 48) {
          this.sparkPool.push(s.mesh);
        } else {
          this.scene.remove(s.mesh);
        }
        this.sparks.splice(i, 1);
      } else {
        s.velocity.y -= 14 * dt;
        s.mesh.position.addScaledVector(s.velocity, dt);
      }
    }
  }
}
