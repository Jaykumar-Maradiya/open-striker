import type {
  AimCameraSettings,
  AnimationState,
  MovementSettings,
  Vec3,
  WeaponId
} from '@operation-strike/shared';
import type { InputActions } from '../core/InputManager.js';
import type { PhysicsWorld } from '../physics/PhysicsWorld.js';

export class PlayerController {
  position: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  velocityY = 0;
  grounded = true;
  crouching = false;
  prone = false;
  sprinting = false;
  aiming = false;
  animState: AnimationState = 'idle';
  moveSpeed = 0;

  private smoothMoveX = 0;
  private smoothMoveZ = 0;
  private smoothLookX = 0;
  private smoothLookY = 0;
  private footstepTimer = 0;
  private vaultTimer = 0;
  onFootstep?: (sprinting: boolean) => void;

  reset(spawn: Vec3, yaw = 0): void {
    this.position = { ...spawn };
    this.yaw = yaw;
    this.pitch = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.crouching = false;
    this.prone = false;
    this.sprinting = false;
    this.aiming = false;
    this.animState = 'idle';
    this.smoothMoveX = 0;
    this.smoothMoveZ = 0;
    this.smoothLookX = 0;
    this.smoothLookY = 0;
    this.footstepTimer = 0;
    this.vaultTimer = 0;
  }

  applyLookAdvanced(
    actions: InputActions,
    aimCfg: AimCameraSettings,
    weaponId: WeaponId,
    aiming: boolean,
    aimAssistSlowdown = 1.0
  ): void {
    const isSniper = weaponId === 'sniper_rifle' || weaponId === 'special_railgun';
    const isScoped = weaponId === 'assault_rifle' || weaponId === 'energy_rifle';

    const getAdsScale = (prof: { adsSensitivity: number; scopeSensitivity: number; sniperSensitivity: number }) => {
      if (!aiming) return 1.0;
      if (isSniper) return prof.sniperSensitivity;
      if (isScoped) return prof.scopeSensitivity;
      return prof.adsSensitivity;
    };

    let rawDx = 0;
    let rawDy = 0;

    // Mouse contribution
    if (actions.mouseLookX !== 0 || actions.mouseLookY !== 0) {
      const m = aimCfg.mouse;
      const scale = getAdsScale(m) * m.sensitivity * 0.0022;
      rawDx += actions.mouseLookX * scale * m.horizontal;
      rawDy += actions.mouseLookY * scale * m.vertical * (m.invertY ? -1 : 1);
    }

    // Touch contribution
    if (actions.touchLookX !== 0 || actions.touchLookY !== 0) {
      const t = aimCfg.touch;
      const scale = getAdsScale(t) * t.sensitivity * 0.0022 * aimAssistSlowdown;
      rawDx += actions.touchLookX * scale * t.horizontal;
      rawDy += actions.touchLookY * scale * t.vertical * (t.invertY ? -1 : 1);
    }

    // Gamepad contribution
    if (actions.gamepadLookX !== 0 || actions.gamepadLookY !== 0) {
      const g = aimCfg.gamepad;
      const scale = (aiming ? g.adsSensitivity : 1.0) * g.sensitivity * 0.0026 * aimAssistSlowdown;
      rawDx += actions.gamepadLookX * scale;
      rawDy += actions.gamepadLookY * scale * (g.invertY ? -1 : 1);
    }

    const smooth = Math.max(0, Math.min(0.8, aimCfg.aimSmoothing));
    if (smooth > 0.01) {
      this.smoothLookX = this.smoothLookX * smooth + rawDx * (1 - smooth);
      this.smoothLookY = this.smoothLookY * smooth + rawDy * (1 - smooth);
      rawDx = this.smoothLookX;
      rawDy = this.smoothLookY;
    }

    this.yaw -= rawDx;
    this.pitch = Math.max(-Math.PI * 0.46, Math.min(Math.PI * 0.46, this.pitch - rawDy));
  }

  applyRecoil(pitchKick: number, yawKick: number): void {
    this.pitch = Math.min(Math.PI * 0.46, this.pitch + pitchKick);
    this.yaw += (Math.random() - 0.5) * yawKick * 2;
  }

