import { NextRequest, NextResponse } from "next/server";
import { requireScope } from "@/lib/api-auth";
import { authenticate, toProblemResponse } from "@/lib/api-route-helpers";
import { promptTemplates } from "@/lib/prompt-templates";

export async function GET(request: NextRequest) {
  try {
    const principal = await authenticate(request.headers);
    requireScope(principal, "discovery:read");
    return NextResponse.json({ templates: promptTemplates });
  } catch (error) {
    return toProblemResponse(error);
  }
}
