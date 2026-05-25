import { buildAssistantResponse } from "@/core/assistant/respond";
import { detectAssistantIntent } from "@/core/assistant/intents";
import { getWalletActivity } from "@/core/solana/activity";
import type { AssistantLogContext } from "@/core/assistant/logs";
import { logAssistantEvent } from "@/core/assistant/logs";
import type {
  AssistantConversationMessage,
  AssistantIntent,
  AssistantRequest,
  AssistantResponse,
  AssistantUiAction,
} from "@/core/types/assistant";
import type {
  ActivityItem,
  AssetBalance,
  WalletNetwork,
  WalletSummary,
} from "@/core/types/wallet";
import {
  getOpenAiApiKey,
  getOpenAiModel,
  isOpenAiConfigured,
} from "@/core/utils/env";
import { formatAddress, formatRelativeTime } from "@/core/utils/format";
import { getExplorerAddressUrl } from "@/core/utils/network";

type SupportedToolName =
  | "get_portfolio_overview"
  | "list_wallet_assets"
  | "lookup_wallet_asset"
  | "get_recent_activity"
  | "get_latest_transaction"
  | "get_stablecoin_exposure"
  | "get_receive_details"
  | "get_network_context";

interface OpenAiFunctionCall {
  type: "function_call";
  call_id: string;
  name: SupportedToolName;
  arguments: string;
}

interface OpenAiMessageOutput {
  type: "message";
  role: "assistant";
  content?: OpenAiMessageContent[];
}

type OpenAiOutputItem = OpenAiFunctionCall | OpenAiMessageOutput | { type: string };

interface OpenAiMessageContent {
  type: string;
  text?: string;
}

interface OpenAiResponse {
  id: string;
  output?: OpenAiOutputItem[];
}

interface ToolExecutionResult {
  toolName: SupportedToolName;
  output: Record<string, unknown>;
}

const STABLECOIN_SYMBOLS = new Set(["USDC", "USDT", "USDS", "USDY", "PYUSD"]);
const MAX_TOOL_ITERATIONS = 4;
const DEFAULT_TOOL_LIMIT = 8;

const TOOL_DEFINITIONS = [
  {
    type: "function",
    name: "get_portfolio_overview",
    description:
      "Get the wallet's portfolio summary, including SOL balance, total estimated USD value, top holdings, and asset counts.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "list_wallet_assets",
    description:
      "List the wallet's current token positions. Use this when the user asks what tokens or assets are in the wallet.",
    parameters: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          description: "Maximum number of assets to return, between 1 and 30.",
        },
        sort_by: {
          type: "string",
          enum: ["usd_value", "balance"],
          description: "How to sort the returned assets.",
        },
      },
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "lookup_wallet_asset",
    description:
      "Look up one wallet position by symbol, name, or mint address, including balance, price, and 24 hour change when available.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Token symbol, token name, or mint address to look up.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "get_recent_activity",
    description:
      "Get recent wallet activity, optionally filtered by transaction kind such as received, sent, or swap.",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["all", "received", "sent", "swap", "other", "unknown"],
          description: "Optional filter for transaction kind.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of activity items to return, between 1 and 20.",
        },
      },
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "get_latest_transaction",
    description: "Get the latest known wallet transaction or activity item.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "get_stablecoin_exposure",
    description:
      "Get the wallet's current exposure to tracked stablecoins such as USDC and USDT.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "get_receive_details",
    description: "Get the wallet address and receive details, including explorer link.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "get_network_context",
    description:
      "Get the active Solana network, explorer context, and wallet connection details.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
] as const;

function buildSuggestions(summary?: WalletSummary): string[] {
  const sharedSuggestions = [
    "What is my total portfolio value?",
    "List all tokens in my wallet",
    "Summarize my recent activity",
    "What is my wallet address?",
  ];

  if (!summary?.assets.length) {
    return sharedSuggestions;
  }

  return [
    sharedSuggestions[0],
    "Show every asset in my wallet",
    `What is the price of ${summary.assets[0].symbol}?`,
    "How much stablecoin exposure do I have?",
  ];
}

function buildUiAction(intent: AssistantIntent): AssistantUiAction | undefined {
  switch (intent) {
    case "recent_activity":
    case "recent_swaps":
    case "recent_receives":
    case "recent_sends":
    case "latest_transaction":
      return {
        type: "navigate",
        href: "/activity",
        label: "Open activity",
      };
    case "wallet_address":
    case "receive_help":
      return {
        type: "navigate",
        href: "/receive",
        label: "Open receive",
      };
    case "network_status":
      return {
        type: "navigate",
        href: "/settings",
        label: "Open settings",
      };
    default:
      return undefined;
  }
}

