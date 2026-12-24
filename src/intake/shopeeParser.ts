import type { ProductInput } from '../types/pipeline.js';

export interface ParsedShopeeInfo {
  title?: string;
  price?: string;
  specs: string[];
  commissionNotes?: string;
  shopId?: string;
  itemId?: string;
  urlSlugTitle?: string;
  fetchNote?: string;
}

/**
 * Extracts item/shop IDs and readable title from common Shopee Malaysia URL formats:
 * - https://shopee.com.my/Some-Product-Name-i.12345.67890
 * - https://shopee.com.my/product/12345/67890
 * - https://my.shp.ee/xxxx or https://s.shopee.com.my/xxxx
 */
export function parseShopeeUrl(url: string): ParsedShopeeInfo {
  const trimmed = url.trim();
  if (!trimmed) {
    return { specs: [] };
  }

  const result: ParsedShopeeInfo = { specs: [] };

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const pathname = decodeURIComponent(parsed.pathname);

    // Format 1: /Product-Title-Here-i.12345.67890
    const iMatch = pathname.match(/^\/(.+?)-i\.(\d+)\.(\d+)/);
    if (iMatch) {
      result.urlSlugTitle = iMatch[1].replace(/[-_]+/g, ' ').trim();
      result.shopId = iMatch[2];
      result.itemId = iMatch[3];
      result.title = result.urlSlugTitle;
      return result;
    }

    // Format 2: /product/12345/67890
    const prodMatch = pathname.match(/\/product\/(\d+)\/(\d+)/);
    if (prodMatch) {
      result.shopId = prodMatch[1];
      result.itemId = prodMatch[2];
      return result;
    }

    // Format 3: /<shop>/<itemId>
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && /^\d+$/.test(segments[segments.length - 1])) {
      result.itemId = segments[segments.length - 1];
    }
  } catch {
    // Ignore malformed URL; user can still use manual fields or Smart Paste
  }

  return result;
}

/**
 * Smart Paste extractor: parses raw text copied directly from the Shopee app
 * ("Share -> Copy Info" or copy-pasted product title/price/description).
 */
export function parseSmartPaste(rawText: string): ParsedShopeeInfo {
  const result: ParsedShopeeInfo = { specs: [] };
  if (!rawText || !rawText.trim()) {
    return result;
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Extract Shopee URL if embedded inside pasted share text
  const urlMatch = rawText.match(/https?:\/\/(?:www\.)?(?:shopee\.com\.my|s\.shopee\.com\.my|my\.shp\.ee|shp\.ee)\S+/i);
  if (urlMatch) {
    const fromUrl = parseShopeeUrl(urlMatch[0]);
    result.shopId = fromUrl.shopId;
    result.itemId = fromUrl.itemId;
    result.urlSlugTitle = fromUrl.urlSlugTitle;
  }

  // Extract RM price (e.g., RM29.90, RM 120, RM19.90 - RM39.90)
  const priceMatch = rawText.match(/RM\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*-\s*RM\s?\d[\d,]*(?:\.\d{1,2})?)?/i);
  if (priceMatch) {
    result.price = priceMatch[0].replace(/\s+/g, ' ').replace(/^rm/i, 'RM');
  }

  // Extract AMS / Commission / Voucher hints
  const commissionLines = lines.filter((line) =>
    /(?:commission|komisen|ams|voucher|baucar|cashback|free shipping|penghantaran percuma)/i.test(line)
  );
  if (commissionLines.length > 0) {
    result.commissionNotes = commissionLines.slice(0, 2).join(' | ');
  }

  // Extract title: first substantive non-URL, non-price-only line
  const candidateTitle = lines.find(
    (line) =>
      line.length >= 8 &&
      !/^https?:\/\//i.test(line) &&
      !/^RM\s?\d/i.test(line) &&
      !/^(?:check out|jom tengok|beli sekarang|shopee)/i.test(line)
  );

  if (candidateTitle) {
    result.title = candidateTitle
      .replace(/^[\[\(【][^\]\)】]{1,18}[\]\)】]\s*/, '')
      .replace(/\s+at\s+RM\s?\d.*$/i, '')
      .trim();
  } else if (result.urlSlugTitle) {
    result.title = result.urlSlugTitle;
  }

  // Extract key specs (bullet lines, feature lines, or key: value lines)
  const specSet = new Set<string>();
  for (const line of lines) {
    if (line === candidateTitle) continue;
    if (/^https?:\/\//i.test(line)) continue;
    const cleaned = line.replace(/^[-•*✅✔️⭐🔥📌➡️\d.)]+\s*/, '').trim();
    if (cleaned.length >= 6 && cleaned.length <= 160) {
      if (
        /^[-•*✅✔️⭐🔥📌]/.test(line) ||
        /:/.test(cleaned) ||
        /(?:material|fabric|kain|saiz|size|watt|ml|gram|layer|lapisan|cotton|waterproof|kalis air|bateri|battery|tahan|warranty)/i.test(
          cleaned
        )
      ) {
        specSet.add(cleaned);
      }
    }
    if (specSet.size >= 6) break;
  }

  result.specs = Array.from(specSet);
  return result;
}

