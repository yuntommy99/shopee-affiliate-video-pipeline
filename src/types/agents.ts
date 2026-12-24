export type PriceTier = 'impulse' | 'mid' | 'consideration' | 'high_ticket';

export type AwarenessStage =
  | 'unaware'
  | 'problem_aware'
  | 'solution_aware'
  | 'product_aware'
  | 'most_aware';

export type AdFormat =
  | 'problem_demo'
  | 'pov'
  | 'myth_bust'
  | 'asmr_macro'
  | 'comparison';

export type HookFormula =
  | 'bold_statement'
  | 'curiosity_gap'
  | 'social_proof'
  | 'pattern_interrupt'
  | 'negative_hook'
  | 'before_after';

export type QaSeverity = 'BLOCKER' | 'WARNING';

export interface QaAuditIssue {
  code: string;
  severity: QaSeverity;
  defect: string;
  fix: string;
}

export interface ResearchBrief {
  parsedPriceMyr: number | null;
  priceTier: PriceTier;
  awarenessStage: AwarenessStage;
  productArchetype: string;
  painScene: string;
  primaryBenefit: string;
  topObjections: string[];
  hasSocialProofEvidence: boolean;
  isSensitiveOrKidsCategory: boolean;
}

export interface StrategyPlan {
  priceTier: PriceTier;
  awarenessStage: AwarenessStage;
  recommendedDurationSec: 15 | 28 | 45;
  recommendedBeats: number;
  adFormat: AdFormat;
  primaryHookFormula: HookFormula;
  abTestHookFormulas: [HookFormula, HookFormula, HookFormula];
  blockedHookFormulas: Array<{ formula: HookFormula; reason: string }>;
  mytPostingSlot: string;
  commentTrigger: string;
  requiresHonestDisqualifier: boolean;
  psychologySummary: string;
}

export interface ScriptVariation {
  label: 'A' | 'B' | 'C';
  hookFormula: HookFormula;
  hookLine: string;
  bodyLines: string[];
  ctaLine: string;
  commentCue: string;
  honestDisqualifier?: string;
  fullScript: string;
  qaIssues: QaAuditIssue[];
  repaired: boolean;
  score: number;
}

export interface SupervisorQaResult {
  runId: string;
  variations: ScriptVariation[];
  winningVariationIndex: number;
  winningLabel: 'A' | 'B' | 'C';
  passed: boolean;
  auditSummary: string[];
}

export interface PreFlightGateCheck {
  gateId: 'PF-01' | 'PF-02' | 'PF-03' | 'PF-04' | 'PF-05';
  name: string;
  passed: boolean;
  severity: QaSeverity;
  detail: string;
}

export interface PreFlightReport {
  runId: string;
  passed: boolean;
  blockedReason?: string;
  gates: PreFlightGateCheck[];
  exportedBundleDir: string;
}

export interface RunCostRecord {
  date: string;
  runId: string;
  slug: string;
  generatorMode: 'gemini' | 'offline_template';
  geminiUsd: number;
  veoUsd: number;
  ttsUsd: number;
  totalUsd: number;
  videosGenerated: number;
}
