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
import { getCharacterTextureSet, getContactShadowTexture } from './CharacterPBR.js';

export interface SoldierRig {
  root: THREE.Group;
  characterId: string;
  cosmeticsKey: string;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
  weaponMount: THREE.Group;
  currentWeaponId: WeaponId;
  mixer?: THREE.AnimationMixer;
  gltfActions?: Partial<Record<AnimationState, THREE.AnimationAction>>;
  activeGltfState?: AnimationState;
  animTime: number;
  animBlend: {
    speed: number;
    sprint: number;
    crouch: number;
    jump: number;
    aim: number;
    landImpulse: number;
    wasAirborne: boolean;
    prevRootYaw: number;
    prevRootX: number;
    prevRootZ: number;
    turnBank: number;
    fwdDir: number;
    strafeDir: number;
  };
  contactShadow?: THREE.Mesh;
  nameSprite?: THREE.Sprite;
}

const gltfLoader = new GLTFLoader();

// Cached static materials & geometries shared across all soldiers/bots to eliminate spawn stutters
const SHARED_MATS = {
  hair: new THREE.MeshStandardMaterial({ color: '#272421', roughness: 0.78 }),
  eyeWhite: new THREE.MeshStandardMaterial({ color: '#f4f6f4', roughness: 0.25 }),
  iris: new THREE.MeshStandardMaterial({ color: '#4d331f', roughness: 0.2 }),
  pupil: new THREE.MeshBasicMaterial({ color: '#111214' }),
  catchlight: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  sole: new THREE.MeshStandardMaterial({ color: '#1b1e1c', roughness: 0.9 }),
  mouth: new THREE.MeshStandardMaterial({ color: '#9c5a49', roughness: 0.7 }),
  teamAlpha: new THREE.MeshBasicMaterial({ color: '#3da6ff' }),
  teamBravo: new THREE.MeshBasicMaterial({ color: '#ff5544' })
};

