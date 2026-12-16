import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { ensureSchema } from "./ensure-schema";
import * as schema from "./schema";
import { databasePath } from "./path";

const holder = globalThis as unknown as {
  sqlite?: Database.Database;
  schemaReady?: boolean;
};
const sqlite = holder.sqlite ?? new Database(databasePath());
sqlite.pragma("journal_mode = WAL");
if (!holder.schemaReady) {
  ensureSchema(sqlite);
  holder.schemaReady = true;
}
holder.sqlite = sqlite;
export const db = drizzle(sqlite, { schema });
export { sqlite };
