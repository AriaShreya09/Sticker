import { CheckCircle2, Download, Heart, Sticker } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BeforeAfterSlider } from '../../components/ui/BeforeAfterSlider';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { saveStickerToLibrary } from '../../db/stickerDb';
import { ClientApiError, removeBackgroundApi } from '../../lib/api';
import { downloadBlob, getBlobImageDimensions, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes, truncateMiddle } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { TOOLS } from '../../types/tools';

const tool = TOOLS.find((t) => t.id === 'background-remover')!;

export function BackgroundRemoverPage() {
  const navigate = useNavigate();
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const setHandoff = useAppStore((s) => s.setHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterBlob, setAfterBlob] = useState<Blob | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);

  const [tolerance, setTolerance] = useState(38);
  const [feather, setFeather] = useState(12);
  const [trim, setTrim] = useState(false);
  const [previewBg, setPreviewBg] = useState<'checker' | 'white' | 'dark'>('checker');

  const [processing, setProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'background-remover')) {
      const f = handoff.files[0];
      clearHandoff();
      if (f) void loadFile(f);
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

  const processFile = async (
    file: File,
    opts: { tolerance: number; feather: number; trim: boolean },
  ) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProcessing(true);
    setErrorMsg(null);

    try {
      const out = await removeBackgroundApi(file, opts, undefined, ctrl.signal);
      verifyOutputBlob(out, ['image/png']);
      const d = await getBlobImageDimensions(out);
      setDims(d);
      setAfterBlob(out);
      const url = URL.createObjectURL(out);
      setAfterUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Background removal failed.');
    } finally {
      setProcessing(false);
    }
  };

  const loadFile = async (file: File) => {
    setSourceFile(file);
    const bUrl = URL.createObjectURL(file);
    setBeforeUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bUrl;
    });
    setAfterBlob(null);
    await processFile(file, { tolerance, feather, trim });
  };

  const handleDownload = async () => {
    if (!afterBlob || !sourceFile) return;
    const filename = `${sourceFile.name.replace(/\.[^.]+$/, '')}-nobg.png`;
    downloadBlob(afterBlob, filename);
    await recordDownload(filename, 'background-remover', afterBlob.size);
    pushToast('success', `Downloaded ${filename}`);
  };

  const handleSave = async () => {
    if (!afterBlob || !sourceFile) return;
    await saveStickerToLibrary({
      name: `${sourceFile.name.replace(/\.[^.]+$/, '')} cutout`,
      blob: afterBlob,
      kind: 'static',
      sourceTool: 'background-remover',
      width: dims?.width,
      height: dims?.height,
    });
    pushToast('success', 'Saved cutout to My Stickers');
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setSourceFile(null);
    setAfterBlob(null);
    setDims(null);
    setErrorMsg(null);
    setProcessing(false);
  };

  const previewNode = !sourceFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="PNG, JPG, or WEBP · up to 10 MB"
      allowedKinds={['png', 'jpg', 'webp']}
      samples={[
        {
          label: 'Sample PNG mascot',
          url: '/samples/mascot-portrait.png',
          filename: 'mascot-portrait.png',
        },
      ]}
      onFilesAccepted={(files) => void loadFile(files[0])}
    />
  ) : (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-mono-num text-[var(--muted)]">
          {truncateMiddle(sourceFile.name, 28)}
          {dims ? ` · ${dims.width}×${dims.height}` : ''}
          {afterBlob ? ` · ${formatBytes(afterBlob.size)}` : ''}
        </span>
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

      {beforeUrl && afterUrl ? (
        <BeforeAfterSlider
          beforeSrc={beforeUrl}
          afterSrc={afterUrl}
          afterBgClass={
            previewBg === 'checker'
              ? 'checker'
              : previewBg === 'white'
                ? 'bg-white'
                : 'bg-[#0b0b0e]'
          }
        />
      ) : (
        <div className="flex min-h-[380px] items-center justify-center rounded-2xl border border-[var(--border)] checker">
          <span className="text-sm text-[var(--muted)]">
            {processing ? 'Removing background...' : 'Waiting...'}
          </span>
        </div>
      )}

      {afterBlob && dims && (
        <div className="flex items-center gap-2 text-xs text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Cutout verified · {dims.width}×{dims.height} transparent PNG · {formatBytes(afterBlob.size)}
          </span>
        </div>
      )}
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Color Tolerance</span>
          <span className="font-mono-num text-[var(--muted)]">{tolerance}</span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          value={tolerance}
          onChange={(e) => setTolerance(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />

        <div className="flex justify-between text-xs pt-2">
          <span className="font-semibold text-[var(--text)]">Edge Feathering</span>
          <span className="font-mono-num text-[var(--muted)]">{feather}</span>
        </div>
        <input
          type="range"
          min={0}
          max={25}
          value={feather}
          onChange={(e) => setFeather(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />

        <label className="flex items-center gap-2.5 pt-2 text-xs text-[var(--text)] cursor-pointer">
          <input
            type="checkbox"
            checked={trim}
            onChange={(e) => setTrim(e.target.checked)}
          />
          <span>Trim empty transparent space</span>
        </label>

        {sourceFile && (
          <button
            type="button"
            disabled={processing}
            onClick={() => void processFile(sourceFile, { tolerance, feather, trim })}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
          >
            Apply settings
          </button>
        )}
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
        <button
          type="button"
          disabled={!afterBlob || processing}
          onClick={() => void handleDownload()}
          className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Download PNG</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!afterBlob || processing}
            onClick={() => void handleSave()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save</span>
          </button>
          <button
            type="button"
            disabled={!afterBlob || !sourceFile}
            onClick={() => {
              if (!afterBlob || !sourceFile) return;
              const f = new File([afterBlob], sourceFile.name, { type: 'image/png' });
              setHandoff([f], 'image-to-sticker');
              navigate('/tools/image-to-sticker');
            }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] disabled:opacity-40 cursor-pointer"
          >
            <Sticker className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add outline</span>
          </button>
        </div>
      </div>

      <p className="text-xs text-[var(--muted)] leading-relaxed">
        Tricky background? Adjust tolerance and feathering, or use a photo with stronger contrast between subject and backdrop.
      </p>
    </div>
  );

  return (
    <ToolWorkspace
      tool={tool}
      hasFile={Boolean(sourceFile)}
      onReset={handleReset}
      errorMessage={errorMsg}
      onRetry={() => sourceFile && void processFile(sourceFile, { tolerance, feather, trim })}
      statusMessage={
        processing
          ? `Removing background… ${elapsedSec} s`
          : afterBlob
            ? `Cutout ready · ${formatBytes(afterBlob.size)}`
            : 'Upload an image to isolate the subject'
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
