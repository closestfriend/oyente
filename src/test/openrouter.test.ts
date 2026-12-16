import { describe, expect, it } from "vitest";
import {
  buildOpenRouterRequest,
  extractResponseText,
  parseRouterMetadata,
} from "@/lib/openrouter";

describe("OpenRouter request builder", () => {
  it("pins the requested provider and disables fallback routing", () => {
    const request = buildOpenRouterRequest({
      model: "google/gemini-audio",
      provider: "google-ai-studio",
      prompt: "Describe the music.",
      system: "Be careful.",
      audioBase64: "YWJj",
      audioFormat: "mp3",
      temperature: 0.2,
      maxTokens: 600,
    });
    expect(request.provider).toEqual({
      order: ["google-ai-studio"],
      allow_fallbacks: false,
      require_parameters: true,
    });
    expect(request.plugins).toEqual([{ id: "response-healing" }]);
    expect(request.response_format).toEqual({ type: "json_object" });
    expect(request.messages[1].content).toContainEqual({
      type: "input_audio",
      input_audio: { data: "YWJj", format: "mp3" },
    });
  });
  it("preserves every router attempt for audit", () =>
    expect(
      parseRouterMetadata({
        attempts: [
          { provider: "a", status: 503 },
          { provider: "b", status: 200 },
        ],
      }),
    ).toEqual([
      { provider: "a", status: 503 },
      { provider: "b", status: 200 },
    ]));
});

describe("extractResponseText", () => {
  it("reads text from provider content blocks", () =>
    expect(
      extractResponseText({
        choices: [
          {
            message: {
              content: [
                { type: "text", text: "Audible bass enters at 00:12." },
              ],
            },
          },
        ],
      }),
    ).toBe("Audible bass enters at 00:12."));
  it("rejects success payloads without displayable model output", () =>
    expect(() => extractResponseText({ choices: [{ message: {} }] })).toThrow(
      "no displayable text",
    ));
});

describe("generation defaults", () => {
  it("allocates 8,000 completion tokens so reasoning models can finish thinking and still answer", async () => {
    const { DEFAULT_MAX_TOKENS } = await import("@/lib/openrouter");
    expect(DEFAULT_MAX_TOKENS).toBe(8000);
  });
});
