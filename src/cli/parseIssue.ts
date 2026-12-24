import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PipelineConfigSchema,
  ProductInputSchema,
  slugifyProduct,
  type QueueItem,
  type ReferenceImage,
  type TargetPlatform,
} from '../types/pipeline.js';
import { PROJECT_ROOT } from '../pipeline/runner.js';
import { readProductsQueue, writeProductsQueue } from '../pipeline/batchRunner.js';

function extractSection(body: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`###\\s+${escaped}\\s*\\r?\\n([\\s\\S]*?)(?=\\r?\\n###\\s+|$)`, 'i');
  const match = body.match(regex);
  if (!match) return '';
  const value = match[1].trim();
  return value === '_No response_' ? '' : value;
}

function mapFormat(raw: string): QueueItem['config']['nicheFormat'] {
  const v = raw.toLowerCase();
  if (v.includes('raya')) return 'raya_fashion_realism';
  if (v.includes('hybrid') || v.includes('3d')) return 'everyday_hybrid_3d_ugc';
  if (v.includes('kids') || v.includes('compliant')) return 'kids_compliant_showcase';
  return 'pure_ugc_demo';
}

function mapVisualStyle(raw: string): QueueItem['config']['visualStyle'] {
  const v = raw.toLowerCase();
  if (v.includes('studio') || v.includes('minimal')) return 'clean_studio';
  if (v.includes('35mm') || v.includes('cinematic')) return 'cinematic_35mm';
  if (v.includes('3d') || v.includes('cutaway')) return '3d_technical_cutaway';
  return 'raw_iphone_ugc';
}

function mapLanguage(raw: string): QueueItem['config']['language'] {
  const v = raw.toLowerCase();
  if (v.includes('manglish')) return 'manglish';
  if (v.includes('english')) return 'english_global';
  return 'bm_santai';
}

function mapHook(raw: string): QueueItem['config']['hookStyle'] {
  const v = raw.toLowerCase();
  if (v.includes('curiosity') || v.includes('myth')) return 'curiosity_myth_bust';
  if (v.includes('direct') || v.includes('proof')) return 'direct_visual_proof';
  if (v.includes('raya') || v.includes('urgency')) return 'raya_urgency';
  return 'pain_point';
}

function mapPacing(raw: string): QueueItem['config']['pacing'] {
  const v = raw.toLowerCase();
  if (v.includes('15')) return 'fast_15s';
  if (v.includes('45')) return 'detailed_45s';
  return 'standard_25_30s';
}

function mapEngine(raw: string): QueueItem['config']['generationEngine'] {
  const v = raw.toLowerCase();
  if (v.includes('automated') || v.includes('veo') || v.includes('api')) return 'automated_api';
  if (v.includes('three') || v.includes('3d')) return 'threejs_auto_render';
  return 'prompt_pack_only';
}

function mapThreeDPreset(raw: string): QueueItem['config']['threeD']['preset'] {
  const v = raw.toLowerCase();
  if (v.includes('bottle')) return 'bottle_dispenser';
  if (v.includes('box') || v.includes('gadget')) return 'box_gadget';
  if (v.includes('apparel') || v.includes('flat')) return 'apparel_showcase';
  return 'layered_stack';
}

function parsePlatforms(raw: string): TargetPlatform[] {
  const platforms: TargetPlatform[] = [];
  if (/\[x\]\s*.*shopee/i.test(raw)) platforms.push('shopee_video');
  if (/\[x\]\s*.*tiktok/i.test(raw)) platforms.push('tiktok');
  if (/\[x\]\s*.*(?:threads|ig|reels)/i.test(raw)) platforms.push('threads_ig');
  return platforms.length > 0 ? platforms : ['shopee_video', 'tiktok'];
}

async function downloadIssueImages(
  markdownSection: string,
  slug: string
): Promise<ReferenceImage[]> {
  const urls = new Set<string>();
  const mdImgRegex = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/gi;
  const htmlImgRegex = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi;

  let m: RegExpExecArray | null;
  while ((m = mdImgRegex.exec(markdownSection)) !== null) urls.add(m[1]);
  while ((m = htmlImgRegex.exec(markdownSection)) !== null) urls.add(m[1]);

  if (urls.size === 0) return [];

  const targetDir = path.join(PROJECT_ROOT, 'inputs', slug);
  await fs.mkdir(targetDir, { recursive: true });

  const saved: ReferenceImage[] = [];
  const token = process.env.GITHUB_TOKEN?.trim();
  let idx = 0;

  for (const url of urls) {
    idx++;
    try {
      const headers: Record<string, string> = {};
      if (token && url.includes('github')) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const ext = contentType.includes('png')
        ? '.png'
        : contentType.includes('webp')
          ? '.webp'
          : '.jpg';
      const filename = `photo_${idx}${ext}`;
      const fullPath = path.join(targetDir, filename);
      const bytes = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(fullPath, bytes);
      saved.push({
        path: `inputs/${slug}/${filename}`,
        label: filename,
        role: idx === 1 ? 'front' : idx === 2 ? 'closeup_material' : 'other',
      });
    } catch {
      // ignore unreachable attachment URL
    }
  }

  return saved;
}

