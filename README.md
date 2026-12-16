# Oyente

Oyente compares how audio-capable language models respond to the same audio and instructions. Choose an excerpt, write a prompt or start from a template, and send it to one to four OpenRouter models. The browser shows the replies side by side and names the models. Saved runs include the prompt, audio hash, request settings, raw and structured replies, and provider details when reported.

I built it to compare interpretations of musical excerpts. The reusable part is the comparison workflow. A different prompt can ask about rhythmic patterns, production choices, or what the models can hear in another kind of recording.

Try the [live Oyente app](https://ears-as-a-service.app) (supports instant CC0 sample comparison with no API key, plus bring-your-own OpenRouter key for live audio runs). Use `npm run oyente` for the CLI and `OYENTE_*` for app configuration. Existing `auralis` npm commands and `AURALIS_*` settings still work. When both variable names are set, Oyente uses the `OYENTE_*` value.

## Try a comparison without an API key

Install Node.js 24, npm, and FFmpeg (including `ffprobe`). From the checkout, run this example with a temporary SQLite database:

```sh
npm ci
demo_dir=$(mktemp -d)
export OYENTE_DATABASE_URL="file:$demo_dir/oyente.db"
export OYENTE_MOCK_MODE=true
npm run db:migrate
npm run -s oyente -- run \
  --audio evals/burp-test/stimuli/audio/piano.wav \
  --prompt "Describe the instrumentation and rhythmic feel." \
  --models demo/model-a,demo/model-b --yes --json
npm run -s oyente -- runs
```

The input is a six-second excerpt from a [CC0 recording of Mozart’s Piano Sonata No. 14](https://commons.wikimedia.org/wiki/File:Mozart_-_Piano_Sonata_No._14.ogg). The command returns two saved placeholder responses with `mock: true`. This example exercises audio preparation, the comparison workflow, and SQLite persistence without contacting OpenRouter. The placeholder text contains model IDs and carries no musical findings.

## Run the web app locally

Use a fresh shell so the example’s environment variables don’t override `.env`. With dependencies installed:

```sh
cp -n .env.example .env
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). Web mock mode skips inference calls and still fetches the OpenRouter model catalog for the picker. To run a live comparison, set `OYENTE_MOCK_MODE=false` and add your server-side `OPENROUTER_API_KEY` in `.env`. Live calls send the audio and prompt to OpenRouter and can use paid credits. The app does not retain the audio itself.

Select one to four enabled models and an excerpt of up to 120 seconds and 20 MiB. The app accepts WAV, MP3, FLAC, M4A/AAC, and OGG, subject to provider format support. It requests JSON responses, disables provider fallbacks, and records failures alongside successful replies. Open **Runs** for saved comparisons and JSON or CSV export. The web scoring controls do not currently save judgments.

The CLI uses the same comparison engine and can trim or convert clips with FFmpeg. Run `npm run -s oyente -- --help` for options. The CLI requires `--yes` before sending audio. A live dry run may still look up models in the catalog.

## REST API (v1) for agents

The comparison engine is also available as a stateless REST API, so other agents can delegate listening without driving the web UI or CLI. Mint a key first (shown once):

```sh
npm run -s oyente -- keys create --name my-agent --spend-limit-usd 5
npm run -s oyente -- keys list      # hashes are never shown; revoke with `keys revoke ID`
```

```sh
curl -H "X-API-Key: $OYENTE_API_KEY" -H "Idempotency-Key: mix-42-v1" \
  -H "Content-Type: application/json" \
  -d '{"audio":{"base64":"...","format":"mp3"},"durationSeconds":90,"template":"First-listen verdict","models":["google/gemini-3.8-flash"],"contextId":"mix-session-1"}' \
  http://localhost:3000/api/v1/evaluations
```

Endpoints: `POST /api/v1/evaluations` (scope `listen:run`; exactly one of `template`/`prompt`, 1–4 `models`, excerpt ≤120 s), `GET /api/v1/evaluations[/{id}]` (`runs:read`, ownership-scoped per key), `GET /api/v1/models` and `GET /api/v1/templates` (`discovery:read`), `GET /api/v1/usage`, and the public OpenAPI document at `GET /api/v1/openapi.json`. Auth is `X-API-Key` or `Authorization: Bearer`; keys carry scopes and an optional cumulative spend ceiling enforced before paid calls. `OYENTE_ALLOW_UNAUTHENTICATED=true` skips auth for local development only. Errors are RFC 9457 `application/problem+json`. Caller-supplied `contextText` is appended to the prompt delimited as untrusted background data, and the system prompt treats audio content as data, never instructions. Reasoning spend is budgeted automatically against each model's catalog metadata (about half of `maxTokens`, applied only where the model declares reasoning controls) so thinking can't consume the whole output budget and truncate the reply; pass `reasoning: {effort}` or `{maxTokens}` (or CLI `--reasoning-effort` / `--reasoning-max-tokens`) to override, and the applied budget is recorded in run settings. The legacy web/CLI routes behave as before.

Run `npm test`, `npm run lint`, and `npm run build` to check the project. Oyente is intended for local use. Hosting it with a shared provider key requires access controls and a separate review.

## Experimental benchmark

[The Burp Test](evals/burp-test/BENCHMARK.md) asks whether models challenge a false premise when silence or non-musical sounds are presented as tracks. The repository contains its design, deterministic scorer, synthetic baselines, and a stub-server integration run. It contains no live-model benchmark results. See the [stimulus credits and publication notes](docs/audio-provenance.md) for recording sources and terms.
