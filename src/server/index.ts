import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  PipelineConfigSchema,
  ProductInputSchema,
  slugifyProduct,
  type QueueItem,
} from '../types/pipeline.js';
import { enrichProductInput } from '../intake/shopeeParser.js';
import { AVAILABLE_TTS_VOICES } from '../generators/ttsGenerator.js';
import { PROJECT_ROOT, runSinglePipeline } from '../pipeline/runner.js';
import {
  readProductsQueue,
  runBatchQueue,
  writeProductsQueue,
} from '../pipeline/batchRunner.js';
import { loadShopeeApiCredentials } from '../platforms/shopeeVideoStub.js';

const execFileAsync = promisify(execFile);
const app = express();
const PORT = Number(process.env.PORT || 4321);

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Configure photo uploads into inputs/<slug>/
const storage = multer.diskStorage({
  destination: async (req, _file, cb) => {
    try {
      const slug = slugifyProduct(String(req.params.slug || 'uploads'));
      const dir = path.join(PROJECT_ROOT, 'inputs', slug);
      await fs.mkdir(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err as Error, '');
    }
  },
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 15 * 1024 * 1024 } });

async function checkFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

app.get('/api/health', async (_req, res) => {
  const ffmpegAvailable = await checkFfmpeg();
  const shopeeCreds = loadShopeeApiCredentials();
  res.json({
    ok: true,
    mode: 'local_server',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    ffmpegAvailable,
    shopeeApiEnabled: shopeeCreds.enabled,
    voices: AVAILABLE_TTS_VOICES,
  });
});

app.post('/api/parse-shopee', async (req, res) => {
  try {
    const { shopeeUrl = '', rawPasteText = '', title = '', price = '', specs = [], commissionNotes = '' } =
      req.body || {};
    const product = ProductInputSchema.parse({
      shopeeUrl,
      rawPasteText,
      title,
      price,
      specs,
      commissionNotes,
      referenceImages: [],
      containsMinors: false,
    });
    const result = await enrichProductInput(product, { allowNetworkFetch: true });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/upload/:slug', upload.array('photos', 8), (req, res) => {
  const slug = slugifyProduct(String(req.params.slug || 'uploads'));
  const files = (req.files as Express.Multer.File[]) || [];
  const role = String(req.body?.role || 'front');
  const uploaded = files.map((f) => ({
    path: `inputs/${slug}/${f.filename}`,
    label: f.originalname,
    role,
    url: `/inputs/${slug}/${encodeURIComponent(f.filename)}`,
  }));
  res.json({ slug, uploaded });
});

app.get('/api/queue', async (_req, res) => {
  try {
    const queue = await readProductsQueue();
    res.json(queue);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/queue', async (req, res) => {
  try {
    const product = ProductInputSchema.parse(req.body.product);
    const config = PipelineConfigSchema.parse(req.body.config);
    const slug = req.body.slug ? slugifyProduct(req.body.slug) : slugifyProduct(product.title);
    const queue = await readProductsQueue();
    const newItem: QueueItem = {
      id: `web-${Date.now()}`,
      slug,
      status: 'pending',
      product,
      config,
    };
    queue.items.unshift(newItem);
    await writeProductsQueue(queue);
    res.json({ ok: true, item: newItem });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/generate', async (req, res) => {
  try {
    const product = ProductInputSchema.parse(req.body.product);
    const config = PipelineConfigSchema.parse(req.body.config);
    const slug = req.body.slug ? slugifyProduct(req.body.slug) : undefined;
    const result = await runSinglePipeline({
      slug,
      product,
      config,
      allowNetworkMetadataFetch: false,
    });

    const [storyboardRaw, promptsMd, captionsMd, sceneConfigRaw, variationsMd] = await Promise.all([
      fs.readFile(result.files.storyboardJson, 'utf8'),
      fs.readFile(result.files.videoPromptsMd, 'utf8'),
      fs.readFile(result.files.captionsAndCopyMd, 'utf8'),
      result.files.sceneConfigJson
        ? fs.readFile(result.files.sceneConfigJson, 'utf8')
        : Promise.resolve(undefined),
      result.files.variationsAbTestMd
        ? fs.readFile(result.files.variationsAbTestMd, 'utf8')
        : Promise.resolve(undefined),
    ]);

    res.json({
      ok: true,
      result,
      contents: {
        storyboard: JSON.parse(storyboardRaw),
        videoPromptsMd: promptsMd,
        captionsAndCopyMd: captionsMd,
        sceneConfig: sceneConfigRaw ? JSON.parse(sceneConfigRaw) : undefined,
        variationsAbTestMd: variationsMd,
      },
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/batch', async (req, res) => {
  try {
    const summary = await runBatchQueue({
      runAll: Boolean(req.body?.runAll),
      onlyId: req.body?.onlyId,
    });
    res.json({ ok: true, summary });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get('/api/outputs', async (_req, res) => {
  try {
    const outRoot = path.join(PROJECT_ROOT, 'output');
    if (!existsSync(outRoot)) {
      res.json({ outputs: [] });
      return;
    }
    const entries = await fs.readdir(outRoot, { withFileTypes: true });
    const outputs = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const summaryPath = path.join(outRoot, e.name, 'run_summary.json');
      if (existsSync(summaryPath)) {
        const summary = JSON.parse(await fs.readFile(summaryPath, 'utf8'));
        outputs.push({ slug: e.name, summary });
      }
    }
    res.json({ outputs });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

// Static mounts for outputs, uploaded photos, Three.js live stage preview, and built Web UI
app.use('/output', express.static(path.join(PROJECT_ROOT, 'output')));
app.use('/inputs', express.static(path.join(PROJECT_ROOT, 'inputs')));
app.use('/vendor/three', express.static(path.join(PROJECT_ROOT, 'node_modules', 'three')));
app.use('/3d-stage', express.static(path.join(PROJECT_ROOT, 'src', 'renderer3d', 'template')));

const uiDist = path.join(PROJECT_ROOT, 'ui', 'dist');
if (existsSync(uiDist)) {
  app.use(express.static(uiDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(uiDist, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`\n🎬 Shopee & TikTok Affiliate AI Video Pipeline`);
  console.log(`   Local Web UI & API: http://localhost:${PORT}`);
  console.log(`   Gemini API Key:     ${process.env.GEMINI_API_KEY ? 'Configured' : 'Offline Template Mode (add GEMINI_API_KEY in .env)'}\n`);
});
