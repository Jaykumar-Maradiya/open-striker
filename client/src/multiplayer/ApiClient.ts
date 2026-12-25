import type {
  ChallengeProgress,
  CharacterChallengeProgress,
  CharacterUpgradeCategory,
  CoinTransaction,
  EconomyCatalog,
  LeaderboardEntry,
  SyncedUserSettings,
  UserProfile,
  WeaponId,
  WeaponLoadout
} from '@operation-strike/shared';

const API_BASE =
  (import.meta.env.VITE_SERVER_URL as string | undefined)
    ? `${import.meta.env.VITE_SERVER_URL}/api`
    : '/api';

export class ApiClient {
  async register(username: string, password: string): Promise<{ token: string; profile: UserProfile }> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');
    return data;
  }

  async login(username: string, password: string): Promise<{ token: string; profile: UserProfile }> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    return data;
  }

  async getProfile(token: string): Promise<UserProfile> {
    const res = await fetch(`${API_BASE}/profile`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || 'Failed to load profile') as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return data.profile;
  }

  async savePreferences(
    token: string,
    selectedCharacterId?: string,
    loadout?: WeaponLoadout,
    savedSettings?: SyncedUserSettings
  ): Promise<UserProfile> {
    const res = await fetch(`${API_BASE}/profile/preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ selectedCharacterId, loadout, savedSettings })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save preferences');
    return data.profile;
  }

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const res = await fetch(`${API_BASE}/leaderboard`);
    const data = await res.json();
    if (!res.ok) return [];
    return data.leaderboard || [];
  }

  // ==================== ECONOMY & GUNSMITH API ====================

  async getEconomyCatalog(): Promise<EconomyCatalog> {
    const res = await fetch(`${API_BASE}/economy/catalog`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load catalog');
    return data;
  }

  async getChallenges(token: string): Promise<ChallengeProgress[]> {
    const res = await fetch(`${API_BASE}/economy/challenges`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) return [];
    return data.challenges || [];
  }

  async purchaseWeapon(
    token: string,
    weaponId: WeaponId
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/weapons/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ weaponId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Purchase failed');
    return data;
  }

  async upgradeWeapon(
    token: string,
    weaponId: WeaponId
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/weapons/upgrade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ weaponId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upgrade failed');
    return data;
  }

  async equipWeaponSlot(
    token: string,
    slot: keyof WeaponLoadout,
    weaponId: WeaponId
  ): Promise<UserProfile> {
    const res = await fetch(`${API_BASE}/economy/weapons/equip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ slot, weaponId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to equip weapon');
    return data.profile;
  }

  async toggleAttachment(
    token: string,
    weaponId: WeaponId,
    attachmentId: string,
    equip: boolean
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/attachments/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ weaponId, attachmentId, equip })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Attachment update failed');
    return data;
  }

  async equipSkin(
    token: string,
    weaponId: WeaponId,
    skinId: string
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/skins/equip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ weaponId, skinId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Skin update failed');
    return data;
  }

  async claimChallenge(
    token: string,
    challengeId: string
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/challenges/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ challengeId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim challenge');
    return data;
  }

  // ==================== CHARACTER SHOP, UPGRADES & COSMETICS API ====================

  async getCharacterChallenges(token: string): Promise<CharacterChallengeProgress[]> {
    const res = await fetch(`${API_BASE}/economy/characters/challenges`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) return [];
    return data.challenges || [];
  }

  async purchaseCharacter(
    token: string,
    characterId: string
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/characters/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ characterId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Character purchase failed');
    return data;
  }

  async equipCharacter(token: string, characterId: string): Promise<UserProfile> {
    const res = await fetch(`${API_BASE}/economy/characters/equip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ characterId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to equip character');
    return data.profile;
  }

  async upgradeCharacter(
    token: string,
    characterId: string,
    category: CharacterUpgradeCategory
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/characters/upgrade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ characterId, category })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Character upgrade failed');
    return data;
  }

  async toggleCharacterCosmetic(
    token: string,
    characterId: string,
    cosmeticId: string,
    equip: boolean
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/characters/cosmetics/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ characterId, cosmeticId, equip })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cosmetic update failed');
    return data;
  }

  async claimCharacterChallenge(
    token: string,
    challengeId: string
  ): Promise<{ profile: UserProfile; transaction?: CoinTransaction }> {
    const res = await fetch(`${API_BASE}/economy/characters/challenges/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ challengeId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim character challenge');
    return data;
  }
}
