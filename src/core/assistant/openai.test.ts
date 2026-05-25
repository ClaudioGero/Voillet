import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateAssistantResponse } from "@/core/assistant/openai";
import type { AssistantRequest } from "@/core/types/assistant";
import type { WalletSummary } from "@/core/types/wallet";

const mockSummary: WalletSummary = {
  address: "9xQeWvG816bUx9EPjHmaT23yvVMuNerJw9A62rQd8s8m",
  network: "devnet",
  solBalance: {
    rawLamports: "2200000000",
    uiAmount: 2.2,
    formattedAmount: "2.2",
    usdPrice: 175,
    usdValue: 385,
  },
  assets: [
    {
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      symbol: "USDC",
      name: "USD Coin",
      rawAmount: "5000000",
      uiAmount: 5,
      formattedAmount: "5",
      decimals: 6,
      isNative: false,
      usdPrice: 1,
      usdValue: 5,
      verified: true,
    },
  ],
  activityPreview: [
    {
      signature: "5bD1mQjUqMQLcrpC9mQozG7WkGz1tFaJ4s7bnRw2sN8n",
      kind: "received",
      status: "confirmed",
      timestamp: Math.round(Date.now() / 1000) - 120,
      amount: "+0.75 SOL",
      symbol: "SOL",
      explorerUrl: "https://explorer.solana.com",
      description: "Received SOL transfer",
      type: "TRANSFER",
    },
  ],
  metrics: {
    portfolioUsdValue: 390,
    pricedAssetsCount: 1,
    totalAssetCount: 2,
    stablecoinUsdValue: 5,
    recentSwapCount: 0,
    recentReceiveCount: 1,
    recentSendCount: 0,
    topHoldingName: "SOL",
  },
};

describe("generateAssistantResponse", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.OPENAI_API_KEY = "test-openai-key";
    process.env.OPENAI_MODEL = "gpt-4.1-mini";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_MODEL;
    vi.restoreAllMocks();
  });

  it("routes a wallet address prompt through an OpenAI tool call", async () => {
    const request: AssistantRequest = {
      mode: "voice",
      transcript: "what is my wallet address?",
      walletAddress: mockSummary.address,
      routeContext: "/ai",
      messages: [
        {
          role: "user",
          text: "what is my wallet address?",
        },
      ],
    };

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "resp_tool",
          output: [
            {
              type: "function_call",
              call_id: "call_receive",
              name: "get_receive_details",
              arguments: "{}",
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "resp_final",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [
                {
                  type: "output_text",
                  text: "Your wallet address is 9xQeWv...d8s8m. Open Receive if you want the full QR card.",
                },
              ],
            },
          ],
        }),
      }) as typeof fetch;

    const response = await generateAssistantResponse(request, mockSummary, "devnet");

    expect(response.intent).toBe("wallet_address");
    expect(response.message).toContain("wallet address");
    expect(response.spokenText).toContain("wallet address");
    expect(response.uiAction?.href).toBe("/receive");
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