/**
 * Best-effort lightweight OpenGraph metadata check.
 * Respects Shopee anti-bot policies: never attempts bypasses or headless scraping;
 * if blocked or offline, gracefully returns without throwing.
 */
export async function bestEffortFetchMetadata(url: string): Promise<{ title?: string; note: string }> {
  if (!url || !/^https?:\/\//i.test(url)) {
    return { note: 'No valid HTTP URL provided; skipped metadata fetch.' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AffiliatePipelineMetadata/1.0)',
        Accept: 'text/html',
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        note: `Shopee returned HTTP ${response.status} (normal anti-bot behavior) — using URL slug + Smart Paste/manual fields instead.`,
      };
    }

    const html = (await response.text()).slice(0, 24000);
    const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    const picked = (ogTitle || titleTag || '').trim();

    if (picked && !/shopee|login|captcha|verify/i.test(picked.toLowerCase())) {
      return {
        title: picked.replace(/\s*\|\s*Shopee Malaysia.*$/i, '').trim(),
        note: 'Extracted public OpenGraph title.',
      };
    }

    return {
      note: 'Shopee page requires sign-in/verification — using URL slug + Smart Paste/manual fields.',
    };
  } catch {
    return {
      note: 'Skipped live Shopee fetch (offline or restricted) — using URL slug + Smart Paste/manual fields.',
    };
  }
}

/**
 * Merges URL parsing, Smart Paste extraction, and user-provided manual fields.
 * Manual user input always takes highest priority.
 */
export async function enrichProductInput(
  input: ProductInput,
  options: { allowNetworkFetch?: boolean } = {}
): Promise<{ enriched: ProductInput; parseNotes: string[] }> {
  const parseNotes: string[] = [];
  const fromUrl = parseShopeeUrl(input.shopeeUrl);
  const fromPaste = parseSmartPaste(input.rawPasteText);

  let fetchedTitle: string | undefined;
  if (options.allowNetworkFetch && input.shopeeUrl && !input.title && !fromPaste.title) {
    const meta = await bestEffortFetchMetadata(input.shopeeUrl);
    fetchedTitle = meta.title;
    parseNotes.push(meta.note);
  }

  const mergedSpecs =
    input.specs.filter((s) => s.trim().length > 0).length > 0
      ? input.specs.filter((s) => s.trim().length > 0)
      : fromPaste.specs;

  const enriched: ProductInput = {
    ...input,
    shopeeUrl: input.shopeeUrl.trim(),
    title:
      input.title.trim() ||
      fromPaste.title ||
      fromUrl.title ||
      fetchedTitle ||
      'Produk Shopee Pilihan',
    price: input.price.trim() || fromPaste.price || 'Lihat Beg Oren',
    specs: mergedSpecs.length > 0 ? mergedSpecs : ['Kualiti kemas & praktikal untuk kegunaan harian'],
    commissionNotes: input.commissionNotes.trim() || fromPaste.commissionNotes || '',
    referenceImages: input.referenceImages,
  };

  if (fromUrl.itemId) {
    parseNotes.push(`Parsed Shopee IDs (shop: ${fromUrl.shopId ?? 'n/a'}, item: ${fromUrl.itemId}).`);
  }
  if (fromPaste.specs.length > 0 && input.specs.length === 0) {
    parseNotes.push(`Smart Paste auto-extracted ${fromPaste.specs.length} product specs.`);
  }

  return { enriched, parseNotes };
}
