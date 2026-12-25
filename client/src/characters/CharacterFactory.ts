import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CHARACTER_COSMETIC_MAP,
  getCharacterById,
  type AnimationState,
  type CharacterConfig,
  type CharacterCosmeticSlot,
  type Team,
  type WeaponId
} from '@operation-strike/shared';
import { buildWeaponMesh } from '../weapons/WeaponSystem.js';

export interface SoldierRig {
  root: THREE.Group;
  characterId: string;
  cosmeticsKey: string;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  currentWeaponId: WeaponId;
  mixer?: THREE.AnimationMixer;
  animTime: number;
  nameSprite?: THREE.Sprite;
}

const gltfLoader = new GLTFLoader();

function createNameplateSprite(name: string, team: Team): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 18, 16, 0.72)';
  ctx.beginPath();
  ctx.roundRect(12, 14, 232, 36, 6);
  ctx.fill();

  const teamColor =
    team === 'alpha' ? '#5cb8ff' : team === 'bravo' ? '#ff6452' : '#e0c678';
  ctx.fillStyle = teamColor;
  ctx.fillRect(12, 14, 6, 36);

  ctx.font = 'bold 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#f0f2ee';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 130, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.5, 0.38, 1);
  sprite.position.set(0, 2.28, 0);
  return sprite;
}

export function serializeCosmeticsKey(
  characterId: string,
  cosmetics?: Partial<Record<CharacterCosmeticSlot, string>>,
  appearanceTier = 1
): string {
  const entries = Object.entries(cosmetics || {})
    .filter(([, v]) => Boolean(v))
    .sort(([a], [b]) => a.localeCompare(b));
  return `${characterId}|t${appearanceTier}|${entries.map(([k, v]) => `${k}:${v}`).join(',')}`;
}

/**
 * Builds an articulated 3D military soldier rig with distinct character silhouettes,
 * cosmetic slot overrides, and Special Appearance tiers (1..5).
 */
