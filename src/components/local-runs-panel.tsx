"use client";

import { ResponseCard } from "@/components/response-card";
import {
  clearBrowserRuns,
  loadBrowserRuns,
  type BrowserRunRecord,
} from "@/lib/browser-runs";
import { useState, useSyncExternalStore } from "react";

const EMPTY_RUNS: BrowserRunRecord[] = [];
let cachedRaw: string | null = null;
let cachedRuns: BrowserRunRecord[] = EMPTY_RUNS;

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getSnapshot(): BrowserRunRecord[] {
  try {
    const raw = window.localStorage.getItem("oyente.browserRuns.v1");
    if (raw === cachedRaw) return cachedRuns;
    cachedRaw = raw;
    cachedRuns = loadBrowserRuns();
    return cachedRuns;
  } catch {
    return EMPTY_RUNS;
  }
}

export function LocalRunsPanel() {
  const runs = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_RUNS);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [formatMode, setFormatMode] = useState<"structured" | "raw">(
    "structured",
  );
  const [, setVersion] = useState(0);

  if (!runs.length) return null;

  function downloadJson() {
    const blob = new Blob([JSON.stringify({ runs }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "oyente-browser-runs.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="surface-panel">
      <div className="panel-header-row">
        <div>
          <h2>Browser BYOK ledger</h2>
          <div className="meta">
            Stored in this browser&apos;s localStorage ({runs.length}{" "}
            {runs.length === 1 ? "run" : "runs"})
          </div>
        </div>
        <div className="toolbar-group">
          <button
            className="btn btn-ghost btn-compact"
            type="button"
            onClick={downloadJson}
          >
            Export JSON
          </button>
          <button
            className="btn btn-ghost btn-compact"
            type="button"
            onClick={() => {
              clearBrowserRuns();
              cachedRaw = null;
              cachedRuns = EMPTY_RUNS;
              setVersion((v) => v + 1);
            }}
          >
            Clear history
          </button>
        </div>
      </div>

      <div className="ledger-list">
        {runs.map((r) => {
          const isOpen = expanded === r.id;
          return (
            <div className="ledger-row" key={r.id}>
              <div className="ledger-row-top">
                <div className="ledger-title">
                  <strong>{r.audioName}</strong>
                  <span className={r.mock ? "pill pill-mock" : "pill pill-live"}>
                    {r.mock ? "MOCK" : "LIVE BYOK"}
                  </span>
                  <span className="meta">
                    {r.responses.length} models · {r.duration.toFixed(1)} s ·{" "}
                    {new Date(r.createdAt).toLocaleString()}
                  </span>
                </div>
                <button
                  className="btn btn-ghost btn-compact"
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded(isOpen ? null : r.id)}
                >
                  {isOpen ? "Hide replies" : "Inspect replies"}
                </button>
              </div>

              {isOpen && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div className="stage-toolbar">
                    <span className="meta" style={{ maxWidth: "70ch" }}>
                      Prompt: {r.prompt}
                    </span>
                    <div
                      className="segmented segmented-compact"
                      role="group"
                      aria-label="Output format"
                    >
                      <button
                        type="button"
                        className="segmented-btn"
                        aria-pressed={formatMode === "structured"}
                        onClick={() => setFormatMode("structured")}
                      >
                        Structured
                      </button>
                      <button
                        type="button"
                        className="segmented-btn diag"
                        aria-pressed={formatMode === "raw"}
                        onClick={() => setFormatMode("raw")}
                      >
                        Raw JSON
                      </button>
                    </div>
                  </div>
                  <div className="responses-grid">
                    {r.responses.map((resp) => {
                      const cardKey = `${resp.blindLabel}-${resp.model}`;
                      return (
                        <ResponseCard
                          key={cardKey}
                          card={resp}
                          viewMode="diagnostic"
                          formatMode={formatMode}
                          judgment={r.judgments?.[cardKey]}
                          showRubric={false}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
