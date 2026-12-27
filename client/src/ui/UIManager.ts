import {
  ATTACHMENTS,
  CHARACTERS,
  CHARACTER_CHALLENGES,
  CHARACTER_COSMETICS,
  CHARACTER_COSMETIC_SLOTS,
  CHARACTER_MAX_UPGRADE_LEVEL,
  CHARACTER_UPGRADE_COSTS,
  CHARACTER_UPGRADE_LABELS,
  DEFAULT_CHARACTER_UPGRADES,
  ECONOMY_CONFIG,
  LEVEL_MILESTONES,
  MAP_LIST,
  MAPS,
  WEAPON_CHALLENGES,
  WEAPON_LIST,
  WEAPON_SKINS,
  WEAPONS,
  computeCharacterLevelFromXp,
  computeEffectiveCharacterStats,
  computeEffectiveWeaponStats,
  getCharacterById,
  type ChallengeProgress,
  type CharacterChallengeProgress,
  type CharacterCosmeticSlot,
  type CharacterRarity,
  type CharacterUpgradeCategory,
  type CharacterUpgradeState,
  type GameMode,
  type LeaderboardEntry,
  type LocalHostInfo,
  type MapId,
  type MatchSummary,
  type NetworkScope,
  type RoomConfig,
  type RoomStateSnapshot,
  type RoomSummary,
  type Team,
  type UserProfile,
  type WeaponClass,
  type WeaponId,
  type WeaponUpgradeState
} from '@operation-strike/shared';
import type { DeviceCapabilityProfile } from '../core/DeviceCapability.js';
import type { PerformanceSnapshot } from '../core/PerformanceMonitor.js';
import type { ApiClient } from '../multiplayer/ApiClient.js';
import {
  discoverLocalHosts,
  generateQrDataUrl,
  normalizeHostUrl,
  probeLocalHost,
  type DiscoveredLocalHost
} from '../multiplayer/LocalDiscovery.js';
import type { SettingsStore } from '../state/SettingsStore.js';
import { SettingsPanel } from './SettingsPanel.js';
import type { BotDifficulty } from '../ai/BotManager.js';

export type MenuTab =
  | 'play'
  | 'multiplayer'
  | 'practice'
  | 'characters'
  | 'shop'
  | 'gunsmith'
  | 'mastery'
  | 'loadout'
  | 'settings'
  | 'profile';

type MpScreen =
  | 'hub'
  | 'online_hub'
  | 'online_create'
  | 'online_join'
  | 'online_invite'
  | 'local_hub'
  | 'local_host'
  | 'local_find'
  | 'local_ip';

export interface UIActions {
  onStartPractice: (mapId: MapId, botCount: number, difficulty?: BotDifficulty) => void;
  onQuickMatch: (mode: GameMode, mapId?: MapId) => void;
  onCreateOnlineRoom: (config: Partial<RoomConfig>) => void;
  onJoinOnlineRoom: (roomId: string, inviteCode?: string) => void;
  onJoinOnlineByCode: (code: string) => void;
  onRefreshOnlineRooms: () => void;
  onHostLocalGame: (hostUrl: string, config: Partial<RoomConfig>) => void;
  onJoinLocalHost: (hostUrl: string, roomIdOrCode: string, isCode: boolean) => void;
  onLobbyReady: (ready: boolean) => void;
  onLobbyTeam: (team: Team) => void;
  onLobbySelectCharacter: (characterId: string) => void;
  onLobbyUpdateConfig: (partial: Partial<RoomConfig>) => void;
  onLobbyKick: (playerId: string) => void;
  onLobbyStartMatch: () => void;
  onHostEndMatch: () => void;
  onPreviewCharacter: (
    characterId: string,
    cosmetics?: Partial<Record<CharacterCosmeticSlot, string>>,
    appearanceTier?: number
  ) => void;
  onRotatePreview: (deltaRad: number) => void;
  onZoomPreview: (deltaZoom: number) => void;
  onResetPreview: () => void;
  onTogglePreviewPose: () => void;
  onPreviewWeapon: (weaponId: WeaponId, upgradeState?: WeaponUpgradeState) => void;
  onClearWeaponPreview: () => void;
  onResumeMatch: () => void;
  onLeaveMatch: () => void;
  onRematch: () => void;
  onPlayClickSound: () => void;
  getDeviceProfile: () => DeviceCapabilityProfile;
  getPerfSnapshot: () => PerformanceSnapshot;
  onOpenMobileHudEditor: (targetProfile?: 'mobile' | 'tablet') => void;
}

export class UIManager {
  private root: HTMLElement;
  private store: SettingsStore;
  private api: ApiClient;
  private actions: UIActions;

  private activeTab: MenuTab = 'play';
  private mpScreen: MpScreen = 'hub';
  private selectedMap: MapId = 'military_base';
  private selectedMode: GameMode = 'tdm';
  private practiceBots = 5;
  private practiceDifficulty: BotDifficulty = 'veteran';

  private onlineRooms: RoomSummary[] = [];
  private serverOnline = false;
  private connectedScope: NetworkScope = 'online';
  private connectedUrl = '';

  // Local LAN state
  private localHostUrlInput = 'http://localhost:3002';
  private localJoinIpInput = '';
  private localJoinCodeInput = '';
  private onlineJoinCodeInput = '';
  private discoveredHosts: DiscoveredLocalHost[] = [];
  private scanningLocal = false;
  private localProbeStatus: { text: string; ok: boolean } | null = null;
  private localHostInfo: LocalHostInfo | null = null;
  private localHostForm: {
    name: string;
    mapId: MapId;
    mode: GameMode;
    maxPlayers: number;
    timeLimitSeconds: number;
    scoreLimit: number;
    friendlyFire: boolean;
    fillWithBots: boolean;
  } = {
    name: '',
    mapId: 'military_base',
    mode: 'tdm',
    maxPlayers: 8,
    timeLimitSeconds: 300,
    scoreLimit: 25,
    friendlyFire: false,
    fillWithBots: false
  };

  // Lobby state
  private lobbySnapshot: RoomStateSnapshot | null = null;
  private lobbyLocalPlayerId = '';
  private lobbyQrDataUrl = '';
  private lobbyQrForUrl = '';
  private lobbyRenderKey = '';
  private lanAddresses: string[] = [];

  // Profile / Economy / Character Shop / Modals
  private profile: UserProfile | null = null;
  private challenges: ChallengeProgress[] = [];
  private characterChallenges: CharacterChallengeProgress[] = [];
  private leaderboard: LeaderboardEntry[] = [];
  private shopFilter: 'all' | WeaponClass = 'all';
  private selectedShopWeapon: WeaponId = 'assault_rifle';
  private selectedGunsmithWeapon: WeaponId = 'pistol';
  private pendingPurchaseWeapon: WeaponId | null = null;
  // Character Shop state
  private charSubView: 'shop' | 'upgrades' | 'cosmetics' | 'mastery' = 'shop';
  private charFilter: 'all' | 'owned' | CharacterRarity = 'all';
  private selectedShopChar = 'vanguard';
  private pendingPurchaseChar: string | null = null;
  private pendingUpgradeCat: CharacterUpgradeCategory | null = null;
  private charCosmeticSlotFilter: 'all' | CharacterCosmeticSlot = 'all';
  private matchLocalPlayerId = '';
  private statusMessage: { text: string; ok: boolean } | null = null;
  private menuVisible = true;
  private mobileNavOpen = false;
  private paused = false;
  private pausedAsHost = false;
  private pausedSettingsOpen = false;
  private loadingMessage: string | null = null;
  private charDragCleanup: (() => void) | null = null;
  private matchSummary: MatchSummary | null = null;
  private settingsPanel: SettingsPanel;
  private lastRenderedViewKey = '';
  private tiltBound = false;

