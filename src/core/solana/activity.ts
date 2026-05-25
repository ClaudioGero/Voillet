import type {
  ConfirmedSignatureInfo,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";
import { PublicKey } from "@solana/web3.js";

import type { AssistantLogContext } from "@/core/assistant/logs";
import { logAssistantEvent } from "@/core/assistant/logs";
import { getHeliusEnhancedTransactions } from "@/core/services/helius";
import type {
  ActivityItem,
  ActivityKind,
  ActivityStatus,
  WalletNetwork,
} from "@/core/types/wallet";
import { isHeliusConfigured } from "@/core/utils/env";
import {
  formatSignedSol,
  formatTokenAmount,
} from "@/core/utils/format";
import { getExplorerTransactionUrl } from "@/core/utils/network";
import { getSolanaConnection } from "@/core/solana/connection";

interface HeliusEnhancedTransaction {
  description?: string;
  type?: string;
  source?: string;
  signature: string;
  timestamp?: number;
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

function classifyHeliusKind(
  transactionType: string | undefined,
  nativeTransfers: HeliusEnhancedTransaction["nativeTransfers"],
  ownerAddress: string,
): ActivityKind {
  const normalizedType = transactionType?.toUpperCase() ?? "";

  if (normalizedType.includes("SWAP")) {
    return "swap";
  }

  const incomingTransfer = nativeTransfers?.find(
    (transfer) => transfer.toUserAccount === ownerAddress,
  );

  if (incomingTransfer?.amount) {
    return "received";
  }

  const outgoingTransfer = nativeTransfers?.find(
    (transfer) => transfer.fromUserAccount === ownerAddress,
  );

  if (outgoingTransfer?.amount) {
    return "sent";
  }

  return "other";
}

function buildHeliusAmount(
  transaction: HeliusEnhancedTransaction,
  ownerAddress: string,
): { amount?: string; symbol?: string; counterparty?: string } {
  const incomingNativeTransfer = transaction.nativeTransfers?.find(
    (transfer) => transfer.toUserAccount === ownerAddress && transfer.amount,
  );

  if (incomingNativeTransfer?.amount) {
    return {
      amount: formatSignedSol(incomingNativeTransfer.amount),
      symbol: "SOL",
      counterparty: incomingNativeTransfer.fromUserAccount,
    };
  }

  const outgoingNativeTransfer = transaction.nativeTransfers?.find(
    (transfer) => transfer.fromUserAccount === ownerAddress && transfer.amount,
  );

  if (outgoingNativeTransfer?.amount) {
    return {
      amount: formatSignedSol(-outgoingNativeTransfer.amount),
      symbol: "SOL",
      counterparty: outgoingNativeTransfer.toUserAccount,
    };
  }

  const incomingTokenTransfer = transaction.tokenTransfers?.find(
    (transfer) => transfer.toUserAccount === ownerAddress && transfer.tokenAmount,
  );

  if (incomingTokenTransfer?.tokenAmount) {
    return {
      amount: `+${formatTokenAmount(incomingTokenTransfer.tokenAmount)} ${
        incomingTokenTransfer.symbol ?? "token"
      }`,
      symbol: incomingTokenTransfer.symbol,
      counterparty: incomingTokenTransfer.fromUserAccount,
    };
  }

  const outgoingTokenTransfer = transaction.tokenTransfers?.find(
    (transfer) => transfer.fromUserAccount === ownerAddress && transfer.tokenAmount,
  );

  if (outgoingTokenTransfer?.tokenAmount) {
    return {
      amount: `-${formatTokenAmount(outgoingTokenTransfer.tokenAmount)} ${
        outgoingTokenTransfer.symbol ?? "token"
      }`,
      symbol: outgoingTokenTransfer.symbol,
      counterparty: outgoingTokenTransfer.toUserAccount,
    };
  }

  return {};
}

function normalizeHeliusActivityItem(
  transaction: HeliusEnhancedTransaction,
  ownerAddress: string,
  network: WalletNetwork,
): ActivityItem {
  const kind = classifyHeliusKind(
    transaction.type,
    transaction.nativeTransfers,
    ownerAddress,
  );
  const transferInfo = buildHeliusAmount(transaction, ownerAddress);

  return {
    signature: transaction.signature,
    kind,
    status: "confirmed",
    timestamp: transaction.timestamp ?? null,
    amount: transferInfo.amount,
    symbol: transferInfo.symbol,
    explorerUrl: getExplorerTransactionUrl(transaction.signature, network),
    description: transaction.description || "Parsed Solana activity",
    type: transaction.type || "UNKNOWN",
    source: transaction.source,
    counterparty: transferInfo.counterparty,
  };
}

export function deriveActivityStatus(
  confirmationStatus: ConfirmedSignatureInfo["confirmationStatus"],
  hasError: boolean,
): ActivityStatus {
  if (hasError) {
    return "failed";
  }

  if (confirmationStatus === "confirmed" || confirmationStatus === "finalized") {
    return "confirmed";
  }

  if (confirmationStatus === "processed") {
    return "pending";
  }

  return "unknown";
}

export function deriveActivityKind(
  lamportDelta: number,
  status: ActivityStatus,
): ActivityKind {
  if (lamportDelta > 0) {
    return "received";
  }

  if (lamportDelta < 0) {
    return "sent";
  }

  if (status === "pending" || status === "unknown") {
    return "unknown";
  }

  return "other";
}

function extractAccountKey(accountKey: unknown): string {
  if (typeof accountKey === "string") {
    return accountKey;
  }

  if (
    typeof accountKey === "object" &&
    accountKey !== null &&
    "pubkey" in accountKey &&
    accountKey.pubkey instanceof PublicKey
  ) {
    return accountKey.pubkey.toBase58();
  }

  if (accountKey instanceof PublicKey) {
    return accountKey.toBase58();
  }

  return "";
}

function getLamportDelta(
  parsedTransaction: ParsedTransactionWithMeta | null,
  ownerAddress: string,
): number {
  if (!parsedTransaction?.meta) {
    return 0;
  }

  const ownerIndex = parsedTransaction.transaction.message.accountKeys.findIndex(
    (accountKey) => extractAccountKey(accountKey) === ownerAddress,
  );

  if (ownerIndex < 0) {
    return 0;
  }

  const preBalance = parsedTransaction.meta.preBalances[ownerIndex] ?? 0;
  const postBalance = parsedTransaction.meta.postBalances[ownerIndex] ?? 0;

  return postBalance - preBalance;
}

export function normalizeActivityItem(
  signatureInfo: ConfirmedSignatureInfo,
  parsedTransaction: ParsedTransactionWithMeta | null,
  ownerAddress: string,
  network: WalletNetwork,
): ActivityItem {
  const status = deriveActivityStatus(
    signatureInfo.confirmationStatus,
    Boolean(parsedTransaction?.meta?.err),
  );
  const lamportDelta = getLamportDelta(parsedTransaction, ownerAddress);
  const kind = deriveActivityKind(lamportDelta, status);

  return {
    signature: signatureInfo.signature,
    kind,
    status,
    timestamp: signatureInfo.blockTime ?? null,
    amount: lamportDelta ? formatSignedSol(lamportDelta) : undefined,
    symbol: lamportDelta ? "SOL" : undefined,
    explorerUrl: getExplorerTransactionUrl(signatureInfo.signature, network),
    description: "Solana transaction",
    type: kind.toUpperCase(),
  };
}

async function getRpcActivity(
  address: string,
  network: WalletNetwork,
  limit = 12,
  logContext?: AssistantLogContext,
): Promise<ActivityItem[]> {
  logAssistantEvent(
    "solana-activity",
    "rpc:start",
    { address, network, limit },
    logContext,
  );
  const owner = new PublicKey(address);
  const connection = getSolanaConnection(network);
  const signatures = await connection.getSignaturesForAddress(owner, { limit });

  if (!signatures.length) {
    return [];
  }

  const parsedTransactions = await connection.getParsedTransactions(
    signatures.map((signatureInfo) => signatureInfo.signature),
    {
      maxSupportedTransactionVersion: 0,
    },
  );

  const normalized = signatures.map((signatureInfo, index) =>
    normalizeActivityItem(
      signatureInfo,
      parsedTransactions[index] ?? null,
      address,
      network,
    ),
  );

  logAssistantEvent(
    "solana-activity",
    "rpc:success",
    { address, count: normalized.length },
    logContext,
  );

  return normalized;
}

export async function getWalletActivity(
  address: string,
  network: WalletNetwork,
  limit = 12,
  logContext?: AssistantLogContext,
): Promise<ActivityItem[]> {
  if (isHeliusConfigured()) {
    try {
      logAssistantEvent(
        "solana-activity",
        "source:helius",
        { address, network, limit },
        logContext,
      );
      const transactions = await getHeliusEnhancedTransactions(
        address,
        network,
        limit,
        logContext,
      );

      return transactions.map((transaction) =>
        normalizeHeliusActivityItem(transaction, address, network),
      );
    } catch {
      logAssistantEvent(
        "solana-activity",
        "helius:fallback-to-rpc",
        { address, network, limit },
        logContext,
      );
      return getRpcActivity(address, network, limit, logContext);
    }
  }

  return getRpcActivity(address, network, limit, logContext);
}
