import { NextRequest, NextResponse } from "next/server";
import { requireScope } from "@/lib/api-auth";
import { createEvaluationV1, listEvaluationsV1 } from "@/lib/api-v1";
import { authenticate, toProblemResponse } from "@/lib/api-route-helpers";
import { badRequest } from "@/lib/problem";

// Same ceiling as the legacy route: provider calls legitimately run tens of
// seconds (client timeout 240s), far beyond the default function duration.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const principal = await authenticate(request.headers);
    requireScope(principal, "listen:run");
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw badRequest("Request body must be valid JSON.");
    }
    const idempotencyKey = request.headers.get("idempotency-key");
    if (idempotencyKey && idempotencyKey.length > 255)
      throw badRequest("Idempotency-Key must be at most 255 characters.");
    const result = await createEvaluationV1(body, principal, idempotencyKey);
    return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    return toProblemResponse(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const principal = await authenticate(request.headers);
    requireScope(principal, "runs:read");
    const limit = Number(request.nextUrl.searchParams.get("limit") ?? 50);
    const evaluations = await listEvaluationsV1(principal, limit);
    return NextResponse.json({ evaluations });
  } catch (error) {
    return toProblemResponse(error);
  }
}
