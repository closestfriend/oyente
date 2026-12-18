"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

export type AudioDeckHandle = {
  seekAndPlay: (seconds: number) => void;
};

type AudioDeckProps = {
  file: File;
  audioUrl: string;
  duration: number;
  onDuration: (seconds: number) => void;
};

const BAR_COUNT = 72;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00.0";
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenths}`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

function fallbackPeaks(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Array.from({ length: BAR_COUNT }, (_, idx) => {
    h = Math.imul(h ^ idx, 2654435761);
    const norm = ((h >>> 0) % 1000) / 1000;
    const env = Math.sin((idx / BAR_COUNT) * Math.PI);
    return 0.16 + norm * 0.68 * (0.35 + 0.65 * env);
  });
}

export const AudioDeck = forwardRef<AudioDeckHandle, AudioDeckProps>(
  function AudioDeck({ file, audioUrl, duration, onDuration }, ref) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const wrapRef = useRef<HTMLDivElement | null>(null);

    const [peaks, setPeaks] = useState<number[]>(() =>
      fallbackPeaks(file.name),
    );
    const [decoded, setDecoded] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [hoverRatio, setHoverRatio] = useState<number | null>(null);

    // Decode audio peaks via Web Audio API for a real waveform
    useEffect(() => {
      let cancelled = false;
      setDecoded(false);
      setPlaying(false);
      setCurrentTime(0);

      async function decode() {
        try {
          const buf = await file.arrayBuffer();
          const AudioCtx =
            window.AudioContext ||
            (
              window as unknown as {
                webkitAudioContext?: typeof AudioContext;
              }
            ).webkitAudioContext;
          if (!AudioCtx) return;
          const ctx = new AudioCtx();
          try {
            const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
            if (cancelled) return;
            if (audioBuffer.duration > 0) {
              onDuration(audioBuffer.duration);
            }
            const channel = audioBuffer.getChannelData(0);
            const blockSize = Math.max(
              1,
              Math.floor(channel.length / BAR_COUNT),
            );
            const raw: number[] = [];
            let maxPeak = 0.001;
            for (let i = 0; i < BAR_COUNT; i++) {
              const start = i * blockSize;
              const end = Math.min(channel.length, start + blockSize);
              let peak = 0;
              for (let j = start; j < end; j++) {
                const v = Math.abs(channel[j]);
                if (v > peak) peak = v;
              }
              raw.push(peak);
              if (peak > maxPeak) maxPeak = peak;
            }
            const normalized = raw.map((v) =>
              Math.max(0.08, Math.pow(v / maxPeak, 0.85)),
            );
            setPeaks(normalized);
            setDecoded(true);
          } finally {
            void ctx.close();
          }
        } catch {
          if (!cancelled) {
            setPeaks(fallbackPeaks(file.name));
          }
        }
      }

      void decode();
      return () => {
        cancelled = true;
      };
    }, [file, onDuration]);

    const seekTo = useCallback(
      (seconds: number, autoPlay: boolean) => {
        const el = audioRef.current;
        if (!el) return;
        const clamped = Math.max(
          0,
          Math.min(seconds, duration || el.duration || seconds),
        );
        el.currentTime = clamped;
        setCurrentTime(clamped);
        if (autoPlay) {
          void el.play().catch(() => {});
        }
      },
      [duration],
    );

    useImperativeHandle(
      ref,
      () => ({
        seekAndPlay: (seconds: number) => seekTo(seconds, true),
      }),
      [seekTo],
    );

    // Sync playhead smoothly with rAF while playing
    useEffect(() => {
      if (!playing) return;
      let frame = 0;
      const tick = () => {
        if (audioRef.current) {
          setCurrentTime(audioRef.current.currentTime);
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }, [playing]);

    // Draw HiDPI waveform canvas
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      // Center baseline rule
      ctx.fillStyle = "rgba(23, 22, 18, 0.1)";
      ctx.fillRect(0, Math.floor(h / 2), w, 1);

      const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
      const slot = w / peaks.length;
      const barW = Math.max(1.5, slot - 1.5);

      for (let i = 0; i < peaks.length; i++) {
        const x = i * slot + (slot - barW) / 2;
        const barH = Math.max(4, peaks[i] * (h - 10));
        const y = (h - barH) / 2;
        const ratio = (i + 0.5) / peaks.length;
        ctx.fillStyle = ratio <= progress ? "#171612" : "#b8b0a1";
        ctx.fillRect(x, y, barW, barH);
      }

      // Active playhead
      if (progress > 0 || playing) {
        const px = Math.max(1, Math.min(w - 2, progress * w));
        ctx.fillStyle = "#5a38c8";
        ctx.fillRect(px - 1, 0, 2, h);
      }

      // Hover guide
      if (hoverRatio !== null) {
        const hx = Math.max(0, Math.min(w - 1, hoverRatio * w));
        ctx.fillStyle = "rgba(23, 22, 18, 0.45)";
        ctx.fillRect(hx, 0, 1, h);
      }
    }, [peaks, currentTime, duration, playing, hoverRatio]);

    function togglePlay() {
      const el = audioRef.current;
      if (!el) return;
      if (el.paused) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
    }

    function ratioFromClientX(clientX: number): number {
      const wrap = wrapRef.current;
      if (!wrap) return 0;
      const rect = wrap.getBoundingClientRect();
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    }

    function handleScrub(clientX: number) {
      if (!duration) return;
      const r = ratioFromClientX(clientX);
      seekTo(r * duration, false);
    }

    const ext = file.name.split(".").pop()?.toUpperCase() ?? "AUDIO";

    return (
      <div className="audio-deck">
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            if (e.currentTarget.duration > 0) {
              onDuration(e.currentTarget.duration);
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(duration);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
        <div className="audio-deck-top">
          <span className="audio-file-name" title={file.name}>
            {file.name}
          </span>
          <span className="audio-file-badge">
            {ext} · {formatBytes(file.size)}
          </span>
        </div>
        <div className="audio-transport">
          <button
            type="button"
            className={`play-btn${playing ? " playing" : ""}`}
            onClick={togglePlay}
            aria-label={playing ? "Pause excerpt" : "Play excerpt"}
          >
            {playing ? (
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="2" y="1.5" width="3.5" height="11" />
                <rect x="8.5" y="1.5" width="3.5" height="11" />
              </svg>
            ) : (
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="currentColor"
                aria-hidden="true"
              >
                <polygon points="3,1.5 12.5,7 3,12.5" />
              </svg>
            )}
          </button>
          <div
            ref={wrapRef}
            className="wave-wrap"
            role="slider"
            tabIndex={0}
            aria-label="Audio waveform scrubber"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration * 10) / 10}
            aria-valuenow={Math.round(currentTime * 10) / 10}
            onClick={(e) => handleScrub(e.clientX)}
            onMouseMove={(e) => setHoverRatio(ratioFromClientX(e.clientX))}
            onMouseLeave={() => setHoverRatio(null)}
            onKeyDown={(e) => {
              if (!duration) return;
              if (e.key === "ArrowRight") {
                e.preventDefault();
                seekTo(currentTime + 1, false);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                seekTo(currentTime - 1, false);
              } else if (e.key === " ") {
                e.preventDefault();
                togglePlay();
              }
            }}
          >
            <canvas ref={canvasRef} className="wave-canvas" />
            {hoverRatio !== null && duration > 0 && (
              <span
                className="wave-hover-time"
                style={{ left: `${Math.min(88, Math.max(12, hoverRatio * 100))}%` }}
              >
                {formatTime(hoverRatio * duration)}
              </span>
            )}
          </div>
        </div>
        <div className="audio-deck-foot">
          <span className="audio-deck-time">
            {formatTime(currentTime)} /{" "}
            {duration ? formatTime(duration) : "reading…"}
          </span>
          <span className="audio-deck-hint">
            {decoded ? "Scrub or click timestamps" : "Waveform ready"}
          </span>
        </div>
      </div>
    );
  },
);
