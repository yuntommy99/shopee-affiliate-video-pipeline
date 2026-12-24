import crypto from 'node:crypto';
import type {
  ResearchBrief,
  ScriptVariation,
  StrategyPlan,
  SupervisorQaResult,
} from '../types/agents.js';
import type { PipelineConfig, ProductInput } from '../types/pipeline.js';
import {
  auditTextQualityAndCompliance,
  autoRepairText,
} from '../compliance/guardrails.js';
import { renderMalaysianHook } from './hookFormulas.js';

function buildBodyAndCta(
  product: ProductInput,
  brief: ResearchBrief,
  strategy: StrategyPlan,
  config: PipelineConfig,
  variationIndex: number
): { bodyLines: string[]; ctaLine: string; honestDisqualifier?: string } {
  const spec1 = product.specs[0] || brief.primaryBenefit;
  const spec2 = product.specs[1] || 'senang guna terus tanpa leceh';
  const objection = brief.topObjections[variationIndex % brief.topObjections.length] || '';

  const isShopeeIncluded = config.platforms.includes('shopee_video');
  const isTikTokOnly =
    config.platforms.includes('tiktok') && !config.platforms.includes('shopee_video');

  if (config.language === 'bm_santai') {
    const bodyLines = [
      variationIndex === 0
        ? `Tengok detail dia dekat-dekat: ${spec1}.`
        : variationIndex === 1
          ? `Ramai tanya: "${objection}" Jawapannya—${spec1}.`
          : `Paling best, ${spec1} dan ${spec2}.`,
      `Tambahan pula, ${spec2} — memang praktikal dengan harga ${product.price}.`,
    ];
    const honestDisqualifier = strategy.requiresHonestDisqualifier
      ? 'Nota jujur: kalau jarang guna, mungkin tak perlu—tapi kalau guna tiap hari, memang jimat banyak masa.'
      : undefined;
    const ctaLine = isTikTokOnly
      ? 'Nak cek detail & stok terkini? Tekan pautan kat profil / beg kuning sekarang!'
      : isShopeeIncluded
        ? 'Nak grab sebelum stok & baucar habis? Tekan Beg Oren kat bawah sekarang!'
        : 'Tekan pautan di caption sekarang sebelum stok habis!';
    return { bodyLines, ctaLine, honestDisqualifier };
  }

  if (config.language === 'manglish') {
    const bodyLines = [
      variationIndex === 1 && objection
        ? `Common question: "${objection}" Look closely—${spec1}.`
        : `Look at how neat this is: ${spec1}.`,
      `Plus, ${spec2}, super practical for ${product.price} lah.`,
    ];
    const honestDisqualifier = strategy.requiresHonestDisqualifier
      ? 'Honest note: skip if you barely use it, but for daily use the build is genuinely worth it.'
      : undefined;
    const ctaLine = isTikTokOnly
      ? 'Tap the yellow basket / profile link to check current stock!'
      : 'Tap the link below before vouchers and stock run out!';
    return { bodyLines, ctaLine, honestDisqualifier };
  }

  const bodyLines = [
    variationIndex === 1 && objection
      ? `Common question: "${objection}" Here is the proof: ${spec1}.`
      : `What stands out immediately: ${spec1}.`,
    `Combined with ${spec2}, it delivers strong value at ${product.price}.`,
  ];
  const honestDisqualifier = strategy.requiresHonestDisqualifier
    ? 'Honest caveat: if you only need this once a year, skip it—for regular use, it pays off quickly.'
    : undefined;
  const ctaLine = 'Tap the product link below to check stock and current vouchers.';
  return { bodyLines, ctaLine, honestDisqualifier };
}

function scoreVariation(v: ScriptVariation): number {
  let score = 100;
  for (const issue of v.qaIssues) {
    score -= issue.severity === 'BLOCKER' ? 40 : 10;
  }
  if (v.hookLine.length > 125) score -= 8;
  if (v.hookLine.length < 25) score -= 8;
  if (!v.commentCue.trim()) score -= 6;
  // Slight boost if repaired cleanly with zero remaining issues
  if (v.qaIssues.length === 0 && v.label === 'A') score += 2;
  return Math.max(0, Math.min(100, score));
}

/**
 * Generates 3 distinct A/B/C script variations, runs deterministic QA audits with up to 2
 * auto-repair passes per variation, and picks the Winning Variation.
 */
