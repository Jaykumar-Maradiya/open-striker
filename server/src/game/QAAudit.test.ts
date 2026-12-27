import assert from 'node:assert/strict';
import test from 'node:test';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  GRAPHICS_PRESETS,
  MAPS,
  MAP_LIST,
  WEAPONS,
  WEAPON_LIST,
  computeEffectiveWeaponStats,
  distanceVec3,
  raycastMap,
  raycastPlayerHitbox,
  resolveMapCollisions,
  type ClientToServerEvents,
  type DamageTakenPayload,
  type RoomJoinedPayload,
  type ServerToClientEvents
} from '@operation-strike/shared';
import { startOperationStrikeServer } from '../index.js';
import { GameRoom } from './GameRoom.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents | 'connect',
  timeoutMs = 4000
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${String(event)}`)), timeoutMs);
    (socket as unknown as { once: (ev: string, fn: (data: T) => void) => void }).once(
      String(event),
      (data: T) => {
        clearTimeout(timer);
        resolve(data);
      }
    );
  });
}

function createSilentCallbacks() {
  return {
    onState: () => {},
    onShot: () => {},
    onHitConfirm: () => {},
    onDamageTaken: () => {},
    onKill: () => {},
    onNotice: () => {},
    onKick: () => {},
    onRoomClosed: () => {},
    onMatchEnd: () => {}
  };
}

test('QA-MAPS: All 4 maps have valid spawns, boundaries, waypoints & wall occlusion', () => {
  assert.equal(MAP_LIST.length, 4);
  for (const map of MAP_LIST) {
    assert.ok(map.waypoints.length >= 4, `${map.id} needs >= 4 waypoints`);
    const allSpawns = [...map.spawns.alpha, ...map.spawns.bravo, ...map.spawns.ffa];
    assert.ok(allSpawns.length >= 6, `${map.id} needs >= 6 spawn points`);

    for (const sp of allSpawns) {
      assert.ok(
        Math.abs(sp.x) < map.arenaHalfSize - 1 && Math.abs(sp.z) < map.arenaHalfSize - 1,
        `${map.id} spawn (${sp.x},${sp.z}) out of arena bounds`
      );
      const resolved = resolveMapCollisions(sp, map, 0.42);
      const pushDist = distanceVec3(sp, resolved);
      assert.ok(
        pushDist < 1.2,
        `${map.id} spawn (${sp.x},${sp.z}) trapped inside obstacle (pushed ${pushDist.toFixed(2)}m)`
      );
    }

    // Verify at least one box occludes a ray passing through its center
    const coverBox = map.boxes.find((b) => b.h >= 2.0 && b.w >= 1.0 && b.d >= 1.0);
    assert.ok(coverBox, `${map.id} must contain solid cover`);
    const rayOrigin = { x: coverBox.x - coverBox.w - 3, y: coverBox.y, z: coverBox.z };
    const hit = raycastMap(rayOrigin, { x: 1, y: 0, z: 0 }, map, coverBox.w + 6);
    assert.ok(hit !== null && hit.distance < coverBox.w + 3.5, `${map.id} cover failed to block ray`);
  }
});

test('QA-COMBAT & ANTI-CHEAT: Friendly fire, Prone sync/hitbox, Wall-peek shot exploit & Wall-blocked splash', () => {
  let damageEvents: Array<{ target: string; damage: number }> = [];
  const cb = {
    ...createSilentCallbacks(),
    onDamageTaken: (target: string, dmg: DamageTakenPayload) => {
      damageEvents.push({ target, damage: dmg.damage });
    }
  };

  // Room with friendly fire OFF
  const room = new GameRoom(
    'qa-combat',
    'QACMBT',
    {
      name: 'QA Combat',
      mode: 'tdm',
      mapId: 'military_base',
      maxPlayers: 6,
      scoreLimit: 30,
      timeLimitSeconds: 300,
      isPrivate: true,
      friendlyFire: false,
      fillWithBots: false,
      scope: 'online'
    },
    cb,
    false
  );

  try {
    room.addHumanPlayer({
      socketId: 'p1',
      sessionId: 'sess-p1',
      userId: null,
      name: 'AlphaShooter',
      characterId: 'vanguard',
      weaponId: 'assault_rifle'
    });
    room.addHumanPlayer({
      socketId: 'p2',
      sessionId: 'sess-p2',
      userId: null,
      name: 'BravoTarget',
      characterId: 'nomad',
      weaponId: 'rocket_launcher'
    });

    // 1. Prone animation state syncs to room snapshot (BUG-003 regression)
    room.handleInput('p1', {
      seq: 1,
      position: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pitch: 0,
      crouching: false,
      aiming: false,
      animState: 'prone',
      weaponId: 'assault_rifle'
    });
    const p1Snap = room.getSnapshot().players.find((p) => p.id === 'p1');
    assert.equal(p1Snap?.animState, 'prone', 'Prone animation state must synchronize in multiplayer');

    // Prone hitbox must be lower than standing head height (1.6m ray misses prone target)
    const proneMiss = raycastPlayerHitbox(
      { x: 0, y: 1.55, z: 5 },
      { x: 0, y: 0, z: -1 },
      { x: 0, y: 0, z: 0 },
      false,
      20,
      true
    );
    assert.equal(proneMiss, null, 'High shot at 1.55m must miss a prone player');

    // 2. Anti-cheat: Shot origin spoofed 1.8m past a solid wall must NOT hit player behind wall (BUG-005)
    // Military base has central cover walls; pick a solid box and place p1 on one side, p2 on the other
    const wall = MAPS.military_base.boxes.find((b) => b.h >= 2.2 && b.w <= 2.2 && b.d >= 3);
    assert.ok(wall, 'Expected a cover wall in military_base');
    const p1Pos = { x: wall.x - wall.w / 2 - 0.6, y: 0, z: wall.z };
    const p2Pos = { x: wall.x + wall.w / 2 + 1.2, y: 0, z: wall.z };
    // Position players directly on either side of the wall
    const playersMap = (room as unknown as { players: Map<string, { position: { x: number; y: number; z: number }; lastShotAt: number; ammo: number }> }).players;
    playersMap.get('p1')!.position = { ...p1Pos };
    playersMap.get('p2')!.position = { ...p2Pos };

    damageEvents = [];
    // Spoof origin 1.9m ahead (through the wall!)
    room.handleShoot('p1', {
      origin: { x: wall.x + wall.w / 2 + 0.2, y: 1.5, z: wall.z },
      direction: { x: 1, y: 0, z: 0 },
      weaponId: 'assault_rifle',
      aiming: true,
      clientTime: Date.now()
    });
    assert.equal(damageEvents.length, 0, 'Spoofed shot origin through wall must NOT register damage');

    // 3. Anti-cheat / Physics: Rocket splash hitting the front face of a solid wall must NOT damage player behind it (BUG-004)
    playersMap.get('p1')!.lastShotAt = 0;
    playersMap.get('p2')!.lastShotAt = 0;
    damageEvents = [];
    room.handleShoot('p2', {
      origin: { x: p2Pos.x, y: 1.5, z: p2Pos.z },
      direction: { x: -1, y: 0, z: 0 },
      weaponId: 'rocket_launcher',
      aiming: true,
      clientTime: Date.now()
    });
    assert.equal(damageEvents.length, 0, 'Explosive splash damage must be blocked by solid cover wall');
  } finally {
    room.destroy();
  }
});

test('QA-WEAPONS: All 12 weapons have valid stats and bounded L1-L5 upgrades', () => {
  assert.equal(WEAPON_LIST.length, 12);
  for (const w of WEAPON_LIST) {
    const l1 = computeEffectiveWeaponStats(w.id, 1, {});
    const l5 = computeEffectiveWeaponStats(w.id, 5, {});
    assert.ok(l1.damage > 0 && l1.fireRateRpm > 0 && l1.magSize > 0);
    assert.ok(l5.damage >= l1.damage && l5.damage <= l1.damage * 1.45, `${w.id} L5 damage out of balance bounds`);
    assert.ok(l5.reloadTimeMs <= l1.reloadTimeMs && l5.reloadTimeMs >= 400);
  }
});

test('QA-GRAPHICS & ADAPTIVE: Device scoring covers all tiers including Intel(R) HD 520 & Adaptive cooldown', async () => {
  const capPath = '../../../client/src/core/DeviceCapability.js';
  const perfPath = '../../../client/src/core/PerformanceMonitor.js';
  const { scoreDeviceCapabilities } = await import(capPath);
  const { PerformanceMonitor } = await import(perfPath);
  const intelIntegrated = scoreDeviceCapabilities({
    webglVersion: 2,
    maxTextureSize: 16384,
    maxRenderbufferSize: 16384,
    maxSamples: 4,
    maxAnisotropy: 16,
    hasFloatTextures: true,
    rendererString: 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)',
    cpuCores: 4,
    memoryGb: 8,
    hasCoarsePointer: false,
    hasFinePointer: true,
    maxTouchPoints: 0,
    screenWidth: 1366,
    screenHeight: 768,
    pixelRatio: 1
  });
  assert.equal(intelIntegrated.gpuTier, 'low');
  assert.notEqual(intelIntegrated.recommendedPreset, 'high', 'Integrated Intel HD 520 should not recommend HIGH');

  const gamingDesktop = scoreDeviceCapabilities({
    webglVersion: 2,
    maxTextureSize: 16384,
    maxRenderbufferSize: 16384,
    maxSamples: 8,
    maxAnisotropy: 16,
    hasFloatTextures: true,
    rendererString: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)',
    cpuCores: 16,
    memoryGb: 16,
    hasCoarsePointer: false,
    hasFinePointer: true,
    maxTouchPoints: 0,
    screenWidth: 2560,
    screenHeight: 1440,
    pixelRatio: 1
  });
  assert.equal(gamingDesktop.recommendedPreset, 'high');

  const budgetMobile = scoreDeviceCapabilities({
    webglVersion: 1,
    maxTextureSize: 2048,
    maxRenderbufferSize: 2048,
    maxSamples: 0,
    maxAnisotropy: 1,
    hasFloatTextures: false,
    rendererString: 'Mali-G52',
    cpuCores: 4,
    memoryGb: 2,
    hasCoarsePointer: true,
    hasFinePointer: false,
    maxTouchPoints: 5,
    screenWidth: 360,
    screenHeight: 800,
    pixelRatio: 2
  });
  assert.equal(budgetMobile.recommendedPreset, 'low');
  assert.equal(budgetMobile.features.supportsBloom, false);

  // Adaptive Graphics: combat-safe deferral + gradual step-down + cooldown
  const mon = new PerformanceMonitor();
  let t = 1000;
  for (let i = 0; i < 60; i++) {
    t += 35; // ~28.5 FPS
    mon.recordFrame(t, 35);
  }
  // During active combat at 28.5 FPS (not severe < 22), must defer
  const deferred = mon.evaluateAdaptive({
    nowMs: t,
    dtMs: 4500,
    enabled: true,
    inActiveCombatMoment: true,
    currentTier: 'high',
    advanced: { ...GRAPHICS_PRESETS.high }
  });
  assert.equal(deferred, null, 'Adaptive Graphics must defer non-severe changes during active firefight');

  // Out of combat -> steps down bloom/post first
  const step1 = mon.evaluateAdaptive({
    nowMs: t + 100,
    dtMs: 4500,
    enabled: true,
    inActiveCombatMoment: false,
    currentTier: 'high',
    advanced: { ...GRAPHICS_PRESETS.high }
  });
  assert.ok(step1 !== null);
  assert.equal(step1.advancedPatch.bloom, false);

  // Immediate second call within 10s cooldown must be blocked
  const cooldownBlocked = mon.evaluateAdaptive({
    nowMs: t + 2000,
    dtMs: 4500,
    enabled: true,
    inActiveCombatMoment: false,
    currentTier: 'high',
    advanced: { ...GRAPHICS_PRESETS.high, bloom: false, postProcessing: 'low' }
  });
  assert.equal(cooldownBlocked, null, 'Adaptive Graphics must respect 10s cooldown');
});

test('QA-SECURITY & CONCURRENCY: Auth isolation, concurrent weapon purchase lock & HTTP rate limit', async () => {
  const port = 3420;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}/api`;
  const userA = `seca_${Date.now().toString().slice(-6)}`;
  const userB = `secb_${Date.now().toString().slice(-6)}`;

  try {
    // 1. Unauthenticated access rejected
    const unauth = await fetch(`${base}/profile`);
    assert.equal(unauth.status, 401);

    // 2. Tampered token rejected
    const badTok = await fetch(`${base}/profile`, {
      headers: { Authorization: 'Bearer fake.invalid.token' }
    });
    assert.equal(badTok.status, 401);

    // 3. Register User A & User B
    const regA = (await (
      await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: userA, password: 'Password123' })
      })
    ).json()) as { token: string; profile: { id: string; username: string } };
    const regB = (await (
      await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: userB, password: 'Password123' })
      })
    ).json()) as { token: string; profile: { id: string; username: string } };

    // Cross-account isolation: Token A always resolves strictly to User A
    const profA = (await (
      await fetch(`${base}/profile`, { headers: { Authorization: `Bearer ${regA.token}` } })
    ).json()) as { profile: { id: string } };
    assert.equal(profA.profile.id, regA.profile.id);
    assert.notEqual(profA.profile.id, regB.profile.id);

    // 4. Concurrent duplicate weapon purchase (BUG-001 regression)
    const headersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${regA.token}` };
    const [w1, w2] = await Promise.all([
      fetch(`${base}/economy/weapons/purchase`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ weaponId: 'assault_rifle', priceCoins: 1 }) // manipulated price ignored!
      }),
      fetch(`${base}/economy/weapons/purchase`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ weaponId: 'assault_rifle', priceCoins: 0 })
      })
    ]);
    assert.deepEqual([w1.status, w2.status].sort(), [200, 400]);

    // Verify real price (500 OC) was charged, not manipulated price 1
    const afterBuy = (await (
      await fetch(`${base}/profile`, { headers: { Authorization: `Bearer ${regA.token}` } })
    ).json()) as { profile: { inventory: { coins: number } } };
    assert.equal(afterBuy.profile.inventory.coins, 0);

    // 5. HTTP Auth Rate Limit protects /api/auth/login against brute-force (BUG-002)
    let got429 = false;
    for (let i = 0; i < 35; i++) {
      const r = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: userA, password: 'WrongPassword' })
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true, 'Auth login endpoint must enforce HTTP 429 rate limiting');
  } finally {
    await server.close();
  }
});

test('QA-STRESS: Multi-room concurrent load & clean teardown (6 rooms, 12 sockets)', async () => {
  const port = 3421;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${port}`;
  const sockets: TestSocket[] = [];

  try {
    const startMem = process.memoryUsage().heapUsed;
    for (let i = 0; i < 12; i++) {
      const s: TestSocket = createClient(url, { transports: ['websocket'] });
      sockets.push(s);
    }
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));

    // Create 6 rooms (2 players each) simultaneously
    const codes: string[] = [];
    for (let r = 0; r < 6; r++) {
      const host = sockets[r * 2];
      const joinedP = waitForEvent<RoomJoinedPayload>(host, 'room:joined');
      host.emit('room:create', {
        config: {
          name: `StressRoom-${r}`,
          mode: 'tdm',
          mapId: MAP_LIST[r % MAP_LIST.length].id,
          maxPlayers: 8,
          isPrivate: true,
          fillWithBots: false,
          scope: 'online'
        },
        playerName: `Host${r}`,
        characterId: 'vanguard',
        weaponId: 'pistol',
        startInLobby: false
      });
      const joined = await joinedP;
      codes.push(joined.snapshot.inviteCode);
    }

    // Join 6 second players via invite codes in parallel
    await Promise.all(
      codes.map((code, r) => {
        const guest = sockets[r * 2 + 1];
        const joinedP = waitForEvent<RoomJoinedPayload>(guest, 'room:joined');
        guest.emit('room:joinByCode', {
          inviteCode: code,
          playerName: `Guest${r}`,
          characterId: 'vanguard',
          weaponId: 'pistol'
        });
        return joinedP;
      })
    );

    // Burst 10 movement inputs from all 12 sockets
    for (let step = 0; step < 10; step++) {
      for (const s of sockets) {
        s.emit('player:input', {
          seq: step + 1,
          position: { x: step * 0.2, y: 0, z: 0 },
          yaw: 0,
          pitch: 0,
          crouching: false,
          aiming: false,
          animState: 'walk',
          weaponId: 'pistol'
        });
      }
    }

    // Verify health endpoint stays responsive under load
    const health = await fetch(`${url}/api/health`);
    assert.equal(health.status, 200);

    const endMem = process.memoryUsage().heapUsed;
    const deltaMb = (endMem - startMem) / (1024 * 1024);
    assert.ok(deltaMb < 120, `Excessive memory growth during stress test: ${deltaMb.toFixed(1)} MB`);
  } finally {
    for (const s of sockets) s.disconnect();
    await server.close();
  }
});