  private isFullscreen(): boolean {
    return Boolean(document.fullscreenElement);
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  constructor(
    container: HTMLElement,
    store: SettingsStore,
    api: ApiClient,
    actions: UIActions
  ) {
    this.root = container;
    this.store = store;
    this.api = api;
    this.actions = actions;
    this.settingsPanel = new SettingsPanel(
      this.store,
      () => this.actions.getDeviceProfile(),
      () => this.actions.getPerfSnapshot(),
      (targetProfile?: 'mobile' | 'tablet') => this.actions.onOpenMobileHudEditor(targetProfile),
      () => this.syncPrefsToServer(),
      (msg) => this.showNotice(msg),
      () => this.render()
    );
    this.loadInitialProfile();
    this.restoreSessionState();
    this.init3DTiltInteractions();
    this.render();
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private restoreSessionState(): void {
    const sess = this.store.getSessionState();
    this.activeTab = sess.activeTab as MenuTab;
    this.mpScreen = sess.mpScreen as MpScreen;
    this.charSubView = sess.charSubView as typeof this.charSubView;
    this.settingsPanel.activeTab = sess.settingsSubTab as typeof this.settingsPanel.activeTab;
    if (sess.selectedMap && MAPS[sess.selectedMap]) this.selectedMap = sess.selectedMap;
    if (sess.selectedMode) this.selectedMode = sess.selectedMode;
    if (typeof sess.practiceBots === 'number') this.practiceBots = sess.practiceBots;
    if (sess.selectedShopChar) this.selectedShopChar = sess.selectedShopChar;
    if (sess.selectedShopWeapon && WEAPONS[sess.selectedShopWeapon]) {
      this.selectedShopWeapon = sess.selectedShopWeapon;
    }
    if (sess.selectedGunsmithWeapon && WEAPONS[sess.selectedGunsmithWeapon]) {
      this.selectedGunsmithWeapon = sess.selectedGunsmithWeapon;
    }
    if (this.store.prefs.token) {
      const cached = this.store.getCachedProfile();
      if (cached) {
        this.profile = cached;
      }
    }
  }

  private persistSessionState(): void {
    this.store.updateSessionState({
      activeTab: this.activeTab,
      mpScreen: this.mpScreen,
      charSubView: this.charSubView,
      settingsSubTab: this.settingsPanel.activeTab,
      selectedMap: this.selectedMap,
      selectedMode: this.selectedMode,
      practiceBots: this.practiceBots,
      selectedShopChar: this.selectedShopChar,
      selectedShopWeapon: this.selectedShopWeapon,
      selectedGunsmithWeapon: this.selectedGunsmithWeapon
    });
  }

  private init3DTiltInteractions(): void {
    if (this.tiltBound) return;
    this.tiltBound = true;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      return;
    }

    const selector = '.tac-card, .mp-mode-card, .preset-card, .reward-tile';
    let activeCard: HTMLElement | null = null;
    let rafId = 0;

    const resetCard = (card: HTMLElement | null): void => {
      if (!card) return;
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
      card.style.removeProperty('--mx');
      card.style.removeProperty('--my');
    };

    this.root.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = (e.target as HTMLElement | null)?.closest(selector) as HTMLElement | null;
      if (activeCard && activeCard !== target) {
        resetCard(activeCard);
      }
      activeCard = target;
      if (!target) return;

      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        const rx = ((0.5 - py) * 7).toFixed(2);
        const ry = ((px - 0.5) * 9).toFixed(2);
        target.style.setProperty('--rx', `${rx}deg`);
        target.style.setProperty('--ry', `${ry}deg`);
        target.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        target.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      });
    });

    this.root.addEventListener('pointerleave', () => {
      if (rafId) cancelAnimationFrame(rafId);
      resetCard(activeCard);
      activeCard = null;
    });
  }

  private onFullscreenChange = (): void => {
    if (this.menuVisible || this.paused) {
      this.render();
    }
  };

  private async loadInitialProfile(): Promise<void> {
    if (this.store.prefs.token) {
      await this.refreshProfileFromServer();
    }
    try {
      this.leaderboard = await this.api.getLeaderboard();
    } catch {
      // ignore if offline
    }
    try {
      const res = await fetch('/api/server/info');
      if (res.ok) {
        const info = (await res.json()) as { lanAddresses?: string[] };
        if (Array.isArray(info.lanAddresses)) {
          this.lanAddresses = info.lanAddresses;
        }
      }
    } catch {
      // ignore if offline
    }
    this.render();
  }

  async refreshProfileFromServer(): Promise<void> {
    if (!this.store.prefs.token) return;
    try {
      this.profile = await this.api.getProfile(this.store.prefs.token);
      this.store.setCachedProfile(this.profile);
      this.store.updatePrefs({
        callsign: this.profile.username,
        selectedCharacterId: this.profile.selectedCharacterId,
        loadout: this.profile.loadout
      });
      this.challenges = await this.api.getChallenges(this.store.prefs.token);
      this.characterChallenges = await this.api.getCharacterChallenges(this.store.prefs.token);
      if (
        this.profile.inventory.ownedWeapons.length > 0 &&
        !this.profile.inventory.ownedWeapons.includes(this.selectedGunsmithWeapon)
      ) {
        this.selectedGunsmithWeapon = this.profile.inventory.ownedWeapons[0];
      }
      this.render();
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        this.profile = null;
        this.store.setCachedProfile(null);
        this.store.updatePrefs({ token: null });
        this.render();
      }
    }
  }

  getActiveWeaponUpgrades(): Partial<Record<WeaponId, WeaponUpgradeState>> {
    return this.profile?.inventory.weaponUpgrades ?? {};
  }

  getCharacterUpgrades(characterId: string): Partial<CharacterUpgradeState> {
    return this.profile?.inventory.characterUpgrades?.[characterId] ?? DEFAULT_CHARACTER_UPGRADES;
  }

  getCharacterCosmetics(characterId: string): Partial<Record<CharacterCosmeticSlot, string>> {
    return this.profile?.inventory.characterCosmeticLoadouts?.[characterId] ?? {};
  }

  getCharacterAppearanceTier(characterId: string): number {
    return this.profile?.inventory.characterUpgrades?.[characterId]?.specialAppearance ?? 1;
  }

  setConnectionStatus(online: boolean, scope: NetworkScope, url: string): void {
    this.serverOnline = online;
    this.connectedScope = scope;
    this.connectedUrl = url;
    if (!this.lobbySnapshot) this.render();
  }

  setLocalHostInfo(info: LocalHostInfo, url: string): void {
    this.localHostInfo = info;
    this.localHostUrlInput = url;
  }

  setRooms(rooms: RoomSummary[], scope: NetworkScope): void {
    if (scope === 'online') {
      this.onlineRooms = rooms;
    }
    if (this.menuVisible && this.activeTab === 'multiplayer' && !this.lobbySnapshot) {
      this.render();
    }
  }

  openOnlineJoinWithCode(code: string): void {
    this.activeTab = 'multiplayer';
    this.mpScreen = 'online_join';
    this.onlineJoinCodeInput = code.toUpperCase();
    this.statusMessage = { text: `Joining room with invitation code ${code.toUpperCase()}...`, ok: true };
    this.render();
  }

  openLocalJoinWithParams(hostUrl: string, code: string): void {
    this.activeTab = 'multiplayer';
    this.mpScreen = 'local_ip';
    this.localJoinIpInput = hostUrl.replace(/^https?:\/\//i, '');
    this.localJoinCodeInput = code.toUpperCase();
    this.statusMessage = { text: `Connecting to Local Host ${hostUrl}...`, ok: true };
    this.render();
  }

  setLobbyState(
    snapshot: RoomStateSnapshot,
    localPlayerId: string,
    localInfo: LocalHostInfo | null,
    serverUrl: string
  ): void {
    const nextKey = JSON.stringify({
      r: snapshot.roomId,
      ph: snapshot.phase,
      h: snapshot.hostId,
      n: snapshot.name,
      m: snapshot.mapId,
      mo: snapshot.mode,
      mp: snapshot.maxPlayers,
      tl: snapshot.timeLimitSeconds,
      sl: snapshot.scoreLimit,
      ff: snapshot.friendlyFire,
      pr: snapshot.isPrivate,
      fb: snapshot.fillWithBots,
      ic: snapshot.inviteCode,
      lp: localPlayerId,
      ip: this.localHostInfo?.addresses?.[0] || this.lanAddresses[0] || '',
      pl: snapshot.players
        .filter((p) => !p.isBot)
        .map((p) => [p.id, p.name, p.team, p.ready, p.connected, p.characterId, p.isHost])
    });

    const shouldRender =
      !this.lobbySnapshot ||
      this.menuVisible ||
      this.paused ||
      this.matchSummary !== null ||
      nextKey !== this.lobbyRenderKey;

    this.lobbyRenderKey = nextKey;
    this.lobbySnapshot = snapshot;
    this.lobbyLocalPlayerId = localPlayerId;
    if (localInfo) this.localHostInfo = localInfo;
    if (serverUrl) this.connectedUrl = serverUrl;
    this.menuVisible = false;
    this.paused = false;
    this.matchSummary = null;

    // Generate offline QR code when in a local lobby
    if (snapshot.scope === 'local') {
      const joinUrl = this.buildInviteLink(snapshot);
      if (joinUrl && joinUrl !== this.lobbyQrForUrl) {
        this.lobbyQrForUrl = joinUrl;
        generateQrDataUrl(joinUrl)
          .then((dataUrl) => {
            this.lobbyQrDataUrl = dataUrl;
            if (this.lobbySnapshot?.roomId === snapshot.roomId) {
              this.render();
            }
          })
          .catch(() => {});
      }
    }

    if (shouldRender) {
      this.render();
    }
  }

  clearLobby(): void {
    this.lobbySnapshot = null;
    this.lobbyQrDataUrl = '';
    this.lobbyQrForUrl = '';
    this.lobbyRenderKey = '';
  }

  showError(msg: string): void {
    this.statusMessage = { text: msg, ok: false };
    this.render();
  }

  showNotice(msg: string): void {
    this.statusMessage = { text: msg, ok: true };
    this.render();
  }

  setMenuVisible(visible: boolean): void {
    this.menuVisible = visible;
    if (visible) {
      this.paused = false;
      this.matchSummary = null;
    }
    this.render();
  }

  setPaused(paused: boolean, isHost = false): void {
    this.paused = paused;
    this.pausedAsHost = isHost;
    this.render();
  }

  showMatchSummary(summary: MatchSummary, localPlayerId = ''): void {
    this.matchSummary = summary;
    this.matchLocalPlayerId = localPlayerId;
    this.render();
  }

  private buildInviteLink(snap: RoomStateSnapshot): string {
    if (snap.scope === 'local') {
      const primaryIp = this.localHostInfo?.addresses?.[0] || this.lanAddresses[0];
      const port = this.localHostInfo?.port || 3002;
      const hostBase = primaryIp
        ? `http://${primaryIp}:${port}`
        : this.connectedUrl || window.location.origin;
      const hostParam = primaryIp ? `${primaryIp}:${port}` : hostBase.replace(/^https?:\/\//i, '');
      return `${hostBase}/?mode=local&host=${encodeURIComponent(hostParam)}&code=${encodeURIComponent(snap.inviteCode)}`;
    }
    let origin = window.location.origin;
    const host = window.location.hostname;
    const primaryLanIp = this.lanAddresses[0];
    if ((host === 'localhost' || host === '127.0.0.1') && primaryLanIp) {
      const portPart = window.location.port ? `:${window.location.port}` : '';
      origin = `${window.location.protocol}//${primaryLanIp}${portPart}`;
    }
    return `${origin}/?mode=online&code=${encodeURIComponent(snap.inviteCode)}`;
  }

  private async copyToClipboard(text: string): Promise<boolean> {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to execCommand fallback
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      ta.style.userSelect = 'text';
      ta.style.webkitUserSelect = 'text';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  setLoading(message: string | null): void {
    this.loadingMessage = message;
    this.render();
  }

  private render(): void {
    this.persistSessionState();
    const prevScroll =
      this.root.querySelector('.lobby-shell')?.scrollTop ??
      this.root.querySelector('.menu-content')?.scrollTop ??
      0;

    if (this.loadingMessage) {
      this.root.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box" style="text-align:center;max-width:420px;">
            <div class="brand-tag">Tactical Combat Command</div>
            <h2 style="margin:8px 0 10px;letter-spacing:2px;">OPERATION <span style="color:var(--amber);">STRIKE</span></h2>
            <p style="margin:0;color:var(--sand);font-size:13px;letter-spacing:1px;">${this.loadingMessage}</p>
          </div>
        </div>
      `;
      return;
    }

    if (this.matchSummary) {
      this.renderMatchSummaryModal();
      return;
    }

    if (this.lobbySnapshot) {
      this.renderLobbyScreen();
      const lobbyEl = this.root.querySelector('.lobby-shell');
      if (lobbyEl && prevScroll > 0) lobbyEl.scrollTop = prevScroll;
      return;
    }

    if (!this.menuVisible) {
      this.lastRenderedViewKey = '';
      if (this.paused) {
        this.renderPauseModal();
      } else {
        this.root.innerHTML = '';
      }
      return;
    }

    const viewKey = `${this.activeTab}:${this.mpScreen}:${this.charSubView}`;
    const shouldAnimateTab = viewKey !== this.lastRenderedViewKey;
    this.lastRenderedViewKey = viewKey;

    const tabs: Array<{ id: MenuTab; label: string }> = [
      { id: 'play', label: 'Play' },
      { id: 'multiplayer', label: 'Multiplayer' },
      { id: 'practice', label: 'Practice' },
      { id: 'shop', label: 'Weapon Shop (12)' },
      { id: 'gunsmith', label: 'Gunsmith & Upgrades' },
      { id: 'mastery', label: 'Mastery & Challenges' },
      { id: 'characters', label: 'Character Shop (15)' },
      { id: 'loadout', label: 'Loadout' },
      { id: 'settings', label: 'Settings' },
      { id: 'profile', label: 'Profile & Wallet' }
    ];

    const xpPct = this.profile
      ? Math.min(100, Math.round((this.profile.currentXp / Math.max(1, this.profile.xpForNextLevel)) * 100))
      : 0;
    const activeTabLabel = tabs.find((t) => t.id === this.activeTab)?.label ?? 'Play';
    const fsLabel = this.isFullscreen() ? 'Exit Fullscreen' : 'Fullscreen';

    this.root.innerHTML = `
      <div class="menu-overlay ${this.mobileNavOpen ? 'nav-open' : ''}">
        <header class="mobile-topbar">
          <div class="mobile-topbar-left">
            <button id="btn-mobile-nav-toggle" class="btn btn-sm" type="button" aria-label="Toggle Menu">☰ Menu</button>
            <div class="mobile-topbar-title">OP <span>STRIKE</span> • ${activeTabLabel}</div>
          </div>
          <div class="mobile-topbar-right">
            ${this.profile ? `<span class="oc-pill" style="font-size:11px;padding:3px 7px;">${this.profile.inventory.coins.toLocaleString()} OC</span>` : ''}
            <button id="btn-fullscreen-topbar" class="btn btn-sm" type="button">${this.isFullscreen() ? '⛶ Exit' : '⛶ Full'}</button>
          </div>
        </header>
        <div id="menu-drawer-backdrop" class="menu-drawer-backdrop"></div>
        <aside class="menu-sidebar">
          <div class="brand-block">
            <div>
              <div class="brand-tag">Tactical Combat Command</div>
              <h1 class="brand-title">OPERATION <span>STRIKE</span></h1>
            </div>
            <button id="btn-sidebar-close" class="btn btn-sm mobile-only-close" type="button" style="display:none;">✕</button>
          </div>
          <div class="sidebar-top-actions">
            <button id="btn-fullscreen-sidebar" class="btn btn-sm" type="button" style="width:100%;">⛶ ${fsLabel}</button>
          </div>
          <nav class="nav-list">
            ${tabs
              .map(
                (t) =>
                  `<button class="nav-btn ${this.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
              )
              .join('')}
          </nav>
          <div class="sidebar-wallet">
            ${
              this.profile
                ? `
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong style="font-size:13px;color:#eaede6;">${this.profile.username}</strong>
                    <span class="oc-pill">${this.profile.inventory.coins.toLocaleString()} OC</span>
                  </div>
                  <div style="font-size:11px;color:#c8b07a;">LVL ${this.profile.level} • ${this.profile.rank}</div>
                  <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${xpPct}%"></div></div>
                  <div style="font-size:10px;color:#9aa396;display:flex;justify-content:space-between;">
                    <span>${this.profile.currentXp} / ${this.profile.xpForNextLevel} XP</span>
                    <span>${xpPct}%</span>
                  </div>
                `
                : `
                  <div style="font-size:11px;color:#c8b07a;letter-spacing:1px;">GUEST OPERATOR</div>
                  <div style="font-size:12px;color:#9aa396;">Sign in via Profile to earn <strong>Operation Coins (OC)</strong>, XP & unlock weapons.</div>
                `
            }
          </div>
          <div class="server-status">
            <span class="status-dot ${this.serverOnline ? 'online' : ''}"></span>
            <span>${
              this.serverOnline
                ? this.connectedScope === 'local'
                  ? 'LOCAL LAN HOST CONNECTED'
                  : 'ONLINE SERVER CONNECTED'
                : 'OFFLINE / PRACTICE READY'
            }</span>
          </div>
        </aside>
        <main class="menu-content ${shouldAnimateTab ? 'tab-enter' : ''}">
          ${this.statusMessage ? `<div class="alert-msg ${this.statusMessage.ok ? 'ok' : ''}">${this.statusMessage.text}</div>` : ''}
          ${this.renderTabContent()}
        </main>
      </div>
    `;

    this.bindMenuEvents();
    if (!shouldAnimateTab && prevScroll > 0) {
      const contentEl = this.root.querySelector('.menu-content');
      if (contentEl) contentEl.scrollTop = prevScroll;
    }
  }

  private renderTabContent(): string {
    switch (this.activeTab) {
      case 'play':
        return this.renderPlayTab();
      case 'multiplayer':
        return this.renderMultiplayerTab();
      case 'practice':
        return this.renderPracticeTab();
      case 'characters':
        return this.renderCharactersTab();
      case 'shop':
        return this.renderShopTab();
      case 'gunsmith':
        return this.renderGunsmithTab();
      case 'mastery':
        return this.renderMasteryTab();
      case 'loadout':
        return this.renderLoadoutTab();
      case 'settings':
        return this.renderSettingsTab();
      case 'profile':
        return this.renderProfileTab();
    }
  }

  private renderPlayTab(): string {
    const activeChar =
      CHARACTERS.find((c) => c.id === this.store.prefs.selectedCharacterId) || CHARACTERS[0];
    const lastMatch = this.store.getSessionState().lastMatch;
    const continueBanner = lastMatch
      ? `
        <div class="panel" style="border-color:rgba(230,162,60,0.65);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:11px;letter-spacing:1.4px;color:var(--amber);font-weight:800;">CONTINUE LAST SESSION</div>
            <div style="font-size:14px;color:#eef1ea;margin-top:2px;">
              ${
                lastMatch.type === 'practice'
                  ? `AI Practice • ${MAPS[lastMatch.mapId]?.name ?? lastMatch.mapId} • ${lastMatch.botCount} Bots`
                  : `${lastMatch.scope === 'local' ? 'Local LAN' : 'Online'} Match • ${MAPS[lastMatch.mapId]?.name ?? lastMatch.mapId}${lastMatch.inviteCode ? ` • Code: ${lastMatch.inviteCode}` : ''}`
              }
            </div>
          </div>
          <div class="btn-row">
            <button id="btn-continue-match" class="btn btn-primary" type="button">Continue</button>
            <button id="btn-dismiss-continue" class="btn btn-sm" type="button">Dismiss</button>
          </div>
        </div>
      `
      : '';
    return `
      <div class="section-header">
        <h2>Deploy to Combat</h2>
        <p>Operator: ${this.store.prefs.callsign} • ${activeChar.callsign} • ${WEAPONS[this.store.prefs.loadout.primary].name}</p>
      </div>
      ${continueBanner}

      <div class="panel">
        <div class="btn-row" style="margin-bottom:14px;">
          <button class="btn ${this.selectedMode === 'tdm' ? 'btn-primary' : ''}" data-mode="tdm">Team Deathmatch</button>
          <button class="btn ${this.selectedMode === 'ffa' ? 'btn-primary' : ''}" data-mode="ffa">Free For All</button>
          <button class="btn ${this.selectedMode === 'domination' ? 'btn-primary' : ''}" data-mode="domination">Domination</button>
          <button class="btn ${this.selectedMode === 'practice' ? 'btn-primary' : ''}" data-mode="practice">AI Practice</button>
        </div>

        <div class="grid-4">
          ${MAP_LIST.map(
            (m) => `
              <div class="tac-card ${this.selectedMap === m.id ? 'selected' : ''}" data-map="${m.id}">
                <div class="sub">${m.subtitle}</div>
                <h3>${m.name}</h3>
                <p class="desc">${m.description}</p>
              </div>
            `
          ).join('')}
        </div>

        <div class="btn-row" style="margin-top:18px;">
          <button id="btn-deploy-now" class="btn btn-primary">Deploy Now</button>
          <button id="btn-quick-online-mp" class="btn">Online Multiplayer</button>
          <button id="btn-quick-local-mp" class="btn">Local Wi-Fi / Hotspot</button>
          <button id="btn-quick-practice" class="btn">Practice vs AI Bots</button>
        </div>
      </div>

      <div class="panel">
        <strong style="letter-spacing:1.5px;color:#c8b07a;font-size:13px;">TACTICAL CONTROLS BRIEFING</strong>
        <p style="margin:8px 0 0;color:#9aa396;font-size:13px;line-height:1.6;">
          <strong>Desktop:</strong> WASD Move • Shift Sprint • Space Jump • C Crouch • Mouse Aim • LMB Fire • RMB ADS • R Reload • 1/2/3 Weapons • <strong>V Switch FPS/TPS Camera</strong> • Tab Scoreboard • Esc Pause.<br/>
          <strong>Mobile:</strong> Left Virtual Joystick • Right Touch-Drag Look • On-Screen Fire, ADS, Reload, Jump, Crouch & FPS/TPS Switch.
        </p>
      </div>
    `;
  }

  // ==================== MULTIPLAYER HUB / ONLINE / LOCAL ====================

  private renderMultiplayerTab(): string {
    if (this.mpScreen === 'hub') {
      return `
        <div class="section-header">
          <h2>Multiplayer Command</h2>
          <p>Choose Online Private Rooms or Local Wi-Fi / Hotspot LAN</p>
        </div>

        <div class="mp-mode-grid">
          <div class="mp-mode-card">
            <span class="badge">GLOBAL NETWORK</span>
            <h3>Online Multiplayer</h3>
            <p style="color:#9aa396;font-size:13px;line-height:1.5;margin:0;">
              Play with friends anywhere over the internet. Create private invite-only rooms, share invitation codes or direct join links, configure maps and rules in the lobby, or join public matches.
            </p>
            <div class="btn-row" style="margin-top:auto;padding-top:10px;">
              <button id="mp-open-online" class="btn btn-primary" style="width:100%;">ONLINE MULTIPLAYER</button>
            </div>
          </div>

          <div class="mp-mode-card">
            <span class="badge">WI-FI / MOBILE HOTSPOT • NO INTERNET NEEDED</span>
            <h3>Local Multiplayer</h3>
            <p style="color:#9aa396;font-size:13px;line-height:1.5;margin:0;">
              Play with friends on the same Wi-Fi network or mobile hotspot. One computer runs the local LAN host server; friends join using the local IP address or by scanning the offline QR code.
            </p>
            <div class="btn-row" style="margin-top:auto;padding-top:10px;">
              <button id="mp-open-local" class="btn btn-primary" style="width:100%;">LOCAL MULTIPLAYER</button>
            </div>
          </div>
        </div>

        <div class="btn-row">
          <button id="mp-back-play" class="btn">BACK</button>
        </div>
      `;
    }

    if (
      this.mpScreen === 'online_hub' ||
      this.mpScreen === 'online_create' ||
      this.mpScreen === 'online_join' ||
      this.mpScreen === 'online_invite'
    ) {
      return this.renderOnlineScreens();
    }

    return this.renderLocalScreens();
  }

  private renderOnlineScreens(): string {
    const nav = `
      <div class="section-header">
        <h2>Online Multiplayer</h2>
        <p>Private Rooms, Invite Codes & Authoritative Server</p>
      </div>
      <div class="mp-subnav">
        <button class="btn ${this.mpScreen === 'online_create' ? 'btn-primary' : ''}" data-mpscreen="online_create">CREATE PRIVATE ROOM</button>
        <button class="btn ${this.mpScreen === 'online_join' ? 'btn-primary' : ''}" data-mpscreen="online_join">JOIN WITH INVITE CODE</button>
        <button class="btn ${this.mpScreen === 'online_invite' ? 'btn-primary' : ''}" data-mpscreen="online_invite">INVITE FRIEND</button>
        <button class="btn ${this.mpScreen === 'online_hub' ? 'btn-primary' : ''}" data-mpscreen="online_hub">PUBLIC ROOMS (${this.onlineRooms.length})</button>
        <button class="btn" data-mpscreen="hub">BACK</button>
      </div>
    `;

    if (this.mpScreen === 'online_create') {
      return `
        ${nav}
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:14px;">CONFIGURE ONLINE ROOM</strong>
          <div class="grid-2">
            <div>
              <div class="form-row">
                <label for="oc-name">Room Name</label>
                <input id="oc-name" class="input" value="${this.store.prefs.callsign}'s Squad" maxlength="24" />
              </div>
              <div class="form-row">
                <label for="oc-map">Battlefield Map</label>
                <select id="oc-map" class="input">
                  ${MAP_LIST.map((m) => `<option value="${m.id}">${m.name} (${m.subtitle})</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label for="oc-mode">Game Mode</label>
                <select id="oc-mode" class="input">
                  <option value="tdm">Team Deathmatch</option>
                  <option value="ffa">Free For All</option>
                  <option value="domination">Domination</option>
                </select>
              </div>
              <div class="form-row">
                <label for="oc-max">Maximum Players</label>
                <select id="oc-max" class="input">
                  <option value="4">4 Players</option>
                  <option value="6">6 Players</option>
                  <option value="8">8 Players</option>
                  <option value="10" selected>10 Players</option>
                  <option value="12">12 Players</option>
                </select>
              </div>
            </div>
            <div>
              <div class="form-row">
                <label for="oc-duration">Match Duration</label>
                <select id="oc-duration" class="input">
                  <option value="180">3 Minutes</option>
                  <option value="300" selected>5 Minutes</option>
                  <option value="600">10 Minutes</option>
                  <option value="900">15 Minutes</option>
                </select>
              </div>
              <div class="form-row">
                <label for="oc-score">Score Limit</label>
                <select id="oc-score" class="input">
                  <option value="15">15 Eliminations</option>
                  <option value="25">25 Eliminations</option>
                  <option value="30" selected>30 Eliminations</option>
                  <option value="50">50 Eliminations</option>
                </select>
              </div>
              <div class="form-row">
                <label for="oj-name"><input id="oc-private" type="checkbox" checked /> Private / Invite-Only Room (Hidden from public list)</label>
              </div>
              <div class="form-row">
                <label><input id="oc-ff" type="checkbox" /> Friendly Fire ON</label>
              </div>
              <div class="form-row">
                <label><input id="oc-bots" type="checkbox" /> Fill open slots with AI Bots</label>
              </div>
            </div>
          </div>
          <div class="btn-row" style="margin-top:10px;">
            <button id="btn-oc-create" class="btn btn-primary">Create Room & Enter Lobby</button>
          </div>
        </div>
      `;
    }

    if (this.mpScreen === 'online_join') {
      return `
        ${nav}
        <div class="panel" style="max-width:540px;">
          <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:12px;">JOIN PRIVATE ROOM BY INVITATION CODE</strong>
          <div class="form-row">
            <label>Your Operator Name</label>
            <input id="oj-name" class="input" value="${this.store.prefs.callsign}" maxlength="20" />
          </div>
          <div class="form-row">
            <label for="oj-code">6-Character Invitation Code</label>
            <input id="oj-code" class="input" style="font-family:var(--font-mono);font-size:20px;letter-spacing:4px;text-transform:uppercase;" placeholder="e.g. K7M4P9" value="${this.onlineJoinCodeInput}" maxlength="10" />
          </div>
          <button id="btn-oj-join" class="btn btn-primary" style="width:100%;">Join Private Room</button>
        </div>
      `;
    }

    if (this.mpScreen === 'online_invite') {
      return `
        ${nav}
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:10px;">HOW TO INVITE FRIENDS ONLINE</strong>
          <ol style="color:#d6d9cf;font-size:13px;line-height:1.8;padding-left:20px;margin:0 0 14px;">
            <li>Click <strong>CREATE PRIVATE ROOM</strong> to open a private tactical lobby with a unique Room ID and 6-character Invitation Code.</li>
            <li>Inside the Lobby, click <strong>COPY INVITE LINK</strong> or <strong>COPY CODE</strong> and send it to your friends.</li>
            <li>Friends opening your link join automatically, or they can enter the code in <strong>JOIN WITH INVITE CODE</strong>.</li>
            <li>Configure the map, game mode, friendly fire, duration, and score limit, wait for players to Ready Up, and click <strong>START MATCH</strong>!</li>
          </ol>
          <button class="btn btn-primary" data-mpscreen="online_create">Create Private Room Now</button>
        </div>
      `;
    }

    // Public Rooms browser
    return `
      ${nav}
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="letter-spacing:1.5px;color:#c8b07a;">PUBLIC ONLINE ROOMS (${this.onlineRooms.length})</strong>
          <div class="btn-row">
            <button id="btn-refresh-rooms" class="btn" style="padding:6px 12px;font-size:12px;">Refresh</button>
            <button id="btn-mp-quick" class="btn btn-primary" style="padding:6px 12px;font-size:12px;">Quick Match</button>
          </div>
        </div>
        ${
          this.onlineRooms.length === 0
            ? `<p style="color:#9aa396;font-size:13px;">No public online rooms listed. Create a Private Room or click Refresh.</p>`
            : `<div class="table-scroll"><table class="table">
                <thead><tr><th>Room</th><th>Mode</th><th>Map</th><th>Players</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  ${this.onlineRooms
                    .map(
                      (r) => `<tr>
                        <td><strong>${r.name}</strong></td>
                        <td><span class="badge">${r.mode.toUpperCase()}</span></td>
                        <td>${MAPS[r.mapId]?.name || r.mapId}</td>
                        <td>${r.playerCount}/${r.maxPlayers} ${r.botCount > 0 ? `(+${r.botCount} AI)` : ''}</td>
                        <td>${r.phase.toUpperCase()}</td>
                        <td><button class="btn btn-primary" style="padding:5px 12px;font-size:11px;" data-join-online="${r.id}">Join</button></td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
        }
      </div>
    `;
  }

  private renderLocalScreens(): string {
    const nav = `
      <div class="section-header">
        <h2>Local Multiplayer (Wi-Fi / Mobile Hotspot)</h2>
        <p>Direct LAN Host Gameplay • Zero Internet Required</p>
      </div>
      <div class="mp-subnav">
        <button class="btn ${this.mpScreen === 'local_host' ? 'btn-primary' : ''}" data-mpscreen="local_host">HOST LOCAL GAME</button>
        <button class="btn ${this.mpScreen === 'local_find' ? 'btn-primary' : ''}" data-mpscreen="local_find">FIND LOCAL GAMES</button>
        <button class="btn ${this.mpScreen === 'local_ip' ? 'btn-primary' : ''}" data-mpscreen="local_ip">JOIN USING IP ADDRESS</button>
        <button class="btn" data-mpscreen="hub">BACK</button>
      </div>
    `;

    if (this.mpScreen === 'local_host') {
      return `
        ${nav}
        <div class="info-note">
          <strong>Local Host Requirement:</strong> Because web browsers cannot open raw TCP/UDP server sockets directly, start the local host server on a computer connected to the Wi-Fi or mobile hotspot by running <code>npm run host:local</code> (default port <code>3002</code>).<br/>
          <strong>Mobile Hotspot Note:</strong> A phone browser cannot run a Node.js server natively. To play over a phone's hotspot, turn on the phone's hotspot, connect a laptop/PC to that hotspot to run <code>npm run host:local</code> (or use Termux on Android), and have all phones & PCs join via the LAN IP or QR code!
        </div>

        <div class="panel">
          <div class="grid-2">
            <div>
              <div class="form-row">
                <label for="lh-name">Local Host Server Address</label>
                <div class="btn-row">
                  <input id="lh-url" class="input" style="flex:1" value="${this.localHostUrlInput}" placeholder="http://localhost:3002" />
                  <button id="btn-lh-check" class="btn" style="padding:8px 12px;font-size:12px;">Check Host</button>
                </div>
              </div>
              ${
                this.localProbeStatus
                  ? `<div class="alert-msg ${this.localProbeStatus.ok ? 'ok' : ''}" style="margin-bottom:10px;">${this.localProbeStatus.text}</div>`
                  : ''
              }
              <div class="form-row">
                <label>Local Room Name</label>
                <input id="lh-name" class="input" value="${this.localHostForm.name || `${this.store.prefs.callsign}'s LAN Game`}" maxlength="24" />
              </div>
              <div class="form-row">
                <label for="lh-map">Battlefield Map</label>
                <select id="lh-map" class="input">
                  ${MAP_LIST.map((m) => `<option value="${m.id}" ${this.localHostForm.mapId === m.id ? 'selected' : ''}>${m.name} (${m.subtitle})</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label for="lh-mode">Game Mode</label>
                <select id="lh-mode" class="input">
                  <option value="tdm" ${this.localHostForm.mode === 'tdm' ? 'selected' : ''}>Team Deathmatch</option>
                  <option value="ffa" ${this.localHostForm.mode === 'ffa' ? 'selected' : ''}>Free For All</option>
                  <option value="domination" ${this.localHostForm.mode === 'domination' ? 'selected' : ''}>Domination</option>
                </select>
              </div>
            </div>
            <div>
              <div class="form-row">
                <label for="lh-max">Maximum Players</label>
                <select id="lh-max" class="input">
                  <option value="4" ${this.localHostForm.maxPlayers === 4 ? 'selected' : ''}>4 Players</option>
                  <option value="8" ${this.localHostForm.maxPlayers === 8 ? 'selected' : ''}>8 Players</option>
                  <option value="12" ${this.localHostForm.maxPlayers === 12 ? 'selected' : ''}>12 Players</option>
                </select>
              </div>
              <div class="form-row">
                <label for="lh-duration">Match Duration</label>
                <select id="lh-duration" class="input">
                  <option value="180" ${this.localHostForm.timeLimitSeconds === 180 ? 'selected' : ''}>3 Minutes</option>
                  <option value="300" ${this.localHostForm.timeLimitSeconds === 300 ? 'selected' : ''}>5 Minutes</option>
                  <option value="600" ${this.localHostForm.timeLimitSeconds === 600 ? 'selected' : ''}>10 Minutes</option>
                </select>
              </div>
              <div class="form-row">
                <label for="lh-score">Score Limit</label>
                <select id="lh-score" class="input">
                  <option value="15" ${this.localHostForm.scoreLimit === 15 ? 'selected' : ''}>15 Eliminations</option>
                  <option value="25" ${this.localHostForm.scoreLimit === 25 ? 'selected' : ''}>25 Eliminations</option>
                  <option value="50" ${this.localHostForm.scoreLimit === 50 ? 'selected' : ''}>50 Eliminations</option>
                </select>
              </div>
              <div class="form-row">
                <label for="li-name"><input id="lh-ff" type="checkbox" ${this.localHostForm.friendlyFire ? 'checked' : ''} /> Friendly Fire ON</label>
              </div>
              <div class="form-row">
                <label><input id="lh-bots" type="checkbox" ${this.localHostForm.fillWithBots ? 'checked' : ''} /> Fill open slots with AI Bots</label>
              </div>
            </div>
          </div>
          <button id="btn-lh-start" class="btn btn-primary" style="margin-top:8px;">Create Local Room & Show LAN IP / QR Code</button>
        </div>
      `;
    }

    if (this.mpScreen === 'local_find') {
      return `
        ${nav}
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="color:#c8b07a;letter-spacing:1.5px;">DISCOVERED LOCAL LAN HOSTS</strong>
            <button id="btn-scan-local" class="btn btn-primary" style="padding:6px 14px;font-size:12px;">
              ${this.scanningLocal ? 'Scanning...' : 'Scan Local Network'}
            </button>
          </div>
          ${
            this.discoveredHosts.length === 0
              ? `<p style="color:#9aa396;font-size:13px;">No local hosts discovered automatically yet. Make sure the host ran <code>npm run host:local</code>, or use <strong>JOIN USING IP ADDRESS</strong> to enter the host's IP directly.</p>`
              : this.discoveredHosts
                  .map(
                    (h) => `
                  <div class="tac-card" style="margin-bottom:10px;cursor:default;">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                      <div>
                        <span class="badge">LAN HOST • ${h.pingMs}ms</span>
                        <h3 style="margin-top:4px;">${h.info.hostname} (${h.info.addresses[0] || h.url}:${h.info.port})</h3>
                      </div>
                      <span style="color:#9aa396;font-size:12px;">${h.info.rooms.length} open room(s)</span>
                    </div>
                    ${
                      h.info.rooms.length === 0
                        ? `<p class="desc">Host is online and waiting to create a room.</p>`
                        : `<div class="table-scroll"><table class="table" style="margin-top:10px;">
                            <thead><tr><th>Room</th><th>Map</th><th>Mode</th><th>Players</th><th></th></tr></thead>
                            <tbody>
                              ${h.info.rooms
                                .map(
                                  (r) => `<tr>
                                    <td><strong>${r.name}</strong></td>
                                    <td>${MAPS[r.mapId]?.name || r.mapId}</td>
                                    <td>${r.mode.toUpperCase()}</td>
                                    <td>${r.playerCount}/${r.maxPlayers}</td>
                                    <td><button class="btn btn-primary" style="padding:5px 12px;font-size:11px;" data-join-local-url="${h.url}" data-join-local-room="${r.id}">Join</button></td>
                                  </tr>`
                                )
                                .join('')}
                            </tbody>
                          </table></div>`
                    }
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      `;
    }

    // local_ip (Join using IP Address)
    return `
      ${nav}
      <div class="panel" style="max-width:560px;">
        <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:12px;">JOIN LOCAL GAME USING HOST IP & PORT</strong>
        <div class="form-row">
          <label>Your Operator Name</label>
          <input id="li-name" class="input" value="${this.store.prefs.callsign}" maxlength="20" />
        </div>
        <div class="form-row">
          <label for="li-ip">Host LAN IP Address & Port</label>
          <input id="li-ip" class="input" style="font-family:var(--font-mono);" placeholder="e.g. 192.168.43.10:3002" value="${this.localJoinIpInput}" />
        </div>
        <div class="form-row">
          <label for="li-code">Local Room Code (Optional — leave blank to join open room)</label>
          <input id="li-code" class="input" style="font-family:var(--font-mono);text-transform:uppercase;" placeholder="e.g. K7M4P9" value="${this.localJoinCodeInput}" maxlength="10" />
        </div>
        ${
          this.localProbeStatus
            ? `<div class="alert-msg ${this.localProbeStatus.ok ? 'ok' : ''}" style="margin-bottom:12px;">${this.localProbeStatus.text}</div>`
            : ''
        }
        <div class="btn-row">
          <button id="btn-li-test" class="btn">Test Connection</button>
          <button id="btn-li-join" class="btn btn-primary">Connect & Join Local Lobby</button>
        </div>
      </div>
    `;
  }

  // ==================== REAL-TIME LOBBY SCREEN ====================

  private renderLobbyScreen(): void {
    const snap = this.lobbySnapshot!;
    const me = snap.players.find((p) => p.id === this.lobbyLocalPlayerId);
    const isHost = snap.hostId === this.lobbyLocalPlayerId;
    const mapCfg = MAPS[snap.mapId];
    const inviteLink = this.buildInviteLink(snap);
    const humanPlayers = snap.players.filter((p) => !p.isBot);

    this.root.innerHTML = `
      <div class="lobby-shell">
        <div class="section-header">
          <div>
            <span class="badge">${snap.scope === 'local' ? 'LOCAL LAN / HOTSPOT LOBBY' : snap.isPrivate ? 'ONLINE PRIVATE LOBBY' : 'ONLINE LOBBY'}</span>
            <h2 style="margin-top:4px;">${snap.name}</h2>
          </div>
          <div style="text-align:right;">
            <div style="font-size:12px;color:#c8b07a;">ROOM ID: <strong>${snap.roomId}</strong> • HOST: <strong>${snap.hostName}</strong></div>
            <div style="font-size:12px;color:#9aa396;">${humanPlayers.length} / ${snap.maxPlayers} Operators Connected</div>
          </div>
        </div>

        ${this.statusMessage ? `<div class="alert-msg ${this.statusMessage.ok ? 'ok' : ''}">${this.statusMessage.text}</div>` : ''}

        <div class="invite-code-box">
          <div>
            <div style="font-size:11px;letter-spacing:1.5px;color:#9aa396;">INVITATION CODE</div>
            <div class="invite-code-value">${snap.inviteCode}</div>
          </div>
          <div style="flex:1;min-width:200px;">
            <div style="font-size:11px;letter-spacing:1.5px;color:#9aa396;">DIRECT JOIN LINK</div>
            <div style="font-family:var(--font-mono);font-size:12px;color:#eaede6;word-break:break-all;">${inviteLink}</div>
          </div>
          <div class="btn-row">
            <button id="btn-copy-code" class="btn">Copy Code</button>
            <button id="btn-copy-link" class="btn btn-primary">Copy Invite Link</button>
          </div>
        </div>

        ${
          snap.scope === 'local'
            ? `
          <div class="qr-box">
            ${this.lobbyQrDataUrl ? `<img src="${this.lobbyQrDataUrl}" alt="Local Join QR Code" />` : `<div style="width:156px;height:156px;display:flex;align-items:center;justify-content:center;border:1px solid var(--border-tac);font-size:12px;color:#9aa396;">Generating QR...</div>`}
            <div style="flex:1;min-width:220px;">
              <strong style="color:#c8b07a;letter-spacing:1.4px;">JOIN OVER WI-FI / MOBILE HOTSPOT (NO INTERNET REQUIRED)</strong>
              <p style="margin:6px 0;font-size:13px;color:#d6d9cf;line-height:1.5;">
                1. Connect friends' phones or PCs to the same Wi-Fi or hotspot.<br/>
                2. Scan this QR code OR open one of these local addresses in a browser:<br/>
                ${
                  (this.localHostInfo?.addresses || []).length > 0
                    ? this.localHostInfo!.addresses
                        .map((ip) => `<code style="color:#e09c3b;margin-right:10px;">http://${ip}:${this.localHostInfo!.port}</code>`)
                        .join('')
                    : `<code style="color:#e09c3b;">${this.connectedUrl}</code>`
                }
              </p>
            </div>
          </div>
        `
            : ''
        }

        <div class="lobby-grid">
          <div class="panel">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong style="color:#c8b07a;letter-spacing:1.4px;">CONNECTED OPERATORS</strong>
              ${
                snap.mode === 'tdm'
                  ? `<div class="btn-row">
                      <button id="btn-team-alpha" class="btn" style="padding:4px 10px;font-size:11px;border-color:#4fa8f5;">Join Alpha</button>
                      <button id="btn-team-bravo" class="btn" style="padding:4px 10px;font-size:11px;border-color:#e85848;">Join Bravo</button>
                    </div>`
                  : ''
              }
            </div>
            <div class="table-scroll"><table class="table">
              <thead>
                <tr>
                  <th>Operator</th>
                  <th>Character</th>
                  <th>Team</th>
                  <th>Status</th>
                  <th>Ready</th>
                  ${isHost ? '<th></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${humanPlayers
                  .map((p) => {
                    const ch = getCharacterById(p.characterId);
                    return `<tr>
                      <td>
                        <strong>${p.name}</strong>
                        ${p.isHost ? '<span class="badge" style="margin-left:5px;">HOST</span>' : ''}
                        ${p.id === this.lobbyLocalPlayerId ? '<span style="color:#e09c3b;font-size:11px;margin-left:4px;">(YOU)</span>' : ''}
                      </td>
                      <td>
                        <span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:6px;background:${ch.colors.uniform}"></span>
                        ${ch.callsign}
                      </td>
                      <td style="color:${p.team === 'alpha' ? '#4fa8f5' : p.team === 'bravo' ? '#e85848' : '#c8b07a'}">
                        ${p.team.toUpperCase()}
                      </td>
                      <td style="font-size:11px;color:${p.connected ? '#79eb8f' : '#e85848'}">
                        ${p.connected ? 'CONNECTED' : 'RECONNECTING'}
                      </td>
                      <td>
                        <span class="ready-pill ${p.ready ? 'yes' : 'no'}">${p.ready ? 'READY' : 'NOT READY'}</span>
                      </td>
                      ${
                        isHost
                          ? `<td>${
                              p.id !== this.lobbyLocalPlayerId
                                ? `<button class="btn btn-danger" style="padding:3px 8px;font-size:11px;" data-kick-id="${p.id}">Kick</button>`
                                : ''
                            }</td>`
                          : ''
                      }
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table></div>

            <div style="margin-top:14px;">
              <strong style="color:#c8b07a;font-size:12px;letter-spacing:1.2px;display:block;margin-bottom:8px;">SELECT YOUR CHARACTER</strong>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${(this.profile
                  ? CHARACTERS.filter((c) => this.profile!.inventory.ownedCharacters.includes(c.id))
                  : CHARACTERS
                )
                  .map(
                    (c) => `
                    <button class="btn ${me?.characterId === c.id ? 'btn-primary' : ''}" style="padding:5px 10px;font-size:11px;" data-lobby-char="${c.id}">
                      ${c.callsign}
                    </button>
                  `
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <div class="panel">
            <strong style="color:#c8b07a;letter-spacing:1.4px;display:block;margin-bottom:10px;">
              MATCH CONFIGURATION ${isHost ? '(HOST CONTROLS)' : '(SYNCED FROM HOST)'}
            </strong>

            <div class="tac-card" style="margin-bottom:12px;cursor:default;">
              <div class="sub">${mapCfg.subtitle}</div>
              <h3>${mapCfg.name}</h3>
              <p class="desc">${mapCfg.description}</p>
            </div>

            <div class="form-row">
              <label for="lb-map">Map</label>
              <select id="lb-map" class="input" ${isHost ? '' : 'disabled'}>
                ${MAP_LIST.map((m) => `<option value="${m.id}" ${snap.mapId === m.id ? 'selected' : ''}>${m.name} (${m.subtitle})</option>`).join('')}
              </select>
            </div>
            <div class="grid-2" style="gap:8px;">
              <div class="form-row">
                <label for="lb-mode">Game Mode</label>
                <select id="lb-mode" class="input" ${isHost ? '' : 'disabled'}>
                  <option value="tdm" ${snap.mode === 'tdm' ? 'selected' : ''}>Team Deathmatch</option>
                  <option value="ffa" ${snap.mode === 'ffa' ? 'selected' : ''}>Free For All</option>
                  <option value="domination" ${snap.mode === 'domination' ? 'selected' : ''}>Domination</option>
                </select>
              </div>
              <div class="form-row">
                <label for="lb-max">Max Players</label>
                <select id="lb-max" class="input" ${isHost ? '' : 'disabled'}>
                  ${[4, 6, 8, 10, 12].map((n) => `<option value="${n}" ${snap.maxPlayers === n ? 'selected' : ''}>${n} Players</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label for="lb-dur">Duration</label>
                <select id="lb-dur" class="input" ${isHost ? '' : 'disabled'}>
                  ${[180, 300, 600, 900].map((s) => `<option value="${s}" ${snap.timeLimitSeconds === s ? 'selected' : ''}>${s / 60} Min</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label for="lb-score">Score Limit</label>
                <select id="lb-score" class="input" ${isHost ? '' : 'disabled'}>
                  ${[15, 20, 25, 30, 50].map((n) => `<option value="${n}" ${snap.scoreLimit === n ? 'selected' : ''}>${n} Kills</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="btn-row" style="margin-top:4px;font-size:12px;">
              <label for="practice-bots-range"><input id="lb-ff" type="checkbox" ${snap.friendlyFire ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Friendly Fire</label>
              <label><input id="lb-priv" type="checkbox" ${snap.isPrivate ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Private Room</label>
              <label><input id="lb-bots" type="checkbox" ${snap.fillWithBots ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Fill AI Bots</label>
            </div>
          </div>
        </div>

        <div class="btn-row" style="justify-content:space-between;">
          <button id="btn-lobby-leave" class="btn btn-danger">Leave Room</button>
          <div class="btn-row">
            <button id="btn-lobby-ready" class="btn ${me?.ready ? 'btn-primary' : ''}">
              ${me?.ready ? 'Status: READY ✓' : 'Click to READY UP'}
            </button>
            ${
              isHost
                ? `<button id="btn-lobby-start" class="btn btn-primary">START MATCH</button>`
                : `<span style="color:#c8b07a;font-size:13px;">Waiting for host (${snap.hostName}) to start match...</span>`
            }
          </div>
        </div>
      </div>
    `;

    this.bindLobbyEvents(snap, me?.ready ?? false, inviteLink);
  }

  private bindLobbyEvents(snap: RoomStateSnapshot, currentReady: boolean, inviteLink: string): void {
    this.root.querySelector('#btn-copy-code')?.addEventListener('click', () => {
      this.copyToClipboard(snap.inviteCode).then((ok) => {
        if (ok) {
          this.showNotice(`Copied invitation code: ${snap.inviteCode}`);
        } else {
          this.showError(`Copy blocked by browser — code is: ${snap.inviteCode}`);
        }
      });
    });

    this.root.querySelector('#btn-copy-link')?.addEventListener('click', () => {
      this.copyToClipboard(inviteLink).then((ok) => {
        if (ok) {
          this.showNotice(`Copied invite link: ${inviteLink}`);
        } else {
          this.showError(`Copy blocked by browser — link: ${inviteLink}`);
        }
      });
    });

    this.root.querySelector('#btn-lobby-ready')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onLobbyReady(!currentReady);
    });

    this.root.querySelector('#btn-lobby-start')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onLobbyStartMatch();
    });

    this.root.querySelector('#btn-lobby-leave')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onLeaveMatch();
    });

    this.root.querySelector('#btn-team-alpha')?.addEventListener('click', () => {
      this.actions.onLobbyTeam('alpha');
    });
    this.root.querySelector('#btn-team-bravo')?.addEventListener('click', () => {
      this.actions.onLobbyTeam('bravo');
    });

    this.root.querySelectorAll<HTMLElement>('[data-lobby-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.actions.onLobbySelectCharacter(btn.dataset.lobbyChar!);
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-kick-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.actions.onLobbyKick(btn.dataset.kickId!);
      });
    });

    // Host live settings controls
    const bindSelect = (sel: string, apply: (val: string) => void) => {
      const el = this.root.querySelector(sel) as HTMLSelectElement | null;
      el?.addEventListener('change', () => apply(el.value));
    };
    const bindCheck = (sel: string, apply: (val: boolean) => void) => {
      const el = this.root.querySelector(sel) as HTMLInputElement | null;
      el?.addEventListener('change', () => apply(el.checked));
    };

    bindSelect('#lb-map', (v) => this.actions.onLobbyUpdateConfig({ mapId: v as MapId }));
    bindSelect('#lb-mode', (v) => this.actions.onLobbyUpdateConfig({ mode: v as GameMode }));
    bindSelect('#lb-max', (v) => this.actions.onLobbyUpdateConfig({ maxPlayers: Number(v) }));
    bindSelect('#lb-dur', (v) => this.actions.onLobbyUpdateConfig({ timeLimitSeconds: Number(v) }));
    bindSelect('#lb-score', (v) => this.actions.onLobbyUpdateConfig({ scoreLimit: Number(v) }));
    bindCheck('#lb-ff', (v) => this.actions.onLobbyUpdateConfig({ friendlyFire: v }));
    bindCheck('#lb-priv', (v) => this.actions.onLobbyUpdateConfig({ isPrivate: v }));
    bindCheck('#lb-bots', (v) => this.actions.onLobbyUpdateConfig({ fillWithBots: v }));
  }

  // ==================== EXISTING TABS (PRESERVED) ====================

  private renderPracticeTab(): string {
    return `
      <div class="section-header">
        <h2>AI Practice Range</h2>
        <p>Zero-latency local combat against autonomous AI soldiers</p>
      </div>
      <div class="panel">
        <div class="grid-4" style="margin-bottom:16px;">
          ${MAP_LIST.map(
            (m) => `
              <div class="tac-card ${this.selectedMap === m.id ? 'selected' : ''}" data-map="${m.id}">
                <div class="sub">${m.subtitle}</div>
                <h3>${m.name}</h3>
                <p class="desc">${m.description}</p>
              </div>
            `
          ).join('')}
        </div>
        <div class="form-row" style="max-width:280px;">
          <label>Enemy AI Bots: <span id="practice-bots-val">${this.practiceBots}</span></label>
          <input id="practice-bots-range" type="range" min="1" max="8" value="${this.practiceBots}" />
        </div>
        <div class="form-row" style="margin-bottom:14px;">
          <label for="auth-user">Bot Difficulty</label>
          <div class="btn-row">
            <button class="btn ${this.practiceDifficulty === 'recruit' ? 'btn-primary' : ''}" data-bot-diff="recruit">Recruit</button>
            <button class="btn ${this.practiceDifficulty === 'veteran' ? 'btn-primary' : ''}" data-bot-diff="veteran">Veteran</button>
            <button class="btn ${this.practiceDifficulty === 'elite' ? 'btn-primary' : ''}" data-bot-diff="elite">Elite</button>
          </div>
        </div>
        ${
          (this.store.prefs.practiceBadges?.length ?? 0) > 0
            ? `<div style="margin-bottom:14px;">
                <div style="font-size:11px;color:#c8b07a;letter-spacing:1.2px;margin-bottom:6px;">OFFLINE PRACTICE BADGES</div>
                <div class="btn-row">${this.store.prefs.practiceBadges!.map((b) => `<span class="badge" style="color:#f5c16c;">★ ${b}</span>`).join('')}</div>
              </div>`
            : ''
        }
        <button id="btn-start-practice" class="btn btn-primary">Launch Practice Match</button>
      </div>
    `;
  }

  private renderCharactersTab(): string {
    const ownedChars = this.profile?.inventory.ownedCharacters ?? ['vanguard'];
    const equippedId = this.profile?.selectedCharacterId ?? this.store.prefs.selectedCharacterId;
    const coins = this.profile?.inventory.coins ?? 0;

    const sel = getCharacterById(this.selectedShopChar);
    const isOwned = this.profile ? ownedChars.includes(sel.id) : sel.id === 'vanguard';
    const isEquipped = equippedId === sel.id;
    const upg: CharacterUpgradeState = {
      ...DEFAULT_CHARACTER_UPGRADES,
      ...(this.profile?.inventory.characterUpgrades?.[sel.id] || {})
    };
    const eff = computeEffectiveCharacterStats(sel.id, upg, false);

    const filteredChars = CHARACTERS.filter((c) => {
      if (this.charFilter === 'all') return true;
      if (this.charFilter === 'owned') return ownedChars.includes(c.id);
      return c.rarity === this.charFilter;
    });

    const topBar = `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <h2>Character Shop, Upgrades & Customization (15 Operators)</h2>
          <p>Unlock unique 3D military characters, upgrade Level 1–5 attributes, equip cosmetics & level Character Mastery</p>
        </div>
        <div class="btn-row">
          <span class="badge">${this.profile ? `${this.profile.username} • LVL ${this.profile.level}` : 'GUEST'}</span>
          <span class="oc-pill">${this.profile ? `${coins.toLocaleString()} OC` : 'SIGN IN TO BUY'}</span>
          <button id="btn-char-back" class="btn">Back</button>
        </div>
      </div>
      <div class="filter-bar">
        <button class="filter-chip ${this.charSubView === 'shop' ? 'active' : ''}" data-char-view="shop">Character Shop (15)</button>
        <button class="filter-chip ${this.charSubView === 'upgrades' ? 'active' : ''}" data-char-view="upgrades">Character Upgrades (1–5)</button>
        <button class="filter-chip ${this.charSubView === 'cosmetics' ? 'active' : ''}" data-char-view="cosmetics">Customize Cosmetics (11 Slots)</button>
        <button class="filter-chip ${this.charSubView === 'mastery' ? 'active' : ''}" data-char-view="mastery">Character Mastery & Challenges</button>
      </div>
    `;

    if (this.charSubView === 'mastery') {
      if (!this.profile) {
        return `${topBar}<div class="panel"><p style="color:#9aa396;">Sign in via <strong>Profile & Wallet</strong> to track separate Character Mastery XP and claim Character Challenges.</p><button id="btn-goto-profile" class="btn btn-primary">Sign In</button></div>`;
      }
      const masteryList = Object.values(this.profile.inventory.characterMastery || {}).filter(
        (m): m is NonNullable<typeof m> => Boolean(m)
      );
      return `
        ${topBar}
        <div class="grid-2" style="align-items:start;">
          <div class="panel">
            <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">CHARACTER CHALLENGES (SEPARATE FROM PLAYER & WEAPON XP)</strong>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${CHARACTER_CHALLENGES.map((ch) => {
                const prog = this.characterChallenges.find((p) => p.challengeId === ch.id);
                const cur = prog?.progress ?? 0;
                const pct = Math.min(100, Math.round((cur / ch.target) * 100));
                const claimed =
                  prog?.claimed || this.profile!.inventory.claimedCharacterChallenges.includes(ch.id);
                const done = cur >= ch.target;
                return `
                  <div style="padding:10px;border:1px solid var(--border-tac);border-radius:5px;background:rgba(255,255,255,0.03);">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <strong>${ch.title}</strong>
                      <span class="oc-pill" style="font-size:11px;">+${ch.rewardCoins} OC • +${ch.rewardCharacterXp} CXP</span>
                    </div>
                    <div style="font-size:12px;color:#9aa396;margin:4px 0 6px;">${ch.description} (${cur}/${ch.target})</div>
                    <div class="xp-bar-track" style="margin-bottom:8px;"><div class="xp-bar-fill" style="width:${pct}%"></div></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span class="badge">${ch.badgeLabel}</span>
                      ${
                        claimed
                          ? `<span style="color:#79eb8f;font-size:11px;">CLAIMED ✓</span>`
                          : done
                            ? `<button class="btn btn-primary" style="padding:4px 10px;font-size:11px;" data-claim-cch="${ch.id}">Claim Reward</button>`
                            : `<span style="color:#9aa396;font-size:11px;">${pct}%</span>`
                      }
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="panel">
            <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">CHARACTER MASTERY PROGRESS</strong>
            <p style="font-size:12px;color:#9aa396;margin:0 0 10px;">
              Earn Character XP: +50 Participation • +20 Kill • +30 Headshot • +100 Victory • +40 Objective.
            </p>
            ${
              masteryList.length === 0
                ? `<p style="color:#9aa396;font-size:13px;">Complete online matches with owned characters to build Character Mastery levels and unlock exclusive gear.</p>`
                : masteryList
                    .map((m) => {
                      const c = getCharacterById(m.characterId);
                      const lvl = computeCharacterLevelFromXp(m.xp);
                      const pct = Math.min(100, Math.round((lvl.currentXp / Math.max(1, lvl.xpForNextLevel)) * 100));
                      return `
                        <div style="padding:10px;border:1px solid var(--border-tac);border-radius:5px;margin-bottom:8px;">
                          <div style="display:flex;justify-content:space-between;">
                            <strong>${c.title} (${c.callsign})</strong>
                            <span class="badge">CHAR LVL ${lvl.level}</span>
                          </div>
                          <div class="xp-bar-track" style="margin:6px 0;"><div class="xp-bar-fill" style="width:${pct}%"></div></div>
                          <div style="font-size:12px;color:#9aa396;">
                            ${lvl.currentXp}/${lvl.xpForNextLevel} CXP • Matches: <strong>${m.matchesPlayed}</strong> • Kills: <strong>${m.kills}</strong> • HS: <strong>${m.headshots}</strong> • Wins: <strong>${m.wins}</strong>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      `;
    }

    // 3-Column Character Shop / Upgrades / Cosmetics layout with interactive 3D preview in center
    const rightPanelContent =
      this.charSubView === 'upgrades'
        ? this.renderCharacterUpgradesPanel(sel.id, isOwned, upg, coins)
        : this.charSubView === 'cosmetics'
          ? this.renderCharacterCosmeticsPanel(sel.id, isOwned, coins)
          : `
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="badge rarity-${sel.rarity}">${sel.rarity.toUpperCase()}</span>
              <span style="font-size:12px;color:#c8b07a;">UPGRADE LVL ${eff.overallUpgradeLevel} / 5</span>
            </div>
            <h3 style="margin:6px 0 2px;font-size:21px;">${sel.title}</h3>
            <div style="font-size:12px;color:#c8d0c2;margin-bottom:6px;">${sel.callsign} • ${sel.name} • ${sel.unit}</div>
            <p style="font-size:12px;color:#9aa396;margin:0 0 12px;">${sel.bio}</p>

            <strong style="color:#c8b07a;font-size:11px;letter-spacing:1.2px;display:block;margin-bottom:6px;">BALANCED ATTRIBUTES (COMPETITIVE CAPPED)</strong>
            ${(
              [
                ['Armor', eff.attributes.armor],
                ['Mobility', eff.attributes.mobility],
                ['Stamina', eff.attributes.stamina],
                ['Tactical Handling', eff.attributes.tacticalHandling],
                ['Recovery', eff.attributes.recovery]
              ] as const
            )
              .map(
                ([lbl, val]) => `
                  <div class="skill-row">
                    <span>${lbl}</span>
                    <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${val}%"></div></div>
                    <strong style="text-align:right;font-family:var(--font-mono);">${val}</strong>
                  </div>
                `
              )
              .join('')}

            <div style="margin-top:12px;">
              ${
                !this.profile
                  ? `<div class="alert-msg">Sign in in <strong>Profile & Wallet</strong> to purchase and upgrade characters with Operation Coins.</div>`
                  : isOwned
                    ? `
                      <div class="btn-row" style="margin-bottom:8px;">
                        <button id="btn-equip-char" class="btn btn-primary" style="flex:1;" ${isEquipped ? 'disabled' : ''}>
                          ${isEquipped ? 'EQUIPPED ✓' : 'EQUIP CHARACTER'}
                        </button>
                      </div>
                      <div class="btn-row">
                        <button class="btn" style="flex:1;" data-char-view="upgrades">Upgrade (L1–L5)</button>
                        <button class="btn" style="flex:1;" data-char-view="cosmetics">Customize Gear</button>
                      </div>
                    `
                    : this.pendingPurchaseChar === sel.id
                      ? `
                        <div class="alert-msg ok">Confirm purchase of <strong>${sel.title}</strong> for <strong>${sel.priceCoins} OC</strong>?</div>
                        <div class="btn-row">
                          <button id="btn-confirm-char-buy" class="btn btn-primary" style="flex:1;">Confirm (${sel.priceCoins} OC)</button>
                          <button id="btn-cancel-char-buy" class="btn">Cancel</button>
                        </div>
                      `
                      : `
                        <button id="btn-buy-char" class="btn btn-primary" style="width:100%;" ${coins < sel.priceCoins ? 'disabled' : ''}>
                          ${
                            coins < sel.priceCoins
                              ? `INSUFFICIENT COINS — NEED ${sel.priceCoins} OC (HAVE ${coins} OC)`
                              : `PURCHASE CHARACTER — ${sel.priceCoins} OC`
                          }
                        </button>
                      `
              }
            </div>
          `;

    return `
      ${topBar}
      <div class="char-shop-grid">
        <div class="panel char-list-scroll">
          <div class="filter-bar" style="margin-bottom:10px;">
            ${(
              [
                ['all', 'All (15)'],
                ['owned', 'Owned'],
                ['common', 'Common'],
                ['rare', 'Rare'],
                ['epic', 'Epic'],
                ['legendary', 'Legendary']
              ] as const
            )
              .map(
                ([fid, flbl]) =>
                  `<button class="filter-chip ${this.charFilter === fid ? 'active' : ''}" data-char-filter="${fid}">${flbl}</button>`
              )
              .join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${filteredChars
              .map((c) => {
                const owned = this.profile ? ownedChars.includes(c.id) : c.id === 'vanguard';
                const eq = equippedId === c.id;
                return `
                  <div class="tac-card ${this.selectedShopChar === c.id ? 'selected' : ''}" style="padding:10px;" data-char-select="${c.id}">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span class="badge rarity-${c.rarity}" style="font-size:10px;">${c.rarity.toUpperCase()}</span>
                      ${
                        eq
                          ? `<span class="badge" style="color:#f5c16c;">EQUIPPED</span>`
                          : owned
                            ? `<span class="badge" style="color:#79eb8f;">OWNED</span>`
                            : `<span style="font-family:var(--font-mono);font-size:12px;color:#f5c16c;">${c.priceCoins} OC</span>`
                      }
                    </div>
                    <strong style="display:block;margin-top:4px;font-size:14px;">${c.title}</strong>
                    <div style="font-size:11px;color:#9aa396;">${c.callsign} • ${c.role}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div id="char-preview-stage" class="char-preview-stage" title="Drag left/right to rotate 3D operator">
          <div style="font-size:11px;color:#c8b07a;letter-spacing:1.2px;margin-bottom:8px;">
            LIVE 3D PREVIEW • DRAG TO ROTATE
          </div>
          <div class="btn-row" style="justify-content:center;flex-wrap:wrap;">
            <button id="btn-prev-rot-l" class="btn" style="padding:4px 9px;font-size:11px;">⟲ Rotate</button>
            <button id="btn-prev-rot-r" class="btn" style="padding:4px 9px;font-size:11px;">Rotate ⟳</button>
            <button id="btn-prev-zoom-in" class="btn" style="padding:4px 9px;font-size:11px;">Zoom +</button>
            <button id="btn-prev-zoom-out" class="btn" style="padding:4px 9px;font-size:11px;">Zoom -</button>
            <button id="btn-prev-pose" class="btn" style="padding:4px 9px;font-size:11px;">Victory Pose</button>
            <button id="btn-prev-reset" class="btn" style="padding:4px 9px;font-size:11px;">Reset</button>
          </div>
        </div>

        <div class="panel">
          ${rightPanelContent}
        </div>
      </div>
    `;
  }

  private renderCharacterUpgradesPanel(
    characterId: string,
    isOwned: boolean,
    upg: CharacterUpgradeState,
    coins: number
  ): string {
    const c = getCharacterById(characterId);
    if (!this.profile || !isOwned) {
      return `
        <strong style="color:#c8b07a;">UPGRADES LOCKED</strong>
        <p style="font-size:12px;color:#9aa396;">Purchase <strong>${c.title}</strong> first to unlock Level 1–5 upgrades.</p>
        <button class="btn btn-primary" data-char-view="shop">Return to Character Shop</button>
      `;
    }

    const cats: CharacterUpgradeCategory[] = [
      'armor',
      'movement',
      'stamina',
      'recovery',
      'tacticalHandling',
      'specialAppearance'
    ];

    return `
      <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:4px;">${c.title.toUpperCase()} — UPGRADES (L1–L5)</strong>
      <p style="font-size:11px;color:#9aa396;margin:0 0 10px;">
        All combat upgrades are strictly capped for fair competitive play. Special Appearance is cosmetic only.
      </p>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${cats
          .map((cat) => {
            const lvl = upg[cat] ?? 1;
            const isMax = lvl >= CHARACTER_MAX_UPGRADE_LEVEL;
            const nextLvl = Math.min(CHARACTER_MAX_UPGRADE_LEVEL, lvl + 1);
            const cost = CHARACTER_UPGRADE_COSTS[nextLvl] ?? 1000;
            const meta = CHARACTER_UPGRADE_LABELS[cat];
            const confirming = this.pendingUpgradeCat === cat;
            return `
              <div style="padding:9px;border:1px solid var(--border-tac);border-radius:5px;background:rgba(255,255,255,0.03);">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:13px;">${meta.name}</strong>
                  <span class="badge">${isMax ? 'MAX LEVEL' : `LVL ${lvl} / 5`}</span>
                </div>
                <div style="font-size:11px;color:#9aa396;margin:3px 0 7px;">${meta.benefit}</div>
                ${
                  isMax
                    ? `<div style="font-size:11px;color:#79eb8f;">✓ MAX LEVEL REACHED</div>`
                    : confirming
                      ? `<div class="btn-row">
                          <button class="btn btn-primary" style="font-size:11px;padding:4px 10px;" data-confirm-char-upg="${cat}">Confirm L${nextLvl} (${cost} OC)</button>
                          <button class="btn" style="font-size:11px;padding:4px 10px;" id="btn-cancel-char-upg">Cancel</button>
                        </div>`
                      : `<button class="btn btn-primary" style="width:100%;font-size:11px;padding:5px 8px;" data-req-char-upg="${cat}" ${coins < cost ? 'disabled' : ''}>
                          ${coins < cost ? `NEED ${cost} OC (HAVE ${coins} OC)` : `UPGRADE TO LEVEL ${nextLvl} — ${cost} OC`}
                        </button>`
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private renderCharacterCosmeticsPanel(
    characterId: string,
    isOwned: boolean,
    coins: number
  ): string {
    const c = getCharacterById(characterId);
    if (!this.profile || !isOwned) {
      return `
        <strong style="color:#c8b07a;">CUSTOMIZATION LOCKED</strong>
        <p style="font-size:12px;color:#9aa396;">Purchase <strong>${c.title}</strong> first to customize helmets, vests, uniforms, gloves, boots & accessories.</p>
        <button class="btn btn-primary" data-char-view="shop">Return to Character Shop</button>
      `;
    }

    const loadout = this.profile.inventory.characterCosmeticLoadouts?.[characterId] || {};
    const unlocked = this.profile.inventory.unlockedCharacterCosmetics || [];
    const items =
      this.charCosmeticSlotFilter === 'all'
        ? CHARACTER_COSMETICS
        : CHARACTER_COSMETICS.filter((i) => i.slot === this.charCosmeticSlotFilter);

    return `
      <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:6px;">${c.title.toUpperCase()} — GEAR & COSMETICS</strong>
      <div class="filter-bar" style="margin-bottom:8px;">
        <button class="filter-chip ${this.charCosmeticSlotFilter === 'all' ? 'active' : ''}" data-cos-slot="all">All</button>
        ${CHARACTER_COSMETIC_SLOTS.map(
          (s) =>
            `<button class="filter-chip ${this.charCosmeticSlotFilter === s ? 'active' : ''}" data-cos-slot="${s}">${s}</button>`
        ).join('')}
      </div>
      <div style="display:flex;flex-direction:column;gap:7px;max-height:380px;overflow-y:auto;">
        ${items
          .map((item) => {
            const has = unlocked.includes(item.id);
            const eq = loadout[item.slot] === item.id;
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px;border:1px solid var(--border-tac);border-radius:5px;background:rgba(255,255,255,0.03);">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="swatch" style="background:${item.colorHex}"></span>
                    <strong style="font-size:12px;">${item.name}</strong>
                    <span class="badge rarity-${item.rarity}" style="font-size:9px;">${item.rarity.toUpperCase()}</span>
                  </div>
                  <div style="font-size:11px;color:#9aa396;">${item.slot.toUpperCase()} • ${item.description}</div>
                </div>
                <button class="btn ${eq ? 'btn-primary' : ''}" style="font-size:11px;padding:5px 9px;" data-toggle-cos="${item.id}" data-toggle-cos-eq="${eq ? '0' : '1'}" ${!has && coins < item.priceCoins ? 'disabled' : ''}>
                  ${eq ? 'Unequip' : has ? 'Equip' : `${item.priceCoins} OC`}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private renderShopTab(): string {
    const owned = this.profile?.inventory.ownedWeapons ?? ['pistol'];
    const coins = this.profile?.inventory.coins ?? 0;
    const level = this.profile?.level ?? 1;
    const classes: Array<{ id: 'all' | WeaponClass; label: string }> = [
      { id: 'all', label: 'All (12)' },
      { id: 'ar', label: 'Assault' },
      { id: 'smg', label: 'SMG' },
      { id: 'sniper', label: 'Sniper' },
      { id: 'shotgun', label: 'Shotgun' },
      { id: 'lmg', label: 'LMG' },
      { id: 'pistol', label: 'Pistol' },
      { id: 'revolver', label: 'Revolver' },
      { id: 'grenade_launcher', label: 'Grenade' },
      { id: 'rocket_launcher', label: 'Rocket' },
      { id: 'energy', label: 'Energy' },
      { id: 'special', label: 'Special' }
    ];

    const filtered =
      this.shopFilter === 'all'
        ? WEAPON_LIST
        : WEAPON_LIST.filter((w) => w.weaponClass === this.shopFilter);

    const sel = WEAPONS[this.selectedShopWeapon] || WEAPON_LIST[0];
    const isOwned = owned.includes(sel.id);
    const levelLocked = level < sel.unlockLevel;
    const canAfford = coins >= sel.priceCoins;
    const upgState = this.profile?.inventory.weaponUpgrades[sel.id];
    const eff = computeEffectiveWeaponStats(sel.id, upgState?.level, upgState?.equippedAttachments);

    return `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <h2>Weapon Shop & Armory</h2>
          <p>Purchase advanced weapons using Operation Coins (OC) earned in combat • Live 3D preview</p>
        </div>
        <div class="oc-pill">WALLET: ${this.profile ? `${coins.toLocaleString()} OC` : 'SIGN IN TO BUY'}</div>
      </div>

      <div class="filter-bar">
        ${classes
          .map(
            (c) =>
              `<button class="filter-chip ${this.shopFilter === c.id ? 'active' : ''}" data-shop-filter="${c.id}">${c.label}</button>`
          )
          .join('')}
      </div>

      <div class="grid-2" style="align-items:start;">
        <div class="grid-2">
          ${filtered
            .map((w) => {
              const has = owned.includes(w.id);
              const locked = level < w.unlockLevel;
              return `
                <div class="tac-card ${this.selectedShopWeapon === w.id ? 'selected' : ''}" data-shop-weapon="${w.id}">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span class="sub">${w.weaponClass.replace('_', ' ')}</span>
                    ${
                      has
                        ? `<span class="badge" style="color:#79eb8f;border-color:rgba(121,235,143,0.4);">OWNED</span>`
                        : `<span class="badge" style="color:${locked ? '#e85848' : '#f5c16c'};">${w.priceCoins} OC</span>`
                    }
                  </div>
                  <h3>${w.name}</h3>
                  <div style="font-size:11px;color:#9aa396;margin-bottom:6px;">
                    ${w.fireMode.toUpperCase()} • ${w.ballisticMode.toUpperCase()}${w.unlockLevel > 1 ? ` • LVL ${w.unlockLevel}` : ''}
                  </div>
                  <div class="stat-bar-row"><span>DMG</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, w.damage * w.pellets * 0.7)}%"></div></div></div>
                  <div class="stat-bar-row"><span>RPM</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, w.fireRateRpm / 9.5)}%"></div></div></div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="badge">${sel.weaponClass.replace('_', ' ').toUpperCase()}</span>
            <span style="font-size:12px;color:#c8b07a;">UNLOCK LVL ${sel.unlockLevel}</span>
          </div>
          <h3 style="margin:4px 0 6px;font-size:22px;">${sel.name}</h3>
          <p style="font-size:13px;color:#9aa396;margin:0 0 12px;">${sel.description}</p>

          <div class="reward-grid">
            <div class="reward-tile"><div class="label">Damage</div><div class="val">${eff.damage}${sel.pellets > 1 ? ` ×${sel.pellets}` : ''}</div></div>
            <div class="reward-tile"><div class="label">Fire Rate</div><div class="val">${eff.fireRateRpm} RPM</div></div>
            <div class="reward-tile"><div class="label">Magazine</div><div class="val">${eff.magSize} / ${sel.reserveAmmo}</div></div>
            <div class="reward-tile"><div class="label">Reload</div><div class="val">${(eff.reloadTimeMs / 1000).toFixed(2)}s</div></div>
            <div class="reward-tile"><div class="label">Range</div><div class="val">${eff.range}m</div></div>
            <div class="reward-tile"><div class="label">Headshot</div><div class="val">${eff.headshotMultiplier.toFixed(2)}x</div></div>
            <div class="reward-tile"><div class="label">Penetration</div><div class="val">${Math.round(sel.penetration * 100)}%</div></div>
            <div class="reward-tile"><div class="label">Mobility</div><div class="val">${Math.round(eff.moveSpeedMultiplier * 100)}%</div></div>
          </div>

          ${
            sel.splashRadius > 0
              ? `<div class="alert-msg ok" style="margin-bottom:10px;">Explosive Splash Radius: <strong>${sel.splashRadius}m</strong></div>`
              : ''
          }
          ${
            sel.overheatPerShot > 0
              ? `<div class="alert-msg ok" style="margin-bottom:10px;">Directed Energy Core: Auto-cooling thermal capacitor</div>`
              : ''
          }

          ${
            !this.profile
              ? `<div class="alert-msg">Sign in or create an account in <strong>Profile & Wallet</strong> to purchase weapons (New accounts start with 500 OC!).</div>`
              : isOwned
                ? `
                  <div class="btn-row">
                    <button class="btn btn-primary" data-shop-equip="primary">Equip Slot 1</button>
                    <button class="btn" data-shop-equip="secondary">Equip Slot 2</button>
                    <button class="btn" data-shop-equip="tacticalSlot">Equip Slot 3</button>
                    <button id="btn-open-gunsmith-sel" class="btn">Customize in Gunsmith</button>
                  </div>
                `
                : this.pendingPurchaseWeapon === sel.id
                  ? `
                    <div class="alert-msg ok">Confirm purchase of <strong>${sel.name}</strong> for <strong>${sel.priceCoins} OC</strong>?</div>
                    <div class="btn-row">
                      <button id="btn-confirm-buy" class="btn btn-primary">Confirm Purchase (${sel.priceCoins} OC)</button>
                      <button id="btn-cancel-buy" class="btn">Cancel</button>
                    </div>
                  `
                  : `
                    <button id="btn-buy-weapon" class="btn btn-primary" style="width:100%;" ${levelLocked || !canAfford ? 'disabled' : ''}>
                      ${
                        levelLocked
                          ? `LOCKED — REQUIRES LEVEL ${sel.unlockLevel}`
                          : !canAfford
                            ? `NEED ${sel.priceCoins} OC (HAVE ${coins} OC)`
                            : `PURCHASE WEAPON — ${sel.priceCoins} OC`
                      }
                    </button>
                  `
          }
        </div>
      </div>
    `;
  }

  private renderGunsmithTab(): string {
    if (!this.profile) {
      return `
        <div class="section-header">
          <h2>Gunsmith & Weapon Upgrades</h2>
          <p>Upgrade weapon levels (1–5), install tactical attachments & apply cosmetic skins</p>
        </div>
        <div class="panel">
          <p style="color:#9aa396;">Sign in or register an account in <strong>Profile & Wallet</strong> to upgrade owned weapons and customize attachments.</p>
          <button id="btn-goto-profile" class="btn btn-primary">Go to Profile & Sign In</button>
        </div>
      `;
    }

    const owned = this.profile.inventory.ownedWeapons;
    if (!owned.includes(this.selectedGunsmithWeapon)) {
      this.selectedGunsmithWeapon = owned[0] || 'pistol';
    }
    const base = WEAPONS[this.selectedGunsmithWeapon];
    const upg: WeaponUpgradeState = this.profile.inventory.weaponUpgrades[base.id] || {
      level: 1,
      equippedAttachments: {},
      equippedSkinId: 'default'
    };
    const curEff = computeEffectiveWeaponStats(base.id, upg.level, upg.equippedAttachments);
    const isMax = upg.level >= ECONOMY_CONFIG.maxUpgradeLevel;
    const nextLevel = Math.min(ECONOMY_CONFIG.maxUpgradeLevel, upg.level + 1);
    const nextEff = computeEffectiveWeaponStats(base.id, nextLevel, upg.equippedAttachments);
    const upgradeCost = ECONOMY_CONFIG.upgradeCosts[nextLevel] ?? 1000;
    const canAffordUpgrade = this.profile.inventory.coins >= upgradeCost;

    return `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <h2>Gunsmith & Weapon Upgrades</h2>
          <p>Upgrades & attachments directly enhance combat stats • Skins are 100% cosmetic</p>
        </div>
        <div class="oc-pill">${this.profile.inventory.coins.toLocaleString()} OC</div>
      </div>

      <div class="filter-bar">
        ${owned
          .map(
            (wid) =>
              `<button class="filter-chip ${this.selectedGunsmithWeapon === wid ? 'active' : ''}" data-gs-weapon="${wid}">${WEAPONS[wid].name} (L${this.profile!.inventory.weaponUpgrades[wid]?.level ?? 1})</button>`
          )
          .join('')}
      </div>

      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="color:#c8b07a;letter-spacing:1.4px;">${base.name.toUpperCase()}</strong>
            <span class="badge">UPGRADE LEVEL ${upg.level} / ${ECONOMY_CONFIG.maxUpgradeLevel}</span>
          </div>

          <div class="reward-grid" style="margin-top:12px;">
            <div class="reward-tile">
              <div class="label">Damage</div>
              <div class="val">${curEff.damage}${!isMax && nextEff.damage > curEff.damage ? `<span class="stat-delta">→ ${nextEff.damage}</span>` : ''}</div>
            </div>
            <div class="reward-tile">
              <div class="label">Reload Speed</div>
              <div class="val">${(curEff.reloadTimeMs / 1000).toFixed(2)}s${!isMax && nextEff.reloadTimeMs < curEff.reloadTimeMs ? `<span class="stat-delta">→ ${(nextEff.reloadTimeMs / 1000).toFixed(2)}s</span>` : ''}</div>
            </div>
            <div class="reward-tile">
              <div class="label">Recoil</div>
              <div class="val">${curEff.recoilPitch.toFixed(3)}${!isMax && nextEff.recoilPitch < curEff.recoilPitch ? `<span class="stat-delta">→ ${nextEff.recoilPitch.toFixed(3)}</span>` : ''}</div>
            </div>
            <div class="reward-tile">
              <div class="label">Effective Range</div>
              <div class="val">${curEff.range}m${!isMax && nextEff.range > curEff.range ? `<span class="stat-delta">→ ${nextEff.range}m</span>` : ''}</div>
            </div>
            <div class="reward-tile">
              <div class="label">Magazine Size</div>
              <div class="val">${curEff.magSize}</div>
            </div>
            <div class="reward-tile">
              <div class="label">ADS Spread</div>
              <div class="val">${curEff.spreadAds.toFixed(4)}</div>
            </div>
          </div>

          <button id="btn-gs-upgrade" class="btn btn-primary" style="width:100%;" ${isMax || !canAffordUpgrade ? 'disabled' : ''}>
            ${
              isMax
                ? 'MAXIMUM UPGRADE LEVEL REACHED (LVL 5)'
                : !canAffordUpgrade
                  ? `UPGRADE TO LEVEL ${nextLevel} — NEED ${upgradeCost} OC`
                  : `UPGRADE TO LEVEL ${nextLevel} — ${upgradeCost} OC`
            }
          </button>

          <hr style="border:none;border-top:1px solid rgba(255,255,255,0.1);margin:14px 0;" />

          <strong style="color:#c8b07a;letter-spacing:1.2px;font-size:12px;display:block;margin-bottom:8px;">COSMETIC WEAPON SKINS (VISUAL ONLY)</strong>
          <div class="grid-2" style="gap:8px;">
            ${WEAPON_SKINS.map((sk) => {
              const unlocked = this.profile!.inventory.unlockedSkins.includes(sk.id);
              const equipped = upg.equippedSkinId === sk.id;
              return `
                <button class="btn ${equipped ? 'btn-primary' : ''}" style="text-align:left;padding:8px;" data-gs-skin="${sk.id}">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="swatch" style="background:${sk.primaryColor}"></span>
                    <span class="swatch" style="background:${sk.accentColor}"></span>
                    <strong>${sk.name}</strong>
                  </div>
                  <div style="font-size:10px;color:#c8d0c2;margin-top:4px;">
                    ${equipped ? 'EQUIPPED' : unlocked ? 'OWNED — CLICK TO EQUIP' : `${sk.priceCoins} OC • LVL ${sk.unlockLevel}`}
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.4px;display:block;margin-bottom:10px;">TACTICAL ATTACHMENTS (REAL STAT EFFECTS)</strong>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${ATTACHMENTS.map((att) => {
              const unlocked = this.profile!.inventory.unlockedAttachments.includes(att.id);
              const equipped = upg.equippedAttachments[att.slot] === att.id;
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border:1px solid var(--border-tac);border-radius:5px;background:rgba(255,255,255,0.03);">
                  <div>
                    <div style="font-size:10px;color:#c8b07a;text-transform:uppercase;">${att.slot}</div>
                    <strong>${att.name}</strong>
                    <div style="font-size:11px;color:#9aa396;">${att.description}</div>
                  </div>
                  <button class="btn ${equipped ? 'btn-primary' : ''}" style="font-size:11px;padding:6px 10px;" data-gs-att="${att.id}" data-gs-att-eq="${equipped ? '0' : '1'}">
                    ${equipped ? 'Unequip' : unlocked ? 'Equip' : `Buy ${att.priceCoins} OC`}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  private renderMasteryTab(): string {
    if (!this.profile) {
      return `
        <div class="section-header">
          <h2>Weapon Mastery & Combat Challenges</h2>
          <p>Track per-weapon mastery levels, accuracy and claim bonus Operation Coins</p>
        </div>
        <div class="panel">
          <p style="color:#9aa396;">Sign in via <strong>Profile & Wallet</strong> to track Weapon Mastery and claim Challenge rewards.</p>
          <button id="btn-goto-profile" class="btn btn-primary">Go to Profile & Sign In</button>
        </div>
      `;
    }

    const masteryEntries = Object.values(this.profile.inventory.weaponMastery).filter(Boolean);

    return `
      <div class="section-header">
        <h2>Weapon Mastery & Challenges</h2>
        <p>Earn weapon XP with every kill & headshot • Claim Operation Coins & XP from challenges</p>
      </div>

      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.4px;display:block;margin-bottom:10px;">COMBAT & WEAPON CHALLENGES</strong>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${WEAPON_CHALLENGES.map((ch) => {
              const prog = this.challenges.find((c) => c.challengeId === ch.id);
              const cur = prog?.progress ?? 0;
              const pct = Math.min(100, Math.round((cur / ch.target) * 100));
              const claimed = prog?.claimed || this.profile!.inventory.claimedChallenges.includes(ch.id);
              const completed = cur >= ch.target;
              return `
                <div style="padding:10px;border:1px solid var(--border-tac);border-radius:5px;background:rgba(255,255,255,0.03);">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${ch.title}</strong>
                    <span class="oc-pill" style="font-size:11px;">+${ch.rewardCoins} OC • +${ch.rewardXp} XP</span>
                  </div>
                  <div style="font-size:12px;color:#9aa396;margin:4px 0 6px;">${ch.description} (${cur}/${ch.target})</div>
                  <div class="xp-bar-track" style="margin-bottom:8px;"><div class="xp-bar-fill" style="width:${pct}%"></div></div>
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span class="badge">${ch.badgeLabel}</span>
                    ${
                      claimed
                        ? `<span style="font-size:11px;color:#79eb8f;">CLAIMED ✓</span>`
                        : completed
                          ? `<button class="btn btn-primary" style="padding:4px 10px;font-size:11px;" data-claim-ch="${ch.id}">Claim Reward</button>`
                          : `<span style="font-size:11px;color:#9aa396;">${pct}% Complete</span>`
                    }
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.4px;display:block;margin-bottom:10px;">WEAPON MASTERY PROGRESS</strong>
          ${
            masteryEntries.length === 0
              ? `<p style="color:#9aa396;font-size:13px;">Complete online matches to accumulate per-weapon kills, headshots, accuracy & mastery levels.</p>`
              : masteryEntries
                  .map((m) => {
                    const w = WEAPONS[m.weaponId];
                    const acc = m.shotsFired > 0 ? Math.round((m.shotsHit / m.shotsFired) * 100) : 0;
                    return `
                      <div style="padding:10px;border:1px solid var(--border-tac);border-radius:5px;margin-bottom:8px;">
                        <div style="display:flex;justify-content:space-between;">
                          <strong>${w?.name || m.weaponId}</strong>
                          <span class="badge">MASTERY LVL ${m.level}</span>
                        </div>
                        <div style="font-size:12px;color:#9aa396;margin-top:4px;">
                          Kills: <strong>${m.kills}</strong> • Headshots: <strong>${m.headshots}</strong> • Accuracy: <strong>${acc}%</strong> • Wins: <strong>${m.wins}</strong>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }

          <hr style="border:none;border-top:1px solid rgba(255,255,255,0.1);margin:14px 0;" />
          <strong style="color:#c8b07a;letter-spacing:1.4px;display:block;margin-bottom:8px;">LEVEL MILESTONE REWARDS</strong>
          ${LEVEL_MILESTONES.map(
            (ms) => `
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;color:${this.profile!.level >= ms.level ? '#79eb8f' : '#9aa396'};">
                <span>LVL ${ms.level}: ${ms.unlockLabel}</span>
                <span>${ms.rewardCoins > 0 ? `+${ms.rewardCoins} OC` : 'STARTER'}</span>
              </div>
            `
          ).join('')}
        </div>
      </div>
    `;
  }

  private renderLoadoutTab(): string {
    const loadout = this.store.prefs.loadout;
    // Signed-in accounts equip from owned weapons; offline guests can test any weapon in Practice
    const availableIds: WeaponId[] = this.profile
      ? this.profile.inventory.ownedWeapons
      : WEAPON_LIST.map((w) => w.id);

    const renderWeaponCard = (w: (typeof WEAPON_LIST)[number], slotKey: 'primary' | 'secondary' | 'tacticalSlot') => `
      <div class="tac-card ${loadout[slotKey] === w.id ? 'selected' : ''}" data-slot="${slotKey}" data-weapon="${w.id}">
        <div class="sub">${w.shortName} • ${w.fireMode.toUpperCase()}</div>
        <h3>${w.name}</h3>
        <div class="stat-bar-row"><span>DMG</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, w.damage * w.pellets * 0.7)}%"></div></div></div>
        <div class="stat-bar-row"><span>RPM</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, w.fireRateRpm / 9.5)}%"></div></div></div>
      </div>
    `;

    return `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <h2>Active Combat Loadout</h2>
          <p>Slots [1] Primary • [2] Secondary • [3] Tactical Backup</p>
        </div>
        <button id="btn-loadout-shop" class="btn btn-primary">Open Weapon Shop</button>
      </div>
      <div class="panel">
        <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:10px;">SLOT 1 — PRIMARY WEAPON</strong>
        <div class="grid-4">
          ${availableIds.map((id) => renderWeaponCard(WEAPONS[id], 'primary')).join('')}
        </div>
      </div>
      <div class="panel">
        <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:10px;">SLOT 2 — SIDEARM / SECONDARY</strong>
        <div class="grid-4">
          ${availableIds.map((id) => renderWeaponCard(WEAPONS[id], 'secondary')).join('')}
        </div>
      </div>
      <div class="panel">
        <strong style="color:#c8b07a;letter-spacing:1.5px;display:block;margin-bottom:10px;">SLOT 3 — TACTICAL BACKUP</strong>
        <div class="grid-4">
          ${availableIds.map((id) => renderWeaponCard(WEAPONS[id], 'tacticalSlot')).join('')}
        </div>
      </div>
    `;
  }

  private renderSettingsTab(): string {
    return this.settingsPanel.render();
  }

  private renderProfileTab(): string {
    const p = this.profile;
    const kd = p
      ? p.stats.deaths === 0
        ? p.stats.kills.toFixed(2)
        : (p.stats.kills / p.stats.deaths).toFixed(2)
      : '0.00';
    const acc =
      p && p.stats.shotsFired > 0
        ? Math.round((p.stats.shotsHit / p.stats.shotsFired) * 100)
        : 0;
    const xpPct = p
      ? Math.min(100, Math.round((p.currentXp / Math.max(1, p.xpForNextLevel)) * 100))
      : 0;

    return `
      <div class="section-header">
        <h2>Operator Profile, Skills & Wallet</h2>
        <p>Career progression, Operation Coins economy, 8-axis skill ratings & leaderboard</p>
      </div>
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <div class="form-row">
            <label>Guest / Display Callsign</label>
            <div class="btn-row">
              <input id="prof-callsign" class="input" style="flex:1" value="${this.store.prefs.callsign}" maxlength="20" />
              <button id="btn-save-callsign" class="btn">Save</button>
            </div>
          </div>

          <hr style="border:none;border-top:1px solid rgba(255,255,255,0.1);margin:14px 0;" />

          ${
            p
              ? `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <div>
                    <div class="badge">${p.rank} • LEVEL ${p.level}</div>
                    <h3 style="margin:6px 0 2px;">${p.username}</h3>
                  </div>
                  <div class="oc-pill">${p.inventory.coins.toLocaleString()} OC</div>
                </div>
                <div class="xp-bar-track" style="margin-bottom:4px;"><div class="xp-bar-fill" style="width:${xpPct}%"></div></div>
                <div style="font-size:11px;color:#9aa396;margin-bottom:12px;">
                  XP: ${p.currentXp} / ${p.xpForNextLevel} (Total: ${p.xp.toLocaleString()} XP) • Earned: ${p.inventory.totalCoinsEarned.toLocaleString()} OC • Spent: ${p.inventory.totalCoinsSpent.toLocaleString()} OC
                </div>

                <div class="reward-grid">
                  <div class="reward-tile"><div class="label">Kills / Deaths</div><div class="val">${p.stats.kills} / ${p.stats.deaths}</div></div>
                  <div class="reward-tile"><div class="label">K/D Ratio</div><div class="val">${kd}</div></div>
                  <div class="reward-tile"><div class="label">Headshots</div><div class="val">${p.stats.headshots}</div></div>
                  <div class="reward-tile"><div class="label">Assists</div><div class="val">${p.stats.assists}</div></div>
                  <div class="reward-tile"><div class="label">Wins / Losses</div><div class="val">${p.stats.wins} / ${p.stats.losses}</div></div>
                  <div class="reward-tile"><div class="label">MVP Awards</div><div class="val" style="color:#f5c16c;">${p.stats.mvpAwards}</div></div>
                  <div class="reward-tile"><div class="label">Accuracy</div><div class="val">${acc}%</div></div>
                  <div class="reward-tile"><div class="label">Best Streak</div><div class="val">${p.stats.bestKillStreak}</div></div>
                </div>

                <strong style="color:#c8b07a;letter-spacing:1.2px;font-size:12px;display:block;margin:10px 0 8px;">SKILL RATINGS (PERFORMANCE ANALYTICS)</strong>
                ${(
                  [
                    ['Aim Accuracy', p.skills.aimAccuracy],
                    ['Headshot Rate', p.skills.headshotAccuracy],
                    ['Recoil Control', p.skills.recoilControl],
                    ['Movement', p.skills.movementSkill],
                    ['Survival', p.skills.survivalSkill],
                    ['Objective Play', p.skills.objectivePerformance],
                    ['Team Support', p.skills.teamSupport],
                    ['Weapon Mastery', p.skills.weaponMastery],
                    ['Overall Rating', p.skills.overall]
                  ] as const
                )
                  .map(
                    ([label, val]) => `
                    <div class="skill-row">
                      <span>${label}</span>
                      <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${val}%"></div></div>
                      <strong style="text-align:right;font-family:var(--font-mono);">${val}</strong>
                    </div>
                  `
                  )
                  .join('')}

                <div class="btn-row" style="margin-top:12px;">
                  <button id="btn-logout" class="btn btn-danger">Sign Out</button>
                </div>
              `
              : `
                <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:10px;">ACCOUNT LOGIN / REGISTER (+500 OC STARTER BONUS)</strong>
                <form id="auth-form" onsubmit="return false;">
                  <div class="form-row">
                    <label for="auth-user">Username</label>
                    <input id="auth-user" class="input" autocomplete="username" placeholder="3-20 chars" />
                  </div>
                  <div class="form-row">
                    <label for="auth-pass">Password</label>
                    <input id="auth-pass" class="input" type="password" autocomplete="current-password" placeholder="Min 6 chars" />
                  </div>
                  <div class="btn-row">
                    <button id="btn-login" type="button" class="btn btn-primary">Login</button>
                    <button id="btn-register" type="button" class="btn">Create Account</button>
                  </div>
                </form>
              `
          }
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="panel">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong style="color:#c8b07a;letter-spacing:1.2px;">TOP OPERATORS LEADERBOARD</strong>
              <button id="btn-refresh-lb" class="btn" style="padding:5px 10px;font-size:11px;">Refresh</button>
            </div>
            ${
              this.leaderboard.length === 0
                ? `<p style="color:#9aa396;font-size:13px;">No ranked operators yet. Register an account and complete matches to climb the rankings!</p>`
                : `<div class="table-scroll"><table class="table">
                    <thead><tr><th>#</th><th>Operator</th><th>LVL</th><th>K/D</th><th>MVP</th><th>Score</th></tr></thead>
                    <tbody>
                      ${this.leaderboard
                        .map(
                          (l) => `<tr>
                            <td>#${l.rank}</td>
                            <td><strong>${l.username}</strong></td>
                            <td>${l.level}</td>
                            <td>${l.kdRatio}</td>
                            <td style="color:#f5c16c;">${l.mvpAwards}</td>
                            <td>${l.score}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table></div>`
            }
          </div>

          ${
            p && p.inventory.recentTransactions.length > 0
              ? `
                <div class="panel">
                  <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">RECENT COIN LEDGER</strong>
                  <div class="table-scroll"><table class="table">
                    <thead><tr><th>Activity</th><th>Amount</th><th>Balance</th></tr></thead>
                    <tbody>
                      ${p.inventory.recentTransactions
                        .slice(0, 8)
                        .map(
                          (tx) => `<tr>
                            <td style="font-size:12px;">${tx.description}</td>
                            <td style="font-family:var(--font-mono);color:${tx.amount >= 0 ? '#79eb8f' : '#e85848'};">${tx.amount >= 0 ? '+' : ''}${tx.amount} OC</td>
                            <td style="font-family:var(--font-mono);">${tx.balanceAfter} OC</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table></div>
                </div>
              `
              : ''
          }
        </div>
      </div>
    `;
  }

  private renderPauseModal(): void {
    if (this.pausedSettingsOpen) {
      this.root.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:920px;width:94vw;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <strong style="letter-spacing:1.6px;color:var(--sand);">IN-MATCH SETTINGS</strong>
              <button id="btn-pause-settings-back" class="btn btn-sm btn-primary" type="button">Back to Pause</button>
            </div>
            ${this.settingsPanel.render()}
          </div>
        </div>
      `;
      this.root.querySelector('#btn-pause-settings-back')?.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.settingsPanel.cancelKeyCapture();
        this.pausedSettingsOpen = false;
        this.render();
      });
      this.settingsPanel.bind(this.root);
      return;
    }

    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-box" style="text-align:center;">
          <div class="brand-tag">Match Paused</div>
          <h2 style="margin:6px 0 18px;letter-spacing:2px;">OPERATION STRIKE</h2>
          <div class="btn-row" style="justify-content:center;">
            <button id="btn-resume" class="btn btn-primary">Resume Combat</button>
            <button id="btn-pause-settings" class="btn">Settings</button>
            <button id="btn-pause-fullscreen" class="btn">${this.isFullscreen() ? 'Exit Fullscreen' : 'Fullscreen'}</button>
            ${
              this.pausedAsHost
                ? `<button id="btn-host-end" class="btn">End Match (Host)</button>`
                : ''
            }
            <button id="btn-leave" class="btn btn-danger">Return to Main Menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onResumeMatch();
    });
    this.root.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.pausedSettingsOpen = true;
      this.render();
    });
    this.root.querySelector('#btn-pause-fullscreen')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.toggleFullscreen();
    });
    this.root.querySelector('#btn-host-end')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onHostEndMatch();
    });
    this.root.querySelector('#btn-leave')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onLeaveMatch();
    });
  }

  private renderMatchSummaryModal(): void {
    const s = this.matchSummary!;
    const myReward =
      s.rewards?.find((r) => r.playerId === this.matchLocalPlayerId) ||
      s.rewards?.find((r) => r.username === this.store.prefs.callsign) ||
      null;

    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-box" style="max-width:740px;">
          <div class="brand-tag">Operation Complete</div>
          <h2 style="margin:6px 0 6px;letter-spacing:2px;color:#e09c3b;">VICTORY: ${s.winnerName}</h2>
          <p style="margin:0 0 12px;color:#9aa396;font-size:13px;">
            Alpha ${s.alphaScore} — Bravo ${s.bravoScore} • Duration ${s.durationSeconds}s${s.mvpName ? ` • Match MVP: <strong style="color:#f5c16c;">${s.mvpName}</strong>` : ''}
          </p>

          ${
            myReward
              ? `
                ${
                  myReward.isMvp
                    ? `<div class="mvp-banner">
                        <div>
                          <div style="font-size:11px;letter-spacing:1.5px;color:#f5c16c;">★ MATCH MVP AWARD ★</div>
                          <strong>1.5× Kill Coin Multiplier Applied (${myReward.baseKillCoins} OC → ${myReward.baseKillCoins + myReward.mvpBonusCoins} OC)</strong>
                        </div>
                        <div class="oc-pill">+${myReward.mvpBonusCoins} OC BONUS</div>
                      </div>`
                    : ''
                }
                ${
                  myReward.leveledUp
                    ? `<div class="alert-msg ok" style="margin-bottom:10px;">
                        <strong>LEVEL UP!</strong> Level ${myReward.previousLevel} → <strong>Level ${myReward.newLevel}</strong>
                        ${myReward.milestoneUnlocks.length > 0 ? ` • Unlocked: ${myReward.milestoneUnlocks.join(', ')}` : ''}
                      </div>`
                    : ''
                }
                <div class="reward-grid">
                  <div class="reward-tile"><div class="label">Kill Coins</div><div class="val">${myReward.baseKillCoins + myReward.mvpBonusCoins} OC</div></div>
                  <div class="reward-tile"><div class="label">Headshot Bonus</div><div class="val">+${myReward.headshotBonusCoins} OC</div></div>
                  <div class="reward-tile"><div class="label">Assists</div><div class="val">+${myReward.assistCoins} OC</div></div>
                  <div class="reward-tile"><div class="label">Victory / Match</div><div class="val">+${myReward.victoryCoins + myReward.participationCoins} OC</div></div>
                  <div class="reward-tile" style="border-color:rgba(245,193,108,0.6);"><div class="label">Total Earned</div><div class="val" style="color:#f5c16c;">+${myReward.totalCoins} OC</div></div>
                  <div class="reward-tile" style="border-color:rgba(121,235,143,0.5);"><div class="label">Total XP</div><div class="val" style="color:#79eb8f;">+${myReward.totalXp} XP</div></div>
                </div>
                <div style="font-size:11px;color:#9aa396;margin-bottom:12px;">
                  ${myReward.persistedOnline ? '✓ Rewards verified & credited to your Online Account.' : 'Local / Guest match summary (sign in to Online Multiplayer to bank Operation Coins).'}
                </div>
              `
              : ''
          }

          <div class="table-scroll" style="margin-bottom:16px;"><table class="table">
            <thead><tr><th>Operator</th><th>Team</th><th>K</th><th>A</th><th>D</th><th>HS</th><th>Score</th></tr></thead>
            <tbody>
              ${s.scoreboard
                .map(
                  (e) => `<tr>
                    <td>${e.name}${e.id === s.mvpPlayerId ? ' <span class="badge" style="color:#f5c16c;">MVP</span>' : ''}</td>
                    <td>${e.team.toUpperCase()}</td>
                    <td>${e.kills}</td>
                    <td>${e.assists ?? 0}</td>
                    <td>${e.deaths}</td>
                    <td>${e.headshots ?? 0}</td>
                    <td><strong>${e.score}</strong></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div>
          <div class="btn-row" style="justify-content:flex-end;">
            <button id="btn-summary-rematch" class="btn btn-primary">Rematch</button>
            <button id="btn-summary-menu" class="btn">Return to Menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-summary-rematch')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.matchSummary = null;
      this.actions.onRematch();
    });
    this.root.querySelector('#btn-summary-menu')?.addEventListener('click', () => {
      this.matchSummary = null;
      this.actions.onLeaveMatch();
    });
  }

  private bindMenuEvents(): void {
    this.root.querySelector('#btn-mobile-nav-toggle')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.mobileNavOpen = !this.mobileNavOpen;
      this.root.querySelector('.menu-overlay')?.classList.toggle('nav-open', this.mobileNavOpen);
    });
    const closeNav = () => {
      this.mobileNavOpen = false;
      this.root.querySelector('.menu-overlay')?.classList.remove('nav-open');
    };
    this.root.querySelector('#menu-drawer-backdrop')?.addEventListener('click', closeNav);
    this.root.querySelector('#btn-sidebar-close')?.addEventListener('click', closeNav);
    this.root.querySelector('#btn-fullscreen-topbar')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.toggleFullscreen();
    });
    this.root.querySelector('#btn-fullscreen-sidebar')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.toggleFullscreen();
    });

    // Sidebar nav
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        const wasMp = this.activeTab === 'multiplayer';
        this.settingsPanel.cancelKeyCapture();
        this.mobileNavOpen = false;
        this.activeTab = btn.dataset.tab as MenuTab;
        if (this.activeTab === 'multiplayer' && wasMp) this.mpScreen = 'hub';
        this.pendingPurchaseWeapon = null;
        this.statusMessage = null;
        if (this.activeTab === 'shop') {
          this.actions.onPreviewWeapon(
            this.selectedShopWeapon,
            this.profile?.inventory.weaponUpgrades[this.selectedShopWeapon]
          );
        } else if (this.activeTab === 'gunsmith') {
          this.actions.onPreviewWeapon(
            this.selectedGunsmithWeapon,
            this.profile?.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
          );
        } else if (this.activeTab === 'characters') {
          this.actions.onClearWeaponPreview();
          this.actions.onPreviewCharacter(
            this.selectedShopChar,
            this.getCharacterCosmetics(this.selectedShopChar),
            this.getCharacterAppearanceTier(this.selectedShopChar)
          );
        } else {
          this.actions.onClearWeaponPreview();
        }
        this.render();
      });
    });

    // Character Shop, Upgrades, Cosmetics & Mastery events
    this.root.querySelector('#btn-char-back')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'play';
      this.actions.onResetPreview();
      this.render();
    });

    this.root.querySelectorAll<HTMLElement>('[data-char-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.charSubView = btn.dataset.charView as 'shop' | 'upgrades' | 'cosmetics' | 'mastery';
        this.pendingPurchaseChar = null;
        this.pendingUpgradeCat = null;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-char-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.charFilter = btn.dataset.charFilter as 'all' | 'owned' | CharacterRarity;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-char-select]').forEach((card) => {
      card.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.selectedShopChar = card.dataset.charSelect!;
        this.pendingPurchaseChar = null;
        this.pendingUpgradeCat = null;
        this.actions.onPreviewCharacter(
          this.selectedShopChar,
          this.getCharacterCosmetics(this.selectedShopChar),
          this.getCharacterAppearanceTier(this.selectedShopChar)
        );
        this.render();
      });
    });

    // Interactive 3D preview rotation, drag & zoom
    if (this.charDragCleanup) {
      this.charDragCleanup();
      this.charDragCleanup = null;
    }
    const stage = this.root.querySelector('#char-preview-stage') as HTMLElement | null;
    if (stage) {
      let dragging = false;
      let lastX = 0;
      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        this.actions.onRotatePreview(dx * 0.012);
      };
      const onUp = () => {
        dragging = false;
      };
      stage.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragging = true;
        lastX = e.clientX;
      });
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      this.charDragCleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
    }
    this.root.querySelector('#btn-prev-rot-l')?.addEventListener('click', () => this.actions.onRotatePreview(-0.55));
    this.root.querySelector('#btn-prev-rot-r')?.addEventListener('click', () => this.actions.onRotatePreview(0.55));
    this.root.querySelector('#btn-prev-zoom-in')?.addEventListener('click', () => this.actions.onZoomPreview(-0.15));
    this.root.querySelector('#btn-prev-zoom-out')?.addEventListener('click', () => this.actions.onZoomPreview(0.15));
    this.root.querySelector('#btn-prev-pose')?.addEventListener('click', () => this.actions.onTogglePreviewPose());
    this.root.querySelector('#btn-prev-reset')?.addEventListener('click', () => this.actions.onResetPreview());

    // Character purchase & equip
    this.root.querySelector('#btn-buy-char')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.pendingPurchaseChar = this.selectedShopChar;
      this.render();
    });
    this.root.querySelector('#btn-cancel-char-buy')?.addEventListener('click', () => {
      this.pendingPurchaseChar = null;
      this.render();
    });
    this.root.querySelector('#btn-confirm-char-buy')?.addEventListener('click', async () => {
      if (!this.store.prefs.token) return;
      this.actions.onPlayClickSound();
      try {
        const res = await this.api.purchaseCharacter(this.store.prefs.token, this.selectedShopChar);
        this.profile = res.profile;
        this.pendingPurchaseChar = null;
        this.showNotice(`Unlocked ${getCharacterById(this.selectedShopChar).title}!`);
      } catch (err) {
        this.pendingPurchaseChar = null;
        this.showError((err as Error).message);
      }
    });
    this.root.querySelector('#btn-equip-char')?.addEventListener('click', async () => {
      if (!this.store.prefs.token) return;
      this.actions.onPlayClickSound();
      try {
        this.profile = await this.api.equipCharacter(this.store.prefs.token, this.selectedShopChar);
        this.store.updatePrefs({ selectedCharacterId: this.profile.selectedCharacterId });
        this.showNotice(`Equipped ${getCharacterById(this.selectedShopChar).title}!`);
      } catch (err) {
        this.showError((err as Error).message);
      }
    });

    // Character upgrades
    this.root.querySelectorAll<HTMLElement>('[data-req-char-upg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.pendingUpgradeCat = btn.dataset.reqCharUpg as CharacterUpgradeCategory;
        this.render();
      });
    });
    this.root.querySelector('#btn-cancel-char-upg')?.addEventListener('click', () => {
      this.pendingUpgradeCat = null;
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>('[data-confirm-char-upg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        const cat = btn.dataset.confirmCharUpg as CharacterUpgradeCategory;
        try {
          const res = await this.api.upgradeCharacter(
            this.store.prefs.token,
            this.selectedShopChar,
            cat
          );
          this.profile = res.profile;
          this.pendingUpgradeCat = null;
          this.actions.onPreviewCharacter(
            this.selectedShopChar,
            this.getCharacterCosmetics(this.selectedShopChar),
            this.getCharacterAppearanceTier(this.selectedShopChar)
          );
          this.showNotice(`Upgraded ${CHARACTER_UPGRADE_LABELS[cat].name}!`);
        } catch (err) {
          this.pendingUpgradeCat = null;
          this.showError((err as Error).message);
        }
      });
    });

    // Character cosmetics
    this.root.querySelectorAll<HTMLElement>('[data-cos-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.charCosmeticSlotFilter = btn.dataset.cosSlot as 'all' | CharacterCosmeticSlot;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-toggle-cos]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        const cosId = btn.dataset.toggleCos!;
        const equip = btn.dataset.toggleCosEq === '1';
        const isPurchase = btn.textContent?.includes('OC') && btn.dataset.armed !== '1';
        if (isPurchase) {
          btn.dataset.armed = '1';
          btn.textContent = 'Confirm Buy?';
          return;
        }
        try {
          const res = await this.api.toggleCharacterCosmetic(
            this.store.prefs.token,
            this.selectedShopChar,
            cosId,
            equip
          );
          this.profile = res.profile;
          this.actions.onPreviewCharacter(
            this.selectedShopChar,
            this.getCharacterCosmetics(this.selectedShopChar),
            this.getCharacterAppearanceTier(this.selectedShopChar)
          );
          this.showNotice(equip ? 'Cosmetic equipped!' : 'Cosmetic removed.');
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    // Character challenge claim
    this.root.querySelectorAll<HTMLElement>('[data-claim-cch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        try {
          const res = await this.api.claimCharacterChallenge(
            this.store.prefs.token,
            btn.dataset.claimCch!
          );
          this.profile = res.profile;
          this.characterChallenges = await this.api.getCharacterChallenges(this.store.prefs.token);
          this.showNotice('Character challenge reward claimed!');
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    // Weapon Shop events
    this.root.querySelectorAll<HTMLElement>('[data-shop-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.shopFilter = btn.dataset.shopFilter as 'all' | WeaponClass;
        this.pendingPurchaseWeapon = null;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-shop-weapon]').forEach((card) => {
      card.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.selectedShopWeapon = card.dataset.shopWeapon as WeaponId;
        this.pendingPurchaseWeapon = null;
        this.actions.onPreviewWeapon(
          this.selectedShopWeapon,
          this.profile?.inventory.weaponUpgrades[this.selectedShopWeapon]
        );
        this.render();
      });
    });

    this.root.querySelector('#btn-buy-weapon')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.pendingPurchaseWeapon = this.selectedShopWeapon;
      this.render();
    });

    this.root.querySelector('#btn-cancel-buy')?.addEventListener('click', () => {
      this.pendingPurchaseWeapon = null;
      this.render();
    });

    this.root.querySelector('#btn-confirm-buy')?.addEventListener('click', async () => {
      if (!this.store.prefs.token) return;
      this.actions.onPlayClickSound();
      try {
        const res = await this.api.purchaseWeapon(this.store.prefs.token, this.selectedShopWeapon);
        this.profile = res.profile;
        this.pendingPurchaseWeapon = null;
        this.showNotice(`Purchased ${WEAPONS[this.selectedShopWeapon].name}!`);
      } catch (err) {
        this.pendingPurchaseWeapon = null;
        this.showError((err as Error).message);
      }
    });

    this.root.querySelectorAll<HTMLElement>('[data-shop-equip]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        const slot = btn.dataset.shopEquip as 'primary' | 'secondary' | 'tacticalSlot';
        try {
          this.profile = await this.api.equipWeaponSlot(
            this.store.prefs.token,
            slot,
            this.selectedShopWeapon
          );
          this.store.updatePrefs({ loadout: this.profile.loadout });
          this.showNotice(`Equipped ${WEAPONS[this.selectedShopWeapon].name} to ${slot}.`);
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    this.root.querySelector('#btn-open-gunsmith-sel')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.selectedGunsmithWeapon = this.selectedShopWeapon;
      this.activeTab = 'gunsmith';
      this.actions.onPreviewWeapon(
        this.selectedGunsmithWeapon,
        this.profile?.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
      );
      this.render();
    });

    // Gunsmith events
    this.root.querySelectorAll<HTMLElement>('[data-gs-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.selectedGunsmithWeapon = btn.dataset.gsWeapon as WeaponId;
        this.actions.onPreviewWeapon(
          this.selectedGunsmithWeapon,
          this.profile?.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
        );
        this.render();
      });
    });

    this.root.querySelector('#btn-gs-upgrade')?.addEventListener('click', async (e) => {
      if (!this.store.prefs.token) return;
      this.actions.onPlayClickSound();
      const btn = e.currentTarget as HTMLButtonElement;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Confirm Upgrade?';
        return;
      }
      try {
        const res = await this.api.upgradeWeapon(this.store.prefs.token, this.selectedGunsmithWeapon);
        this.profile = res.profile;
        this.actions.onPreviewWeapon(
          this.selectedGunsmithWeapon,
          this.profile.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
        );
        this.showNotice(`Upgraded ${WEAPONS[this.selectedGunsmithWeapon].name}!`);
      } catch (err) {
        this.showError((err as Error).message);
      }
    });

    this.root.querySelectorAll<HTMLElement>('[data-gs-att]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        const attId = btn.dataset.gsAtt!;
        const equip = btn.dataset.gsAttEq === '1';
        if (btn.textContent?.includes('OC') && btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.textContent = 'Confirm Buy?';
          return;
        }
        try {
          const res = await this.api.toggleAttachment(
            this.store.prefs.token,
            this.selectedGunsmithWeapon,
            attId,
            equip
          );
          this.profile = res.profile;
          this.actions.onPreviewWeapon(
            this.selectedGunsmithWeapon,
            this.profile.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
          );
          this.showNotice(equip ? 'Attachment equipped.' : 'Attachment unequipped.');
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-gs-skin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        const skinId = btn.dataset.gsSkin!;
        if (btn.textContent?.includes('OC') && btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.textContent = 'Confirm Buy?';
          return;
        }
        try {
          const res = await this.api.equipSkin(
            this.store.prefs.token,
            this.selectedGunsmithWeapon,
            skinId
          );
          this.profile = res.profile;
          this.actions.onPreviewWeapon(
            this.selectedGunsmithWeapon,
            this.profile.inventory.weaponUpgrades[this.selectedGunsmithWeapon]
          );
          this.showNotice('Cosmetic skin applied!');
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    // Mastery & Challenge claim
    this.root.querySelectorAll<HTMLElement>('[data-claim-ch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.store.prefs.token) return;
        this.actions.onPlayClickSound();
        try {
          const res = await this.api.claimChallenge(this.store.prefs.token, btn.dataset.claimCh!);
          this.profile = res.profile;
          this.challenges = await this.api.getChallenges(this.store.prefs.token);
          this.showNotice('Challenge reward claimed!');
        } catch (err) {
          this.showError((err as Error).message);
        }
      });
    });

    this.root.querySelector('#btn-goto-profile')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'profile';
      this.actions.onClearWeaponPreview();
      this.render();
    });

    this.root.querySelector('#btn-loadout-shop')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'shop';
      this.actions.onPreviewWeapon(
        this.selectedShopWeapon,
        this.profile?.inventory.weaponUpgrades[this.selectedShopWeapon]
      );
      this.render();
    });

    // Play tab shortcuts
    this.root.querySelector('#btn-quick-online-mp')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'multiplayer';
      this.mpScreen = 'online_create';
      this.actions.onRefreshOnlineRooms();
      this.render();
    });

    this.root.querySelector('#btn-quick-local-mp')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'multiplayer';
      this.mpScreen = 'local_host';
      this.render();
    });

    // Multiplayer hub buttons
    this.root.querySelector('#mp-open-online')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.mpScreen = 'online_create';
      this.actions.onRefreshOnlineRooms();
      this.render();
    });

    this.root.querySelector('#mp-open-local')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.mpScreen = 'local_host';
      this.localProbeStatus = null;
      this.render();
    });

    this.root.querySelector('#mp-back-play')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.activeTab = 'play';
      this.render();
    });

    this.root.querySelectorAll<HTMLElement>('[data-mpscreen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.mpScreen = btn.dataset.mpscreen as MpScreen;
        this.statusMessage = null;
        this.localProbeStatus = null;
        if (this.mpScreen === 'online_hub') this.actions.onRefreshOnlineRooms();
        if (this.mpScreen === 'local_find') this.runLocalDiscoveryScan();
        this.render();
      });
    });

    // Online Create Room
    this.root.querySelector('#btn-oc-create')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      const name = (this.root.querySelector('#oc-name') as HTMLInputElement).value;
      const mapId = (this.root.querySelector('#oc-map') as HTMLSelectElement).value as MapId;
      const mode = (this.root.querySelector('#oc-mode') as HTMLSelectElement).value as GameMode;
      const maxPlayers = Number((this.root.querySelector('#oc-max') as HTMLSelectElement).value);
      const timeLimitSeconds = Number((this.root.querySelector('#oc-duration') as HTMLSelectElement).value);
      const scoreLimit = Number((this.root.querySelector('#oc-score') as HTMLSelectElement).value);
      const isPrivate = (this.root.querySelector('#oc-private') as HTMLInputElement).checked;
      const friendlyFire = (this.root.querySelector('#oc-ff') as HTMLInputElement).checked;
      const fillWithBots = (this.root.querySelector('#oc-bots') as HTMLInputElement).checked;

      this.actions.onCreateOnlineRoom({
        name,
        mapId,
        mode,
        maxPlayers,
        timeLimitSeconds,
        scoreLimit,
        isPrivate,
        friendlyFire,
        fillWithBots,
        scope: 'online'
      });
    });

    // Online Join by Code
    this.root.querySelector('#btn-oj-join')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      const name = (this.root.querySelector('#oj-name') as HTMLInputElement).value.trim();
      const code = (this.root.querySelector('#oj-code') as HTMLInputElement).value.trim();
      if (name.length >= 2) this.store.updatePrefs({ callsign: name.slice(0, 20) });
      this.onlineJoinCodeInput = code.toUpperCase();
      this.actions.onJoinOnlineByCode(code);
    });

    // Online Public Rooms
    this.root.querySelector('#btn-refresh-rooms')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onRefreshOnlineRooms();
    });
    this.root.querySelector('#btn-mp-quick')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onQuickMatch('tdm');
    });
    this.root.querySelectorAll<HTMLElement>('[data-join-online]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.actions.onJoinOnlineRoom(btn.dataset.joinOnline!);
      });
    });

    // Local Host Game
    const snapshotLocalHostForm = () => {
      const nameEl = this.root.querySelector('#lh-name') as HTMLInputElement | null;
      const mapEl = this.root.querySelector('#lh-map') as HTMLSelectElement | null;
      const modeEl = this.root.querySelector('#lh-mode') as HTMLSelectElement | null;
      const maxEl = this.root.querySelector('#lh-max') as HTMLSelectElement | null;
      const durEl = this.root.querySelector('#lh-duration') as HTMLSelectElement | null;
      const scoreEl = this.root.querySelector('#lh-score') as HTMLSelectElement | null;
      const ffEl = this.root.querySelector('#lh-ff') as HTMLInputElement | null;
      const botsEl = this.root.querySelector('#lh-bots') as HTMLInputElement | null;
      if (nameEl) this.localHostForm.name = nameEl.value;
      if (mapEl) this.localHostForm.mapId = mapEl.value as MapId;
      if (modeEl) this.localHostForm.mode = modeEl.value as GameMode;
      if (maxEl) this.localHostForm.maxPlayers = Number(maxEl.value);
      if (durEl) this.localHostForm.timeLimitSeconds = Number(durEl.value);
      if (scoreEl) this.localHostForm.scoreLimit = Number(scoreEl.value);
      if (ffEl) this.localHostForm.friendlyFire = ffEl.checked;
      if (botsEl) this.localHostForm.fillWithBots = botsEl.checked;
    };

    this.root.querySelector('#btn-lh-check')?.addEventListener('click', async () => {
      this.actions.onPlayClickSound();
      snapshotLocalHostForm();
      const url = (this.root.querySelector('#lh-url') as HTMLInputElement).value;
      this.localHostUrlInput = url;
      const res = await probeLocalHost(url);
      if (res.ok && res.info) {
        this.localHostInfo = res.info;
        const ips = res.info.addresses.length > 0 ? res.info.addresses.join(', ') : 'localhost';
        this.localProbeStatus = {
          ok: true,
          text: `Local Host Ready (${res.pingMs}ms) • LAN IPs: ${ips} • Port ${res.info.port}`
        };
      } else {
        this.localProbeStatus = { ok: false, text: res.error || 'Local host not reachable.' };
      }
      this.render();
    });

    this.root.querySelector('#btn-lh-start')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      const hostUrl = (this.root.querySelector('#lh-url') as HTMLInputElement).value;
      this.localHostUrlInput = hostUrl;
      const name = (this.root.querySelector('#lh-name') as HTMLInputElement).value;
      const mapId = (this.root.querySelector('#lh-map') as HTMLSelectElement).value as MapId;
      const mode = (this.root.querySelector('#lh-mode') as HTMLSelectElement).value as GameMode;
      const maxPlayers = Number((this.root.querySelector('#lh-max') as HTMLSelectElement).value);
      const timeLimitSeconds = Number((this.root.querySelector('#lh-duration') as HTMLSelectElement).value);
      const scoreLimit = Number((this.root.querySelector('#lh-score') as HTMLSelectElement).value);
      const friendlyFire = (this.root.querySelector('#lh-ff') as HTMLInputElement).checked;
      const fillWithBots = (this.root.querySelector('#lh-bots') as HTMLInputElement).checked;

      this.actions.onHostLocalGame(hostUrl, {
        name,
        mapId,
        mode,
        maxPlayers,
        timeLimitSeconds,
        scoreLimit,
        friendlyFire,
        fillWithBots,
        isPrivate: false,
        scope: 'local'
      });
    });

    // Local Find Games
    this.root.querySelector('#btn-scan-local')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.runLocalDiscoveryScan();
    });

    this.root.querySelectorAll<HTMLElement>('[data-join-local-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.actions.onJoinLocalHost(
          btn.dataset.joinLocalUrl!,
          btn.dataset.joinLocalRoom!,
          false
        );
      });
    });

    // Local Join by IP
    this.root.querySelector('#btn-li-test')?.addEventListener('click', async () => {
      this.actions.onPlayClickSound();
      const rawIp = (this.root.querySelector('#li-ip') as HTMLInputElement).value;
      this.localJoinIpInput = rawIp;
      const url = normalizeHostUrl(rawIp);
      const res = await probeLocalHost(url);
      if (res.ok && res.info) {
        this.localProbeStatus = {
          ok: true,
          text: `Connected to ${res.info.hostname} (${res.pingMs}ms) — ${res.info.rooms.length} open room(s) available.`
        };
      } else {
        this.localProbeStatus = { ok: false, text: res.error || 'Cannot reach local host.' };
      }
      this.render();
    });

    this.root.querySelector('#btn-li-join')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      const name = (this.root.querySelector('#li-name') as HTMLInputElement).value.trim();
      const rawIp = (this.root.querySelector('#li-ip') as HTMLInputElement).value.trim();
      const code = (this.root.querySelector('#li-code') as HTMLInputElement).value.trim();
      if (name.length >= 2) this.store.updatePrefs({ callsign: name.slice(0, 20) });
      this.localJoinIpInput = rawIp;
      this.localJoinCodeInput = code.toUpperCase();
      if (!rawIp) {
        this.showError('Enter the host LAN IP address and port (e.g. 192.168.43.10:3002).');
        return;
      }
      this.actions.onJoinLocalHost(rawIp, code, Boolean(code));
    });

    // Play / Practice / Characters / Loadout / Settings / Profile bindings
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.selectedMode = btn.dataset.mode as GameMode;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-map]').forEach((card) => {
      card.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.selectedMap = card.dataset.map as MapId;
        this.render();
      });
    });

    this.root.querySelector('#btn-continue-match')?.addEventListener('click', () => {
      const lm = this.store.getSessionState().lastMatch;
      if (!lm) return;
      if (lm.type === 'practice') {
        this.actions.onStartPractice(lm.mapId, lm.botCount);
      } else if (lm.scope === 'local') {
        this.actions.onJoinLocalHost(lm.hostUrl, lm.inviteCode || lm.roomId, Boolean(lm.inviteCode));
      } else {
        this.actions.onJoinOnlineRoom(lm.roomId, lm.inviteCode);
      }
    });

    this.root.querySelector('#btn-dismiss-continue')?.addEventListener('click', () => {
      this.store.updateSessionState({ lastMatch: null });
      this.render();
    });

    this.root.querySelector('#btn-deploy-now')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      if (this.selectedMode === 'practice' || !this.serverOnline) {
        this.actions.onStartPractice(this.selectedMap, this.practiceBots, this.practiceDifficulty);
      } else {
        this.actions.onQuickMatch(this.selectedMode, this.selectedMap);
      }
    });

    this.root.querySelector('#btn-quick-practice')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onStartPractice(this.selectedMap, this.practiceBots, this.practiceDifficulty);
    });

    const botRange = this.root.querySelector('#practice-bots-range') as HTMLInputElement | null;
    botRange?.addEventListener('input', () => {
      this.practiceBots = Number(botRange.value);
      const v = this.root.querySelector('#practice-bots-val');
      if (v) v.textContent = String(this.practiceBots);
    });

    this.root.querySelectorAll<HTMLElement>('[data-bot-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        this.practiceDifficulty = btn.dataset.botDiff as BotDifficulty;
        this.render();
      });
    });

    this.root.querySelector('#btn-start-practice')?.addEventListener('click', () => {
      this.actions.onPlayClickSound();
      this.actions.onStartPractice(this.selectedMap, this.practiceBots, this.practiceDifficulty);
    });

    this.root.querySelectorAll<HTMLElement>('[data-weapon]').forEach((card) => {
      card.addEventListener('click', () => {
        this.actions.onPlayClickSound();
        const slot = card.dataset.slot as 'primary' | 'secondary' | 'tacticalSlot';
        const wId = card.dataset.weapon as WeaponId;
        const cur = { ...this.store.prefs.loadout };
        const prevInSlot = cur[slot];
        if (prevInSlot === wId) return;
        // Swap if the chosen weapon is already equipped in another slot so all 3 slots stay unique
        for (const other of ['primary', 'secondary', 'tacticalSlot'] as const) {
          if (other !== slot && cur[other] === wId) {
            cur[other] = prevInSlot;
          }
        }
        cur[slot] = wId;
        this.store.updatePrefs({ loadout: cur });
        this.syncPrefsToServer();
        this.render();
      });
    });

    if (this.activeTab === 'settings') {
      this.settingsPanel.bind(this.root);
    }

    this.root.querySelector('#btn-save-callsign')?.addEventListener('click', () => {
      const val = (this.root.querySelector('#prof-callsign') as HTMLInputElement).value.trim();
      if (val.length >= 2) {
        this.store.updatePrefs({ callsign: val.slice(0, 20) });
        this.showNotice('Callsign updated.');
      }
    });

    this.root.querySelector('#btn-login')?.addEventListener('click', async () => {
      const u = (this.root.querySelector('#auth-user') as HTMLInputElement).value;
      const p = (this.root.querySelector('#auth-pass') as HTMLInputElement).value;
      try {
        const res = await this.api.login(u, p);
        this.profile = res.profile;
        this.store.setCachedProfile(res.profile);
        this.store.updatePrefs({
          token: res.token,
          callsign: res.profile.username,
          selectedCharacterId: res.profile.selectedCharacterId,
          loadout: res.profile.loadout
        });
        this.store.applySyncedSettings(res.profile.savedSettings);
        this.challenges = await this.api.getChallenges(res.token);
        this.characterChallenges = await this.api.getCharacterChallenges(res.token);
        this.showNotice(`Signed in as ${res.profile.username}.`);
      } catch (err) {
        this.showError((err as Error).message);
      }
    });

    this.root.querySelector('#btn-register')?.addEventListener('click', async () => {
      const u = (this.root.querySelector('#auth-user') as HTMLInputElement).value;
      const p = (this.root.querySelector('#auth-pass') as HTMLInputElement).value;
      try {
        const res = await this.api.register(u, p);
        this.profile = res.profile;
        this.store.setCachedProfile(res.profile);
        this.store.updatePrefs({
          token: res.token,
          callsign: res.profile.username,
          loadout: res.profile.loadout
        });
        this.challenges = await this.api.getChallenges(res.token);
        this.characterChallenges = await this.api.getCharacterChallenges(res.token);
        this.leaderboard = await this.api.getLeaderboard();
        this.showNotice(`Account created for ${res.profile.username} (+500 OC welcome bonus!).`);
      } catch (err) {
        this.showError((err as Error).message);
      }
    });

    this.root.querySelector('#btn-logout')?.addEventListener('click', () => {
      this.profile = null;
      this.store.setCachedProfile(null);
      this.store.updatePrefs({ token: null });
      this.showNotice('Signed out.');
    });

    this.root.querySelector('#btn-refresh-lb')?.addEventListener('click', async () => {
      this.leaderboard = await this.api.getLeaderboard();
      this.render();
    });
  }

  private async runLocalDiscoveryScan(): Promise<void> {
    this.scanningLocal = true;
    this.render();
    this.discoveredHosts = await discoverLocalHosts(
      this.localJoinIpInput ? [this.localJoinIpInput] : []
    );
    this.scanningLocal = false;
    this.render();
  }

  private syncPrefsToServer(): void {
    if (!this.store.prefs.token) return;
    this.api
      .savePreferences(
        this.store.prefs.token,
        this.store.prefs.selectedCharacterId,
        this.store.prefs.loadout,
        this.store.extractSyncedSettings()
      )
      .catch(() => {});
  }
}
