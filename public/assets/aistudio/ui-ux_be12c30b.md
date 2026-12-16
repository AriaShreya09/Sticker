# StickerVault — UI/UX Specification

> Companion to `architecture.md`. This file covers **how the product behaves and feels**: users, flows, per-tool interaction, states, copy and accessibility. Visual styling lives in `webpage-design.md`; server behaviour in `backend.md`.
> Personas and metrics below are **assumptions to validate**, not research findings.

---

## 1. Users (assumed — validate with real people)

| Persona | Goal | Context | What they need |
|---|---|---|---|
| **Casual sticker maker** | Turn a photo or GIF into a chat sticker fast | Phone, short sessions | One obvious path, big buttons, no jargon |
| **Content creator** | Clip video moments into GIFs, clean up backgrounds | Laptop, repeat use | Control (trim, fps, size), batch work, quality |
| **Hobbyist / student** | Extract frames from a GIF, experiment | Laptop | Free, no signup, clear limits |

---

## 2. UX Principles

1. **File first.** The first thing on screen is "drop a file". Everything else is secondary.
2. **One primary action per screen.** One bright gradient button at a time (Process → Download).
3. **Honest feedback.** Real progress when we have it; an indeterminate spinner (with elapsed time) when we don't. Never a fake progress bar. Never "Done!" before the output is verified.
4. **Say where the file goes.** Every tool shows a badge: **"Runs in your browser"** or **"Processed on our server, deleted after download"**.
5. **Safe to experiment.** Undo/redo in the editor, "Start over" everywhere, nothing is saved unless the user saves it.
6. **Errors explain and offer a next step.** Say what happened, the limit, and what to do.
7. **Transparent = checkerboard.** Any preview with transparency shows a transparency pattern so users can *see* it worked.

---

## 3. Information Architecture

```
StickerVault
├─ Home                        /
├─ Explore Tools               /tools
│  ├─ Image to Sticker         /tools/image-to-sticker
│  ├─ Background Remover       /tools/background-remover
│  ├─ GIF Frame Extractor      /tools/gif-extractor
│  ├─ Video to GIF             /tools/video-to-gif
│  ├─ GIF to Sticker           /tools/gif-to-sticker
│  ├─ Sticker Editor           /tools/sticker-editor
│  └─ GIF Compressor           /tools/gif-compressor
├─ My Stickers                 /my-stickers
│  ├─ All / Favourites / Animated / Static
│  ├─ Packs
│  ├─ Recent projects
│  └─ Download history
├─ Pricing                     /pricing
└─ Login / Sign Up             /login      (shipped only when auth works)
```

### Navigation behaviour
- **Desktop navbar:** Logo · Home · Explore Tools (hover/click opens a 7-tool menu) · My Stickers · Pricing · theme toggle · Login / Sign Up.
- **Mobile:** top bar with logo + hamburger → full-height drawer with the same links. Tool pages add a **sticky bottom action bar** (primary button + secondary actions).
- Active page is marked with the gradient underline **and** `aria-current="page"` (not colour alone).
- Until real auth exists, the Login / Sign Up button is **not shown** (no dead buttons).

---

## 4. Global Flow: Hero Dropzone → Tool

```
User drops / picks / pastes file(s) on Home
        │
        ▼
 Validate (type, size) ── fail ──► inline error under dropzone, dropzone stays usable
        │ pass
        ▼
 "What do you want to do with this?"   (choice cards based on file type)
   PNG/JPG/WEBP → Image to Sticker · Background Remover · Sticker Editor
   GIF          → Frame Extractor · GIF to Sticker · GIF Compressor
   MP4/WEBM     → Video to GIF
        │
        ▼
 Tool workspace opens with the file already loaded
```

- **Paste from clipboard** (Ctrl/Cmd+V) works on Home and on every tool's dropzone for images.
- Multiple files: allowed for Image to Sticker and Background Remover (batch, §7.8). Other tools take one file; extra files get a clear message, not silent dropping.
- Dropping a file type no tool supports → "`.docx` isn't supported. Try PNG, JPG, WEBP, GIF, MP4 or WEBM."

---

## 5. Tool Workspace Pattern (shared)

```
┌─ Header: tool name · privacy badge · "Start over" ───────────────┐
│  ┌─ Preview / Canvas (large) ─────────┐  ┌─ Controls panel ─────┐ │
│  │                                    │  │  grouped settings     │ │
│  │                                    │  │  ─────────────────    │ │
│  │                                    │  │  [ Primary action ]   │ │
│  └────────────────────────────────────┘  └───────────────────────┘ │
│  Status line (aria-live): "Ready" / "Processing…" / error message  │
└────────────────────────────────────────────────────────────────────┘
```

