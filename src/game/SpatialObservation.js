import { WAYPOINTS, VENT_NODE_IDS, VENT_POWER_REACH, VENT_SOUND_DEVICES, VENT_TAP_RANGE } from './SpaceStationRoom.js';
import { PLAYER_SCAN_RANGE, PLAYER_SCAN_CONE_COS, PLAYER_SCAN_RETICLE_RADIUS } from './ScannerSystem.js';

/**
 * SpatialObservation — Embodied 2D-Projected Spatial Perception & Local Grid Generator
 *
 * Implements GAME_PLAN.md §4–§6 with user-confirmed world-aligned orientation:
 * - World-aligned fixed frame:
 *     Up    = -Z (靠后墙 / 北)
 *     Down  = +Z (靠前景 / 南)
 *     Left  = -X (休眠舱方向 / 西)
 *     Right = +X (气闸门方向 / 东)
 * - Compact 13 × 7 local grid @ 0.75m per cell (~9.75m × 5.25m window centered on Kimi):
 *   perfectly fits B-09's 16.6m × 3.14m Little Nightmares side-scrolling corridor with 4–5 clear lanes!
 * - True 2D segment-vs-AABB raycast line-of-sight occlusion against giant workbench, cargo crates,
 *   cryo-pod, and CRT monolith: cells and entities behind cover vanish into `?` blindspots!
 * - ZERO forbidden engine fields: never outputs recommended_action, safe_escape, should_warn_player, etc.
 */

export const GRID_CONFIG = {
  cellSize: 1.25,
  cols: 11, // odd -> Kimi sits at center col 5 (13.75m × 13.75m local window)
  rows: 11, // odd -> Kimi sits at center row 5
  visionRadius: 7.4,
  ventVisionRadius: 10.8,   // Bird's-eye downward sight advantage from overhead transparent vent!
  playerVisionRadius: 8.4,
  playerExploreRadius: 2.6,
  scannerAssistRadius: PLAYER_SCAN_RANGE,
  scannerConeCos: PLAYER_SCAN_CONE_COS,
  scannerReticleRadius: PLAYER_SCAN_RETICLE_RADIUS,
  scanBoostRadius: 3.4,     // scan() expands vision further!
  scanBoostDuration: 4.8,
  scanCooldown: 8.0,
  lookFocusBoost: 3.4,      // look_at() peers +3.4m further along a focused ±38° cone!
  lookFocusDuration: 5.0,
};

/**
 * Exact 2D ray/segment vs Axis-Aligned Bounding Box (slab method).
 * Returns true if segment (ax,az)->(bx,bz) intersects the interior of box [minX,maxX]×[minZ,maxZ].
 * Shrunk by tiny eps so points resting right on an obstacle's face aren't falsely self-occluded.
 */
export function segmentIntersectsBox2D(ax, az, bx, bz, box, eps = 0.04) {
  const minX = box.minX + eps;
  const maxX = box.maxX - eps;
  const minZ = box.minZ + eps;
  const maxZ = box.maxZ - eps;
  if (minX >= maxX || minZ >= maxZ) return false;

  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < minZ || az > maxZ) return false;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= 0 && tMin <= 1;
}

/**
 * Cast a ray from (ox, oz) along (dirX, dirZ) up to maxDist against room walls & sight-blocking obstacles.
 * Used for the Kimi Mind debug radar's true line-of-sight visibility polygon.
 */
export function castSightRay2D(ox, oz, dirX, dirZ, maxDist, blueprint) {
  let bestT = maxDist;
  const b = blueprint.bounds;

  // Room outer walls
  if (dirX > 1e-6) bestT = Math.min(bestT, (b.maxX - ox) / dirX);
  else if (dirX < -1e-6) bestT = Math.min(bestT, (b.minX - ox) / dirX);

  if (dirZ > 1e-6) bestT = Math.min(bestT, (b.maxZ - oz) / dirZ);
  else if (dirZ < -1e-6) bestT = Math.min(bestT, (b.minZ - oz) / dirZ);

  // Sight-blocking obstacles
  for (const obs of blueprint.obstacles) {
    if (!obs.blocksSight) continue;
    let tMin = 0;
    let tMax = bestT;

    if (Math.abs(dirX) < 1e-8) {
      if (ox < obs.minX || ox > obs.maxX) continue;
    } else {
      let t1 = (obs.minX - ox) / dirX;
      let t2 = (obs.maxX - ox) / dirX;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dirZ) < 1e-8) {
      if (oz < obs.minZ || oz > obs.maxZ) continue;
    } else {
      let t1 = (obs.minZ - oz) / dirZ;
      let t2 = (obs.maxZ - oz) / dirZ;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (tMin > 0.02 && tMin < bestT) {
      bestT = tMin;
    }
  }

  return Math.max(0, bestT);
}

