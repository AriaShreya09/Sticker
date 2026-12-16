import { AlertCircle, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { validateBrowserFile, type DetectedKind } from '../../lib/validation';
import { fetchSampleAsFile } from '../../lib/download';

export interface SampleOption {
  label: string;
  url: string;
  filename: string;
}

interface DropzoneProps {
  acceptAttr: string;
  formatsLabel: string;
  allowedKinds?: DetectedKind[];
  multiple?: boolean;
  disabled?: boolean;
  samples?: SampleOption[];
  onFilesAccepted: (files: File[], detectedKinds: DetectedKind[]) => void;
  compact?: boolean;
}

export function Dropzone({
  acceptAttr,
  formatsLabel,
  allowedKinds,
  multiple = false,
  disabled = false,
  samples,
  onFilesAccepted,
  compact = false,
}: DropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setError(null);

    if (!multiple && arr.length > 1) {
      setError('This tool handles one file at a time. Using the first file.');
    }

    const targets = multiple ? arr : [arr[0]];
    const validFiles: File[] = [];
    const validKinds: DetectedKind[] = [];

    for (const f of targets) {
      const res = await validateBrowserFile(f, allowedKinds);
      if (!res.ok || !res.kind) {
        setError(res.errorMessage || 'Unsupported file.');
        return;
      }
      validFiles.push(f);
      validKinds.push(res.kind);
    }

    if (validFiles.length > 0) {
      onFilesAccepted(validFiles, validKinds);
    }
  };

  useEffect(() => {
    if (disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        void handleFiles(items);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleSampleClick = async (sample: SampleOption) => {
    if (disabled || loadingSample) return;
    setLoadingSample(sample.filename);
    setError(null);
    try {
      const f = await fetchSampleAsFile(sample.url, sample.filename);
      await handleFiles([f]);
    } catch {
      setError('Could not load the sample file. Please try uploading a file instead.');
    } finally {
      setLoadingSample(null);
    }
  };

  return (
    <div className="w-full">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!disabled && e.dataTransfer.files) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`relative rounded-3xl border-2 border-dashed transition-all duration-150 ${
          compact ? 'p-6 md:p-8' : 'p-8 md:p-12'
        } ${
          error
            ? 'border-[var(--danger)] bg-[var(--surface)]'
            : dragOver
              ? 'border-[var(--brand-2)] bg-[rgba(124,58,237,0.12)]'
              : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand-2)]'
        } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={acceptAttr}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) {
              void handleFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div className="flex flex-col items-center text-center">
          <div
            className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--brand-2)] transition-transform ${
              dragOver ? 'scale-110' : ''
            }`}
          >
            <Upload className="w-6 h-6" aria-hidden="true" />
          </div>

          <p className="font-display text-lg font-semibold text-[var(--text)]">
            {dragOver ? 'Drop to load file' : 'Drag & drop your file here'}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={disabled}
              className="inline-flex h-11 items-center justify-center rounded-xl px-6 text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              Browse Files
            </button>
          </div>

          <p className="mt-4 text-xs font-mono-num text-[var(--muted)]">
            {formatsLabel}
          </p>
        </div>
      </div>

      {samples && samples.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]">
          <span className="w-full text-center sm:w-auto">Try a sample:</span>
          {samples.map((s) => (
            <button
              key={s.filename}
              type="button"
              disabled={disabled || loadingSample !== null}
              onClick={() => void handleSampleClick(s)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-medium text-[var(--text)] hover:border-[var(--brand-2)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {loadingSample === s.filename ? 'Loading...' : s.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
