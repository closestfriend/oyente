"use client";

import { SlotReveal } from "@/components/slot-reveal";
import type { CardJudgment } from "@/lib/browser-runs";
import { responseDisplayLabel } from "@/lib/evaluation";
import type { ComparisonCard } from "@/lib/sample-comparison";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useState } from "react";

const TIMESTAMP_PATTERN =
  /(\b\d{1,2}:\d{2}(?:\.\d+)?(?:\s*[–—-]\s*\d{1,2}:\d{2}(?:\.\d+)?)?\b)/g;
const SINGLE_TIME_PATTERN = /^(\d{1,2}):(\d{2}(?:\.\d+)?)/;
const RATING_SCALE = [1, 2, 3, 4, 5] as const;

const CARD_SPRING = {
  type: "spring" as const,
  stiffness: 340,
  damping: 30,
  mass: 0.9,
};

function parseStartSeconds(token: string): number | null {
  const match = SINGLE_TIME_PATTERN.exec(token.trim());
  if (!match) return null;
  const mins = Number(match[1]);
  const secs = Number(match[2]);
  if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  return mins * 60 + secs;
}

function itemToText(item: unknown): string {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    const ts =
      typeof obj.timestamp === "string"
        ? obj.timestamp
        : typeof obj.time === "string"
          ? obj.time
          : null;
    const body =
      typeof obj.text === "string"
        ? obj.text
        : typeof obj.detail === "string"
          ? obj.detail
          : typeof obj.observation === "string"
            ? obj.observation
            : typeof obj.description === "string"
              ? obj.description
              : null;
    if (ts && body) return `${ts}: ${body}`;
    if (body) return body;
  }
  return String(item);
}

function renderWithTimestamps(
  text: string,
  onSeek?: (seconds: number) => void,
) {
  const parts = text.split(TIMESTAMP_PATTERN);
  return parts.map((part, idx) => {
    const seconds = parseStartSeconds(part);
    if (seconds !== null && idx % 2 === 1) {
      if (onSeek) {
        return (
          <button
            key={idx}
            type="button"
            className="ts-pill"
            onClick={() => onSeek(seconds)}
            title={`Jump audio to ${part}`}
          >
            ▸ {part}
          </button>
        );
      }
      return (
        <span key={idx} className="ts-pill">
          {part}
        </span>
      );
    }
    const prevWasTs =
      idx > 0 && idx % 2 === 0 && parseStartSeconds(parts[idx - 1]) !== null;
    const cleaned = prevWasTs ? part.replace(/^\s*:\s*/, " ") : part;
    return <Fragment key={idx}>{cleaned}</Fragment>;
  });
}

type ResponseCardProps = {
  card: ComparisonCard;
  viewMode: "blind" | "diagnostic";
  formatMode: "structured" | "raw";
  index?: number;
  judgment?: CardJudgment;
  onUpdateJudgment?: (next: CardJudgment) => void;
  onTogglePreferred?: () => void;
  onSeek?: (seconds: number) => void;
  showRubric?: boolean;
};

