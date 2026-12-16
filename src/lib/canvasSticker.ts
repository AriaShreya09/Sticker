import { convertImageApi } from './api';

export interface StickerRenderOptions {
  outlineWidth: number; // 0..20
  outlineColor: string;
  shadowBlur: number; // 0..30
  shadowColor: string;
  targetWidth: number;
  targetHeight: number;
  cropAspect: 'free' | '1:1' | '4:3' | '9:16';
  rotationDeg: number; // 0, 90, 180, 270 or arbitrary
  flipH: boolean;
  flipV: boolean;
  backgroundColor: string | null; // null = transparent
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image.'));
    };
    img.src = url;
  });
}

export function computeAspectCropRect(
  srcW: number,
  srcH: number,
  aspect: 'free' | '1:1' | '4:3' | '9:16',
): { sx: number; sy: number; sw: number; sh: number } {
  if (aspect === 'free') return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  const ratio = aspect === '1:1' ? 1 : aspect === '4:3' ? 4 / 3 : 9 / 16;
  const current = srcW / srcH;
  if (current > ratio) {
    const sw = Math.round(srcH * ratio);
    return { sx: Math.round((srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  const sh = Math.round(srcW / ratio);
  return { sx: 0, sy: Math.round((srcH - sh) / 2), sw: srcW, sh };
}

/**
 * Renders an image with crop, rotation, flip, circular outline dilation, and drop shadow.
 */
export async function renderStickerCanvas(
  sourceBlob: Blob,
  opts: StickerRenderOptions,
): Promise<HTMLCanvasElement> {
  const img = await loadImageFromBlob(sourceBlob);
  const { sx, sy, sw, sh } = computeAspectCropRect(
    img.naturalWidth,
    img.naturalHeight,
    opts.cropAspect,
  );

  const outW = Math.max(32, Math.round(opts.targetWidth || sw));
  const outH = Math.max(32, Math.round(opts.targetHeight || sh));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (opts.backgroundColor) {
    ctx.fillStyle = opts.backgroundColor;
    ctx.fillRect(0, 0, outW, outH);
  }

  const pad = opts.outlineWidth + Math.ceil(opts.shadowBlur * 0.6) + 4;
  const innerW = Math.max(16, outW - pad * 2);
  const innerH = Math.max(16, outH - pad * 2);

  // Render transformed subject onto an offscreen canvas first
  const subjCanvas = document.createElement('canvas');
  subjCanvas.width = outW;
  subjCanvas.height = outH;
  const sCtx = subjCanvas.getContext('2d')!;
  sCtx.save();
  sCtx.translate(outW / 2, outH / 2);
  sCtx.rotate((opts.rotationDeg * Math.PI) / 180);
  sCtx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
  const fitScale = Math.min(innerW / sw, innerH / sh);
  const drawW = sw * fitScale;
  const drawH = sh * fitScale;
  sCtx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  sCtx.restore();

  // Build solid-colored silhouette of the subject for outline dilation
  if (opts.outlineWidth > 0) {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = outW;
    maskCanvas.height = outH;
    const mCtx = maskCanvas.getContext('2d')!;
    mCtx.drawImage(subjCanvas, 0, 0);
    mCtx.globalCompositeOperation = 'source-in';
    mCtx.fillStyle = opts.outlineColor;
    mCtx.fillRect(0, 0, outW, outH);

    // Draw dilated outline ring using 28 angular samples
    const outlineLayer = document.createElement('canvas');
    outlineLayer.width = outW;
    outlineLayer.height = outH;
    const oCtx = outlineLayer.getContext('2d')!;
    const steps = 28;
    const r = opts.outlineWidth;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      oCtx.drawImage(maskCanvas, Math.cos(a) * r, Math.sin(a) * r);
    }
    if (r > 5) {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        oCtx.drawImage(maskCanvas, Math.cos(a) * (r * 0.55), Math.sin(a) * (r * 0.55));
      }
    }

    ctx.save();
    if (opts.shadowBlur > 0) {
      ctx.shadowColor = opts.shadowColor;
      ctx.shadowBlur = opts.shadowBlur;
      ctx.shadowOffsetY = Math.round(opts.shadowBlur * 0.25);
    }
    ctx.drawImage(outlineLayer, 0, 0);
    ctx.restore();
  } else if (opts.shadowBlur > 0) {
    ctx.save();
    ctx.shadowColor = opts.shadowColor;
    ctx.shadowBlur = opts.shadowBlur;
    ctx.shadowOffsetY = Math.round(opts.shadowBlur * 0.25);
    ctx.drawImage(subjCanvas, 0, 0);
    ctx.restore();
  }

  ctx.drawImage(subjCanvas, 0, 0);
  return canvas;
}

export async function exportCanvasAsFormat(
  canvas: HTMLCanvasElement,
  format: 'png' | 'webp',
  quality = 0.92,
): Promise<Blob> {
  const mime = format === 'webp' ? 'image/webp' : 'image/png';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, quality),
  );
  if (!blob) throw new Error('Canvas export failed.');
  if (format === 'webp' && blob.type !== 'image/webp') {
    // Safari fallback to server conversion
    return convertImageApi(blob, 'webp', Math.round(quality * 100));
  }
  return blob;
}
