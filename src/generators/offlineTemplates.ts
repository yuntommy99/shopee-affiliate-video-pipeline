import path from 'node:path';
import {
  getDimensionsForAspectRatio,
  getTargetDurationSeconds,
} from '../types/helpers.js';
import type {
  CaptionsAndCopyOutput,
  ComplianceReport,
  HookStyle,
  LanguageOption,
  PipelineConfig,
  PlatformCopyBlock,
  ProductInput,
  SceneConfigOutput,
  SceneLayerConfig,
  StoryboardOutput,
  StoryboardScene,
  TargetPlatform,
  VisualStyle,
} from '../types/pipeline.js';
import {
  getShopeeAiDisclosureChecklist,
  sanitizePlatformCopy,
  sanitizePromptForCompliance,
} from '../compliance/guardrails.js';

const VISUAL_STYLE_DESCRIPTORS: Record<VisualStyle, string> = {
  raw_iphone_ugc:
    'Shot on iPhone 15 Pro handheld, subtle natural micro-shake, authentic Malaysian terrace house daylight streaming through window, candid everyday UGC aesthetic, zero studio gloss',
  clean_studio:
    'Minimalist warm-neutral studio tabletop, soft diffused window shadows, matte alabaster backdrop, crisp macro focus on product texture and finish',
  cinematic_35mm:
    'Cinematic 35mm film aesthetic, warm Kodak Portra vintage color grade, gentle shallow depth of field, golden-hour natural highlights, smooth slow dolly motion',
  '3d_technical_cutaway':
    'Technical 3D CAD cutaway visualization, matte clay and translucent X-ray shader layers, clean floating specification callout lines, smooth orbital camera sweep',
};

function buildHookLine(
  language: LanguageOption,
  hookStyle: HookStyle,
  title: string,
  price: string
): string {
  const shortTitle = title.split('(')[0].trim().slice(0, 46);
  if (language === 'bm_santai') {
    switch (hookStyle) {
      case 'pain_point':
        return `Penat kan tengok masalah sama setiap hari? Cuba tengok ${shortTitle} ni dulu!`;
      case 'curiosity_myth_bust':
        return `Ramai ingat benda harga ${price} tak tahan lama—tunggu sampai habis video ni!`;
      case 'direct_visual_proof':
        return `Tengok betul-betul detail ${shortTitle} ni depan kamera, memang lain macam kemas dia.`;
      case 'raya_urgency':
        return `Jangan beli lambat sebelum stok saiz habis! Tengok ${shortTitle} ni sebelum terlambat.`;
    }
  }
  if (language === 'manglish') {
    switch (hookStyle) {
      case 'pain_point':
        return `Tired of dealing with the same daily hassle? Wait till you see this ${shortTitle} lah!`;
      case 'curiosity_myth_bust':
        return `Honestly didn't expect something around ${price} to be this solid—let's check the details.`;
      case 'direct_visual_proof':
        return `Look closely at the actual build of this ${shortTitle}—zero filter, real texture.`;
      case 'raya_urgency':
        return `Don't wait last minute baru nak cari! This ${shortTitle} always sells out fast.`;
    }
  }
  switch (hookStyle) {
    case 'pain_point':
      return `Tired of settling for cheap fixes? Here is why this ${shortTitle} actually makes sense.`;
    case 'curiosity_myth_bust':
      return `Can a ${price} find actually solve this? Let's break down every layer and test it.`;
    case 'direct_visual_proof':
      return `Watch the close-up detail of this ${shortTitle} right out of the box.`;
    case 'raya_urgency':
      return `Popular colors and sizes are already moving fast—here is a quick look at ${shortTitle}.`;
  }
}

