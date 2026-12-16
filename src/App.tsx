import { Component, type ReactNode, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { ToastContainer } from './components/ui/ToastContainer';
import { AllToolsPage } from './pages/AllToolsPage';
import { HomePage } from './pages/HomePage';
import { MyStickersPage } from './pages/MyStickersPage';
import { PricingPage } from './pages/PricingPage';
import { BackgroundRemoverPage } from './pages/tools/BackgroundRemoverPage';
import { GifCompressorPage } from './pages/tools/GifCompressorPage';
import { GifExtractorPage } from './pages/tools/GifExtractorPage';
import { GifToStickerPage } from './pages/tools/GifToStickerPage';
import { ImageToStickerPage } from './pages/tools/ImageToStickerPage';
import { StickerEditorPage } from './pages/tools/StickerEditorPage';
import { VideoToGifPage } from './pages/tools/VideoToGifPage';
import { useAppStore } from './store/useAppStore';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center bg-[var(--bg)] text-[var(--text)]">
          <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            An unexpected UI error occurred. Your saved stickers remain safe in browser storage.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white brand-gradient-bg cursor-pointer"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
  }, [theme]);

  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
          <Navbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/tools" element={<AllToolsPage />} />
              <Route path="/tools/image-to-sticker" element={<ImageToStickerPage />} />
              <Route path="/tools/background-remover" element={<BackgroundRemoverPage />} />
              <Route path="/tools/gif-extractor" element={<GifExtractorPage />} />
              <Route path="/tools/video-to-gif" element={<VideoToGifPage />} />
              <Route path="/tools/gif-to-sticker" element={<GifToStickerPage />} />
              <Route path="/tools/sticker-editor" element={<StickerEditorPage />} />
              <Route path="/tools/gif-compressor" element={<GifCompressorPage />} />
              <Route path="/my-stickers" element={<MyStickersPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
          <ToastContainer />
        </div>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
