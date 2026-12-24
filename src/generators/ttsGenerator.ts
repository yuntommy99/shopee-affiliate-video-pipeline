import fs from 'node:fs/promises';
import path from 'node:path';
import type { LanguageOption, StoryboardOutput } from '../types/pipeline.js';

function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatAssTimestamp(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const hrs = Math.floor(totalCs / 360_000);
  const mins = Math.floor((totalCs % 360_000) / 6_000);
  const secs = Math.floor((totalCs % 6_000) / 100);
  const cs = totalCs % 100;
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r?\n/g, '\\N');
}

export function getDefaultVoiceForLanguage(language: LanguageOption): string {
  switch (language) {
    case 'bm_santai':
    case 'manglish':
      return 'ms-MY-YasminNeural';
    case 'english_global':
      return 'en-US-JennyNeural';
  }
}

export const AVAILABLE_TTS_VOICES = [
  { id: 'ms-MY-YasminNeural', label: 'Bahasa Melayu — Yasmin (Female, Natural MY)' },
  { id: 'ms-MY-OsmanNeural', label: 'Bahasa Melayu — Osman (Male, Natural MY)' },
  { id: 'en-SG-LunaNeural', label: 'Manglish / SG-MY English — Luna (Female)' },
  { id: 'en-US-JennyNeural', label: 'Global English — Jenny (Female)' },
  { id: 'en-US-GuyNeural', label: 'Global English — Guy (Male)' },
];

/**
 * Generates an SRT subtitle file synced to the storyboard scenes.
 */
export async function writeSubtitlesSrt(
  storyboard: StoryboardOutput,
  mediaDir: string
): Promise<string> {
  const srtPath = path.join(mediaDir, 'subtitles.srt');
  const blocks: string[] = [];

  storyboard.scenes.forEach((scene, index) => {
    const start = formatSrtTimestamp(scene.startSec);
    const end = formatSrtTimestamp(scene.endSec);
    const captionText = (scene.voiceoverLine || scene.onScreenText || '').trim();
    blocks.push(`${index + 1}\n${start} --> ${end}\n${captionText}\n`);
  });

  await fs.writeFile(srtPath, blocks.join('\n'), 'utf8');
  return srtPath;
}

/**
 * Generates a TikTok / Shopee Video styled ASS subtitle file with bold outlined
 * captions positioned cleanly above the bottom Beg Oren / CTA safe zone.
 */
export async function writeSubtitlesAss(
  storyboard: StoryboardOutput,
  mediaDir: string
): Promise<string> {
  const isFeed45 = storyboard.effectiveConfig.aspectRatio === '4:5';
  const playResX = 1080;
  const playResY = isFeed45 ? 1350 : 1920;
  const marginV = isFeed45 ? 150 : 320; // Safe zone above Shopee Beg Oren / TikTok caption overlay
  const assPath = path.join(mediaDir, 'subtitles.ass');

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    'WrapStyle: 1',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,58,&H00FFFFFF,&H002D4DEE,&H00121212,&H64000000,-1,0,0,0,100,100,0,0,1,4,2,2,70,70,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = storyboard.scenes.map((scene) => {
    const start = formatAssTimestamp(scene.startSec);
    const end = formatAssTimestamp(scene.endSec);
    const text = escapeAssText((scene.voiceoverLine || scene.onScreenText || '').trim());
    return `Dialogue: 0,${start},${end},Default,,0,0,0,,${text}`;
  });

  await fs.writeFile(assPath, [...header, ...events, ''].join('\n'), 'utf8');
  return assPath;
}

/**
 * Synthesizes voiceover.mp3 using free Microsoft Edge Neural TTS (msedge-tts),
 * and always writes both timed subtitles.srt and styled subtitles.ass.
 */
export async function generateVoiceoverAndSubtitles(
  storyboard: StoryboardOutput,
  mediaDir: string,
  logs: string[]
): Promise<{ subtitlesSrt: string; subtitlesAss: string; voiceoverMp3?: string }> {
  const subtitlesSrt = await writeSubtitlesSrt(storyboard, mediaDir);
  const subtitlesAss = await writeSubtitlesAss(storyboard, mediaDir);
  logs.push(
    `Generated timed subtitles: ${path.basename(subtitlesSrt)} & styled ${path.basename(subtitlesAss)}`
  );

  if (!storyboard.effectiveConfig.voiceover.enabled) {
    logs.push('Voiceover audio generation disabled by user config (SRT + ASS subtitles still generated).');
    return { subtitlesSrt, subtitlesAss };
  }

  const fullScript = storyboard.scenes
    .map((s) => s.voiceoverLine.trim())
    .filter(Boolean)
    .join(' ... ');

  if (!fullScript) {
    logs.push('Voiceover skipped: no spoken lines found in storyboard.');
    return { subtitlesSrt, subtitlesAss };
  }

  const voice =
    storyboard.effectiveConfig.voiceover.voice ||
    getDefaultVoiceForLanguage(storyboard.effectiveConfig.language);

  const mp3Path = path.join(mediaDir, 'voiceover.mp3');

  try {
    const mod = await import('msedge-tts');
    const MsEdgeTTS = mod.MsEdgeTTS;
    const OUTPUT_FORMAT = mod.OUTPUT_FORMAT;

    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

    const { audioStream } = tts.toStream(fullScript);
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('TTS timeout (15s)')), 15_000);
      audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      audioStream.on('end', () => {
        clearTimeout(timeout);
        resolve();
      });
      audioStream.on('error', (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    if (chunks.length > 0) {
      await fs.writeFile(mp3Path, Buffer.concat(chunks));
      logs.push(`Generated neural voiceover (${voice}): ${path.basename(mp3Path)}`);
      return { subtitlesSrt, subtitlesAss, voiceoverMp3: mp3Path };
    }

    logs.push('Neural TTS returned empty audio stream; continuing with SRT + ASS subtitles only.');
    return { subtitlesSrt, subtitlesAss };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logs.push(`Node msedge-tts failed (${msg}) — trying Python edge-tts / gTTS fallback...`);
    try {
      const { execFile } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const execFileAsync = promisify(execFile);

      // Fallback 1: Python edge-tts CLI
      try {
        await execFileAsync('edge-tts', [
          '--voice',
          voice,
          '--text',
          fullScript,
          '--write-media',
          mp3Path,
        ], { timeout: 30_000 });
        logs.push(`Generated neural voiceover via Python edge-tts (${voice}): ${path.basename(mp3Path)}`);
        return { subtitlesSrt, subtitlesAss, voiceoverMp3: mp3Path };
      } catch {
        // Continue to Fallback 2: gTTS
      }

      // Fallback 2: Python gTTS (Malay / English)
      const lang = storyboard.effectiveConfig.language === 'english_global' ? 'en' : 'ms';
      await execFileAsync('python3', [
        '-c',
        'import sys; from gtts import gTTS; gTTS(text=sys.argv[1], lang=sys.argv[2]).save(sys.argv[3])',
        fullScript,
        lang,
        mp3Path,
      ], { timeout: 30_000 });
      logs.push(`Generated voiceover via gTTS (${lang}): ${path.basename(mp3Path)}`);
      return { subtitlesSrt, subtitlesAss, voiceoverMp3: mp3Path };
    } catch (fallbackErr) {
      const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      logs.push(`Voiceover TTS fallback also skipped (${fbMsg}). Continuing with SRT + ASS subtitles.`);
      return { subtitlesSrt, subtitlesAss };
    }
  }
}
