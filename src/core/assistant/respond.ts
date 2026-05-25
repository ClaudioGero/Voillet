import type {
  AssistantRequest,
  AssistantResponse,
  AssistantUiAction,
} from "@/core/types/assistant";
import type { ActivityItem, AssetBalance, WalletSummary } from "@/core/types/wallet";
import { detectAssistantIntent } from "@/core/assistant/intents";
import {
  formatAddress,
  formatRelativeTime,
  formatTokenAmount,
} from "@/core/utils/format";

function buildActivityLine(activity: ActivityItem): string {
  const when = formatRelativeTime(activity.timestamp);
  const amount = activity.amount ? ` for ${activity.amount}` : "";

  return `${activity.kind} ${when}${amount}`;
}

function buildUiAction(href: string, label: string): AssistantUiAction {
  return {
    type: "navigate",
    href,
    label,
  };
}

function buildSuggestions(summary?: WalletSummary): string[] {
  const sharedSuggestions = [
    "What is my total portfolio value?",
    "Show my top holdings",
    "Summarize my recent activity",
    "What is my wallet address?",
  ];

  if (!summary?.assets.length) {
    return sharedSuggestions;
  }

  return [
    sharedSuggestions[0],
    `How much ${summary.assets[0].symbol} do I hold?`,
    `What is the price of ${summary.assets[0].symbol}?`,
    "How much stablecoin exposure do I have?",
  ];
}

function formatUsd(value: number | null | undefined): string {
  if (typeof value !== "number") {
    return "unpriced";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  }).format(value);
}

