import * as THREE from 'three';

export class PlayerSocialGaze {
  constructor() {
    this.remaining = 0;
    this.cooldown = 2.5 + Math.random() * 2;
    this.weight = 0;
    this.requested = 0;
    this.localTarget = new THREE.Vector3();
    this.appliedOffsets = [];
  }

  begin() {
    for (const { object, x, y, z } of this.appliedOffsets) {
      object.rotation.x -= x;
      object.rotation.y -= y;
      object.rotation.z -= z;
    }
    this.appliedOffsets.length = 0;
  }

  request(duration = 1.15) {
    this.requested = Math.max(this.requested, duration);
  }

  update(dt, player, kimiWorldPos, { enabled = true, carrying = false } = {}) {
    const head = player?.bones?.head;
    const neck = player?.bones?.neck;
    const fallbackHead = player?.headGroup;
    const available = !!(head || fallbackHead) && !player?.fpBodyMode && !player?.manualEditMode;

    this.localTarget.copy(kimiWorldPos || player.root.position);
    player.root.worldToLocal(this.localTarget);
    const horizontal = Math.hypot(this.localTarget.x, this.localTarget.z);
    const inFront = carrying || this.localTarget.z > -0.15;
    const eligible = enabled && available && horizontal <= 2.35 && inFront;

    if (this.requested > 0) {
      if (eligible) {
        this.remaining = Math.max(this.remaining, this.requested);
        this.cooldown = 4 + Math.random() * 3;
      }
      this.requested = 0;
    }

    if (eligible) {
      this.cooldown -= dt;
      if (this.remaining > 0) {
        this.remaining -= dt;
      } else if (this.cooldown <= 0) {
        this.remaining = 0.8 + Math.random() * 0.55;
        this.cooldown = 4.5 + Math.random() * 3.5;
      }
    } else {
      this.remaining = 0;
    }

    const targetWeight = eligible && this.remaining > 0 ? 1 : 0;
    this.weight = THREE.MathUtils.lerp(this.weight, targetWeight, Math.min(1, dt * 5));
    if (this.weight < 0.005 || !available) return;

    const yaw = THREE.MathUtils.clamp(
      Math.atan2(this.localTarget.x, Math.max(0.35, this.localTarget.z)),
      -0.65,
      0.65
    );
    const headHeight = player.height ? player.height * 0.82 : 1.35;
    const targetY = this.localTarget.y + (carrying ? 0 : 0.25);
    let pitch = THREE.MathUtils.clamp(
      Math.atan2(headHeight - targetY, Math.max(0.35, horizontal)) * 0.65,
      0.06,
      0.55
    );
    if (carrying) pitch = Math.max(0.28, pitch);

    const applyOffset = (object, x, y) => {
      object.rotation.x += x;
      object.rotation.y += y;
      this.appliedOffsets.push({ object, x, y, z: 0 });
    };
    if (head) {
      if (neck) applyOffset(neck, 0, yaw * 0.25 * this.weight);
      applyOffset(head, pitch * 0.65 * this.weight, yaw * 0.55 * this.weight);
    } else {
      applyOffset(fallbackHead, pitch * 0.65 * this.weight, yaw * 0.65 * this.weight);
    }
  }
}
