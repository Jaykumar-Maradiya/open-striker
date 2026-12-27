import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_MOBILE_HUD_LAYOUT,
  DEFAULT_TABLET_HUD_LAYOUT,
  GRAPHICS_PRESETS,
  KEY_BINDING_LABELS,
  TOUCH_HUD_PRESETS,
  cloneMobileHudLayout,
  detectKeyBindingConflicts,
  formatKeyCodeLabel,
  type AdvancedGraphicsSettings,
  type ColorblindMode,
  type FpsLimitOption,
  type GraphicsPresetMode,
  type InputDeviceMode,
  type KeyBindingAction,
  type Quality3,
  type TouchLayoutPresetId
} from '@operation-strike/shared';
import type { DeviceCapabilityProfile } from '../core/DeviceCapability.js';
import type { PerformanceSnapshot } from '../core/PerformanceMonitor.js';
import type { SettingsStore } from '../state/SettingsStore.js';

export type SettingsSubTab =
  | 'graphics'
  | 'advanced'
  | 'performance'
  | 'controls'
  | 'mobile_hud'
  | 'aim_camera'
  | 'movement'
  | 'accessibility';

const SUB_TABS: Array<{ id: SettingsSubTab; label: string }> = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'advanced', label: 'Advanced Graphics' },
  { id: 'performance', label: 'Performance' },
  { id: 'controls', label: 'Controls' },
  { id: 'mobile_hud', label: 'Mobile HUD' },
  { id: 'aim_camera', label: 'Aim & Camera' },
  { id: 'movement', label: 'Movement' },
  { id: 'accessibility', label: 'Accessibility' }
];

export class SettingsPanel {
  activeTab: SettingsSubTab = 'graphics';
  private hudProfileEdit: 'mobile' | 'tablet' | null = null;
  private draftAdvanced: AdvancedGraphicsSettings | null = null;
  private listeningAction: KeyBindingAction | null = null;
  private keyCaptureCleanup: (() => void) | null = null;

  constructor(
    private store: SettingsStore,
    private getDeviceProfile: () => DeviceCapabilityProfile,
    private getPerfSnapshot: () => PerformanceSnapshot,
    private onOpenMobileHudEditor: (targetProfile?: 'mobile' | 'tablet') => void,
    private onSettingsSynced: () => void,
    private onNotice: (msg: string) => void,
    private requestRender: () => void
  ) {}

  private hasUnsavedAdvanced(): boolean {
    if (!this.draftAdvanced) return false;
    return JSON.stringify(this.draftAdvanced) !== JSON.stringify(this.store.settings.advancedGraphics);
  }

  private getWorkingAdvanced(): AdvancedGraphicsSettings {
    if (!this.draftAdvanced) {
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
    }
    return this.draftAdvanced;
  }

  cancelKeyCapture(): void {
    if (this.keyCaptureCleanup) {
      this.keyCaptureCleanup();
      this.keyCaptureCleanup = null;
    }
    this.listeningAction = null;
  }

  render(): string {
    const s = this.store.settings;
    const cap = this.getDeviceProfile();
    const perf = this.getPerfSnapshot();
    const activeProfileText =
      s.graphicsPreset === 'auto'
        ? `AUTO (${s.graphicsQuality.toUpperCase()})`
        : s.graphicsPreset.toUpperCase();

    return `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <h2>System Settings</h2>
          <p>Graphics, Device Auto-Detection, Adaptive Performance, Controls & Mobile HUD</p>
        </div>
        <div class="btn-row">
          <span class="badge">PROFILE: ${activeProfileText}</span>
          <span class="badge">RECOMMENDED: ${cap.recommendedPreset.toUpperCase()}</span>
          <span class="badge" style="color:#79eb8f;">LIVE: ${perf.currentFps} FPS (${perf.frameTimeMs}ms)</span>
        </div>
      </div>

      <div class="filter-bar" style="margin-bottom:14px;">
        ${SUB_TABS.map(
          (t) =>
            `<button class="filter-chip ${this.activeTab === t.id ? 'active' : ''}" data-set-tab="${t.id}">${t.label}</button>`
        ).join('')}
      </div>

      ${this.renderActiveTab()}
    `;
  }

  private renderActiveTab(): string {
    switch (this.activeTab) {
      case 'graphics':
        return this.renderGraphicsTab();
      case 'advanced':
        return this.renderAdvancedTab();
      case 'performance':
        return this.renderPerformanceTab();
      case 'controls':
        return this.renderControlsTab();
      case 'mobile_hud':
        return this.renderMobileHudTab();
      case 'aim_camera':
        return this.renderAimCameraTab();
      case 'movement':
        return this.renderMovementTab();
      case 'accessibility':
        return this.renderAccessibilityTab();
    }
  }

