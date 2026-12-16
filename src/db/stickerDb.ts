import Dexie, { type Table } from 'dexie';
import type { ToolId } from '../types/tools';
import { createThumbnailBlob, getBlobImageDimensions } from '../lib/download';

export interface StickerItem {
  id: string;
  name: string;
  kind: 'static' | 'animated';
  mime: 'image/png' | 'image/webp' | 'image/gif';
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  bytes: number;
  favourite: boolean;
  packIds: string[];
  sourceTool: ToolId;
  createdAt: number;
}

export interface ProjectRecord {
  id: string;
  tool: ToolId;
  title: string;
  settings: Record<string, unknown>;
  inputThumb?: Blob;
  updatedAt: number;
}

export interface DownloadRecord {
  id: string;
  name: string;
  tool: ToolId;
  bytes: number;
  at: number;
}

export interface StickerPack {
  id: string;
  name: string;
  stickerIds: string[];
  createdAt: number;
}

class StickerVaultDB extends Dexie {
  stickers!: Table<StickerItem, string>;
  projects!: Table<ProjectRecord, string>;
  history!: Table<DownloadRecord, string>;
  packs!: Table<StickerPack, string>;

  constructor() {
    super('stickervault_db');
    this.version(1).stores({
      stickers: 'id, kind, favourite, sourceTool, createdAt',
      projects: 'id, tool, updatedAt',
      history: 'id, tool, at',
      packs: 'id, createdAt',
    });
  }
}

export const db = new StickerVaultDB();

export async function saveStickerToLibrary(params: {
  name: string;
  blob: Blob;
  kind: 'static' | 'animated';
  sourceTool: ToolId;
  width?: number;
  height?: number;
}): Promise<StickerItem> {
  const dims =
    params.width && params.height
      ? { width: params.width, height: params.height }
      : await getBlobImageDimensions(params.blob);
  const thumb = await createThumbnailBlob(params.blob);
  const mime =
    params.blob.type === 'image/webp'
      ? 'image/webp'
      : params.blob.type === 'image/gif'
        ? 'image/gif'
        : 'image/png';

  const item: StickerItem = {
    id: crypto.randomUUID(),
    name: params.name,
    kind: params.kind,
    mime,
    blob: params.blob,
    thumb,
    width: dims.width,
    height: dims.height,
    bytes: params.blob.size,
    favourite: false,
    packIds: [],
    sourceTool: params.sourceTool,
    createdAt: Date.now(),
  };

  await db.stickers.add(item);
  return item;
}

export async function saveProjectSnapshot(
  tool: ToolId,
  title: string,
  settings: Record<string, unknown>,
  thumbBlob?: Blob,
): Promise<void> {
  try {
    const thumb = thumbBlob ? await createThumbnailBlob(thumbBlob, 140) : undefined;
    await db.projects.put({
      id: `${tool}:${title}`,
      tool,
      title,
      settings,
      inputThumb: thumb,
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore non-fatal storage errors
  }
}

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    db.stickers.clear(),
    db.projects.clear(),
    db.history.clear(),
    db.packs.clear(),
  ]);
}
