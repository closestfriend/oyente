import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
export const runs = sqliteTable("runs", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  audioName: text("audio_name").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  duration: integer("duration").notNull(),
  audioHash: text("audio_hash").notNull(),
  excerptStart: integer("excerpt_start").notNull(),
  excerptEnd: integer("excerpt_end").notNull(),
  preprocessing: text("preprocessing").notNull(),
  prompt: text("prompt").notNull(),
  system: text("system").notNull(),
  settings: text("settings").notNull(),
  blindMap: text("blind_map").notNull(),
  status: text("status").notNull(),
  winner: text("winner"),
  confidence: integer("confidence"),
  notes: text("notes"),
  mock: integer("mock", { mode: "boolean" }).notNull().default(false),
  // REST v1: which API key (if any) submitted this run, and the caller's
  // grouping label for related runs (e.g. mix → critique → revise loops).
  apiKeyId: text("api_key_id"),
  contextId: text("context_id"),
});
export const responses = sqliteTable("responses", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull(),
  model: text("model").notNull(),
  returnedModel: text("returned_model"),
  requestedProvider: text("requested_provider"),
  actualProvider: text("actual_provider"),
  blindLabel: text("blind_label").notNull(),
  raw: text("raw"),
  normalized: text("normalized"),
  routerMetadata: text("router_metadata"),
  requestId: text("request_id"),
  usage: text("usage"),
  latencyMs: integer("latency_ms"),
  status: text("status").notNull(),
  error: text("error"),
  // OpenRouter's normalized finish_reason ("stop", "length", ...). "length" means
  // the reply hit max_tokens, even when some text came back.
  finishReason: text("finish_reason"),
});
// REST v1 credentials. Only a SHA-256 hash of the raw key is stored; the raw
// key is shown once at creation. spent_cents is accumulated from provider
// usage cost so a per-key ceiling can be enforced before new paid calls.
export const apiKeys = sqliteTable("api_keys", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull(),
  scopes: text("scopes").notNull(),
  spendLimitCents: integer("spend_limit_cents"),
  spentCents: integer("spent_cents").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
  revokedAt: integer("revoked_at", { mode: "timestamp" }),
});
// One row per (principal, client-supplied Idempotency-Key) so a retried POST
// returns the original run instead of paying the models twice.
export const idempotencyKeys = sqliteTable("idempotency_keys", {
  principalId: text("principal_id").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestHash: text("request_hash").notNull(),
  runId: text("run_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});
