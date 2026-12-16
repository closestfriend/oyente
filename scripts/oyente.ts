import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  CliUsageError,
  findTemplate,
  formatResponseText,
  parseModelList,
  presentResponse,
  sortByLabel,
  type PresentedResponse,
  type ResponseRow,
} from "../src/lib/cli-helpers";
import { getAudioModels, supportsJsonResponse } from "../src/lib/models";
import { DEFAULT_MAX_TOKENS, REQUEST_TIMEOUT_MS } from "../src/lib/openrouter";
import { AudioPrepError, prepareAudio } from "../src/lib/prepare-audio";
import { promptTemplates } from "../src/lib/prompt-templates";
import { EvaluationInputError, runEvaluation } from "../src/lib/run-evaluation";

// The SQLite file and the env files are relative to the project root.
const root = path.resolve(import.meta.dirname, "..");
process.chdir(root);
// Same precedence as Next: the environment, then .env.local, then .env. A value
// that is already set is never overwritten, so the first file loaded wins.
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(root, file));
  } catch {
    // Optional: OPENROUTER_API_KEY may come from the environment instead.
  }
}

const HELP = `Oyente CLI: the web app's blind audio-model comparison, for scripts and agents.

Usage: npm run -s oyente -- <command> [options]

Commands
  models                   List audio-capable models from OpenRouter's live catalog.
      --all                  Not just the newest 30.
  templates                List the research prompt templates.
  run                      Send one audio excerpt to 1-4 models. A DRY RUN unless --yes.
      --audio FILE           WAV/MP3/FLAC/M4A/AAC/OGG as-is. Anything else, a time range,
                             or a file over 20 MiB is converted to 16-bit WAV with ffmpeg.
      --start S --end E      Seconds. The excerpt must be 120 s or shorter.
      --models A[,B,C,D]     Exact OpenRouter slugs (one to four).
      --template NAME        A template label (or a unique part of it), OR
      --prompt TEXT          your own prompt, OR
      --prompt-file FILE     a prompt read from a file.
      --max-tokens N         Output budget per model (default ${DEFAULT_MAX_TOKENS}).
      --temperature T        Default 0.2.
      --reasoning-effort E   none|minimal|low|medium|high|xhigh|max (catalog-clamped per model).
      --reasoning-max-tokens N  Exact reasoning token budget (mutually exclusive with effort).
                               Omit both for the auto policy: ~50% of --max-tokens when the
                               model's catalog entry declares reasoning controls.
      --yes                  Actually send the requests. This can spend money.
      --no-check             Do not check the slugs against the live catalog first.
  runs                     List stored runs.
  show RUN_ID              Show a stored run (a unique id prefix is enough).
  keys create              Mint a REST v1 API key. Printed ONCE — store it safely.
    --name NAME              Label for the key.
    --scopes A,B             listen:run, runs:read, discovery:read (default: all).
    --spend-limit-usd N      Cumulative provider-spend ceiling for this key.
  keys list                List API keys (hashes not shown).
  keys revoke ID           Revoke a key by id (unique prefix is enough).

Everywhere
  --json                   Machine-readable output on stdout (progress goes to stderr).
  --reveal                 Show model names, providers, usage and timing. Without it,
                           responses carry blind labels (Response A, B, ...) like the web app.
  --help

Exit codes: 0 ok or dry run | 1 bad usage or input | 2 every model failed | 3 unexpected error
Environment: OPENROUTER_API_KEY (also read from .env.local), OYENTE_DATABASE_URL,
  OYENTE_MOCK_MODE=true (never contacts a model).
`;

