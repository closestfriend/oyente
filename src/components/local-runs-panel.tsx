"use client";

import { useState, useSyncExternalStore } from "react";
import {
  clearBrowserRuns,
  loadBrowserRuns,
  type BrowserRunRecord,
} from "@/lib/browser-runs";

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
    <section className="panel" style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2 style={{ marginBottom: 4 }}>Your browser BYOK runs</h2>
          <div className="meta">
            Stored privately in this browser ({runs.length} saved · never shared
            with other visitors)
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="secondary" type="button" onClick={downloadJson}>
            Export JSON
          </button>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              clearBrowserRuns();
              cachedRaw = null;
              cachedRuns = EMPTY_RUNS;
              setVersion((v) => v + 1);
            }}
          >
            Clear local history
          </button>
        </div>
      </div>
      <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
        {runs.map((r) => (
          <div
            key={r.id}
            style={{
              borderTop: "1px solid var(--rule)",
              paddingTop: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span>
                <strong>{r.audioName}</strong> · {r.responses.length} models ·{" "}
                {r.mock ? "MOCK" : "LIVE BYOK"} ·{" "}
                {new Date(r.createdAt).toLocaleString()}
              </span>
              <button
                className="secondary"
                type="button"
                onClick={() => setExpanded(expanded === r.id ? null : r.id)}
              >
                {expanded === r.id ? "Hide replies" : "Inspect replies"}
              </button>
            </div>
            {expanded === r.id && (
              <div className="responses" style={{ marginTop: 10 }}>
                {r.responses.map((resp) => (
                  <article className="response" key={resp.model}>
                    <span className="blind">
                      {resp.blindLabel} · {resp.model}
                    </span>
                    <h3 style={{ marginTop: 8 }}>
                      {resp.status === "success"
                        ? (resp.normalized?.summary ?? "No normalized summary")
                        : "Request failed"}
                    </h3>
                    <pre>{resp.status === "success" ? resp.raw : resp.error}</pre>
                  </article>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
