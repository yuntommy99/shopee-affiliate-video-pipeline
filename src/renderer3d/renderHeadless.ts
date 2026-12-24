import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SceneConfigOutput } from '../types/pipeline.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const TEMPLATE_DIR = path.join(__dirname, 'template');

function findChromeExecutable(): string | undefined {
  const candidates = [
    process.env.CHROME_EXECUTABLE_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean) as string[];

  return candidates.find((p) => existsSync(p));
}

async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
  };
  return map[ext] || 'application/octet-stream';
}

function startStaticStageServer(
  sceneConfig: SceneConfigOutput,
  textureDirs: string[]
): Promise<{ server: http.Server; port: number }> {
  const threeDir = path.join(PROJECT_ROOT, 'node_modules', 'three');

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (pathname === '/scene_config.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(sceneConfig));
        return;
      }

      if (pathname.startsWith('/vendor/three/')) {
        const rel = pathname.replace('/vendor/three/', '');
        const target = path.resolve(threeDir, rel);
        if (!target.startsWith(threeDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const data = await fs.readFile(target);
        res.writeHead(200, { 'Content-Type': getContentType(target) });
        res.end(data);
        return;
      }

      if (pathname.startsWith('/textures/')) {
        const fileName = path.basename(pathname);
        for (const dir of textureDirs) {
          const candidate = path.join(dir, fileName);
          if (existsSync(candidate)) {
            const data = await fs.readFile(candidate);
            res.writeHead(200, { 'Content-Type': getContentType(candidate) });
            res.end(data);
            return;
          }
        }
        res.writeHead(404);
        res.end('Texture not found');
        return;
      }

      const relTemplate = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const target = path.resolve(TEMPLATE_DIR, relTemplate);
      if (!target.startsWith(TEMPLATE_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const data = await fs.readFile(target);
      res.writeHead(200, { 'Content-Type': getContentType(target) });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        resolve({ server, port: addr.port });
      } else {
        reject(new Error('Failed to bind ephemeral stage server port'));
      }
    });
  });
}

/**
 * Renders a 9:16 (1080x1920) or 4:5 (1080x1350) Three.js cutaway animation headlessly.
 * - Uses deterministic frame stepping + FFmpeg for crisp H.264 MP4 when FFmpeg is installed.
 * - Falls back to in-browser MediaRecorder WebM capture when FFmpeg is absent.
 */
export async function renderThreeDCutaway(
  sceneConfig: SceneConfigOutput,
  mediaDir: string,
  textureDirs: string[],
  logs: string[]
): Promise<string | undefined> {
  const chromePath = findChromeExecutable();
  const hasFfmpeg = await isFfmpegAvailable();

  let chromium: typeof import('playwright-core')['chromium'];
  try {
    const pw = await import('playwright-core');
    chromium = pw.chromium;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logs.push(`Three.js headless render skipped (playwright-core unavailable: ${msg}).`);
    return undefined;
  }

  const { server, port } = await startStaticStageServer(sceneConfig, textureDirs);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

  try {
    logs.push(
      `Launching headless Chromium for Three.js ${sceneConfig.width}x${sceneConfig.height} cutaway (${sceneConfig.durationSeconds}s @ ${sceneConfig.fps}fps)...`
    );

    browser = await chromium.launch({
      headless: true,
      ...(chromePath ? { executablePath: chromePath } : {}),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: sceneConfig.width, height: sceneConfig.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    await page.addInitScript((cfg) => {
      (window as unknown as Record<string, unknown>).__SCENE_CONFIG__ = cfg;
      (window as unknown as Record<string, unknown>).__HEADLESS_CAPTURE__ = true;
    }, sceneConfig);

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => (window as unknown as Record<string, unknown>).__SCENE_READY__ === true,
      undefined,
      { timeout: 15_000 }
    );

    const totalFrames = Math.max(15, Math.round(sceneConfig.durationSeconds * sceneConfig.fps));

    if (hasFfmpeg) {
      const framesDir = path.join(mediaDir, 'frames');
      await fs.mkdir(framesDir, { recursive: true });

      for (let frame = 0; frame < totalFrames; frame++) {
        const progress = frame / Math.max(1, totalFrames - 1);
        await page.evaluate((p) => {
          const fn = (window as unknown as Record<string, (n: number) => void>).__RENDER_FRAME__;
          if (fn) fn(p);
        }, progress);
        const frameFile = path.join(framesDir, `frame_${String(frame).padStart(5, '0')}.png`);
        await page.screenshot({ path: frameFile, type: 'png' });
      }

      const outMp4 = path.join(mediaDir, '3d_cutaway.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-framerate',
        String(sceneConfig.fps),
        '-i',
        path.join(framesDir, 'frame_%05d.png'),
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outMp4,
      ]);

      await fs.rm(framesDir, { recursive: true, force: true });
      logs.push(`Rendered Three.js MP4 clip: ${path.basename(outMp4)}`);
      return outMp4;
    }

    // Fallback: record WebM directly from the canvas in headless Chrome (zero FFmpeg needed)
    logs.push('FFmpeg not found locally — capturing Three.js WebM directly via Chrome canvas MediaRecorder.');
    const webmBase64 = await page.evaluate(
      async ({ frames, fps }) => {
        const canvas = document.getElementById('canvas') as HTMLCanvasElement;
        const stream = canvas.captureStream(fps);
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: 4_500_000,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        const donePromise = new Promise<string>((resolve) => {
          recorder.onstop = async () => {
            const blob = new Blob(chunks, { type: mimeType });
            const reader = new FileReader();
            reader.onloadend = () => {
              const dataUrl = String(reader.result || '');
              resolve(dataUrl.split(',')[1] || '');
            };
            reader.readAsDataURL(blob);
          };
        });

        recorder.start();
        const renderFn = (window as unknown as Record<string, (n: number) => void>).__RENDER_FRAME__;
        const stepMs = Math.max(16, Math.round(1000 / fps));
        for (let i = 0; i < frames; i++) {
          if (renderFn) renderFn(i / Math.max(1, frames - 1));
          await new Promise((r) => setTimeout(r, stepMs));
        }
        recorder.stop();
        return donePromise;
      },
      { frames: totalFrames, fps: Math.min(sceneConfig.fps, 24) }
    );

    if (webmBase64) {
      const outWebm = path.join(mediaDir, '3d_cutaway.webm');
      await fs.writeFile(outWebm, Buffer.from(webmBase64, 'base64'));
      logs.push(`Rendered Three.js WebM clip: ${path.basename(outWebm)}`);
      return outWebm;
    }

    // Also save hero preview PNG as fallback visual
    const previewPng = path.join(mediaDir, '3d_cutaway_preview.png');
    await page.screenshot({ path: previewPng, type: 'png' });
    logs.push(`Saved Three.js hero preview image: ${path.basename(previewPng)}`);
    return previewPng;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logs.push(`Three.js headless render error: ${msg}`);
    return undefined;
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
}
