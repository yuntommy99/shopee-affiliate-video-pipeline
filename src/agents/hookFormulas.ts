import type { HookFormula } from '../types/agents.js';
import type { LanguageOption } from '../types/pipeline.js';

/**
 * 6 Proven Compliance-Safe Hook Formulas adapted from Vanszs/Tiktok-Agentic-Video (MIT)
 * and localized natively for Malaysian Bahasa Melayu Santai, Manglish, and Global English.
 * Zero fake statistics, zero banned medical/guarantee claims.
 */
const TEMPLATES: Record<LanguageOption, Record<HookFormula, string[]>> = {
  bm_santai: {
    bold_statement: [
      'Jujur cakap, {product} ni memang jimat masa bila hadap {pain}.',
      'Baru sedar, rupa-rupanya {product} ni se-senang ni untuk {benefit}.',
    ],
    curiosity_gap: [
      'Kenapa ramai dok sebut {product} ni bila cakap pasal {pain}?',
      'Ada satu benda dekat {product} ni yang buat {benefit} terus nampak beza.',
    ],
    social_proof: [
      'Ramai sangat mak-mak dan pengguna cari {product} sebab {benefit}.',
      'Bukan sorang dua yang puji {product} ni untuk selesaikan {pain}.',
    ],
    pattern_interrupt: [
      'Eh, tunggu dulu! Sebelum checkout, tengok detail {product} ni dulu.',
      'Jangan beli lambat atau main beli je—cek dulu {product} ni untuk {pain}.',
    ],
    negative_hook: [
      'Skip je {product} ni kalau korang memang tak kisah pasal {pain}.',
      'Masih lagi hadap drama {pain} tiap minggu? Cuba tengok {product} ni.',
    ],
    before_after: [
      'Dulu selalu pening dengan {pain}, sekarang bandingkan sendiri bila guna {product}.',
      'Dari serabut hadap {pain}, tengok betapa kemasnya lepas pakai {product}.',
    ],
  },
  manglish: {
    bold_statement: [
      'Honestly, this {product} really saves so much hassle for {pain} lah.',
      'Didn’t expect this {product} to make {benefit} this easy.',
    ],
    curiosity_gap: [
      'Why is everyone talking about this {product} for {pain}?',
      'There’s one clever detail inside {product} that makes {benefit} so solid.',
    ],
    social_proof: [
      'So many people grab this {product} specifically because of {benefit}.',
      'Seeing a lot of buyers pick {product} to settle {pain} fast.',
    ],
    pattern_interrupt: [
      'Wait—hold on! Check this detail on {product} before you checkout.',
      'Don’t rush to buy yet—look at how {product} handles {pain}.',
    ],
    negative_hook: [
      'Skip this {product} if you don’t mind dealing with {pain}.',
      'Still dealing with {pain} every week? Look at this {product} first.',
    ],
    before_after: [
      'Used to struggle with {pain}, now compare how neat it is with {product}.',
      'From messy {pain} to clean {benefit}—look at {product} in action.',
    ],
  },
  english_global: {
    bold_statement: [
      'Honestly, this {product} removes the daily hassle of {pain}.',
      'Here is why {product} makes {benefit} surprisingly effortless.',
    ],
    curiosity_gap: [
      'Why do people keep switching to {product} for {pain}?',
      'There is one smart layer inside {product} that delivers {benefit}.',
    ],
    social_proof: [
      'Lots of shoppers pick {product} specifically for {benefit}.',
      'Here is why buyers keep recommending {product} for {pain}.',
    ],
    pattern_interrupt: [
      'Wait—check this close-up detail on {product} before you order.',
      'Pause before buying—see how {product} actually solves {pain}.',
    ],
    negative_hook: [
      'Skip {product} if you do not care about solving {pain}.',
      'Still putting up with {pain}? Take a closer look at {product}.',
    ],
    before_after: [
      'Compare dealing with {pain} versus switching to {product} for {benefit}.',
      'See the clean difference {product} makes for everyday {benefit}.',
    ],
  },
};

export function renderMalaysianHook(
  formula: HookFormula,
  language: LanguageOption,
  productTitle: string,
  painPoint: string,
  primaryBenefit: string,
  variantIndex = 0
): string {
  const shortProduct = productTitle.split('(')[0].trim().slice(0, 44) || 'produk ini';
  const safePain = painPoint.trim() || 'masalah harian kat rumah';
  const safeBenefit = primaryBenefit.trim() || 'kegunaan harian lebih kemas';
  const list = TEMPLATES[language][formula];
  const tpl = list[variantIndex % list.length];
  return tpl
    .replace(/\{product\}/g, shortProduct)
    .replace(/\{pain\}/g, safePain)
    .replace(/\{benefit\}/g, safeBenefit);
}
