// Reasoning-budget planning against OpenRouter catalog metadata.
//
// Why: reasoning tokens count against max_tokens on most providers. A model
// that thinks for 5,036 of an 8,000 budget (gemini-4-neon, 2026-12-07 run)
// truncates its visible answer. Callers shouldn't have to notice or care —
// the default policy caps reasoning at ~50% of the output budget when the
// model's catalog entry declares reasoning controls, and stays silent
// (sends nothing) when it doesn't.
//
// Explicit preferences (CLI/API) win, adjusted to what the model declares:
// effort values are clamped to supported_efforts, "none" is ignored for
// mandatory-reasoning models, and exact max_tokens budgets are converted to
// the nearest effort bucket for effort-only models.

export const EFFORT_ORDER = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type ReasoningEffort = (typeof EFFORT_ORDER)[number];

export type ReasoningPreference = {
  effort?: string;
  maxTokens?: number;
  enabled?: boolean;
};

export type ReasoningMetadata = {
  supportedEfforts?: string[] | null;
  defaultEffort?: string | null;
  mandatory?: boolean;
  supportsMaxTokens?: boolean;
};

export type PlannedReasoning = {
  /** Value for the OpenRouter `reasoning` request field, if any. */
  request?: { effort: string } | { max_tokens: number } | { enabled: boolean };
  /** Short human-readable record stored in run settings. */
  applied: string;
};

const BUCKET_PCT: Array<{ effort: ReasoningEffort; pct: number }> = [
  { effort: "none", pct: 0 },
  { effort: "minimal", pct: 0.1 },
  { effort: "low", pct: 0.2 },
  { effort: "medium", pct: 0.5 },
  { effort: "high", pct: 0.8 },
  { effort: "xhigh", pct: 0.95 },
  { effort: "max", pct: 0.95 },
];

function effortIndex(effort: string) {
  return (EFFORT_ORDER as readonly string[]).indexOf(effort);
}

/** Nearest supported effort; ties go to the lower effort (truncation-safe). */
function nearestSupported(
  target: string,
  supported: string[] | null | undefined,
): string {
  if (!supported?.length) return target;
  if (supported.includes(target)) return target;
  let best = supported[0];
  for (const candidate of supported) {
    const distance = Math.abs(effortIndex(candidate) - effortIndex(target));
    const bestDistance = Math.abs(effortIndex(best) - effortIndex(target));
    if (
      distance < bestDistance ||
      (distance === bestDistance && effortIndex(candidate) < effortIndex(best))
    )
      best = candidate;
  }
  return best;
}

/** Default: aim for medium (~50% of budget), stepping down before up. */
function defaultPolicyEffort(supported: string[] | null | undefined): string {
  for (const candidate of ["medium", "low", "minimal", "high", "xhigh", "max"]) {
    if (!supported?.length || supported.includes(candidate)) return candidate;
  }
  return "none";
}

/** Cap a reasoning budget so at least ~1k tokens (or half) remain visible. */
function clampReasoningBudget(budget: number, maxTokens: number) {
  const upper =
    maxTokens > 1024 ? maxTokens - 1024 : Math.max(1, maxTokens - 256);
  return Math.max(1, Math.min(Math.floor(budget), upper));
}

