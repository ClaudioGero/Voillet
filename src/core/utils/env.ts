import type { WalletNetwork } from "@/core/types/wallet";

const DEFAULT_NETWORK: WalletNetwork = "devnet";

export function getWalletNetwork(): WalletNetwork {
  const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK;

  if (network === "mainnet-beta" || network === "devnet") {
    return network;
  }

  return DEFAULT_NETWORK;
}

export function getRpcUrl(): string | undefined {
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() || undefined;
}

export function isVoiceEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_VOICE !== "false";
}

export function getHeliusApiKey(): string | undefined {
  return process.env.HELIUS_API_KEY?.trim() || undefined;
}

export function getJupiterApiKey(): string | undefined {
  return process.env.JUPITER_API_KEY?.trim() || undefined;
}

export function getOpenAiApiKey(): string | undefined {
  return process.env.OPENAI_API_KEY?.trim() || undefined;
}

export function isHeliusConfigured(): boolean {
  return Boolean(getHeliusApiKey());
}

export function isJupiterConfigured(): boolean {
  return Boolean(getJupiterApiKey());
}

export function isOpenAiConfigured(): boolean {
  return Boolean(getOpenAiApiKey());
}

export function getOpenAiModel(): string {
  return process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini";
}

export function getElevenLabsVoiceId(): string {
  return process.env.ELEVENLABS_VOICE_ID || "Xb7hH8MSUJpSbSDYk0k2";
}

export function getElevenLabsTtsModel(): string {
  return process.env.ELEVENLABS_TTS_MODEL || "eleven_multilingual_v2";
}

export function getElevenLabsSttModel(): string {
  return process.env.ELEVENLABS_STT_MODEL || "scribe_v1";
}
