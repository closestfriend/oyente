# Auralis Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local, auditable environment for comparing multiple audio-capable models on the same musical excerpt.

**Architecture:** A Next.js App Router application keeps all OpenRouter interaction in route handlers. A small provider adapter builds tightly controlled requests and normalizes results; SQLite/Drizzle persists reproducibility records, while browser components own audio selection, playback, blind scoring, and presentation.

**Tech Stack:** Next.js, React, TypeScript strict mode, Tailwind CSS, Drizzle ORM with better-sqlite3, Vitest, Playwright.

**Spec:** `/Users/hnsk/.codex/attachments/140525bb-b887-42e5-a6db-dc2351444ada/pasted-text.txt`

## Global Constraints

- OpenRouter is the only live gateway; read `OPENROUTER_API_KEY` only on the server.
- Live model selection comes from `GET /api/v1/models?input_modalities=audio`.
- Exactly two to four exact model slugs are evaluated; router aliases and browser-side secrets are prohibited.
- Audio is a base64 `input_audio` message part; the first release accepts WAV, MP3, FLAC, M4A/AAC, and OGG up to 20 MiB and 120 seconds.
- Store metadata and responses locally; do not persist raw uploaded audio.
- Mock results must be visibly marked and must never be represented as live output.

---

### Task 1: Bootstrap the strict local application

**Files:**

- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `drizzle.config.ts`, `.gitignore`, `.env.example`
- Create: `src/app/layout.tsx`, `src/app/globals.css`

- [ ] **Step 1: Write a failing test**

```ts
import { describe, expect, it } from "vitest";
import { filterAudioModels } from "@/lib/models";
it("keeps only models that declare audio input", () =>
  expect(filterAudioModels([])).toEqual([]));
```

- [ ] **Step 2: Run `npm test -- src/test/models.test.ts` and verify the missing-module failure.**
- [ ] **Step 3: Add the minimal scaffold and model module needed to make the test pass.**
- [ ] **Step 4: Run the focused test and then `npm test`.**

### Task 2: Model catalog, audio validation, and provider adapter

**Files:**

- Create: `src/lib/models.ts`, `src/lib/audio.ts`, `src/lib/openrouter.ts`, `src/app/api/models/route.ts`, `src/app/api/connection/route.ts`
- Test: `src/test/models.test.ts`, `src/test/audio.test.ts`, `src/test/openrouter.test.ts`

- [ ] **Step 1: Add failing tests for audio filtering, 20 MiB/120-second validation, pinned-provider request construction, disabled fallbacks, metadata parsing, and no-key errors.**
- [ ] **Step 2: Run `npm test -- src/test/models.test.ts src/test/audio.test.ts src/test/openrouter.test.ts`; confirm each behavior fails because it is not implemented.**
- [ ] **Step 3: Implement the catalog mapper, safe validation, and a server-only adapter with abort timeout, concurrency limiting, provider preferences, structured-output preference, and redacted errors.**
- [ ] **Step 4: Re-run those focused tests until green.**

### Task 3: Persistence, evaluation execution, and exports

**Files:**

- Create: `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `src/lib/evaluation.ts`, `src/lib/export.ts`
- Create: `src/app/api/evaluations/route.ts`, `src/app/api/runs/route.ts`, `src/app/api/runs/[id]/route.ts`, `src/app/api/export/route.ts`
- Test: `src/test/evaluation.test.ts`, `src/test/export.test.ts`

- [ ] **Step 1: Add failing tests that show blind labels cannot follow completion order, one model failure leaves a completed comparison, a run can be stored/retrieved, and CSV includes analysis-ready fields.**
- [ ] **Step 2: Run the focused test files and confirm the expected missing implementations.**
- [ ] **Step 3: Implement Drizzle schema/migration, atomic run creation, bounded concurrent adapter invocation, neutral-label shuffle, normalization that preserves raw output, scoring update, and JSON/CSV serializers.**
- [ ] **Step 4: Apply the migration and re-run the focused tests.**

### Task 4: Research instrument UI

**Files:**

- Create: `src/components/evaluation-workspace.tsx`, `src/components/audio-excerpt.tsx`, `src/components/run-response.tsx`, `src/components/scoring.tsx`, `src/components/history.tsx`
- Create: `src/app/page.tsx`, `src/app/runs/page.tsx`, `src/app/runs/[id]/page.tsx`, `src/app/settings/page.tsx`

- [ ] **Step 1: Build the evaluation workspace around audio/excerpt selection, prompt, exact model selection, explicit cost warning, request state, responses, and human scoring.**
- [ ] **Step 2: Build history, reproducible detail, connection status, and export entry points.**
- [ ] **Step 3: Review against the visual brief: paper/ink/lime/violet system, no dashboard fakery, responsive controls, contrast, focus, semantic labels, and reduced motion.**

### Task 5: Documentation and verification

**Files:**

- Create: `README.md`, `ARCHITECTURE.md`, `EVALUATION_METHODOLOGY.md`, `samples/mock-runs.json`, `samples/mock-runs.csv`, `e2e/happy-path.spec.ts`

- [ ] **Step 1: Document macOS setup, mock versus live mode, limits, optional paid smoke command, limitations, and privacy/security guarantees.**
- [ ] **Step 2: Add the small mocked Playwright flow when browser dependencies are available.**
- [ ] **Step 3: Run formatting, linting, all unit tests, migration, production build, and a local start smoke check. Record any environment-limited checks precisely.**
