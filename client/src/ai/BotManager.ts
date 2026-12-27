import * as THREE from 'three';
import {
  CHARACTERS,
  WEAPONS,
  distanceVec3,
  normalizeVec3,
  raycastMap,
  resolveMapCollisions,
  type AnimationState,
  type MapConfig,
  type Team,
  type Vec3,
  type WeaponId
} from '@operation-strike/shared';
import {
  createSoldierRig,
  updateSoldierAnimation,
  type SoldierRig
} from '../characters/CharacterFactory.js';

export type BotDifficulty = 'recruit' | 'veteran' | 'elite';

export interface PracticeBot {
  id: string;
  name: string;
  team: Team;
  characterId: string;
  weaponId: WeaponId;
  position: Vec3;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  crouching: boolean;
  aiming: boolean;
  animState: AnimationState;
  kills: number;
  deaths: number;
  score: number;
  respawnAt: number;
  waypointIndex: number;
  strafeDir: number;
  nextDecisionAt: number;
  lastShotAt: number;
  rig: SoldierRig;
}

export interface BotFireEvent {
  bot: PracticeBot;
  origin: THREE.Vector3;
  hitPoint: THREE.Vector3;
  hitPlayer: boolean;
  damage: number;
}

const PRACTICE_BOT_NAMES = [
  'AI-Viper',
  'AI-Ghost',
  'AI-Titan',
  'AI-Nomad',
  'AI-Kestrel',
  'AI-Spectre'
];

export class BotManager {
  bots: PracticeBot[] = [];
  private scene: THREE.Scene;
  private difficulty: BotDifficulty = 'veteran';

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawnBots(map: MapConfig, count = 5, difficulty: BotDifficulty = 'veteran'): void {
    this.clear();
    this.difficulty = difficulty;
    const weapons: WeaponId[] = ['assault_rifle', 'smg', 'shotgun', 'sniper_rifle'];

    for (let i = 0; i < count; i++) {
      const char = CHARACTERS[(i + 1) % CHARACTERS.length];
      const spawn = map.spawns.bravo[i % map.spawns.bravo.length];
      const weaponId = weapons[i % weapons.length];
      const name = PRACTICE_BOT_NAMES[i % PRACTICE_BOT_NAMES.length];
      const rig = createSoldierRig(char.id, weaponId, name, 'bravo');
      rig.root.position.set(spawn.x, 0, spawn.z);
      this.scene.add(rig.root);

      this.bots.push({
        id: `practice-bot-${i}`,
        name,
        team: 'bravo',
        characterId: char.id,
        weaponId,
        position: { x: spawn.x, y: 0, z: spawn.z },
        yaw: Math.PI / 2,
        pitch: 0,
        health: 100,
        maxHealth: 100,
        alive: true,
        crouching: false,
        aiming: false,
        animState: 'walk',
        kills: 0,
        deaths: 0,
        score: 0,
        respawnAt: 0,
        waypointIndex: i % map.waypoints.length,
        strafeDir: i % 2 === 0 ? 1 : -1,
        nextDecisionAt: performance.now() + 1000,
        lastShotAt: 0,
        rig
      });
    }
  }

