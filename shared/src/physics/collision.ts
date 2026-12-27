import type { MapBoxDef, MapConfig } from '../data/maps.js';
import type { Vec3 } from '../types/game.js';

export interface RayHit {
  distance: number;
  point: Vec3;
}

export interface PlayerHitResult {
  distance: number;
  point: Vec3;
  headshot: boolean;
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: 0, z: -1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function distanceVec3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Slab method ray-AABB intersection for authoritative wall/cover occlusion.
 */
export function raycastBox(
  origin: Vec3,
  dir: Vec3,
  box: MapBoxDef,
  maxDist: number
): number | null {
  const minX = box.x - box.w / 2;
  const maxX = box.x + box.w / 2;
  const minY = box.y - box.h / 2;
  const maxY = box.y + box.h / 2;
  const minZ = box.z - box.d / 2;
  const maxZ = box.z + box.d / 2;

  let tmin = 0;
  let tmax = maxDist;

  // X slab
  if (Math.abs(dir.x) < 1e-8) {
    if (origin.x < minX || origin.x > maxX) return null;
  } else {
    const inv = 1 / dir.x;
    let t1 = (minX - origin.x) * inv;
    let t2 = (maxX - origin.x) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-8) {
    if (origin.y < minY || origin.y > maxY) return null;
  } else {
    const inv = 1 / dir.y;
    let t1 = (minY - origin.y) * inv;
    let t2 = (maxY - origin.y) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-8) {
    if (origin.z < minZ || origin.z > maxZ) return null;
  } else {
    const inv = 1 / dir.z;
    let t1 = (minZ - origin.z) * inv;
    let t2 = (maxZ - origin.z) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

/**
 * Raycast against ground (y = 0) and all static map boxes.
 */
export function raycastMap(
  origin: Vec3,
  dir: Vec3,
  map: MapConfig,
  maxDist: number
): RayHit | null {
  let closest = maxDist;
  let hit = false;

  // Ground plane y = 0
  if (dir.y < -1e-6 && origin.y > 0) {
    const tGround = -origin.y / dir.y;
    if (tGround > 0 && tGround < closest) {
      closest = tGround;
      hit = true;
    }
  }

  for (const box of map.boxes) {
    const t = raycastBox(origin, dir, box, closest);
    if (t !== null && t < closest) {
      closest = t;
      hit = true;
    }
  }

  if (!hit) return null;
  return {
    distance: closest,
    point: {
      x: origin.x + dir.x * closest,
      y: origin.y + dir.y * closest,
      z: origin.z + dir.z * closest
    }
  };
}

/**
 * Raycast against a player's vertical bounding volume (feet at playerPos.y - 0.9 or y=0..1.8).
 * In Operation Strike, playerPos.y is the feet Y position (0 on ground).
 */
export function raycastPlayerHitbox(
  origin: Vec3,
  dir: Vec3,
  playerFeetPos: Vec3,
  crouching: boolean,
  maxDist: number,
  prone = false
): PlayerHitResult | null {
  const height = prone ? 0.72 : crouching ? 1.3 : 1.85;
  const radius = prone ? 0.52 : 0.48;
  const headMinY = playerFeetPos.y + (prone ? 0.42 : crouching ? 0.92 : 1.42);
  const headMaxY = playerFeetPos.y + height;

  // Check head box first
  const headBox: MapBoxDef = {
    id: 'head',
    x: playerFeetPos.x,
    y: (headMinY + headMaxY) / 2,
    z: playerFeetPos.z,
    w: 0.52,
    h: headMaxY - headMinY,
    d: 0.52,
    material: 'concrete'
  };
  const headT = raycastBox(origin, dir, headBox, maxDist);
  if (headT !== null) {
    return {
      distance: headT,
      point: {
        x: origin.x + dir.x * headT,
        y: origin.y + dir.y * headT,
        z: origin.z + dir.z * headT
      },
      headshot: true
    };
  }

  // Check torso/legs box
  const bodyBox: MapBoxDef = {
    id: 'body',
    x: playerFeetPos.x,
    y: playerFeetPos.y + (headMinY - playerFeetPos.y) / 2,
    z: playerFeetPos.z,
    w: radius * 2,
    h: headMinY - playerFeetPos.y,
    d: radius * 2,
    material: 'concrete'
  };
  const bodyT = raycastBox(origin, dir, bodyBox, maxDist);
  if (bodyT !== null) {
    return {
      distance: bodyT,
      point: {
        x: origin.x + dir.x * bodyT,
        y: origin.y + dir.y * bodyT,
        z: origin.z + dir.z * bodyT
      },
      headshot: false
    };
  }

  return null;
}

/**
 * Resolve horizontal circle-vs-AABB collisions for server-side position clamping & bot movement.
 */
export function resolveMapCollisions(
  pos: Vec3,
  map: MapConfig,
  radius = 0.45
): Vec3 {
  const limit = map.arenaHalfSize - radius;
  let x = Math.max(-limit, Math.min(limit, pos.x));
  let z = Math.max(-limit, Math.min(limit, pos.z));
  const y = Math.max(0, Math.min(12, pos.y));

  for (const box of map.boxes) {
    const boxBottom = box.y - box.h / 2;
    const boxTop = box.y + box.h / 2;
    if (y >= boxTop - 0.1 || y + 1.8 <= boxBottom) continue;

    const minX = box.x - box.w / 2;
    const maxX = box.x + box.w / 2;
    const minZ = box.z - box.d / 2;
    const maxZ = box.z + box.d / 2;

    const closestX = Math.max(minX, Math.min(x, maxX));
    const closestZ = Math.max(minZ, Math.min(z, maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        // Inside box: push out along shallowest axis
        const penLeft = Math.abs(x - minX);
        const penRight = Math.abs(maxX - x);
        const penTop = Math.abs(z - minZ);
        const penBottom = Math.abs(maxZ - z);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) x = minX - radius;
        else if (minPen === penRight) x = maxX + radius;
        else if (minPen === penTop) z = minZ - radius;
        else z = maxZ + radius;
      }
    }
  }

  // Tree trunk cylinder collisions (matches client Rapier3D tree colliders)
  for (const tree of map.trees) {
    const trunkTop = 4.4 * tree.scale;
    if (y >= trunkTop - 0.1) continue;
    const minDist = radius + 0.45 * tree.scale;
    const dx = x - tree.x;
    const dz = z - tree.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        x += minDist;
      }
    }
  }

  return { x, y, z };
}

/**
 * Returns the highest walkable surface Y (ground = 0 or top of a map box) under (x, z)
 * at or below `currentY + stepTolerance`.
 */
export function getMapSupportY(
  pos: Vec3,
  map: MapConfig,
  radius = 0.42,
  stepTolerance = 0.45
): number {
  let supportY = 0;
  for (const box of map.boxes) {
    const boxTop = box.y + box.h / 2;
    if (boxTop > pos.y + stepTolerance || boxTop <= supportY) continue;
    const minX = box.x - box.w / 2 - radius * 0.6;
    const maxX = box.x + box.w / 2 + radius * 0.6;
    const minZ = box.z - box.d / 2 - radius * 0.6;
    const maxZ = box.z + box.d / 2 + radius * 0.6;
    if (pos.x >= minX && pos.x <= maxX && pos.z >= minZ && pos.z <= maxZ) {
      supportY = boxTop;
    }
  }
  return supportY;
}
