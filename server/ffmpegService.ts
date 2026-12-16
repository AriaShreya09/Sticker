import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { LIMITS } from './config';
import { AppError } from './validation';

export interface Capabilities {
  ffmpeg: boolean;
  ffprobe: boolean;
  imagemagick: boolean;
}

let cachedCaps: Capabilities | null = null;

function checkCmd(cmd: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export async function getCapabilities(): Promise<Capabilities> {
  if (cachedCaps) return cachedCaps;
  const [ffmpeg, ffprobe, imagemagick] = await Promise.all([
    checkCmd('ffmpeg', ['-version']),
    checkCmd('ffprobe', ['-version']),
    checkCmd('convert', ['-version']),
  ]);
  cachedCaps = { ffmpeg, ffprobe, imagemagick };
  return cachedCaps;
}

export interface VideoProbe {
  width: number;
  height: number;
  durationSec: number;
  hasVideo: boolean;
}

export function probeVideo(filePath: string): Promise<VideoProbe> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ]);
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => chunks.push(c));
    proc.on('error', () =>
      reject(new AppError('PROCESSING_FAILED', 'ffprobe is unavailable.', 500)),
    );
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new AppError('CORRUPT_FILE', 'We could not read this video file.', 422));
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const vStream = (parsed.streams || []).find(
          (s: { codec_type?: string }) => s.codec_type === 'video',
        );
        if (!vStream) {
          reject(
            new AppError('CORRUPT_FILE', 'This file does not contain a video stream.', 422),
          );
          return;
        }
        const duration = Number(vStream.duration || parsed.format?.duration || 0);
        resolve({
          width: Number(vStream.width || 0),
          height: Number(vStream.height || 0),
          durationSec: Number.isFinite(duration) ? duration : 0,
          hasVideo: true,
        });
      } catch {
        reject(new AppError('CORRUPT_FILE', 'We could not inspect this video file.', 422));
      }
    });
  });
}

export interface GifProbe {
  width: number;
  height: number;
  frames: number;
  durationMs: number;
}

export function probeGif(filePath: string): Promise<GifProbe> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,nb_read_frames,duration',
      '-print_format',
      'json',
      filePath,
    ]);
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => chunks.push(c));
    proc.on('error', () =>
      reject(new AppError('PROCESSING_FAILED', 'ffprobe is unavailable.', 500)),
    );
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new AppError('CORRUPT_FILE', 'We could not read this GIF file.', 422));
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const s = parsed.streams?.[0];
        if (!s) {
          reject(new AppError('CORRUPT_FILE', 'No visual stream found in GIF.', 422));
          return;
        }
        const frames = Number(s.nb_read_frames || 1);
        const durSec = Number(s.duration || 0);
        resolve({
          width: Number(s.width || 0),
          height: Number(s.height || 0),
          frames: Number.isFinite(frames) && frames > 0 ? frames : 1,
          durationMs: Math.round((Number.isFinite(durSec) ? durSec : 0) * 1000),
        });
      } catch {
        reject(new AppError('CORRUPT_FILE', 'Failed to inspect GIF metadata.', 422));
      }
    });
  });
}

export function runFfmpeg(
  args: string[],
  durationSec: number,
  onProgress?: (p: number) => void,
  onSpawn?: (proc: ChildProcess) => void,
  timeoutMs = LIMITS.ffmpegTimeoutMs,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...args];
    const proc = spawn('ffmpeg', cmd, { stdio: ['ignore', 'pipe', 'pipe'] });
    if (onSpawn) onSpawn(proc);

    let settled = false;
    const stderrLines: string[] = [];

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill('SIGKILL');
      reject(new AppError('PROCESSING_TIMEOUT', 'Processing took too long and timed out.', 504));
    }, timeoutMs);

    let stdoutBuf = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (line.startsWith('out_time_us=') || line.startsWith('out_time_ms=')) {
          const val = Number(line.split('=')[1] || 0);
          if (durationSec > 0 && Number.isFinite(val) && onProgress) {
            onProgress(Math.min(0.98, Math.max(0.02, val / 1_000_000 / durationSec)));
          }
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrLines.push(chunk.toString('utf8'));
      if (stderrLines.length > 30) stderrLines.shift();
    });

    proc.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new AppError('PROCESSING_FAILED', 'Could not launch FFmpeg.', 500));
    });

    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        console.error('[ffmpeg error]', stderrLines.join('').slice(-600));
        reject(new AppError('PROCESSING_FAILED', 'We could not process this file.', 422));
      }
    });
  });
}

export async function decodeToPngBuffer(filePath: string, jobDir: string): Promise<Buffer> {
  const outPng = path.join(jobDir, 'decoded.png');
  await runFfmpeg(['-protocol_whitelist', 'file', '-i', filePath, '-frames:v', '1', outPng], 1);
  return fs.readFile(outPng);
}

export function encodePngRgba(data: Uint8Array, width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  return PNG.sync.write(png);
}

export function decodePngRgba(buf: Buffer): { data: Uint8Array; width: number; height: number } {
  const png = PNG.sync.read(buf);
  return {
    data: new Uint8Array(png.data),
    width: png.width,
    height: png.height,
  };
}