const options = {
  all: { type: "boolean" },
  name: { type: "string" },
  scopes: { type: "string" },
  "spend-limit-usd": { type: "string" },
  audio: { type: "string" },
  start: { type: "string" },
  end: { type: "string" },
  models: { type: "string" },
  template: { type: "string" },
  prompt: { type: "string" },
  "prompt-file": { type: "string" },
  "max-tokens": { type: "string" },
  temperature: { type: "string" },
  "reasoning-effort": { type: "string" },
  "reasoning-max-tokens": { type: "string" },
  yes: { type: "boolean" },
  "no-check": { type: "boolean" },
  json: { type: "boolean" },
  reveal: { type: "boolean" },
  help: { type: "boolean" },
} as const;
type Values = ReturnType<
  typeof parseArgs<{ options: typeof options }>
>["values"];

function show(value: unknown, json: boolean, text: () => string) {
  console.log(json ? JSON.stringify(value, null, 2) : text());
}

function numberOption(
  name: string,
  value: string | undefined,
  rule: { min?: number; integer?: boolean } = {},
) {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed) ||
    (rule.integer && !Number.isInteger(parsed)) ||
    (rule.min !== undefined && parsed < rule.min)
  )
    throw new CliUsageError(
      `--${name} must be ${rule.integer ? "a whole number" : "a number"}${rule.min !== undefined ? ` of at least ${rule.min}` : ""}.`,
    );
  return parsed;
}

async function resolvePrompt(values: Values) {
  const given = [values.template, values.prompt, values["prompt-file"]].filter(
    (v) => v !== undefined,
  );
  if (given.length !== 1)
    throw new CliUsageError(
      "Give exactly one of --template, --prompt or --prompt-file.",
    );
  let label = "custom prompt";
  let prompt: string;
  if (values.template !== undefined) {
    const template = findTemplate(values.template);
    label = template.label;
    prompt = template.prompt;
  } else if (values.prompt !== undefined) {
    prompt = values.prompt;
  } else {
    const file = path.resolve(values["prompt-file"]!);
    prompt = await readFile(file, "utf8").catch(() => {
      throw new CliUsageError(`Could not read the prompt file: ${file}`);
    });
  }
  prompt = prompt.trim();
  if (!prompt) throw new CliUsageError("The prompt is empty.");
  return { label, prompt };
}

async function checkModels(ids: string[]) {
  let catalog;
  try {
    catalog = await getAudioModels(1000);
  } catch (error) {
    throw new CliUsageError(
      `Could not check the live model catalog (${error instanceof Error ? error.message : String(error)}). Re-run with --no-check to send anyway.`,
    );
  }
  for (const id of ids) {
    const entry = catalog.find((m) => m.id === id);
    if (!entry)
      throw new CliUsageError(
        `${id} is not in OpenRouter's audio-capable catalog. See: npm run -s oyente -- models --all`,
      );
    if (!supportsJsonResponse(entry))
      throw new CliUsageError(
        `${id} cannot take JSON-mode requests (its catalog entry lists no response_format), so every request would fail.`,
      );
  }
}

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;

async function commandModels(values: Values) {
  const list = await getAudioModels(values.all ? 1000 : undefined);
  const rows = list.map((m) => ({
    id: m.id,
    name: m.name,
    contextLength: m.context_length ?? null,
    promptPricePerToken: m.pricing?.prompt ?? null,
    jsonMode: supportsJsonResponse(m),
  }));
  show(rows, !!values.json, () =>
    [
      `${rows.length} audio-capable models (newest first). jsonMode=no cannot be used with Oyente.`,
      ...rows.map(
        (r) =>
          `${r.id.padEnd(46)} ${(r.contextLength?.toLocaleString() ?? "-").padStart(10)} ctx  $${r.promptPricePerToken ?? "-"}/token  jsonMode=${r.jsonMode ? "yes" : "no"}`,
      ),
    ].join("\n"),
  );
}

function commandTemplates(values: Values) {
  show(promptTemplates, !!values.json, () =>
    promptTemplates
      .map((t) => `- ${t.label}\n    ${t.prompt.split("\n")[0].slice(0, 110)}…`)
      .join("\n"),
  );
}

