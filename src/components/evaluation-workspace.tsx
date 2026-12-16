"use client";
import { saveBrowserRun } from "@/lib/browser-runs";
import { responseDisplayLabel } from "@/lib/evaluation";
import { supportsJsonResponse } from "@/lib/models";
import { DEFAULT_MAX_TOKENS } from "@/lib/openrouter";
import { promptTemplates } from "@/lib/prompt-templates";
import {
  SAMPLE_AUDIO_DURATION,
  SAMPLE_AUDIO_NAME,
  SAMPLE_AUDIO_URL,
  SAMPLE_COMPARISON_RESULTS,
  SAMPLE_PROMPT,
  type ComparisonCard,
} from "@/lib/sample-comparison";
import { useEffect, useMemo, useState } from "react";

type Model = {
  id: string;
  name: string;
  context_length?: number;
  architecture?: { input_modalities?: string[] };
  pricing?: { prompt?: string };
  supported_parameters?: string[];
};

type ConnectionState = {
  configured: boolean;
  mockMode: boolean;
  byokSupported: boolean;
  gateway: string;
};

const BYOK_STORAGE_KEY = "oyente.openrouterKey.session";

export function EvaluationWorkspace() {
  const [models, setModels] = useState<Model[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [file, setFile] = useState<File | null>(null),
    [duration, setDuration] = useState(0),
    [prompt, setPrompt] = useState(SAMPLE_PROMPT),
    [results, setResults] = useState<ComparisonCard[]>([]),
    [isSampleView, setIsSampleView] = useState(false),
    [viewMode, setViewMode] = useState<"blind" | "diagnostic">("blind"),
    [apiKey, setApiKey] = useState(""),
    [rememberInSession, setRememberInSession] = useState(true),
    [connection, setConnection] = useState<ConnectionState | null>(null),
    [message, setMessage] = useState("Loading the live audio-capable catalog…"),
    [busy, setBusy] = useState(false);

  const audioUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    fetch("/api/connection")
      .then((r) => r.json())
      .then((c: ConnectionState) => {
        setConnection(c);
        try {
          const saved = window.sessionStorage.getItem(BYOK_STORAGE_KEY);
          if (saved) setApiKey(saved);
        } catch {
          // Ignore restricted sessionStorage contexts.
        }
      })
      .catch(() => {});
    fetch("/api/models")
      .then((r) => r.json())
      .then((x) => {
        const list: Model[] = x.models ?? [];
        const unavailable = list.filter((m) => !supportsJsonResponse(m)).length;
        setModels(list);
        setMessage(
          list.length
            ? `${list.length} audio-capable models available from the live catalog${unavailable ? ` (${unavailable} cannot take JSON-mode requests and are disabled)` : ""}.`
            : (x.error ?? "No audio-capable models returned."),
        );
      })
      .catch(() => setMessage("Could not reach the model catalog."));
  }, []);

  function updateApiKey(next: string) {
    setApiKey(next);
    try {
      if (rememberInSession && next.trim()) {
        window.sessionStorage.setItem(BYOK_STORAGE_KEY, next.trim());
      } else {
        window.sessionStorage.removeItem(BYOK_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }

  function toggleRemember(checked: boolean) {
    setRememberInSession(checked);
    try {
      if (checked && apiKey.trim()) {
        window.sessionStorage.setItem(BYOK_STORAGE_KEY, apiKey.trim());
      } else {
        window.sessionStorage.removeItem(BYOK_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }

  const chosen = useMemo(
    () => models.filter((m) => selected.includes(m.id)),
    [models, selected],
  );

  const canRunLive =
    Boolean(apiKey.trim()) ||
    Boolean(connection?.configured) ||
    Boolean(connection?.mockMode);

  function toggle(id: string) {
    setSelected((s) =>
      s.includes(id)
        ? s.filter((x) => x !== id)
        : s.length < 4
          ? [...s, id]
          : s,
    );
  }

  async function loadSampleAudio(): Promise<File | null> {
    try {
      const resp = await fetch(SAMPLE_AUDIO_URL);
      if (!resp.ok) throw new Error("Could not fetch sample audio.");
      const blob = await resp.blob();
      const sampleFile = new File([blob], SAMPLE_AUDIO_NAME, {
        type: "audio/wav",
      });
      setFile(sampleFile);
      setDuration(SAMPLE_AUDIO_DURATION);
      return sampleFile;
    } catch {
      setMessage("Could not load the bundled CC0 Mozart sample clip.");
      return null;
    }
  }

  async function loadSampleComparison() {
    await loadSampleAudio();
    setPrompt(SAMPLE_PROMPT);
    setResults(SAMPLE_COMPARISON_RESULTS);
    setIsSampleView(true);
    setViewMode("blind");
    setMessage(
      "Loaded built-in CC0 Mozart walkthrough (no API call). Switch between Blind review and Diagnostics below, or paste an OpenRouter key to run live models on this clip.",
    );
  }

  async function run() {
    if (!file || selected.length < 1) {
      setMessage("Choose an audio excerpt (or load the sample Mozart clip) and select one to four models.");
      return;
    }
    if (file.size > 20 * 1024 * 1024 || duration > 120) {
      setMessage("Use an excerpt no larger than 20 MiB and 120 seconds.");
      return;
    }
    if (!canRunLive) {
      setMessage(
        "Enter your OpenRouter API key (BYOK) in the Connection box to run a live comparison, or click 'Load sample comparison' to explore without a key.",
      );
      return;
    }
    setBusy(true);
    setResults([]);
    setIsSampleView(false);
    setMessage(
      viewMode === "blind"
        ? "Requests are running independently. Blind review hides model identities until you switch to Diagnostics."
        : "Requests are running independently. Diagnostic mode shows exact model identities.",
    );
    try {
      const audio = await new Promise<string>((ok, bad) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(",")[1] || "");
        r.onerror = bad;
        r.readAsDataURL(file);
      });
      const trimmedKey = apiKey.trim();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (trimmedKey) headers["X-OpenRouter-Key"] = trimmedKey;
      const r = await fetch("/api/evaluations", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: file.name,
          type: file.type,
          duration,
          start: 0,
          end: duration,
          prompt,
          models: chosen.map((m) => ({ id: m.id })),
          audio,
          format: file.name.split(".").pop(),
          temperature: 0.2,
          maxTokens: DEFAULT_MAX_TOKENS,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setResults(data.responses);
      if (trimmedKey || data.persisted === false) {
        saveBrowserRun({
          id: data.id,
          createdAt: data.createdAt ?? new Date().toISOString(),
          audioName: file.name,
          duration,
          prompt,
          mock: Boolean(data.mock),
          byok: Boolean(trimmedKey),
          responses: data.responses,
        });
      }
      const completed = data.responses.filter(
        (response: ComparisonCard) => response.status === "success",
      ).length;
      setMessage(
        data.mock
          ? "Mock comparison complete — no model was contacted."
          : `${completed} of ${data.responses.length} model responses contain displayable analysis.${trimmedKey ? " Saved privately to your browser Run ledger." : ""} Any unavailable or empty result is shown as a failure card.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <header className="mast">
        <div>
          <div className="brand">Oyente</div>
          <div className="meta">
            A rigorous environment for musical listening-model evaluation
          </div>
        </div>
        <nav className="nav">
          <a href="/">Workspace</a>
          <a href="/runs">Runs</a>
          <a href="/settings">Settings</a>
        </nav>
      </header>
      <div className="grid">
        <aside className="panel">
          <h2>OpenRouter API Key (BYOK)</h2>
          <div className="field">
            <label htmlFor="byok-key">
              {connection?.configured
                ? "Optional override (server key is active)"
                : "Bring your own OpenRouter key for live runs"}
            </label>
            <input
              id="byok-key"
              type="password"
              autoComplete="off"
              placeholder="sk-or-v1-..."
              value={apiKey}
              onChange={(e) => updateApiKey(e.target.value)}
            />
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 8,
            }}
          >
            <label className="meta" style={{ display: "flex", gap: 6 }}>
              <input
                type="checkbox"
                checked={rememberInSession}
                onChange={(e) => toggleRemember(e.target.checked)}
              />
              Keep in tab session
            </label>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {apiKey && (
                <button
                  type="button"
                  className="secondary"
                  style={{ padding: "3px 7px", fontSize: 11 }}
                  onClick={() => updateApiKey("")}
                >
                  Clear
                </button>
              )}
              <a
                className="meta"
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
              >
                Get a key ↗
              </a>
            </div>
          </div>
          <p className="meta" style={{ marginTop: 0 }}>
            Sent only via HTTPS header for your request; never stored or logged
            on the server. No key? Try the built-in CC0 walkthrough on the
            right.
          </p>
          <hr className="rule" />
          <h2>1. Audio excerpt</h2>
          <div className="field">
            <label htmlFor="audio">
              WAV, MP3, FLAC, M4A/AAC, OGG · max 20 MiB / 120 s
            </label>
            <input
              id="audio"
              type="file"
              accept="audio/wav,audio/mpeg,audio/flac,audio/mp4,audio/aac,audio/ogg"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setDuration(0);
              }}
            />
          </div>
          <button
            type="button"
            className="secondary"
            style={{ width: "100%", marginBottom: 8 }}
            onClick={() => void loadSampleAudio()}
          >
            Use bundled Mozart clip (6 s · CC0)
          </button>
          {file && audioUrl && (
            <>
              <audio
                controls
                src={audioUrl}
                style={{ width: "100%" }}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              />
              <div
                className="wave"
                aria-label="Waveform placeholder for selected audio"
              >
                {duration
                  ? `${file.name} · ${duration.toFixed(1)} s selected`
                  : "Reading duration…"}
              </div>
            </>
          )}
          <hr className="rule" />
          <h2>2. Prompt</h2>
          <select
            aria-label="Prompt template"
            onChange={(e) => setPrompt(e.target.value)}
          >
            <option>Choose a research template</option>
            {promptTemplates.map((template) => (
              <option key={template.label} value={template.prompt}>
                {template.label}
              </option>
            ))}
          </select>
          <div className="field">
            <textarea
              aria-label="Evaluation prompt"
              rows={7}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>
          <hr className="rule" />
          <h2>
            3. Newest 30 audio-capable models{" "}
            <span className="meta">{selected.length}/4</span>
          </h2>
          <div className="models">
            {models.map((m) => {
              const usable = supportsJsonResponse(m);
              return (
                <label
                  className="model"
                  key={m.id}
                  title={
                    usable
                      ? undefined
                      : "This model does not list response_format, which every Oyente request requires, so OpenRouter has no endpoint for it."
                  }
                  style={usable ? undefined : { opacity: 0.55 }}
                >
                  <input
                    type="checkbox"
                    disabled={!usable}
                    checked={selected.includes(m.id)}
                    onChange={() => toggle(m.id)}
                  />
                  <span>
                    {m.name}
                    <small>
                      {m.id} · {m.context_length?.toLocaleString() ?? "—"} ctx ·
                      prompt ${m.pricing?.prompt ?? "—"}/token
                      {usable
                        ? ""
                        : " · unavailable: no response_format support"}
                    </small>
                  </span>
                </label>
              );
            })}
          </div>
          <p className="meta">
            This shortlist comes from OpenRouter’s newest audio-capable catalog
            entries. Oyente sends the same bytes, prompt, settings, and output
            schema to each exact slug. Provider fallbacks are disabled.
          </p>
          <button
            className="accent"
            style={{ width: "100%" }}
            disabled={busy}
            onClick={run}
          >
            {busy
              ? "Running comparison…"
              : apiKey.trim()
                ? "Run live BYOK comparison"
                : connection?.mockMode
                  ? "Run mock comparison"
                  : "Run live comparison"}
          </button>
        </aside>
        <section>
          <div className="status" role="status">
            {message}
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginTop: 12,
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className={viewMode === "blind" ? "accent" : "secondary"}
                style={{ padding: "6px 10px" }}
                onClick={() => setViewMode("blind")}
              >
                Blind review
              </button>
              <button
                type="button"
                className={viewMode === "diagnostic" ? "accent" : "secondary"}
                style={{ padding: "6px 10px" }}
                onClick={() => setViewMode("diagnostic")}
              >
                Diagnostics (reveal models)
              </button>
            </div>
            <button
              type="button"
              className="secondary"
              onClick={() => void loadSampleComparison()}
            >
              Load sample comparison (no key needed)
            </button>
          </div>
          {isSampleView && (
            <p className="meta" style={{ marginTop: 10 }}>
              Showing static walkthrough for the CC0 Mozart Piano Sonata No. 14
              excerpt. Paste an OpenRouter key on the left to compare live
              catalog models against this clip or your own audio.
            </p>
          )}
          <div className="responses" style={{ marginTop: 16 }}>
            {results.length ? (
              results.map((r) => (
                <article className="response" key={`${r.blindLabel}-${r.model}`}>
                  <span className="blind">
                    {responseDisplayLabel(r, viewMode)}
                  </span>
                  {viewMode === "diagnostic" && r.actualProvider && (
                    <div className="meta" style={{ marginTop: 6 }}>
                      Provider: {r.actualProvider}
                      {r.latencyMs ? ` · ${r.latencyMs} ms` : ""}
                      {r.finishReason ? ` · finish: ${r.finishReason}` : ""}
                    </div>
                  )}
                  <h3 style={{ marginTop: 8 }}>
                    {r.status === "success"
                      ? (r.normalized?.summary ?? "No normalized summary")
                      : "Request failed"}
                  </h3>
                  <pre>{r.status === "success" ? r.raw : r.error}</pre>
                  <div className="score">
                    <label>
                      Musical insight{" "}
                      <select>
                        <option>—</option>
                        <option>1</option>
                        <option>2</option>
                        <option>3</option>
                        <option>4</option>
                        <option>5</option>
                      </select>
                    </label>
                    <label>
                      Evidence{" "}
                      <select>
                        <option>—</option>
                        <option>1</option>
                        <option>2</option>
                        <option>3</option>
                        <option>4</option>
                        <option>5</option>
                      </select>
                    </label>
                  </div>
                </article>
              ))
            ) : (
              <article className="response">
                <h3>Awaiting a comparison</h3>
                <p>
                  Click <strong>Load sample comparison</strong> above to test
                  the Blind review &amp; Diagnostics workflow with zero API key,
                  or enter your OpenRouter key (BYOK), select a short excerpt
                  (or the bundled CC0 Mozart clip), and choose 1–4 live catalog
                  models.
                </p>
                <p className="meta">
                  Blind display positions are randomized server-side, separate
                  from completion order. No invented responses appear without
                  explicitly loading the labeled walkthrough.
                </p>
              </article>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