export function runSupervisorAbcQa(
  product: ProductInput,
  brief: ResearchBrief,
  strategy: StrategyPlan,
  config: PipelineConfig,
  runId = `run-${crypto.randomBytes(4).toString('hex')}`
): SupervisorQaResult {
  const labels: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
  const tiktokOnly =
    config.platforms.includes('tiktok') && !config.platforms.includes('shopee_video');
  const auditPlatform = tiktokOnly ? 'tiktok' : config.platforms[0];
  const auditSummary: string[] = [];

  const variations: ScriptVariation[] = labels.map((label, idx) => {
    const formula = strategy.abTestHookFormulas[idx];
    let hookLine = renderMalaysianHook(
      formula,
      config.language,
      product.title,
      brief.painScene,
      brief.primaryBenefit,
      idx
    );
    const built = buildBodyAndCta(product, brief, strategy, config, idx);
    let bodyLines = [...built.bodyLines];
    let ctaLine = built.ctaLine;
    let honestDisqualifier = built.honestDisqualifier;
    let commentCue = strategy.commentTrigger;

    let fullScript = [hookLine, ...bodyLines, honestDisqualifier, ctaLine, commentCue]
      .filter(Boolean)
      .join(' ');

    let qaIssues = auditTextQualityAndCompliance(fullScript, {
      platform: auditPlatform,
      containsMinors: product.containsMinors,
    });
    let repaired = false;

    // Up to 2 deterministic Supervisor QA repair retries
    for (let attempt = 0; attempt < 2 && qaIssues.length > 0; attempt++) {
      hookLine = autoRepairText(hookLine, auditPlatform);
      bodyLines = bodyLines.map((line) => autoRepairText(line, auditPlatform));
      ctaLine = autoRepairText(ctaLine, auditPlatform);
      commentCue = autoRepairText(commentCue, auditPlatform);
      if (honestDisqualifier) {
        honestDisqualifier = autoRepairText(honestDisqualifier, auditPlatform);
      }
      fullScript = [hookLine, ...bodyLines, honestDisqualifier, ctaLine, commentCue]
        .filter(Boolean)
        .join(' ');
      qaIssues = auditTextQualityAndCompliance(fullScript, {
        platform: auditPlatform,
        containsMinors: product.containsMinors,
      });
      repaired = true;
    }

    const variation: ScriptVariation = {
      label,
      hookFormula: formula,
      hookLine,
      bodyLines,
      ctaLine,
      commentCue,
      honestDisqualifier,
      fullScript,
      qaIssues,
      repaired,
      score: 0,
    };
    variation.score = scoreVariation(variation);

    if (qaIssues.length > 0) {
      for (const issue of qaIssues) {
        auditSummary.push(
          `[${issue.severity}] Var ${label} | ${issue.code} | ${issue.defect} | Fix: ${issue.fix}`
        );
      }
    } else {
      auditSummary.push(
        `[PASS] Var ${label} (${formula}) | score=${variation.score}/100${repaired ? ' (auto-repaired)' : ''}`
      );
    }

    return variation;
  });

  let winningVariationIndex = 0;
  for (let i = 1; i < variations.length; i++) {
    if (variations[i].score > variations[winningVariationIndex].score) {
      winningVariationIndex = i;
    }
  }

  const winner = variations[winningVariationIndex];
  const passed = !winner.qaIssues.some((i) => i.severity === 'BLOCKER');

  return {
    runId,
    variations,
    winningVariationIndex,
    winningLabel: winner.label,
    passed,
    auditSummary,
  };
}

export function formatAbcVariationsMarkdown(
  productTitle: string,
  brief: ResearchBrief,
  strategy: StrategyPlan,
  qa: SupervisorQaResult
): string {
  const lines: string[] = [];

  lines.push(`# A/B/C Script Variations & Strategy Brief: ${productTitle}`);
  lines.push('');
  lines.push(`- **Run ID:** \`${qa.runId}\``);
  lines.push(
    `- **MYR Price Tier:** \`${brief.priceTier}\` (${brief.parsedPriceMyr !== null ? `RM${brief.parsedPriceMyr.toFixed(2)}` : 'price unset'}) → Recommended **${strategy.recommendedDurationSec}s** (${strategy.recommendedBeats} beats)`
  );
  lines.push(`- **Awareness Stage:** \`${brief.awarenessStage}\` | **Ad Format:** \`${strategy.adFormat}\``);
  lines.push(`- **Recommended Malaysian Posting Slot:** ${strategy.mytPostingSlot}`);
  lines.push(`- **Winning Variation Selected by Supervisor QA:** **Variation ${qa.winningLabel}** (QA Status: ${qa.passed ? 'PASSED' : 'NEEDS REVIEW'})`);
  lines.push(`- **Creative Psychology:** ${strategy.psychologySummary}`);
  lines.push('');

  if (strategy.blockedHookFormulas.length > 0) {
    lines.push('## Safety-Blocked Hook Formulas');
    for (const b of strategy.blockedHookFormulas) {
      lines.push(`- \`${b.formula}\` — ${b.reason}`);
    }
    lines.push('');
  }

  lines.push('## Top Buyer Objections to Address');
  for (const obj of brief.topObjections) {
    lines.push(`- ${obj}`);
  }
  lines.push('');

  lines.push('## Supervisor QA Audit Log');
  for (const entry of qa.auditSummary) {
    lines.push(`- ${entry}`);
  }
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const v of qa.variations) {
    const badge = v.label === qa.winningLabel ? ' ⭐ WINNER' : '';
    lines.push(`## Variation ${v.label}${badge} — \`${v.hookFormula}\` (Score: ${v.score}/100)`);
    lines.push('');
    lines.push(`- **0–3s Hook:** "${v.hookLine}"`);
    v.bodyLines.forEach((b, i) => {
      lines.push(`- **Beat ${i + 2}:** "${b}"`);
    });
    if (v.honestDisqualifier) {
      lines.push(`- **Honest Disqualifier (High-Ticket Trust Builder):** "${v.honestDisqualifier}"`);
    }
    lines.push(`- **CTA:** "${v.ctaLine}"`);
    lines.push(`- **Engagement Comment Cue:** "${v.commentCue}"`);
    lines.push('');
    lines.push('**Full Spoken Script (Copy-Paste):**');
    lines.push('```text');
    lines.push(v.fullScript);
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n');
}
