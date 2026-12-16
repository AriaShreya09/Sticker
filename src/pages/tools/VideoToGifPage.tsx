import { CheckCircle2, Download, Heart, Minimize2, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/ui/Dropzone';
import { ToolWorkspace } from '../../components/workspace/ToolWorkspace';
import { saveStickerToLibrary } from '../../db/stickerDb';
import { ClientApiError, runServerJob } from '../../lib/api';
import { downloadBlob, recordDownload, verifyOutputBlob } from '../../lib/download';
import { formatBytes, formatTimeSec, truncateMiddle } from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import { DEFAULT_LIMITS, TOOLS } from '../../types/tools';

const tool = TOOLS.find((t) => t.id === 'video-to-gif')!;

export function VideoToGifPage() {
  const navigate = useNavigate();
  const handoff = useAppStore((s) => s.handoff);
  const clearHandoff = useAppStore((s) => s.clearHandoff);
  const setHandoff = useAppStore((s) => s.setHandoff);
  const pushToast = useAppStore((s) => s.pushToast);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(4);
  const [fps, setFps] = useState(15);
  const [width, setWidth] = useState(480);
  const [loopingSelection, setLoopingSelection] = useState(false);

  const [jobState, setJobState] = useState<{
    active: boolean;
    label: string;
    percent: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frames: number;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (handoff && (!handoff.targetTool || handoff.targetTool === 'video-to-gif')) {
      const f = handoff.files[0];
      clearHandoff();
      if (f) loadVideo(f);
    }
  }, [handoff, clearHandoff]);

  const loadVideo = (file: File) => {
    setVideoFile(file);
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setErrorMsg(null);
    const url = URL.createObjectURL(file);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    const dur = Math.max(0.5, v.duration);
    setDurationSec(dur);
    setStartSec(0);
    setEndSec(Math.min(dur, DEFAULT_LIMITS.maxClipSeconds));
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !loopingSelection) return;
    if (v.currentTime >= endSec || v.currentTime < startSec) {
      v.currentTime = startSec;
    }
  };

  const togglePlaySelection = () => {
    const v = videoRef.current;
    if (!v) return;
    if (loopingSelection && !v.paused) {
      v.pause();
      setLoopingSelection(false);
    } else {
      v.currentTime = startSec;
      setLoopingSelection(true);
      void v.play();
    }
  };

  const updateStart = (val: number) => {
    const clamped = Math.max(0, Math.min(val, endSec - 0.2));
    setStartSec(clamped);
    if (endSec - clamped > DEFAULT_LIMITS.maxClipSeconds) {
      setEndSec(clamped + DEFAULT_LIMITS.maxClipSeconds);
    }
  };

  const updateEnd = (val: number) => {
    let clamped = Math.min(durationSec, Math.max(startSec + 0.2, val));
    if (clamped - startSec > DEFAULT_LIMITS.maxClipSeconds) {
      clamped = startSec + DEFAULT_LIMITS.maxClipSeconds;
    }
    setEndSec(clamped);
  };

  const handleGenerate = async () => {
    if (!videoFile) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setErrorMsg(null);
    setJobState({ active: true, label: 'Uploading video...', percent: 2 });

    try {
      const fd = new FormData();
      fd.append('file', videoFile);
      fd.append('start', startSec.toFixed(2));
      fd.append('end', endSec.toFixed(2));
      fd.append('fps', String(fps));
      fd.append('width', String(width));

      const { blob, meta } = await runServerJob('/api/v1/video/to-gif', fd, {
        signal: ctrl.signal,
        onUploadProgress: (p) => {
          setJobState({
            active: true,
            label: `Uploading video... ${Math.round(p * 100)}%`,
            percent: Math.round(p * 40),
          });
        },
        onJobProgress: (status) => {
          setJobState({
            active: true,
            label:
              status.status === 'queued'
                ? 'Queued for FFmpeg...'
                : 'Rendering palette & GIF...',
            percent: 40 + Math.round((status.progress || 0) * 60),
          });
        },
      });

      verifyOutputBlob(blob, ['image/gif']);
      const url = URL.createObjectURL(blob);
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return {
          blob,
          url,
          width: meta.width,
          height: meta.height,
          frames: meta.frames || Math.round((endSec - startSec) * fps),
        };
      });
      pushToast('success', `GIF ready (${formatBytes(blob.size)})`);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Could not render GIF.');
    } finally {
      setJobState(null);
    }
  };

  const handleDownload = async () => {
    if (!result || !videoFile) return;
    const filename = `${videoFile.name.replace(/\.[^.]+$/, '')}.gif`;
    downloadBlob(result.blob, filename);
    await recordDownload(filename, 'video-to-gif', result.blob.size);
    pushToast('success', `Downloaded ${filename}`);
  };

  const handleSave = async () => {
    if (!result || !videoFile) return;
    await saveStickerToLibrary({
      name: `${videoFile.name.replace(/\.[^.]+$/, '')} clip`,
      blob: result.blob,
      kind: 'animated',
      sourceTool: 'video-to-gif',
      width: result.width,
      height: result.height,
    });
    pushToast('success', 'Saved GIF to My Stickers');
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setVideoFile(null);
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setJobState(null);
    setErrorMsg(null);
  };

  const clipDur = Math.max(0.2, endSec - startSec);
  const approxFrames = Math.round(clipDur * fps);

  const previewNode = !videoFile ? (
    <Dropzone
      acceptAttr={tool.acceptAttr}
      formatsLabel="MP4 or WEBM · up to 100 MB · max 15 s clip"
      allowedKinds={['mp4', 'webm']}
      samples={[
        {
          label: 'Sample MP4 clip',
          url: '/samples/motion-loop.mp4',
          filename: 'motion-loop.mp4',
        },
      ]}
      onFilesAccepted={(files) => loadVideo(files[0])}
    />
  ) : (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-mono-num text-[var(--muted)]">
        <span>{truncateMiddle(videoFile.name, 32)}</span>
        <span>{formatBytes(videoFile.size)}</span>
      </div>

      {videoUrl && (
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-black">
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            className="mx-auto max-h-[340px] w-full object-contain"
          />
        </div>
      )}

      {/* Trim Range Controls */}
      {durationSec > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text)]">
              Trim range ({formatTimeSec(startSec)} – {formatTimeSec(endSec)} · {clipDur.toFixed(1)}s)
            </span>
            <button
              type="button"
              onClick={togglePlaySelection}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--brand-2)] cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>{loopingSelection ? 'Stop loop' : 'Play selection'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex justify-between text-xs text-[var(--muted)] mb-1">
                <span>Start time</span>
                <span className="font-mono-num">{formatTimeSec(startSec)}</span>
              </label>
              <input
                type="range"
                min={0}
                max={Math.max(0.2, durationSec - 0.2)}
                step={0.1}
                value={startSec}
                onChange={(e) => updateStart(Number(e.target.value))}
                className="w-full accent-[var(--brand-2)]"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs text-[var(--muted)] mb-1">
                <span>End time (max 15s clip)</span>
                <span className="font-mono-num">{formatTimeSec(endSec)}</span>
              </label>
              <input
                type="range"
                min={0.2}
                max={durationSec}
                step={0.1}
                value={endSec}
                onChange={(e) => updateEnd(Number(e.target.value))}
                className="w-full accent-[var(--brand-2)]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Rendered GIF Output */}
      {result && (
        <div className="rounded-2xl border border-[var(--success)]/40 bg-[var(--surface-2)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--success)] font-semibold">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>
                Your GIF is ready · {formatBytes(result.blob.size)} · {result.width}×{result.height} · {result.frames} frames
              </span>
            </div>
          </div>

          <div className="flex justify-center rounded-xl border border-[var(--border)] bg-black/40 p-3">
            <img
              src={result.url}
              alt="Rendered animated GIF output"
              className="max-h-[280px] object-contain"
            />
          </div>

          {result.blob.size > 8 * 1024 * 1024 && (
            <p className="text-xs text-[var(--warning)]">
              This GIF is over 8 MB. Lower the frame rate or width, or open it in GIF Compressor.
            </p>
          )}
        </div>
      )}
    </div>
  );

  const controlsNode = (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-[var(--text)]">Frame Rate</span>
          <span className="font-mono-num text-[var(--muted)]">{fps} fps</span>
        </div>
        <input
          type="range"
          min={5}
          max={30}
          value={fps}
          onChange={(e) => setFps(Number(e.target.value))}
          className="w-full accent-[var(--brand-2)]"
        />
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2">
        <span className="block text-xs font-semibold text-[var(--text)]">
          Output Width
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {[320, 480, 640, 800].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWidth(w)}
              className={`rounded-lg py-1.5 text-xs font-mono-num border cursor-pointer ${
                width === w
                  ? 'border-[var(--brand-2)] bg-[var(--brand-1)]/20 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs font-mono-num text-[var(--muted)]">
        ≈ {approxFrames} frames · {clipDur.toFixed(1)} seconds
      </div>

      <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
        <button
          type="button"
          disabled={!videoFile || Boolean(jobState)}
          onClick={() => void handleGenerate()}
          className="w-full inline-flex h-11 items-center justify-center rounded-xl text-sm font-semibold text-white brand-gradient-bg shadow-[var(--shadow-brand)] disabled:opacity-40 cursor-pointer"
        >
          {jobState ? 'Rendering...' : 'Generate GIF'}
        </button>

        {result && (
          <>
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--brand-2)] bg-[var(--surface-2)] text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download GIF</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleSave()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const f = new File([result.blob], 'clip.gif', { type: 'image/gif' });
                  setHandoff([f], 'gif-compressor');
                  navigate('/tools/gif-compressor');
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compress</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <ToolWorkspace
      tool={tool}
      hasFile={Boolean(videoFile)}
      onReset={handleReset}
      errorMessage={errorMsg}
      onRetry={() => void handleGenerate()}
      statusMessage={
        jobState
          ? jobState.label
          : result
            ? `GIF verified · ${formatBytes(result.blob.size)}`
            : 'Upload MP4 or WEBM to clip into an animated GIF'
      }
      progress={
        jobState
          ? {
              mode: 'determinate',
              percent: jobState.percent,
              label: jobState.label,
              onCancel: () => abortRef.current?.abort(),
            }
          : null
      }
      preview={previewNode}
      controls={controlsNode}
    />
  );
}