/**
 * Converts a GitHub Issue Form body (submitted from iPhone GitHub app or browser)
 * into a new pending QueueItem inside products.json.
 */
export async function importGitHubIssueToQueue(
  issueBody: string,
  issueTitle = '',
  issueNumber = String(Date.now())
): Promise<{ item: QueueItem; slug: string }> {
  const shopeeUrl = extractSection(issueBody, 'Shopee Product URL');
  const title =
    extractSection(issueBody, 'Product Title') ||
    issueTitle.replace(/^\[Video\]\s*/i, '').trim() ||
    'Produk Shopee Baru';
  const price = extractSection(issueBody, 'Price (RM)');
  const rawPasteText = extractSection(issueBody, 'Smart Paste (Optional — Paste Copied Shopee Text)');
  const specsRaw = extractSection(issueBody, 'Key Specs / Features (One per line)');
  const commissionNotes = extractSection(issueBody, 'Seller / AMS Commission & Voucher Notes');
  const photosRaw = extractSection(issueBody, 'Product Reference Photos');
  const complianceRaw = extractSection(issueBody, 'Compliance Guardrail');
  const nicheRaw = extractSection(issueBody, 'Content Niche & Video Format');
  const styleRaw = extractSection(issueBody, 'Visual & Camera Style');
  const langRaw = extractSection(issueBody, 'Language');
  const hookRaw = extractSection(issueBody, 'Hook Style');
  const pacingRaw = extractSection(issueBody, 'Voiceover Speed & Pacing');
  const engineRaw = extractSection(issueBody, 'Video Generation & Rendering Engine');
  const presetRaw = extractSection(issueBody, '3D Cutaway Shape Preset (If using 3D)');
  const aspectRaw = extractSection(issueBody, 'Aspect Ratio');
  const platformsRaw = extractSection(issueBody, 'Target Platforms');
  const voiceoverRaw = extractSection(issueBody, 'Voiceover & Burned-in Subtitles');

  const slug = slugifyProduct(title, `issue-${issueNumber}`);
  const referenceImages = await downloadIssueImages(photosRaw || issueBody, slug);

  const specs = specsRaw
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);

  const containsMinors = /\[x\]\s*.*(?:minors|kids|budak|kanak)/i.test(complianceRaw);
  const voEnabled = !/no voiceover|srt only|off/i.test(voiceoverRaw);
  const burnSubtitles = !/no burn/i.test(voiceoverRaw);

  const language = mapLanguage(langRaw);
  const voice = /osman|male/i.test(voiceoverRaw)
    ? 'ms-MY-OsmanNeural'
    : language === 'english_global'
      ? 'en-US-JennyNeural'
      : 'ms-MY-YasminNeural';

  const product = ProductInputSchema.parse({
    shopeeUrl,
    title,
    price,
    specs,
    commissionNotes,
    rawPasteText,
    referenceImages,
    containsMinors,
  });

  const config = PipelineConfigSchema.parse({
    nicheFormat: mapFormat(nicheRaw),
    visualStyle: mapVisualStyle(styleRaw),
    language,
    hookStyle: mapHook(hookRaw),
    pacing: mapPacing(pacingRaw),
    generationEngine: mapEngine(engineRaw),
    aspectRatio: aspectRaw.includes('4:5') ? '4:5' : '9:16',
    platforms: parsePlatforms(platformsRaw),
    postingMode: 'local_export',
    threeD: {
      preset: mapThreeDPreset(presetRaw),
      explodeDistance: 1.35,
      durationSeconds: 5,
      fps: 30,
    },
    voiceover: {
      enabled: voEnabled,
      voice,
      burnSubtitles,
    },
  });

  const item: QueueItem = {
    id: `issue-${issueNumber}-${slug.slice(0, 18)}`,
    slug,
    status: 'pending',
    product,
    config,
  };

  const queue = await readProductsQueue();
  queue.items.unshift(item);
  await writeProductsQueue(queue);

  return { item, slug };
}
