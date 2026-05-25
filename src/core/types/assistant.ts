import type { WalletSummary } from "@/core/types/wallet";

export type AssistantMode = "text" | "voice";
export type AssistantConversationRole = "user" | "assistant";

export type AssistantIntent =
  | "balance_overview"
  | "portfolio_value"
  | "top_holdings"
  | "asset_count"
  | "token_balance"
  | "token_price"
  | "token_price_change"
  | "stablecoin_exposure"
  | "recent_activity"
  | "recent_swaps"
  | "recent_receives"
  | "recent_sends"
  | "latest_transaction"
  | "wallet_address"
  | "receive_help"
  | "network_status"
  | "portfolio_explain"
  | "unsupported";

export interface AssistantRequest {
  mode: AssistantMode;
  transcript: string;
  walletAddress?: string;
  routeContext?: string;
  messages?: AssistantConversationMessage[];
}

export interface AssistantConversationMessage {
  role: AssistantConversationRole;
  text: string;
}

export interface AssistantUiAction {
  type: "navigate";
  href: string;
  label: string;
}

export interface AssistantResponse {
  message: string;
  spokenText: string;
  intent: AssistantIntent;
  confidence: number;
  referencedData: Partial<WalletSummary> | Record<string, unknown>;
  uiAction?: AssistantUiAction;
  suggestions?: string[];
}
