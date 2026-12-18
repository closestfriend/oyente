"use client";

import type { CardJudgment } from "@/lib/browser-runs";
import { responseDisplayLabel } from "@/lib/evaluation";
import type { ComparisonCard } from "@/lib/sample-comparison";
import { Fragment, useState } from "react";

const TIMESTAMP_PATTERN =
  /(\b\d{1,2}:\d{2}(?:\.\d+)?(?:\s*[–—-]\s*\d{1,2}:\d{2}(?:\.\d+)?)?\b)/g;
const SINGLE_TIME_PATTERN = /^(\d{1,2}):(\d{2}(?:\.\d+)?)/;
const RATING_SCALE = [1, 2, 3, 4, 5] as const;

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
    <article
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
              {label}
            </span>
            {viewMode === "diagnostic" && (
              <span className="pill">{card.blindLabel}</span>
            )}
            {isPreferred && (
              <span className="badge-preferred">
                ★ {viewMode === "diagnostic" ? "Blind pick" : "Preferred"}
              </span>
            )}
            {!isSuccess && <span className="badge-error">Failed</span>}
          </div>
          {viewMode === "diagnostic" &&
            (card.actualProvider || card.latencyMs || card.finishReason) && (
              <div className="telemetry-line">
                {card.actualProvider ?? "OpenRouter"}
                {typeof card.latencyMs === "number" && card.latencyMs > 0
                  ? ` · ${(card.latencyMs / 1000).toFixed(2)} s`
                  : ""}
                {card.finishReason ? ` · finish: ${card.finishReason}` : ""}
              </div>
            )}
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

        {!isSuccess ? (
          <pre className="raw-pre">{card.error ?? "Unknown error."}</pre>
        ) : formatMode === "raw" || !hasStructured ? (
          <pre className="raw-pre">{card.raw}</pre>
        ) : (
          <>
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
          </>
        )}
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
    </article>
  );
}
