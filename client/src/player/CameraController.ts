import * as THREE from 'three';
import type { CameraMode, Vec3 } from '@operation-strike/shared';
import type { PhysicsWorld } from '../physics/PhysicsWorld.js';
import type { PlayerController } from './PlayerController.js';

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'fps';
  private fpsFov = 75;
  private tpsFov = 72;
  private currentFov = 75;
  private currentEyeHeight = 1.62;
  private viewBlend = 0; // 0 = FPS, 1 = TPS
  private tpsDistance = 3.45;
  private currentCollisionDist = 3.45;
  private headBobPhase = 0;
  private headBobIntensity = 0.6;
  private shakeIntensity = 0.65;
  private shakeEnabled = true;
  private cameraSmoothing = 0.1;
  private shakeTrauma = 0;
  private shakeTime = 0;
  private wasAirborne = false;
  private landDip = 0;
  private scopeSwayTime = 0;
  private orbitAngle = 0;

  // Reusable scratch math objects (zero per-frame GC allocations)
  private readonly tmpEyePos = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpBackDir = new THREE.Vector3();
  private readonly tmpRightDir = new THREE.Vector3();
  private readonly tmpShoulderPos = new THREE.Vector3();
  private readonly tmpTpsPos = new THREE.Vector3();
  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpRayOrigin = new THREE.Vector3();
  private readonly tmpRayDir = new THREE.Vector3();

  constructor(fov = 75) {
    this.fpsFov = fov;
    this.currentFov = fov;
    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.08,
      340
    );
    this.camera.rotation.order = 'YXZ';
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    document.addEventListener('fullscreenchange', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
  }

  setBaseFov(fpsFov: number, tpsFov?: number): void {
    this.fpsFov = fpsFov;
    if (typeof tpsFov === 'number') this.tpsFov = tpsFov;
  }

  setFarPlane(far: number): void {
    if (Math.abs(this.camera.far - far) > 1) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  setMotionPreferences(params: {
    headBobIntensity: number;
    cameraShake: boolean;
    cameraShakeIntensity: number;
    cameraSmoothing: number;
  }): void {
    this.headBobIntensity = params.headBobIntensity;
    this.shakeEnabled = params.cameraShake;
    this.shakeIntensity = params.cameraShakeIntensity;
    this.cameraSmoothing = params.cameraSmoothing;
  }

  addShake(amount: number): void {
    if (!this.shakeEnabled || this.shakeIntensity <= 0.01) return;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount * this.shakeIntensity);
  }

  toggleMode(): CameraMode {
    this.mode = this.mode === 'fps' ? 'tps' : 'fps';
    return this.mode;
  }

  update(
    dt: number,
    player: PlayerController,
    physics: PhysicsWorld,
    adsFov: number,
    isScoped = false
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const expLerp = (rate: number) => 1 - Math.exp(-rate * safeDt);

    // Smooth FPS <-> TPS transition blend
    const targetBlend = this.mode === 'tps' ? 1 : 0;
    this.viewBlend = THREE.MathUtils.lerp(this.viewBlend, targetBlend, expLerp(12));

    // Smooth prone / crouch / stand eye height
    const targetEye = player.prone ? 0.55 : player.crouching ? 1.15 : 1.62;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      targetEye,
      expLerp(12)
    );

    // Landing impact dip
    if (!player.grounded) {
      this.wasAirborne = true;
    } else if (this.wasAirborne) {
      this.wasAirborne = false;
      this.landDip = 0.095;
      this.addShake(0.14);
    }
    this.landDip = THREE.MathUtils.lerp(this.landDip, 0, expLerp(11));

    // Separate FPS / TPS base FOV + subtle sprint boost + smooth ADS/scope zoom
    const baseFov = THREE.MathUtils.lerp(this.fpsFov, this.tpsFov, this.viewBlend);
    const sprintBoost = player.sprinting && !player.aiming ? 4.5 : 0;
    const scopeActive = isScoped && player.aiming && this.mode === 'fps';
    const targetFov = player.aiming
      ? Math.min(baseFov, scopeActive ? Math.min(adsFov, 24) : adsFov)
      : Math.min(115, baseFov + sprintBoost);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, expLerp(14));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle, comfortable head bob + gentle idle breathing
    const isMoving = player.grounded && player.moveSpeed > 0.4;
    let bobY = 0;
    let bobX = 0;
    if (this.headBobIntensity > 0.01) {
      if (isMoving) {
        this.headBobPhase += safeDt * (player.sprinting ? 11.5 : 7.8);
        const amp = (player.sprinting ? 0.036 : 0.022) * this.headBobIntensity * (player.aiming ? 0.22 : 1);
        bobY = Math.sin(this.headBobPhase * 2) * amp * 0.55;
        bobX = Math.cos(this.headBobPhase) * amp * 0.35;
      } else {
        this.headBobPhase += safeDt * 1.5;
        bobY = Math.sin(this.headBobPhase) * 0.004 * this.headBobIntensity * (player.aiming ? 0.2 : 1);
      }
    }

    // Smooth multi-frequency camera shake (no harsh white-noise jitter)
    let shakePitch = 0;
    let shakeYaw = 0;
    let shakeRoll = 0;
    if (this.shakeTrauma > 0.001) {
      this.shakeTime += safeDt;
      const mag = this.shakeTrauma * this.shakeTrauma * 0.022;
      shakePitch = Math.sin(this.shakeTime * 38) * mag;
      shakeYaw = Math.cos(this.shakeTime * 31) * mag * 0.75;
      shakeRoll = Math.sin(this.shakeTime * 27) * mag * 0.6;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - safeDt * 4.2);
    }

    this.tmpEuler.set(player.pitch, player.yaw, 0, 'YXZ');
    this.tmpRightDir.set(1, 0, 0).applyEuler(this.tmpEuler).normalize();
    this.tmpBackDir.set(0, 0, 1).applyEuler(this.tmpEuler).normalize();

    this.tmpEyePos.set(
      player.position.x + this.tmpRightDir.x * bobX,
      player.position.y + this.currentEyeHeight + bobY - this.landDip,
      player.position.z + this.tmpRightDir.z * bobX
    );

    if (this.viewBlend > 0.005) {
      const desiredDist = player.aiming ? 2.05 : 3.45;
      this.tpsDistance = THREE.MathUtils.lerp(this.tpsDistance, desiredDist, expLerp(10));

      // Check shoulder offset collision so narrow walls beside player don't clip
      const shoulderOffset = 0.56;
      const shoulderHit = physics.raycastStatic(
        { x: this.tmpEyePos.x, y: this.tmpEyePos.y, z: this.tmpEyePos.z },
        { x: this.tmpRightDir.x, y: this.tmpRightDir.y, z: this.tmpRightDir.z },
        shoulderOffset + 0.18
      );
      const safeShoulder = shoulderHit !== null ? Math.max(0.1, shoulderHit - 0.18) : shoulderOffset;

      this.tmpShoulderPos
        .copy(this.tmpEyePos)
        .addScaledVector(this.tmpRightDir, safeShoulder);
      this.tmpShoulderPos.y += 0.12;

      const wallHit = physics.raycastStatic(
        { x: this.tmpShoulderPos.x, y: this.tmpShoulderPos.y, z: this.tmpShoulderPos.z },
        { x: this.tmpBackDir.x, y: this.tmpBackDir.y, z: this.tmpBackDir.z },
        this.tpsDistance + 0.28
      );

      const targetDist = wallHit !== null ? Math.max(0.65, wallHit - 0.25) : this.tpsDistance;
      // Fast pull-in on obstruction, smooth ease-out when clear
      const distRate = targetDist < this.currentCollisionDist ? 24 : 7;
      this.currentCollisionDist = THREE.MathUtils.lerp(
        this.currentCollisionDist,
        targetDist,
        expLerp(distRate)
      );

      this.tmpTpsPos
        .copy(this.tmpShoulderPos)
        .addScaledVector(this.tmpBackDir, this.currentCollisionDist);
      this.tmpTpsPos.y = Math.max(0.35, this.tmpTpsPos.y);

      this.tmpTargetPos.copy(this.tmpEyePos).lerp(this.tmpTpsPos, this.viewBlend);
    } else {
      this.tmpTargetPos.copy(this.tmpEyePos);
    }

    const posRate = this.cameraSmoothing > 0.02 ? Math.max(6, 28 - this.cameraSmoothing * 24) : 0;
    if (posRate > 0) {
      this.camera.position.lerp(this.tmpTargetPos, expLerp(posRate));
    } else {
      this.camera.position.copy(this.tmpTargetPos);
    }

    let scopePitch = 0;
    let scopeYaw = 0;
    if (scopeActive) {
      this.scopeSwayTime += safeDt;
      const stanceScale = player.prone ? 0.28 : player.crouching ? 0.55 : 1.0;
      const moveScale = player.moveSpeed > 0.35 ? 1.45 : 1.0;
      const swayAmp = 0.0042 * stanceScale * moveScale;
      scopePitch = Math.sin(this.scopeSwayTime * 1.45) * swayAmp;
      scopeYaw = Math.cos(this.scopeSwayTime * 1.05) * swayAmp * 0.78;
    }

    this.camera.rotation.set(
      player.pitch + shakePitch + scopePitch,
      player.yaw + shakeYaw + scopeYaw,
      shakeRoll,
      'YXZ'
    );
  }

  /**
   * Zero-allocation death-cam and spectator orbit with Rapier3D wall-collision pullback.
   */
  updateDeathOrSpectatorCamera(
    dt: number,
    targetPos: Vec3,
    physics: PhysicsWorld,
    distance = 3.8,
    height = 2.05
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const expLerp = (rate: number) => 1 - Math.exp(-rate * safeDt);
    this.orbitAngle += safeDt * 0.55;

    // Reset FOV smoothly toward base FPS FOV during death/spectate
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.fpsFov, expLerp(8));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.tmpEyePos.set(targetPos.x, targetPos.y + 1.15, targetPos.z);
    this.tmpBackDir.set(Math.sin(this.orbitAngle), 0.24, Math.cos(this.orbitAngle)).normalize();

    const wallHit = physics.raycastStatic(
      { x: this.tmpEyePos.x, y: this.tmpEyePos.y, z: this.tmpEyePos.z },
      { x: this.tmpBackDir.x, y: this.tmpBackDir.y, z: this.tmpBackDir.z },
      distance + 0.3
    );
    const safeDist = wallHit !== null ? Math.max(0.85, wallHit - 0.3) : distance;

    this.tmpTargetPos.set(
      this.tmpEyePos.x + this.tmpBackDir.x * safeDist,
      Math.max(0.55, targetPos.y + height),
      this.tmpEyePos.z + this.tmpBackDir.z * safeDist
    );
    this.camera.position.lerp(this.tmpTargetPos, expLerp(6));
    this.camera.lookAt(targetPos.x, targetPos.y + 1.05, targetPos.z);
  }

  getAimRay(): { origin: Vec3; direction: Vec3 } {
    this.camera.getWorldPosition(this.tmpRayOrigin);
    this.tmpRayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    return {
      origin: { x: this.tmpRayOrigin.x, y: this.tmpRayOrigin.y, z: this.tmpRayOrigin.z },
      direction: { x: this.tmpRayDir.x, y: this.tmpRayDir.y, z: this.tmpRayDir.z }
    };
  }

  private onResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    document.removeEventListener('fullscreenchange', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
  }
}
