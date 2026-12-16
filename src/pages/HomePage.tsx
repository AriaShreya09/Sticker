import { ArrowRight, ChevronDown, ShieldCheck, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BeforeAfterSlider } from '../components/ui/BeforeAfterSlider';
import { Dropzone } from '../components/ui/Dropzone';
import { ToolIcon } from '../components/ui/ToolIcon';
import { getSuggestedToolsForKind, type DetectedKind } from '../lib/validation';
import { useAppStore } from '../store/useAppStore';
import { TOOLS, type ToolDefinition } from '../types/tools';

const FAQS = [
  {
    q: 'Are my images or GIFs stored on your servers?',
    a: 'No. Browser tools (GIF Frame Extractor, Sticker Editor, and ZIP packing) run entirely on your device. Files sent to server tools (Background Remover, Video to GIF, GIF Compressor, GIF to Sticker) live in a temporary job directory and are deleted right after download.',
  },
  {
    q: 'Why does GIF to Sticker recommend WebP or APNG instead of GIF?',
    a: 'Standard GIF only supports 1-bit transparency (fully on or fully off), which leaves jagged edges around smooth curves. Animated WebP and APNG support full 8-bit alpha transparency for crisp outlines.',
  },
  {
    q: 'What are the file size and length limits?',
    a: 'Images up to 10 MB, animated GIFs up to 25 MB (500 frames max), and MP4/WEBM videos up to 100 MB (clips up to 15 seconds). All limits are free to use without signing up.',
  },
  {
    q: 'Where are stickers saved when I click "Save to My Stickers"?',
    a: 'They are saved locally in your browser using IndexedDB. You can inspect storage usage, organize packs, and clear all data anytime from My Stickers.',
  },
];

