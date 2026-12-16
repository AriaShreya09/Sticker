# StickerVault — Architecture

> **Tagline:** Extract Anything. Create Everything.
> **Status:** Design document. Nothing here is implemented or tested yet. Numbers marked *(starting default)* are guesses to be tuned after measuring real usage.

---

## 1. Goals and Non-Goals

### Goals
1. Seven tools that **really process files**: Image to Sticker, GIF Extractor, Video to GIF, GIF to Sticker, Sticker Editor, Background Remover, GIF Compressor.
2. Every output is a real, downloadable file. A success state is shown **only** after the output has been produced and validated.
3. Browser-side processing wherever practical; server-side only for FFmpeg and heavy image work.
4. No permanent storage of user uploads without consent.
5. Premium dark-first UI, responsive, accessible.

### Non-Goals (for v1)
- Payments / real billing (the Pricing page describes plans; it does not charge).
- Social features, public sticker sharing, marketplaces.
- GPU inference or a dedicated ML cluster.
- Native mobile apps.

---

## 2. System Overview

```mermaid
flowchart LR
  subgraph Browser
    UI["React UI + Router"]
    WK["Web Workers: GIF decode, ZIP"]
    CV["Canvas engine: editor, outline, crop"]
    DB[("IndexedDB: stickers, history, packs")]
  end
  subgraph Server["FastAPI server"]
    API["REST API + validation"]
    JM["Job manager + concurrency limit"]
    FF["FFmpeg / gifsicle"]
    BG["rembg (ONNX Runtime)"]
    TMP[("Temp dir, auto-deleted")]
  end
  UI --> WK
  UI --> CV
  UI --> DB
  UI -- "multipart upload" --> API
  API --> JM
  JM --> FF
  JM --> BG
  FF --> TMP
  BG --> TMP
  API -- "result file" --> UI
```

**Principle:** the server is stateless and disposable. Files live in a per-job temp directory and are deleted after download or after a TTL. User libraries (My Stickers, history) live in the browser by default.

---

## 3. Processing Placement (Browser vs Server)

| Feature | Where | Why |
|---|---|---|
| GIF frame extraction | **Browser** (Web Worker, `gifuct-js`) | No upload needed, zero server cost, fast |
| ZIP of frames / packs | **Browser** (`fflate`, streaming) | Same |
| Crop / resize / rotate | **Browser** (Canvas) | Instant, no network |
| Sticker outline + shadow (static) | **Browser** (Canvas) | Cheap, instant preview |
| Text, background change, export PNG | **Browser** (Konva / Canvas) | Interactive editing |
| Export WebP | **Browser if supported, else Server** | Safari may not encode WebP from canvas (verify); fall back to `/convert` |
| Background removal (images) | **Server** (`rembg`) | Model is 40–170 MB; consistent quality; keeps bundle small |
| Video to GIF | **Server** (FFmpeg) | Requires FFmpeg |
| GIF compression | **Server** (gifsicle, FFmpeg fallback) | Requires native tools |
| GIF to Sticker (animated) | **Server** (per-frame rembg + FFmpeg/Pillow assemble) | Heavy, needs both |
| Animated outline | **Server** (OpenCV dilation per frame) | Per-frame work is too heavy for the main thread |

> Background removal could move into the browser later (ONNX/WebGPU) to cut server cost. Check model licences first (see §14).

---

## 4. Tech Stack

### Frontend
| Concern | Choice |
|---|---|
| Build | Vite + React 18 + TypeScript (strict) |
| Styling | Tailwind CSS, CSS variables for theme tokens |
| Icons / motion | Lucide React, Framer Motion (respect `prefers-reduced-motion`) |
| Routing | React Router |
| State | Zustand (UI + current file handoff); TanStack Query (server calls, jobs polling) |
| Local data | IndexedDB via Dexie |
| Editor canvas | Konva (`react-konva`) — transformers for move/scale/rotate, text nodes |
| GIF decode | `gifuct-js` inside a Web Worker |
| ZIP | `fflate` |
| Tests | Vitest, React Testing Library, Playwright |

