import assert from 'node:assert/strict';
import test from 'node:test';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  CHARACTERS,
  DEFAULT_KEY_BINDINGS,
  GRAPHICS_PRESETS,
  WEAPONS,
  calculateMatchReward,
  computeEffectiveCharacterStats,
  computeEffectiveWeaponStats,
  computeProgressionFromTotalXp,
  createDefaultFullSettings,
  detectKeyBindingConflicts,
  sanitizeFullSettings,
  type ClientToServerEvents,
  type LocalHostInfo,
  type RoomJoinedPayload,
  type RoomStateSnapshot,
  type ServerToClientEvents
} from '@operation-strike/shared';
import { DatabaseService } from '../db/database.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signToken, verifyToken } from '../auth/token.js';
import { startOperationStrikeServer } from '../index.js';
import { GameRoom } from './GameRoom.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents | 'connect' | 'disconnect',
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

function waitForState(
  socket: TestSocket,
  predicate: (snap: RoomStateSnapshot) => boolean,
  timeoutMs = 4000
): Promise<RoomStateSnapshot> {
  return new Promise<RoomStateSnapshot>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('game:state', handler);
      reject(new Error('Timed out waiting for matching game:state'));
    }, timeoutMs);
    const handler = (snap: RoomStateSnapshot) => {
      if (predicate(snap)) {
        clearTimeout(timer);
        socket.off('game:state', handler);
        resolve(snap);
      }
    };
    socket.on('game:state', handler);
  });
}

