import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  getTargetDurationSeconds,
  type CaptionsAndCopyOutput,
  type ComplianceReport,
  type PipelineConfig,
  type PlatformCopyBlock,
  type ProductInput,
  type SceneConfigOutput,
  type StoryboardOutput,
  type StoryboardScene,
} from '../types/pipeline.js';
import {
  getShopeeAiDisclosureChecklist,
  sanitizePlatformCopy,
  sanitizePromptForCompliance,
} from '../compliance/guardrails.js';
import {
  buildOfflineSceneConfig,
  generateOfflineProductionPack,
} from './offlineTemplates.js';

function guessMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

interface GeminiGeneratedPayload {
  scenes: Array<{
    sceneNumber: number;
    startSec: number;
    endSec: number;
    segmentType: StoryboardScene['segmentType'];
    visualAction: string;
    cameraMove: string;
    onScreenText: string;
    voiceoverLine: string;
    imageToVideoPrompt: string;
    negativePrompt?: string;
  }>;
  threeDLayers?: Array<{
    name: string;
    subtitle: string;
    color: string;
    material: 'matte_clay' | 'translucent_xray' | 'brushed_metal' | 'fabric_weave' | 'gloss_acrylic';
  }>;
  platformCopy: Array<{
    platform: 'shopee_video' | 'tiktok' | 'threads_ig';
    hookTitle: string;
    caption: string;
    hashtags: string[];
    pinnedComment: string;
    ctaLine: string;
  }>;
}

/**
 * Generates storyboard, strictly image-anchored prompts, 3D scene layers, and multi-platform copy
 * using Gemini multimodal vision when GEMINI_API_KEY is available.
 * Automatically falls back to the offline template generator if no API key is set or a network error occurs.
 */
