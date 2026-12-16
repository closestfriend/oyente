import { NextRequest, NextResponse } from "next/server";
import { getRun, scoreRun } from "@/lib/store";
export async function GET(
  _: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const data = await getRun(id);
  return data.run
    ? NextResponse.json(data)
    : NextResponse.json({ error: "Run not found." }, { status: 404 });
}
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  await scoreRun(id, await request.json());
  return NextResponse.json({ ok: true });
}
