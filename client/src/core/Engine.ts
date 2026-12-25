import * as THREE from 'three';
import {
  MAPS,
  WEAPONS,
  computeEffectiveCharacterStats,
  type AnimationState,
  type CharacterCosmeticSlot,
  type GameMode,
  type LocalHostInfo,
  type MapConfig,
  type MapId,
  type NetworkScope,
  type PlayerNetworkState,
  type RoomConfig,
  type RoomStateSnapshot,
  type ScoreboardEntry,
  type Team,
  type WeaponId,
  type WeaponUpgradeState
} from '@operation-strike/shared';
import { BotManager } from '../ai/BotManager.js';
import { AudioManager } from '../audio/AudioManager.js';
import {
  createSoldierRig,
  serializeCosmeticsKey,
  setRigWeapon,
  updateSoldierAnimation,
  type SoldierRig
} from '../characters/CharacterFactory.js';
import { MapBuilder } from '../maps/MapBuilder.js';
import { ApiClient } from '../multiplayer/ApiClient.js';
import {
  normalizeHostUrl,
  probeLocalHost,
  saveRecentLanHost
} from '../multiplayer/LocalDiscovery.js';
import { NetworkClient } from '../multiplayer/NetworkClient.js';
import { PhysicsWorld } from '../physics/PhysicsWorld.js';
import { CameraController } from '../player/CameraController.js';
import { PlayerController } from '../player/PlayerController.js';
import { SettingsStore, type PracticeMatchSnapshot } from '../state/SettingsStore.js';
import { HUDManager, type MinimapActor } from '../ui/HUDManager.js';
import { MobileControls } from '../ui/MobileControls.js';
import { UIManager } from '../ui/UIManager.js';
import { resolveLocalPracticeShot } from '../weapons/ShootingSystem.js';
import { buildWeaponMesh, WeaponSystem } from '../weapons/WeaponSystem.js';
import { detectDeviceCapabilities, type DeviceCapabilityProfile } from './DeviceCapability.js';
import { InputManager } from './InputManager.js';
import { PerformanceMonitor } from './PerformanceMonitor.js';
import { RendererManager } from './RendererManager.js';
import { SceneManager } from './SceneManager.js';

interface RemoteActor {
  state: PlayerNetworkState;
  rig: SoldierRig;
  targetPos: THREE.Vector3;
  targetYaw: number;
}

export class Engine {
  private store: SettingsStore;
  private rendererMgr: RendererManager;
  private deviceProfile: DeviceCapabilityProfile;
  private perfMonitor = new PerformanceMonitor();
  private sceneMgr: SceneManager;
  private cameraCtrl: CameraController;
  private input: InputManager;
  private physics: PhysicsWorld;
  private mapBuilder: MapBuilder;
  private player: PlayerController;
  private weapons: WeaponSystem;
  private bots: BotManager;
  private audio: AudioManager;
  private hud: HUDManager;
  private mobile: MobileControls;
  private ui: UIManager;
  private network: NetworkClient;
  private api: ApiClient;

  private appState: 'menu' | 'lobby' | 'practice' | 'multiplayer' = 'menu';
  private paused = false;
  private currentMap: MapConfig = MAPS.military_base;

  // Local player match state
  private localRig: SoldierRig | null = null;
  private menuPreviewRig: SoldierRig | null = null;
  private menuWeaponPreview: THREE.Group | null = null;
  private previewYaw = 0;
  private previewZoom = 1.0; // 0.65 (close) .. 1.45 (far)
  private previewAutoRotate = true;
  private previewPose: AnimationState = 'idle';
  private localPlayerId = 'local-player';
  private localTeam: Team = 'alpha';
  private localHealth = 100;
  private localAlive = true;
  private localRespawnAt = 0;
  private localKills = 0;
  private localDeaths = 0;
  private localScore = 0;
  private practiceAlphaScore = 0;
  private practiceBravoScore = 0;
  private practiceTimeRemaining = 300;
  private practiceSaveTimer = 0;

  // Multiplayer & Lobby state
  private remoteActors = new Map<string, RemoteActor>();
  private latestSnapshot: RoomStateSnapshot | null = null;
  private activeLocalHostInfo: LocalHostInfo | null = null;
  private inputSeq = 0;
  private lastNetSendAt = 0;

  // Timing
  private lastFrameTime = performance.now();
  private lastRenderTime = performance.now();
  private lastHudPerfPush = 0;
  private fpsSmooth = 60;
  private rafId = 0;
  private inActiveFirefight = false;

