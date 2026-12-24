import React, { useEffect, useState } from 'react';
import {
  buildBrowserPreviewPack,
  buildQueueItemPayload,
  checkLocalServerHealth,
  slugify,
  type FormConfig,
  type FormProduct,
  type GeneratedPackResponse,
  type ServerHealth,
} from './lib/api';
import { IntakeStep } from './components/IntakeStep';
import { ConfigStep } from './components/ConfigStep';
import { OutputPreview } from './components/OutputPreview';
import { GitHubSubmitModal } from './components/GitHubSubmitModal';

const INITIAL_PRODUCT: FormProduct = {
  shopeeUrl: '',
  title: '',
  price: '',
  specsText: '',
  commissionNotes: '',
  rawPasteText: '',
  containsMinors: false,
  photos: [],
};

const INITIAL_CONFIG: FormConfig = {
  nicheFormat: 'everyday_hybrid_3d_ugc',
  visualStyle: 'raw_iphone_ugc',
  language: 'bm_santai',
  hookStyle: 'pain_point',
  pacing: 'standard_25_30s',
  generationEngine: 'threejs_auto_render',
  aspectRatio: '9:16',
  platforms: ['shopee_video', 'tiktok'],
  postingMode: 'local_export',
  threeD: {
    preset: 'layered_stack',
    explodeDistance: 1.35,
    durationSeconds: 5,
    fps: 30,
  },
  voiceover: {
    enabled: true,
    voice: 'ms-MY-YasminNeural',
    burnSubtitles: true,
  },
};

export default function App() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [product, setProduct] = useState<FormProduct>(INITIAL_PRODUCT);
  const [config, setConfig] = useState<FormConfig>(INITIAL_CONFIG);
  const [health, setHealth] = useState<ServerHealth>({
    connected: false,
    geminiConfigured: false,
    ffmpegAvailable: false,
    shopeeApiEnabled: false,
  });
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pack, setPack] = useState<GeneratedPackResponse | null>(null);
  const [showGitHubModal, setShowGitHubModal] = useState(false);

  useEffect(() => {
    checkLocalServerHealth().then(setHealth);
  }, []);

  // Auto-enforce Kids/Minors format lock immediately when toggled
  const handleProductChange = (next: FormProduct) => {
    setProduct(next);
    if (
      next.containsMinors &&
      (config.nicheFormat === 'raya_fashion_realism' || config.nicheFormat === 'pure_ugc_demo')
    ) {
      setConfig((prev) => ({
        ...prev,
        nicheFormat: 'kids_compliant_showcase',
        threeD: { ...prev.threeD, preset: 'apparel_showcase' },
      }));
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg('');

    try {
      if (!health.connected) {
        const preview = buildBrowserPreviewPack(product, config);
        setPack(preview);
        setStep(3);
        return;
      }

      const slug = slugify(product.title || 'shopee-product');
      const uploadedRefs = [];

      for (const photo of product.photos) {
        if (photo.file) {
          const fd = new FormData();
          fd.append('photos', photo.file);
          fd.append('role', photo.role);
          const upRes = await fetch(`/api/upload/${encodeURIComponent(slug)}`, {
            method: 'POST',
            body: fd,
          });
          if (upRes.ok) {
            const upData = await upRes.json();
            if (upData.uploaded?.[0]) {
              uploadedRefs.push({
                path: upData.uploaded[0].path,
                label: upData.uploaded[0].label,
                role: photo.role,
              });
            }
          }
        } else {
          uploadedRefs.push({
            path: photo.path,
            label: photo.label,
            role: photo.role,
          });
        }
      }

      const payload = buildQueueItemPayload(product, config);
      payload.product.referenceImages = uploadedRefs;

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: payload.slug,
          product: payload.product,
          config: payload.config,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Generation failed');
      }

      const toPublicUrl = (absPath?: string) => {
        if (!absPath) return undefined;
        const idx = absPath.lastIndexOf('/output/');
        return idx >= 0 ? absPath.slice(idx) : undefined;
      };

      setPack({
        slug: data.result.slug,
        generatorMode: data.result.generatorMode,
        storyboard: data.contents.storyboard,
        videoPromptsMd: data.contents.videoPromptsMd,
        captionsAndCopyMd: data.contents.captionsAndCopyMd,
        sceneConfig: data.contents.sceneConfig,
        logs: data.result.logs || [],
        rendered3dUrl: toPublicUrl(data.result.files.rendered3dVideo),
        finalVideoUrl: toPublicUrl(data.result.files.finalStitchedVideo),
        voiceoverUrl: toPublicUrl(data.result.files.voiceoverMp3),
      });
      setStep(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="brand-title">Shopee &amp; TikTok Affiliate Video Studio</h1>
          <p className="brand-subtitle">
            Turn any Shopee link &amp; product photos into compliant storyboards, image-anchored AI
            prompts, Three.js 3D cutaways, Malay voiceovers, and platform-safe captions.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="mode-chip">
            <span className={`status-dot${health.connected ? '' : ' cloud'}`} />
            {health.connected
              ? health.geminiConfigured
                ? 'Local Studio • Gemini Vision Active'
                : 'Local Studio • Offline Template Mode'
              : 'GitHub Pages / Cloud Form Mode'}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.84rem' }}
            onClick={() => setShowGitHubModal(true)}
          >
            Send to GitHub ☁️
          </button>
        </div>
      </header>

      <nav className="stepper" aria-label="Pipeline steps">
        <button
          type="button"
          className={`step-btn${step === 1 ? ' active' : ''}`}
          onClick={() => setStep(1)}
        >
          <span className="step-num">1</span>
          <span className="step-label">
            <strong>Product &amp; Photos</strong>
            <span>Shopee link, Smart Paste &amp; safety check</span>
          </span>
        </button>

        <button
          type="button"
          className={`step-btn${step === 2 ? ' active' : ''}`}
          onClick={() => setStep(2)}
        >
          <span className="step-num">2</span>
          <span className="step-label">
            <strong>Style &amp; Engine</strong>
            <span>Format, BM/Manglish VO, 3D &amp; platforms</span>
          </span>
        </button>

        <button
          type="button"
          className={`step-btn${step === 3 ? ' active' : ''}`}
          onClick={() => pack && setStep(3)}
          disabled={!pack}
        >
          <span className="step-num">3</span>
          <span className="step-label">
            <strong>Prompts &amp; Export</strong>
            <span>Copy pack, 3D clip &amp; GitHub Cloud run</span>
          </span>
        </button>
      </nav>

      {errorMsg && <div className="banner warn">{errorMsg}</div>}

      {step === 1 && (
        <IntakeStep
          product={product}
          onChange={handleProductChange}
          serverConnected={health.connected}
          onNext={() => setStep(2)}
        />
      )}

      {step === 2 && (
        <ConfigStep
          config={config}
          containsMinors={product.containsMinors}
          onChange={setConfig}
          onBack={() => setStep(1)}
          onGenerate={handleGenerate}
          generating={generating}
          serverConnected={health.connected}
        />
      )}

      {step === 3 && pack && (
        <OutputPreview
          pack={pack}
          serverConnected={health.connected}
          onStartOver={() => {
            setPack(null);
            setStep(1);
          }}
          onOpenGitHubModal={() => setShowGitHubModal(true)}
        />
      )}

      {showGitHubModal && (
        <GitHubSubmitModal
          product={product}
          config={config}
          onClose={() => setShowGitHubModal(false)}
        />
      )}
    </main>
  );
}
