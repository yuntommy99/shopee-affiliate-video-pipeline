import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { StoryboardOutput, StoryboardScene } from '../types/pipeline.js';

export interface VideoGenerationAdapter {
  readonly name: string;
  isConfigured(): boolean;
  generateSceneClip(
    scene: StoryboardScene,
    storyboard: StoryboardOutput,
    outputPath: string,
    logs: string[]
  ): Promise<string | undefined>;
}

/**
 * Primary automated video generation adapter powered by Google Veo via @google/genai.
 */
class GoogleVeoAdapter implements VideoGenerationAdapter {
  readonly name = 'veo';

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  async generateSceneClip(
    scene: StoryboardScene,
    storyboard: StoryboardOutput,
    outputPath: string,
    logs: string[]
  ): Promise<string | undefined> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return undefined;

    const model = process.env.VEO_MODEL?.trim() || 'veo-2.0-generate-001';
    const ai = new GoogleGenAI({ apiKey });

    // Attach the first reference image if present for image-to-video anchoring
    let referenceImagePayload: { imageBytes: string; mimeType: string } | undefined;
    const firstRef = storyboard.product.referenceImages[0];
    if (firstRef?.path) {
      try {
        const buf = await fs.readFile(firstRef.path);
        const ext = path.extname(firstRef.path).toLowerCase();
        referenceImagePayload = {
          imageBytes: buf.toString('base64'),
          mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
        };
      } catch {
        logs.push(`Veo Scene ${scene.sceneNumber}: could not read reference image ${firstRef.path}; generating text-to-video.`);
      }
    }

    logs.push(`Veo Scene ${scene.sceneNumber}: submitting video job to ${model}...`);
    const aspectRatio = storyboard.effectiveConfig.aspectRatio === '4:5' ? '9:16' : '9:16';

    let operation = await ai.models.generateVideos({
      model,
      prompt: `${scene.imageToVideoPrompt}\nAvoid: ${scene.negativePrompt}`,
      ...(referenceImagePayload ? { image: referenceImagePayload } : {}),
      config: {
        aspectRatio,
        numberOfVideos: 1,
      },
    });

    const maxAttempts = 30;
    for (let attempt = 0; attempt < maxAttempts && !operation.done; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      operation = await ai.operations.getVideosOperation({ operation });
    }

    if (!operation.done) {
      logs.push(`Veo Scene ${scene.sceneNumber}: timed out waiting for video operation.`);
      return undefined;
    }

    const generated = operation.response?.generatedVideos?.[0]?.video;
    if (!generated) {
      logs.push(`Veo Scene ${scene.sceneNumber}: completed but no video payload returned.`);
      return undefined;
    }

    if (generated.videoBytes) {
      await fs.writeFile(outputPath, Buffer.from(generated.videoBytes, 'base64'));
      logs.push(`Veo Scene ${scene.sceneNumber}: saved ${path.basename(outputPath)}.`);
      return outputPath;
    }

    if (generated.uri) {
      const downloadUrl = generated.uri.includes('?')
        ? `${generated.uri}&key=${encodeURIComponent(apiKey)}`
        : `${generated.uri}?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(downloadUrl);
      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        await fs.writeFile(outputPath, Buffer.from(arrBuf));
        logs.push(`Veo Scene ${scene.sceneNumber}: downloaded ${path.basename(outputPath)}.`);
        return outputPath;
      }
    }

    logs.push(`Veo Scene ${scene.sceneNumber}: unable to save generated video stream.`);
    return undefined;
  }
}

/**
 * Optional pluggable adapter stub for Kling or other third-party video APIs.
 */
class KlingStubAdapter implements VideoGenerationAdapter {
  readonly name = 'kling';

  isConfigured(): boolean {
    return Boolean(process.env.KLING_API_KEY?.trim() && process.env.KLING_API_BASE_URL?.trim());
  }

  async generateSceneClip(
    scene: StoryboardScene,
    _storyboard: StoryboardOutput,
    _outputPath: string,
    logs: string[]
  ): Promise<string | undefined> {
    logs.push(
      `Kling adapter stub: KLING_API_KEY detected for Scene ${scene.sceneNumber}. Wire your Kling endpoint payload in src/generators/veoClient.ts or paste video_prompts.md directly into Kling.`
    );
    return undefined;
  }
}

export function getVideoAdapter(): VideoGenerationAdapter {
  const provider = (process.env.VIDEO_PROVIDER || 'veo').toLowerCase();
  if (provider === 'kling') {
    return new KlingStubAdapter();
  }
  return new GoogleVeoAdapter();
}

/**
 * Generates automated AI video clips for non-3D scenes when generationEngine === 'automated_api'.
 */
export async function generateAutomatedVideoClips(
  storyboard: StoryboardOutput,
  mediaDir: string,
  logs: string[]
): Promise<string[]> {
  const adapter = getVideoAdapter();
  if (!adapter.isConfigured()) {
    logs.push(
      `Automated Video API (${adapter.name}) skipped: API key not set in .env. Use video_prompts.md in Google Flow / Veo / Kling, or add GEMINI_API_KEY.`
    );
    return [];
  }

  const savedClips: string[] = [];
  for (const scene of storyboard.scenes) {
    if (scene.segmentType === '3d_cutaway') {
      logs.push(`Scene ${scene.sceneNumber} is handled by Three.js 3D renderer — skipping Veo call.`);
      continue;
    }

    const outFile = path.join(mediaDir, `veo_scene_${scene.sceneNumber}.mp4`);
    try {
      const result = await adapter.generateSceneClip(scene, storyboard, outFile, logs);
      if (result) {
        savedClips.push(result);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logs.push(`Automated video error on Scene ${scene.sceneNumber}: ${msg}`);
    }
  }

  return savedClips;
}
