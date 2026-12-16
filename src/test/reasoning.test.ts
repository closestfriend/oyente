import { afterEach, describe, expect, it, vi } from "vitest";
import { executeOpenRouter } from "@/lib/openrouter";
import {
  planReasoning,
  resetReasoningCatalogCache,
  resolveReasoningMetadata,
  type ReasoningMetadata,
} from "@/lib/reasoning";

// Catalog shapes observed from OpenRouter (2026-12-08).
const NEON: ReasoningMetadata = {
  mandatory: true,
  supportedEfforts: ["xhigh", "high", "medium", "low"],
  defaultEffort: "medium",
};
const FLASH38: ReasoningMetadata = {
  mandatory: true,
  supportedEfforts: ["high", "medium", "low"],
  defaultEffort: "medium",
};
const EMBER: ReasoningMetadata = {
  mandatory: true,
  supportedEfforts: ["max", "xhigh", "high", "medium", "low", "minimal"],
  defaultEffort: "max",
};
const QWEN_OMNI: ReasoningMetadata = {
  mandatory: false,
  supportsMaxTokens: true,
};
const MIMO: ReasoningMetadata = { mandatory: false };

describe("planReasoning auto policy", () => {
  it("caps mandatory Gemini-style models at medium (~50% of budget)", () => {
    expect(planReasoning(NEON, undefined, 8000).request).toEqual({ effort: "medium" });
    expect(planReasoning(FLASH38, undefined, 8000).request).toEqual({ effort: "medium" });
  });

  it("does not inherit a model's max default effort (ember defaults to max)", () => {
    expect(planReasoning(EMBER, undefined, 8000).request).toEqual({ effort: "medium" });
  });

  it("uses an exact 50% budget where the catalog supports max_tokens", () => {
    expect(planReasoning(QWEN_OMNI, undefined, 8000).request).toEqual({ max_tokens: 4000 });
    // 50% of 2000 is 1000, but the clamp keeps ≥1024 tokens for the answer.
    expect(planReasoning(QWEN_OMNI, undefined, 2000).request).toEqual({ max_tokens: 976 });
  });

  it("sends nothing when the catalog declares no reasoning controls", () => {
    expect(planReasoning(MIMO, undefined, 8000).request).toBeUndefined();
    expect(planReasoning(undefined, undefined, 8000).request).toBeUndefined();
  });
});

describe("planReasoning explicit preferences", () => {
  it("clamps effort to the supported list (nearest, ties go lower)", () => {
    expect(planReasoning(NEON, { effort: "minimal" }, 8000).request).toEqual({ effort: "low" });
    expect(planReasoning(FLASH38, { effort: "xhigh" }, 8000).request).toEqual({ effort: "high" });
    expect(planReasoning(FLASH38, { effort: "low" }, 8000).request).toEqual({ effort: "low" });
  });

  it("ignores effort=none for mandatory-reasoning models", () => {
    expect(planReasoning(NEON, { effort: "none" }, 8000).request).toEqual({ effort: "medium" });
  });

  it("honors an exact budget on max_tokens models, clamped for answer headroom", () => {
    expect(planReasoning(QWEN_OMNI, { maxTokens: 2000 }, 8000).request).toEqual({ max_tokens: 2000 });
    expect(planReasoning(QWEN_OMNI, { maxTokens: 9000 }, 8000).request).toEqual({ max_tokens: 6976 });
  });

  it("converts an exact budget to the nearest effort bucket on effort-only models", () => {
    // 1600/8000 = 20% → low
    expect(planReasoning(NEON, { maxTokens: 1600 }, 8000).request).toEqual({ effort: "low" });
    // 6400/8000 = 80% → high
    expect(planReasoning(NEON, { maxTokens: 6400 }, 8000).request).toEqual({ effort: "high" });
  });

  it("sends explicit preferences even without catalog metadata", () => {
    expect(planReasoning(undefined, { effort: "low" }, 8000).request).toEqual({ effort: "low" });
    expect(planReasoning(undefined, { maxTokens: 1000 }, 8000).request).toEqual({ max_tokens: 1000 });
  });

  it("honors enabled=false only where reasoning is optional", () => {
    expect(planReasoning(MIMO, { enabled: false }, 8000).request).toBeUndefined();
    expect(planReasoning(NEON, { enabled: false }, 8000).request).toEqual({ effort: "medium" });
  });
});

describe("resolveReasoningMetadata", () => {
  afterEach(() => {
    resetReasoningCatalogCache();
    vi.unstubAllGlobals();
  });

  it("maps catalog entries and skips models whose parameters exclude reasoning", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        data: [
          {
            id: "google/gemini-4-neon",
            supported_parameters: ["reasoning", "response_format"],
            reasoning: {
              mandatory: true,
              supported_efforts: ["xhigh", "high", "medium", "low"],
              default_effort: "medium",
            },
          },
          {
            id: "vendor/no-reasoning",
            supported_parameters: ["temperature"],
            reasoning: { mandatory: true },
          },
        ],
      }),
    })) as never;
    const neon = await resolveReasoningMetadata("google/gemini-4-neon", { fetchFn });
    expect(neon).toEqual({
      supportedEfforts: ["xhigh", "high", "medium", "low"],
      defaultEffort: "medium",
      mandatory: true,
      supportsMaxTokens: undefined,
    });
    expect(await resolveReasoningMetadata("vendor/no-reasoning", { fetchFn })).toBeUndefined();
    expect(fetchFn).toHaveBeenCalledTimes(1); // cached after first fetch
  });

  it("fails open (undefined) when the catalog fetch fails", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error("network down");
    }) as never;
    expect(await resolveReasoningMetadata("google/gemini-4-neon", { fetchFn })).toBeUndefined();
  });
});

describe("executeOpenRouter reasoning wiring", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the planned reasoning field and reports what was applied", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { body?: string }) => {
        sentBody = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "gen-1",
            model: "google/gemini-4-neon",
            choices: [
              {
                finish_reason: "stop",
                message: { content: JSON.stringify({ summary: "ok" }) },
              },
            ],
            usage: { completion_tokens_details: { reasoning_tokens: 900 } },
          }),
        };
      }),
    );
    const result = await executeOpenRouter({
      model: "google/gemini-4-neon",
      prompt: "Describe.",
      system: "Be rigorous.",
      audioBase64: "QUJD",
      audioFormat: "wav",
      temperature: 0.2,
      maxTokens: 8000,
      resolveReasoningMetadata: async () => NEON,
    });
    expect(sentBody.reasoning).toEqual({ effort: "medium" });
    expect(result.reasoningApplied).toContain("effort=medium");
  });

  it("sends no reasoning field when the catalog declares none", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { body?: string }) => {
        sentBody = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "gen-1",
            model: "xiaomi/mimo-v2.6-flash",
            choices: [
              {
                finish_reason: "stop",
                message: { content: JSON.stringify({ summary: "ok" }) },
              },
            ],
          }),
        };
      }),
    );
    const result = await executeOpenRouter({
      model: "xiaomi/mimo-v2.6-flash",
      prompt: "Describe.",
      system: "Be rigorous.",
      audioBase64: "QUJD",
      audioFormat: "wav",
      temperature: 0.2,
      maxTokens: 8000,
      resolveReasoningMetadata: async () => MIMO,
    });
    expect(sentBody.reasoning).toBeUndefined();
    expect(result.reasoningApplied).toContain("none");
  });
});
