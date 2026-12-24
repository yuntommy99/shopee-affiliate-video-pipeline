import { z } from 'zod';

export const NicheFormatSchema = z.enum([
  'raya_fashion_realism',
  'everyday_hybrid_3d_ugc',
  'pure_ugc_demo',
  'kids_compliant_showcase',
]);
export type NicheFormat = z.infer<typeof NicheFormatSchema>;

export const VisualStyleSchema = z.enum([
  'raw_iphone_ugc',
  'clean_studio',
  'cinematic_35mm',
  '3d_technical_cutaway',
]);
export type VisualStyle = z.infer<typeof VisualStyleSchema>;

export const LanguageOptionSchema = z.enum([
  'bm_santai',
  'manglish',
  'english_global',
]);
export type LanguageOption = z.infer<typeof LanguageOptionSchema>;

export const HookStyleSchema = z.enum([
  'pain_point',
  'curiosity_myth_bust',
  'direct_visual_proof',
  'raya_urgency',
]);
export type HookStyle = z.infer<typeof HookStyleSchema>;

export const PacingOptionSchema = z.enum([
  'fast_15s',
  'standard_25_30s',
  'detailed_45s',
]);
export type PacingOption = z.infer<typeof PacingOptionSchema>;

export const GenerationEngineSchema = z.enum([
  'prompt_pack_only',
  'automated_api',
  'threejs_auto_render',
]);
export type GenerationEngine = z.infer<typeof GenerationEngineSchema>;

export const AspectRatioSchema = z.enum(['9:16', '4:5']);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const TargetPlatformSchema = z.enum([
  'shopee_video',
  'tiktok',
  'threads_ig',
]);
export type TargetPlatform = z.infer<typeof TargetPlatformSchema>;

export const PostingModeSchema = z.enum([
  'local_export',
  'shopee_api_draft_stub',
]);
export type PostingMode = z.infer<typeof PostingModeSchema>;

export const ThreeDPresetSchema = z.enum([
  'layered_stack',
  'bottle_dispenser',
  'box_gadget',
  'apparel_showcase',
  'custom_glb',
]);
export type ThreeDPreset = z.infer<typeof ThreeDPresetSchema>;

export const ReferenceImageSchema = z.object({
  path: z.string(),
  label: z.string().default('product_photo'),
  role: z
    .enum(['front', 'back', 'closeup_material', 'layers', 'packaging', 'other'])
    .default('front'),
});
export type ReferenceImage = z.infer<typeof ReferenceImageSchema>;

export const ProductInputSchema = z.object({
  shopeeUrl: z.string().default(''),
  title: z.string().default(''),
  price: z.string().default(''),
  specs: z.array(z.string()).default([]),
  commissionNotes: z.string().default(''),
  rawPasteText: z.string().default(''),
  referenceImages: z.array(ReferenceImageSchema).default([]),
  containsMinors: z.boolean().default(false),
});
export type ProductInput = z.infer<typeof ProductInputSchema>;

export const ThreeDConfigSchema = z.object({
  preset: ThreeDPresetSchema.default('layered_stack'),
  explodeDistance: z.number().min(0.2).max(4).default(1.35),
  durationSeconds: z.number().min(3).max(12).default(5),
  fps: z.number().min(15).max(60).default(30),
  customGlbPath: z.string().optional(),
});
export type ThreeDConfig = z.infer<typeof ThreeDConfigSchema>;

export const VoiceoverConfigSchema = z.object({
  enabled: z.boolean().default(true),
  voice: z.string().default('ms-MY-YasminNeural'),
  burnSubtitles: z.boolean().default(true),
});
export type VoiceoverConfig = z.infer<typeof VoiceoverConfigSchema>;

export const PipelineConfigSchema = z.object({
  nicheFormat: NicheFormatSchema.default('everyday_hybrid_3d_ugc'),
  visualStyle: VisualStyleSchema.default('raw_iphone_ugc'),
  language: LanguageOptionSchema.default('bm_santai'),
  hookStyle: HookStyleSchema.default('pain_point'),
  pacing: PacingOptionSchema.default('standard_25_30s'),
  generationEngine: GenerationEngineSchema.default('prompt_pack_only'),
  aspectRatio: AspectRatioSchema.default('9:16'),
  platforms: z.array(TargetPlatformSchema).min(1).default(['shopee_video', 'tiktok']),
  postingMode: PostingModeSchema.default('local_export'),
  threeD: ThreeDConfigSchema.default({}),
  voiceover: VoiceoverConfigSchema.default({}),
});
export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;