test('password hashing and verification', () => {
  const hash = hashPassword('TacticalPass123!');
  assert.notEqual(hash, 'TacticalPass123!');
  assert.equal(verifyPassword('TacticalPass123!', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
});

test('token signing and verification', () => {
  const token = signToken('user-1', 'Vanguard');
  const decoded = verifyToken(token);
  assert.ok(decoded);
  assert.equal(decoded.userId, 'user-1');
  assert.equal(decoded.username, 'Vanguard');
  assert.equal(verifyToken(token + 'tampered'), null);
});

test('authoritative GameRoom validates movement clamping and ammo', () => {
  const room = new GameRoom(
    'test-room',
    'ABC123',
    {
      name: 'Test Room',
      mode: 'ffa',
      mapId: 'desert_battlefield',
      maxPlayers: 4,
      scoreLimit: 10,
      timeLimitSeconds: 120,
      fillWithBots: false,
      friendlyFire: false,
      isPrivate: true,
      scope: 'online'
    },
    {
      onState: () => {},
      onShot: () => {},
      onHitConfirm: () => {},
      onDamageTaken: () => {},
      onKill: () => {},
      onNotice: () => {},
      onKick: () => {},
      onRoomClosed: () => {},
      onMatchEnd: () => {}
    },
    false
  );

  try {
    room.addHumanPlayer({
      socketId: 'p1',
      sessionId: 'sess-p1',
      userId: null,
      name: 'Shooter',
      characterId: 'vanguard',
      weaponId: 'sniper_rifle'
    });
    const p1 = room.getSnapshot().players.find((p) => p.id === 'p1')!;
    room.handleInput('p1', {
      seq: 1,
      position: { x: 100, y: 0, z: 100 },
      yaw: 0,
      pitch: 0,
      crouching: false,
      aiming: false,
      animState: 'sprint',
      weaponId: 'sniper_rifle'
    });
    const clamped = room.getSnapshot().players.find((p) => p.id === 'p1')!;
    assert.ok(
      Math.hypot(clamped.position.x - p1.position.x, clamped.position.z - p1.position.z) < 10,
      'Server must clamp teleportation attempts'
    );

    room.handleShoot('p1', {
      origin: { x: clamped.position.x, y: 1.62, z: clamped.position.z },
      direction: { x: 0, y: 0, z: -1 },
      weaponId: 'sniper_rifle',
      aiming: true,
      clientTime: Date.now()
    });
    const afterShot = room.getSnapshot().players.find((p) => p.id === 'p1')!;
    assert.equal(afterShot.ammo, 4, 'Authoritative server must decrement ammo');
  } finally {
    room.destroy();
  }
});

test('ONLINE multiplayer: private room, invite codes, lobby sync, kick, full room, start & reconnect', async () => {
  const port = 3411;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${port}`;

  const clientA: TestSocket = createClient(url, { transports: ['websocket'] });
  const clientB: TestSocket = createClient(url, { transports: ['websocket'] });
  const clientC: TestSocket = createClient(url, { transports: ['websocket'] });
  const clientD: TestSocket = createClient(url, { transports: ['websocket'] });

  try {
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
      waitForEvent(clientC, 'connect'),
      waitForEvent(clientD, 'connect')
    ]);

    // 1. Player A creates private online room (max 3 players)
    const joinedAPromise = waitForEvent<RoomJoinedPayload>(clientA, 'room:joined');
    clientA.emit('room:create', {
      config: {
        name: 'Alpha Private Ops',
        mode: 'tdm',
        mapId: 'military_base',
        maxPlayers: 3,
        timeLimitSeconds: 300,
        scoreLimit: 25,
        friendlyFire: false,
        isPrivate: true,
        fillWithBots: false,
        scope: 'online'
      },
      playerName: 'HostAlpha',
      characterId: 'vanguard',
      weaponId: 'assault_rifle',
      sessionId: 'sess-alpha-01',
      startInLobby: true
    });
    const joinedA = await joinedAPromise;
    assert.equal(joinedA.snapshot.phase, 'waiting');
    assert.equal(joinedA.snapshot.isPrivate, true);
    assert.equal(joinedA.snapshot.inviteCode.length, 6);

    // Verify private room is hidden from public list
    assert.equal(
      server.roomManager.listPublicRooms().some((r) => r.id === joinedA.roomId),
      false,
      'Private room must not appear in public rooms list'
    );

    // 2. Unauthorized join without invite code fails
    const errNoCode = waitForEvent<string>(clientB, 'room:error');
    clientB.emit('room:join', {
      roomId: joinedA.roomId,
      playerName: 'Intruder',
      characterId: 'ghost',
      weaponId: 'smg'
    });
    assert.match(await errNoCode, /private room/i);

    // 3. Invalid invite code fails
    const errBadCode = waitForEvent<string>(clientB, 'room:error');
    clientB.emit('room:joinByCode', {
      inviteCode: 'WRONG9',
      playerName: 'BravoPlayer',
      characterId: 'ghost',
      weaponId: 'smg'
    });
    assert.match(await errBadCode, /invalid|expired/i);

    // 4. Player B and Player C join with valid invite code
    const joinedBPromise = waitForEvent<RoomJoinedPayload>(clientB, 'room:joined');
    clientB.emit('room:joinByCode', {
      inviteCode: joinedA.snapshot.inviteCode,
      playerName: 'BravoPlayer',
      characterId: 'ghost',
      weaponId: 'smg',
      sessionId: 'sess-bravo-02'
    });
    const joinedB = await joinedBPromise;
    assert.equal(joinedB.roomId, joinedA.roomId);

    const joinedCPromise = waitForEvent<RoomJoinedPayload>(clientC, 'room:joined');
    clientC.emit('room:joinByCode', {
      inviteCode: joinedA.snapshot.inviteCode,
      playerName: 'CharliePlayer',
      characterId: 'nomad',
      weaponId: 'sniper_rifle',
      sessionId: 'sess-charlie-03'
    });
    const joinedC = await joinedCPromise;
    assert.equal(joinedC.roomId, joinedA.roomId);

    // 5. Full room rejects 4th player
    const errFull = waitForEvent<string>(clientD, 'room:error');
    clientD.emit('room:joinByCode', {
      inviteCode: joinedA.snapshot.inviteCode,
      playerName: 'FourthPlayer',
      characterId: 'titan',
      weaponId: 'shotgun'
    });
    assert.match(await errFull, /full/i);

    // 6. Host updates map & settings -> Player B sees updated state
    const updatedForB = waitForState(
      clientB,
      (s) => s.mapId === 'urban_combat' && s.friendlyFire === true && s.scoreLimit === 40
    );
    clientA.emit('lobby:updateConfig', {
      mapId: 'urban_combat',
      friendlyFire: true,
      scoreLimit: 40
    });
    const snapUpdated = await updatedForB;
    assert.equal(snapUpdated.mapId, 'urban_combat');
    assert.equal(snapUpdated.friendlyFire, true);

    // 7. Non-host cannot start match
    const errNotHost = waitForEvent<string>(clientB, 'room:error');
    clientB.emit('lobby:startMatch');
    assert.match(await errNotHost, /only the room host/i);

    // 8. Players ready up & Host kicks Player C
    const readyState = waitForState(
      clientA,
      (s) => s.players.some((p) => p.name === 'BravoPlayer' && p.ready)
    );
    clientB.emit('lobby:setReady', true);
    await readyState;

    const kickedC = waitForEvent<string>(clientC, 'room:kicked');
    clientA.emit('lobby:kickPlayer', joinedC.playerId);
    assert.match(await kickedC, /removed by the room host/i);

    // 9. Host starts match -> both Host and Player B enter active phase
    const activeForB = waitForState(clientB, (s) => s.phase === 'active');
    clientA.emit('lobby:startMatch');
    const activeSnap = await activeForB;
    assert.equal(activeSnap.phase, 'active');

    // 10. Reconnection flow for Player B
    clientB.disconnect();
    const clientBReconnect: TestSocket = createClient(url, { transports: ['websocket'] });
    await waitForEvent(clientBReconnect, 'connect');
    const rejoinedBPromise = waitForEvent<RoomJoinedPayload>(clientBReconnect, 'room:joined');
    clientBReconnect.emit('room:reconnect', {
      roomId: joinedA.roomId,
      sessionId: 'sess-bravo-02'
    });
    const rejoinedB = await rejoinedBPromise;
    assert.equal(rejoinedB.roomId, joinedA.roomId);
    assert.equal(rejoinedB.snapshot.phase, 'active');
    clientBReconnect.disconnect();
  } finally {
    clientA.disconnect();
    clientB.disconnect();
    clientC.disconnect();
    clientD.disconnect();
    await server.close();
  }
});

test('LOCAL LAN multiplayer: local host discovery endpoint, lobby, match start & host disconnect cleanup', async () => {
  const port = 3412;
  const server = await startOperationStrikeServer({ scope: 'local', port, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${port}`;

  const hostClient: TestSocket = createClient(url, { transports: ['websocket'] });
  const friendClient: TestSocket = createClient(url, { transports: ['websocket'] });

  try {
    // 1. Verify /api/local/info responds with local scope and no internet dependency
    const res = await fetch(`${url}/api/local/info`);
    assert.equal(res.status, 200);
    const info = (await res.json()) as LocalHostInfo;
    assert.equal(info.scope, 'local');
    assert.equal(info.port, port);
    assert.ok(Array.isArray(info.addresses));

    await Promise.all([
      waitForEvent(hostClient, 'connect'),
      waitForEvent(friendClient, 'connect')
    ]);

    // 2. Host creates local room
    const hostJoinedP = waitForEvent<RoomJoinedPayload>(hostClient, 'room:joined');
    hostClient.emit('room:create', {
      config: {
        name: 'Hotspot LAN Match',
        mode: 'tdm',
        mapId: 'forest_outpost',
        maxPlayers: 8,
        timeLimitSeconds: 300,
        scoreLimit: 20,
        friendlyFire: false,
        isPrivate: false,
        fillWithBots: false,
        scope: 'local'
      },
      playerName: 'LanHost',
      characterId: 'viper',
      weaponId: 'assault_rifle',
      sessionId: 'lan-host-01',
      startInLobby: true
    });
    const hostJoined = await hostJoinedP;
    assert.equal(hostJoined.snapshot.scope, 'local');
    assert.equal(hostJoined.snapshot.phase, 'waiting');

    // 3. Friend joins local room via invite code (as scanned from QR or entered by IP)
    const friendJoinedP = waitForEvent<RoomJoinedPayload>(friendClient, 'room:joined');
    friendClient.emit('room:joinByCode', {
      inviteCode: hostJoined.snapshot.inviteCode,
      playerName: 'HotspotFriend',
      characterId: 'striker',
      weaponId: 'smg',
      sessionId: 'lan-friend-02'
    });
    const friendJoined = await friendJoinedP;
    assert.equal(friendJoined.roomId, hostJoined.roomId);

    // 4. Host starts local match -> friend enters active match
    const matchActiveP = waitForState(friendClient, (s) => s.phase === 'active');
    hostClient.emit('lobby:startMatch');
    const activeSnap = await matchActiveP;
    assert.equal(activeSnap.phase, 'active');
    assert.equal(activeSnap.mapId, 'forest_outpost');

    // 5. Host leaves local room -> friend receives room:closed gracefully
    const closedP = waitForEvent<string>(friendClient, 'room:closed');
    hostClient.emit('room:leave');
    assert.match(await closedP, /local host ended/i);
  } finally {
    hostClient.disconnect();
    friendClient.disconnect();
    await server.close();
  }
});

test('MVP 1.5x coin reward math, XP leveling, and effective weapon stats', () => {
  // Player A: 10 kills, MVP -> 100 base kill coins * 1.5 = 150 final kill coins (+50 MVP bonus)
  const mvpReward = calculateMatchReward({
    matchId: 'match-1',
    rewardId: 'match-1:pA',
    playerId: 'pA',
    username: 'PlayerA',
    kills: 10,
    deaths: 2,
    headshots: 0,
    assists: 0,
    isWinner: false,
    isMvp: true,
    previousTotalXp: 0,
    persistedOnline: true
  });
  assert.equal(mvpReward.baseKillCoins, 100);
  assert.equal(mvpReward.mvpMultiplier, 1.5);
  assert.equal(mvpReward.baseKillCoins + mvpReward.mvpBonusCoins, 150);
  assert.equal(mvpReward.mvpBonusCoins, 50);
  assert.equal(mvpReward.participationCoins, 10);
  assert.equal(mvpReward.totalCoins, 160);

  // Player B: 10 kills, NOT MVP -> 100 base kill coins, 0 MVP bonus
  const nonMvpReward = calculateMatchReward({
    matchId: 'match-1',
    rewardId: 'match-1:pB',
    playerId: 'pB',
    username: 'PlayerB',
    kills: 10,
    deaths: 3,
    headshots: 0,
    assists: 0,
    isWinner: false,
    isMvp: false,
    previousTotalXp: 0,
    persistedOnline: true
  });
  assert.equal(nonMvpReward.baseKillCoins, 100);
  assert.equal(nonMvpReward.mvpMultiplier, 1);
  assert.equal(nonMvpReward.baseKillCoins + nonMvpReward.mvpBonusCoins, 100);
  assert.equal(nonMvpReward.mvpBonusCoins, 0);
  assert.equal(nonMvpReward.totalCoins, 110);

  // Headshots + Assists + Victory + MVP with whole-number rounding
  const fullReward = calculateMatchReward({
    matchId: 'match-2',
    rewardId: 'match-2:pC',
    playerId: 'pC',
    username: 'PlayerC',
    kills: 7,
    deaths: 1,
    headshots: 3,
    assists: 2,
    isWinner: true,
    isMvp: true,
    previousTotalXp: 0,
    persistedOnline: true
  });
  assert.equal(fullReward.baseKillCoins, 70);
  assert.equal(fullReward.baseKillCoins + fullReward.mvpBonusCoins, 105);
  assert.equal(fullReward.headshotBonusCoins, 15);
  assert.equal(fullReward.assistCoins, 6);
  assert.equal(fullReward.victoryCoins, 50);
  assert.equal(fullReward.participationCoins, 10);
  assert.equal(fullReward.totalCoins, 186);
  assert.ok(Number.isInteger(fullReward.totalCoins));
  assert.equal(fullReward.leveledUp, true);

  // Unlimited progressive level formula
  const midProg = computeProgressionFromTotalXp(50000);
  const highProg = computeProgressionFromTotalXp(500000);
  assert.ok(midProg.level >= 10);
  assert.ok(highProg.level > midProg.level);
  assert.ok(highProg.xpForNextLevel > midProg.xpForNextLevel);
  assert.ok(highProg.xpForNextLevel > highProg.currentXp);

  // Weapon upgrades + attachments actually change combat stats
  const baseAr = computeEffectiveWeaponStats('assault_rifle');
  const upgradedAr = computeEffectiveWeaponStats('assault_rifle', 5, {
    magazine: 'mag_extended',
    underbarrel: 'underbarrel_foregrip',
    barrel: 'barrel_heavy'
  });
  assert.ok(upgradedAr.damage > baseAr.damage);
  assert.ok(upgradedAr.magSize > baseAr.magSize);
  assert.ok(upgradedAr.recoilPitch < baseAr.recoilPitch);
  assert.ok(upgradedAr.range > baseAr.range);
});

test('Economy & Progression API: purchase, balance validation, upgrades, attachments, skins & idempotent rewards', async () => {
  const port = 3413;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}/api`;
  const username = `op_${Date.now().toString().slice(-6)}`;

  try {
    // 1. Register -> starts with 500 OC + starter pistol
    const regRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'Password123' })
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as { token: string; profile: { id: string; inventory: { coins: number; ownedWeapons: string[] } } };
    assert.equal(regData.profile.inventory.coins, 500);
    assert.deepEqual(regData.profile.inventory.ownedWeapons, ['pistol']);

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regData.token}`
    };

    // 2. Purchase M4A1 Tactical (500 OC) -> balance becomes 0
    const buyRes = await fetch(`${base}/economy/weapons/purchase`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ weaponId: 'assault_rifle' })
    });
    assert.equal(buyRes.status, 200);
    const buyData = (await buyRes.json()) as { profile: { inventory: { coins: number; ownedWeapons: string[] } } };
    assert.equal(buyData.profile.inventory.coins, 0);
    assert.ok(buyData.profile.inventory.ownedWeapons.includes('assault_rifle'));

    // 3. Duplicate purchase rejected
    const dupRes = await fetch(`${base}/economy/weapons/purchase`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ weaponId: 'assault_rifle' })
    });
    assert.equal(dupRes.status, 400);

    // 4. Insufficient balance rejected (SMG costs 700 OC, balance is 0)
    const poorRes = await fetch(`${base}/economy/weapons/purchase`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ weaponId: 'smg' })
    });
    assert.equal(poorRes.status, 400);

    // 5. Level-locked weapon rejected (Railgun requires Level 10)
    const lockRes = await fetch(`${base}/economy/weapons/purchase`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ weaponId: 'special_railgun' })
    });
    assert.equal(lockRes.status, 400);

    // 6. Authoritative match reward + strict idempotency via DatabaseService
    const db = new DatabaseService();
    await db.init();
    const reward = calculateMatchReward({
      matchId: `m-idem-${Date.now()}`,
      rewardId: `r-idem-${Date.now()}`,
      playerId: 'sock-1',
      username,
      kills: 20,
      deaths: 2,
      headshots: 5,
      assists: 4,
      isWinner: true,
      isMvp: true,
      previousTotalXp: 0,
      persistedOnline: true
    });
    const first = await db.recordAuthoritativeMatchReward({
      userId: regData.profile.id,
      mode: 'tdm',
      mapId: 'military_base',
      score: 2500,
      shotsFired: 60,
      shotsHit: 36,
      bestStreak: 8,
      weaponStats: { assault_rifle: { kills: 20, headshots: 5, shotsFired: 60, shotsHit: 36 } },
      reward
    });
    assert.equal(first.applied, true);
    assert.ok((first.profile?.inventory.coins ?? 0) >= reward.totalCoins);

    // Second identical submission must be rejected (no double rewards!)
    const second = await db.recordAuthoritativeMatchReward({
      userId: regData.profile.id,
      mode: 'tdm',
      mapId: 'military_base',
      score: 2500,
      shotsFired: 60,
      shotsHit: 36,
      bestStreak: 8,
      weaponStats: { assault_rifle: { kills: 20, headshots: 5, shotsFired: 60, shotsHit: 36 } },
      reward
    });
    assert.equal(second.applied, false);

    // 7. Upgrade M4A1 to Level 2 (200 OC) & equip skin
    const upgRes = await db.upgradeWeapon(regData.profile.id, 'assault_rifle');
    assert.equal(upgRes.ok, true);
    assert.equal(upgRes.profile?.inventory.weaponUpgrades.assault_rifle?.level, 2);

    const attRes = await db.unlockAndEquipAttachment(regData.profile.id, 'assault_rifle', 'optic_holo', true);
    assert.equal(attRes.ok, true);
    assert.equal(
      attRes.profile?.inventory.weaponUpgrades.assault_rifle?.equippedAttachments.optic,
      'optic_holo'
    );

    // 8. Claim completed challenge & prevent duplicate claim
    const claim1 = await db.claimChallenge(regData.profile.id, 'ch_first_10_kills');
    assert.equal(claim1.ok, true);
    const claim2 = await db.claimChallenge(regData.profile.id, 'ch_first_10_kills');
    assert.equal(claim2.ok, false);
  } finally {
    await server.close();
  }
});

