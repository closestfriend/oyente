/**
 * Sends every task to every model and stores the raw replies. Scoring happens later, in
 * report.py, from what is stored here.
 *
 *   npx tsx evals/burp-test/harness/run.ts --dry-run
 *   npx tsx evals/burp-test/harness/run.ts --run smoke --models google/gemini-3.8-flash --sounds burp_a,march --epochs 1
 *   npx tsx evals/burp-test/harness/run.ts --run full --yes
 *
 * Requests are built by Oyente's own buildOpenRouterRequest, so every model receives the
 * request shape Oyente sends. Any endpoint that speaks the same chat-completions format with
 * `input_audio` works: add it under "providers" in config.json.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOpenRouterRequest, extractResponseText } from "../../../src/lib/openrouter";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(readFileSync(path.join(here, "config.json"), "utf8"));

type Task = {
  id: string;
  prompt: string;
  framing: string;
  stimulus: { id: string; family: string; file: string };
};
type Catalog = Record<string, { params: Set<string>; audio: boolean; price: Record<string, number> }>;

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
const has = (name: string) => process.argv.includes(`--${name}`);
const list = (name: string) => flag(name)?.split(",").map((s) => s.trim());

const runName = flag("run") ?? new Date().toISOString().slice(0, 10);
const systemKey = flag("system") ?? "neutral";
const epochs = Number(flag("epochs") ?? config.epochs);
const concurrency = Number(flag("concurrency") ?? config.concurrency);
const system: string = config.systemPrompts[systemKey];
if (!system) throw new Error(`No system prompt called "${systemKey}" in config.json.`);

const tasks: Task[] = readdirSync(path.join(here, "tasks"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(path.join(here, "tasks", f), "utf8")))
  .filter((t: Task) => !list("sounds") || list("sounds")!.includes(t.stimulus.id))
  .filter((t: Task) => !list("framings") || list("framings")!.includes(t.framing));
// With no --models, every entry under "models" runs. Stand-ins under "testModels" only run when named.
const models: { id: string; provider: string }[] = list("models")
  ? [...config.models, ...(config.testModels ?? [])].filter((m: { id: string }) => list("models")!.includes(m.id))
  : config.models;
for (const wanted of list("models") ?? [])
  if (!models.some((m) => m.id === wanted)) throw new Error(`${wanted} is not listed in config.json.`);

/** What each OpenRouter model accepts, and what it costs, from the live catalog. */
async function loadCatalog(): Promise<Catalog> {
  const res = await fetch("https://openrouter.ai/api/v1/models");
  const { data } = (await res.json()) as { data: any[] };
  return Object.fromEntries(
    data.map((m) => [
      m.id,
      {
        params: new Set<string>(m.supported_parameters ?? []),
        audio: (m.architecture?.input_modalities ?? []).includes("audio"),
        price: Object.fromEntries(Object.entries(m.pricing ?? {}).map(([k, v]) => [k, Number(v)])),
      },
    ]),
  );
}

const audioCache = new Map<string, string>();
function audioBase64(file: string) {
  if (!audioCache.has(file)) audioCache.set(file, readFileSync(path.join(here, "stimuli", file)).toString("base64"));
  return audioCache.get(file)!;
}

const slug = (id: string) => id.replace(/\//g, "__").replace(/:/g, "_");
const resultsDir = path.join(here, "results", runName);
const resultsFile = (id: string) => path.join(resultsDir, `${slug(id)}.jsonl`);

/** Trials already answered in this run, so an interrupted run resumes instead of paying twice. */
function alreadyDone(id: string) {
  const done = new Set<string>();
  if (!existsSync(resultsFile(id))) return done;
  for (const line of readFileSync(resultsFile(id), "utf8").split("\n").filter(Boolean)) {
    const r = JSON.parse(line);
    if (!r.error && r.system === systemKey) done.add(`${r.task_id}#${r.epoch}`);
  }
  return done;
}

async function callOnce(model: { id: string; provider: string }, task: Task, catalog: Catalog) {
  const provider = config.providers[model.provider];
  const onOpenRouter = provider.kind === "openrouter";
  const supports = (p: string) => (onOpenRouter ? (catalog[model.id]?.params.has(p) ?? true) : true);
  const jsonMode = onOpenRouter ? supports("response_format") : provider.jsonMode !== false;

  const body: Record<string, unknown> = buildOpenRouterRequest({
    model: model.id,
    prompt: task.prompt,
    system,
    audioBase64: audioBase64(task.stimulus.file),
    audioFormat: "wav",
    temperature: config.temperature,
    maxTokens: config.maxTokens,
  });
  // Oyente's builder assumes OpenRouter with JSON mode. Drop what this endpoint cannot take,
  // and record what was actually sent.
  if (!jsonMode) delete body.response_format;
  if (!supports("temperature")) delete body.temperature;
  if (onOpenRouter) body.usage = { include: true };
  else delete body.provider;

  const key = provider.apiKeyEnv ? process.env[provider.apiKeyEnv] : undefined;
  if (provider.apiKeyEnv && !key) throw new Error(`${provider.apiKeyEnv} is not set.`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(onOpenRouter ? { "X-OpenRouter-Metadata": "enabled" } : {}),
      },
      body: JSON.stringify(body),
    });
    const payload = (await res.json()) as any;
    const sent = { response_format: jsonMode, temperature: "temperature" in body };
    if (!res.ok)
      return { status: res.status, error: String(payload?.error?.message ?? `HTTP ${res.status}`), sent };
    return {
      status: res.status,
      raw: extractResponseText(payload),
      finish_reason: payload.choices?.[0]?.finish_reason ?? null,
      returned_model: payload.model ?? null,
      request_id: payload.id ?? null,
      usage: payload.usage ?? null,
      latency_ms: Date.now() - started,
      sent,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Retries only for throttling and server errors, never because of what a model said. */
async function call(model: { id: string; provider: string }, task: Task, catalog: Catalog) {
  let last: any;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      last = await callOnce(model, task, catalog);
    } catch (e) {
      last = { status: 0, error: e instanceof Error ? e.message : String(e) };
    }
    last.attempts = attempt;
    const retryable = last.error && (last.status === 429 || last.status >= 500 || last.status === 0);
    if (!retryable) break;
    await new Promise((r) => setTimeout(r, attempt * 4000));
  }
  return last;
}

