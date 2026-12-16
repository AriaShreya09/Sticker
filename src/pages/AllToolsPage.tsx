import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dropzone } from '../components/ui/Dropzone';
import { ToolIcon } from '../components/ui/ToolIcon';
import { getSuggestedToolsForKind, type DetectedKind } from '../lib/validation';
import { useAppStore } from '../store/useAppStore';
import { TOOLS, type ToolCategory } from '../types/tools';

const CATEGORIES: Array<{ id: 'all' | ToolCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'images', label: 'Images' },
  { id: 'gif', label: 'GIF' },
  { id: 'video', label: 'Video' },
  { id: 'editing', label: 'Editing' },
];

export function AllToolsPage() {
  const [filter, setFilter] = useState<'all' | ToolCategory>('all');
  const navigate = useNavigate();
  const setHandoff = useAppStore((s) => s.setHandoff);

  const visible =
    filter === 'all' ? TOOLS : TOOLS.filter((t) => t.category === filter);

  const handleQuickDrop = (files: File[], kinds: DetectedKind[]) => {
    const suggested = getSuggestedToolsForKind(kinds[0]);
    if (suggested.length > 0) {
      setHandoff(files, suggested[0].id);
      navigate(suggested[0].route);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 md:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[var(--text)]">
            All Tools
          </h1>
          <p className="mt-2 text-base text-[var(--muted)]">
            Pick a workspace or drop a file below to launch the matching tool automatically.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
        >
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === c.id
                  ? 'brand-gradient-bg text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((tool) => (
          <Link
            key={tool.id}
            to={tool.route}
            className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-2)]/60 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-hover)]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--brand-2)]">
                  <ToolIcon id={tool.id} className="w-6 h-6" />
                </div>
                <span className="text-xs font-mono-num text-[var(--muted)]">
                  {tool.accepts.map((a) => a.toUpperCase()).join(' · ')}
                </span>
              </div>

              <h2 className="font-display text-xl font-semibold text-[var(--text)]">
                {tool.name}
              </h2>
              <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                {tool.longDesc}
              </p>
            </div>

            <div className="mt-6 pt-4 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--muted)]">
              <span>{tool.executionLabel} · Max {tool.maxSizeLabel}</span>
              <ArrowRight
                className="w-4 h-4 text-[var(--muted)] group-hover:translate-x-1 group-hover:text-[var(--brand-2)] transition-all"
                aria-hidden="true"
              />
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-14">
        <h2 className="font-display text-xl font-semibold text-[var(--text)] mb-4">
          Not sure where to start? Drop a file
        </h2>
        <Dropzone
          compact
          acceptAttr="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
          formatsLabel="PNG · JPG · WEBP · GIF · MP4 · WEBM"
          onFilesAccepted={handleQuickDrop}
        />
      </div>
    </div>
  );
}
