"use client";

import { useEffect, useState } from "react";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/.-_";

type SlotRevealProps = {
  text: string;
  triggerKey: string;
  className?: string;
};

/**
 * Mechanical split-flap / slot-roll text unmasking effect inspired by
 * slot-text & TerminalTextEffects. Settles left-to-right on mode change
 * and respects prefers-reduced-motion.
 */
export function SlotReveal({ text, triggerKey, className }: SlotRevealProps) {
  const [anim, setAnim] = useState<{ key: string; value: string } | null>(null);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let frame = 0;
    const totalFrames = Math.min(24, Math.max(12, Math.ceil(text.length * 0.8)));
    let rafId = 0;

    const step = () => {
      frame += 1;
      const progress = frame / totalFrames;
      const lockedCount = Math.floor(progress * text.length);

      let out = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (i < lockedCount || ch === " ") {
          out += ch;
        } else {
          const idx = (i * 7 + frame * 3) % GLYPHS.length;
          out += GLYPHS[idx];
        }
      }

      if (frame < totalFrames) {
        setAnim({ key: triggerKey, value: out });
        rafId = requestAnimationFrame(step);
      } else {
        setAnim({ key: triggerKey, value: text });
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [text, triggerKey]);

  const rendered = anim && anim.key === triggerKey ? anim.value : text;
  return <span className={className}>{rendered}</span>;
}
