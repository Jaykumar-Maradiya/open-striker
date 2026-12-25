import {
  DEFAULT_MOBILE_HUD_LAYOUT,
  DEFAULT_TABLET_HUD_LAYOUT,
  TOUCH_HUD_PRESETS,
  cloneMobileHudLayout,
  type MobileControlSlotLayout,
  type MobileHudControlId,
  type MobileHudLayout,
  type TouchLayoutPresetId
} from '@operation-strike/shared';
import type { InputManager } from '../core/InputManager.js';

const CONTROL_LABELS: Record<MobileHudControlId, string> = {
  joystick: 'JOYSTICK',
  fire: 'FIRE',
  aim: 'ADS',
  jump: 'JUMP',
  crouch: 'CRCH',
  prone: 'PRONE',
  reload: 'RLD',
  weapon: 'WPN',
  grenade: 'GREN',
  melee: 'MELEE',
  cam: 'CAM',
  pause: 'MENU'
};

export class MobileControls {
  private root: HTMLElement;
  private input: InputManager;
  private joyTouchId: number | null = null;
  private lookTouchId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private touchSensitivity = 1.0;
  private deadzone = 0.12;
  private sprintThreshold = 0.8;
  private activeSlot: 0 | 1 | 2 = 0;
  private layout: MobileHudLayout = this.cloneLayout(DEFAULT_MOBILE_HUD_LAYOUT);

  // Customize HUD editor state
  private customizerEl: HTMLElement | null = null;
  private editLayouts: { mobile: MobileHudLayout; tablet: MobileHudLayout } | null = null;
  private editProfile: 'mobile' | 'tablet' = 'mobile';
  private selectedControlId: MobileHudControlId = 'fire';
  private snapToGrid = false;
  private onSaveLayout?: (layouts: { mobile: MobileHudLayout; tablet: MobileHudLayout }) => void;
  private onCloseCustomizer?: () => void;

  constructor(container: HTMLElement, input: InputManager) {
    this.root = container;
    this.input = input;

    this.root.innerHTML = `
      <div id="mobile-controls-wrap" class="mobile-controls hidden">
        <div id="m-look-zone" class="touch-look-zone"></div>
        <div id="m-float-zone" class="touch-float-zone hidden"></div>
        <div id="m-joystick" class="joystick-zone" data-mctrl="joystick">
          <div id="m-joy-knob" class="joystick-knob"></div>
        </div>
        <button id="m-shoot" class="mobile-btn m-shoot" data-mctrl="fire" type="button">FIRE</button>
        <button id="m-aim" class="mobile-btn m-aim" data-mctrl="aim" type="button">ADS</button>
        <button id="m-jump" class="mobile-btn m-jump" data-mctrl="jump" type="button">JUMP</button>
        <button id="m-crouch" class="mobile-btn m-crouch" data-mctrl="crouch" type="button">CRCH</button>
        <button id="m-prone" class="mobile-btn m-prone" data-mctrl="prone" type="button">PRONE</button>
        <button id="m-reload" class="mobile-btn m-reload" data-mctrl="reload" type="button">RLD</button>
        <button id="m-weapon" class="mobile-btn m-weapon" data-mctrl="weapon" type="button">WPN</button>
        <button id="m-grenade" class="mobile-btn m-grenade" data-mctrl="grenade" type="button">GREN</button>
        <button id="m-melee" class="mobile-btn m-melee" data-mctrl="melee" type="button">MELEE</button>
        <button id="m-cam" class="mobile-btn m-cam" data-mctrl="cam" type="button">CAM</button>
        <button id="m-pause" class="mobile-btn m-pause" data-mctrl="pause" type="button">MENU</button>
      </div>
      <div id="mobile-hud-customizer" class="hud-customizer-overlay hidden"></div>
    `;

    this.customizerEl = this.root.querySelector('#mobile-hud-customizer');
    this.applyLayout(this.layout);
    this.bindEvents();
    window.addEventListener('resize', this.onViewportChange);
    window.addEventListener('orientationchange', this.onViewportChange);
  }

  private onViewportChange = (): void => {
    this.applyLayout(this.layout);
  };

