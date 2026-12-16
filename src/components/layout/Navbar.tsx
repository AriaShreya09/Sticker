import { ChevronDown, Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { TOOLS } from '../../types/tools';
import { BrandLogoMark, ToolIcon } from '../ui/ToolIcon';

export function Navbar() {
  const { pathname } = useLocation();
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setToolsOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsOpen(false);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const isActive = (path: string) =>
    path === '/' ? pathname === '/' : pathname.startsWith(path);

  return (
    <header
      className="sticky top-0 z-40 border-b border-[var(--border)] backdrop-blur-md"
      style={{
        backgroundColor:
          theme === 'dark' ? 'rgba(16, 16, 20, 0.82)' : 'rgba(250, 250, 252, 0.86)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-4 md:px-8">
        {/* Zone 1: Brand */}
        <Link
          to="/"
          className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0"
        >
          <BrandLogoMark className="w-7 h-7 shrink-0" />
          <span>StickerVault</span>
        </Link>

        {/* Zone 2: Navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          <Link
            to="/"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
              pathname === '/'
                ? 'text-[var(--text)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Home
            {pathname === '/' && (
              <span className="absolute inset-x-0 -bottom-[21px] h-0.5 brand-gradient-bg" />
            )}
          </Link>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setToolsOpen((o) => !o)}
              aria-expanded={toolsOpen}
              aria-haspopup="true"
              className={`relative flex items-center gap-1 py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive('/tools')
                  ? 'text-[var(--text)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <span>Explore Tools</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${toolsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
              {isActive('/tools') && (
                <span className="absolute inset-x-0 -bottom-[21px] h-0.5 brand-gradient-bg" />
              )}
            </button>

            {toolsOpen && (
              <div
                className="absolute left-1/2 -translate-x-1/2 top-full mt-4 w-[540px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl"
                role="menu"
              >
                <div className="mb-3 flex items-center justify-between px-2">
                  <span className="text-xs font-medium text-[var(--muted)]">
                    Seven processing tools
                  </span>
                  <Link
                    to="/tools"
                    className="text-xs font-semibold text-[var(--brand-2)] hover:underline whitespace-nowrap"
                  >
                    View all tools
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {TOOLS.map((tool) => (
                    <Link
                      key={tool.id}
                      to={tool.route}
                      role="menuitem"
                      className="flex items-start gap-3 rounded-xl p-2.5 transition-colors hover:bg-[var(--surface-2)]"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--brand-2)]">
                        <ToolIcon id={tool.id} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text)] truncate">
                          {tool.name}
                        </div>
                        <div className="text-xs text-[var(--muted)] line-clamp-1">
                          {tool.executionLabel}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <Link
            to="/my-stickers"
            aria-current={isActive('/my-stickers') ? 'page' : undefined}
            className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
              isActive('/my-stickers')
                ? 'text-[var(--text)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            My Stickers
            {isActive('/my-stickers') && (
              <span className="absolute inset-x-0 -bottom-[21px] h-0.5 brand-gradient-bg" />
            )}
          </Link>

          <Link
            to="/pricing"
            aria-current={isActive('/pricing') ? 'page' : undefined}
            className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
              isActive('/pricing')
                ? 'text-[var(--text)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Pricing
            {isActive('/pricing') && (
              <span className="absolute inset-x-0 -bottom-[21px] h-0.5 brand-gradient-bg" />
            )}
          </Link>
        </nav>

        {/* Zone 3: Theme toggle + Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <Link
            to="/tools/sticker-editor"
            className="hidden sm:inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
          >
            Open Editor
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="md:hidden flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="ml-auto flex h-full w-full max-w-xs flex-col border-l border-[var(--border)] bg-[var(--bg)] p-6 overflow-y-auto">
            <div className="flex items-center justify-between pb-6 border-b border-[var(--border)]">
              <span className="font-display text-lg font-bold text-[var(--text)]">
                StickerVault
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <Link
                to="/"
                className="rounded-xl px-3 py-3 text-base font-medium text-[var(--text)] hover:bg-[var(--surface)]"
              >
                Home
              </Link>
              <Link
                to="/tools"
                className="rounded-xl px-3 py-3 text-base font-medium text-[var(--text)] hover:bg-[var(--surface)]"
              >
                All Tools
              </Link>
              <Link
                to="/my-stickers"
                className="rounded-xl px-3 py-3 text-base font-medium text-[var(--text)] hover:bg-[var(--surface)]"
              >
                My Stickers
              </Link>
              <Link
                to="/pricing"
                className="rounded-xl px-3 py-3 text-base font-medium text-[var(--text)] hover:bg-[var(--surface)]"
              >
                Pricing
              </Link>
            </div>

            <div className="mt-6 pt-6 border-t border-[var(--border)]">
              <div className="mb-3 text-xs font-medium text-[var(--muted)]">Tools</div>
              <div className="flex flex-col gap-1">
                {TOOLS.map((tool) => (
                  <Link
                    key={tool.id}
                    to={tool.route}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[var(--text)] hover:bg-[var(--surface)]"
                  >
                    <ToolIcon id={tool.id} className="w-4 h-4 text-[var(--brand-2)]" />
                    <span>{tool.name}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
