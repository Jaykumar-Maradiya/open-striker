import {
  GRAPHICS_PRESETS,
  createDefaultFullSettings,
  sanitizeFullSettings,
  type AdvancedGraphicsSettings,
  type FullGameSettings,
  type GameMode,
  type GraphicsPresetMode,
  type MapId,
  type NetworkScope,
  type ResolvedGraphicsTier,
  type SyncedUserSettings,
  type UserProfile,
  type WeaponId,
  type WeaponLoadout
} from '@operation-strike/shared';

const SETTINGS_KEY = 'opstrike_settings_v2';
const LEGACY_SETTINGS_KEY = 'opstrike_settings_v1';
const PROFILE_LOCAL_KEY = 'opstrike_local_profile_v1';
const CACHED_PROFILE_KEY = 'opstrike_cached_profile_v1';
const SESSION_STATE_KEY = 'opstrike_session_v1';

export type LastMatchResume =
  | {
      type: 'practice';
      mapId: MapId;
      botCount: number;
    }
  | {
      type: 'multiplayer';
      roomId: string;
      inviteCode?: string;
      scope: NetworkScope;
      hostUrl: string;
      mapId: MapId;
      mode: GameMode;
    };

export interface PracticeMatchSnapshot {
  mapId: MapId;
  botCount: number;
  health: number;
  alive: boolean;
  kills: number;
  deaths: number;
  score: number;
  alphaScore: number;
  bravoScore: number;
  timeRemaining: number;
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  crouching: boolean;
  prone: boolean;
  cameraMode: 'fps' | 'tps';
  activeSlot: 0 | 1 | 2;
  ammo: Record<string, { mag: number; reserve: number }>;
  savedAt: number;
}

export interface SessionContinueState {
  activeTab: string;
  mpScreen: string;
  charSubView: string;
  settingsSubTab: string;
  selectedMap: MapId;
  selectedMode: GameMode;
  practiceBots: number;
  selectedShopChar: string;
  selectedShopWeapon: WeaponId;
  selectedGunsmithWeapon: WeaponId;
  wasInMatch: boolean;
  lastMatch: LastMatchResume | null;
  activeMatchSnapshot: PracticeMatchSnapshot | null;
}

const DEFAULT_SESSION_STATE: SessionContinueState = {
  activeTab: 'play',
  mpScreen: 'hub',
  charSubView: 'shop',
  settingsSubTab: 'graphics',
  selectedMap: 'military_base',
  selectedMode: 'tdm',
  practiceBots: 5,
  selectedShopChar: 'vanguard',
  selectedShopWeapon: 'assault_rifle',
  selectedGunsmithWeapon: 'pistol',
  wasInMatch: false,
  lastMatch: null,
  activeMatchSnapshot: null
};

export interface LocalPlayerPrefs {
  callsign: string;
  selectedCharacterId: string;
  loadout: WeaponLoadout;
  token: string | null;
  practiceBadges?: string[];
}

export const DEFAULT_PREFS: LocalPlayerPrefs = {
  callsign: 'Operator-' + Math.floor(100 + Math.random() * 900),
  selectedCharacterId: 'vanguard',
  loadout: {
    primary: 'assault_rifle',
    secondary: 'pistol',
    tacticalSlot: 'smg'
  },
  token: null
};

export class SettingsStore {
  settings: FullGameSettings;
  prefs: LocalPlayerPrefs;
  recommendedTier: ResolvedGraphicsTier = 'medium';
  private listeners: Array<() => void> = [];
  private hasStoredSettings = false;

  constructor(recommendedTier: ResolvedGraphicsTier = 'medium') {
    this.recommendedTier = recommendedTier;
    this.settings = this.loadSettings(recommendedTier);
    this.prefs = this.loadPrefs();
  }

