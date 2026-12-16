import { DEFAULT_LIMITS, type LimitsInfo } from '../types/tools';

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ClientApiError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface JobStatusResponse {
  id: string;
  kind: string;
  status: 'queued' | 'processing' | 'done' | 'failed' | 'expired';
  progress: number;
  result: {
    bytes: number;
    mime: string;
    filename: string;
    width: number;
    height: number;
    frames?: number;
    durationMs?: number;
    originalBytes?: number;
    reduced?: boolean;
  } | null;
  error: { code: string; message: string } | null;
}

export function uploadWithProgress<T = unknown>(
  url: string,
  formData: FormData,
  options: {
    responseType?: 'json' | 'blob';
    onUploadProgress?: (fraction: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.responseType = options.responseType ?? 'json';

    if (options.signal) {
      if (options.signal.aborted) {
        reject(new ClientApiError('CANCELLED', 'Cancelled by user.', 0));
        return;
      }
      options.signal.addEventListener(
        'abort',
        () => {
          xhr.abort();
          reject(new ClientApiError('CANCELLED', 'Cancelled by user.', 0));
        },
        { once: true },
      );
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && options.onUploadProgress) {
        options.onUploadProgress(Math.min(1, ev.loaded / ev.total));
      }
    };

    xhr.onerror = () => {
      reject(
        new ClientApiError(
          'NETWORK_ERROR',
          'Connection lost. Check your internet and try again.',
          0,
        ),
      );
    };

    xhr.ontimeout = () => {
      reject(
        new ClientApiError(
          'PROCESSING_TIMEOUT',
          'The request timed out. Try a smaller file or shorter clip.',
          504,
        ),
      );
    };

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as T);
        return;
      }

      if (options.responseType === 'blob' && xhr.response instanceof Blob) {
        try {
          const text = await xhr.response.text();
          const parsed = JSON.parse(text);
          if (parsed?.error) {
            reject(
              new ClientApiError(parsed.error.code, parsed.error.message, xhr.status),
            );
            return;
          }
        } catch {
          // ignore parse failure
        }
      } else if (xhr.response && typeof xhr.response === 'object' && xhr.response.error) {
        reject(
          new ClientApiError(
            xhr.response.error.code,
            xhr.response.error.message,
            xhr.status,
          ),
        );
        return;
      }

      reject(
        new ClientApiError(
          'PROCESSING_FAILED',
          `Server returned status ${xhr.status}. Please try again.`,
          xhr.status,
        ),
      );
    };

    xhr.send(formData);
  });
}

export async function removeBackgroundApi(
  file: Blob,
  params: { tolerance?: number; feather?: number; trim?: boolean } = {},
  onUploadProgress?: (p: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const fd = new FormData();
  fd.append('file', file, 'input.png');
  if (params.tolerance !== undefined) fd.append('tolerance', String(params.tolerance));
  if (params.feather !== undefined) fd.append('feather', String(params.feather));
  if (params.trim !== undefined) fd.append('trim', String(params.trim));

  return uploadWithProgress<Blob>('/api/v1/background/remove', fd, {
    responseType: 'blob',
    onUploadProgress,
    signal,
  });
}

export async function convertImageApi(
  file: Blob,
  to: 'png' | 'webp' | 'jpeg',
  quality = 90,
): Promise<Blob> {
  const fd = new FormData();
  fd.append('file', file, 'image.png');
  fd.append('to', to);
  fd.append('quality', String(quality));
  return uploadWithProgress<Blob>('/api/v1/convert', fd, { responseType: 'blob' });
}

export async function runServerJob(
  endpoint: string,
  formData: FormData,
  callbacks: {
    onUploadProgress?: (p: number) => void;
    onJobProgress?: (status: JobStatusResponse) => void;
    signal?: AbortSignal;
  },
): Promise<{ blob: Blob; meta: NonNullable<JobStatusResponse['result']> }> {
  const created = await uploadWithProgress<{ jobId: string }>(endpoint, formData, {
    responseType: 'json',
    onUploadProgress: callbacks.onUploadProgress,
    signal: callbacks.signal,
  });

  const jobId = created.jobId;
  if (!jobId) {
    throw new ClientApiError('PROCESSING_FAILED', 'Server did not return a job ID.', 500);
  }

  const cancelOnAbort = () => {
    void fetch(`/api/v1/jobs/${jobId}`, { method: 'DELETE' }).catch(() => {});
  };
  callbacks.signal?.addEventListener('abort', cancelOnAbort, { once: true });

  try {
    while (true) {
      if (callbacks.signal?.aborted) {
        throw new ClientApiError('CANCELLED', 'Cancelled by user.', 0);
      }

      const res = await fetch(`/api/v1/jobs/${jobId}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new ClientApiError(
          body?.error?.code || 'PROCESSING_FAILED',
          body?.error?.message || 'Could not check job status.',
          res.status,
        );
      }

      const status: JobStatusResponse = await res.json();
      callbacks.onJobProgress?.(status);

      if (status.status === 'done' && status.result) {
        const fileRes = await fetch(`/api/v1/jobs/${jobId}/result`);
        if (!fileRes.ok) {
          throw new ClientApiError(
            'PROCESSING_FAILED',
            'Result download failed.',
            fileRes.status,
          );
        }
        const blob = await fileRes.blob();
        return { blob, meta: status.result };
      }

      if (status.status === 'failed' || status.status === 'expired') {
        throw new ClientApiError(
          status.error?.code || 'PROCESSING_FAILED',
          status.error?.message || 'Processing failed.',
          422,
        );
      }

      await new Promise((r) => setTimeout(r, 500));
    }
  } finally {
    callbacks.signal?.removeEventListener('abort', cancelOnAbort);
  }
}

export async function fetchServerLimits(): Promise<LimitsInfo> {
  try {
    const res = await fetch('/api/v1/limits');
    if (!res.ok) return DEFAULT_LIMITS;
    return (await res.json()) as LimitsInfo;
  } catch {
    return DEFAULT_LIMITS;
  }
}
