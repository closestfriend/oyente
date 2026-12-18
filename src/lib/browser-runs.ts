import type { ComparisonCard } from "./sample-comparison";

export type CardJudgment = {
  insight?: number;
  evidence?: number;
  preferred?: boolean;
};

export type BrowserRunRecord = {
  id: string;
  createdAt: string;
  audioName: string;
  duration: number;
  prompt: string;
  mock: boolean;
  byok: boolean;
  responses: ComparisonCard[];
  judgments?: Record<string, CardJudgment>;
};

const STORAGE_KEY = "oyente.browserRuns.v1";
const MAX_STORED_RUNS = 25;

export function loadBrowserRuns(): BrowserRunRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BrowserRunRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveBrowserRun(record: BrowserRunRecord) {
  if (typeof window === "undefined") return;
  try {
    const existing = loadBrowserRuns().filter((r) => r.id !== record.id);
    const next = [record, ...existing].slice(0, MAX_STORED_RUNS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts.
  }
}

export function clearBrowserRuns() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