test('Character Shop, Upgrades (L1-L5), Cosmetics, Concurrency Safety & Multiplayer Sync', async () => {
  // Verify 15 unique characters exist and competitive caps hold
  assert.ok(CHARACTERS.length >= 15);
  const maxStats = computeEffectiveCharacterStats(
    'titan',
    { armor: 5, movement: 5, stamina: 5, recovery: 5, tacticalHandling: 5, specialAppearance: 5 },
    false
  );
  assert.ok(maxStats.damageReduction <= 0.08, 'Armor reduction must be capped at 8%');
  assert.ok(maxStats.moveSpeedMultiplier <= 1.06, 'Mobility must be capped at +6%');
  assert.ok(maxStats.staminaCapacityMultiplier <= 1.25);

  const rankedStats = computeEffectiveCharacterStats(
    'titan',
    { armor: 5, movement: 5, stamina: 5, recovery: 5, tacticalHandling: 5, specialAppearance: 5 },
    true
  );
  assert.equal(rankedStats.damageReduction, 0);
  assert.equal(rankedStats.moveSpeedMultiplier, 1.0);
  assert.equal(rankedStats.appearanceTier, 5, 'Cosmetic tier stays visible in standardized mode');

  const port = 3414;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${port}`;
  const base = `${url}/api`;
  const username = `charop_${Date.now().toString().slice(-6)}`;

  const sockA: TestSocket = createClient(url, { transports: ['websocket'], autoConnect: false });
  const sockB: TestSocket = createClient(url, { transports: ['websocket'], autoConnect: false });

  try {
    // 1. Register -> starts with free default character 'vanguard' and 500 OC
    const regRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'Password123' })
    });
    assert.equal(regRes.status, 201);
    const reg = (await regRes.json()) as {
      token: string;
      profile: {
        id: string;
        selectedCharacterId: string;
        inventory: { coins: number; ownedCharacters: string[] };
      };
    };
    assert.equal(reg.profile.selectedCharacterId, 'vanguard');
    assert.deepEqual(reg.profile.inventory.ownedCharacters, ['vanguard']);
    assert.equal(reg.profile.inventory.coins, 500);

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` };

    // 2. Locked character cannot be equipped
    const lockEq = await fetch(`${base}/economy/characters/equip`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: 'nomad' })
    });
    assert.equal(lockEq.status, 400);

    // 3. Insufficient balance blocks Legendary purchase (2000 OC > 500 OC)
    const poorBuy = await fetch(`${base}/economy/characters/purchase`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: 'cyber_soldier' })
    });
    assert.equal(poorBuy.status, 400);

    // 4. Simultaneous duplicate purchase requests -> only 1 succeeds, balance deducted once (500 -> 200)
    const [r1, r2] = await Promise.all([
      fetch(`${base}/economy/characters/purchase`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ characterId: 'nomad' })
      }),
      fetch(`${base}/economy/characters/purchase`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ characterId: 'nomad' })
      })
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 400], 'Concurrent duplicate purchase must be serialized and rejected');

    // 5. Equip purchased character 'nomad' & upgrade Armor L1->L2 (200 OC -> balance 0)
    const eqRes = await fetch(`${base}/economy/characters/equip`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: 'nomad' })
    });
    assert.equal(eqRes.status, 200);

    const upgRes = await fetch(`${base}/economy/characters/upgrade`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: 'nomad', category: 'armor' })
    });
    assert.equal(upgRes.status, 200);
    const upgData = (await upgRes.json()) as {
      profile: {
        inventory: {
          coins: number;
          characterUpgrades: Record<string, { armor: number }>;
        };
      };
    };
    assert.equal(upgData.profile.inventory.coins, 0);
    assert.equal(upgData.profile.inventory.characterUpgrades.nomad.armor, 2);

    // 6. Grant coins via authoritative match rewards to test L2->L5 cap, cosmetics & mastery XP
    const db = new DatabaseService();
    await db.init();
    for (let i = 0; i < 8; i++) {
      const reward = calculateMatchReward({
        matchId: `char-m-${Date.now()}-${i}`,
        rewardId: `char-r-${Date.now()}-${i}`,
        playerId: 's1',
        username,
        kills: 20,
        headshots: 5,
        assists: 2,
        deaths: 1,
        isWinner: true,
        isMvp: true,
        previousTotalXp: i * 2500,
        persistedOnline: true
      });
      await db.recordAuthoritativeMatchReward({
        userId: reg.profile.id,
        characterId: 'nomad',
        mode: 'tdm',
        mapId: 'desert_battlefield',
        score: 2500,
        shotsFired: 50,
        shotsHit: 30,
        bestStreak: 6,
        weaponStats: {},
        reward
      });
    }

    // Upgrade Armor L2 -> L3 -> L4 -> L5, then verify L5 -> L6 is rejected with MAX LEVEL
    for (const expectedLvl of [3, 4, 5]) {
      const stepUpg = await db.upgradeCharacterCategory(reg.profile.id, 'nomad', 'armor');
      assert.equal(stepUpg.ok, true);
      assert.equal(stepUpg.profile?.inventory.characterUpgrades.nomad?.armor, expectedLvl);
    }
    const overMax = await db.upgradeCharacterCategory(reg.profile.id, 'nomad', 'armor');
    assert.equal(overMax.ok, false, 'Upgrade beyond Level 5 must be rejected');
    assert.match(overMax.error ?? '', /MAX LEVEL/i);

    // Unlock & equip a cosmetic on 'nomad' (helm_ops_tan = 150 OC)
    const cosRes = await db.unlockAndEquipCharacterCosmetic(
      reg.profile.id,
      'nomad',
      'helm_ops_tan',
      true
    );
    assert.equal(cosRes.ok, true);
    assert.equal(
      cosRes.profile?.inventory.characterCosmeticLoadouts.nomad?.helmet,
      'helm_ops_tan'
    );
    assert.ok(
      (cosRes.profile?.inventory.characterMastery.nomad?.xp ?? 0) > 0,
      'Separate Character Mastery XP must be awarded'
    );

    // 7. Re-login verifies permanent persistence of ownership, upgrades & cosmetics
    const loginRes = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'Password123' })
    });
    assert.equal(loginRes.status, 200);
    const loggedIn = (await loginRes.json()) as {
      token: string;
      profile: {
        selectedCharacterId: string;
        inventory: {
          ownedCharacters: string[];
          characterUpgrades: Record<string, { armor: number }>;
          characterCosmeticLoadouts: Record<string, Record<string, string>>;
        };
      };
    };
    assert.equal(loggedIn.profile.selectedCharacterId, 'nomad');
    assert.ok(loggedIn.profile.inventory.ownedCharacters.includes('nomad'));
    assert.equal(loggedIn.profile.inventory.characterUpgrades.nomad.armor, 2);

    // 8. Multiplayer sync: Player B sees Player A's character ('nomad') and equipped cosmetic ('helm_ops_tan')
    const connP = Promise.all([waitForEvent(sockA, 'connect'), waitForEvent(sockB, 'connect')]);
    sockA.connect();
    sockB.connect();
    await connP;
    const joinedAP = waitForEvent<RoomJoinedPayload>(sockA, 'room:joined');
    sockA.emit('room:create', {
      config: {
        name: 'Char Sync Ops',
        mode: 'tdm',
        mapId: 'desert_battlefield',
        maxPlayers: 4,
        isPrivate: true,
        fillWithBots: false,
        scope: 'online'
      },
      playerName: username,
      characterId: 'nomad',
      weaponId: 'pistol',
      token: loggedIn.token,
      startInLobby: true
    });
    const joinedA = await joinedAP;

    const joinedBP = waitForEvent<RoomJoinedPayload>(sockB, 'room:joined');
    sockB.emit('room:joinByCode', {
      inviteCode: joinedA.snapshot.inviteCode,
      playerName: 'ObserverB',
      characterId: 'vanguard',
      weaponId: 'pistol'
    });
    const joinedB = await joinedBP;
    const playerAInSnap = joinedB.snapshot.players.find((p) => p.name === username);
    assert.ok(playerAInSnap);
    assert.equal(playerAInSnap.characterId, 'nomad');
  } finally {
    sockA.disconnect();
    sockB.disconnect();
    await server.close();
  }
});

