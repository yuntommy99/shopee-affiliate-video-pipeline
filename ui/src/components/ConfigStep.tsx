import React from 'react';
import type {
  FormConfig,
  GenerationEngine,
  HookStyle,
  LanguageOption,
  NicheFormat,
  PacingOption,
  TargetPlatform,
  ThreeDPreset,
  VisualStyle,
} from '../lib/api';

interface ConfigStepProps {
  config: FormConfig;
  containsMinors: boolean;
  onChange: (next: FormConfig) => void;
  onBack: () => void;
  onGenerate: () => void;
  generating: boolean;
  serverConnected: boolean;
}

const FORMATS: Array<{
  id: NicheFormat;
  title: string;
  desc: string;
  blockedForMinors?: boolean;
}> = [
  {
    id: 'raya_fashion_realism',
    title: 'Raya Fashion / Apparel (Image-Anchored)',
    desc: 'Adult Malaysian model showcase strictly locked to seller photos so lace, fabric & cutting do not morph.',
    blockedForMinors: true,
  },
  {
    id: 'everyday_hybrid_3d_ugc',
    title: 'Everyday Problem-Solver (Hybrid 3D + UGC)',
    desc: '0–5s Three.js 3D exploded cutaway explaining how it works -> 5–20s realistic UGC product-in-action demo.',
  },
  {
    id: 'pure_ugc_demo',
    title: 'Pure UGC Product Demo',
    desc: 'Fast, raw handheld smartphone style: problem -> solution -> strong CTA.',
    blockedForMinors: true,
  },
  {
    id: 'kids_compliant_showcase',
    title: 'Kids / Compliant Showcase (No AI Minors)',
    desc: 'Dynamic flat-lay zoom, fabric macro pan, wooden hanger/mannequin & animated spec callouts.',
  },
];

const STYLES: Array<{ id: VisualStyle; title: string; desc: string }> = [
  {
    id: 'raw_iphone_ugc',
    title: 'Raw iPhone UGC',
    desc: 'Handheld drift, natural Malaysian daylight, real home/terrace background.',
  },
  {
    id: 'clean_studio',
    title: 'Clean Studio / Minimalist',
    desc: 'Warm neutral tones, soft shadows, crisp product texture focus.',
  },
  {
    id: 'cinematic_35mm',
    title: 'Cinematic 35mm Film',
    desc: 'Warm vintage color grade, shallow depth of field, golden highlights.',
  },
  {
    id: '3d_technical_cutaway',
    title: '3D Technical Cutaway',
    desc: 'Matte clay / X-ray shader, smooth camera orbit, labeled Three.js layers.',
  },
];

const LANGUAGES: Array<{ id: LanguageOption; label: string }> = [
  { id: 'bm_santai', label: 'Bahasa Melayu (Santai / Casual)' },
  { id: 'manglish', label: 'Manglish (BM + English)' },
  { id: 'english_global', label: 'English (Global)' },
];

const HOOKS: Array<{ id: HookStyle; label: string }> = [
  { id: 'pain_point', label: 'Pain-Point ("Penat tengok...")' },
  { id: 'curiosity_myth_bust', label: 'Curiosity / Myth-Bust' },
  { id: 'direct_visual_proof', label: 'Direct Visual Proof' },
  { id: 'raya_urgency', label: 'Raya Urgency ("Jangan beli lambat...")' },
];

const PACINGS: Array<{ id: PacingOption; label: string }> = [
  { id: 'fast_15s', label: 'Fast TikTok/Shopee (15s)' },
  { id: 'standard_25_30s', label: 'Standard Explainer (25–30s)' },
  { id: 'detailed_45s', label: 'Detailed Review (45s)' },
];

const ENGINES: Array<{ id: GenerationEngine; title: string; desc: string }> = [
  {
    id: 'prompt_pack_only',
    title: 'Prompt Pack Only (Flow / Veo / Kling)',
    desc: 'Fastest! Outputs copy-pasteable image-anchored prompts, storyboard & captions with zero rendering wait.',
  },
  {
    id: 'threejs_auto_render',
    title: 'Three.js 3D Auto-Render + Prompt Pack',
    desc: 'Auto-renders a 9:16 (1080×1920) 3D exploded-view cutaway video + voiceover + FFmpeg stitch script.',
  },
  {
    id: 'automated_api',
    title: 'Full Automated API (Gemini + Veo + 3D)',
    desc: 'Generates scripts via Gemini, 3D clip via Three.js, and video clips via Google Veo API (.env key).',
  },
];

