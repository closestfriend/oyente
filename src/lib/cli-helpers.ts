import { promptTemplates } from "./prompt-templates";

/** The user asked for something the CLI cannot do; the message says what to change. */
export class CliUsageError extends Error {}

export function parseModelList(value: string | undefined) {
  const ids = [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
  if (ids.length < 1 || ids.length > 4)
    throw new CliUsageError(
      "Give one to four distinct models: --models vendor/model-a,vendor/model-b",
    );
  return ids;
}

export function findTemplate(query: string) {
  const wanted = query.trim().toLowerCase();
  const exact = promptTemplates.filter((t) => t.label.toLowerCase() === wanted);
  if (exact.length === 1) return exact[0];
  const matches = promptTemplates.filter((t) =>
    t.label.toLowerCase().includes(wanted),
  );
  if (matches.length === 1) return matches[0];
  if (matches.length === 0)
    throw new CliUsageError(
      `No template matches "${query}". List them with: npm run -s oyente -- templates`,
    );
  throw new CliUsageError(
    `"${query}" matches ${matches.length} templates: ${matches.map((t) => t.label).join("; ")}. Use more of the name.`,
  );
}

const STANDARD_KEYS = [
  "summary",
  "observations",
  "interpretations",
  "uncertainties",
];

function parseObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value !== "string") return null;
  try {
    return parseObject(JSON.parse(value));
  } catch {
    return null;
  }
}

/** A response as the web app stores it (from the DB) or as runEvaluation returns it. */
export type ResponseRow = {
  blindLabel: string;
  status: string;
  model: string;
  returnedModel?: string | null;
  requestedProvider?: string | null;
  actualProvider?: string | null;
  requestId?: string | null;
  latencyMs?: number | null;
  usage?: string | null;
  finishReason?: string | null;
  error?: string | null;
  raw?: string | null;
  normalized?: unknown;
};

/**
 * One response ready to print. Blind by default, as in the web app: identity,
 * provider, request id, usage and timing stay hidden until `reveal`. `extra`
 * carries any JSON keys the model added beyond the four standard ones (such as a
 * drum `grid`), because the app's normalized view drops them.
 */
export function presentResponse(row: ResponseRow, reveal: boolean) {
  const normalized = parseObject(row.normalized);
  const reply = parseObject(row.raw);
  const list = (key: string) =>
    Array.isArray(normalized?.[key]) ? (normalized[key] as unknown[]) : [];
  const base = {
    label: row.blindLabel,
    status: row.status,
    finishReason: row.finishReason ?? null,
    error: row.error ?? null,
    summary:
      typeof normalized?.summary === "string" ? normalized.summary : null,
    observations: list("observations"),
    interpretations: list("interpretations"),
    uncertainties: list("uncertainties"),
    extra: Object.fromEntries(
      Object.entries(reply ?? {}).filter(([k]) => !STANDARD_KEYS.includes(k)),
    ),
  };
  if (!reveal) return base;
  return {
    ...base,
    model: row.model,
    returnedModel: row.returnedModel ?? null,
    requestedProvider: row.requestedProvider ?? null,
    actualProvider: row.actualProvider ?? null,
    requestId: row.requestId ?? null,
    latencyMs: row.latencyMs ?? null,
    usage: parseObject(row.usage),
  };
}

export type PresentedResponse = ReturnType<typeof presentResponse> &
  Partial<{
    model: string;
    actualProvider: string | null;
    latencyMs: number | null;
    usage: Record<string, unknown> | null;
  }>;

export function sortByLabel<T extends { label: string }>(rows: T[]) {
  return [...rows].sort((a, b) => a.label.localeCompare(b.label));
}

const line = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value);

export function formatResponseText(response: PresentedResponse) {
  const identity = response.model
    ? ` · ${response.model}${response.actualProvider ? ` via ${response.actualProvider}` : ""}`
    : "";
  const cost =
    typeof response.usage?.cost === "number"
      ? ` · cost $${response.usage.cost}`
      : "";
  const lines = [
    `── ${response.label} · ${response.status}${response.finishReason ? ` · finish: ${response.finishReason}` : ""}${identity}${cost}`,
  ];
  if (response.finishReason === "length" && response.status === "success")
    lines.push("  ! reply was cut off at the token limit");
  if (response.error) lines.push(`  error: ${response.error}`);
  if (response.summary) lines.push(`  summary: ${response.summary}`);
  for (const [title, items] of [
    ["observations", response.observations],
    ["interpretations", response.interpretations],
    ["uncertainties", response.uncertainties],
  ] as const) {
    if (!items.length) continue;
    lines.push(`  ${title}:`);
    for (const item of items) lines.push(`    - ${line(item)}`);
  }
  for (const [key, value] of Object.entries(response.extra)) {
    lines.push(`  ${key}:`);
    for (const item of Array.isArray(value) ? value : [value])
      lines.push(`    - ${line(item)}`);
  }
  return lines.join("\n");
}
