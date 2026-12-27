import type { GraphicsQuality } from './game.js';

export type GraphicsPresetMode = 'auto' | GraphicsQuality;
export type ResolvedGraphicsTier = GraphicsQuality;
export type Quality3 = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type AntiAliasingMode = 'off' | 'fxaa' | 'msaa';
export type OffLowHigh = 'off' | 'low' | 'high';
export type ViewDistanceMode = 'near' | 'medium' | 'far';
export type WeatherPreset = 'auto' | 'sunny' | 'cloudy' | 'rain' | 'fog';
export type FpsLimitOption = 0 | 30 | 45 | 60 | 90 | 120; // 0 = Unlimited

export interface AdvancedGraphicsSettings {
  textureQuality: Quality3;
  shadowQuality: ShadowQuality;
  lightingQuality: Quality3;
  antiAliasing: AntiAliasingMode;
  ambientOcclusion: OffLowHigh;
  reflections: OffLowHigh;
  effectsQuality: Quality3;
  particleQuality: Quality3;
  vegetationDensity: Quality3;
  viewDistance: ViewDistanceMode;
  weather?: WeatherPreset;
  renderResolution: number; // 50..100 percent
  postProcessing: OffLowHigh;
  motionBlur: boolean;
  bloom: boolean;
  vsync: boolean;
  fpsLimit: FpsLimitOption;
}

export type InputDeviceMode = 'auto' | 'desktop' | 'mobile' | 'tablet' | 'gamepad';

export type KeyBindingAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'reload'
  | 'interact'
  | 'fire'
  | 'aim'
  | 'weapon1'
  | 'weapon2'
  | 'weapon3'
  | 'melee'
  | 'grenade'
  | 'cameraToggle'
  | 'scoreboard'
  | 'pause';

export type KeyBindings = Record<KeyBindingAction, string>;

export interface KeyBindingConflict {
  code: string;
  actions: KeyBindingAction[];
}

export interface SensitivityProfile {
  sensitivity: number;
  horizontal: number;
  vertical: number;
  adsSensitivity: number;
  scopeSensitivity: number;
  sniperSensitivity: number;
  invertY: boolean;
}

export interface GamepadAimSettings {
  sensitivity: number;
  adsSensitivity: number;
  deadzone: number; // 0.05..0.4
  invertY: boolean;
}

export interface AimCameraSettings {
  mouse: SensitivityProfile;
  touch: SensitivityProfile;
  gamepad: GamepadAimSettings;
  aimAssist: boolean; // Fair subtle slowdown in supported modes (practice / touch), never auto-lock
  aimSmoothing: number; // 0..0.8
  fpsFov: number; // 60..110
  tpsFov: number; // 55..100
  cameraShakeIntensity: number; // 0..1
}

export type InputHoldToggle = 'hold' | 'toggle';

export interface MovementSettings {
  sprintMode: InputHoldToggle;
  autoSprint: boolean;
  crouchMode: InputHoldToggle;
  aimMode: InputHoldToggle;
  autoVault: boolean;
  sprintSensitivity: number; // 0.5..1.0 threshold
  joystickDeadzone: number; // 0.05..0.35
  movementSmoothing: number; // 0..0.6
  cameraSmoothing: number; // 0..0.6
  cameraShake: boolean;
  headBobIntensity: number; // 0..1
  weaponBobIntensity: number; // 0..1
}

export type MobileHudControlId =
  | 'joystick'
  | 'fire'
  | 'aim'
  | 'jump'
  | 'crouch'
  | 'prone'
  | 'reload'
  | 'weapon'
  | 'grenade'
  | 'melee'
  | 'cam'
  | 'pause';

export interface MobileControlSlotLayout {
  xPct: number; // 2..98 (% of viewport width)
  yPct: number; // 4..96 (% of viewport height)
  scale: number; // 0.6..1.6
  visible?: boolean; // default true
  opacity?: number; // optional per-control opacity 0.25..1.0
}

export interface MobileHudLayout {
  leftHanded: boolean;
  joystickMode: 'fixed' | 'floating';
  joystickSize: number; // 0.75..1.4
  joystickSensitivity: number; // 0.5..2.0
  buttonSize: number; // 0.75..1.35
  buttonOpacity: number; // 0.3..1.0
  controls: Record<MobileHudControlId, MobileControlSlotLayout>;
}

