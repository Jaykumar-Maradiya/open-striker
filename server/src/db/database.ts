import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import {
  ATTACHMENT_MAP,
  CHARACTER_CHALLENGES,
  CHARACTER_COSMETIC_MAP,
  CHARACTER_MAP,
  CHARACTER_MASTERY_XP_RULES,
  CHARACTER_MAX_UPGRADE_LEVEL,
  CHARACTER_UPGRADE_COSTS,
  DEFAULT_CHARACTER_UPGRADES,
  ECONOMY_CONFIG,
  LEVEL_MILESTONES,
  SKIN_MAP,
  WEAPON_CHALLENGES,
  WEAPONS,
  computeCharacterLevelFromXp,
  computeProgressionFromTotalXp,
  computeSkillRatings,
  computeWeaponLevelFromXp,
  type AttachmentSlot,
  type CharacterCosmeticSlot,
  type CharacterMasteryEntry,
  type CharacterUpgradeCategory,
  type CharacterUpgradeState,
  type CoinTransaction,
  type CoinTransactionType,
  type GameMode,
  type LeaderboardEntry,
  type MapId,
  type MatchHistoryRecord,
  type MatchRewardBreakdown,
  type SyncedUserSettings,
  type UserProfile,
  type UserStats,
  type WeaponId,
  type WeaponLoadout,
  type WeaponMasteryEntry,
  type WeaponUpgradeState
} from '@operation-strike/shared';
import { CONFIG } from '../config.js';

export interface StoredUserRecord {
  id: string;
  username: string;
  passwordHash: string;
  selectedCharacterId: string;
  loadout: WeaponLoadout;
  // Core stats
  kills: number;
  deaths: number;
  assists: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  mvpAwards: number;
  score: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  bestKillStreak: number;
  xp: number;
  // Economy & Inventory
  coins: number;
  totalCoinsEarned: number;
  totalCoinsSpent: number;
  ownedWeapons: WeaponId[];
  weaponUpgrades: Partial<Record<WeaponId, WeaponUpgradeState>>;
  unlockedAttachments: string[];
  unlockedSkins: string[];
  weaponMastery: Partial<Record<WeaponId, WeaponMasteryEntry>>;
  claimedChallenges: string[];
  // Character Shop, Upgrades, Cosmetics & Mastery
  ownedCharacters: string[];
  characterUpgrades: Partial<Record<string, CharacterUpgradeState>>;
  unlockedCharacterCosmetics: string[];
  characterCosmeticLoadouts: Partial<Record<string, Partial<Record<CharacterCosmeticSlot, string>>>>;
  characterMastery: Partial<Record<string, CharacterMasteryEntry>>;
  claimedCharacterChallenges: string[];
  achievements: string[];
  transactions: CoinTransaction[];
  matchHistory: MatchHistoryRecord[];
  processedRewardKeys: string[]; // `${matchId}:${userId}` for strict idempotency
  savedSettings?: SyncedUserSettings;
  createdAt: string;
}

const DEFAULT_LOADOUT: WeaponLoadout = {
  primary: 'pistol',
  secondary: 'pistol',
  tacticalSlot: 'pistol'
};

function hydrateRecord(raw: Partial<StoredUserRecord> & { id: string; username: string; passwordHash: string }): StoredUserRecord {
  const owned: WeaponId[] =
    Array.isArray(raw.ownedWeapons) && raw.ownedWeapons.length > 0
      ? Array.from(new Set<WeaponId>(['pistol', ...raw.ownedWeapons]))
      : ['pistol'];

  const loadout: WeaponLoadout = raw.loadout
    ? { ...raw.loadout }
    : { ...DEFAULT_LOADOUT };

  return {
    id: raw.id,
    username: raw.username,
    passwordHash: raw.passwordHash,
    selectedCharacterId: raw.selectedCharacterId || 'vanguard',
    loadout,
    kills: Number(raw.kills || 0),
    deaths: Number(raw.deaths || 0),
    assists: Number(raw.assists || 0),
    matchesPlayed: Number(raw.matchesPlayed || 0),
    wins: Number(raw.wins || 0),
    losses: Number(raw.losses || 0),
    mvpAwards: Number(raw.mvpAwards || 0),
    score: Number(raw.score || 0),
    headshots: Number(raw.headshots || 0),
    shotsFired: Number(raw.shotsFired || 0),
    shotsHit: Number(raw.shotsHit || 0),
    bestKillStreak: Number(raw.bestKillStreak || 0),
    xp: Number(raw.xp || 0),
    coins: typeof raw.coins === 'number' ? raw.coins : ECONOMY_CONFIG.welcomeBonusCoins,
    totalCoinsEarned:
      typeof raw.totalCoinsEarned === 'number'
        ? raw.totalCoinsEarned
        : ECONOMY_CONFIG.welcomeBonusCoins,
    totalCoinsSpent: Number(raw.totalCoinsSpent || 0),
    ownedWeapons: owned,
    weaponUpgrades: raw.weaponUpgrades || {},
    unlockedAttachments: Array.isArray(raw.unlockedAttachments) ? raw.unlockedAttachments : [],
    unlockedSkins:
      Array.isArray(raw.unlockedSkins) && raw.unlockedSkins.length > 0
        ? Array.from(new Set(['default', ...raw.unlockedSkins]))
        : ['default'],
    weaponMastery: raw.weaponMastery || {},
    claimedChallenges: Array.isArray(raw.claimedChallenges) ? raw.claimedChallenges : [],
    ownedCharacters:
      Array.isArray(raw.ownedCharacters) && raw.ownedCharacters.length > 0
        ? Array.from(new Set(['vanguard', ...raw.ownedCharacters]))
        : ['vanguard'],
    characterUpgrades: raw.characterUpgrades || {},
    unlockedCharacterCosmetics: Array.isArray(raw.unlockedCharacterCosmetics)
      ? raw.unlockedCharacterCosmetics
      : [],
    characterCosmeticLoadouts: raw.characterCosmeticLoadouts || {},
    characterMastery: raw.characterMastery || {},
    claimedCharacterChallenges: Array.isArray(raw.claimedCharacterChallenges)
      ? raw.claimedCharacterChallenges
      : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    matchHistory: Array.isArray(raw.matchHistory) ? raw.matchHistory : [],
    processedRewardKeys: Array.isArray(raw.processedRewardKeys) ? raw.processedRewardKeys : [],
    savedSettings: raw.savedSettings && typeof raw.savedSettings === 'object' ? raw.savedSettings : undefined,
    createdAt: raw.createdAt || new Date().toISOString()
  };
}

export function toPublicProfile(record: StoredUserRecord): UserProfile {
  const prog = computeProgressionFromTotalXp(record.xp);
  const stats: UserStats = {
    kills: record.kills,
    deaths: record.deaths,
    assists: record.assists,
    matchesPlayed: record.matchesPlayed,
    wins: record.wins,
    losses: record.losses,
    mvpAwards: record.mvpAwards,
    score: record.score,
    headshots: record.headshots,
    shotsFired: record.shotsFired,
    shotsHit: record.shotsHit,
    bestKillStreak: record.bestKillStreak
  };
  const skills = computeSkillRatings(stats, record.weaponMastery);

  return {
    id: record.id,
    username: record.username,
    rank: prog.rank,
    level: prog.level,
    xp: record.xp,
    currentXp: prog.currentXp,
    xpForNextLevel: prog.xpForNextLevel,
    selectedCharacterId: record.selectedCharacterId,
    loadout: record.loadout,
    stats,
    skills,
    inventory: {
      coins: record.coins,
      totalCoinsEarned: record.totalCoinsEarned,
      totalCoinsSpent: record.totalCoinsSpent,
      ownedWeapons: record.ownedWeapons,
      weaponUpgrades: record.weaponUpgrades,
      unlockedAttachments: record.unlockedAttachments,
      unlockedSkins: record.unlockedSkins,
      weaponMastery: record.weaponMastery,
      claimedChallenges: record.claimedChallenges,
      ownedCharacters: record.ownedCharacters,
      characterUpgrades: record.characterUpgrades,
      unlockedCharacterCosmetics: record.unlockedCharacterCosmetics,
      characterCosmeticLoadouts: record.characterCosmeticLoadouts,
      characterMastery: record.characterMastery,
      claimedCharacterChallenges: record.claimedCharacterChallenges,
      achievements: record.achievements,
      recentTransactions: record.transactions.slice(0, 25),
      matchHistory: record.matchHistory.slice(0, 20)
    },
    savedSettings: record.savedSettings,
    createdAt: record.createdAt
  };
}

