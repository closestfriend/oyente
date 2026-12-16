import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { normalizeResponse } from "@/lib/evaluation";
import { DEFAULT_MAX_TOKENS, OpenRouterResponseError } from "@/lib/openrouter";
import {
  EVALUATION_SYSTEM_PROMPT,
  EvaluationInputError,
  runEvaluation,
  type EvaluationRequest,
} from "@/lib/run-evaluation";

const request = (over: Partial<EvaluationRequest> = {}): EvaluationRequest => ({
  name: "clip.wav",
  type: "audio/wav",
  duration: 15.6,
  start: 0.2,
  end: 15.8,
  prompt: "Describe the groove.",
  audio: "QUJD".repeat(10),
  format: "wav",
  models: [{ id: "a/one" }, { id: "b/two", provider: "prov" }],
  ...over,
});

const okResult = (
  model: string,
  usage: object | null = null,
  extra: { finishReason?: string | null; actualProvider?: string | null } = {},
) => {
  const raw = JSON.stringify({ summary: `ok from ${model}` });
  return {
    raw,
    reasoningApplied: "effort=medium (auto)",
    normalized: normalizeResponse(raw),
    provider: [],
    requestId: "req-1",
    model,
    usage,
    finishReason: extra.finishReason ?? "stop",
    actualProvider: extra.actualProvider ?? null,
    latencyMs: 12,
  };
};

