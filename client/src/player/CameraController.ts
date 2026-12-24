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
  private tpsDistance = 3.4;
  private headBobPhase = 0;
  private headBobIntensity = 0.6;
  private shakeIntensity = 0.65;
  private shakeEnabled = true;
  private cameraSmoothing = 0.1;
  private shakeTrauma = 0;

  constructor(fov = 75) {
    this.fpsFov = fov;
    this.currentFov = fov;
    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / window.innerHeight,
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
    adsFov: number
  ): void {
    // Smooth prone / crouch / stand eye height
    const targetEye = player.prone ? 0.55 : player.crouching ? 1.15 : 1.62;
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      targetEye,
      Math.min(1, dt * 12)
    );

    // Separate FPS / TPS base FOV + smooth ADS zoom
    const baseFov = this.mode === 'fps' ? this.fpsFov : this.tpsFov;
    const targetFov = player.aiming ? Math.min(baseFov, adsFov) : baseFov;
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * 14));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Head bob when moving on ground
    let bobY = 0;
    if (player.grounded && player.moveSpeed > 0.4 && this.headBobIntensity > 0.01) {
      this.headBobPhase += dt * (player.sprinting ? 12 : 8);
      bobY = Math.sin(this.headBobPhase) * 0.045 * this.headBobIntensity * (player.aiming ? 0.25 : 1);
    }

    // Decay camera shake
    let shakePitch = 0;
    let shakeYaw = 0;
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.025;
      shakePitch = (Math.random() - 0.5) * mag;
      shakeYaw = (Math.random() - 0.5) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 3.8);
    }

    const eyePos = new THREE.Vector3(
      player.position.x,
      player.position.y + this.currentEyeHeight + bobY,
      player.position.z
    );

    const posLerp = this.cameraSmoothing > 0.02 ? Math.min(1, dt * (28 - this.cameraSmoothing * 26)) : 1;

    if (this.mode === 'fps') {
      if (posLerp < 1) {
        this.camera.position.lerp(eyePos, posLerp);
      } else {
        this.camera.position.copy(eyePos);
      }
      this.camera.rotation.set(player.pitch + shakePitch, player.yaw + shakeYaw, 0, 'YXZ');
    } else {
      const desiredDist = player.aiming ? 2.05 : 3.45;
      this.tpsDistance = THREE.MathUtils.lerp(this.tpsDistance, desiredDist, Math.min(1, dt * 10));

      const euler = new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ');
      const backDir = new THREE.Vector3(0, 0, 1).applyEuler(euler).normalize();
      const rightDir = new THREE.Vector3(1, 0, 0).applyEuler(euler).normalize();

      const shoulderOrigin = eyePos
        .clone()
        .addScaledVector(rightDir, 0.58)
        .add(new THREE.Vector3(0, 0.12, 0));

      const wallHit = physics.raycastStatic(
        { x: shoulderOrigin.x, y: shoulderOrigin.y, z: shoulderOrigin.z },
        { x: backDir.x, y: backDir.y, z: backDir.z },
        this.tpsDistance + 0.25
      );

      const safeDist = wallHit !== null ? Math.max(0.7, wallHit - 0.25) : this.tpsDistance;
      const camPos = shoulderOrigin.clone().addScaledVector(backDir, safeDist);
      camPos.y = Math.max(0.35, camPos.y);

      if (posLerp < 1) {
        this.camera.position.lerp(camPos, posLerp);
      } else {
        this.camera.position.copy(camPos);
      }
      this.camera.rotation.set(player.pitch + shakePitch, player.yaw + shakeYaw, 0, 'YXZ');
    }
  }

  getAimRay(): { origin: Vec3; direction: Vec3 } {
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1);
    this.camera.getWorldPosition(origin);
    dir.applyQuaternion(this.camera.quaternion).normalize();
    return {
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: dir.x, y: dir.y, z: dir.z }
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
