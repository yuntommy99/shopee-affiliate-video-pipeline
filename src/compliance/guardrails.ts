import type {
  ComplianceReport,
  PipelineConfig,
  ProductInput,
  TargetPlatform,
} from '../types/pipeline.js';
import type { QaAuditIssue } from '../types/agents.js';

const MINOR_KEYWORDS = [
  'budak',
  'kanak-kanak',
  'kanak kanak',
  'anak',
  'bayi',
  'baby',
  'newborn',
  'toddler',
  'kids',
  'kid ',
  'children',
  'child',
  'infant',
  'junior',
  'sekolah rendah',
  'baju budak',
  'mainan budak',
  'stroller',
  'diaper',
  'lampin',
];

/**
 * Deterministic affiliate compliance patterns adapted for Shopee Video MY & TikTok Shop MY.
 * Includes Malaysian BM, Indonesian-overlap, and English prohibited medical/guarantee claims.
 */
const RISKY_CLAIM_RULES: Array<{ code: string; pattern: RegExp; severity: 'BLOCKER' | 'WARNING'; reason: string; fix: string }> = [
  {
    code: 'BANNED_MEDICAL_CLAIM',
    pattern: /\b(sembuh(?:kan)?\s+(?:kanser|cancer|kencing manis|diabetes|darah tinggi)|menyembuhkan|mengobati|sembuh total|hilangkan penyakit|pengganti obat|cure[sd]?\s+(?:cancer|diabetes)|miracle\s+cure)\b/i,
    severity: 'BLOCKER',
    reason: 'Prohibited medical cure/treatment claim detected.',
    fix: 'Replace with everyday comfort or personal-use wording ("membantu", "rasa lebih selesa").',
  },
  {
    code: 'BANNED_ABSOLUTE_GUARANTEE',
    pattern: /\b(100%\s*(?:berkesan|efektif|ampuh|confirm|guaranteed|original|ori|aman|putih)|confirm\s+(?:kurus|putih)|putih\s+dalam\s+\d+\s+hari|jerawat\s+hilang\s+dalam\s+\d+\s+hari|dijamin\s+(?:sembuh|berkesan)|pasti\s+berhasil|jaminan\s+100%|tanpa\s+efek\s+samping)\b/i,
    severity: 'BLOCKER',
    reason: 'Absolute/exaggerated guarantee claim may trigger affiliate moderation.',
    fix: 'Use honest, verifiable specs and personal-experience framing instead of absolute guarantees.',
  },
  {
    code: 'BANNED_COUNTERFEIT_WORDING',
    pattern: /\b(original\s+reject|ori\s+reject|gred\s+aaa|copy\s+ori|diskon\s+palsu)\b/i,
    severity: 'BLOCKER',
    reason: 'Counterfeit or misleading discount wording violates Shopee & TikTok policies.',
    fix: 'Remove counterfeit/grade wording and only describe authentic listing details.',
  },
  {
    code: 'UNVERIFIED_SUPERLATIVE',
    pattern: /\b(nomor\s*1\s+di\s+(?:malaysia|indonesia)|no\.?\s*1\s+di\s+malaysia|terbukti\s+klinis|dermatologist\s+recommended)\b/i,
    severity: 'WARNING',
    reason: 'Unverified superlative or clinical endorsement claim detected.',
    fix: 'Cite only verifiable features visible on the product listing.',
  },
];

const MINOR_HUMAN_REGEX =
  /\b(child|children|kid|kids|toddler|baby|infant|boy|girl|budak|kanak-kanak|bayi|young model|child model)\b/gi;

const DEBUG_LABEL_REGEX =
  /\b(CURIOSITY GAP|PATTERN INTERRUPT|BOLD STATEMENT|NEGATIVE HOOK|SOCIAL PROOF|BEFORE AFTER)\b/gi;

