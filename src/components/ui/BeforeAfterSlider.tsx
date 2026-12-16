import { MoveHorizontal } from 'lucide-react';
import { useRef, useState } from 'react';

interface BeforeAfterSliderProps {
  beforeSrc: string;
  afterSrc: string;
  beforeAlt?: string;
  afterAlt?: string;
  afterBgClass?: string;
  afterBgStyle?: React.CSSProperties;
}

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeAlt = 'Original image before processing',
  afterAlt = 'Processed transparent cutout',
  afterBgClass = 'checker',
  afterBgStyle,
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(50);

  const updateFromPointer = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.min(100, Math.max(0, pct)));
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full max-w-[540px] aspect-square mx-auto overflow-hidden rounded-2xl border border-[var(--border)] select-none touch-none"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1) updateFromPointer(e.clientX);
      }}
    >
      {/* After (full underneath on checkerboard or custom background) */}
      <div
        className={`absolute inset-0 flex items-center justify-center p-4 ${afterBgClass}`}
        style={afterBgStyle}
      >
        <img
          src={afterSrc}
          alt={afterAlt}
          className="max-h-full max-w-full object-contain pointer-events-none"
        />
      </div>

      {/* Before (clipped by pos%) */}
      <div
        className="absolute inset-0 flex items-center justify-center p-4 bg-[var(--surface-2)]"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      >
        <img
          src={beforeSrc}
          alt={beforeAlt}
          className="max-h-full max-w-full object-contain pointer-events-none"
        />
      </div>

      {/* Labels */}
      <span className="pointer-events-none absolute top-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
        Before
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
        After
      </span>

      {/* Divider + Handle */}
      <div
        className="absolute inset-y-0 w-0.5 bg-white shadow"
        style={{ left: `${pos}%` }}
      >
        <button
          type="button"
          role="slider"
          aria-label="Before and after comparison divider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pos)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 2;
            if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - step));
            if (e.key === 'ArrowRight') setPos((p) => Math.min(100, p + step));
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-lg cursor-ew-resize"
        >
          <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
