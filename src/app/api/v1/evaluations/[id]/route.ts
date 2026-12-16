import { NextRequest, NextResponse } from "next/server";
import { requireScope } from "@/lib/api-auth";
import { getEvaluationV1 } from "@/lib/api-v1";
import { authenticate, toProblemResponse } from "@/lib/api-route-helpers";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const principal = await authenticate(request.headers);
    requireScope(principal, "runs:read");
    const { id } = await params;
    return NextResponse.json(await getEvaluationV1(id, principal));
  } catch (error) {
    return toProblemResponse(error);
  }
}