describe("runEvaluation input checks", () => {
  it.each([[0], [5]])("rejects %i models with a 400", async (count) => {
    const models = Array.from({ length: count }, (_, i) => ({ id: `m/${i}` }));
    const execute = vi.fn();
    const save = vi.fn();
    const error = await runEvaluation(request({ models }), {
      execute,
      save,
    }).catch((e) => e);
    expect(error).toBeInstanceOf(EvaluationInputError);
    expect(error.status).toBe(400);
    expect(error.message).toBe("Select one to four models.");
    expect(execute).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("rejects oversized encoded audio with a 413", async () => {
    const save = vi.fn();
    const error = await runEvaluation(
      request({ audio: "A".repeat(28_000_001) }),
      { save },
    ).catch((e) => e);
    expect(error).toBeInstanceOf(EvaluationInputError);
    expect(error.status).toBe(413);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("runEvaluation mock mode", () => {
  it("never contacts a model and saves one blind-labelled run", async () => {
    const execute = vi.fn();
    const save = vi.fn().mockResolvedValue(undefined);
    const body = request();
    const result = await runEvaluation(body, { execute, save, mock: true });

    expect(execute).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    const [run, entries] = save.mock.calls[0];
    expect(run).toMatchObject({
      id: result.id,
      audioName: "clip.wav",
      mimeType: "audio/wav",
      byteSize: Math.floor(body.audio.length * 0.75),
      duration: 16,
      excerptStart: 0,
      excerptEnd: 16,
      system: EVALUATION_SYSTEM_PROMPT,
      status: "complete",
      mock: true,
    });
    expect(run.audioHash).toBe(
      createHash("sha256").update(body.audio).digest("hex"),
    );
    expect(JSON.parse(run.settings)).toEqual({
      temperature: 0.2,
      maxTokens: DEFAULT_MAX_TOKENS,
      fallbacks: false,
      requireParameters: true,
      responseHealing: true,
      reasoning: {
        preference: "auto",
        applied: { "a/one": "mock (not sent)", "b/two": "mock (not sent)" },
      },
    });
    const blind = JSON.parse(run.blindMap);
    expect(Object.keys(blind).sort()).toEqual(["a/one", "b/two"]);
    expect(new Set(Object.values(blind)).size).toBe(2);
    expect(entries).toHaveLength(2);
    expect(
      entries.every((e: { status: string }) => e.status === "success"),
    ).toBe(true);
    expect(result.mock).toBe(true);
    expect(result.responses[0].normalized.summary).toContain("Mock analysis");
  });
});

describe("runEvaluation live path", () => {
  it("records the finish reason and the provider that actually served each reply", async () => {
    const execute = vi.fn(async (input: { model: string }) =>
      okResult(input.model, null, {
        finishReason: input.model === "a/one" ? "stop" : "length",
        actualProvider: "Google AI Studio",
      }),
    );
    const result = await runEvaluation(request(), {
      execute,
      save: vi.fn().mockResolvedValue(undefined),
      mock: false,
    });
    expect(
      result.responses.map((r) => [r.finishReason, r.actualProvider]),
    ).toEqual([
      ["stop", "Google AI Studio"],
      ["length", "Google AI Studio"],
    ]);
  });

  it("keeps what a failed reply reported, so truncation is distinguishable from refusal", async () => {
    const execute = vi.fn(async () => {
      throw new OpenRouterResponseError("no displayable text", {
        finishReason: "length",
        actualProvider: "Google AI Studio",
        usage: { completion_tokens: 2000 },
      });
    });
    const result = await runEvaluation(request(), {
      execute,
      save: vi.fn().mockResolvedValue(undefined),
      mock: false,
    });
    expect(result.responses[0]).toMatchObject({
      status: "failure",
      error: "no displayable text",
      finishReason: "length",
      actualProvider: "Google AI Studio",
      usage: JSON.stringify({ completion_tokens: 2000 }),
    });
  });

  it("stores the token usage OpenRouter reports, so reasoning spend is visible", async () => {
    const usage = {
      prompt_tokens: 1200,
      completion_tokens: 900,
      completion_tokens_details: { reasoning_tokens: 400 },
    };
    const execute = vi.fn(async (input: { model: string }) =>
      okResult(input.model, usage),
    );
    const result = await runEvaluation(request(), {
      execute,
      save: vi.fn().mockResolvedValue(undefined),
      mock: false,
    });
    expect(result.responses.map((r) => r.usage)).toEqual([
      JSON.stringify(usage),
      JSON.stringify(usage),
    ]);
  });

  it("stores no usage when the provider reports none", async () => {
    const execute = vi.fn(async (input: { model: string }) =>
      okResult(input.model),
    );
    const result = await runEvaluation(request(), {
      execute,
      save: vi.fn().mockResolvedValue(undefined),
      mock: false,
    });
    expect(result.responses.map((r) => r.usage)).toEqual([null, null]);
  });

  it("passes the exact request to each model and records mixed outcomes", async () => {
    const execute = vi.fn(async (input: { model: string }) => {
      if (input.model === "b/two")
        throw new Error("This operation was aborted");
      return okResult(input.model);
    });
    const save = vi.fn().mockResolvedValue(undefined);
    const body = request({ temperature: 0.5, maxTokens: 4000 });
    const result = await runEvaluation(body, { execute, save, mock: false });

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledWith({
      model: "b/two",
      provider: "prov",
      prompt: "Describe the groove.",
      system: EVALUATION_SYSTEM_PROMPT,
      audioBase64: body.audio,
      audioFormat: "wav",
      temperature: 0.5,
      maxTokens: 4000,
    });
    const [success, failure] = result.responses;
    expect(success).toMatchObject({
      model: "a/one",
      status: "success",
      returnedModel: "a/one",
      requestedProvider: null,
      error: null,
    });
    expect(success.normalized.summary).toBe("ok from a/one");
    expect(failure).toMatchObject({
      model: "b/two",
      status: "failure",
      requestedProvider: "prov",
      raw: null,
      normalized: null,
      error: "This operation was aborted",
    });
    const blind = JSON.parse(save.mock.calls[0][0].blindMap);
    expect(success.blindLabel).toBe(blind["a/one"]);
    expect(failure.blindLabel).toBe(blind["b/two"]);
  });

  it("labels non-Error rejections as unknown failures", async () => {
    const execute = vi.fn(async () => {
      throw "boom";
    });
    const result = await runEvaluation(request(), {
      execute,
      save: vi.fn().mockResolvedValue(undefined),
      mock: false,
    });
    expect(result.responses.map((r) => r.error)).toEqual([
      "Unknown request failure",
      "Unknown request failure",
    ]);
  });
});