const THREED_PRESETS: Array<{ id: ThreeDPreset; label: string }> = [
  { id: 'layered_stack', label: 'Layered Stack (Filters, Pads, Cookware)' },
  { id: 'bottle_dispenser', label: 'Bottle / Spray / Dispenser' },
  { id: 'box_gadget', label: 'Box / Gadget / Appliance' },
  { id: 'apparel_showcase', label: 'Apparel / Flat-Lay Card Fan' },
];

const PLATFORMS: Array<{ id: TargetPlatform; label: string; desc: string }> = [
  {
    id: 'shopee_video',
    label: 'Shopee Video',
    desc: 'Includes Beg Oren CTA + AI-Generated disclosure checklist.',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    desc: 'Clean copy — strictly strips all Shopee / Beg Oren mentions.',
  },
  {
    id: 'threads_ig',
    label: 'Threads / IG Reels',
    desc: 'Link-in-caption & pinned comment copy.',
  },
];

export const ConfigStep: React.FC<ConfigStepProps> = ({
  config,
  containsMinors,
  onChange,
  onBack,
  onGenerate,
  generating,
  serverConnected,
}) => {
  const togglePlatform = (platform: TargetPlatform) => {
    const exists = config.platforms.includes(platform);
    const next = exists
      ? config.platforms.filter((p) => p !== platform)
      : [...config.platforms, platform];
    if (next.length > 0) {
      onChange({ ...config, platforms: next });
    }
  };

  const showThreeDOptions =
    config.nicheFormat === 'everyday_hybrid_3d_ugc' ||
    config.visualStyle === '3d_technical_cutaway' ||
    config.generationEngine === 'threejs_auto_render';

  return (
    <section className="sheet">
      <div className="section-head">
        <h2>Step 2 — Pick Your Creative & Technical Options</h2>
        <p>
          Just click the cards that match the video you want. Everything is pre-configured with safe
          Malaysian affiliate defaults.
        </p>
      </div>

      {containsMinors && (
        <div className="banner safe">
          <strong>Kids / Minors Guardrail Active:</strong> Realistic AI child/human formats are
          automatically locked off so your video complies with Shopee Video&apos;s AI UGC policy.
        </div>
      )}

      <div className="config-group">
        <h3>A. Content Niche & Video Format</h3>
        <div className="choice-grid">
          {FORMATS.map((item) => {
            const disabled = Boolean(containsMinors && item.blockedForMinors);
            const selected = config.nicheFormat === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`choice-card${selected ? ' selected' : ''}`}
                disabled={disabled}
                onClick={() => onChange({ ...config, nicheFormat: item.id })}
              >
                <div className="choice-title">{item.title}</div>
                <div className="choice-desc">
                  {disabled ? 'Disabled while "Contains Minors" guardrail is active.' : item.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="config-group">
        <h3>B. Visual & Camera Style</h3>
        <div className="choice-grid">
          {STYLES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`choice-card${config.visualStyle === item.id ? ' selected' : ''}`}
              onClick={() => onChange({ ...config, visualStyle: item.id })}
            >
              <div className="choice-title">{item.title}</div>
              <div className="choice-desc">{item.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="config-group">
        <h3>C. Language, Hook Style & Voiceover Pacing</h3>
        <div className="field-grid">
          <div className="field full">
            <label>Language</label>
            <div className="pill-row">
              {LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`pill-btn${config.language === l.id ? ' selected' : ''}`}
                  onClick={() =>
                    onChange({
                      ...config,
                      language: l.id,
                      voiceover: {
                        ...config.voiceover,
                        voice:
                          l.id === 'english_global'
                            ? 'en-US-JennyNeural'
                            : 'ms-MY-YasminNeural',
                      },
                    })
                  }
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field full">
            <label>Hook Style</label>
            <div className="pill-row">
              {HOOKS.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`pill-btn${config.hookStyle === h.id ? ' selected' : ''}`}
                  onClick={() => onChange({ ...config, hookStyle: h.id })}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field full">
            <label>Voiceover Speed & Video Length</label>
            <div className="pill-row">
              {PACINGS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`pill-btn${config.pacing === p.id ? ' selected' : ''}`}
                  onClick={() => onChange({ ...config, pacing: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="vo-voice">Free Neural Voiceover Audio</label>
            <select
              id="vo-voice"
              className="select"
              value={config.voiceover.enabled ? config.voiceover.voice : 'off'}
              onChange={(e) => {
                const v = e.target.value;
                onChange({
                  ...config,
                  voiceover: {
                    ...config.voiceover,
                    enabled: v !== 'off',
                    voice: v === 'off' ? config.voiceover.voice : v,
                  },
                });
              }}
            >
              <option value="ms-MY-YasminNeural">Bahasa Melayu — Yasmin (Female, Natural MY)</option>
              <option value="ms-MY-OsmanNeural">Bahasa Melayu — Osman (Male, Natural MY)</option>
              <option value="en-SG-LunaNeural">Manglish / SG-MY — Luna (Female)</option>
              <option value="en-US-JennyNeural">English — Jenny (Female)</option>
              <option value="off">Off — Generate SRT subtitles & script text only</option>
            </select>
          </div>

          <div className="field" style={{ justifyContent: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.voiceover.burnSubtitles}
                onChange={(e) =>
                  onChange({
                    ...config,
                    voiceover: { ...config.voiceover, burnSubtitles: e.target.checked },
                  })
                }
              />
              Burn bold TikTok/Shopee subtitles into final MP4
            </label>
          </div>
        </div>
      </div>

      <div className="config-group">
        <h3>D. Video Generation & Rendering Engine</h3>
        <div className="choice-grid three">
          {ENGINES.map((eng) => (
            <button
              key={eng.id}
              type="button"
              className={`choice-card${config.generationEngine === eng.id ? ' selected' : ''}`}
              onClick={() => onChange({ ...config, generationEngine: eng.id })}
            >
              <div className="choice-title">{eng.title}</div>
              <div className="choice-desc">{eng.desc}</div>
            </button>
          ))}
        </div>

        {showThreeDOptions && (
          <div className="field-grid" style={{ marginTop: 14 }}>
            <div className="field">
              <label htmlFor="preset-3d">3D Cutaway Product Shape Preset</label>
              <select
                id="preset-3d"
                className="select"
                value={config.threeD.preset}
                onChange={(e) =>
                  onChange({
                    ...config,
                    threeD: {
                      ...config.threeD,
                      preset: e.target.value as ThreeDPreset,
                    },
                  })
                }
              >
                {THREED_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="explode-dist">
                Explode Separation Distance ({config.threeD.explodeDistance.toFixed(2)}x)
              </label>
              <input
                id="explode-dist"
                type="range"
                min={0.6}
                max={2.2}
                step={0.05}
                value={config.threeD.explodeDistance}
                onChange={(e) =>
                  onChange({
                    ...config,
                    threeD: { ...config.threeD, explodeDistance: Number(e.target.value) },
                  })
                }
              />
            </div>
          </div>
        )}
      </div>

      <div className="config-group">
        <h3>E. Target Platforms & Export Settings</h3>
        <div className="field-grid">
          <div className="field full">
            <label>Select One or Multiple Platforms (Safe Copy Generated for Each)</label>
            <div className="choice-grid three">
              {PLATFORMS.map((p) => {
                const selected = config.platforms.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`choice-card${selected ? ' selected' : ''}`}
                    onClick={() => togglePlatform(p.id)}
                  >
                    <div className="choice-title">
                      {selected ? '✓ ' : ''}
                      {p.label}
                    </div>
                    <div className="choice-desc">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label>Aspect Ratio</label>
            <div className="pill-row">
              {(['9:16', '4:5'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={`pill-btn${config.aspectRatio === ratio ? ' selected' : ''}`}
                  onClick={() => onChange({ ...config, aspectRatio: ratio })}
                >
                  {ratio === '9:16' ? '9:16 Vertical (1080×1920)' : '4:5 Feed (1080×1350)'}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="posting-mode">Export / Posting Mode</label>
            <select
              id="posting-mode"
              className="select"
              value={config.postingMode}
              onChange={(e) =>
                onChange({
                  ...config,
                  postingMode: e.target.value as FormConfig['postingMode'],
                })
              }
            >
              <option value="local_export">Local Export Folder (/output/&lt;product_slug&gt;/)</option>
              <option value="shopee_api_draft_stub">
                Shopee Video API Draft Stub (Disabled until .env keys added)
              </option>
            </select>
          </div>
        </div>
      </div>

      <div className="actions-bar">
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          ← Back to Product Details
        </button>
        <button
          type="button"
          id="btn-generate-pack"
          className="btn btn-primary"
          disabled={generating}
          onClick={onGenerate}
        >
          {generating
            ? 'Generating Production Pack...'
            : serverConnected
              ? 'Generate Video Production Pack ✨'
              : 'Preview Pack & Prepare for GitHub Cloud ✨'}
        </button>
      </div>
    </section>
  );
};