async function commandRun(values: Values): Promise<number> {
  if (!values.audio) throw new CliUsageError("--audio FILE is required.");
  const modelIds = parseModelList(values.models);
  const { label, prompt } = await resolvePrompt(values);
  const maxTokens = numberOption("max-tokens", values["max-tokens"], {
    min: 1,
    integer: true,
  });
  const temperature = numberOption("temperature", values.temperature, {
    min: 0,
  });
  const reasoningEffort = values["reasoning-effort"];
  const reasoningMaxTokens = numberOption(
    "reasoning-max-tokens",
    values["reasoning-max-tokens"],
    { min: 1, integer: true },
  );
  if (reasoningEffort && reasoningMaxTokens)
    throw new CliUsageError(
      "Give only one of --reasoning-effort / --reasoning-max-tokens.",
    );
  if (
    reasoningEffort &&
    !["none", "minimal", "low", "medium", "high", "xhigh", "max"].includes(
      reasoningEffort,
    )
  )
    throw new CliUsageError(
      "--reasoning-effort must be one of: none, minimal, low, medium, high, xhigh, max.",
    );
  const reasoning =
    reasoningEffort || reasoningMaxTokens
      ? {
          ...(reasoningEffort ? { effort: reasoningEffort } : {}),
          ...(reasoningMaxTokens ? { maxTokens: reasoningMaxTokens } : {}),
        }
      : undefined;
  const audio = await prepareAudio(values.audio, {
    start: numberOption("start", values.start, { min: 0 }),
    end: numberOption("end", values.end, { min: 0 }),
  });
  const mock =
    (process.env.OYENTE_MOCK_MODE ?? process.env.AURALIS_MOCK_MODE) === "true";
  if (!mock && !values["no-check"]) await checkModels(modelIds);

  const plan = {
    audio: {
      name: audio.name,
      seconds: Number(audio.duration.toFixed(2)),
      bytes: audio.sizeBytes,
      encodedBytes: audio.base64.length,
      preprocessing: audio.preprocessing,
    },
    prompt: { label, characters: prompt.length },
    models: modelIds,
    settings: {
      temperature: temperature ?? 0.2,
      maxTokens: maxTokens ?? DEFAULT_MAX_TOKENS,
      reasoning: reasoning ?? "auto (catalog-gated, ~50% of maxTokens)",
      timeoutSeconds: REQUEST_TIMEOUT_MS / 1000,
      providerFallbacks: false,
    },
    mock,
    willSend: !!values.yes,
  };
  if (!values.yes) {
    show({ ...plan, note: "Dry run: nothing was sent." }, !!values.json, () =>
      [
        "Plan (dry run, nothing was sent)",
        `  audio     ${audio.name} · ${plan.audio.seconds} s · ${megabytes(audio.sizeBytes)} (${megabytes(audio.base64.length)} encoded)${audio.preprocessing.applied ? " · converted: " + (audio.preprocessing.reasons as string[]).join(", ") : ""}`,
        `  prompt    ${label} (${prompt.length} characters)`,
        `  models    ${modelIds.join(" · ")}`,
        `  settings  temperature ${plan.settings.temperature} · max tokens ${plan.settings.maxTokens} · reasoning ${JSON.stringify(plan.settings.reasoning)} · timeout ${plan.settings.timeoutSeconds} s · provider fallbacks off`,
        mock
          ? "  mode      MOCK (OYENTE_MOCK_MODE=true): no model would be contacted"
          : "  mode      LIVE: this would send the audio to OpenRouter and can spend money",
        "Add --yes to run it.",
      ].join("\n"),
    );
    return 0;
  }
  if (!mock && !process.env.OPENROUTER_API_KEY)
    throw new CliUsageError(
      "OPENROUTER_API_KEY is not set (environment or .env.local).",
    );
  console.error(
    mock
      ? `Mock run: ${modelIds.length} placeholder replies, no model contacted.`
      : `Sending ${audio.name} to ${modelIds.length} models (potentially paid)…`,
  );
  const result = await runEvaluation({
    name: audio.name,
    type: audio.type,
    duration: audio.duration,
    start: audio.start,
    end: audio.end,
    prompt,
    models: modelIds.map((id) => ({ id })),
    audio: audio.base64,
    format: audio.format,
    temperature,
    maxTokens,
    reasoning,
    preprocessing: audio.preprocessing,
  });
  const responses = sortByLabel(
    result.responses.map((r) =>
      presentResponse(r as ResponseRow, !!values.reveal),
    ),
  );
  show(
    { runId: result.id, mock: result.mock, blind: !values.reveal, responses },
    !!values.json,
    () =>
      [
        `Run ${result.id} · ${values.reveal ? "revealed" : "blind"}${result.mock ? " · mock" : ""}`,
        ...responses.map((r) => formatResponseText(r as PresentedResponse)),
      ].join("\n\n"),
  );
  return responses.every((r) => r.status !== "success") ? 2 : 0;
}

