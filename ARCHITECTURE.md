# Architecture

Browser components own only audio selection, playback, prompt editing, model selection, and scoring controls. They send a base64 excerpt to `/api/evaluations`; the OpenRouter secret never crosses that boundary.

`src/lib/openrouter.ts` is the first provider adapter. It builds exact-model chat-completions requests with `input_audio`, provider fallback disabling, parameter requirements, a timeout, structured JSON preference, OpenRouter's Response Healing plugin (syntax repair of malformed JSON replies; disclosed in stored run settings), and `X-OpenRouter-Metadata: enabled`. Reasoning budgets are planned per model against catalog metadata in `src/lib/reasoning.ts` (auto policy caps thinking at ~50% of `maxTokens` where the model declares controls, so reasoning can't starve the visible answer into truncation; the applied budget is recorded in run settings). `src/lib/models.ts` filters only catalog records declaring audio input.

SQLite is accessed through Drizzle schemas in `src/db`. Each comparison stores source/excerpt identity, hash, request conditions, blind map, output status, raw and normalized response, and audit metadata. Direct-provider adapters or Postgres can replace their respective boundaries without changing the UI.
