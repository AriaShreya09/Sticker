import { type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { LIMITS } from './config';
import { AppError } from './validation';

export type JobStatus = 'queued' | 'processing' | 'done' | 'failed' | 'expired';

export interface JobResultMeta {
  bytes: number;
  mime: string;
  filename: string;
  width: number;
  height: number;
  frames?: number;
  durationMs?: number;
  originalBytes?: number;
  reduced?: boolean;
}

export interface JobRecord {
  id: string;
  kind: 'video_to_gif' | 'gif_compress' | 'gif_to_sticker';
  dir: string;
  status: JobStatus;
  progress: number;
  resultPath: string | null;
  resultMeta: JobResultMeta | null;
  error: { code: string; message: string } | null;
  createdAt: number;
  activeProc: ChildProcess | null;
  cancelled: boolean;
}

type JobRunner = (job: JobRecord) => Promise<void>;

export class JobManager {
  private jobs = new Map<string, JobRecord>();
  private activeCount = 0;
  private queue: Array<{ job: JobRecord; runner: JobRunner }> = [];
  private sweepTimer: NodeJS.Timeout | null = null;

  async init(): Promise<void> {
    await fs.rm(LIMITS.tempRoot, { recursive: true, force: true });
    await fs.mkdir(LIMITS.tempRoot, { recursive: true });
    this.sweepTimer = setInterval(() => {
      void this.sweepExpired();
    }, 60_000);
    this.sweepTimer.unref();
  }

  async createJobDir(id: string): Promise<string> {
    const dir = path.join(LIMITS.tempRoot, id);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }

  async submit(
    kind: JobRecord['kind'],
    id: string,
    dir: string,
    runner: JobRunner,
  ): Promise<JobRecord> {
    if (this.queue.length >= LIMITS.maxQueuedJobs) {
      await fs.rm(dir, { recursive: true, force: true });
      throw new AppError(
        'SERVER_BUSY',
        'Server is busy with other jobs. Please try again in a moment.',
        503,
      );
    }

    const job: JobRecord = {
      id,
      kind,
      dir,
      status: 'queued',
      progress: 0,
      resultPath: null,
      resultMeta: null,
      error: null,
      createdAt: Date.now(),
      activeProc: null,
      cancelled: false,
    };

    this.jobs.set(id, job);
    this.queue.push({ job, runner });
    void this.pump();
    return job;
  }

  private async pump(): Promise<void> {
    while (this.activeCount < LIMITS.maxHeavyJobs && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next || next.job.cancelled) continue;
      this.activeCount++;
      void this.execute(next.job, next.runner).finally(() => {
        this.activeCount--;
        void this.pump();
      });
    }
  }

  private async execute(job: JobRecord, runner: JobRunner): Promise<void> {
    if (job.cancelled) return;
    job.status = 'processing';
    job.progress = 0.02;
    try {
      await runner(job);
      if (job.cancelled) return;
      job.status = 'done';
      job.progress = 1;
    } catch (err) {
      if (job.cancelled) return;
      job.status = 'failed';
      if (err instanceof AppError) {
        job.error = { code: err.code, message: err.message };
      } else {
        console.error('[job error]', err);
        job.error = {
          code: 'PROCESSING_FAILED',
          message: 'Something went wrong while processing this file.',
        };
      }
      await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  getJob(id: string): JobRecord | undefined {
    return this.jobs.get(id);
  }

  async deleteJob(id: string): Promise<boolean> {
    const job = this.jobs.get(id);
    if (!job) return false;
    job.cancelled = true;
    if (job.activeProc) {
      job.activeProc.kill('SIGKILL');
      job.activeProc = null;
    }
    this.jobs.delete(id);
    await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
    return true;
  }

  async sweepExpired(): Promise<void> {
    const cutoff = Date.now() - LIMITS.jobTtlSeconds * 1000;
    for (const [id, job] of this.jobs.entries()) {
      if (job.createdAt < cutoff && job.status !== 'processing') {
        job.status = 'expired';
        await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
        this.jobs.delete(id);
      }
    }
  }

  static newId(): string {
    return crypto.randomBytes(12).toString('hex');
  }
}
