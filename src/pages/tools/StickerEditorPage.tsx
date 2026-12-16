import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  Heart,
  ImagePlus,
  Layers,
  MousePointer,
  Palette,
  Redo2,
  RotateCw,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { saveStickerToLibrary } from '../../db/stickerDb';
import { exportCanvasAsFormat, loadImageFromBlob } from '../../lib/canvasSticker';
import { downloadBlob, fetchSampleAsFile, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';

type BgMode = 'transparent' | 'solid' | 'gradient';

interface BaseLayer {
  id: string;
  name: string;
  visible: boolean;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  flipH: boolean;
  outlineWidth: number;
  outlineColor: string;
  shadowBlur: number;
}

interface ImageLayer extends BaseLayer {
  type: 'image';
  img: HTMLImageElement;
  width: number;
  height: number;
}

interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fill: string;
  strokeColor: string;
  strokeWidth: number;
}

type EditorLayer = ImageLayer | TextLayer;

interface EditorSnapshot {
  layers: EditorLayer[];
  canvasW: number;
  canvasH: number;
  bgMode: BgMode;
  bgColor: string;
  bgGradStart: string;
  bgGradEnd: string;
}

const FONT_OPTIONS = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Georgia',
  'Impact',
  'JetBrains Mono',
];

const CANVAS_PRESETS = [
  { label: '512×512 Sticker', w: 512, h: 512 },
  { label: '1024×1024 Square', w: 1024, h: 1024 },
  { label: '800×600 4:3', w: 800, h: 600 },
];