  private renderGraphicsTab(): string {
    const s = this.store.settings;
    const cap = this.getDeviceProfile();
    const presets: Array<{
      id: GraphicsPresetMode;
      title: string;
      target: string;
      desc: string;
    }> = [
      {
        id: 'auto',
        title: 'Auto (Recommended)',
        target: `Selects ${cap.recommendedPreset.toUpperCase()} for this device`,
        desc: 'Automatically detects GPU, WebGL features, memory & frame-time to choose optimal visuals.'
      },
      {
        id: 'low',
        title: 'Low Graphics',
        target: '30–60 FPS on budget/older devices',
        desc: 'Low textures, shadows off, near draw distance, reduced particles/foliage, 75% render scale.'
      },
      {
        id: 'medium',
        title: 'Medium Graphics',
        target: '60 FPS balanced gameplay',
        desc: 'Medium textures, PCF shadows, balanced draw distance, FXAA, low AO & reflections, 90% scale.'
      },
      {
        id: 'high',
        title: 'High Graphics',
        target: '60–120 FPS on gaming hardware',
        desc: 'High textures, 2048px soft shadows, far draw distance, MSAA, bloom, full foliage, 100% scale.'
      }
    ];

    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">GRAPHICS QUALITY PRESET</strong>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${presets
              .map((p) => {
                const active = s.graphicsPreset === p.id;
                const isRec = p.id === 'auto' || p.id === cap.recommendedPreset;
                return `
                  <button
                    class="preset-card ${active ? 'active' : ''}"
                    data-gfx-preset="${p.id}"
                    type="button"
                  >
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                      <strong>${p.title}</strong>
                      <span class="badge">${active ? 'ACTIVE ✓' : isRec ? 'RECOMMENDED' : p.id.toUpperCase()}</span>
                    </div>
                    <div style="font-size:11px;color:#c8b07a;margin:3px 0;">${p.target}</div>
                    <div style="font-size:11px;color:#9aa396;">${p.desc}</div>
                  </button>
                `;
              })
              .join('')}
          </div>
          <p style="font-size:11px;color:#9aa396;margin:10px 0 0;">
            Fairness Guarantee: Graphics presets never alter weapon damage, fire rate, hitboxes, or movement speed.
          </p>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">AUTO DEVICE DETECTION REPORT</strong>
          <div class="kv-list">
            <div><span>Detected Category</span><strong>${cap.categoryLabel}</strong></div>
            <div><span>Capability Score</span><strong>${cap.score} / 100</strong></div>
            <div><span>Recommended Preset</span><strong style="color:#79eb8f;">${cap.recommendedPreset.toUpperCase()}</strong></div>
            <div><span>WebGL Engine</span><strong>WebGL ${cap.features.webglVersion} (Max Tex ${cap.features.maxTextureSize}px)</strong></div>
            <div><span>GPU / Renderer</span><strong>${cap.rendererSummary}</strong></div>
            <div><span>CPU / Memory</span><strong>${cap.cpuCores ? `${cap.cpuCores} Threads` : 'Restricted'} • ${cap.memoryGb ? `${cap.memoryGb} GB RAM` : 'Restricted'}</strong></div>
            <div><span>Display</span><strong>${cap.screenWidth}×${cap.screenHeight} @ ${cap.pixelRatio.toFixed(2)}× DPR</strong></div>
            <div><span>Input Capabilities</span><strong>${cap.input.defaultInputProfile.toUpperCase()}${cap.input.hasFinePointer ? ' • Mouse/KB' : ''}${cap.input.hasTouch ? ' • Touch' : ''}${cap.input.hasGamepadApi ? ' • Gamepad' : ''}</strong></div>
          </div>
          <div class="btn-row" style="margin-top:12px;">
            <button id="btn-goto-adv" class="btn">Customize Advanced Graphics</button>
            <button id="btn-reset-gfx" class="btn">Reset to Auto</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderAdvancedTab(): string {
    const cap = this.getDeviceProfile();
    const f = cap.features;
    const adv = this.getWorkingAdvanced();
    const unsaved = this.hasUnsavedAdvanced();
    const rec = GRAPHICS_PRESETS[cap.recommendedPreset];

    const opt = (val: string, cur: string, label: string, disabled = false) =>
      `<option value="${val}" ${cur === val ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${label}${disabled ? ' (Unsupported)' : ''}</option>`;

    return `
      ${
        unsaved
          ? `<div class="unsaved-banner">
              <span>⚠ You have unsaved Advanced Graphics changes. Click <strong>Apply Settings</strong> to activate them.</span>
              <div class="btn-row">
                <button id="btn-adv-apply-top" class="btn btn-primary" style="padding:5px 12px;font-size:12px;">Apply Settings</button>
                <button id="btn-adv-discard" class="btn" style="padding:5px 10px;font-size:12px;">Discard</button>
              </div>
            </div>`
          : ''
      }
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <div class="form-row">
            <label for="adv-res">Texture Quality <span class="rec-tag">Rec: ${rec.textureQuality.toUpperCase()}</span></label>
            <select data-adv="textureQuality" class="input">
              ${opt('low', adv.textureQuality, 'Low (64px)')}
              ${opt('medium', adv.textureQuality, 'Medium (128px)')}
              ${opt('high', adv.textureQuality, 'High (256px + Aniso)')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-shadowQuality">Shadow Quality <span class="rec-tag">Rec: ${rec.shadowQuality.toUpperCase()}</span></label>
            <select id="adv-shadowQuality" data-adv="shadowQuality" class="input" ${!f.supportsShadows ? 'disabled' : ''}>
              ${opt('off', adv.shadowQuality, 'Off (Best FPS)')}
              ${opt('low', adv.shadowQuality, 'Low (512px Basic)', !f.supportsShadows)}
              ${opt('medium', adv.shadowQuality, 'Medium (1024px PCF)', !f.supportsShadows)}
              ${opt('high', adv.shadowQuality, 'High (2048px Soft PCF)', !f.supportsShadows)}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-lightingQuality">Lighting Quality <span class="rec-tag">Rec: ${rec.lightingQuality.toUpperCase()}</span></label>
            <select id="adv-lightingQuality" data-adv="lightingQuality" class="input">
              ${opt('low', adv.lightingQuality, 'Low (Simplified)')}
              ${opt('medium', adv.lightingQuality, 'Medium (Standard Sun + Hemi)')}
              ${opt('high', adv.lightingQuality, 'High (Sun + Hemi + Rim Fill)')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-antiAliasing">Anti-Aliasing <span class="rec-tag">Rec: ${rec.antiAliasing.toUpperCase()}</span></label>
            <select id="adv-antiAliasing" data-adv="antiAliasing" class="input">
              ${opt('off', adv.antiAliasing, 'Off')}
              ${opt('fxaa', adv.antiAliasing, 'FXAA (Fast)', !f.supportsFXAA)}
              ${opt('msaa', adv.antiAliasing, 'WebGL2 MSAA (High)', !f.supportsMSAA)}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-ambientOcclusion">Ambient Occlusion <span class="rec-tag">Rec: ${rec.ambientOcclusion.toUpperCase()}</span></label>
            <select id="adv-ambientOcclusion" data-adv="ambientOcclusion" class="input" ${!f.supportsAmbientOcclusion ? 'disabled' : ''}>
              ${opt('off', adv.ambientOcclusion, 'Off')}
              ${opt('low', adv.ambientOcclusion, 'Low', !f.supportsAmbientOcclusion)}
              ${opt('high', adv.ambientOcclusion, 'High', !f.supportsAmbientOcclusion)}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-reflections">Reflections <span class="rec-tag">Rec: ${rec.reflections.toUpperCase()}</span></label>
            <select id="adv-reflections" data-adv="reflections" class="input" ${!f.supportsReflections ? 'disabled' : ''}>
              ${opt('off', adv.reflections, 'Off')}
              ${opt('low', adv.reflections, 'Low', !f.supportsReflections)}
              ${opt('high', adv.reflections, 'High', !f.supportsReflections)}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-effectsQuality">Effects Quality <span class="rec-tag">Rec: ${rec.effectsQuality.toUpperCase()}</span></label>
            <select id="adv-effectsQuality" data-adv="effectsQuality" class="input">
              ${opt('low', adv.effectsQuality, 'Low')}
              ${opt('medium', adv.effectsQuality, 'Medium')}
              ${opt('high', adv.effectsQuality, 'High')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-weather">Weather Atmosphere</label>
            <select id="adv-weather" data-adv="weather" class="input">
              ${opt('auto', adv.weather || 'auto', 'Auto (Map Default)')}
              ${opt('sunny', adv.weather || 'auto', 'Sunny Clear')}
              ${opt('cloudy', adv.weather || 'auto', 'Overcast / Cloudy')}
              ${opt('rain', adv.weather || 'auto', 'Light Rain')}
              ${opt('fog', adv.weather || 'auto', 'Atmospheric Fog')}
            </select>
          </div>
              ${opt('high', adv.effectsQuality, 'High')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-particleQuality">Particle Quality <span class="rec-tag">Rec: ${rec.particleQuality.toUpperCase()}</span></label>
            <select id="adv-particleQuality" data-adv="particleQuality" class="input">
              ${opt('low', adv.particleQuality, 'Low (Pooled Min)')}
              ${opt('medium', adv.particleQuality, 'Medium')}
              ${opt('high', adv.particleQuality, 'High (Rich Sparks)')}
            </select>
          </div>
        </div>

        <div class="panel">
          <div class="form-row">
            <label for="adv-vegetationDensity">Vegetation Density <span class="rec-tag">Rec: ${rec.vegetationDensity.toUpperCase()}</span></label>
            <select id="adv-vegetationDensity" data-adv="vegetationDensity" class="input">
              ${opt('low', adv.vegetationDensity, 'Low (35% Instanced)')}
              ${opt('medium', adv.vegetationDensity, 'Medium (70% Instanced)')}
              ${opt('high', adv.vegetationDensity, 'High (100% Instanced)')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-viewDistance">View Distance <span class="rec-tag">Rec: ${rec.viewDistance.toUpperCase()}</span></label>
            <select id="adv-viewDistance" data-adv="viewDistance" class="input">
              ${opt('near', adv.viewDistance, 'Near (165m)')}
              ${opt('medium', adv.viewDistance, 'Medium (260m)')}
              ${opt('far', adv.viewDistance, 'Far (380m)')}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-postProcessing">Render Resolution: <strong id="val-adv-res">${adv.renderResolution}%</strong> <span class="rec-tag">Rec: ${rec.renderResolution}%</span></label>
            <input id="adv-res" type="range" min="50" max="100" step="5" value="${adv.renderResolution}" />
          </div>
          <div class="form-row">
            <label for="perf-fps-limit">Post Processing <span class="rec-tag">Rec: ${rec.postProcessing.toUpperCase()}</span></label>
            <select id="adv-postProcessing" data-adv="postProcessing" class="input" ${!f.supportsPostProcessing ? 'disabled' : ''}>
              ${opt('off', adv.postProcessing, 'Off')}
              ${opt('low', adv.postProcessing, 'Low (ACES Tone Mapping)', !f.supportsPostProcessing)}
              ${opt('high', adv.postProcessing, 'High (Enhanced Contrast)', !f.supportsPostProcessing)}
            </select>
          </div>
          <div class="form-row">
            <label for="adv-fpsLimit">FPS Limit</label>
            <select id="adv-fpsLimit" data-adv="fpsLimit" class="input">
              ${opt('30', String(adv.fpsLimit), '30 FPS')}
              ${opt('45', String(adv.fpsLimit), '45 FPS')}
              ${opt('60', String(adv.fpsLimit), '60 FPS')}
              ${opt('90', String(adv.fpsLimit), '90 FPS')}
              ${opt('120', String(adv.fpsLimit), '120 FPS')}
              ${opt('0', String(adv.fpsLimit), 'Unlimited (Display Native)')}
            </select>
          </div>
          <div class="form-row">
            <label><input id="adv-bloom" type="checkbox" ${adv.bloom ? 'checked' : ''} ${!f.supportsBloom ? 'disabled' : ''} /> Bloom ${!f.supportsBloom ? '(Unsupported on WebGL1)' : ''}</label>
          </div>
          <div class="form-row">
            <label><input id="adv-mblur" type="checkbox" ${adv.motionBlur ? 'checked' : ''} /> Subtle Motion Blur</label>
          </div>
          <div class="form-row">
            <label title="Web browsers manage V-Sync automatically via requestAnimationFrame.">
              <input id="adv-vsync" type="checkbox" checked disabled /> V-Sync (Browser Compositor Managed)
            </label>
          </div>
          <div class="btn-row" style="margin-top:12px;">
            <button id="btn-adv-apply" class="btn btn-primary" ${!unsaved ? 'disabled' : ''}>Apply Settings</button>
            <button id="btn-adv-reset" class="btn">Reset to Recommended</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderPerformanceTab(): string {
    const s = this.store.settings;
    const perf = this.getPerfSnapshot();
    const profText =
      s.graphicsPreset === 'auto'
        ? `AUTO (${s.graphicsQuality.toUpperCase()})`
        : s.graphicsPreset.toUpperCase();

    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">DYNAMIC PERFORMANCE CONTROLS</strong>
          <div class="form-row">
            <label>
              <input id="perf-adaptive" type="checkbox" ${s.adaptiveGraphics ? 'checked' : ''} />
              <strong>Adaptive Graphics: ${s.adaptiveGraphics ? 'ON' : 'OFF'}</strong>
            </label>
            <div style="font-size:11px;color:#9aa396;margin-top:3px;">
              Monitors sustained frame time with a 10s cooldown & combat-safe deferral. Gradually reduces expensive rendering effects if FPS drops below target without changing gameplay fairness.
            </div>
          </div>
          <div class="form-row" style="margin-top:12px;">
            <label>
              <input id="perf-fps-toggle" type="checkbox" ${s.showFps ? 'checked' : ''} />
              <strong>Show FPS Counter: ${s.showFps ? 'ON' : 'OFF'}</strong>
            </label>
            <div style="font-size:11px;color:#9aa396;margin-top:3px;">
              Lightweight real-time overlay showing Current FPS, Avg/Min FPS, Frame Time (ms), Profile, and Render Resolution.
            </div>
          </div>
          <div class="form-row" style="margin-top:12px;">
            <label>Frame Rate Cap (FPS Limit)</label>
            <select id="perf-fps-limit" class="input">
              ${[30, 45, 60, 90, 120, 0]
                .map(
                  (v) =>
                    `<option value="${v}" ${s.advancedGraphics.fpsLimit === v ? 'selected' : ''}>${v === 0 ? 'Unlimited' : `${v} FPS`}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:10px;">LIVE PERFORMANCE MONITOR (REAL MEASUREMENTS)</strong>
          <div class="kv-list">
            <div><span>Current FPS</span><strong style="color:#79eb8f;">${perf.currentFps} FPS</strong></div>
            <div><span>Average FPS (3s)</span><strong>${perf.averageFps} FPS</strong></div>
            <div><span>Minimum FPS (3s)</span><strong>${perf.minFps} FPS</strong></div>
            <div><span>Frame Time</span><strong>${perf.frameTimeMs.toFixed(1)} ms</strong></div>
            <div><span>Frame-Time Spikes</span><strong>${perf.spikeCount}</strong></div>
            <div><span>Estimated GPU Load</span><strong>${perf.estimatedGpuLoadPct}%</strong></div>
            <div><span>Active Graphics Profile</span><strong>${profText}</strong></div>
            <div><span>Current Render Resolution</span><strong>${s.advancedGraphics.renderResolution}%</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  private renderControlsTab(): string {
    const s = this.store.settings;
    const conflicts = detectKeyBindingConflicts(s.keyBindings);
    const conflictActions = new Set<KeyBindingAction>();
    for (const c of conflicts) {
      for (const a of c.actions) conflictActions.add(a);
    }

    const actions = Object.keys(DEFAULT_KEY_BINDINGS) as KeyBindingAction[];

    return `
      <div class="panel" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div class="form-row" style="margin:0;min-width:260px;">
            <label for="ctrl-device">Control Layout / Input Device</label>
            <select id="ctrl-device" class="input">
              <option value="auto" ${s.inputDevice === 'auto' ? 'selected' : ''}>Auto-Detect (Supports Hybrid Touch + KB/Mouse)</option>
              <option value="desktop" ${s.inputDevice === 'desktop' ? 'selected' : ''}>Desktop / PC (Keyboard & Mouse)</option>
              <option value="mobile" ${s.inputDevice === 'mobile' ? 'selected' : ''}>Mobile / Touchscreen</option>
              <option value="tablet" ${s.inputDevice === 'tablet' ? 'selected' : ''}>Tablet / Large Touchscreen</option>
              <option value="gamepad" ${s.inputDevice === 'gamepad' ? 'selected' : ''}>Gamepad Controller</option>
            </select>
          </div>
          <button id="btn-reset-keys" class="btn">Restore Default Key Bindings</button>
        </div>
      </div>

      ${
        conflicts.length > 0
          ? `<div class="unsaved-banner" style="border-color:#d9534f;">
              <span>⚠ Key Binding Conflict Detected: ${conflicts
                .map(
                  (c) =>
                    `<strong>${formatKeyCodeLabel(c.code)}</strong> (${c.actions.map((a) => KEY_BINDING_LABELS[a]).join(' & ')})`
                )
                .join(' • ')}</span>
            </div>`
          : ''
      }

      <div class="panel">
        <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:8px;">PC KEYBOARD & MOUSE BINDINGS (CLICK ANY KEY TO REMAP)</strong>
        <div class="keybind-grid">
          ${actions
            .map((action) => {
              const code = s.keyBindings[action];
              const isListening = this.listeningAction === action;
              const hasConflict = conflictActions.has(action);
              return `
                <div class="keybind-row ${hasConflict ? 'conflict' : ''}">
                  <span>${KEY_BINDING_LABELS[action]}</span>
                  <button
                    class="btn ${isListening ? 'btn-primary' : ''}"
                    style="min-width:96px;padding:4px 10px;font-size:12px;"
                    data-rebind="${action}"
                    type="button"
                  >
                    ${isListening ? 'PRESS KEY...' : formatKeyCodeLabel(code)}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  private getActiveHudEditProfile(): 'mobile' | 'tablet' {
    if (this.hudProfileEdit) return this.hudProfileEdit;
    const dev = this.store.settings.inputDevice;
    if (dev === 'tablet') return 'tablet';
    if (dev === 'mobile') return 'mobile';
    return this.getDeviceProfile().input.isTabletViewport ? 'tablet' : 'mobile';
  }

  private renderMobileHudTab(): string {
    const profile = this.getActiveHudEditProfile();
    const isTablet = profile === 'tablet';
    const m = isTablet ? this.store.settings.tabletHud : this.store.settings.mobileHud;
    const detectedTablet =
      this.store.settings.inputDevice === 'tablet' ||
      (this.store.settings.inputDevice === 'auto' && this.getDeviceProfile().input.isTabletViewport);
    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:8px;">MOBILE & TABLET CUSTOM HUD EDITOR</strong>
          <div class="btn-row" style="margin-bottom:10px;">
            <button id="mhud-prof-mobile" class="btn btn-sm ${!isTablet ? 'btn-primary' : ''}" type="button">
              Mobile (Phone) ${!detectedTablet ? '• Active' : ''}
            </button>
            <button id="mhud-prof-tablet" class="btn btn-sm ${isTablet ? 'btn-primary' : ''}" type="button">
              Tablet / iPad ${detectedTablet ? '• Active' : ''}
            </button>
          </div>
          <p style="font-size:12px;color:#9aa396;margin:0 0 12px;">
            Customize independent layouts for <strong>${isTablet ? 'Tablet / Large Touchscreen' : 'Mobile Phone'}</strong>: drag any button, resize/hide individual controls, snap to grid, or apply a preset.
          </p>
          <div class="form-row">
            <label for="mhud-preset">Apply Starting Preset (${isTablet ? 'Tablet' : 'Mobile'})</label>
            <select id="mhud-preset" class="input">
              <option value="">Choose Preset...</option>
              ${(Object.keys(TOUCH_HUD_PRESETS) as TouchLayoutPresetId[])
                .map((k) => `<option value="${k}">${TOUCH_HUD_PRESETS[k].label}</option>`)
                .join('')}
            </select>
          </div>
          <div class="btn-row">
            <button id="btn-open-hud-editor" class="btn btn-primary">Open Customize HUD Editor</button>
            <button id="btn-reset-mhud" class="btn">Reset ${isTablet ? 'Tablet' : 'Mobile'} Layout</button>
          </div>
          <div class="form-row" style="margin-top:14px;">
            <label for="mhud-joymode"><input id="mhud-left" type="checkbox" ${m.leftHanded ? 'checked' : ''} /> Left-Handed Mode (Mirror Layout)</label>
          </div>
          <div class="form-row">
            <label>Joystick Mode</label>
            <select id="mhud-joymode" class="input">
              <option value="fixed" ${m.joystickMode === 'fixed' ? 'selected' : ''}>Fixed Position</option>
              <option value="floating" ${m.joystickMode === 'floating' ? 'selected' : ''}>Floating (Follows Touch)</option>
            </select>
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.3px;display:block;margin-bottom:8px;">${isTablet ? 'TABLET' : 'MOBILE'} BUTTON & JOYSTICK TUNING</strong>
          <div class="form-row">
            <label for="mhud-bsize">Button Size: <strong id="val-mhud-bsize">${Math.round(m.buttonSize * 100)}%</strong></label>
            <input id="mhud-bsize" type="range" min="0.75" max="1.35" step="0.05" value="${m.buttonSize}" />
          </div>
          <div class="form-row">
            <label for="mhud-bop">Button Opacity: <strong id="val-mhud-bop">${Math.round(m.buttonOpacity * 100)}%</strong></label>
            <input id="mhud-bop" type="range" min="0.3" max="1.0" step="0.05" value="${m.buttonOpacity}" />
          </div>
          <div class="form-row">
            <label for="mhud-jsize">Joystick Size: <strong id="val-mhud-jsize">${Math.round(m.joystickSize * 100)}%</strong></label>
            <input id="mhud-jsize" type="range" min="0.75" max="1.4" step="0.05" value="${m.joystickSize}" />
          </div>
          <div class="form-row">
            <label for="mhud-jsens">Joystick Sensitivity: <strong id="val-mhud-jsens">${m.joystickSensitivity.toFixed(2)}</strong></label>
            <input id="mhud-jsens" type="range" min="0.5" max="2.0" step="0.05" value="${m.joystickSensitivity}" />
          </div>
        </div>
      </div>
    `;
  }

  private renderAimCameraTab(): string {
    const a = this.store.settings.aimCamera;
    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">PC MOUSE SENSITIVITY</strong>
          <div class="form-row">
            <label for="ac-ms">Overall Sensitivity: <strong id="val-ac-ms">${a.mouse.sensitivity.toFixed(2)}</strong></label>
            <input id="ac-ms" type="range" min="0.15" max="4" step="0.05" value="${a.mouse.sensitivity}" />
          </div>
          <div class="form-row">
            <label for="ac-mads">Horizontal / Vertical: <strong id="val-ac-mh">${a.mouse.horizontal.toFixed(2)}</strong> / <strong id="val-ac-mv">${a.mouse.vertical.toFixed(2)}</strong></label>
            <div class="grid-2" style="gap:8px;">
              <input id="ac-mh" type="range" min="0.3" max="2.5" step="0.05" value="${a.mouse.horizontal}" />
              <input id="ac-mv" type="range" min="0.3" max="2.5" step="0.05" value="${a.mouse.vertical}" />
            </div>
          </div>
          <div class="form-row">
            <label>ADS / Scope / Sniper: <strong id="val-ac-mads">${a.mouse.adsSensitivity.toFixed(2)}</strong> / <strong id="val-ac-mscp">${a.mouse.scopeSensitivity.toFixed(2)}</strong> / <strong id="val-ac-msnp">${a.mouse.sniperSensitivity.toFixed(2)}</strong></label>
            <input id="ac-mads" type="range" min="0.15" max="2" step="0.05" value="${a.mouse.adsSensitivity}" />
            <input id="ac-mscp" type="range" min="0.1" max="2" step="0.05" value="${a.mouse.scopeSensitivity}" />
            <input id="ac-msnp" type="range" min="0.1" max="2" step="0.05" value="${a.mouse.sniperSensitivity}" />
          </div>
          <div class="form-row">
            <label for="ac-ts"><input id="ac-minv" type="checkbox" ${a.mouse.invertY ? 'checked' : ''} /> Invert Mouse Y-Axis</label>
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">MOBILE TOUCH & GAMEPAD</strong>
          <div class="form-row">
            <label>Touch Camera Sensitivity: <strong id="val-ac-ts">${a.touch.sensitivity.toFixed(2)}</strong></label>
            <input id="ac-ts" type="range" min="0.15" max="4" step="0.05" value="${a.touch.sensitivity}" />
          </div>
          <div class="form-row">
            <label for="ac-tads">Touch ADS Sensitivity: <strong id="val-ac-tads">${a.touch.adsSensitivity.toFixed(2)}</strong></label>
            <input id="ac-tads" type="range" min="0.15" max="2" step="0.05" value="${a.touch.adsSensitivity}" />
          </div>
          <div class="form-row">
            <label for="ac-gs"><input id="ac-tinv" type="checkbox" ${a.touch.invertY ? 'checked' : ''} /> Invert Touch Y-Axis</label>
          </div>
          <div class="form-row" style="margin-top:8px;">
            <label>Gamepad Sensitivity: <strong id="val-ac-gs">${a.gamepad.sensitivity.toFixed(2)}</strong> • Deadzone: <strong id="val-ac-gdz">${Math.round(a.gamepad.deadzone * 100)}%</strong></label>
            <input id="ac-gs" type="range" min="0.2" max="4" step="0.05" value="${a.gamepad.sensitivity}" />
            <input id="ac-gdz" type="range" min="0.05" max="0.4" step="0.01" value="${a.gamepad.deadzone}" />
          </div>
          <div class="form-row">
            <label for="ac-ffov"><input id="ac-ginv" type="checkbox" ${a.gamepad.invertY ? 'checked' : ''} /> Invert Gamepad Y-Axis</label>
          </div>
        </div>
      </div>

      <div class="panel" style="margin-top:12px;">
        <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">CAMERA FOV & AIM BEHAVIOR</strong>
        <div class="grid-2">
          <div>
            <div class="form-row">
              <label>First-Person FOV: <strong id="val-ac-ffov">${a.fpsFov}°</strong></label>
              <input id="ac-ffov" type="range" min="60" max="110" step="1" value="${a.fpsFov}" />
            </div>
            <div class="form-row">
              <label for="ac-tfov">Third-Person FOV: <strong id="val-ac-tfov">${a.tpsFov}°</strong></label>
              <input id="ac-tfov" type="range" min="55" max="100" step="1" value="${a.tpsFov}" />
            </div>
          </div>
          <div>
            <div class="form-row">
              <label for="ac-smooth">Aim Smoothing: <strong id="val-ac-smooth">${Math.round(a.aimSmoothing * 100)}%</strong></label>
              <input id="ac-smooth" type="range" min="0" max="0.8" step="0.04" value="${a.aimSmoothing}" />
            </div>
            <div class="form-row">
              <label for="ac-shake">Camera Shake Intensity: <strong id="val-ac-shake">${Math.round(a.cameraShakeIntensity * 100)}%</strong></label>
              <input id="ac-shake" type="range" min="0" max="1" step="0.05" value="${a.cameraShakeIntensity}" />
            </div>
            <div class="form-row">
              <label for="mov-sprint"><input id="ac-assist" type="checkbox" ${a.aimAssist ? 'checked' : ''} /> Fair Aim Assist (Subtle Touch/Gamepad Slowdown, No Auto-Lock)</label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderMovementTab(): string {
    const m = this.store.settings.movement;
    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">STANCE & INPUT BEHAVIOR</strong>
          <div class="form-row">
            <label>Sprint Input</label>
            <select id="mov-sprint" class="input">
              <option value="hold" ${m.sprintMode === 'hold' ? 'selected' : ''}>Hold to Sprint</option>
              <option value="toggle" ${m.sprintMode === 'toggle' ? 'selected' : ''}>Toggle Sprint</option>
            </select>
          </div>
          <div class="form-row">
            <label for="mov-crouch">Crouch Input</label>
            <select id="mov-crouch" class="input">
              <option value="hold" ${m.crouchMode === 'hold' ? 'selected' : ''}>Hold to Crouch</option>
              <option value="toggle" ${m.crouchMode === 'toggle' ? 'selected' : ''}>Toggle Crouch</option>
            </select>
          </div>
          <div class="form-row">
            <label for="mov-aim">Aim / ADS Input</label>
            <select id="mov-aim" class="input">
              <option value="hold" ${m.aimMode === 'hold' ? 'selected' : ''}>Hold to Aim</option>
              <option value="toggle" ${m.aimMode === 'toggle' ? 'selected' : ''}>Toggle Aim</option>
            </select>
          </div>
          <div class="form-row">
            <label for="mov-ss"><input id="mov-autosprint" type="checkbox" ${m.autoSprint ? 'checked' : ''} /> Auto Sprint (Forward Full Push)</label>
          </div>
          <div class="form-row">
            <label><input id="mov-autovault" type="checkbox" ${m.autoVault ? 'checked' : ''} /> Auto Vault Low Cover</label>
          </div>
          <div class="form-row">
            <label><input id="mov-shake" type="checkbox" ${m.cameraShake ? 'checked' : ''} /> Camera Shake Enabled</label>
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">SMOOTHING & FEEL</strong>
          <div class="form-row">
            <label>Sprint Sensitivity Threshold: <strong id="val-mov-ss">${Math.round(m.sprintSensitivity * 100)}%</strong></label>
            <input id="mov-ss" type="range" min="0.5" max="1" step="0.05" value="${m.sprintSensitivity}" />
          </div>
          <div class="form-row">
            <label for="mov-dz">Joystick Deadzone: <strong id="val-mov-dz">${Math.round(m.joystickDeadzone * 100)}%</strong></label>
            <input id="mov-dz" type="range" min="0.05" max="0.35" step="0.01" value="${m.joystickDeadzone}" />
          </div>
          <div class="form-row">
            <label for="mov-ms">Movement Smoothing: <strong id="val-mov-ms">${Math.round(m.movementSmoothing * 100)}%</strong></label>
            <input id="mov-ms" type="range" min="0" max="0.6" step="0.04" value="${m.movementSmoothing}" />
          </div>
          <div class="form-row">
            <label for="mov-cs">Camera Smoothing: <strong id="val-mov-cs">${Math.round(m.cameraSmoothing * 100)}%</strong></label>
            <input id="mov-cs" type="range" min="0" max="0.6" step="0.04" value="${m.cameraSmoothing}" />
          </div>
          <div class="form-row">
            <label for="mov-hb">Head Bob Intensity: <strong id="val-mov-hb">${Math.round(m.headBobIntensity * 100)}%</strong></label>
            <input id="mov-hb" type="range" min="0" max="1" step="0.05" value="${m.headBobIntensity}" />
          </div>
          <div class="form-row">
            <label for="mov-wb">Weapon Movement Intensity: <strong id="val-mov-wb">${Math.round(m.weaponBobIntensity * 100)}%</strong></label>
            <input id="mov-wb" type="range" min="0" max="1" step="0.05" value="${m.weaponBobIntensity}" />
          </div>
        </div>
      </div>
    `;
  }

  private renderAccessibilityTab(): string {
    const s = this.store.settings;
    const acc = s.accessibility;
    return `
      <div class="grid-2" style="align-items:start;">
        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">AUDIO MIXER</strong>
          <div class="form-row">
            <label for="set-mvol">Master Volume: <strong id="val-mvol">${Math.round(s.masterVolume * 100)}%</strong></label>
            <input id="set-mvol" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" />
          </div>
          <div class="form-row">
            <label for="set-svol">SFX Volume: <strong id="val-svol">${Math.round(s.sfxVolume * 100)}%</strong></label>
            <input id="set-svol" type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
          </div>
          <div class="form-row">
            <label for="set-avol">Ambience Volume: <strong id="val-avol">${Math.round(s.ambientVolume * 100)}%</strong></label>
            <input id="set-avol" type="range" min="0" max="1" step="0.05" value="${s.ambientVolume}" />
          </div>
          <div class="form-row">
            <label for="set-music">Music Volume: <strong id="val-music">${Math.round(s.musicVolume * 100)}%</strong></label>
            <input id="set-music" type="range" min="0" max="1" step="0.05" value="${s.musicVolume}" />
          </div>
          <div class="btn-row" style="margin-top:12px;">
            <button id="btn-fullscreen" class="btn">Toggle Fullscreen</button>
            <button id="btn-reset-all" class="btn btn-danger">Reset All Settings</button>
          </div>
        </div>

        <div class="panel">
          <strong style="color:#c8b07a;letter-spacing:1.2px;display:block;margin-bottom:8px;">ACCESSIBILITY & DISPLAY</strong>
          <div class="form-row">
            <label for="acc-cb">Colorblind Filter</label>
            <select id="acc-cb" class="input">
              <option value="none" ${acc.colorblindMode === 'none' ? 'selected' : ''}>Off (Standard)</option>
              <option value="protanopia" ${acc.colorblindMode === 'protanopia' ? 'selected' : ''}>Protanopia Assist</option>
              <option value="deuteranopia" ${acc.colorblindMode === 'deuteranopia' ? 'selected' : ''}>Deuteranopia Assist</option>
              <option value="tritanopia" ${acc.colorblindMode === 'tritanopia' ? 'selected' : ''}>Tritanopia Assist</option>
            </select>
          </div>
          <div class="form-row">
            <label for="acc-scale">HUD Scale: <strong id="val-acc-scale">${Math.round(acc.hudScale * 100)}%</strong></label>
            <input id="acc-scale" type="range" min="0.8" max="1.25" step="0.05" value="${acc.hudScale}" />
          </div>
          <div class="form-row">
            <label><input id="acc-hc" type="checkbox" ${acc.highContrastHud ? 'checked' : ''} /> High-Contrast HUD</label>
          </div>
          <div class="form-row">
            <label><input id="acc-rm" type="checkbox" ${acc.reducedMotion ? 'checked' : ''} /> Reduced Motion (Minimizes Head Bob & Camera Shake)</label>
          </div>
          <div class="form-row">
            <label><input id="acc-sub" type="checkbox" ${acc.subtitles ? 'checked' : ''} /> Combat Event Notifications</label>
          </div>
          <div class="form-row">
            <label><input id="acc-rot-map" type="checkbox" ${acc.rotatingMinimap !== false ? 'checked' : ''} /> Rotating Player-Centered Minimap</label>
          </div>
        </div>
      </div>
    `;
  }

  bind(root: HTMLElement): void {
    // Sub-tab switcher
    root.querySelectorAll<HTMLElement>('[data-set-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cancelKeyCapture();
        this.activeTab = btn.dataset.setTab as SettingsSubTab;
        if (this.activeTab === 'advanced' && !this.draftAdvanced) {
          this.draftAdvanced = { ...this.store.settings.advancedGraphics };
        }
        this.requestRender();
      });
    });