const WEAK_SPAM_HASHTAG_REGEX =
  /(?<!\w)#(?:fypシ|foryoupage|foryou|fyp)(?=[\s,.;:!?]|$)/gi;

const AIGC_MARKER_REGEX =
  /\b(ai[- ]generated|kandungan dijana ai|dibantu ai|dihasilkan ai|aigc)\b/i;

export function detectMinorKeywords(product: ProductInput): string[] {
  const haystack = `${product.title} ${product.specs.join(' ')} ${product.rawPasteText}`.toLowerCase();
  const matched = new Set<string>();
  for (const kw of MINOR_KEYWORDS) {
    const trimmed = kw.trim();
    const re = new RegExp(`\\b${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(haystack)) {
      matched.add(trimmed);
    }
  }
  return Array.from(matched);
}

export function detectRiskyClaims(text: string): string[] {
  const warnings: string[] = [];
  for (const rule of RISKY_CLAIM_RULES) {
    if (rule.pattern.test(text)) {
      warnings.push(`${rule.reason} (${rule.fix})`);
    }
  }
  return warnings;
}

export function findDuplicateWords(text: string): string[] {
  const matches: string[] = [];
  let prevNorm = '';
  let prevRaw = '';
  for (const raw of text.split(/\s+/)) {
    // Allow intentional Malay hyphenated reduplication like "kanak-kanak", "mak-mak", "betul-betul"
    if (raw.includes('-')) {
      prevNorm = '';
      prevRaw = '';
      continue;
    }
    const norm = raw.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
    if (!norm) continue;
    if (prevNorm && norm === prevNorm && !/^\d+$/.test(norm) && norm.length > 1) {
      matches.push(`${prevRaw} ${raw}`.trim());
    }
    prevNorm = norm;
    prevRaw = raw;
  }
  return matches;
}

/**
 * Deterministic script & caption QA audit adapted from Vanszs/Tiktok-Agentic-Video.
 */
export function auditTextQualityAndCompliance(
  text: string,
  options: {
    platform?: TargetPlatform;
    containsMinors?: boolean;
    hashtags?: string[];
    checkCaptionBounds?: boolean;
  } = {}
): QaAuditIssue[] {
  const issues: QaAuditIssue[] = [];

  for (const rule of RISKY_CLAIM_RULES) {
    if (rule.pattern.test(text)) {
      issues.push({
        code: rule.code,
        severity: rule.severity,
        defect: rule.reason,
        fix: rule.fix,
      });
    }
  }

  if (DEBUG_LABEL_REGEX.test(text)) {
    issues.push({
      code: 'DEBUG_LABEL_LEAK',
      severity: 'BLOCKER',
      defect: 'Internal hook formula label leaked into user-facing script/caption.',
      fix: 'Strip internal strategy/formula labels before export.',
    });
  }

  const dupes = findDuplicateWords(text);
  if (dupes.length > 0) {
    issues.push({
      code: 'DUPLICATE_WORDS',
      severity: 'WARNING',
      defect: `Consecutive repeated words detected: ${dupes.join(', ')}`,
      fix: 'Collapse repeated words for natural voiceover pacing.',
    });
  }

  if (options.platform === 'tiktok') {
    if (/\b(?:shopee|beg\s*oren|orange\s*bag)\b/i.test(text)) {
      issues.push({
        code: 'CROSS_PLATFORM_SHOPEE_IN_TIKTOK',
        severity: 'BLOCKER',
        defect: 'Shopee / Beg Oren mention found inside TikTok copy.',
        fix: 'Strip Shopee and replace Beg Oren with TikTok-safe wording (pautan profil / beg kuning).',
      });
    }
  }

  const tagCorpus = `${text} ${(options.hashtags || []).join(' ')}`;
  if (WEAK_SPAM_HASHTAG_REGEX.test(tagCorpus)) {
    issues.push({
      code: 'WEAK_GENERIC_HASHTAG',
      severity: 'WARNING',
      defect: 'Generic spam hashtag (#fyp / #foryou / #foryoupage) detected — hurts niche discovery.',
      fix: 'Replace with specific Malaysian niche + product hashtags.',
    });
  }

  if (options.checkCaptionBounds) {
    const cleanLen = text.trim().length;
    if (cleanLen < 120) {
      issues.push({
        code: 'CAPTION_TOO_SHORT',
        severity: 'WARNING',
        defect: `Caption length (${cleanLen} chars) is below the 150-300 char SEO sweet spot.`,
        fix: 'Add 1-2 concise product specs and a clear comment trigger.',
      });
    } else if (cleanLen > 480) {
      issues.push({
        code: 'CAPTION_TOO_LONG',
        severity: 'WARNING',
        defect: `Caption length (${cleanLen} chars) is long — front-load key hook within first 90 chars.`,
        fix: 'Tighten copy to keep the main hook above the fold.',
      });
    }
  }

  return issues;
}

/**
 * Auto-repairs deterministic text defects (banned absolute words, duplicate words, debug label leaks,
 * weak #fyp hashtags, and cross-platform Shopee mentions on TikTok).
 */
export function autoRepairText(text: string, platform?: TargetPlatform): string {
  let out = text
    .replace(DEBUG_LABEL_REGEX, '')
    .replace(/\b100%\s*(?:berkesan|efektif|ampuh|guaranteed|confirm)\b/gi, 'memang praktikal')
    .replace(/\bdijamin\s+sembuh\b/gi, 'membantu memberi keselesaan')
    .replace(/\bpasti\s+berhasil\b/gi, 'sangat membantu')
    .replace(/\bconfirm\s+putih\b/gi, 'nampak lebih segar')
    .replace(WEAK_SPAM_HASHTAG_REGEX, '');

  if (platform === 'tiktok') {
    out = out
      .replace(/#?shopee\w*/gi, '')
      .replace(/#?beg\s*oren/gi, 'beg kuning')
      .replace(/orange\s*bag/gi, 'yellow basket')
      .replace(/shopee\.com\.my\S*/gi, '');
  }

  // Collapse accidental repeated words (preserving hyphenated Malay words)
  out = out.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, '$1');
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function cleanHashtags(hashtags: string[], platform: TargetPlatform): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of hashtags) {
    const tag = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (!tag || tag === '#') continue;
    if (WEAK_SPAM_HASHTAG_REGEX.test(tag)) continue;
    if (platform === 'tiktok' && /shopee|begoren/i.test(tag)) continue;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(tag);
    }
  }
  return cleaned;
}

export function hasAigcDisclosure(text: string): boolean {
  return AIGC_MARKER_REGEX.test(text);
}

/**
 * Enforces Shopee Video's AI UGC policy (prohibiting realistic AI minors)
 * and prepares the compliance report before generation begins.
 */
export function enforceComplianceOnConfig(
  product: ProductInput,
  config: PipelineConfig
): { effectiveConfig: PipelineConfig; report: ComplianceReport } {
  const minorKeywordsDetected = detectMinorKeywords(product);
  const overridesApplied: string[] = [];
  const policyWarnings: string[] = [];

  const effectiveConfig: PipelineConfig = {
    ...config,
    threeD: { ...config.threeD },
    voiceover: { ...config.voiceover },
    platforms: [...config.platforms],
  };

  const minorsGuardrailApplied = Boolean(product.containsMinors);

  if (minorsGuardrailApplied) {
    if (
      effectiveConfig.nicheFormat === 'raya_fashion_realism' ||
      effectiveConfig.nicheFormat === 'pure_ugc_demo'
    ) {
      overridesApplied.push(
        `Switched format from "${effectiveConfig.nicheFormat}" to "kids_compliant_showcase" because "Contains Minors / Kids Product" is checked.`
      );
      effectiveConfig.nicheFormat = 'kids_compliant_showcase';
    } else if (effectiveConfig.nicheFormat === 'everyday_hybrid_3d_ugc') {
      overridesApplied.push(
        'Locked UGC scenes in Hybrid 3D mode to product-only flat-lay / tabletop / adult-hands-only demo (zero realistic AI minors).'
      );
    }

    if (effectiveConfig.visualStyle === 'raw_iphone_ugc') {
      overridesApplied.push(
        'Visual style "Raw iPhone UGC" kept for natural lighting, restricted strictly to product-only / flat-lay / mannequin framing.'
      );
    }
  } else if (minorKeywordsDetected.length > 0) {
    policyWarnings.push(
      `Detected kids/baby keywords (${minorKeywordsDetected.join(', ')}) in product info, but "Contains Minors / Kids Product" was unchecked. Enable that safeguard before publishing on Shopee Video if this is a kids item.`
    );
  }

  const productText = `${product.title} ${product.specs.join(' ')} ${product.commissionNotes}`;
  policyWarnings.push(...detectRiskyClaims(productText));

  const report: ComplianceReport = {
    containsMinorsFlag: product.containsMinors,
    minorKeywordsDetected,
    minorsGuardrailApplied,
    overridesApplied,
    policyWarnings,
    shopeeAiDisclosureRequired: effectiveConfig.platforms.includes('shopee_video'),
    tiktokCrossPlatformCleaned: effectiveConfig.platforms.includes('tiktok'),
  };

  return { effectiveConfig, report };
}

/**
 * Strips any accidental realistic child/minor human prompt phrases when guardrail is active.
 */
export function sanitizePromptForCompliance(
  prompt: string,
  containsMinors: boolean
): { sanitized: string; negativePromptAddon: string } {
  if (!containsMinors) {
    return {
      sanitized: prompt,
      negativePromptAddon:
        'distorted logo, morphed fabric pattern, extra fingers, hallucinated buttons or accessories, blurry product details, watermark',
    };
  }

  const sanitized = prompt.replace(
    MINOR_HUMAN_REGEX,
    'garment on clean wooden hanger / flat-lay studio display'
  );

  return {
    sanitized:
      `${sanitized} [COMPLIANCE LOCK: Product-only flat-lay, invisible mannequin, wooden hanger, or tabletop macro showcase only.]`.trim(),
    negativePromptAddon:
      'child, kid, toddler, baby, infant, minor, human face, realistic AI child model, boy, girl, distorted fabric, morphed pattern, watermark',
  };
}

/**
 * Cleans platform-specific captions to prevent cross-platform policy penalties.
 * - TikTok: strictly removes Shopee / Beg Oren mentions and generic #fyp tags.
 * - Shopee Video: keeps Orange Bag / Beg Oren CTA.
 */
export function sanitizePlatformCopy(
  platform: TargetPlatform,
  text: string
): { cleaned: string; warnings: string[] } {
  const cleaned = autoRepairText(text, platform);
  const warnings = detectRiskyClaims(cleaned);
  return { cleaned, warnings };
}

export function getShopeeAiDisclosureChecklist(containsMinors: boolean): string[] {
  const list = [
    '[ ] Enable the **"AI-Generated Content" / "Kandungan Dijana AI"** toggle on the Shopee Video upload screen before publishing.',
    '[ ] Verify all product textures, colors, and specs shown in AI clips accurately match the actual seller listing (no misleading or hallucinated features).',
    '[ ] Tag the exact affiliate product link in **Beg Oren (Orange Bag)** and verify AMS / seller commission is active.',
    '[ ] Avoid prohibited medical cure claims, "100% guaranteed" claims, or competitor platform watermarks (e.g., TikTok logo).',
  ];

  if (containsMinors) {
    list.unshift(
      '[x] **Minors Guardrail Active:** Realistic AI child/minor models were automatically disabled to comply with Shopee Video AI UGC policy (flat-lay / mannequin / macro showcase only).'
    );
  }

  return list;
}
