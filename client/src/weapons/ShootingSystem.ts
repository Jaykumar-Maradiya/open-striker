import * as THREE from 'three';
import {
  WEAPONS,
  computeEffectiveWeaponStats,
  normalizeVec3,
  raycastMap,
  raycastPlayerHitbox,
  type MapConfig,
  type Vec3,
  type WeaponId,
  type WeaponUpgradeState
} from '@operation-strike/shared';

export interface ShootableTarget {
  id: string;
  position: Vec3;
  crouching: boolean;
  prone?: boolean;
  alive: boolean;
}

export interface LocalShotResult {
  hitTargetId: string | null;
  headshot: boolean;
  damage: number;
  hitPoint: THREE.Vector3;
  splashHits?: Array<{ targetId: string; damage: number }>;
}

/**
 * Performs local practice-mode ballistic raycasting (singleplayer vs AI bots),
 * using the same effective weapon stats, falloff, prone hitboxes, and wall-blocked
 * splash math as the authoritative multiplayer server.
 */
export function resolveLocalPracticeShot(
  origin: Vec3,
  baseDir: Vec3,
  weaponId: WeaponId,
  aiming: boolean,
  map: MapConfig,
  targets: ShootableTarget[],
  upgrades?: Partial<Record<WeaponId, WeaponUpgradeState>>
): LocalShotResult[] {
  const weapon = WEAPONS[weaponId];
  const upg = upgrades?.[weaponId];
  const eff = computeEffectiveWeaponStats(weaponId, upg?.level, upg?.equippedAttachments);
  const spread = aiming ? eff.spreadAds : eff.spreadHip;
  const results: LocalShotResult[] = [];

  for (let i = 0; i < weapon.pellets; i++) {
    const dir = normalizeVec3({
      x: baseDir.x + (Math.random() - 0.5) * spread * 2,
      y: baseDir.y + (Math.random() - 0.5) * spread * 2,
      z: baseDir.z + (Math.random() - 0.5) * spread * 2
    });

    const wall = raycastMap(origin, dir, map, eff.range);
    const maxDist = wall ? wall.distance : eff.range;
    const wallPoint: Vec3 = wall
      ? wall.point
      : {
          x: origin.x + dir.x * eff.range,
          y: origin.y + dir.y * eff.range,
          z: origin.z + dir.z * eff.range
        };

    // Collect all hit targets along the ray up to the wall, sorted nearest-first for penetration
    const hits: Array<{ target: ShootableTarget; distance: number; point: Vec3; headshot: boolean }> = [];
    for (const t of targets) {
      if (!t.alive) continue;
      const hit = raycastPlayerHitbox(origin, dir, t.position, t.crouching, maxDist, Boolean(t.prone));
      if (hit && hit.distance < maxDist) {
        hits.push({ target: t, distance: hit.distance, point: hit.point, headshot: hit.headshot });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);

    const maxHits = 1 + Math.max(0, Math.floor(weapon.penetration));
    const activeHits = hits.slice(0, maxHits);
    const primaryHit = activeHits[0] ?? null;
    const bestPoint: Vec3 = primaryHit ? primaryHit.point : wallPoint;

    const calcFalloff = (dist: number) => {
      if (dist <= weapon.falloffStart) return 1.0;
      const span = Math.max(1, weapon.falloffEnd - weapon.falloffStart);
      const t = Math.min(1, (dist - weapon.falloffStart) / span);
      return 1 - t * (1 - weapon.minDamageRatio);
    };

    const splashHits: Array<{ targetId: string; damage: number }> = [];
    if (weapon.splashRadius > 0 && i === 0) {
      const blastOrigin: Vec3 = {
        x: bestPoint.x - dir.x * 0.12,
        y: Math.max(0.15, bestPoint.y - dir.y * 0.12),
        z: bestPoint.z - dir.z * 0.12
      };
      for (const t of targets) {
        if (!t.alive || (primaryHit && t.id === primaryHit.target.id)) continue;
        const center: Vec3 = { x: t.position.x, y: t.position.y + 0.9, z: t.position.z };
        const dx = center.x - blastOrigin.x;
        const dy = center.y - blastOrigin.y;
        const dz = center.z - blastOrigin.z;
        const d = Math.hypot(dx, dy, dz);
        if (d <= weapon.splashRadius && d > 0.001) {
          const los = raycastMap(blastOrigin, { x: dx / d, y: dy / d, z: dz / d }, map, d);
          if (!los || los.distance >= d - 0.35) {
            const sDmg = Math.max(
              1,
              Math.round(Math.max(0.25, 1 - d / weapon.splashRadius) * eff.damage * 0.78)
            );
            splashHits.push({ targetId: t.id, damage: sDmg });
          }
        }
      }
    }

    if (activeHits.length === 0) {
      results.push({
        hitTargetId: null,
        headshot: false,
        damage: 0,
        hitPoint: new THREE.Vector3(bestPoint.x, bestPoint.y, bestPoint.z),
        splashHits: splashHits.length > 0 ? splashHits : undefined
      });
    } else {
      let penScale = 1.0;
      activeHits.forEach((h, idx) => {
        if (idx > 0) {
          penScale *= Math.max(0.1, 1 - weapon.penetrationDamageLoss);
        }
        const falloff = calcFalloff(h.distance);
        const damage = Math.max(
          1,
          Math.round(eff.damage * falloff * penScale * (h.headshot ? weapon.headshotMultiplier : 1))
        );
        results.push({
          hitTargetId: h.target.id,
          headshot: h.headshot,
          damage,
          hitPoint: new THREE.Vector3(h.point.x, h.point.y, h.point.z),
          splashHits: idx === 0 && splashHits.length > 0 ? splashHits : undefined
        });
      });
    }
  }

  return results;
}
