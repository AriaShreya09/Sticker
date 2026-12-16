import { AlertTriangle, CheckCircle2, Download, Heart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { saveStickerToLibrary } from '../../db/stickerDb';
import { ClientApiError, runServerJob } from '../../lib/api';
import { downloadBlob, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes, truncateMiddle } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { TOOLS } from '../../types/tools';

const tool = TOOLS.find((t) => t.id === 'gif-to-sticker')!;

export function GifToStickerPage() {
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [gifFile, setGifFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [format, setFormat] = useState<'webp' | 'apng' | 'gif'>('webp');
  const [outline, setOutline] = useState(6);
  const [outlineColor, setOutlineColor] = useState('#ffffff');
  const [tolerance, setTolerance] = useState(38);
  const [maxFrames, setMaxFrames] = useState(120);

  const [jobState, setJobState] = useState<{ label: string; percent: number } | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frames: number;
    filename: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'gif-to-sticker')) {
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
    setSourceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleProcess = async () => {
    if (!gifFile) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setErrorMsg(null);
    setJobState({ label: 'Uploading GIF...', percent: 4 });

    try {
      const fd = new FormData();
      fd.append('file', gifFile);
      fd.append('format', format);
      fd.append('outline', String(outline));
      fd.append('outlineColor', outlineColor);
      fd.append('tolerance', String(tolerance));
      fd.append('maxFrames', String(maxFrames));

      const { blob, meta } = await runServerJob('/api/v1/gif/to-sticker', fd, {
        signal: ctrl.signal,
        onUploadProgress: (p) => {
          setJobState({
            label: `Uploading GIF... ${Math.round(p * 100)}%`,
            percent: Math.round(p * 25),
          });
        },
        onJobProgress: (status) => {
          setJobState({
            label:
              status.status === 'queued'
                ? 'Queued for frame cutout...'
                : 'Cutting frames & assembling animated sticker...',
            percent: 25 + Math.round((status.progress || 0) * 75),
          });
        },
      });

      verifyOutputBlob(blob, ['image/']);
      const url = URL.createObjectURL(blob);
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return {
          blob,
          url,
          width: meta.width,
          height: meta.height,
          frames: meta.frames || 1,
          filename: meta.filename,
        };
      });
      pushToast('success', `Animated sticker ready (${formatBytes(blob.size)})`);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Could not convert GIF.');
    } finally {
      setJobState(null);
    }
  };

  const handleDownload = async () => {
    if (!result || !gifFile) return;
    const base = gifFile.name.replace(/\.[^.]+$/, '');
    const ext = format === 'apng' ? 'apng.png' : format;
    const name = `${base}-sticker.${ext}`;
    downloadBlob(result.blob, name);
    await recordDownload(name, 'gif-to-sticker', result.blob.size);
    pushToast('success', `Downloaded ${name}`);
  };

  const handleSave = async () => {
    if (!result || !gifFile) return;
    await saveStickerToLibrary({
      name: `${gifFile.name.replace(/\.[^.]+$/, '')} animated sticker`,
      blob: result.blob,
      kind: 'animated',
      sourceTool: 'gif-to-sticker',
      width: result.width,
      height: result.height,
    });
    pushToast('success', 'Saved animated sticker to My Stickers');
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

  const previewNode = !gifFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="Animated GIF · up to 25 MB · outputs transparent Animated WebP or APNG"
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
        <span>{formatBytes(gifFile.size)}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--muted)]">Original GIF</span>
          <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            {sourceUrl && (
              <img
                src={sourceUrl}
                alt="Original GIF input"
                className="max-h-full max-w-full object-contain"
              />
            )}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--muted)]">
            Transparent Animated Output
          </span>
          <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--border)] checker p-4">
            {result ? (
              <img
                src={result.url}
                alt="Animated transparent sticker output"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-xs text-[var(--muted)] text-center px-4">
                {jobState ? 'Processing frames...' : 'Click Process to strip background & outline'}
              </span>
            )}
          </div>
        </div>
      </div>

      {result && (
        <div className="flex items-center gap-2 text-xs text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Ready · {format.toUpperCase()} · {result.width}×{result.height} · {result.frames} frames · {formatBytes(result.blob.size)}
          </span>
        </div>
      )}

      <p className="text-xs text-[var(--muted)]">
        Each frame is processed individually, so complex moving backgrounds may leave subtle edge flicker.
      </p>
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-[var(--text)]">
          Output Format
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'webp', label: 'WebP' },
              { id: 'apng', label: 'APNG' },
              { id: 'gif', label: 'GIF' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={`rounded-lg py-2 text-xs font-semibold border cursor-pointer ${
                format === f.id
                  ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {format === 'gif' && (
          <div className="flex items-start gap-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-xs text-[var(--warning)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              GIF supports only 1-bit transparency; edges may look jagged. WebP or APNG is recommended.
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-3">
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Outline Thickness</span>
          <span className="font-mono-num text-[var(--muted)]">{outline} px</span>
        </div>
        <input
          type="range"
          min={0}
          max={16}
          value={outline}
          onChange={(e) => setOutline(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
        <div className="flex items-center gap-2">
          {['#ffffff', '#14141a', '#a855f7', '#f59e0b'].map((hex) => (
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
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Cutout Tolerance</span>
          <span className="font-mono-num text-[var(--muted)]">{tolerance}</span>
        </div>
        <input
          type="range"
          min={12}
          max={90}
          value={tolerance}
          onChange={(e) => setTolerance(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />

        <div className="flex justify-between text-xs pt-1">
          <span className="font-semibold text-[var(--text)]">Max Frames Cap</span>
          <span className="font-mono-num text-[var(--muted)]">{maxFrames}</span>
        </div>
        <input
          type="range"
          min={10}
          max={300}
          step={10}
          value={maxFrames}
          onChange={(e) => setMaxFrames(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
        <button
          type="button"
          disabled={!gifFile || Boolean(jobState)}
          onClick={() => void handleProcess()}
          className="w-full inline-flex h-11 items-center justify-center rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          {jobState ? 'Processing...' : 'Create Animated Sticker'}
        </button>

        {result && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-2)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download</span>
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
      onRetry={() => void handleProcess()}
      statusMessage={
        jobState
          ? jobState.label
          : result
            ? `Animated sticker ready · ${formatBytes(result.blob.size)}`
            : 'Upload an animated GIF to turn it into a transparent sticker'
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
