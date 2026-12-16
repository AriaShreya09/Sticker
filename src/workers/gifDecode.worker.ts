import { decompressFrames, parseGIF } from 'gifuct-js';

export interface DecodedFrameMsg {
  type: 'progress' | 'done' | 'error';
  current?: number;
  total?: number;
  width?: number;
  height?: number;
  totalDurationMs?: number;
  frames?: Array<{
    index: number;
    delayMs: number;
    blob: Blob;
  }>;
  message?: string;
}

self.onmessage = async (ev: MessageEvent<{ buffer: ArrayBuffer; maxFrames: number }>) => {
  try {
    const { buffer, maxFrames } = ev.data;
    const gif = parseGIF(buffer);
    const rawFrames = decompressFrames(gif, true);

    if (!rawFrames || rawFrames.length === 0) {
      self.postMessage({
        type: 'error',
        message: 'No frames could be decoded from this GIF.',
      } satisfies DecodedFrameMsg);
      return;
    }

    if (rawFrames.length > maxFrames) {
      self.postMessage({
        type: 'error',
        message: `GIF has ${rawFrames.length} frames; the limit is ${maxFrames}.`,
      } satisfies DecodedFrameMsg);
      return;
    }

    const width = gif.lsd.width;
    const height = gif.lsd.height;

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      self.postMessage({
        type: 'error',
        message: 'OffscreenCanvas is not supported in this browser.',
      } satisfies DecodedFrameMsg);
      return;
    }

    const patchCanvas = new OffscreenCanvas(width, height);
    const patchCtx = patchCanvas.getContext('2d')!;

    let previousImageData: ImageData | null = null;
    const outFrames: Array<{ index: number; delayMs: number; blob: Blob }> = [];
    let totalDurationMs = 0;

    for (let i = 0; i < rawFrames.length; i++) {
      const f = rawFrames[i];
      const dims = f.dims;

      if (f.disposalType === 3) {
        previousImageData = ctx.getImageData(0, 0, width, height);
      }

      if (dims.width > 0 && dims.height > 0) {
        const frameData = new ImageData(
          new Uint8ClampedArray(f.patch),
          dims.width,
          dims.height,
        );
        patchCanvas.width = dims.width;
        patchCanvas.height = dims.height;
        patchCtx.putImageData(frameData, 0, 0);
        ctx.drawImage(patchCanvas, dims.left, dims.top);
      }

      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const delayMs = f.delay && f.delay > 0 ? f.delay : 100;
      totalDurationMs += delayMs;

      outFrames.push({
        index: i,
        delayMs,
        blob,
      });

      // Handle disposal AFTER capturing the composited frame
      if (f.disposalType === 2) {
        ctx.clearRect(dims.left, dims.top, dims.width, dims.height);
      } else if (f.disposalType === 3 && previousImageData) {
        ctx.putImageData(previousImageData, 0, 0);
      }

      self.postMessage({
        type: 'progress',
        current: i + 1,
        total: rawFrames.length,
      } satisfies DecodedFrameMsg);
    }

    self.postMessage({
      type: 'done',
      width,
      height,
      totalDurationMs,
      frames: outFrames,
    } satisfies DecodedFrameMsg);
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Failed to decode GIF.',
    } satisfies DecodedFrameMsg);
  }
};
