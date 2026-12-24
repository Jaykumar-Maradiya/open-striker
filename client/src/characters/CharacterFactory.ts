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
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.colors.skin, roughness: 0.75 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: glovesColor, roughness: 0.8 });
  const bootMat = new THREE.MeshStandardMaterial({ color: bootsColor, roughness: 0.85 });

  // Torso group (hips at y=0.88)
  const torso = new THREE.Group();
  torso.position.set(0, 0.88, 0);
  root.add(torso);

  const isHeavy = cfg.vestStyle === 'heavy_plate' || cfg.vestStyle === 'demo_rig';
  const chestW = isHeavy ? 0.52 : 0.46;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, 0.56, 0.26), uniformMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  // Vest geometry per style
  const vestW = isHeavy ? 0.55 : cfg.vestStyle === 'stealth_rig' ? 0.47 : 0.49;
  const vestD = isHeavy ? 0.35 : 0.31;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(vestW, 0.43, vestD), vestMat);
  vest.position.y = 0.3;
  vest.castShadow = true;
  torso.add(vest);

  if (cfg.vestStyle === 'heavy_plate' || cfg.vestStyle === 'demo_rig') {
    // Ballistic neck/blast collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.11, 10), vestMat);
    collar.position.set(0, 0.56, 0);
    torso.add(collar);
  }
  if (cfg.vestStyle === 'demo_rig') {
    // Hazard stripes on chest plate
    const hazard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.04), accentMat);
    hazard.position.set(0, 0.44, -0.18);
    torso.add(hazard);
  }
  if (cfg.vestStyle === 'exo_frame') {
    // Glowing chest reactor core + exo ribs
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10), glowMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.38, -0.17);
    torso.add(core);
  }
  if (cfg.vestStyle === 'medic_rig') {
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.03), accentMat);
    crossH.position.set(0, 0.4, -0.17);
    torso.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.03), accentMat);
    crossV.position.set(0, 0.4, -0.17);
    torso.add(crossV);
  }

  // Mag pouches on vest
  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.06), accentMat);
    pouch.position.set(i * 0.13, 0.2, -(vestD / 2 + 0.02));
    torso.add(pouch);
  }

  // Commander tactical cape
  if (cfg.helmetStyle === 'command') {
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.03), helmetMat);
    cape.position.set(0, 0.14, 0.2);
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
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.38, 12), packMat);
      drum.position.set(0, 0.3, 0.24);
      drum.castShadow = true;
      torso.add(drum);
    } else if (effectivePackStyle === 'exo_pack') {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), packMat);
      unit.position.set(0, 0.32, 0.23);
      torso.add(unit);
      const cellL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 8), glowMat);
      cellL.position.set(-0.11, 0.32, 0.32);
      torso.add(cellL);
      const cellR = cellL.clone();
      cellR.position.x = 0.11;
      torso.add(cellR);
    } else {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.18), packMat);
      pack.position.set(0, 0.3, 0.22);
      pack.castShadow = true;
      torso.add(pack);
      if (effectivePackStyle === 'medic') {
        const mc1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), accentMat);
        mc1.position.set(0, 0.34, 0.32);
        torso.add(mc1);
        const mc2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.03), accentMat);
        mc2.position.set(0, 0.34, 0.32);
        torso.add(mc2);
      }
      if (effectivePackStyle === 'radio' || appearanceTier >= 3) {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 6), accentMat);
        antenna.position.set(0.13, 0.65, 0.24);
        torso.add(antenna);
      }
    }
  }

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.25), skinMat);
  skull.position.y = 0.13;
  skull.castShadow = true;
  head.add(skull);

  // Face covering (character default or cosmetic)
  if (cfg.hasFaceCovering || faceItem) {
    const fMat = faceItem
      ? new THREE.MeshStandardMaterial({ color: faceItem.colorHex, roughness: 0.78 })
      : vestMat;
    const lowerMask = new THREE.Mesh(new THREE.BoxGeometry(0.252, 0.12, 0.262), fMat);
    lowerMask.position.set(0, 0.06, -0.005);
    head.add(lowerMask);
  }

  // Visor / tactical goggles
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.06), visorMat);
  goggles.position.set(0, 0.16, -0.12);
  head.add(goggles);

  // Headgear headset earcups if equipped
  if (headgearItem && headgearItem.id === 'hg_headset_pro') {
    const cupMat = new THREE.MeshStandardMaterial({ color: headgearItem.colorHex, roughness: 0.5 });
    const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), cupMat);
    earL.rotation.z = Math.PI / 2;
    earL.position.set(-0.14, 0.14, 0);
    head.add(earL);
    const earR = earL.clone();
    earR.position.x = 0.14;
    head.add(earR);
  }

  // Helmet styles
  const effectiveHelmetStyle =
    (helmetItem?.styleTag as CharacterConfig['helmetStyle'] | undefined) || cfg.helmetStyle;

  if (effectiveHelmetStyle === 'boonie') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 12), helmetMat);
    brim.position.y = 0.23;
    head.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 10), helmetMat);
    crown.position.y = 0.28;
    head.add(crown);
  } else if (effectiveHelmetStyle === 'beret' || effectiveHelmetStyle === 'command') {
    const beret = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.095, 0.28), helmetMat);
    beret.position.set(0.03, 0.26, 0);
    beret.rotation.z = -0.18;
    head.add(beret);
    if (effectiveHelmetStyle === 'command') {
      const star = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.02), accentMat);
      star.position.set(-0.04, 0.26, -0.145);
      head.add(star);
    }
  } else if (effectiveHelmetStyle === 'balaclava') {
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.27, 0.26), helmetMat);
    mask.position.y = 0.13;
    head.add(mask);
  } else if (effectiveHelmetStyle === 'ghillie') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.32), helmetMat);
    hood.position.set(0, 0.18, 0.02);
    head.add(hood);
    const foliage = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.34), accentMat);
    foliage.position.set(0, 0.32, 0.02);
    head.add(foliage);
  } else if (effectiveHelmetStyle === 'cyber') {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.27, 0.3), helmetMat);
    shell.position.y = 0.15;
    shell.castShadow = true;
    head.add(shell);
    const cyberVisor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.09, 0.06), visorMat);
    cyberVisor.position.set(0, 0.17, -0.14);
    head.add(cyberVisor);
  } else if (effectiveHelmetStyle === 'heavy') {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.23, 0.32), helmetMat);
    dome.position.y = 0.2;
    dome.castShadow = true;
    head.add(dome);
    const faceShield = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.15, 0.05), visorMat);
    faceShield.position.set(0, 0.12, -0.16);
    head.add(faceShield);
  } else {
    // Tactical / Medic Ops-Core helmet
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.29), helmetMat);
    dome.position.y = 0.23;
    dome.castShadow = true;
    head.add(dome);
    if (effectiveHelmetStyle === 'medic') {
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.02), accentMat);
      h1.position.set(0, 0.24, -0.155);
      head.add(h1);
      const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.02), accentMat);
      h2.position.set(0, 0.24, -0.155);
      head.add(h2);
    } else {
      const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.06), accentMat);
      nvgMount.position.set(0, 0.24, -0.15);
      head.add(nvgMount);
    }
  }

  // Arms + Gloves
  const leftArm = new THREE.Group();
  leftArm.position.set(-(chestW / 2 + 0.08), 0.5, 0);
  torso.add(leftArm);
  const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 0.15), uniformMat);
  lArmMesh.position.y = -0.16;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  const lGlove = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.14, 0.155), gloveMat);
  lGlove.position.y = -0.43;
  leftArm.add(lGlove);

  const rightArm = new THREE.Group();
  rightArm.position.set(chestW / 2 + 0.08, 0.5, 0);
  torso.add(rightArm);
  const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 0.15), uniformMat);
  rArmMesh.position.y = -0.16;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);
  const rGlove = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.14, 0.155), gloveMat);
  rGlove.position.y = -0.43;
  rightArm.add(rGlove);

  if (cfg.hasShoulderPad || shoulderItem || appearanceTier >= 4) {
    const padMat = shoulderItem
      ? new THREE.MeshStandardMaterial({ color: shoulderItem.colorHex, roughness: 0.45, metalness: 0.4 })
      : accentMat;
    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.17, 0.2), padMat);
    padL.position.y = -0.02;
    leftArm.add(padL);
    const padR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.17, 0.2), padMat);
    padR.position.y = -0.02;
    rightArm.add(padR);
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
    const patch = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.07), badgeMat);
    patch.position.set(-0.085, -0.14, 0);
    leftArm.add(patch);
  }

  // Weapon mount attached to right arm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.04, -0.34, -0.24);
  weaponMount.rotation.x = Math.PI / 2;
  weaponMount.add(buildWeaponMesh(weaponId));
  rightArm.add(weaponMount);

  // Legs + Boots
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.88, 0);
  root.add(leftLeg);
  const lLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.68, 0.19), uniformMat);
  lLegMesh.position.y = -0.34;
  lLegMesh.castShadow = true;
  leftLeg.add(lLegMesh);
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.24), bootMat);
  lBoot.position.set(0, -0.77, -0.02);
  leftLeg.add(lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.88, 0);
  root.add(rightLeg);
  const rLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.68, 0.19), uniformMat);
  rLegMesh.position.y = -0.34;
  rLegMesh.castShadow = true;
  rightLeg.add(rLegMesh);
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.24), bootMat);
  rBoot.position.set(0, -0.77, -0.02);
  rightLeg.add(rBoot);

  // Team shoulder armband
  if (team !== 'none') {
    const bandMat = new THREE.MeshBasicMaterial({
      color: team === 'alpha' ? '#3da6ff' : '#ff5544'
    });
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.17), bandMat);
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

  // Crouch posture
  const targetTorsoY =
    state === 'crouch' ? 0.62 : 0.88 + (isMoving ? Math.abs(Math.sin(rig.animTime)) * 0.04 : 0);
  rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, targetTorsoY, lerp);

  // Arms aiming weapon forward
  const aimAngleX = (aiming ? 1.48 : 1.25) + pitch * 0.65;
  rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, aimAngleX, lerp);
  rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, aimAngleX - 0.12, lerp);
  rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.28, lerp);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, pitch * 0.5, lerp);
}
