import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

export interface DedupState {
  version: 1;
  products: Record<string, { lastUsedAt: string; runCount: number; lastRunId?: string }>;
}

/**
 * Persistent product cooldown tracker adapted from Vanszs/Tiktok-Agentic-Video (MIT).
 * Prevents accidentally wasting API credits or repeating the same Shopee product within cooldownDays.
 */
export class DedupStore {
  private readonly statePath: string;
  private state: DedupState = { version: 1, products: {} };

  constructor(projectRoot: string) {
    this.statePath = path.join(projectRoot, 'state', 'dedup.json');
  }

  async load(): Promise<void> {
    if (!existsSync(this.statePath)) {
      this.state = { version: 1, products: {} };
      return;
    }
    try {
      const parsed = JSON.parse(await fs.readFile(this.statePath, 'utf8')) as DedupState;
      this.state = {
        version: 1,
        products: parsed?.products || {},
      };
    } catch {
      this.state = { version: 1, products: {} };
    }
  }

  canUseProduct(
    productKey: string,
    cooldownDays = Number(process.env.PRODUCT_COOLDOWN_DAYS || 7),
    now = new Date()
  ): { allowed: boolean; daysRemaining: number; lastUsedAt?: string } {
    const entry = this.state.products[productKey];
    if (!entry || cooldownDays <= 0) {
      return { allowed: true, daysRemaining: 0 };
    }
    const lastTime = Date.parse(entry.lastUsedAt);
    if (!Number.isFinite(lastTime)) {
      return { allowed: true, daysRemaining: 0 };
    }
    const elapsedDays = (now.getTime() - lastTime) / (1000 * 60 * 60 * 24);
    if (elapsedDays >= cooldownDays) {
      return { allowed: true, daysRemaining: 0, lastUsedAt: entry.lastUsedAt };
    }
    return {
      allowed: false,
      daysRemaining: Math.ceil(cooldownDays - elapsedDays),
      lastUsedAt: entry.lastUsedAt,
    };
  }

  recordProduct(productKey: string, runId?: string, now = new Date()): void {
    const prev = this.state.products[productKey];
    this.state.products[productKey] = {
      lastUsedAt: now.toISOString(),
      runCount: (prev?.runCount || 0) + 1,
      lastRunId: runId,
    };
  }

  async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.statePath), { recursive: true });
    await fs.writeFile(this.statePath, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
  }
}