function formatPercent(value: number | null | undefined): string {
  if (typeof value !== "number") {
    return "unknown";
  }

  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function buildTopHoldingsText(assets: AssetBalance[]): string {
  return assets
    .slice(0, 3)
    .map((asset) => {
      const usdPart = asset.usdValue ? ` (${formatUsd(asset.usdValue)})` : "";

      return `${asset.formattedAmount} ${asset.symbol}${usdPart}`;
    })
    .join(", ");
}

function filterActivities(summary: WalletSummary, kind: ActivityItem["kind"]): ActivityItem[] {
  return summary.activityPreview.filter((activity) => activity.kind === kind);
}

function buildUnsupportedResponse(summary?: WalletSummary): AssistantResponse {
  const suggestions = buildSuggestions(summary);

  if (!summary) {
    return {
      intent: "unsupported",
      confidence: 0.42,
      message:
        "Connect a wallet first and then ask me about your portfolio value, holdings, recent activity, receive address, or active network.",
      spokenText:
        "Connect a wallet first. Then ask me about your portfolio, holdings, recent activity, receive address, or network.",
      referencedData: {},
      suggestions,
    };
  }

  return {
    intent: "unsupported",
    confidence: 0.42,
    message:
      "I can help with portfolio value, top holdings, token balances, token prices, stablecoin exposure, recent activity, swaps, receive address, and network status.",
    spokenText:
      "I can help with portfolio value, holdings, prices, activity, receive address, and network status.",
    referencedData: {
      address: summary.address,
      network: summary.network,
      metrics: summary.metrics,
    },
    suggestions,
  };
}

export function buildAssistantResponse(
  request: AssistantRequest,
  summary?: WalletSummary,
): AssistantResponse {
  if (!summary && !request.walletAddress) {
    return buildUnsupportedResponse();
  }

  const intentMatch = detectAssistantIntent(request.transcript, summary);

  if (!summary) {
    return buildUnsupportedResponse();
  }

  const suggestions = buildSuggestions(summary);

  switch (intentMatch.intent) {
    case "balance_overview":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `This wallet has ${summary.solBalance.formattedAmount} SOL, ${summary.assets.length} tracked token positions, and a current portfolio value of ${formatUsd(summary.metrics.portfolioUsdValue)} when pricing data is available.`,
        spokenText: `You currently have ${summary.solBalance.formattedAmount} SOL and ${summary.assets.length} token positions.`,
        referencedData: {
          solBalance: summary.solBalance,
          assets: summary.assets,
          metrics: summary.metrics,
        },
        suggestions,
      };

    case "portfolio_value":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message:
          summary.metrics.portfolioUsdValue !== null
            ? `The wallet is currently worth about ${formatUsd(summary.metrics.portfolioUsdValue)}. SOL contributes ${formatUsd(summary.solBalance.usdValue)} and tracked SPL holdings contribute the rest.`
            : "I do not have enough live pricing data to compute a full USD portfolio value yet, but the holdings data itself is loaded.",
        spokenText:
          summary.metrics.portfolioUsdValue !== null
            ? `The wallet is worth about ${formatUsd(summary.metrics.portfolioUsdValue)}.`
            : "I do not have enough pricing data to compute a portfolio value yet.",
        referencedData: {
          solBalance: summary.solBalance,
          metrics: summary.metrics,
        },
        suggestions,
      };

    case "top_holdings":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: summary.assets.length
          ? `Your top tracked holdings are ${buildTopHoldingsText(summary.assets)}.`
          : `SOL is currently the only meaningful balance I can confirm, at ${summary.solBalance.formattedAmount} SOL.`,
        spokenText: summary.assets.length
          ? `Your top holdings are ${summary.assets
              .slice(0, 2)
              .map((asset) => `${asset.formattedAmount} ${asset.symbol}`)
              .join(", ")}.`
          : `I can mainly confirm ${summary.solBalance.formattedAmount} SOL right now.`,
        referencedData: {
          assets: summary.assets,
          metrics: summary.metrics,
        },
        suggestions,
      };

    case "asset_count":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `I can currently see ${summary.metrics.totalAssetCount} priced or unpriced positions in this wallet, including SOL and ${summary.assets.length} SPL token balances.`,
        spokenText: `I can currently see ${summary.metrics.totalAssetCount} positions in this wallet.`,
        referencedData: {
          metrics: summary.metrics,
        },
        suggestions,
      };

    case "token_balance":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: intentMatch.matchedAsset
          ? `You hold ${intentMatch.matchedAsset.formattedAmount} ${intentMatch.matchedAsset.symbol}. That position is currently worth ${formatUsd(intentMatch.matchedAsset.usdValue)}.`
          : "I could not match that token yet, but your holdings list is already loaded from the wallet.",
        spokenText: intentMatch.matchedAsset
          ? `You hold ${intentMatch.matchedAsset.formattedAmount} ${intentMatch.matchedAsset.symbol}.`
          : "I could not match that token yet.",
        referencedData: {
          asset: intentMatch.matchedAsset,
          assets: summary.assets,
        },
        suggestions,
      };

    case "token_price":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: intentMatch.matchedAsset
          ? `${intentMatch.matchedAsset.symbol} is currently priced around ${formatUsd(intentMatch.matchedAsset.usdPrice)} with ${formatPercent(intentMatch.matchedAsset.priceChange24h)} over the last 24 hours.`
          : "I could not match that token to a priced position in the wallet.",
        spokenText: intentMatch.matchedAsset
          ? `${intentMatch.matchedAsset.symbol} is priced around ${formatUsd(intentMatch.matchedAsset.usdPrice)}.`
          : "I could not match that token.",
        referencedData: {
          asset: intentMatch.matchedAsset,
        },
        suggestions,
      };

    case "token_price_change":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: intentMatch.matchedAsset
          ? `${intentMatch.matchedAsset.symbol} is at ${formatPercent(intentMatch.matchedAsset.priceChange24h)} on the 24 hour move, with estimated liquidity around ${formatUsd(intentMatch.matchedAsset.liquidity)}.`
          : "I could not match that token to a priced position in the wallet.",
        spokenText: intentMatch.matchedAsset
          ? `${intentMatch.matchedAsset.symbol} is ${formatPercent(intentMatch.matchedAsset.priceChange24h)} over 24 hours.`
          : "I could not match that token.",
        referencedData: {
          asset: intentMatch.matchedAsset,
        },
        suggestions,
      };

    case "stablecoin_exposure":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message:
          summary.metrics.stablecoinUsdValue !== null
            ? `Your tracked stablecoin exposure is about ${formatUsd(summary.metrics.stablecoinUsdValue)} across holdings like ${summary.assets
                .filter((asset) => ["USDC", "USDT", "USDS", "PYUSD"].includes(asset.symbol))
                .slice(0, 3)
                .map((asset) => `${asset.formattedAmount} ${asset.symbol}`)
                .join(", ")}.`
            : "I do not currently see a priced stablecoin balance in this wallet.",
        spokenText:
          summary.metrics.stablecoinUsdValue !== null
            ? `Your stablecoin exposure is about ${formatUsd(summary.metrics.stablecoinUsdValue)}.`
            : "I do not currently see a priced stablecoin balance.",
        referencedData: {
          assets: summary.assets,
          metrics: summary.metrics,
        },
        suggestions,
      };

    case "recent_activity":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: summary.activityPreview.length
          ? `Your latest wallet activity includes ${summary.activityPreview
              .slice(0, 3)
              .map(buildActivityLine)
              .join(", ")}.`
          : "I could not find recent wallet activity yet on this network.",
        spokenText: summary.activityPreview.length
          ? `Your latest activity includes ${summary.activityPreview
              .slice(0, 2)
              .map(buildActivityLine)
              .join(", ")}.`
          : "I could not find recent wallet activity yet.",
        referencedData: {
          activityPreview: summary.activityPreview,
        },
        uiAction: buildUiAction("/activity", "Open activity"),
        suggestions,
      };

    case "recent_swaps": {
      const swaps = filterActivities(summary, "swap");

      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: swaps.length
          ? `I found ${swaps.length} recent swap-like transactions, including ${swaps
              .slice(0, 2)
              .map((swap) => swap.description)
              .join(" and ")}.`
          : "I did not find a recent swap in the latest activity window.",
        spokenText: swaps.length
          ? `I found ${swaps.length} recent swaps.`
          : "I did not find a recent swap.",
        referencedData: {
          activityPreview: swaps,
        },
        uiAction: buildUiAction("/activity", "Review activity"),
        suggestions,
      };
    }

    case "recent_receives": {
      const receives = filterActivities(summary, "received");

      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: receives.length
          ? `Recent incoming activity includes ${receives
              .slice(0, 2)
              .map(buildActivityLine)
              .join(", ")}.`
          : "I did not find a recent incoming transfer in the latest activity window.",
        spokenText: receives.length
          ? `I found ${receives.length} recent incoming transfers.`
          : "I did not find a recent incoming transfer.",
        referencedData: {
          activityPreview: receives,
        },
        uiAction: buildUiAction("/activity", "Review incoming activity"),
        suggestions,
      };
    }

    case "recent_sends": {
      const sends = filterActivities(summary, "sent");

      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: sends.length
          ? `Recent outgoing activity includes ${sends
              .slice(0, 2)
              .map(buildActivityLine)
              .join(", ")}.`
          : "I did not find a recent outgoing transfer in the latest activity window.",
        spokenText: sends.length
          ? `I found ${sends.length} recent outgoing transfers.`
          : "I did not find a recent outgoing transfer.",
        referencedData: {
          activityPreview: sends,
        },
        uiAction: buildUiAction("/activity", "Review outgoing activity"),
        suggestions,
      };
    }

    case "latest_transaction": {
      const latest = summary.activityPreview[0];

      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: latest
          ? `The latest known transaction is ${latest.description} ${latest.amount ? `with ${latest.amount}` : ""} ${latest.timestamp ? `from ${formatRelativeTime(latest.timestamp)}` : ""}.`
          : "I do not have a latest transaction to show yet.",
        spokenText: latest
          ? `Your latest transaction was ${latest.kind} ${latest.timestamp ? formatRelativeTime(latest.timestamp) : "recently"}.`
          : "I do not have a latest transaction to show yet.",
        referencedData: {
          activityPreview: latest ? [latest] : [],
        },
        uiAction: buildUiAction("/activity", "Open latest activity"),
        suggestions,
      };
    }

    case "wallet_address":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `Your receive address is ${summary.address}.`,
        spokenText: `Your wallet address starts with ${summary.address.slice(
          0,
          4,
        )} and ends with ${summary.address.slice(-4)}.`,
        referencedData: {
          address: summary.address,
        },
        uiAction: buildUiAction("/receive", "Open receive"),
        suggestions,
      };

    case "receive_help":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `Open the Receive screen to copy or share ${formatAddress(
          summary.address,
        )} and display its QR code.`,
        spokenText:
          "Open the receive screen to copy your wallet address or show the QR code.",
        referencedData: {
          address: summary.address,
        },
        uiAction: buildUiAction("/receive", "Go to receive"),
        suggestions,
      };

    case "network_status":
      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `Voillet is currently reading from ${summary.network}. This controls the wallet context, data providers, and explorer links.`,
        spokenText: `Voillet is currently using ${summary.network}.`,
        referencedData: {
          network: summary.network,
        },
        uiAction: buildUiAction("/settings", "Open settings"),
        suggestions,
      };

    case "portfolio_explain": {
      const topAsset = summary.assets[0];
      const topAssetMessage = topAsset
        ? `Your largest tracked token position is ${topAsset.formattedAmount} ${topAsset.symbol}, worth about ${formatUsd(topAsset.usdValue)}.`
        : "You do not have tracked SPL token balances beyond SOL yet.";

      return {
        intent: intentMatch.intent,
        confidence: intentMatch.confidence,
        message: `${topAssetMessage} The wallet is currently diversified across ${summary.assets.length} token positions, with a total estimated value of ${formatUsd(summary.metrics.portfolioUsdValue)} when live pricing is available.`,
        spokenText: `${topAssetMessage} I also estimate the wallet around ${formatUsd(summary.metrics.portfolioUsdValue)}.`,
        referencedData: {
          solBalance: summary.solBalance,
          assets: summary.assets,
          metrics: summary.metrics,
        },
        suggestions,
      };
    }

    case "unsupported":
    default:
      return buildUnsupportedResponse(summary);
  }
}
