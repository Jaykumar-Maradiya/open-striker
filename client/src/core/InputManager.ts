import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  type GamepadAimSettings,
  type KeyBindingAction,
  type KeyBindings,
  type MovementSettings
} from '@operation-strike/shared';

export type ActiveInputSource = 'keyboard_mouse' | 'touch' | 'gamepad';

export interface InputActions {
  moveX: number; // -1..1 (right)
  moveZ: number; // -1..1 (forward)
  mouseLookX: number;
  mouseLookY: number;
  touchLookX: number;
  touchLookY: number;
  gamepadLookX: number;
  gamepadLookY: number;
  /** Combined legacy look delta */
  lookDeltaX: number;
  lookDeltaY: number;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  prone: boolean;
  shoot: boolean;
  aim: boolean;
  scoreboard: boolean;
  activeSource: ActiveInputSource;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private mouseLookX = 0;
  private mouseLookY = 0;
  private touchLookX = 0;
  private touchLookY = 0;
  private pointerLocked = false;
  private enabled = false;

  private bindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  private movement: MovementSettings = { ...DEFAULT_MOVEMENT_SETTINGS };
  private gamepadCfg: GamepadAimSettings = {
    sensitivity: 1.2,
    adsSensitivity: 0.6,
    deadzone: 0.14,
    invertY: false
  };

  // Toggle states for Toggle Sprint / Toggle Crouch / Toggle Aim / Prone
  private sprintToggled = false;
  private crouchToggled = false;
  private proneToggled = false;
  private aimToggled = false;
  private activeSource: ActiveInputSource = 'keyboard_mouse';
  private prevGamepadButtons: boolean[] = [];

  // Mobile virtual controls state
  mobileMoveX = 0;
  mobileMoveZ = 0;
  mobileShooting = false;
  mobileAiming = false;
  mobileCrouching = false;
  mobileProne = false;
  mobileSprinting = false;
  private mobileJumpQueued = false;