  constructor(
    canvas: HTMLCanvasElement,
    hudEl: HTMLElement,
    mobileEl: HTMLElement,
    uiEl: HTMLElement
  ) {
    this.store = new SettingsStore();
    this.rendererMgr = new RendererManager(
      canvas,
      this.store.settings.graphicsQuality,
      this.store.settings.advancedGraphics
    );
    this.deviceProfile = detectDeviceCapabilities(this.rendererMgr.getWebGLContext());
    this.store.applyDetectedRecommendation(this.deviceProfile.recommendedPreset);

    this.sceneMgr = new SceneManager();
    this.sceneMgr.applyAdvanced(this.store.settings.advancedGraphics);

    this.cameraCtrl = new CameraController(this.store.settings.aimCamera.fpsFov);
    this.sceneMgr.scene.add(this.cameraCtrl.camera);

    this.input = new InputManager(canvas);
    this.physics = new PhysicsWorld();
    this.mapBuilder = new MapBuilder(this.sceneMgr.scene);
    this.player = new PlayerController();
    this.weapons = new WeaponSystem(this.sceneMgr.scene, this.cameraCtrl.camera);
    this.bots = new BotManager(this.sceneMgr.scene);
    this.audio = new AudioManager();
    this.hud = new HUDManager(hudEl);
    this.mobile = new MobileControls(mobileEl, this.input);
    this.api = new ApiClient();

    this.network = new NetworkClient({
      onConnect: (scope, url) => this.ui.setConnectionStatus(true, scope, url),
      onDisconnect: (scope) => {
        this.ui.setConnectionStatus(false, scope, this.network.serverUrl);
        if (this.appState === 'multiplayer') {
          this.hud.setBanner('CONNECTION LOST — RECONNECTING...');
        }
      },
      onConnectError: (_scope, msg) => this.ui.showError(`Connection failed: ${msg}`),
      onRoomsList: (rooms, scope) => this.ui.setRooms(rooms, scope),
      onRoomError: (msg) => {
        if (this.appState === 'menu') {
          this.store.updateSessionState({ wasInMatch: false, lastMatch: null });
        }
        this.ui.showError(msg);
      },
      onRoomKicked: (reason) => {
        this.returnToMenu();
        this.ui.showError(reason);
      },
      onRoomClosed: (reason) => {
        this.returnToMenu();
        this.ui.showError(reason);
      },
      onLobbyNotice: (msg) => this.ui.showNotice(msg),
      onRoomJoined: (payload) => this.handleRoomJoined(payload.playerId, payload.snapshot),
      onGameState: (snap) => this.handleServerState(snap),
      onShot: (shot) => this.handleServerShot(shot),
      onHitConfirm: (hit) => {
        this.hud.flashHitmarker(hit.headshot);
        this.audio.playHitmarker(hit.headshot);
      },
      onDamageTaken: (dmg) => {
        this.localHealth = dmg.health;
        this.hud.flashDamage();
      },
      onKill: (entry) => this.hud.pushKillFeed(entry),
      onMatchEnd: (summary) => {
        this.input.setEnabled(false);
        this.hud.setClickPromptVisible(false);
        this.ui.showMatchSummary(summary, this.localPlayerId);
        // Refresh profile so newly earned OC, XP, level & weapon mastery appear immediately
        void this.ui.refreshProfileFromServer();
      }
    });

    this.ui = new UIManager(uiEl, this.store, this.api, {
      onStartPractice: (mapId, botCount) => this.startPractice(mapId, botCount),
      onQuickMatch: (mode, mapId) => this.requestOnlineQuickMatch(mode, mapId),
      onCreateOnlineRoom: (cfg) => this.requestCreateOnlineRoom(cfg),
      onJoinOnlineRoom: (roomId, code) => this.requestJoinOnlineRoom(roomId, code),
      onJoinOnlineByCode: (code) => this.requestJoinOnlineByCode(code),
      onRefreshOnlineRooms: () => this.ensureOnlineAndFetchRooms(),
      onHostLocalGame: (hostUrl, cfg) => this.requestHostLocalGame(hostUrl, cfg),
      onJoinLocalHost: (hostUrl, roomIdOrCode, isCode) =>
        this.requestJoinLocalHost(hostUrl, roomIdOrCode, isCode),
      onLobbyReady: (ready) => this.network.setReady(ready),
      onLobbyTeam: (team) => this.network.setTeam(team),
      onLobbySelectCharacter: (charId) => {
        this.store.updatePrefs({ selectedCharacterId: charId });
        this.rebuildMenuPreview(charId);
        this.network.sendSelectCharacter(charId);
      },
      onLobbyUpdateConfig: (partial) => this.network.updateRoomConfig(partial),
      onLobbyKick: (playerId) => this.network.kickPlayer(playerId),
      onLobbyStartMatch: () => this.network.startMatch(),
      onHostEndMatch: () => {
        this.setPaused(false);
        this.network.endMatch();
      },
      onPreviewCharacter: (charId, cosmetics, appearanceTier) => {
        this.clearMenuWeaponPreview();
        this.rebuildMenuPreview(charId, cosmetics, appearanceTier);
      },
      onRotatePreview: (deltaRad) => {
        this.previewAutoRotate = false;
        this.previewYaw += deltaRad;
      },
      onZoomPreview: (deltaZoom) => {
        this.previewZoom = Math.max(0.62, Math.min(1.45, this.previewZoom + deltaZoom));
      },
      onResetPreview: () => {
        this.previewYaw = 0;
        this.previewZoom = 1.0;
        this.previewAutoRotate = true;
        this.previewPose = 'idle';
      },
      onTogglePreviewPose: () => {
        this.previewPose = this.previewPose === 'idle' ? 'victory' : 'idle';
      },
      onPreviewWeapon: (weaponId, upgradeState) => this.showMenuWeaponPreview(weaponId, upgradeState),
      onClearWeaponPreview: () => this.clearMenuWeaponPreview(),
      onResumeMatch: () => this.setPaused(false),
      onLeaveMatch: () => this.returnToMenu(),
      onPlayClickSound: () => this.audio.playUiClick(),
      getDeviceProfile: () => this.deviceProfile,
      getPerfSnapshot: () => this.perfMonitor.getSnapshot(),
      onOpenMobileHudEditor: (targetProfile?: 'mobile' | 'tablet') => {
        this.ui.setMenuVisible(false);
        const initialProfile =
          targetProfile ?? (this.isTabletHudActive() ? 'tablet' : 'mobile');
        this.mobile.openCustomizer(
          {
            mobile: this.store.settings.mobileHud,
            tablet: this.store.settings.tabletHud
          },
          initialProfile,
          (savedLayouts) => {
            this.store.updateSettings({
              mobileHud: savedLayouts.mobile,
              tabletHud: savedLayouts.tablet
            });
            this.ui.showNotice('Mobile & Tablet HUD layouts saved.');
          },
          () => {
            this.ui.setMenuVisible(true);
          }
        );
      }
    });

    this.wireCallbacks();
    this.applySettings();
    this.store.onChange(() => this.applySettings());
    this.bindLifecyclePersistence();
  }

