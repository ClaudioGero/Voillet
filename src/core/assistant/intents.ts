import type { AssistantIntent } from "@/core/types/assistant";
import type { AssetBalance, WalletSummary } from "@/core/types/wallet";

export interface IntentMatch {
  intent: AssistantIntent;
  confidence: number;
  matchedAsset?: AssetBalance;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(transcript: string, keyword: string): boolean {
  if (keyword.includes(" ")) {
    return transcript.includes(keyword);
  }

  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword)}([^a-z0-9]|$)`);

  return pattern.test(transcript);
}

function includesAny(transcript: string, keywords: string[]): boolean {
  return keywords.some((keyword) => matchesKeyword(transcript, keyword));
}

function findMatchingAsset(
  transcript: string,
  summary?: WalletSummary,
): AssetBalance | undefined {
  return summary?.assets.find((asset) => {
    const haystack = `${asset.symbol} ${asset.name} ${asset.mint}`.toLowerCase();

    return haystack.split(" ").some((fragment) => fragment && transcript.includes(fragment));
  });
}

export function detectAssistantIntent(
  transcript: string,
  summary?: WalletSummary,
): IntentMatch {
  const normalizedTranscript = transcript.toLowerCase();
  const matchedAsset = findMatchingAsset(normalizedTranscript, summary);

  if (
    includesAny(normalizedTranscript, [
      "receive",
      "receber",
      "deposit",
      "address",
      "endereco",
      "endereço",
      "qr",
    ])
  ) {
    return {
      intent: includesAny(normalizedTranscript, ["address", "endereco", "endereço"])
        ? "wallet_address"
        : "receive_help",
      confidence: 0.96,
    };
  }

  if (
    includesAny(normalizedTranscript, [
      "network",
      "rede",
      "cluster",
      "rpc",
      "devnet",
      "mainnet",
    ])
  ) {
    return { intent: "network_status", confidence: 0.95 };
  }

  if (
    includesAny(normalizedTranscript, [
      "stablecoin",
      "stables",
      "usd exposure",
      "dollar exposure",
      "usdc",
      "usdt",
    ]) &&
    !matchedAsset
  ) {
    return { intent: "stablecoin_exposure", confidence: 0.91 };
  }

  if (
    includesAny(normalizedTranscript, [
      "latest transaction",
      "last transaction",
      "última transação",
      "ultima transacao",
      "latest move",
    ])
  ) {
    return { intent: "latest_transaction", confidence: 0.93 };
  }

  if (
    includesAny(normalizedTranscript, [
      "recent swaps",
      "swaps",
      "trocas",
      "swap history",
    ])
  ) {
    return { intent: "recent_swaps", confidence: 0.91 };
  }

  if (
    includesAny(normalizedTranscript, [
      "recent receives",
      "received recently",
      "incoming",
      "entradas",
      "deposits recently",
    ])
  ) {
    return { intent: "recent_receives", confidence: 0.89 };
  }

  if (
    includesAny(normalizedTranscript, [
      "recent sends",
      "sent recently",
      "outgoing",
      "saídas",
      "saidas",
    ])
  ) {
    return { intent: "recent_sends", confidence: 0.89 };
  }

  if (
    includesAny(normalizedTranscript, [
      "activity",
      "history",
      "transactions",
      "historico",
      "histórico",
      "transacoes",
      "transações",
    ])
  ) {
    return { intent: "recent_activity", confidence: 0.9 };
  }

  if (
    matchedAsset &&
    includesAny(normalizedTranscript, [
      "price change",
      "24h",
      "up today",
      "down today",
      "variação",
      "variacao",
    ])
  ) {
    return { intent: "token_price_change", confidence: 0.9, matchedAsset };
  }

  if (
    matchedAsset &&
    includesAny(normalizedTranscript, [
      "price",
      "valor",
      "worth",
      "cotação",
      "cotacao",
      "usd",
    ])
  ) {
    return { intent: "token_price", confidence: 0.91, matchedAsset };
  }

  if (
    matchedAsset &&
    includesAny(normalizedTranscript, [
      "balance",
      "saldo",
      "how much",
      "quanto",
      "hold",
      "tenho",
    ])
  ) {
    return { intent: "token_balance", confidence: 0.92, matchedAsset };
  }

  if (
    includesAny(normalizedTranscript, [
      "top holdings",
      "largest position",
      "maiores posições",
      "biggest bags",
      "largest assets",
    ])
  ) {
    return { intent: "top_holdings", confidence: 0.9 };
  }

  if (
    includesAny(normalizedTranscript, [
      "how many assets",
      "asset count",
      "how many tokens",
      "quantos tokens",
      "quantos ativos",
    ])
  ) {
    return { intent: "asset_count", confidence: 0.9 };
  }

  if (
    includesAny(normalizedTranscript, [
      "portfolio value",
      "net worth",
      "usd value",
      "valor total",
      "portfolio worth",
    ])
  ) {
    return { intent: "portfolio_value", confidence: 0.93 };
  }

  if (
    includesAny(normalizedTranscript, [
      "portfolio",
      "allocation",
      "positions",
      "carteira",
      "assets",
      "holdings",
      "diversified",
    ])
  ) {
    return { intent: "portfolio_explain", confidence: 0.86 };
  }

  if (
    includesAny(normalizedTranscript, [
      "balance",
      "saldo",
      "worth",
      "total",
      "sol",
      "funds",
      "overview",
    ])
  ) {
    return { intent: "balance_overview", confidence: 0.88 };
  }

  return { intent: "unsupported", confidence: 0.42 };
}