  // One-shot callbacks
  onToggleCamera?: () => void;
  onReload?: () => void;
  onSwitchWeaponSlot?: (slot: 0 | 1 | 2) => void;
  onMelee?: () => void;
  onGrenade?: () => void;
  onCycleWeaponSlot?: (delta: 1 | -1) => void;
  onInteract?: () => void;
  onPauseToggle?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onInputSourceChange?: (source: ActiveInputSource) => void;

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLock);
  }

  configure(
    bindings: KeyBindings,
    movement: MovementSettings,
    gamepadCfg: GamepadAimSettings
  ): void {
    this.bindings = { ...bindings };
    this.movement = { ...movement };
    this.gamepadCfg = { ...gamepadCfg };
  }

  getActiveSource(): ActiveInputSource {
    return this.activeSource;
  }

  private setActiveSource(source: ActiveInputSource): void {
    if (this.activeSource !== source) {
      this.activeSource = source;
      this.onInputSourceChange?.(source);
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.mouseButtons.clear();
      this.sprintToggled = false;
      this.crouchToggled = false;
      this.proneToggled = false;
      this.aimToggled = false;
      this.mobileShooting = false;
      this.mobileAiming = false;
      this.mobileCrouching = false;
      this.mobileProne = false;
      this.mobileMoveX = 0;
      this.mobileMoveZ = 0;
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
    }
  }

  requestPointerLock(): void {
    if (!this.enabled) return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        Promise.resolve(this.canvas.requestPointerLock() as unknown).catch(() => {
          // Ignore pointer lock rejection when document is unfocused or unsupported
        });
      } catch {
        // mobile browsers may not support pointer lock
      }
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  addTouchLookDelta(dx: number, dy: number): void {
    this.setActiveSource('touch');
    this.touchLookX += dx;
    this.touchLookY += dy;
  }

  triggerMobileJump(): void {
    this.setActiveSource('touch');
    this.mobileJumpQueued = true;
    this.proneToggled = false;
    this.mobileProne = false;
  }

  private isCodeHeld(code: string): boolean {
    if (code.startsWith('Mouse')) {
      const btn = Number(code.slice(5));
      return this.mouseButtons.has(btn) && this.pointerLocked;
    }
    if (code === 'ShiftLeft' && this.keys.has('ShiftRight')) return true;
    if (code === 'ControlLeft' && this.keys.has('ControlRight')) return true;
    return this.keys.has(code);
  }

  private matchesBinding(action: KeyBindingAction, code: string): boolean {
    const b = this.bindings[action];
    if (b === code) return true;
    if (b === 'ShiftLeft' && code === 'ShiftRight') return true;
    if (b === 'ControlLeft' && code === 'ControlRight') return true;
    return false;
  }

  private pollGamepad(): {
    moveX: number;
    moveZ: number;
    lookX: number;
    lookY: number;
    fire: boolean;
    aim: boolean;
    jump: boolean;
    sprint: boolean;
    crouch: boolean;
  } {
    const out = {
      moveX: 0,
      moveZ: 0,
      lookX: 0,
      lookY: 0,
      fire: false,
      aim: false,
      jump: false,
      sprint: false,
      crouch: false
    };
    if (!this.enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return out;
    const pads = navigator.getGamepads();
    const gp = pads ? Array.from(pads).find((p) => p && p.connected) : null;
    if (!gp) return out;

    const dz = Math.max(0.05, Math.min(0.4, this.gamepadCfg.deadzone));
    const applyDz = (v: number) => (Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz));

    const lx = applyDz(gp.axes[0] ?? 0);
    const ly = applyDz(gp.axes[1] ?? 0);
    const rx = applyDz(gp.axes[2] ?? 0);
    const ry = applyDz(gp.axes[3] ?? 0);

    out.moveX = lx;
    out.moveZ = -ly;
    out.lookX = rx * 14;
    out.lookY = ry * 14;

    const btn = (idx: number) => Boolean(gp.buttons[idx]?.pressed);
    const justPressed = (idx: number) => btn(idx) && !this.prevGamepadButtons[idx];

    out.fire = btn(7) || (gp.buttons[7]?.value ?? 0) > 0.35; // RT
    out.aim = btn(6) || (gp.buttons[6]?.value ?? 0) > 0.35; // LT
    out.jump = btn(0); // A
    out.sprint = btn(10); // L3
    out.crouch = btn(1); // B

    // Raw stick axes; sensitivity, adsSensitivity, and invertY are applied once in PlayerController.applyLookAdvanced
    out.lookX = rx * 14;
    out.lookY = ry * 14;

    if (justPressed(2)) this.onReload?.(); // X
    if (justPressed(3)) this.onCycleWeaponSlot ? this.onCycleWeaponSlot(1) : this.onSwitchWeaponSlot?.(1); // Y
    if (justPressed(5)) this.onGrenade?.(); // RB
    if (justPressed(11)) this.onMelee?.(); // R3
    if (justPressed(4)) this.onToggleCamera?.(); // LB
    if (justPressed(9)) this.onPauseToggle?.(); // Start

    this.prevGamepadButtons = gp.buttons.map((b) => b.pressed);

    if (
      Math.abs(lx) > 0.1 ||
      Math.abs(ly) > 0.1 ||
      Math.abs(rx) > 0.1 ||
      Math.abs(ry) > 0.1 ||
      out.fire ||
      out.aim
    ) {
      this.setActiveSource('gamepad');
    }

    return out;
  }

  consumeActions(): InputActions {
    const gp = this.pollGamepad();

    let moveX = this.mobileMoveX + gp.moveX;
    let moveZ = this.mobileMoveZ + gp.moveZ;

    if (this.isCodeHeld(this.bindings.moveLeft) || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.isCodeHeld(this.bindings.moveRight) || this.keys.has('ArrowRight')) moveX += 1;
    if (this.isCodeHeld(this.bindings.moveForward) || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.isCodeHeld(this.bindings.moveBackward) || this.keys.has('ArrowDown')) moveZ -= 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const kbSprint =
      this.movement.sprintMode === 'toggle'
        ? this.sprintToggled
        : this.isCodeHeld(this.bindings.sprint);
    const autoSprintActive =
      this.movement.autoSprint && moveZ >= this.movement.sprintSensitivity;

    const kbCrouch =
      this.movement.crouchMode === 'toggle'
        ? this.crouchToggled
        : this.isCodeHeld(this.bindings.crouch);

    const kbAim =
      this.movement.aimMode === 'toggle'
        ? this.aimToggled
        : this.isCodeHeld(this.bindings.aim);

    const jump = this.isCodeHeld(this.bindings.jump) || this.mobileJumpQueued || gp.jump;
    if (jump) {
      this.proneToggled = false;
      this.mobileProne = false;
    }

    const actions: InputActions = {
      moveX,
      moveZ,
      mouseLookX: this.mouseLookX,
      mouseLookY: this.mouseLookY,
      touchLookX: this.touchLookX,
      touchLookY: this.touchLookY,
      gamepadLookX: gp.lookX,
      gamepadLookY: gp.lookY,
      lookDeltaX: this.mouseLookX + this.touchLookX + gp.lookX,
      lookDeltaY: this.mouseLookY + this.touchLookY + gp.lookY,
      sprint: kbSprint || autoSprintActive || this.mobileSprinting || gp.sprint,
      jump,
      crouch: kbCrouch || this.mobileCrouching || gp.crouch,
      prone: this.proneToggled || this.mobileProne,
      shoot: this.isCodeHeld(this.bindings.fire) || this.mobileShooting || gp.fire,
      aim: kbAim || this.mobileAiming || gp.aim,
      scoreboard: this.isCodeHeld(this.bindings.scoreboard),
      activeSource: this.activeSource
    };

    this.mouseLookX = 0;
    this.mouseLookY = 0;
    this.touchLookX = 0;
    this.touchLookY = 0;
    this.mobileJumpQueued = false;
    return actions;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    this.setActiveSource('keyboard_mouse');

    if (this.matchesBinding('scoreboard', e.code) || e.code === 'Tab') {
      e.preventDefault();
    }

    if (this.matchesBinding('pause', e.code)) {
      this.onPauseToggle?.();
      return;
    }

    if (!e.repeat) {
      if (this.matchesBinding('cameraToggle', e.code)) this.onToggleCamera?.();
      else if (this.matchesBinding('reload', e.code)) this.onReload?.();
      else if (this.matchesBinding('weapon1', e.code)) this.onSwitchWeaponSlot?.(0);
      else if (this.matchesBinding('weapon2', e.code)) this.onSwitchWeaponSlot?.(1);
      else if (this.matchesBinding('weapon3', e.code)) this.onSwitchWeaponSlot?.(2);
      else if (this.matchesBinding('melee', e.code)) this.onMelee?.();
      else if (this.matchesBinding('grenade', e.code)) this.onGrenade?.();
      else if (this.matchesBinding('interact', e.code)) this.onInteract?.();
      else if (this.matchesBinding('prone', e.code)) {
        this.proneToggled = !this.proneToggled;
        if (this.proneToggled) this.crouchToggled = false;
      }

      if (this.movement.sprintMode === 'toggle' && this.matchesBinding('sprint', e.code)) {
        this.sprintToggled = !this.sprintToggled;
      }
      if (this.movement.crouchMode === 'toggle' && this.matchesBinding('crouch', e.code)) {
        this.crouchToggled = !this.crouchToggled;
        if (this.crouchToggled) this.proneToggled = false;
      }
      if (this.movement.aimMode === 'toggle' && this.matchesBinding('aim', e.code)) {
        this.aimToggled = !this.aimToggled;
      }
    }

    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled || !this.pointerLocked) return;
    this.setActiveSource('keyboard_mouse');
    this.mouseLookX += e.movementX;
    this.mouseLookY += e.movementY;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.enabled) return;
    this.setActiveSource('keyboard_mouse');
    if (e.target === this.canvas && !this.pointerLocked) {
      this.requestPointerLock();
    }
    this.mouseButtons.add(e.button);
    const code = `Mouse${e.button}`;
    if (this.movement.aimMode === 'toggle' && this.matchesBinding('aim', code) && this.pointerLocked) {
      this.aimToggled = !this.aimToggled;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.enabled) e.preventDefault();
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled || !this.pointerLocked) return;
    if (this.onCycleWeaponSlot) {
      if (e.deltaY > 0) this.onCycleWeaponSlot(1);
      else if (e.deltaY < 0) this.onCycleWeaponSlot(-1);
    } else {
      if (e.deltaY > 0) this.onSwitchWeaponSlot?.(1);
      else if (e.deltaY < 0) this.onSwitchWeaponSlot?.(0);
    }
  };

  private onPointerLock = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.onPointerLockChange?.(this.pointerLocked);
  };

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLock);
  }
}
