export const LIMITS = {
  maxImageBytes: 10 * 1024 * 1024, // 10 MB
  maxImagePixels: 25_000_000, // 25 MP
  maxGifBytes: 25 * 1024 * 1024, // 25 MB
  maxGifFrames: 500,
  maxGifSidePx: 4096,
  maxVideoBytes: 100 * 1024 * 1024, // 100 MB
  maxClipSeconds: 15,
  maxOutputGifWidth: 800,
  maxFps: 30,
  jobTtlSeconds: 900,
  maxHeavyJobs: 2,
  maxQueuedJobs: 12,
  ffmpegTimeoutMs: 120_000,
  tempRoot: '/tmp/stickervault',
} as const;

export type LimitsConfig = typeof LIMITS;