  static isTouchDevice(): boolean {
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  private cloneLayout(src: MobileHudLayout): MobileHudLayout {
    return cloneMobileHudLayout(src);
  }

  setVisible(visible: boolean): void {
    this.root.querySelector('#mobile-controls-wrap')?.classList.toggle('hidden', !visible);
  }

  setSensitivity(sens: number, deadzone = 0.12, sprintThreshold = 0.8): void {
    this.touchSensitivity = sens;
    this.deadzone = deadzone;
    this.sprintThreshold = sprintThreshold;
  }

  applyLayout(layout: MobileHudLayout): void {
    this.layout = this.cloneLayout(layout);
    const wrap = this.root.querySelector('#mobile-controls-wrap') as HTMLElement | null;
    if (!wrap) return;

    const floatZone = wrap.querySelector('#m-float-zone') as HTMLElement | null;
    const lookZone = wrap.querySelector('#m-look-zone') as HTMLElement | null;
    if (floatZone) {
      floatZone.classList.toggle('hidden', layout.joystickMode !== 'floating');
      floatZone.style.left = layout.leftHanded ? '50%' : '0';
      floatZone.style.right = layout.leftHanded ? '0' : '50%';
    }
    if (lookZone) {
      lookZone.style.left = layout.leftHanded ? '0' : '38%';
      lookZone.style.right = layout.leftHanded ? '38%' : '0';
    }

    const minDim = Math.min(window.innerWidth || 640, window.innerHeight || 640);
    const vpScale = minDim < 390 ? Math.max(0.76, minDim / 410) : 1;

    const ids = Object.keys(layout.controls) as MobileHudControlId[];
    for (const id of ids) {
      const el = wrap.querySelector(`[data-mctrl="${id}"]`) as HTMLElement | null;
      if (!el) continue;
      const slot = layout.controls[id];
      const isVisible = slot.visible !== false || id === 'pause' || id === 'joystick';
      el.style.display = isVisible ? '' : 'none';
      if (!isVisible) continue;
      const xPct = layout.leftHanded ? 100 - slot.xPct : slot.xPct;
      const effScale =
        (id === 'joystick' ? slot.scale * layout.joystickSize : slot.scale * layout.buttonSize) *
        vpScale;
      el.style.left = `clamp(calc(env(safe-area-inset-left, 0px) + 28px), ${xPct}%, calc(100% - env(safe-area-inset-right, 0px) - 28px))`;
      el.style.top = `clamp(calc(env(safe-area-inset-top, 0px) + 28px), ${slot.yPct}%, calc(100% - env(safe-area-inset-bottom, 0px) - 28px))`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = `translate(-50%, -50%) scale(${effScale.toFixed(2)})`;
      el.style.opacity = String(slot.opacity ?? layout.buttonOpacity);
    }
  }

  openCustomizer(
    current: { mobile: MobileHudLayout; tablet: MobileHudLayout },
    initialProfile: 'mobile' | 'tablet',
    onSave: (layouts: { mobile: MobileHudLayout; tablet: MobileHudLayout }) => void,
    onClose: () => void
  ): void {
    this.editLayouts = {
      mobile: this.cloneLayout(current.mobile),
      tablet: this.cloneLayout(current.tablet)
    };
    this.editProfile = initialProfile;
    this.selectedControlId = 'fire';
    this.onSaveLayout = onSave;
    this.onCloseCustomizer = onClose;
    this.renderCustomizer();
    this.customizerEl?.classList.remove('hidden');
  }

  closeCustomizer(): void {
    this.customizerEl?.classList.add('hidden');
    this.editLayouts = null;
    this.onCloseCustomizer?.();
  }

  private getActiveEditLayout(): MobileHudLayout | null {
    if (!this.editLayouts) return null;
    return this.editProfile === 'tablet' ? this.editLayouts.tablet : this.editLayouts.mobile;
  }

  private setActiveEditLayout(next: MobileHudLayout): void {
    if (!this.editLayouts) return;
    if (this.editProfile === 'tablet') {
      this.editLayouts.tablet = next;
    } else {
      this.editLayouts.mobile = next;
    }
  }

  private renderCustomizer(): void {
    const lay = this.getActiveEditLayout();
    if (!this.customizerEl || !lay) return;
    const ids = Object.keys(lay.controls) as MobileHudControlId[];
    const selId = this.selectedControlId;
    const selSlot = lay.controls[selId] || lay.controls.fire;
    const selVisible = selSlot.visible !== false;
    const selOpacity = selSlot.opacity ?? lay.buttonOpacity;
    const canHideSelected = selId !== 'pause' && selId !== 'joystick';

    this.customizerEl.innerHTML = `
      <div class="hud-cust-toolbar">
        <div class="hud-cust-controls">
          <strong style="color:#c8b07a;letter-spacing:1.2px;">CUSTOMIZE TOUCH HUD</strong>
          <button id="cust-prof-mobile" class="btn btn-sm ${this.editProfile === 'mobile' ? 'btn-primary' : ''}" type="button">Mobile</button>
          <button id="cust-prof-tablet" class="btn btn-sm ${this.editProfile === 'tablet' ? 'btn-primary' : ''}" type="button">Tablet</button>
          <select id="cust-preset" class="input" style="padding:4px 8px;font-size:11px;min-height:30px;">
            <option value="">Load Preset...</option>
            ${(Object.keys(TOUCH_HUD_PRESETS) as TouchLayoutPresetId[])
              .map((k) => `<option value="${k}">${TOUCH_HUD_PRESETS[k].label}</option>`)
              .join('')}
          </select>
        </div>
        <div class="hud-cust-controls">
          <label>All Size: <input id="cust-size" type="range" min="0.75" max="1.35" step="0.05" value="${lay.buttonSize}" /></label>
          <label>All Opacity: <input id="cust-opacity" type="range" min="0.3" max="1" step="0.05" value="${lay.buttonOpacity}" /></label>
          <label><input id="cust-left" type="checkbox" ${lay.leftHanded ? 'checked' : ''} /> Left-Handed</label>
          <label><input id="cust-float" type="checkbox" ${lay.joystickMode === 'floating' ? 'checked' : ''} /> Floating Stick</label>
          <label><input id="cust-snap" type="checkbox" ${this.snapToGrid ? 'checked' : ''} /> Grid Snap</label>
          <button id="cust-reset" class="btn btn-sm" type="button">Reset ${this.editProfile === 'tablet' ? 'Tablet' : 'Mobile'}</button>
          <button id="cust-save" class="btn btn-sm btn-primary" type="button">Save Layouts</button>
          <button id="cust-cancel" class="btn btn-sm btn-danger" type="button">Cancel</button>
        </div>
      </div>
      <div class="hud-cust-toolbar" style="background:rgba(12,17,15,0.94);padding:7px 14px;border-bottom:1px solid rgba(168,184,148,0.22);">
        <div class="hud-cust-controls">
          <span class="badge">SELECTED: ${CONTROL_LABELS[selId]}</span>
          <label>Btn Scale (<span id="val-sel-scale">${Math.round(selSlot.scale * 100)}%</span>):
            <input id="cust-sel-scale" type="range" min="0.6" max="1.6" step="0.05" value="${selSlot.scale}" />
          </label>
          <label>Btn Opacity (<span id="val-sel-op">${Math.round(selOpacity * 100)}%</span>):
            <input id="cust-sel-op" type="range" min="0.25" max="1.0" step="0.05" value="${selOpacity}" />
          </label>
          ${
            canHideSelected
              ? `<label><input id="cust-sel-vis" type="checkbox" ${selVisible ? 'checked' : ''} /> Visible</label>`
              : `<span style="color:#9aa396;font-size:11px;">(Always visible)</span>`
          }
          <button id="cust-sel-reset" class="btn btn-sm" type="button">Reset ${CONTROL_LABELS[selId]}</button>
        </div>
        <span style="color:#9aa396;font-size:11px;">Tap any button to select • Drag to move</span>
      </div>
      <div id="hud-cust-stage" class="hud-cust-stage ${this.snapToGrid ? 'grid-snap' : ''}">
        ${ids
          .map((id) => {
            const slot = lay.controls[id];
            const xPct = lay.leftHanded ? 100 - slot.xPct : slot.xPct;
            const scale = id === 'joystick' ? slot.scale * lay.joystickSize : slot.scale * lay.buttonSize;
            const isStick = id === 'joystick';
            const isHidden = slot.visible === false && id !== 'pause' && id !== 'joystick';
            const op = isHidden ? 0.22 : (slot.opacity ?? lay.buttonOpacity);
            const isSelected = id === selId;
            return `
              <div
                class="hud-cust-node ${isStick ? 'is-stick' : ''} ${isSelected ? 'selected' : ''} ${isHidden ? 'is-hidden' : ''}"
                data-drag-id="${id}"
                style="left:${xPct}%;top:${slot.yPct}%;opacity:${op};transform:translate(-50%,-50%) scale(${scale.toFixed(2)});"
              >
                ${CONTROL_LABELS[id]}${isHidden ? '<br/><span style="font-size:8px;opacity:0.8;">HIDDEN</span>' : ''}
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    const stage = this.customizerEl.querySelector('#hud-cust-stage') as HTMLElement;

    // Drag-and-drop & tap-to-select via Pointer Events
    this.customizerEl.querySelectorAll<HTMLElement>('[data-drag-id]').forEach((node) => {
      node.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        const id = node.dataset.dragId as MobileHudControlId;
        const startX = ev.clientX;
        const startY = ev.clientY;
        let moved = false;

        node.setPointerCapture(ev.pointerId);
        node.classList.add('dragging');

        const onMove = (mEv: PointerEvent) => {
          const curLay = this.getActiveEditLayout();
          if (!curLay) return;
          if (!moved && Math.hypot(mEv.clientX - startX, mEv.clientY - startY) > 4) {
            moved = true;
          }
          const rect = stage.getBoundingClientRect();
          let rawX = ((mEv.clientX - rect.left) / Math.max(1, rect.width)) * 100;
          let rawY = ((mEv.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          if (this.snapToGrid) {
            rawX = Math.round(rawX / 2) * 2;
            rawY = Math.round(rawY / 2) * 2;
          }
          const clampedX = Math.max(5, Math.min(95, rawX));
          const clampedY = Math.max(10, Math.min(93, rawY));
          curLay.controls[id].xPct = curLay.leftHanded ? 100 - clampedX : clampedX;
          curLay.controls[id].yPct = clampedY;
          node.style.left = `${clampedX}%`;
          node.style.top = `${clampedY}%`;
        };

        const onUp = () => {
          node.classList.remove('dragging');
          node.removeEventListener('pointermove', onMove);
          node.removeEventListener('pointerup', onUp);
          node.removeEventListener('pointercancel', onUp);
          if (this.selectedControlId !== id) {
            this.selectedControlId = id;
            this.renderCustomizer();
          }
        };

        node.addEventListener('pointermove', onMove);
        node.addEventListener('pointerup', onUp);
        node.addEventListener('pointercancel', onUp);
      });
    });

    this.customizerEl.querySelector('#cust-prof-mobile')?.addEventListener('click', () => {
      this.editProfile = 'mobile';
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-prof-tablet')?.addEventListener('click', () => {
      this.editProfile = 'tablet';
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-preset')?.addEventListener('change', (e) => {
      const key = (e.target as HTMLSelectElement).value as TouchLayoutPresetId | '';
      if (!key || !TOUCH_HUD_PRESETS[key]) return;
      this.setActiveEditLayout(this.cloneLayout(TOUCH_HUD_PRESETS[key].layout));
      this.renderCustomizer();
    });

    this.customizerEl.querySelector('#cust-size')?.addEventListener('input', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      cur.buttonSize = Number((e.target as HTMLInputElement).value);
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-opacity')?.addEventListener('input', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      cur.buttonOpacity = Number((e.target as HTMLInputElement).value);
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-left')?.addEventListener('change', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      cur.leftHanded = (e.target as HTMLInputElement).checked;
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-float')?.addEventListener('change', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      cur.joystickMode = (e.target as HTMLInputElement).checked ? 'floating' : 'fixed';
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-snap')?.addEventListener('change', (e) => {
      this.snapToGrid = (e.target as HTMLInputElement).checked;
      this.renderCustomizer();
    });

    // Selected control inspector events
    this.customizerEl.querySelector('#cust-sel-scale')?.addEventListener('input', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      const val = Number((e.target as HTMLInputElement).value);
      cur.controls[this.selectedControlId].scale = val;
      const lbl = this.customizerEl?.querySelector('#val-sel-scale');
      if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      const node = this.customizerEl?.querySelector<HTMLElement>(`[data-drag-id="${this.selectedControlId}"]`);
      if (node) {
        const sc = this.selectedControlId === 'joystick' ? val * cur.joystickSize : val * cur.buttonSize;
        node.style.transform = `translate(-50%,-50%) scale(${sc.toFixed(2)})`;
      }
    });
    this.customizerEl.querySelector('#cust-sel-op')?.addEventListener('input', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      const val = Number((e.target as HTMLInputElement).value);
      cur.controls[this.selectedControlId].opacity = val;
      const lbl = this.customizerEl?.querySelector('#val-sel-op');
      if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      const node = this.customizerEl?.querySelector<HTMLElement>(`[data-drag-id="${this.selectedControlId}"]`);
      if (node) node.style.opacity = String(val);
    });
    this.customizerEl.querySelector('#cust-sel-vis')?.addEventListener('change', (e) => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      cur.controls[this.selectedControlId].visible = (e.target as HTMLInputElement).checked;
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-sel-reset')?.addEventListener('click', () => {
      const cur = this.getActiveEditLayout();
      if (!cur) return;
      const def =
        this.editProfile === 'tablet'
          ? DEFAULT_TABLET_HUD_LAYOUT.controls[this.selectedControlId]
          : DEFAULT_MOBILE_HUD_LAYOUT.controls[this.selectedControlId];
      cur.controls[this.selectedControlId] = { ...def };
      this.renderCustomizer();
    });

    this.customizerEl.querySelector('#cust-reset')?.addEventListener('click', () => {
      const def =
        this.editProfile === 'tablet' ? DEFAULT_TABLET_HUD_LAYOUT : DEFAULT_MOBILE_HUD_LAYOUT;
      this.setActiveEditLayout(this.cloneLayout(def));
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-save')?.addEventListener('click', () => {
      if (this.editLayouts) {
        const saved = {
          mobile: this.cloneLayout(this.editLayouts.mobile),
          tablet: this.cloneLayout(this.editLayouts.tablet)
        };
        this.onSaveLayout?.(saved);
      }
      this.closeCustomizer();
    });
    this.customizerEl.querySelector('#cust-cancel')?.addEventListener('click', () => {
      this.closeCustomizer();
    });
  }

  private bindEvents(): void {
    const joy = this.root.querySelector('#m-joystick') as HTMLElement;
    const knob = this.root.querySelector('#m-joy-knob') as HTMLElement;
    const lookZone = this.root.querySelector('#m-look-zone') as HTMLElement;
    const floatZone = this.root.querySelector('#m-float-zone') as HTMLElement;

    const updateStick = (touch: Touch) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(24, rect.width * 0.4);
      let dx = touch.clientX - cx;
      let dy = touch.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const normX = (dx / maxR) * this.layout.joystickSensitivity;
      const normZ = (-dy / maxR) * this.layout.joystickSensitivity;
      const mag = Math.hypot(normX, normZ);
      if (mag < this.deadzone) {
        this.input.mobileMoveX = 0;
        this.input.mobileMoveZ = 0;
        this.input.mobileSprinting = false;
      } else {
        this.input.mobileMoveX = Math.max(-1, Math.min(1, normX));
        this.input.mobileMoveZ = Math.max(-1, Math.min(1, normZ));
        this.input.mobileSprinting = this.input.mobileMoveZ > this.sprintThreshold;
      }
    };

    const startJoy = (e: TouchEvent, floating: boolean) => {
      e.preventDefault();
      if (this.joyTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.joyTouchId = t.identifier;
        if (floating) {
          joy.style.left = `${t.clientX}px`;
          joy.style.top = `${t.clientY}px`;
        }
        updateStick(t);
      }
    };

    joy.addEventListener('touchstart', (e) => startJoy(e, false));
    floatZone.addEventListener('touchstart', (e) => startJoy(e, true));

    const moveJoy = (e: TouchEvent) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          updateStick(t);
        }
      }
    };
    joy.addEventListener('touchmove', moveJoy);
    floatZone.addEventListener('touchmove', moveJoy);

    const resetJoy = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          knob.style.transform = 'translate(0px, 0px)';
          this.input.mobileMoveX = 0;
          this.input.mobileMoveZ = 0;
          this.input.mobileSprinting = false;
          if (this.layout.joystickMode === 'floating') {
            this.applyLayout(this.layout);
          }
        }
      }
    };
    joy.addEventListener('touchend', resetJoy);
    joy.addEventListener('touchcancel', resetJoy);
    floatZone.addEventListener('touchend', resetJoy);
    floatZone.addEventListener('touchcancel', resetJoy);

    // Touch look zone
    lookZone.addEventListener('touchstart', (e) => {
      if (this.lookTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.lookTouchId = t.identifier;
        this.lastLookX = t.clientX;
        this.lastLookY = t.clientY;
      }
    });

    lookZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouchId) {
          const dx = (t.clientX - this.lastLookX) * 1.65 * this.touchSensitivity;
          const dy = (t.clientY - this.lastLookY) * 1.65 * this.touchSensitivity;
          this.lastLookX = t.clientX;
          this.lastLookY = t.clientY;
          this.input.addTouchLookDelta(dx, dy);
        }
      }
    });

    const endLook = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
    };
    lookZone.addEventListener('touchend', endLook);
    lookZone.addEventListener('touchcancel', endLook);

    // Action buttons
    const shootBtn = this.root.querySelector('#m-shoot') as HTMLElement;
    const setShoot = (v: boolean) => {
      this.input.mobileShooting = v;
      shootBtn.classList.toggle('active', v);
    };
    shootBtn.addEventListener('touchstart', (e) => { e.preventDefault(); setShoot(true); });
    shootBtn.addEventListener('touchend', (e) => { e.preventDefault(); setShoot(false); });
    shootBtn.addEventListener('touchcancel', () => setShoot(false));
    shootBtn.addEventListener('mousedown', () => setShoot(true));
    shootBtn.addEventListener('mouseup', () => setShoot(false));

    const aimBtn = this.root.querySelector('#m-aim') as HTMLElement;
    const toggleAim = (e: Event) => {
      e.preventDefault();
      this.input.mobileAiming = !this.input.mobileAiming;
      aimBtn.classList.toggle('active', this.input.mobileAiming);
    };
    aimBtn.addEventListener('touchstart', toggleAim);
    aimBtn.addEventListener('click', toggleAim);

    const crouchBtn = this.root.querySelector('#m-crouch') as HTMLElement;
    const toggleCrouch = (e: Event) => {
      e.preventDefault();
      this.input.mobileCrouching = !this.input.mobileCrouching;
      if (this.input.mobileCrouching) this.input.mobileProne = false;
      crouchBtn.classList.toggle('active', this.input.mobileCrouching);
      this.root.querySelector('#m-prone')?.classList.remove('active');
    };
    crouchBtn.addEventListener('touchstart', toggleCrouch);
    crouchBtn.addEventListener('click', toggleCrouch);

    const proneBtn = this.root.querySelector('#m-prone') as HTMLElement;
    const toggleProne = (e: Event) => {
      e.preventDefault();
      this.input.mobileProne = !this.input.mobileProne;
      if (this.input.mobileProne) this.input.mobileCrouching = false;
      proneBtn.classList.toggle('active', this.input.mobileProne);
      crouchBtn.classList.remove('active');
    };
    proneBtn.addEventListener('touchstart', toggleProne);
    proneBtn.addEventListener('click', toggleProne);

    const bindTap = (selector: string, fn: () => void) => {
      const btn = this.root.querySelector(selector) as HTMLElement | null;
      if (!btn) return;
      btn.addEventListener('touchstart', (e) => { e.preventDefault(); fn(); });
      btn.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    };

    bindTap('#m-jump', () => this.input.triggerMobileJump());
    bindTap('#m-reload', () => this.input.onReload?.());
    bindTap('#m-grenade', () => this.input.onGrenade?.());
    bindTap('#m-melee', () => this.input.onMelee?.());
    bindTap('#m-cam', () => this.input.onToggleCamera?.());
    bindTap('#m-weapon', () => {
      this.activeSlot = ((this.activeSlot + 1) % 3) as 0 | 1 | 2;
      this.input.onSwitchWeaponSlot?.(this.activeSlot);
    });
    bindTap('#m-pause', () => this.input.onPauseToggle?.());
  }
}