export type ColorblindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export interface AccessibilitySettings {
  highContrastHud: boolean;
  colorblindMode: ColorblindMode;
  reducedMotion: boolean;
  hudScale: number; // 0.8..1.25
  subtitles: boolean;
  rotatingMinimap?: boolean;
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  musicVolume: number;
}

export interface FullGameSettings {
  // Graphics
  graphicsPreset: GraphicsPresetMode; // 'auto' by default for new players
  /** @deprecated kept in sync with resolved tier for backward compatibility */
  graphicsQuality: GraphicsQuality;
  adaptiveGraphics: boolean;
  advancedGraphics: AdvancedGraphicsSettings;
  showFps: boolean;

  // Controls & Input
  inputDevice: InputDeviceMode;
  /** @deprecated kept in sync with inputDevice for backward compatibility */
  mobileControls: 'auto' | 'on' | 'off';
  keyBindings: KeyBindings;

  // Aim & Camera
  aimCamera: AimCameraSettings;
  /** @deprecated kept in sync with aimCamera for backward compatibility */
  mouseSensitivity: number;
  /** @deprecated kept in sync with aimCamera for backward compatibility */
  touchSensitivity: number;
  /** @deprecated kept in sync with aimCamera.fpsFov */
  fov: number;
  /** @deprecated kept in sync with aimCamera.mouse.invertY */
  invertY: boolean;

  // Movement
  movement: MovementSettings;

  // Mobile & Tablet HUD
  mobileHud: MobileHudLayout;
  tabletHud: MobileHudLayout;

  // Audio & Accessibility
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  musicVolume: number;
  accessibility: AccessibilitySettings;
}

/** Portable subset synced to player account across devices (excludes device-specific GPU preset). */
export interface SyncedUserSettings {
  keyBindings?: Partial<KeyBindings>;
  aimCamera?: Partial<AimCameraSettings>;
  movement?: Partial<MovementSettings>;
  mobileHud?: Partial<MobileHudLayout>;
  tabletHud?: Partial<MobileHudLayout>;
  accessibility?: Partial<AccessibilitySettings>;
  showFps?: boolean;
  adaptiveGraphics?: boolean;
  masterVolume?: number;
  sfxVolume?: number;
  ambientVolume?: number;
  musicVolume?: number;
}

export const GRAPHICS_PRESETS: Record<ResolvedGraphicsTier, AdvancedGraphicsSettings> = {
  low: {
    textureQuality: 'low',
    shadowQuality: 'off',
    lightingQuality: 'low',
    antiAliasing: 'off',
    ambientOcclusion: 'off',
    reflections: 'off',
    effectsQuality: 'low',
    particleQuality: 'low',
    vegetationDensity: 'low',
    viewDistance: 'near',
    renderResolution: 75,
    postProcessing: 'off',
    motionBlur: false,
    bloom: false,
    vsync: true,
    fpsLimit: 60
  },
  medium: {
    textureQuality: 'medium',
    shadowQuality: 'medium',
    lightingQuality: 'medium',
    antiAliasing: 'fxaa',
    ambientOcclusion: 'low',
    reflections: 'low',
    effectsQuality: 'medium',
    particleQuality: 'medium',
    vegetationDensity: 'medium',
    viewDistance: 'medium',
    renderResolution: 90,
    postProcessing: 'low',
    motionBlur: false,
    bloom: false,
    vsync: true,
    fpsLimit: 60
  },
  high: {
    textureQuality: 'high',
    shadowQuality: 'high',
    lightingQuality: 'high',
    antiAliasing: 'msaa',
    ambientOcclusion: 'high',
    reflections: 'high',
    effectsQuality: 'high',
    particleQuality: 'high',
    vegetationDensity: 'high',
    viewDistance: 'far',
    renderResolution: 100,
    postProcessing: 'high',
    motionBlur: false,
    bloom: true,
    vsync: true,
    fpsLimit: 0
  }
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'ControlLeft',
  prone: 'KeyZ',
  reload: 'KeyR',
  interact: 'KeyE',
  fire: 'Mouse0',
  aim: 'Mouse2',
  weapon1: 'Digit1',
  weapon2: 'Digit2',
  weapon3: 'Digit3',
  melee: 'KeyV',
  grenade: 'KeyG',
  cameraToggle: 'KeyC',
  scoreboard: 'Tab',
  pause: 'Escape'
};

