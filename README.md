# Shopee & TikTok Affiliate AI Video Pipeline

Turn any **Shopee product link** and **real product photos** into a complete, policy-safe AI video production package — including **Bahasa Melayu / Manglish / English storyboards**, **strictly image-anchored prompts** (for Google Flow / Veo / Kling), **auto-rendered 9:16 Three.js 3D exploded-view cutaways**, **free neural voiceovers**, **burned-in subtitles**, and **platform-safe captions** for Shopee Video, TikTok, and Threads / IG Reels.

Built to be easy even if you have **never used GitHub or code before** — runs in the cloud via **GitHub Actions (from your iPhone)** *or* locally on your computer!

---

## What It Generates for Every Product (`/output/<product_slug>/`)

| File | What It's For |
| :--- | :--- |
| `storyboard.json` | Scene-by-scene timeline (timestamp, visual action, camera move, on-screen text, voiceover line). |
| `video_prompts.md` | Copy-pasteable image-to-video prompts anchored to your real product photos (no hallucinated fabric/details). |
| `variations_ab_test.md` | **3 A/B/C Script Variations** (scored by Supervisor QA with MYR price tier, buyer objections & MYT peak posting slots). |
| `scene_config.json` | Reusable Three.js 3D cutaway config (layer names, colors, explode distance, camera path). |
| `captions_and_copy.md` | Separate ready-to-paste captions, hashtags, pinned comments for Shopee Video (with Beg Oren CTA + AI-disclosure checklist), TikTok (zero Shopee mentions, zero weak `#fyp` spam tags), and Threads / IG Reels. |
| `publish_bundle/` | **Fail-Closed Pre-Flight Gate (`PF-01`..`PF-05`)**: exports `cover_title.txt`, `pinned_comment.txt`, `metadata.json`, and `preflight_report.json` (or `BLOCKED.txt` if a hard policy rule fails). |
| `media/3d_cutaway.mp4` | Auto-rendered 9:16 (1080×1920) or 4:5 Three.js 3D exploded-view cutaway clip. |
| `media/voiceover.mp3`, `subtitles.srt`, `subtitles.ass` | Free neural Malay (`ms-MY-YasminNeural` / `ms-MY-OsmanNeural`) or English voiceover + timed SRT & bold TikTok/Shopee safe-zone `.ass` captions. |
| `media/stitch.sh` & `final_9x16.mp4` | Automatic FFmpeg stitcher with **`-14 LUFS` audio normalization** and burned-in `.ass` captions. |

*(Multi-agent strategy, A/B/C Supervisor QA, fail-closed `PF-01`..`PF-05` publisher gates, 7-day product cooldown dedup in `state/dedup.json`, and monthly budget tracking in `state/cost_log.jsonl` are adapted natively in TypeScript from [Vanszs/Tiktok-Agentic-Video](https://github.com/Vanszs/Tiktok-Agentic-Video) under MIT License — see [NOTICE](NOTICE).)*

---

## Built-In Compliance Guardrails

1. **Kids / Minors Policy Lock (Shopee Video AI UGC Policy):** Checking **"Contains Minors / Kids Product"** automatically blocks realistic AI human/child model prompts and switches to compliant **flat-lay, wooden hanger / mannequin, fabric macro pan, and animated spec callout** templates.
2. **Cross-Platform Copy Cleaner:** When you select both **Shopee Video** and **TikTok**, TikTok copy automatically strips all `"Shopee"` / `"Beg Oren"` / `"Orange Bag"` mentions so your TikTok video stays safe.
3. **Claim Safety Warnings:** Flags risky medical cure claims or `"100% guaranteed"` wording before you post.

---

## Beginner Setup Guide (Run Everything From Your iPhone — No PC Required!)

If you are brand new to GitHub, just follow these 4 quick one-time steps:

### Step 1: Put This Project on GitHub
1. Create a free account at [github.com](https://github.com) and install the **GitHub** app on your iPhone.
2. Create a new repository (e.g. `shopee-affiliate-video-pipeline`) and upload/push this folder to it.

### Step 2: Add Your Free Gemini API Key (Optional — Works Offline Without It Too!)
1. Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. On your GitHub repository page, go to **Settings → Secrets and variables → Actions → New repository secret**.
3. Name it `GEMINI_API_KEY`, paste your key, and click **Add secret**.
   *(If you skip this step, the pipeline still works automatically using built-in Malaysian Offline Templates!)*

### Step 3: Turn On the Free Web Form (GitHub Pages)
1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Your easy mobile Web UI will automatically go live at `https://<your-username>.github.io/<repo-name>/`!

### Step 4: Create Videos From Your iPhone in 30 Seconds
Pick whichever method feels easiest for you:

- **Option A — GitHub iPhone App Form (Easiest, zero setup):**
  1. Open your repo in the **GitHub iPhone app** → tap **Issues** → tap **+** → choose **New Affiliate Video Request**.
  2. Paste your Shopee link/title/specs, attach product photos from your Camera Roll, pick your dropdown options, and tap **Submit**.
  3. Wait ~2 minutes — the bot replies directly on your issue with **ready-to-copy captions, prompts, and a download link for your rendered 9:16 video & voiceover**!
- **Option B — Edit `products.json` on iPhone (Batch Runs):**
  1. Open `products.json` in the GitHub app, add new products with `"status": "pending"`, and tap **Commit**.
  2. GitHub Actions automatically processes only `"pending"` items, marks them `"done"` so you never waste API credits, commits the text packs to `/output/<slug>/`, and attaches the videos under **Actions → Artifacts**.

---

## Running Locally on Your Computer (Mac / Windows / Linux)

If you prefer running the local Web UI on `http://localhost:4321` or using the CLI:

```bash
# 1. Install all dependencies & build the Web UI
npm run setup

# 2. Copy the example environment file (optional: add GEMINI_API_KEY)
cp .env.example .env

# 3. Start the easy local Web UI (opens on http://localhost:4321)
npm start
```

### CLI Commands

```bash
# Process all pending items in products.json
npm run batch

# Force re-run every item in products.json (even completed ones)
npm run cli -- batch --all

# Re-render just a Three.js 9:16 cutaway from any scene_config.json
npm run render-3d -- output/penapis-air-mandi-vitamin-c/scene_config.json
```

*(For MP4 encoding and subtitle burning locally, make sure `ffmpeg` is installed: `brew install ffmpeg` on Mac or `sudo apt-get install ffmpeg` on Ubuntu/WSL.)*

---

## Optional: Shopee Open Platform Video API Draft Stub

The optional scaffold in `src/platforms/shopeeVideoStub.ts` prepares the signed v2 lifecycle for:
- `v2.media.init_video_upload`
- `v2.video.edit_video_info`
- `v2.video.post_video`

It is **disabled by default (`SHOPEE_API_ENABLED=false`)** so your pipeline always exports safely to `/output/<product_slug>/` until you add your approved `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`, `SHOPEE_ACCESS_TOKEN`, and `SHOPEE_USER_ID` in `.env` or GitHub Secrets.
