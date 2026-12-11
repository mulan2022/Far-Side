import * as THREE from 'three';

export const PLAYER_SCAN_RANGE = 5.5;
export const PLAYER_SCAN_CONE_COS = 0.94;
export const PLAYER_SCAN_RETICLE_RADIUS = 0.75;

/**
 * Captures hidden data for the companion after a sustained beam hit or passive sensor read.
 */
export class ScannerSystem {
  constructor(room, onCapture) {
    this.room = room;
    this.onCapture = onCapture;
    this.active = false;
    this.hasScanner = false;
    this.currentlySweeping = null;
  }

  setHasScanner(has) {
    this.hasScanner = has;
    if (!has) this.active = false;
  }

  setActive(on) {
    if (!this.hasScanner) {
      this.active = false;
      return false;
    }
    this.active = on;
    return this.active;
  }

  /**
   * Checks cone intersection from scanner origin + world forward dir against all room scannables.
   * Also supports proximity-vision when Kimi Orb itself rolls right up next to an object (< 1.35m)!
   */
  update(dt, nowSec, scannerOrigin, scannerDir, aimWorldPoint, kimiWorldPos, kimiAwake) {
    this.currentlySweeping = null;
    if (!kimiAwake) return;

    for (const item of this.room.scannables) {
      let source = null;

      // 1. Player's mouse-aimed scanner beam: hit either by direct 3D laser reticle proximity OR beam cone!
      if (this.hasScanner && this.active && scannerOrigin && scannerDir) {
        const toItem = new THREE.Vector3().subVectors(item.scanCenter, scannerOrigin);
        const dist = toItem.length();
        const aimDist = aimWorldPoint ? aimWorldPoint.distanceTo(item.scanCenter) : 99;
        const coneHit = !item.requiresReticle && dist < PLAYER_SCAN_RANGE && dist > 0.15 &&
          toItem.dot(scannerDir) / dist > PLAYER_SCAN_CONE_COS;
        const reticleHit = dist < PLAYER_SCAN_RANGE && aimDist < PLAYER_SCAN_RETICLE_RADIUS;

        if (coneHit || reticleHit) {
          source = 'scanner_beam';
          this.currentlySweeping = item;
          // Subtle diegetic cyan shimmer on the swept surface (same for clues AND decoys!)
          item.marker.material.opacity = Math.min(0.55, item.marker.material.opacity + dt * 3.0);
        }
      }

      // Passive sensors use real spatial distance; elevated plates need a directed scan.
      if (!source && kimiWorldPos && !item.requiresDirectedScan &&
        kimiWorldPos.distanceToSquared(item.scanCenter) < 1.85 ** 2) {
        source = 'kimi_proximity';
      }

      if (source) {
        item.scanCharge += dt;
        const cooldownPassed = nowSec - item.lastScannedAt > 18;
        if (item.scanCharge >= 0.55 && (item.scannedCount === 0 || cooldownPassed)) {
          item.scannedCount += 1;
          item.lastScannedAt = nowSec;
          item.scanCharge = 0;
          this.onCapture?.(item, source);
        }
      } else {
        item.scanCharge = Math.max(0, item.scanCharge - dt * 1.5);
      }
    }
  }
}