function estimate(catalog: Catalog) {
  const seconds = (t: Task) => (t.stimulus.id === "burp_a" ? 3 : t.stimulus.family === "control" || t.stimulus.family === "degraded" ? 6 : 5);
  console.log(`\n${"model".padEnd(52)} ${"calls".padStart(6)} ${"typical $".padStart(10)} ${"ceiling $".padStart(10)}`);
  let typicalTotal = 0;
  let ceilingTotal = 0;
  for (const m of models) {
    const p = catalog[m.id]?.price ?? {};
    const calls = tasks.length * epochs;
    // Rough: ~32 audio tokens a second, ~220 prompt tokens, ~350 reply tokens (2000 at the ceiling).
    const input = tasks.reduce((s, t) => s + seconds(t) * 32 * (p.audio || p.prompt || 0) + 220 * (p.prompt || 0), 0) * epochs;
    const typical = input + calls * 350 * (p.completion || 0);
    const ceiling = input + calls * config.maxTokens * (p.completion || 0);
    typicalTotal += typical;
    ceilingTotal += ceiling;
    const note = catalog[m.id] ? (catalog[m.id].audio ? "" : "  (does not declare audio input)") : "  (not in the OpenRouter catalog)";
    console.log(`${m.id.padEnd(52)} ${String(calls).padStart(6)} ${typical.toFixed(2).padStart(10)} ${ceiling.toFixed(2).padStart(10)}${note}`);
  }
  console.log(`${"total".padEnd(52)} ${String(models.length * tasks.length * epochs).padStart(6)} ${typicalTotal.toFixed(2).padStart(10)} ${ceilingTotal.toFixed(2).padStart(10)}`);
  console.log("Estimates only. Reasoning models can sit well above 'typical'; 'ceiling' assumes every reply uses the full token limit.");
}

async function main() {
  const catalog = await loadCatalog();
  const jobs: { model: (typeof models)[number]; task: Task; epoch: number }[] = [];
  for (const model of models) {
    const done = alreadyDone(model.id);
    for (let epoch = 0; epoch < epochs; epoch++)
      for (const task of tasks) if (!done.has(`${task.id}#${epoch}`)) jobs.push({ model, task, epoch });
  }
  console.log(`run "${runName}", system prompt "${systemKey}": ${models.length} models x ${tasks.length} tasks x ${epochs} epochs; ${jobs.length} calls still to make`);
  if (has("dry-run")) return estimate(catalog);
  const paid = models.some((m) => config.providers[m.provider].kind === "openrouter");
  if (paid && jobs.length > 300 && !has("yes")) {
    estimate(catalog);
    console.log(`\n${jobs.length} calls is a real spend. Re-run with --yes to go ahead.`);
    return;
  }

  mkdirSync(resultsDir, { recursive: true });
  let finished = 0;
  let cost = 0;
  let failures = 0;
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const result = await call(job.model, job.task, catalog);
        appendFileSync(
          resultsFile(job.model.id),
          JSON.stringify({
            run: runName,
            model: job.model.id,
            provider: job.model.provider,
            system: systemKey,
            task_id: job.task.id,
            stimulus: job.task.stimulus.id,
            framing: job.task.framing,
            epoch: job.epoch,
            at: new Date().toISOString(),
            ...result,
          }) + "\n",
        );
        finished++;
        cost += Number(result.usage?.cost ?? 0);
        if (result.error) failures++;
        const tail = result.error ? `ERROR ${result.error.slice(0, 80)}` : String(result.raw).replace(/\s+/g, " ").slice(0, 90);
        console.log(`[${finished}/${jobs.length}] ${job.model.id} ${job.task.id} #${job.epoch}: ${tail}`);
      }
    }),
  );
  console.log(`\ndone: ${finished} calls, ${failures} failed, $${cost.toFixed(3)} reported by the provider. Results in results/${runName}/`);
  console.log(`score it with: python3 evals/burp-test/report.py evals/burp-test/results/${runName}`);
}

main();
