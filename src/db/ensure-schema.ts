import type Database from "better-sqlite3";

export function ensureSchema(sqlite: Database.Database) {
  sqlite.exec(
    `CREATE TABLE IF NOT EXISTS runs (id text PRIMARY KEY, created_at integer NOT NULL, audio_name text NOT NULL, mime_type text NOT NULL, byte_size integer NOT NULL, duration integer NOT NULL, audio_hash text NOT NULL, excerpt_start integer NOT NULL, excerpt_end integer NOT NULL, preprocessing text NOT NULL, prompt text NOT NULL, system text NOT NULL, settings text NOT NULL, blind_map text NOT NULL, status text NOT NULL, winner text, confidence integer, notes text, mock integer NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS responses (id text PRIMARY KEY, run_id text NOT NULL, model text NOT NULL, returned_model text, requested_provider text, actual_provider text, blind_label text NOT NULL, raw text, normalized text, router_metadata text, request_id text, usage text, latency_ms integer, status text NOT NULL, error text, finish_reason text);`,
  );
  const responseColumns = sqlite
    .prepare("PRAGMA table_info(responses)")
    .all() as Array<{ name: string }>;
  if (!responseColumns.some((column) => column.name === "finish_reason"))
    sqlite.exec("ALTER TABLE responses ADD COLUMN finish_reason text");
  sqlite.exec(
    `CREATE TABLE IF NOT EXISTS api_keys (id text PRIMARY KEY, name text NOT NULL, key_hash text NOT NULL, scopes text NOT NULL, spend_limit_cents integer, spent_cents integer NOT NULL DEFAULT 0, created_at integer NOT NULL, last_used_at integer, revoked_at integer); CREATE UNIQUE INDEX IF NOT EXISTS api_keys_key_hash_idx ON api_keys(key_hash); CREATE TABLE IF NOT EXISTS idempotency_keys (principal_id text NOT NULL, idempotency_key text NOT NULL, request_hash text NOT NULL, run_id text NOT NULL, created_at integer NOT NULL, PRIMARY KEY (principal_id, idempotency_key));`,
  );
  const runColumns = sqlite
    .prepare("PRAGMA table_info(runs)")
    .all() as Array<{ name: string }>;
  if (!runColumns.some((column) => column.name === "api_key_id"))
    sqlite.exec("ALTER TABLE runs ADD COLUMN api_key_id text");
  if (!runColumns.some((column) => column.name === "context_id"))
    sqlite.exec("ALTER TABLE runs ADD COLUMN context_id text");
}