### Backend
| Concern | Choice |
|---|---|
| API | FastAPI + Uvicorn (Python 3.11+) |
| Images | Pillow (validation, conversion, assembly) |
| Computer vision | OpenCV (outline dilation, per-frame ops) |
| Video / GIF | FFmpeg + ffprobe; gifsicle for compression |
| Background removal | `rembg` with a chosen ONNX model (e.g. `isnet-general-use` or lighter `u2netp`) |
| Rate limiting | `slowapi` (per IP) + global semaphore for heavy jobs |
| Validation | Pydantic v2, magic-byte sniffing |
| Tests | pytest with real fixture files |

---

## 5. Repository Layout

```
stickervault/
├─ frontend/
│  ├─ src/
│  │  ├─ app/                 # router, providers, layout shell
│  │  ├─ pages/               # Home, Tools, ImageToSticker, GifExtractor, VideoToGif,
│  │  │                       # GifToSticker, StickerEditor, BackgroundRemover,
│  │  │                       # GifCompressor, MyStickers, Pricing, Auth
│  │  ├─ components/
│  │  │  ├─ ui/               # Button, Card, Modal, Toast, Slider, Tabs
│  │  │  ├─ upload/           # Dropzone, FileValidator, UploadProgress
│  │  │  ├─ workspace/        # ToolWorkspace layout, PreviewPane, BeforeAfter
│  │  │  └─ editor/           # Konva stage, toolbars, layers panel
│  │  ├─ features/            # one folder per tool: hooks + logic + UI
│  │  ├─ workers/             # gifDecode.worker.ts, zip.worker.ts
│  │  ├─ lib/                 # api client, validation, canvas helpers, download helper
│  │  ├─ store/               # zustand stores
│  │  ├─ db/                  # Dexie schema + repositories
│  │  └─ styles/              # tokens.css, tailwind.css
│  └─ tests/ (unit + e2e + fixtures)
├─ backend/
│  ├─ app/
│  │  ├─ main.py              # app factory, CORS, middleware
│  │  ├─ config.py            # limits, TTLs, env settings
│  │  ├─ api/v1/              # routers: background, video, gif, convert, jobs, health
│  │  ├─ services/            # ffmpeg.py, gifsicle.py, rembg_service.py, outline.py
│  │  ├─ core/                # validation.py, tempfiles.py, jobs.py, ratelimit.py, errors.py
│  │  └─ schemas/             # Pydantic request/response models
│  ├─ tests/ (pytest + fixtures)
│  └─ Dockerfile
├─ deploy/                    # compose file, reverse-proxy config
└─ architecture.md
```

---

## 6. Frontend Architecture

### 6.1 Routes
| Route | Page |
|---|---|
| `/` | Home (hero + dropzone + tools preview) |
| `/tools` | All Tools |
| `/tools/image-to-sticker` | Image to Sticker |
| `/tools/gif-extractor` | GIF Frame Extractor |
| `/tools/video-to-gif` | Video to GIF |
| `/tools/gif-to-sticker` | GIF to Sticker |
| `/tools/sticker-editor` | Sticker Editor |
| `/tools/background-remover` | Background Remover |
| `/tools/gif-compressor` | GIF Compressor |
| `/my-stickers` | Library, favourites, recent projects, packs, download history |
| `/pricing` | Plans (informational) |
| `/login` | Login / Sign Up |

### 6.2 Hero dropzone → tool routing
Files dropped on the home page are held in an in-memory store (not in the URL) and the user is offered the tools that fit:

| Dropped file | Suggested tools |
|---|---|
| PNG / JPG / JPEG / WEBP | Image to Sticker, Background Remover, Sticker Editor |
| GIF | GIF Extractor, GIF to Sticker, GIF Compressor |
| MP4 / WEBM | Video to GIF |

### 6.3 Shared workspace pattern
Every tool uses one `ToolWorkspace` layout: **Input → Controls → Preview → Output**. A tool is a small state machine:

```
idle → validating → ready → processing(progress) → done | error
```

- `done` is only entered after the output Blob is created **and** checked (size > 0, expected MIME/magic bytes).
- `error` always carries a machine code and a human message (see §10).
- Downloads use one shared helper (`downloadBlob(blob, name)`), so every button behaves the same way.

