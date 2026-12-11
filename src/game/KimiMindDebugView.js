/**
 * KimiMindDebugView — Dual-Pane "Kimi 脑内视窗" (Ground Truth vs Perceived Grid & Stale Memory)
 *
 * Strictly a development / stage-demo inspection overlay (GAME_PLAN.md §9):
 * - NEVER modifies or feeds ground-truth data back into the LLM observation JSON.
 * - Pane 1: Full B-09 top-down radar comparing TRUE monster position vs Kimi's live raycast
 *   visibility polygon & frozen amber `last_seen` memory ghost behind obstacles!
 * - Pane 2: Exact color-coded 13×7 `local_map.rows` ASCII grid + live `entities` & `spatial_memory`
 *   + expandable raw Observation JSON with 1-click Copy for rapid prompt testing.
 */

const GLYPH_COLORS = {
  K: '#5ab0ff',
  P: '#f4c26b',
  M: '#ff5c6a',
  D: '#6ee6d8',
  T: '#79d6f2',
  A: '#6cf0a2',
  C: '#ffd166',
  V: '#b894ff',
  '#': '#6c8299',
  '.': '#46647d',
  '?': '#263442',
};

export class KimiMindDebugView {
  constructor({ mount = document.body, onToggle, onLatencyChange, initialLatencySim = 0 } = {}) {
    this.visible = false;
    this.onToggle = onToggle;
    this.onLatencyChange = onLatencyChange;
    this.latencySim = initialLatencySim;
    this.lastRenderAt = 0;
    this.latestObservation = null;

    this._buildDOM(mount);
  }

