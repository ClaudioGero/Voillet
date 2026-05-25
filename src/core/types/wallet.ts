export type WalletNetwork = "devnet" | "mainnet-beta";

export interface SolBalance {
  rawLamports: string;
  uiAmount: number;
  formattedAmount: string;
  usdPrice?: number | null;
  usdValue?: number | null;
}

export interface AssetBalance {
  mint: string;
  symbol: string;
  name: string;
  rawAmount: string;
  uiAmount: number;
  formattedAmount: string;
  decimals: number;
  logoUrl?: string;
  isNative: boolean;
  verified?: boolean;
  usdPrice?: number | null;
  usdValue?: number | null;
  priceChange24h?: number | null;
  liquidity?: number | null;
  organicScore?: number | null;
  tags?: string[];
}

export type ActivityKind =
  | "received"
  | "sent"
  | "swap"
  | "other"
  | "unknown";

export type ActivityStatus = "confirmed" | "pending" | "failed" | "unknown";

export interface ActivityItem {
  signature: string;
  kind: ActivityKind;
  status: ActivityStatus;
  timestamp: number | null;
  amount?: string;
  symbol?: string;
  explorerUrl: string;
  description: string;
  type: string;
  source?: string;
  counterparty?: string;
}

export interface WalletMetrics {
  portfolioUsdValue: number | null;
  pricedAssetsCount: number;
  totalAssetCount: number;
  stablecoinUsdValue: number | null;
  recentSwapCount: number;
  recentReceiveCount: number;
  recentSendCount: number;
  topHoldingName?: string;
}

export interface WalletSummary {
  address: string;
  network: WalletNetwork;
  solBalance: SolBalance;
  assets: AssetBalance[];
  activityPreview: ActivityItem[];
  metrics: WalletMetrics;
}
