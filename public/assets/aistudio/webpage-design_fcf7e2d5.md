# StickerVault — Webpage Design Specification

> Visual design system, component specs and page layouts. Behaviour/flows are in `ui-ux.md`; system design in `architecture.md`; server in `backend.md`.
> Look & feel target: **Canva** (friendly creative tool) + **Photopea** (serious editor) + **modern SaaS dashboard** (clean, structured).

---

## 1. Brand

| Item | Decision |
|---|---|
| Name | StickerVault |
| Tagline | Extract Anything. Create Everything. |
| Hero headline | Extract. Create. Download. |
| Hero subtitle | Your ultimate toolkit for extracting, creating and editing stickers and GIFs. |
| Logo concept | Rounded-square "sticker" with a peeled corner, filled with the violet gradient; wordmark in Inter Bold |
| Favicon | The peeled-corner square, simplified, SVG |
| Voice | Friendly, short, confident. No hype. |

Logo files needed: `logo-mark.svg`, `logo-full.svg` (mark + wordmark), light and dark variants, `favicon.svg`, 512×512 PNG for social cards.

---

## 2. Design Tokens

### 2.1 Colour — Dark theme (default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#101014` | Page background |
| `--surface` | `#17171d` | Cards, panels |
| `--surface-2` | `#1f1f28` | Raised / hover surfaces, inputs |
| `--border` | `#2a2a36` | Dividers, card outlines |
| `--text` | `#f4f4f8` | Primary text |
| `--muted` | `#9a9aae` | Secondary text |
| `--brand-1` | `#7c3aed` | Violet (primary) |
| `--brand-2` | `#a855f7` | Purple |
| `--brand-3` | `#d946ef` | Fuchsia accent (sparingly) |
| `--success` | `#22c55e` | Success |
| `--warning` | `#f59e0b` | Warning |
| `--danger` | `#ef4444` | Error |
| `--info` | `#38bdf8` | Info |

Gradients
```css
--grad-brand:  linear-gradient(135deg, #7c3aed 0%, #a855f7 55%, #d946ef 100%);
--grad-glow:   radial-gradient(60% 60% at 50% 0%, rgba(124,58,237,.35) 0%, rgba(16,16,20,0) 70%);
--grad-border: linear-gradient(135deg, rgba(124,58,237,.7), rgba(217,70,239,.2));
```

### 2.2 Colour — Light theme

| Token | Value |
|---|---|
| `--bg` | `#fafafc` |
| `--surface` | `#ffffff` |
| `--surface-2` | `#f1f1f6` |
| `--border` | `#e3e3ec` |
| `--text` | `#14141a` |
| `--muted` | `#5b5b70` |
| `--brand-1` | `#6d28d9` (slightly deeper for contrast on white) |
| `--brand-2` | `#9333ea` |
| `--brand-3` | `#c026d3` |

> Contrast: values were chosen to meet WCAG AA by rough calculation. **Verify every pairing with a contrast checker** before shipping, especially violet text on dark and white text on gradient buttons.

### 2.3 Theme implementation
```css
:root           { /* dark tokens */ }
:root.light     { /* light overrides */ }
body            { background: var(--bg); color: var(--text); }
```
Default to the OS preference (`prefers-color-scheme`), user choice overrides and persists; toggle in navbar.

### 2.4 Typography

- Family: **Inter** (self-hosted via `@fontsource-variable/inter` for speed and privacy), fallback `system-ui, -apple-system, "Segoe UI", sans-serif`.
- Monospace (file sizes, codes): `ui-monospace, "JetBrains Mono", monospace`.

| Style | Size / line-height | Weight | Letter-spacing |
|---|---|---|---|
| Display (hero) | 56 / 60 (mobile 36 / 40) | 800 | −0.03em |
| H1 | 40 / 44 (mobile 30 / 36) | 700 | −0.02em |
| H2 | 28 / 34 | 700 | −0.01em |
| H3 | 20 / 28 | 600 | 0 |
| Body | 16 / 24 | 400 | 0 |
| Small | 14 / 20 | 400–500 | 0 |
| Caption | 12 / 16 | 500 | 0.02em |

Hero emphasis: the word "Download." uses gradient text (`background-clip: text`) with a solid-colour fallback.

### 2.5 Spacing, radius, elevation

- Spacing scale (px): 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96.
- Radius: `--r-sm 8px` · `--r-md 12px` · `--r-lg 16px` (cards) · `--r-xl 24px` (hero dropzone) · `--r-full 999px` (pills).
- Shadows (dark UI relies on borders + soft shadow):
```css
--shadow-card:  0 0 0 1px var(--border), 0 8px 24px rgba(0,0,0,.35);
--shadow-hover: 0 0 0 1px rgba(168,85,247,.5), 0 12px 32px rgba(0,0,0,.45);
--shadow-brand: 0 8px 30px rgba(124,58,237,.35);
```

