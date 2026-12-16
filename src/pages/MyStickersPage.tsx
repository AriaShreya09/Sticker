import {
  Archive,
  Check,
  Download,
  FolderPlus,
  Heart,
  PenTool,
  Search,
  Sticker as StickerIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  clearAllLocalData,
  db,
  type DownloadRecord,
  type ProjectRecord,
  type StickerItem,
  type StickerPack,
} from '../db/stickerDb';
import { downloadBlob, recordDownload } from '../lib/download';
import { formatBytes } from '../lib/validation';
import { useAppStore } from '../store/useAppStore';
import { TOOLS } from '../types/tools';

type LibraryTab =
  | 'all'
  | 'favourites'
  | 'animated'
  | 'static'
  | 'packs'
  | 'recent'
  | 'history';

export function MyStickersPage() {
  const navigate = useNavigate();
  const setHandoff = useAppStore((s) => s.setHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<LibraryTab>('all');
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [history, setHistory] = useState<DownloadRecord[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [detailItem, setDetailItem] = useState<StickerItem | null>(null);
  const [detailName, setDetailName] = useState('');
  const [newPackName, setNewPackName] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const loadData = useCallback(async () => {
    const [sList, pList, projList, histList] = await Promise.all([
      db.stickers.orderBy('createdAt').reverse().toArray(),
      db.packs.orderBy('createdAt').reverse().toArray(),
      db.projects.orderBy('updatedAt').reverse().toArray(),
      db.history.orderBy('at').reverse().limit(100).toArray(),
    ]);
    setStickers(sList);
    setPacks(pList);
    setProjects(projList);
    setHistory(histList);

    const urls: Record<string, string> = {};
    for (const s of sList) {
      urls[s.id] = URL.createObjectURL(s.thumb || s.blob);
    }
    setThumbUrls((prev) => {
      Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredStickers = useMemo(() => {
    let list = stickers;
    if (tab === 'favourites') list = list.filter((s) => s.favourite);
    else if (tab === 'animated') list = list.filter((s) => s.kind === 'animated');
    else if (tab === 'static') list = list.filter((s) => s.kind === 'static');

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((s) => s.name.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.bytes - a.bytes;
      return b.createdAt - a.createdAt;
    });
  }, [stickers, tab, search, sortBy]);

  const totalUsedBytes = useMemo(
    () => stickers.reduce((acc, s) => acc + s.bytes, 0),
    [stickers],
  );

  const toggleFav = async (item: StickerItem) => {
    const next = !item.favourite;
    await db.stickers.update(item.id, { favourite: next });
    setStickers((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, favourite: next } : s)),
    );
    if (detailItem?.id === item.id) {
      setDetailItem({ ...item, favourite: next });
    }
  };

  const deleteStickerIds = async (ids: string[]) => {
    await db.stickers.bulkDelete(ids);
    setStickers((prev) => prev.filter((s) => !ids.includes(s.id)));
    setSelectedIds(new Set());
    setSelectMode(false);
    if (detailItem && ids.includes(detailItem.id)) setDetailItem(null);
    pushToast('info', `Deleted ${ids.length} sticker(s)`);
  };

  const downloadZipForItems = async (items: StickerItem[], zipFilename: string) => {
    if (items.length === 0) return;
    const entries = await Promise.all(
      items.map(async (s, i) => {
        const ext =
          s.mime === 'image/webp' ? 'webp' : s.mime === 'image/gif' ? 'gif' : 'png';
        const safe = s.name.replace(/[^a-zA-Z0-9_-]/g, '_');
        return {
          name: `${String(i + 1).padStart(2, '0')}_${safe}.${ext}`,
          buffer: await s.blob.arrayBuffer(),
        };
      }),
    );
    const worker = new Worker(new URL('../workers/zip.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.postMessage({ entries });
    worker.onmessage = (ev: MessageEvent<{ type: string; blob?: Blob }>) => {
      if (ev.data.type === 'done' && ev.data.blob) {
        downloadBlob(ev.data.blob, zipFilename);
        void recordDownload(zipFilename, 'sticker-editor', ev.data.blob.size);
        pushToast('success', `Exported ${items.length} sticker(s) as ZIP`);
      }
      worker.terminate();
    };
  };

  const createPack = async () => {
    const name = newPackName.trim();
    if (!name) return;
    const ids = selectedIds.size > 0 ? [...selectedIds] : [];
    const pack: StickerPack = {
      id: crypto.randomUUID(),
      name,
      stickerIds: ids,
      createdAt: Date.now(),
    };
    await db.packs.add(pack);
    setPacks((prev) => [pack, ...prev]);
    setNewPackName('');
    setSelectMode(false);
    setSelectedIds(new Set());
    setTab('packs');
    pushToast('success', `Created pack "${name}"`);
  };

  const addSelectedToPack = async (packId: string) => {
    const pack = packs.find((p) => p.id === packId);
    if (!pack || selectedIds.size === 0) return;
    const merged = Array.from(new Set([...pack.stickerIds, ...selectedIds]));
    await db.packs.update(packId, { stickerIds: merged });
    setPacks((prev) =>
      prev.map((p) => (p.id === packId ? { ...p, stickerIds: merged } : p)),
    );
    setSelectedIds(new Set());
    setSelectMode(false);
    pushToast('success', `Added stickers to "${pack.name}"`);
  };

  const handleClearAll = async () => {
    await clearAllLocalData();
    setStickers([]);
    setPacks([]);
    setProjects([]);
    setHistory([]);
    setConfirmClear(false);
    pushToast('info', 'All local library data cleared');
  };

  const isStickerGridTab =
    tab === 'all' || tab === 'favourites' || tab === 'animated' || tab === 'static';

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 md:px-8">
      {/* Header + Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
            My Stickers
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Saved locally in your browser via IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Search stickers..."
              aria-label="Search saved stickers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-52 rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm text-[var(--text)]"
            />
          </div>

          <select
            aria-label="Sort stickers"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'size')}
            className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)]"
          >
            <option value="newest">Newest</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setSelectMode((s) => !s);
              setSelectedIds(new Set());
            }}
            className={`h-10 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
              selectMode
                ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
            }`}
          >
            {selectMode ? 'Cancel select' : 'Select'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="mb-6 flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3"
      >
        {(
          [
            { id: 'all', label: `All (${stickers.length})` },
            {
              id: 'favourites',
              label: `Favourites (${stickers.filter((s) => s.favourite).length})`,
            },
            {
              id: 'animated',
              label: `Animated (${stickers.filter((s) => s.kind === 'animated').length})`,
            },
            {
              id: 'static',
              label: `Static (${stickers.filter((s) => s.kind === 'static').length})`,
            },
            { id: 'packs', label: `Packs (${packs.length})` },
            { id: 'recent', label: `Recent (${projects.length})` },
            { id: 'history', label: `History (${history.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'brand-gradient-bg text-white'
                : 'bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Multi-select action bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-2)]/50 bg-[var(--surface)] p-3.5">
          <span className="text-xs font-semibold text-[var(--text)]">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void downloadZipForItems(
                  stickers.filter((s) => selectedIds.has(s.id)),
                  'my-stickers.zip',
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white brand-gradient-bg cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download ZIP</span>
            </button>
            {packs.length > 0 && (
              <select
                aria-label="Add selected to pack"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) void addSelectedToPack(e.target.value);
                  e.target.value = '';
                }}
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="">Add to pack...</option>
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void deleteStickerIds([...selectedIds])}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--danger)]/40 px-3 text-xs font-semibold text-[var(--danger)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Sticker Grid */}
      {isStickerGridTab &&
        (filteredStickers.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-12 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--brand-2)]">
              <StickerIcon className="w-7 h-7" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-semibold text-[var(--text)]">
              No stickers here yet
            </h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Create a sticker or animated GIF in any tool and click Save to keep it here.
            </p>
            <Link
              to="/tools"
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white brand-gradient-bg"
            >
              Explore Tools
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filteredStickers.map((item) => {
              const isSel = selectedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`group relative rounded-2xl border bg-[var(--surface)] p-2.5 transition-all ${
                    isSel
                      ? 'border-[var(--brand-2)] ring-2 ring-[var(--brand-2)]/40'
                      : 'border-[var(--border)] hover:border-[var(--brand-2)]/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (selectMode) {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        });
                      } else {
                        setDetailItem(item);
                        setDetailName(item.name);
                      }
                    }}
                    className="block w-full aspect-square overflow-hidden rounded-xl checker cursor-pointer"
                  >
                    <img
                      src={thumbUrls[item.id]}
                      alt={item.name}
                      className="h-full w-full object-contain"
                    />
                  </button>

                  {selectMode ? (
                    <span
                      className={`pointer-events-none absolute top-4 right-4 flex h-6 w-6 items-center justify-center rounded-md border ${
                        isSel
                          ? 'border-[var(--brand-2)] brand-gradient-bg text-white'
                          : 'border-white/50 bg-black/50 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void toggleFav(item)}
                      aria-label={
                        item.favourite
                          ? `Remove ${item.name} from favourites`
                          : `Favourite ${item.name}`
                      }
                      className={`absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 transition-colors cursor-pointer ${
                        item.favourite
                          ? 'text-[var(--brand-3)]'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      <Heart
                        className="w-4 h-4"
                        fill={item.favourite ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  <div className="mt-2 px-1">
                    <div className="text-xs font-semibold text-[var(--text)] truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--muted)]">
                      {formatBytes(item.bytes)} · {item.width}×{item.height}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* Packs Tab */}
      {tab === 'packs' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <input
              type="text"
              placeholder="New pack name..."
              aria-label="New sticker pack name"
              value={newPackName}
              onChange={(e) => setNewPackName(e.target.value)}
              className="h-10 flex-1 min-w-[200px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)]"
            />
            <button
              type="button"
              onClick={() => void createPack()}
              disabled={!newPackName.trim()}
              className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white brand-gradient-bg disabled:opacity-40 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span>Create pack</span>
            </button>
          </div>

          {packs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--muted)]">
              No packs yet. Create one above, then use Select mode in All to add stickers.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {packs.map((pack) => {
                const packStickers = stickers.filter((s) =>
                  pack.stickerIds.includes(s.id),
                );
                return (
                  <div
                    key={pack.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-semibold text-[var(--text)]">
                        {pack.name}
                      </h3>
                      <span className="text-xs font-mono-num text-[var(--muted)]">
                        {packStickers.length} stickers
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {packStickers.slice(0, 4).map((s) => (
                        <div
                          key={s.id}
                          className="aspect-square rounded-lg checker overflow-hidden border border-[var(--border)]"
                        >
                          <img
                            src={thumbUrls[s.id]}
                            alt={s.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        disabled={packStickers.length === 0}
                        onClick={() =>
                          void downloadZipForItems(
                            packStickers,
                            `${pack.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.zip`,
                          )
                        }
                        className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] disabled:opacity-40 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Export ZIP</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await db.packs.delete(pack.id);
                          setPacks((prev) => prev.filter((p) => p.id !== pack.id));
                        }}
                        aria-label={`Delete pack ${pack.name}`}
                        className="h-9 px-3 rounded-xl border border-[var(--border)] text-xs text-[var(--danger)] cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Recent Projects Tab */}
      {tab === 'recent' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
          {projects.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--muted)]">
              No recent tool sessions recorded yet.
            </div>
          ) : (
            projects.map((p) => {
              const toolInfo = TOOLS.find((t) => t.id === p.tool);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--text)]">
                      {p.title}
                    </div>
                    <div className="text-xs text-[var(--muted)] font-mono-num">
                      {toolInfo?.name || p.tool} · {new Date(p.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  {toolInfo && (
                    <Link
                      to={toolInfo.route}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)]"
                    >
                      Open tool
                    </Link>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Download History Tab */}
      {tab === 'history' && (
        <div className="space-y-3">
          <p className="text-xs text-[var(--muted)]">
            History records what you downloaded. Files are only kept if you saved them to My Stickers.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            {history.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--muted)]">
                No downloads recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">File</th>
                    <th className="px-4 py-3 font-medium">Tool</th>
                    <th className="px-4 py-3 font-medium text-right">Size</th>
                    <th className="px-4 py-3 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-medium text-[var(--text)]">{h.name}</td>
                      <td className="px-4 py-3 text-xs text-[var(--muted)]">{h.tool}</td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs text-[var(--muted)]">
                        {formatBytes(h.bytes)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs text-[var(--muted)]">
                        {new Date(h.at).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Storage Meter Footer */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="text-xs font-mono-num text-[var(--muted)]">
          Using {formatBytes(totalUsedBytes)} across {stickers.length} saved sticker(s) in browser storage
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="text-xs font-semibold text-[var(--danger)] hover:underline cursor-pointer"
          >
            Clear all data
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--danger)]">Delete everything?</span>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="rounded-lg bg-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Sticker Detail Drawer / Modal */}
      {detailItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Sticker details: ${detailItem.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                Sticker Details
              </h2>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                aria-label="Close detail dialog"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex h-60 items-center justify-center rounded-xl border border-[var(--border)] checker p-4">
              <img
                src={thumbUrls[detailItem.id]}
                alt={detailItem.name}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Sticker name"
                value={detailName}
                onChange={(e) => setDetailName(e.target.value)}
                className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const trimmed = detailName.trim();
                  if (!trimmed) return;
                  await db.stickers.update(detailItem.id, { name: trimmed });
                  setStickers((prev) =>
                    prev.map((s) =>
                      s.id === detailItem.id ? { ...s, name: trimmed } : s,
                    ),
                  );
                  setDetailItem({ ...detailItem, name: trimmed });
                  pushToast('success', 'Renamed sticker');
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                Rename
              </button>
            </div>

            <div className="text-xs font-mono-num text-[var(--muted)]">
              {detailItem.mime} · {detailItem.width}×{detailItem.height} · {formatBytes(detailItem.bytes)}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const ext =
                    detailItem.mime === 'image/webp'
                      ? 'webp'
                      : detailItem.mime === 'image/gif'
                        ? 'gif'
                        : 'png';
                  downloadBlob(detailItem.blob, `${detailItem.name}.${ext}`);
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-white brand-gradient-bg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download</span>
              </button>

              {detailItem.kind === 'static' && (
                <button
                  type="button"
                  onClick={() => {
                    const f = new File([detailItem.blob], `${detailItem.name}.png`, {
                      type: detailItem.mime,
                    });
                    setHandoff([f], 'sticker-editor');
                    navigate('/tools/sticker-editor');
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void deleteStickerIds([detailItem.id])}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--danger)]/40 text-xs font-semibold text-[var(--danger)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