export function createSoldierRig(
  characterId: string,
  weaponId: WeaponId,
  name?: string,
  team: Team = 'none',
  cosmetics?: Partial<Record<CharacterCosmeticSlot, string>>,
  appearanceTier = 1
): SoldierRig {
  const cfg: CharacterConfig = getCharacterById(characterId);
  const cos = cosmetics || {};
  const getItem = (slot: CharacterCosmeticSlot) =>
    cos[slot] ? CHARACTER_COSMETIC_MAP[cos[slot]!] : undefined;

  const skinItem = getItem('skin');
  const uniformItem = getItem('uniform');
  const vestItem = getItem('vest');
  const helmetItem = getItem('helmet');
  const headgearItem = getItem('headgear');
  const glovesItem = getItem('gloves');
  const bootsItem = getItem('boots');
  const packItem = getItem('backpack');
  const shoulderItem = getItem('shoulder');
  const faceItem = getItem('face');
  const emblemItem = getItem('emblem');

  const uniformColor = uniformItem?.colorHex ?? skinItem?.colorHex ?? cfg.colors.uniform;
  const vestColor = vestItem?.colorHex ?? cfg.colors.vest;
  const helmetColor = helmetItem?.colorHex ?? cfg.colors.helmet;
  const accentColor =
    vestItem?.accentHex ??
    helmetItem?.accentHex ??
    skinItem?.accentHex ??
    cfg.colors.accent;
  const visorColor = headgearItem?.colorHex ?? cfg.colors.visor;
  const glovesColor = glovesItem?.colorHex ?? cfg.colors.gloves ?? cfg.colors.boots;
  const bootsColor = bootsItem?.colorHex ?? cfg.colors.boots;

  const root = new THREE.Group();

  const uniformMat = new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 0.78 });
  const vestMat = new THREE.MeshStandardMaterial({
    color: vestColor,
    roughness: 0.62,
    metalness: cfg.vestStyle === 'exo_frame' || cfg.vestStyle === 'heavy_plate' ? 0.35 : 0.12
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: helmetColor,
    roughness: 0.55,
    metalness: cfg.helmetStyle === 'cyber' ? 0.55 : 0.2
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.42,
    metalness: 0.45
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: cfg.hasGlowAccents || appearanceTier >= 5 ? 1.25 : 0.0,
    roughness: 0.3,
    metalness: 0.5
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: visorColor,
    emissive: cfg.helmetStyle === 'cyber' ? visorColor : '#000000',
    emissiveIntensity: cfg.helmetStyle === 'cyber' ? 0.9 : 0,
    roughness: 0.2,
    metalness: 0.78
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.colors.skin, roughness: 0.62, metalness: 0.02 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: glovesColor, roughness: 0.72, metalness: 0.08 });
  const bootMat = new THREE.MeshStandardMaterial({ color: bootsColor, roughness: 0.75, metalness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#272421', roughness: 0.78 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#f4f6f4', roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#4d331f', roughness: 0.2 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#111214' });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#1b1e1c', roughness: 0.9 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: visorColor,
    emissive: cfg.helmetStyle === 'cyber' ? visorColor : '#2a6f7a',
    emissiveIntensity: cfg.helmetStyle === 'cyber' ? 0.95 : 0.28,
    roughness: 0.12,
    metalness: 0.85
  });

  // Torso group (hips at y=0.88)
  const torso = new THREE.Group();
  torso.position.set(0, 0.88, 0);
  root.add(torso);

  const isHeavy = cfg.vestStyle === 'heavy_plate' || cfg.vestStyle === 'demo_rig';
  const chestW = isHeavy ? 0.5 : 0.44;
  const torsoScaleX = isHeavy ? 1.08 : 0.98;

  // Sculpted pelvis / hips
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12), uniformMat);
  pelvis.scale.set(1.12 * torsoScaleX, 0.68, 0.76);
  pelvis.position.set(0, 0.04, 0);
  pelvis.castShadow = true;
  torso.add(pelvis);

  // Sculpted upper torso / ribcage
  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195 * torsoScaleX, 0.165 * torsoScaleX, 0.44, 16),
    uniformMat
  );
  chest.scale.set(1, 1, 0.74);
  chest.position.set(0, 0.31, 0);
  chest.castShadow = true;
  torso.add(chest);

  // Rounded shoulders bridge
  const shoulderBridge = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.115, 0.22 * torsoScaleX, 8, 12),
    uniformMat
  );
  shoulderBridge.rotation.z = Math.PI / 2;
  shoulderBridge.scale.set(1, 1, 0.72);
  shoulderBridge.position.set(0, 0.49, 0);
  shoulderBridge.castShadow = true;
  torso.add(shoulderBridge);

  // Contoured tactical jacket / vest
  const vestD = isHeavy ? 0.33 : 0.29;
  const vest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.208 * torsoScaleX, 0.182 * torsoScaleX, 0.38, 16),
    vestMat
  );
  vest.scale.set(1, 1, vestD / 0.36);
  vest.position.set(0, 0.31, 0);
  vest.castShadow = true;
  torso.add(vest);

  // Front tactical zipper / center placket
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.02), accentMat);
  zipper.position.set(0, 0.31, -(vestD * 0.5 + 0.002));
  torso.add(zipper);

  // Tactical scarf / collar around neck
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.042, 10, 18), accentMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.56, -0.005);
  scarf.castShadow = true;
  torso.add(scarf);

  // Tactical waist belt + buckle
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.188 * torsoScaleX, 0.188 * torsoScaleX, 0.065, 16),
    gloveMat
  );
  belt.scale.set(1, 1, 0.78);
  belt.position.set(0, 0.11, 0);
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.03), accentMat);
  buckle.position.set(0, 0.11, -0.15);
  torso.add(buckle);

  if (cfg.vestStyle === 'heavy_plate' || cfg.vestStyle === 'demo_rig') {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.09, 14), vestMat);
    collar.position.set(0, 0.57, 0);
    torso.add(collar);
  }
  if (cfg.vestStyle === 'demo_rig') {
    const hazard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.03), accentMat);
    hazard.position.set(0, 0.44, -0.16);
    torso.add(hazard);
  }
  if (cfg.vestStyle === 'exo_frame') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), glowMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.38, -0.155);
    torso.add(core);
  }
  if (cfg.vestStyle === 'medic_rig') {
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.025), accentMat);
    crossH.position.set(0, 0.4, -0.155);
    torso.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.025), accentMat);
    crossV.position.set(0, 0.4, -0.155);
    torso.add(crossV);
  }

  // Rounded mag pouches on belt/vest
  for (let i = -1; i <= 1; i++) {
    if (i === 0) continue;
    const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.06, 6, 8), accentMat);
    pouch.position.set(i * 0.135, 0.15, -(vestD / 2 + 0.01));
    torso.add(pouch);
  }

  // Commander tactical cape
  if (cfg.helmetStyle === 'command') {
    const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.78, 12, 1, true, Math.PI * 0.75, Math.PI * 0.5), helmetMat);
    cape.position.set(0, 0.16, 0.05);
    cape.rotation.x = 0.08;
    torso.add(cape);
  }

  // Backpack (character default or cosmetic override)
  const effectivePackStyle =
    (packItem?.styleTag as CharacterConfig['backpackStyle'] | undefined) || cfg.backpackStyle;
  if (effectivePackStyle !== 'none' || packItem) {
    const packMat = packItem
      ? new THREE.MeshStandardMaterial({ color: packItem.colorHex, roughness: 0.65 })
      : vestMat;
    if (effectivePackStyle === 'ammo_drum') {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 14), packMat);
      drum.position.set(0, 0.3, 0.21);
      drum.castShadow = true;
      torso.add(drum);
    } else if (effectivePackStyle === 'exo_pack') {
      const unit = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 8, 12), packMat);
      unit.scale.set(1.25, 1, 0.65);
      unit.position.set(0, 0.32, 0.2);
      torso.add(unit);
      const cellL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.28, 10), glowMat);
      cellL.position.set(-0.1, 0.32, 0.27);
      torso.add(cellL);
      const cellR = cellL.clone();
      cellR.position.x = 0.1;
      torso.add(cellR);
    } else {
      const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.2, 8, 12), packMat);
      pack.scale.set(1.2, 1, 0.62);
      pack.position.set(0, 0.3, 0.19);
      pack.castShadow = true;
      torso.add(pack);
      if (effectivePackStyle === 'medic') {
        const mc1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.025), accentMat);
        mc1.position.set(0, 0.34, 0.28);
        torso.add(mc1);
        const mc2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.025), accentMat);
        mc2.position.set(0, 0.34, 0.28);
        torso.add(mc2);
      }
      if (effectivePackStyle === 'radio' || appearanceTier >= 3) {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.52, 8), accentMat);
        antenna.position.set(0.12, 0.64, 0.21);
        torso.add(antenna);
      }
    }
  }

  // Head group (neck + sculpted human head + expressive face + hair + headgear)
  const head = new THREE.Group();
  head.position.set(0, 0.6, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.11, 12), skinMat);
  neck.position.set(0, 0.03, 0);
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.148, 20, 16), skinMat);
  skull.scale.set(0.95, 1.06, 1.0);
  skull.position.set(0, 0.17, 0);
  skull.castShadow = true;
  head.add(skull);

  // Ears
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat);
  earL.scale.set(0.55, 1.15, 0.8);
  earL.position.set(-0.142, 0.16, 0.01);
  head.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.142;
  head.add(earR);

  // Sculpted nose & subtle mouth
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), skinMat);
  nose.scale.set(0.9, 1.1, 1.15);
  nose.position.set(0, 0.155, -0.146);
  head.add(nose);

  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.01, 0.012),
    new THREE.MeshStandardMaterial({ color: '#9c5a49', roughness: 0.7 })
  );
  mouth.position.set(0, 0.105, -0.136);
  head.add(mouth);

  // Expressive eyes (sclera + iris + pupil + catchlight) & eyebrows
  for (const side of [-1, 1]) {
    const ex = side * 0.052;
    const eyeSclera = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), eyeWhiteMat);
    eyeSclera.scale.set(1.05, 1.0, 0.55);
    eyeSclera.position.set(ex, 0.185, -0.132);
    head.add(eyeSclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), irisMat);
    iris.scale.set(1, 1, 0.5);
    iris.position.set(ex, 0.185, -0.14);
    head.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), pupilMat);
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(ex, 0.185, -0.145);
    head.add(pupil);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), catchlightMat);
    catchlight.position.set(ex + 0.006, 0.192, -0.148);
    head.add(catchlight);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.036, 4, 6), hairMat);
    brow.rotation.z = Math.PI / 2 + side * 0.1;
    brow.position.set(ex, 0.222, -0.136);
    head.add(brow);
  }

  // Sculpted hair cap + front bangs
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.153, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hairCap.position.set(0, 0.185, 0.012);
  hairCap.rotation.x = 0.25;
  head.add(hairCap);
  for (let b = -1; b <= 1; b++) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.075, 8), hairMat);
    bang.position.set(b * 0.042, 0.255, -0.125);
    bang.rotation.x = Math.PI * 0.72;
    bang.rotation.z = -b * 0.22;
    head.add(bang);
  }

  // Face covering (character default or cosmetic)
  if (cfg.hasFaceCovering || faceItem) {
    const fMat = faceItem
      ? new THREE.MeshStandardMaterial({ color: faceItem.colorHex, roughness: 0.78 })
      : vestMat;
    const lowerMask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.144, 0.122, 0.115, 16),
      fMat
    );
    lowerMask.position.set(0, 0.115, -0.008);
    head.add(lowerMask);
  }

  // Tactically sculpted Dual-Lens Goggles (on forehead or over eyes for cyber/heavy)
  const effectiveHelmetStyle =
    (helmetItem?.styleTag as CharacterConfig['helmetStyle'] | undefined) || cfg.helmetStyle;

  if (effectiveHelmetStyle !== 'cyber' && effectiveHelmetStyle !== 'heavy') {
    const goggleY = effectiveHelmetStyle === 'balaclava' ? 0.19 : 0.27;
    const goggleZ = effectiveHelmetStyle === 'balaclava' ? -0.135 : -0.115;
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.036, 16), gloveMat);
      frame.rotation.x = Math.PI / 2;
      frame.position.set(side * 0.052, goggleY, goggleZ);
      head.add(frame);

      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.037, 14, 10), lensMat);
      lens.scale.set(1, 1, 0.45);
      lens.position.set(side * 0.052, goggleY, goggleZ - 0.012);
      head.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.025), gloveMat);
    bridge.position.set(0, goggleY, goggleZ);
    head.add(bridge);
  }

  // Rounded headset / comms earmuffs
  const earCupMat = headgearItem
    ? new THREE.MeshStandardMaterial({ color: headgearItem.colorHex, roughness: 0.45, metalness: 0.3 })
    : gloveMat;
  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.045, 14), earCupMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.158, 0.17, 0.008);
    head.add(cup);
  }

  // Rounded Helmet styles
  if (effectiveHelmetStyle === 'boonie') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.025, 18), helmetMat);
    brim.position.set(0, 0.255, 0);
    head.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.165, 0.11, 16), helmetMat);
    crown.position.set(0, 0.305, 0);
    head.add(crown);
  } else if (effectiveHelmetStyle === 'beret' || effectiveHelmetStyle === 'command') {
    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), helmetMat);
    beret.scale.set(1.06, 0.48, 1.08);
    beret.position.set(0.025, 0.295, 0.01);
    beret.rotation.z = -0.22;
    head.add(beret);
    if (effectiveHelmetStyle === 'command') {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), accentMat);
      star.position.set(-0.04, 0.295, -0.145);
      head.add(star);
    }
  } else if (effectiveHelmetStyle === 'balaclava') {
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.156, 18, 14), helmetMat);
    mask.scale.set(0.96, 1.06, 1.0);
    mask.position.set(0, 0.17, 0);
    head.add(mask);
  } else if (effectiveHelmetStyle === 'ghillie') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 12), helmetMat);
    hood.scale.set(1.02, 1.06, 1.08);
    hood.position.set(0, 0.2, 0.02);
    head.add(hood);
    const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 1), accentMat);
    foliage.scale.set(1.4, 0.45, 1.4);
    foliage.position.set(0, 0.34, 0.02);
    head.add(foliage);
  } else if (effectiveHelmetStyle === 'cyber') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.172, 18, 14), helmetMat);
    shell.scale.set(0.98, 1.04, 1.04);
    shell.position.set(0, 0.19, 0);
    shell.castShadow = true;
    head.add(shell);
    const cyberVisor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.155, 0.085, 16, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      lensMat
    );
    cyberVisor.position.set(0, 0.19, -0.015);
    head.add(cyberVisor);
  } else if (effectiveHelmetStyle === 'heavy') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.178, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
      helmetMat
    );
    dome.position.set(0, 0.21, 0);
    dome.castShadow = true;
    head.add(dome);
    const faceShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.172, 0.172, 0.13, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      lensMat
    );
    faceShield.position.set(0, 0.145, -0.01);
    head.add(faceShield);
  } else {
    // Rounded Tactical / Pilot / Medic Helmet dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      helmetMat
    );
    dome.position.set(0, 0.22, 0.005);
    dome.castShadow = true;
    head.add(dome);
    if (effectiveHelmetStyle === 'medic') {
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.024, 0.02), accentMat);
      h1.position.set(0, 0.29, -0.155);
      head.add(h1);
      const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.08, 0.02), accentMat);
      h2.position.set(0, 0.29, -0.155);
      head.add(h2);
    }
  }

  // Sculpted Arms + Cuffs + Gloves (Capsules + Spheres)
  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * (chestW / 2 + 0.075), 0.49, 0);
    torso.add(arm);

    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), uniformMat);
    shoulderJoint.castShadow = true;
    arm.add(shoulderJoint);

    const armShaft = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.25, 8, 12), uniformMat);
    armShaft.position.y = -0.18;
    armShaft.castShadow = true;
    arm.add(armShaft);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.018, 8, 14), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.33;
    arm.add(cuff);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), gloveMat);
    glove.scale.set(0.95, 1.25, 1.05);
    glove.position.y = -0.41;
    arm.add(glove);

    return arm;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  if (cfg.hasShoulderPad || shoulderItem || appearanceTier >= 4) {
    const padMat = shoulderItem
      ? new THREE.MeshStandardMaterial({ color: shoulderItem.colorHex, roughness: 0.45, metalness: 0.4 })
      : accentMat;
    for (const arm of [leftArm, rightArm]) {
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(0.095, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
        padMat
      );
      pad.position.y = 0.01;
      arm.add(pad);
    }
  }

  // Emblem patch or Special Appearance Tier 2+ chevron badge
  if (emblemItem || appearanceTier >= 2) {
    const badgeMat = new THREE.MeshStandardMaterial({
      color: emblemItem?.colorHex ?? '#e6b84c',
      emissive: appearanceTier >= 5 ? '#e6b84c' : '#000000',
      emissiveIntensity: 0.5,
      roughness: 0.35,
      metalness: 0.6
    });
    const patch = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.015, 12), badgeMat);
    patch.rotation.z = Math.PI / 2;
    patch.position.set(-0.062, -0.14, 0);
    leftArm.add(patch);
  }

  // Weapon mount attached to right arm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.04, -0.34, -0.24);
  weaponMount.rotation.x = Math.PI / 2;
  weaponMount.add(buildWeaponMesh(weaponId));
  rightArm.add(weaponMount);

  // Sculpted Legs + Knee Guards + Chunky Tactical Boots
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.88, 0);
    root.add(leg);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.28, 8, 12), uniformMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    leg.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.24, 8, 12), uniformMat);
    shin.position.y = -0.51;
    shin.castShadow = true;
    leg.add(shin);

    // Sculpted knee pad
    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), accentMat);
    kneePad.scale.set(1.05, 1.15, 0.6);
    kneePad.position.set(0, -0.39, -0.055);
    leg.add(kneePad);

    // Chunky tactical boot
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.08, 0.2, 14), bootMat);
    bootShaft.position.set(0, -0.71, 0);
    bootShaft.castShadow = true;
    leg.add(bootShaft);

    const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), bootMat);
    bootToe.scale.set(0.98, 0.72, 1.45);
    bootToe.position.set(0, -0.81, -0.045);
    bootToe.castShadow = true;
    leg.add(bootToe);

    const bootSole = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.042, 14), soleMat);
    bootSole.scale.set(0.98, 1, 1.42);
    bootSole.position.set(0, -0.855, -0.04);
    leg.add(bootSole);

    return leg;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Team shoulder armband
  if (team !== 'none') {
    const bandMat = new THREE.MeshBasicMaterial({
      color: team === 'alpha' ? '#3da6ff' : '#ff5544'
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.014, 8, 14), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.22;
    leftArm.add(band);
  }

  let nameSprite: THREE.Sprite | undefined;
  if (name) {
    nameSprite = createNameplateSprite(name, team);
    root.add(nameSprite);
  }

  const rig: SoldierRig = {
    root,
    characterId: cfg.id,
    cosmeticsKey: serializeCosmeticsKey(cfg.id, cos, appearanceTier),
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    currentWeaponId: weaponId,
    animTime: Math.random() * 10,
    nameSprite
  };

  // Optional Blender GLB / Mixamo loader hook
  if (cfg.modelUrl) {
    gltfLoader.load(
      cfg.modelUrl,
      (gltf) => {
        const model = gltf.scene;
        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        torso.visible = false;
        leftLeg.visible = false;
        rightLeg.visible = false;
        root.add(model);
        if (gltf.animations.length > 0) {
          rig.mixer = new THREE.AnimationMixer(model);
          rig.mixer.clipAction(gltf.animations[0]).play();
        }
      },
      undefined,
      () => {
        // Keep procedural fallback seamlessly
      }
    );
  }

  return rig;
}

