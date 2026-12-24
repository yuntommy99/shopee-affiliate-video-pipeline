import type { AspectRatio, PacingOption } from './pipeline.js';

export function slugifyProduct(title: string, fallback = 'shopee-product'): string {
  const cleaned = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function getDimensionsForAspectRatio(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '4:5'
    ? { width: 1080, height: 1350 }
    : { width: 1080, height: 1920 };
}

export function getTargetDurationSeconds(pacing: PacingOption): number {
  switch (pacing) {
    case 'fast_15s':
      return 15;
    case 'standard_25_30s':
      return 28;
    case 'detailed_45s':
      return 45;
  }
}
