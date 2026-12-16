import { NextRequest, NextResponse } from "next/server";
import { usageV1 } from "@/lib/api-v1";
import { authenticate, toProblemResponse } from "@/lib/api-route-helpers";

export async function GET(request: NextRequest) {
  try {
    const principal = await authenticate(request.headers);
    return NextResponse.json(usageV1(principal));
  } catch (error) {
    return toProblemResponse(error);
  }
}