export function setRigWeapon(rig: SoldierRig, weaponId: WeaponId): void {
  if (rig.currentWeaponId === weaponId) return;
  rig.currentWeaponId = weaponId;
  while (rig.weaponMount.children.length > 0) {
    rig.weaponMount.remove(rig.weaponMount.children[0]);
  }
  rig.weaponMount.add(buildWeaponMesh(weaponId));
}

export function updateSoldierAnimation(
  rig: SoldierRig,
  dt: number,
  state: AnimationState,
  pitch: number,
  aiming: boolean
): void {
  if (rig.mixer) {
    rig.mixer.update(dt);
  }

  const lerp = Math.min(1, dt * 12);

  if (state === 'dead') {
    rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, -Math.PI / 2, lerp);
    rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, 0.25, lerp);
    return;
  }

  if (state === 'prone') {
    rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, -Math.PI * 0.42, lerp);
    rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, 0.34, lerp);
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0.75 + pitch * 0.3, lerp);
    return;
  }

  rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, 0, lerp);

  if (state === 'victory') {
    rig.animTime += dt * 3.0;
    rig.torso.position.y = THREE.MathUtils.lerp(
      rig.torso.position.y,
      0.88 + Math.abs(Math.sin(rig.animTime)) * 0.03,
      lerp
    );
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 2.45, lerp);
    rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.25, lerp);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 1.95, lerp);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.12, lerp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.12, lerp);
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, -0.1, lerp);
    return;
  }

  const isMoving = state === 'walk' || state === 'sprint';
  const freq = state === 'sprint' ? 11.5 : 7.5;
  const amp = state === 'sprint' ? 0.72 : state === 'walk' ? 0.45 : 0;

  if (isMoving) {
    rig.animTime += dt * freq;
  } else {
    rig.animTime += dt * 1.6;
  }

  const swing = isMoving ? Math.sin(rig.animTime) * amp : 0;

  // Legs
  if (state === 'jump') {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0.35, lerp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.35, lerp);
  } else {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, swing, lerp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -swing, lerp);
  }

  // Crouch posture + subtle idle breathing
  const idleBreath = !isMoving && state !== 'jump' ? Math.sin(rig.animTime * 1.4) * 0.014 : 0;
  const targetTorsoY =
    state === 'crouch'
      ? 0.62
      : 0.88 + (isMoving ? Math.abs(Math.sin(rig.animTime)) * 0.04 : idleBreath);
  rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, targetTorsoY, lerp);

  // Arms aiming weapon forward
  const aimAngleX = (aiming ? 1.48 : 1.25) + pitch * 0.65;
  rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, aimAngleX, lerp);
  rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, aimAngleX - 0.12, lerp);
  rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.28, lerp);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, pitch * 0.5, lerp);
}
