import { db } from '../db/stickerDb';
import type { ToolId } from '../types/tools';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function verifyOutputBlob(blob: Blob, allowedMimePrefixes: string[]): void {
  if (!blob || blob.size === 0) {
    throw new Error('The generated file was empty.');
  }
  if (
    allowedMimePrefixes.length > 0 &&
    blob.type &&
    !allowedMimePrefixes.some((p) => blob.type.startsWith(p))
  ) {
    throw new Error(`Unexpected output type: ${blob.type}`);
  }
}

export async function recordDownload(
  name: string,
  tool: ToolId,
  bytes: number,
): Promise<void> {
  try {
    await db.history.add({
      id: crypto.randomUUID(),
      name,
      tool,
      bytes,
      at: Date.now(),
    });
  } catch {
    // Non-fatal if IndexedDB quota is full
  }
}

export async function getBlobImageDimensions(
  blob: Blob,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

export async function createThumbnailBlob(blob: Blob, maxSide = 220): Promise<Blob> {
  if (blob.type === 'image/gif') {
    return blob;
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(blob);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((out) => resolve(out || blob), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    img.src = url;
  });
}

export async function fetchSampleAsFile(url: string, filename: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load sample file.');
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'application/octet-stream' });
}
