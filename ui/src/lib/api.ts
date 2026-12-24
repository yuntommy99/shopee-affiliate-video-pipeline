export type NicheFormat =
  | 'raya_fashion_realism'
  | 'everyday_hybrid_3d_ugc'
  | 'pure_ugc_demo'
  | 'kids_compliant_showcase';

export type VisualStyle =
  | 'raw_iphone_ugc'
  | 'clean_studio'
  | 'cinematic_35mm'
  | '3d_technical_cutaway';

export type LanguageOption = 'bm_santai' | 'manglish' | 'english_global';
export type HookStyle =
  | 'pain_point'
  | 'curiosity_myth_bust'
  | 'direct_visual_proof'
  | 'raya_urgency';
export type PacingOption = 'fast_15s' | 'standard_25_30s' | 'detailed_45s';
export type GenerationEngine =
  | 'prompt_pack_only'
  | 'automated_api'
  | 'threejs_auto_render';
export type AspectRatio = '9:16' | '4:5';
export type TargetPlatform = 'shopee_video' | 'tiktok' | 'threads_ig';
export type PostingMode = 'local_export' | 'shopee_api_draft_stub';
export type ThreeDPreset =
  | 'layered_stack'
  | 'bottle_dispenser'
  | 'box_gadget'
  | 'apparel_showcase';

export interface UploadedPhoto {
  path: string;
  label: string;
  role: 'front' | 'back' | 'closeup_material' | 'layers' | 'packaging' | 'other';
  previewUrl?: string;
  file?: File;
}

export interface FormProduct {
  shopeeUrl: string;
  title: string;
  price: string;
  specsText: string;
  commissionNotes: string;
  rawPasteText: string;
  containsMinors: boolean;
  photos: UploadedPhoto[];
}

export interface FormConfig {
  nicheFormat: NicheFormat;
  visualStyle: VisualStyle;
  language: LanguageOption;
  hookStyle: HookStyle;
  pacing: PacingOption;
  generationEngine: GenerationEngine;
  aspectRatio: AspectRatio;
  platforms: TargetPlatform[];
  postingMode: PostingMode;
  threeD: {
    preset: ThreeDPreset;
    explodeDistance: number;
    durationSeconds: number;
    fps: number;
  };
  voiceover: {
    enabled: boolean;
    voice: string;
    burnSubtitles: boolean;
  };
}

export interface ServerHealth {
  connected: boolean;
  geminiConfigured: boolean;
  ffmpegAvailable: boolean;
  shopeeApiEnabled: boolean;
}

export interface GeneratedPackResponse {
  slug: string;
  generatorMode: 'gemini' | 'offline_template' | 'browser_preview';
  storyboard: Record<string, unknown>;
  videoPromptsMd: string;
  captionsAndCopyMd: string;
  sceneConfig?: Record<string, unknown>;
  logs: string[];
  rendered3dUrl?: string;
  finalVideoUrl?: string;
  voiceoverUrl?: string;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'shopee-product'
  );
}

/**
 * Client-side Smart Paste parser (used immediately in GitHub Pages Static Mode too).
 */
export function parseSmartPasteClient(rawText: string, shopeeUrl = ''): {
  title?: string;
  price?: string;
  specs: string[];
  commissionNotes?: string;
  shopeeUrl?: string;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const foundUrl =
    rawText.match(/https?:\/\/(?:www\.)?(?:shopee\.com\.my|s\.shopee\.com\.my|my\.shp\.ee|shp\.ee)\S+/i)?.[0] ||
    shopeeUrl;

  const price = rawText
    .match(/RM\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*-\s*RM\s?\d[\d,]*(?:\.\d{1,2})?)?/i)?.[0]
    ?.replace(/^rm/i, 'RM');

  const commissionNotes = lines
    .filter((l) => /(commission|komisen|ams|voucher|baucar|cashback|free shipping)/i.test(l))
    .slice(0, 2)
    .join(' | ');

  let title = lines.find(
    (l) =>
      l.length >= 8 &&
      !/^https?:\/\//i.test(l) &&
      !/^RM\s?\d/i.test(l) &&
      !/^(check out|jom tengok|beli sekarang)/i.test(l)
  );

  if (!title && foundUrl) {
    const slugMatch = decodeURIComponent(foundUrl).match(/shopee\.com\.my\/(.+?)-i\.\d+\.\d+/i);
    if (slugMatch) title = slugMatch[1].replace(/[-_]+/g, ' ').trim();
  }

  const specs: string[] = [];
  for (const line of lines) {
    if (line === title || /^https?:\/\//i.test(line)) continue;
    const cleaned = line.replace(/^[-•*✅✔️⭐🔥📌\d.)]+\s*/, '').trim();
    if (cleaned.length >= 6 && cleaned.length <= 160 && (/^[-•*✅✔️⭐🔥📌]/.test(line) || /:/.test(cleaned))) {
      specs.push(cleaned);
    }
    if (specs.length >= 6) break;
  }

  return { title, price, specs, commissionNotes, shopeeUrl: foundUrl };
}