function extractTextFromResponse(response: OpenAiResponse): string {
  return (response.output ?? [])
    .flatMap((item) => {
      if (!isOpenAiMessageOutput(item)) {
        return [];
      }

      return (item.content ?? [])
        .filter(
          (contentItem): contentItem is OpenAiMessageContent & { type: "output_text"; text: string } =>
            contentItem.type === "output_text" && typeof contentItem.text === "string",
        )
        .map((contentItem) => contentItem.text);
    })
    .join("\n")
    .trim();
}

function isOpenAiMessageOutput(item: OpenAiOutputItem): item is OpenAiMessageOutput {
  return item.type === "message";
}

function sanitizeSpeechText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function clampLimit(value: unknown, fallback: number, max: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return fallback;
  }

  return Math.min(Math.max(Math.round(value), 1), max);
}

function matchAsset(query: string, summary: WalletSummary): AssetBalance | undefined {
  const normalizedQuery = query.trim().toLowerCase();

  return summary.assets.find((asset) => {
    const haystack = `${asset.symbol} ${asset.name} ${asset.mint}`.toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

function buildActivityPreviewItems(items: ActivityItem[]) {
  return items.map((item) => ({
    kind: item.kind,
    status: item.status,
    amount: item.amount ?? null,
    symbol: item.symbol ?? null,
    description: item.description,
    type: item.type,
    source: item.source ?? null,
    counterparty: item.counterparty ? formatAddress(item.counterparty, 6) : null,
    relativeTime: formatRelativeTime(item.timestamp),
    explorerUrl: item.explorerUrl,
  }));
}

function inferIntentFromTools(
  transcript: string,
  summary: WalletSummary | undefined,
  toolsUsed: SupportedToolName[],
): AssistantIntent {
  const heuristicIntent = detectAssistantIntent(transcript, summary).intent;

  if (heuristicIntent !== "unsupported") {
    return heuristicIntent;
  }

  if (!toolsUsed.length) {
    return "unsupported";
  }

  switch (toolsUsed[0]) {
    case "get_portfolio_overview":
      return "balance_overview";
    case "list_wallet_assets":
      return "portfolio_explain";
    case "lookup_wallet_asset":
      return "token_balance";
    case "get_recent_activity":
      return "recent_activity";
    case "get_latest_transaction":
      return "latest_transaction";
    case "get_stablecoin_exposure":
      return "stablecoin_exposure";
    case "get_receive_details":
      return "wallet_address";
    case "get_network_context":
      return "network_status";
    default:
      return "unsupported";
  }
}

function buildInstructions(
  request: AssistantRequest,
  summary: WalletSummary | undefined,
  network: WalletNetwork,
): string {
  return [
    "You are Voillet AI, a voice-first Solana wallet assistant.",
    "You are read-only right now. Never claim you can send transactions or sign anything.",
    "If the answer depends on wallet data, you must call one or more provided tools instead of guessing.",
    "Examples: for wallet holdings use list_wallet_assets, for a specific token use lookup_wallet_asset, for transaction history use get_recent_activity, and for the wallet address use get_receive_details.",
    "Use concise, polished answers that sound natural when spoken aloud by a TTS voice.",
    "Prefer short paragraphs, no markdown tables, no bullet lists unless the user explicitly asks for a list.",
    "If the wallet is disconnected or data is unavailable, say so plainly and tell the user what to do next.",
    `Current route: ${request.routeContext ?? "/ai"}.`,
    `Active network: ${network}.`,
    summary
      ? `Wallet connected: yes. Address: ${summary.address}.`
      : "Wallet connected: no.",
  ].join(" ");
}

function buildInputMessages(
  request: AssistantRequest,
): Array<{ role: AssistantConversationMessage["role"]; content: string }> {
  const history = request.messages?.length
    ? request.messages.slice(-10)
    : [{ role: "user" as const, text: request.transcript }];

  return history.map((message) => ({
    role: message.role,
    content: message.text,
  }));
}

async function createOpenAiResponse(
  body: Record<string, unknown>,
): Promise<OpenAiResponse> {
  const apiKey = getOpenAiApiKey();

  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;

    throw new Error(
      payload?.error?.message || "OpenAI failed to generate an assistant response.",
    );
  }

  return (await response.json()) as OpenAiResponse;
}

export async function generateAssistantResponse(
  request: AssistantRequest,
  summary: WalletSummary | undefined,
  network: WalletNetwork,
  logContext?: AssistantLogContext,
): Promise<AssistantResponse> {
  if (!isOpenAiConfigured()) {
    logAssistantEvent(
      "assistant",
      "fallback:no-openai-key",
      { walletConnected: Boolean(summary) },
      logContext,
    );
    return buildAssistantResponse(request, summary);
  }

  if (!summary && !request.walletAddress) {
    logAssistantEvent(
      "assistant",
      "fallback:no-wallet-context",
      {},
      logContext,
    );
    return buildAssistantResponse(request, summary);
  }

  const cachedSummary = summary;
  let cachedActivity: ActivityItem[] | null = null;
  const toolResults: ToolExecutionResult[] = [];
  const toolsUsed: SupportedToolName[] = [];

  async function getActivity(limit = DEFAULT_TOOL_LIMIT): Promise<ActivityItem[]> {
    if (cachedActivity && cachedActivity.length >= limit) {
      return cachedActivity.slice(0, limit);
    }

    if (!cachedSummary) {
      return [];
    }

    const freshActivity = await getWalletActivity(cachedSummary.address, network, limit);
    cachedActivity = freshActivity;

    return freshActivity;
  }

  async function executeToolCall(toolCall: OpenAiFunctionCall): Promise<ToolExecutionResult> {
    const parsedArguments = toolCall.arguments
      ? (JSON.parse(toolCall.arguments) as Record<string, unknown>)
      : {};

    logAssistantEvent(
      "assistant-tool",
      "execute:start",
      { toolName: toolCall.name, arguments: parsedArguments },
      logContext,
    );

    switch (toolCall.name) {
      case "get_portfolio_overview":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        return {
          toolName: toolCall.name,
          output: {
            address: cachedSummary.address,
            network: cachedSummary.network,
            solBalance: cachedSummary.solBalance,
            metrics: cachedSummary.metrics,
            topHoldings: cachedSummary.assets.slice(0, 5).map((asset) => ({
              symbol: asset.symbol,
              name: asset.name,
              formattedAmount: asset.formattedAmount,
              usdValue: asset.usdValue ?? null,
              usdPrice: asset.usdPrice ?? null,
            })),
          },
        };

      case "list_wallet_assets":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        return {
          toolName: toolCall.name,
          output: {
            address: cachedSummary.address,
            nativeSol: cachedSummary.solBalance,
            totalTokenPositions: cachedSummary.assets.length,
            assets: [...cachedSummary.assets]
              .sort((left, right) => {
                if (parsedArguments.sort_by === "balance") {
                  return right.uiAmount - left.uiAmount;
                }

                return (right.usdValue ?? right.uiAmount) - (left.usdValue ?? left.uiAmount);
              })
              .slice(0, clampLimit(parsedArguments.limit, 20, 30))
              .map((asset) => ({
                symbol: asset.symbol,
                name: asset.name,
                formattedAmount: asset.formattedAmount,
                usdValue: asset.usdValue ?? null,
                usdPrice: asset.usdPrice ?? null,
                priceChange24h: asset.priceChange24h ?? null,
                verified: Boolean(asset.verified),
                mint: asset.mint,
              })),
          },
        };

      case "lookup_wallet_asset":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        if (typeof parsedArguments.query !== "string" || !parsedArguments.query.trim()) {
          return {
            toolName: toolCall.name,
            output: { error: "A token query is required." },
          };
        }

        if (parsedArguments.query.trim().toLowerCase() === "sol") {
          return {
            toolName: toolCall.name,
            output: {
              match: {
                symbol: "SOL",
                name: "Solana",
                formattedAmount: cachedSummary.solBalance.formattedAmount,
                usdValue: cachedSummary.solBalance.usdValue ?? null,
                usdPrice: cachedSummary.solBalance.usdPrice ?? null,
                isNative: true,
              },
            },
          };
        }

        const matchedAsset = matchAsset(parsedArguments.query, cachedSummary);

        return {
          toolName: toolCall.name,
          output: matchedAsset
            ? {
                match: {
                  symbol: matchedAsset.symbol,
                  name: matchedAsset.name,
                  formattedAmount: matchedAsset.formattedAmount,
                  usdValue: matchedAsset.usdValue ?? null,
                  usdPrice: matchedAsset.usdPrice ?? null,
                  priceChange24h: matchedAsset.priceChange24h ?? null,
                  liquidity: matchedAsset.liquidity ?? null,
                  verified: Boolean(matchedAsset.verified),
                  mint: matchedAsset.mint,
                },
              }
            : {
                match: null,
                message: "No matching asset was found in the connected wallet.",
              },
        };

      case "get_recent_activity":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        const kindFilter =
          typeof parsedArguments.kind === "string" ? parsedArguments.kind : "all";
        const recentActivity = await getActivity(clampLimit(parsedArguments.limit, 8, 20));
        const filteredActivity =
          kindFilter === "all"
            ? recentActivity
            : recentActivity.filter((item) => item.kind === kindFilter);

        return {
          toolName: toolCall.name,
          output: {
            count: filteredActivity.length,
            items: buildActivityPreviewItems(filteredActivity),
          },
        };

      case "get_latest_transaction":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        const latestActivity = (await getActivity(1))[0] ?? cachedSummary.activityPreview[0];

        return {
          toolName: toolCall.name,
          output: latestActivity
            ? {
                latest: buildActivityPreviewItems([latestActivity])[0],
              }
            : {
                latest: null,
                message: "No recent transaction was found for this wallet.",
              },
        };

      case "get_stablecoin_exposure":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        return {
          toolName: toolCall.name,
          output: {
            stablecoinUsdValue: cachedSummary.metrics.stablecoinUsdValue,
            holdings: cachedSummary.assets
              .filter((asset) => STABLECOIN_SYMBOLS.has(asset.symbol.toUpperCase()))
              .map((asset) => ({
                symbol: asset.symbol,
                formattedAmount: asset.formattedAmount,
                usdValue: asset.usdValue ?? null,
              })),
          },
        };

      case "get_receive_details":
        if (!cachedSummary) {
          return {
            toolName: toolCall.name,
            output: { error: "No wallet is connected right now." },
          };
        }

        return {
          toolName: toolCall.name,
          output: {
            address: cachedSummary.address,
            network: cachedSummary.network,
            shortAddress: formatAddress(cachedSummary.address),
            explorerUrl: getExplorerAddressUrl(cachedSummary.address, cachedSummary.network),
          },
        };

      case "get_network_context":
        return {
          toolName: toolCall.name,
          output: {
            network,
            walletConnected: Boolean(cachedSummary),
            address: cachedSummary?.address ?? null,
          },
        };

      default:
        return {
          toolName: toolCall.name,
          output: { error: `Unsupported tool call: ${toolCall.name}` },
        };
    }
  }

  try {
    logAssistantEvent(
      "assistant-openai",
      "request:start",
      {
        model: getOpenAiModel(),
        routeContext: request.routeContext ?? "/ai",
        walletConnected: Boolean(cachedSummary),
      },
      logContext,
    );
    let response = await createOpenAiResponse({
      model: getOpenAiModel(),
      instructions: buildInstructions(request, cachedSummary, network),
      input: buildInputMessages(request),
      tools: TOOL_DEFINITIONS,
      tool_choice: cachedSummary ? "required" : "auto",
      parallel_tool_calls: false,
      max_output_tokens: 700,
    });

    for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration += 1) {
      const functionCalls = (response.output ?? []).filter(
        (item): item is OpenAiFunctionCall => item.type === "function_call",
      );

      if (!functionCalls.length) {
        break;
      }

      logAssistantEvent(
        "assistant-openai",
        "request:tool-calls",
        {
          iteration,
          toolNames: functionCalls.map((toolCall) => toolCall.name),
        },
        logContext,
      );

      const toolOutputs = await Promise.all(
        functionCalls.map(async (toolCall) => {
          const result = await executeToolCall(toolCall);

          toolsUsed.push(result.toolName);
          toolResults.push(result);
          logAssistantEvent(
            "assistant-tool",
            "execute:success",
            {
              toolName: result.toolName,
              outputKeys: Object.keys(result.output),
            },
            logContext,
          );

          return {
            type: "function_call_output",
            call_id: toolCall.call_id,
            output: JSON.stringify(result.output),
          };
        }),
      );

      response = await createOpenAiResponse({
        model: getOpenAiModel(),
        instructions: buildInstructions(request, cachedSummary, network),
        previous_response_id: response.id,
        input: toolOutputs,
        tools: TOOL_DEFINITIONS,
        tool_choice: "auto",
        parallel_tool_calls: false,
        max_output_tokens: 700,
      });
    }

    const outputText = extractTextFromResponse(response);

    if (!outputText) {
      logAssistantEvent(
        "assistant-openai",
        "fallback:no-output-text",
        { toolsUsed },
        logContext,
      );
      return buildAssistantResponse(request, cachedSummary);
    }

    const intent = inferIntentFromTools(request.transcript, cachedSummary, toolsUsed);
    const toolOutputMap = Object.fromEntries(
      toolResults.map((result) => [result.toolName, result.output]),
    );

    logAssistantEvent(
      "assistant-openai",
      "response:success",
      {
        toolsUsed,
        inferredIntent: intent,
        textLength: outputText.length,
      },
      logContext,
    );

    return {
      intent,
      confidence: toolsUsed.length ? 0.9 : 0.72,
      message: outputText,
      spokenText: sanitizeSpeechText(outputText),
      referencedData: {
        toolsUsed,
        toolOutputs: toolOutputMap,
      },
      uiAction: buildUiAction(intent),
      suggestions: buildSuggestions(cachedSummary),
    };
  } catch (error) {
    logAssistantEvent(
      "assistant-openai",
      "fallback:error",
      {
        message: error instanceof Error ? error.message : "Unknown OpenAI error.",
      },
      logContext,
    );
    return buildAssistantResponse(request, cachedSummary);
  }
}
