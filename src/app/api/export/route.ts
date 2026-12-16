import { NextRequest, NextResponse } from "next/server";
import { listRuns } from "@/lib/store";
import { runsToCsv } from "@/lib/export";
export async function GET(request: NextRequest) {
  const rows = await listRuns();
  if (request.nextUrl.searchParams.get("format") === "csv")
    return new NextResponse(
      runsToCsv(
        rows.map((r) => ({
          id: r.id,
          audioHash: r.audioHash,
          model: "comparison",
          status: r.status,
          winner: r.winner,
        })),
      ),
      {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": "attachment; filename=auralis-runs.csv",
        },
      },
    );
  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    runs: rows,
  });
}
