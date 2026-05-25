import { PublicKey } from "@solana/web3.js";

import type { AssistantLogContext } from "@/core/assistant/logs";
import { logAssistantEvent } from "@/core/assistant/logs";
import { getWalletActivity } from "@/core/solana/activity";
import {
  SPL_TOKEN_PROGRAM_ID,
  getSolanaConnection,
} from "@/core/solana/connection";
import { getHeliusAssetsByOwner } from "@/core/services/helius";
import { getJupiterPrices } from "@/core/services/jupiter";
import type {
  ActivityItem,
  AssetBalance,
  WalletMetrics,
  WalletNetwork,
  WalletSummary,
} from "@/core/types/wallet";
import { isHeliusConfigured, isJupiterConfigured } from "@/core/utils/env";
import { formatSol, formatTokenAmount } from "@/core/utils/format";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const STABLECOIN_SYMBOLS = new Set(["USDC", "USDT", "USDS", "USDY", "PYUSD"]);

function buildAssetBalance(input: {
  mint: string;
  symbol: string;
  name: string;
  rawAmount: string;
  uiAmount: number;
  decimals: number;
  logoUrl?: string;
  verified?: boolean;
  isNative?: boolean;
  usdPrice?: number | null;
  usdValue?: number | null;
  priceChange24h?: number | null;
  liquidity?: number | null;
  tags?: string[];
}): AssetBalance {
  return {
    mint: input.mint,
    symbol: input.symbol,
    name: input.name,
    rawAmount: input.rawAmount,
    uiAmount: input.uiAmount,
    formattedAmount: formatTokenAmount(input.uiAmount),
    decimals: input.decimals,
    logoUrl: input.logoUrl,
    isNative: input.isNative ?? false,
    verified: input.verified,
    usdPrice: input.usdPrice ?? null,
    usdValue: input.usdValue ?? null,
    priceChange24h: input.priceChange24h ?? null,
    liquidity: input.liquidity ?? null,
    tags: input.tags ?? [],
  };
}

function getTopHoldingName(solValue: number | null, assets: AssetBalance[]): string | undefined {
  const pricedAsset = assets
    .filter((asset) => typeof asset.usdValue === "number")
    .sort((left, right) => (right.usdValue ?? 0) - (left.usdValue ?? 0))[0];

  if (!pricedAsset) {
    return solValue && solValue > 0 ? "SOL" : undefined;
  }

  if (solValue && solValue > (pricedAsset.usdValue ?? 0)) {
    return "SOL";
  }

  return pricedAsset.name;
}

function buildWalletMetrics(
  solUsdValue: number | null,
  assets: AssetBalance[],
  activityPreview: ActivityItem[],
): WalletMetrics {
  const assetUsdValue = assets.reduce(
    (sum, asset) => sum + (asset.usdValue ?? 0),
    0,
  );
  const stablecoinUsdValue = assets.reduce((sum, asset) => {
    if (!asset.usdValue || !STABLECOIN_SYMBOLS.has(asset.symbol.toUpperCase())) {
      return sum;
    }

    return sum + asset.usdValue;
  }, 0);

  return {
    portfolioUsdValue:
      solUsdValue || assetUsdValue ? (solUsdValue ?? 0) + assetUsdValue : null,
    pricedAssetsCount: assets.filter((asset) => typeof asset.usdValue === "number")
      .length,
    totalAssetCount: assets.length + (solUsdValue !== null ? 1 : 0),
    stablecoinUsdValue: stablecoinUsdValue || null,
    recentSwapCount: activityPreview.filter((activity) => activity.kind === "swap")
      .length,
    recentReceiveCount: activityPreview.filter(
      (activity) => activity.kind === "received",
    ).length,
    recentSendCount: activityPreview.filter((activity) => activity.kind === "sent")
      .length,
    topHoldingName: getTopHoldingName(solUsdValue, assets),
  };
}

async function getRpcFallbackSummary(
  address: string,
  network: WalletNetwork,
  activityPreview: ActivityItem[],
  logContext?: AssistantLogContext,
): Promise<WalletSummary> {
  logAssistantEvent(
    "wallet-summary",
    "rpc-fallback:start",
    { address, network },
    logContext,
  );
  const owner = new PublicKey(address);
  const connection = getSolanaConnection(network);
  const [lamports, tokenAccounts] = await Promise.all([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, {
      programId: SPL_TOKEN_PROGRAM_ID,
    }),
  ]);

  const assets = tokenAccounts.value
    .map(({ account }) => {
      const parsedInfo = account.data.parsed.info;
      const mint = parsedInfo.mint as string;
      const tokenAmount = parsedInfo.tokenAmount;
      const uiAmount = Number(
        tokenAmount.uiAmountString ?? tokenAmount.uiAmount ?? 0,
      );

      if (!uiAmount) {
        return null;
      }

      return buildAssetBalance({
        mint,
        symbol: mint.slice(0, 4).toUpperCase(),
        name: `Token ${mint.slice(0, 4)}`,
        rawAmount: tokenAmount.amount as string,
        uiAmount,
        decimals: tokenAmount.decimals as number,
      });
    })
    .filter((asset): asset is AssetBalance => Boolean(asset));

  const solUiAmount = lamports / 1_000_000_000;
  const metrics = buildWalletMetrics(null, assets, activityPreview);

  const summary = {
    address,
    network,
    solBalance: {
      rawLamports: String(lamports),
      uiAmount: solUiAmount,
      formattedAmount: formatSol(lamports),
      usdPrice: null,
      usdValue: null,
    },
    assets,
    activityPreview,
    metrics,
  };

  logAssistantEvent(
    "wallet-summary",
    "rpc-fallback:success",
    { address, assetCount: summary.assets.length },
    logContext,
  );

  return summary;
}