export const QueueItemStatusSchema = z.enum(['pending', 'done', 'failed']);
export type QueueItemStatus = z.infer<typeof QueueItemStatusSchema>;

export const QueueItemSchema = z.object({
  id: z.string(),
  slug: z.string().optional(),
  status: QueueItemStatusSchema.default('pending'),
  force: z.boolean().optional(),
  lastRunAt: z.string().optional(),
  lastError: z.string().optional(),
  product: ProductInputSchema,
  config: PipelineConfigSchema,
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export const ProductsQueueFileSchema = z.object({
  version: z.number().default(1),
  notes: z.string().optional(),
  items: z.array(QueueItemSchema).default([]),
});
export type ProductsQueueFile = z.infer<typeof ProductsQueueFileSchema>;

// --- Generated Production Pack Types ---

export interface StoryboardScene {
  sceneNumber: number;
  startSec: number;
  endSec: number;
  segmentType: '3d_cutaway' | 'ugc_demo' | 'apparel_showcase' | 'compliant_flatlay' | 'cta';
  visualAction: string;
  cameraMove: string;
  onScreenText: string;
  voiceoverLine: string;
  referenceImageHints: string[];
  imageToVideoPrompt: string;
  negativePrompt: string;
}

export interface ComplianceReport {
  containsMinorsFlag: boolean;
  minorKeywordsDetected: string[];
  minorsGuardrailApplied: boolean;
  overridesApplied: string[];
  policyWarnings: string[];
  shopeeAiDisclosureRequired: boolean;
  tiktokCrossPlatformCleaned: boolean;
}

export interface StoryboardOutput {
  schemaVersion: '1.0';
  generatedAt: string;
  generatorMode: 'gemini' | 'offline_template';
  productSlug: string;
  product: {
    title: string;
    price: string;
    shopeeUrl: string;
    specs: string[];
    commissionNotes: string;
    referenceImages: ReferenceImage[];
  };
  effectiveConfig: PipelineConfig;
  compliance: ComplianceReport;
  totalDurationSec: number;
  scenes: StoryboardScene[];
}

export interface SceneLayerConfig {
  id: string;
  name: string;
  subtitle: string;
  color: string;
  material: 'matte_clay' | 'translucent_xray' | 'brushed_metal' | 'fabric_weave' | 'gloss_acrylic';
  thickness: number;
  textureImage?: string;
}

export interface SceneConfigOutput {
  schemaVersion: '1.0';
  productTitle: string;
  preset: ThreeDPreset;
  aspectRatio: AspectRatio;
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  explodeDistance: number;
  backgroundColor: string;
  accentColor: string;
  shaderStyle: 'matte_clay' | 'xray_cutaway' | 'clean_studio';
  cameraPath: {
    startAngleDeg: number;
    endAngleDeg: number;
    elevationDeg: number;
    zoomStart: number;
    zoomEnd: number;
  };
  customGlbPath?: string;
  layers: SceneLayerConfig[];
  calloutBadge: string;
}

export interface PlatformCopyBlock {
  platform: TargetPlatform;
  platformLabel: string;
  hookTitle: string;
  caption: string;
  hashtags: string[];
  pinnedComment: string;
  ctaLine: string;
  complianceNotes: string[];
}

export interface CaptionsAndCopyOutput {
  productTitle: string;
  language: LanguageOption;
  platforms: PlatformCopyBlock[];
  shopeeAiDisclosureChecklist: string[];
  complianceReport: ComplianceReport;
}

export interface PipelineRunResult {
  runId?: string;
  slug: string;
  outputDir: string;
  generatorMode: 'gemini' | 'offline_template';
  files: {
    storyboardJson: string;
    videoPromptsMd: string;
    sceneConfigJson?: string;
    captionsAndCopyMd: string;
    variationsAbTestMd?: string;
    publishBundleDir?: string;
    rendered3dVideo?: string;
    veoVideos: string[];
    voiceoverMp3?: string;
    subtitlesSrt?: string;
    subtitlesAss?: string;
    stitchScriptSh: string;
    finalStitchedVideo?: string;
  };
  shopeeDraftResult?: {
    enabled: boolean;
    status: string;
    message: string;
  };
  preflightPassed?: boolean;
  winningVariation?: 'A' | 'B' | 'C';
  estimatedCostUsd?: number;
  compliance: ComplianceReport;
  logs: string[];
}

export {
  slugifyProduct,
  getDimensionsForAspectRatio,
  getTargetDurationSeconds,
} from './helpers.js';