function buildBodyVoiceovers(
  language: LanguageOption,
  product: ProductInput,
  containsMinors: boolean
): { middle1: string; middle2: string; cta: string } {
  const spec1 = product.specs[0] || 'material kemas dan selesa dipakai';
  const spec2 = product.specs[1] || 'senang digunakan setiap hari tanpa leceh';
  const spec3 = product.specs[2] || 'berbaloi dengan harga yang ditawarkan';

  if (language === 'bm_santai') {
    return {
      middle1: containsMinors
        ? `Tengok susunan dan kemasan dia dekat-dekat: ${spec1}. Kain dan material memang nampak kemas.`
        : `Ini bahagian paling penting: ${spec1}. Nampak terus beza fungsi dia dari dalam.`,
      middle2: `Tambahan pula, ${spec2}. ${spec3} — memang praktikal untuk kegunaan harian kat rumah.`,
      cta: `Kalau nak cuba sendiri sebelum harga naik, tekan beg oren kat bawah sekarang ya!`,
    };
  }
  if (language === 'manglish') {
    return {
      middle1: `Look at how it works inside: ${spec1}. Super neat design and actually practical.`,
      middle2: `Plus, ${spec2}, and ${spec3}. Worth it for ${product.price} honestly.`,
      cta: `Want to grab yours before stock runs out? Tap the link below right now!`,
    };
  }
  return {
    middle1: `Here is what makes it stand out: ${spec1}, engineered cleanly for everyday use.`,
    middle2: `Even better, ${spec2}. Combined with ${spec3}, it punches well above ${product.price}.`,
    cta: `Tap the product link below to check current stock and vouchers before it sells out.`,
  };
}

function buildReferenceAnchorText(product: ProductInput): {
  hints: string[];
  anchorSentence: string;
} {
  if (product.referenceImages.length === 0) {
    return {
      hints: ['Upload front & material close-up photos in inputs/<slug>/ for strict visual lock'],
      anchorSentence: `Strictly match the exact proportions, colors, and details of "${product.title}" with zero hallucinated logos, buttons, or extra parts.`,
    };
  }

  const hints = product.referenceImages.map(
    (img) => `${path.basename(img.path)} (${img.role})`
  );
  return {
    hints,
    anchorSentence: `Strictly anchored to uploaded reference images [${hints.join(', ')}] — preserve exact fabric weave, lace/stitching, geometry, colors, and proportions with zero morphing or hallucinated features.`,
  };
}

function makeSceneTimings(
  totalDurationSec: number,
  isHybrid3D: boolean
): Array<[number, number]> {
  if (isHybrid3D) {
    if (totalDurationSec <= 16) {
      return [
        [0, 5],
        [5, 9],
        [9, 12],
        [12, 15],
      ];
    }
    if (totalDurationSec <= 30) {
      return [
        [0, 5],
        [5, 13],
        [13, 21],
        [21, 28],
      ];
    }
    return [
      [0, 5],
      [5, 16],
      [16, 28],
      [28, 38],
      [38, 45],
    ];
  }

  if (totalDurationSec <= 16) {
    return [
      [0, 3],
      [3, 8],
      [8, 12],
      [12, 15],
    ];
  }
  if (totalDurationSec <= 30) {
    return [
      [0, 4],
      [4, 12],
      [12, 21],
      [21, 28],
    ];
  }
  return [
    [0, 5],
    [5, 15],
    [15, 26],
    [26, 37],
    [37, 45],
  ];
}