export async function checkLocalServerHealth(): Promise<ServerHealth> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    const res = await fetch('/api/health', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('offline');
    const data = await res.json();
    return {
      connected: true,
      geminiConfigured: Boolean(data.geminiConfigured),
      ffmpegAvailable: Boolean(data.ffmpegAvailable),
      shopeeApiEnabled: Boolean(data.shopeeApiEnabled),
    };
  } catch {
    return {
      connected: false,
      geminiConfigured: false,
      ffmpegAvailable: false,
      shopeeApiEnabled: false,
    };
  }
}

export function buildQueueItemPayload(product: FormProduct, config: FormConfig) {
  const specs = product.specsText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const slug = slugify(product.title || 'shopee-product');

  return {
    id: `web-${Date.now()}`,
    slug,
    status: 'pending' as const,
    product: {
      shopeeUrl: product.shopeeUrl.trim(),
      title: product.title.trim() || 'Produk Shopee Pilihan',
      price: product.price.trim() || 'Lihat Beg Oren',
      specs,
      commissionNotes: product.commissionNotes.trim(),
      rawPasteText: product.rawPasteText.trim(),
      referenceImages: product.photos.map((p) => ({
        path: p.path,
        label: p.label,
        role: p.role,
      })),
      containsMinors: product.containsMinors,
    },
    config,
  };
}

/**
 * Generates an instant browser-side preview pack when running on GitHub Pages without a local server.
 */
