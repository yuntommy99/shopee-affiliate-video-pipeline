import type {
  AwarenessStage,
  PriceTier,
  ResearchBrief,
} from '../types/agents.js';
import type { ProductInput } from '../types/pipeline.js';
import { detectMinorKeywords } from '../compliance/guardrails.js';

/**
 * Extracts the lowest numeric MYR price from strings like "RM29.90", "RM 120 - RM 180", "59.00".
 */
export function parseMyrPrice(priceText: string): number | null {
  if (!priceText) return null;
  const match = priceText.replace(/,/g, '').match(/(?:RM\s*)?(\d+(?:\.\d{1,2})?)/i);
  if (!match) return null;
  const val = Number.parseFloat(match[1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * MYR Price Tiers localized for Shopee Malaysia & TikTok Shop MY buyers:
 * - impulse:       <= RM25  (fast 15s visual proof & low-friction try)
 * - mid:           RM25.01 – RM80 (28s problem -> proof -> value -> CTA)
 * - consideration: RM80.01 – RM250 (28s objection crush + spec/texture proof)
 * - high_ticket:   > RM250 (45s spec contrast + honest disqualifier + softer CTA)
 */
export function classifyMyrPriceTier(priceMyr: number | null): PriceTier {
  if (priceMyr === null) return 'mid';
  if (priceMyr <= 25) return 'impulse';
  if (priceMyr <= 80) return 'mid';
  if (priceMyr <= 250) return 'consideration';
  return 'high_ticket';
}

function detectArchetypeAndPain(product: ProductInput): {
  archetype: string;
  painScene: string;
  primaryBenefit: string;
  objections: string[];
  isSensitiveOrKids: boolean;
} {
  const text = `${product.title} ${product.specs.join(' ')} ${product.rawPasteText}`.toLowerCase();
  const hasMinors = product.containsMinors || detectMinorKeywords(product).length > 0;

  if (/(sticker|label|nama|dtf|sekolah|school)/i.test(text)) {
    return {
      archetype: 'school_organization_label',
      painScene: 'barang sekolah, botol air & kasut asyik tertukar atau hilang',
      primaryBenefit: 'tampal sekali terus melekat kemas, kalis air & tak perlu iron',
      objections: [
        'Betul ke tak tanggal bila basuh atau kena air?',
        'Susah tak nak tampal — kena guna seterika ke?',
        'Boleh lekat dekat permukaan getah kasut atau botol licin?',
      ],
      isSensitiveOrKids: hasMinors,
    };
  }

  if (/(baju|kurung|kebaya|raya|tudung|shawl|jubah|capal|kain|cotton|lace)/i.test(text)) {
    return {
      archetype: 'malaysian_apparel_raya',
      painScene: 'kain panas, jarang atau cutting tak terletak bila pakai seharian',
      primaryBenefit: 'kain selesa, jahitan kemas dan cutting nampak terletak',
      objections: [
        'Kain panas atau jarang tak untuk cuaca Malaysia?',
        'Corak / warna sebenar sama macam gambar seller ke?',
        'Saiz cepat habis kalau tunggu dekat nak Raya?',
      ],
      isSensitiveOrKids: hasMinors,
    };
  }

  if (/(filter|penapis|shower|paip|air|cleaner|mop|vacuum|kitchen|dapur)/i.test(text)) {
    return {
      archetype: 'home_problem_solver',
      painScene: 'air berkarat / kerja rumah lambat & renyah setiap hari',
      primaryBenefit: 'terus nampak beza fungsi dari dalam & senang pasang sendiri',
      objections: [
        'Muat ke dengan paip / soket rumah standard Malaysia?',
        'Tahan lama ke atau cepat rosak?',
        'Susah tak nak pasang sendiri tanpa tukang?',
      ],
      isSensitiveOrKids: false,
    };
  }

  if (/(serum|skincare|sunscreen|cleanser|whitening|supplement|vitamin|ubat|kurus)/i.test(text)) {
    return {
      archetype: 'beauty_personal_care',
      painScene: 'rutin harian rasa leceh atau produk rasa melekit dalam cuaca lembap',
      primaryBenefit: 'tekstur ringan, selesa dipakai harian dan mudah meresap',
      objections: [
        'Melekit atau berminyak tak bila cuaca panas?',
        'Berbaloi tak dengan saiz & harga?',
        'Sesuai untuk rutin harian yang cepat?',
      ],
      isSensitiveOrKids: true, // blocks risky before/after claims!
    };
  }

  return {
    archetype: 'everyday_affiliate_find',
    painScene: 'masalah harian yang selalu buat kerja rasa lambat & tak kemas',
    primaryBenefit: product.specs[0]?.slice(0, 68) || 'lebih praktikal dan kemas untuk kegunaan harian',
    objections: [
      'Betul ke kualiti sama macam dalam gambar?',
      'Berbaloi ke dengan harga yang ditawarkan?',
      'Senang guna terus tanpa setup rumit?',
    ],
    isSensitiveOrKids: hasMinors,
  };
}

function inferAwarenessStage(priceTier: PriceTier, product: ProductInput): AwarenessStage {
  const text = `${product.title} ${product.commissionNotes}`.toLowerCase();
  if (/(raya|baucar|voucher|promo|sale|flash)/i.test(text)) {
    return 'most_aware';
  }
  if (priceTier === 'impulse') return 'problem_aware';
  if (priceTier === 'high_ticket') return 'solution_aware';
  return 'problem_aware';
}

/**
 * Researcher Agent: inspects product info, MYR price tier, buyer objections,
 * social proof availability, and sensitive/kids category status.
 */
export function runResearcherAgent(product: ProductInput): ResearchBrief {
  const parsedPriceMyr = parseMyrPrice(product.price);
  const priceTier = classifyMyrPriceTier(parsedPriceMyr);
  const { archetype, painScene, primaryBenefit, objections, isSensitiveOrKids } =
    detectArchetypeAndPain(product);
  const awarenessStage = inferAwarenessStage(priceTier, product);

  const proofHaystack = `${product.rawPasteText} ${product.commissionNotes} ${product.specs.join(' ')}`;
  const hasSocialProofEvidence =
    /(?:\d+[.,]?\d*\s*k?\+?\s*(?:sold|terjual)|4\.[789]|5\.0|bestseller|viral|ramai beli)/i.test(
      proofHaystack
    );

  return {
    parsedPriceMyr,
    priceTier,
    awarenessStage,
    productArchetype: archetype,
    painScene,
    primaryBenefit,
    topObjections: objections,
    hasSocialProofEvidence,
    isSensitiveOrKidsCategory: isSensitiveOrKids,
  };
}