export const KEY_BINDING_LABELS: Record<KeyBindingAction, string> = {
  moveForward: 'Move Forward',
  moveBackward: 'Move Backward',
  moveLeft: 'Move Left',
  moveRight: 'Move Right',
  jump: 'Jump',
  sprint: 'Sprint',
  crouch: 'Crouch',
  prone: 'Prone',
  reload: 'Reload',
  interact: 'Interact',
  fire: 'Fire',
  aim: 'Aim / ADS',
  weapon1: 'Primary Weapon',
  weapon2: 'Secondary Weapon',
  weapon3: 'Tactical Slot',
  melee: 'Melee Strike',
  grenade: 'Throw Grenade',
  cameraToggle: 'Toggle FPS / TPS',
  scoreboard: 'Scoreboard',
  pause: 'Pause / Settings'
};

export const DEFAULT_AIM_CAMERA: AimCameraSettings = {
  mouse: {
    sensitivity: 1.0,
    horizontal: 1.0,
    vertical: 1.0,
    adsSensitivity: 0.6,
    scopeSensitivity: 0.45,
    sniperSensitivity: 0.35,
    invertY: false
  },
  touch: {
    sensitivity: 1.0,
    horizontal: 1.0,
    vertical: 1.0,
    adsSensitivity: 0.65,
    scopeSensitivity: 0.5,
    sniperSensitivity: 0.4,
    invertY: false
  },
  gamepad: {
    sensitivity: 1.2,
    adsSensitivity: 0.6,
    deadzone: 0.14,
    invertY: false
  },
  aimAssist: true,
  aimSmoothing: 0.12,
  fpsFov: 75,
  tpsFov: 72,
  cameraShakeIntensity: 0.65
};

export const DEFAULT_MOVEMENT_SETTINGS: MovementSettings = {
  sprintMode: 'hold',
  autoSprint: false,
  crouchMode: 'hold',
  aimMode: 'hold',
  autoVault: true,
  sprintSensitivity: 0.8,
  joystickDeadzone: 0.12,
  movementSmoothing: 0.1,
  cameraSmoothing: 0.1,
  cameraShake: true,
  headBobIntensity: 0.6,
  weaponBobIntensity: 0.7
};

export const DEFAULT_MOBILE_HUD_LAYOUT: MobileHudLayout = {
  leftHanded: false,
  joystickMode: 'fixed',
  joystickSize: 1.0,
  joystickSensitivity: 1.0,
  buttonSize: 1.0,
  buttonOpacity: 0.85,
  controls: {
    joystick: { xPct: 14, yPct: 76, scale: 1.0, visible: true },
    fire: { xPct: 88, yPct: 74, scale: 1.15, visible: true },
    aim: { xPct: 76, yPct: 68, scale: 1.0, visible: true },
    jump: { xPct: 88, yPct: 54, scale: 0.95, visible: true },
    crouch: { xPct: 76, yPct: 83, scale: 0.92, visible: true },
    prone: { xPct: 65, yPct: 85, scale: 0.88, visible: true },
    reload: { xPct: 77, yPct: 54, scale: 0.92, visible: true },
    weapon: { xPct: 65, yPct: 72, scale: 0.9, visible: true },
    grenade: { xPct: 89, yPct: 40, scale: 0.88, visible: true },
    melee: { xPct: 65, yPct: 58, scale: 0.88, visible: true },
    cam: { xPct: 89, yPct: 24, scale: 0.88, visible: true },
    pause: { xPct: 92, yPct: 10, scale: 0.85, visible: true }
  }
};

