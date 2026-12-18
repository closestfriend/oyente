"use client";

import { AcousticField } from "@/components/acoustic-field";
import { AudioDeck, type AudioDeckHandle } from "@/components/audio-deck";
import { ListeningOrb } from "@/components/listening-orb";
import { ResponseCard } from "@/components/response-card";
import { SiteHeader } from "@/components/site-header";
import {
  saveBrowserRun,
  type BrowserRunRecord,
  type CardJudgment,
} from "@/lib/browser-runs";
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
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";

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
const BLIND_PLACEHOLDERS = [
  "Response A",
  "Response B",
  "Response C",
  "Response D",
];
const PILL_SPRING = {
  type: "spring" as const,
  stiffness: 440,
  damping: 34,
};

function formatPromptPrice(perToken?: string): string {
  if (!perToken) return "—";
  const num = Number(perToken);
  if (!Number.isFinite(num)) return "—";
  if (num === 0) return "free";
  const perMillion = num * 1_000_000;
  if (perMillion < 0.01) return `$${perMillion.toFixed(4)}/1M`;
  return `$${perMillion.toFixed(2)}/1M`;
}

function formatContext(ctx?: number): string {
  if (!ctx) return "—";
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(2)}M ctx`;
  if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}k ctx`;
  return `${ctx} ctx`;
}