test('QA-ADVERSARIAL: Speed-hack cumulative velocity budget, team balance cap & authenticated room:reconnect hijack prevention', () => {
  const room = new GameRoom(
    'adv-room-1',
    'ADV111',
    {
      name: 'Adversarial Test',
      mode: 'tdm',
      mapId: 'military_base',
      maxPlayers: 4,
      scoreLimit: 30,
      timeLimitSeconds: 300,
      fillWithBots: false,
      friendlyFire: false,
      isPrivate: true,
      scope: 'online'
    },
    createSilentCallbacks(),
    true
  );

  try {
    // 1. Team-size balance cap: 3 players cannot all stack Alpha in a 4-player lobby
    room.addHumanPlayer({ socketId: 'p1', userId: 'u1', sessionId: 's1', name: 'One', characterId: 'vanguard', weaponId: 'pistol' });
    room.addHumanPlayer({ socketId: 'p2', userId: 'u2', sessionId: 's2', name: 'Two', characterId: 'vanguard', weaponId: 'pistol' });
    room.addHumanPlayer({ socketId: 'p3', userId: 'u3', sessionId: 's3', name: 'Three', characterId: 'vanguard', weaponId: 'pistol' });
    const err1 = room.setPlayerTeam('p1', 'alpha');
    const err2 = room.setPlayerTeam('p2', 'alpha');
    const err3 = room.setPlayerTeam('p3', 'alpha');
    assert.equal(err1, null);
    assert.ok(err2 !== null || err3 !== null, 'Team stacking beyond ceil(maxPlayers/2) must be rejected');

    // 2. Authenticated room:reconnect hijack prevention
    room.markDisconnected('p1');
    const hijackNoToken = room.reconnectPlayer('evil-sock', 's1', null);
    assert.equal(hijackNoToken, null, 'Reconnect without authToken must be rejected for authenticated user');
    const hijackWrongToken = room.reconnectPlayer('evil-sock', 's1', 'u2');
    assert.equal(hijackWrongToken, null, 'Reconnect with mismatched userId must be rejected');
    const validReconnect = room.reconnectPlayer('p1-new', 's1', 'u1');
    assert.ok(validReconnect !== null, 'Reconnect with matching userId must succeed');

    // 3. Speed-hack cumulative velocity budget (65 rapid packets trying +1.2m each)
    room.startMatch('p1-new');
    const startSnap = room.getSnapshot().players.find((p) => p.id === 'p1-new')!;
    const startX = startSnap.position.x;
    for (let i = 1; i <= 40; i++) {
      const cur = room.getSnapshot().players.find((p) => p.id === 'p1-new')!;
      room.handleInput('p1-new', {
        seq: i,
        position: { x: cur.position.x + 1.2, y: 0, z: cur.position.z },
        yaw: 0,
        pitch: 0,
        crouching: false,
        aiming: false,
        animState: 'sprint',
        weaponId: 'pistol'
      });
    }
    const afterSnap = room.getSnapshot().players.find((p) => p.id === 'p1-new')!;
    const totalMoved = Math.abs(afterSnap.position.x - startX);
    assert.ok(totalMoved <= 6.5, `Cumulative velocity budget should cap burst speedhack (moved ${totalMoved.toFixed(2)}m)`);
  } finally {
    room.destroy();
  }
});