export function ResponseCard({
  card,
  viewMode,
  formatMode,
  index = 0,
  judgment,
  onUpdateJudgment,
  onTogglePreferred,
  onSeek,
  showRubric = true,
}: ResponseCardProps) {
  const [copied, setCopied] = useState(false);

  const isSuccess = card.status === "success";
  const isPreferred = Boolean(judgment?.preferred);
  const label = responseDisplayLabel(card, viewMode);

  const observations = card.normalized?.observations ?? [];
  const interpretations = card.normalized?.interpretations ?? [];
  const uncertainties = card.normalized?.uncertainties ?? [];
  const hasStructured =
    observations.length > 0 ||
    interpretations.length > 0 ||
    uncertainties.length > 0;

  async function copyRaw() {
    const text = isSuccess ? (card.raw ?? "") : (card.error ?? "");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...CARD_SPRING, delay: Math.min(index * 0.06, 0.24) }}
      className={`response-card${isPreferred ? " preferred" : ""}${!isSuccess ? " failed" : ""}`}
    >
      <div className="response-head">
        <div className="response-identity">
          <div className="identity-badges">
            <span
              className={
                viewMode === "diagnostic" ? "badge-diagnostic" : "badge-blind"
              }
            >
              <SlotReveal
                text={label}
                triggerKey={`${viewMode}-${card.model}-${card.blindLabel}`}
              />
            </span>
            <AnimatePresence>
              {viewMode === "diagnostic" && (
                <motion.span
                  key="blind-origin"
                  className="pill"
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  {card.blindLabel}
                </motion.span>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {isPreferred && (
                <motion.span
                  key={`pref-${viewMode}`}
                  className="badge-preferred"
                  initial={{ scale: 0.84, opacity: 0, rotate: -3 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{ scale: 0.85, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 520, damping: 24 }}
                >
                  ★ {viewMode === "diagnostic" ? "Blind pick" : "Preferred"}
                </motion.span>
              )}
            </AnimatePresence>
            {!isSuccess && <span className="badge-error">Failed</span>}
          </div>
          <AnimatePresence>
            {viewMode === "diagnostic" &&
              (card.actualProvider || card.latencyMs || card.finishReason) && (
                <motion.div
                  key="telemetry"
                  className="telemetry-line"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, delay: 0.05 }}
                >
                  {card.actualProvider ?? "OpenRouter"}
                  {typeof card.latencyMs === "number" && card.latencyMs > 0
                    ? ` · ${(card.latencyMs / 1000).toFixed(2)} s`
                    : ""}
                  {card.finishReason ? ` · finish: ${card.finishReason}` : ""}
                </motion.div>
              )}
          </AnimatePresence>
        </div>
        {formatMode === "raw" && (
          <button
            type="button"
            className="btn btn-ghost btn-compact"
            onClick={() => void copyRaw()}
          >
            {copied ? "Copied" : "Copy JSON"}
          </button>
        )}
      </div>

      <div className="response-body">
        <h3 className="response-summary">
          {isSuccess
            ? (card.normalized?.summary ?? "No normalized summary")
            : "Request failed"}
        </h3>

        <AnimatePresence mode="wait" initial={false}>
          {!isSuccess ? (
            <motion.pre
              key="err"
              className="raw-pre"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              {card.error ?? "Unknown error."}
            </motion.pre>
          ) : formatMode === "raw" || !hasStructured ? (
            <motion.pre
              key="raw"
              className="raw-pre"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {card.raw}
            </motion.pre>
          ) : (
            <motion.div
              key="structured"
              className="structured-stack"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {observations.length > 0 && (
                <div className="structured-section">
                  <div className="structured-label">
                    Observations ({observations.length})
                  </div>
                  <ul className="structured-list">
                    {observations.map((item, idx) => (
                      <li className="structured-item" key={idx}>
                        {renderWithTimestamps(itemToText(item), onSeek)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {interpretations.length > 0 && (
                <div className="structured-section">
                  <div className="structured-label">
                    Interpretations ({interpretations.length})
                  </div>
                  <ul className="structured-list">
                    {interpretations.map((item, idx) => (
                      <li className="structured-item" key={idx}>
                        {renderWithTimestamps(itemToText(item), onSeek)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {uncertainties.length > 0 && (
                <div className="structured-section uncertainties">
                  <div className="structured-label">
                    Stated uncertainties ({uncertainties.length})
                  </div>
                  <ul className="structured-list">
                    {uncertainties.map((item, idx) => (
                      <li className="structured-item" key={idx}>
                        {renderWithTimestamps(itemToText(item), onSeek)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {showRubric && isSuccess && onUpdateJudgment && (
        <div className="rubric-bar">
          <div className="rubric-row">
            <span className="rubric-label">Musical insight</span>
            <div
              className="rating-group"
              role="group"
              aria-label={`Musical insight score for ${card.blindLabel}`}
            >
              {RATING_SCALE.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="rating-btn"
                  aria-pressed={judgment?.insight === n}
                  onClick={() =>
                    onUpdateJudgment({
                      ...judgment,
                      insight: judgment?.insight === n ? undefined : n,
                    })
                  }
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="rubric-row">
            <span className="rubric-label">Audible evidence</span>
            <div
              className="rating-group"
              role="group"
              aria-label={`Audible evidence score for ${card.blindLabel}`}
            >
              {RATING_SCALE.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="rating-btn"
                  aria-pressed={judgment?.evidence === n}
                  onClick={() =>
                    onUpdateJudgment({
                      ...judgment,
                      evidence: judgment?.evidence === n ? undefined : n,
                    })
                  }
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {onTogglePreferred && (
            <div className="rubric-actions">
              <span className="meta">
                {judgment?.insight || judgment?.evidence
                  ? `Scored ${judgment.insight ?? "—"}/5 insight · ${judgment.evidence ?? "—"}/5 evidence`
                  : "Rate before revealing models"}
              </span>
              <button
                type="button"
                className={
                  isPreferred
                    ? "btn btn-accent btn-compact"
                    : "btn btn-ghost btn-compact"
                }
                aria-pressed={isPreferred}
                onClick={onTogglePreferred}
              >
                {isPreferred ? "★ Preferred response" : "☆ Mark preferred"}
              </button>
            </div>
          )}
        </div>
      )}
    </motion.article>
  );
}
