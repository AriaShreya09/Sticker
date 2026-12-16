import { create } from 'zustand';
import type { ToolId } from '../types/tools';

export type ThemeMode = 'dark' | 'light';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

export interface FileHandoff {
  files: File[];
  targetTool?: ToolId;
  createdAt: number;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('sv_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

interface AppState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;

  handoff: FileHandoff | null;
  setHandoff: (files: File[], targetTool?: ToolId) => void;
  clearHandoff: () => void;

  toasts: ToastMessage[];
  pushToast: (kind: ToastMessage['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: getInitialTheme(),
  setTheme: (theme) => {
    try {
      localStorage.setItem('sv_theme', theme);
    } catch {
      // ignore
    }
    set({ theme });
  },
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  handoff: null,
  setHandoff: (files, targetTool) =>
    set({ handoff: { files, targetTool, createdAt: Date.now() } }),
  clearHandoff: () => set({ handoff: null }),

  toasts: [],
  pushToast: (kind, message) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    if (kind !== 'error') {
      setTimeout(() => {
        get().dismissToast(id);
      }, 4000);
    }
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