const SHARED_GEOS = {
  neck: new THREE.CylinderGeometry(0.056, 0.068, 0.11, 10),
  skull: new THREE.SphereGeometry(0.148, 16, 12),
  ear: new THREE.SphereGeometry(0.032, 8, 6),
  nose: new THREE.SphereGeometry(0.022, 8, 6),
  mouth: new THREE.BoxGeometry(0.044, 0.01, 0.012),
  eyeSclera: new THREE.SphereGeometry(0.026, 10, 8),
  iris: new THREE.SphereGeometry(0.017, 8, 6),
  pupil: new THREE.SphereGeometry(0.009, 6, 6),
  catchlight: new THREE.SphereGeometry(0.004, 5, 5),
  brow: new THREE.CapsuleGeometry(0.007, 0.036, 4, 5),
  hairCap: new THREE.SphereGeometry(0.153, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  bang: new THREE.ConeGeometry(0.032, 0.075, 6),
  scarf: new THREE.TorusGeometry(0.115, 0.042, 8, 14),
  goggleFrame: new THREE.CylinderGeometry(0.044, 0.046, 0.036, 12),
  goggleLens: new THREE.SphereGeometry(0.037, 10, 8),
  goggleBridge: new THREE.BoxGeometry(0.04, 0.018, 0.025),
  earCup: new THREE.CylinderGeometry(0.052, 0.056, 0.045, 10),
  shoulderJoint: new THREE.SphereGeometry(0.075, 10, 8),
  armShaft: new THREE.CapsuleGeometry(0.054, 0.14, 6, 10),
  forearmShaft: new THREE.CapsuleGeometry(0.048, 0.13, 6, 10),
  elbowJoint: new THREE.SphereGeometry(0.052, 8, 6),
  cuff: new THREE.TorusGeometry(0.054, 0.016, 6, 10),
  glove: new THREE.SphereGeometry(0.056, 10, 8),
  thigh: new THREE.CapsuleGeometry(0.074, 0.25, 6, 10),
  shin: new THREE.CapsuleGeometry(0.064, 0.22, 6, 10),
  kneePad: new THREE.SphereGeometry(0.056, 8, 6),
  bootShaft: new THREE.CylinderGeometry(0.074, 0.08, 0.2, 10),
  bootToe: new THREE.SphereGeometry(0.082, 10, 8),
  bootSole: new THREE.CylinderGeometry(0.088, 0.092, 0.042, 10),
  teamBand: new THREE.TorusGeometry(0.064, 0.014, 6, 12)
};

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

  const uniformPbr = getCharacterTextureSet('ripstop', uniformColor);
  const vestPbr = getCharacterTextureSet('cordura', vestColor);
  const helmetPbr = getCharacterTextureSet('composite', helmetColor);
  const glovePbr = getCharacterTextureSet('leather', glovesColor);
  const bootPbr = getCharacterTextureSet('leather', bootsColor);

  const uniformMat = new THREE.MeshStandardMaterial({
    map: uniformPbr.map,
    normalMap: uniformPbr.normalMap,
    roughnessMap: uniformPbr.roughnessMap,
    aoMap: uniformPbr.aoMap,
    aoMapIntensity: 0.65,
    roughness: 0.84,
    metalness: 0.04
  });
  const vestMat = new THREE.MeshStandardMaterial({
    map: vestPbr.map,
    normalMap: vestPbr.normalMap,
    roughnessMap: vestPbr.roughnessMap,
    aoMap: vestPbr.aoMap,
    aoMapIntensity: 0.72,
    metalnessMap: vestPbr.metalnessMap,
    roughness: 0.72,
    metalness: cfg.vestStyle === 'exo_frame' || cfg.vestStyle === 'heavy_plate' ? 0.42 : 0.14
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    map: helmetPbr.map,
    normalMap: helmetPbr.normalMap,
    roughnessMap: helmetPbr.roughnessMap,
    aoMap: helmetPbr.aoMap,
    aoMapIntensity: 0.6,
    metalnessMap: helmetPbr.metalnessMap,
    roughness: 0.58,
    metalness: cfg.helmetStyle === 'cyber' ? 0.6 : 0.22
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
  const gloveMat = new THREE.MeshStandardMaterial({
    map: glovePbr.map,
    normalMap: glovePbr.normalMap,
    roughnessMap: glovePbr.roughnessMap,
    aoMap: glovePbr.aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.74,
    metalness: 0.06
  });
  const bootMat = new THREE.MeshStandardMaterial({
    map: bootPbr.map,
    normalMap: bootPbr.normalMap,
    roughnessMap: bootPbr.roughnessMap,
    aoMap: bootPbr.aoMap,
    aoMapIntensity: 0.65,
    roughness: 0.76,
    metalness: 0.08
  });
  const hairMat = SHARED_MATS.hair;
  const eyeWhiteMat = SHARED_MATS.eyeWhite;
  const irisMat = SHARED_MATS.iris;
  const pupilMat = SHARED_MATS.pupil;
  const catchlightMat = SHARED_MATS.catchlight;
  const soleMat = SHARED_MATS.sole;
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: visorColor,
    emissive: cfg.helmetStyle === 'cyber' ? visorColor : '#2a6f7a',
    emissiveIntensity: cfg.helmetStyle === 'cyber' ? 0.95 : 0.28,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    ior: 1.5,
    envMapIntensity: 1.65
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
  const scarf = new THREE.Mesh(SHARED_GEOS.scarf, accentMat);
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

  const neck = new THREE.Mesh(SHARED_GEOS.neck, skinMat);
  neck.position.set(0, 0.03, 0);
  head.add(neck);

  const skull = new THREE.Mesh(SHARED_GEOS.skull, skinMat);
  skull.scale.set(0.95, 1.06, 1.0);
  skull.position.set(0, 0.17, 0);
  skull.castShadow = true;
  head.add(skull);

  // Ears
  const earL = new THREE.Mesh(SHARED_GEOS.ear, skinMat);
  earL.scale.set(0.55, 1.15, 0.8);
  earL.position.set(-0.142, 0.16, 0.01);
  head.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.142;
  head.add(earR);

  // Sculpted nose & subtle mouth
  const nose = new THREE.Mesh(SHARED_GEOS.nose, skinMat);
  nose.scale.set(0.9, 1.1, 1.15);
  nose.position.set(0, 0.155, -0.146);
  head.add(nose);

  const mouth = new THREE.Mesh(SHARED_GEOS.mouth, SHARED_MATS.mouth);
  mouth.position.set(0, 0.105, -0.136);
  head.add(mouth);

  // Expressive eyes (sclera + iris + pupil + catchlight) & eyebrows
  for (const side of [-1, 1]) {
    const ex = side * 0.052;
    const eyeSclera = new THREE.Mesh(SHARED_GEOS.eyeSclera, eyeWhiteMat);
    eyeSclera.scale.set(1.05, 1.0, 0.55);
    eyeSclera.position.set(ex, 0.185, -0.132);
    head.add(eyeSclera);

    const iris = new THREE.Mesh(SHARED_GEOS.iris, irisMat);
    iris.scale.set(1, 1, 0.5);
    iris.position.set(ex, 0.185, -0.14);
    head.add(iris);

    const pupil = new THREE.Mesh(SHARED_GEOS.pupil, pupilMat);
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(ex, 0.185, -0.145);
    head.add(pupil);

    const catchlight = new THREE.Mesh(SHARED_GEOS.catchlight, catchlightMat);
    catchlight.position.set(ex + 0.006, 0.192, -0.148);
    head.add(catchlight);

    const brow = new THREE.Mesh(SHARED_GEOS.brow, hairMat);
    brow.rotation.z = Math.PI / 2 + side * 0.1;
    brow.position.set(ex, 0.222, -0.136);
    head.add(brow);
  }

  // Sculpted hair cap + front bangs
  const hairCap = new THREE.Mesh(SHARED_GEOS.hairCap, hairMat);
  hairCap.position.set(0, 0.185, 0.012);
  hairCap.rotation.x = 0.25;
  head.add(hairCap);
  for (let b = -1; b <= 1; b++) {
    const bang = new THREE.Mesh(SHARED_GEOS.bang, hairMat);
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
      const frame = new THREE.Mesh(SHARED_GEOS.goggleFrame, gloveMat);
      frame.rotation.x = Math.PI / 2;
      frame.position.set(side * 0.052, goggleY, goggleZ);
      head.add(frame);

      const lens = new THREE.Mesh(SHARED_GEOS.goggleLens, lensMat);
      lens.scale.set(1, 1, 0.45);
      lens.position.set(side * 0.052, goggleY, goggleZ - 0.012);
      head.add(lens);
    }
    const bridge = new THREE.Mesh(SHARED_GEOS.goggleBridge, gloveMat);
    bridge.position.set(0, goggleY, goggleZ);
    head.add(bridge);
  }

  // Rounded headset / comms earmuffs
  const earCupMat = headgearItem
    ? new THREE.MeshStandardMaterial({ color: headgearItem.colorHex, roughness: 0.45, metalness: 0.3 })
    : gloveMat;
  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(SHARED_GEOS.earCup, earCupMat);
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

  // Sculpted Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Cuff -> Glove)
  const buildArm = (side: -1 | 1): { arm: THREE.Group; elbow: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * (chestW / 2 + 0.075), 0.49, 0);
    torso.add(arm);

    const shoulderJoint = new THREE.Mesh(SHARED_GEOS.shoulderJoint, uniformMat);
    shoulderJoint.castShadow = true;
    arm.add(shoulderJoint);

    const upperArm = new THREE.Mesh(SHARED_GEOS.armShaft, uniformMat);
    upperArm.position.y = -0.11;
    upperArm.castShadow = true;
    arm.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.22, 0);
    arm.add(elbow);

    const elbowJoint = new THREE.Mesh(SHARED_GEOS.elbowJoint, uniformMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(SHARED_GEOS.forearmShaft, uniformMat);
    forearm.position.y = -0.09;
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(SHARED_GEOS.cuff, accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.15;
    elbow.add(cuff);

    const glove = new THREE.Mesh(SHARED_GEOS.glove, gloveMat);
    glove.scale.set(0.95, 1.25, 1.05);
    glove.position.y = -0.21;
    elbow.add(glove);

    // Sculpted thumb + finger mitt for realistic weapon grip
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.032, 4, 6), gloveMat);
    thumb.position.set(-side * 0.038, -0.21, -0.024);
    thumb.rotation.z = side * 0.55;
    elbow.add(thumb);

    return { arm, elbow };
  };

  const { arm: leftArm, elbow: leftElbow } = buildArm(-1);
  const { arm: rightArm, elbow: rightElbow } = buildArm(1);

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

  // Weapon mount attached to right forearm/hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.04, -0.16, -0.22);
  weaponMount.rotation.x = Math.PI / 2;
  weaponMount.add(buildWeaponMesh(weaponId));
  rightElbow.add(weaponMount);

  // Sculpted Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Ankle -> Boot)
  const buildLeg = (side: -1 | 1): { leg: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.88, 0);
    root.add(leg);

    const thigh = new THREE.Mesh(SHARED_GEOS.thigh, uniformMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    leg.add(knee);

    // Sculpted knee pad
    const kneePad = new THREE.Mesh(SHARED_GEOS.kneePad, accentMat);
    kneePad.scale.set(1.05, 1.15, 0.6);
    kneePad.position.set(0, 0, -0.055);
    knee.add(kneePad);

    const shin = new THREE.Mesh(SHARED_GEOS.shin, uniformMat);
    shin.position.y = -0.14;
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.32, 0);
    knee.add(ankle);

    // Chunky tactical boot
    const bootShaft = new THREE.Mesh(SHARED_GEOS.bootShaft, bootMat);
    bootShaft.position.set(0, -0.01, 0);
    bootShaft.castShadow = true;
    ankle.add(bootShaft);

    const bootToe = new THREE.Mesh(SHARED_GEOS.bootToe, bootMat);
    bootToe.scale.set(0.98, 0.72, 1.45);
    bootToe.position.set(0, -0.1, -0.045);
    bootToe.castShadow = true;
    ankle.add(bootToe);

    const bootSole = new THREE.Mesh(SHARED_GEOS.bootSole, soleMat);
    bootSole.scale.set(0.98, 1, 1.42);
    bootSole.position.set(0, -0.145, -0.04);
    ankle.add(bootSole);

    return { leg, knee, ankle };
  };

  const { leg: leftLeg, knee: leftKnee, ankle: leftAnkle } = buildLeg(-1);
  const { leg: rightLeg, knee: rightKnee, ankle: rightAnkle } = buildLeg(1);

  // Tactical thigh holster + leg strap on right thigh
  const holsterStrap = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.012, 6, 14), gloveMat);
  holsterStrap.rotation.x = Math.PI / 2;
  holsterStrap.position.y = -0.2;
  rightLeg.add(holsterStrap);
  const holsterBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.13, 0.085), gloveMat);
  holsterBody.position.set(0.075, -0.2, -0.01);
  rightLeg.add(holsterBody);

  // Soft ground contact shadow under character
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.016;
  root.add(contactShadow);

  // Team shoulder armband
  if (team !== 'none') {
    const band = new THREE.Mesh(
      SHARED_GEOS.teamBand,
      team === 'alpha' ? SHARED_MATS.teamAlpha : SHARED_MATS.teamBravo
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.22;
    leftArm.add(band);
  }

  let nameSprite: THREE.Sprite | undefined;
  if (name) {
    nameSprite = createNameplateSprite(name, team);
    root.add(nameSprite);
  }

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== contactShadow) {
      obj.receiveShadow = true;
    }
  });

  const rig: SoldierRig = {
    root,
    characterId: cfg.id,
    cosmeticsKey: serializeCosmeticsKey(cfg.id, cos, appearanceTier),
    torso,
    head,
    leftArm,
    rightArm,
    leftElbow,
    rightElbow,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    leftAnkle,
    rightAnkle,
    weaponMount,
    currentWeaponId: weaponId,
    animTime: Math.random() * 10,
    animBlend: {
      speed: 0,
      sprint: 0,
      crouch: 0,
      jump: 0,
      aim: 0,
      landImpulse: 0,
      wasAirborne: false,
      prevRootYaw: 0,
      prevRootX: 0,
      prevRootZ: 0,
      turnBank: 0,
      fwdDir: 1,
      strafeDir: 0
    },
    contactShadow,
    nameSprite
  };

  // Optional Blender GLB / Mixamo loader hook with state-based clip cross-fading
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
          const mixer = new THREE.AnimationMixer(model);
          rig.mixer = mixer;
          const actions: Partial<Record<AnimationState, THREE.AnimationAction>> = {};
          const findClip = (names: string[]) =>
            gltf.animations.find((clip) => names.some((n) => clip.name.toLowerCase().includes(n)));

          const mapping: Array<[AnimationState, string[]]> = [
            ['idle', ['idle', 'stand']],
            ['walk', ['walk']],
            ['sprint', ['sprint', 'run']],
            ['crouch', ['crouch']],
            ['prone', ['prone', 'crawl']],
            ['jump', ['jump']],
            ['dead', ['death', 'dead', 'die']],
            ['victory', ['victory', 'win', 'cheer']]
          ];
          for (const [st, keys] of mapping) {
            const clip = findClip(keys);
            if (clip) actions[st] = mixer.clipAction(clip);
          }
          const fallbackAction = actions.idle ?? mixer.clipAction(gltf.animations[0]);
          fallbackAction.play();
          rig.gltfActions = actions;
          rig.activeGltfState = 'idle';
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
    if (rig.gltfActions && rig.activeGltfState !== state) {
      const nextAction = rig.gltfActions[state] ?? rig.gltfActions.idle;
      const prevAction = rig.activeGltfState ? rig.gltfActions[rig.activeGltfState] : undefined;
      if (nextAction && nextAction !== prevAction) {
        nextAction.reset().fadeIn(0.18).play();
        prevAction?.fadeOut(0.18);
      }
      rig.activeGltfState = state;
    }
    rig.mixer.update(dt);
  }

  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const smooth = (rate: number) => 1 - Math.exp(-rate * safeDt);
  const blend = rig.animBlend;

  if (state === 'dead') {
    const k = smooth(10);
    rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, 0, k);
    rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, 0.16, k);
    rig.torso.position.z = THREE.MathUtils.lerp(rig.torso.position.z, 0, k);
    rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, -Math.PI * 0.47, k);
    rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, 0.12, k);
    rig.torso.rotation.z = THREE.MathUtils.lerp(rig.torso.rotation.z, 0.18, k);

    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, -0.22, k);
    rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, 0.28, k);
    rig.head.rotation.z = THREE.MathUtils.lerp(rig.head.rotation.z, 0.15, k);

    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.35, k);
    rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.55, k);
    rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, 0.45, k);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.25, k);
    rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.42, k);
    rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, 0.38, k);

    rig.leftLeg.position.y = THREE.MathUtils.lerp(rig.leftLeg.position.y, 0.15, k);
    rig.rightLeg.position.y = THREE.MathUtils.lerp(rig.rightLeg.position.y, 0.15, k);
    rig.leftLeg.position.z = THREE.MathUtils.lerp(rig.leftLeg.position.z, 0.04, k);
    rig.rightLeg.position.z = THREE.MathUtils.lerp(rig.rightLeg.position.z, 0.04, k);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, Math.PI * 0.46, k);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, Math.PI * 0.48, k);
    rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.18, k);
    rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.14, k);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, -0.35, k);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, -0.18, k);
    rig.leftAnkle.rotation.x = THREE.MathUtils.lerp(rig.leftAnkle.rotation.x, -0.35, k);
    rig.rightAnkle.rotation.x = THREE.MathUtils.lerp(rig.rightAnkle.rotation.x, -0.42, k);
    rig.leftAnkle.rotation.z = THREE.MathUtils.lerp(rig.leftAnkle.rotation.z, 0, k);
    rig.rightAnkle.rotation.z = THREE.MathUtils.lerp(rig.rightAnkle.rotation.z, 0, k);
    return;
  }

  if (state === 'prone') {
    const k = smooth(11);
    const dx = rig.root.position.x - blend.prevRootX;
    const dz = rig.root.position.z - blend.prevRootZ;
    blend.prevRootX = rig.root.position.x;
    blend.prevRootZ = rig.root.position.z;
    const crawlSpeed = Math.hypot(dx, dz) / safeDt;
    const crawlFactor = THREE.MathUtils.clamp(crawlSpeed / 2.2, 0, 1);
    if (crawlFactor > 0.05) {
      rig.animTime += safeDt * (4.5 * crawlFactor);
    }
    const crawlWave = Math.sin(rig.animTime) * 0.18 * crawlFactor;

    rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, 0, k);
    rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, 0.17, k);
    rig.torso.position.z = THREE.MathUtils.lerp(rig.torso.position.z, 0.06, k);
    rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, -Math.PI * 0.44, k);
    rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, crawlWave * 0.35, k);
    rig.torso.rotation.z = THREE.MathUtils.lerp(rig.torso.rotation.z, crawlWave * 0.2, k);

    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, Math.PI * 0.36 + pitch * 0.35, k);
    rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, -crawlWave * 0.25, k);
    rig.head.rotation.z = THREE.MathUtils.lerp(rig.head.rotation.z, 0, k);

    // Elbows planted forward supporting weapon / crawling
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.58 + pitch * 0.25 + crawlWave, k);
    rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.22, k);
    rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, 1.05, k);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.62 + pitch * 0.25 - crawlWave, k);
    rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.14, k);
    rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, 1.0, k);

    // Legs extended behind with natural hip splay, slight knee bend, and pointed boots
    rig.leftLeg.position.y = THREE.MathUtils.lerp(rig.leftLeg.position.y, 0.16, k);
    rig.rightLeg.position.y = THREE.MathUtils.lerp(rig.rightLeg.position.y, 0.16, k);
    rig.leftLeg.position.z = THREE.MathUtils.lerp(rig.leftLeg.position.z, 0.08, k);
    rig.rightLeg.position.z = THREE.MathUtils.lerp(rig.rightLeg.position.z, 0.08, k);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, Math.PI * 0.47 - crawlWave * 0.35, k);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, Math.PI * 0.47 + crawlWave * 0.35, k);
    rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.09, k);
    rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.09, k);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, -0.16 - Math.max(0, crawlWave) * 0.6, k);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, -0.22 - Math.max(0, -crawlWave) * 0.6, k);
    rig.leftAnkle.rotation.x = THREE.MathUtils.lerp(rig.leftAnkle.rotation.x, -0.45, k);
    rig.rightAnkle.rotation.x = THREE.MathUtils.lerp(rig.rightAnkle.rotation.x, -0.45, k);
    rig.leftAnkle.rotation.z = THREE.MathUtils.lerp(rig.leftAnkle.rotation.z, 0, k);
    rig.rightAnkle.rotation.z = THREE.MathUtils.lerp(rig.rightAnkle.rotation.z, 0, k);
    return;
  }

  rig.root.rotation.x = THREE.MathUtils.lerp(rig.root.rotation.x, 0, smooth(12));
  rig.torso.position.z = THREE.MathUtils.lerp(rig.torso.position.z, 0, smooth(12));
  rig.leftLeg.position.z = THREE.MathUtils.lerp(rig.leftLeg.position.z, 0, smooth(12));
  rig.rightLeg.position.z = THREE.MathUtils.lerp(rig.rightLeg.position.z, 0, smooth(12));

  if (state === 'victory') {
    const k = smooth(10);
    rig.animTime += safeDt * 3.0;
    rig.torso.position.y = THREE.MathUtils.lerp(
      rig.torso.position.y,
      0.88 + Math.abs(Math.sin(rig.animTime)) * 0.03,
      k
    );
    rig.torso.rotation.set(0, 0, 0);
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 2.45, k);
    rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.25, k);
    rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, 0.35, k);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 1.95, k);
    rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, 0.35, k);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.12, k);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.12, k);
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, -0.08, k);
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, -0.08, k);
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, -0.1, k);
    return;
  }

  // Smooth state factor blending (eliminates instant snapping between Idle -> Walk -> Sprint -> Jump -> Land)
  const targetSpeed = state === 'sprint' ? 1.0 : state === 'walk' ? 0.58 : 0.0;
  const targetSprint = state === 'sprint' ? 1.0 : 0.0;
  const targetCrouch = state === 'crouch' ? 1.0 : 0.0;
  const targetJump = state === 'jump' ? 1.0 : 0.0;
  const targetAim = aiming ? 1.0 : 0.0;

  if (state === 'jump') {
    blend.wasAirborne = true;
  } else if (blend.wasAirborne) {
    blend.wasAirborne = false;
    blend.landImpulse = 1.0;
  }
  blend.landImpulse = THREE.MathUtils.lerp(blend.landImpulse, 0, smooth(9));

  blend.speed = THREE.MathUtils.lerp(blend.speed, targetSpeed, smooth(9));
  blend.sprint = THREE.MathUtils.lerp(blend.sprint, targetSprint, smooth(7.5));
  blend.crouch = THREE.MathUtils.lerp(blend.crouch, targetCrouch, smooth(10));
  blend.jump = THREE.MathUtils.lerp(blend.jump, targetJump, smooth(12));
  blend.aim = THREE.MathUtils.lerp(blend.aim, targetAim, smooth(14));

  // Subtle banking lean when turning while running
  let yawDelta = rig.root.rotation.y - blend.prevRootYaw;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  blend.prevRootYaw = rig.root.rotation.y;
  const targetTurnBank = THREE.MathUtils.clamp(yawDelta / safeDt, -6, 6) * 0.022 * blend.speed;
  blend.turnBank = THREE.MathUtils.lerp(blend.turnBank, targetTurnBank, smooth(8));

  // World-speed & directional velocity dot-product synchronization (forward/backward/strafe-left/strafe-right)
  const dx = rig.root.position.x - blend.prevRootX;
  const dz = rig.root.position.z - blend.prevRootZ;
  blend.prevRootX = rig.root.position.x;
  blend.prevRootZ = rig.root.position.z;
  const horizDist = Math.hypot(dx, dz);
  const worldHorizSpeed = horizDist / safeDt;
  const isStationaryPreview = worldHorizSpeed < 0.05;

  if (horizDist > 0.001) {
    const fwdX = -Math.sin(rig.root.rotation.y);
    const fwdZ = -Math.cos(rig.root.rotation.y);
    const rightX = Math.cos(rig.root.rotation.y);
    const rightZ = -Math.sin(rig.root.rotation.y);
    const fwdDot = (dx * fwdX + dz * fwdZ) / horizDist;
    const rightDot = (dx * rightX + dz * rightZ) / horizDist;
    const kDir = smooth(12);
    blend.fwdDir = THREE.MathUtils.lerp(blend.fwdDir, fwdDot, kDir);
    blend.strafeDir = THREE.MathUtils.lerp(blend.strafeDir, rightDot, kDir);
  } else {
    const kReset = smooth(8);
    blend.fwdDir = THREE.MathUtils.lerp(blend.fwdDir, 1, kReset);
    blend.strafeDir = THREE.MathUtils.lerp(blend.strafeDir, 0, kReset);
  }

  const dirSign = blend.fwdDir < -0.25 ? -1 : 1;
  const absStrafe = Math.abs(blend.strafeDir);
  const sagittalScale = THREE.MathUtils.clamp(Math.abs(blend.fwdDir) + 0.25 * (1 - absStrafe), 0.22, 1.0);

  // Advance gait phase smoothly proportional to blended movement speed & direction
  const baseRate = THREE.MathUtils.lerp(1.6, THREE.MathUtils.lerp(7.6, 11.4, blend.sprint), blend.speed);
  const speedSyncedRate = isStationaryPreview
    ? baseRate
    : THREE.MathUtils.clamp(worldHorizSpeed * 1.45, 5.2, 13.5);
  const cycleRate = THREE.MathUtils.lerp(baseRate, speedSyncedRate, blend.speed) * dirSign;
  rig.animTime += safeDt * cycleRate;

  const phaseL = rig.animTime;
  const phaseR = rig.animTime + Math.PI;
  const strideAmp =
    THREE.MathUtils.lerp(0.0, THREE.MathUtils.lerp(0.48, 0.84, blend.sprint), blend.speed) * sagittalScale;

  // Helper to compute realistic human leg kinematics (hip, knee bend, ankle push-off/heel-strike)
  const computeLegPose = (ph: number) => {
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    // Asymmetric stride: slightly stronger forward knee drive than back extension
    const hipX = (s >= 0 ? s * 1.08 : s * 0.86) * strideAmp;
    // Knee bends backward (negative X) mainly during swing-forward & push-off recovery
    const swingLift = Math.max(0, c);
    const stanceFlex = Math.max(0, -s) * 0.32;
    const kneeBend =
      -(0.08 * blend.speed + (swingLift * (0.68 + 0.52 * blend.sprint) + stanceFlex) * blend.speed);
    // Ankle dorsiflexion on heel strike, plantarflexion on toe-off
    const ankleX = (-c * 0.24 + s * 0.14) * blend.speed * sagittalScale;
    return { hipX, kneeBend, ankleX };
  };

  const legL = computeLegPose(phaseL);
  const legR = computeLegPose(phaseR);

  // Lateral strafe leg abduction/adduction & ankle counter-roll
  const strafeSwingL = Math.sin(phaseL) * 0.42 * blend.speed * blend.strafeDir;
  const strafeSwingR = Math.sin(phaseR) * 0.42 * blend.speed * blend.strafeDir;
  const strafeStanceOut = 0.06 * absStrafe * blend.speed;

  // Blend in jump & crouch leg postures
  const jumpHipL = 0.48;
  const jumpHipR = -0.26;
  const jumpKneeL = -0.78;
  const jumpKneeR = -0.35;
  const crouchHip = 0.55 * blend.crouch;
  const crouchKnee = -0.95 * blend.crouch;
  const landKnee = -0.36 * blend.landImpulse;

  const kPose = smooth(18);
  rig.leftLeg.rotation.x = THREE.MathUtils.lerp(
    rig.leftLeg.rotation.x,
    THREE.MathUtils.lerp(legL.hipX + crouchHip, jumpHipL, blend.jump),
    kPose
  );
  rig.rightLeg.rotation.x = THREE.MathUtils.lerp(
    rig.rightLeg.rotation.x,
    THREE.MathUtils.lerp(legR.hipX + crouchHip, jumpHipR, blend.jump),
    kPose
  );
  rig.leftLeg.rotation.z = THREE.MathUtils.lerp(
    rig.leftLeg.rotation.z,
    THREE.MathUtils.lerp(strafeSwingL - strafeStanceOut, -0.05, blend.jump),
    kPose
  );
  rig.rightLeg.rotation.z = THREE.MathUtils.lerp(
    rig.rightLeg.rotation.z,
    THREE.MathUtils.lerp(strafeSwingR + strafeStanceOut, 0.05, blend.jump),
    kPose
  );
  rig.leftKnee.rotation.x = THREE.MathUtils.lerp(
    rig.leftKnee.rotation.x,
    THREE.MathUtils.lerp(legL.kneeBend + crouchKnee + landKnee, jumpKneeL, blend.jump),
    kPose
  );
  rig.rightKnee.rotation.x = THREE.MathUtils.lerp(
    rig.rightKnee.rotation.x,
    THREE.MathUtils.lerp(legR.kneeBend + crouchKnee + landKnee, jumpKneeR, blend.jump),
    kPose
  );
  rig.leftAnkle.rotation.x = THREE.MathUtils.lerp(
    rig.leftAnkle.rotation.x,
    THREE.MathUtils.lerp(legL.ankleX + 0.35 * blend.crouch, -0.25, blend.jump),
    kPose
  );
  rig.rightAnkle.rotation.x = THREE.MathUtils.lerp(
    rig.rightAnkle.rotation.x,
    THREE.MathUtils.lerp(legR.ankleX + 0.35 * blend.crouch, -0.15, blend.jump),
    kPose
  );
  rig.leftAnkle.rotation.z = THREE.MathUtils.lerp(
    rig.leftAnkle.rotation.z,
    THREE.MathUtils.lerp(-strafeSwingL * 0.35, 0, blend.jump),
    kPose
  );
  rig.rightAnkle.rotation.z = THREE.MathUtils.lerp(
    rig.rightAnkle.rotation.z,
    THREE.MathUtils.lerp(-strafeSwingR * 0.35, 0, blend.jump),
    kPose
  );

  // Double-frequency vertical body bounce + hip drop + landing compression
  const idleBreath = Math.sin(rig.animTime * 1.1) * 0.01 * (1 - blend.speed);
  const runBounce = (-Math.cos(rig.animTime * 2) * 0.036 + 0.015) * blend.speed * (0.65 + 0.45 * blend.sprint);
  const hipBaseY = 0.88 - 0.25 * blend.crouch - 0.07 * blend.landImpulse + 0.04 * blend.jump;
  const targetTorsoY = hipBaseY + runBounce + idleBreath;
  rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, targetTorsoY, kPose);

  // Keep leg hip anchors synced with crouch/landing height so feet stay grounded
  const targetLegY = 0.88 - 0.25 * blend.crouch - 0.07 * blend.landImpulse + runBounce * 0.55;
  rig.leftLeg.position.y = THREE.MathUtils.lerp(rig.leftLeg.position.y, targetLegY, kPose);
  rig.rightLeg.position.y = THREE.MathUtils.lerp(rig.rightLeg.position.y, targetLegY, kPose);

  // Update contact shadow scale & opacity with jump height
  if (rig.contactShadow) {
    const airScale = 1 - blend.jump * 0.28;
    rig.contactShadow.scale.setScalar(airScale);
    (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - blend.jump * 0.55);
  }

  // Natural forward lean (reduced when backpedaling), subtle counter-rotation (spine twist), and strafe/turn bank
  const baseForwardLean = -(0.04 * blend.speed + 0.14 * blend.sprint + 0.16 * blend.crouch);
  const forwardLean = THREE.MathUtils.lerp(
    0.04 * blend.speed,
    baseForwardLean,
    THREE.MathUtils.clamp((blend.fwdDir + 1) * 0.5, 0, 1)
  );
  const spineTwist = Math.sin(rig.animTime) * 0.09 * blend.speed * (1 - 0.55 * blend.aim) * sagittalScale;
  const weightSway =
    Math.cos(rig.animTime) * 0.032 * blend.speed - blend.strafeDir * 0.075 * blend.speed + blend.turnBank;
  rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, forwardLean, kPose);
  rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, spineTwist, kPose);
  rig.torso.rotation.z = THREE.MathUtils.lerp(rig.torso.rotation.z, weightSway, kPose);

  // Head counter-stabilizes against torso lean and twist to keep gaze steady
  rig.head.rotation.x = THREE.MathUtils.lerp(
    rig.head.rotation.x,
    pitch * 0.5 - forwardLean * 0.65,
    kPose
  );
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, -spineTwist * 0.75, kPose);
  rig.head.rotation.z = THREE.MathUtils.lerp(rig.head.rotation.z, -weightSway * 0.5, kPose);

  // Arms: blend between natural opposite-leg running swing (when sprinting un-aimed) and tactical weapon ready/ADS
  const readyShoulderR = (aiming ? 1.05 : 0.72) + pitch * 0.55;
  const readyElbowR = aiming ? 0.52 : 0.58;
  const readyShoulderL = (aiming ? 0.98 : 0.66) + pitch * 0.55;
  const readyElbowL = 0.62;

  const swingWeight = blend.sprint * (1 - blend.aim);
  const sprintSwingL = Math.sin(phaseR) * 0.72 * blend.speed;
  const sprintSwingR = Math.sin(phaseL) * 0.55 * blend.speed;
  const strideMicroBob = Math.sin(phaseR) * 0.06 * blend.speed;

  const targetArmRX = THREE.MathUtils.lerp(readyShoulderR + strideMicroBob, sprintSwingR + 0.25, swingWeight);
  const targetElbowRX = THREE.MathUtils.lerp(readyElbowR, 0.95 + Math.max(0, Math.sin(phaseL)) * 0.25, swingWeight);
  const targetArmLX = THREE.MathUtils.lerp(readyShoulderL - strideMicroBob, sprintSwingL + 0.15, swingWeight);
  const targetElbowLX = THREE.MathUtils.lerp(readyElbowL, 1.05 + Math.max(0, Math.sin(phaseR)) * 0.3, swingWeight);

  rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, targetArmRX, kPose);
  rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, targetElbowRX, kPose);
  rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, targetArmLX, kPose);
  rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, targetElbowLX, kPose);
  rig.leftArm.rotation.z = THREE.MathUtils.lerp(
    rig.leftArm.rotation.z,
    THREE.MathUtils.lerp(-0.26, -0.08, swingWeight),
    kPose
  );
  rig.rightArm.rotation.z = THREE.MathUtils.lerp(
    rig.rightArm.rotation.z,
    THREE.MathUtils.lerp(0.04, 0.08, swingWeight),
    kPose
  );
}