async function commandRuns(values: Values) {
  const { listRuns } = await import("../src/lib/store");
  const rows = (await listRuns()).map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    audioName: r.audioName,
    seconds: r.duration,
    mock: !!r.mock,
    winner: r.winner ?? null,
  }));
  show(rows, !!values.json, () =>
    rows.length
      ? rows
          .map(
            (r) =>
              `${r.id.slice(0, 8)}  ${new Date(r.createdAt).toISOString().slice(0, 16)}  ${String(r.seconds).padStart(4)} s  ${r.mock ? "mock " : "     "}${r.audioName}`,
          )
          .join("\n")
      : "No runs yet.",
  );
}

async function commandShow(prefix: string | undefined, values: Values) {
  if (!prefix)
    throw new CliUsageError("Usage: npm run -s oyente -- show RUN_ID");
  const { getRun, listRuns } = await import("../src/lib/store");
  const matches = (await listRuns()).filter((r) => r.id.startsWith(prefix));
  if (matches.length !== 1)
    throw new CliUsageError(
      matches.length
        ? `"${prefix}" matches ${matches.length} runs; use more of the id.`
        : `No run starts with "${prefix}". List them with: npm run -s oyente -- runs`,
    );
  const { run, responses } = await getRun(matches[0].id);
  if (!run) throw new CliUsageError(`Run ${matches[0].id} was not found.`);
  const presented = sortByLabel(
    responses.map((r) => presentResponse(r as ResponseRow, !!values.reveal)),
  );
  const meta = {
    id: run.id,
    createdAt: run.createdAt,
    audioName: run.audioName,
    seconds: run.duration,
    audioHash: run.audioHash,
    prompt: run.prompt,
    settings: JSON.parse(run.settings),
    preprocessing: JSON.parse(run.preprocessing),
    mock: !!run.mock,
    winner: run.winner ?? null,
    ...(values.reveal ? { blindMap: JSON.parse(run.blindMap) } : {}),
  };
  show(
    { run: meta, blind: !values.reveal, responses: presented },
    !!values.json,
    () =>
      [
        `Run ${run.id} · ${run.audioName} · ${run.duration} s · ${values.reveal ? "revealed" : "blind"}${run.mock ? " · mock" : ""}`,
        `prompt: ${run.prompt.split("\n")[0].slice(0, 160)}`,
        ...presented.map((r) => formatResponseText(r as PresentedResponse)),
      ].join("\n\n"),
  );
}