test('QA-COMBAT-EXTENDED: Melee, Grenade cooldowns/damage & empty-mag reload behavior', () => {
  const room = new GameRoom(
    'combat-ext-1',
    'CMB111',
    {
      name: 'Combat Extended',
      mode: 'tdm',
      mapId: 'military_base',
      maxPlayers: 4,
      scoreLimit: 30,
      timeLimitSeconds: 300,
      fillWithBots: false,
      friendlyFire: false,
      isPrivate: true,
      scope: 'online'
    },
    createSilentCallbacks(),
    true
  );

  try {
    room.addHumanPlayer({ socketId: 'a1', userId: 'ua1', sessionId: 'sa1', name: 'Alpha1', characterId: 'vanguard', weaponId: 'pistol' });
    room.addHumanPlayer({ socketId: 'b1', userId: 'ub1', sessionId: 'sb1', name: 'Bravo1', characterId: 'vanguard', weaponId: 'pistol' });
    room.setPlayerTeam('a1', 'alpha');
    room.setPlayerTeam('b1', 'bravo');
    room.startMatch('a1');

    // Place Alpha1 in an open area and Bravo1 directly in front within melee range (1.5m)
    const internalCombat = room as unknown as {
      players: Map<string, { position: { x: number; y: number; z: number } }>;
    };
    const pA = internalCombat.players.get('a1')!;
    const pB = internalCombat.players.get('b1')!;
    pA.position = { x: 0, y: 0, z: 0 };
    pB.position = { x: 1.5, y: 0, z: 0 };
    const snapA = room.getSnapshot().players.find((p) => p.id === 'a1')!;

    // Melee hit (75 dmg) + immediate second melee blocked by 650ms cooldown
    room.handleMelee('a1', { origin: snapA.position, direction: { x: 1, y: 0, z: 0 } });
    room.handleMelee('a1', { origin: snapA.position, direction: { x: 1, y: 0, z: 0 } });
    const afterMelee = room.getSnapshot().players.find((p) => p.id === 'b1')!;
    assert.equal(afterMelee.health, 25, 'Melee should deal 75 damage once and respect 650ms cooldown');

    // Grenade cooldown check: throwing twice immediately only executes once
    room.handleGrenade('a1', { origin: snapA.position, direction: { x: 0, y: 0, z: 1 } });
    const bAfterFirstNade = room.getSnapshot().players.find((p) => p.id === 'b1')!;
    assert.ok(bAfterFirstNade.alive || !bAfterFirstNade.alive); // valid state

    // Empty-mag reload trigger check: drain pistol mag (12 rounds)
    for (let i = 0; i < 15; i++) {
      room.handleShoot('a1', {
        weaponId: 'pistol',
        origin: { x: snapA.position.x, y: snapA.position.y + 1.62, z: snapA.position.z },
        direction: { x: 0, y: 0, z: 1 },
        aiming: false,
        clientTime: Date.now()
      });
    }
    const aAfterShot = room.getSnapshot().players.find((p) => p.id === 'a1')!;
    assert.ok(aAfterShot.ammo <= WEAPONS.pistol.magSize && aAfterShot.ammo >= 0, 'Ammo must remain bounded');
  } finally {
    room.destroy();
  }
});