export function StickerEditorPage() {
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [canvasW, setCanvasW] = useState(512);
  const [canvasH, setCanvasH] = useState(512);
  const [zoom, setZoom] = useState(1);
  const [bgMode, setBgMode] = useState<BgMode>('transparent');
  const [bgColor, setBgColor] = useState('#1e1b4b');
  const [bgGradStart, setBgGradStart] = useState('#7c3aed');
  const [bgGradEnd, setBgGradEnd] = useState('#d946ef');

  const [layers, setLayers] = useState<EditorLayer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<'select' | 'text' | 'bg'>('select');

  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'webp'>('png');
  const [exportScale, setExportScale] = useState<1 | 2>(1);
  const [exportTransparent, setExportTransparent] = useState(true);
  const [lastExportInfo, setLastExportInfo] = useState<{
    blob: Blob;
    filename: string;
  } | null>(null);

  const stageRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    layerId: string;
    mode: 'move' | 'resize' | 'rotate';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScaleX: number;
    origScaleY: number;
    origRot: number;
  } | null>(null);

  const selectedLayer = layers.find((l) => l.id === selectedId) ?? null;

  const commitHistory = useCallback(
    (nextLayers: EditorLayer[], opts?: Partial<EditorSnapshot>) => {
      const snap: EditorSnapshot = {
        layers: nextLayers,
        canvasW: opts?.canvasW ?? canvasW,
        canvasH: opts?.canvasH ?? canvasH,
        bgMode: opts?.bgMode ?? bgMode,
        bgColor: opts?.bgColor ?? bgColor,
        bgGradStart: opts?.bgGradStart ?? bgGradStart,
        bgGradEnd: opts?.bgGradEnd ?? bgGradEnd,
      };
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        return [...sliced.slice(-24), snap];
      });
      setHistoryIdx((idx) => Math.min(24, idx + 1));
    },
    [canvasW, canvasH, bgMode, bgColor, bgGradStart, bgGradEnd, historyIdx],
  );

  const addImageFromBlob = useCallback(
    async (blob: Blob, name: string) => {
      const img = await loadImageFromBlob(blob);
      const fit = Math.min(
        (canvasW * 0.72) / img.naturalWidth,
        (canvasH * 0.72) / img.naturalHeight,
        1,
      );
      const layer: ImageLayer = {
        id: crypto.randomUUID(),
        type: 'image',
        name,
        visible: true,
        img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        x: canvasW / 2,
        y: canvasH / 2,
        rotation: 0,
        scaleX: fit,
        scaleY: fit,
        flipH: false,
        outlineWidth: 0,
        outlineColor: '#ffffff',
        shadowBlur: 0,
      };
      setLayers((prev) => {
        const next = [...prev, layer];
        commitHistory(next);
        return next;
      });
      setSelectedId(layer.id);
    },
    [canvasW, canvasH, commitHistory],
  );

  // Consume handoff image if routed from Home or ImageToSticker
  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'sticker-editor')) {
      const f = handoff.files[0];
      clearHandoff();
      if (f) void addImageFromBlob(f, f.name);
    }
  }, [handoff, clearHandoff, addImageFromBlob]);

  const addTextLayer = () => {
    const layer: TextLayer = {
      id: crypto.randomUUID(),
      type: 'text',
      name: 'Sticker Text',
      visible: true,
      text: 'STICKER',
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 56,
      fill: '#ffffff',
      strokeColor: '#14141a',
      strokeWidth: 6,
      x: canvasW / 2,
      y: canvasH / 2,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipH: false,
      outlineWidth: 0,
      outlineColor: '#ffffff',
      shadowBlur: 8,
    };
    const next = [...layers, layer];
    setLayers(next);
    setSelectedId(layer.id);
    commitHistory(next);
    setActiveTool('select');
  };

  const undo = useCallback(() => {
    if (historyIdx <= 0) return;
    const prev = history[historyIdx - 1];
    if (!prev) return;
    setLayers(prev.layers);
    setCanvasW(prev.canvasW);
    setCanvasH(prev.canvasH);
    setBgMode(prev.bgMode);
    setBgColor(prev.bgColor);
    setBgGradStart(prev.bgGradStart);
    setBgGradEnd(prev.bgGradEnd);
    setHistoryIdx(historyIdx - 1);
  }, [history, historyIdx]);

  const redo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const next = history[historyIdx + 1];
    if (!next) return;
    setLayers(next.layers);
    setCanvasW(next.canvasW);
    setCanvasH(next.canvasH);
    setBgMode(next.bgMode);
    setBgColor(next.bgColor);
    setBgGradStart(next.bgGradStart);
    setBgGradEnd(next.bgGradEnd);
    setHistoryIdx(historyIdx + 1);
  }, [history, historyIdx]);

  const updateSelected = (patch: Partial<EditorLayer>) => {
    if (!selectedId) return;
    setLayers((prev) =>
      prev.map((l) => (l.id === selectedId ? ({ ...l, ...patch } as EditorLayer) : l)),
    );
  };

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    const next = layers.filter((l) => l.id !== selectedId);
    setLayers(next);
    setSelectedId(next[next.length - 1]?.id ?? null);
    commitHistory(next);
  }, [selectedId, layers, commitHistory]);

  const duplicateSelected = useCallback(() => {
    if (!selectedLayer) return;
    const clone: EditorLayer = {
      ...selectedLayer,
      id: crypto.randomUUID(),
      name: `${selectedLayer.name} copy`,
      x: selectedLayer.x + 24,
      y: selectedLayer.y + 24,
    };
    const next = [...layers, clone];
    setLayers(next);
    setSelectedId(clone.id);
    commitHistory(next);
  }, [selectedLayer, layers, commitHistory]);

  const moveLayerOrder = (id: string, dir: -1 | 1) => {
    const idx = layers.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= layers.length) return;
    const copy = [...layers];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    setLayers(copy);
    commitHistory(copy);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (selectedId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        setLayers((prev) =>
          prev.map((l) => {
            if (l.id !== selectedId) return l;
            if (e.key === 'ArrowLeft') return { ...l, x: l.x - step };
            if (e.key === 'ArrowRight') return { ...l, x: l.x + step };
            if (e.key === 'ArrowUp') return { ...l, y: l.y - step };
            return { ...l, y: l.y + step };
          }),
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, duplicateSelected, deleteSelected, selectedId]);

  const getLayerHalfSize = (l: EditorLayer): { hw: number; hh: number } => {
    if (l.type === 'image') {
      return { hw: (l.width * l.scaleX) / 2, hh: (l.height * l.scaleY) / 2 };
    }
    const approxW = Math.max(80, l.text.length * l.fontSize * 0.62) * l.scaleX;
    const approxH = l.fontSize * 1.2 * l.scaleY;
    return { hw: approxW / 2, hh: approxH / 2 };
  };

  const renderComposition = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      includeGuides: boolean,
      transparentOverride?: boolean,
    ) => {
      ctx.clearRect(0, 0, w, h);

      if (!transparentOverride && bgMode !== 'transparent') {
        if (bgMode === 'solid') {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, w, h);
        } else {
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, bgGradStart);
          grad.addColorStop(1, bgGradEnd);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }
      }

      for (const layer of layers) {
        if (!layer.visible) continue;
        ctx.save();
        ctx.translate(layer.x, layer.y);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.scale(layer.flipH ? -layer.scaleX : layer.scaleX, layer.scaleY);

        if (layer.shadowBlur > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = layer.shadowBlur;
          ctx.shadowOffsetY = Math.round(layer.shadowBlur * 0.25);
        }

        if (layer.type === 'image') {
          if (layer.outlineWidth > 0) {
            const off = document.createElement('canvas');
            off.width = layer.width + layer.outlineWidth * 2;
            off.height = layer.height + layer.outlineWidth * 2;
            const oCtx = off.getContext('2d')!;
            oCtx.drawImage(layer.img, layer.outlineWidth, layer.outlineWidth);
            oCtx.globalCompositeOperation = 'source-in';
            oCtx.fillStyle = layer.outlineColor;
            oCtx.fillRect(0, 0, off.width, off.height);
            for (let i = 0; i < 16; i++) {
              const a = (i / 16) * Math.PI * 2;
              ctx.drawImage(
                off,
                -off.width / 2 + Math.cos(a) * layer.outlineWidth,
                -off.height / 2 + Math.sin(a) * layer.outlineWidth,
              );
            }
          }
          ctx.drawImage(layer.img, -layer.width / 2, -layer.height / 2);
        } else {
          ctx.font = `700 ${layer.fontSize}px "${layer.fontFamily}", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (layer.strokeWidth > 0) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = layer.strokeWidth;
            ctx.strokeStyle = layer.strokeColor;
            ctx.strokeText(layer.text, 0, 0);
          }
          ctx.fillStyle = layer.fill;
          ctx.fillText(layer.text, 0, 0);
        }

        ctx.restore();
      }

      if (includeGuides && selectedId) {
        const sel = layers.find((l) => l.id === selectedId);
        if (sel && sel.visible) {
          const { hw, hh } = getLayerHalfSize(sel);
          ctx.save();
          ctx.translate(sel.x, sel.y);
          ctx.rotate((sel.rotation * Math.PI) / 180);
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
          ctx.setLineDash([]);

          // Corner resize handles
          const corners = [
            [-hw, -hh],
            [hw, -hh],
            [hw, hh],
            [-hw, hh],
          ];
          for (const [cx, cy] of corners) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#7c3aed';
            ctx.lineWidth = 2;
            ctx.fillRect(cx - 5, cy - 5, 10, 10);
            ctx.strokeRect(cx - 5, cy - 5, 10, 10);
          }

          // Top rotate handle
          ctx.beginPath();
          ctx.moveTo(0, -hh);
          ctx.lineTo(0, -hh - 24);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, -hh - 26, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    },
    [layers, selectedId, bgMode, bgColor, bgGradStart, bgGradEnd],
  );

  useEffect(() => {
    const canvas = stageRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderComposition(ctx, canvasW, canvasH, true);
  }, [renderComposition, canvasW, canvasH]);

  const canvasCoords = (clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvasW,
      y: ((clientY - rect.top) / rect.height) * canvasH,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = canvasCoords(e.clientX, e.clientY);
    if (selectedLayer) {
      const { hw, hh } = getLayerHalfSize(selectedLayer);
      const dx = pt.x - selectedLayer.x;
      const dy = pt.y - selectedLayer.y;
      const rad = (-selectedLayer.rotation * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

      // Rotate handle hit
      if (Math.hypot(lx, ly + hh + 26) < 16) {
        dragRef.current = {
          layerId: selectedLayer.id,
          mode: 'rotate',
          startX: pt.x,
          startY: pt.y,
          origX: selectedLayer.x,
          origY: selectedLayer.y,
          origScaleX: selectedLayer.scaleX,
          origScaleY: selectedLayer.scaleY,
          origRot: selectedLayer.rotation,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      // Corner resize handle hit
      if (Math.abs(Math.abs(lx) - hw) < 16 && Math.abs(Math.abs(ly) - hh) < 16) {
        dragRef.current = {
          layerId: selectedLayer.id,
          mode: 'resize',
          startX: pt.x,
          startY: pt.y,
          origX: selectedLayer.x,
          origY: selectedLayer.y,
          origScaleX: selectedLayer.scaleX,
          origScaleY: selectedLayer.scaleY,
          origRot: selectedLayer.rotation,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    // Hit test top-most layer
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (!l.visible) continue;
      const { hw, hh } = getLayerHalfSize(l);
      if (Math.abs(pt.x - l.x) <= hw + 8 && Math.abs(pt.y - l.y) <= hh + 8) {
        setSelectedId(l.id);
        dragRef.current = {
          layerId: l.id,
          mode: 'move',
          startX: pt.x,
          startY: pt.y,
          origX: l.x,
          origY: l.y,
          origScaleX: l.scaleX,
          origScaleY: l.scaleY,
          origRot: l.rotation,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    setSelectedId(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = canvasCoords(e.clientX, e.clientY);

    setLayers((prev) =>
      prev.map((l) => {
        if (l.id !== d.layerId) return l;
        if (d.mode === 'move') {
          return {
            ...l,
            x: d.origX + (pt.x - d.startX),
            y: d.origY + (pt.y - d.startY),
          };
        }
        if (d.mode === 'rotate') {
          const angle =
            (Math.atan2(pt.y - d.origY, pt.x - d.origX) * 180) / Math.PI + 90;
          return { ...l, rotation: Math.round(angle) };
        }
        const origDist = Math.max(10, Math.hypot(d.startX - d.origX, d.startY - d.origY));
        const curDist = Math.max(10, Math.hypot(pt.x - d.origX, pt.y - d.origY));
        const ratio = curDist / origDist;
        return {
          ...l,
          scaleX: Math.max(0.1, Math.min(5, d.origScaleX * ratio)),
          scaleY: Math.max(0.1, Math.min(5, d.origScaleY * ratio)),
        };
      }),
    );
  };

  const handlePointerUp = () => {
    if (dragRef.current) {
      dragRef.current = null;
      commitHistory(layers);
    }
  };

  const handleExport = async (saveToLib = false) => {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = canvasW * exportScale;
    outCanvas.height = canvasH * exportScale;
    const ctx = outCanvas.getContext('2d')!;
    ctx.scale(exportScale, exportScale);
    renderComposition(ctx, canvasW, canvasH, false, exportTransparent);

    const blob = await exportCanvasAsFormat(outCanvas, exportFormat);
    verifyOutputBlob(blob, [`image/${exportFormat}`]);
    const filename = `sticker-design.${exportFormat}`;
    setLastExportInfo({ blob, filename });

    if (saveToLib) {
      await saveStickerToLibrary({
        name: 'Sticker Editor design',
        blob,
        kind: 'static',
        sourceTool: 'sticker-editor',
        width: outCanvas.width,
        height: outCanvas.height,
      });
      pushToast('success', 'Saved design to My Stickers');
    } else {
      downloadBlob(blob, filename);
      await recordDownload(filename, 'sticker-editor', blob.size);
      pushToast('success', `Exported ${filename} (${formatBytes(blob.size)})`);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 md:px-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void addImageFromBlob(f, f.name);
          e.target.value = '';
        }}
      />

      {/* Top Editor Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-base font-bold text-[var(--text)] mr-2">
            Sticker Editor
          </h1>
          <button
            type="button"
            onClick={undo}
            disabled={historyIdx <= 0}
            aria-label="Undo"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={historyIdx >= history.length - 1}
            aria-label="Redo"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="h-5 w-px bg-[var(--border)] mx-1" />

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="font-mono-num text-xs text-[var(--muted)] w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" aria-hidden="true" />
          </button>

          <select
            aria-label="Canvas size preset"
            value={`${canvasW}x${canvasH}`}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number);
              setCanvasW(w);
              setCanvasH(h);
            }}
            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-mono-num text-[var(--text)]"
          >
            {CANVAS_PRESETS.map((p) => (
              <option key={p.label} value={`${p.w}x${p.h}`}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" aria-hidden="true" />
            <span>Add Image</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLastExportInfo(null);
              setExportOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* 3-Pane Editor Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[64px_minmax(0,1fr)_310px]">
        {/* Left Tool Rail */}
        <div className="flex lg:flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 justify-center lg:justify-start">
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            aria-label="Select and move tool"
            className={`flex h-11 w-11 items-center justify-center rounded-xl border cursor-pointer ${
              activeTool === 'select'
                ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                : 'border-transparent text-[var(--muted)] hover:bg-[var(--surface-2)]'
            }`}
          >
            <MousePointer className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={addTextLayer}
            aria-label="Add text layer"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-transparent text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
          >
            <Type className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload image layer"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-transparent text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
          >
            <ImagePlus className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('bg')}
            aria-label="Canvas background settings"
            className={`flex h-11 w-11 items-center justify-center rounded-xl border cursor-pointer ${
              activeTool === 'bg'
                ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                : 'border-transparent text-[var(--muted)] hover:bg-[var(--surface-2)]'
            }`}
          >
            <Palette className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Center Canvas Stage */}
        <div className="relative flex min-h-[520px] flex-col items-center justify-center overflow-auto rounded-2xl border border-[var(--border)] bg-[#0c0c10] p-6">
          {layers.length === 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]">
              <span>Empty canvas —</span>
              <button
                type="button"
                onClick={() =>
                  void fetchSampleAsFile(
                    '/samples/mascot-portrait.png',
                    'mascot-portrait.png',
                  ).then((f) => addImageFromBlob(f, f.name))
                }
                className="underline text-[var(--brand-2)] cursor-pointer"
              >
                Load sample mascot
              </button>
              <span>or</span>
              <button
                type="button"
                onClick={addTextLayer}
                className="underline text-[var(--brand-2)] cursor-pointer"
              >
                Add text
              </button>
            </div>
          )}

          <div
            className="checker rounded-xl border border-[var(--border)] shadow-2xl overflow-hidden shrink-0"
            style={{
              width: Math.round(canvasW * zoom),
              height: Math.round(canvasH * zoom),
            }}
          >
            <canvas
              ref={stageRef}
              data-testid="sticker-editor-canvas"
              width={canvasW}
              height={canvasH}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onDoubleClick={() => {
                if (selectedLayer?.type === 'text') {
                  const input = document.getElementById('editor-text-content');
                  input?.focus();
                }
              }}
              style={{ width: '100%', height: '100%', touchAction: 'none' }}
              className="cursor-crosshair block"
            />
          </div>

          <p className="mt-3 text-[11px] font-mono-num text-[var(--muted)]">
            Drag to move · Corner squares resize · Top dot rotates · Arrow keys nudge · Ctrl+Z undo
          </p>
        </div>

        {/* Right Inspector + Layers */}
        <aside className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-5">
          {/* Background Settings when active or no layer selected */}
          {(activeTool === 'bg' || !selectedLayer) && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-[var(--text)]">
                Canvas Background
              </h2>
              <div className="grid grid-cols-3 gap-1.5">
                {(['transparent', 'solid', 'gradient'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBgMode(m)}
                    className={`rounded-lg py-1.5 text-xs capitalize border cursor-pointer ${
                      bgMode === m
                        ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {bgMode === 'solid' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted)]">Color</span>
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                  />
                </div>
              )}
              {bgMode === 'gradient' && (
                <div className="flex items-center justify-between text-xs gap-2">
                  <input
                    type="color"
                    aria-label="Gradient start color"
                    value={bgGradStart}
                    onChange={(e) => setBgGradStart(e.target.value)}
                  />
                  <span className="text-[var(--muted)]">to</span>
                  <input
                    type="color"
                    aria-label="Gradient end color"
                    value={bgGradEnd}
                    onChange={(e) => setBgGradEnd(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          {/* Selected Layer Properties */}
          {selectedLayer && (
            <div className="space-y-3.5 border-b border-[var(--border)] pb-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[var(--text)]">
                  Properties · {selectedLayer.name}
                </h2>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={duplicateSelected}
                    aria-label="Duplicate layer"
                    className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[var(--muted)] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    aria-label="Delete layer"
                    className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {selectedLayer.type === 'text' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="editor-text-content"
                      className="block text-xs text-[var(--muted)] mb-1"
                    >
                      Text
                    </label>
                    <input
                      id="editor-text-content"
                      type="text"
                      value={selectedLayer.text}
                      onChange={(e) => updateSelected({ text: e.target.value })}
                      className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--muted)] mb-1">
                      Font
                    </label>
                    <select
                      value={selectedLayer.fontFamily}
                      onChange={(e) => updateSelected({ fontFamily: e.target.value })}
                      className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--text)]"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted)]">Size ({selectedLayer.fontSize}px)</span>
                    <input
                      type="range"
                      min={18}
                      max={140}
                      value={selectedLayer.fontSize}
                      onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })}
                      className="w-32 accent-[var(--brand-2)]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted)]">Fill / Stroke</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Text fill color"
                        value={selectedLayer.fill}
                        onChange={(e) => updateSelected({ fill: e.target.value })}
                      />
                      <input
                        type="color"
                        aria-label="Text stroke color"
                        value={selectedLayer.strokeColor}
                        onChange={(e) => updateSelected({ strokeColor: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              )}

              {selectedLayer.type === 'image' && (
                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--muted)]">Sticker Outline</span>
                    <span className="font-mono-num text-[var(--muted)]">
                      {selectedLayer.outlineWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    value={selectedLayer.outlineWidth}
                    onChange={(e) =>
                      updateSelected({ outlineWidth: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--brand-2)]"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted)]">Outline color</span>
                    <input
                      type="color"
                      value={selectedLayer.outlineColor}
                      onChange={(e) => updateSelected({ outlineColor: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-between text-xs">
                <span className="text-[var(--muted)]">Shadow ({selectedLayer.shadowBlur}px)</span>
                <input
                  type="range"
                  min={0}
                  max={28}
                  value={selectedLayer.shadowBlur}
                  onChange={(e) => updateSelected({ shadowBlur: Number(e.target.value) })}
                  className="w-32 accent-[var(--brand-2)]"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    updateSelected({ rotation: (selectedLayer.rotation + 90) % 360 })
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-1.5 text-xs font-medium text-[var(--text)] cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateSelected({ flipH: !selectedLayer.flipH })}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-1.5 text-xs font-medium text-[var(--text)] cursor-pointer"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Flip</span>
                </button>
              </div>
            </div>
          )}

          {/* Layers List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text)]">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Layers ({layers.length})</span>
              </span>
            </div>

            {layers.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                Add an image or text layer to start composing.
              </p>
            ) : (
              <div className="space-y-1.5">
                {[...layers].reverse().map((l) => (
                  <div
                    key={l.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                      l.id === selectedId
                        ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/15'
                        : 'border-[var(--border)] bg-[var(--surface-2)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(l.id)}
                      className="flex-1 truncate text-left font-medium text-[var(--text)] cursor-pointer"
                    >
                      {l.type === 'text' ? `T · ${l.text}` : l.name}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move ${l.name} up`}
                        onClick={() => moveLayerOrder(l.id, 1)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${l.name} down`}
                        onClick={() => moveLayerOrder(l.id, -1)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`}
                        onClick={() =>
                          setLayers((prev) =>
                            prev.map((x) =>
                              x.id === l.id ? { ...x, visible: !x.visible } : x,
                            ),
                          )
                        }
                        className="p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {l.visible ? (
                          <Eye className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <EyeOff className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Export Dialog */}
      {exportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Export sticker design"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                Export Sticker
              </h2>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <span className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Format
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['png', 'webp'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setExportFormat(f)}
                      className={`rounded-xl border py-2 text-xs font-semibold uppercase cursor-pointer ${
                        exportFormat === f
                          ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                          : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Scale ({canvasW * exportScale}×{canvasH * exportScale} px)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {([1, 2] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setExportScale(s)}
                      className={`rounded-xl border py-2 text-xs font-mono-num cursor-pointer ${
                        exportScale === s
                          ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                          : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={exportTransparent}
                  onChange={(e) => setExportTransparent(e.target.checked)}
                />
                <span>Keep transparent background</span>
              </label>
            </div>

            {lastExportInfo && (
              <div className="rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 p-3 text-xs text-[var(--success)] font-mono-num">
                Exported {lastExportInfo.filename} · {formatBytes(lastExportInfo.blob.size)}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleExport(false)}
                className="flex-1 inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white brand-gradient-bg cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExport(true)}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                <Heart className="w-4 h-4" aria-hidden="true" />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