  private loadSettings(recommendedTier: ResolvedGraphicsTier): FullGameSettings {
    try {
      const rawV2 = localStorage.getItem(SETTINGS_KEY);
      if (rawV2) {
        this.hasStoredSettings = true;
        return sanitizeFullSettings(JSON.parse(rawV2), recommendedTier);
      }
      const rawV1 = localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (rawV1) {
        this.hasStoredSettings = true;
        const parsed = JSON.parse(rawV1);
        return sanitizeFullSettings(
          {
            ...parsed,
            graphicsPreset: 'auto',
            graphicsQuality: recommendedTier
          },
          recommendedTier
        );
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultFullSettings(recommendedTier);
  }

  /** Called once WebGL capability detection finishes; applies Auto recommendation without overriding manual choices. */
  applyDetectedRecommendation(recommendedTier: ResolvedGraphicsTier): void {
    this.recommendedTier = recommendedTier;
    if (this.settings.graphicsPreset === 'auto') {
      const next = sanitizeFullSettings(
        {
          ...this.settings,
          graphicsPreset: 'auto',
          graphicsQuality: recommendedTier,
          advancedGraphics: this.hasStoredSettings
            ? this.settings.advancedGraphics
            : { ...GRAPHICS_PRESETS[recommendedTier] }
        },
        recommendedTier
      );
      this.settings = next;
      this.saveSettings();
      this.notify();
    }
  }

  private loadPrefs(): LocalPlayerPrefs {
    try {
      const raw = localStorage.getItem(PROFILE_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_PREFS,
          ...parsed,
          loadout: { ...DEFAULT_PREFS.loadout, ...(parsed.loadout || {}) }
        };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_PREFS, loadout: { ...DEFAULT_PREFS.loadout } };
  }

  setGraphicsPreset(preset: GraphicsPresetMode): void {
    const resolved: ResolvedGraphicsTier = preset === 'auto' ? this.recommendedTier : preset;
    this.settings = sanitizeFullSettings(
      {
        ...this.settings,
        graphicsPreset: preset,
        graphicsQuality: resolved,
        advancedGraphics: { ...GRAPHICS_PRESETS[resolved] }
      },
      this.recommendedTier
    );
    this.saveSettings();
    this.notify();
  }

  updateAdvancedGraphics(
    adv: Partial<AdvancedGraphicsSettings>,
    nextTier?: ResolvedGraphicsTier
  ): void {
    this.settings = sanitizeFullSettings(
      {
        ...this.settings,
        graphicsQuality: nextTier ?? this.settings.graphicsQuality,
        advancedGraphics: {
          ...this.settings.advancedGraphics,
          ...adv
        }
      },
      this.recommendedTier
    );
    this.saveSettings();
    this.notify();
  }

  updateSettings(partial: Partial<FullGameSettings>): void {
    this.settings = sanitizeFullSettings(
      {
        ...this.settings,
        ...partial,
        advancedGraphics: partial.advancedGraphics
          ? { ...this.settings.advancedGraphics, ...partial.advancedGraphics }
          : this.settings.advancedGraphics,
        keyBindings: partial.keyBindings
          ? { ...this.settings.keyBindings, ...partial.keyBindings }
          : this.settings.keyBindings,
        aimCamera: partial.aimCamera
          ? {
              ...this.settings.aimCamera,
              ...partial.aimCamera,
              mouse: { ...this.settings.aimCamera.mouse, ...(partial.aimCamera.mouse || {}) },
              touch: { ...this.settings.aimCamera.touch, ...(partial.aimCamera.touch || {}) },
              gamepad: { ...this.settings.aimCamera.gamepad, ...(partial.aimCamera.gamepad || {}) }
            }
          : this.settings.aimCamera,
        movement: partial.movement
          ? { ...this.settings.movement, ...partial.movement }
          : this.settings.movement,
        mobileHud: partial.mobileHud
          ? {
              ...this.settings.mobileHud,
              ...partial.mobileHud,
              controls: partial.mobileHud.controls
                ? { ...this.settings.mobileHud.controls, ...partial.mobileHud.controls }
                : this.settings.mobileHud.controls
            }
          : this.settings.mobileHud,
        tabletHud: partial.tabletHud
          ? {
              ...this.settings.tabletHud,
              ...partial.tabletHud,
              controls: partial.tabletHud.controls
                ? { ...this.settings.tabletHud.controls, ...partial.tabletHud.controls }
                : this.settings.tabletHud.controls
            }
          : this.settings.tabletHud,
        accessibility: partial.accessibility
          ? { ...this.settings.accessibility, ...partial.accessibility }
          : this.settings.accessibility
      },
      this.recommendedTier
    );
    this.saveSettings();
    this.notify();
  }

  resetAllToDefaults(): void {
    this.settings = createDefaultFullSettings(this.recommendedTier);
    this.saveSettings();
    this.notify();
  }

  /** Portable subset for cross-device account sync (excludes device-bound GPU preset). */
  extractSyncedSettings(): SyncedUserSettings {
    return {
      keyBindings: { ...this.settings.keyBindings },
      aimCamera: {
        mouse: { ...this.settings.aimCamera.mouse },
        touch: { ...this.settings.aimCamera.touch },
        gamepad: { ...this.settings.aimCamera.gamepad },
        aimAssist: this.settings.aimCamera.aimAssist,
        aimSmoothing: this.settings.aimCamera.aimSmoothing,
        fpsFov: this.settings.aimCamera.fpsFov,
        tpsFov: this.settings.aimCamera.tpsFov,
        cameraShakeIntensity: this.settings.aimCamera.cameraShakeIntensity
      },
      movement: { ...this.settings.movement },
      mobileHud: this.settings.mobileHud,
      tabletHud: this.settings.tabletHud,
      accessibility: { ...this.settings.accessibility },
      showFps: this.settings.showFps,
      adaptiveGraphics: this.settings.adaptiveGraphics,
      masterVolume: this.settings.masterVolume,
      sfxVolume: this.settings.sfxVolume,
      ambientVolume: this.settings.ambientVolume,
      musicVolume: this.settings.musicVolume
    };
  }

  /** Restores synced account controls/aim/movement/HUD while keeping current device graphics profile adapted. */
  applySyncedSettings(synced?: SyncedUserSettings): void {
    if (!synced || typeof synced !== 'object') return;
    this.updateSettings({
      keyBindings: synced.keyBindings as FullGameSettings['keyBindings'],
      aimCamera: synced.aimCamera as FullGameSettings['aimCamera'],
      movement: synced.movement as FullGameSettings['movement'],
      mobileHud: synced.mobileHud as FullGameSettings['mobileHud'],
      tabletHud: synced.tabletHud as FullGameSettings['tabletHud'],
      accessibility: synced.accessibility as FullGameSettings['accessibility'],
      showFps: synced.showFps,
      adaptiveGraphics: synced.adaptiveGraphics,
      masterVolume: synced.masterVolume,
      sfxVolume: synced.sfxVolume,
      ambientVolume: synced.ambientVolume,
      musicVolume: synced.musicVolume
    });
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
      this.hasStoredSettings = true;
    } catch {
      // ignore
    }
  }

  updatePrefs(partial: Partial<LocalPlayerPrefs>): void {
    this.prefs = { ...this.prefs, ...partial };
    try {
      localStorage.setItem(PROFILE_LOCAL_KEY, JSON.stringify(this.prefs));
    } catch {
      // ignore
    }
    this.notify();
  }

  getCachedProfile(): UserProfile | null {
    try {
      const raw = localStorage.getItem(CACHED_PROFILE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  }

  setCachedProfile(profile: UserProfile | null): void {
    try {
      if (profile) {
        localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
      } else {
        localStorage.removeItem(CACHED_PROFILE_KEY);
      }
    } catch {
      // ignore
    }
  }

  getSessionState(): SessionContinueState {
    try {
      const raw = localStorage.getItem(SESSION_STATE_KEY);
      if (raw) {
        return { ...DEFAULT_SESSION_STATE, ...JSON.parse(raw) };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_SESSION_STATE };
  }

  updateSessionState(partial: Partial<SessionContinueState>): void {
    try {
      const next = { ...this.getSessionState(), ...partial };
      localStorage.setItem(SESSION_STATE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  onChange(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}
