import {
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { downloadBlob, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { DEFAULT_LIMITS, TOOLS } from '../../types/tools';
import type { DecodedFrameMsg } from '../../workers/gifDecode.worker';

const tool = TOOLS.find((t) => t.id === 'gif-extractor')!;

interface ExtractedFrame {
  index: number;
  delayMs: number;
  blob: Blob;
  url: string;
}

export function GifExtractorPage() {
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [meta, setMeta] = useState<{
    width: number;
    height: number;
    durationMs: number;
  } | null>(null);

  const [decoding, setDecoding] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [zipping, setZipping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'gif-extractor')) {
      const f = handoff.files[0];
      clearHandoff();
      if (f) void decodeGif(f);
    }
  }, [handoff, clearHandoff]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowLeft')
        setLightboxIdx((i) => (i !== null ? Math.max(0, i - 1) : null));
      if (e.key === 'ArrowRight')
        setLightboxIdx((i) =>
          i !== null ? Math.min(frames.length - 1, i + 1) : null,
        );
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, frames.length]);

  const revokeFrames = (list: ExtractedFrame[]) => {
    for (const f of list) URL.revokeObjectURL(f.url);
  };

  const decodeGif = async (file: File) => {
    workerRef.current?.terminate();
    revokeFrames(frames);
    setFrames([]);
    setSelected(new Set());
    setMeta(null);
    setSourceFile(file);
    setErrorMsg(null);
    setDecoding(true);
    setProgress(null);

    try {
      const buffer = await file.arrayBuffer();
      const worker = new Worker(
        new URL('../../workers/gifDecode.worker.ts', import.meta.url),
        { type: 'module' },
      );
      workerRef.current = worker;

      worker.onmessage = (ev: MessageEvent<DecodedFrameMsg>) => {
        const msg = ev.data;
        if (msg.type === 'progress' && msg.current && msg.total) {
          setProgress({ current: msg.current, total: msg.total });
        } else if (msg.type === 'done' && msg.frames) {
          const built: ExtractedFrame[] = msg.frames.map((f) => ({
            index: f.index,
            delayMs: f.delayMs,
            blob: f.blob,
            url: URL.createObjectURL(f.blob),
          }));
          setFrames(built);
          setMeta({
            width: msg.width || 0,
            height: msg.height || 0,
            durationMs: msg.totalDurationMs || 0,
          });
          setDecoding(false);
          setProgress(null);
          worker.terminate();
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message || 'Failed to decode GIF.');
          setDecoding(false);
          setProgress(null);
          worker.terminate();
        }
      };

      worker.postMessage(
        { buffer, maxFrames: DEFAULT_LIMITS.maxGifFrames },
        [buffer],
      );
    } catch {
      setErrorMsg('Could not read GIF file.');
      setDecoding(false);
    }
  };

  const toggleSelect = (index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const selectEveryNth = (n: number) => {
    const next = new Set<number>();
    for (let i = 0; i < frames.length; i += n) {
      next.add(i);
    }
    setSelected(next);
  };

  const handleDownloadFrame = async (f: ExtractedFrame) => {
    const name = `frame_${String(f.index + 1).padStart(3, '0')}.png`;
    downloadBlob(f.blob, name);
    await recordDownload(name, 'gif-extractor', f.blob.size);
    pushToast('success', `Downloaded ${name}`);
  };

  const handleDownloadZip = async () => {
    const targetFrames =
      selected.size > 0
        ? frames.filter((f) => selected.has(f.index))
        : frames;
    if (targetFrames.length === 0) return;

    setZipping(true);
    try {
      const entries = await Promise.all(
        targetFrames.map(async (f) => ({
          name: `frame_${String(f.index + 1).padStart(3, '0')}.png`,
          buffer: await f.blob.arrayBuffer(),
        })),
      );
      const worker = new Worker(new URL('../../workers/zip.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.postMessage({ entries });
      worker.onmessage = async (ev: MessageEvent<{ type: string; blob?: Blob; message?: string }>) => {
        setZipping(false);
        worker.terminate();
        if (ev.data.type === 'done' && ev.data.blob) {
          verifyOutputBlob(ev.data.blob, ['application/zip']);
          const base = (sourceFile?.name || 'frames').replace(/\.[^.]+$/, '');
          const zipName = `${base}-frames.zip`;
          downloadBlob(ev.data.blob, zipName);
          await recordDownload(zipName, 'gif-extractor', ev.data.blob.size);
          pushToast(
            'success',
            `Downloaded ${targetFrames.length} frames (${formatBytes(ev.data.blob.size)})`,
          );
        } else {
          setErrorMsg(ev.data.message || 'ZIP creation failed.');
        }
      };
    } catch {
      setZipping(false);
      setErrorMsg('Could not pack ZIP archive.');
    }
  };

  const handleReset = () => {
    workerRef.current?.terminate();
    revokeFrames(frames);
    setSourceFile(null);
    setFrames([]);
    setSelected(new Set());
    setMeta(null);
    setDecoding(false);
    setErrorMsg(null);
  };

  const previewNode = !sourceFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="GIF · up to 25 MB · 500 frames max · 100% browser-side"
      allowedKinds={['gif']}
      samples={[
        {
          label: 'Sample GIF animation',
          url: '/samples/bouncing-star.gif',
          filename: 'bouncing-star.gif',
        },
      ]}
      onFilesAccepted={(files) => void decodeGif(files[0])}
    />
  ) : (
    <div className="space-y-4">
      {meta && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-[var(--muted)] border-b border-[var(--border)] pb-3">
          <span>
            {meta.width}×{meta.height} px · {frames.length} frames · {(meta.durationMs / 1000).toFixed(2)}s
          </span>
          <span>{formatBytes(sourceFile.size)}</span>
        </div>
      )}

      <div
        data-testid="gif-frames-grid"
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
      >
        {frames.map((frame) => {
          const isSelected = selected.has(frame.index);
          return (
            <div
              key={frame.index}
              className={`group relative rounded-xl border p-1.5 transition-all ${
                isSelected
                  ? 'border-[var(--brand-2)] ring-2 ring-[var(--brand-2)]/40 bg-[var(--surface-2)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)]'
              }`}
            >
              <button
                type="button"
                onClick={() => setLightboxIdx(frame.index)}
                aria-label={`Preview frame ${frame.index + 1}`}
                className="block w-full aspect-square overflow-hidden rounded-lg checker cursor-pointer"
              >
                <img
                  src={frame.url}
                  alt={`Frame ${frame.index + 1}`}
                  loading="lazy"
                  className="h-full w-full object-contain"
                />
              </button>

              <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-mono-num text-white">
                #{frame.index + 1}
              </span>

              <button
                type="button"
                aria-label={isSelected ? `Deselect frame ${frame.index + 1}` : `Select frame ${frame.index + 1}`}
                aria-pressed={isSelected}
                onClick={() => toggleSelect(frame.index)}
                className={`absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[var(--brand-2)] brand-gradient-bg text-white'
                    : 'border-white/40 bg-black/60 text-transparent hover:border-white'
                }`}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] font-mono-num text-[var(--muted)]">
                <span>{frame.delayMs} ms</span>
                <button
                  type="button"
                  onClick={() => void handleDownloadFrame(frame)}
                  aria-label={`Download frame ${frame.index + 1} PNG`}
                  className="inline-flex items-center gap-1 text-[var(--text)] hover:text-[var(--brand-2)] cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>PNG</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lightbox Modal */}
      {lightboxIdx !== null && frames[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Frame ${lightboxIdx + 1} preview`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono-num text-sm font-semibold text-[var(--text)]">
                Frame {lightboxIdx + 1} of {frames.length} ({frames[lightboxIdx].delayMs} ms)
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close frame preview"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex h-80 items-center justify-center rounded-xl border border-[var(--border)] checker p-4">
              <img
                src={frames[lightboxIdx].url}
                alt={`Frame ${lightboxIdx + 1}`}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            <div className="mt-4 flex items-center justify-between">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={lightboxIdx === 0}
                  onClick={() => setLightboxIdx((i) => (i !== null ? Math.max(0, i - 1) : 0))}
                  aria-label="Previous frame"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={lightboxIdx === frames.length - 1}
                  onClick={() =>
                    setLightboxIdx((i) =>
                      i !== null ? Math.min(frames.length - 1, i + 1) : 0,
                    )
                  }
                  aria-label="Next frame"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadFrame(frames[lightboxIdx])}
                className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white brand-gradient-bg cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div>
        <span className="block text-xs font-semibold text-[var(--text)] mb-2.5">
          Selection ({selected.size > 0 ? `${selected.size} selected` : `All ${frames.length}`})
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => setSelected(new Set(frames.map((f) => f.index)))}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            Select all
          </button>
          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => setSelected(new Set())}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            Select none
          </button>
          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => selectEveryNth(2)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            Every 2nd
          </button>
          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => selectEveryNth(3)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            Every 3rd
          </button>
        </div>
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-3">
        <button
          type="button"
          disabled={frames.length === 0 || decoding || zipping}
          onClick={() => void handleDownloadZip()}
          className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          <Archive className="w-4 h-4" aria-hidden="true" />
          <span>
            {zipping
              ? 'Building ZIP...'
              : selected.size > 0
                ? `Download ${selected.size} as ZIP`
                : `Download all (${frames.length}) ZIP`}
          </span>
        </button>

        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Runs in your browser inside a Web Worker. Your GIF never leaves your device.
        </p>
      </div>
    </div>
  );

  return (
    <ToolWorkspace
      tool={tool}
      hasFile={Boolean(sourceFile)}
      onReset={handleReset}
      errorMessage={errorMsg}
      statusMessage={
        decoding && progress
          ? `Extracting frame ${progress.current} of ${progress.total}`
          : frames.length > 0
            ? `Extracted ${frames.length} frames · click any frame to inspect`
            : 'Drop a GIF to extract every frame cleanly'
      }
      progress={
        decoding && progress
          ? {
              mode: 'determinate',
              percent: (progress.current / progress.total) * 100,
              label: `Extracting frame ${progress.current} of ${progress.total}`,
              onCancel: handleReset,
            }
          : null
      }
      preview={previewNode}
      controls={controlsNode}
    />
  );
}
