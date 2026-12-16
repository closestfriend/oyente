import { existsSync } from "node:fs";

export function databasePath() {
  const url =
    process.env.OYENTE_DATABASE_URL ?? process.env.AURALIS_DATABASE_URL;
  if (url) {
    const cleaned = url.replace(/^file:/, "");
    if (process.env.VERCEL === "1" && !cleaned.startsWith("/tmp/")) {
      return "/tmp/oyente.db";
    }
    return cleaned;
  }

  if (process.env.VERCEL === "1") return "/tmp/oyente.db";
  if (existsSync("oyente.db")) return "oyente.db";
  return existsSync("auralis.db") ? "auralis.db" : "oyente.db";
}
