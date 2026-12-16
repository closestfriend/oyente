import { NextResponse } from "next/server";
export async function GET() {
  const allowHostedServerKey =
    process.env.VERCEL !== "1" ||
    process.env.OYENTE_ALLOW_SERVER_KEY_ON_WEB === "true";
  return NextResponse.json({
    configured:
      allowHostedServerKey && Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    mockMode:
      (process.env.OYENTE_MOCK_MODE ?? process.env.AURALIS_MOCK_MODE) ===
      "true",
    byokSupported: true,
    gateway: "OpenRouter",
  });
}
