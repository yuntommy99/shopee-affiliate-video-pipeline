import type {
  AdFormat,
  HookFormula,
  ResearchBrief,
  StrategyPlan,
} from '../types/agents.js';
import type { PipelineConfig } from '../types/pipeline.js';

/**
 * Strategist Agent adapted from Vanszs/Tiktok-Agentic-Video (MIT)
 * and localized for Malaysia (MYR Price Tiers + MYT peak posting slots).
 */
export function runStrategistAgent(
  brief: ResearchBrief,
  config: PipelineConfig
): StrategyPlan {
  const blockedHookFormulas: Array<{ formula: HookFormula; reason: string }> = [];

  if (!brief.hasSocialProofEvidence) {
    blockedHookFormulas.push({
      formula: 'social_proof',
      reason: 'Blocked: no verified sold count / rating evidence provided (prevents fake social-proof claims).',
    });
  }

  if (brief.isSensitiveOrKidsCategory) {
    blockedHookFormulas.push({
      formula: 'before_after',
      reason: 'Blocked: before/after framing disabled on kids or sensitive beauty/health categories for policy safety.',
    });
  }

  const blockedSet = new Set(blockedHookFormulas.map((b) => b.formula));

  // Duration & beat profile from MYR PriceTier (or user explicit pacing override)
  let recommendedDurationSec: 15 | 28 | 45 = 28;
  let recommendedBeats = 4;
  let psychologySummary = 'Hook -> Problem -> Proof -> Value -> CTA';

  if (brief.priceTier === 'impulse') {
    recommendedDurationSec = 15;
    recommendedBeats = 4;
    psychologySummary = 'Impulse MYR (<= RM25): instant visual proof, price anchor, low-friction try.';
  } else if (brief.priceTier === 'mid') {
    recommendedDurationSec = 28;
    recommendedBeats = 4;
    psychologySummary = 'Mid-Tier MYR (RM25–RM80): relatable pain -> 3D/macro proof -> easy-use demo -> CTA.';
  } else if (brief.priceTier === 'consideration') {
    recommendedDurationSec = 28;
    recommendedBeats = 4;
    psychologySummary = 'Consideration MYR (RM80–RM250): crush top buyer objection + material/spec proof.';
  } else {
    recommendedDurationSec = 45;
    recommendedBeats = 5;
    psychologySummary = 'High-Ticket MYR (> RM250): spec contrast, durability proof, honest disqualifier, soft CTA.';
  }

  // Map user's hookStyle + format into safe primary + 3 A/B/C hook formulas
  const preferredPrimary: HookFormula =
    config.hookStyle === 'curiosity_myth_bust'
      ? 'curiosity_gap'
      : config.hookStyle === 'direct_visual_proof'
        ? 'bold_statement'
        : config.hookStyle === 'raya_urgency'
          ? 'pattern_interrupt'
          : 'negative_hook';

  const safeCandidates: HookFormula[] = (
    [
      preferredPrimary,
      'curiosity_gap',
      'pattern_interrupt',
      'bold_statement',
      'negative_hook',
      'social_proof',
      'before_after',
    ] as HookFormula[]
  ).filter((f, idx, arr) => !blockedSet.has(f) && arr.indexOf(f) === idx);

  const abTestHookFormulas: [HookFormula, HookFormula, HookFormula] = [
    safeCandidates[0] || 'bold_statement',
    safeCandidates[1] || 'curiosity_gap',
    safeCandidates[2] || 'pattern_interrupt',
  ];

  // Pick AdFormat
  let adFormat: AdFormat = 'problem_demo';
  if (config.nicheFormat === 'kids_compliant_showcase') {
    adFormat = 'asmr_macro';
  } else if (config.hookStyle === 'curiosity_myth_bust') {
    adFormat = 'myth_bust';
  } else if (config.nicheFormat === 'pure_ugc_demo') {
    adFormat = 'pov';
  } else if (brief.priceTier === 'high_ticket') {
    adFormat = 'comparison';
  }

  // Malaysian MYT Peak Posting Slots (adapted from WIB -> MYT)
  const mytPostingSlot =
    brief.productArchetype === 'malaysian_apparel_raya'
      ? '8:30 PM MYT (Prime Evening Scroll / Buka-Malam Window)'
      : brief.productArchetype === 'school_organization_label'
        ? '9:00 PM MYT (Parents Evening Prep Window) or 12:30 PM MYT (Lunch Break)'
        : brief.priceTier === 'impulse'
          ? '12:30 PM MYT (Lunch Scroll) or 8:00 PM MYT (Prime Impulse Window)'
          : '8:30 PM – 9:30 PM MYT (High-Intent Evening Review Window)';

  const commentTrigger =
    config.language === 'bm_santai'
      ? brief.productArchetype === 'school_organization_label'
        ? 'Korang dah label barang sekolah anak belum? Komen "DAH" atau "BELUM" kat bawah!'
        : brief.productArchetype === 'malaysian_apparel_raya'
          ? 'Korang team warna pastel atau bold tahun ni? Komen warna pilihan kat bawah!'
          : 'Korang pernah hadap masalah sama kat rumah? Komen kat bawah!'
      : config.language === 'manglish'
        ? 'Have you tried something like this before? Drop your thoughts in the comments!'
        : 'Would you use this in your daily routine? Tell us in the comments!';

  return {
    priceTier: brief.priceTier,
    awarenessStage: brief.awarenessStage,
    recommendedDurationSec,
    recommendedBeats,
    adFormat,
    primaryHookFormula: abTestHookFormulas[0],
    abTestHookFormulas,
    blockedHookFormulas,
    mytPostingSlot,
    commentTrigger,
    requiresHonestDisqualifier: brief.priceTier === 'high_ticket',
    psychologySummary,
  };
}
