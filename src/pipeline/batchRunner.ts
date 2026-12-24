import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ProductsQueueFileSchema,
  slugifyProduct,
  type PipelineRunResult,
  type ProductsQueueFile,
} from '../types/pipeline.js';
import { PROJECT_ROOT, runSinglePipeline } from './runner.js';

export const QUEUE_FILE_PATH = path.join(PROJECT_ROOT, 'products.json');

export async function readProductsQueue(
  queuePath = QUEUE_FILE_PATH
): Promise<ProductsQueueFile> {
  const raw = await fs.readFile(queuePath, 'utf8');
  return ProductsQueueFileSchema.parse(JSON.parse(raw));
}

export async function writeProductsQueue(
  queue: ProductsQueueFile,
  queuePath = QUEUE_FILE_PATH
): Promise<void> {
  await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
}

export interface BatchRunOptions {
  queuePath?: string;
  onlyId?: string;
  runAll?: boolean;
  skipHeavyRender?: boolean;
}

export async function runBatchQueue(options: BatchRunOptions = {}): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  results: PipelineRunResult[];
}> {
  const queuePath = options.queuePath || QUEUE_FILE_PATH;
  const queue = await readProductsQueue(queuePath);

  const results: PipelineRunResult[] = [];
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  for (const item of queue.items) {
    if (options.onlyId && item.id !== options.onlyId && item.slug !== options.onlyId) {
      continue;
    }

    const shouldProcess =
      options.runAll ||
      Boolean(options.onlyId) ||
      item.status === 'pending' ||
      item.force === true;

    if (!shouldProcess) {
      continue;
    }

    processed++;
    const slug = item.slug || slugifyProduct(item.product.title || item.id);
    console.log(`\n▶ [${processed}] Processing "${item.product.title || item.id}" (${slug})...`);

    try {
      const result = await runSinglePipeline({
        slug,
        product: item.product,
        config: item.config,
        skipHeavyRender: options.skipHeavyRender,
      });
      item.slug = result.slug;
      item.status = 'done';
      item.force = false;
      item.lastRunAt = new Date().toISOString();
      item.lastError = undefined;
      succeeded++;
      results.push(result);
      console.log(`✓ Completed -> output/${result.slug}/ (${result.generatorMode})`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      item.status = 'failed';
      item.lastRunAt = new Date().toISOString();
      item.lastError = msg;
      failed++;
      console.error(`✗ Failed "${item.id}": ${msg}`);
    }
  }

  if (processed > 0) {
    await writeProductsQueue(queue, queuePath);
  } else {
    console.log('No pending items found in products.json. Set an item status to "pending" or pass --all.');
  }

  return { processed, succeeded, failed, results };
}