    // 1. Graphics tab
    root.querySelectorAll<HTMLElement>('[data-gfx-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.gfxPreset as GraphicsPresetMode;
        this.store.setGraphicsPreset(preset);
        this.draftAdvanced = { ...this.store.settings.advancedGraphics };
        this.onNotice(`Graphics preset set to ${preset.toUpperCase()}.`);
        this.requestRender();
      });
    });
    root.querySelector('#btn-goto-adv')?.addEventListener('click', () => {
      this.activeTab = 'advanced';
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.requestRender();
    });
    root.querySelector('#btn-reset-gfx')?.addEventListener('click', () => {
      this.store.setGraphicsPreset('auto');
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.onNotice('Graphics reset to Auto.');
      this.requestRender();
    });

    // 2. Advanced Graphics tab
    root.querySelectorAll<HTMLSelectElement>('[data-adv]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const draft = this.getWorkingAdvanced();
        const key = sel.dataset.adv as keyof AdvancedGraphicsSettings;
        if (key === 'fpsLimit') {
          draft.fpsLimit = Number(sel.value) as FpsLimitOption;
        } else {
          (draft as unknown as Record<string, unknown>)[key] = sel.value as Quality3;
        }
        this.requestRender();
      });
    });
    const advRes = root.querySelector('#adv-res') as HTMLInputElement | null;
    advRes?.addEventListener('input', () => {
      const draft = this.getWorkingAdvanced();
      draft.renderResolution = Number(advRes.value);
      const out = root.querySelector('#val-adv-res');
      if (out) out.textContent = `${draft.renderResolution}%`;
    });
    advRes?.addEventListener('change', () => this.requestRender());

    root.querySelector('#adv-bloom')?.addEventListener('change', (e) => {
      this.getWorkingAdvanced().bloom = (e.target as HTMLInputElement).checked;
      this.requestRender();
    });
    root.querySelector('#adv-mblur')?.addEventListener('change', (e) => {
      this.getWorkingAdvanced().motionBlur = (e.target as HTMLInputElement).checked;
      this.requestRender();
    });

    const applyAdv = () => {
      if (!this.draftAdvanced) return;
      this.store.updateAdvancedGraphics(this.draftAdvanced);
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.onNotice('Advanced Graphics settings applied.');
      this.requestRender();
    };
    root.querySelector('#btn-adv-apply')?.addEventListener('click', applyAdv);
    root.querySelector('#btn-adv-apply-top')?.addEventListener('click', applyAdv);
    root.querySelector('#btn-adv-discard')?.addEventListener('click', () => {
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.requestRender();
    });
    root.querySelector('#btn-adv-reset')?.addEventListener('click', () => {
      const rec = GRAPHICS_PRESETS[this.getDeviceProfile().recommendedPreset];
      this.draftAdvanced = { ...rec };
      this.store.updateAdvancedGraphics(rec);
      this.onNotice('Advanced Graphics reset to device recommendation.');
      this.requestRender();
    });

    // 3. Performance tab
    root.querySelector('#perf-adaptive')?.addEventListener('change', (e) => {
      this.store.updateSettings({ adaptiveGraphics: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
      this.requestRender();
    });
    root.querySelector('#perf-fps-toggle')?.addEventListener('change', (e) => {
      this.store.updateSettings({ showFps: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
      this.requestRender();
    });
    root.querySelector('#perf-fps-limit')?.addEventListener('change', (e) => {
      const v = Number((e.target as HTMLSelectElement).value) as FpsLimitOption;
      this.store.updateAdvancedGraphics({ fpsLimit: v });
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.requestRender();
    });

    // 4. Controls tab
    root.querySelector('#ctrl-device')?.addEventListener('change', (e) => {
      this.store.updateSettings({ inputDevice: (e.target as HTMLSelectElement).value as InputDeviceMode });
      this.requestRender();
    });
    root.querySelector('#btn-reset-keys')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Confirm Reset Keys?';
        return;
      }
      this.cancelKeyCapture();
      this.store.updateSettings({ keyBindings: { ...DEFAULT_KEY_BINDINGS } });
      this.onSettingsSynced();
      this.onNotice('Default PC key bindings restored.');
      this.requestRender();
    });
    root.querySelectorAll<HTMLElement>('[data-rebind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.rebind as KeyBindingAction;
        this.cancelKeyCapture();
        this.listeningAction = action;
        this.requestRender();

        const onKey = (ev: KeyboardEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.store.updateSettings({
            keyBindings: { ...this.store.settings.keyBindings, [action]: ev.code }
          });
          this.onSettingsSynced();
          this.cancelKeyCapture();
          this.requestRender();
        };
        const onMouse = (ev: MouseEvent) => {
          if ((ev.target as HTMLElement)?.closest('[data-rebind]')) return;
          ev.preventDefault();
          ev.stopPropagation();
          this.store.updateSettings({
            keyBindings: { ...this.store.settings.keyBindings, [action]: `Mouse${ev.button}` }
          });
          this.onSettingsSynced();
          this.cancelKeyCapture();
          this.requestRender();
        };
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('mousedown', onMouse, true);
        this.keyCaptureCleanup = () => {
          window.removeEventListener('keydown', onKey, true);
          window.removeEventListener('mousedown', onMouse, true);
        };
      });
    });

    // 5. Mobile & Tablet HUD tab
    const hudProfile = this.getActiveHudEditProfile();
    const updateActiveHud = (patch: Partial<typeof this.store.settings.mobileHud>) => {
      if (hudProfile === 'tablet') {
        this.store.updateSettings({ tabletHud: { ...this.store.settings.tabletHud, ...patch } });
      } else {
        this.store.updateSettings({ mobileHud: { ...this.store.settings.mobileHud, ...patch } });
      }
    };

    root.querySelector('#mhud-prof-mobile')?.addEventListener('click', () => {
      this.hudProfileEdit = 'mobile';
      this.requestRender();
    });
    root.querySelector('#mhud-prof-tablet')?.addEventListener('click', () => {
      this.hudProfileEdit = 'tablet';
      this.requestRender();
    });
    root.querySelector('#mhud-preset')?.addEventListener('change', (e) => {
      const key = (e.target as HTMLSelectElement).value as TouchLayoutPresetId | '';
      if (!key || !TOUCH_HUD_PRESETS[key]) return;
      const cloned = cloneMobileHudLayout(TOUCH_HUD_PRESETS[key].layout);
      if (hudProfile === 'tablet') {
        this.store.updateSettings({ tabletHud: cloned });
      } else {
        this.store.updateSettings({ mobileHud: cloned });
      }
      this.onSettingsSynced();
      this.onNotice(`Applied "${TOUCH_HUD_PRESETS[key].label}" to ${hudProfile === 'tablet' ? 'Tablet' : 'Mobile'} layout.`);
      this.requestRender();
    });

    root.querySelector('#btn-open-hud-editor')?.addEventListener('click', () => {
      this.onOpenMobileHudEditor(hudProfile);
    });
    root.querySelector('#btn-reset-mhud')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Confirm Reset HUD?';
        return;
      }
      if (hudProfile === 'tablet') {
        this.store.updateSettings({ tabletHud: cloneMobileHudLayout(DEFAULT_TABLET_HUD_LAYOUT) });
        this.onNotice('Tablet HUD layout reset to default.');
      } else {
        this.store.updateSettings({ mobileHud: cloneMobileHudLayout(DEFAULT_MOBILE_HUD_LAYOUT) });
        this.onNotice('Mobile HUD layout reset to default.');
      }
      this.onSettingsSynced();
      this.requestRender();
    });
    root.querySelector('#mhud-left')?.addEventListener('change', (e) => {
      updateActiveHud({ leftHanded: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });
    root.querySelector('#mhud-joymode')?.addEventListener('change', (e) => {
      updateActiveHud({ joystickMode: (e.target as HTMLSelectElement).value as 'fixed' | 'floating' });
      this.onSettingsSynced();
    });

    const bindRange = (id: string, valId: string, fmt: (v: number) => string, apply: (v: number) => void) => {
      const el = root.querySelector(id) as HTMLInputElement | null;
      el?.addEventListener('input', () => {
        const v = Number(el.value);
        const out = root.querySelector(valId);
        if (out) out.textContent = fmt(v);
        apply(v);
      });
      el?.addEventListener('change', () => this.onSettingsSynced());
    };

    bindRange('#mhud-bsize', '#val-mhud-bsize', (v) => `${Math.round(v * 100)}%`, (v) =>
      updateActiveHud({ buttonSize: v })
    );
    bindRange('#mhud-bop', '#val-mhud-bop', (v) => `${Math.round(v * 100)}%`, (v) =>
      updateActiveHud({ buttonOpacity: v })
    );
    bindRange('#mhud-jsize', '#val-mhud-jsize', (v) => `${Math.round(v * 100)}%`, (v) =>
      updateActiveHud({ joystickSize: v })
    );
    bindRange('#mhud-jsens', '#val-mhud-jsens', (v) => v.toFixed(2), (v) =>
      updateActiveHud({ joystickSensitivity: v })
    );

    // 6. Aim & Camera tab
    const updMouse = (p: Partial<typeof this.store.settings.aimCamera.mouse>) =>
      this.store.updateSettings({
        aimCamera: { ...this.store.settings.aimCamera, mouse: { ...this.store.settings.aimCamera.mouse, ...p } }
      });
    const updTouch = (p: Partial<typeof this.store.settings.aimCamera.touch>) =>
      this.store.updateSettings({
        aimCamera: { ...this.store.settings.aimCamera, touch: { ...this.store.settings.aimCamera.touch, ...p } }
      });
    const updGp = (p: Partial<typeof this.store.settings.aimCamera.gamepad>) =>
      this.store.updateSettings({
        aimCamera: { ...this.store.settings.aimCamera, gamepad: { ...this.store.settings.aimCamera.gamepad, ...p } }
      });

    bindRange('#ac-ms', '#val-ac-ms', (v) => v.toFixed(2), (v) => updMouse({ sensitivity: v }));
    bindRange('#ac-mh', '#val-ac-mh', (v) => v.toFixed(2), (v) => updMouse({ horizontal: v }));
    bindRange('#ac-mv', '#val-ac-mv', (v) => v.toFixed(2), (v) => updMouse({ vertical: v }));
    bindRange('#ac-mads', '#val-ac-mads', (v) => v.toFixed(2), (v) => updMouse({ adsSensitivity: v }));
    bindRange('#ac-mscp', '#val-ac-mscp', (v) => v.toFixed(2), (v) => updMouse({ scopeSensitivity: v }));
    bindRange('#ac-msnp', '#val-ac-msnp', (v) => v.toFixed(2), (v) => updMouse({ sniperSensitivity: v }));
    root.querySelector('#ac-minv')?.addEventListener('change', (e) => {
      updMouse({ invertY: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });

    bindRange('#ac-ts', '#val-ac-ts', (v) => v.toFixed(2), (v) => updTouch({ sensitivity: v }));
    bindRange('#ac-tads', '#val-ac-tads', (v) => v.toFixed(2), (v) => updTouch({ adsSensitivity: v }));
    root.querySelector('#ac-tinv')?.addEventListener('change', (e) => {
      updTouch({ invertY: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });

    bindRange('#ac-gs', '#val-ac-gs', (v) => v.toFixed(2), (v) => updGp({ sensitivity: v }));
    bindRange('#ac-gdz', '#val-ac-gdz', (v) => `${Math.round(v * 100)}%`, (v) => updGp({ deadzone: v }));
    root.querySelector('#ac-ginv')?.addEventListener('change', (e) => {
      updGp({ invertY: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });

    bindRange('#ac-ffov', '#val-ac-ffov', (v) => `${v}°`, (v) =>
      this.store.updateSettings({ aimCamera: { ...this.store.settings.aimCamera, fpsFov: v } })
    );
    bindRange('#ac-tfov', '#val-ac-tfov', (v) => `${v}°`, (v) =>
      this.store.updateSettings({ aimCamera: { ...this.store.settings.aimCamera, tpsFov: v } })
    );
    bindRange('#ac-smooth', '#val-ac-smooth', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ aimCamera: { ...this.store.settings.aimCamera, aimSmoothing: v } })
    );
    bindRange('#ac-shake', '#val-ac-shake', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ aimCamera: { ...this.store.settings.aimCamera, cameraShakeIntensity: v } })
    );
    root.querySelector('#ac-assist')?.addEventListener('change', (e) => {
      this.store.updateSettings({
        aimCamera: { ...this.store.settings.aimCamera, aimAssist: (e.target as HTMLInputElement).checked }
      });
      this.onSettingsSynced();
    });

    // 7. Movement tab
    const updMov = (p: Partial<typeof this.store.settings.movement>) =>
      this.store.updateSettings({ movement: { ...this.store.settings.movement, ...p } });

    root.querySelector('#mov-sprint')?.addEventListener('change', (e) => {
      updMov({ sprintMode: (e.target as HTMLSelectElement).value as 'hold' | 'toggle' });
      this.onSettingsSynced();
    });
    root.querySelector('#mov-crouch')?.addEventListener('change', (e) => {
      updMov({ crouchMode: (e.target as HTMLSelectElement).value as 'hold' | 'toggle' });
      this.onSettingsSynced();
    });
    root.querySelector('#mov-aim')?.addEventListener('change', (e) => {
      updMov({ aimMode: (e.target as HTMLSelectElement).value as 'hold' | 'toggle' });
      this.onSettingsSynced();
    });
    root.querySelector('#mov-autosprint')?.addEventListener('change', (e) => {
      updMov({ autoSprint: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });
    root.querySelector('#mov-autovault')?.addEventListener('change', (e) => {
      updMov({ autoVault: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });
    root.querySelector('#mov-shake')?.addEventListener('change', (e) => {
      updMov({ cameraShake: (e.target as HTMLInputElement).checked });
      this.onSettingsSynced();
    });

    bindRange('#mov-ss', '#val-mov-ss', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ sprintSensitivity: v }));
    bindRange('#mov-dz', '#val-mov-dz', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ joystickDeadzone: v }));
    bindRange('#mov-ms', '#val-mov-ms', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ movementSmoothing: v }));
    bindRange('#mov-cs', '#val-mov-cs', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ cameraSmoothing: v }));
    bindRange('#mov-hb', '#val-mov-hb', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ headBobIntensity: v }));
    bindRange('#mov-wb', '#val-mov-wb', (v) => `${Math.round(v * 100)}%`, (v) => updMov({ weaponBobIntensity: v }));

    // 8. Accessibility & Audio tab
    bindRange('#set-mvol', '#val-mvol', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ masterVolume: v })
    );
    bindRange('#set-svol', '#val-svol', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ sfxVolume: v })
    );
    bindRange('#set-avol', '#val-avol', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ ambientVolume: v })
    );
    bindRange('#set-music', '#val-music', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ musicVolume: v })
    );
    root.querySelector('#acc-cb')?.addEventListener('change', (e) => {
      this.store.updateSettings({
        accessibility: { ...this.store.settings.accessibility, colorblindMode: (e.target as HTMLSelectElement).value as ColorblindMode }
      });
      this.onSettingsSynced();
    });
    bindRange('#acc-scale', '#val-acc-scale', (v) => `${Math.round(v * 100)}%`, (v) =>
      this.store.updateSettings({ accessibility: { ...this.store.settings.accessibility, hudScale: v } })
    );
    root.querySelector('#acc-hc')?.addEventListener('change', (e) => {
      this.store.updateSettings({
        accessibility: { ...this.store.settings.accessibility, highContrastHud: (e.target as HTMLInputElement).checked }
      });
      this.onSettingsSynced();
    });
    root.querySelector('#acc-rot-map')?.addEventListener('change', (e) => {
      this.store.updateSettings({
        accessibility: { ...this.store.settings.accessibility, rotatingMinimap: (e.target as HTMLInputElement).checked }
      });
      this.onSettingsSynced();
    });
    root.querySelector('#acc-rm')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.store.updateSettings({
        accessibility: { ...this.store.settings.accessibility, reducedMotion: checked },
        movement: {
          ...this.store.settings.movement,
          headBobIntensity: checked ? 0 : 0.6,
          cameraShake: !checked
        }
      });
      this.onSettingsSynced();
    });
    root.querySelector('#acc-sub')?.addEventListener('change', (e) => {
      this.store.updateSettings({
        accessibility: { ...this.store.settings.accessibility, subtitles: (e.target as HTMLInputElement).checked }
      });
      this.onSettingsSynced();
    });
    root.querySelector('#btn-fullscreen')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    root.querySelector('#btn-reset-all')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Confirm Reset All?';
        return;
      }
      this.cancelKeyCapture();
      this.store.resetAllToDefaults();
      this.draftAdvanced = { ...this.store.settings.advancedGraphics };
      this.onSettingsSynced();
      this.onNotice('All settings reset to defaults.');
      this.requestRender();
    });
  }
}
