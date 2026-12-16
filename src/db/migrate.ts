import { ensureSchema } from "./ensure-schema";
import { sqlite } from "./index";

ensureSchema(sqlite);
console.log("Oyente SQLite schema applied.");