Desktop: preview left (≈65%), controls right (≈35%). Mobile: preview on top, controls in a bottom sheet (collapsible), primary action in the sticky bottom bar.

### State machine (every tool)
`idle → validating → ready → processing → done | error`

| State | What the user sees |
|---|---|
| **idle** | Large dropzone, accepted formats, size limit, privacy badge |
| **validating** | Brief inline spinner on the file chip (usually <200 ms) |
| **ready** | Preview + controls enabled, primary button active |
| **processing** | Controls locked, progress UI, **Cancel** button |
| **done** | Result preview, **Download** (primary), "Save to My Stickers", "Process another" |
| **error** | Red inline banner with reason + action (Retry / Change settings / Choose another file); previous settings preserved |

### Progress UI rules
| Situation | UI |
|---|---|
| Uploading to server | Real % bar ("Uploading 42%") |
| Server job with known progress (video→GIF, GIF jobs) | Real % bar from job status |
| Single-image background removal (no sub-progress) | Indeterminate spinner + elapsed seconds ("Removing background… 6 s") |
| Browser GIF decode | "Extracting frame 34 of 120" |

### Success rules
- The success state appears **only after** the output Blob exists and passes checks (non-empty, right type).
- Success shows real facts: dimensions, file size, frame count — never invented numbers.

---

## 6. Dropzone Component Behaviour

| State | Visual / behaviour |
|---|---|
| Default | Dashed border, upload icon, "Drag & drop or **Browse files**", formats + max size listed |
| Drag over | Border turns violet, subtle glow, text "Drop to upload" |
| Invalid file | Red border pulse once, message under the zone, zone remains ready |
| Uploading | Replaced by file chip with progress bar and ✕ cancel |
| Disabled (processing) | Dimmed, not focusable |

- Entire zone is clickable and keyboard-activatable (Enter / Space).
- Hidden `<input type="file" accept="…">` per tool restricts the picker.
- File chip: thumbnail, name (truncated middle), size, ✕ remove.

---

## 7. Tool-by-Tool UX

### 7.1 Image to Sticker
**Input:** PNG / JPG / JPEG / WEBP. **Processing:** server background removal; outline, crop, resize in browser.

1. Upload → background removal starts automatically (can be disabled with "Keep original background" for users who only want outline/crop).
2. Preview shows the cutout on a **checkerboard**.
3. Controls (grouped):
   - **Outline:** None · White · Custom colour; thickness slider 0–20 px.
   - **Crop:** Free · 1:1 · 4:3 · 9:16; drag handles on canvas.
   - **Size:** width/height with link-aspect lock; presets 512 · 256 · 128.
   - **Background (preview only):** checker · white · black · colour (does not change output unless "Export with background" is on).
4. **Download PNG** (primary) · WebP (secondary) · Save to My Stickers.

Edge cases
- Removal result is poor → hint under preview: "Tricky background? Try a photo with clearer contrast between subject and background."
- Server busy / rate limited → "We're busy right now. Try again in 30 seconds." with a retry timer.
- Image too large → state the limit and offer "Resize before upload" (browser-side downscale) as a one-click fix.

### 7.2 Background Remover
- Same input/processing as 7.1 but focused on the **before/after slider** (drag handle, keyboard arrow-key adjustable).
- Preview background toggle: checker · white · black · custom.
- Output: transparent PNG; optional "Trim empty space" toggle.

### 7.3 GIF Frame Extractor *(100% browser)*
1. Upload GIF → "Extracting frame N of M" (worker, cancellable).
2. **Grid of frames** (lazy thumbnails; virtualised if >200). Each tile: frame number, delay (ms) on hover.
3. Interactions:
   - Click = preview in lightbox; ← / → arrow keys move between frames; Esc closes.
   - Checkbox on each tile; **Select all / none / every Nth**.
   - Per-frame **Download PNG** icon.
   - **Download selected as ZIP** (or **all** if none selected). Filenames `frame_001.png`, zero-padded.
4. Info bar: dimensions · frame count · total duration · file size.

Edge cases: more frames than the cap → stop before work with a clear message; very large frames → warn about memory and suggest fewer frames.

### 7.4 Video to GIF
1. Upload MP4/WEBM → video player loads (browser-side preview).
2. **Trim control:** dual-handle range slider under the player, start/end time inputs (mm:ss.s), **Play selection** button loops the chosen range.
3. Settings: **Frame rate** slider 5–30 fps (default 15); **Width** presets 320 · 480 · 640 · custom (height auto); live read-out: "≈ N frames · M seconds".
4. **Generate GIF** → upload % then job progress % → preview plays → real result size shown.
5. **Download GIF** · Send to GIF Compressor · Save to My Stickers.

