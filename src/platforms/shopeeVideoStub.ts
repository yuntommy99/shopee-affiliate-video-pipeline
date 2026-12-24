import crypto from 'node:crypto';
import type { StoryboardOutput } from '../types/pipeline.js';

export interface ShopeeApiCredentials {
  enabled: boolean;
  host: string;
  partnerId: string;
  partnerKey: string;
  accessToken: string;
  userId: string;
}

export interface ShopeeDraftResult {
  enabled: boolean;
  status: 'disabled' | 'missing_credentials' | 'stub_ready' | 'submitted' | 'error';
  message: string;
  endpointsPrepared: string[];
}

export function loadShopeeApiCredentials(): ShopeeApiCredentials {
  return {
    enabled: (process.env.SHOPEE_API_ENABLED || 'false').toLowerCase() === 'true',
    host: (process.env.SHOPEE_API_HOST || 'https://partner.shopeemobile.com').replace(/\/+$/, ''),
    partnerId: process.env.SHOPEE_PARTNER_ID?.trim() || '',
    partnerKey: process.env.SHOPEE_PARTNER_KEY?.trim() || '',
    accessToken: process.env.SHOPEE_ACCESS_TOKEN?.trim() || '',
    userId: process.env.SHOPEE_USER_ID?.trim() || '',
  };
}

/**
 * Computes the Shopee Open Platform v2 HMAC-SHA256 request signature.
 * Base string: partner_id + api_path + timestamp + access_token + user_id
 */
export function buildShopeeV2Signature(
  partnerKey: string,
  partnerId: string,
  apiPath: string,
  timestamp: number,
  accessToken: string,
  userId: string
): string {
  const baseString = `${partnerId}${apiPath}${timestamp}${accessToken}${userId}`;
  return crypto.createHmac('sha256', partnerKey).update(baseString).digest('hex');
}

/**
 * Optional Shopee Open Platform Video API Draft Module (Stub — disabled by default).
 *
 * Scaffolds the official 3-step Shopee Video publishing lifecycle:
 * 1. /api/v2/media/init_video_upload  (v2.media.init_video_upload)
 * 2. /api/v2/video/edit_video_info    (v2.video.edit_video_info)
 * 3. /api/v2/video/post_video         (v2.video.post_video)
 *
 * Remains safely disabled until SHOPEE_API_ENABLED=true and valid partner/user
 * credentials are added to .env.
 */
export class ShopeeVideoApiDraftStub {
  private readonly creds: ShopeeApiCredentials;

  constructor(creds = loadShopeeApiCredentials()) {
    this.creds = creds;
  }

  private buildSignedUrl(apiPath: string): string {
    const timestamp = Math.floor(Date.now() / 1000);
    const sign = buildShopeeV2Signature(
      this.creds.partnerKey,
      this.creds.partnerId,
      apiPath,
      timestamp,
      this.creds.accessToken,
      this.creds.userId
    );
    const params = new URLSearchParams({
      partner_id: this.creds.partnerId,
      timestamp: String(timestamp),
      access_token: this.creds.accessToken,
      user_id: this.creds.userId,
      sign,
    });
    return `${this.creds.host}${apiPath}?${params.toString()}`;
  }

  async initVideoUpload(fileSizeBytes: number, fileMd5: string): Promise<Record<string, unknown>> {
    const url = this.buildSignedUrl('/api/v2/media/init_video_upload');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_size: fileSizeBytes,
        file_md5: fileMd5,
      }),
    });
    return (await res.json()) as Record<string, unknown>;
  }

  async editVideoInfo(payload: {
    video_upload_id: string;
    caption: string;
    is_ai_generated: boolean;
  }): Promise<Record<string, unknown>> {
    const url = this.buildSignedUrl('/api/v2/video/edit_video_info');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        video_upload_id: payload.video_upload_id,
        caption: payload.caption,
        ai_generated_content: payload.is_ai_generated,
      }),
    });
    return (await res.json()) as Record<string, unknown>;
  }

  async postVideo(videoUploadId: string): Promise<Record<string, unknown>> {
    const url = this.buildSignedUrl('/api/v2/video/post_video');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        video_upload_id: videoUploadId,
      }),
    });
    return (await res.json()) as Record<string, unknown>;
  }

  /**
   * Safe entrypoint called by the pipeline runner when postingMode === 'shopee_api_draft_stub'.
   * Never auto-posts live unless explicitly enabled and wired with a verified video file.
   */
  async prepareDraftSubmission(
    storyboard: StoryboardOutput,
    videoPath?: string
  ): Promise<ShopeeDraftResult> {
    const endpointsPrepared = [
      'v2.media.init_video_upload',
      'v2.video.edit_video_info',
      'v2.video.post_video',
    ];

    if (!this.creds.enabled) {
      return {
        enabled: false,
        status: 'disabled',
        message:
          'Shopee Video API Draft Module is disabled by default (SHOPEE_API_ENABLED=false). Assets were exported safely to /output/<slug>/.',
        endpointsPrepared,
      };
    }

    if (
      !this.creds.partnerId ||
      !this.creds.partnerKey ||
      !this.creds.accessToken ||
      !this.creds.userId
    ) {
      return {
        enabled: true,
        status: 'missing_credentials',
        message:
          'SHOPEE_API_ENABLED=true, but SHOPEE_PARTNER_ID, SHOPEE_PARTNER_KEY, SHOPEE_ACCESS_TOKEN, or SHOPEE_USER_ID is missing in .env.',
        endpointsPrepared,
      };
    }

    return {
      enabled: true,
      status: 'stub_ready',
      message: videoPath
        ? `Credentials detected for user_id=${this.creds.userId} and video "${videoPath}" (${storyboard.product.title}). Draft stub is ready — uncomment live upload execution when your Shopee Open Platform app is approved.`
        : `Credentials detected for user_id=${this.creds.userId}, waiting for rendered MP4 before calling v2.media.init_video_upload.`,
      endpointsPrepared,
    };
  }
}
