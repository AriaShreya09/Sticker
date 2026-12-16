import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ToolDefinition } from '../../types/tools';

interface ToolWorkspaceProps {
  tool: ToolDefinition;
  statusMessage?: string;
  errorMessage?: string | null;
  onRetry?: () => void;
  onReset?: () => void;
  hasFile?: boolean;
  progress?: {
    mode: 'determinate' | 'indeterminate';
    percent?: number;
    label: string;
    onCancel?: () => void;
  } | null;
  preview: ReactNode;
  controls: ReactNode;
}

export function ToolWorkspace({
  tool,
  statusMessage,
  errorMessage,
  onRetry,
  onReset,
  hasFile = false,
  progress,
  preview,
  controls,
}: ToolWorkspaceProps) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 md:px-8">
      {/* Workspace Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--muted)] mb-1.5">
            <Link
              to="/tools"
              className="inline-flex items-center gap-1 hover:text-[var(--text)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tools</span>
            </Link>
            <span aria-hidden="true">/</span>
            <span>{tool.executionLabel}</span>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)]">
            {tool.name}
          </h1>
        </div>

        {hasFile && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Start over</span>
          </button>
        )}
      </div>

      {/* Progress Banner */}
      {progress && (
        <div className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-4 mb-2">
            <span className="text-sm font-medium text-[var(--text)]">
              {progress.label}
            </span>
            <div className="flex items-center gap-3">
              {progress.mode === 'determinate' && progress.percent !== undefined && (
                <span className="text-xs font-mono-num text-[var(--muted)]">
                  {Math.round(progress.percent)}%
                </span>
              )}
              {progress.onCancel && (
                <button
                  type="button"
                  onClick={progress.onCancel}
                  className="text-xs font-medium text-[var(--danger)] hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              progress.mode === 'determinate' ? Math.round(progress.percent ?? 0) : undefined
            }
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
          >
            <div
              className={`h-full rounded-full brand-gradient-bg transition-all duration-150 ${
                progress.mode === 'indeterminate' ? 'w-1/2 animate-pulse' : ''
              }`}
              style={
                progress.mode === 'determinate'
                  ? { width: `${Math.max(4, Math.min(100, progress.percent ?? 0))}%` }
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl border border-[var(--danger)]/40 bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {/* Main Two-Pane Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <section
          aria-label="Preview workspace"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-6 min-w-0"
        >
          {preview}
        </section>

        <aside
          aria-label="Tool settings"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:sticky lg:top-24"
        >
          {controls}
        </aside>
      </div>

      {/* Live status line */}
      <div
        aria-live="polite"
        className="mt-4 text-xs text-[var(--muted)] font-mono-num min-h-4"
      >
        {statusMessage}
      </div>
    </div>
  );
}