### 2.6 Motion

| Token | Value |
|---|---|
| `--dur-fast` | 120 ms |
| `--dur-base` | 200 ms |
| `--dur-slow` | 320 ms |
| `--ease` | `cubic-bezier(.2, .8, .2, 1)` |

- Hover (cards): lift `translateY(-2px)` + border to brand.
- Press (buttons): `scale(.98)`.
- Page enter: fade + 8 px upward slide (Framer Motion).
- Lists: stagger children 40 ms.
- **`prefers-reduced-motion`**: remove transforms, keep opacity fades only.

### 2.7 Breakpoints & grid

| Name | Min width | Columns | Page padding |
|---|---|---|---|
| base | 0 | 4 | 16 px |
| `sm` | 640 | 4 | 16 px |
| `md` | 768 | 8 | 24 px |
| `lg` | 1024 | 12 | 32 px |
| `xl` | 1280 | 12 | 32 px (max content width 1200 px) |

### 2.8 Tailwind mapping (excerpt)
```ts
// tailwind.config.ts
export default {
  darkMode: 'class',          // add .light/.dark strategy to match tokens
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)', surface: 'var(--surface)', 'surface-2': 'var(--surface-2)',
        border: 'var(--border)', text: 'var(--text)', muted: 'var(--muted)',
        brand: { 1: 'var(--brand-1)', 2: 'var(--brand-2)', 3: 'var(--brand-3)' },
      },
      borderRadius: { lg: '16px', xl: '24px' },
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', 'sans-serif'] },
      boxShadow: { card: 'var(--shadow-card)', brand: 'var(--shadow-brand)' },
    },
  },
}
```

---

## 3. Core Components

### 3.1 Buttons
| Variant | Look | Use |
|---|---|---|
| **Primary** | Gradient fill, white text, brand glow on hover | One per view (Process / Download) |
| **Secondary** | `--surface-2` fill, border, text colour | Supporting actions |
| **Ghost** | Transparent, text only, hover fill | Tertiary / toolbar |
| **Danger** | Red outline → red fill on hover | Delete |

Sizes: sm 32 px · md 40 px · lg 48 px height. Mobile minimum tap target 44 px. States: hover, focus-visible (2 px violet ring, 2 px offset), active, disabled (50% opacity, `aria-disabled`), loading (spinner replaces icon, label stays for width stability).

### 3.2 Navbar
- Height 64 px, sticky, `backdrop-filter: blur(12px)` over `rgba(16,16,20,.7)`, bottom border `--border`.
- Left: logo. Centre: Home · Explore Tools ▾ · My Stickers · Pricing. Right: theme toggle · Login / Sign Up (when auth exists).
- Explore Tools ▾ opens a panel of 7 tool entries (icon + name + one-liner), two columns on desktop.
- Mobile: logo + hamburger → slide-in drawer, focus-trapped.

### 3.3 Tool card
```
┌──────────────────────────────┐
│ [gradient icon chip]         │
│ Video to GIF                 │
│ Turn video clips into GIFs.  │
│ ⚡ Server   → (arrow on hover)│
└──────────────────────────────┘
```
- Surface `--surface`, radius 16, padding 24, border `--border`.
- Hover: lift 2 px, gradient border (`--grad-border`), arrow slides right 4 px.
- Badge: **Browser** (green dot) or **Server** (violet dot).
- Whole card is one link (single tab stop).

### 3.4 Dropzone
| State | Style |
|---|---|
| Default | `--surface` fill, 2 px dashed `--border`, radius 24, subtle radial glow behind |
| Hover/focus | Border → `--brand-2`, glow stronger |
| Drag-over | Solid violet border, fill `rgba(124,58,237,.12)`, icon bounces once |
| Error | Border `--danger`, helper text in red with icon |
| Uploading | File chip + progress bar |

Contents: upload icon in gradient chip (56 px), "Drag & drop your file here", "or", **Browse Files** (primary), formats line in `--muted`.

### 3.5 Progress bar
Height 8 px, radius full, track `--surface-2`, fill `--grad-brand`, optional shimmer **only while indeterminate**. Label to the left, % to the right, `role="progressbar"` with `aria-valuenow`.

### 3.6 Inputs, sliders, tabs
- Inputs: 40 px high, `--surface-2` fill, 1 px border, radius 12, focus ring violet.
- Sliders: 4 px track, 20 px thumb with 2 px surface ring, value bubble on drag; dual-handle variant for video trim.
- Tabs: pill style, active tab has gradient underline or filled `--surface-2` with brand text.
- Switch, select, colour picker (swatches + hex input) share the same radius/border language.

