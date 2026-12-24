import React, { useState } from 'react';
import {
  buildQueueItemPayload,
  type FormConfig,
  type FormProduct,
} from '../lib/api';

interface GitHubSubmitModalProps {
  product: FormProduct;
  config: FormConfig;
  onClose: () => void;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const GitHubSubmitModal: React.FC<GitHubSubmitModalProps> = ({
  product,
  config,
  onClose,
}) => {
  const [repo, setRepo] = useState(
    () => localStorage.getItem('gh_repo') || 'yuntommy99/shopee-affiliate-video-pipeline'
  );
  const [token, setToken] = useState(() => localStorage.getItem('gh_token') || '');
  const [mode, setMode] = useState<'issue' | 'direct' | 'json'>('issue');
  const [statusMsg, setStatusMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const payload = buildQueueItemPayload(product, config);

  const saveSettings = (nextRepo: string, nextToken: string) => {
    setRepo(nextRepo);
    setToken(nextToken);
    localStorage.setItem('gh_repo', nextRepo);
    if (nextToken) localStorage.setItem('gh_token', nextToken);
  };

  const buildPreFilledIssueUrl = () => {
    const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    const params = new URLSearchParams({
      template: 'new-video-request.yml',
      title: `[Video] ${payload.product.title}`,
      shopee_url: payload.product.shopeeUrl,
      product_title: payload.product.title,
      price: payload.product.price,
      specs: payload.product.specs.join('\n'),
      commission_notes: payload.product.commissionNotes,
    });
    return `https://github.com/${cleanRepo}/issues/new?${params.toString()}`;
  };

  const handleDirectSubmit = async () => {
    const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    if (!cleanRepo.includes('/') || !token.trim()) {
      setStatusMsg('Please enter both your GitHub repo (username/repo) and Personal Access Token.');
      return;
    }

    setSubmitting(true);
    setStatusMsg('Uploading to GitHub...');
    try {
      const headers = {
        Authorization: `Bearer ${token.trim()}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      };

      // 1. Upload any selected photos into inputs/<slug>/
      const uploadedRefs = [];
      for (const photo of product.photos) {
        if (!photo.file) continue;
        const safeName = photo.label.replace(/[^a-zA-Z0-9._-]/g, '_');
        const repoPath = `inputs/${payload.slug}/${safeName}`;
        const buf = await photo.file.arrayBuffer();
        const putRes = await fetch(
          `https://api.github.com/repos/${cleanRepo}/contents/${repoPath}`,
          {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              message: `Add product photo ${safeName} for ${payload.slug}`,
              content: arrayBufferToBase64(buf),
            }),
          }
        );
        if (putRes.ok) {
          uploadedRefs.push({ path: repoPath, label: safeName, role: photo.role });
        }
      }

      // 2. Fetch current products.json
      const getRes = await fetch(
        `https://api.github.com/repos/${cleanRepo}/contents/products.json`,
        { headers }
      );
      if (!getRes.ok) {
        throw new Error(`Could not read products.json from ${cleanRepo} (HTTP ${getRes.status}).`);
      }
      const fileData = await getRes.json();
      const decoded = JSON.parse(atob(fileData.content.replace(/\n/g, '')));
      const nextItem = {
        ...payload,
        product: {
          ...payload.product,
          referenceImages:
            uploadedRefs.length > 0 ? uploadedRefs : payload.product.referenceImages,
        },
      };
      decoded.items = [nextItem, ...(decoded.items || [])];

      // 3. Commit updated products.json (automatically triggers GitHub Actions!)
      const updateRes = await fetch(
        `https://api.github.com/repos/${cleanRepo}/contents/products.json`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `Queue affiliate video: ${payload.product.title}`,
            content: btoa(unescape(encodeURIComponent(JSON.stringify(decoded, null, 2) + '\n'))),
            sha: fileData.sha,
          }),
        }
      );

      if (!updateRes.ok) {
        throw new Error(`Failed updating products.json (HTTP ${updateRes.status}).`);
      }

      setStatusMsg(
        `Success! Queued "${payload.product.title}" in ${cleanRepo}. GitHub Actions is now running in the cloud — check your repo's Actions tab in ~2 minutes!`
      );
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Send to GitHub Cloud Runner</h2>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '6px 12px' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <p style={{ marginTop: 0, color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
          No PC needed! Send this job to GitHub Actions to run Gemini Vision, Three.js 9:16 3D
          cutaway rendering, Malay Neural Voiceover, and FFmpeg stitching automatically.
        </p>

        <div className="tabs">
          <button
            type="button"
            className={`pill-btn${mode === 'issue' ? ' selected' : ''}`}
            onClick={() => setMode('issue')}
          >
            1. Easy No-Token Form (Recommended)
          </button>
          <button
            type="button"
            className={`pill-btn${mode === 'direct' ? ' selected' : ''}`}
            onClick={() => setMode('direct')}
          >
            2. 1-Click Direct Submit
          </button>
          <button
            type="button"
            className={`pill-btn${mode === 'json' ? ' selected' : ''}`}
            onClick={() => setMode('json')}
          >
            3. Copy products.json
          </button>
        </div>

        <div className="field" style={{ marginBottom: 14 }}>
          <label htmlFor="gh-repo">Your GitHub Repository (username/repo-name)</label>
          <input
            id="gh-repo"
            className="input"
            value={repo}
            onChange={(e) => saveSettings(e.target.value, token)}
            placeholder="yourname/shopee-affiliate-video-pipeline"
          />
        </div>

        {mode === 'issue' && (
          <div>
            <div className="banner safe">
              <strong>Zero tokens or coding needed:</strong> Clicking below opens your pre-filled
              GitHub form on iPhone or desktop. Just attach your product photos there and tap{' '}
              <strong>Submit new issue</strong> — GitHub replies with your ready-to-post pack &
              downloadable video!
            </div>
            <a
              className="btn btn-primary"
              style={{ textDecoration: 'none', width: '100%' }}
              href={buildPreFilledIssueUrl()}
              target="_blank"
              rel="noreferrer"
            >
              Open Pre-filled GitHub Video Request Form →
            </a>
          </div>
        )}

        {mode === 'direct' && (
          <div>
            <div className="field" style={{ marginBottom: 14 }}>
              <label htmlFor="gh-token">
                GitHub Personal Access Token (saved only inside your browser)
              </label>
              <input
                id="gh-token"
                className="input"
                type="password"
                value={token}
                onChange={(e) => saveSettings(repo, e.target.value)}
                placeholder="ghp_... (needs Contents: Read & Write permission)"
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={submitting}
              onClick={handleDirectSubmit}
            >
              {submitting ? 'Submitting to GitHub...' : 'Upload Photos & Trigger Cloud Run Now'}
            </button>
            {statusMsg && (
              <div className="banner safe" style={{ marginTop: 12 }}>
                {statusMsg}
              </div>
            )}
          </div>
        )}

        {mode === 'json' && (
          <div>
            <p className="field-help" style={{ marginBottom: 8 }}>
              Paste this block inside the <code>&quot;items&quot;: [...]</code> array in{' '}
              <code>products.json</code> on GitHub:
            </p>
            <pre className="code-block" style={{ maxHeight: 260 }}>
              {JSON.stringify(payload, null, 2)}
            </pre>
            <button
              type="button"
              className="btn btn-dark"
              style={{ marginTop: 10 }}
              onClick={() => navigator.clipboard.writeText(JSON.stringify(payload, null, 2))}
            >
              Copy JSON Block
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
