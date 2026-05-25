import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  createAssistantRequestId,
  logAssistantEvent,
} from "@/core/assistant/logs";
import { generateAssistantResponse } from "@/core/assistant/openai";
import { getWalletSummary } from "@/core/solana/wallet-summary";
import { resolveWalletNetwork } from "@/core/solana/connection";

export const runtime = "nodejs";

const assistantRequestSchema = z.object({
  mode: z.enum(["text", "voice"]),
  transcript: z.string().min(1),
  walletAddress: z.string().optional(),
  routeContext: z.string().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().min(1),
      }),
    )
    .optional(),
});

export async function POST(request: NextRequest) {
  const requestId = createAssistantRequestId();

  try {
    const payload = assistantRequestSchema.parse(await request.json());
    logAssistantEvent(
      "assistant-route",
      "request:start",
      {
        mode: payload.mode,
        routeContext: payload.routeContext ?? "/ai",
        transcriptPreview: payload.transcript.slice(0, 120),
        walletConnected: Boolean(payload.walletAddress),
      },
      { requestId },
    );
    const network = resolveWalletNetwork(undefined);
    const summary = payload.walletAddress
      ? await getWalletSummary(
          payload.walletAddress,
          network,
          { requestId },
        )
      : undefined;
    const response = await generateAssistantResponse(
      payload,
      summary,
      summary?.network ?? network,
      { requestId },
    );
    logAssistantEvent(
      "assistant-route",
      "request:success",
      {
        intent: response.intent,
        walletConnected: Boolean(summary),
      },
      { requestId },
    );

    return NextResponse.json(response);
  } catch (error) {
    logAssistantEvent(
      "assistant-route",
      "request:error",
      {
        message:
          error instanceof Error ? error.message : "Failed to generate assistant response.",
      },
      { requestId },
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to generate assistant response.",
      },
      { status: 400 },
    );
  }
}