### 3.7 Transparency checkerboard (important)
Every preview of a transparent image sits on this background:
```css
.checker {
  background-color: #1b1b22;
  background-image:
    linear-gradient(45deg, #24242d 25%, transparent 25%),
    linear-gradient(-45deg, #24242d 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #24242d 75%),
    linear-gradient(-45deg, transparent 75%, #24242d 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
}
:root.light .checker { background-color: #fff; /* swap greys to #e9e9f0 */ }
```

### 3.8 Before/After slider
Two layers clipped by a draggable divider; handle = 40 px circle with ⇆ icon; keyboard arrows move 2% (Shift = 10%); labels "Before" / "After" pinned top corners.

### 3.9 Frame tile (GIF Extractor)
Square thumbnail on checker, frame number badge top-left, checkbox top-right, download icon bottom-right on hover/focus; selected state = 2 px violet ring.

### 3.10 Toasts
Bottom-right desktop, top on mobile, 4 s auto-dismiss (errors stay until dismissed), icon + message + optional action, `role="status"` (errors `role="alert"`).

### 3.11 Modal / drawer / lightbox
Backdrop `rgba(0,0,0,.6)` + blur 4 px, panel radius 24, focus trap, Esc closes, scroll lock.

---

## 4. Page Layouts (wireframes)

### 4.1 Home
```
┌───────────────────────────────────────────────────────────────────┐
│ NAVBAR  [logo]  Home  Explore Tools▾  My Stickers  Pricing   ◐  [Login] │
├───────────────────────────────────────────────────────────────────┤
│                   (violet radial glow)                             │
│              Extract. Create. Download.                            │
│   Your ultimate toolkit for extracting, creating and editing      │
│              stickers and GIFs.                                    │
│   ┌───────────────────────────────────────────────────────────┐   │
│   │        ⬆   Drag & drop your file here                      │   │
│   │               or  [ Browse Files ]                         │   │
│   │      PNG · JPG · JPEG · WEBP · GIF · MP4                   │   │
│   └───────────────────────────────────────────────────────────┘   │
├───────────────────────────────────────────────────────────────────┤
│ Everything you need            (H2)                                │
│ [Tool][Tool][Tool][Tool]                                           │
│ [Tool][Tool][Tool]                                                 │
├───────────────────────────────────────────────────────────────────┤
│ How it works:   ① Upload → ② Process → ③ Download                 │
├───────────────────────────────────────────────────────────────────┤
│ Privacy by design: Browser tools never upload · Server files deleted│
├───────────────────────────────────────────────────────────────────┤
│ FAQ (accordion)                                                    │
├───────────────────────────────────────────────────────────────────┤
│ CTA band (gradient)  "Make your first sticker"  [ Start now ]      │
├───────────────────────────────────────────────────────────────────┤
│ FOOTER: logo · Tools · Product · Legal · © StickerVault            │
└───────────────────────────────────────────────────────────────────┘
```
- Hero: content max-width 860 px, centred, padding-top 96 px (mobile 48).
- Dropzone width: min(100%, 880 px).
- Tools grid: 4 columns ≥ xl, 3 at lg, 2 at md, 1 at base.
- **Demo imagery:** only real before/after samples made with the app, labelled "Sample". No stock photos pretending to be output.

### 4.2 All Tools (`/tools`)
Page header (H1 + short intro) → filter chips (All · Images · GIF · Video · Editing) → tool-card grid (same as Home, with longer descriptions) → "Not sure where to start? Drop a file" mini-dropzone.

### 4.3 Tool Workspace (all tools)
```
┌ Navbar ───────────────────────────────────────────────────────────┐
│ ← Tools / Video to GIF        [Server badge]          [Start over]  │
├──────────────────────────────────────────┬────────────────────────┤
│                                          │  Settings              │
│          PREVIEW / CANVAS                │  ─ Group 1             │
│       (checker bg if transparent)        │  ─ Group 2             │
│                                          │  ───────────────       │
│                                          │  [ Primary action ]    │
├──────────────────────────────────────────┴────────────────────────┤
│ Status line / progress / error banner                              │
└───────────────────────────────────────────────────────────────────┘
```
- Panel: `--surface`, radius 16, sticky on desktop.
- Mobile: panel becomes a draggable bottom sheet; primary action sits in a sticky bottom bar.

### 4.4 Sticker Editor
```
┌ Top bar: ↶ ↷ | − 100% + | 512×512 ▾ |                    [ Export ] ┐
├────┬────────────────────────────────────────────────┬────────────┤
│ ⌖  │                                                │ Properties │
│ ✂  │              canvas on checker                 │  (context) │
│ T  │                                                │ ────────── │
│ ◌  │                                                │ Layers     │
│ ▨  │                                                │  ▸ Text    │
│    │                                                │  ▸ Image   │
└────┴────────────────────────────────────────────────┴────────────┘
```
- Tool rail 56 px; inspector 300 px; canvas area fills remaining space with a dark neutral work-surface (`#0c0c10`).
- Tablet: inspector collapses to a drawer. Mobile: tools bottom bar + bottom-sheet inspector.

