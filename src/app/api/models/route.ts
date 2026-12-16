import { NextResponse } from "next/server";
import { getAudioModels } from "@/lib/models";
export async function GET() {
  try {
    return NextResponse.json({
      models: await getAudioModels(),
      source: "openrouter",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Model discovery failed." },
      { status: 502 },
    );
  }
}