export function findNearestNode(x, z, levelFilter = null, y = null, allowed = null) {
  let bestId = levelFilter === 'vent' ? 'vent_intake' : 'wake_area';
  let bestLabel = WAYPOINTS[bestId]?.label || '废弃空间站';
  let bestD = Infinity;
  for (const [id, wp] of Object.entries(WAYPOINTS)) {
    if (levelFilter && (wp.level || 'floor') !== levelFilter) continue;
    if (allowed && !allowed(id)) continue;
    const dy = typeof y === 'number' && levelFilter === 'vent' ? (y - wp.pos.y) * 1.8 : 0;
    const d = Math.hypot(x - wp.pos.x, z - wp.pos.z, dy);
    if (d < bestD) {
      bestD = d;
      bestId = id;
      bestLabel = wp.label;
    }
  }
  return { id: bestId, label: bestLabel, dist_m: +bestD.toFixed(1) };
}

export function headingFromYaw(yawRad) {
  // Three.js convention here: +X = East (right), +Z = South (foreground), -Z = North (back wall), -X = West (left)
  const fx = Math.sin(yawRad);
  const fz = Math.cos(yawRad);
  if (Math.abs(fx) >= Math.abs(fz)) {
    return fx >= 0 ? 'east' : 'west';
  }
  return fz >= 0 ? 'south' : 'north';
}

const MAP_HEADINGS = [
  { id: 'north', label: '北' },
  { id: 'northeast', label: '东北' },
  { id: 'east', label: '东' },
  { id: 'southeast', label: '东南' },
  { id: 'south', label: '南' },
  { id: 'southwest', label: '西南' },
  { id: 'west', label: '西' },
  { id: 'northwest', label: '西北' },
];

export function mapBearingFromYaw(yawRad) {
  // Yaw 0 faces +Z (south). Map bearings run clockwise from -Z (north).
  const bearing = Math.round(180 - yawRad * 180 / Math.PI);
  return ((bearing % 360) + 360) % 360;
}

export function mapHeading(bearing) {
  return MAP_HEADINGS[Math.round(bearing / 45) % MAP_HEADINGS.length];
}

function describeFromPlayer(playerPos, playerViewBearing, x, z) {
  const dx = x - playerPos.x;
  const dz = z - playerPos.z;
  const distance = Math.hypot(dx, dz);
  const result = { dist_m: +distance.toFixed(1) };
  // An almost coincident target has no useful horizontal bearing.
  if (distance < 0.25) return result;

  const bearing = mapBearingFromYaw(Math.atan2(dx, dz));
  result.compass = mapHeading(bearing).label;
  if (!Number.isFinite(playerViewBearing)) return result;

  const delta = ((bearing - playerViewBearing + 540) % 360) - 180;
  const degrees = Math.abs(delta);
  if (degrees <= 5) return { ...result, turn: '朝前' };
  if (degrees >= 175) return { ...result, turn: '转身' };
  return { ...result, turn: delta < 0 ? '向左转' : '向右转', turn_deg: degrees };
}

export class SpatialObservation {
  constructor(room, memory) {
    this.room = room;
    this.memory = memory;
    this.cfg = { ...GRID_CONFIG };
    this.lastSnapshot = null;
    this.lastDebugState = null;

    // Active perception state (genuinely modifies subsequent observations per GAME_PLAN.md §7!)
    this.scanBoostUntil = -999;
    this.lastScanAt = -999;
    this.lookFocus = null; // { dirX, dirZ, targetId, until }
  }

  getScanCooldownRemaining(simTime) {
    return Math.max(0, +(this.lastScanAt + this.cfg.scanCooldown - simTime).toFixed(1));
  }

  isScanBoostActive(simTime) {
    return simTime < this.scanBoostUntil;
  }

  /**
   * Trigger an active 360° optical pulse scan (real cooldown + real radius expansion 4.5m -> 7.1m!).
   */
  triggerActiveScan(simTime) {
    const cd = this.getScanCooldownRemaining(simTime);
    if (cd > 0) {
      return { ok: false, reason: `主动扫描冷却中，还需 ${cd} 秒`, cooldown_s: cd };
    }
    this.lastScanAt = simTime;
    this.scanBoostUntil = simTime + this.cfg.scanBoostDuration;
    return {
      ok: true,
      boosted_radius_m: +(this.cfg.visionRadius + this.cfg.scanBoostRadius).toFixed(1),
      duration_s: this.cfg.scanBoostDuration,
      cooldown_s: this.cfg.scanCooldown,
    };
  }