export interface EconomyOpResult {
  ok: boolean;
  error?: string;
  profile?: UserProfile;
  transaction?: CoinTransaction;
}

export class DatabaseService {
  private pool: Pool | null = null;
  private usingPostgres = false;
  private localUsers = new Map<string, StoredUserRecord>();
  private userLocks = new Map<string, Promise<void>>();
  private localFilePath: string;

  /**
   * Per-user async mutex to guarantee concurrent purchase/upgrade requests
   * cannot race, double-charge, or create duplicate transactions.
   */
  private async withUserLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.userLocks.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chain = prev.then(() => next);
    this.userLocks.set(userId, chain);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.userLocks.get(userId) === chain) {
        this.userLocks.delete(userId);
      }
    }
  }

  constructor(customLocalPath?: string) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    this.localFilePath = customLocalPath || path.resolve(__dirname, '../../data/local-db.json');
  }

  async init(): Promise<void> {
    if (CONFIG.databaseUrl) {
      try {
        this.pool = new Pool({
          connectionString: CONFIG.databaseUrl,
          connectionTimeoutMillis: 3000
        });
        await this.pool.query('SELECT 1');
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
        await this.pool.query(schemaSql);
        this.usingPostgres = true;
        console.log('[DB] Connected to PostgreSQL with progression & economy schema.');
        return;
      } catch (err) {
        console.warn(
          '[DB] PostgreSQL unavailable, falling back to local JSON storage:',
          (err as Error).message
        );
        this.pool = null;
        this.usingPostgres = false;
      }
    }

    this.loadLocalFile();
    console.log('[DB] Using zero-cost local JSON persistence:', this.localFilePath);
  }

  getMode(): 'postgres' | 'local-json' {
    return this.usingPostgres ? 'postgres' : 'local-json';
  }

  private loadLocalFile(): void {
    try {
      if (fs.existsSync(this.localFilePath)) {
        const raw = fs.readFileSync(this.localFilePath, 'utf-8');
        const parsed = JSON.parse(raw) as Array<
          Partial<StoredUserRecord> & { id: string; username: string; passwordHash: string }
        >;
        for (const u of parsed) {
          this.localUsers.set(u.id, hydrateRecord(u));
        }
      }
    } catch (err) {
      console.warn('[DB] Could not load local JSON db, starting fresh:', (err as Error).message);
    }
  }

  private saveLocalFile(): void {
    let tmpPath: string | null = null;
    try {
      const dir = path.dirname(this.localFilePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const data = JSON.stringify(Array.from(this.localUsers.values()));
      tmpPath = `${this.localFilePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, data, 'utf-8');
      try {
        fs.renameSync(tmpPath, this.localFilePath);
        tmpPath = null;
      } catch (renameErr) {
        const code = (renameErr as NodeJS.ErrnoException).code;
        if (code === 'EPERM' || code === 'EBUSY') {
          // Windows fallback when another handle briefly locks target file
          fs.writeFileSync(this.localFilePath, data, 'utf-8');
        } else {
          throw renameErr;
        }
      }
    } catch (err) {
      console.warn('[DB] Failed to save local JSON db:', (err as Error).message);
    } finally {
      if (tmpPath && fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  }

  private pushTransaction(
    user: StoredUserRecord,
    amount: number,
    type: CoinTransactionType,
    referenceId: string,
    description: string
  ): CoinTransaction {
    const tx: CoinTransaction = {
      id: crypto.randomUUID(),
      userId: user.id,
      amount,
      balanceAfter: user.coins,
      type,
      referenceId,
      description,
      createdAt: new Date().toISOString()
    };
    user.transactions.unshift(tx);
    if (user.transactions.length > 100) user.transactions.pop();
    return tx;
  }

  async findByUsername(username: string): Promise<StoredUserRecord | null> {
    const normalized = username.trim().toLowerCase();
    if (this.usingPostgres && this.pool) {
      const res = await this.pool.query(
        'SELECT id FROM users WHERE LOWER(username) = $1 LIMIT 1',
        [normalized]
      );
      if (!res.rows[0]) return null;
      return this.findById(String(res.rows[0].id));
    }
    for (const u of this.localUsers.values()) {
      if (u.username.toLowerCase() === normalized) return u;
    }
    return null;
  }

  async findById(id: string): Promise<StoredUserRecord | null> {
    if (this.usingPostgres && this.pool) {
      const uRes = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
      if (!uRes.rows[0]) return null;
      return this.loadPostgresFullUser(uRes.rows[0]);
    }
    return this.localUsers.get(id) ?? null;
  }

  private async loadPostgresFullUser(row: Record<string, unknown>): Promise<StoredUserRecord> {
    const pool = this.pool!;
    const userId = String(row.id);

    const [
      statsRes,
      progRes,
      walletRes,
      ownedRes,
      upgRes,
      masteryRes,
      chRes,
      achRes,
      txRes,
      histRes,
      charOwnedRes,
      charUpgRes,
      charUnlockedCosRes,
      charEqCosRes,
      charMasteryRes,
      charChRes,
      unlockedAttRes
    ] = await Promise.all([
      pool.query('SELECT * FROM player_statistics WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM player_progression WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM player_wallets WHERE user_id = $1', [userId]),
      pool.query('SELECT weapon_id FROM purchased_weapons WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM weapon_upgrades WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM weapon_mastery WHERE user_id = $1', [userId]),
      pool.query('SELECT challenge_id FROM weapon_challenges WHERE user_id = $1', [userId]),
      pool.query('SELECT achievement_id FROM player_achievements WHERE user_id = $1', [userId]),
      pool.query(
        'SELECT * FROM coin_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25',
        [userId]
      ),
      pool.query(
        `SELECT mr.match_id, m.mode, m.map_id, mr.kills, mr.deaths, mr.headshots, mr.assists,
                  mr.is_mvp, mr.coins_earned, mr.xp_earned, mr.breakdown_json, mr.created_at
           FROM match_rewards mr
           JOIN match_results m ON m.match_id = mr.match_id
           WHERE mr.user_id = $1
           ORDER BY mr.created_at DESC LIMIT 20`,
        [userId]
      ),
      pool.query('SELECT character_id FROM player_characters WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM character_upgrades WHERE user_id = $1', [userId]),
      pool.query('SELECT cosmetic_id FROM player_unlocked_cosmetics WHERE user_id = $1', [userId]),
      pool.query('SELECT character_id, slot, cosmetic_id FROM player_character_cosmetics WHERE user_id = $1', [userId]),
      pool.query('SELECT * FROM character_mastery WHERE user_id = $1', [userId]),
      pool.query('SELECT challenge_id FROM character_challenges WHERE user_id = $1', [userId]),
      pool.query('SELECT attachment_id FROM player_unlocked_attachments WHERE user_id = $1', [userId])
    ]);

    const st = statsRes.rows[0] || {};
    const pr = progRes.rows[0] || {};
    const wl = walletRes.rows[0] || {};

    const weaponUpgrades: Partial<Record<WeaponId, WeaponUpgradeState>> = {};
    const unlockedAttachments = new Set<string>();
    const unlockedSkins = new Set<string>(['default']);
    for (const u of upgRes.rows) {
      const wid = String(u.weapon_id) as WeaponId;
      const atts = (u.attachments_json || {}) as Partial<Record<AttachmentSlot, string>>;
      for (const a of Object.values(atts)) if (a) unlockedAttachments.add(a);
      if (u.skin_id) unlockedSkins.add(String(u.skin_id));
      weaponUpgrades[wid] = {
        level: Number(u.upgrade_level || 1),
        equippedAttachments: atts,
        equippedSkinId: String(u.skin_id || 'default')
      };
    }

    for (const a of unlockedAttRes.rows) {
      if (a.attachment_id) unlockedAttachments.add(String(a.attachment_id));
    }

    const characterUpgrades: Partial<Record<string, CharacterUpgradeState>> = {};
    for (const cu of charUpgRes.rows) {
      const cid = String(cu.character_id);
      characterUpgrades[cid] = {
        armor: Number(cu.armor_level || 1),
        movement: Number(cu.movement_level || 1),
        stamina: Number(cu.stamina_level || 1),
        recovery: Number(cu.recovery_level || 1),
        tacticalHandling: Number(cu.handling_level || 1),
        specialAppearance: Number(cu.appearance_level || 1)
      };
    }

    const characterCosmeticLoadouts: Partial<Record<string, Partial<Record<CharacterCosmeticSlot, string>>>> = {};
    for (const ce of charEqCosRes.rows) {
      const cid = String(ce.character_id);
      const slot = String(ce.slot) as CharacterCosmeticSlot;
      if (!characterCosmeticLoadouts[cid]) characterCosmeticLoadouts[cid] = {};
      characterCosmeticLoadouts[cid]![slot] = String(ce.cosmetic_id);
    }

    const characterMastery: Partial<Record<string, CharacterMasteryEntry>> = {};
    for (const cm of charMasteryRes.rows) {
      const cid = String(cm.character_id);
      characterMastery[cid] = {
        characterId: cid,
        xp: Number(cm.character_xp || 0),
        level: Number(cm.character_level || 1),
        matchesPlayed: Number(cm.matches_played || 0),
        kills: Number(cm.kills || 0),
        headshots: Number(cm.headshots || 0),
        wins: Number(cm.wins || 0)
      };
    }

    const weaponMastery: Partial<Record<WeaponId, WeaponMasteryEntry>> = {};
    for (const m of masteryRes.rows) {
      const wid = String(m.weapon_id) as WeaponId;
      weaponMastery[wid] = {
        weaponId: wid,
        kills: Number(m.kills || 0),
        headshots: Number(m.headshots || 0),
        shotsFired: Number(m.shots_fired || 0),
        shotsHit: Number(m.shots_hit || 0),
        matchesPlayed: Number(m.matches_played || 0),
        wins: Number(m.wins || 0),
        xp: Number(m.weapon_xp || 0),
        level: Number(m.weapon_level || 1)
      };
    }

    return hydrateRecord({
      id: userId,
      username: String(row.username),
      passwordHash: String(row.password_hash),
      selectedCharacterId: String(row.selected_character_id || 'vanguard'),
      loadout: (row.loadout_json as WeaponLoadout) || { ...DEFAULT_LOADOUT },
      savedSettings:
        row.saved_settings_json && typeof row.saved_settings_json === 'object'
          ? (row.saved_settings_json as SyncedUserSettings)
          : undefined,
      kills: Number(st.kills ?? row.kills ?? 0),
      deaths: Number(st.deaths ?? row.deaths ?? 0),
      assists: Number(st.assists ?? 0),
      matchesPlayed: Number(st.matches_played ?? row.matches_played ?? 0),
      wins: Number(st.wins ?? row.wins ?? 0),
      losses: Number(st.losses ?? 0),
      mvpAwards: Number(st.mvp_awards ?? 0),
      score: Number(st.score ?? row.score ?? 0),
      headshots: Number(st.headshots ?? row.headshots ?? 0),
      shotsFired: Number(st.shots_fired ?? 0),
      shotsHit: Number(st.shots_hit ?? 0),
      bestKillStreak: Number(st.best_kill_streak ?? 0),
      xp: Number(pr.total_xp ?? row.xp ?? 0),
      coins: wl.balance !== undefined ? Number(wl.balance) : ECONOMY_CONFIG.welcomeBonusCoins,
      totalCoinsEarned: Number(wl.total_earned ?? ECONOMY_CONFIG.welcomeBonusCoins),
      totalCoinsSpent: Number(wl.total_spent ?? 0),
      ownedWeapons: ownedRes.rows.map((r) => String(r.weapon_id) as WeaponId),
      weaponUpgrades,
      unlockedAttachments: Array.from(unlockedAttachments),
      unlockedSkins: Array.from(unlockedSkins),
      weaponMastery,
      claimedChallenges: chRes.rows.map((r) => String(r.challenge_id)),
      ownedCharacters: charOwnedRes.rows.map((r) => String(r.character_id)),
      characterUpgrades,
      unlockedCharacterCosmetics: charUnlockedCosRes.rows.map((r) => String(r.cosmetic_id)),
      characterCosmeticLoadouts,
      characterMastery,
      claimedCharacterChallenges: charChRes.rows.map((r) => String(r.challenge_id)),
      achievements: achRes.rows.map((r) => String(r.achievement_id)),
      transactions: txRes.rows.map((t) => ({
        id: String(t.id),
        userId,
        amount: Number(t.amount),
        balanceAfter: Number(t.balance_after),
        type: String(t.tx_type) as CoinTransactionType,
        referenceId: String(t.reference_id),
        description: String(t.description),
        createdAt: String(t.created_at)
      })),
      matchHistory: histRes.rows.map((h) => ({
        matchId: String(h.match_id),
        mode: String(h.mode) as GameMode,
        mapId: String(h.map_id) as MapId,
        kills: Number(h.kills),
        deaths: Number(h.deaths),
        headshots: Number(h.headshots),
        assists: Number(h.assists),
        score: Number((h.breakdown_json as { score?: number })?.score || 0),
        isWinner: Boolean((h.breakdown_json as { isWinner?: boolean })?.isWinner),
        isMvp: Boolean(h.is_mvp),
        coinsEarned: Number(h.coins_earned),
        xpEarned: Number(h.xp_earned),
        playedAt: String(h.created_at)
      })),
      createdAt: String(row.created_at || new Date().toISOString())
    });
  }

  async createUser(id: string, username: string, passwordHash: string): Promise<StoredUserRecord> {
    const record = hydrateRecord({
      id,
      username,
      passwordHash,
      coins: ECONOMY_CONFIG.welcomeBonusCoins,
      totalCoinsEarned: ECONOMY_CONFIG.welcomeBonusCoins,
      ownedWeapons: ['pistol'],
      loadout: { ...DEFAULT_LOADOUT }
    });
    this.pushTransaction(
      record,
      ECONOMY_CONFIG.welcomeBonusCoins,
      'welcome_bonus',
      `welcome:${id}`,
      'Starter Operation Coins enlistment bonus'
    );

    if (this.usingPostgres && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO users (id, username, password_hash, selected_character_id, loadout_json)
           VALUES ($1, $2, $3, $4, $5)`,
          [record.id, record.username, record.passwordHash, record.selectedCharacterId, JSON.stringify(record.loadout)]
        );
        await client.query(`INSERT INTO player_profiles (user_id, selected_character_id) VALUES ($1, $2)`, [id, record.selectedCharacterId]);
        await client.query(`INSERT INTO player_statistics (user_id) VALUES ($1)`, [id]);
        await client.query(`INSERT INTO player_progression (user_id, level, total_xp, rank_title) VALUES ($1, 1, 0, 'Recruit')`, [id]);
        await client.query(
          `INSERT INTO player_wallets (user_id, balance, total_earned, total_spent) VALUES ($1, $2, $2, 0)`,
          [id, ECONOMY_CONFIG.welcomeBonusCoins]
        );
        await client.query(`INSERT INTO purchased_weapons (user_id, weapon_id) VALUES ($1, 'pistol')`, [id]);
        await client.query(`INSERT INTO equipped_weapons (user_id) VALUES ($1)`, [id]);
        const tx = record.transactions[0];
        await client.query(
          `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [tx.id, id, tx.amount, tx.balanceAfter, tx.type, tx.referenceId, tx.description]
        );
        await client.query('COMMIT');
        return record;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    this.localUsers.set(record.id, record);
    this.saveLocalFile();
    return record;
  }

  async updatePreferences(
    userId: string,
    selectedCharacterId?: string,
    loadout?: WeaponLoadout,
    savedSettings?: SyncedUserSettings
  ): Promise<StoredUserRecord | null> {
    const existing = await this.findById(userId);
    if (!existing) return null;

    const nextChar =
      selectedCharacterId && existing.ownedCharacters.includes(selectedCharacterId)
        ? selectedCharacterId
        : existing.selectedCharacterId;
    let nextLoadout = existing.loadout;
    if (loadout) {
      // Only allow equipping owned weapons!
      const owns = (w: WeaponId) => existing.ownedWeapons.includes(w);
      nextLoadout = {
        primary: owns(loadout.primary) ? loadout.primary : existing.loadout.primary,
        secondary: owns(loadout.secondary) ? loadout.secondary : existing.loadout.secondary,
        tacticalSlot: owns(loadout.tacticalSlot) ? loadout.tacticalSlot : existing.loadout.tacticalSlot
      };
    }

    const nextSettings =
      savedSettings && typeof savedSettings === 'object'
        ? { ...(existing.savedSettings || {}), ...savedSettings }
        : existing.savedSettings;

    if (this.usingPostgres && this.pool) {
      await this.pool.query(
        `UPDATE users SET selected_character_id = $2, loadout_json = $3, saved_settings_json = $4 WHERE id = $1`,
        [userId, nextChar, JSON.stringify(nextLoadout), JSON.stringify(nextSettings || {})]
      );
      await this.pool.query(
        `INSERT INTO equipped_weapons (user_id, primary_weapon, secondary_weapon, tactical_weapon, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           primary_weapon = EXCLUDED.primary_weapon,
           secondary_weapon = EXCLUDED.secondary_weapon,
           tactical_weapon = EXCLUDED.tactical_weapon,
           updated_at = NOW()`,
        [userId, nextLoadout.primary, nextLoadout.secondary, nextLoadout.tacticalSlot]
      );
      return this.findById(userId);
    }

    existing.selectedCharacterId = nextChar;
    existing.loadout = nextLoadout;
    if (savedSettings && typeof savedSettings === 'object') {
      existing.savedSettings = { ...(existing.savedSettings || {}), ...savedSettings };
    }
    this.localUsers.set(userId, existing);
    this.saveLocalFile();
    return existing;
  }

  // ==================== ATOMIC ECONOMY OPERATIONS ====================

  async purchaseWeapon(userId: string, weaponId: WeaponId): Promise<EconomyOpResult> {
    return this.withUserLock(userId, () => this.purchaseWeaponUnlocked(userId, weaponId));
  }

  private async purchaseWeaponUnlocked(userId: string, weaponId: WeaponId): Promise<EconomyOpResult> {
    const weapon = WEAPONS[weaponId];
    if (!weapon) return { ok: false, error: 'Invalid weapon.' };

    const user = await this.findById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };

    if (user.ownedWeapons.includes(weaponId)) {
      return { ok: false, error: 'You already own this weapon.' };
    }

    const prog = computeProgressionFromTotalXp(user.xp);
    if (prog.level < weapon.unlockLevel) {
      return {
        ok: false,
        error: `Requires Player Level ${weapon.unlockLevel} (Current: Level ${prog.level}).`
      };
    }

    if (user.coins < weapon.priceCoins) {
      return {
        ok: false,
        error: `Insufficient Operation Coins. Need ${weapon.priceCoins} OC, you have ${user.coins} OC.`
      };
    }

    user.coins -= weapon.priceCoins;
    user.totalCoinsSpent += weapon.priceCoins;
    user.ownedWeapons.push(weaponId);
    if (!user.weaponUpgrades[weaponId]) {
      user.weaponUpgrades[weaponId] = { level: 1, equippedAttachments: {}, equippedSkinId: 'default' };
    }
    const tx = this.pushTransaction(
      user,
      -weapon.priceCoins,
      'weapon_purchase',
      `weapon:${weaponId}`,
      `Purchased ${weapon.name}`
    );

    if (this.usingPostgres && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const upd = await client.query(
          `UPDATE player_wallets SET balance = balance - $2, total_spent = total_spent + $2, updated_at = NOW()
           WHERE user_id = $1 AND balance >= $2 RETURNING balance`,
          [userId, weapon.priceCoins]
        );
        if (upd.rowCount === 0) {
          await client.query('ROLLBACK');
          return { ok: false, error: 'Insufficient Operation Coins.' };
        }
        await client.query(
          `INSERT INTO purchased_weapons (user_id, weapon_id) VALUES ($1, $2)`,
          [userId, weaponId]
        );
        await client.query(
          `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [tx.id, userId, tx.amount, Number(upd.rows[0].balance), tx.type, tx.referenceId, tx.description]
        );
        await client.query('COMMIT');
        const fresh = await this.findById(userId);
        return { ok: true, profile: toPublicProfile(fresh!), transaction: tx };
      } catch (err) {
        await client.query('ROLLBACK');
        return { ok: false, error: (err as Error).message };
      } finally {
        client.release();
      }
    }

    this.localUsers.set(userId, user);
    this.saveLocalFile();
    return { ok: true, profile: toPublicProfile(user), transaction: tx };
  }

  async upgradeWeapon(userId: string, weaponId: WeaponId): Promise<EconomyOpResult> {
    return this.withUserLock(userId, () => this.upgradeWeaponUnlocked(userId, weaponId));
  }

  private async upgradeWeaponUnlocked(userId: string, weaponId: WeaponId): Promise<EconomyOpResult> {
    const weapon = WEAPONS[weaponId];
    if (!weapon) return { ok: false, error: 'Invalid weapon.' };

    const user = await this.findById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };
    if (!user.ownedWeapons.includes(weaponId)) {
      return { ok: false, error: 'You must purchase this weapon before upgrading it.' };
    }

    const current = user.weaponUpgrades[weaponId] || {
      level: 1,
      equippedAttachments: {},
      equippedSkinId: 'default'
    };

    if (current.level >= ECONOMY_CONFIG.maxUpgradeLevel) {
      return { ok: false, error: 'Weapon is already at maximum upgrade level.' };
    }

    const nextLevel = current.level + 1;
    const cost = ECONOMY_CONFIG.upgradeCosts[nextLevel] ?? 1000;
    if (user.coins < cost) {
      return {
        ok: false,
        error: `Insufficient Operation Coins. Level ${nextLevel} costs ${cost} OC (Balance: ${user.coins} OC).`
      };
    }

    user.coins -= cost;
    user.totalCoinsSpent += cost;
    current.level = nextLevel;
    user.weaponUpgrades[weaponId] = current;

    const tx = this.pushTransaction(
      user,
      -cost,
      'weapon_upgrade',
      `upgrade:${weaponId}:L${nextLevel}`,
      `Upgraded ${weapon.name} to Level ${nextLevel}`
    );

    if (this.usingPostgres && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const upd = await client.query(
          `UPDATE player_wallets SET balance = balance - $2, total_spent = total_spent + $2, updated_at = NOW()
           WHERE user_id = $1 AND balance >= $2 RETURNING balance`,
          [userId, cost]
        );
        if (upd.rowCount === 0) {
          await client.query('ROLLBACK');
          return { ok: false, error: 'Insufficient Operation Coins.' };
        }
        await client.query(
          `INSERT INTO weapon_upgrades (user_id, weapon_id, upgrade_level, attachments_json, skin_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, weapon_id) DO UPDATE SET upgrade_level = EXCLUDED.upgrade_level`,
          [userId, weaponId, nextLevel, JSON.stringify(current.equippedAttachments), current.equippedSkinId]
        );
        await client.query(
          `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [tx.id, userId, tx.amount, Number(upd.rows[0].balance), tx.type, tx.referenceId, tx.description]
        );
        await client.query('COMMIT');
        const fresh = await this.findById(userId);
        return { ok: true, profile: toPublicProfile(fresh!), transaction: tx };
      } catch (err) {
        await client.query('ROLLBACK');
        return { ok: false, error: (err as Error).message };
      } finally {
        client.release();
      }
    }

    this.localUsers.set(userId, user);
    this.saveLocalFile();
    return { ok: true, profile: toPublicProfile(user), transaction: tx };
  }

  async unlockAndEquipAttachment(
    userId: string,
    weaponId: WeaponId,
    attachmentId: string,
    equip: boolean
  ): Promise<EconomyOpResult> {
    return this.withUserLock(userId, () =>
      this.unlockAndEquipAttachmentUnlocked(userId, weaponId, attachmentId, equip)
    );
  }

  private async unlockAndEquipAttachmentUnlocked(
    userId: string,
    weaponId: WeaponId,
    attachmentId: string,
    equip: boolean
  ): Promise<EconomyOpResult> {
    const att = ATTACHMENT_MAP[attachmentId];
    if (!att) return { ok: false, error: 'Invalid attachment.' };

    const user = await this.findById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };
    if (!user.ownedWeapons.includes(weaponId)) {
      return { ok: false, error: 'You do not own this weapon.' };
    }

    let tx: CoinTransaction | undefined;
    if (!user.unlockedAttachments.includes(attachmentId)) {
      if (user.coins < att.priceCoins) {
        return { ok: false, error: `Insufficient coins. Need ${att.priceCoins} OC.` };
      }
      user.coins -= att.priceCoins;
      user.totalCoinsSpent += att.priceCoins;
      user.unlockedAttachments.push(attachmentId);
      tx = this.pushTransaction(
        user,
        -att.priceCoins,
        'attachment_purchase',
        `att:${attachmentId}`,
        `Unlocked ${att.name}`
      );
    }

    const upg = user.weaponUpgrades[weaponId] || {
      level: 1,
      equippedAttachments: {},
      equippedSkinId: 'default'
    };
    if (equip) {
      upg.equippedAttachments[att.slot] = attachmentId;
    } else if (upg.equippedAttachments[att.slot] === attachmentId) {
      delete upg.equippedAttachments[att.slot];
    }
    user.weaponUpgrades[weaponId] = upg;

    if (this.usingPostgres && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        if (tx) {
          await client.query(
            `UPDATE player_wallets SET balance = balance - $2, total_spent = total_spent + $2 WHERE user_id = $1 AND balance >= $2`,
            [userId, att.priceCoins]
          );
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [tx.id, userId, tx.amount, user.coins, tx.type, tx.referenceId, tx.description]
          );
        }
        await client.query(
          `INSERT INTO weapon_upgrades (user_id, weapon_id, upgrade_level, attachments_json, skin_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, weapon_id) DO UPDATE SET attachments_json = EXCLUDED.attachments_json`,
          [userId, weaponId, upg.level, JSON.stringify(upg.equippedAttachments), upg.equippedSkinId]
        );
        await client.query('COMMIT');
        const fresh = await this.findById(userId);
        return { ok: true, profile: toPublicProfile(fresh!), transaction: tx };
      } catch (err) {
        await client.query('ROLLBACK');
        return { ok: false, error: (err as Error).message };
      } finally {
        client.release();
      }
    }

    this.localUsers.set(userId, user);
    this.saveLocalFile();
    return { ok: true, profile: toPublicProfile(user), transaction: tx };
  }

  async unlockAndEquipSkin(userId: string, weaponId: WeaponId, skinId: string): Promise<EconomyOpResult> {
    return this.withUserLock(userId, () => this.unlockAndEquipSkinUnlocked(userId, weaponId, skinId));
  }

  private async unlockAndEquipSkinUnlocked(userId: string, weaponId: WeaponId, skinId: string): Promise<EconomyOpResult> {
    const skin = SKIN_MAP[skinId];
    if (!skin) return { ok: false, error: 'Invalid skin.' };

    const user = await this.findById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };
    if (!user.ownedWeapons.includes(weaponId)) {
      return { ok: false, error: 'You do not own this weapon.' };
    }

    let tx: CoinTransaction | undefined;
    if (!user.unlockedSkins.includes(skinId)) {
      const prog = computeProgressionFromTotalXp(user.xp);
      if (prog.level < skin.unlockLevel) {
        return { ok: false, error: `Requires Player Level ${skin.unlockLevel}.` };
      }
      if (user.coins < skin.priceCoins) {
        return { ok: false, error: `Insufficient coins. Need ${skin.priceCoins} OC.` };
      }
      user.coins -= skin.priceCoins;
      user.totalCoinsSpent += skin.priceCoins;
      user.unlockedSkins.push(skinId);
      tx = this.pushTransaction(
        user,
        -skin.priceCoins,
        'skin_purchase',
        `skin:${skinId}`,
        `Unlocked ${skin.name} cosmetic skin`
      );
    }

    const upg = user.weaponUpgrades[weaponId] || {
      level: 1,
      equippedAttachments: {},
      equippedSkinId: 'default'
    };
    upg.equippedSkinId = skinId;
    user.weaponUpgrades[weaponId] = upg;

    if (!this.usingPostgres) {
      this.localUsers.set(userId, user);
      this.saveLocalFile();
    } else if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        if (tx) {
          const wRes = await client.query(
            `UPDATE player_wallets SET balance = balance + $2, total_spent = total_spent - $2
             WHERE user_id = $1 AND balance + $2 >= 0`,
            [userId, tx.amount]
          );
          if (wRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return { ok: false, error: 'Insufficient coins.' };
          }
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [tx.id, userId, tx.amount, user.coins, tx.type, tx.referenceId, tx.description]
          );
        }
        await client.query(
          `INSERT INTO weapon_upgrades (user_id, weapon_id, upgrade_level, attachments_json, skin_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, weapon_id) DO UPDATE SET skin_id = EXCLUDED.skin_id`,
          [userId, weaponId, upg.level, JSON.stringify(upg.equippedAttachments), skinId]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        return { ok: false, error: (err as Error).message };
      } finally {
        client.release();
      }
    }

    return { ok: true, profile: toPublicProfile(user), transaction: tx };
  }

  async claimChallenge(userId: string, challengeId: string): Promise<EconomyOpResult> {
    return this.withUserLock(userId, () => this.claimChallengeUnlocked(userId, challengeId));
  }

  private async claimChallengeUnlocked(userId: string, challengeId: string): Promise<EconomyOpResult> {
    const ch = WEAPON_CHALLENGES.find((c) => c.id === challengeId);
    if (!ch) return { ok: false, error: 'Challenge not found.' };

    const user = await this.findById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };
    if (user.claimedChallenges.includes(challengeId)) {
      return { ok: false, error: 'Challenge reward already claimed.' };
    }

    const progress = this.getChallengeProgressValue(user, ch.id);
    if (progress < ch.target) {
      return { ok: false, error: `Challenge incomplete (${progress}/${ch.target}).` };
    }

    user.claimedChallenges.push(challengeId);
    if (!user.achievements.includes(ch.badgeLabel)) {
      user.achievements.push(ch.badgeLabel);
    }
    user.coins += ch.rewardCoins;
    user.totalCoinsEarned += ch.rewardCoins;
    user.xp += ch.rewardXp;

    const tx = this.pushTransaction(
      user,
      ch.rewardCoins,
      'challenge_reward',
      `challenge:${challengeId}`,
      `Completed challenge: ${ch.title}`
    );

    if (!this.usingPostgres) {
      this.localUsers.set(userId, user);
      this.saveLocalFile();
    } else if (this.pool) {
      const prog = computeProgressionFromTotalXp(user.xp);
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO weapon_challenges (user_id, challenge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, challengeId]
        );
        await client.query(
          `INSERT INTO player_achievements (user_id, achievement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, ch.badgeLabel]
        );
        await client.query(
          `UPDATE player_wallets SET balance = $2, total_earned = $3, updated_at = NOW() WHERE user_id = $1`,
          [userId, user.coins, user.totalCoinsEarned]
        );
        await client.query(
          `UPDATE player_progression SET level = $2, total_xp = $3, rank_title = $4, updated_at = NOW() WHERE user_id = $1`,
          [userId, prog.level, user.xp, prog.rank]
        );
        await client.query(`UPDATE users SET xp = $2 WHERE id = $1`, [userId, user.xp]);
        await client.query(
          `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [tx.id, userId, tx.amount, tx.balanceAfter, tx.type, tx.referenceId, tx.description]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    return { ok: true, profile: toPublicProfile(user), transaction: tx };
  }

  getChallengeProgressValue(user: StoredUserRecord, challengeId: string): number {
    const ch = WEAPON_CHALLENGES.find((c) => c.id === challengeId);
    if (!ch) return 0;
    if (ch.weaponId) {
      const m = user.weaponMastery[ch.weaponId];
      if (!m) return 0;
      if (ch.metric === 'kills') return m.kills;
      if (ch.metric === 'headshots') return m.headshots;
      if (ch.metric === 'wins') return m.wins;
      return 0;
    }
    if (ch.metric === 'kills') return user.kills;
    if (ch.metric === 'headshots') return user.headshots;
    if (ch.metric === 'wins') return user.wins;
    if (ch.metric === 'best_streak') return user.bestKillStreak;
    return 0;
  }

  /**
   * Idempotently applies authoritative match rewards, weapon mastery, level milestones,
   * and match history for a verified online match. Prevents double rewards!
   */
  // ==================== CHARACTER SHOP, UPGRADES, COSMETICS & MASTERY ====================

  async purchaseCharacter(userId: string, characterId: string): Promise<EconomyOpResult> {
    return this.withUserLock(userId, async () => {
      const char = CHARACTER_MAP[characterId];
      if (!char) return { ok: false, error: 'Invalid character.' };

      const user = await this.findById(userId);
      if (!user) return { ok: false, error: 'Account not found.' };

      if (user.ownedCharacters.includes(characterId)) {
        return { ok: false, error: 'You already own this character.' };
      }

      if (user.coins < char.priceCoins) {
        return {
          ok: false,
          error: `Insufficient Operation Coins. Need ${char.priceCoins} OC (Balance: ${user.coins} OC).`
        };
      }

      user.coins -= char.priceCoins;
      user.totalCoinsSpent += char.priceCoins;
      user.ownedCharacters.push(characterId);
      if (!user.characterUpgrades[characterId]) {
        user.characterUpgrades[characterId] = { ...DEFAULT_CHARACTER_UPGRADES };
      }

      const tx = this.pushTransaction(
        user,
        -char.priceCoins,
        'character_purchase',
        `char:${characterId}`,
        `Purchased Character: ${char.title} (${char.callsign})`
      );

      if (this.usingPostgres && this.pool) {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          const upd = await client.query(
            `UPDATE player_wallets SET balance = balance - $2, total_spent = total_spent + $2, updated_at = NOW()
             WHERE user_id = $1 AND balance >= $2 RETURNING balance`,
            [userId, char.priceCoins]
          );
          if (upd.rowCount === 0) {
            await client.query('ROLLBACK');
            return { ok: false, error: 'Insufficient Operation Coins.' };
          }
          await client.query(
            `INSERT INTO player_characters (user_id, character_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, characterId]
          );
          await client.query(
            `INSERT INTO character_transactions (id, user_id, character_id, tx_type, amount, balance_after, details)
             VALUES ($1, $2, $3, 'character_purchase', $4, $5, $6)`,
            [tx.id, userId, characterId, tx.amount, Number(upd.rows[0].balance), tx.description]
          );
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [tx.id, userId, tx.amount, Number(upd.rows[0].balance), tx.type, tx.referenceId, tx.description]
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          return { ok: false, error: (err as Error).message };
        } finally {
          client.release();
        }
      } else {
        this.localUsers.set(userId, user);
        this.saveLocalFile();
      }

      return { ok: true, profile: toPublicProfile(user), transaction: tx };
    });
  }

  async equipCharacter(userId: string, characterId: string): Promise<EconomyOpResult> {
    return this.withUserLock(userId, async () => {
      const char = CHARACTER_MAP[characterId];
      if (!char) return { ok: false, error: 'Invalid character.' };

      const user = await this.findById(userId);
      if (!user) return { ok: false, error: 'Account not found.' };

      if (!user.ownedCharacters.includes(characterId)) {
        return { ok: false, error: 'Locked character cannot be equipped. Purchase it first.' };
      }

      user.selectedCharacterId = characterId;
      if (this.usingPostgres && this.pool) {
        await this.pool.query(`UPDATE users SET selected_character_id = $2 WHERE id = $1`, [userId, characterId]);
        await this.pool.query(
          `UPDATE player_characters SET equipped = (character_id = $2) WHERE user_id = $1`,
          [userId, characterId]
        );
      } else {
        this.localUsers.set(userId, user);
        this.saveLocalFile();
      }

      return { ok: true, profile: toPublicProfile(user) };
    });
  }

  async upgradeCharacterCategory(
    userId: string,
    characterId: string,
    category: CharacterUpgradeCategory
  ): Promise<EconomyOpResult> {
    return this.withUserLock(userId, async () => {
      const char = CHARACTER_MAP[characterId];
      if (!char) return { ok: false, error: 'Invalid character.' };

      const validCategories: CharacterUpgradeCategory[] = [
        'armor',
        'movement',
        'stamina',
        'recovery',
        'tacticalHandling',
        'specialAppearance'
      ];
      if (!validCategories.includes(category)) {
        return { ok: false, error: 'Invalid upgrade category.' };
      }

      const user = await this.findById(userId);
      if (!user) return { ok: false, error: 'Account not found.' };
      if (!user.ownedCharacters.includes(characterId)) {
        return { ok: false, error: 'You must own this character before upgrading it.' };
      }

      const upg: CharacterUpgradeState = {
        ...DEFAULT_CHARACTER_UPGRADES,
        ...(user.characterUpgrades[characterId] || {})
      };

      const curLevel = upg[category];
      if (curLevel >= CHARACTER_MAX_UPGRADE_LEVEL) {
        return { ok: false, error: 'Upgrade is already at MAX LEVEL (Level 5).' };
      }

      const nextLevel = curLevel + 1;
      const cost = CHARACTER_UPGRADE_COSTS[nextLevel] ?? 1000;
      if (user.coins < cost) {
        return {
          ok: false,
          error: `Insufficient Operation Coins. Level ${nextLevel} costs ${cost} OC (Balance: ${user.coins} OC).`
        };
      }

      user.coins -= cost;
      user.totalCoinsSpent += cost;
      upg[category] = nextLevel;
      user.characterUpgrades[characterId] = upg;

      const tx = this.pushTransaction(
        user,
        -cost,
        'character_upgrade',
        `char_upg:${characterId}:${category}:L${nextLevel}`,
        `Upgraded ${char.callsign} ${category} to Level ${nextLevel}`
      );

      if (this.usingPostgres && this.pool) {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          const upd = await client.query(
            `UPDATE player_wallets SET balance = balance - $2, total_spent = total_spent + $2, updated_at = NOW()
             WHERE user_id = $1 AND balance >= $2 RETURNING balance`,
            [userId, cost]
          );
          if (upd.rowCount === 0) {
            await client.query('ROLLBACK');
            return { ok: false, error: 'Insufficient Operation Coins.' };
          }
          await client.query(
            `INSERT INTO character_upgrades (user_id, character_id, armor_level, movement_level, stamina_level, recovery_level, handling_level, appearance_level, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
             ON CONFLICT (user_id, character_id) DO UPDATE SET
               armor_level = EXCLUDED.armor_level,
               movement_level = EXCLUDED.movement_level,
               stamina_level = EXCLUDED.stamina_level,
               recovery_level = EXCLUDED.recovery_level,
               handling_level = EXCLUDED.handling_level,
               appearance_level = EXCLUDED.appearance_level,
               updated_at = NOW()`,
            [
              userId,
              characterId,
              upg.armor,
              upg.movement,
              upg.stamina,
              upg.recovery,
              upg.tacticalHandling,
              upg.specialAppearance
            ]
          );
          await client.query(
            `INSERT INTO character_transactions (id, user_id, character_id, tx_type, amount, balance_after, details)
             VALUES ($1, $2, $3, 'character_upgrade', $4, $5, $6)`,
            [tx.id, userId, characterId, tx.amount, Number(upd.rows[0].balance), tx.description]
          );
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [tx.id, userId, tx.amount, Number(upd.rows[0].balance), tx.type, tx.referenceId, tx.description]
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          return { ok: false, error: (err as Error).message };
        } finally {
          client.release();
        }
      } else {
        this.localUsers.set(userId, user);
        this.saveLocalFile();
      }

      return { ok: true, profile: toPublicProfile(user), transaction: tx };
    });
  }

  async unlockAndEquipCharacterCosmetic(
    userId: string,
    characterId: string,
    cosmeticId: string,
    equip: boolean
  ): Promise<EconomyOpResult> {
    return this.withUserLock(userId, async () => {
      const char = CHARACTER_MAP[characterId];
      if (!char) return { ok: false, error: 'Invalid character.' };
      const item = CHARACTER_COSMETIC_MAP[cosmeticId];
      if (!item) return { ok: false, error: 'Invalid cosmetic item.' };

      const user = await this.findById(userId);
      if (!user) return { ok: false, error: 'Account not found.' };
      if (!user.ownedCharacters.includes(characterId)) {
        return { ok: false, error: 'You must own this character before customizing it.' };
      }

      let tx: CoinTransaction | undefined;
      if (!user.unlockedCharacterCosmetics.includes(cosmeticId)) {
        const charLevel = user.characterMastery[characterId]?.level ?? 1;
        if (item.unlockCharacterLevel && charLevel < item.unlockCharacterLevel) {
          return {
            ok: false,
            error: `Requires Character Mastery Level ${item.unlockCharacterLevel} (Current: Level ${charLevel}).`
          };
        }
        if (user.coins < item.priceCoins) {
          return {
            ok: false,
            error: `Insufficient Operation Coins. Need ${item.priceCoins} OC (Balance: ${user.coins} OC).`
          };
        }
        user.coins -= item.priceCoins;
        user.totalCoinsSpent += item.priceCoins;
        user.unlockedCharacterCosmetics.push(cosmeticId);
        tx = this.pushTransaction(
          user,
          -item.priceCoins,
          'character_cosmetic_purchase',
          `char_cos:${cosmeticId}`,
          `Unlocked cosmetic: ${item.name}`
        );
      }

      const loadout = { ...(user.characterCosmeticLoadouts[characterId] || {}) };
      if (equip) {
        loadout[item.slot] = cosmeticId;
      } else if (loadout[item.slot] === cosmeticId) {
        delete loadout[item.slot];
      }
      user.characterCosmeticLoadouts[characterId] = loadout;

      if (!this.usingPostgres) {
        this.localUsers.set(userId, user);
        this.saveLocalFile();
      } else if (this.pool) {
        if (equip) {
          await this.pool.query(
            `INSERT INTO player_character_cosmetics (user_id, character_id, slot, cosmetic_id, equipped_at)
             VALUES ($1, $2, $3, $4, NOW())
             ON CONFLICT (user_id, character_id, slot) DO UPDATE SET cosmetic_id = EXCLUDED.cosmetic_id, equipped_at = NOW()`,
            [userId, characterId, item.slot, cosmeticId]
          );
        } else {
          await this.pool.query(
            `DELETE FROM player_character_cosmetics WHERE user_id = $1 AND character_id = $2 AND slot = $3`,
            [userId, characterId, item.slot]
          );
        }
      }

      return { ok: true, profile: toPublicProfile(user), transaction: tx };
    });
  }

  getCharacterChallengeProgressValue(user: StoredUserRecord, challengeId: string): number {
    const ch = CHARACTER_CHALLENGES.find((c) => c.id === challengeId);
    if (!ch) return 0;
    if (ch.characterId) {
      const m = user.characterMastery[ch.characterId];
      if (!m) return 0;
      if (ch.metric === 'kills') return m.kills;
      if (ch.metric === 'headshots') return m.headshots;
      if (ch.metric === 'wins') return m.wins;
      return m.matchesPlayed;
    }
    const all = Object.values(user.characterMastery).filter(Boolean) as CharacterMasteryEntry[];
    if (ch.metric === 'kills') return all.reduce((s, m) => s + m.kills, 0);
    if (ch.metric === 'headshots') return all.reduce((s, m) => s + m.headshots, 0);
    if (ch.metric === 'wins') return all.reduce((s, m) => s + m.wins, 0);
    return all.reduce((s, m) => s + m.matchesPlayed, 0);
  }

  async claimCharacterChallenge(userId: string, challengeId: string): Promise<EconomyOpResult> {
    return this.withUserLock(userId, async () => {
      const ch = CHARACTER_CHALLENGES.find((c) => c.id === challengeId);
      if (!ch) return { ok: false, error: 'Character challenge not found.' };

      const user = await this.findById(userId);
      if (!user) return { ok: false, error: 'Account not found.' };
      if (user.claimedCharacterChallenges.includes(challengeId)) {
        return { ok: false, error: 'Character challenge already claimed.' };
      }

      const progress = this.getCharacterChallengeProgressValue(user, challengeId);
      if (progress < ch.target) {
        return { ok: false, error: `Challenge incomplete (${progress}/${ch.target}).` };
      }

      user.claimedCharacterChallenges.push(challengeId);
      if (!user.achievements.includes(ch.badgeLabel)) {
        user.achievements.push(ch.badgeLabel);
      }
      user.coins += ch.rewardCoins;
      user.totalCoinsEarned += ch.rewardCoins;

      const targetCharId = ch.characterId || user.selectedCharacterId || 'vanguard';
      const cm: CharacterMasteryEntry = user.characterMastery[targetCharId] || {
        characterId: targetCharId,
        xp: 0,
        level: 1,
        matchesPlayed: 0,
        kills: 0,
        headshots: 0,
        wins: 0
      };
      cm.xp += ch.rewardCharacterXp;
      cm.level = computeCharacterLevelFromXp(cm.xp).level;
      user.characterMastery[targetCharId] = cm;

      const tx = this.pushTransaction(
        user,
        ch.rewardCoins,
        'character_challenge_reward',
        `char_ch:${challengeId}`,
        `Completed character challenge: ${ch.title}`
      );

      if (!this.usingPostgres) {
        this.localUsers.set(userId, user);
        this.saveLocalFile();
      } else if (this.pool) {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `INSERT INTO character_challenges (user_id, challenge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, challengeId]
          );
          await client.query(
            `INSERT INTO player_achievements (user_id, achievement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, ch.badgeLabel]
          );
          await client.query(
            `UPDATE player_wallets SET balance = $2, total_earned = $3, updated_at = NOW() WHERE user_id = $1`,
            [userId, user.coins, user.totalCoinsEarned]
          );
          await client.query(
            `INSERT INTO character_mastery (user_id, character_id, character_xp, character_level, matches_played, kills, headshots, wins, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
             ON CONFLICT (user_id, character_id) DO UPDATE SET
               character_xp = EXCLUDED.character_xp,
               character_level = EXCLUDED.character_level,
               updated_at = NOW()`,
            [userId, targetCharId, cm.xp, cm.level, cm.matchesPlayed, cm.kills, cm.headshots, cm.wins]
          );
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [tx.id, userId, tx.amount, tx.balanceAfter, tx.type, tx.referenceId, tx.description]
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      }
      return { ok: true, profile: toPublicProfile(user), transaction: tx };
    });
  }

  async recordAuthoritativeMatchReward(params: {
    userId: string;
    characterId?: string;
    mode: GameMode;
    mapId: MapId;
    score: number;
    shotsFired: number;
    shotsHit: number;
    bestStreak: number;
    weaponStats: Partial<
      Record<WeaponId, { kills: number; headshots: number; shotsFired: number; shotsHit: number }>
    >;
    reward: MatchRewardBreakdown;
  }): Promise<{ applied: boolean; profile?: UserProfile }> {
    return this.withUserLock(params.userId, async () => {
      const user = await this.findById(params.userId);
    if (!user) return { applied: false };

    const idempotencyKey = `${params.reward.matchId}:${params.userId}`;
    if (user.processedRewardKeys.includes(idempotencyKey)) {
      return { applied: false, profile: toPublicProfile(user) };
    }
    user.processedRewardKeys.push(idempotencyKey);
    if (user.processedRewardKeys.length > 200) user.processedRewardKeys.shift();

    const beforeProg = computeProgressionFromTotalXp(user.xp);

    // Update career stats
    user.kills += params.reward.kills;
    user.deaths += params.reward.deaths;
    user.assists += params.reward.assists;
    user.headshots += params.reward.headshots;
    user.score += params.score;
    user.shotsFired += params.shotsFired;
    user.shotsHit += params.shotsHit;
    user.bestKillStreak = Math.max(user.bestKillStreak, params.bestStreak);
    user.matchesPlayed += 1;
    if (params.reward.isWinner) user.wins += 1;
    else user.losses += 1;
    if (params.reward.isMvp) user.mvpAwards += 1;

    // Apply XP & Match Coins
    user.xp += params.reward.totalXp;
    user.coins += params.reward.totalCoins;
    user.totalCoinsEarned += params.reward.totalCoins;

    this.pushTransaction(
      user,
      params.reward.totalCoins,
      'match_reward',
      params.reward.rewardId,
      `Match ${params.mode.toUpperCase()} (${params.reward.kills}K/${params.reward.deaths}D${params.reward.isMvp ? ' • MVP 1.5x' : ''})`
    );

    // Apply level milestone coin bonuses if leveled up
    const afterProg = computeProgressionFromTotalXp(user.xp);
    if (afterProg.level > beforeProg.level) {
      for (const m of LEVEL_MILESTONES) {
        if (m.level > beforeProg.level && m.level <= afterProg.level && m.rewardCoins > 0) {
          user.coins += m.rewardCoins;
          user.totalCoinsEarned += m.rewardCoins;
          this.pushTransaction(
            user,
            m.rewardCoins,
            'level_milestone',
            `milestone:L${m.level}`,
            `Level ${m.level} Milestone Bonus: ${m.unlockLabel}`
          );
        }
      }
    }

    // Update Weapon Mastery per weapon used
    for (const [widKey, ws] of Object.entries(params.weaponStats)) {
      if (!ws) continue;
      const wid = widKey as WeaponId;
      const cur: WeaponMasteryEntry = user.weaponMastery[wid] || {
        weaponId: wid,
        kills: 0,
        headshots: 0,
        shotsFired: 0,
        shotsHit: 0,
        matchesPlayed: 0,
        wins: 0,
        xp: 0,
        level: 1
      };
      cur.kills += ws.kills;
      cur.headshots += ws.headshots;
      cur.shotsFired += ws.shotsFired;
      cur.shotsHit += ws.shotsHit;
      cur.matchesPlayed += 1;
      if (params.reward.isWinner) cur.wins += 1;
      cur.xp += ws.kills * 100 + ws.headshots * 50 + 25;
      cur.level = computeWeaponLevelFromXp(cur.xp);
      user.weaponMastery[wid] = cur;
    }

    // Update separate Character Mastery XP (independent from Player XP, Weapon XP, and OC)
    const playedCharId = params.characterId || user.selectedCharacterId || 'vanguard';
    const cMastery: CharacterMasteryEntry = user.characterMastery[playedCharId] || {
      characterId: playedCharId,
      xp: 0,
      level: 1,
      matchesPlayed: 0,
      kills: 0,
      headshots: 0,
      wins: 0
    };
    const charNormalKills = Math.max(0, params.reward.kills - params.reward.headshots);
    const charXpGain =
      CHARACTER_MASTERY_XP_RULES.matchParticipation +
      charNormalKills * CHARACTER_MASTERY_XP_RULES.normalKill +
      params.reward.headshots * CHARACTER_MASTERY_XP_RULES.headshot +
      (params.reward.isWinner ? CHARACTER_MASTERY_XP_RULES.victory : 0);
    cMastery.matchesPlayed += 1;
    cMastery.kills += params.reward.kills;
    cMastery.headshots += params.reward.headshots;
    if (params.reward.isWinner) cMastery.wins += 1;
    cMastery.xp += charXpGain;
    cMastery.level = computeCharacterLevelFromXp(cMastery.xp).level;
    user.characterMastery[playedCharId] = cMastery;

    // Add to Match History
    user.matchHistory.unshift({
      matchId: params.reward.matchId,
      mode: params.mode,
      mapId: params.mapId,
      kills: params.reward.kills,
      deaths: params.reward.deaths,
      headshots: params.reward.headshots,
      assists: params.reward.assists,
      score: params.score,
      isWinner: params.reward.isWinner,
      isMvp: params.reward.isMvp,
      coinsEarned: params.reward.totalCoins,
      xpEarned: params.reward.totalXp,
      playedAt: new Date().toISOString()
    });
    if (user.matchHistory.length > 30) user.matchHistory.pop();

    if (!this.usingPostgres) {
      this.localUsers.set(params.userId, user);
      this.saveLocalFile();
    } else if (this.pool) {
      // Persist to PostgreSQL tables atomically
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO match_results (match_id, room_id, mode, map_id, winner_team, mvp_player_id)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (match_id) DO NOTHING`,
          [params.reward.matchId, 'room', params.mode, params.mapId, null, params.reward.isMvp ? params.userId : null]
        );
        const ins = await client.query(
          `INSERT INTO match_rewards (reward_id, match_id, user_id, kills, deaths, headshots, assists, is_mvp, coins_earned, xp_earned, breakdown_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (match_id, user_id) DO NOTHING`,
          [
            params.reward.rewardId,
            params.reward.matchId,
            params.userId,
            params.reward.kills,
            params.reward.deaths,
            params.reward.headshots,
            params.reward.assists,
            params.reward.isMvp,
            params.reward.totalCoins,
            params.reward.totalXp,
            JSON.stringify({ score: params.score, isWinner: params.reward.isWinner })
          ]
        );
        if (ins.rowCount === 0) {
          await client.query('ROLLBACK');
          return { applied: false };
        }
        await client.query(
          `UPDATE player_wallets SET balance = $2, total_earned = $3, updated_at = NOW() WHERE user_id = $1`,
          [params.userId, user.coins, user.totalCoinsEarned]
        );
        await client.query(
          `UPDATE player_progression SET level = $2, total_xp = $3, rank_title = $4, updated_at = NOW() WHERE user_id = $1`,
          [params.userId, afterProg.level, user.xp, afterProg.rank]
        );
        await client.query(
          `UPDATE users SET kills = $2, deaths = $3, score = $4, headshots = $5, wins = $6, matches_played = $7, xp = $8 WHERE id = $1`,
          [params.userId, user.kills, user.deaths, user.score, user.headshots, user.wins, user.matchesPlayed, user.xp]
        );
        await client.query(
          `UPDATE player_statistics SET
             kills = $2, deaths = $3, assists = $4, headshots = $5, wins = $6, losses = $7,
             mvp_awards = $8, matches_played = $9, score = $10, shots_fired = $11, shots_hit = $12,
             best_kill_streak = $13
           WHERE user_id = $1`,
          [
            params.userId,
            user.kills,
            user.deaths,
            user.assists,
            user.headshots,
            user.wins,
            user.losses,
            user.mvpAwards,
            user.matchesPlayed,
            user.score,
            user.shotsFired,
            user.shotsHit,
            user.bestKillStreak
          ]
        );
        await client.query(
          `INSERT INTO character_mastery (user_id, character_id, character_xp, character_level, matches_played, kills, headshots, wins, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
           ON CONFLICT (user_id, character_id) DO UPDATE SET
             character_xp = EXCLUDED.character_xp,
             character_level = EXCLUDED.character_level,
             matches_played = EXCLUDED.matches_played,
             kills = EXCLUDED.kills,
             headshots = EXCLUDED.headshots,
             wins = EXCLUDED.wins,
             updated_at = NOW()`,
          [
            params.userId,
            playedCharId,
            cMastery.xp,
            cMastery.level,
            cMastery.matchesPlayed,
            cMastery.kills,
            cMastery.headshots,
            cMastery.wins
          ]
        );
        for (const wid of Object.keys(params.weaponStats) as WeaponId[]) {
          const wm = user.weaponMastery[wid];
          if (!wm) continue;
          await client.query(
            `INSERT INTO weapon_mastery (user_id, weapon_id, kills, headshots, shots_fired, shots_hit, matches_played, wins, weapon_xp, weapon_level)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (user_id, weapon_id) DO UPDATE SET
               kills = EXCLUDED.kills,
               headshots = EXCLUDED.headshots,
               shots_fired = EXCLUDED.shots_fired,
               shots_hit = EXCLUDED.shots_hit,
               matches_played = EXCLUDED.matches_played,
               wins = EXCLUDED.wins,
               weapon_xp = EXCLUDED.weapon_xp,
               weapon_level = EXCLUDED.weapon_level`,
            [params.userId, wid, wm.kills, wm.headshots, wm.shotsFired, wm.shotsHit, wm.matchesPlayed, wm.wins, wm.xp, wm.level]
          );
        }
        const latestTx = user.transactions[0];
        if (latestTx && latestTx.referenceId === `match:${params.reward.matchId}`) {
          await client.query(
            `INSERT INTO coin_transactions (id, user_id, amount, balance_after, tx_type, reference_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
            [latestTx.id, params.userId, latestTx.amount, latestTx.balanceAfter, latestTx.type, latestTx.referenceId, latestTx.description]
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        console.error('[DB] Failed to persist PG match reward:', err);
      } finally {
        client.release();
      }
    }

      return { applied: true, profile: toPublicProfile(user) };
    });
  }

  async getLeaderboard(limit = 20): Promise<LeaderboardEntry[]> {
    let records: StoredUserRecord[];
    if (this.usingPostgres && this.pool) {
      const res = await this.pool.query(
        'SELECT id FROM users ORDER BY score DESC, kills DESC LIMIT $1',
        [limit]
      );
      const loaded = await Promise.all(res.rows.map((r) => this.findById(String(r.id))));
      records = loaded.filter(Boolean) as StoredUserRecord[];
    } else {
      records = Array.from(this.localUsers.values())
        .sort((a, b) => b.score - a.score || b.kills - a.kills)
        .slice(0, limit);
    }

    return records.map((r, i) => ({
      rank: i + 1,
      username: r.username,
      level: computeProgressionFromTotalXp(r.xp).level,
      kills: r.kills,
      deaths: r.deaths,
      wins: r.wins,
      mvpAwards: r.mvpAwards,
      score: r.score,
      kdRatio: r.deaths === 0 ? r.kills : Number((r.kills / r.deaths).toFixed(2))
    }));
  }
}
