import type { AssistantLogContext } from "@/core/assistant/logs";
import { logAssistantEvent } from "@/core/assistant/logs";
import { getJupiterApiKey } from "@/core/utils/env";

export interface JupiterPriceItem {
  usdPrice?: number;
  priceChange24h?: number;
  liquidity?: number;
  decimals?: number;
}

const JUPITER_CHUNK_SIZE = 50;

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }

  return result;
}

export async function getJupiterPrices(
  mintAddresses: string[],
  logContext?: AssistantLogContext,
): Promise<Record<string, JupiterPriceItem>> {
  const apiKey = getJupiterApiKey();

  if (!apiKey || !mintAddresses.length) {
    return {};
  }

  const uniqueMints = [...new Set(mintAddresses)];
  logAssistantEvent(
    "jupiter",
    "getPrices:start",
    { requestedMintCount: uniqueMints.length },
    logContext,
  );
  const responses = await Promise.all(
    chunk(uniqueMints, JUPITER_CHUNK_SIZE).map(async (mintChunk) => {
      const url = new URL("https://api.jup.ag/price/v3");
      url.searchParams.set("ids", mintChunk.join(","));

      const response = await fetch(url, {
        headers: {
          "x-api-key": apiKey,
        },
      });

      if (!response.ok) {
        throw new Error("Jupiter failed to load token prices.");
      }

      return (await response.json()) as Record<string, JupiterPriceItem>;
    }),
  );

  const payload = Object.assign({}, ...responses);

  logAssistantEvent(
    "jupiter",
    "getPrices:success",
    { pricedMintCount: Object.keys(payload).length },
    logContext,
  );

  return payload;
}