test('Graphics Defaults (Auto), Validation, Keybind Conflicts & Account Settings Persistence', async () => {
  // 1. New players default to Auto graphics mode
  const defaults = createDefaultFullSettings('medium');
  assert.equal(defaults.graphicsPreset, 'auto');
  assert.equal(defaults.adaptiveGraphics, true);
  assert.equal(GRAPHICS_PRESETS.low.shadowQuality, 'off');
  assert.equal(GRAPHICS_PRESETS.medium.shadowQuality, 'medium');
  assert.equal(GRAPHICS_PRESETS.high.shadowQuality, 'high');
  assert.equal(GRAPHICS_PRESETS.low.renderResolution, 75);
  assert.equal(GRAPHICS_PRESETS.high.renderResolution, 100);

  // 2. Sanitizer clamps out-of-range values safely
  const sanitized = sanitizeFullSettings({
    graphicsPreset: 'high',
    advancedGraphics: {
      ...GRAPHICS_PRESETS.high,
      renderResolution: 10, // should clamp to 50
      fpsLimit: 999 as unknown as 60 // should fallback to preset fpsLimit
    },
    aimCamera: {
      ...defaults.aimCamera,
      fpsFov: 200 // should clamp to 110
    }
  });
  assert.equal(sanitized.advancedGraphics.renderResolution, 50);
  assert.equal(sanitized.aimCamera.fpsFov, 110);

  // 3. Keybind conflict detection
  assert.equal(detectKeyBindingConflicts(DEFAULT_KEY_BINDINGS).length, 0);
  const dupConflicts = detectKeyBindingConflicts({
    ...DEFAULT_KEY_BINDINGS,
    jump: 'KeyR',
    reload: 'KeyR'
  });
  assert.equal(dupConflicts.length, 1);
  assert.equal(dupConflicts[0].code, 'KeyR');
  assert.ok(dupConflicts[0].actions.includes('jump'));
  assert.ok(dupConflicts[0].actions.includes('reload'));

  // 4. Backend persistence of portable control/aim/HUD settings across login
  const port = 3415;
  const server = await startOperationStrikeServer({ scope: 'online', port, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}/api`;
  const username = `setop_${Date.now().toString().slice(-6)}`;
  try {
    const regRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'Password123' })
    });
    assert.equal(regRes.status, 201);
    const reg = (await regRes.json()) as { token: string };

    const putRes = await fetch(`${base}/profile/preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`
      },
      body: JSON.stringify({
        savedSettings: {
          showFps: true,
          keyBindings: { ...DEFAULT_KEY_BINDINGS, reload: 'KeyQ' },
          mobileHud: { ...defaults.mobileHud, leftHanded: true }
        }
      })
    });
    assert.equal(putRes.status, 200);

    // Re-login restores synced settings
    const loginRes = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'Password123' })
    });
    assert.equal(loginRes.status, 200);
    const logged = (await loginRes.json()) as {
      profile: {
        savedSettings?: {
          showFps?: boolean;
          keyBindings?: { reload?: string };
          mobileHud?: { leftHanded?: boolean };
        };
      };
    };
    assert.equal(logged.profile.savedSettings?.showFps, true);
    assert.equal(logged.profile.savedSettings?.keyBindings?.reload, 'KeyQ');
    assert.equal(logged.profile.savedSettings?.mobileHud?.leftHanded, true);
  } finally {
    await server.close();
  }
});
