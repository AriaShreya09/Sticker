import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { LIMITS } from './server/config';
import {
  decodePngRgba,
  decodeToPngBuffer,
  encodePngRgba,
  getCapabilities,
  probeGif,
  probeVideo,
  runFfmpeg,
} from './server/ffmpegService';
import { addOutlineRGBA, removeBackgroundRGBA } from './server/imageProcessing';
import { JobManager } from './server/jobManager';
import {
  AppError,
  clampNumber,
  parseHexColor,
  sniffMagicBytes,
} from './server/validation';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function readHead(filePath: string, bytes = 32): Promise<Buffer> {
  const fh = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const jobManager = new JobManager();
  await jobManager.init();
  const caps = await getCapabilities();

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Upload multer storage in tempRoot
  const upload = multer({
    storage: multer.diskStorage({
      destination: async (_req, _file, cb) => {
        const tmpDir = path.join(LIMITS.tempRoot, 'uploads');
        await fs.mkdir(tmpDir, { recursive: true });
        cb(null, tmpDir);
      },
      filename: (_req, _file, cb) => {
        cb(null, `${JobManager.newId()}.bin`);
      },
    }),
    limits: { fileSize: LIMITS.maxVideoBytes },
  });

  // Rate limiters
  const heavyJobLimiter = rateLimit({
    windowMs: 60_000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'You are processing files quite fast. Please wait a moment and try again.',
          details: { retryAfterSeconds: 30 },
        },
      });
    },
  });

  const syncLimiter = rateLimit({
    windowMs: 60_000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests right now. Try again in 30 seconds.',
          details: { retryAfterSeconds: 30 },
        },
      });
    },
  });

  // Health & limits
  app.get('/api/v1/health', async (_req, res) => {
    const currentCaps = await getCapabilities();
    res.json({
      status: 'ok',
      ffmpeg: currentCaps.ffmpeg,
      ffprobe: currentCaps.ffprobe,
      imagemagick: currentCaps.imagemagick,
      bgEngine: 'edge-aware-alpha',
    });
  });

  app.get('/api/v1/limits', (_req, res) => {
    res.json(LIMITS);
  });

  // Synchronous: Background Removal
  app.post(
    '/api/v1/background/remove',
    syncLimiter,
    upload.single('file'),
    async (req, res, next) => {
      const uploadedPath = req.file?.path;
      const workDir = await jobManager.createJobDir(`sync_${JobManager.newId()}`);
      try {
        if (!req.file || !uploadedPath) {
          throw new AppError('INVALID_PARAMS', 'Please attach an image file.', 400);
        }
        if (req.file.size > LIMITS.maxImageBytes) {
          throw new AppError(
            'FILE_TOO_LARGE',
            `Image is ${(req.file.size / (1024 * 1024)).toFixed(1)} MB. The limit is 10 MB.`,
            413,
            { limitBytes: LIMITS.maxImageBytes },
          );
        }

        const kind = sniffMagicBytes(await readHead(uploadedPath));
        if (!kind || !['png', 'jpg', 'webp'].includes(kind)) {
          throw new AppError(
            'UNSUPPORTED_TYPE',
            'That file type is not supported. Use PNG, JPG, or WEBP.',
            415,
          );
        }

        const tolerance = clampNumber(req.body?.tolerance, 8, 120, 38);
        const feather = clampNumber(req.body?.feather, 0, 30, 12);
        const trim = req.body?.trim === 'true' || req.body?.trim === '1';

        const pngBuf =
          kind === 'png'
            ? await fs.readFile(uploadedPath)
            : await decodeToPngBuffer(uploadedPath, workDir);

        const decoded = decodePngRgba(pngBuf);
        if (decoded.width * decoded.height > LIMITS.maxImagePixels) {
          throw new AppError(
            'DIMENSIONS_TOO_LARGE',
            'Image exceeds the 25 megapixel limit.',
            422,
          );
        }

        const cut = removeBackgroundRGBA(decoded, { tolerance, feather, trim });
        const outPng = encodePngRgba(cut.data, cut.width, cut.height);

        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', 'attachment; filename="sticker.png"');
        res.setHeader('X-Image-Width', String(cut.width));
        res.setHeader('X-Image-Height', String(cut.height));
        res.send(outPng);
      } catch (err) {
        next(err);
      } finally {
        if (uploadedPath) await fs.unlink(uploadedPath).catch(() => {});
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );

  // Synchronous: Format conversion fallback (PNG <-> WEBP <-> JPEG)
  app.post(
    '/api/v1/convert',
    syncLimiter,
    upload.single('file'),
    async (req, res, next) => {
      const uploadedPath = req.file?.path;
      const workDir = await jobManager.createJobDir(`conv_${JobManager.newId()}`);
      try {
        if (!req.file || !uploadedPath) {
          throw new AppError('INVALID_PARAMS', 'Please attach an image file.', 400);
        }
        if (req.file.size > LIMITS.maxImageBytes) {
          throw new AppError('FILE_TOO_LARGE', 'Image exceeds the 10 MB limit.', 413);
        }

        const kind = sniffMagicBytes(await readHead(uploadedPath));
        if (!kind || !['png', 'jpg', 'webp'].includes(kind)) {
          throw new AppError('UNSUPPORTED_TYPE', 'Use PNG, JPG, or WEBP.', 415);
        }

        const to = String(req.body?.to || 'webp').toLowerCase();
        if (!['png', 'webp', 'jpeg', 'jpg'].includes(to)) {
          throw new AppError('INVALID_PARAMS', 'Target format must be png, webp, or jpeg.', 400);
        }
        const ext = to === 'jpeg' ? 'jpg' : to;
        const quality = Math.round(clampNumber(req.body?.quality, 1, 100, 90));
        const outPath = path.join(workDir, `out.${ext}`);

        const args = ['-protocol_whitelist', 'file', '-i', uploadedPath];
        if (ext === 'webp') {
          args.push('-c:v', 'libwebp', '-quality', String(quality));
        } else if (ext === 'jpg') {
          const qScale = Math.max(2, Math.min(31, Math.round(31 - (quality / 100) * 29)));
          args.push('-q:v', String(qScale));
        }
        args.push(outPath);

        await runFfmpeg(args, 1);
        const outBytes = await fs.readFile(outPath);
        const mime =
          ext === 'webp' ? 'image/webp' : ext === 'jpg' ? 'image/jpeg' : 'image/png';
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Disposition', `attachment; filename="sticker.${ext}"`);
        res.send(outBytes);
      } catch (err) {
        next(err);
      } finally {
        if (uploadedPath) await fs.unlink(uploadedPath).catch(() => {});
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );

  // Async Job: Video -> GIF
  app.post(
    '/api/v1/video/to-gif',
    heavyJobLimiter,
    upload.single('file'),
    async (req, res, next) => {
      const uploadedPath = req.file?.path;
      const jobId = JobManager.newId();
      let jobDir: string | null = null;
      try {
        if (!req.file || !uploadedPath) {
          throw new AppError('INVALID_PARAMS', 'Please attach an MP4 or WEBM video.', 400);
        }
        if (req.file.size > LIMITS.maxVideoBytes) {
          throw new AppError(
            'FILE_TOO_LARGE',
            `Video is ${(req.file.size / (1024 * 1024)).toFixed(1)} MB. The limit is 100 MB.`,
            413,
            { limitBytes: LIMITS.maxVideoBytes },
          );
        }

        const kind = sniffMagicBytes(await readHead(uploadedPath));
        if (!kind || !['mp4', 'webm'].includes(kind)) {
          throw new AppError(
            'UNSUPPORTED_TYPE',
            'Unsupported video format. Upload an MP4 or WEBM file.',
            415,
          );
        }

        const probe = await probeVideo(uploadedPath);
        if (probe.durationSec <= 0) {
          throw new AppError('CORRUPT_FILE', 'Video has zero duration or is unreadable.', 422);
        }

        const start = clampNumber(req.body?.start, 0, Math.max(0, probe.durationSec - 0.1), 0);
        const requestedEnd = clampNumber(
          req.body?.end,
          start + 0.1,
          probe.durationSec,
          Math.min(probe.durationSec, start + LIMITS.maxClipSeconds),
        );
        const dur = Math.min(LIMITS.maxClipSeconds, Math.max(0.2, requestedEnd - start));
        const fps = Math.round(clampNumber(req.body?.fps, 1, LIMITS.maxFps, 15));
        const width = Math.round(
          clampNumber(req.body?.width, 64, LIMITS.maxOutputGifWidth, 480),
        );
        // Ensure even width
        const safeWidth = width % 2 === 0 ? width : width - 1;

        jobDir = await jobManager.createJobDir(jobId);
        const inPath = path.join(jobDir, `input.${kind}`);
        const outPath = path.join(jobDir, 'output.gif');
        await fs.rename(uploadedPath, inPath);

        const job = await jobManager.submit('video_to_gif', jobId, jobDir, async (j) => {
          const vf = `fps=${fps},scale=${safeWidth}:-2:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5`;
          await runFfmpeg(
            [
              '-protocol_whitelist',
              'file',
              '-ss',
              start.toFixed(3),
              '-t',
              dur.toFixed(3),
              '-i',
              inPath,
              '-vf',
              vf,
              '-loop',
              '0',
              outPath,
            ],
            dur,
            (p) => {
              j.progress = p;
            },
            (proc) => {
              j.activeProc = proc;
            },
          );

          const head = await readHead(outPath, 6);
          if (sniffMagicBytes(head) !== 'gif') {
            throw new AppError('PROCESSING_FAILED', 'Generated output was not a valid GIF.', 500);
          }
          const stat = await fs.stat(outPath);
          const gifMeta = await probeGif(outPath);
          j.resultPath = outPath;
          j.resultMeta = {
            bytes: stat.size,
            mime: 'image/gif',
            filename: 'clip.gif',
            width: gifMeta.width,
            height: gifMeta.height,
            frames: gifMeta.frames,
            durationMs: Math.round(dur * 1000),
          };
        });

        res.status(202).json({
          jobId: job.id,
          statusUrl: `/api/v1/jobs/${job.id}`,
        });
      } catch (err) {
        if (uploadedPath) await fs.unlink(uploadedPath).catch(() => {});
        if (jobDir) await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
        next(err);
      }
    },
  );

  // Async Job: GIF Compress
  app.post(
    '/api/v1/gif/compress',
    heavyJobLimiter,
    upload.single('file'),
    async (req, res, next) => {
      const uploadedPath = req.file?.path;
      const jobId = JobManager.newId();
      let jobDir: string | null = null;
      try {
        if (!req.file || !uploadedPath) {
          throw new AppError('INVALID_PARAMS', 'Please attach a GIF file.', 400);
        }
        if (req.file.size > LIMITS.maxGifBytes) {
          throw new AppError(
            'FILE_TOO_LARGE',
            `GIF is ${(req.file.size / (1024 * 1024)).toFixed(1)} MB. The limit is 25 MB.`,
            413,
          );
        }
        const kind = sniffMagicBytes(await readHead(uploadedPath));
        if (kind !== 'gif') {
          throw new AppError('UNSUPPORTED_TYPE', 'Please upload a valid GIF file.', 415);
        }

        const gifInfo = await probeGif(uploadedPath);
        if (gifInfo.frames > LIMITS.maxGifFrames) {
          throw new AppError(
            'TOO_MANY_FRAMES',
            `GIF has ${gifInfo.frames} frames; the limit is ${LIMITS.maxGifFrames}.`,
            422,
          );
        }
        if (gifInfo.width > LIMITS.maxGifSidePx || gifInfo.height > LIMITS.maxGifSidePx) {
          throw new AppError(
            'DIMENSIONS_TOO_LARGE',
            `GIF dimensions (${gifInfo.width}x${gifInfo.height}) exceed ${LIMITS.maxGifSidePx}px.`,
            422,
          );
        }

        const level = Math.round(clampNumber(req.body?.level, 1, 5, 3));
        const maxWidthRaw = req.body?.maxWidth ? Number(req.body.maxWidth) : 0;
        const maxWidth =
          Number.isFinite(maxWidthRaw) && maxWidthRaw >= 64
            ? Math.min(LIMITS.maxOutputGifWidth, Math.round(maxWidthRaw))
            : null;
        const originalBytes = req.file.size;

        const colorMap: Record<number, number> = { 1: 224, 2: 160, 3: 112, 4: 72, 5: 44 };
        const bayerMap: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
        const colors = colorMap[level] ?? 112;
        const bayer = bayerMap[level] ?? 3;

        jobDir = await jobManager.createJobDir(jobId);
        const inPath = path.join(jobDir, 'input.gif');
        const outPath = path.join(jobDir, 'compressed.gif');
        await fs.rename(uploadedPath, inPath);

        const job = await jobManager.submit('gif_compress', jobId, jobDir, async (j) => {
          const filters: string[] = [];
          if (level >= 4) {
            filters.push(level === 5 ? 'fps=12' : 'fps=15');
          }
          if (maxWidth && maxWidth < gifInfo.width) {
            const w = maxWidth % 2 === 0 ? maxWidth : maxWidth - 1;
            filters.push(`scale=${w}:-2:flags=lanczos`);
          }
          const prefix = filters.length > 0 ? `${filters.join(',')},` : '';
          const vf = `${prefix}split[s0][s1];[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=${bayer}`;

          await runFfmpeg(
            ['-protocol_whitelist', 'file', '-i', inPath, '-vf', vf, '-loop', '0', outPath],
            Math.max(1, gifInfo.durationMs / 1000),
            (p) => {
              j.progress = p;
            },
            (proc) => {
              j.activeProc = proc;
            },
          );

          const stat = await fs.stat(outPath);
          const outMeta = await probeGif(outPath);
          const reduced = stat.size < originalBytes;

          j.resultPath = outPath;
          j.resultMeta = {
            bytes: stat.size,
            originalBytes,
            reduced,
            mime: 'image/gif',
            filename: 'compressed.gif',
            width: outMeta.width,
            height: outMeta.height,
            frames: outMeta.frames,
            durationMs: outMeta.durationMs || gifInfo.durationMs,
          };
        });

        res.status(202).json({ jobId: job.id, statusUrl: `/api/v1/jobs/${job.id}` });
      } catch (err) {
        if (uploadedPath) await fs.unlink(uploadedPath).catch(() => {});
        if (jobDir) await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
        next(err);
      }
    },
  );

  // Async Job: GIF -> Animated Sticker (WebP / APNG / GIF)
  app.post(
    '/api/v1/gif/to-sticker',
    heavyJobLimiter,
    upload.single('file'),
    async (req, res, next) => {
      const uploadedPath = req.file?.path;
      const jobId = JobManager.newId();
      let jobDir: string | null = null;
      try {
        if (!req.file || !uploadedPath) {
          throw new AppError('INVALID_PARAMS', 'Please attach a GIF file.', 400);
        }
        if (req.file.size > LIMITS.maxGifBytes) {
          throw new AppError('FILE_TOO_LARGE', 'GIF exceeds the 25 MB limit.', 413);
        }
        const kind = sniffMagicBytes(await readHead(uploadedPath));
        if (kind !== 'gif') {
          throw new AppError('UNSUPPORTED_TYPE', 'Please upload a valid GIF file.', 415);
        }

        const gifInfo = await probeGif(uploadedPath);
        const maxFrames = Math.round(
          clampNumber(req.body?.maxFrames, 1, LIMITS.maxGifFrames, 120),
        );
        if (gifInfo.frames > LIMITS.maxGifFrames) {
          throw new AppError(
            'TOO_MANY_FRAMES',
            `GIF has ${gifInfo.frames} frames; limit is ${LIMITS.maxGifFrames}.`,
            422,
          );
        }

        const fmt = String(req.body?.format || 'webp').toLowerCase();
        if (!['webp', 'apng', 'gif'].includes(fmt)) {
          throw new AppError('INVALID_PARAMS', 'Format must be webp, apng, or gif.', 400);
        }

        const outline = Math.round(clampNumber(req.body?.outline, 0, 20, 6));
        const outlineColor = parseHexColor(req.body?.outlineColor);
        const tolerance = clampNumber(req.body?.tolerance, 8, 120, 38);

        jobDir = await jobManager.createJobDir(jobId);
        const inPath = path.join(jobDir, 'input.gif');
        const framesDir = path.join(jobDir, 'frames');
        const outFramesDir = path.join(jobDir, 'out_frames');
        await fs.mkdir(framesDir, { recursive: true });
        await fs.mkdir(outFramesDir, { recursive: true });
        await fs.rename(uploadedPath, inPath);

        const job = await jobManager.submit('gif_to_sticker', jobId, jobDir, async (j) => {
          // 1. Extract RGBA PNG frames via FFmpeg
          await runFfmpeg(
            [
              '-protocol_whitelist',
              'file',
              '-i',
              inPath,
              '-vsync',
              '0',
              '-frames:v',
              String(maxFrames),
              path.join(framesDir, 'f_%04d.png'),
            ],
            Math.max(1, gifInfo.durationMs / 1000),
            undefined,
            (proc) => {
              j.activeProc = proc;
            },
          );

          const files = (await fs.readdir(framesDir))
            .filter((f) => f.endsWith('.png'))
            .sort();
          if (files.length === 0) {
            throw new AppError('CORRUPT_FILE', 'No frames could be extracted from this GIF.', 422);
          }

          // 2. Process each frame (remove background + add outline)
          let outW = gifInfo.width;
          let outH = gifInfo.height;

          for (let i = 0; i < files.length; i++) {
            if (j.cancelled) return;
            const frameBuf = await fs.readFile(path.join(framesDir, files[i]));
            const rgba = decodePngRgba(frameBuf);
            const cut = removeBackgroundRGBA(rgba, { tolerance, feather: 10, trim: false });
            const outlined = addOutlineRGBA(cut, outline, outlineColor);
            outW = outlined.width;
            outH = outlined.height;
            const outPng = encodePngRgba(outlined.data, outlined.width, outlined.height);
            await fs.writeFile(path.join(outFramesDir, files[i]), outPng);
            j.progress = 0.1 + 0.7 * ((i + 1) / files.length);
          }

          // 3. Reassemble into animated WebP, APNG, or GIF
          const fps =
            gifInfo.durationMs > 0
              ? Math.max(4, Math.min(30, Math.round((files.length * 1000) / gifInfo.durationMs)))
              : 12;

          const ext = fmt === 'apng' ? 'png' : fmt;
          const outPath = path.join(jobDir!, `sticker.${ext}`);
          const inputPattern = path.join(outFramesDir, 'f_%04d.png');

          if (fmt === 'webp') {
            await runFfmpeg(
              [
                '-framerate',
                String(fps),
                '-i',
                inputPattern,
                '-c:v',
                'libwebp_anim',
                '-lossless',
                '0',
                '-quality',
                '85',
                '-loop',
                '0',
                outPath,
              ],
              files.length / fps,
              (p) => {
                j.progress = 0.8 + p * 0.18;
              },
              (proc) => {
                j.activeProc = proc;
              },
            );
          } else if (fmt === 'apng') {
            await runFfmpeg(
              [
                '-framerate',
                String(fps),
                '-i',
                inputPattern,
                '-f',
                'apng',
                '-plays',
                '0',
                outPath,
              ],
              files.length / fps,
              (p) => {
                j.progress = 0.8 + p * 0.18;
              },
              (proc) => {
                j.activeProc = proc;
              },
            );
          } else {
            await runFfmpeg(
              [
                '-framerate',
                String(fps),
                '-i',
                inputPattern,
                '-vf',
                'split[s0][s1];[s0]palettegen=reserve_transparent=1[p];[s1][p]paletteuse=alpha_threshold=128',
                '-loop',
                '0',
                outPath,
              ],
              files.length / fps,
              (p) => {
                j.progress = 0.8 + p * 0.18;
              },
              (proc) => {
                j.activeProc = proc;
              },
            );
          }

          const stat = await fs.stat(outPath);
          const mime =
            fmt === 'webp' ? 'image/webp' : fmt === 'apng' ? 'image/png' : 'image/gif';

          j.resultPath = outPath;
          j.resultMeta = {
            bytes: stat.size,
            mime,
            filename: fmt === 'apng' ? 'animated-sticker.apng.png' : `animated-sticker.${fmt}`,
            width: outW,
            height: outH,
            frames: files.length,
            durationMs: gifInfo.durationMs,
          };
        });

        res.status(202).json({ jobId: job.id, statusUrl: `/api/v1/jobs/${job.id}` });
      } catch (err) {
        if (uploadedPath) await fs.unlink(uploadedPath).catch(() => {});
        if (jobDir) await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
        next(err);
      }
    },
  );

  // Job Status
  app.get('/api/v1/jobs/:id', (req, res) => {
    const job = jobManager.getJob(req.params.id);
    if (!job) {
      res.status(404).json({
        error: {
          code: 'JOB_NOT_FOUND',
          message: 'Job not found or already cleaned up.',
          details: {},
        },
      });
      return;
    }
    res.json({
      id: job.id,
      kind: job.kind,
      status: job.status,
      progress: job.progress,
      result: job.resultMeta,
      error: job.error,
    });
  });

  // Job Result Download (deletes temp dir afterwards)
  app.get('/api/v1/jobs/:id/result', async (req, res, next) => {
    try {
      const job = jobManager.getJob(req.params.id);
      if (!job) {
        throw new AppError('JOB_NOT_FOUND', 'Job not found or expired.', 404);
      }
      if (job.status !== 'done' || !job.resultPath || !job.resultMeta) {
        throw new AppError('INVALID_PARAMS', 'Job result is not ready yet.', 400);
      }
      const bytes = await fs.readFile(job.resultPath);
      res.setHeader('Content-Type', job.resultMeta.mime);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${job.resultMeta.filename}"`,
      );
      res.send(bytes);

      // Clean up after delivering result
      await jobManager.deleteJob(job.id);
    } catch (err) {
      next(err);
    }
  });

  // Cancel / Delete Job
  app.delete('/api/v1/jobs/:id', async (req, res) => {
    const deleted = await jobManager.deleteJob(req.params.id);
    res.json({ deleted });
  });

  // Global API Error Handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: {
            code: 'FILE_TOO_LARGE',
            message: 'File exceeds the 100 MB maximum upload size.',
            details: { limitBytes: LIMITS.maxVideoBytes },
          },
        });
        return;
      }
      res.status(400).json({
        error: { code: 'INVALID_PARAMS', message: err.message, details: {} },
      });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, details: err.details },
      });
      return;
    }
    console.error('[api error]', err);
    res.status(500).json({
      error: {
        code: 'PROCESSING_FAILED',
        message: 'Something went wrong while processing your request.',
        details: {},
      },
    });
  });

  // Vite dev middleware or static production serving
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `StickerVault listening on http://localhost:${PORT} (ffmpeg=${caps.ffmpeg}, ffprobe=${caps.ffprobe})`,
    );
  });
}

void startServer();
