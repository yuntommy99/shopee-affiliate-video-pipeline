import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import {
  PipelineConfigSchema,
  ProductInputSchema,
  slugifyProduct,
  type PipelineConfig,
  type PipelineRunResult,
  type ProductInput,
  type ReferenceImage,
} from '../types/pipeline.js';
import { enrichProductInput } from '../intake/shopeeParser.js';
import {
  cleanHashtags,
  enforceComplianceOnConfig,
} from '../compliance/guardrails.js';
import { runResearcherAgent } from '../agents/researcher.js';
import { runStrategistAgent } from '../agents/strategist.js';
import {
  formatAbcVariationsMarkdown,
  runSupervisorAbcQa,
} from '../agents/supervisorQa.js';
import { runPreFlightPublisherGate } from '../agents/publisherGate.js';
import { DedupStore } from '../state/dedupStore.js';
import { CostLedger } from '../state/costLedger.js';
import { generateProductionPack } from '../generators/geminiClient.js';
import {
  formatCaptionsMarkdown,
  formatVideoPromptsMarkdown,
} from '../generators/promptPackBuilder.js';
import { generateAutomatedVideoClips } from '../generators/veoClient.js';
import { generateVoiceoverAndSubtitles } from '../generators/ttsGenerator.js';
import { renderThreeDCutaway } from '../renderer3d/renderHeadless.js';
import { buildAndRunStitchScript } from '../media/ffmpegStitcher.js';
import { ShopeeVideoApiDraftStub } from '../platforms/shopeeVideoStub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '../..');

export interface RunPipelineOptions {
  slug?: string;
  product: ProductInput;
  config: PipelineConfig;
  allowNetworkMetadataFetch?: boolean;
  skipHeavyRender?: boolean;
  ignoreCooldown?: boolean;
}

async function discoverInputImages(
  slug: string,
  explicitImages: ReferenceImage[]
): Promise<ReferenceImage[]> {
  const result: ReferenceImage[] = [];
  const seen = new Set<string>();

  for (const img of explicitImages) {
    const resolved = path.isAbsolute(img.path)
      ? img.path
      : path.resolve(PROJECT_ROOT, img.path);
    if (existsSync(resolved) && !seen.has(resolved)) {
      seen.add(resolved);
      result.push({ ...img, path: resolved });
    }
  }

  const inputDir = path.join(PROJECT_ROOT, 'inputs', slug);
  if (existsSync(inputDir)) {
    const entries = await fs.readdir(inputDir);
    for (const file of entries.sort()) {
      if (!/\.(png|jpe?g|webp)$/i.test(file)) continue;
      const fullPath = path.join(inputDir, file);
      if (seen.has(fullPath)) continue;
      seen.add(fullPath);

      const lower = file.toLowerCase();
      const role: ReferenceImage['role'] = lower.includes('back')
        ? 'back'
        : lower.includes('fabric') || lower.includes('detail') || lower.includes('close')
          ? 'closeup_material'
          : lower.includes('layer')
            ? 'layers'
            : lower.includes('pack') || lower.includes('box')
              ? 'packaging'
              : 'front';

      result.push({
        path: fullPath,
        label: file,
        role,
      });
    }
  }

  return result;
}

