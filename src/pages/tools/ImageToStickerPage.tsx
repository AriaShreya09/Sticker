import {
  CheckCircle2,
  Download,
  FlipHorizontal,
  Heart,
  PenTool,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { saveProjectSnapshot, saveStickerToLibrary } from '../../db/stickerDb';
import { ClientApiError, removeBackgroundApi } from '../../lib/api';
import { exportCanvasAsFormat, renderStickerCanvas } from '../../lib/canvasSticker';
import { downloadBlob, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes, truncateMiddle } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { TOOLS } from '../../types/tools';

const tool = TOOLS.find((t) => t.id === 'image-to-sticker')!;

interface BatchItem {
  id: string;
  file: File;
  status: 'waiting' | 'processing' | 'done' | 'error';
  cutoutBlob?: Blob;
  outputBlob?: Blob;
  error?: string;
}

export function ImageToStickerPage() {
  const navigate = useNavigate();
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const setHandoff = useAppStore((s) => s.setHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [cutoutBlob, setCutoutBlob] = useState<Blob | null>(null);
  const [keepOriginalBg, setKeepOriginalBg] = useState(false);
  const [tolerance, setTolerance] = useState(38);

  // Sticker styling controls
  const [outlineWidth, setOutlineWidth] = useState(10);
  const [outlineColor, setOutlineColor] = useState('#ffffff');
  const [shadowBlur, setShadowBlur] = useState(8);
  const [cropAspect, setCropAspect] = useState<'free' | '1:1' | '4:3' | '9:16'>('1:1');
  const [sizePreset, setSizePreset] = useState<number>(512);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [previewBg, setPreviewBg] = useState<'checker' | 'white' | 'dark'>('checker');

  // State machine
  const [processing, setProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [exporting, setExporting] = useState(false);

  // Batch queue
  const [batch, setBatch] = useState<BatchItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Consume handoff from Home dropzone or another tool
  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'image-to-sticker')) {
      const files = handoff.files;
      clearHandoff();
      if (files.length > 1) {
        void startBatch(files);
      } else if (files.length === 1) {
        void loadSingleFile(files[0]);
      }
    }
  }, [handoff, clearHandoff]);

  useEffect(() => {
    if (!processing) {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [processing]);

  // Re-render sticker canvas whenever styling controls change
  useEffect(() => {
    const baseBlob = keepOriginalBg ? sourceFile : cutoutBlob;
    if (!baseBlob) {
      setPreviewUrl(null);
      setRenderedBlob(null);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const canvas = await renderStickerCanvas(baseBlob, {
          outlineWidth,
          outlineColor,
          shadowBlur,
          shadowColor: 'rgba(0,0,0,0.45)',
          targetWidth: sizePreset,
          targetHeight: sizePreset,
          cropAspect,
          rotationDeg,
          flipH,
          flipV: false,
          backgroundColor: null,
        });
        const png = await exportCanvasAsFormat(canvas, 'png');
        if (cancelled) return;
        const url = URL.createObjectURL(png);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setRenderedBlob(png);
      } catch {
        // Ignore transient render failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    sourceFile,
    cutoutBlob,
    keepOriginalBg,
    outlineWidth,
    outlineColor,
    shadowBlur,
    cropAspect,
    sizePreset,
    rotationDeg,
    flipH,
  ]);

  const runCutout = async (file: File, tol: number) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProcessing(true);
    setErrorMsg(null);

    try {
      const blob = await removeBackgroundApi(
        file,
        { tolerance: tol, feather: 12, trim: true },
        undefined,
        ctrl.signal,
      );
      verifyOutputBlob(blob, ['image/png']);
      setCutoutBlob(blob);
      await saveProjectSnapshot('image-to-sticker', file.name, {
        outlineWidth,
        outlineColor,
        cropAspect,
        sizePreset,
      }, blob);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Background removal failed.');
    } finally {
      setProcessing(false);
    }
  };

  const loadSingleFile = async (file: File) => {
    setBatch([]);
    setSourceFile(file);
    setCutoutBlob(null);
    setErrorMsg(null);
    if (!keepOriginalBg) {
      await runCutout(file, tolerance);
    }
  };

  const startBatch = async (files: File[]) => {
    setSourceFile(null);
    setCutoutBlob(null);
    const items: BatchItem[] = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: 'waiting',
    }));
    setBatch(items);

    // Process max 2 concurrently
    let idx = 0;
    const worker = async () => {
      while (idx < items.length) {
        const current = items[idx++];
        setBatch((prev) =>
          prev.map((it) => (it.id === current.id ? { ...it, status: 'processing' } : it)),
        );
        try {
          const cut = await removeBackgroundApi(current.file, {
            tolerance,
            feather: 12,
            trim: true,
          });
          const canvas = await renderStickerCanvas(cut, {
            outlineWidth,
            outlineColor,
            shadowBlur,
            shadowColor: 'rgba(0,0,0,0.45)',
            targetWidth: sizePreset,
            targetHeight: sizePreset,
            cropAspect,
            rotationDeg,
            flipH,
            flipV: false,
            backgroundColor: null,
          });
          const out = await exportCanvasAsFormat(canvas, 'png');
          setBatch((prev) =>
            prev.map((it) =>
              it.id === current.id
                ? { ...it, status: 'done', cutoutBlob: cut, outputBlob: out }
                : it,
            ),
          );
        } catch (err) {
          setBatch((prev) =>
            prev.map((it) =>
              it.id === current.id
                ? {
                    ...it,
                    status: 'error',
                    error: err instanceof Error ? err.message : 'Failed',
                  }
                : it,
            ),
          );
        }
      }
    };
    await Promise.all([worker(), worker()]);
  };

  const handleDownload = async (format: 'png' | 'webp') => {
    if (!renderedBlob || !sourceFile) return;
    setExporting(true);
    try {
      const baseBlob = keepOriginalBg ? sourceFile : cutoutBlob;
      if (!baseBlob) return;
      const canvas = await renderStickerCanvas(baseBlob, {
        outlineWidth,
        outlineColor,
        shadowBlur,
        shadowColor: 'rgba(0,0,0,0.45)',
        targetWidth: sizePreset,
        targetHeight: sizePreset,
        cropAspect,
        rotationDeg,
        flipH,
        flipV: false,
        backgroundColor: null,
      });
      const blob = await exportCanvasAsFormat(canvas, format);
      verifyOutputBlob(blob, [`image/${format}`]);
      const baseName = sourceFile.name.replace(/\.[^.]+$/, '');
      const filename = `${baseName}-sticker.${format}`;
      downloadBlob(blob, filename);
      await recordDownload(filename, 'image-to-sticker', blob.size);
      pushToast('success', `Downloaded ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleSaveToLibrary = async () => {
    if (!renderedBlob || !sourceFile) return;
    const baseName = sourceFile.name.replace(/\.[^.]+$/, '');
    await saveStickerToLibrary({
      name: `${baseName} sticker`,
      blob: renderedBlob,
      kind: 'static',
      sourceTool: 'image-to-sticker',
      width: sizePreset,
      height: sizePreset,
    });
    pushToast('success', 'Saved to My Stickers');
  };

  const handleDownloadBatchZip = async () => {
    const doneItems = batch.filter((b) => b.status === 'done' && b.outputBlob);
    if (doneItems.length === 0) return;

    const entries = await Promise.all(
      doneItems.map(async (b, idx) => ({
        name: `${String(idx + 1).padStart(2, '0')}_${b.file.name.replace(/\.[^.]+$/, '')}-sticker.png`,
        buffer: await b.outputBlob!.arrayBuffer(),
      })),
    );
    const failed = batch.filter((b) => b.status === 'error');
    if (failed.length > 0) {
      const report = failed.map((f) => `${f.file.name}: ${f.error}`).join('\n');
      entries.push({
        name: 'report.txt',
        buffer: new TextEncoder().encode(report).buffer,
      });
    }

    const worker = new Worker(new URL('../../workers/zip.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.postMessage({ entries });
    worker.onmessage = (ev: MessageEvent<{ type: string; blob?: Blob }>) => {
      if (ev.data.type === 'done' && ev.data.blob) {
        downloadBlob(ev.data.blob, 'stickers-batch.zip');
        void recordDownload('stickers-batch.zip', 'image-to-sticker', ev.data.blob.size);
        pushToast('success', `Downloaded ${doneItems.length} stickers in ZIP`);
      }
      worker.terminate();
    };
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setSourceFile(null);
    setCutoutBlob(null);
    setBatch([]);
    setErrorMsg(null);
    setProcessing(false);
  };

  const previewNode = batch.length > 0 ? (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold text-[var(--text)]">
          Batch queue ({batch.filter((b) => b.status === 'done').length} / {batch.length} ready)
        </h2>
        <button
          type="button"
          disabled={!batch.some((b) => b.status === 'done')}
          onClick={() => void handleDownloadBatchZip()}
          className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white brand-gradient-bg disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Download ZIP</span>
        </button>
      </div>

      <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
        {batch.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 p-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium text-[var(--text)] truncate">
                {truncateMiddle(item.file.name, 32)}
              </div>
              <div className="text-xs text-[var(--muted)] font-mono-num">
                {formatBytes(item.file.size)} · {item.status}
                {item.error ? ` — ${item.error}` : ''}
              </div>
            </div>
            {item.status === 'done' && item.outputBlob && (
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    item.outputBlob!,
                    `${item.file.name.replace(/\.[^.]+$/, '')}-sticker.png`,
                  )
                }
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                Download
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  ) : !sourceFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="PNG, JPG, or WEBP · up to 10 MB · multi-file batch supported"
      allowedKinds={['png', 'jpg', 'webp']}
      multiple
      samples={[
        {
          label: 'Sample PNG mascot',
          url: '/samples/mascot-portrait.png',
          filename: 'mascot-portrait.png',
        },
      ]}
      onFilesAccepted={(files) => {
        if (files.length > 1) void startBatch(files);
        else void loadSingleFile(files[0]);
      }}
    />
  ) : (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-mono-num text-[var(--muted)]">
          {truncateMiddle(sourceFile.name, 30)} · {sizePreset}×{sizePreset} px
          {renderedBlob ? ` · ${formatBytes(renderedBlob.size)}` : ''}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-1 text-xs">
          {(['checker', 'white', 'dark'] as const).map((bg) => (
            <button
              key={bg}
              type="button"
              onClick={() => setPreviewBg(bg)}
              className={`rounded-md px-2.5 py-1 capitalize cursor-pointer ${
                previewBg === bg
                  ? 'bg-[var(--surface)] text-[var(--text)] font-semibold'
                  : 'text-[var(--muted)]'
              }`}
            >
              {bg}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`flex min-h-[380px] items-center justify-center rounded-2xl border border-[var(--border)] p-6 ${
          previewBg === 'checker'
            ? 'checker'
            : previewBg === 'white'
              ? 'bg-white'
              : 'bg-[#0b0b0e]'
        }`}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Generated sticker preview"
            className="max-h-[360px] max-w-full object-contain"
          />
        ) : (
          <div className="text-sm text-[var(--muted)]">
            {processing ? 'Isolating subject...' : 'Preparing preview...'}
          </div>
        )}
      </div>

      {renderedBlob && (
        <div className="flex items-center gap-2 text-xs text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Ready · {sizePreset}×{sizePreset} PNG · {formatBytes(renderedBlob.size)}
          </span>
        </div>
      )}
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-[var(--text)]">
            Background Cutout
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={keepOriginalBg}
              onChange={(e) => {
                setKeepOriginalBg(e.target.checked);
                if (!e.target.checked && sourceFile && !cutoutBlob) {
                  void runCutout(sourceFile, tolerance);
                }
              }}
            />
            <span>Keep original</span>
          </label>
        </div>

        {!keepOriginalBg && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-[var(--muted)]">
              <span>Cutout tolerance</span>
              <span className="font-mono-num">{tolerance}</span>
            </div>
            <input
              type="range"
              min={12}
              max={96}
              value={tolerance}
              onChange={(e) => setTolerance(Number(e.target.value))}
              onMouseUp={() => sourceFile && void runCutout(sourceFile, tolerance)}
              onTouchEnd={() => sourceFile && void runCutout(sourceFile, tolerance)}
              className="w-full accent-[var(--brand-2)]"
            />
            {sourceFile && (
              <button
                type="button"
                onClick={() => void runCutout(sourceFile, tolerance)}
                disabled={processing}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
              >
                Re-run cutout
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Outline</span>
          <span className="font-mono-num text-[var(--muted)]">{outlineWidth} px</span>
        </div>
        <input
          type="range"
          min={0}
          max={20}
          value={outlineWidth}
          onChange={(e) => setOutlineWidth(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
        <div className="flex items-center gap-2">
          {['#ffffff', '#14141a', '#a855f7', '#f59e0b', '#ec4899'].map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Outline color ${hex}`}
              onClick={() => setOutlineColor(hex)}
              className={`h-7 w-7 rounded-lg border cursor-pointer ${
                outlineColor === hex ? 'ring-2 ring-[var(--brand-2)]' : 'border-[var(--border)]'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <input
            type="color"
            aria-label="Custom outline color"
            value={outlineColor}
            onChange={(e) => setOutlineColor(e.target.value)}
            className="h-7 w-7 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5 cursor-pointer"
          />
        </div>
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Drop shadow</span>
          <span className="font-mono-num text-[var(--muted)]">{shadowBlur} px</span>
        </div>
        <input
          type="range"
          min={0}
          max={24}
          value={shadowBlur}
          onChange={(e) => setShadowBlur(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-3">
        <span className="block text-xs font-semibold text-[var(--text)]">
          Crop & Orientation
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {(['free', '1:1', '4:3', '9:16'] as const).map((aspect) => (
            <button
              key={aspect}
              type="button"
              onClick={() => setCropAspect(aspect)}
              className={`rounded-lg py-1.5 text-xs font-medium border cursor-pointer ${
                cropAspect === aspect
                  ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
              }`}
            >
              {aspect}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setRotationDeg((r) => (r + 90) % 360)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rotate 90°</span>
          </button>
          <button
            type="button"
            onClick={() => setFlipH((f) => !f)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
          >
            <FlipHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Flip</span>
          </button>
        </div>
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2">
        <span className="block text-xs font-semibold text-[var(--text)]">
          Output Size
        </span>
        <div className="grid grid-cols-3 gap-2">
          {[512, 256, 128].map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => setSizePreset(sz)}
              className={`rounded-lg py-1.5 text-xs font-mono-num border cursor-pointer ${
                sizePreset === sz
                  ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
              }`}
            >
              {sz}px
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
        <button
          type="button"
          disabled={!renderedBlob || processing || exporting}
          onClick={() => void handleDownload('png')}
          className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Download PNG</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!renderedBlob || processing || exporting}
            onClick={() => void handleDownload('webp')}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            Download WebP
          </button>
          <button
            type="button"
            disabled={!renderedBlob || processing}
            onClick={() => void handleSaveToLibrary()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>

        {renderedBlob && sourceFile && (
          <button
            type="button"
            onClick={() => {
              const file = new File([renderedBlob], `${sourceFile.name.replace(/\.[^.]+$/, '')}-sticker.png`, {
                type: 'image/png',
              });
              setHandoff([file], 'sticker-editor');
              navigate('/tools/sticker-editor');
            }}
            className="w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-transparent text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open in Sticker Editor</span>
          </button>
        )}

        {batch.length > 0 && (
          <button
            type="button"
            onClick={handleReset}
            className="w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--danger)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear batch</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <ToolWorkspace
      tool={tool}
      hasFile={Boolean(sourceFile || batch.length > 0)}
      onReset={handleReset}
      errorMessage={errorMsg}
      onRetry={() => sourceFile && void runCutout(sourceFile, tolerance)}
      statusMessage={
        processing
          ? `Removing background... ${elapsedSec}s`
          : renderedBlob
            ? `Sticker ready · ${sizePreset}×${sizePreset} · ${formatBytes(renderedBlob.size)}`
            : 'Upload PNG, JPG, or WEBP to start'
      }
      progress={
        processing
          ? {
              mode: 'indeterminate',
              label: `Removing background… ${elapsedSec} s`,
              onCancel: () => abortRef.current?.abort(),
            }
          : null
      }
      preview={previewNode}
      controls={controlsNode}
    />
  );
}