  damageBot(botId: string, damage: number): { bot: PracticeBot; killed: boolean } | null {
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot || !bot.alive) return null;
    bot.health = Math.max(0, bot.health - damage);
    const killed = bot.health <= 0;
    if (killed) {
      bot.alive = false;
      bot.animState = 'dead';
      bot.deaths += 1;
      bot.respawnAt = performance.now() + 3500;
    }
    return { bot, killed };
  }

  update(
    dt: number,
    map: MapConfig,
    playerPos: Vec3,
    playerAlive: boolean
  ): BotFireEvent[] {
    const now = performance.now();
    const fireEvents: BotFireEvent[] = [];

    for (const bot of this.bots) {
      if (!bot.alive) {
        updateSoldierAnimation(bot.rig, dt, 'dead', 0, false);
        if (now >= bot.respawnAt) {
          const sp = map.spawns.bravo[Math.floor(Math.random() * map.spawns.bravo.length)];
          bot.position = {
            x: sp.x + (Math.random() - 0.5) * 2,
            y: 0,
            z: sp.z + (Math.random() - 0.5) * 2
          };
          bot.health = bot.maxHealth;
          bot.alive = true;
          bot.animState = 'walk';
        }
        continue;
      }

      const eye: Vec3 = { x: bot.position.x, y: 1.55, z: bot.position.z };
      const distToPlayer = distanceVec3(bot.position, playerPos);
      let seesPlayer = false;

      if (playerAlive && distToPlayer < 46) {
        const dirToPlayer = normalizeVec3({
          x: playerPos.x - eye.x,
          y: playerPos.y + 1.3 - eye.y,
          z: playerPos.z - eye.z
        });
        const wall = raycastMap(eye, dirToPlayer, map, distToPlayer);
        if (!wall || wall.distance > distToPlayer - 0.6) {
          seesPlayer = true;
        }
      }

      const diffScale =
        this.difficulty === 'elite'
          ? { speed: 1.15, acc: 1.35, dmg: 1.2, cd: 0.78 }
          : this.difficulty === 'recruit'
            ? { speed: 0.85, acc: 0.6, dmg: 0.75, cd: 1.35 }
            : { speed: 1.0, acc: 1.0, dmg: 1.0, cd: 1.0 };
      const speed = 4.4 * diffScale.speed;
      if (seesPlayer) {
        const dx = playerPos.x - bot.position.x;
        const dz = playerPos.z - bot.position.z;
        bot.yaw = Math.atan2(-dx, -dz);
        bot.pitch = Math.atan2(playerPos.y + 1.3 - eye.y, Math.hypot(dx, dz));
        bot.aiming = true;

        if (now >= bot.nextDecisionAt) {
          bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
          bot.nextDecisionAt = now + 1000 + Math.random() * 1200;
        }

        const strafeAngle = bot.yaw + (Math.PI / 2) * bot.strafeDir;
        const desired = {
          x: bot.position.x - Math.sin(strafeAngle) * speed * 0.55 * dt,
          y: 0,
          z: bot.position.z - Math.cos(strafeAngle) * speed * 0.55 * dt
        };
        bot.position = resolveMapCollisions(desired, map, 0.42);
        bot.animState = 'walk';

        const weapon = WEAPONS[bot.weaponId];
        const cooldown = Math.max(320, (60 / weapon.fireRateRpm) * 1000 * 2.5 * diffScale.cd);
        if (now - bot.lastShotAt >= cooldown && distToPlayer <= weapon.range) {
          bot.lastShotAt = now;
          const baseAcc = distToPlayer < 12 ? 0.48 : distToPlayer < 26 ? 0.34 : 0.2;
          const acc = Math.min(0.85, baseAcc * diffScale.acc);
          const hitPlayer = Math.random() < acc;
          const falloff =
            distToPlayer > weapon.falloffStart
              ? Math.max(
                  weapon.minDamageRatio,
                  1 -
                    (distToPlayer - weapon.falloffStart) /
                      Math.max(1, weapon.falloffEnd - weapon.falloffStart)
                )
              : 1.0;
          const damage = hitPlayer
            ? Math.max(1, Math.round(weapon.damage * 0.45 * falloff * diffScale.dmg))
            : 0;
          const hitPoint = new THREE.Vector3(
            playerPos.x + (hitPlayer ? 0 : (Math.random() - 0.5) * 2.4),
            playerPos.y + 1.2 + (hitPlayer ? 0 : (Math.random() - 0.5) * 1.0),
            playerPos.z + (hitPlayer ? 0 : (Math.random() - 0.5) * 2.4)
          );
          fireEvents.push({
            bot,
            origin: new THREE.Vector3(eye.x, eye.y, eye.z),
            hitPoint,
            hitPlayer,
            damage
          });
        }
      } else {
        bot.aiming = false;
        const wp = map.waypoints[bot.waypointIndex % map.waypoints.length];
        const dx = wp.x - bot.position.x;
        const dz = wp.z - bot.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 2.2) {
          bot.waypointIndex = Math.floor(Math.random() * map.waypoints.length);
        } else {
          bot.yaw = Math.atan2(-dx, -dz);
          bot.pitch = 0;
          const next = resolveMapCollisions(
            {
              x: bot.position.x + (dx / dist) * speed * dt,
              y: 0,
              z: bot.position.z + (dz / dist) * speed * dt
            },
            map,
            0.42
          );
          if (distanceVec3(next, bot.position) < 0.02) {
            bot.waypointIndex = (bot.waypointIndex + 1) % map.waypoints.length;
          }
          bot.position = next;
          bot.animState = 'sprint';
        }
      }

      bot.rig.root.position.set(bot.position.x, bot.position.y, bot.position.z);
      bot.rig.root.rotation.y = bot.yaw;
      updateSoldierAnimation(bot.rig, dt, bot.animState, bot.pitch, bot.aiming);
    }

    return fireEvents;
  }

  clear(): void {
    for (const bot of this.bots) {
      this.scene.remove(bot.rig.root);
      bot.rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
    }
    this.bots = [];
  }
}