export async function runSinglePipeline(
  options: RunPipelineOptions
): Promise<PipelineRunResult> {
  const runId = `run-${crypto.randomBytes(4).toString('hex')}`;
  const logs: string[] = [`[Supervisor] Initialized ${runId}`];

  const parsedProduct = ProductInputSchema.parse(options.product);
  const parsedConfig = PipelineConfigSchema.parse(options.config);

  // 1. Intake enrichment via Shopee URL + Smart Paste + manual fields
  const { enriched, parseNotes } = await enrichProductInput(parsedProduct, {
    allowNetworkFetch: options.allowNetworkMetadataFetch ?? false,
  });
  logs.push(...parseNotes);

  const slug = options.slug?.trim() || slugifyProduct(enriched.title);
  const referenceImages = await discoverInputImages(slug, enriched.referenceImages);
  const productWithImages: ProductInput = {
    ...enriched,
    referenceImages,
  };
  logs.push(
    `[Intake] Product "${productWithImages.title}" -> slug "${slug}" (${referenceImages.length} reference photo(s)).`
  );

  // 2. Cooldown dedup check & monthly budget check
  const dedup = new DedupStore(PROJECT_ROOT);
  await dedup.load();
  const dedupKey = productWithImages.shopeeUrl || slug;
  const cooldown = dedup.canUseProduct(dedupKey);
  if (!cooldown.allowed && !options.ignoreCooldown) {
    logs.push(
      `[Dedup] Product "${slug}" is on cooldown (${cooldown.daysRemaining} day(s) remaining since ${cooldown.lastUsedAt}). Pass force: true or ignoreCooldown to override.`
    );
  }

  const costLedger = new CostLedger(PROJECT_ROOT);
  const monthlyBefore = await costLedger.getMonthlySummary();
  if (monthlyBefore.budgetExceeded) {
    logs.push(
      `[Budget] Monthly API budget ($${monthlyBefore.budgetUsd}) reached ($${monthlyBefore.totalUsd} spent) — heavy paid video generation will be skipped.`
    );
  }

  // 3. Compliance guardrails (Minors lock + Affiliate policy checks)
  const { effectiveConfig, report: compliance } = enforceComplianceOnConfig(
    productWithImages,
    parsedConfig
  );
  if (compliance.overridesApplied.length > 0) {
    logs.push(...compliance.overridesApplied.map((o) => `[Compliance] ${o}`));
  }
  if (compliance.policyWarnings.length > 0) {
    logs.push(...compliance.policyWarnings.map((w) => `[Warning] ${w}`));
  }

  // 4. Multi-Agent Research -> Strategy -> A/B/C Script Variations + Supervisor QA
  const researchBrief = runResearcherAgent(productWithImages);
  const strategyPlan = runStrategistAgent(researchBrief, effectiveConfig);
  const qaResult = runSupervisorAbcQa(
    productWithImages,
    researchBrief,
    strategyPlan,
    effectiveConfig,
    runId
  );
  logs.push(
    `[Researcher] MYR PriceTier=${researchBrief.priceTier} (${researchBrief.parsedPriceMyr !== null ? `RM${researchBrief.parsedPriceMyr}` : 'n/a'}), Awareness=${researchBrief.awarenessStage}, Archetype=${researchBrief.productArchetype}`
  );
  logs.push(
    `[Strategist] Recommended ${strategyPlan.recommendedDurationSec}s (${strategyPlan.adFormat}), MYT Slot="${strategyPlan.mytPostingSlot}", Hooks=[${strategyPlan.abTestHookFormulas.join(', ')}]`
  );
  logs.push(
    `[Supervisor QA] Selected Winning Variation ${qaResult.winningLabel} (passed=${qaResult.passed})`
  );

  // 5. Prepare output folder structure (/output/<product_slug>/ & media/)
  const outputDir = path.join(PROJECT_ROOT, 'output', slug);
  const mediaDir = path.join(outputDir, 'media');
  await fs.mkdir(mediaDir, { recursive: true });

  // 6. Generate Storyboard, Image-Anchored Prompts, Scene Config, and Multi-Platform Copy
  const { storyboard, sceneConfig, captions } = await generateProductionPack(
    productWithImages,
    effectiveConfig,
    compliance,
    slug,
    logs
  );

  // Apply winning variation hook & clean spam hashtags across platforms
  const winningVar = qaResult.variations[qaResult.winningVariationIndex];
  if (winningVar && storyboard.scenes[0]) {
    storyboard.scenes[0].voiceoverLine = winningVar.hookLine;
  }
  for (const block of captions.platforms) {
    block.hashtags = cleanHashtags(block.hashtags, block.platform);
  }

  const storyboardJsonPath = path.join(outputDir, 'storyboard.json');
  const videoPromptsMdPath = path.join(outputDir, 'video_prompts.md');
  const captionsAndCopyMdPath = path.join(outputDir, 'captions_and_copy.md');
  const variationsAbTestMdPath = path.join(outputDir, 'variations_ab_test.md');
  let sceneConfigJsonPath: string | undefined;

  await fs.writeFile(storyboardJsonPath, JSON.stringify(storyboard, null, 2), 'utf8');
  await fs.writeFile(videoPromptsMdPath, formatVideoPromptsMarkdown(storyboard), 'utf8');
  await fs.writeFile(captionsAndCopyMdPath, formatCaptionsMarkdown(captions), 'utf8');
  await fs.writeFile(
    variationsAbTestMdPath,
    formatAbcVariationsMarkdown(productWithImages.title, researchBrief, strategyPlan, qaResult),
    'utf8'
  );

  if (sceneConfig) {
    sceneConfigJsonPath = path.join(outputDir, 'scene_config.json');
    await fs.writeFile(sceneConfigJsonPath, JSON.stringify(sceneConfig, null, 2), 'utf8');
    logs.push('Generated Three.js scene_config.json.');
  }

  // 7. Fail-Closed Pre-Flight Publisher Gate (PF-01 .. PF-05)
  const preflight = await runPreFlightPublisherGate({
    runId,
    outputDir,
    storyboard,
    captions,
    brief: researchBrief,
    strategy: strategyPlan,
    qa: qaResult,
  });
  logs.push(
    preflight.passed
      ? `[Publisher Gate] ALL PF-01..PF-05 gates PASSED -> exported publish_bundle/`
      : `[Publisher Gate] BLOCKED (fail-closed): ${preflight.blockedReason}`
  );

  // 8. Optional Three.js 3D Auto-Render (only if preflight passed & render enabled)
  let rendered3dVideo: string | undefined;
  const shouldRender3D =
    preflight.passed &&
    !options.skipHeavyRender &&
    Boolean(sceneConfig) &&
    (effectiveConfig.generationEngine === 'threejs_auto_render' ||
      effectiveConfig.generationEngine === 'automated_api');

  if (shouldRender3D && sceneConfig) {
    const textureDirs = Array.from(
      new Set([
        path.join(PROJECT_ROOT, 'inputs', slug),
        ...referenceImages.map((img) => path.dirname(img.path)),
      ])
    );
    rendered3dVideo = await renderThreeDCutaway(sceneConfig, mediaDir, textureDirs, logs);
  }

  // 9. Optional Automated AI Video Generation (Veo / Pluggable Provider — blocked if budget exceeded or preflight failed)
  let veoVideos: string[] = [];
  if (
    preflight.passed &&
    !monthlyBefore.budgetExceeded &&
    !options.skipHeavyRender &&
    effectiveConfig.generationEngine === 'automated_api'
  ) {
    veoVideos = await generateAutomatedVideoClips(storyboard, mediaDir, logs);
  }

  // 10. Timed Subtitles (SRT + Styled ASS) + Optional Neural Voiceover MP3
  const { subtitlesSrt, subtitlesAss, voiceoverMp3 } = await generateVoiceoverAndSubtitles(
    storyboard,
    mediaDir,
    logs
  );

  // 11. FFmpeg Stitch Script (-14 LUFS + ASS captions) + Optional Final 9:16 / 4:5 MP4 Assembly
  const allClips = [
    ...(rendered3dVideo ? [rendered3dVideo] : []),
    ...veoVideos,
  ];
  const { stitchScriptSh, finalVideoPath } = await buildAndRunStitchScript({
    storyboard,
    mediaDir,
    clipPaths: allClips,
    voiceoverMp3,
    subtitlesSrt,
    subtitlesAss,
    logs,
  });

  // 12. Optional Shopee Open Platform Video API Draft Stub (never runs if preflight failed)
  let shopeeDraftResult: PipelineRunResult['shopeeDraftResult'];
  if (effectiveConfig.postingMode === 'shopee_api_draft_stub') {
    if (!preflight.passed) {
      shopeeDraftResult = {
        enabled: false,
        status: 'blocked_by_preflight',
        message: 'Skipped Shopee API Draft Stub because Pre-Flight Gate failed (fail-closed).',
      };
    } else {
      const stub = new ShopeeVideoApiDraftStub();
      const res = await stub.prepareDraftSubmission(
        storyboard,
        finalVideoPath || rendered3dVideo || veoVideos[0]
      );
      shopeeDraftResult = {
        enabled: res.enabled,
        status: res.status,
        message: res.message,
      };
    }
    logs.push(`[Shopee API Stub] ${shopeeDraftResult.message}`);
  }

  // 13. Record dedup cooldown & append cost ledger entry
  dedup.recordProduct(dedupKey, runId);
  await dedup.save();

  const costRecord = CostLedger.estimateRunCost({
    runId,
    slug,
    generatorMode: storyboard.generatorMode,
    veoClipsCount: veoVideos.length,
  });
  await costLedger.appendRun(costRecord);
  logs.push(`[Cost Ledger] Recorded run cost: $${costRecord.totalUsd.toFixed(4)} (${storyboard.generatorMode}).`);

  const result: PipelineRunResult = {
    runId,
    slug,
    outputDir,
    generatorMode: storyboard.generatorMode,
    files: {
      storyboardJson: storyboardJsonPath,
      videoPromptsMd: videoPromptsMdPath,
      sceneConfigJson: sceneConfigJsonPath,
      captionsAndCopyMd: captionsAndCopyMdPath,
      variationsAbTestMd: variationsAbTestMdPath,
      publishBundleDir: preflight.exportedBundleDir,
      rendered3dVideo,
      veoVideos,
      voiceoverMp3,
      subtitlesSrt,
      subtitlesAss,
      stitchScriptSh,
      finalStitchedVideo: finalVideoPath,
    },
    shopeeDraftResult,
    preflightPassed: preflight.passed,
    winningVariation: qaResult.winningLabel,
    estimatedCostUsd: costRecord.totalUsd,
    compliance,
    logs,
  };

  await fs.writeFile(
    path.join(outputDir, 'run_summary.json'),
    JSON.stringify(result, null, 2),
    'utf8'
  );

  return result;
}