  /**
   * Focus Kimi's optical sensor along a target or cardinal direction (+2.4m range along ±38° cone!).
   * Strictly resolves targets ONLY from static landmarks, directions, or CURRENTLY OBSERVED entities.
   */
  focusLookAt(targetId, simTime, kimiPos) {
    const raw = String(targetId || '').trim();
    const lower = raw.toLowerCase();
    let dirX = 0;
    let dirZ = 0;
    let resolvedId = raw;
    let aliasWarning = null;

    const dirs = {
      east: [1, 0],
      right: [1, 0],
      west: [-1, 0],
      left: [-1, 0],
      north: [0, -1],
      up: [0, -1],
      south: [0, 1],
      down: [0, 1],
    };

    if (dirs[lower]) {
      [dirX, dirZ] = dirs[lower];
      resolvedId = lower;
    } else {
      // Defensive alias handling for map glyphs ('M'/'P') discovered in Codex's benchmark:
      // ONLY resolves if that entity is ALREADY observed right now (never leaks hidden positions!)
      let lookupId = lower;
      if (raw === 'M' || lower === 'm' || lower === 'monster' || lower === 'creature') {
        lookupId = 'creature_01';
        aliasWarning = `模型误传地图符号 "${raw}"，已按当前可见实体映射为 creature_01`;
      } else if (raw === 'P' || lower === 'p') {
        lookupId = 'player';
        aliasWarning = `模型误传地图符号 "${raw}"，已按当前可见实体映射为 player`;
      }

      if (lookupId === 'creature_01') {
        const seen = this.lastDebugState?.perception?.creatureObserved;
        const cPos = this.lastDebugState?.truth?.creature;
        if (seen && cPos) {
          dirX = cPos.x - kimiPos.x;
          dirZ = cPos.z - kimiPos.z;
          resolvedId = 'creature_01';
        } else {
          const lastM = this.memory.getEntityLastSeen('creature_01', simTime);
          if (lastM) {
            dirX = lastM.x - kimiPos.x;
            dirZ = lastM.z - kimiPos.z;
            resolvedId = 'creature_01(last_seen)';
          } else {
            return { ok: false, reason: '视野和记忆中均没有 creature_01 的位置', aliasWarning };
          }
        }
      } else if (lookupId === 'player') {
        const seen = this.lastDebugState?.perception?.playerObserved;
        const pPos = this.lastDebugState?.truth?.player;
        if (seen && pPos) {
          dirX = pPos.x - kimiPos.x;
          dirZ = pPos.z - kimiPos.z;
          resolvedId = 'player';
        } else {
          const lastP = this.memory.getEntityLastSeen('player', simTime);
          if (lastP) {
            dirX = lastP.x - kimiPos.x;
            dirZ = lastP.z - kimiPos.z;
            resolvedId = 'player(last_seen)';
          } else {
            return { ok: false, reason: '视野和记忆中均没有玩家位置', aliasWarning };
          }
        }
      } else if (
        WAYPOINTS[lookupId] &&
        (this.memory.isPoiDiscovered(lookupId) || ['wake_area', 'rusty_table', 'cargo_crate'].includes(lookupId))
      ) {
        const wp = WAYPOINTS[lookupId].pos;
        dirX = wp.x - kimiPos.x;
        dirZ = wp.z - kimiPos.z;
        resolvedId = lookupId;
      } else {
        return {
          ok: false,
          reason: `未识别的观察目标 "${raw}"，请使用有效实体 ID、地标 ID 或方向 (west/east/north/south)`,
          aliasWarning,
        };
      }
    }

    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-4) {
      return { ok: true, target: resolvedId, yaw: 0, note: '目标就在身旁', aliasWarning };
    }
    dirX /= len;
    dirZ /= len;
    this.lookFocus = {
      dirX,
      dirZ,
      targetId: resolvedId,
      until: simTime + this.cfg.lookFocusDuration,
    };
    return {
      ok: true,
      target: resolvedId,
      yaw: Math.atan2(dirX, dirZ),
      focus_boost_m: this.cfg.lookFocusBoost,
      aliasWarning,
    };
  }

  _effectiveRangeToward(ox, oz, tx, tz, baseRadius, simTime) {
    let range = baseRadius + (simTime < this.scanBoostUntil ? this.cfg.scanBoostRadius : 0);
    if (this.lookFocus && simTime < this.lookFocus.until) {
      const dx = tx - ox;
      const dz = tz - oz;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const dot = (dx * this.lookFocus.dirX + dz * this.lookFocus.dirZ) / d;
        // ±38° focused beam cone (cos 38° ≈ 0.788)
        if (dot >= 0.788) {
          range += this.cfg.lookFocusBoost;
        }
      }
    }
    return range;
  }

  worldToGrid(x, z) {
    return {
      gx: Math.round(x / this.cfg.cellSize),
      gz: Math.round(z / this.cfg.cellSize),
    };
  }

  gridToWorld(gx, gz) {
    return {
      x: gx * this.cfg.cellSize,
      z: gz * this.cfg.cellSize,
    };
  }

  hasLineOfSight(ax, az, bx, bz, blueprint, ignoreObstacleId = null) {
    for (const obs of blueprint.obstacles) {
      if (!obs.blocksSight) continue;
      if (ignoreObstacleId && obs.id === ignoreObstacleId) continue;
      if (segmentIntersectsBox2D(ax, az, bx, bz, obs)) {
        return false;
      }
    }
    return true;
  }

  isCellStaticWall(wx, wz, blueprint) {
    const b = blueprint.bounds;
    if (wx < b.minX || wx > b.maxX || wz < b.minZ || wz > b.maxZ) {
      return { blocked: true, reason: 'wall' };
    }
    for (const obs of blueprint.obstacles) {
      if (
        (obs.blocksWalk || obs.blocksSight) &&
        wx >= obs.minX &&
        wx <= obs.maxX &&
        wz >= obs.minZ &&
        wz <= obs.maxZ
      ) {
        return { blocked: true, reason: obs.id };
      }
    }
    return { blocked: false, reason: null };
  }

  /**
   * Compute a fresh, strictly limited perception snapshot from current true world state.
   * Updates SpatialMemory ONLY for cells and entities actually observed right now.
   */
  capture({
    simTime,
    trigger = 'tick',
    playerSaid = null,
    kimiAwake,
    kimiPos,
    kimiYaw,
    kimiCarried,
    kimiLevel = 'floor',
    kimiVentBranch = 'trunk',
    kimiInFlight = false,
    ventMovingTo = null,
    ventReturnObserved = false,
    ventEntryObserved = false,
    ventLureCooldown = 0,
    airlockPanel = null,
    playerPos,
    playerViewBearing = null,
    playerAlive = true,
    playerCrouching = false,
    scannerActive = false,
    scannerAimPoint = null,
    creaturePos = null,
    creatureState = null,
    eventsSinceLast = [],
    actionResult = null,
    activeScanRadiusBoost = 0,
    needDebugPolygon = true,
  }) {
    const blueprint = this.room.getSpatialBlueprint();
    const { cols, rows, cellSize } = this.cfg;
    const halfC = Math.floor(cols / 2);
    const halfR = Math.floor(rows / 2);

    const inVent = kimiLevel === 'vent';
    const baseSightR = inVent ? this.cfg.ventVisionRadius : this.cfg.visionRadius;
    const kGrid = this.worldToGrid(kimiPos.x, kimiPos.z);
    const scanActive = simTime < this.scanBoostUntil;
    const visionR = baseSightR + (scanActive ? this.cfg.scanBoostRadius : 0) + activeScanRadiusBoost;
    const lookActive = this.lookFocus && simTime < this.lookFocus.until ? this.lookFocus : null;

    const currentlyVisibleIds = new Set();
    const entities = [];

    // Use the player's actual horizontal position only while Kimi can see them.
    const pDist = Math.hypot(playerPos.x - kimiPos.x, playerPos.z - kimiPos.z);
    const pEffRange = this._effectiveRangeToward(
      kimiPos.x, kimiPos.z, playerPos.x, playerPos.z,
      inVent ? this.cfg.ventVisionRadius : this.cfg.playerVisionRadius, simTime
    ) + activeScanRadiusBoost;
    const pLoS = kimiCarried || inVent || this.hasLineOfSight(kimiPos.x, kimiPos.z, playerPos.x, playerPos.z, blueprint);
    const playerObserved = kimiAwake && (kimiCarried || (pDist <= pEffRange && pLoS));
    const fromPlayer = (x, z) => playerObserved && playerAlive
      ? { from_player: describeFromPlayer(playerPos, playerViewBearing, x, z) }
      : {};

    // Selectable rail positions and identified objects have separate sight ranges.
    const ventNodes = [];
    if (kimiAwake && inVent && !kimiInFlight) {
      const fork = WAYPOINTS.vent_fork.pos;
      const atFork = kimiVentBranch === 'trunk' && Math.hypot(kimiPos.x - fork.x, kimiPos.z - fork.z) < 0.35;
      const seesBeyondBend = kimiVentBranch === 'down' && kimiPos.x >= WAYPOINTS.vent_breaker.pos.x - 0.55;
      for (const poi of blueprint.pois) {
        const nodeId = VENT_NODE_IDS[poi.id];
        if (!nodeId) continue;
        const waypoint = WAYPOINTS[poi.id];
        const branchesAtFork = atFork && poi.kind === 'vent_branch';
        if (waypoint.branch !== kimiVentBranch && poi.id !== 'vent_fork' && !branchesAtFork) continue;
        if (poi.id === 'vent_chute' && !seesBeyondBend) continue;
        const distance = Math.hypot(kimiPos.x - waypoint.pos.x, kimiPos.y - waypoint.pos.y, kimiPos.z - waypoint.pos.z);
        if (distance > 10.8) continue;
        const isBreaker = poi.id === 'vent_breaker';
        const readBreaker = isBreaker && distance <= VENT_POWER_REACH;
        const canTap = VENT_SOUND_DEVICES.has(poi.id) && distance <= VENT_TAP_RANGE;
        if (distance >= 0.2 && !ventMovingTo) {
          const { x, z } = waypoint.pos;
          const bearing = mapBearingFromYaw(Math.atan2(x - kimiPos.x, z - kimiPos.z));
          const node = { id: nodeId, direction: mapHeading(bearing).label, dist_m: +distance.toFixed(1) };
          if (branchesAtFork) {
            node.cue = waypoint.branch === 'up' ? '斜向上，有暖黄灯和风声' : '斜向下，里面光线昏暗';
          } else if (isBreaker && !readBreaker && !blueprint.eastPowerOn && distance <= 4.8) {
            node.cue = '前面的管壁有一组显眼的红色双闪，离得还远，看不清来源';
          }
          ventNodes.push(node);
        }
        if (!readBreaker && !canTap && distance > 0.55) continue;

        const grid = this.worldToGrid(poi.x, poi.z);
        this.memory.markPoiDiscovered(poi.id);
        entities.push({
          id: poi.id,
          kind: poi.kind,
          cell: [grid.gx - kGrid.gx, grid.gz - kGrid.gz],
          dist_m: +distance.toFixed(1),
          appearance: readBreaker ? '近处铭牌清楚写着「东区应急供电」，旁边是可拨动的断路器手柄' : waypoint.label,
          ...(readBreaker ? {
            state: blueprint.eastPowerOn ? '合闸，绿灯常亮' : '断开，红灯双闪',
            interaction: { tool: 'operate_device', effect: '拨合断路器，给东区恢复供电', reachable: true },
          } : {}),
          ...fromPlayer(waypoint.pos.x, waypoint.pos.z),
          ...(canTap ? {
            interaction: { tool: 'operate_device', effect: '敲击接头，发出一声金属响动', reachable: true },
          } : {}),
        });
      }
    }
    const knownVentNode = inVent ? (id) => this.memory.isPoiDiscovered(id) : null;
    const kimiNode = findNearestNode(kimiPos.x, kimiPos.z, kimiLevel, kimiPos.y, knownVentNode);

    // --- 1. Evaluate Player Perception (overhead vent bypasses floor cover occlusion!) ---
    const pGrid = this.worldToGrid(playerPos.x, playerPos.z);
    const pRelCell = [pGrid.gx - kGrid.gx, pGrid.gz - kGrid.gz];
    const pNode = findNearestNode(playerPos.x, playerPos.z, 'floor');

    let playerBlock;
    if (playerObserved) {
      const via = kimiCarried ? 'carried' : inVent ? 'overhead_grate' : 'visual';
      currentlyVisibleIds.add('player');
      this.memory.recordEntitySight({
        id: 'player',
        kind: 'player',
        x: playerPos.x,
        z: playerPos.z,
        node: pNode.id,
        observedAt: simTime,
        observedVia: via,
        state: playerCrouching ? 'crouching' : 'standing',
      });
      playerBlock = {
        observed: true,
        cell: pRelCell,
        ...(playerViewBearing === null ? {} : { view_heading: mapHeading(playerViewBearing).id }),
        dist_m: +pDist.toFixed(1),
        node: pNode.id,
        crouching: playerCrouching,
        scanner: scannerActive ? 'on' : 'off',
        observed_via: via,
      };
    } else {
      const lastP = this.memory.getEntityLastSeen('player', simTime);
      playerBlock = {
        observed: false,
        last_seen: lastP
          ? {
              node: lastP.node,
              observed_at: lastP.observed_at,
              age_s: lastP.age_s,
            }
          : null,
      };
    }

    // --- 2. Evaluate Depressurized ("失压者") Perception (floor LoS occluded; overhead vent grate sees straight down!) ---
    let creatureObserved = false;
    let creatureObservedVia = null;
    let creatureDist = Infinity;
    let cRelCell = null;

    if (kimiAwake && creaturePos) {
      creatureDist = Math.hypot(creaturePos.x - kimiPos.x, creaturePos.z - kimiPos.z);
      const cEffRange = this._effectiveRangeToward(kimiPos.x, kimiPos.z, creaturePos.x, creaturePos.z, baseSightR, simTime) + activeScanRadiusBoost;
      const cLoS = inVent || this.hasLineOfSight(kimiPos.x, kimiPos.z, creaturePos.x, creaturePos.z, blueprint);
      const scannerNearCreature =
        scannerActive &&
        scannerAimPoint &&
        Math.hypot(playerPos.x - creaturePos.x, playerPos.z - creaturePos.z) <= this.cfg.scannerAssistRadius &&
        Math.hypot(scannerAimPoint.x - creaturePos.x, scannerAimPoint.z - creaturePos.z) <= this.cfg.scannerReticleRadius &&
        this.hasLineOfSight(playerPos.x, playerPos.z, creaturePos.x, creaturePos.z, blueprint);

      if (creatureDist <= cEffRange && cLoS) {
        creatureObserved = true;
        creatureObservedVia = inVent
          ? 'overhead_grate'
          : scanActive
            ? 'active_scan'
            : lookActive
              ? 'focused_look'
              : 'kimi_sensor';
      } else if (scannerNearCreature) {
        creatureObserved = true;
        creatureObservedVia = 'scanner_assist';
      }

      if (creatureObserved) {
        const cGrid = this.worldToGrid(creaturePos.x, creaturePos.z);
        cRelCell = [cGrid.gx - kGrid.gx, cGrid.gz - kGrid.gz];
        const cNode = findNearestNode(creaturePos.x, creaturePos.z, 'floor');
        currentlyVisibleIds.add('creature_01');
        this.memory.recordEntitySight({
          id: 'creature_01',
          kind: 'creature',
          x: creaturePos.x,
          z: creaturePos.z,
          node: cNode.id,
          observedAt: simTime,
          observedVia: creatureObservedVia,
          state: creatureState || 'patrol',
        });

        entities.push({
          id: 'creature_01',
          kind: 'creature',
          cell: cRelCell,
          dist_m: +creatureDist.toFixed(1),
          node: cNode.id,
          state: creatureState || 'patrol',
          observed_via: creatureObservedVia,
          observed_at: +simTime.toFixed(1),
          ...fromPlayer(creaturePos.x, creaturePos.z),
        });
      }
    }

    // --- 3. Build World-Aligned 13 × 7 Local ASCII Occupancy Grid ---
    // Row 0 = Top = -Z (后墙/北), Row 6 = Bottom = +Z (前景/南)
    // Col 0 = Left = -X (西/休眠舱), Col 12 = Right = +X (东/气闸)
    const charRows = [];
    const cellVisibility = []; // debug metadata per cell: 'visible' | 'explored' | 'unknown'

    for (let r = 0; r < rows; r++) {
      const dzCells = r - halfR;
      const gz = kGrid.gz + dzCells;
      let rowStr = '';
      const visRow = [];

      for (let c = 0; c < cols; c++) {
        const dxCells = c - halfC;
        const gx = kGrid.gx + dxCells;
        const { x: wx, z: wz } = this.gridToWorld(gx, gz);
        const dist = Math.hypot(wx - kimiPos.x, wz - kimiPos.z);
        const staticInfo = this.isCellStaticWall(wx, wz, blueprint);

        let visibleNow = false;
        if (kimiAwake) {
          if (dxCells === 0 && dzCells === 0) {
            visibleNow = true;
          } else {
            const cellRange = this._effectiveRangeToward(kimiPos.x, kimiPos.z, wx, wz, baseSightR, simTime) + activeScanRadiusBoost;
            if (dist <= cellRange) {
              // Overhead vent grates look straight down over floor cover!
              visibleNow = inVent
                ? true
                : this.hasLineOfSight(
                    kimiPos.x,
                    kimiPos.z,
                    wx,
                    wz,
                    blueprint,
                    staticInfo.blocked ? staticInfo.reason : null
                  );
            }
          }
        }

        let playerExploredNow = false;
        if (kimiAwake) {
          const playerCellDist = Math.hypot(wx - playerPos.x, wz - playerPos.z);
          if (playerCellDist <= this.cfg.playerExploreRadius) {
            playerExploredNow = this.hasLineOfSight(
              playerPos.x,
              playerPos.z,
              wx,
              wz,
              blueprint,
              staticInfo.blocked ? staticInfo.reason : null
            );
          }
        }

        let scannerExploredNow = false;
        if (kimiAwake && scannerActive && scannerAimPoint) {
          const aimX = scannerAimPoint.x - playerPos.x;
          const aimZ = scannerAimPoint.z - playerPos.z;
          const cellX = wx - playerPos.x;
          const cellZ = wz - playerPos.z;
          const aimLength = Math.hypot(aimX, aimZ);
          const cellLength = Math.hypot(cellX, cellZ);
          if (aimLength > 0.05 && cellLength <= this.cfg.scannerAssistRadius) {
            const dot = cellLength > 0.05 ? (aimX * cellX + aimZ * cellZ) / (aimLength * cellLength) : 1;
            if (dot >= this.cfg.scannerConeCos) {
              scannerExploredNow = this.hasLineOfSight(
                playerPos.x,
                playerPos.z,
                wx,
                wz,
                blueprint,
                staticInfo.blocked ? staticInfo.reason : null
              );
            }
          }
        }

        if (visibleNow || playerExploredNow || scannerExploredNow) {
          this.memory.markCellExplored(gx, gz);
        }

        const explored = this.memory.hasExploredCell(gx, gz);
        let ch = '?';

        if (!visibleNow) {
          ch = explored ? (staticInfo.blocked ? '#' : '.') : '?';
          visRow.push(explored ? 'explored' : 'unknown');
        } else {
          visRow.push('visible');
          ch = staticInfo.blocked ? '#' : '.';
        }

        // Explored static landmarks stay on the shared map; dynamic entities remain current-only.
        if (visibleNow || explored) {
          for (const poi of blueprint.pois) {
            const known = this.memory.isPoiDiscovered(poi.id);
            const railOnly = poi.kind.startsWith('vent') && (inVent || poi.id !== 'vent_intake');
            if (!known && (railOnly || poi.requiresDiscovery || (!visibleNow && !playerExploredNow && !scannerExploredNow))) continue;
            const pg = this.worldToGrid(poi.x, poi.z);
            if (pg.gx === gx && pg.gz === gz) {
              this.memory.markPoiDiscovered(poi.id);
              ch = poi.glyph;
              // Current entity state is only included while Kimi can actually observe it now.
              if (!railOnly && visibleNow && !entities.some((e) => e.id === poi.id)) {
                const poiDist = Math.hypot(poi.x - kimiPos.x, poi.z - kimiPos.z);
                const extra = {};
                if (poi.id === 'airlock_door') {
                  extra.door_state =
                    blueprint.airlockStage === 2
                      ? 'open'
                      : blueprint.airlockStage === 1
                        ? 'cracked_aux_locked'
                        : 'locked';
                } else if (poi.id === 'vent_intake' && !inVent) {
                  extra.appearance = '离地的玻璃管口';
                }
                entities.push({
                  id: poi.id,
                  kind: poi.kind,
                  cell: [dxCells, dzCells],
                  dist_m: +poiDist.toFixed(1),
                  ...fromPlayer(poi.x, poi.z),
                  ...extra,
                });
              }
            }
          }
        }

        // Highest-priority dynamic entities (strictly only if observed right now!)
        if (playerObserved && pRelCell[0] === dxCells && pRelCell[1] === dzCells) {
          ch = 'P';
        }
        if (creatureObserved && cRelCell && cRelCell[0] === dxCells && cRelCell[1] === dzCells) {
          ch = 'M';
        }
        if (dxCells === 0 && dzCells === 0) {
          ch = 'K';
        }

        rowStr += ch;
      }

      charRows.push(rowStr);
      cellVisibility.push(visRow);
    }

    const knownLandmarks = blueprint.pois
      .filter((poi) => this.memory.isPoiDiscovered(poi.id))
      .map((poi) => {
        const grid = this.worldToGrid(poi.x, poi.z);
        return {
          id: poi.id,
          glyph: poi.glyph,
          cell: [grid.gx - kGrid.gx, grid.gz - kGrid.gz],
          ...(entities.some(entity => entity.id === poi.id) ? {} : fromPlayer(poi.x, poi.z)),
        };
      });

    // --- 4. Assemble Strict Factual Observation JSON (GAME_PLAN.md §6.2 — ZERO advice/spoiler fields!) ---
    const observation = {
      t: +simTime.toFixed(1),
      trigger,
      ...(playerSaid ? { player_said: playerSaid } : {}),
      self: {
        awake: kimiAwake,
        level: kimiLevel,
        ...(inVent ? { vent_branch: kimiVentBranch } : {}),
        ...(kimiInFlight ? { in_flight: true } : {}),
        ...(inVent && ventMovingTo ? { moving_to: ventMovingTo } : {}),
        ...(ventEntryObserved ? { vent_entry_observed: true } : {}),
        node: kimiNode.id,
        heading: headingFromYaw(kimiYaw),
        carried: kimiCarried,
        ...fromPlayer(kimiPos.x, kimiPos.z),
        ...(this.memory.isPoiDiscovered('vent_breaker') ? { east_power_on: !!blueprint.eastPowerOn } : {}),
        ...([...VENT_SOUND_DEVICES].some((id) => this.memory.isPoiDiscovered(id))
          ? { vent_lure_cooldown_s: +Math.max(0, ventLureCooldown).toFixed(1) }
          : {}),
        scan_active: scanActive,
        scan_cooldown_s: this.getScanCooldownRemaining(simTime),
        ...(lookActive ? { focused_on: lookActive.targetId } : {}),
      },
      player: {
        ...playerBlock,
        alive: playerAlive,
        status: playerAlive ? 'alive' : 'dead',
      },
      local_map: {
        cell_size_m: cellSize,
        frame: 'world_fixed_north_up',
        axes: '上=北(-Z) 右=东(+X) 下=南(+Z) 左=西(-X)',
        origin_kimi_cell: [0, 0],
        rows: charRows,
      },
      entities,
      known_landmarks: knownLandmarks,
      ...(inVent && kimiAwake ? {
        vent_navigation: kimiInFlight || ventMovingTo
          ? { state: 'moving' }
          : { state: 'ready', nodes: ventNodes },
      } : {}),
      ...(airlockPanel ? { airlock_panel: airlockPanel } : {}),
      ...(ventReturnObserved ? { tested_vent_routes: { vent_branch_up: '曾随这支管内的气流回到西侧地面' } } : {}),
      events_since_last: eventsSinceLast,
      spatial_memory: this.memory.buildMemorySummary(simTime, currentlyVisibleIds),
      ...(actionResult ? { action_result: actionResult } : {}),
    };

    // --- 5. Separate Debug-Only Ground-Truth Snapshot (NEVER sent to LLM!) ---
    // Only cast the 96-ray debug visibility polygon when Kimi Mind Window is actually open!
    const sightPolygon = [];
    if (kimiAwake && needDebugPolygon) {
      const rays = 96;
      // In overhead vent, floor obstacles no longer clip the bird's-eye downward sight polygon!
      const sightBlueprint = inVent ? { ...blueprint, obstacles: [] } : blueprint;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        let rayMax = visionR;
        if (lookActive && dx * lookActive.dirX + dz * lookActive.dirZ >= 0.788) {
          rayMax += this.cfg.lookFocusBoost;
        }
        const hitD = castSightRay2D(kimiPos.x, kimiPos.z, dx, dz, rayMax, sightBlueprint);
        sightPolygon.push({ x: kimiPos.x + dx * hitD, z: kimiPos.z + dz * hitD });
      }
    }

    this.lastSnapshot = observation;
    this.lastDebugState = {
      simTime,
      blueprint,
      visionRadius: visionR,
      inVent,
      scanActive,
      lookActive,
      kGrid,
      cellVisibility,
      sightPolygon,
      truth: {
        kimi: { x: kimiPos.x, z: kimiPos.z, yaw: kimiYaw, awake: kimiAwake, carried: kimiCarried, level: kimiLevel },
        player: {
          x: playerPos.x,
          z: playerPos.z,
          alive: playerAlive,
          crouching: playerCrouching,
          scannerActive,
          scannerAim: scannerAimPoint ? { x: scannerAimPoint.x, z: scannerAimPoint.z } : null,
        },
        creature: creaturePos
          ? { x: creaturePos.x, z: creaturePos.z, state: creatureState || 'patrol' }
          : null,
      },
      perception: {
        playerObserved,
        creatureObserved,
        creatureObservedVia,
        creatureDist: Number.isFinite(creatureDist) ? +creatureDist.toFixed(1) : null,
        creatureLastSeen: this.memory.getEntityLastSeen('creature_01', simTime),
        playerLastSeen: this.memory.getEntityLastSeen('player', simTime),
      },
    };

    return observation;
  }
}
