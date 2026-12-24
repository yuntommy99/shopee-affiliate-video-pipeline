import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { RunCostRecord } from '../types/agents.js';

export interface MonthlyCostSummary {
  month: string;
  budgetUsd: number;
  geminiUsd: number;
  veoUsd: number;
  ttsUsd: number;
  totalUsd: number;
  videosGenerated: number;
  utilizationPct: number;
  budgetExceeded: boolean;
}

/**
 * Append-only JSONL API cost ledger adapted from Vanszs/Tiktok-Agentic-Video (MIT).
 * Tracks estimated Gemini Vision, Veo clip generation, and free TTS ($0) spend vs monthly budget.
 */
export class CostLedger {
  private readonly logPath: string;

  constructor(projectRoot: string) {
    this.logPath = path.join(projectRoot, 'state', 'cost_log.jsonl');
  }

  static estimateRunCost(params: {
    runId: string;
    slug: string;
    generatorMode: 'gemini' | 'offline_template';
    veoClipsCount: number;
    dateStr?: string;
  }): RunCostRecord {
    const geminiUsd = params.generatorMode === 'gemini' ? 0.0025 : 0;
    const veoUsd = Number((params.veoClipsCount * 0.35).toFixed(4));
    const ttsUsd = 0; // Free Edge Neural TTS
    const totalUsd = Number((geminiUsd + veoUsd + ttsUsd).toFixed(6));

    return {
      date: params.dateStr || new Date().toISOString().slice(0, 10),
      runId: params.runId,
      slug: params.slug,
      generatorMode: params.generatorMode,
      geminiUsd,
      veoUsd,
      ttsUsd,
      totalUsd,
      videosGenerated: Math.max(1, params.veoClipsCount),
    };
  }

  async appendRun(record: RunCostRecord): Promise<void> {
    await fs.mkdir(path.dirname(this.logPath), { recursive: true });
    await fs.appendFile(this.logPath, JSON.stringify(record) + '\n', 'utf8');
  }

  async getMonthlySummary(
    month = new Date().toISOString().slice(0, 7),
    budgetUsd = Number(process.env.MONTHLY_BUDGET_USD || 25)
  ): Promise<MonthlyCostSummary> {
    let geminiUsd = 0;
    let veoUsd = 0;
    let ttsUsd = 0;
    let videosGenerated = 0;

    if (existsSync(this.logPath)) {
      const content = await fs.readFile(this.logPath, 'utf8');
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const row = JSON.parse(trimmed) as RunCostRecord;
          if (!String(row.date || '').startsWith(month)) continue;
          geminiUsd += Number(row.geminiUsd || 0);
          veoUsd += Number(row.veoUsd || 0);
          ttsUsd += Number(row.ttsUsd || 0);
          videosGenerated += Number(row.videosGenerated || 0);
        } catch {
          // skip malformed line
        }
      }
    }

    const totalUsd = Number((geminiUsd + veoUsd + ttsUsd).toFixed(6));
    const utilizationPct =
      budgetUsd > 0 ? Number(((totalUsd / budgetUsd) * 100).toFixed(2)) : 0;

    return {
      month,
      budgetUsd,
      geminiUsd: Number(geminiUsd.toFixed(6)),
      veoUsd: Number(veoUsd.toFixed(6)),
      ttsUsd: Number(ttsUsd.toFixed(6)),
      totalUsd,
      videosGenerated,
      utilizationPct,
      budgetExceeded: budgetUsd > 0 && totalUsd >= budgetUsd,
    };
  }
}