export function buildOfflineSceneConfig(
  product: ProductInput,
  config: PipelineConfig
): SceneConfigOutput {
  const { width, height } = getDimensionsForAspectRatio(config.aspectRatio);
  const specLines = product.specs.length > 0 ? product.specs : [
    'Outer Protective Shell',
    'Core Performance Layer',
    'Precision Base Fit',
  ];

  const palette = ['#e85d3f', '#f4a261', '#2a9d8f', '#264653', '#d4a373'];
  const materials: SceneLayerConfig['material'][] =
    config.nicheFormat === 'kids_compliant_showcase' ||
    config.nicheFormat === 'raya_fashion_realism'
      ? ['fabric_weave', 'matte_clay', 'fabric_weave', 'gloss_acrylic']
      : ['translucent_xray', 'matte_clay', 'brushed_metal', 'gloss_acrylic'];

  const layerCount = Math.min(Math.max(specLines.length, 3), 4);
  const layers: SceneLayerConfig[] = [];
  for (let i = 0; i < layerCount; i++) {
    const rawSpec = specLines[i] || `Layer ${i + 1}`;
    const [head, ...rest] = rawSpec.split(/[:—–-]/);
    const name = head.trim().slice(0, 34) || `Layer ${i + 1}`;
    const subtitle = (rest.join(' - ').trim() || rawSpec).slice(0, 64);
    const refImg = product.referenceImages[i % Math.max(product.referenceImages.length, 1)];
    layers.push({
      id: `layer_${i + 1}`,
      name,
      subtitle,
      color: palette[i % palette.length],
      material: materials[i % materials.length],
      thickness: i === 0 ? 0.36 : 0.28,
      textureImage: refImg ? path.basename(refImg.path) : undefined,
    });
  }

  return {
    schemaVersion: '1.0',
    productTitle: product.title,
    preset:
      config.threeD.customGlbPath
        ? 'custom_glb'
        : config.nicheFormat === 'kids_compliant_showcase' ||
            config.nicheFormat === 'raya_fashion_realism'
          ? 'apparel_showcase'
          : config.threeD.preset,
    aspectRatio: config.aspectRatio,
    width,
    height,
    fps: config.threeD.fps,
    durationSeconds: config.threeD.durationSeconds,
    explodeDistance: config.threeD.explodeDistance,
    backgroundColor:
      config.visualStyle === '3d_technical_cutaway' ? '#14171f' : '#f6f3ee',
    accentColor: '#ee4d2d',
    shaderStyle:
      config.visualStyle === '3d_technical_cutaway' ? 'xray_cutaway' : 'clean_studio',
    cameraPath: {
      startAngleDeg: -32,
      endAngleDeg: 42,
      elevationDeg: 22,
      zoomStart: 5.4,
      zoomEnd: 4.3,
    },
    customGlbPath: config.threeD.customGlbPath,
    layers,
    calloutBadge:
      product.price && !/lihat beg oren/i.test(product.price)
        ? `${product.price} • ${layers.length} Key Features`
        : `${layers.length} Key Highlights`,
  };
}

