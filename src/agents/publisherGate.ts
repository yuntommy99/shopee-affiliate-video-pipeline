import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  PreFlightGateCheck,
  PreFlightReport,
  ResearchBrief,
  StrategyPlan,
  SupervisorQaResult,
} from '../types/agents.js';
import type {
  CaptionsAndCopyOutput,
  StoryboardOutput,
} from '../types/pipeline.js';
import {
  auditTextQualityAndCompliance,
  hasAigcDisclosure,
} from '../compliance/guardrails.js';

const POSITIVE_MINOR_WORD_RE = /\b(child|children|kid|kids|toddler|baby|infant|boy|girl|budak|kanak-kanak|bayi)\b/i;

/**
 * Fail-Closed Pre-Flight Publisher Gate (PF-01 .. PF-05) adapted from Vanszs/Tiktok-Agentic-Video (MIT).
 * Exports a clean `publish_bundle/` (cover_title.txt, pinned_comment.txt, metadata.json, preflight_report.json)
 * when all hard BLOCKER checks pass, or writes `publish_bundle/BLOCKED.txt` on hard failure.
 */
export async function runPreFlightPublisherGate(params: {
  runId: string;
  outputDir: string;
  storyboard: StoryboardOutput;
  captions: CaptionsAndCopyOutput;
  brief: ResearchBrief;
  strategy: StrategyPlan;
  qa: SupervisorQaResult;
}): Promise<PreFlightReport> {
  const { runId, outputDir, storyboard, captions, brief, strategy, qa } = params;
  const bundleDir = path.join(outputDir, 'publish_bundle');
  await fs.mkdir(bundleDir, { recursive: true });

  const gates: PreFlightGateCheck[] = [];

  // PF-01: Minors / Kids Compliance Lock
  if (storyboard.compliance.minorsGuardrailApplied) {
    const badFormat =
      storyboard.effectiveConfig.nicheFormat === 'raya_fashion_realism' ||
      storyboard.effectiveConfig.nicheFormat === 'pure_ugc_demo';
    const leakedMinorPrompt = storyboard.scenes.some((s) =>
      POSITIVE_MINOR_WORD_RE.test(s.imageToVideoPrompt.split('[COMPLIANCE LOCK')[0])
    );
    const passed = !badFormat && !leakedMinorPrompt;
    gates.push({
      gateId: 'PF-01',
      name: 'Minors / Kids AI UGC Guardrail',
      passed,
      severity: 'BLOCKER',
      detail: passed
        ? 'Kids/Minors policy lock verified: zero realistic AI minor models in format or positive prompts.'
        : 'Detected un-sanitized minor reference or human-model format while Contains Minors flag is enabled.',
    });
  } else {
    gates.push({
      gateId: 'PF-01',
      name: 'Minors / Kids AI UGC Guardrail',
      passed: true,
      severity: 'WARNING',
      detail:
        storyboard.compliance.minorKeywordsDetected.length > 0
          ? `Non-kids mode active, though keywords (${storyboard.compliance.minorKeywordsDetected.join(', ')}) were seen — double-check if this is a kids item.`
          : 'Standard adult/product mode verified.',
    });
  }

  // PF-02: Zero Banned Medical / Absolute Guarantee / Counterfeit Claims
  const fullCorpus = [
    ...storyboard.scenes.map((s) => `${s.onScreenText} ${s.voiceoverLine}`),
    ...captions.platforms.map((p) => `${p.caption} ${p.pinnedComment}`),
  ].join('\n');
  const claimBlockers = auditTextQualityAndCompliance(fullCorpus).filter(
    (i) => i.severity === 'BLOCKER'
  );
  gates.push({
    gateId: 'PF-02',
    name: 'Banned Claims & Debug Leak Audit',
    passed: claimBlockers.length === 0,
    severity: 'BLOCKER',
    detail:
      claimBlockers.length === 0
        ? 'Zero prohibited medical cures, absolute 100% guarantees, counterfeit wording, or debug leaks.'
        : claimBlockers.map((b) => `${b.code}: ${b.defect}`).join(' | '),
  });

  // PF-03: Cross-Platform Hygiene (Zero Shopee / Beg Oren leaks in TikTok)
  const tiktokBlock = captions.platforms.find((p) => p.platform === 'tiktok');
  if (tiktokBlock) {
    const ttText = `${tiktokBlock.caption} ${tiktokBlock.pinnedComment} ${tiktokBlock.hashtags.join(' ')}`;
    const hasShopeeLeak = /\b(?:shopee|beg\s*oren|orange\s*bag)\b/i.test(ttText);
    gates.push({
      gateId: 'PF-03',
      name: 'Cross-Platform Hygiene (TikTok Cleanliness)',
      passed: !hasShopeeLeak,
      severity: 'BLOCKER',
      detail: !hasShopeeLeak
        ? 'TikTok copy & hashtags verified clean (zero Shopee / Beg Oren mentions).'
        : 'Shopee / Beg Oren mention leaked into TikTok caption or hashtags.',
    });
  } else {
    gates.push({
      gateId: 'PF-03',
      name: 'Cross-Platform Hygiene (TikTok Cleanliness)',
      passed: true,
      severity: 'WARNING',
      detail: 'TikTok output not selected for this run.',
    });
  }

  // PF-04: AIGC & Affiliate Disclosure Present for Shopee Video
  const shopeeEnabled = storyboard.effectiveConfig.platforms.includes('shopee_video');
  const disclosureText = [
    ...captions.shopeeAiDisclosureChecklist,
    ...captions.platforms.flatMap((p) => p.complianceNotes),
  ].join('\n');
  const hasAigc = !shopeeEnabled || hasAigcDisclosure(disclosureText);
  gates.push({
    gateId: 'PF-04',
    name: 'Shopee Video AI-Disclosure Reminder',
    passed: hasAigc,
    severity: 'BLOCKER',
    detail: hasAigc
      ? 'Mandatory Shopee Video AI-Generated Content disclosure checklist verified.'
      : 'Missing mandatory Shopee Video AI-Generated Content disclosure checklist.',
  });

  // PF-05: Storyboard Completeness & Reference Photo Anchoring
  const hasScenes = storyboard.scenes.length >= 3;
  const refCount = storyboard.product.referenceImages.length;
  gates.push({
    gateId: 'PF-05',
    name: 'Storyboard & Reference Image Anchoring',
    passed: hasScenes,
    severity: hasScenes ? 'WARNING' : 'BLOCKER',
    detail: hasScenes
      ? refCount > 0
        ? `Ready: ${storyboard.scenes.length} scenes anchored to ${refCount} product reference photo(s).`
        : `${storyboard.scenes.length} scenes ready (tip: attach seller photos in inputs/${storyboard.productSlug}/ for tighter visual anchoring).`
      : 'Storyboard has fewer than 3 scenes.',
  });

  const hardFailures = gates.filter((g) => !g.passed && g.severity === 'BLOCKER');
  const passed = hardFailures.length === 0;
  const blockedReason = passed
    ? undefined
    : hardFailures.map((f) => `${f.gateId} (${f.name}): ${f.detail}`).join('\n');

  const report: PreFlightReport = {
    runId,
    passed,
    blockedReason,
    gates,
    exportedBundleDir: bundleDir,
  };

  await fs.writeFile(
    path.join(bundleDir, 'preflight_report.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );

  const blockedTxtPath = path.join(bundleDir, 'BLOCKED.txt');
  if (!passed) {
    await fs.writeFile(
      blockedTxtPath,
      [
        'PUBLISH BUNDLE BLOCKED (FAIL-CLOSED PRE-FLIGHT GATE)',
        `Run ID: ${runId}`,
        `Product: ${storyboard.product.title}`,
        '',
        'Fix the following BLOCKER issue(s) before publishing:',
        blockedReason || '',
        '',
      ].join('\n'),
      'utf8'
    );
    return report;
  }

  // Remove stale BLOCKED.txt if previously failed
  await fs.rm(blockedTxtPath, { force: true });

  const primaryPlatform = captions.platforms[0];
  const coverTitle =
    storyboard.scenes[0]?.onScreenText ||
    primaryPlatform?.hookTitle ||
    storyboard.product.title.slice(0, 48);

  const pinnedComments = captions.platforms
    .map((p) => `[${p.platform.toUpperCase()}]\n${p.pinnedComment}`)
    .join('\n\n');

  await fs.writeFile(path.join(bundleDir, 'cover_title.txt'), `${coverTitle}\n`, 'utf8');
  await fs.writeFile(path.join(bundleDir, 'pinned_comment.txt'), `${pinnedComments}\n`, 'utf8');
  await fs.writeFile(
    path.join(bundleDir, 'metadata.json'),
    JSON.stringify(
      {
        runId,
        productSlug: storyboard.productSlug,
        productTitle: storyboard.product.title,
        price: storyboard.product.price,
        shopeeUrl: storyboard.product.shopeeUrl,
        priceTier: brief.priceTier,
        awarenessStage: brief.awarenessStage,
        adFormat: strategy.adFormat,
        winningVariation: qa.winningLabel,
        recommendedMytPostingSlot: strategy.mytPostingSlot,
        platforms: captions.platforms.map((p) => p.platform),
        containsMinorsGuardrail: storyboard.compliance.minorsGuardrailApplied,
        shopeeAiDisclosureRequired: storyboard.compliance.shopeeAiDisclosureRequired,
        generatedAt: storyboard.generatedAt,
      },
      null,
      2
    ),
    'utf8'
  );

  return report;
}
