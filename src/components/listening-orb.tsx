"use client";

type ListeningOrbProps = {
  index?: number;
};

/**
 * Generative harmonic listening orb inspired by Thinking Orbs.
 * Pure SVG with CSS animation (respects prefers-reduced-motion).
 */
export function ListeningOrb({ index = 0 }: ListeningOrbProps) {
  const delay = `${index * 180}ms`;
  return (
    <span className="listening-orb" aria-hidden="true">
      <svg viewBox="0 0 36 36" width="28" height="28" fill="none">
        <circle
          cx="18"
          cy="18"
          r="15"
          stroke="#5a38c8"
          strokeWidth="1"
          strokeDasharray="3 3"
          className="orb-ring-outer"
          style={{ animationDelay: delay }}
        />
        <circle
          cx="18"
          cy="18"
          r="10"
          stroke="#171612"
          strokeWidth="1.25"
          className="orb-ring-mid"
          style={{ animationDelay: delay }}
        />
        <circle
          cx="18"
          cy="18"
          r="5"
          fill="#c8ff2e"
          stroke="#171612"
          strokeWidth="1.25"
          className="orb-core"
          style={{ animationDelay: delay }}
        />
      </svg>
    </span>
  );
}
