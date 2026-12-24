import RAPIER from '@dimforge/rapier3d-compat';
import type { MapConfig, Vec3 } from '@operation-strike/shared';

export class PhysicsWorld {
  private static initialized = false;
  private world: RAPIER.World | null = null;
  private playerBody: RAPIER.RigidBody | null = null;
  private playerCollider: RAPIER.Collider | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;

  async init(): Promise<void> {
    if (!PhysicsWorld.initialized) {
      await RAPIER.init();
      PhysicsWorld.initialized = true;
    }
  }

  loadMap(map: MapConfig, spawnPos: Vec3): void {
    this.disposeWorld();
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });

    // Ground collider
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const groundDesc = RAPIER.ColliderDesc.cuboid(map.arenaHalfSize + 10, 0.5, map.arenaHalfSize + 10)
      .setTranslation(0, -0.5, 0);
    this.world.createCollider(groundDesc, groundBody);

    // Static map boxes
    for (const box of map.boxes) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(box.x, box.y, box.z)
      );
      const col = RAPIER.ColliderDesc.cuboid(box.w / 2, box.h / 2, box.d / 2);
      this.world.createCollider(col, body);
    }

    // Tree trunk colliders
    for (const tree of map.trees) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(tree.x, 2.2 * tree.scale, tree.z)
      );
      const col = RAPIER.ColliderDesc.cylinder(2.2 * tree.scale, 0.45 * tree.scale);
      this.world.createCollider(col, body);
    }

    // Player kinematic body + capsule collider (feet at y=0 when translation.y = 0.9)
    const pDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y + 0.9,
      spawnPos.z
    );
    this.playerBody = this.world.createRigidBody(pDesc);
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.45, 0.42),
      this.playerBody
    );

    this.controller = this.world.createCharacterController(0.04);
    this.controller.enableAutostep(0.35, 0.25, true);
    this.controller.enableSnapToGround(0.25);
    this.controller.setSlideEnabled(true);
  }

  setPlayerPosition(feetPos: Vec3): void {
    if (!this.playerBody) return;
    this.playerBody.setNextKinematicTranslation({
      x: feetPos.x,
      y: feetPos.y + 0.9,
      z: feetPos.z
    });
    this.world?.step();
  }

  movePlayer(desiredDelta: Vec3): { position: Vec3; grounded: boolean } {
    if (!this.world || !this.playerBody || !this.playerCollider || !this.controller) {
      return { position: { x: 0, y: 0, z: 0 }, grounded: true };
    }

    this.controller.computeColliderMovement(this.playerCollider, desiredDelta);
    const corrected = this.controller.computedMovement();
    const cur = this.playerBody.translation();

    const nextX = cur.x + corrected.x;
    const nextY = Math.max(0.9, cur.y + corrected.y);
    const nextZ = cur.z + corrected.z;

    this.playerBody.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });
    this.world.step();

    const grounded = this.controller.computedGrounded() || nextY <= 0.92;
    return {
      position: { x: nextX, y: Math.max(0, nextY - 0.9), z: nextZ },
      grounded
    };
  }

  raycastStatic(origin: Vec3, dir: Vec3, maxDist: number): number | null {
    if (!this.world || !this.playerCollider) return null;
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      this.playerCollider
    );
    return hit ? hit.timeOfImpact : null;
  }

  disposeWorld(): void {
    if (this.controller && this.world) {
      this.world.removeCharacterController(this.controller);
    }
    if (this.world) {
      this.world.free();
    }
    this.controller = null;
    this.playerCollider = null;
    this.playerBody = null;
    this.world = null;
  }
}
