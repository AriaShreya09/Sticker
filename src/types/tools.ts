export type ToolId =
  | 'image-to-sticker'
  | 'background-remover'
  | 'gif-extractor'
  | 'video-to-gif'
  | 'gif-to-sticker'
  | 'sticker-editor'
  | 'gif-compressor';

export type ToolCategory = 'images' | 'gif' | 'video' | 'editing';

export interface ToolDefinition {
  id: ToolId;
  name: string;
  shortDesc: string;
  longDesc: string;
  route: string;
  category: ToolCategory;
  execution: 'browser' | 'server' | 'hybrid';
  executionLabel: string;
  accepts: string[];
  acceptAttr: string;
  maxSizeLabel: string;
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'image-to-sticker',
    name: 'Image to Sticker',
    shortDesc: 'Cut out subjects, add crisp outlines, and export transparent stickers.',
    longDesc:
      'Remove backgrounds on our server, then dial in custom sticker outlines, aspect crops, and export sizes in your browser.',
    route: '/tools/image-to-sticker',
    category: 'images',
    execution: 'hybrid',
    executionLabel: 'Server cutout · Browser edit',
    accepts: ['png', 'jpg', 'webp'],
    acceptAttr: 'image/png,image/jpeg,image/webp',
    maxSizeLabel: '10 MB',
  },
  {
    id: 'background-remover',
    name: 'Background Remover',
    shortDesc: 'Isolate subjects with an interactive before/after slider and mask refine.',
    longDesc:
      'Cleanly strip studio or solid backgrounds with edge feathering, trim empty bounds, and inspect transparency on a checkerboard.',
    route: '/tools/background-remover',
    category: 'images',
    execution: 'server',
    executionLabel: 'Server · Auto-deleted',
    accepts: ['png', 'jpg', 'webp'],
    acceptAttr: 'image/png,image/jpeg,image/webp',
    maxSizeLabel: '10 MB',
  },
  {
    id: 'gif-extractor',
    name: 'GIF Frame Extractor',
    shortDesc: 'Decode every frame cleanly in your browser and export PNGs or a ZIP.',
    longDesc:
      'Handles partial frame patches and GIF disposal methods accurately inside a Web Worker. Your file never leaves your device.',
    route: '/tools/gif-extractor',
    category: 'gif',
    execution: 'browser',
    executionLabel: 'Browser · Instant',
    accepts: ['gif'],
    acceptAttr: 'image/gif',
    maxSizeLabel: '25 MB',
  },
  {
    id: 'video-to-gif',
    name: 'Video to GIF',
    shortDesc: 'Trim MP4 or WEBM clips and render sharp palette-optimized GIFs.',
    longDesc:
      'Pick exact start and end timestamps, set frame rate and output width, and render with two-pass FFmpeg palette quantization.',
    route: '/tools/video-to-gif',
    category: 'video',
    execution: 'server',
    executionLabel: 'Server · Auto-deleted',
    accepts: ['mp4', 'webm'],
    acceptAttr: 'video/mp4,video/webm',
    maxSizeLabel: '100 MB',
  },
  {
    id: 'gif-to-sticker',
    name: 'GIF to Sticker',
    shortDesc: 'Turn animated GIFs into transparent animated WebP or APNG stickers.',
    longDesc:
      'Strips backgrounds per frame, adds an optional dilated outline, and assembles looping animated WebP or APNG with full alpha.',
    route: '/tools/gif-to-sticker',
    category: 'gif',
    execution: 'server',
    executionLabel: 'Server · Auto-deleted',
    accepts: ['gif'],
    acceptAttr: 'image/gif',
    maxSizeLabel: '25 MB',
  },
  {
    id: 'sticker-editor',
    name: 'Sticker Editor',
    shortDesc: 'Compose layers, add text, outlines, shadows, crop, and export PNG/WebP.',
    longDesc:
      'Interactive layer canvas with drag, resize, rotate, undo/redo history, keyboard nudging, and custom sticker presets.',
    route: '/tools/sticker-editor',
    category: 'editing',
    execution: 'browser',
    executionLabel: 'Browser · Instant',
    accepts: ['png', 'jpg', 'webp'],
    acceptAttr: 'image/png,image/jpeg,image/webp',
    maxSizeLabel: '10 MB',
  },
  {
    id: 'gif-compressor',
    name: 'GIF Compressor',
    shortDesc: 'Shrink animated GIFs with real before/after byte comparisons.',
    longDesc:
      'Tune palette size, dithering, optional width scaling, and frame reduction. Always reports honest file-size savings.',
    route: '/tools/gif-compressor',
    category: 'gif',
    execution: 'server',
    executionLabel: 'Server · Auto-deleted',
    accepts: ['gif'],
    acceptAttr: 'image/gif',
    maxSizeLabel: '25 MB',
  },
];

export interface LimitsInfo {
  maxImageBytes: number;
  maxImagePixels: number;
  maxGifBytes: number;
  maxGifFrames: number;
  maxGifSidePx: number;
  maxVideoBytes: number;
  maxClipSeconds: number;
  maxOutputGifWidth: number;
  maxFps: number;
}

export const DEFAULT_LIMITS: LimitsInfo = {
  maxImageBytes: 10 * 1024 * 1024,
  maxImagePixels: 25_000_000,
  maxGifBytes: 25 * 1024 * 1024,
  maxGifFrames: 500,
  maxGifSidePx: 4096,
  maxVideoBytes: 100 * 1024 * 1024,
  maxClipSeconds: 15,
  maxOutputGifWidth: 800,
  maxFps: 30,
};
