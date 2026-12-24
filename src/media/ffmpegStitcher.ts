import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getDimensionsForAspectRatio } from '../types/helpers.js';
import type { StoryboardOutput } from '../types/pipeline.js';

const execFileAsync = promisify(execFile);

export interface StitchOptions {
  storyboard: StoryboardOutput;
  mediaDir: string;
  clipPaths: string[];
  voiceoverMp3?: string;
  subtitlesSrt?: string;
  subtitlesAss?: string;
  logs: string[];
}

async function hasFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

/**
 * Generates a reusable media/stitch.sh script that combines clips + -14 LUFS loudness-normalized
 * voiceover + TikTok/Shopee-style ASS (or SRT fallback) burned-in subtitles into a final 9:16 / 4:5 MP4.
 */
export async function buildAndRunStitchScript(
  options: StitchOptions
): Promise<{ stitchScriptSh: string; finalVideoPath?: string }> {
  const { storyboard, mediaDir, clipPaths, voiceoverMp3, subtitlesSrt, subtitlesAss, logs } = options;
  const { width, height } = getDimensionsForAspectRatio(storyboard.effectiveConfig.aspectRatio);
  const ratioTag = storyboard.effectiveConfig.aspectRatio === '4:5' ? '4x5' : '9x16';
  const finalName = `final_${ratioTag}.mp4`;
  const finalPath = path.join(mediaDir, finalName);
  const stitchScriptSh = path.join(mediaDir, 'stitch.sh');

  const relativeClips = clipPaths
    .filter((p) => /\.(mp4|webm|mov)$/i.test(p))
    .map((p) => path.basename(p));

  const burnSubtitles =
    storyboard.effectiveConfig.voiceover.burnSubtitles && Boolean(subtitlesAss || subtitlesSrt);
  const hasAudio = Boolean(voiceoverMp3);

  const scriptLines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    '# Auto-generated FFmpeg stitch script for Shopee Video / TikTok / IG Reels',
    `# Product: ${storyboard.product.title}`,
    `# Output:  ${finalName} (${width}x${height}, -14 LUFS audio, ASS/SRT safe-zone captions)`,
    '',
    'DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'cd "$DIR"',
    '',
    'if ! command -v ffmpeg >/dev/null 2>&1; then',
    '  echo "Error: ffmpeg is not installed. Install ffmpeg (brew install ffmpeg / sudo apt-get install ffmpeg) and re-run ./stitch.sh"',
    '  exit 1',
    'fi',
    '',
    '# Collect input clips (3D cutaway first, then any generated or manually dropped UGC clips)',
    'CLIPS=()',
    ...relativeClips.map((c) => `[ -f "${c}" ] && CLIPS+=("${c}")`),
    'for f in ugc_scene_*.mp4 veo_scene_*.mp4; do',
    '  [ -f "$f" ] || continue',
    '  skip=false',
    '  for existing in "${CLIPS[@]}"; do [ "$existing" = "$f" ] && skip=true; done',
    '  [ "$skip" = false ] && CLIPS+=("$f")',
    'done',
    '',
    'if [ "${#CLIPS[@]}" -eq 0 ]; then',
    '  echo "No video clips found in $DIR yet. Drop your Flow/Veo/UGC .mp4 clips here as ugc_scene_1.mp4, ugc_scene_2.mp4, then run ./stitch.sh"',
    '  exit 0',
    'fi',
    '',
    'NORM_LIST="concat_list.txt"',
    ': > "$NORM_LIST"',
    'idx=0',
    'for clip in "${CLIPS[@]}"; do',
    '  idx=$((idx + 1))',
    '  out_norm="norm_${idx}.mp4"',
    `  ffmpeg -y -i "$clip" -vf "scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30" -c:v libx264 -pix_fmt yuv420p -an "$out_norm"`,
    '  echo "file \'$out_norm\'" >> "$NORM_LIST"',
    'done',
    '',
    'ffmpeg -y -f concat -safe 0 -i "$NORM_LIST" -c copy stitched_raw.mp4',
    '',
    `VF_FILTER="scale=${width}:${height}"`,
    burnSubtitles
      ? [
          'if [ -f "subtitles.ass" ]; then',
          '  VF_FILTER="ass=subtitles.ass"',
          'elif [ -f "subtitles.srt" ]; then',
          '  VF_FILTER="subtitles=subtitles.srt:force_style=\'FontName=Arial,FontSize=18,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=1,Alignment=2,MarginV=120\'"',
          'fi',
        ].join('\n')
      : '# Burned-in subtitles disabled by config',
    '',
    '# Normalize voiceover to broadcast -14 LUFS loudness standard (TikTok / Shopee Video)',
    'if [ -f "voiceover.mp3" ]; then',
    `  ffmpeg -y -i stitched_raw.mp4 -i voiceover.mp3 -vf "$VF_FILTER" -af "loudnorm=I=-14:TP=-1.5:LRA=11" -map 0:v:0 -map 1:a:0 -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart "${finalName}"`,
    'else',
    `  ffmpeg -y -i stitched_raw.mp4 -vf "$VF_FILTER" -c:v libx264 -pix_fmt yuv420p -movflags +faststart "${finalName}"`,
    'fi',
    '',
    'rm -f norm_*.mp4 stitched_raw.mp4 "$NORM_LIST"',
    `echo "Done! Final vertical video saved to: $DIR/${finalName}"`,
    '',
  ];

  await fs.writeFile(stitchScriptSh, scriptLines.join('\n'), { mode: 0o755 });
  logs.push(`Generated reusable FFmpeg stitch script (-14 LUFS + ASS/SRT): ${path.basename(stitchScriptSh)}`);

  if (relativeClips.length === 0) {
    logs.push(
      'No rendered video clips in media/ yet — drop your Flow/Veo/UGC clips into media/ and run ./stitch.sh whenever ready.'
    );
    return { stitchScriptSh };
  }

  if (!(await hasFfmpeg())) {
    logs.push(
      `FFmpeg not installed in current shell — run media/${path.basename(stitchScriptSh)} on GitHub Actions or locally once ffmpeg is installed.`
    );
    return { stitchScriptSh };
  }

  try {
    logs.push(
      `Running FFmpeg stitch (${relativeClips.length} clip(s), audio=${hasAudio}, burnSubtitles=${burnSubtitles})...`
    );
    await execFileAsync('bash', [stitchScriptSh], { cwd: mediaDir, timeout: 120_000 });
    await fs.access(finalPath);
    logs.push(`Stitched final video: ${finalName}`);
    return { stitchScriptSh, finalVideoPath: finalPath };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logs.push(`FFmpeg stitch skipped/failed (${msg}). You can re-run media/stitch.sh manually.`);
    return { stitchScriptSh };
  }
}
