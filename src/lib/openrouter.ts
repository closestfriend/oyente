import { normalizeResponse } from "./evaluation";
import {
  planReasoning,
  resolveReasoningMetadata,
  type ReasoningMetadata,
  type ReasoningPreference,
} from "./reasoning";
// Reasoning models spend this budget thinking before they write: at 2000,
// gemini-4-neon used 1997 tokens on reasoning and returned an empty answer.
export const DEFAULT_MAX_TOKENS = 8000;

export type OpenRouterInput = {
  model: string;
  provider?: string;
  prompt: string;
  system: string;
  audioBase64: string;
  audioFormat: string;
  temperature: number;
  maxTokens: number;
  /** Caller preference; undef. = catalog-gated auto policy (see reasoning.ts). */
  reasoning?: ReasoningPreference;
  /** Optional caller-supplied OpenRouter API key (BYOK); never persisted or logged. */
  apiKey?: string;
  /** Test seam for catalog metadata; defaults to the OpenRouter catalog. */
  resolveReasoningMetadata?: (
    modelId: string,
  ) => Promise<ReasoningMetadata | undefined>;
};
export function buildOpenRouterRequest(input: OpenRouterInput) {
  return {
    model: input.model,
    temperature: input.temperature,
    max_tokens: input.maxTokens,
    response_format: { type: "json_object" },
    // OpenRouter Response Healing: repairs malformed JSON syntax (missing
    // brackets/commas, trailing commas, markdown fences, prose-wrapped JSON)
    // before we parse it. Activates for non-streaming json_object/json_schema
    // requests — which is every request built here. It cannot repair replies
    // truncated by max_tokens, empty/refused replies, or provider HTTP errors
    // (e.g. MiMo's "Provider returned error"), where no JSON was produced.
    plugins: [{ id: "response-healing" }],
    provider: {
      ...(input.provider ? { order: [input.provider] } : {}),
      allow_fallbacks: false,
      require_parameters: true,
    },
    messages: [
      { role: "system", content: input.system },
      {
        role: "user",
        content: [
          { type: "text", text: input.prompt },
          {
            type: "input_audio",
            input_audio: { data: input.audioBase64, format: input.audioFormat },
          },
        ],
      },
    ],
  };
}
export function parseRouterMetadata(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as { attempts?: unknown[] }).attempts)
  )
    return [];
  return (value as { attempts: unknown[] }).attempts.filter(
    (entry): entry is Record<string, unknown> =>
      Boolean(entry && typeof entry === "object"),
  );
}
type ContentBlock = { type?: string; text?: string | { value?: string } };
export function extractResponseText(payload: unknown) {
  const record = payload as {
    choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
  };
  const choice = record.choices?.[0];
  const content = choice?.message?.content ?? choice?.text;
  if (typeof content === "string" && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content
      .map((block: ContentBlock) =>
        typeof block?.text === "string"
          ? block.text
          : (block?.text?.value ?? ""),
      )
      .filter(Boolean)
      .join("\n")
      .trim();
    if (text) return text;
  }
  throw new Error(
    `OpenRouter returned no displayable text for this model${describeEmptyResponse(payload)}.`,
  );
}
// Why a reply came back empty: a reasoning model can spend its whole output
// budget thinking (finish_reason "length"), or the provider can stop or refuse.
function describeEmptyResponse(payload: unknown) {
  const record = payload as {
    choices?: Array<{
      finish_reason?: unknown;
      native_finish_reason?: unknown;
      message?: { refusal?: unknown };
    }>;
    usage?: {
      completion_tokens?: unknown;
      completion_tokens_details?: { reasoning_tokens?: unknown };
    };
  };
  const choice = record.choices?.[0];
  const reasoning = record.usage?.completion_tokens_details?.reasoning_tokens;
  const parts = [
    choice?.finish_reason
      ? `finish_reason ${String(choice.finish_reason)}`
      : "",
    choice?.native_finish_reason
      ? `native ${String(choice.native_finish_reason)}`
      : "",
    choice?.message?.refusal
      ? `refusal: ${String(choice.message.refusal).slice(0, 120)}`
      : "",
    record.usage?.completion_tokens !== undefined
      ? `${String(record.usage.completion_tokens)} completion tokens`
      : "",
    reasoning !== undefined ? `${String(reasoning)} reasoning` : "",
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}
// The provider that actually served a request. OpenRouter documents no
// top-level provider field; the name is inside openrouter_metadata, on the
// attempt that returned 200 or on the endpoint marked selected.
export function extractActualProvider(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const record = metadata as {
    attempts?: Array<{ provider?: unknown; status?: unknown }>;
    endpoints?: {
      available?: Array<{ provider?: unknown; selected?: unknown }>;
    };
  };
  const attempts = Array.isArray(record.attempts) ? record.attempts : [];
  const served = [...attempts]
    .reverse()
    .find((a) => a?.status === 200 && typeof a.provider === "string");
  if (served) return served.provider as string;
  const list = record.endpoints?.available;
  const selected = (Array.isArray(list) ? list : []).find(
    (e) => e?.selected === true && typeof e.provider === "string",
  );
  return selected ? (selected.provider as string) : null;
}
// What a reply says about how it ended. Kept even when no text came back, so a
// reply truncated at max_tokens is recorded instead of silently lost.
export function responseDetails(payload: Record<string, unknown>) {
  const choice = (
    payload.choices as Array<{ finish_reason?: unknown }> | undefined
  )?.[0];
  return {
    finishReason:
      typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
    actualProvider: extractActualProvider(payload.openrouter_metadata),
    usage: payload.usage ?? null,
  };
}
export class OpenRouterResponseError extends Error {
  finishReason: string | null;
  actualProvider: string | null;
  usage: unknown;
  // HTTP status when OpenRouter itself rejected the request (404 = no endpoint
  // can handle these parameters, 401 = key, ...). Null for later-stage failures
  // such as an empty completion, where diagnosability comes from finishReason.
  status: number | null;
  constructor(
    message: string,
    details: ReturnType<typeof responseDetails>,
    status: number | null = null,
  ) {
    super(message);
    this.name = "OpenRouterResponseError";
    this.finishReason = details.finishReason;
    this.actualProvider = details.actualProvider;
    this.usage = details.usage;
    this.status = status;
  }
}
// A 16 s excerpt took 19-30 s per model, so a 96 s track needs well over the
// old 60 s. "This operation was aborted" was this timer firing.
export const REQUEST_TIMEOUT_MS = 240_000;
export async function executeOpenRouter(input: OpenRouterInput) {
  const apiKey = input.apiKey?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey)
    throw new Error(
      "No OpenRouter API key supplied. Enter your OpenRouter key (BYOK) or configure OPENROUTER_API_KEY on the server.",
    );
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS),
    started = Date.now();
  // Plan the reasoning budget against catalog metadata before sending: with
  // require_parameters, an unsupported reasoning field could narrow routing
  // to nothing, and an unbounded thinking budget truncates the answer. The
  // planner sends nothing unless the catalog declares support (or the caller
  // explicitly asked). Fail-open: metadata lookup errors mean "send nothing".
  let reasoningApplied = "none (no catalog metadata)";
  let plannedReasoning: ReturnType<typeof planReasoning>["request"];
  try {
    const metadata = await (
      input.resolveReasoningMetadata ?? resolveReasoningMetadata
    )(input.model);
    const planned = planReasoning(metadata, input.reasoning, input.maxTokens);
    plannedReasoning = planned.request;
    reasoningApplied = planned.applied;
  } catch {
    // Keep today's behavior: no reasoning field.
  }
  const requestBody: Record<string, unknown> = { ...buildOpenRouterRequest(input) };
  if (plannedReasoning) requestBody.reasoning = plannedReasoning;
  try {
    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-OpenRouter-Metadata": "enabled",
        },
        body: JSON.stringify(requestBody),
      },
    );
    const payload = (await response.json()) as Record<string, unknown>;
    const details = responseDetails(payload);
    if (!response.ok)
      throw new OpenRouterResponseError(
        String(
          (payload.error as { message?: string } | undefined)?.message ??
            `OpenRouter request failed (${response.status}).`,
        ),
        details,
        response.status,
      );
    let raw: string;
    try {
      raw = extractResponseText(payload);
    } catch (error) {
      throw new OpenRouterResponseError(
        error instanceof Error ? error.message : String(error),
        details,
      );
    }
    return {
      raw,
      reasoningApplied,
      normalized: normalizeResponse(raw),
      provider: parseRouterMetadata(payload.openrouter_metadata),
      requestId: String(payload.id ?? ""),
      model: String(payload.model ?? input.model),
      usage: details.usage,
      finishReason: details.finishReason,
      actualProvider: details.actualProvider,
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}