export function EvaluationWorkspace() {
  const [models, setModels] = useState<Model[]>([]);
  const [modelQuery, setModelQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [prompt, setPrompt] = useState(SAMPLE_PROMPT);
  const [templateLabel, setTemplateLabel] = useState("");
  const [results, setResults] = useState<ComparisonCard[]>([]);
  const [judgments, setJudgments] = useState<Record<string, CardJudgment>>({});
  const [activeRunRecord, setActiveRunRecord] =
    useState<BrowserRunRecord | null>(null);
  const [isSampleView, setIsSampleView] = useState(false);
  const [viewMode, setViewMode] = useState<"blind" | "diagnostic">("blind");
  const [formatMode, setFormatMode] = useState<"structured" | "raw">(
    "structured",
  );
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyDrawerOpen, setKeyDrawerOpen] = useState(false);
  const [rememberInSession, setRememberInSession] = useState(true);
  const [connection, setConnection] = useState<ConnectionState | null>(null);
  const [message, setMessage] = useState(
    "Loading the live audio-capable catalog…",
  );
  const [messageTone, setMessageTone] = useState<"default" | "live" | "error">(
    "default",
  );
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioEnergy, setAudioEnergy] = useState(0);

  const audioDeckRef = useRef<AudioDeckHandle | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);

  const audioUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [busy]);

  // Keyboard shortcuts: Space play/pause, B blind/diagnostics, R structured/raw
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === "Space" && file) {
        e.preventDefault();
        audioDeckRef.current?.togglePlay();
      } else if (e.key.toLowerCase() === "b") {
        setViewMode((m) => (m === "blind" ? "diagnostic" : "blind"));
      } else if (e.key.toLowerCase() === "r" && results.length > 0) {
        setFormatMode((m) => (m === "structured" ? "raw" : "structured"));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [file, results.length]);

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
        setMessageTone("default");
        setMessage(
          list.length
            ? `${list.length} audio-capable models loaded from OpenRouter${unavailable ? ` · ${unavailable} ${unavailable === 1 ? "lacks" : "lack"} response_format and ${unavailable === 1 ? "is" : "are"} disabled` : ""}.`
            : (x.error ?? "No audio-capable models returned."),
        );
      })
      .catch(() => {
        setMessageTone("error");
        setMessage("Could not reach the model catalog.");
      });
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

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
    );
  }, [models, modelQuery]);

  const canRunLive =
    Boolean(apiKey.trim()) ||
    Boolean(connection?.configured) ||
    Boolean(connection?.mockMode);

  const handleDuration = useCallback((sec: number) => {
    setDuration(sec);
  }, []);

  const handleSeek = useCallback((seconds: number) => {
    audioDeckRef.current?.seekAndPlay(seconds);
  }, []);

  const handlePlaybackChange = useCallback((playing: boolean, energy: number) => {
    setAudioPlaying(playing);
    setAudioEnergy(energy);
  }, []);

  function toggleModel(id: string) {
    setSelected((s) =>
      s.includes(id)
        ? s.filter((x) => x !== id)
        : s.length < 4
          ? [...s, id]
          : s,
    );
  }

  function acceptAudioFile(nextFile: File | null) {
    if (!nextFile) return;
    setFile(nextFile);
    setDuration(0);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) acceptAudioFile(dropped);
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
      setMessageTone("error");
      setMessage("Could not load the bundled CC0 Mozart sample clip.");
      return null;
    }
  }

  async function loadSampleComparison() {
    await loadSampleAudio();
    setPrompt(SAMPLE_PROMPT);
    setTemplateLabel("");
    setResults(SAMPLE_COMPARISON_RESULTS);
    setJudgments({});
    setActiveRunRecord(null);
    setIsSampleView(true);
    setViewMode("blind");
    setFormatMode("structured");
    setMessageTone("live");
    setMessage(
      "Loaded the CC0 Mozart Piano Sonata No. 14 walkthrough (no API call). Score responses in Blind review, click any timestamp to jump the audio, then reveal models in Diagnostics.",
    );
    if (window.innerWidth < 960) {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function persistJudgments(nextJudgments: Record<string, CardJudgment>) {
    setJudgments(nextJudgments);
    if (activeRunRecord) {
      const updated = { ...activeRunRecord, judgments: nextJudgments };
      setActiveRunRecord(updated);
      saveBrowserRun(updated);
    }
  }

  function updateCardJudgment(cardKey: string, next: CardJudgment) {
    persistJudgments({ ...judgments, [cardKey]: next });
  }

  function togglePreferred(cardKey: string) {
    const next: Record<string, CardJudgment> = {};
    for (const [k, v] of Object.entries(judgments)) {
      next[k] = { ...v, preferred: false };
    }
    const currentlyPreferred = Boolean(judgments[cardKey]?.preferred);
    next[cardKey] = {
      ...(next[cardKey] ?? {}),
      preferred: !currentlyPreferred,
    };
    persistJudgments(next);
  }

  async function run() {
    if (!file || selected.length < 1) {
      setMessageTone("error");
      setMessage(
        "Load an audio excerpt (or the bundled Mozart clip) and select 1–4 models.",
      );
      return;
    }
    if (file.size > 20 * 1024 * 1024 || duration > 120) {
      setMessageTone("error");
      setMessage("Use an excerpt no larger than 20 MiB and 120 seconds.");
      return;
    }
    if (!canRunLive) {
      setKeyDrawerOpen(true);
      setMessageTone("error");
      setMessage(
        "Add your OpenRouter API key (BYOK) at the top of the control rail to run live models, or load the CC0 walkthrough.",
      );
      return;
    }

    setElapsedSec(0);
    setBusy(true);
    setResults([]);
    setJudgments({});
    setActiveRunRecord(null);
    setIsSampleView(false);
    setMessageTone("default");
    setMessage(
      viewMode === "blind"
        ? `Querying ${selected.length} model${selected.length === 1 ? "" : "s"} in parallel. Model identities stay hidden until you switch to Diagnostics.`
        : `Querying ${selected.length} model${selected.length === 1 ? "" : "s"} in parallel with Diagnostic identities visible.`,
    );

    if (window.innerWidth < 960) {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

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
        const record: BrowserRunRecord = {
          id: data.id,
          createdAt: data.createdAt ?? new Date().toISOString(),
          audioName: file.name,
          duration,
          prompt,
          mock: Boolean(data.mock),
          byok: Boolean(trimmedKey),
          responses: data.responses,
        };
        setActiveRunRecord(record);
        saveBrowserRun(record);
      }

      const completed = data.responses.filter(
        (response: ComparisonCard) => response.status === "success",
      ).length;
      setMessageTone("live");
      setMessage(
        data.mock
          ? "Mock comparison complete — no external model was contacted."
          : `${completed} of ${data.responses.length} models returned structured analysis.${trimmedKey ? " Saved locally to your browser Run ledger." : ""} Failed or empty replies appear as error cards.`,
      );
    } catch (e) {
      setMessageTone("error");
      setMessage(e instanceof Error ? e.message : "Comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  const connectionSummary = apiKey.trim()
    ? "BYOK key active (tab session)"
    : connection?.configured
      ? "Server OpenRouter key active"
      : connection?.mockMode
        ? "Mock mode enabled"
        : "OpenRouter BYOK · no key set";

  const readinessText = !file
    ? "Add audio clip"
    : selected.length === 0
      ? "Select 1–4 models"
      : `${file.name.slice(0, 22)}${file.name.length > 22 ? "…" : ""} · ${selected.length} model${selected.length === 1 ? "" : "s"}`;

  return (
    <main className="shell">
      <SiteHeader active="workspace" />

      <div className="mobile-walkthrough-strip">
        <p>
          <strong>No key needed to try.</strong> Inspect a real blind comparison
          on the CC0 Mozart clip.
        </p>
        <button
          type="button"
          className="btn btn-accent btn-compact"
          onClick={() => void loadSampleComparison()}
        >
          Try walkthrough
        </button>
      </div>

      <div className="workspace-grid">
        <aside className="rail" aria-label="Comparison setup">
          {/* Collapsible BYOK Connection Bar */}
          <div className="key-bar">
            <button
              type="button"
              className="key-trigger"
              aria-expanded={keyDrawerOpen}
              onClick={() => setKeyDrawerOpen((open) => !open)}
            >
              <span className="key-status-left">
                <span
                  className={`status-dot${
                    apiKey.trim() || connection?.configured
                      ? " ready"
                      : connection?.mockMode
                        ? " mock"
                        : ""
                  }`}
                  aria-hidden="true"
                />
                <span className="key-status-label">{connectionSummary}</span>
              </span>
              <span className="key-toggle-pill">
                {keyDrawerOpen ? "Hide" : apiKey.trim() ? "Edit" : "Add key"}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {keyDrawerOpen && (
                <motion.div
                  key="key-drawer"
                  className="key-drawer"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  style={{ overflow: "hidden" }}
                >
                  <div className="field">
                    <label htmlFor="byok-key">
                      {connection?.configured
                        ? "Optional OpenRouter key override"
                        : "OpenRouter API key (BYOK)"}
                    </label>
                    <div className="key-input-row">
                      <input
                        id="byok-key"
                        className="input"
                        type={showKey ? "text" : "password"}
                        autoComplete="off"
                        placeholder="sk-or-v1-..."
                        value={apiKey}
                        onChange={(e) => updateApiKey(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-compact"
                        onClick={() => setShowKey((s) => !s)}
                      >
                        {showKey ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  <div className="key-meta-row">
                    <label className="meta checkbox-label">
                      <input
                        type="checkbox"
                        checked={rememberInSession}
                        onChange={(e) => toggleRemember(e.target.checked)}
                      />
                      Keep in tab session
                    </label>
                    <div
                      style={{ display: "flex", gap: 8, alignItems: "center" }}
                    >
                      {apiKey && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-compact"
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
                  <p className="meta" style={{ margin: 0 }}>
                    Forwarded per request via HTTPS header. Never stored or
                    logged server-side.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Step 1: Audio Excerpt */}
          <div className="rail-section">
            <div className="section-head">
              <h2 className="section-title">
                <span className="step-num">01</span> Audio excerpt
              </h2>
              <span className="meta">≤ 20 MiB · 120 s</span>
            </div>

            <div
              className={`dropzone${dragging ? " dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <input
                id="audio"
                type="file"
                aria-label="Upload audio excerpt"
                accept="audio/wav,audio/mpeg,audio/flac,audio/mp4,audio/aac,audio/ogg"
                onChange={(e) => acceptAudioFile(e.target.files?.[0] ?? null)}
              />
              <div className="dropzone-title">
                {file
                  ? "Drop or click to replace audio"
                  : "Drop audio file or browse"}
              </div>
              <div className="dropzone-sub">WAV · MP3 · FLAC · M4A · OGG</div>
            </div>

            <div className="audio-actions">
              <button
                type="button"
                className="btn btn-ghost btn-compact btn-full"
                onClick={() => void loadSampleAudio()}
              >
                Use bundled Mozart clip (6 s · CC0)
              </button>
            </div>

            {file && audioUrl && (
              <AudioDeck
                ref={audioDeckRef}
                file={file}
                audioUrl={audioUrl}
                duration={duration}
                onDuration={handleDuration}
                onPlaybackChange={handlePlaybackChange}
              />
            )}
          </div>

          {/* Step 2: Prompt */}
          <div className="rail-section">
            <div className="section-head">
              <h2 className="section-title">
                <span className="step-num">02</span> Listening prompt
              </h2>
              <span className="meta">{promptTemplates.length} templates</span>
            </div>

            <select
              className="select"
              aria-label="Prompt template"
              value={templateLabel}
              onChange={(e) => {
                const chosenLabel = e.target.value;
                setTemplateLabel(chosenLabel);
                const found = promptTemplates.find(
                  (t) => t.label === chosenLabel,
                );
                if (found) setPrompt(found.prompt);
              }}
            >
              <option value="">Choose a research template…</option>
              {promptTemplates.map((template) => (
                <option key={template.label} value={template.label}>
                  {template.label}
                </option>
              ))}
            </select>

            <div className="field">
              <textarea
                className="textarea"
                aria-label="Evaluation prompt"
                rows={5}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setTemplateLabel("");
                }}
              />
            </div>
          </div>

          {/* Step 3: Models */}
          <div className="rail-section">
            <div className="section-head">
              <h2 className="section-title">
                <span className="step-num">03</span> Audio models
              </h2>
              <span className="meta">{selected.length} / 4 selected</span>
            </div>

            {chosen.length > 0 && (
              <div className="selected-chips" aria-label="Selected models">
                {chosen.map((m) => (
                  <span className="chip" key={m.id}>
                    <span>{m.name}</span>
                    <button
                      type="button"
                      className="chip-remove"
                      aria-label={`Remove ${m.name}`}
                      onClick={() => toggleModel(m.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="model-search">
              <input
                type="search"
                className="input"
                aria-label="Filter models"
                placeholder={`Filter ${models.length || 30} audio-capable models…`}
                value={modelQuery}
                onChange={(e) => setModelQuery(e.target.value)}
              />
            </div>

            <div
              className="models-list"
              role="group"
              aria-label="Model catalog"
            >
              {filteredModels.length === 0 ? (
                <div className="model-row disabled">
                  <span className="meta">
                    {models.length === 0
                      ? "Fetching catalog…"
                      : "No models match your filter."}
                  </span>
                </div>
              ) : (
                filteredModels.map((m) => {
                  const usable = supportsJsonResponse(m);
                  const isChecked = selected.includes(m.id);
                  const atLimit = !isChecked && selected.length >= 4;
                  return (
                    <label
                      className={`model-row${isChecked ? " selected" : ""}${
                        !usable || atLimit ? " disabled" : ""
                      }`}
                      key={m.id}
                      title={
                        usable
                          ? `${m.id} · prompt $${m.pricing?.prompt ?? "—"}/token`
                          : "Does not advertise response_format support on OpenRouter."
                      }
                    >
                      <input
                        type="checkbox"
                        disabled={!usable || atLimit}
                        checked={isChecked}
                        onChange={() => toggleModel(m.id)}
                      />
                      <span className="model-info">
                        <span className="model-name">{m.name}</span>
                        <span className="model-meta-line">
                          <span>{m.id}</span>
                          <span>·</span>
                          <span>{formatContext(m.context_length)}</span>
                          <span>·</span>
                          <span>{formatPromptPrice(m.pricing?.prompt)}</span>
                          {!usable && <span>· no JSON mode</span>}
                        </span>
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <p className="meta" style={{ margin: "10px 0 0" }}>
              Identical audio bytes, prompt, temperature (0.2), and JSON schema
              sent to each exact model slug with provider fallbacks off.
            </p>
          </div>

          <div className="rail-footer">
            <div className="readiness-line">
              <span>{readinessText}</span>
              <span>temp 0.2</span>
            </div>
            <button
              type="button"
              className="btn btn-accent btn-full"
              disabled={busy}
              onClick={run}
            >
              {busy
                ? `Running comparison (${elapsedSec}s)…`
                : apiKey.trim()
                  ? "Run live BYOK comparison"
                  : connection?.mockMode
                    ? "Run mock comparison"
                    : "Run live comparison"}
            </button>
          </div>
        </aside>

        {/* Right Stage */}
        <section className="stage" ref={stageRef} aria-label="Comparison stage">
          <div
            className={`status-bar${
              messageTone === "error"
                ? " error"
                : messageTone === "live"
                  ? " live"
                  : ""
            }`}
            role="status"
          >
            <span>{message}</span>
          </div>

          <div className="stage-toolbar">
            <div className="toolbar-group">
              <div className="segmented" role="group" aria-label="Review mode">
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={viewMode === "blind"}
                  onClick={() => setViewMode("blind")}
                >
                  {viewMode === "blind" && (
                    <motion.span
                      layoutId="review-mode-pill"
                      className="segmented-pill lime"
                      transition={PILL_SPRING}
                    />
                  )}
                  <span className="segmented-label">Blind review</span>
                </button>
                <button
                  type="button"
                  className="segmented-btn diag"
                  aria-pressed={viewMode === "diagnostic"}
                  onClick={() => setViewMode("diagnostic")}
                >
                  {viewMode === "diagnostic" && (
                    <motion.span
                      layoutId="review-mode-pill"
                      className="segmented-pill dark"
                      transition={PILL_SPRING}
                    />
                  )}
                  <span className="segmented-label">
                    Diagnostics (reveal models)
                  </span>
                </button>
              </div>

              {results.length > 0 && (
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
                    {formatMode === "structured" && (
                      <motion.span
                        layoutId="format-mode-pill"
                        className="segmented-pill lime"
                        transition={PILL_SPRING}
                      />
                    )}
                    <span className="segmented-label">Structured</span>
                  </button>
                  <button
                    type="button"
                    className="segmented-btn diag"
                    aria-pressed={formatMode === "raw"}
                    onClick={() => setFormatMode("raw")}
                  >
                    {formatMode === "raw" && (
                      <motion.span
                        layoutId="format-mode-pill"
                        className="segmented-pill dark"
                        transition={PILL_SPRING}
                      />
                    )}
                    <span className="segmented-label">Raw JSON</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void loadSampleComparison()}
            >
              Load sample comparison (no key needed)
            </button>
          </div>

          {results.length > 0 && file && (
            <AcousticField
              energy={audioEnergy}
              playing={audioPlaying}
              compact
              label={`LIVE STIMULUS · ${file.name.toUpperCase()}`}
            />
          )}

          {isSampleView && (
            <div className="walkthrough-banner">
              <span>
                STATIC WALKTHROUGH · CC0 Mozart Piano Sonata No. 14 (6.0 s) ·
                Click any green timestamp pill to jump the audio player.
              </span>
              {!apiKey.trim() && (
                <button
                  type="button"
                  className="btn btn-ghost btn-compact"
                  onClick={() => setKeyDrawerOpen(true)}
                >
                  Add BYOK key for live models
                </button>
              )}
            </div>
          )}

          <div className="responses-grid">
            {busy ? (
              Array.from({ length: Math.max(1, selected.length) }, (_, idx) => (
                <div className="skeleton-card" key={idx} aria-busy="true">
                  <div className="skeleton-head">
                    <ListeningOrb index={idx} />
                    <div className="identity-badges">
                      <span className="badge-blind">
                        {BLIND_PLACEHOLDERS[idx]}
                      </span>
                      <span className="meta">listening · {elapsedSec}s</span>
                    </div>
                  </div>
                  <div
                    className="skeleton-bar"
                    style={{ width: "86%", height: 22 }}
                  />
                  <div
                    className="skeleton-bar"
                    style={{ width: "64%", height: 22 }}
                  />
                  <div className="skeleton-bar" style={{ width: "100%" }} />
                  <div className="skeleton-bar" style={{ width: "92%" }} />
                  <div className="skeleton-bar" style={{ width: "78%" }} />
                </div>
              ))
            ) : results.length > 0 ? (
              results.map((r, idx) => {
                const cardKey = `${r.blindLabel}-${r.model}`;
                return (
                  <ResponseCard
                    key={cardKey}
                    card={r}
                    index={idx}
                    viewMode={viewMode}
                    formatMode={formatMode}
                    judgment={judgments[cardKey]}
                    onUpdateJudgment={(next) =>
                      updateCardJudgment(cardKey, next)
                    }
                    onTogglePreferred={() => togglePreferred(cardKey)}
                    onSeek={file ? handleSeek : undefined}
                  />
                );
              })
            ) : (
              <article className="empty-specimen">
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

                <AcousticField
                  energy={audioEnergy}
                  playing={audioPlaying}
                  label="FIG. 01 · ACOUSTIC EVALUATION FIELD"
                />

                <div className="specimen-body">
                  <div className="specimen-eyebrow">
                    Audio Evaluation Workbench
                  </div>
                  <h1 className="specimen-title">
                    Hear how listening models actually describe the same sound.
                  </h1>
                  <p className="specimen-lead">
                    Send one audio excerpt and one structured prompt to up to
                    four OpenRouter audio models in parallel. Read randomized
                    blind responses side by side, check timestamped claims
                    against the waveform, score insight and evidence, then
                    reveal which model said what.
                  </p>

                  <div className="specimen-actions">
                    <button
                      type="button"
                      className="btn btn-accent"
                      onClick={() => void loadSampleComparison()}
                    >
                      Load CC0 Mozart walkthrough (no key)
                    </button>
                    {!canRunLive && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setKeyDrawerOpen(true)}
                      >
                        Configure OpenRouter BYOK key
                      </button>
                    )}
                  </div>

                  <div className="protocol-strip">
                    <div className="protocol-cell">
                      <div className="protocol-cell-num">01 / STIMULUS</div>
                      <div className="protocol-cell-title">
                        Identical audio bytes
                      </div>
                      <p className="protocol-cell-desc">
                        Every model receives the exact same excerpt, prompt, and
                        JSON response contract.
                      </p>
                    </div>
                    <div className="protocol-cell">
                      <div className="protocol-cell-num">02 / BLINDING</div>
                      <div className="protocol-cell-title">
                        Randomized blind labels
                      </div>
                      <p className="protocol-cell-desc">
                        Display order is shuffled server-side independent of
                        completion speed so you judge ears first.
                      </p>
                    </div>
                    <div className="protocol-cell">
                      <div className="protocol-cell-num">03 / AUDIT</div>
                      <div className="protocol-cell-title">
                        Exportable run ledger
                      </div>
                      <p className="protocol-cell-desc">
                        BYOK runs and scores stay in your browser ledger; local
                        CLI runs log to SQLite with SHA-256 audio hashes.
                      </p>
                    </div>
                  </div>

                  <p className="meta specimen-footnote">
                    No invented responses appear unless you explicitly load the
                    labeled CC0 walkthrough above.
                  </p>
                </div>
              </article>
            )}
          </div>

          {/* Keyboard shortcut telemetry strip */}
          <footer className="kbd-strip" aria-label="Keyboard shortcuts">
            <span>
              <kbd>B</kbd> Blind / Diagnostics
            </span>
            {results.length > 0 && (
              <span>
                <kbd>R</kbd> Structured / JSON
              </span>
            )}
            {file && (
              <span>
                <kbd>Space</kbd> Play / Pause
              </span>
            )}
            <span>
              <kbd>⌘P</kbd> Print audit sheet
            </span>
          </footer>
        </section>
      </div>
    </main>
  );
}
