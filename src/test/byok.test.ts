import { afterEach, describe, expect, it, vi } from "vitest";
import { databasePath } from "@/db/path";
import { normalizeResponse } from "@/lib/evaluation";
import { runEvaluation, type EvaluationRequest } from "@/lib/run-evaluation";
import { SAMPLE_COMPARISON_RESULTS } from "@/lib/sample-comparison";

const sampleReq: EvaluationRequest = {
  name: "piano.wav",
  type: "audio/wav",
  duration: 6,
  start: 0,
  end: 6,
  prompt: "Describe the piano excerpt.",
  audio: "QUJD".repeat(10),
  format: "wav",
  models: [{ id: "google/gemini-2.5-flash" }],
};

describe("BYOK and serverless Vercel support", () => {
  const origVercel = process.env.VERCEL;
  const origDbUrl = process.env.OYENTE_DATABASE_URL;
  const origAuralisDbUrl = process.env.AURALIS_DATABASE_URL;

  afterEach(() => {
    if (origVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = origVercel;
    if (origDbUrl === undefined) delete process.env.OYENTE_DATABASE_URL;
    else process.env.OYENTE_DATABASE_URL = origDbUrl;
    if (origAuralisDbUrl === undefined) delete process.env.AURALIS_DATABASE_URL;
    else process.env.AURALIS_DATABASE_URL = origAuralisDbUrl;
  });

  it("uses /tmp/oyente.db on Vercel when no database URL is set", () => {
    delete process.env.OYENTE_DATABASE_URL;
    delete process.env.AURALIS_DATABASE_URL;
    process.env.VERCEL = "1";
    expect(databasePath()).toBe("/tmp/oyente.db");
  });

  it("forwards an ephemeral BYOK apiKey and skips server persistence when persist=false", async () => {
    const raw = JSON.stringify({ summary: "ok" });
    const execute = vi.fn(async () => ({
      raw,
      reasoningApplied: "none",
      normalized: normalizeResponse(raw),
      provider: [],
      requestId: "req-byok",
      model: "google/gemini-2.5-flash",
      usage: null,
      finishReason: "stop",
      actualProvider: "Google AI Studio",
      latencyMs: 42,
    }));
    const save = vi.fn();

    const result = await runEvaluation(sampleReq, {
      execute,
      save,
      mock: false,
      apiKey: "sk-or-v1-test-key",
      persist: false,
    });

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "sk-or-v1-test-key" }),
    );
    expect(save).not.toHaveBeenCalled();
    expect(result.persisted).toBe(false);
    expect(result.responses[0].status).toBe("success");
  });

  it("ships clearly labeled CC0 walkthrough comparison entries", () => {
    expect(SAMPLE_COMPARISON_RESULTS.length).toBeGreaterThanOrEqual(2);
    expect(
      SAMPLE_COMPARISON_RESULTS.every((c) => c.model.includes("walkthrough")),
    ).toBe(true);
  });
});
