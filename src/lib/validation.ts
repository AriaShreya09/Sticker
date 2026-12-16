import { DEFAULT_LIMITS, TOOLS, type ToolDefinition } from '../types/tools';

export type DetectedKind = 'png' | 'jpg' | 'webp' | 'gif' | 'mp4' | 'webm';

export interface FileValidationResult {
  ok: boolean;
  kind?: DetectedKind;
  errorCode?: string;
  errorMessage?: string;
  suggestedTools?: ToolDefinition[];
}

export function sniffFileHeader(bytes: Uint8Array): DetectedKind | null {
  if (bytes.length < 4) return null;
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return 'mp4';
  }
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'webm';
  }
  return null;
}

export function getSuggestedToolsForKind(kind: DetectedKind): ToolDefinition[] {
  return TOOLS.filter((t) => t.accepts.includes(kind));
}

export function validateFileMeta(
  file: { name: string; size: number },
  headerBytes: Uint8Array,
  allowedKinds?: DetectedKind[],
): FileValidationResult {
  if (file.size === 0) {
    return {
      ok: false,
      errorCode: 'CORRUPT_FILE',
      errorMessage: 'This file is empty (0 bytes). Try another file.',
    };
  }

  const kind = sniffFileHeader(headerBytes);
  if (!kind) {
    const ext = file.name.includes('.') ? `.${file.name.split('.').pop()?.toLowerCase()}` : 'That file';
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_TYPE',
      errorMessage: `${ext} is not supported. Try PNG, JPG, WEBP, GIF, MP4, or WEBM.`,
    };
  }

  if (allowedKinds && !allowedKinds.includes(kind)) {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_TYPE',
      errorMessage: `This tool accepts ${allowedKinds.map((k) => k.toUpperCase()).join(', ')} files, not ${kind.toUpperCase()}.`,
    };
  }

  if (['png', 'jpg', 'webp'].includes(kind) && file.size > DEFAULT_LIMITS.maxImageBytes) {
    return {
      ok: false,
      errorCode: 'FILE_TOO_LARGE',
      errorMessage: `This image is ${formatBytes(file.size)}. The limit is 10 MB.`,
    };
  }
  if (kind === 'gif' && file.size > DEFAULT_LIMITS.maxGifBytes) {
    return {
      ok: false,
      errorCode: 'FILE_TOO_LARGE',
      errorMessage: `This GIF is ${formatBytes(file.size)}. The limit is 25 MB.`,
    };
  }
  if (['mp4', 'webm'].includes(kind) && file.size > DEFAULT_LIMITS.maxVideoBytes) {
    return {
      ok: false,
      errorCode: 'FILE_TOO_LARGE',
      errorMessage: `This video is ${formatBytes(file.size)}. The limit is 100 MB. Try trimming it first.`,
    };
  }

  return {
    ok: true,
    kind,
    suggestedTools: getSuggestedToolsForKind(kind),
  };
}

export async function validateBrowserFile(
  file: File,
  allowedKinds?: DetectedKind[],
): Promise<FileValidationResult> {
  const slice = file.slice(0, 32);
  const buf = new Uint8Array(await slice.arrayBuffer());
  return validateFileMeta({ name: file.name, size: file.size }, buf, allowedKinds);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export function truncateMiddle(name: string, maxLen = 28): string {
  if (name.length <= maxLen) return name;
  const half = Math.floor((maxLen - 3) / 2);
  return `${name.slice(0, half)}...${name.slice(name.length - half)}`;
}
