import { Link } from 'react-router-dom';
import { TOOLS } from '../../types/tools';
import { BrandLogoMark } from '../ui/ToolIcon';

export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto max-w-[1200px] px-4 py-12 md:px-8">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-[var(--text)]"
            >
              <BrandLogoMark className="w-6 h-6" />
              <span>StickerVault</span>
            </Link>
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Extract Anything. Create Everything. Browser-first sticker and GIF processing
              with temporary server jobs for video and automated cutouts.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">Sticker Tools</h3>
            <ul className="space-y-2 text-sm text-[var(--muted)]">
              {TOOLS.slice(0, 4).map((t) => (
                <li key={t.id}>
                  <Link to={t.route} className="hover:text-[var(--text)] transition-colors">
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">GIF & Editing</h3>
            <ul className="space-y-2 text-sm text-[var(--muted)]">
              {TOOLS.slice(4).map((t) => (
                <li key={t.id}>
                  <Link to={t.route} className="hover:text-[var(--text)] transition-colors">
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">Workspace</h3>
            <ul className="space-y-2 text-sm text-[var(--muted)]">
              <li>
                <Link to="/tools" className="hover:text-[var(--text)] transition-colors">
                  All Tools
                </Link>
              </li>
              <li>
                <Link to="/my-stickers" className="hover:text-[var(--text)] transition-colors">
                  My Stickers
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-[var(--text)] transition-colors">
                  Limits & Plans
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--muted)]">
          <span>StickerVault · Local IndexedDB storage · Temp uploads deleted after download</span>
          <span>© {new Date().getFullYear()} StickerVault</span>
        </div>
      </div>
    </footer>
  );
}