export const DEFAULT_TABLET_HUD_LAYOUT: MobileHudLayout = {
  leftHanded: false,
  joystickMode: 'fixed',
  joystickSize: 1.1,
  joystickSensitivity: 1.05,
  buttonSize: 1.1,
  buttonOpacity: 0.86,
  controls: {
    joystick: { xPct: 12, yPct: 76, scale: 1.05, visible: true },
    fire: { xPct: 90, yPct: 72, scale: 1.2, visible: true },
    aim: { xPct: 80, yPct: 66, scale: 1.05, visible: true },
    jump: { xPct: 90, yPct: 52, scale: 1.0, visible: true },
    crouch: { xPct: 80, yPct: 82, scale: 0.95, visible: true },
    prone: { xPct: 71, yPct: 84, scale: 0.9, visible: true },
    reload: { xPct: 81, yPct: 52, scale: 0.95, visible: true },
    weapon: { xPct: 71, yPct: 71, scale: 0.94, visible: true },
    grenade: { xPct: 91, yPct: 38, scale: 0.92, visible: true },
    melee: { xPct: 71, yPct: 57, scale: 0.9, visible: true },
    cam: { xPct: 91, yPct: 22, scale: 0.9, visible: true },
    pause: { xPct: 94, yPct: 8, scale: 0.88, visible: true }
  }
};

export type TouchLayoutPresetId =
  | 'mobile_default'
  | 'tablet_default'
  | 'claw_4_finger'
  | 'two_thumb_compact';

export const TOUCH_HUD_PRESETS: Record<TouchLayoutPresetId, { label: string; layout: MobileHudLayout }> = {
  mobile_default: {
    label: 'Mobile Default (2-Thumb)',
    layout: DEFAULT_MOBILE_HUD_LAYOUT
  },
  tablet_default: {
    label: 'Tablet Ergonomic (Wide Reach)',
    layout: DEFAULT_TABLET_HUD_LAYOUT
  },
  claw_4_finger: {
    label: '4-Finger Claw (Top Triggers)',
    layout: {
      leftHanded: false,
      joystickMode: 'fixed',
      joystickSize: 1.0,
      joystickSensitivity: 1.1,
      buttonSize: 1.0,
      buttonOpacity: 0.85,
      controls: {
        joystick: { xPct: 14, yPct: 76, scale: 1.05, visible: true },
        fire: { xPct: 16, yPct: 22, scale: 1.2, visible: true },
        aim: { xPct: 84, yPct: 22, scale: 1.15, visible: true },
        jump: { xPct: 88, yPct: 56, scale: 1.0, visible: true },
        crouch: { xPct: 77, yPct: 72, scale: 0.95, visible: true },
        prone: { xPct: 67, yPct: 84, scale: 0.9, visible: true },
        reload: { xPct: 88, yPct: 76, scale: 1.0, visible: true },
        weapon: { xPct: 77, yPct: 54, scale: 0.92, visible: true },
        grenade: { xPct: 90, yPct: 39, scale: 0.9, visible: true },
        melee: { xPct: 67, yPct: 66, scale: 0.9, visible: true },
        cam: { xPct: 54, yPct: 12, scale: 0.85, visible: true },
        pause: { xPct: 93, yPct: 9, scale: 0.85, visible: true }
      }
    }
  },
  two_thumb_compact: {
    label: 'Compact 2-Thumb (Minimal)',
    layout: {
      leftHanded: false,
      joystickMode: 'floating',
      joystickSize: 0.95,
      joystickSensitivity: 1.0,
      buttonSize: 0.95,
      buttonOpacity: 0.82,
      controls: {
        joystick: { xPct: 15, yPct: 76, scale: 1.0, visible: true },
        fire: { xPct: 88, yPct: 75, scale: 1.2, visible: true },
        aim: { xPct: 76, yPct: 68, scale: 1.05, visible: true },
        jump: { xPct: 88, yPct: 55, scale: 0.95, visible: true },
        crouch: { xPct: 76, yPct: 84, scale: 0.92, visible: true },
        prone: { xPct: 65, yPct: 85, scale: 0.85, visible: false },
        reload: { xPct: 76, yPct: 52, scale: 0.92, visible: true },
        weapon: { xPct: 65, yPct: 72, scale: 0.9, visible: true },
        grenade: { xPct: 88, yPct: 39, scale: 0.88, visible: true },
        melee: { xPct: 65, yPct: 58, scale: 0.85, visible: false },
        cam: { xPct: 89, yPct: 22, scale: 0.85, visible: true },
        pause: { xPct: 92, yPct: 10, scale: 0.85, visible: true }
      }
    }
  }
};

