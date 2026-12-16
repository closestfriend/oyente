import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { forbidden, unauthorized } from "./problem";
import type { ApiKeyRecord } from "./store";

// Scopes gate the REST v1 surface. The local (unauthenticated opt-in)
// principal holds all of them; API keys hold only what they were minted with.
export const API_SCOPES = [
  "listen:run",
  "runs:read",
  "discovery:read",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const ALL_SCOPES: ApiScope[] = [...API_SCOPES];

export type Principal =
  | {
      kind: "api-key";
      id: string;
      name: string;
      scopes: ApiScope[];
      spendLimitCents: number | null;
      spentCents: number;
    }
  | {
      kind: "local";
      id: "local";
      name: string;
      scopes: ApiScope[];
      spendLimitCents: null;
      spentCents: number;
    };

export function hashApiKey(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

/** Mint a new raw key. Only its hash may be persisted; show raw exactly once. */
export function generateApiKey() {
  const raw = `oy_${randomBytes(32).toString("base64url")}`;
  return { raw, hash: hashApiKey(raw) };
}

export function parseScopes(value: string | string[] | undefined): ApiScope[] {
  const list =
    value === undefined
      ? [...ALL_SCOPES]
      : Array.isArray(value)
        ? value
        : value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
  const scopes = [...new Set(list)] as ApiScope[];
  const invalid = scopes.filter(
    (s) => !(API_SCOPES as readonly string[]).includes(s),
  );
  if (invalid.length)
    throw new Error(
      `Unknown scope(s): ${invalid.join(", ")}. Valid scopes: ${API_SCOPES.join(", ")}.`,
    );
  if (!scopes.length) throw new Error("At least one scope is required.");
  return scopes;
}

function hashesEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function principalFromRecord(
  record: Pick<
    ApiKeyRecord,
    "id" | "name" | "scopes" | "spendLimitCents" | "spentCents"
  >,
): Principal {
  return {
    kind: "api-key",
    id: record.id,
    name: record.name,
    scopes: JSON.parse(record.scopes) as ApiScope[],
    spendLimitCents: record.spendLimitCents,
    spentCents: record.spentCents,
  };
}

/**
 * Resolve the caller from X-API-Key / Authorization: Bearer headers.
 * With no key presented, access is granted only when the operator opted in
 * with OYENTE_ALLOW_UNAUTHENTICATED=true (local development); otherwise the
 * request is rejected — a hosted instance must never spend silently.
 */
export async function authenticateRequest(
  headers: Headers,
  deps: {
    findByHash: (hash: string) => Promise<ApiKeyRecord | undefined>;
    touch?: (id: string) => Promise<void> | void;
    allowUnauthenticated?: boolean;
  },
): Promise<Principal> {
  const bearer = headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const presented = headers.get("x-api-key") ?? bearer;
  if (!presented) {
    const allowed =
      deps.allowUnauthenticated ??
      (process.env.OYENTE_ALLOW_UNAUTHENTICATED ??
        process.env.AURALIS_ALLOW_UNAUTHENTICATED) === "true";
    if (allowed)
      return {
        kind: "local",
        id: "local",
        name: "local unauthenticated",
        scopes: [...ALL_SCOPES],
        spendLimitCents: null,
        spentCents: 0,
      };
    throw unauthorized(
      "Missing API key. Send X-API-Key (or Authorization: Bearer) — see `npm run oyente -- keys create`.",
    );
  }
  const record = await deps.findByHash(hashApiKey(presented.trim()));
  // Constant-shape failure: an unknown hash and a revoked key look identical.
  if (
    !record ||
    record.revokedAt ||
    !hashesEqual(record.keyHash, hashApiKey(presented.trim()))
  )
    throw unauthorized("Invalid or revoked API key.");
  await deps.touch?.(record.id);
  return principalFromRecord(record);
}

export function requireScope(principal: Principal, scope: ApiScope) {
  if (!principal.scopes.includes(scope))
    throw forbidden(
      `This operation requires the "${scope}" scope. Held scopes: ${principal.scopes.join(", ") || "none"}.`,
    );
}

/** True when a stored run may be shown to this principal. Local sees all. */
export function canReadRun(
  principal: Principal,
  runApiKeyId: string | null | undefined,
) {
  if (principal.kind === "local") return true;
  return runApiKeyId == null || runApiKeyId === principal.id;
}