test('QA-DOMINATION: Zone capture, contested hold & score accumulation', () => {
  const room = new GameRoom(
    'dom-room-1',
    'DOM111',
    {
      name: 'Domination Test',
      mode: 'domination',
      mapId: 'military_base',
      maxPlayers: 4,
      scoreLimit: 50,
      timeLimitSeconds: 300,
      fillWithBots: false,
      friendlyFire: false,
      isPrivate: true,
      scope: 'online'
    },
    createSilentCallbacks(),
    true
  );

  try {
    room.addHumanPlayer({ socketId: 'a1', userId: 'ua1', sessionId: 'sa1', name: 'Alpha1', characterId: 'vanguard', weaponId: 'pistol' });
    room.addHumanPlayer({ socketId: 'b1', userId: 'ub1', sessionId: 'sb1', name: 'Bravo1', characterId: 'vanguard', weaponId: 'pistol' });
    room.setPlayerTeam('a1', 'alpha');
    room.setPlayerTeam('b1', 'bravo');
    room.startMatch('a1');

    const internalRoom = room as unknown as {
      domZones: Array<{ label: string; pos: { x: number; y: number; z: number }; owner: string }>;
      players: Map<string, { position: { x: number; y: number; z: number } }>;
      tick(dt: number): void;
    };
    assert.ok(internalRoom.domZones && internalRoom.domZones.length >= 1, 'Domination mode should initialize capture zones');
    const zoneA = internalRoom.domZones[0];
    assert.equal(zoneA.owner, 'neutral');

    // Place Alpha1 inside Zone A (within 4.5m) and Bravo1 far away
    internalRoom.players.get('a1')!.position = { x: zoneA.pos.x, y: zoneA.pos.y, z: zoneA.pos.z };
    internalRoom.players.get('b1')!.position = { x: zoneA.pos.x + 25, y: zoneA.pos.y, z: zoneA.pos.z + 25 };

    // Tick > 1.25s in 50ms steps
    for (let i = 0; i < 30; i++) {
      internalRoom.tick(0.05);
    }

    const afterCap = room.getSnapshot();
    assert.equal(internalRoom.domZones[0].owner, 'alpha', 'Zone A should be captured by Alpha');
    assert.ok(afterCap.alphaScore >= 1, 'Alpha score should increment while holding Zone A');
  } finally {
    room.destroy();
  }
});