### 6.4 Upload and progress
- `fetch` has no upload-progress events, so server uploads use `XMLHttpRequest` (or axios) for real upload %.
- Processing progress comes from the job endpoint (§8), not from a fake timer.
- Browser-side tasks report progress from the worker (frames decoded / total).

### 6.5 Web Workers
- `gifDecode.worker.ts`: parse GIF, **composite frames correctly** (handle partial frame patches and disposal methods), return `ImageBitmap`s / PNG blobs.
- `zip.worker.ts`: streaming ZIP so hundreds of frames don't blow memory.
- Heavy work never runs on the main thread.

### 6.6 Sticker Editor engine
- Konva stage with layers: background → image → outline/shadow → text.
- Outline (browser): draw the alpha-masked image offset around a circle (e.g. 24–32 directions) in the outline colour, then draw the original on top. Good enough for static stickers.
- Export: `stage.toBlob({ pixelRatio })` to PNG. For WebP, check `blob.type === 'image/webp'`; if the browser returned something else, call `POST /api/v1/convert`.

### 6.7 Theming
- CSS variables on `:root`, dark by default, `class="light"` overrides.
- Persist choice in `localStorage` (this is the app's own site, not an artifact sandbox).

```css
:root {
  --bg:        #101014;
  --surface:   #17171d;
  --surface-2: #1f1f28;
  --border:    #2a2a36;
  --text:      #f4f4f8;
  --muted:     #9a9aae;
  --brand-1:   #7c3aed;   /* violet */
  --brand-2:   #a855f7;   /* purple */
  --brand-3:   #d946ef;   /* fuchsia accent */
  --grad:      linear-gradient(135deg, var(--brand-1), var(--brand-2) 55%, var(--brand-3));
  --radius:    16px;
}
```

### 6.8 Accessibility
- Dropzone is a real `<button>`/`<input type="file">` — keyboard and screen-reader usable.
- Status changes announced via `aria-live="polite"`.
- Visible focus rings; contrast checked in both themes.
- Animations disabled under `prefers-reduced-motion`.

---

## 7. Local Data Model (IndexedDB)

Default storage is **on the user's device**. Nothing is uploaded for storage unless the user opts in (§11).

```ts
type StickerItem = {
  id: string;              // uuid
  name: string;
  kind: 'static' | 'animated';
  mime: 'image/png' | 'image/webp' | 'image/gif';
  blob: Blob;              // the file itself
  thumb: Blob;             // small preview
  width: number; height: number; bytes: number;
  favourite: boolean;
  packIds: string[];
  sourceTool: ToolId;
  createdAt: number;
};

type Project = {           // "recent projects"
  id: string; tool: ToolId; title: string;
  settings: unknown;       // tool-specific, JSON-serialisable
  inputThumb?: Blob; updatedAt: number;
};

type DownloadRecord = { id: string; name: string; tool: ToolId; bytes: number; at: number };

type StickerPack = { id: string; name: string; stickerIds: string[]; trayIcon?: Blob; createdAt: number };
```

- Browser storage quotas vary; the UI shows usage and warns before writes fail.
- "Clear all data" button deletes every store.

---

## 8. Backend API

Base path: `/api/v1`. All errors use the envelope in §10.

| Method | Path | Mode | Purpose |
|---|---|---|---|
| GET | `/health` | sync | Liveness + FFmpeg/rembg availability check |
| POST | `/background/remove` | sync | Image → transparent PNG (small images) |
| POST | `/convert` | sync | PNG ⇄ WebP etc. (fallback for browsers that can't encode) |
| POST | `/video/to-gif` | **job** | Video + start/end/fps/width → GIF |
| POST | `/gif/compress` | **job** | GIF + level → smaller GIF |
| POST | `/gif/to-sticker` | **job** | Animated GIF → transparent animated WebP / APNG |
| GET | `/jobs/{id}` | sync | `{status, progress, error?}` |
| GET | `/jobs/{id}/result` | sync | Download result, then schedule deletion |
| DELETE | `/jobs/{id}` | sync | Cancel + delete |

### 8.1 Job lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant J as Job manager
  participant F as FFmpeg
  C->>A: POST /video/to-gif (file + params)
  A->>A: validate type, size, probe with ffprobe
  A->>J: enqueue
  A-->>C: 202 {jobId}
  J->>F: run (timeout, arg list, no shell)
  F-->>J: progress via -progress pipe
  loop every 500-1000 ms
    C->>A: GET /jobs/{id}
    A-->>C: {status: processing, progress: 0.42}
  end
  J-->>A: status = done
  C->>A: GET /jobs/{id}/result
  A-->>C: file bytes
  A->>A: delete temp dir
```

States: `queued → processing → done | failed | expired`.

- MVP job store: in-process dict + `asyncio.Semaphore` (e.g. 2 concurrent FFmpeg jobs *(starting default)*).
- Result TTL: 15 minutes *(starting default)*; deleted immediately after download.
- Scaling path: swap the in-process store for Redis + RQ/Arq with multiple workers. The API contract does not change.
- Note: in-process jobs mean **one server instance**. Multiple instances need shared state (Redis) or sticky routing.

### 8.2 FFmpeg recipes

**Video → GIF** (two-pass palette for good quality):
```bash
ffmpeg -ss {start} -t {duration} -i input.mp4 \
  -vf "fps={fps},scale={width}:-2:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5" \
  -loop 0 output.gif
```
- `start`, `duration`, `fps`, `width` are parsed to numbers and range-checked; they are never string-concatenated from raw input.
- Executed with an argument list (`subprocess` / `asyncio.create_subprocess_exec`), **never** `shell=True`.
- `-protocol_whitelist file` blocks network/protocol tricks via crafted inputs.
- Hard timeout per job (e.g. 120 s *(starting default)*).

**GIF compression:** `gifsicle -O3 --lossy={n} --colors={c} [--resize-width {w}]`. `--lossy` depends on the gifsicle build (some distros ship builds without it) — check at startup and fall back to FFmpeg palette reduction + lower fps.

**GIF → animated sticker:**
1. Decode frames (Pillow `ImageSequence`).
2. `rembg` each frame (consider reusing one model session; CPU time scales with frame count).
3. Assemble to **animated WebP** (Pillow `save_all=True`) or APNG.
4. Optional outline per frame (OpenCV dilation of the alpha channel).

> **GIF cannot hold soft transparency** (only 1-bit on/off). Animated stickers with clean edges must be exported as **animated WebP or APNG**. A "transparent GIF" option can exist but will have jagged edges; the UI should say so.

---

## 9. Validation and Limits

Applied in the browser (fast feedback) **and** again on the server (authoritative).

| Check | Rule |
|---|---|
| Extension allow-list | `png, jpg, jpeg, webp, gif, mp4, webm` |
| Real type | Magic bytes sniffed server-side (extension and `Content-Type` are not trusted) |
| Image | ≤ 10 MB, ≤ 25 megapixels *(starting default)* |
| GIF | ≤ 25 MB, ≤ 500 frames, ≤ 4096 px per side *(starting default)* |
| Video | ≤ 100 MB, selected clip ≤ 15 s, source probed via `ffprobe` *(starting default)* |
| Output | GIF width ≤ 800 px, fps ≤ 30 *(starting default)* |
| Decompression bombs | Pillow `MAX_IMAGE_PIXELS` set; pixel count checked **before** full decode |
| Filenames | Never used on disk; files saved as `{uuid}.{ext}`; display name sanitised |

Large files: the UI shows the limit up front, rejects early with a specific message ("GIF has 812 frames; the limit is 500"), and for browser-side work processes in chunks inside a worker.

---

## 10. Error Handling

### Envelope
```json
{ "error": { "code": "FILE_TOO_LARGE", "message": "Video is 142 MB. The limit is 100 MB.", "details": { "limitBytes": 104857600 } } }
```

### Codes (initial set)
`UNSUPPORTED_TYPE`, `FILE_TOO_LARGE`, `TOO_MANY_FRAMES`, `DIMENSIONS_TOO_LARGE`, `CORRUPT_FILE`, `INVALID_PARAMS`, `RATE_LIMITED` (with `Retry-After`), `SERVER_BUSY`, `PROCESSING_TIMEOUT`, `PROCESSING_FAILED`, `JOB_NOT_FOUND`, `JOB_EXPIRED`.

### Client rules
- Map `code` → clear toast + inline message in the workspace.
- Network failure, timeout and server errors are distinct messages.
- **No success toast until the result is verified** (see §6.3).
- Unhandled exceptions → React error boundary with a "Try again" action; raw stack traces are never shown.

---

## 11. Accounts, Persistence and Privacy

The spec requires a Login / Sign Up page and a My Stickers dashboard. A login screen that does nothing would violate the "no placeholder functionality" rule, so the plan is staged:

| Stage | What exists |
|---|---|
| **A (v1 core)** | No accounts needed. My Stickers, favourites, history, packs all work locally via IndexedDB. Login page is **not shipped** until stage B works. |
| **B** | Real auth: email + password (argon2id hashing), httpOnly secure cookie session or short-lived JWT + refresh. SQLAlchemy + SQLite (dev) / Postgres (prod). |
| **C (optional)** | **Opt-in** cloud sync of saved stickers to S3-compatible storage. Off by default; explicit consent toggle; "delete my data" works. |

Privacy defaults:
- Server uploads are processed and deleted; they are never kept for training or analytics.
- Logs must not contain file contents or original filenames.
- A short, honest privacy notice sits beside each server-processed tool ("This file is sent to our server, processed, and deleted").
- Browser-only tools say so ("Never leaves your device").

---

## 12. Security and Abuse Protection

- **Rate limiting:** per-IP limits on all processing endpoints (`slowapi`), stricter on job endpoints; global concurrency cap returns `SERVER_BUSY` instead of queueing unbounded.
- **Resource caps:** FFmpeg/rembg run with timeouts, and ideally under container CPU/memory limits.
- **Temp files:** one directory per job under `/tmp/stickervault/{jobId}`; cleanup in `finally`, on download, on TTL expiry via a periodic sweeper, and purge on server start.
- **Subprocess safety:** argument lists only, numeric params parsed and clamped, protocol whitelist, no user-controlled paths.
- **HTTP hardening:** CORS locked to the frontend origin, security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`), request body size limit at the reverse proxy *and* in the app.
- **Dependencies:** pin versions; run `pip-audit` / `npm audit` in CI.
- **Uploads served back:** `Content-Disposition: attachment`, correct `Content-Type`, `nosniff`.

---

## 13. Deployment

```mermaid
flowchart LR
  U["User"] --> CDN["Static host / CDN: frontend build"]
  U -- "/api" --> RP["Reverse proxy (Caddy/Nginx)"]
  RP --> API["FastAPI container: ffmpeg, gifsicle, rembg"]
```

- **Frontend:** `vite build` → static hosting/CDN.
- **Backend:** one Docker image (Python slim + `ffmpeg` + `gifsicle` + rembg model **baked in** so the first request isn't a 100+ MB download).
- **Reverse proxy:** TLS, gzip, `client_max_body_size` matching limits, timeouts longer than the longest job poll.
- **Config via env vars:** limits, TTL, allowed origins, model name, concurrency.
- **Monitoring:** `/health`, structured logs (no file content), job duration/failure counters.
- Local dev: `docker compose up` runs frontend, backend and (later) Redis.

---

## 14. Risks and Open Decisions

| # | Topic | Detail | Decision / action |
|---|---|---|---|
| 1 | **Model licences** | Some popular background-removal packages/models carry AGPL or non-commercial terms (e.g. certain browser packages and BRIA models). `rembg` itself and several ONNX models (U²-Net, IS-Net general-use) have more permissive terms, but **verify each licence before any commercial launch**. | Start with `rembg` + a permissively licensed model; record the licence in the repo. |
| 2 | **Quality limits** | Hair, glass, shadows and low-contrast backgrounds will sometimes fail. | Offer a manual refine/erase-restore brush in Image to Sticker (post-MVP) and set honest expectations in the UI. |
| 3 | **Server cost** | CPU rembg on every GIF frame + FFmpeg is expensive; free hosting tiers will struggle. | Frame/size caps, queue limits, rate limits; measure per-job CPU time early. |
| 4 | **Single-instance jobs** | In-process job store breaks with multiple instances. | Move to Redis when scaling beyond one container. |
| 5 | **Safari WebP encode** | Canvas WebP export may silently return PNG. | Check `blob.type`; fall back to `/convert`. |
| 6 | **Large GIF memory** | Hundreds of full-size RGBA frames can exhaust browser memory. | Frame cap, workers, lazy thumbnails, streaming ZIP. |
| 7 | **Pricing page** | Plans without billing are informational only. | Tie displayed limits to real server config; no fake "upgrade" flows. |
| 8 | **WhatsApp/Telegram pack formats** | Platforms have strict specs (WhatsApp stickers: 512×512 WebP, small file-size caps, 96×96 tray icon). | Treat as an *export target* in the Pack Creator; verify against current platform docs before building. |

---

## 15. Testing Strategy

The spec forbids fake success, so tests must check **real output files**.

**Backend (pytest, real fixtures)**
- `video/to-gif`: output starts with `GIF89a`, duration ≈ requested, width = requested, frame count ≈ fps × duration.
- `gif/compress`: output size < input size and still decodes with the same frame count.
- `background/remove`: output is PNG, RGBA, has transparent pixels.
- Validation: renamed `.exe`→`.png`, truncated files, oversized files, decompression-bomb images, wrong MIME — all rejected with the right error code.
- Cleanup: temp dirs are gone after success, failure, and TTL expiry.
- Rate limit: N+1th request returns `429`.

**Frontend**
- Unit: validators, frame compositing (disposal methods), ZIP builder, download helper.
- E2E (Playwright): upload a fixture GIF → grid shows exactly N frames → download ZIP → unzip in the test and assert N valid PNGs. Same pattern for each tool.
- Accessibility: `axe` checks on every page, keyboard-only walkthrough of upload flows.
- Visual/responsive: key pages at mobile, tablet and desktop widths.

**CI gates:** lint, type-check, unit, backend tests, E2E on a Docker stack.

---

## 16. Build Plan (Core First)

| Phase | Scope | "Done" means |
|---|---|---|
| **0 — Foundations** | Repo, Vite + FastAPI skeleton, theme tokens, shell layout, Dropzone + validators, error envelope, `/health`, Docker image with FFmpeg | App boots; a wrong file type is rejected on both client and server |
| **1 — Browser-only wins** | GIF Extractor (grid, preview, single PNG, ZIP), Sticker Editor basics (crop/resize/rotate/outline/text/export) | Fixture GIF → correct frame count → valid ZIP |
| **2 — Server core** | Background Remover (before/after), Image to Sticker (BG removal + outline + export), Video to GIF with jobs + progress | Real MP4 → valid GIF; real image → transparent PNG |
| **3 — Remaining tools** | GIF Compressor, GIF to Sticker (animated WebP/APNG) | Measured size reduction; animated output plays |
| **4 — Library features** | My Stickers, favourites, recent projects, download history, pack creator + ZIP, batch queue | Data survives reload; batch of N files yields N outputs |
| **5 — Accounts + polish** | Auth (stage B), Pricing page, light mode polish, accessibility pass, rate-limit tuning, performance pass | All pages pass axe; limits enforced under load test |

Each phase ends with the E2E tests for that phase passing before the next starts.

---

## 17. Acceptance Checklist (from the spec)

- [ ] Every upload control works and validates type + size
- [ ] GIF extraction yields every frame; single-frame PNG and ZIP downloads work
- [ ] Image → sticker produces a real transparent PNG with outline
- [ ] Video → GIF uses FFmpeg with start/end/fps/size controls and downloads correctly
- [ ] GIF compression measurably reduces size
- [ ] Animated sticker export preserves animation (WebP/APNG)
- [ ] Errors are specific and visible; no success message without verified output
- [ ] Temp files cleaned; no permanent upload storage without consent
- [ ] Rate limits active on server-side processing
- [ ] Responsive, keyboard-accessible, light and dark themes