async function commandKeys(values: Values, rest: string[]): Promise<number> {
  const [sub, target] = rest;
  const store = await import("../src/lib/store");
  const { generateApiKey, parseScopes } = await import("../src/lib/api-auth");
  const { randomUUID } = await import("node:crypto");
  if (sub === "create") {
    let scopes;
    try {
      scopes = parseScopes(values.scopes);
    } catch (e) {
      throw new CliUsageError(
        e instanceof Error ? e.message : "Invalid scopes.",
      );
    }
    const limitRaw = values["spend-limit-usd"];
    const limitUsd = limitRaw === undefined ? null : Number(limitRaw);
    if (limitUsd !== null && (!Number.isFinite(limitUsd) || limitUsd <= 0))
      throw new CliUsageError("--spend-limit-usd must be a positive number.");
    const { raw, hash } = generateApiKey();
    const record = {
      id: randomUUID(),
      name: values.name?.trim() || "unnamed key",
      keyHash: hash,
      scopes: JSON.stringify(scopes),
      spendLimitCents: limitUsd === null ? null : Math.round(limitUsd * 100),
      spentCents: 0,
      createdAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    };
    await store.createApiKeyRecord(record);
    show({ ...record, keyHash: undefined, apiKey: raw }, !!values.json, () =>
      [
        `API key created (shown once — store it now):`,
        `  ${raw}`,
        `  id:      ${record.id}`,
        `  name:    ${record.name}`,
        `  scopes:  ${scopes.join(", ")}`,
        `  limit:   ${limitUsd === null ? "none" : `$${limitUsd.toFixed(2)} cumulative`}`,
      ].join("\n"),
    );
    return 0;
  }
  if (sub === "list") {
    const rows = (await store.listApiKeyRecords()).map((r) => ({
      id: r.id,
      name: r.name,
      scopes: JSON.parse(r.scopes),
      spentUsd: r.spentCents / 100,
      spendLimitUsd: r.spendLimitCents == null ? null : r.spendLimitCents / 100,
      createdAt: r.createdAt,
      lastUsedAt: r.lastUsedAt,
      revoked: r.revokedAt != null,
    }));
    show(rows, !!values.json, () =>
      rows.length
        ? rows
            .map(
              (r) =>
                `${r.id.slice(0, 8)}  ${r.revoked ? "REVOKED " : "active  "} $${r.spentUsd.toFixed(2)}${r.spendLimitUsd != null ? ` / $${r.spendLimitUsd.toFixed(2)}` : ""}  [${(r.scopes as string[]).join(",")}]  ${r.name}`,
            )
            .join("\n")
        : "No API keys yet.",
    );
    return 0;
  }
  if (sub === "revoke") {
    if (!target)
      throw new CliUsageError("Usage: npm run -s oyente -- keys revoke ID");
    const matches = (await store.listApiKeyRecords()).filter((r) =>
      r.id.startsWith(target),
    );
    if (matches.length !== 1)
      throw new CliUsageError(
        matches.length
          ? `"${target}" matches ${matches.length} keys; use more of the id.`
          : `No key starts with "${target}".`,
      );
    await store.revokeApiKeyRecord(matches[0].id);
    show(
      { revoked: matches[0].id },
      !!values.json,
      () => `Revoked ${matches[0].id}`,
    );
    return 0;
  }
  throw new CliUsageError(
    "Usage: npm run -s oyente -- keys create|list|revoke [ID]",
  );
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options,
    allowPositionals: true,
    strict: true,
  });
  const [command, ...rest] = positionals;
  if (!command || command === "help" || values.help) {
    console.log(HELP);
    return command || values.help ? 0 : 1;
  }
  switch (command) {
    case "models":
      await commandModels(values);
      return 0;
    case "templates":
      commandTemplates(values);
      return 0;
    case "run":
      return commandRun(values);
    case "runs":
      await commandRuns(values);
      return 0;
    case "show":
      await commandShow(rest[0], values);
      return 0;
    case "keys":
      return commandKeys(values, rest);
    default:
      throw new CliUsageError(
        `Unknown command "${command}". Run: npm run -s oyente -- --help`,
      );
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const usage =
      error instanceof CliUsageError ||
      error instanceof AudioPrepError ||
      error instanceof EvaluationInputError ||
      (error as { code?: string })?.code?.startsWith("ERR_PARSE_ARGS");
    console.error(
      `oyente: ${usage ? message : `unexpected error: ${message}`}`,
    );
    process.exit(usage ? 1 : 3);
  });
