"use client";

import { Dithering, type DitheringProps } from "@paper-design/shaders-react";
import { useEffect, useState } from "react";

type AcousticShape = NonNullable<DitheringProps["shape"]>;

type AcousticFieldProps = {
  energy: number; // 0..1 live audio RMS
  playing: boolean;
  label?: string;
  compact?: boolean;
};

const SHAPES: { key: AcousticShape; label: string }[] = [
  { key: "wave", label: "WAVE" },
  { key: "ripple", label: "RIPPLE" },
  { key: "warp", label: "FIELD" },
];

export function AcousticField({
  energy,
  playing,
  label = "FIG. 01 · ACOUSTIC SPECIMEN",
  compact = false,
}: AcousticFieldProps) {
  const [shape, setShape] = useState<AcousticShape>("wave");
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const clamped = Math.max(0, Math.min(1, energy));
  const speed = reducedMotion
    ? 0
    : playing
      ? 0.28 + clamped * 1.15
      : 0.16;
  const scale = playing ? 1.05 + clamped * 0.22 : 1.0;
  const db = playing
    ? Math.max(-48, Math.round(20 * Math.log10(Math.max(0.004, clamped))))
    : null;

  return (
    <div
      className={`acoustic-plate${compact ? " compact" : ""}${playing ? " active" : ""}`}
    >
      <div className="acoustic-plate-canvas" aria-hidden="true">
        <Dithering
          colorBack="#171612"
          colorFront={playing ? "#c8ff2e" : "#dcd4c4"}
          shape={shape}
          type="4x4"
          size={compact ? 2.5 : 3}
          speed={speed}
          scale={scale}
          style={{ width: "100%", height: "100%" }}
        />
      </div>

      {/* Swiss registration crosshairs & telemetry HUD */}
      <span className="reg-mark tl" aria-hidden="true">
        +
      </span>
      <span className="reg-mark tr" aria-hidden="true">
        +
      </span>
      <span className="reg-mark bl" aria-hidden="true">
        +
      </span>
      <span className="reg-mark br" aria-hidden="true">
        +
      </span>

      <div className="acoustic-hud-top">
        <span className="acoustic-tag">{label}</span>
        <span className="acoustic-tag">
          {playing ? `LIVE · ${db} dBFS` : "BAYER 4×4 · STANDBY"}
        </span>
      </div>

      <div className="acoustic-hud-bottom">
        <div className="acoustic-shape-switch" role="group" aria-label="Acoustic shader mode">
          {SHAPES.map((s) => (
            <button
              key={s.key}
              type="button"
              className="acoustic-shape-btn"
              aria-pressed={shape === s.key}
              onClick={() => setShape(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="acoustic-tag">
          {playing ? "FFT COUPLED" : "PRESS PLAY TO MODULATE"}
        </span>
      </div>
    </div>
  );
}
