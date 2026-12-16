import {
  Clapperboard,
  Eraser,
  Film,
  Minimize2,
  PenTool,
  Sparkles,
  Sticker,
} from 'lucide-react';
import type { ToolId } from '../../types/tools';

export function ToolIcon({
  id,
  className = 'w-5 h-5',
}: {
  id: ToolId;
  className?: string;
}) {
  switch (id) {
    case 'image-to-sticker':
      return <Sticker className={className} aria-hidden="true" />;
    case 'background-remover':
      return <Eraser className={className} aria-hidden="true" />;
    case 'gif-extractor':
      return <Film className={className} aria-hidden="true" />;
    case 'video-to-gif':
      return <Clapperboard className={className} aria-hidden="true" />;
    case 'gif-to-sticker':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'sticker-editor':
      return <PenTool className={className} aria-hidden="true" />;
    case 'gif-compressor':
      return <Minimize2 className={className} aria-hidden="true" />;
  }
}

export function BrandLogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sv-nav-grad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7c3aed" />
          <stop offset="55%" stopColor="#a855f7" />
          <stop offset="100%" stopColor="#d946ef" />
        </linearGradient>
        <linearGradient id="sv-nav-fold" x1="40" y1="40" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e9d5ff" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
      </defs>
      <path
        d="M16 8h32a8 8 0 0 1 8 8v24L40 56H16a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8Z"
        fill="url(#sv-nav-grad)"
      />
      <path d="M40 40h16L40 56V40Z" fill="url(#sv-nav-fold)" />
      <path
        d="M24 27l5-5 5 5-5 5-5-5Zm9 9 6-6 4 4-6 6-4-4Z"
        fill="#ffffff"
        fillOpacity="0.95"
      />
    </svg>
  );
}