export async function getWalletSummary(
  address: string,
  network: WalletNetwork,
  logContext?: AssistantLogContext,
): Promise<WalletSummary> {
  logAssistantEvent(
    "wallet-summary",
    "start",
    { address, network },
    logContext,
  );
  const activityPreview = await getWalletActivity(address, network, 8, logContext);

  if (!isHeliusConfigured()) {
    return getRpcFallbackSummary(address, network, activityPreview, logContext);
  }

  try {
    const heliusSnapshot = await getHeliusAssetsByOwner(address, network, logContext);
    const fungibleAssets = heliusSnapshot.items.filter((asset) =>
      ["FungibleToken", "FungibleAsset"].includes(asset.interface ?? ""),
    );

    const jupiterPrices = isJupiterConfigured()
      ? await getJupiterPrices(
          [SOL_MINT, ...fungibleAssets.map((asset) => asset.id)],
          logContext,
        )
      : {};

    const assets = fungibleAssets
      .map((asset) => {
        const tokenInfo = asset.token_info;
        const decimals = tokenInfo?.decimals ?? 0;
        const rawBalance = tokenInfo?.balance ?? 0;
        const uiAmount =
          decimals > 0 ? rawBalance / Math.pow(10, decimals) : rawBalance;
        const priceFromHelius = tokenInfo?.price_info?.price_per_token;
        const totalPriceFromHelius = tokenInfo?.price_info?.total_price;
        const priceFromJupiter = jupiterPrices[asset.id]?.usdPrice;
        const resolvedPrice = priceFromJupiter ?? priceFromHelius ?? null;
        const resolvedUsdValue =
          totalPriceFromHelius ??
          (resolvedPrice !== null ? resolvedPrice * uiAmount : null);
        const logoUrl =
          asset.content?.links?.image ||
          asset.content?.files?.[0]?.cdn_uri ||
          asset.content?.files?.[0]?.uri;

        return buildAssetBalance({
          mint: asset.id,
          symbol:
            asset.content?.metadata?.symbol || tokenInfo?.symbol || asset.id.slice(0, 4),
          name:
            asset.content?.metadata?.name ||
            tokenInfo?.symbol ||
            `Token ${asset.id.slice(0, 4)}`,
          rawAmount: String(rawBalance),
          uiAmount,
          decimals,
          logoUrl,
          verified: Boolean(asset.content?.metadata?.symbol),
          usdPrice: resolvedPrice,
          usdValue: resolvedUsdValue,
          priceChange24h: jupiterPrices[asset.id]?.priceChange24h ?? null,
          liquidity: jupiterPrices[asset.id]?.liquidity ?? null,
        });
      })
      .sort((left, right) => {
        const leftValue = left.usdValue ?? left.uiAmount;
        const rightValue = right.usdValue ?? right.uiAmount;

        return rightValue - leftValue;
      });

    const solLamports =
      heliusSnapshot.nativeBalance?.lamports ??
      (await getSolanaConnection(network).getBalance(new PublicKey(address)));
    const solUiAmount = solLamports / 1_000_000_000;
    const solPrice =
      jupiterPrices[SOL_MINT]?.usdPrice ??
      heliusSnapshot.nativeBalance?.price_per_sol ??
      null;
    const solUsdValue =
      jupiterPrices[SOL_MINT]?.usdPrice !== undefined
        ? jupiterPrices[SOL_MINT].usdPrice * solUiAmount
        : heliusSnapshot.nativeBalance?.total_price ?? null;
    const metrics = buildWalletMetrics(solUsdValue, assets, activityPreview);

    const summary = {
      address,
      network,
      solBalance: {
        rawLamports: String(solLamports),
        uiAmount: solUiAmount,
        formattedAmount: formatSol(solLamports),
        usdPrice: solPrice,
        usdValue: solUsdValue,
      },
      assets,
      activityPreview,
      metrics,
    };
    logAssistantEvent(
      "wallet-summary",
      "success",
      {
        address,
        assetCount: summary.assets.length,
        pricedAssetsCount: summary.metrics.pricedAssetsCount,
      },
      logContext,
    );

    return summary;
  } catch {
    logAssistantEvent(
      "wallet-summary",
      "helius-or-jupiter:fallback-to-rpc",
      { address, network },
      logContext,
    );
    return getRpcFallbackSummary(address, network, activityPreview, logContext);
  }
}
