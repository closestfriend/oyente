import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, idempotencyKeys, responses, runs } from "@/db/schema";
export async function listRuns() {
  return db.select().from(runs).orderBy(desc(runs.createdAt)).all();
}
export async function getRun(id: string) {
  return {
    run: db.select().from(runs).where(eq(runs.id, id)).get(),
    responses: db.select().from(responses).where(eq(responses.runId, id)).all(),
  };
}
export async function saveRun(
  run: typeof runs.$inferInsert,
  entries: Array<typeof responses.$inferInsert>,
) {
  return db.transaction((tx) => {
    tx.insert(runs).values(run).run();
    if (entries.length) tx.insert(responses).values(entries).run();
  });
}
export type ApiKeyRecord = typeof apiKeys.$inferSelect;

export async function findApiKeyByHash(keyHash: string) {
  return db.select().from(apiKeys).where(eq(apiKeys.keyHash, keyHash)).get();
}

export async function createApiKeyRecord(record: typeof apiKeys.$inferInsert) {
  db.insert(apiKeys).values(record).run();
  return record;
}

export async function listApiKeyRecords() {
  return db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)).all();
}

export async function revokeApiKeyRecord(id: string) {
  db.update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(eq(apiKeys.id, id))
    .run();
}

export async function touchApiKey(id: string) {
  db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, id)).run();
}

export async function addApiKeySpend(id: string, cents: number) {
  if (cents <= 0) return;
  db.update(apiKeys)
    .set({ spentCents: sql`${apiKeys.spentCents} + ${cents}` })
    .where(eq(apiKeys.id, id))
    .run();
}

export async function findIdempotencyRecord(
  principalId: string,
  idempotencyKey: string,
) {
  return db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.principalId, principalId),
        eq(idempotencyKeys.idempotencyKey, idempotencyKey),
      ),
    )
    .get();
}

export async function saveIdempotencyRecord(
  record: typeof idempotencyKeys.$inferInsert,
) {
  db.insert(idempotencyKeys).values(record).run();
}

export async function scoreRun(
  id: string,
  fields: { winner?: string; confidence?: number; notes?: string },
) {
  db.update(runs).set(fields).where(eq(runs.id, id)).run();
}