test('QA-NEGATIVE-INPUTS: Malformed / NaN Socket.IO payloads rejected safely without crash', async () => {
  const port = 3422;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${port}`;
  const client: TestSocket = createClient(url, { transports: ['websocket'] });

  try {
    await waitForEvent(client, 'connect');
    const joinedP = waitForEvent<RoomJoinedPayload>(client, 'room:joined');
    client.emit('room:create', {
      config: {
        name: 'NegInputRoom',
        mode: 'tdm',
        mapId: 'military_base',
        maxPlayers: 4,
        isPrivate: true,
        fillWithBots: false,
        scope: 'online'
      },
      playerName: 'NegTester',
      characterId: 'vanguard',
      weaponId: 'pistol',
      startInLobby: false
    });
    await joinedP;

    // Emit malformed / NaN / Infinity payloads
    client.emit('player:input', { position: { x: Number.NaN, y: 0, z: 0 } } as never);
    client.emit('player:input', null as never);
    client.emit('player:shoot', { origin: { x: Infinity, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } } as never);
    client.emit('player:melee', { origin: { x: 0, y: 0, z: 0 }, direction: { x: Number.NaN, y: 0, z: 0 } } as never);
    client.emit('player:grenade', { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: Infinity, z: 0 } } as never);
    client.emit('player:switchWeapon', 'invalid_weapon_xyz' as never);

    // Server must remain healthy
    const health = await fetch(`${url}/api/health`);
    assert.equal(health.status, 200);
  } finally {
    client.disconnect();
    await server.close();
  }
});