export function cloneMobileHudLayout(src: MobileHudLayout): MobileHudLayout {
  return {
    ...src,
    controls: Object.fromEntries(
      Object.entries(src.controls).map(([k, v]) => [k, { ...v }])
    ) as Record<MobileHudControlId, MobileControlSlotLayout>
  };
}

export const DEFAULT_ACCESSIBILITY: AccessibilitySettings = {
  highContrastHud: false,
  colorblindMode: 'none',
  reducedMotion: false,
  hudScale: 1.0,
  subtitles: true,
  rotatingMinimap: true
};

export function createDefaultFullSettings(
  resolvedTier: ResolvedGraphicsTier = 'medium'
): FullGameSettings {
  return {
    graphicsPreset: 'auto',
    graphicsQuality: resolvedTier,
    adaptiveGraphics: true,
    advancedGraphics: { ...GRAPHICS_PRESETS[resolvedTier] },
    showFps: false,
    inputDevice: 'auto',
    mobileControls: 'auto',
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
    aimCamera: {
      mouse: { ...DEFAULT_AIM_CAMERA.mouse },
      touch: { ...DEFAULT_AIM_CAMERA.touch },
      gamepad: { ...DEFAULT_AIM_CAMERA.gamepad },
      aimAssist: DEFAULT_AIM_CAMERA.aimAssist,
      aimSmoothing: DEFAULT_AIM_CAMERA.aimSmoothing,
      fpsFov: DEFAULT_AIM_CAMERA.fpsFov,
      tpsFov: DEFAULT_AIM_CAMERA.tpsFov,
      cameraShakeIntensity: DEFAULT_AIM_CAMERA.cameraShakeIntensity
    },
    mouseSensitivity: DEFAULT_AIM_CAMERA.mouse.sensitivity,
    touchSensitivity: DEFAULT_AIM_CAMERA.touch.sensitivity,
    fov: DEFAULT_AIM_CAMERA.fpsFov,
    invertY: DEFAULT_AIM_CAMERA.mouse.invertY,
    movement: { ...DEFAULT_MOVEMENT_SETTINGS },
    mobileHud: cloneMobileHudLayout(DEFAULT_MOBILE_HUD_LAYOUT),
    tabletHud: cloneMobileHudLayout(DEFAULT_TABLET_HUD_LAYOUT),
    masterVolume: 0.75,
    sfxVolume: 0.85,
    ambientVolume: 0.45,
    musicVolume: 0.35,
    accessibility: { ...DEFAULT_ACCESSIBILITY }
  };
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

const Q3 = ['low', 'medium', 'high'] as const;
const SHADOW_Q = ['off', 'low', 'medium', 'high'] as const;
const AA_MODES = ['off', 'fxaa', 'msaa'] as const;
const OLH = ['off', 'low', 'high'] as const;
const VD = ['near', 'medium', 'far'] as const;
const FPS_OPTS = [0, 30, 45, 60, 90, 120] as const;

export function sanitizeFullSettings(
  raw: Partial<FullGameSettings> | null | undefined,
  fallbackTier: ResolvedGraphicsTier = 'medium'
): FullGameSettings {
  const base = createDefaultFullSettings(fallbackTier);
  if (!raw || typeof raw !== 'object') return base;

  const preset = pick(raw.graphicsPreset, ['auto', 'low', 'medium', 'high'] as const, base.graphicsPreset);
  const resolvedTier: ResolvedGraphicsTier =
    preset === 'auto'
      ? pick(raw.graphicsQuality, Q3, fallbackTier)
      : preset;

  const advRaw = (raw.advancedGraphics || {}) as Partial<AdvancedGraphicsSettings>;
  const presetAdv = GRAPHICS_PRESETS[resolvedTier];
  const fpsNum = Number(advRaw.fpsLimit);
  const fpsLimit: FpsLimitOption = (FPS_OPTS as readonly number[]).includes(fpsNum)
    ? (fpsNum as FpsLimitOption)
    : presetAdv.fpsLimit;

  const WEATHER_MODES: readonly WeatherPreset[] = ['auto', 'sunny', 'cloudy', 'rain', 'fog'];
  const advancedGraphics: AdvancedGraphicsSettings = {
    textureQuality: pick(advRaw.textureQuality, Q3, presetAdv.textureQuality),
    shadowQuality: pick(advRaw.shadowQuality, SHADOW_Q, presetAdv.shadowQuality),
    lightingQuality: pick(advRaw.lightingQuality, Q3, presetAdv.lightingQuality),
    antiAliasing: pick(advRaw.antiAliasing, AA_MODES, presetAdv.antiAliasing),
    ambientOcclusion: pick(advRaw.ambientOcclusion, OLH, presetAdv.ambientOcclusion),
    reflections: pick(advRaw.reflections, OLH, presetAdv.reflections),
    effectsQuality: pick(advRaw.effectsQuality, Q3, presetAdv.effectsQuality),
    particleQuality: pick(advRaw.particleQuality, Q3, presetAdv.particleQuality),
    vegetationDensity: pick(advRaw.vegetationDensity, Q3, presetAdv.vegetationDensity),
    viewDistance: pick(advRaw.viewDistance, VD, presetAdv.viewDistance),
    weather: pick(advRaw.weather, WEATHER_MODES, 'auto'),
    renderResolution: Math.round(clamp(advRaw.renderResolution, 50, 100, presetAdv.renderResolution)),
    postProcessing: pick(advRaw.postProcessing, OLH, presetAdv.postProcessing),
    motionBlur: typeof advRaw.motionBlur === 'boolean' ? advRaw.motionBlur : presetAdv.motionBlur,
    bloom: typeof advRaw.bloom === 'boolean' ? advRaw.bloom : presetAdv.bloom,
    vsync: typeof advRaw.vsync === 'boolean' ? advRaw.vsync : presetAdv.vsync,
    fpsLimit
  };

  const kb: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (raw.keyBindings && typeof raw.keyBindings === 'object') {
    for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as KeyBindingAction[]) {
      const val = raw.keyBindings[action];
      if (typeof val === 'string' && val.length >= 1 && val.length <= 24) {
        kb[action] = val;
      }
    }
  }

  const acRaw = (raw.aimCamera || {}) as Partial<AimCameraSettings>;
  const sanitizeSens = (
    src: Partial<SensitivityProfile> | undefined,
    def: SensitivityProfile,
    legacySens?: number,
    legacyInvert?: boolean
  ): SensitivityProfile => ({
    sensitivity: clamp(src?.sensitivity ?? legacySens, 0.15, 4.0, def.sensitivity),
    horizontal: clamp(src?.horizontal, 0.3, 2.5, def.horizontal),
    vertical: clamp(src?.vertical, 0.3, 2.5, def.vertical),
    adsSensitivity: clamp(src?.adsSensitivity, 0.15, 2.0, def.adsSensitivity),
    scopeSensitivity: clamp(src?.scopeSensitivity, 0.1, 2.0, def.scopeSensitivity),
    sniperSensitivity: clamp(src?.sniperSensitivity, 0.1, 2.0, def.sniperSensitivity),
    invertY: typeof src?.invertY === 'boolean' ? src.invertY : (legacyInvert ?? def.invertY)
  });

  const aimCamera: AimCameraSettings = {
    mouse: sanitizeSens(acRaw.mouse, DEFAULT_AIM_CAMERA.mouse, raw.mouseSensitivity, raw.invertY),
    touch: sanitizeSens(acRaw.touch, DEFAULT_AIM_CAMERA.touch, raw.touchSensitivity),
    gamepad: {
      sensitivity: clamp(acRaw.gamepad?.sensitivity, 0.2, 4.0, DEFAULT_AIM_CAMERA.gamepad.sensitivity),
      adsSensitivity: clamp(acRaw.gamepad?.adsSensitivity, 0.15, 2.0, DEFAULT_AIM_CAMERA.gamepad.adsSensitivity),
      deadzone: clamp(acRaw.gamepad?.deadzone, 0.05, 0.4, DEFAULT_AIM_CAMERA.gamepad.deadzone),
      invertY: typeof acRaw.gamepad?.invertY === 'boolean' ? acRaw.gamepad.invertY : false
    },
    aimAssist: typeof acRaw.aimAssist === 'boolean' ? acRaw.aimAssist : DEFAULT_AIM_CAMERA.aimAssist,
    aimSmoothing: clamp(acRaw.aimSmoothing, 0, 0.8, DEFAULT_AIM_CAMERA.aimSmoothing),
    fpsFov: Math.round(clamp(acRaw.fpsFov ?? raw.fov, 60, 110, DEFAULT_AIM_CAMERA.fpsFov)),
    tpsFov: Math.round(clamp(acRaw.tpsFov, 55, 100, DEFAULT_AIM_CAMERA.tpsFov)),
    cameraShakeIntensity: clamp(acRaw.cameraShakeIntensity, 0, 1, DEFAULT_AIM_CAMERA.cameraShakeIntensity)
  };

  const movRaw = (raw.movement || {}) as Partial<MovementSettings>;
  const movement: MovementSettings = {
    sprintMode: pick(movRaw.sprintMode, ['hold', 'toggle'] as const, DEFAULT_MOVEMENT_SETTINGS.sprintMode),
    autoSprint: typeof movRaw.autoSprint === 'boolean' ? movRaw.autoSprint : DEFAULT_MOVEMENT_SETTINGS.autoSprint,
    crouchMode: pick(movRaw.crouchMode, ['hold', 'toggle'] as const, DEFAULT_MOVEMENT_SETTINGS.crouchMode),
    aimMode: pick(movRaw.aimMode, ['hold', 'toggle'] as const, DEFAULT_MOVEMENT_SETTINGS.aimMode),
    autoVault: typeof movRaw.autoVault === 'boolean' ? movRaw.autoVault : DEFAULT_MOVEMENT_SETTINGS.autoVault,
    sprintSensitivity: clamp(movRaw.sprintSensitivity, 0.5, 1.0, DEFAULT_MOVEMENT_SETTINGS.sprintSensitivity),
    joystickDeadzone: clamp(movRaw.joystickDeadzone, 0.05, 0.35, DEFAULT_MOVEMENT_SETTINGS.joystickDeadzone),
    movementSmoothing: clamp(movRaw.movementSmoothing, 0, 0.6, DEFAULT_MOVEMENT_SETTINGS.movementSmoothing),
    cameraSmoothing: clamp(movRaw.cameraSmoothing, 0, 0.6, DEFAULT_MOVEMENT_SETTINGS.cameraSmoothing),
    cameraShake: typeof movRaw.cameraShake === 'boolean' ? movRaw.cameraShake : DEFAULT_MOVEMENT_SETTINGS.cameraShake,
    headBobIntensity: clamp(movRaw.headBobIntensity, 0, 1, DEFAULT_MOVEMENT_SETTINGS.headBobIntensity),
    weaponBobIntensity: clamp(movRaw.weaponBobIntensity, 0, 1, DEFAULT_MOVEMENT_SETTINGS.weaponBobIntensity)
  };

  const sanitizeHudLayout = (
    hudInput: Partial<MobileHudLayout> | undefined,
    fallback: MobileHudLayout
  ): MobileHudLayout => {
    const hudRaw = (hudInput || {}) as Partial<MobileHudLayout>;
    const controls = {} as Record<MobileHudControlId, MobileControlSlotLayout>;
    for (const id of Object.keys(fallback.controls) as MobileHudControlId[]) {
      const def = fallback.controls[id];
      const c = hudRaw.controls?.[id];
      controls[id] = {
        xPct: clamp(c?.xPct, 4, 96, def.xPct),
        yPct: clamp(c?.yPct, 6, 94, def.yPct),
        scale: clamp(c?.scale, 0.6, 1.6, def.scale),
        visible: typeof c?.visible === 'boolean' ? c.visible : def.visible !== false,
        opacity: c?.opacity !== undefined ? clamp(c.opacity, 0.25, 1.0, 1.0) : undefined
      };
    }
    return {
      leftHanded: typeof hudRaw.leftHanded === 'boolean' ? hudRaw.leftHanded : fallback.leftHanded,
      joystickMode: pick(hudRaw.joystickMode, ['fixed', 'floating'] as const, fallback.joystickMode),
      joystickSize: clamp(hudRaw.joystickSize, 0.75, 1.4, fallback.joystickSize),
      joystickSensitivity: clamp(hudRaw.joystickSensitivity, 0.5, 2.0, fallback.joystickSensitivity),
      buttonSize: clamp(hudRaw.buttonSize, 0.75, 1.35, fallback.buttonSize),
      buttonOpacity: clamp(hudRaw.buttonOpacity, 0.3, 1.0, fallback.buttonOpacity),
      controls
    };
  };

  const mobileHud = sanitizeHudLayout(raw.mobileHud, DEFAULT_MOBILE_HUD_LAYOUT);
  const tabletHud = sanitizeHudLayout(raw.tabletHud, DEFAULT_TABLET_HUD_LAYOUT);

  const accRaw = (raw.accessibility || {}) as Partial<AccessibilitySettings>;
  const accessibility: AccessibilitySettings = {
    highContrastHud: typeof accRaw.highContrastHud === 'boolean' ? accRaw.highContrastHud : false,
    colorblindMode: pick(
      accRaw.colorblindMode,
      ['none', 'protanopia', 'deuteranopia', 'tritanopia'] as const,
      'none'
    ),
    reducedMotion: typeof accRaw.reducedMotion === 'boolean' ? accRaw.reducedMotion : false,
    hudScale: clamp(accRaw.hudScale, 0.8, 1.25, 1.0),
    subtitles: typeof accRaw.subtitles === 'boolean' ? accRaw.subtitles : true,
    rotatingMinimap: typeof accRaw.rotatingMinimap === 'boolean' ? accRaw.rotatingMinimap : true
  };

  const inputDevice = pick(
    raw.inputDevice,
    ['auto', 'desktop', 'mobile', 'tablet', 'gamepad'] as const,
    raw.mobileControls === 'on' ? 'mobile' : raw.mobileControls === 'off' ? 'desktop' : 'auto'
  );
  const mobileControls: 'auto' | 'on' | 'off' =
    inputDevice === 'mobile' || inputDevice === 'tablet'
      ? 'on'
      : inputDevice === 'desktop' || inputDevice === 'gamepad'
        ? 'off'
        : 'auto';

  return {
    graphicsPreset: preset,
    graphicsQuality: resolvedTier,
    adaptiveGraphics: typeof raw.adaptiveGraphics === 'boolean' ? raw.adaptiveGraphics : true,
    advancedGraphics,
    showFps: typeof raw.showFps === 'boolean' ? raw.showFps : false,
    inputDevice,
    mobileControls,
    keyBindings: kb,
    aimCamera,
    mouseSensitivity: aimCamera.mouse.sensitivity,
    touchSensitivity: aimCamera.touch.sensitivity,
    fov: aimCamera.fpsFov,
    invertY: aimCamera.mouse.invertY,
    movement,
    mobileHud,
    tabletHud,
    masterVolume: clamp(raw.masterVolume, 0, 1, 0.75),
    sfxVolume: clamp(raw.sfxVolume, 0, 1, 0.85),
    ambientVolume: clamp(raw.ambientVolume, 0, 1, 0.45),
    musicVolume: clamp(raw.musicVolume, 0, 1, 0.35),
    accessibility
  };
}

export function detectKeyBindingConflicts(bindings: KeyBindings): KeyBindingConflict[] {
  const byCode = new Map<string, KeyBindingAction[]>();
  for (const [action, code] of Object.entries(bindings) as Array<[KeyBindingAction, string]>) {
    if (!code) continue;
    const list = byCode.get(code) || [];
    list.push(action);
    byCode.set(code, list);
  }
  const conflicts: KeyBindingConflict[] = [];
  for (const [code, actions] of byCode.entries()) {
    if (actions.length > 1) {
      conflicts.push({ code, actions });
    }
  }
  return conflicts;
}

export function formatKeyCodeLabel(code: string): string {
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Space') return 'SPACE';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'Escape') return 'ESC';
  if (code === 'Tab') return 'TAB';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.toUpperCase();
}