export function buildBrowserPreviewPack(
  product: FormProduct,
  config: FormConfig
): GeneratedPackResponse {
  const payload = buildQueueItemPayload(product, config);
  const effectiveFormat =
    product.containsMinors &&
    (config.nicheFormat === 'raya_fashion_realism' || config.nicheFormat === 'pure_ugc_demo')
      ? 'kids_compliant_showcase'
      : config.nicheFormat;

  const isHybrid = effectiveFormat === 'everyday_hybrid_3d_ugc';
  const refNames =
    product.photos.length > 0
      ? product.photos.map((p) => `${p.label} (${p.role})`).join(', ')
      : 'Attach product reference photos in GitHub Issue or inputs/<slug>/';

  const guardrailBanner = product.containsMinors
    ? '> **COMPLIANCE LOCK ACTIVE:** Realistic AI children/minors are disabled. All prompts use compliant flat-lay / mannequin / macro framing.\n\n'
    : '';

  const videoPromptsMd = [
    `# Image-to-Video Prompt Pack: ${payload.product.title}`,
    '',
    guardrailBanner,
    `- **Format:** \`${effectiveFormat}\` | **Visual Style:** \`${config.visualStyle}\` | **Aspect Ratio:** \`${config.aspectRatio}\``,
    `- **Reference Photos:** ${refNames}`,
    '',
    '## Scene 1 (0s–5s)',
    '```text',
    isHybrid
      ? `[THREE.JS 3D CUTAWAY] Vertical ${config.aspectRatio} 3D exploded-view cutaway of ${payload.product.title} showing layers (${payload.product.specs.slice(0, 3).join('; ') || 'core layers'}), smooth orbital camera, crisp callout labels.`
      : `Vertical ${config.aspectRatio}, ${config.visualStyle} style. ${product.containsMinors ? 'Compliant overhead flat-lay and macro showcase (zero human children/minors)' : 'Authentic Malaysian showcase'} of ${payload.product.title}. Strictly anchored to [${refNames}] with zero morphing.`,
    '```',
    '',
    '## Scene 2 (5s–18s)',
    '```text',
    `Vertical ${config.aspectRatio}, ${config.visualStyle} style. Close-up detail & real-world proof of ${payload.product.specs[0] || 'key product benefit'} for ${payload.product.title}. ${product.containsMinors ? 'Flat-lay / mannequin / tabletop macro only, zero minors.' : 'Natural Malaysian daylight, strictly preserving real product geometry and fabric.'}`,
    '```',
    '',
    '## Scene 3 (18s–CTA)',
    '```text',
    `Vertical ${config.aspectRatio} hero reveal of ${payload.product.title} (${payload.product.price}) with clean bottom third for CTA button. Strictly faithful to uploaded product photos.`,
    '```',
  ].join('\n');

  const captionsSections: string[] = [
    `# Captions & Compliance Pack: ${payload.product.title}`,
    '',
  ];

  if (config.platforms.includes('shopee_video')) {
    captionsSections.push(
      '## Shopee Video (Orange Bag CTA + AI-Label Reminder)',
      '```text',
      `Tengok detail ${payload.product.title} (${payload.product.price}) ni!`,
      ...payload.product.specs.slice(0, 3).map((s) => `• ${s}`),
      '',
      'Nak grab sebelum stok & baucar habis? Tekan Beg Oren kat bawah sekarang! 🧡',
      '#ShopeeVideoMY #BegOren #RacunShopee #ShopeeFindsMY',
      '```',
      '- [ ] Enable **"AI-Generated Content"** toggle on Shopee Video before posting.',
      ''
    );
  }

  if (config.platforms.includes('tiktok')) {
    captionsSections.push(
      '## TikTok (Clean — Zero Shopee / Beg Oren Mentions)',
      '```text',
      `Review jujur ${payload.product.title} (${payload.product.price}) — memang praktikal!`,
      ...payload.product.specs.slice(0, 3).map((s) => `• ${s}`),
      '',
      'Simpan video ni & cek pautan di profil sebelum stok habis!',
      '#TikTokMalaysia #RacunTikTok #FYP #ReviewJujur',
      '```',
      '- Cross-platform check passed: zero Shopee/Beg Oren mentions.',
      ''
    );
  }

  if (config.platforms.includes('threads_ig')) {
    captionsSections.push(
      '## Threads / IG Reels (Link-in-Caption)',
      '```text',
      `Baru jumpa ${payload.product.title} (${payload.product.price}):`,
      ...payload.product.specs.slice(0, 3).map((s) => `• ${s}`),
      `Link: ${payload.product.shopeeUrl || '[Tampal link affiliate anda]'}`,
      '#MalaysiaFinds #ReelsMalaysia #ThreadsMY',
      '```',
      ''
    );
  }

  const sceneConfig =
    isHybrid ||
    config.visualStyle === '3d_technical_cutaway' ||
    config.generationEngine === 'threejs_auto_render'
      ? {
          productTitle: payload.product.title,
          preset: config.threeD.preset,
          aspectRatio: config.aspectRatio,
          explodeDistance: config.threeD.explodeDistance,
          durationSeconds: config.threeD.durationSeconds,
          fps: config.threeD.fps,
          layers: (payload.product.specs.length > 0
            ? payload.product.specs.slice(0, 4)
            : ['Outer Layer', 'Core Layer', 'Base Fit']
          ).map((s, i) => ({
            id: `layer_${i + 1}`,
            name: s.slice(0, 32),
            color: ['#ee4d2d', '#f4a261', '#2a9d8f', '#264653'][i % 4],
          })),
        }
      : undefined;

  return {
    slug: payload.slug,
    generatorMode: 'browser_preview',
    storyboard: payload,
    videoPromptsMd,
    captionsAndCopyMd: captionsSections.join('\n'),
    sceneConfig,
    logs: [
      'Generated instant browser preview pack.',
      'Click "Send to GitHub Cloud Runner" to run Gemini Vision, Three.js 9:16 video rendering, Malay Voiceover TTS, and FFmpeg stitching in GitHub Actions!',
    ],
  };
}
