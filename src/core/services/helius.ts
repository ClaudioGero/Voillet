import type { WalletNetwork } from "@/core/types/wallet";
import type { AssistantLogContext } from "@/core/assistant/logs";
import { logAssistantEvent } from "@/core/assistant/logs";
import { getHeliusApiKey } from "@/core/utils/env";

interface HeliusNativeBalance {
  lamports?: number;
  price_per_sol?: number;
  total_price?: number;
}

interface HeliusAsset {
  id: string;
  interface?: string;
  content?: {
    metadata?: {
      name?: string;
      symbol?: string;
      description?: string;
    };
    links?: {
      image?: string;
    };
    files?: Array<{
      uri?: string;
      cdn_uri?: string;
      mime?: string;
    }>;
  };
  token_info?: {
    balance?: number;
    decimals?: number;
    symbol?: string;
    price_info?: {
      price_per_token?: number;
      total_price?: number;
      currency?: string;
    };
  };
}

interface HeliusAssetsByOwnerResult {
  items: HeliusAsset[];
  nativeBalance?: HeliusNativeBalance;
}

interface HeliusEnhancedTransaction {
  description?: string;
  type?: string;
  source?: string;
  signature: string;
  timestamp?: number;
  fee?: number;
  nativeTransfers?: Array<{
    amount?: number;
    fromUserAccount?: string;
    toUserAccount?: string;
  }>;
  tokenTransfers?: Array<{
    mint?: string;
    tokenAmount?: number;
    fromUserAccount?: string;
    toUserAccount?: string;
    symbol?: string;
  }>;
}

function getHeliusRpcBaseUrl(network: WalletNetwork): string {
  const apiKey = getHeliusApiKey();

  if (!apiKey) {
    throw new Error("HELIUS_API_KEY is not configured.");
  }

  const subdomain = network === "mainnet-beta" ? "mainnet" : "devnet";

  return `https://${subdomain}.helius-rpc.com/?api-key=${apiKey}`;
}

function getHeliusEnhancedBaseUrl(network: WalletNetwork): string {
  const apiKey = getHeliusApiKey();

  if (!apiKey) {
    throw new Error("HELIUS_API_KEY is not configured.");
  }

  const subdomain = network === "mainnet-beta" ? "api-mainnet" : "api-devnet";

  return `https://${subdomain}.helius-rpc.com`;
}

export async function getHeliusAssetsByOwner(
  ownerAddress: string,
  network: WalletNetwork,
  logContext?: AssistantLogContext,
): Promise<HeliusAssetsByOwnerResult> {
  logAssistantEvent(
    "helius",
    "getAssetsByOwner:start",
    { ownerAddress, network },
    logContext,
  );
  const response = await fetch(getHeliusRpcBaseUrl(network), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "voillet-assets",
      method: "getAssetsByOwner",
      params: {
        ownerAddress,
        page: 1,
        limit: 1000,
        displayOptions: {
          showFungible: true,
          showNativeBalance: true,
          showZeroBalance: false,
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error("Helius failed to load wallet assets.");
  }

  const payload = (await response.json()) as {
    result?: HeliusAssetsByOwnerResult;
    error?: { message?: string };
  };

  if (!payload.result) {
    throw new Error(payload.error?.message || "Helius returned no wallet assets.");
  }

  logAssistantEvent(
    "helius",
    "getAssetsByOwner:success",
    { ownerAddress, assetCount: payload.result.items.length },
    logContext,
  );

  return payload.result;
}

export async function getHeliusEnhancedTransactions(
  address: string,
  network: WalletNetwork,
  limit = 12,
  logContext?: AssistantLogContext,
): Promise<HeliusEnhancedTransaction[]> {
  const apiKey = getHeliusApiKey();

  if (!apiKey) {
    throw new Error("HELIUS_API_KEY is not configured.");
  }

  logAssistantEvent(
    "helius",
    "getEnhancedTransactions:start",
    { address, network, limit },
    logContext,
  );
  const url = new URL(
    `${getHeliusEnhancedBaseUrl(network)}/v0/addresses/${address}/transactions`,
  );
  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("token-accounts", "all");
  url.searchParams.set("sort-order", "desc");

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Helius failed to load transaction history.");
  }

  const payload = (await response.json()) as HeliusEnhancedTransaction[];

  logAssistantEvent(
    "helius",
    "getEnhancedTransactions:success",
    { address, count: payload.length },
    logContext,
  );

  return payload;
}
