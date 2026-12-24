import React, { useState } from 'react';
import type { GeneratedPackResponse } from '../lib/api';

interface OutputPreviewProps {
  pack: GeneratedPackResponse;
  onStartOver: () => void;
  onOpenGitHubModal: () => void;
  serverConnected: boolean;
}

type TabKey = 'prompts' | 'captions' | 'storyboard' | 'scene3d' | 'logs';

export const OutputPreview: React.FC<OutputPreviewProps> = ({
  pack,
  onStartOver,
  onOpenGitHubModal,
  serverConnected,
}) => {
  const [tab, setTab] = useState<TabKey>('prompts');
  const [copied, setCopied] = useState(false);

  const getCurrentText = (): string => {
    switch (tab) {
      case 'prompts':
        return pack.videoPromptsMd;
      case 'captions':
        return pack.captionsAndCopyMd;
      case 'storyboard':
        return JSON.stringify(pack.storyboard, null, 2);
      case 'scene3d':
        return pack.sceneConfig ? JSON.stringify(pack.sceneConfig, null, 2) : '';
      case 'logs':
        return pack.logs.join('\n');
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(getCurrentText());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadFile = () => {
    const map: Record<TabKey, { name: string; type: string }> = {
      prompts: { name: `${pack.slug}_video_prompts.md`, type: 'text/markdown' },
      captions: { name: `${pack.slug}_captions_and_copy.md`, type: 'text/markdown' },
      storyboard: { name: `${pack.slug}_storyboard.json`, type: 'application/json' },
      scene3d: { name: `${pack.slug}_scene_config.json`, type: 'application/json' },
      logs: { name: `${pack.slug}_logs.txt`, type: 'text/plain' },
    };
    const meta = map[tab];
    const blob = new Blob([getCurrentText()], { type: meta.type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meta.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="sheet">
      <div className="section-head">
        <h2>Step 3 — Your Video Production Pack Is Ready!</h2>
        <p>
          Saved under <code>/output/{pack.slug}/</code> ({pack.generatorMode.replace(/_/g, ' ')}).
          Copy prompts straight into Google Flow / Veo / Kling, or send to GitHub Cloud to render
          3D clips & voiceover automatically.
        </p>
      </div>

      {!serverConnected && (
        <div className="banner warn">
          <strong>Cloud / GitHub Pages Mode:</strong> You are viewing an instant browser preview.
          Tap <strong>Send to GitHub Cloud Runner</strong> below to run Gemini Vision, Three.js 9:16
          video rendering, Malay Neural Voiceover, and FFmpeg stitching automatically on GitHub
          Actions!
        </div>
      )}

      {(pack.finalVideoUrl || pack.rendered3dUrl || pack.voiceoverUrl) && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 14,
            marginBottom: 18,
          }}
        >
          {pack.finalVideoUrl && (
            <div className="choice-card">
              <div className="choice-title">Final Stitched Video</div>
              <video
                src={pack.finalVideoUrl}
                controls
                style={{ width: '100%', maxHeight: 360, borderRadius: 10, marginTop: 8 }}
              />
            </div>
          )}
          {pack.rendered3dUrl && (
            <div className="choice-card">
              <div className="choice-title">Three.js 3D Cutaway Clip</div>
              <video
                src={pack.rendered3dUrl}
                controls
                style={{ width: '100%', maxHeight: 360, borderRadius: 10, marginTop: 8 }}
              />
            </div>
          )}
          {pack.voiceoverUrl && (
            <div className="choice-card">
              <div className="choice-title">Generated Neural Voiceover</div>
              <audio src={pack.voiceoverUrl} controls style={{ width: '100%', marginTop: 10 }} />
            </div>
          )}
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={`pill-btn${tab === 'prompts' ? ' selected' : ''}`}
          onClick={() => setTab('prompts')}
        >
          video_prompts.md
        </button>
        <button
          type="button"
          className={`pill-btn${tab === 'captions' ? ' selected' : ''}`}
          onClick={() => setTab('captions')}
        >
          captions_and_copy.md
        </button>
        <button
          type="button"
          className={`pill-btn${tab === 'storyboard' ? ' selected' : ''}`}
          onClick={() => setTab('storyboard')}
        >
          storyboard.json
        </button>
        {pack.sceneConfig && (
          <button
            type="button"
            className={`pill-btn${tab === 'scene3d' ? ' selected' : ''}`}
            onClick={() => setTab('scene3d')}
          >
            scene_config.json (3D)
          </button>
        )}
        <button
          type="button"
          className={`pill-btn${tab === 'logs' ? ' selected' : ''}`}
          onClick={() => setTab('logs')}
        >
          Run Log ({pack.logs.length})
        </button>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-dark" onClick={handleCopy}>
          {copied ? 'Copied! ✓' : 'Copy Current File'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleDownloadFile}>
          Download File
        </button>
        <button type="button" className="btn btn-primary" onClick={onOpenGitHubModal}>
          Send to GitHub Cloud Runner ☁️
        </button>
      </div>

      <pre className="code-block">{getCurrentText()}</pre>

      <div className="actions-bar">
        <button type="button" className="btn btn-secondary" onClick={onStartOver}>
          ← Create Another Product Video
        </button>
      </div>
    </section>
  );
};
