/**
 * SessionMemoryManager — Companion Dialogue Archive, Chapter Compaction & JSON Export
 *
 * Separates two fundamentally different memory needs:
 * 1. **Verbatim Companion Archive (`transcript`)**:
 *    Stores every raw Player 1 ↔ AI 2P spoken/typed message cleanly (ZERO noisy 13×7 JSON grids),
 *    ready to export anytime as a portable `.json` keepsake the player can take back to their AI.
 * 2. **Compacted Chapter Summaries (`episodeSummaries`)**:
 *    Distills finished chapters (or long sessions) into concise natural-language prose summaries
 *    so subsequent levels never drag megabytes of stale spatial JSON in LLM context!
 */

const EPISODE_STORAGE_KEY = 'blindspot_episode_summaries_v1';

export class SessionMemoryManager {
  constructor() {
    this.startedAt = Date.now();
    this.chapterName = 'B-09 废弃休眠舱';
    /** @type {Array<{ seq: number, t: number, iso: string, role: 'player'|'ai', sender: string, text: string, mood?: string, tools?: string[] }>} */
    this.transcript = [];
    /** @type {Array<{ id: string, chapter: string, compacted_at: string, turns_covered: number, summary_text: string }>} */
    this.episodeSummaries = this._loadSavedSummaries();
    this.lastCompactedSeq = 0;
  }

  _loadSavedSummaries() {
    try {
      const raw = localStorage.getItem(EPISODE_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(-8) : [];
    } catch {
      return [];
    }
  }

  _saveSummaries() {
    try {
      localStorage.setItem(EPISODE_STORAGE_KEY, JSON.stringify(this.episodeSummaries.slice(-8)));
    } catch {
      // ignore storage errors
    }
  }

  clearSavedSummaries() {
    this.episodeSummaries = [];
    this.lastCompactedSeq = 0;
    this._saveSummaries();
  }

  recordMessage({ role, sender, text, simTime = 0, mood = null, tools = [] }) {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const entry = {
      seq: this.transcript.length + 1,
      t: +Number(simTime || 0).toFixed(1),
      iso: new Date().toISOString(),
      role,
      sender: sender || (role === 'player' ? '我' : 'Kimi'),
      text: clean,
      ...(mood ? { mood } : {}),
      ...(tools && tools.length > 0 ? { tools: [...tools] } : {}),
    };
    this.transcript.push(entry);
    return entry;
  }

  /**
   * Returns only messages created since the last chapter compaction (clean text, ZERO JSON).
   */
  getUncompactedTranscript() {
    return this.transcript.filter((m) => m.seq > this.lastCompactedSeq);
  }

  /**
   * Formats all compacted prior-chapter summaries for clean injection into fixed System Prompt.
   */
  buildPromptMemoryBlock() {
    if (this.episodeSummaries.length === 0) return '';
    return this.episodeSummaries
      .map((ep, idx) => `${idx + 1}. 【${ep.chapter}】${ep.summary_text}`)
      .join('\n');
  }

  /**
   * Save a newly compacted chapter prose summary and advance the compaction watermark.
   */
  commitChapterSummary(summaryText, chapter = this.chapterName) {
    const clean = String(summaryText || '').trim();
    if (!clean) return null;
    const uncompactedCount = this.getUncompactedTranscript().length;
    const record = {
      id: `ep_${Date.now()}`,
      chapter,
      compacted_at: new Date().toISOString(),
      turns_covered: uncompactedCount || this.transcript.length,
      summary_text: clean,
    };
    this.episodeSummaries.push(record);
    if (this.episodeSummaries.length > 8) {
      this.episodeSummaries = this.episodeSummaries.slice(-8);
    }
    this.lastCompactedSeq = this.transcript.length;
    this._saveSummaries();
    return record;
  }

  /**
   * Builds the portable verbatim JSON archive for the user to download & keep!
   * Strictly excludes raw 13×7 observation JSON grids — ONLY clean human-AI transcript + summaries + key events.
   */
  buildExportJSON({ aiName = 'Kimi', callName = '搭档', stats = {}, timeline = [], victoryQuote = '' }) {
    const durationSec = Math.max(1, Math.round((Date.now() - (stats.startedAt || this.startedAt)) / 1000));
    return {
      schema_version: 'blindspot-companion-memory-v1',
      game: `Far Side · ${this.chapterName}`,
      exported_at: new Date().toISOString(),
      companions: {
        player_call_name: callName,
        ai_name: aiName,
      },
      stats: {
        duration_s: durationSec,
        chat_turns: this.transcript.length,
        player_messages: this.transcript.filter((m) => m.role === 'player').length,
        ai_messages: this.transcript.filter((m) => m.role === 'ai').length,
        carry_count: stats.carryCount || 0,
        scan_count: stats.scanCount || 0,
        tool_calls: stats.toolCallCount || 0,
      },
      ...(victoryQuote ? { victory_quote: victoryQuote } : {}),
      episode_summaries: this.episodeSummaries,
      key_events: timeline.map((e) => ({ t: e.t, kind: e.kind, text: e.text })),
      transcript: this.transcript,
    };
  }

  /**
   * Builds a human-friendly Markdown memory note (easy to paste directly into ChatGPT/Kimi/Claude memory!).
   */
  buildExportMarkdown({ aiName = 'Kimi', callName = '搭档', stats = {}, victoryQuote = '' }) {
    const durationSec = Math.max(1, Math.round((Date.now() - (stats.startedAt || this.startedAt)) / 1000));
    const mins = Math.floor(durationSec / 60);
    const secs = durationSec % 60;
    const latestSummary = this.episodeSummaries[this.episodeSummaries.length - 1]?.summary_text;

    const lines = [
      `# Far Side · ${this.chapterName} · 合作记录`,
      `- 搭档：${callName}（1P） & ${aiName}（2P 蓝色探测球）`,
      `- 用时：${mins}分${secs.toString().padStart(2, '0')}秒｜对话 ${this.transcript.length} 句｜抱起 ${stats.carryCount || 0} 次｜共享感知 ${stats.scanCount || 0} 处`,
    ];
    if (latestSummary) {
      lines.push('', `## 本关经历梗概`, latestSummary);
    }
    if (victoryQuote) {
      lines.push('', `## ${aiName} 的通关感言`, `> “${victoryQuote}”`);
    }
    return lines.join('\n');
  }
}