export function planReasoning(
  metadata: ReasoningMetadata | undefined,
  preference: ReasoningPreference | undefined,
  maxTokens: number,
): PlannedReasoning {
  // Explicit opt-out (only honored where reasoning is optional).
  if (preference?.enabled === false && !metadata?.mandatory)
    return { applied: "disabled (requested)" };

  if (preference?.effort) {
    const wanted = preference.effort;
    if (metadata?.mandatory && wanted === "none") {
      // Mandatory-reasoning models reject "none"; fall back to auto policy.
      return planReasoning(metadata, undefined, maxTokens);
    }
    const effort = nearestSupported(wanted, metadata?.supportedEfforts);
    return {
      request: { effort },
      applied:
        effort === wanted
          ? `effort=${effort} (requested)`
          : `effort=${effort} (requested ${wanted}, nearest supported)`,
    };
  }

  if (preference?.maxTokens) {
    const budget = clampReasoningBudget(preference.maxTokens, maxTokens);
    if (metadata?.supportsMaxTokens || !metadata?.supportedEfforts?.length) {
      return {
        request: { max_tokens: budget },
        applied: `max_tokens=${budget} (requested)`,
      };
    }
    // Effort-only model: convert the budget share to the nearest bucket.
    const pct = budget / Math.max(1, maxTokens);
    const target = BUCKET_PCT.reduce((best, b) =>
      Math.abs(b.pct - pct) < Math.abs(best.pct - pct) ? b : best,
    ).effort;
    const effort = nearestSupported(target, metadata.supportedEfforts);
    return {
      request: { effort },
      applied: `effort=${effort} (requested max_tokens=${budget} converted)`,
    };
  }

  // Default policy — silent unless the catalog declares reasoning controls.
  if (!metadata) return { applied: "none (no catalog metadata)" };
  if (metadata.supportsMaxTokens) {
    const budget = clampReasoningBudget(Math.floor(maxTokens / 2), maxTokens);
    return {
      request: { max_tokens: budget },
      applied: `max_tokens=${budget} (auto, ~50% of ${maxTokens})`,
    };
  }
  if (metadata.supportedEfforts?.length || metadata.supportedEfforts === null) {
    const effort = defaultPolicyEffort(metadata.supportedEfforts);
    return { request: { effort }, applied: `effort=${effort} (auto)` };
  }
  if (metadata.mandatory)
    return { request: { effort: "medium" }, applied: "effort=medium (auto, mandatory)" };
  return { applied: "none (no reasoning controls declared)" };
}

// --- Catalog resolution -------------------------------------------------
// One cached fetch of the full model list, keyed by model id. Fail-open: any
// error yields undefined metadata, which the planner treats as "send
// nothing" (today's behavior) rather than failing the run.

type CatalogEntry = {
  id?: string;
  reasoning?: {
    supported_efforts?: string[] | null;
    default_effort?: string | null;
    mandatory?: boolean;
    supports_max_tokens?: boolean;
  } | null;
  supported_parameters?: string[];
};

let cache: { at: number; byId: Map<string, ReasoningMetadata> } | null = null;
const TTL_MS = 5 * 60 * 1000;

export async function resolveReasoningMetadata(
  modelId: string,
  deps: { fetchFn?: typeof fetch; ttlMs?: number } = {},
): Promise<ReasoningMetadata | undefined> {
  const ttl = deps.ttlMs ?? TTL_MS;
  if (!cache || Date.now() - cache.at > ttl) {
    try {
      const fetchFn = deps.fetchFn ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6_000);
      let payload: { data?: CatalogEntry[] };
      try {
        const response = await fetchFn("https://openrouter.ai/api/v1/models", {
          signal: controller.signal,
          headers: process.env.OPENROUTER_API_KEY
            ? { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }
            : {},
        });
        if (!response.ok) return undefined;
        payload = (await response.json()) as { data?: CatalogEntry[] };
      } finally {
        clearTimeout(timer);
      }
      const byId = new Map<string, ReasoningMetadata>();
      for (const entry of payload.data ?? []) {
        if (!entry.id) continue;
        // A declared parameter list without "reasoning" means: don't send it.
        if (
          entry.supported_parameters &&
          !entry.supported_parameters.includes("reasoning")
        )
          continue;
        if (!entry.reasoning) continue;
        byId.set(entry.id, {
          supportedEfforts: entry.reasoning.supported_efforts ?? undefined,
          defaultEffort: entry.reasoning.default_effort ?? undefined,
          mandatory: entry.reasoning.mandatory ?? undefined,
          supportsMaxTokens: entry.reasoning.supports_max_tokens ?? undefined,
        });
      }
      cache = { at: Date.now(), byId };
    } catch {
      return undefined;
    }
  }
  return cache.byId.get(modelId);
}

/** Test hook: drop the cached catalog so the next lookup refetches. */
export function resetReasoningCatalogCache() {
  cache = null;
}