export function generateOfflineProductionPack(
  product: ProductInput,
  effectiveConfig: PipelineConfig,
  compliance: ComplianceReport,
  slug: string
): {
  storyboard: StoryboardOutput;
  sceneConfig?: SceneConfigOutput;
  captions: CaptionsAndCopyOutput;
} {
  const totalDurationSec = getTargetDurationSeconds(effectiveConfig.pacing);
  const isHybrid3D = effectiveConfig.nicheFormat === 'everyday_hybrid_3d_ugc';
  const needs3D =
    isHybrid3D ||
    effectiveConfig.visualStyle === '3d_technical_cutaway' ||
    effectiveConfig.generationEngine === 'threejs_auto_render';

  const timings = makeSceneTimings(totalDurationSec, isHybrid3D);
  const styleDesc = VISUAL_STYLE_DESCRIPTORS[effectiveConfig.visualStyle];
  const { hints, anchorSentence } = buildReferenceAnchorText(product);

  const hookLine = buildHookLine(
    effectiveConfig.language,
    effectiveConfig.hookStyle,
    product.title,
    product.price
  );
  const body = buildBodyVoiceovers(
    effectiveConfig.language,
    product,
    compliance.minorsGuardrailApplied
  );

  const scenes: StoryboardScene[] = timings.map(([startSec, endSec], idx) => {
    const isFirst = idx === 0;
    const isLast = idx === timings.length - 1;

    let segmentType: StoryboardScene['segmentType'] = 'ugc_demo';
    let visualAction = '';
    let cameraMove = '';
    let onScreenText = '';
    let voiceoverLine = '';
    let rawPrompt = '';

    if (isFirst && isHybrid3D) {
      segmentType = '3d_cutaway';
      visualAction = `Three.js 3D exploded-view cutaway of ${product.title}, smoothly separating internal layers with floating callout labels showing how it works.`;
      cameraMove = 'Smooth 3D orbital arc (-32° to +42°) with subtle push-in as layers separate.';
      onScreenText = `MACAM MANA IA BERFUNGSI? (${product.price})`;
      voiceoverLine = hookLine;
      rawPrompt = `[3D CUTAWAY - RENDERED VIA THREE.JS] Vertical ${effectiveConfig.aspectRatio} 3D exploded-view animation of ${product.title}. Matte clay and translucent X-ray cutaway showing internal layers: ${product.specs.slice(0, 3).join('; ')}. Smooth orbital camera, crisp floating specification lines. ${anchorSentence}`;
    } else if (compliance.minorsGuardrailApplied || effectiveConfig.nicheFormat === 'kids_compliant_showcase') {
      segmentType = isLast ? 'cta' : 'compliant_flatlay';
      if (isFirst) {
        visualAction = `Clean overhead flat-lay of ${product.title} laid neatly on warm linen surface with dynamic zoom-in and animated spec badge.`;
        cameraMove = 'Smooth top-down push-in zoom with gentle 15° tilt reveal.';
        onScreenText = `${product.title.slice(0, 32)} • ${product.price}`;
        voiceoverLine = hookLine;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Dynamic overhead flat-lay showcase of ${product.title} arranged neatly on warm neutral linen table, soft natural daylight, crisp focus on stitching and pattern. ${anchorSentence}`;
      } else if (isLast) {
        visualAction = `Clean product hero shot on minimalist display stand / folded flat-lay with bold price badge and call-to-action space at bottom.`;
        cameraMove = 'Slow pull-back hero reveal leaving clean lower-third negative space for caption/CTA.';
        onScreenText = `STOK TERHAD • ${product.price} 👇`;
        voiceoverLine = body.cta;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Clean tabletop hero display of ${product.title} neatly folded/styled with subtle warm shadow and clean bottom framing for platform button overlay. ${anchorSentence}`;
      } else {
        visualAction =
          idx === 1
            ? `Extreme macro pan across fabric weave, seams, and material quality (${product.specs[0] || 'fine texture'}).`
            : `Invisible mannequin / wooden hanger 45° turntable presentation highlighting cutting, silhouette, and finish (${product.specs[1] || 'clean tailoring'}).`;
        cameraMove = idx === 1 ? 'Slow horizontal macro slider glide across material.' : 'Smooth 45° orbit pan around garment on wooden hanger.';
        onScreenText = (product.specs[idx - 1] || 'Kualiti Kemas & Selesa').slice(0, 42);
        voiceoverLine = idx === 1 ? body.middle1 : body.middle2;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. ${visualAction} ${anchorSentence}`;
      }
    } else if (effectiveConfig.nicheFormat === 'raya_fashion_realism') {
      segmentType = isLast ? 'cta' : 'apparel_showcase';
      if (isFirst) {
        visualAction = `Malaysian adult model wearing ${product.title} standing in warm sunlit Malaysian terrace home corridor, subtle natural turn showing exact cutting and drape.`;
        cameraMove = 'Medium-full vertical tracking shot, natural handheld breathing motion.';
        onScreenText = `KOLEKSI RAYA • ${product.price}`;
        voiceoverLine = hookLine;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Adult Malaysian fashion model wearing the exact ${product.title} in warm sunlit home courtyard, natural modest posture, slow gentle movement to showcase true drape without changing fabric pattern or lace. ${anchorSentence}`;
      } else if (isLast) {
        visualAction = `Full-length confident stance in warm golden daylight showing complete silhouette and sleeve/hem detail with lower-third space for CTA.`;
        cameraMove = 'Gentle tilt up from hem details to mid-shot hero frame.';
        onScreenText = `CEPAT SEBELUM SAIZ HABIS 👇`;
        voiceoverLine = body.cta;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Full-length natural daylight showcase of adult Malaysian model in ${product.title}, subtle breeze moving fabric hem naturally, crisp faithful texture. ${anchorSentence}`;
      } else {
        visualAction =
          idx === 1
            ? `Close-up detail shot of fabric texture, embroidery/lace, and stitching (${product.specs[0] || 'fine material'}).`
            : `Natural movement demo showing breathability, sleeve cutting, and comfortable fit (${product.specs[1] || 'easy movement'}).`;
        cameraMove = idx === 1 ? 'Slow macro push-in on fabric and lace detail.' : 'Smooth side-angle medium shot.';
        onScreenText = (product.specs[idx - 1] || 'Kain Sejuk & Cutting Kemas').slice(0, 42);
        voiceoverLine = idx === 1 ? body.middle1 : body.middle2;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. ${visualAction} ${anchorSentence}`;
      }
    } else {
      // Hybrid 3D UGC (scenes 2+) or Pure UGC Demo
      segmentType = isLast ? 'cta' : 'ugc_demo';
      if (isFirst) {
        visualAction = `POV handheld opening shot showing the everyday problem, immediately introducing ${product.title} held in hand.`;
        cameraMove = 'Fast handheld POV snap-zoom to product in natural Malaysian home lighting.';
        onScreenText = `WAJIB ADA KAT RUMAH! (${product.price})`;
        voiceoverLine = hookLine;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Authentic handheld POV shot in a real Malaysian home setting, adult hand holding ${product.title} up to natural daylight, crisp focus on actual product body. ${anchorSentence}`;
      } else if (isLast) {
        visualAction = `Satisfying after-result shot with ${product.title} placed neatly in frame, thumbs-up / clean reveal leaving lower-third clear for CTA.`;
        cameraMove = 'Steady handheld hero reveal with slight pull-back.';
        onScreenText = `CEK HARGA PROMO SEKARANG 👇`;
        voiceoverLine = body.cta;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Clean real-world after-result tabletop shot of ${product.title} in everyday Malaysian home environment, crisp product visibility, warm natural lighting. ${anchorSentence}`;
      } else {
        const specLine = product.specs[idx - 1] || product.specs[0] || 'practical everyday action';
        visualAction = `Hands-on real-world demo showcasing: ${specLine}.`;
        cameraMove = idx % 2 === 1 ? 'Close-up handheld demonstration angle.' : 'Over-the-shoulder POV real-use shot.';
        onScreenText = specLine.slice(0, 44);
        voiceoverLine = idx === 1 ? body.middle1 : body.middle2;
        rawPrompt = `Vertical ${effectiveConfig.aspectRatio}. ${styleDesc}. Authentic real-world demonstration of ${product.title} in use (${specLine}), natural Malaysian household background, realistic physics and lighting. ${anchorSentence}`;
      }
    }

    const { sanitized, negativePromptAddon } = sanitizePromptForCompliance(
      rawPrompt,
      compliance.minorsGuardrailApplied
    );

    return {
      sceneNumber: idx + 1,
      startSec,
      endSec,
      segmentType,
      visualAction,
      cameraMove,
      onScreenText,
      voiceoverLine,
      referenceImageHints: hints,
      imageToVideoPrompt: sanitized,
      negativePrompt: negativePromptAddon,
    };
  });

  const storyboard: StoryboardOutput = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    generatorMode: 'offline_template',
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
    totalDurationSec,
    scenes,
  };

  const sceneConfig = needs3D
    ? buildOfflineSceneConfig(product, effectiveConfig)
    : undefined;

  const platformBlocks: PlatformCopyBlock[] = effectiveConfig.platforms.map((platform) =>
    buildOfflinePlatformCopy(platform, product, effectiveConfig, hookLine, compliance)
  );

  const captions: CaptionsAndCopyOutput = {
    productTitle: product.title,
    language: effectiveConfig.language,
    platforms: platformBlocks,
    shopeeAiDisclosureChecklist: getShopeeAiDisclosureChecklist(
      compliance.minorsGuardrailApplied
    ),
    complianceReport: compliance,
  };

  return { storyboard, sceneConfig, captions };
}

