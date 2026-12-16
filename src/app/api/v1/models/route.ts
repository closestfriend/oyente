import { NextRequest, NextResponse } from "next/server";
import { requireScope } from "@/lib/api-auth";
import { authenticate, toProblemResponse } from "@/lib/api-route-helpers";
import { getAudioModels, supportsJsonResponse } from "@/lib/models";
import { ApiProblemError } from "@/lib/problem";

export async function GET(request: NextRequest) {
  try {
    const principal = await authenticate(request.headers);
    requireScope(principal, "discovery:read");
    let models: Awaited<ReturnType<typeof getAudioModels>>;
    try {
      models = await getAudioModels();
    } catch (e) {
      throw new ApiProblemError(
        502,
        "Model discovery failed",
        e instanceof Error ? e.message : "Model discovery failed.",
      );
    }
    return NextResponse.json({
      models: models.map((m) => ({
        id: m.id,
        name: m.name,
        contextLength: m.context_length ?? null,
        pricing: m.pricing ?? null,
        jsonMode: supportsJsonResponse(m),
        reasoning: m.reasoning ?? null,
      })),
    });
  } catch (error) {
    return toProblemResponse(error);
  }
}
