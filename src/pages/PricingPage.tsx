import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchServerLimits } from '../lib/api';
import { formatBytes } from '../lib/validation';
import { DEFAULT_LIMITS, type LimitsInfo } from '../types/tools';

export function PricingPage() {
  const [limits, setLimits] = useState<LimitsInfo>(DEFAULT_LIMITS);

  useEffect(() => {
    void fetchServerLimits().then(setLimits);
  }, []);

  const comparisonRows = [
    {
      label: 'Image upload limit',
      free: formatBytes(limits.maxImageBytes),
      pro: 'Planned (50 MB)',
      team: 'Planned (100 MB)',
    },
    {
      label: 'GIF upload & frame cap',
      free: `${formatBytes(limits.maxGifBytes)} · ${limits.maxGifFrames} frames`,
      pro: 'Planned (100 MB · 1,500 frames)',
      team: 'Planned (250 MB · 3,000 frames)',
    },
    {
      label: 'Video to GIF clip limit',
      free: `${formatBytes(limits.maxVideoBytes)} · ${limits.maxClipSeconds}s max`,
      pro: 'Planned (500 MB · 45s)',
      team: 'Planned (1 GB · 90s)',
    },
    {
      label: 'Output GIF width & FPS',
      free: `Up to ${limits.maxOutputGifWidth}px · ${limits.maxFps} fps`,
      pro: 'Planned (1280px · 60 fps)',
      team: 'Planned (1920px · 60 fps)',
    },
    {
      label: 'Sticker Library storage',
      free: 'Local browser (IndexedDB)',
      pro: 'Planned (Opt-in cloud sync)',
      team: 'Planned (Shared team vault)',
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-14 md:px-8">
      <div className="mx-auto max-w-2xl text-center mb-12">
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[var(--text)]">
          Simple, honest limits
        </h1>
        <p className="mt-3 text-base text-[var(--muted)]">
          Every limit below comes directly from the active server configuration. Paid tiers are planned and disabled until billing is added.
        </p>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3 mb-14">
        {/* Free (Active) */}
        <div className="flex flex-col justify-between rounded-2xl border-2 border-[var(--brand-2)] bg-[var(--surface)] p-7 shadow-[var(--shadow-card)]">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[var(--text)]">Free</h2>
              <span className="text-xs font-semibold text-[var(--success)]">Active now</span>
            </div>
            <div className="mt-4 font-display text-4xl font-extrabold text-[var(--text)]">
              $0
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Full access to all seven browser and FFmpeg tools with no account required.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-[var(--text)]">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[var(--success)]" aria-hidden="true" />
                <span>All 7 sticker & GIF tools</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[var(--success)]" aria-hidden="true" />
                <span>No watermarks on exports</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[var(--success)]" aria-hidden="true" />
                <span>Local IndexedDB library & packs</span>
              </li>
            </ul>
          </div>

          <Link
            to="/tools"
            className="mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] hover:opacity-95 transition-opacity"
          >
            Start for free
          </Link>
        </div>

        {/* Pro (Planned) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 opacity-80">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[var(--text)]">Pro</h2>
              <span className="text-xs font-medium text-[var(--muted)]">Planned</span>
            </div>
            <div className="mt-4 font-display text-4xl font-extrabold text-[var(--text)]">
              —
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Higher video duration caps, larger batch queues, and optional encrypted cloud sync.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-[var(--muted)]">
              <li>Up to 45 s video clips</li>
              <li>1,500 GIF frames</li>
              <li>Optional cloud sticker sync</li>
            </ul>
          </div>

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-semibold text-[var(--muted)] cursor-not-allowed"
          >
            Not available yet
          </button>
        </div>

        {/* Team (Planned) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 opacity-80">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[var(--text)]">Team</h2>
              <span className="text-xs font-medium text-[var(--muted)]">Planned</span>
            </div>
            <div className="mt-4 font-display text-4xl font-extrabold text-[var(--text)]">
              —
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Shared brand sticker packs and priority concurrent FFmpeg worker queues.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-[var(--muted)]">
              <li>Shared team sticker vault</li>
              <li>Priority job concurrency</li>
              <li>Team pack management</li>
            </ul>
          </div>

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-sm font-semibold text-[var(--muted)] cursor-not-allowed"
          >
            Not available yet
          </button>
        </div>
      </div>

      {/* Comparison Matrix */}
      <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
            <tr>
              <th className="px-6 py-4 font-semibold">Limit / Capability</th>
              <th className="px-6 py-4 font-semibold text-[var(--text)]">Free (Live)</th>
              <th className="px-6 py-4 font-semibold">Pro</th>
              <th className="px-6 py-4 font-semibold">Team</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {comparisonRows.map((row) => (
              <tr key={row.label}>
                <td className="px-6 py-4 font-medium text-[var(--text)]">{row.label}</td>
                <td className="px-6 py-4 font-mono-num text-xs text-[var(--text)]">
                  {row.free}
                </td>
                <td className="px-6 py-4 font-mono-num text-xs text-[var(--muted)]">
                  {row.pro}
                </td>
                <td className="px-6 py-4 font-mono-num text-xs text-[var(--muted)]">
                  {row.team}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