function buildOfflinePlatformCopy(
  platform: TargetPlatform,
  product: ProductInput,
  config: PipelineConfig,
  hookLine: string,
  compliance: ComplianceReport
): PlatformCopyBlock {
  const shortSpecs = product.specs.slice(0, 3).map((s) => `• ${s}`).join('\n');
  const noteExtra = product.commissionNotes ? `\nNota promo: ${product.commissionNotes}` : '';

  if (platform === 'shopee_video') {
    const rawCaption =
      `${hookLine}\n\n` +
      `${product.title} (${product.price})\n${shortSpecs}${noteExtra}\n\n` +
      `Nak grab sebelum baucar habis? Tekan Beg Oren kat bawah sekarang! 🧡`;
    const { cleaned, warnings } = sanitizePlatformCopy(platform, rawCaption);
    return {
      platform,
      platformLabel: 'Shopee Video (Orange Bag CTA + AI-Label Reminder)',
      hookTitle: `${product.title.slice(0, 52)} — ${product.price}`,
      caption: cleaned,
      hashtags: ['#ShopeeVideoMY', '#ShopeeFindsMY', '#RacunShopee', '#BegOren', '#BarangRumahMY'],
      pinnedComment: `Link produk ada di Beg Oren 🧡 Harga semasa sekitar ${product.price} (jangan lupa claim baucar sebelum checkout!).`,
      ctaLine: 'Tekan Beg Oren di bawah sekarang sebelum stok/baucar habis! 🧡',
      complianceNotes: [
        'Wajib hidupkan label "AI-Generated Content" / "Kandungan Dijana AI" semasa upload di Shopee Video.',
        ...warnings,
      ],
    };
  }

  if (platform === 'tiktok') {
    const rawCaption =
      `${hookLine}\n\n` +
      `${product.title} (${product.price})\n${shortSpecs}\n\n` +
      `Memang berbaloi untuk kegunaan harian. Korang pernah cuba benda macam ni? Komen kat bawah!`;
    const { cleaned, warnings } = sanitizePlatformCopy(platform, rawCaption);
    return {
      platform,
      platformLabel: 'TikTok (Clean — Zero Shopee / Beg Oren Mentions)',
      hookTitle: `${product.title.slice(0, 52)}`,
      caption: cleaned,
      hashtags: ['#TikTokMalaysia', '#RacunTikTok', '#BarangBestMY', '#ReviewJujur', '#TipsRumahMY'],
      pinnedComment: `Siapa nak detail produk ni, boleh tengok pautan di profil / beg kuning ya! ✨`,
      ctaLine: 'Simpan video ni & cek pautan di profil sebelum stok habis!',
      complianceNotes: [
        'Cross-platform check passed: all "Shopee" / "Beg Oren" mentions automatically removed for TikTok safety.',
        ...(compliance.minorsGuardrailApplied
          ? ['Kids/Minors guardrail active: product-only / flat-lay visual format.']
          : []),
        ...warnings,
      ],
    };
  }

  // Threads / IG Reels
  const rawCaption =
    `${hookLine}\n\n` +
    `Baru jumpa ${product.title} (${product.price}) yang betul-betul kemas:\n${shortSpecs}\n\n` +
    `Link pembelian: ${product.shopeeUrl || '[Tampal link affiliate anda di sini]'}`;
  const { cleaned, warnings } = sanitizePlatformCopy(platform, rawCaption);
  return {
    platform,
    platformLabel: 'Threads / IG Reels (Link-in-Caption Copy)',
    hookTitle: `Review ringkas: ${product.title.slice(0, 48)}`,
    caption: cleaned,
    hashtags: ['#MalaysiaFinds', '#ReelsMalaysia', '#ThreadsMY', '#HomeFindsMY', '#AffiliateMY'],
    pinnedComment: `Link terus ke produk: ${product.shopeeUrl || '[Tampal link affiliate anda di sini]'} — save post ni supaya senang cari nanti!`,
    ctaLine: 'Save post ini & klik link di caption / komen pertama.',
    complianceNotes: [
      'Include clear affiliate disclosure (e.g., #ad / #affiliate) if required by your account settings.',
      ...warnings,
    ],
  };
}
