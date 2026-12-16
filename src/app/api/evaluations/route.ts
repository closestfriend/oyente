import { NextRequest, NextResponse } from "next/server";
import {
  EvaluationInputError,
  runEvaluation,
  type EvaluationRequest,
} from "@/lib/run-evaluation";
// Evaluations run models in parallel and take 13-30s+ each; the provider
// client allows 240s. Declare the platform ceiling to match (Pro max: 300s)
// instead of inheriting the short default function timeout.
export const maxDuration = 300;
export async function POST(request: NextRequest) {
  try {
    const byokKey = request.headers.get("x-openrouter-key")?.trim() || "";
    const allowHostedServerKey =
      process.env.VERCEL !== "1" ||
      process.env.OYENTE_ALLOW_SERVER_KEY_ON_WEB === "true";
    const serverConfigured =
      allowHostedServerKey && Boolean(process.env.OPENROUTER_API_KEY?.trim());
    const mockMode =
      (process.env.OYENTE_MOCK_MODE ?? process.env.AURALIS_MOCK_MODE) ===
      "true";
    if (!mockMode && !byokKey && !serverConfigured) {
      return NextResponse.json(
        {
          error:
            "Enter your OpenRouter API key (BYOK) in the workspace bar to run a live comparison, or click 'Load sample comparison' to explore without a key.",
        },
        { status: 401 },
      );
    }
    const body = (await request.json()) as Partial<EvaluationRequest>;
    if (!Array.isArray(body?.models) || typeof body?.audio !== "string") {
      return NextResponse.json(
        { error: "Provide an audio excerpt and one to four models." },
        { status: 400 },
      );
    }
    const hostedByok = Boolean(byokKey && process.env.VERCEL === "1");
    return NextResponse.json(
      await runEvaluation(body as EvaluationRequest, {
        ...(byokKey ? { apiKey: byokKey } : {}),
        ...(hostedByok ? { persist: false } : {}),
      }),
    );
  } catch (e) {
    if (e instanceof EvaluationInputError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : "Could not execute comparison.",
      },
      { status: 500 },
    );
  }
}
