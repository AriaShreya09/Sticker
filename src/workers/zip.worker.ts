import { zipSync } from 'fflate';

export interface ZipEntryInput {
  name: string;
  buffer: ArrayBuffer;
}

self.onmessage = (ev: MessageEvent<{ entries: ZipEntryInput[] }>) => {
  try {
    const filesMap: Record<string, Uint8Array> = {};
    for (const entry of ev.data.entries) {
      filesMap[entry.name] = new Uint8Array(entry.buffer);
    }
    const zipped = zipSync(filesMap, { level: 6 });
    const blob = new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
    self.postMessage({ type: 'done', blob });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Could not create ZIP archive.',
    });
  }
};