  _buildDOM(mount) {
    this.el = document.createElement('aside');
    this.el.id = 'kimi-mind-panel';
    this.el.className = 'mind-panel hidden';
    this.el.innerHTML = `
      <div class="mind-head">
        <div class="mind-title-row">
          <span class="mind-icon">🧠</span>
          <span class="mind-title">Kimi 脑内视窗</span>
          <span class="mind-badge" id="mind-status-badge">休眠中</span>
        </div>
        <div class="mind-actions">
          <span class="mind-perf" id="mind-perf-pill" title="实时渲染帧率 / 三角面 / Draw Calls">-- FPS</span>
          <button type="button" class="mind-btn" id="mind-copy-json" title="复制当前 Observation JSON">复制 JSON</button>
          <button type="button" class="mind-btn" id="mind-close" title="关闭 (M)">✕</button>
        </div>
      </div>

      <div class="mind-section">
        <div class="mind-subhead">
          <span>上帝俯视图 vs Kimi 真实感知盲区 (18m×12m)</span>
          <span class="mind-hint">左=西(-X) · 右=东气闸(+X) · 上=北(-Z)</span>
        </div>
        <canvas class="mind-radar" id="mind-radar-canvas" width="660" height="410"></canvas>
        <div class="mind-legend">
          <span><i class="lg-dot lg-kimi"></i>Kimi+视野</span>
          <span><i class="lg-dot lg-player"></i>玩家</span>
          <span><i class="lg-dot lg-true-m"></i>真·失压者</span>
          <span><i class="lg-dot lg-ghost-m"></i>过期记忆残影</span>
          <span><i class="lg-dot lg-obs"></i>遮挡物</span>
        </div>
      </div>

      <div class="mind-grid-split">
        <div class="mind-ascii-box">
          <div class="mind-subhead">
            <span>实际发给 Kimi 的 rows (11×11)</span>
            <span class="mind-hint">1.0m/格</span>
          </div>
          <pre class="mind-ascii" id="mind-ascii-grid"></pre>
        </div>
        <div class="mind-facts-box">
          <div class="mind-subhead">
            <span>可见实体 & 空间记忆</span>
          </div>
          <div class="mind-facts-list" id="mind-facts-list"></div>
        </div>
      </div>

      <div class="mind-telemetry-bar">
        <div class="mind-lat-group" id="mind-lat-group" title="模拟模型延迟 / 断网验收五档通关">
          <span class="mind-lat-lbl">延迟验收:</span>
          <button type="button" class="lat-chip" data-lat="0">0s</button>
          <button type="button" class="lat-chip" data-lat="5000">5s</button>
          <button type="button" class="lat-chip" data-lat="10000">10s</button>
          <button type="button" class="lat-chip" data-lat="20000">20s</button>
          <button type="button" class="lat-chip" data-lat="no_reply">无回复</button>
        </div>
        <span class="mind-tel-status" id="mind-tel-status">待命</span>
      </div>

      <details class="mind-json-details" id="mind-json-details">
        <summary>展开完整 Observation JSON（仅客观观测，无推荐路线）</summary>
        <pre class="mind-json-pre" id="mind-json-pre"></pre>
      </details>
    `;

    mount.appendChild(this.el);

    this.badgeEl = this.el.querySelector('#mind-status-badge');
    this.canvas = this.el.querySelector('#mind-radar-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.asciiEl = this.el.querySelector('#mind-ascii-grid');
    this.factsEl = this.el.querySelector('#mind-facts-list');
    this.jsonDetailsEl = this.el.querySelector('#mind-json-details');
    this.jsonPreEl = this.el.querySelector('#mind-json-pre');
    this.copyBtn = this.el.querySelector('#mind-copy-json');
    this.perfPillEl = this.el.querySelector('#mind-perf-pill');
    this.telStatusEl = this.el.querySelector('#mind-tel-status');
    this.latButtons = Array.from(this.el.querySelectorAll('.lat-chip'));

    this._syncLatencyButtons(this.latencySim);
    this.latButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.lat === 'no_reply' ? 'no_reply' : Number(btn.dataset.lat);
        this.latencySim = val;
        this._syncLatencyButtons(val);
        this.onLatencyChange?.(val);
      });
    });

    this.el.querySelector('#mind-close').addEventListener('click', () => this.setVisible(false));
    this.copyBtn.addEventListener('click', async () => {
      if (!this.latestObservation) return;
      const txt = JSON.stringify(this.latestObservation, null, 2);
      try {
        await navigator.clipboard.writeText(txt);
        this.copyBtn.textContent = '已复制 ✓';
        setTimeout(() => {
          this.copyBtn.textContent = '复制 JSON';
        }, 1400);
      } catch {
        console.log(txt);
      }
    });
  }

  _syncLatencyButtons(val) {
    const key = String(val);
    this.latButtons?.forEach((b) => {
      b.classList.toggle('active', b.dataset.lat === key);
    });
  }

  updatePerf({ fps, triangles, calls }) {
    if (!this.perfPillEl || !this.visible) return;
    const triStr = triangles >= 10000 ? `${(triangles / 10000).toFixed(1)}万面` : `${triangles}面`;
    this.perfPillEl.textContent = `${Math.round(fps)} FPS · ${triStr} · ${calls}dc`;
    this.perfPillEl.classList.toggle('perf-low', fps < 45);
    this.perfPillEl.classList.toggle('perf-good', fps >= 55);
  }

  updateTelemetry(tel) {
    if (!tel) return;
    this.latencySim = tel.latencySim;
    this._syncLatencyButtons(tel.latencySim);
    if (!this.telStatusEl) return;
    const parts = [tel.lastStatus || '待命'];
    if (tel.lastTtftMs != null && tel.latencySim === 0) {
      parts.push(`首字 ${(tel.lastTtftMs / 1000).toFixed(1)}s`);
    }
    if (typeof tel.contextCount === 'number') {
      parts.push(`上下文 ${tel.contextCount}条 · 原文 ${tel.transcriptCount || 0}句 · 梗概 ${tel.summaryCount || 0}段`);
    }
    if (tel.droppedStaleCount > 0) {
      parts.push(`过滤过期×${tel.droppedStaleCount}`);
    }
    this.telStatusEl.textContent = parts.join(' · ');
  }

  setVisible(show) {
    this.visible = !!show;
    this.el.classList.toggle('hidden', !this.visible);
    this.onToggle?.(this.visible);
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  update(observation, debugState, memory, nowMs = performance.now()) {
    this.latestObservation = observation;
    if (!this.visible || !observation || !debugState) return;
    // Cap UI repaint at ~20fps for crisp smoothness with near-zero CPU overhead
    if (nowMs - this.lastRenderAt < 48) return;
    this.lastRenderAt = nowMs;

    this._updateBadge(observation, debugState);
    this._drawRadar(debugState, memory);
    this._renderAsciiGrid(observation.local_map.rows);
    this._renderFacts(observation, debugState);

    if (this.jsonDetailsEl.open) {
      this.jsonPreEl.textContent = JSON.stringify(observation, null, 2);
    }
  }

  _updateBadge(obs, dbg) {
    const p = dbg.perception;
    this.badgeEl.className = 'mind-badge';
    if (!obs.self.awake) {
      this.badgeEl.textContent = '休眠中（无感知）';
      this.badgeEl.classList.add('off');
    } else if (dbg.inVent) {
      this.badgeEl.textContent = p.creatureObserved
        ? `🛰 管道俯瞰 · 锁定失压者 (${p.creatureDist}m)`
        : `🛰 管道高空俯瞰 (${dbg.visionRadius.toFixed(1)}m 无遮挡)`;
      this.badgeEl.classList.add(p.creatureObserved ? 'alert' : 'live');
    } else if (p.creatureObserved) {
      this.badgeEl.textContent = `⚠ 实时目击失压者 (${p.creatureDist}m)`;
      this.badgeEl.classList.add('alert');
    } else if (p.creatureLastSeen) {
      this.badgeEl.textContent = `💭 怪物失联 · 记忆 ${p.creatureLastSeen.age_s}s 前`;
      this.badgeEl.classList.add('stale');
    } else {
      this.badgeEl.textContent = `感知中 · 半径 ${dbg.visionRadius.toFixed(1)}m`;
      this.badgeEl.classList.add('live');
    }
  }

  _drawRadar(dbg, memory) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Map monumental 28.4m × 18.4m room world X ∈ [-14.6, 15.6], Z ∈ [-9.6, 9.6] cleanly into 660×410
    const padX = 20;
    const padY = 16;
    const minX = -14.6;
    const maxX = 15.6;
    const minZ = -9.6;
    const maxZ = 9.6;
    const toX = (x) => padX + ((x - minX) / (maxX - minX)) * (W - padX * 2);
    const toY = (z) => padY + ((z - minZ) / (maxZ - minZ)) * (H - padY * 2);
    const scaleX = (W - padX * 2) / (maxX - minX);
    const scaleY = (H - padY * 2) / (maxZ - minZ);

    // 1. Background & room shell
    ctx.fillStyle = '#091119';
    ctx.fillRect(0, 0, W, H);

    const b = dbg.blueprint.bounds;
    const rx1 = toX(b.minX);
    const ry1 = toY(b.minZ);
    const rw = toX(b.maxX) - rx1;
    const rh = toY(b.maxZ) - ry1;

    ctx.fillStyle = '#0f1b27';
    ctx.fillRect(rx1, ry1, rw, rh);

    // 2. Explored cells (faint spatial memory footprints)
    if (memory?.exploredCells) {
      const cs = 1.25;
      ctx.fillStyle = 'rgba(72, 128, 178, 0.14)';
      for (const key of memory.exploredCells) {
        const [gx, gz] = key.split(',').map(Number);
        const cx = toX(gx * cs - cs * 0.5);
        const cy = toY(gz * cs - cs * 0.5);
        ctx.fillRect(cx, cy, cs * scaleX, cs * scaleY);
      }
    }

    // 3. Kimi's LIVE Raycast Visibility Polygon (physically shadowed behind workbench & crates!)
    if (dbg.sightPolygon.length > 2) {
      ctx.save();
      ctx.beginPath();
      dbg.sightPolygon.forEach((pt, idx) => {
        const px = toX(pt.x);
        const py = toY(pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();

      const kx = toX(dbg.truth.kimi.x);
      const ky = toY(dbg.truth.kimi.z);
      const grad = ctx.createRadialGradient(kx, ky, 8, kx, ky, (dbg.visionRadius + (dbg.lookActive ? 2.4 : 0)) * scaleX);
      grad.addColorStop(0, dbg.scanActive ? 'rgba(92, 224, 255, 0.44)' : 'rgba(66, 152, 255, 0.36)');
      grad.addColorStop(0.75, dbg.scanActive ? 'rgba(72, 188, 255, 0.22)' : 'rgba(54, 132, 232, 0.18)');
      grad.addColorStop(1, 'rgba(42, 108, 198, 0.05)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = dbg.scanActive ? 'rgba(130, 238, 255, 0.72)' : 'rgba(104, 184, 255, 0.45)';
      ctx.lineWidth = dbg.scanActive ? 2.2 : 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Subtle 2.0m grid reference lines
    ctx.strokeStyle = 'rgba(130, 168, 200, 0.08)';
    ctx.lineWidth = 1;
    for (let x = -12; x <= 14; x += 2.0) {
      const px = toX(x);
      ctx.beginPath();
      ctx.moveTo(px, ry1);
      ctx.lineTo(px, ry1 + rh);
      ctx.stroke();
    }
    for (let z = -8; z <= 8; z += 2.0) {
      const py = toY(z);
      ctx.beginPath();
      ctx.moveTo(rx1, py);
      ctx.lineTo(rx1 + rw, py);
      ctx.stroke();
    }

    // Room wall border + Airlock door indicator on east wall
    ctx.strokeStyle = 'rgba(148, 186, 218, 0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx1, ry1, rw, rh);

    const doorColor =
      dbg.blueprint.airlockStage === 2
        ? '#46d67a'
        : dbg.blueprint.airlockStage === 1
          ? '#f0ab48'
          : '#df4a4a';
    ctx.strokeStyle = doorColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(toX(13.95), toY(-1.65));
    ctx.lineTo(toX(13.95), toY(1.65));
    ctx.stroke();

    // 5. Static Obstacles / Sight Occluders
    const OBS_LABELS = {
      rusty_table: '铁桌',
      cargo_crate: '货箱',
      cryo_pod: '休眠舱',
      cryo_pod_sw: '休眠舱',
      crt_console: 'CRT',
      center_pillar: '冷却柱',
      baffle_west: '玄关屏风',
      baffle_junction: '矮挡板',
      baffle_crt: '矮挡板',
      shield_east_spine: 'L型屏风',
      shield_east_arm: 'L型屏风',
      partition_nw: '隔断',
      partition_ne: '隔断',
    };
    for (const obs of dbg.blueprint.obstacles) {
      const ox = toX(obs.minX);
      const oy = toY(obs.minZ);
      const ow = toX(obs.maxX) - ox;
      const oh = toY(obs.maxZ) - oy;
      ctx.fillStyle = obs.blocksWalk ? '#273545' : '#1e2a38';
      ctx.fillRect(ox, oy, ow, oh);
      ctx.strokeStyle = '#536c85';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, ow, oh);

      ctx.fillStyle = 'rgba(195, 218, 238, 0.72)';
      ctx.font = '600 10.5px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(OBS_LABELS[obs.id] || obs.id, ox + ow * 0.5, oy + oh * 0.5);
    }

    // 6. Key POIs (aux_port, button_panel & overhead Codex Whitebox Transparent Vent track!)
    if (dbg.blueprint.ventTrack) {
      const vt = dbg.blueprint.ventTrack;
      const lx = vt.lureX ?? -3.2;
      const mx = vt.midX ?? 0.0;
      const mz = vt.midZ ?? -2.15;
      const fx = vt.forkX ?? 3.55;
      const fz = vt.forkZ ?? -0.55;
      const ux = vt.upEndX ?? 6.55;
      const uz = vt.upEndZ ?? -2.55;
      const dx = vt.downX ?? 6.15;
      const dz = vt.downZ ?? 2.05;
      const bx = vt.breakerX ?? 9.25;
      const bz = vt.breakerZ ?? 2.65;
      const cz = vt.chuteZ ?? 5.15;
      const rnz = vt.returnNorthZ ?? -6.55;
      const rdx = vt.returnDropX ?? -7.2;
      const rdz = vt.returnDropZ ?? -0.92;
      const known = new Set(this.latestObservation?.known_landmarks?.map((landmark) => landmark.id));
      const returnedWest = Boolean(this.latestObservation?.tested_vent_routes?.vent_branch_up);
      const points = {
        vent_intake: [vt.minX, 0, '管口'],
        vent_lure: [lx, 0, '阀接头'],
        vent_mid_grate: [mx, mz, '观察段'],
        vent_fork: [fx, fz, '岔口'],
        vent_branch_up: [ux, uz, '上支'],
        vent_branch_down: [dx, dz, '下支'],
        vent_breaker: [bx, bz, dbg.blueprint.eastPowerOn ? '总闸✓' : '总闸'],
        vent_chute: [vt.maxX, cz, '下弯管口'],
      };

      ctx.save();
      ctx.strokeStyle = dbg.blueprint.eastPowerOn ? 'rgba(92, 232, 168, 0.78)' : 'rgba(130, 198, 255, 0.7)';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      for (const [from, to] of [
        ['vent_intake', 'vent_lure'], ['vent_lure', 'vent_mid_grate'], ['vent_mid_grate', 'vent_fork'],
        ['vent_fork', 'vent_branch_up'], ['vent_fork', 'vent_branch_down'],
        ['vent_branch_down', 'vent_breaker'], ['vent_breaker', 'vent_chute'],
      ]) {
        if (!known.has(from) || !known.has(to)) continue;
        ctx.moveTo(toX(points[from][0]), toY(points[from][1]));
        ctx.lineTo(toX(points[to][0]), toY(points[to][1]));
      }
      if (returnedWest) {
        ctx.moveTo(toX(ux), toY(uz));
        ctx.lineTo(toX(ux - 0.35), toY(rnz));
        ctx.lineTo(toX(rdx), toY(rnz));
        ctx.lineTo(toX(rdx), toY(rdz));
      }
      ctx.stroke();
      ctx.setLineDash([]);

      for (const [id, [x, z, label]] of Object.entries(points)) {
        if (!known.has(id)) continue;
        const px = toX(x);
        const py = toY(z);
        ctx.fillStyle = '#8cc4ff';
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '600 10.5px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, px, py - 8);
      }
      ctx.restore();
    }

    ctx.fillStyle = '#6cf0a2';
    ctx.fillRect(toX(13.45) - 5, toY(2.75) - 5, 10, 10);
    ctx.fillStyle = '#79d6f2';
    ctx.fillRect(toX(13.45) - 5, toY(-2.75) - 5, 10, 10);

    // 7. Player scanner beam (if active)
    const pl = dbg.truth.player;
    if (pl.scannerActive && pl.scannerAim) {
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 224, 255, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(toX(pl.x), toY(pl.z));
      ctx.lineTo(toX(pl.scannerAim.x), toY(pl.scannerAim.z));
      ctx.stroke();
      ctx.restore();
    }

    // 8. Kimi's FROZEN `last_seen` Memory Ghost (drawn when creature is currently occluded/out of range!)
    const trueC = dbg.truth.creature;
    const ghostC = dbg.perception.creatureLastSeen;
    if (ghostC && !dbg.perception.creatureObserved) {
      const gx = toX(ghostC.x);
      const gy = toY(ghostC.z);

      // Faint discrepancy dashed connector between frozen memory and true monster position!
      if (trueC) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 182, 82, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(toX(trueC.x), toY(trueC.z));
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = '#ffba52';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(gx, gy, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 186, 82, 0.16)';
      ctx.fill();
      ctx.fillStyle = '#ffd085';
      ctx.font = '600 15px "Inter", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`记忆 ${ghostC.age_s}s前`, gx, gy - 20);
      ctx.restore();
    }

    // 9. TRUE Depressurized Position (Ground Truth — red pulsing marker!)
    if (trueC) {
      const cx = toX(trueC.x);
      const cy = toY(trueC.z);
      ctx.save();
      ctx.fillStyle = dbg.perception.creatureObserved ? 'rgba(255, 76, 92, 0.28)' : 'rgba(255, 76, 92, 0.14)';
      ctx.beginPath();
      ctx.arc(cx, cy, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff4d5e';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ff9ba4';
      ctx.font = '600 15px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(dbg.perception.creatureObserved ? '失压者(可见)' : '真·失压者(盲区)', cx, cy + 25);
      ctx.restore();
    }

    // 10. Player Dot (Warm Gold)
    {
      const px = toX(pl.x);
      const py = toY(pl.z);
      ctx.fillStyle = '#f4c26b';
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1b160d';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 11. Kimi Dot (Official Kimi Blue + heading tick)
    {
      const kx = toX(dbg.truth.kimi.x);
      const ky = toY(dbg.truth.kimi.z);
      ctx.fillStyle = dbg.truth.kimi.awake ? '#4ca3ff' : '#58697c';
      ctx.beginPath();
      ctx.arc(kx, ky, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#eef6ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  _renderAsciiGrid(rows) {
    const htmlRows = rows.map((row) =>
      row
        .split('')
        .map((ch) => {
          const color = GLYPH_COLORS[ch] || '#8ba2b8';
          const cls = ch === 'K' || ch === 'M' || ch === 'P' ? ' class="g-strong"' : '';
          return `<span${cls} style="color:${color}">${ch}</span>`;
        })
        .join(' ')
    );
    this.asciiEl.innerHTML = htmlRows.join('\n');
  }

  _renderFacts(obs, dbg) {
    const items = [];

    // Self & Player
    const lvlTag = obs.self.level === 'vent' ? '通风管道上层' : obs.self.carried ? '被抱起' : '地面';
    items.push(
      `<div class="mf-row"><span class="mf-k">自身</span><span class="mf-v">${obs.self.node} (${lvlTag}) · 东区供电:${obs.self.east_power_on ? '开' : '断电'}</span></div>`
    );
    const vent = obs.vent_navigation;
    if (vent) {
      const nodes = vent.nodes?.map(node => `${node.id} ${node.direction} ${node.dist_m}m`).join(' · ');
      const nav = vent.state === 'moving' ? '沿导轨滚动中' : nodes || '暂无可选节点';
      items.push(`<div class="mf-row"><span class="mf-k">导轨</span><span class="mf-v">${nav}</span></div>`);
    }
    if (obs.player.observed) {
      items.push(
        `<div class="mf-row"><span class="mf-k">玩家</span><span class="mf-v ok">可见 · ${obs.player.dist_m}m · ${obs.player.crouching ? '蹲行' : '站立'}</span></div>`
      );
    } else {
      const lp = obs.player.last_seen;
      items.push(
        `<div class="mf-row"><span class="mf-k">玩家</span><span class="mf-v stale">${lp ? `盲区 (${lp.age_s}s前 @ ${lp.node})` : '未观察到'}</span></div>`
      );
    }

    // Live perceived creature / POIs
    const liveCreature = obs.entities.find((e) => e.id === 'creature_01');
    if (liveCreature) {
      items.push(
        `<div class="mf-row"><span class="mf-k">失压者</span><span class="mf-v alert">目击 · ${liveCreature.dist_m}m · [${liveCreature.cell[0]},${liveCreature.cell[1]}] · ${liveCreature.state}</span></div>`
      );
    } else if (dbg.perception.creatureLastSeen) {
      const m = dbg.perception.creatureLastSeen;
      items.push(
        `<div class="mf-row"><span class="mf-k">失压者</span><span class="mf-v stale">盲区 · 记忆 @ ${m.node} (${m.age_s}s前)</span></div>`
      );
    } else {
      items.push(`<div class="mf-row"><span class="mf-k">失压者</span><span class="mf-v muted">从未目击</span></div>`);
    }

    // Discovered clues count
    const factCount = obs.spatial_memory.filter((x) => x.memory_type === 'object_fact').length;
    const visPois = obs.entities
      .filter((e) => e.kind !== 'creature')
      .map((e) => `${e.id}(${e.dist_m}m)`)
      .join(', ');
    items.push(
      `<div class="mf-row"><span class="mf-k">可见设备</span><span class="mf-v muted">${visPois || '无'}</span></div>`
    );
    items.push(
      `<div class="mf-row"><span class="mf-k">事实记忆</span><span class="mf-v">${factCount} 条已扫描记录</span></div>`
    );

    this.factsEl.innerHTML = items.join('');
  }
}