  private bindLifecyclePersistence(): void {
    const saveNow = () => this.saveLiveMatchState();
    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveNow();
    });
  }

  private saveLiveMatchState(): void {
    if (this.appState === 'practice') {
      const wepSnap = this.weapons.exportSnapshot();
      const snapshot: PracticeMatchSnapshot = {
        mapId: this.currentMap.id,
        botCount: Math.max(1, this.bots.bots.length),
        health: this.localHealth,
        alive: this.localAlive,
        kills: this.localKills,
        deaths: this.localDeaths,
        score: this.localScore,
        alphaScore: this.practiceAlphaScore,
        bravoScore: this.practiceBravoScore,
        timeRemaining: this.practiceTimeRemaining,
        position: {
          x: this.player.position.x,
          y: this.player.position.y,
          z: this.player.position.z
        },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        crouching: this.player.crouching,
        prone: this.player.prone,
        cameraMode: this.cameraCtrl.mode,
        activeSlot: wepSnap.activeSlot,
        ammo: wepSnap.ammo,
        savedAt: Date.now()
      };
      this.store.updateSessionState({
        wasInMatch: true,
        lastMatch: {
          type: 'practice',
          mapId: this.currentMap.id,
          botCount: snapshot.botCount
        },
        activeMatchSnapshot: snapshot
      });
    }
  }

  async start(): Promise<void> {
    const resumeSession = this.store.getSessionState();
    await this.physics.init();
    this.setupMenuScene();

    // Check if opened via an invitation link (?mode=online&code=XXXX or ?mode=local&host=...&code=XXXX)
    const handledInvite = await this.checkUrlInviteParams();
    if (!handledInvite) {
      // Detect if current origin is a local host server or online server
      const localProbe = await probeLocalHost(window.location.origin, 1000);
      if (localProbe.ok && localProbe.info) {
        this.activeLocalHostInfo = localProbe.info;
        this.ui.setLocalHostInfo(localProbe.info, window.location.origin);
        await this.network.connect('local', window.location.origin);
      } else {
        await this.network.connect('online');
      }

      // Automatically resume the last active game after reload/navigation/browser restart
      if (resumeSession.wasInMatch && resumeSession.lastMatch) {
        if (resumeSession.lastMatch.type === 'practice') {
          this.startPractice(
            resumeSession.lastMatch.mapId,
            resumeSession.lastMatch.botCount,
            resumeSession.activeMatchSnapshot ?? undefined
          );
        } else if (resumeSession.lastMatch.type === 'multiplayer') {
          const lm = resumeSession.lastMatch;
          const ok = await this.network.connect(lm.scope, lm.hostUrl);
          if (ok) {
            if (lm.inviteCode) {
              this.network.joinByCode({
                inviteCode: lm.inviteCode,
                playerName: this.store.prefs.callsign,
                characterId: this.store.prefs.selectedCharacterId,
                weaponId: this.store.prefs.loadout.primary,
                token: this.store.prefs.token || undefined
              });
            } else {
              this.network.joinRoom({
                roomId: lm.roomId,
                playerName: this.store.prefs.callsign,
                characterId: this.store.prefs.selectedCharacterId,
                weaponId: this.store.prefs.loadout.primary,
                token: this.store.prefs.token || undefined
              });
            }
          }
        }
      }
    }

    this.lastFrameTime = performance.now();
    this.loop();
  }

  private async checkUrlInviteParams(): Promise<boolean> {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode') as NetworkScope | null;
    const code = params.get('code') || params.get('join');
    const hostParam = params.get('host');

    if (mode === 'local' && hostParam) {
      const url = normalizeHostUrl(hostParam);
      this.ui.openLocalJoinWithParams(url, code || '');
      if (code) {
        await this.requestJoinLocalHost(url, code, true);
      }
      return true;
    }

    if (code) {
      this.ui.openOnlineJoinWithCode(code);
      const ok = await this.network.connect('online');
      if (ok) {
        this.network.joinByCode({
          inviteCode: code,
          playerName: this.store.prefs.callsign,
          characterId: this.store.prefs.selectedCharacterId,
          weaponId: this.store.prefs.loadout.primary,
          token: this.store.prefs.token || undefined
        });
      }
      return true;
    }

    return false;
  }

  private wireCallbacks(): void {
    this.player.onFootstep = (sprinting) => this.audio.playFootstep(sprinting);

    this.input.onToggleCamera = () => {
      if (this.appState !== 'practice' && this.appState !== 'multiplayer') return;
      if (this.paused) return;
      const mode = this.cameraCtrl.toggleMode();
      this.syncCameraVisibility();
      this.audio.playUiClick();
      this.hud.setBanner(mode === 'tps' ? 'THIRD-PERSON CAMERA' : 'FIRST-PERSON CAMERA');
      setTimeout(() => this.hud.setBanner(null), 900);
    };

    this.input.onReload = () => {
      if ((this.appState !== 'practice' && this.appState !== 'multiplayer') || this.paused || !this.localAlive) return;
      if (this.weapons.startReload()) {
        this.audio.playReload();
        if (this.appState === 'multiplayer') {
          this.network.sendReload();
        }
      }
    };

    this.input.onSwitchWeaponSlot = (slot) => {
      if ((this.appState !== 'practice' && this.appState !== 'multiplayer') || this.paused || !this.localAlive) return;
      const wId = this.weapons.equipSlot(slot);
      if (this.localRig) setRigWeapon(this.localRig, wId);
      this.audio.playUiClick();
      if (this.appState === 'multiplayer') {
        this.network.sendSwitchWeapon(wId);
      }
    };

    this.input.onPauseToggle = () => {
      if (this.appState !== 'practice' && this.appState !== 'multiplayer') return;
      this.setPaused(!this.paused);
    };

    this.input.onPointerLockChange = (locked) => {
      if (this.appState !== 'practice' && this.appState !== 'multiplayer') return;
      const showPrompt = !locked && !this.paused && !this.isMobileControlsActive();
      this.hud.setClickPromptVisible(showPrompt);
    };

    this.input.onInputSourceChange = () => {
      this.updateMobileControlsVisibility();
    };

    this.input.onMelee = () => {
      if ((this.appState !== 'practice' && this.appState !== 'multiplayer') || this.paused || !this.localAlive) return;
      this.audio.playUiClick();
      this.cameraCtrl.addShake(0.35);
      this.hud.setBanner('MELEE STRIKE');
      setTimeout(() => this.hud.setBanner(null), 500);
    };

    this.input.onGrenade = () => {
      if ((this.appState !== 'practice' && this.appState !== 'multiplayer') || this.paused || !this.localAlive) return;
      this.audio.playGunshot('grenade_launcher', 0.85);
      this.cameraCtrl.addShake(0.5);
      const ray = this.cameraCtrl.getAimRay();
      const target = new THREE.Vector3(
        ray.origin.x + ray.direction.x * 16,
        Math.max(0.4, ray.origin.y + ray.direction.y * 16),
        ray.origin.z + ray.direction.z * 16
      );
      this.weapons.spawnExplosion(target, 3.2);
      this.hud.setBanner('FRAG GRENADE DEPLOYED');
      setTimeout(() => this.hud.setBanner(null), 700);
    };

    this.input.onInteract = () => {
      if ((this.appState !== 'practice' && this.appState !== 'multiplayer') || this.paused || !this.localAlive) return;
      this.audio.playUiClick();
    };
  }

  private applySettings(): void {
    const s = this.store.settings;
    this.rendererMgr.applyAdvanced(s.graphicsQuality, s.advancedGraphics);
    this.rendererMgr.setAccessibilityFilter(s.accessibility.colorblindMode);
    this.sceneMgr.applyAdvanced(s.advancedGraphics);
    this.sceneMgr.ensureEnvironment(this.rendererMgr.renderer);
    this.mapBuilder.setGraphicsOptions(
      s.advancedGraphics,
      this.deviceProfile.features.maxAnisotropy
    );
    this.cameraCtrl.setBaseFov(s.aimCamera.fpsFov, s.aimCamera.tpsFov);
    this.cameraCtrl.setFarPlane(this.sceneMgr.getRecommendedFarPlane());
    this.cameraCtrl.setMotionPreferences({
      headBobIntensity: s.accessibility.reducedMotion ? 0 : s.movement.headBobIntensity,
      cameraShake: !s.accessibility.reducedMotion && s.movement.cameraShake,
      cameraShakeIntensity: s.aimCamera.cameraShakeIntensity,
      cameraSmoothing: s.movement.cameraSmoothing
    });
    this.weapons.setVisualSettings(
      s.advancedGraphics.effectsQuality,
      s.advancedGraphics.particleQuality,
      s.accessibility.reducedMotion ? 0 : s.movement.weaponBobIntensity
    );
    this.input.configure(s.keyBindings, s.movement, s.aimCamera.gamepad);
    this.audio.setVolumes(s.masterVolume, s.sfxVolume, s.ambientVolume);
    this.mobile.applyLayout(this.isTabletHudActive() ? s.tabletHud : s.mobileHud);
    this.mobile.setSensitivity(
      s.aimCamera.touch.sensitivity,
      s.movement.joystickDeadzone,
      s.movement.sprintSensitivity
    );
    this.hud.applyAccessibility(s.accessibility.highContrastHud, s.accessibility.hudScale);
    this.updateMobileControlsVisibility();
  }

  private isTabletHudActive(): boolean {
    const dev = this.store.settings.inputDevice;
    if (dev === 'tablet') return true;
    if (dev === 'mobile') return false;
    return this.deviceProfile.input.isTabletViewport;
  }

  private isMobileControlsActive(): boolean {
    const dev = this.store.settings.inputDevice;
    if (dev === 'mobile' || dev === 'tablet') return true;
    if (dev === 'desktop' || dev === 'gamepad') return false;
    // Hybrid-safe Auto detection: never force touch controls if user is actively using keyboard/mouse
    if (this.input.getActiveSource() === 'touch') return true;
    if (this.deviceProfile.input.hasFinePointer && this.input.getActiveSource() === 'keyboard_mouse') {
      return false;
    }
    return this.deviceProfile.input.hasCoarsePointer && !this.deviceProfile.input.hasFinePointer;
  }

  private updateMobileControlsVisibility(): void {
    const inCombat = this.appState === 'practice' || this.appState === 'multiplayer';
    const active = inCombat && !this.paused && this.isMobileControlsActive();
    this.mobile.setVisible(active);
    document.body.classList.toggle('mobile-controls-active', active);
  }

  private setupMenuScene(): void {
    this.currentMap = MAPS.military_base;
    this.sceneMgr.applyMapAtmosphere(this.currentMap);
    this.mapBuilder.build(this.currentMap);
    this.weapons.setViewModelVisible(false);
    this.rebuildMenuPreview(this.store.prefs.selectedCharacterId);
  }

  private rebuildMenuPreview(
    characterId: string,
    cosmetics?: Partial<Record<CharacterCosmeticSlot, string>>,
    appearanceTier?: number
  ): void {
    if (this.menuPreviewRig) {
      this.sceneMgr.scene.remove(this.menuPreviewRig.root);
    }
    const cos = cosmetics ?? this.ui.getCharacterCosmetics(characterId);
    const tier = appearanceTier ?? this.ui.getCharacterAppearanceTier(characterId);
    this.menuPreviewRig = createSoldierRig(
      characterId,
      this.store.prefs.loadout.primary,
      undefined,
      'none',
      cos,
      tier
    );
    this.menuPreviewRig.root.position.set(1.2, 0, -4.5);
    this.menuPreviewRig.root.rotation.y = this.previewYaw;
    this.menuPreviewRig.root.visible = !this.menuWeaponPreview;
    this.sceneMgr.scene.add(this.menuPreviewRig.root);
  }

  private showMenuWeaponPreview(weaponId: WeaponId, upgradeState?: WeaponUpgradeState): void {
    if (this.menuWeaponPreview) {
      this.sceneMgr.scene.remove(this.menuWeaponPreview);
    }
    const mesh = buildWeaponMesh(weaponId, upgradeState);
    mesh.scale.setScalar(2.2);
    mesh.position.set(1.15, 1.35, -3.5);
    this.menuWeaponPreview = mesh;
    this.sceneMgr.scene.add(mesh);
    if (this.menuPreviewRig) this.menuPreviewRig.root.visible = false;
  }

  private clearMenuWeaponPreview(): void {
    if (this.menuWeaponPreview) {
      this.sceneMgr.scene.remove(this.menuWeaponPreview);
      this.menuWeaponPreview = null;
    }
    if (this.menuPreviewRig) this.menuPreviewRig.root.visible = true;
  }

  private clearMatchEntities(): void {
    this.bots.clear();
    if (this.localRig) {
      this.sceneMgr.scene.remove(this.localRig.root);
      this.localRig = null;
    }
    for (const actor of this.remoteActors.values()) {
      this.sceneMgr.scene.remove(actor.rig.root);
    }
    this.remoteActors.clear();
    this.latestSnapshot = null;
    this.hud.clearKillFeed();
    this.hud.setBanner(null);
  }

  private spawnLocalRig(): void {
    if (this.localRig) {
      this.sceneMgr.scene.remove(this.localRig.root);
    }
    const charId = this.store.prefs.selectedCharacterId;
    this.localRig = createSoldierRig(
      charId,
      this.weapons.getActiveWeaponId(),
      undefined,
      this.localTeam,
      this.ui.getCharacterCosmetics(charId),
      this.ui.getCharacterAppearanceTier(charId)
    );
    this.sceneMgr.scene.add(this.localRig.root);
    this.syncCameraVisibility();
  }

  private syncCameraVisibility(): void {
    const inCombat = this.appState === 'practice' || this.appState === 'multiplayer';
    const isFps = this.cameraCtrl.mode === 'fps';
    this.weapons.setViewModelVisible(isFps && this.localAlive && inCombat);
    if (this.localRig) {
      this.localRig.root.visible = !isFps && inCombat;
    }
  }

  // ==================== ONLINE & LOCAL CONNECTION FLOWS ====================

  private async ensureOnlineAndFetchRooms(): Promise<void> {
    const ok = await this.network.connect('online');
    if (ok) this.network.fetchRooms();
  }

  private async requestOnlineQuickMatch(mode: GameMode, mapId?: MapId): Promise<void> {
    const ok = await this.network.connect('online');
    if (!ok) {
      this.ui.showError('Online multiplayer server is unreachable. Start it with npm run dev:server.');
      return;
    }
    this.network.quickMatch({
      mode,
      mapId,
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary,
      token: this.store.prefs.token || undefined
    });
  }

  private async requestCreateOnlineRoom(config: Partial<RoomConfig>): Promise<void> {
    const ok = await this.network.connect('online');
    if (!ok) {
      this.ui.showError('Cannot create Online room: server is offline.');
      return;
    }
    this.activeLocalHostInfo = null;
    this.network.createRoom({
      config: { ...config, scope: 'online' },
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary,
      startInLobby: true,
      token: this.store.prefs.token || undefined
    });
  }

  private async requestJoinOnlineRoom(roomId: string, inviteCode?: string): Promise<void> {
    const ok = await this.network.connect('online');
    if (!ok) {
      this.ui.showError('Cannot join room: online server is offline.');
      return;
    }
    this.activeLocalHostInfo = null;
    this.network.joinRoom({
      roomId,
      inviteCode,
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary,
      token: this.store.prefs.token || undefined
    });
  }

  private async requestJoinOnlineByCode(code: string): Promise<void> {
    const ok = await this.network.connect('online');
    if (!ok) {
      this.ui.showError('Cannot join by code: online server is offline.');
      return;
    }
    this.activeLocalHostInfo = null;
    this.network.joinByCode({
      inviteCode: code,
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary,
      token: this.store.prefs.token || undefined
    });
  }

  private async requestHostLocalGame(hostUrl: string, config: Partial<RoomConfig>): Promise<void> {
    const normalized = normalizeHostUrl(hostUrl);
    const probe = await probeLocalHost(normalized, 2500);
    if (!probe.ok || !probe.info) {
      this.ui.showError(
        probe.error ||
          'Local Host Server not detected. Run "npm run host:local" on your computer first.'
      );
      return;
    }

    this.activeLocalHostInfo = probe.info;
    saveRecentLanHost(normalized);
    this.ui.setLocalHostInfo(probe.info, normalized);

    const ok = await this.network.connect('local', normalized);
    if (!ok) {
      this.ui.showError(`Failed to open Socket.IO connection to local host ${normalized}.`);
      return;
    }

    this.network.createRoom({
      config: { ...config, scope: 'local' },
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary,
      startInLobby: true
    });
  }

  private async requestJoinLocalHost(
    hostUrl: string,
    roomIdOrCode: string,
    isCode: boolean
  ): Promise<void> {
    const normalized = normalizeHostUrl(hostUrl);
    const probe = await probeLocalHost(normalized, 2500);
    if (!probe.ok || !probe.info) {
      this.ui.showError(probe.error || `Local host at ${normalized} is unreachable.`);
      return;
    }

    this.activeLocalHostInfo = probe.info;
    saveRecentLanHost(normalized);
    this.ui.setLocalHostInfo(probe.info, normalized);

    const ok = await this.network.connect('local', normalized);
    if (!ok) {
      this.ui.showError(`Failed to connect to local host at ${normalized}.`);
      return;
    }

    const base = {
      playerName: this.store.prefs.callsign,
      characterId: this.store.prefs.selectedCharacterId,
      weaponId: this.store.prefs.loadout.primary
    };

    if (isCode && roomIdOrCode.trim()) {
      this.network.joinByCode({ ...base, inviteCode: roomIdOrCode.trim() });
    } else if (roomIdOrCode.trim()) {
      this.network.joinRoom({ ...base, roomId: roomIdOrCode.trim() });
    } else if (probe.info.rooms.length > 0) {
      this.network.joinRoom({ ...base, roomId: probe.info.rooms[0].id });
    } else {
      this.ui.showError('Connected to local host, but no open local room is waiting. Ask the host to create a room.');
    }
  }

  // ==================== LOBBY & MATCH LIFECYCLE ====================

  private handleRoomJoined(playerId: string, snapshot: RoomStateSnapshot): void {
    this.localPlayerId = playerId;
    this.latestSnapshot = snapshot;
    this.store.updateSessionState({
      wasInMatch: true,
      lastMatch: {
        type: 'multiplayer',
        roomId: snapshot.roomId,
        inviteCode: snapshot.inviteCode,
        scope: this.network.scope,
        hostUrl: this.network.serverUrl,
        mapId: snapshot.mapId,
        mode: snapshot.mode
      }
    });

    if (snapshot.phase === 'waiting') {
      this.enterLobby(snapshot);
    } else {
      this.enterMultiplayerMatch(playerId, snapshot);
    }
  }

  private enterLobby(snapshot: RoomStateSnapshot): void {
    this.clearMatchEntities();
    this.appState = 'lobby';
    this.paused = false;
    this.latestSnapshot = snapshot;
    this.input.setEnabled(false);
    this.hud.setVisible(false);
    this.hud.setClickPromptVisible(false);
    this.mobile.setVisible(false);
    this.audio.stopAmbience();

    // Show selected map in 3D background!
    this.currentMap = MAPS[snapshot.mapId];
    this.sceneMgr.applyMapAtmosphere(this.currentMap);
    this.mapBuilder.build(this.currentMap);
    this.rebuildMenuPreview(this.store.prefs.selectedCharacterId);

    this.ui.setLobbyState(snapshot, this.localPlayerId, this.activeLocalHostInfo, this.network.serverUrl);
  }

  private startPractice(
    mapId: MapId,
    botCount: number,
    restoreSnap?: PracticeMatchSnapshot
  ): void {
    this.clearMatchEntities();
    this.clearMenuWeaponPreview();
    if (this.menuPreviewRig) {
      this.sceneMgr.scene.remove(this.menuPreviewRig.root);
      this.menuPreviewRig = null;
    }

    const canRestore =
      Boolean(restoreSnap) &&
      restoreSnap!.mapId === mapId &&
      restoreSnap!.timeRemaining > 1;

    this.appState = 'practice';
    this.paused = false;
    this.currentMap = MAPS[mapId];
    this.localTeam = 'alpha';
    this.localHealth = canRestore ? Math.max(1, restoreSnap!.health || 100) : 100;
    this.localAlive = true;
    this.localKills = canRestore ? restoreSnap!.kills : 0;
    this.localDeaths = canRestore ? restoreSnap!.deaths : 0;
    this.localScore = canRestore ? restoreSnap!.score : 0;
    this.practiceAlphaScore = canRestore ? restoreSnap!.alphaScore : 0;
    this.practiceBravoScore = canRestore ? restoreSnap!.bravoScore : 0;
    this.practiceTimeRemaining = canRestore ? restoreSnap!.timeRemaining : 300;
    this.practiceSaveTimer = 0;

    this.sceneMgr.applyMapAtmosphere(this.currentMap);
    this.mapBuilder.build(this.currentMap);

    const spawn = this.currentMap.spawns.alpha[0];
    const startPos =
      canRestore && restoreSnap!.alive
        ? { ...restoreSnap!.position }
        : { x: spawn.x, y: 0, z: spawn.z };
    const startYaw = canRestore && restoreSnap!.alive ? restoreSnap!.yaw : -Math.PI / 2;

    this.physics.loadMap(this.currentMap, startPos);
    this.player.reset(startPos, startYaw);
    if (canRestore && restoreSnap!.alive) {
      this.player.pitch = restoreSnap!.pitch;
      this.player.crouching = restoreSnap!.crouching;
      this.player.prone = restoreSnap!.prone;
    }

    this.weapons.setUpgrades(this.ui.getActiveWeaponUpgrades());
    this.weapons.setLoadout(this.store.prefs.loadout);
    if (canRestore) {
      this.weapons.restoreSnapshot({
        activeSlot: restoreSnap!.activeSlot,
        ammo: restoreSnap!.ammo
      });
      this.cameraCtrl.mode = restoreSnap!.cameraMode;
    }
    this.spawnLocalRig();
    this.syncCameraVisibility();
    this.bots.spawnBots(this.currentMap, botCount);

    this.saveLiveMatchState();

    this.ui.setMenuVisible(false);
    this.hud.setVisible(true);
    this.input.setEnabled(true);
    this.updateMobileControlsVisibility();
    this.audio.startAmbience();

    if (!this.isMobileControlsActive()) {
      this.input.requestPointerLock();
      this.hud.setClickPromptVisible(true);
    }
  }

  private enterMultiplayerMatch(playerId: string, snapshot: RoomStateSnapshot): void {
    this.clearMatchEntities();
    this.clearMenuWeaponPreview();
    if (this.menuPreviewRig) {
      this.sceneMgr.scene.remove(this.menuPreviewRig.root);
      this.menuPreviewRig = null;
    }

    this.appState = 'multiplayer';
    this.paused = false;
    this.localPlayerId = playerId;
    this.latestSnapshot = snapshot;
    this.currentMap = MAPS[snapshot.mapId];

    const me = snapshot.players.find((p) => p.id === playerId);
    this.localTeam = me ? me.team : 'alpha';
    this.localHealth = me ? me.health : 100;
    this.localAlive = me ? me.alive : true;
    const spawn = me ? me.position : this.currentMap.spawns.alpha[0];

    this.sceneMgr.applyMapAtmosphere(this.currentMap);
    this.mapBuilder.build(this.currentMap);
    this.physics.loadMap(this.currentMap, spawn);
    this.player.reset(spawn, me ? me.yaw : 0);

    this.weapons.setUpgrades(this.ui.getActiveWeaponUpgrades());
    this.weapons.setLoadout(this.store.prefs.loadout);
    this.spawnLocalRig();
    this.handleServerState(snapshot);

    this.ui.clearLobby();
    this.ui.setMenuVisible(false);
    this.hud.setVisible(true);
    this.input.setEnabled(true);
    this.updateMobileControlsVisibility();
    this.audio.startAmbience();

    if (!this.isMobileControlsActive()) {
      this.input.requestPointerLock();
      this.hud.setClickPromptVisible(true);
    }
  }

  private handleServerState(snapshot: RoomStateSnapshot): void {
    this.latestSnapshot = snapshot;

    // Transition from lobby -> active match when host starts!
    if (this.appState === 'lobby') {
      if (snapshot.phase === 'active') {
        this.enterMultiplayerMatch(this.localPlayerId, snapshot);
        return;
      }
      // Update background map if host changed map in lobby
      if (this.currentMap.id !== snapshot.mapId) {
        this.currentMap = MAPS[snapshot.mapId];
        this.sceneMgr.applyMapAtmosphere(this.currentMap);
        this.mapBuilder.build(this.currentMap);
      }
      this.ui.setLobbyState(
        snapshot,
        this.localPlayerId,
        this.activeLocalHostInfo,
        this.network.serverUrl
      );
      return;
    }

    // Transition back to lobby if match ended & room returned to waiting
    if (this.appState === 'multiplayer' && snapshot.phase === 'waiting') {
      this.enterLobby(snapshot);
      return;
    }

    if (this.appState !== 'multiplayer') return;

    const seenIds = new Set<string>();
    for (const p of snapshot.players) {
      if (p.id === this.localPlayerId) {
        const wasAlive = this.localAlive;
        this.localHealth = p.health;
        this.localAlive = p.alive;
        this.localTeam = p.team;
        this.localKills = p.kills;
        this.localDeaths = p.deaths;
        this.localScore = p.score;
        this.weapons.syncAuthoritativeAmmo(p.weaponId, p.ammo, p.reserveAmmo, p.reloading);

        if (!wasAlive && p.alive) {
          this.player.reset(p.position, p.yaw);
          this.physics.setPlayerPosition(p.position);
          this.hud.setBanner(null);
          this.syncCameraVisibility();
        } else if (wasAlive && !p.alive) {
          this.hud.setBanner('ELIMINATED — RESPAWNING...');
          this.syncCameraVisibility();
        }
        continue;
      }

      seenIds.add(p.id);
      let actor = this.remoteActors.get(p.id);
      const desiredKey = serializeCosmeticsKey(
        p.characterId,
        p.characterCosmetics,
        p.characterAppearanceTier ?? 1
      );
      if (!actor || actor.rig.cosmeticsKey !== desiredKey) {
        if (actor) this.sceneMgr.scene.remove(actor.rig.root);
        const rig = createSoldierRig(
          p.characterId,
          p.weaponId,
          p.name,
          p.team,
          p.characterCosmetics,
          p.characterAppearanceTier ?? 1
        );
        rig.root.position.set(p.position.x, p.position.y, p.position.z);
        this.sceneMgr.scene.add(rig.root);
        actor = {
          state: p,
          rig,
          targetPos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
          targetYaw: p.yaw
        };
        this.remoteActors.set(p.id, actor);
      } else {
        actor.state = p;
        actor.targetPos.set(p.position.x, p.position.y, p.position.z);
        actor.targetYaw = p.yaw;
        setRigWeapon(actor.rig, p.weaponId);
      }
    }

    for (const [id, actor] of this.remoteActors.entries()) {
      if (!seenIds.has(id)) {
        this.sceneMgr.scene.remove(actor.rig.root);
        this.remoteActors.delete(id);
      }
    }
  }

  private handleServerShot(shot: {
    shooterId: string;
    weaponId: WeaponId;
    origin: { x: number; y: number; z: number };
    hitPoint: { x: number; y: number; z: number };
    hitPlayerId: string | null;
  }): void {
    const start = new THREE.Vector3(shot.origin.x, shot.origin.y, shot.origin.z);
    const end = new THREE.Vector3(shot.hitPoint.x, shot.hitPoint.y, shot.hitPoint.z);

    if (shot.shooterId !== this.localPlayerId) {
      const isEnergy = shot.weaponId === 'energy_rifle' || shot.weaponId === 'special_railgun';
      this.weapons.spawnTracer(start, end, isEnergy ? '#38bdf8' : '#ffae66');
      const dist = start.distanceTo(
        new THREE.Vector3(this.player.position.x, this.player.position.y, this.player.position.z)
      );
      this.audio.playGunshot(shot.weaponId, Math.max(0.1, 1 - dist / 75));
    }
    if (WEAPONS[shot.weaponId].splashRadius > 0) {
      this.weapons.spawnExplosion(end, WEAPONS[shot.weaponId].splashRadius);
    }
    this.weapons.spawnImpactSparks(end, Boolean(shot.hitPlayerId));
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.saveLiveMatchState();
    }
    this.input.setEnabled(!paused);
    const isHostInMatch =
      this.appState === 'multiplayer' && this.latestSnapshot?.hostId === this.localPlayerId;
    this.ui.setPaused(paused, isHostInMatch);
    this.updateMobileControlsVisibility();
    if (!paused && !this.isMobileControlsActive()) {
      this.input.requestPointerLock();
    }
  }

  private returnToMenu(): void {
    this.store.updateSessionState({
      wasInMatch: false,
      lastMatch: null,
      activeMatchSnapshot: null
    });
    if (this.appState === 'multiplayer' || this.appState === 'lobby') {
      this.network.leaveRoom();
    }
    this.clearMatchEntities();
    this.appState = 'menu';
    this.paused = false;
    this.input.setEnabled(false);
    this.hud.setVisible(false);
    this.hud.setClickPromptVisible(false);
    this.mobile.setVisible(false);
    this.audio.stopAmbience();
    this.setupMenuScene();
    this.ui.clearLobby();
    this.ui.setMenuVisible(true);
  }

  private loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();

    // Real FPS Limit pacing (30 / 45 / 60 / 90 / 120 / Unlimited=0)
    const fpsLimit = this.store.settings.advancedGraphics.fpsLimit;
    if (fpsLimit > 0) {
      const minInterval = 1000 / fpsLimit;
      if (now - this.lastRenderTime < minInterval - 0.8) {
        return;
      }
    }

    const dtMs = Math.max(1, now - this.lastFrameTime);
    const dt = Math.min(0.05, Math.max(0.001, dtMs / 1000));
    this.lastFrameTime = now;
    this.lastRenderTime = now;
    this.sceneMgr.update(dt);
    this.mapBuilder.update(dt);

    const perf = this.perfMonitor.recordFrame(now, dtMs);
    this.fpsSmooth = perf.currentFps;

    // Adaptive Graphics evaluation (cooldown + combat-safe)
    const adaptive = this.perfMonitor.evaluateAdaptive({
      nowMs: now,
      dtMs,
      enabled: this.store.settings.adaptiveGraphics,
      inActiveCombatMoment: this.inActiveFirefight,
      currentTier: this.store.settings.graphicsQuality,
      advanced: this.store.settings.advancedGraphics
    });
    if (adaptive) {
      this.store.updateAdvancedGraphics(adaptive.advancedPatch, adaptive.nextTier);
      this.hud.showAdaptiveNotice(adaptive.reason);
    }

    // Update lightweight Performance Monitor overlay (throttled to ~4 Hz to avoid DOM overhead)
    if (now - this.lastHudPerfPush >= 250) {
      this.lastHudPerfPush = now;
      const s = this.store.settings;
      const profLabel =
        s.graphicsPreset === 'auto'
          ? `AUTO (${s.graphicsQuality.toUpperCase()})`
          : s.graphicsPreset.toUpperCase();
      this.hud.updatePerformanceMonitor({
        visible: s.showFps,
        currentFps: perf.currentFps,
        averageFps: perf.averageFps,
        minFps: perf.minFps,
        frameTimeMs: perf.frameTimeMs,
        profileLabel: profLabel,
        resolutionPct: this.rendererMgr.getEffectiveResolutionPercent()
      });
    }

    if (this.appState === 'menu' || this.appState === 'lobby') {
      this.updateMenuScene(dt, now);
    } else if (!this.paused) {
      this.updateGameplay(dt, now);
    }

    this.rendererMgr.render(this.sceneMgr.scene, this.cameraCtrl.camera);
  };

  private updateMenuScene(dt: number, now: number): void {
    const t = now * 0.00025;
    const camZ = -4.5 + 3.3 * this.previewZoom;
    const camY = 1.4 + 0.45 * this.previewZoom;
    this.cameraCtrl.camera.position.set(Math.sin(t) * 0.45, camY, camZ);
    this.cameraCtrl.camera.lookAt(1.15, 1.18, -4.5);

    if (this.menuWeaponPreview) {
      this.menuWeaponPreview.rotation.y += dt * 0.7;
      this.menuWeaponPreview.position.y = 1.35 + Math.sin(now * 0.002) * 0.06;
    } else if (this.menuPreviewRig) {
      if (this.previewAutoRotate) {
        this.previewYaw += dt * 0.45;
      }
      this.menuPreviewRig.root.rotation.y = this.previewYaw;
      updateSoldierAnimation(this.menuPreviewRig, dt, this.previewPose, 0, false);
    }
  }

  private updateGameplay(dt: number, now: number): void {
    const actions = this.input.consumeActions();
    const wCfg = this.weapons.getActiveConfig();
    const wEff = this.weapons.getActiveEffectiveStats();

    if (this.localAlive) {
      this.inActiveFirefight = actions.shoot || actions.aim;
      this.player.applyLookAdvanced(
        actions,
        this.store.settings.aimCamera,
        wCfg.id,
        actions.aim,
        this.store.settings.aimCamera.aimAssist && actions.aim ? 0.85 : 1.0
      );
      const charStats = computeEffectiveCharacterStats(
        this.store.prefs.selectedCharacterId,
        this.ui.getCharacterUpgrades(this.store.prefs.selectedCharacterId),
        false
      );
      this.player.update(
        dt,
        actions,
        this.physics,
        wEff.moveSpeedMultiplier * charStats.moveSpeedMultiplier,
        this.store.settings.movement
      );

      if (this.weapons.tryFire(actions.shoot)) {
        this.audio.playGunshot(wCfg.id, 1);
        this.player.applyRecoil(wEff.recoilPitch, wEff.recoilYaw);
        this.cameraCtrl.addShake(0.22);
        const ray = this.cameraCtrl.getAimRay();

        if (this.appState === 'practice') {
          this.handlePracticeFire(ray.origin, ray.direction, wCfg.id, actions.aim);
        } else {
          this.network.sendShoot({
            origin: ray.origin,
            direction: ray.direction,
            weaponId: wCfg.id,
            aiming: actions.aim,
            clientTime: Date.now()
          });
          const muzzleStart = new THREE.Vector3(
            ray.origin.x + ray.direction.x * 0.6,
            ray.origin.y + ray.direction.y * 0.6 - 0.1,
            ray.origin.z + ray.direction.z * 0.6
          );
          const farEnd = new THREE.Vector3(
            ray.origin.x + ray.direction.x * 65,
            ray.origin.y + ray.direction.y * 65,
            ray.origin.z + ray.direction.z * 65
          );
          const isEnergy = wCfg.id === 'energy_rifle' || wCfg.id === 'special_railgun';
          this.weapons.spawnTracer(muzzleStart, farEnd, isEnergy ? '#38bdf8' : '#ffdd88');
        }
      }
    } else if (this.appState === 'practice' && now >= this.localRespawnAt) {
      const sp =
        this.currentMap.spawns.alpha[Math.floor(Math.random() * this.currentMap.spawns.alpha.length)];
      this.player.reset({ x: sp.x, y: 0, z: sp.z }, -Math.PI / 2);
      this.physics.setPlayerPosition({ x: sp.x, y: 0, z: sp.z });
      this.localHealth = 100;
      this.localAlive = true;
      this.weapons.resetAmmo();
      this.hud.setBanner(null);
      this.syncCameraVisibility();
    }

    this.cameraCtrl.update(dt, this.player, this.physics, wEff.adsFov);
    this.weapons.update(dt, this.player.aiming, this.player.moveSpeed, this.player.grounded);

    if (this.localRig) {
      this.localRig.root.position.set(
        this.player.position.x,
        this.player.position.y,
        this.player.position.z
      );
      this.localRig.root.rotation.y = this.player.yaw;
      updateSoldierAnimation(
        this.localRig,
        dt,
        this.localAlive ? this.player.animState : 'dead',
        this.player.pitch,
        this.player.aiming
      );
    }

    if (this.appState === 'practice') {
      this.updatePracticeTick(dt, now);
    } else {
      this.updateMultiplayerTick(dt, now);
    }

    this.updateHUD(actions.scoreboard);
  }

  private handlePracticeFire(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    weaponId: WeaponId,
    aiming: boolean
  ): void {
    const results = resolveLocalPracticeShot(
      origin,
      direction,
      weaponId,
      aiming,
      this.currentMap,
      this.bots.bots
    );

    const startVec = new THREE.Vector3(
      origin.x + direction.x * 0.5,
      origin.y + direction.y * 0.5 - 0.08,
      origin.z + direction.z * 0.5
    );

    let anyHit = false;
    let anyHeadshot = false;
    const damagePerBot = new Map<string, { damage: number; headshot: boolean }>();

    for (const r of results) {
      this.weapons.spawnTracer(startVec, r.hitPoint);
      this.weapons.spawnImpactSparks(r.hitPoint, Boolean(r.hitTargetId));
      if (r.hitTargetId) {
        anyHit = true;
        anyHeadshot = anyHeadshot || r.headshot;
        const prev = damagePerBot.get(r.hitTargetId);
        if (prev) {
          prev.damage += r.damage;
          prev.headshot = prev.headshot || r.headshot;
        } else {
          damagePerBot.set(r.hitTargetId, { damage: r.damage, headshot: r.headshot });
        }
      }
    }

    if (anyHit) {
      this.hud.flashHitmarker(anyHeadshot);
      this.audio.playHitmarker(anyHeadshot);
    }

    for (const [botId, info] of damagePerBot.entries()) {
      const outcome = this.bots.damageBot(botId, info.damage);
      if (outcome?.killed) {
        this.localKills += 1;
        this.localScore += info.headshot ? 125 : 100;
        this.practiceAlphaScore += 1;
        this.hud.pushKillFeed({
          id: String(Math.random()),
          killerId: this.localPlayerId,
          killerName: this.store.prefs.callsign,
          killerTeam: 'alpha',
          victimId: outcome.bot.id,
          victimName: outcome.bot.name,
          victimTeam: 'bravo',
          weaponId,
          headshot: info.headshot,
          timestamp: Date.now()
        });
      }
    }
  }

  private updatePracticeTick(dt: number, now: number): void {
    this.practiceTimeRemaining = Math.max(0, this.practiceTimeRemaining - dt);
    this.practiceSaveTimer += dt;
    if (this.practiceSaveTimer >= 2.0) {
      this.practiceSaveTimer = 0;
      this.saveLiveMatchState();
    }
    const botShots = this.bots.update(dt, this.currentMap, this.player.position, this.localAlive);

    for (const evt of botShots) {
      this.weapons.spawnTracer(evt.origin, evt.hitPoint, '#ff7755');
      const dist = evt.origin.distanceTo(
        new THREE.Vector3(this.player.position.x, this.player.position.y, this.player.position.z)
      );
      this.audio.playGunshot(evt.bot.weaponId, Math.max(0.12, 1 - dist / 70));

      if (evt.hitPlayer && this.localAlive) {
        this.localHealth = Math.max(0, this.localHealth - evt.damage);
        this.hud.flashDamage();
        if (this.localHealth <= 0) {
          this.localAlive = false;
          this.localDeaths += 1;
          this.practiceBravoScore += 1;
          evt.bot.kills += 1;
          evt.bot.score += 100;
          this.localRespawnAt = now + 3000;
          this.hud.setBanner('ELIMINATED — RESPAWNING IN 3s');
          this.syncCameraVisibility();
          this.hud.pushKillFeed({
            id: String(Math.random()),
            killerId: evt.bot.id,
            killerName: evt.bot.name,
            killerTeam: 'bravo',
            victimId: this.localPlayerId,
            victimName: this.store.prefs.callsign,
            victimTeam: 'alpha',
            weaponId: evt.bot.weaponId,
            headshot: false,
            timestamp: Date.now()
          });
        }
      }
    }
  }

  private updateMultiplayerTick(dt: number, now: number): void {
    if (now - this.lastNetSendAt >= 48) {
      this.lastNetSendAt = now;
      this.inputSeq += 1;
      this.network.sendInput({
        seq: this.inputSeq,
        position: { ...this.player.position },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        crouching: this.player.crouching,
        aiming: this.player.aiming,
        animState: this.player.animState,
        weaponId: this.weapons.getActiveWeaponId()
      });
    }

    const lerpFactor = Math.min(1, dt * 14);
    for (const actor of this.remoteActors.values()) {
      actor.rig.root.position.lerp(actor.targetPos, lerpFactor);
      let diff = actor.targetYaw - actor.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actor.rig.root.rotation.y += diff * lerpFactor;

      updateSoldierAnimation(
        actor.rig,
        dt,
        actor.state.alive ? actor.state.animState : 'dead',
        actor.state.pitch,
        actor.state.aiming
      );
    }
  }

  private updateHUD(showScoreboard: boolean): void {
    const ammo = this.weapons.getAmmo();
    const alphaScore =
      this.appState === 'multiplayer' && this.latestSnapshot
        ? this.latestSnapshot.alphaScore
        : this.practiceAlphaScore;
    const bravoScore =
      this.appState === 'multiplayer' && this.latestSnapshot
        ? this.latestSnapshot.bravoScore
        : this.practiceBravoScore;
    const timeRemaining =
      this.appState === 'multiplayer' && this.latestSnapshot
        ? this.latestSnapshot.timeRemaining
        : this.practiceTimeRemaining;

    this.hud.updateStats({
      health: this.localHealth,
      maxHealth: 100,
      ammoMag: ammo.mag,
      ammoReserve: ammo.reserve,
      reloading: this.weapons.reloading,
      weaponId: this.weapons.getActiveWeaponId(),
      slots: this.weapons.getSlots(),
      activeSlot: this.weapons.getActiveSlot(),
      cameraMode: this.cameraCtrl.mode,
      aiming: this.player.aiming,
      kills: this.localKills,
      deaths: this.localDeaths,
      alphaScore,
      bravoScore,
      timeRemaining,
      fps: this.fpsSmooth,
      showFps: this.store.settings.showFps,
      mapName:
        this.appState === 'multiplayer'
          ? `${this.currentMap.name} (${this.network.scope.toUpperCase()} ${this.network.pingMs}ms)`
          : this.currentMap.name
    });

    const actors: MinimapActor[] = [
      {
        position: this.player.position,
        team: this.localTeam,
        isLocal: true,
        alive: this.localAlive
      }
    ];
    if (this.appState === 'practice') {
      for (const b of this.bots.bots) {
        actors.push({ position: b.position, team: b.team, isLocal: false, alive: b.alive });
      }
    } else {
      for (const r of this.remoteActors.values()) {
        actors.push({
          position: r.state.position,
          team: r.state.team,
          isLocal: false,
          alive: r.state.alive
        });
      }
    }
    this.hud.renderMinimap(this.currentMap, this.player.yaw, this.localTeam, actors);

    const entries: ScoreboardEntry[] = [];
    if (this.appState === 'practice') {
      entries.push({
        id: this.localPlayerId,
        name: this.store.prefs.callsign,
        team: 'alpha',
        characterId: this.store.prefs.selectedCharacterId,
        kills: this.localKills,
        deaths: this.localDeaths,
        assists: 0,
        headshots: 0,
        score: this.localScore,
        alive: this.localAlive,
        isBot: false,
        ping: 0
      });
      for (const b of this.bots.bots) {
        entries.push({
          id: b.id,
          name: b.name,
          team: b.team,
          characterId: b.characterId,
          kills: b.kills,
          deaths: b.deaths,
          assists: 0,
          headshots: 0,
          score: b.score,
          alive: b.alive,
          isBot: true,
          ping: 0
        });
      }
      entries.sort((a, b) => b.score - a.score);
    } else if (this.latestSnapshot) {
      for (const p of this.latestSnapshot.players) {
        entries.push({
          id: p.id,
          name: p.name,
          team: p.team,
          characterId: p.characterId,
          kills: p.kills,
          deaths: p.deaths,
          assists: 0,
          headshots: 0,
          score: p.score,
          alive: p.alive,
          isBot: p.isBot,
          ping: p.isBot ? 0 : this.network.pingMs
        });
      }
      entries.sort((a, b) => b.score - a.score);
    }

    const meta =
      this.appState === 'multiplayer'
        ? `${this.latestSnapshot?.name || 'Match'} • ${this.network.scope.toUpperCase()} • PING ${this.network.pingMs}ms`
        : `PRACTICE • ${this.currentMap.name}`;
    this.hud.updateScoreboard(showScoreboard, entries, meta);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.network.dispose();
    this.input.dispose();
    this.cameraCtrl.dispose();
    this.rendererMgr.dispose();
    this.physics.disposeWorld();
    this.audio.stopAmbience();
  }
}
