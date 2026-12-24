import * as THREE from 'three';
import {
  WEAPONS,
  normalizeVec3,
  raycastMap,
  raycastPlayerHitbox,
  type MapConfig,
  type Vec3,
  type WeaponId
} from '@operation-strike/shared';

export interface ShootableTarget {
  id: string;
  position: Vec3;
  crouching: boolean;
  alive: boolean;
}

export interface LocalShotResult {
  hitTargetId: string | null;
  headshot: boolean;
  damage: number;
  hitPoint: THREE.Vector3;
}

/**
 * Performs local practice-mode ballistic raycasting (singleplayer vs AI bots).
 * In online multiplayer, shots are sent to the authoritative server which performs
 * the exact same shared collision validation.
 */
export function resolveLocalPracticeShot(
  origin: Vec3,
  baseDir: Vec3,
  weaponId: WeaponId,
  aiming: boolean,
  map: MapConfig,
  targets: ShootableTarget[]
): LocalShotResult[] {
  const weapon = WEAPONS[weaponId];
  const spread = aiming ? weapon.spreadAds : weapon.spreadHip;
  const results: LocalShotResult[] = [];

  for (let i = 0; i < weapon.pellets; i++) {
    const dir = normalizeVec3({
      x: baseDir.x + (Math.random() - 0.5) * spread * 2,
      y: baseDir.y + (Math.random() - 0.5) * spread * 2,
      z: baseDir.z + (Math.random() - 0.5) * spread * 2
    });

    const wall = raycastMap(origin, dir, map, weapon.range);
    let bestDist = wall ? wall.distance : weapon.range;
    let bestTarget: ShootableTarget | null = null;
    let bestPoint: Vec3 = wall
      ? wall.point
      : {
          x: origin.x + dir.x * weapon.range,
          y: origin.y + dir.y * weapon.range,
          z: origin.z + dir.z * weapon.range
        };
    let headshot = false;

    for (const t of targets) {
      if (!t.alive) continue;
      const hit = raycastPlayerHitbox(origin, dir, t.position, t.crouching, bestDist);
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance;
        bestTarget = t;
        bestPoint = hit.point;
        headshot = hit.headshot;
      }
    }

    results.push({
      hitTargetId: bestTarget ? bestTarget.id : null,
      headshot,
      damage: bestTarget
        ? Math.round(weapon.damage * (headshot ? weapon.headshotMultiplier : 1))
        : 0,
      hitPoint: new THREE.Vector3(bestPoint.x, bestPoint.y, bestPoint.z)
    });
  }

  return results;
}
