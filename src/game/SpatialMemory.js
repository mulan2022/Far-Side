const SPATIAL_PROGRESS_KEY = 'blindspot_spatial_progress_b09_v1';

/**
 * SpatialMemory — Factual, Timestamped Spatial Memory for Kimi (2P)
 *
 * Strictly enforces GAME_PLAN.md §4, §5.5 & §6.3:
 * - Only stores verified observations with timestamps and observation channels.
 * - NEVER silently tracks entities once they leave line-of-sight or sensor range:
 *   their `last_seen` stays frozen at the old position & old timestamp so Kimi
 *   experiences genuine memory staleness and blindspots.
 * - Keeps observed facts cleanly separated from AI hypotheses/dialogue.
 */

export class SpatialMemory {
  constructor() {
    this._persistTimer = null;
    this.reset();
    this._restoreProgress();
  }

  reset() {
    /** @type {Set<string>} World grid keys "gx,gz" ever directly observed */
    this.exploredCells = new Set();

    /**
     * Last verified sight of dynamic entities ("player", "creature_01", ...)
     * @type {Map<string, {
     *   id: string,
     *   kind: string,
     *   x: number,
     *   z: number,
     *   node: string,
     *   observed_at: number,
     *   observed_via: string,
     *   state?: string,
     * }>}
     */
    this.entityLastSeen = new Map();

    /**
     * Discovered object / clue facts (only populated after actual scan/inspection)
     * @type {Map<string, {
     *   object_id: string,
     *   name: string,
     *   node: string,
     *   fact: string,
     *   observed_at: number,
     *   observed_via: string,
     * }>}
     */
    this.objectFacts = new Map();

    /** @type {Set<string>} Discovered POI IDs (controls 'C' glyph visibility on map) */
    this.discoveredPois = new Set();

    /** @type {Array<{ t: number, text: string, kind: string }>} Factual session timeline */
    this.eventLog = [];
  }

  _restoreProgress() {
    try {
      const raw = localStorage.getItem(SPATIAL_PROGRESS_KEY);
      if (!raw) return;
      const progress = JSON.parse(raw);
      if (Array.isArray(progress.exploredCells)) this.exploredCells = new Set(progress.exploredCells.map(String));
      // A new run restores map coverage only. Clues and device discoveries belong to this run.
    } catch {
      // A damaged or unavailable progress store simply starts a blank map.
    }
  }

  saveProgress() {
    try {
      localStorage.setItem(
        SPATIAL_PROGRESS_KEY,
        JSON.stringify({
          exploredCells: [...this.exploredCells],
        })
      );
    } catch {
      // Storage is optional; gameplay continues in memory.
    }
  }

  _schedulePersist() {
    if (this._persistTimer) return;
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this.saveProgress();
    }, 450);
  }

  clearProgress() {
    if (this._persistTimer) clearTimeout(this._persistTimer);
    this._persistTimer = null;
    this.reset();
    try {
      localStorage.removeItem(SPATIAL_PROGRESS_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  }

  markCellExplored(gx, gz) {
    this.exploredCells.add(`${gx},${gz}`);
    this._schedulePersist();
  }

  hasExploredCell(gx, gz) {
    return this.exploredCells.has(`${gx},${gz}`);
  }

  /**
   * Called ONLY when PerceptionFilter verifies the entity is currently observable!
   * Never call this for occluded / out-of-range entities.
   */
  recordEntitySight({ id, kind, x, z, node, observedAt, observedVia, state }) {
    this.entityLastSeen.set(id, {
      id,
      kind,
      x: +x.toFixed(2),
      z: +z.toFixed(2),
      node,
      observed_at: +observedAt.toFixed(1),
      observed_via: observedVia,
      ...(state ? { state } : {}),
    });
  }

  getEntityLastSeen(id, nowSec) {
    const rec = this.entityLastSeen.get(id);
    if (!rec) return null;
    const age = Math.max(0, nowSec - rec.observed_at);
    return {
      ...rec,
      age_s: +age.toFixed(1),
      stale: age >= 2.5,
    };
  }

  recordObjectFact({ objectId, name, node, fact, observedAt, observedVia = 'scanner_feed' }) {
    this.discoveredPois.add(objectId);
    this.objectFacts.set(objectId, {
      object_id: objectId,
      name,
      node,
      fact,
      observed_at: +observedAt.toFixed(1),
      observed_via: observedVia,
    });
    this._schedulePersist();
  }

  markPoiDiscovered(poiId) {
    if (this.discoveredPois.has(poiId)) return;
    this.discoveredPois.add(poiId);
    this._schedulePersist();
  }

  isPoiDiscovered(poiId) {
    return this.discoveredPois.has(poiId);
  }

  recordEvent(nowSec, text, kind = 'fact') {
    this.eventLog.push({
      t: +nowSec.toFixed(1),
      text,
      kind,
    });
    if (this.eventLog.length > 80) {
      this.eventLog.shift();
    }
  }

  /**
   * Compact factual memory list for dynamic user observation JSON (GAME_PLAN.md §6.2).
   * Distinguishes stale entity last_seen memories from object facts clearly.
   */
  buildMemorySummary(nowSec, currentlyVisibleIds = new Set()) {
    const out = [];

    // Include last_seen records for dynamic entities that are NOT currently in live sight
    for (const [id, rec] of this.entityLastSeen.entries()) {
      if (currentlyVisibleIds.has(id)) continue;
      const age = Math.max(0, nowSec - rec.observed_at);
      out.push({
        entity_id: id,
        kind: rec.kind,
        memory_type: 'last_seen',
        node: rec.node,
        last_world_xz: [rec.x, rec.z],
        observed_via: rec.observed_via,
        observed_at: rec.observed_at,
        age_s: +age.toFixed(1),
        note: '实体已离开当前感知范围，该位置可能已过期',
      });
    }

    // Include discovered object facts
    for (const factRec of this.objectFacts.values()) {
      out.push({
        object_id: factRec.object_id,
        memory_type: 'object_fact',
        node: factRec.node,
        fact: factRec.fact,
        observed_via: factRec.observed_via,
        observed_at: factRec.observed_at,
      });
    }

    return out;
  }
}
