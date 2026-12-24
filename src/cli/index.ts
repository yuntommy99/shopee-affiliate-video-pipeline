#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import 'dotenv/config';
import { runBatchQueue } from '../pipeline/batchRunner.js';
import { runSinglePipeline } from '../pipeline/runner.js';
import { renderThreeDCutaway } from '../renderer3d/renderHeadless.js';
import { importGitHubIssueToQueue } from './parseIssue.js';
import type { SceneConfigOutput } from '../types/pipeline.js';

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'help';

  if (command === 'batch') {
    const runAll = hasFlag(args, '--all');
    const onlyId = getArg(args, '--id');
    const skipHeavyRender = hasFlag(args, '--skip-render');
    const summary = await runBatchQueue({ runAll, onlyId, skipHeavyRender });
    console.log(
      `\nBatch finished: ${summary.succeeded} succeeded, ${summary.failed} failed (out of ${summary.processed} processed).`
    );
    if (summary.failed > 0) process.exitCode = 1;
    return;
  }

  if (command === 'run') {
    const jsonPath = getArg(args, '--json');
    if (!jsonPath) {
      console.error('Usage: npm run cli -- run --json <payload.json> [--skip-render]');
      process.exit(1);
    }
    const raw = JSON.parse(await fs.readFile(path.resolve(jsonPath), 'utf8'));
    const result = await runSinglePipeline({
      slug: raw.slug,
      product: raw.product,
      config: raw.config,
      skipHeavyRender: hasFlag(args, '--skip-render'),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === 'render-3d') {
    const configPath = args[1];
    if (!configPath) {
      console.error('Usage: npm run render-3d -- output/<slug>/scene_config.json');
      process.exit(1);
    }
    const absConfig = path.resolve(configPath);
    const sceneConfig = JSON.parse(await fs.readFile(absConfig, 'utf8')) as SceneConfigOutput;
    const mediaDir = path.join(path.dirname(absConfig), 'media');
    await fs.mkdir(mediaDir, { recursive: true });
    const logs: string[] = [];
    const outputFile = await renderThreeDCutaway(sceneConfig, mediaDir, [path.dirname(absConfig)], logs);
    for (const line of logs) console.log(line);
    if (outputFile) {
      console.log(`Rendered 3D clip: ${outputFile}`);
    } else {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'parse-issue') {
    const bodyFile = getArg(args, '--body-file');
    const title = getArg(args, '--title') || process.env.ISSUE_TITLE || '';
    const issueNumber = getArg(args, '--issue-number') || process.env.ISSUE_NUMBER || String(Date.now());
    const body = bodyFile
      ? await fs.readFile(path.resolve(bodyFile), 'utf8')
      : process.env.ISSUE_BODY || '';
    if (!body.trim()) {
      console.error('Error: Empty issue body. Provide --body-file or ISSUE_BODY env var.');
      process.exit(1);
    }
    const { item, slug } = await importGitHubIssueToQueue(body, title, issueNumber);
    console.log(`Queued issue as id=${item.id} slug=${slug}`);
    if (process.env.GITHUB_OUTPUT) {
      await fs.appendFile(
        process.env.GITHUB_OUTPUT,
        `item_id=${item.id}\nslug=${slug}\n`
      );
    }
    return;
  }

  console.log(`
Shopee & TikTok Affiliate AI Video Pipeline CLI

Commands:
  batch [--all] [--id <itemId>] [--skip-render]   Process pending products in products.json
  run --json <file.json> [--skip-render]          Run a single product JSON payload
  render-3d <path/to/scene_config.json>           Render 9:16/4:5 Three.js cutaway from scene_config.json
  parse-issue --body-file <file> [--title "..."]  Import a GitHub Issue Form into products.json
`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