export function HomePage() {
  const navigate = useNavigate();
  const setHandoff = useAppStore((s) => s.setHandoff);

  const [dropped, setDropped] = useState<{
    files: File[];
    kind: DetectedKind;
    tools: ToolDefinition[];
  } | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleFilesAccepted = (files: File[], kinds: DetectedKind[]) => {
    const kind = kinds[0];
    const tools = getSuggestedToolsForKind(kind);
    setDropped({ files, kind, tools });
  };

  const routeToTool = (tool: ToolDefinition) => {
    if (!dropped) return;
    setHandoff(dropped.files, tool.id);
    navigate(tool.route);
  };

  return (
    <div>
      {/* Hero Section */}
      <section
        className="relative overflow-hidden border-b border-[var(--border)]"
        style={{ backgroundImage: 'var(--grad-glow)' }}
      >
        <div className="mx-auto max-w-[920px] px-4 pt-14 pb-16 md:px-8 md:pt-20 md:pb-24 text-center">
          <h1
            className="font-display text-4xl sm:text-5xl md:text-[56px] font-extrabold tracking-tight leading-[1.08] text-[var(--text)]"
            style={{ textWrap: 'balance' }}
          >
            Extract. Create.{' '}
            <span className="brand-gradient-text">Download.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base md:text-lg text-[var(--muted)] leading-relaxed">
            Your toolkit for extracting GIF frames, cutting clean stickers, converting video
            clips, and composing layered exports without watermarks or signups.
          </p>

          <div className="mx-auto mt-10 max-w-[880px]">
            <Dropzone
              acceptAttr="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
              formatsLabel="PNG · JPG · WEBP (10 MB) · GIF (25 MB) · MP4 / WEBM (100 MB)"
              multiple
              samples={[
                {
                  label: 'Sample PNG mascot',
                  url: '/samples/mascot-portrait.png',
                  filename: 'mascot-portrait.png',
                },
                {
                  label: 'Sample GIF animation',
                  url: '/samples/bouncing-star.gif',
                  filename: 'bouncing-star.gif',
                },
                {
                  label: 'Sample MP4 clip',
                  url: '/samples/motion-loop.mp4',
                  filename: 'motion-loop.mp4',
                },
              ]}
              onFilesAccepted={handleFilesAccepted}
            />

            {/* Hero Dropzone Tool Routing */}
            {dropped && (
              <div
                className="mt-6 rounded-2xl border border-[var(--brand-2)]/40 bg-[var(--surface)] p-5 text-left shadow-lg"
                aria-live="polite"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--text)]">
                      What do you want to do with{' '}
                      <span className="text-[var(--brand-2)]">
                        {dropped.files.length > 1
                          ? `${dropped.files.length} files`
                          : dropped.files[0].name}
                      </span>
                      ?
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Choose a workspace below to open it with your file pre-loaded.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDropped(null)}
                    className="text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    Clear selection
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {dropped.tools.map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => routeToTool(tool)}
                      className="group flex flex-col items-start rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-left hover:border-[var(--brand-2)] transition-all cursor-pointer"
                    >
                      <div className="mb-2.5 flex w-full items-center justify-between">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--brand-2)]">
                          <ToolIcon id={tool.id} className="w-4 h-4" />
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-[var(--muted)] group-hover:translate-x-0.5 group-hover:text-[var(--brand-2)] transition-all"
                          aria-hidden="true"
                        />
                      </div>
                      <span className="font-display text-sm font-semibold text-[var(--text)]">
                        {tool.name}
                      </span>
                      <span className="mt-1 text-xs text-[var(--muted)]">
                        {tool.executionLabel}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Everything You Need — 7 Tools Grid */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 md:px-8 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)]">
              Everything you need for stickers and GIFs
            </h2>
            <p className="mt-2 text-sm md:text-base text-[var(--muted)]">
              Seven focused tools that process real files and verify every export before saving.
            </p>
          </div>
          <Link
            to="/tools"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-2)] hover:underline whitespace-nowrap"
          >
            <span>Explore all tools</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {TOOLS.map((tool) => (
            <Link
              key={tool.id}
              to={tool.route}
              className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-2)]/60 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-hover)]"
            >
              <div>
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--brand-2)]">
                  <ToolIcon id={tool.id} className="w-6 h-6" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[var(--text)]">
                  {tool.name}
                </h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  {tool.shortDesc}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--muted)]">
                <span>{tool.executionLabel}</span>
                <ArrowRight
                  className="w-4 h-4 text-[var(--muted)] group-hover:translate-x-1 group-hover:text-[var(--brand-2)] transition-all"
                  aria-hidden="true"
                />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[1200px] px-4 py-16 md:px-8">
          <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)] mb-10">
            How it works
          </h2>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <div className="text-xs font-mono-num text-[var(--brand-2)] mb-2">01</div>
              <h3 className="font-display text-lg font-semibold text-[var(--text)]">
                Upload or paste a file
              </h3>
              <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                Drop PNG, JPG, WEBP, GIF, MP4, or WEBM files anywhere on the page or paste
                directly from your clipboard. Magic-byte validation checks real formats first.
              </p>
            </div>
            <div>
              <div className="text-xs font-mono-num text-[var(--brand-2)] mb-2">02</div>
              <h3 className="font-display text-lg font-semibold text-[var(--text)]">
                Process locally or via FFmpeg
              </h3>
              <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                GIF frame extraction, ZIP bundling, and canvas sticker editing run inside your
                browser. Heavy video transcodes and background cutouts run in disposable server jobs.
              </p>
            </div>
            <div>
              <div className="text-xs font-mono-num text-[var(--brand-2)] mb-2">03</div>
              <h3 className="font-display text-lg font-semibold text-[var(--text)]">
                Verify and download
              </h3>
              <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                Every output is verified for dimensions, byte size, and format integrity before
                unlocking download or saving to your local My Stickers library.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy & Live Sample Cutout Comparison */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 md:px-8 md:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 items-center">
          <div className="space-y-6">
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)]">
              Transparent processing, built for privacy
            </h2>
            <p className="text-base text-[var(--muted)] leading-relaxed">
              Every workspace states clearly whether processing stays on your device or runs
              in a temporary server job. No permanent upload archive, no watermarks, and no
              account required.
            </p>

            <div className="space-y-4 pt-2">
              <div className="flex items-start gap-3">
                <Zap className="w-5 h-5 text-[var(--success)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text)]">
                    Browser tools never upload
                  </h3>
                  <p className="text-sm text-[var(--muted)]">
                    GIF Frame Extractor, Sticker Editor, and ZIP archives run in Web Workers and Canvas2D.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[var(--brand-2)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text)]">
                    Server jobs auto-delete immediately
                  </h3>
                  <p className="text-sm text-[var(--muted)]">
                    Temporary job directories are wiped right after result download or on a 15-minute TTL.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <Link
                to="/tools/image-to-sticker"
                className="inline-flex h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] hover:opacity-95 transition-all"
              >
                Try Image to Sticker
              </Link>
            </div>
          </div>

          <div>
            <BeforeAfterSlider
              beforeSrc="/samples/mascot-portrait.png"
              afterSrc="/samples/mascot-cutout.png"
              beforeAlt="Sample mascot illustration before background removal"
              afterAlt="Sample mascot illustration transparent cutout with sticker outline"
            />
            <p className="mt-2.5 text-center text-xs text-[var(--muted)]">
              Sample preview · Drag the divider to compare the original PNG against its transparent sticker cutout
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[820px] px-4 py-16 md:px-8">
          <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)] mb-8 text-center">
            Frequently asked questions
          </h2>

          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left font-display text-base font-semibold text-[var(--text)] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[var(--muted)] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-[var(--muted)] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA Band */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 md:px-8">
        <div className="rounded-3xl brand-gradient-bg px-6 py-12 md:px-12 text-center text-white shadow-[var(--shadow-brand)]">
          <h2 className="font-display text-2xl md:text-4xl font-bold tracking-tight">
            Make your first sticker in seconds
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm md:text-base text-white/90">
            Jump straight into any workspace, extract frames, or open the layered sticker canvas.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/tools"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-[#14141a] hover:bg-white/90 transition-colors"
            >
              Start now
            </Link>
            <Link
              to="/my-stickers"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-white/30 bg-white/10 px-6 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
            >
              Open My Stickers
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
