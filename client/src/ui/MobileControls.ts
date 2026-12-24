import {
  DEFAULT_MOBILE_HUD_LAYOUT,
  type MobileControlSlotLayout,
  type MobileHudControlId,
  type MobileHudLayout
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
  private editLayout: MobileHudLayout | null = null;
  private onSaveLayout?: (layout: MobileHudLayout) => void;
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
    return {
      ...src,
      controls: Object.fromEntries(
        Object.entries(src.controls).map(([k, v]) => [k, { ...v }])
      ) as Record<MobileHudControlId, MobileControlSlotLayout>
    };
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
      const xPct = layout.leftHanded ? 100 - slot.xPct : slot.xPct;
      const effScale =
        (id === 'joystick' ? slot.scale * layout.joystickSize : slot.scale * layout.buttonSize) *
        vpScale;
      el.style.left = `clamp(calc(env(safe-area-inset-left, 0px) + 28px), ${xPct}%, calc(100% - env(safe-area-inset-right, 0px) - 28px))`;
      el.style.top = `clamp(calc(env(safe-area-inset-top, 0px) + 28px), ${slot.yPct}%, calc(100% - env(safe-area-inset-bottom, 0px) - 28px))`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = `translate(-50%, -50%) scale(${effScale.toFixed(2)})`;
      el.style.opacity = String(layout.buttonOpacity);
    }
  }

  openCustomizer(
    current: MobileHudLayout,
    onSave: (layout: MobileHudLayout) => void,
    onClose: () => void
  ): void {
    this.editLayout = this.cloneLayout(current);
    this.onSaveLayout = onSave;
    this.onCloseCustomizer = onClose;
    this.renderCustomizer();
    this.customizerEl?.classList.remove('hidden');
  }

  closeCustomizer(): void {
    this.customizerEl?.classList.add('hidden');
    this.editLayout = null;
    this.onCloseCustomizer?.();
  }

  private renderCustomizer(): void {
    if (!this.customizerEl || !this.editLayout) return;
    const lay = this.editLayout;
    const ids = Object.keys(lay.controls) as MobileHudControlId[];

    this.customizerEl.innerHTML = `
      <div class="hud-cust-toolbar">
        <strong style="color:#c8b07a;letter-spacing:1.4px;">CUSTOMIZE MOBILE HUD — DRAG ANY CONTROL TO REPOSITION</strong>
        <div class="hud-cust-controls">
          <label>Size: <input id="cust-size" type="range" min="0.75" max="1.35" step="0.05" value="${lay.buttonSize}" /></label>
          <label>Opacity: <input id="cust-opacity" type="range" min="0.3" max="1" step="0.05" value="${lay.buttonOpacity}" /></label>
          <label><input id="cust-left" type="checkbox" ${lay.leftHanded ? 'checked' : ''} /> Left-Handed</label>
          <label><input id="cust-float" type="checkbox" ${lay.joystickMode === 'floating' ? 'checked' : ''} /> Floating Stick</label>
          <button id="cust-reset" class="btn" type="button">Reset Layout</button>
          <button id="cust-save" class="btn btn-primary" type="button">Save Layout</button>
          <button id="cust-cancel" class="btn btn-danger" type="button">Cancel</button>
        </div>
      </div>
      <div id="hud-cust-stage" class="hud-cust-stage">
        ${ids
          .map((id) => {
            const slot = lay.controls[id];
            const xPct = lay.leftHanded ? 100 - slot.xPct : slot.xPct;
            const scale = id === 'joystick' ? slot.scale * lay.joystickSize : slot.scale * lay.buttonSize;
            const isStick = id === 'joystick';
            return `
              <div
                class="hud-cust-node ${isStick ? 'is-stick' : ''}"
                data-drag-id="${id}"
                style="left:${xPct}%;top:${slot.yPct}%;opacity:${lay.buttonOpacity};transform:translate(-50%,-50%) scale(${scale.toFixed(2)});"
              >
                ${CONTROL_LABELS[id]}
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    const stage = this.customizerEl.querySelector('#hud-cust-stage') as HTMLElement;

    // Drag-and-drop via Pointer Events (works on both desktop mouse and mobile touch!)
    this.customizerEl.querySelectorAll<HTMLElement>('[data-drag-id]').forEach((node) => {
      node.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        const id = node.dataset.dragId as MobileHudControlId;
        node.setPointerCapture(ev.pointerId);
        node.classList.add('dragging');

        const onMove = (mEv: PointerEvent) => {
          if (!this.editLayout) return;
          const rect = stage.getBoundingClientRect();
          const rawX = ((mEv.clientX - rect.left) / Math.max(1, rect.width)) * 100;
          const rawY = ((mEv.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          const clampedX = Math.max(5, Math.min(95, rawX));
          const clampedY = Math.max(12, Math.min(93, rawY));
          this.editLayout.controls[id].xPct = this.editLayout.leftHanded ? 100 - clampedX : clampedX;
          this.editLayout.controls[id].yPct = clampedY;
          node.style.left = `${clampedX}%`;
          node.style.top = `${clampedY}%`;
        };

        const onUp = () => {
          node.classList.remove('dragging');
          node.removeEventListener('pointermove', onMove);
          node.removeEventListener('pointerup', onUp);
          node.removeEventListener('pointercancel', onUp);
        };

        node.addEventListener('pointermove', onMove);
        node.addEventListener('pointerup', onUp);
        node.addEventListener('pointercancel', onUp);
      });
    });

    this.customizerEl.querySelector('#cust-size')?.addEventListener('input', (e) => {
      if (!this.editLayout) return;
      this.editLayout.buttonSize = Number((e.target as HTMLInputElement).value);
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-opacity')?.addEventListener('input', (e) => {
      if (!this.editLayout) return;
      this.editLayout.buttonOpacity = Number((e.target as HTMLInputElement).value);
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-left')?.addEventListener('change', (e) => {
      if (!this.editLayout) return;
      this.editLayout.leftHanded = (e.target as HTMLInputElement).checked;
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-float')?.addEventListener('change', (e) => {
      if (!this.editLayout) return;
      this.editLayout.joystickMode = (e.target as HTMLInputElement).checked ? 'floating' : 'fixed';
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-reset')?.addEventListener('click', () => {
      this.editLayout = this.cloneLayout(DEFAULT_MOBILE_HUD_LAYOUT);
      this.renderCustomizer();
    });
    this.customizerEl.querySelector('#cust-save')?.addEventListener('click', () => {
      if (this.editLayout) {
        const saved = this.cloneLayout(this.editLayout);
        this.applyLayout(saved);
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
