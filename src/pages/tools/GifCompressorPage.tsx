import { CheckCircle2, Download, Heart, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { saveStickerToLibrary } from '../../db/stickerDb';
import { ClientApiError, runServerJob } from '../../lib/api';
import { downloadBlob, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes, truncateMiddle } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { TOOLS } from '../../types/tools';

const tool = TOOLS.find((t) => t.id === 'gif-compressor')!;

const LEVEL_LABELS: Record<number, string> = {
  1: 'Light (224 colors)',
  2: 'Balanced (160 colors)',
  3: 'Standard (112 colors)',
  4: 'Compact (72 colors · 15 fps)',
  5: 'Strong (44 colors · 12 fps)',
};

export function GifCompressorPage() {
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [gifFile, setGifFile] = useState<File | null>(null);
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  const [level, setLevel] = useState(3);
  const [maxWidth, setMaxWidth] = useState<string>('');

  const [jobState, setJobState] = useState<{ label: string; percent: number } | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    bytes: number;
    originalBytes: number;
    reduced: boolean;
    width: number;
    height: number;
    frames: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'gif-compressor')) {
      const f = handoff.files[0];
      clearHandoff();
      if (f) loadGif(f);
    }
  }, [handoff, clearHandoff]);

  const loadGif = (file: File) => {
    setGifFile(file);
    setErrorMsg(null);
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    const url = URL.createObjectURL(file);
    setOrigUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleCompress = async () => {
    if (!gifFile) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setErrorMsg(null);
    setJobState({ label: 'Uploading GIF...', percent: 5 });

    try {
      const fd = new FormData();
      fd.append('file', gifFile);
      fd.append('level', String(level));
      if (maxWidth.trim()) fd.append('maxWidth', maxWidth.trim());

      const { blob, meta } = await runServerJob('/api/v1/gif/compress', fd, {
        signal: ctrl.signal,
        onUploadProgress: (p) => {
          setJobState({
            label: `Uploading GIF... ${Math.round(p * 100)}%`,
            percent: Math.round(p * 35),
          });
        },
        onJobProgress: (status) => {
          setJobState({
            label:
              status.status === 'queued'
                ? 'Queued for optimization...'
                : 'Optimizing palette & dithering...',
            percent: 35 + Math.round((status.progress || 0) * 65),
          });
        },
      });

      verifyOutputBlob(blob, ['image/gif']);
      const url = URL.createObjectURL(blob);
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return {
          blob,
          url,
          bytes: meta.bytes,
          originalBytes: meta.originalBytes ?? gifFile.size,
          reduced: Boolean(meta.reduced),
          width: meta.width,
          height: meta.height,
          frames: meta.frames || 1,
        };
      });
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setJobState(null);
    }
  };

  const handleDownload = async () => {
    if (!result || !gifFile) return;
    const targetBlob = result.reduced ? result.blob : gifFile;
    const filename = `${gifFile.name.replace(/\.[^.]+$/, '')}-compressed.gif`;
    downloadBlob(targetBlob, filename);
    await recordDownload(filename, 'gif-compressor', targetBlob.size);
    pushToast('success', `Downloaded ${filename}`);
  };

  const handleSave = async () => {
    if (!result || !gifFile) return;
    await saveStickerToLibrary({
      name: `${gifFile.name.replace(/\.[^.]+$/, '')} compressed`,
      blob: result.blob,
      kind: 'animated',
      sourceTool: 'gif-compressor',
      width: result.width,
      height: result.height,
    });
    pushToast('success', 'Saved compressed GIF to My Stickers');
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setGifFile(null);
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setJobState(null);
    setErrorMsg(null);
  };

  const savedPct =
    result && result.originalBytes > 0
      ? Math.round(((result.originalBytes - result.bytes) / result.originalBytes) * 100)
      : 0;

  const previewNode = !gifFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="Animated GIF · up to 25 MB · 500 frames max"
      allowedKinds={['gif']}
      samples={[
        {
          label: 'Sample GIF animation',
          url: '/samples/bouncing-star.gif',
          filename: 'bouncing-star.gif',
        },
      ]}
      onFilesAccepted={(files) => loadGif(files[0])}
    />
  ) : (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-mono-num text-[var(--muted)]">
        <span>{truncateMiddle(gifFile.name, 30)}</span>
        <span>Original: {formatBytes(gifFile.size)}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--muted)]">
            Original ({formatBytes(gifFile.size)})
          </span>
          <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            {origUrl && (
              <img
                src={origUrl}
                alt="Original GIF"
                className="max-h-full max-w-full object-contain"
              />
            )}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--muted)]">
            Compressed {result ? `(${formatBytes(result.bytes)})` : ''}
          </span>
          <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            {result ? (
              <img
                src={result.url}
                alt="Compressed GIF"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-xs text-[var(--muted)] text-center px-4">
                {jobState ? 'Compressing GIF...' : 'Choose level and click Compress GIF'}
              </span>
            )}
          </div>
        </div>
      </div>

      {result && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
            result.reduced
              ? 'border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]'
              : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
          }`}
        >
          {result.reduced ? (
            <>
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Reduced from {formatBytes(result.originalBytes)} to {formatBytes(result.bytes)} ({savedPct}% smaller) · {result.width}×{result.height} · {result.frames} frames
              </span>
            </>
          ) : (
            <>
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Could not reduce this GIF further at level {level} ({formatBytes(result.bytes)} vs original {formatBytes(result.originalBytes)}). Try increasing the compression level or reducing width.
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Compression Level</span>
          <span className="font-mono-num text-[var(--muted)]">{level} / 5</span>
        </div>
        <input
          type="range"
          min={1}
          max={5}
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
        <p className="text-xs text-[var(--muted)]">{LEVEL_LABELS[level]}</p>
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2">
        <label
          htmlFor="compress-max-width"
          className="block text-xs font-semibold text-[var(--text)]"
        >
          Optional Max Width (px)
        </label>
        <input
          id="compress-max-width"
          type="number"
          min={64}
          max={800}
          placeholder="Keep original width"
          value={maxWidth}
          onChange={(e) => setMaxWidth(e.target.value)}
          className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)]"
        />
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
        <button
          type="button"
          disabled={!gifFile || Boolean(jobState)}
          onClick={() => void handleCompress()}
          className="w-full inline-flex h-11 items-center justify-center rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          {jobState ? 'Compressing...' : 'Compress GIF'}
        </button>

        {result && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-2)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{result.reduced ? 'Download' : 'Original'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <ToolWorkspace
      tool={tool}
      hasFile={Boolean(gifFile)}
      onReset={handleReset}
      errorMessage={errorMsg}
      onRetry={() => void handleCompress()}
      statusMessage={
        jobState
          ? jobState.label
          : result
            ? result.reduced
              ? `Saved ${savedPct}% (${formatBytes(result.bytes)})`
              : 'Already near minimum size at current settings'
            : 'Upload a GIF to compare compressed output'
      }
      progress={
        jobState
          ? {
              mode: 'determinate',
              percent: jobState.percent,
              label: jobState.label,
              onCancel: () => abortRef.current?.abort(),
            }
          : null
      }
      preview={previewNode}
      controls={controlsNode}
    />
  );
}