### 4.5 My Stickers
```
┌ H1 My Stickers      [search…........] [Sort ▾] [Select]          ┐
│ Tabs: All · Favourites · Animated · Static · Packs · Recent · History│
├───────────────────────────────────────────────────────────────────┤
│ [tile][tile][tile][tile][tile][tile]   (responsive grid, 160–200 px)│
│ ...                                                                │
├───────────────────────────────────────────────────────────────────┤
│ Storage meter: ▓▓▓░░░ 38 MB used                  [Clear all data] │
└───────────────────────────────────────────────────────────────────┘
```
Sticker tile: square on checker, ♥ top-right, name + size under it. Select mode shows checkboxes and a floating action bar (Download ZIP · Add to pack · Delete).

### 4.6 Pricing
```
        Simple, honest limits (H1)
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│ Free         │ │ Pro (Planned)│ │ Team (Planned)│
│ real limits  │ │ disabled CTA │ │ disabled CTA │
│ [Start free] │ │              │ │              │
└──────────────┘ └──────────────┘ └──────────────┘
        Comparison table → FAQ
```
- Highlight card gets gradient border; "Planned" plans use a muted style and a "Not available yet" label.
- Limit numbers come from the same config the server enforces.

### 4.7 Login / Sign Up
Centred card (max 420 px) on a faint glow background: logo, tab switcher (Log in | Sign up), email, password (toggle visibility), primary button, "Continue without an account" link. Single column on all sizes.

---

## 5. Iconography

Lucide icons, 20 px (24 px in cards), stroke 1.75. Suggested mapping (**verify names exist in the installed `lucide-react` version** — some icons get renamed):

| Tool | Icon idea |
|---|---|
| Image to Sticker | `Sticker` |
| Background Remover | `Eraser` or `Scissors` |
| GIF Frame Extractor | `Images` or `Film` |
| Video to GIF | `Clapperboard` or `Video` |
| GIF to Sticker | `Sparkles` / `WandSparkles` |
| Sticker Editor | `PenTool` / `Paintbrush` |
| GIF Compressor | `Minimize2` |
| Library | `LayoutGrid` · Favourite `Heart` · Download `Download` |

Icon chips: 48 px rounded square with the brand gradient at 15% opacity and a 1 px gradient border; icon stroke in `--brand-2`.

---

## 6. Animation Spec (Framer Motion)

| Element | Animation |
|---|---|
| Page transition | `opacity 0→1`, `y 8→0`, 200 ms |
| Hero | Headline words stagger in (40 ms), dropzone fades up |
| Tool cards | Stagger on scroll into view (once) |
| Dropzone drag-over | Icon scale 1→1.12, border colour transition 120 ms |
| Progress complete | Bar fills to 100%, then a check icon scales in (only after real success) |
| Toasts | Slide + fade, 200 ms |
| Frame grid | Tiles fade in as thumbnails decode |

Rules: no looping decorative animation near content; keep everything under 400 ms; wrap all in a reduced-motion check.

---

## 7. Responsive Behaviour Summary

| Area | Mobile (<640) | Tablet (640–1023) | Desktop (≥1024) |
|---|---|---|---|
| Navbar | Hamburger drawer | Hamburger or compact links | Full links |
| Hero text | 36 / 40 | 44 / 48 | 56 / 60 |
| Tool grid | 1 col | 2 cols | 3–4 cols |
| Workspace | Stacked + bottom sheet | Stacked, wider preview | Two panes |
| Editor | Bottom tools + sheet | Drawer inspector | Three panes |
| Library grid | 2 cols | 3–4 cols | 5–6 cols |
| Pricing cards | Stacked | 2 + 1 | 3 across |

---

## 8. Assets Checklist

- [ ] Logo mark, full logo, favicon (SVG) — light + dark
- [ ] Open Graph image (1200×630) and Twitter card
- [ ] Self-hosted Inter variable font
- [ ] Sample before/after images (made with the app, labelled "Sample")
- [ ] Empty-state illustrations (simple SVG, 3–4)
- [ ] Preset canvas sizes and font list for the editor (use fonts with a licence that allows web embedding)

---

## 9. Quality Checklist (design QA)

- [ ] Both themes checked on every page
- [ ] AA contrast verified for all text/background pairs
- [ ] Focus ring visible on every interactive element
- [ ] No layout shift when loading fonts/images (reserve sizes)
- [ ] Tested at 360, 768, 1024, 1440 px widths
- [ ] Reduced-motion mode checked
- [ ] Transparent previews always on checkerboard
- [ ] No button without a working action