Guidance and guards
- Selection longer than the limit → slider clamps; message "Maximum clip length is 15 s."
- No file-size *estimate* before generation (it would be a guess). Show real size after.
- If the result is large (e.g. >10 MB) → suggestion: "Lower the frame rate or width, or open in GIF Compressor."
- Video has no video stream / corrupt → specific message from server error code.

### 7.5 GIF to Sticker
1. Upload animated GIF → frame strip + frame count.
2. Options: **Format** — Animated WebP (recommended) · APNG · GIF (with warning: "GIF supports only hard-edged transparency; edges may look jagged"); **Outline** thickness/colour; **Max frames** (shows the limit).
3. **Process** → progress "Frame N of M" (server job) → looping preview on checkerboard with play/pause and frame scrubber.
4. Download · Save to My Stickers.

Note shown near preview: "Each frame is processed separately, so edges may flicker on complex scenes."

### 7.6 Sticker Editor *(browser)*

```
┌ Top bar: Undo · Redo · Zoom − 100% + · Canvas size · [Export] ┐
├ Tools ┬──────────────── Canvas ─────────────────┬ Inspector ┤
│ Move  │                                         │ Properties │
│ Crop  │      checkerboard + layers              │ of selected│
│ Text  │                                         │ layer      │
│ Shape?│                                         │ ────────── │
│ BG    │                                         │ Layers list│
└───────┴─────────────────────────────────────────┴────────────┘
```

- Tools (v1): **Move/Select, Crop, Rotate/Flip, Text, Outline & Shadow, Background**. Shapes/stickers-on-stickers are post-v1.
- Canvas presets: 512×512 (sticker), 1:1, 4:3, custom.
- **Text:** content, font (small curated list), size, colour, stroke, shadow; double-click to edit on canvas.
- **Outline & Shadow:** colour, thickness, shadow blur/offset/opacity.
- **Background:** transparent · solid · gradient.
- Direct manipulation: drag to move; corner handles resize (Shift = keep ratio); rotate handle.
- **Keyboard:** Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z or Ctrl+Y redo · Delete remove layer · Arrows nudge 1 px (Shift = 10) · Ctrl/Cmd+D duplicate · +/− zoom · Space-drag pan.
- **Export dialog:** PNG / WebP · scale (1×/2×) · transparent toggle · file-size result shown after export.
- Unsaved work: `beforeunload` warning if there are changes not exported/saved.
- Mobile: tools along the bottom, inspector as bottom sheet; pinch-zoom and two-finger pan.

### 7.7 GIF Compressor
1. Upload GIF → show original stats (size, dimensions, frames, duration).
2. **Compression level** slider (1 Light → 5 Strong) with plain-language labels; optional "Reduce width" input.
3. **Compress** → job progress → **side-by-side preview** (original | compressed), synchronized play.
4. Result card: **real** before/after sizes and % saved.
5. If the output isn't smaller → say so honestly: "Couldn't reduce this GIF further." and keep the original download available.

### 7.8 Batch Processing (Image to Sticker, Background Remover)
- Multi-select upload → **queue list**: thumbnail · name · status (Waiting / Processing / Done / Failed) · per-row action.
- Concurrency limited (2); queue can be paused/cancelled.
- Failures list the reason and a per-file **Retry**; successes never get rolled back by a failure.
- **Download all (ZIP)** enabled when at least one succeeded; ZIP contains only successes and a `report.txt` listing failures.

---

## 8. My Stickers (Library)

- **Tabs:** All · Favourites · Animated · Static · Packs · Recent projects · History.
- **Grid** of sticker tiles on checkerboard; ♥ favourite toggle on each; hover/focus shows name + size.
- **Toolbar:** search by name, sort (newest / name / size), multi-select mode.
- **Multi-select actions:** Download as ZIP · Add to pack · Delete.
- **Detail drawer:** large preview, rename, metadata, Download, Open in Editor, Delete.
- **Sticker Pack Creator:** name the pack → pick stickers → reorder by drag → **Export ZIP**. Platform-specific exports (e.g. WhatsApp) only after the format is verified against current platform specs.
- **Recent projects:** resume a tool with previous settings (the source file is only available if the user saved it).
- **History:** log of downloads (name, tool, size, time). Copy on screen: *"History records what you downloaded. Files are only kept if you saved them to My Stickers."*
- **Storage meter:** "Using 38 MB of your browser storage". Warn before running out; **Clear all data** in a settings menu with confirmation.
- Empty state: friendly illustration + "No stickers yet. Make your first one" → Tools.

