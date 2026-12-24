import React, { useRef, useState } from 'react';
import {
  parseSmartPasteClient,
  type FormProduct,
  type UploadedPhoto,
} from '../lib/api';

interface IntakeStepProps {
  product: FormProduct;
  onChange: (next: FormProduct) => void;
  serverConnected: boolean;
  onNext: () => void;
}

const PHOTO_ROLES: Array<{ value: UploadedPhoto['role']; label: string }> = [
  { value: 'front', label: 'Front View' },
  { value: 'back', label: 'Back View' },
  { value: 'closeup_material', label: 'Fabric / Material Close-up' },
  { value: 'layers', label: 'Inside / Layers' },
  { value: 'packaging', label: 'Packaging' },
  { value: 'other', label: 'Other Angle' },
];

export const IntakeStep: React.FC<IntakeStepProps> = ({
  product,
  onChange,
  serverConnected,
  onNext,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parseFeedback, setParseFeedback] = useState<string>('');
  const [parsing, setParsing] = useState(false);

  const handleSmartExtract = async () => {
    setParsing(true);
    setParseFeedback('');
    try {
      if (serverConnected) {
        const res = await fetch('/api/parse-shopee', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopeeUrl: product.shopeeUrl,
            rawPasteText: product.rawPasteText,
            title: product.title,
            price: product.price,
            specs: product.specsText
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean),
            commissionNotes: product.commissionNotes,
          }),
        });
        const data = await res.json();
        if (data.enriched) {
          onChange({
            ...product,
            title: data.enriched.title || product.title,
            price: data.enriched.price || product.price,
            specsText:
              data.enriched.specs?.length > 0
                ? data.enriched.specs.join('\n')
                : product.specsText,
            commissionNotes: data.enriched.commissionNotes || product.commissionNotes,
          });
          setParseFeedback(
            (data.parseNotes || []).join(' ') || 'Product details auto-filled!'
          );
          return;
        }
      }

      const extracted = parseSmartPasteClient(product.rawPasteText, product.shopeeUrl);
      onChange({
        ...product,
        shopeeUrl: extracted.shopeeUrl || product.shopeeUrl,
        title: product.title || extracted.title || '',
        price: product.price || extracted.price || '',
        specsText:
          product.specsText ||
          (extracted.specs.length > 0 ? extracted.specs.join('\n') : ''),
        commissionNotes: product.commissionNotes || extracted.commissionNotes || '',
      });
      setParseFeedback('Auto-filled details from your Shopee link & pasted text.');
    } catch {
      setParseFeedback('Could not auto-extract — you can type the title and price directly below.');
    } finally {
      setParsing(false);
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: UploadedPhoto[] = Array.from(files).map((file, idx) => ({
      path: `inputs/uploads/${file.name}`,
      label: file.name,
      role: idx === 0 && product.photos.length === 0 ? 'front' : 'closeup_material',
      previewUrl: URL.createObjectURL(file),
      file,
    }));
    onChange({
      ...product,
      photos: [...product.photos, ...added],
    });
  };

  const updatePhotoRole = (index: number, role: UploadedPhoto['role']) => {
    const copy = [...product.photos];
    copy[index] = { ...copy[index], role };
    onChange({ ...product, photos: copy });
  };

  const removePhoto = (index: number) => {
    const copy = product.photos.filter((_, i) => i !== index);
    onChange({ ...product, photos: copy });
  };

  return (
    <section className="sheet">
      <div className="section-head">
        <h2>Step 1 — Add Your Shopee Product & Reference Photos</h2>
        <p>
          Paste your Shopee link or copied app text, attach real product photos so AI won&apos;t
          invent fake details, and check the Kids safety box if applicable.
        </p>
      </div>

      <div className="smart-paste-box">
        <div className="smart-paste-row">
          <label htmlFor="smart-paste" style={{ fontWeight: 700, fontSize: '0.9rem' }}>
            Smart Paste from Shopee App (Fastest on iPhone)
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '7px 14px', fontSize: '0.84rem' }}
            onClick={handleSmartExtract}
            disabled={parsing}
          >
            {parsing ? 'Extracting...' : 'Auto-Fill Details'}
          </button>
        </div>
        <textarea
          id="smart-paste"
          className="textarea"
          style={{ minHeight: '72px' }}
          placeholder="Tap Share -> Copy Info in Shopee app and paste here (URL, title, RM price, specs, vouchers)..."
          value={product.rawPasteText}
          onChange={(e) => onChange({ ...product, rawPasteText: e.target.value })}
        />
        {parseFeedback && (
          <div style={{ marginTop: 8, fontSize: '0.82rem', color: 'var(--safe)', fontWeight: 600 }}>
            {parseFeedback}
          </div>
        )}
      </div>

      <div className="field-grid">
        <div className="field full">
          <label htmlFor="shopee-url">Shopee Product URL</label>
          <input
            id="shopee-url"
            className="input"
            type="url"
            placeholder="https://shopee.com.my/..."
            value={product.shopeeUrl}
            onChange={(e) => onChange({ ...product, shopeeUrl: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="product-title">Product Title *</label>
          <input
            id="product-title"
            className="input"
            type="text"
            placeholder="e.g. Kepala Paip Shower Penapis Air 3-Lapisan Vitamin C"
            value={product.title}
            onChange={(e) => onChange({ ...product, title: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="product-price">Price (RM)</label>
          <input
            id="product-price"
            className="input"
            type="text"
            placeholder="e.g. RM29.90"
            value={product.price}
            onChange={(e) => onChange({ ...product, price: e.target.value })}
          />
        </div>

        <div className="field full">
          <label htmlFor="product-specs">Key Specs & Features (One per line)</label>
          <span className="field-help">
            These become your script talking points AND your Three.js 3D cutaway labels!
          </span>
          <textarea
            id="product-specs"
            className="textarea"
            placeholder={
              '3-layer filtration: PP cotton + Vitamin C + ceramic balls\nHigh-pressure micro-nozzle saves 30% water\nUniversal G1/2 thread fits Malaysian bathroom hoses'
            }
            value={product.specsText}
            onChange={(e) => onChange({ ...product, specsText: e.target.value })}
          />
        </div>

        <div className="field full">
          <label htmlFor="commission-notes">Seller / AMS Commission & Voucher Notes (Optional)</label>
          <input
            id="commission-notes"
            className="input"
            type="text"
            placeholder="e.g. AMS Extra Commission 12%, RM3 seller voucher active"
            value={product.commissionNotes}
            onChange={(e) => onChange({ ...product, commissionNotes: e.target.value })}
          />
        </div>

        <div className="field full">
          <label>Product Reference Photos (Front, Back, Fabric Close-up, Layers)</label>
          <div
            className="dropzone"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesSelected(e.dataTransfer.files);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <strong>Click to choose photos or drag & drop here</strong>
            <div className="field-help" style={{ marginTop: 4 }}>
              Photos lock AI prompts to real fabric, lace, colors, and cutting — and texture your 3D
              cutaway layers.
            </div>
          </div>

          {product.photos.length > 0 && (
            <div className="photo-thumbs">
              {product.photos.map((photo, idx) => (
                <div className="photo-thumb" key={`${photo.label}-${idx}`}>
                  {photo.previewUrl && <img src={photo.previewUrl} alt={photo.label} />}
                  <div className="photo-thumb-meta">
                    <span title={photo.label}>{photo.label}</span>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: '0.76rem' }}
                      value={photo.role}
                      onChange={(e) =>
                        updatePhotoRole(idx, e.target.value as UploadedPhoto['role'])
                      }
                    >
                      {PHOTO_ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 6px', fontSize: '0.74rem' }}
                      onClick={() => removePhoto(idx)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <label className={`guardrail-card${product.containsMinors ? ' active' : ''}`}>
        <input
          id="contains-minors-checkbox"
          type="checkbox"
          checked={product.containsMinors}
          onChange={(e) => onChange({ ...product, containsMinors: e.target.checked })}
        />
        <div>
          <strong style={{ display: 'block', fontSize: '0.95rem' }}>
            Contains Minors / Kids Product (Shopee Video AI Policy Guardrail)
          </strong>
          <span style={{ fontSize: '0.84rem', color: 'var(--ink-soft)' }}>
            Check this for Baju Budak, baby items, or toys. Automatically disables realistic AI
            human/child models and switches to compliant flat-lay, mannequin, fabric macro, and
            motion-graphic templates.
          </span>
        </div>
      </label>

      <div className="actions-bar">
        <span className="field-help">All fields stay saved as you move between steps.</span>
        <button
          type="button"
          id="btn-step1-next"
          className="btn btn-primary"
          onClick={onNext}
          disabled={!product.title.trim() && !product.shopeeUrl.trim()}
        >
          Next: Choose Video Style & Options →
        </button>
      </div>
    </section>
  );
};
