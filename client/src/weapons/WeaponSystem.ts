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

export function buildWeaponMesh(
  weaponId: WeaponId,
  upgradeState?: WeaponUpgradeState
): THREE.Group {
  const cfg = WEAPONS[weaponId];
  const skin = upgradeState?.equippedSkinId ? SKIN_MAP[upgradeState.equippedSkinId] : null;
  const primaryColor = skin && skin.id !== 'default' ? skin.primaryColor : cfg.color;
  const accentColor = skin && skin.id !== 'default' ? skin.accentColor : cfg.accentColor;

  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.42,
    metalness: 0.68
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.5,
    metalness: 0.4
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#181a1c',
    roughness: 0.35,
    metalness: 0.82
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.5
  });

  if (weaponId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.24), bodyMat);
    slide.position.set(0, 0.04, -0.05);
    group.add(slide);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.065), accentMat);
    grip.position.set(0, -0.04, 0.03);
    grip.rotation.x = 0.22;
    group.add(grip);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, -0.18);
    group.add(barrel);
  } else if (weaponId === 'revolver') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.06, 0.18), bodyMat);
    frame.position.set(0, 0.035, -0.04);
    group.add(frame);

    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 10), darkMetal);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.04, -0.06);
    group.add(cylinder);

    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.038, 0.22), bodyMat);
    barrel.position.set(0, 0.048, -0.2);
    group.add(barrel);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.06), accentMat);
    grip.position.set(0, -0.045, 0.05);
    grip.rotation.x = 0.34;
    group.add(grip);
  } else if (weaponId === 'smg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.36), bodyMat);
    receiver.position.set(0, 0.02, -0.08);
    group.add(receiver);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.32);
    group.add(barrel);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.05), darkMetal);
    mag.position.set(0, -0.09, -0.12);
    mag.rotation.x = 0.12;
    group.add(mag);

    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.09), accentMat);
    optic.position.set(0, 0.085, -0.06);
    group.add(optic);
  } else if (weaponId === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.34), bodyMat);
    receiver.position.set(0, 0.02, -0.04);
    group.add(receiver);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.26), accentMat);
    stock.position.set(0, -0.01, 0.22);
    group.add(stock);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.45);
    group.add(barrel);

    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.055, 0.22), accentMat);
    pump.position.set(0, -0.005, -0.38);
    group.add(pump);
  } else if (weaponId === 'sniper_rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.48), bodyMat);
    receiver.position.set(0, 0.02, -0.06);
    group.add(receiver);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.095, 0.3), accentMat);
    stock.position.set(0, 0, 0.28);
    group.add(stock);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.72, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, -0.62);
    group.add(barrel);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 10), darkMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.1, -0.1);
    group.add(scopeTube);

    const scopeLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.025, 0.08, 10),
      accentMat
    );
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.1, -0.28);
    group.add(scopeLens);
  } else if (weaponId === 'lmg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.48), bodyMat);
    receiver.position.set(0, 0.025, -0.08);
    group.add(receiver);

    const boxMag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.14), accentMat);
    boxMag.position.set(0, -0.09, -0.12);
    group.add(boxMag);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.46, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, -0.54);
    group.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.11, 0.26), darkMetal);
    stock.position.set(0, 0.01, 0.28);
    group.add(stock);
  } else if (weaponId === 'grenade_launcher') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.36), bodyMat);
    frame.position.set(0, 0.03, -0.06);
    group.add(frame);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 12), accentMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.01, -0.1);
    group.add(drum);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.36, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.4);
    group.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.24), darkMetal);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
  } else if (weaponId === 'rocket_launcher') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.068, 1.15, 14), bodyMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.04, -0.2);
    group.add(tube);

    const frontBell = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.065, 0.14, 14), accentMat);
    frontBell.rotation.x = Math.PI / 2;
    frontBell.position.set(0, 0.04, -0.8);
    group.add(frontBell);

    const rearBell = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.084, 0.14, 14), darkMetal);
    rearBell.rotation.x = Math.PI / 2;
    rearBell.position.set(0, 0.04, 0.42);
    group.add(rearBell);

    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.12), darkMetal);
    sight.position.set(-0.075, 0.07, -0.28);
    group.add(sight);
  } else if (weaponId === 'energy_rifle') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.105, 0.56), bodyMat);
    chassis.position.set(0, 0.025, -0.14);
    group.add(chassis);

    const coilTop = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.38), glowMat);
    coilTop.position.set(0, 0.082, -0.22);
    group.add(coilTop);

    const coilSideL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.34), glowMat);
    coilSideL.position.set(-0.042, 0.03, -0.24);
    group.add(coilSideL);

    const coilSideR = coilSideL.clone();
    coilSideR.position.x = 0.042;
    group.add(coilSideR);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.1, 0.24), darkMetal);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
  } else if (weaponId === 'special_railgun') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.5), bodyMat);
    body.position.set(0, 0.025, -0.08);
    group.add(body);

    const railUpper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.62), darkMetal);
    railUpper.position.set(0, 0.065, -0.58);
    group.add(railUpper);

    const railLower = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.62), darkMetal);
    railLower.position.set(0, 0.005, -0.58);
    group.add(railLower);

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.58), glowMat);
    core.position.set(0, 0.035, -0.56);
    group.add(core);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.28), darkMetal);
    stock.position.set(0, 0.01, 0.28);
    group.add(stock);
  } else {
    // Assault Rifle / Advanced Rifle
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.095, 0.42), bodyMat);
    receiver.position.set(0, 0.02, -0.06);
    group.add(receiver);

    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.07, 0.28), accentMat);
    handguard.position.set(0, 0.025, -0.38);
    group.add(handguard);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.62);
    group.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.24), accentMat);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.19, 0.07), darkMetal);
    mag.position.set(0, -0.11, -0.12);
    mag.rotation.x = 0.18;
    group.add(mag);

    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.11), darkMetal);
    optic.position.set(0, 0.095, -0.05);
    group.add(optic);
  }

  // Visual Gunsmith attachments
  const atts = upgradeState?.equippedAttachments;
  if (atts?.muzzle) {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 10), darkMetal);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.035, weaponId === 'pistol' || weaponId === 'revolver' ? -0.3 : -0.78);
    group.add(sup);
  }
  if (atts?.underbarrel) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.038), darkMetal);
    grip.position.set(0, -0.06, -0.34);
    group.add(grip);
  }
  if (atts?.optic && weaponId !== 'sniper_rifle') {
    const holo = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.13), glowMat);
    holo.position.set(0, 0.105, -0.08);
    group.add(holo);
  }

  return group;
}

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
  private triggerReleased = true;
  reloading = false;
  private reloadEndTime = 0;
  private recoilOffsetZ = 0;
  private recoilRotX = 0;
  private bobTime = 0;
  heat = 0;

  private tracers: TracerEffect[] = [];
  private sparks: SparkEffect[] = [];
  private explosions: ExplosionEffect[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    camera.add(this.viewModelRoot);

    const flashGeo = new THREE.ConeGeometry(0.06, 0.18, 6);
    flashGeo.rotateX(-Math.PI / 2);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffcf66',
      transparent: true,
      opacity: 0.92
    });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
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
      this.startReload();
      return false;
    }

    this.lastFireTime = now;
    this.triggerReleased = false;
    state.mag -= 1;

    if (cfg.overheatPerShot > 0) {
      this.heat = Math.min(1, this.heat + cfg.overheatPerShot);
    }

    // Kick + flash
    this.recoilOffsetZ = Math.min(0.14, this.recoilOffsetZ + 0.065);
    this.recoilRotX = Math.min(0.28, this.recoilRotX + eff.recoilPitch * 2.8);
    this.muzzleFlashTimer = 0.045;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleLight.intensity = 4.5;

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
    this.reloadEndTime = performance.now() + eff.reloadTimeMs;
    return true;
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color = '#ffdd88'): void {
    const dist = start.distanceTo(end);
    if (dist < 0.4) return;
    const geo = new THREE.CylinderGeometry(0.012, 0.012, Math.min(dist, 120), 4);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, expiresAt: performance.now() + 80 });
  }

  spawnExplosion(point: THREE.Vector3, radius: number): void {
    const geo = new THREE.SphereGeometry(0.5, 12, 10);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ff6b2b',
      transparent: true,
      opacity: 0.78
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(point);
    this.scene.add(mesh);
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

    // Recoil recovery
    this.recoilOffsetZ = THREE.MathUtils.lerp(this.recoilOffsetZ, 0, Math.min(1, dt * 16));
    this.recoilRotX = THREE.MathUtils.lerp(this.recoilRotX, 0, Math.min(1, dt * 14));

    // Viewmodel bob & ADS positioning
    if (grounded && moveSpeed > 0.3) {
      this.bobTime += dt * (moveSpeed > 7 ? 12 : 8);
    }
    const bobAmp = (aiming ? 0.0025 : Math.min(0.015, moveSpeed * 0.002)) * this.weaponBobScale;
    const bobX = Math.cos(this.bobTime) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobTime)) * bobAmp;

    const targetX = aiming ? 0.0 : 0.24;
    const targetY = aiming ? -0.145 : -0.22;
    const targetZ = aiming ? -0.36 : -0.46;

    this.viewModelRoot.position.x = THREE.MathUtils.lerp(
      this.viewModelRoot.position.x,
      targetX + bobX,
      Math.min(1, dt * 16)
    );
    this.viewModelRoot.position.y = THREE.MathUtils.lerp(
      this.viewModelRoot.position.y,
      targetY - bobY - (this.reloading ? 0.14 : 0),
      Math.min(1, dt * 14)
    );
    this.viewModelRoot.position.z = THREE.MathUtils.lerp(
      this.viewModelRoot.position.z,
      targetZ + this.recoilOffsetZ,
      Math.min(1, dt * 18)
    );

    const reloadTilt = this.reloading ? -0.55 : 0;
    this.viewModelRoot.rotation.x = THREE.MathUtils.lerp(
      this.viewModelRoot.rotation.x,
      this.recoilRotX + reloadTilt,
      Math.min(1, dt * 14)
    );
    this.viewModelRoot.rotation.z = THREE.MathUtils.lerp(
      this.viewModelRoot.rotation.z,
      this.reloading ? 0.42 : 0,
      Math.min(1, dt * 12)
    );

    // Update tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      if (now >= this.tracers[i].expiresAt) {
        const t = this.tracers[i];
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Update explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      const progress = (now - e.startedAt) / e.durationMs;
      if (progress >= 1) {
        this.scene.remove(e.mesh);
        e.mesh.geometry.dispose();
        (e.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
      } else {
        const s = 0.5 + progress * e.maxScale;
        e.mesh.scale.setScalar(s);
        (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - progress));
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