---

## 9. Pricing Page UX

- Show **real limits** from server config (file size, clip length, frame cap, rate limits) in a comparison table.
- **Free** plan: active, "Start for free" → Tools.
- Paid plans: marked **"Planned"** and visibly disabled until billing really exists. No fake checkout, no fake "limited time" counters.
- FAQ: what's processed where, are files stored, what formats, why limits exist.

---

## 10. Login / Sign Up (only when real auth ships)

- Two tabs: **Log in** / **Sign up**, one form visible at a time.
- Fields: email, password (show/hide toggle). Inline validation on blur; password rule hint visible before typing.
- Specific but safe errors: "Email or password is incorrect." (never reveal which one). Rate-limit errors explain the wait.
- **"Continue without an account"** link — core tools never require login.
- "Forgot password?" is shown only if an email-sending service is actually set up.
- After login → return to the page the user came from.

---

## 11. Content & Microcopy

Tone: friendly, short, concrete. No hype, no blame.

| Situation | Copy |
|---|---|
| Dropzone | "Drop a file here, or **Browse files**" |
| Formats | "PNG, JPG, JPEG, WEBP, GIF or MP4 · up to 100 MB" *(use the tool's real limit)* |
| Unsupported type | "That file type isn't supported. Try PNG, JPG, WEBP, GIF, MP4 or WEBM." |
| Too large | "This video is 142 MB. The limit is 100 MB. Try trimming it first." |
| Corrupt | "We couldn't read this file. It may be damaged. Try another file." |
| Rate limited | "You're going a bit fast. Try again in 30 seconds." |
| Server busy | "We're busy right now. Please try again shortly." |
| Network lost | "Connection lost. Check your internet and try again." |
| Success | "Your GIF is ready · 3.2 MB · 480×270 · 36 frames" |
| Privacy (browser) | "Runs in your browser. Your file never leaves your device." |
| Privacy (server) | "Processed on our server and deleted after download." |

---

## 12. Responsive UX Rules

| Width | Layout |
|---|---|
| < 640 px (mobile) | Single column; preview first; controls in bottom sheet; sticky bottom action bar; touch targets ≥ 44×44 px |
| 640–1023 px (tablet) | Single column with wider preview, controls in a collapsible panel |
| ≥ 1024 px (desktop) | Two-pane workspace (preview + controls); editor gets three panes |

- No horizontal page scroll at any width (wide tables/grids scroll inside their own container).
- Inputs ≥ 16 px font on mobile to avoid iOS zoom-on-focus.
- Drag-and-drop is an enhancement; **Browse files** always works on touch devices.

---

## 13. Accessibility

- Full keyboard path through every flow; logical focus order; visible focus ring (2 px violet, 2 px offset).
- Dropzone: real button/label + hidden file input; announces accepted types.
- Progress and results announced via `aria-live="polite"`; errors via `role="alert"`.
- Colour is never the only signal (icons + text for status).
- Contrast ≥ 4.5:1 for text, ≥ 3:1 for UI components in both themes (verify with a checker).
- Before/after slider and range sliders operable with arrow keys, with labelled thumbs.
- Respect `prefers-reduced-motion`: replace slides/scales with fades.
- Images have alt text; decorative icons `aria-hidden`.
- Modals trap focus, close on Esc, return focus to the trigger.

---

## 14. First-Run & Empty States

- No forced tutorial. A one-time dismissible hint on the first tool visit: "Drop a file to start. Nothing is uploaded until you press Process" *(only true for server tools — adapt the sentence per tool)*.
- Every empty list has an explanation and a next action.

---

## 15. Usability Test Plan (5 users, moderated)

| Task | Success criterion |
|---|---|
| Make a sticker from a photo and download it | Completed without help in < 2 min |
| Extract frames from a GIF and download as ZIP | Finds ZIP button unaided |
| Turn a 10-second part of a video into a GIF | Uses trim control correctly |
| Add text + outline in the editor and export WebP | Exports successfully |
| Find a sticker saved yesterday in My Stickers | Finds via library or search |

Collect: time on task, errors, where people hesitate, whether they understand what is stored where. Fix findings before adding new features.

---

## 16. Success Metrics (to track after launch)

- % of uploads that end in a verified download (core success rate).
- Median time from upload to download per tool.
- Error rate by error code (what limits annoy people most).
- Server-job abandonment rate (users leaving during processing).
- Return usage (users coming back within 7 days).

Collect privacy-respecting, aggregate counts only — no file contents or file names.
