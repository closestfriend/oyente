import { afterEach, describe, expect, it, vi } from "vitest";
import {
  executeOpenRouter,
  extractActualProvider,
  OpenRouterResponseError,
} from "@/lib/openrouter";

describe("extractActualProvider", () => {
  it("uses the attempt that returned 200", () => {
    expect(
      extractActualProvider({
        attempts: [
          { provider: "FirstChoice", model: "m", status: 503 },
          { provider: "Google AI Studio", model: "m", status: 200 },
        ],
      }),
    ).toBe("Google AI Studio");
  });

  it("falls back to the selected endpoint when attempts are absent", () => {
    expect(
      extractActualProvider({
        endpoints: {
          total: 2,
          available: [
            { model: "m", provider: "Other", selected: false },
            { model: "m", provider: "OpenAI", selected: true },
          ],
        },
      }),
    ).toBe("OpenAI");
  });

  it("returns null when the metadata names no provider", () => {
    expect(extractActualProvider(undefined)).toBeNull();
    expect(extractActualProvider({ attempts: [] })).toBeNull();
    expect(
      extractActualProvider({
        attempts: [{ provider: "Down", status: 500 }],
      }),
    ).toBeNull();
  });
});

describe("executeOpenRouter reply details", () => {
  const input = {
    model: "google/gemini-audio",
    prompt: "Describe it.",
    system: "Be rigorous.",
    audioBase64: "QUJD",
    audioFormat: "wav",
    temperature: 0.2,
    maxTokens: 8000,
  };
  const reply = (body: unknown, status = 200) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
      })),
    );
  const metadata = {
    attempts: [{ provider: "Google AI Studio", model: "m", status: 200 }],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns finish reason, serving provider and usage with the reply", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    reply({
      id: "gen-1",
      model: "google/gemini-audio",
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify({ summary: "tight loop" }) },
        },
      ],
      usage: { completion_tokens: 40, cost: 0.001 },
      openrouter_metadata: metadata,
    });
    const result = await executeOpenRouter(input);
    expect(result).toMatchObject({
      finishReason: "stop",
      actualProvider: "Google AI Studio",
      usage: { completion_tokens: 40, cost: 0.001 },
    });
    expect(result.normalized.summary).toBe("tight loop");
  });

  it("flags a reply that has text but was cut off at max_tokens", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    reply({
      id: "gen-2",
      choices: [
        { finish_reason: "length", message: { content: '{"summary":"half' } },
      ],
    });
    expect((await executeOpenRouter(input)).finishReason).toBe("length");
  });

  it("keeps the details when a reasoning model spends the budget and writes nothing", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    reply({
      id: "gen-3",
      choices: [{ finish_reason: "length", message: { content: "" } }],
      usage: {
        completion_tokens: 2000,
        completion_tokens_details: { reasoning_tokens: 1997 },
      },
      openrouter_metadata: metadata,
    });
    const error = await executeOpenRouter(input).catch((e) => e);
    expect(error).toBeInstanceOf(OpenRouterResponseError);
    expect(error.message).toContain("no displayable text");
    expect(error).toMatchObject({
      finishReason: "length",
      actualProvider: "Google AI Studio",
      usage: { completion_tokens_details: { reasoning_tokens: 1997 } },
    });
  });

  it("keeps the provider when OpenRouter rejects the request", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    reply(
      {
        error: { message: "No endpoints found that can handle the parameters" },
        openrouter_metadata: {
          attempts: [{ provider: "Google AI Studio", status: 200 }],
        },
      },
      404,
    );
    const error = await executeOpenRouter(input).catch((e) => e);
    expect(error).toBeInstanceOf(OpenRouterResponseError);
    expect(error.message).toBe(
      "No endpoints found that can handle the parameters",
    );
    expect(error.actualProvider).toBe("Google AI Studio");
    expect(error.status).toBe(404);
  });
});