  update(
    dt: number,
    actions: InputActions,
    physics: PhysicsWorld,
    weaponSpeedMultiplier: number,
    movSettings?: MovementSettings
  ): void {
    this.prone = actions.prone && this.grounded;
    this.crouching = !this.prone && actions.crouch;
    this.aiming = actions.aim;
    this.sprinting =
      actions.sprint && actions.moveZ > 0.2 && !this.crouching && !this.prone && !this.aiming;

    // Server-authoritative consistent speeds (never affected by graphics quality!)
    let baseSpeed = 6.2;
    if (this.sprinting) baseSpeed = 9.4;
    else if (this.prone) baseSpeed = 1.9;
    else if (this.crouching) baseSpeed = 3.4;
    else if (this.aiming) baseSpeed = 4.2;

    const speed = baseSpeed * weaponSpeedMultiplier;

    const smooth = Math.max(0, Math.min(0.6, movSettings?.movementSmoothing ?? 0.1));
    if (smooth > 0.01) {
      const k = Math.min(1, dt * (22 - smooth * 22));
      this.smoothMoveX += (actions.moveX - this.smoothMoveX) * k;
      this.smoothMoveZ += (actions.moveZ - this.smoothMoveZ) * k;
    } else {
      this.smoothMoveX = actions.moveX;
      this.smoothMoveZ = actions.moveZ;
    }

    // Forward & Right basis vectors from yaw
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const forwardX = -sinY;
    const forwardZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const wishX = forwardX * this.smoothMoveZ + rightX * this.smoothMoveX;
    const wishZ = forwardZ * this.smoothMoveZ + rightZ * this.smoothMoveX;

    // True Climb / Vault over waist-high cover (0.38m – 1.38m) when autoVault is enabled or jumping at cover
    let triggerJump = actions.jump;
    let vaultBoost = 1.0;
    if (
      this.grounded &&
      !this.prone &&
      this.smoothMoveZ > 0.45 &&
      (movSettings?.autoVault || actions.jump)
    ) {
      const lowHit = physics.raycastStatic(
        { x: this.position.x, y: this.position.y + 0.42, z: this.position.z },
        { x: forwardX, y: 0, z: forwardZ },
        0.78
      );
      const highHit = physics.raycastStatic(
        { x: this.position.x, y: this.position.y + 1.38, z: this.position.z },
        { x: forwardX, y: 0, z: forwardZ },
        0.92
      );
      if (lowHit !== null && highHit === null) {
        triggerJump = true;
        this.vaultTimer = 0.24;
      }
    }

    if (this.vaultTimer > 0) {
      this.vaultTimer = Math.max(0, this.vaultTimer - dt);
      vaultBoost = 1.25;
    }

    if (this.grounded && triggerJump) {
      this.velocityY = this.vaultTimer > 0 ? 9.6 : 8.4;
      this.grounded = false;
      this.crouching = false;
      this.prone = false;
    }

    this.velocityY -= 22 * dt;
    if (this.velocityY < -28) this.velocityY = -28;

    const desiredDelta: Vec3 = {
      x: wishX * speed * vaultBoost * dt,
      y: this.velocityY * dt,
      z: wishZ * speed * vaultBoost * dt
    };

    const result = physics.movePlayer(desiredDelta);
    this.position = result.position;
    this.grounded = result.grounded;
    if (this.grounded && this.velocityY < 0) {
      this.velocityY = -0.1;
    }

    const horizInput = Math.hypot(actions.moveX, actions.moveZ);
    this.moveSpeed = horizInput * speed;

    if (!this.grounded) {
      this.animState = 'jump';
    } else if (this.prone) {
      this.animState = 'prone';
    } else if (this.crouching) {
      this.animState = 'crouch';
    } else if (horizInput > 0.1) {
      this.animState = this.sprinting ? 'sprint' : 'walk';
    } else {
      this.animState = 'idle';
    }

    // Footstep cadence
    if (this.grounded && horizInput > 0.15) {
      const interval = this.sprinting ? 0.31 : this.prone ? 0.85 : this.crouching ? 0.62 : 0.45;
      this.footstepTimer += dt;
      if (this.footstepTimer >= interval) {
        this.footstepTimer = 0;
        this.onFootstep?.(this.sprinting);
      }
    } else {
      this.footstepTimer = 0.25;
    }
  }

  getEyePosition(): Vec3 {
    return {
      x: this.position.x,
      y: this.position.y + (this.prone ? 0.55 : this.crouching ? 1.15 : 1.62),
      z: this.position.z
    };
  }
}