export async function generateProductionPack(
  product: ProductInput,
  effectiveConfig: PipelineConfig,
  compliance: ComplianceReport,
  slug: string,
  logs: string[]
): Promise<{
  storyboard: StoryboardOutput;
  sceneConfig?: SceneConfigOutput;
  captions: CaptionsAndCopyOutput;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    logs.push('GEMINI_API_KEY not set — running in built-in Offline Template Mode.');
    return generateOfflineProductionPack(product, effectiveConfig, compliance, slug);
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const totalDurationSec = getTargetDurationSeconds(effectiveConfig.pacing);
  const needs3D =
    effectiveConfig.nicheFormat === 'everyday_hybrid_3d_ugc' ||
    effectiveConfig.visualStyle === '3d_technical_cutaway' ||
    effectiveConfig.generationEngine === 'threejs_auto_render';

  try {
    const ai = new GoogleGenAI({ apiKey });

    // Load up to 4 product reference photos for multimodal visual grounding
    const imageParts: Array<{ inlineData: { data: string; mimeType: string } }> = [];
    const loadedImageNames: string[] = [];
    for (const ref of product.referenceImages.slice(0, 4)) {
      try {
        const bytes = await fs.readFile(ref.path);
        imageParts.push({
          inlineData: {
            data: bytes.toString('base64'),
            mimeType: guessMimeType(ref.path),
          },
        });
        loadedImageNames.push(`${path.basename(ref.path)} (${ref.role})`);
      } catch {
        logs.push(`Warning: Could not read reference image ${ref.path} for Gemini Vision.`);
      }
    }

    const systemInstruction = [
      'You are an expert Malaysian Shopee Video, TikTok, and IG Reels affiliate creative director.',
      'Return ONLY valid JSON matching the requested schema.',
      'CRITICAL IMAGE-ANCHORING RULE: Every imageToVideoPrompt MUST strictly anchor to the real uploaded product photos and specs. Never hallucinate extra buttons, logos, patterns, or features that do not exist.',
      compliance.minorsGuardrailApplied
        ? 'CRITICAL COMPLIANCE LOCK (CONTAINS MINORS / KIDS PRODUCT): Realistic AI human children/minors are STRICTLY FORBIDDEN. Use ONLY flat-lay, invisible mannequin, wooden hanger, fabric macro pan, and animated spec callouts. Zero children or human faces in any scene.'
        : 'For Raya apparel, describe adult Malaysian models while locking exact fabric, lace, and cutting to the reference photos.',
      'CRITICAL PLATFORM RULE: For TikTok platformCopy, NEVER mention "Shopee", "Beg Oren", or "Orange Bag". For Shopee Video, include Beg Oren CTA.',
      'No medical cure claims or "100% guaranteed" claims.',
    ].join('\n');

    const userPrompt = `
Create a complete ${totalDurationSec}-second affiliate video production pack in JSON.

PRODUCT DETAILS:
- Title: ${product.title}
- Price: ${product.price}
- Shopee URL: ${product.shopeeUrl || '(none)'}
- Specs: ${JSON.stringify(product.specs)}
- Commission/Promo Notes: ${product.commissionNotes || '(none)'}
- Uploaded Reference Images: ${loadedImageNames.length > 0 ? loadedImageNames.join(', ') : 'None attached'}
- Contains Minors / Kids Product Flag: ${compliance.minorsGuardrailApplied}

SELECTED CONFIGURATION:
- Niche & Format: ${effectiveConfig.nicheFormat}
- Visual & Camera Style: ${effectiveConfig.visualStyle}
- Language: ${effectiveConfig.language} (bm_santai = natural casual Malaysian Bahasa Melayu; manglish = natural Malaysian BM+English mix; english_global = crisp global English)
- Hook Style: ${effectiveConfig.hookStyle}
- Pacing: ${effectiveConfig.pacing} (~${totalDurationSec} seconds total)
- Aspect Ratio: ${effectiveConfig.aspectRatio}
- Target Platforms: ${JSON.stringify(effectiveConfig.platforms)}
- Include 3D Exploded Layers: ${needs3D}

${
  effectiveConfig.nicheFormat === 'everyday_hybrid_3d_ugc'
    ? 'FORMAT REQUIREMENT: Scene 1 MUST be seconds 0-5 as a Three.js 3D exploded-view cutaway (segmentType="3d_cutaway"). Subsequent scenes (5s onward) are realistic UGC product-in-action demos.'
    : ''
}

Return JSON with this exact structure:
{
  "scenes": [
    {
      "sceneNumber": 1,
      "startSec": 0,
      "endSec": 5,
      "segmentType": "3d_cutaway | ugc_demo | apparel_showcase | compliant_flatlay | cta",
      "visualAction": "string",
      "cameraMove": "string",
      "onScreenText": "short punchy overlay text",
      "voiceoverLine": "natural spoken voiceover line in chosen language",
      "imageToVideoPrompt": "detailed English prompt for Google Flow / Veo / Kling strictly anchored to reference photos",
      "negativePrompt": "things to avoid"
    }
  ],
  "threeDLayers": [
    {
      "name": "short layer label (<= 28 chars)",
      "subtitle": "concise benefit (<= 55 chars)",
      "color": "#hexcolor",
      "material": "matte_clay | translucent_xray | brushed_metal | fabric_weave | gloss_acrylic"
    }
  ],
  "platformCopy": [
    {
      "platform": "shopee_video | tiktok | threads_ig",
      "hookTitle": "short title",
      "caption": "full ready-to-paste caption",
      "hashtags": ["#tag1", "#tag2"],
      "pinnedComment": "ready-to-paste pinned comment",
      "ctaLine": "short CTA"
    }
  ]
}
`.trim();

    logs.push(
      `Calling Gemini (${modelName}) with ${imageParts.length} attached reference photo(s)...`
    );

    const response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: 'user',
          parts: [...imageParts, { text: userPrompt }],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.7,
      },
    });

    const rawText = response.text || '';
    const parsed = JSON.parse(rawText) as GeminiGeneratedPayload;

    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      throw new Error('Gemini returned empty scenes array.');
    }

    const refHints =
      loadedImageNames.length > 0
        ? loadedImageNames
        : ['Reference product photos in inputs/<slug>/'];

    const scenes: StoryboardScene[] = parsed.scenes.map((scene, idx) => {
      const { sanitized, negativePromptAddon } = sanitizePromptForCompliance(
        scene.imageToVideoPrompt || scene.visualAction,
        compliance.minorsGuardrailApplied
      );
      return {
        sceneNumber: scene.sceneNumber || idx + 1,
        startSec: Number(scene.startSec ?? idx * 5),
        endSec: Number(scene.endSec ?? (idx + 1) * 5),
        segmentType: compliance.minorsGuardrailApplied &&
          (scene.segmentType === 'apparel_showcase' || scene.segmentType === 'ugc_demo')
          ? 'compliant_flatlay'
          : scene.segmentType || 'ugc_demo',
        visualAction: scene.visualAction || '',
        cameraMove: scene.cameraMove || 'Steady handheld vertical framing',
        onScreenText: scene.onScreenText || '',
        voiceoverLine: scene.voiceoverLine || '',
        referenceImageHints: refHints,
        imageToVideoPrompt: sanitized,
        negativePrompt: scene.negativePrompt
          ? `${scene.negativePrompt}, ${negativePromptAddon}`
          : negativePromptAddon,
      };
    });

    const storyboard: StoryboardOutput = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      generatorMode: 'gemini',
      productSlug: slug,
      product: {
        title: product.title,
        price: product.price,
        shopeeUrl: product.shopeeUrl,
        specs: product.specs,
        commissionNotes: product.commissionNotes,
        referenceImages: product.referenceImages,
      },
      effectiveConfig,
      compliance,
      totalDurationSec: scenes[scenes.length - 1]?.endSec || totalDurationSec,
      scenes,
    };

    let sceneConfig: SceneConfigOutput | undefined;
    if (needs3D) {
      sceneConfig = buildOfflineSceneConfig(product, effectiveConfig);
      if (Array.isArray(parsed.threeDLayers) && parsed.threeDLayers.length >= 2) {
        sceneConfig.layers = parsed.threeDLayers.slice(0, 4).map((l, idx) => ({
          id: `layer_${idx + 1}`,
          name: (l.name || `Layer ${idx + 1}`).slice(0, 34),
          subtitle: (l.subtitle || '').slice(0, 64),
          color: /^#[0-9a-fA-F]{6}$/.test(l.color || '') ? l.color : '#ee4d2d',
          material: l.material || 'matte_clay',
          thickness: idx === 0 ? 0.36 : 0.28,
          textureImage: product.referenceImages[idx]
            ? path.basename(product.referenceImages[idx].path)
            : undefined,
        }));
      }
    }

    const platformLabels: Record<PlatformCopyBlock['platform'], string> = {
      shopee_video: 'Shopee Video (Orange Bag CTA + AI-Label Reminder)',
      tiktok: 'TikTok (Clean — Zero Shopee / Beg Oren Mentions)',
      threads_ig: 'Threads / IG Reels (Link-in-Caption Copy)',
    };

    const platformBlocks: PlatformCopyBlock[] = effectiveConfig.platforms.map((target) => {
      const found = parsed.platformCopy?.find((p) => p.platform === target);
      const rawCaption = found?.caption || `${product.title} (${product.price})`;
      const { cleaned, warnings } = sanitizePlatformCopy(target, rawCaption);
      const cleanedComment = sanitizePlatformCopy(
        target,
        found?.pinnedComment || ''
      ).cleaned;

      return {
        platform: target,
        platformLabel: platformLabels[target],
        hookTitle: found?.hookTitle || product.title.slice(0, 54),
        caption: cleaned,
        hashtags:
          target === 'tiktok'
            ? (found?.hashtags || ['#TikTokMalaysia', '#FYP']).filter(
                (h) => !/shopee|begoren/i.test(h)
              )
            : found?.hashtags || ['#ShopeeVideoMY', '#BegOren'],
        pinnedComment: cleanedComment,
        ctaLine: found?.ctaLine || '',
        complianceNotes: [
          ...(target === 'tiktok'
            ? ['Cross-platform check passed: Shopee/Beg Oren mentions stripped.']
            : []),
          ...(target === 'shopee_video'
            ? ['Reminder: Enable the "AI-Generated Content" toggle when uploading to Shopee Video.']
            : []),
          ...warnings,
        ],
      };
    });

    const captions: CaptionsAndCopyOutput = {
      productTitle: product.title,
      language: effectiveConfig.language,
      platforms: platformBlocks,
      shopeeAiDisclosureChecklist: getShopeeAiDisclosureChecklist(
        compliance.minorsGuardrailApplied
      ),
      complianceReport: compliance,
    };

    logs.push(`Gemini generation complete (${scenes.length} scenes, ${platformBlocks.length} platform copy packs).`);
    return { storyboard, sceneConfig, captions };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logs.push(`Gemini call failed (${msg}) — falling back to Offline Template Mode.`);
    return generateOfflineProductionPack(product, effectiveConfig, compliance, slug);
  }
}
