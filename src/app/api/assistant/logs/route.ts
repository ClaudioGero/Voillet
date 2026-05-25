import { NextResponse } from "next/server";

import { clearAssistantLogs, getAssistantLogs } from "@/core/assistant/logs";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    logs: getAssistantLogs(),
  });
}

export async function DELETE() {
  clearAssistantLogs();

  return NextResponse.json({
    ok: true,
  });
}
