"use client";

import clsx from "clsx";
import Link from "next/link";

import { useAssistantSession } from "@/core/hooks/useAssistantSession";
import { useWalletData } from "@/core/hooks/WalletDataContext";
import { isVoiceEnabled } from "@/core/utils/env";
import { formatAddress } from "@/core/utils/format";

const VOICE_CARD_INTRO = {
  id: "voice-card-intro",
  role: "assistant" as const,
  text: "Voice mode is ready for wallet reads.",
  spokenText: "Voice mode is ready for wallet reads.",
  suggestions: [
    "What is my portfolio value?",
    "List all tokens in my wallet",
    "Summarize my recent transactions",
  ],
};

function getVoiceCardStatusLabel(
  isRecording: boolean,
  isBusy: boolean,
  isCoolingDown: boolean,
  remainingCooldownSeconds: number,
) {
  if (isRecording) {
    return "Listening now";
  }

  if (isBusy) {
    return "Thinking and answering";
  }

  if (isCoolingDown) {
    return `Cooling down · ${remainingCooldownSeconds}s`;
  }

  return "Tap to start voice mode";
}

export function VoiceAssistantCard() {
  const { isConnected, summary } = useWalletData();
  const {
    error,
    isBusy,
    isCoolingDown,
    isRecording,
    latestSuggestions,
    remainingCooldownSeconds,
    toggleRecording,
  } = useAssistantSession({
    initialMessage: VOICE_CARD_INTRO,
    storageKey: "voillet:assistant:cooldown-until:dashboard-voice",
    voiceRepliesByDefault: true,
  });

  const statusLabel = getVoiceCardStatusLabel(
    isRecording,
    isBusy,
    isCoolingDown,
    remainingCooldownSeconds,
  );
  const statusCopy = !isConnected
    ? "Connect a wallet first to let Voillet answer with live balances and onchain activity."
    : isRecording
      ? "Speak naturally. Voillet will transcribe, route the request, fetch the wallet data, and answer back by voice."
      : isBusy
        ? "Voillet is interpreting your request, selecting the right read tool, and preparing a spoken reply."
        : "This dashboard card stays voice-only. Use the full AI workspace if you want the full text conversation.";

  return (
    <section
      className={clsx("panel-card", "voice-command-card", {
        "voice-command-card--live": isRecording || isBusy,
      })}
    >
      <div className="panel-card__header voice-command-card__header">
        <div>
          <p className="eyebrow">Voice mode</p>
          <h2 className="panel-title">Hold a spoken conversation with your wallet.</h2>
        </div>

        <span className={clsx("pill", isRecording || isBusy ? "pill--voice" : "pill--network")}>
          {statusLabel}
        </span>
      </div>

      <button
        type="button"
        className={clsx("voice-command-card__orb", {
          "voice-command-card__orb--active": isRecording || isBusy,
        })}
        onClick={() => void toggleRecording()}
        disabled={!isVoiceEnabled() || !isConnected || isBusy}
      >
        <span className="voice-command-card__orb-shell">
          <span className="voice-command-card__orb-core">
            {isRecording ? "Stop" : isBusy ? "Working" : "Speak"}
          </span>
        </span>
      </button>

      <p className="voice-command-card__copy">{statusCopy}</p>

      <div className="voice-command-card__meta">
        <div className="voice-command-card__meta-block">
          <span className="voice-command-card__meta-label">Wallet</span>
          <strong>{summary ? formatAddress(summary.address) : "Not connected"}</strong>
        </div>
        <div className="voice-command-card__meta-block">
          <span className="voice-command-card__meta-label">Voice pipeline</span>
          <strong>{isVoiceEnabled() ? "ElevenLabs live" : "Waiting for env"}</strong>
        </div>
      </div>

      <div className="voice-command-card__prompt-strip">
        {(latestSuggestions ?? VOICE_CARD_INTRO.suggestions ?? []).slice(0, 3).map((suggestion) => (
          <span key={suggestion} className="voice-command-card__prompt">
            {suggestion}
          </span>
        ))}
      </div>

      {error ? <p className="inline-error">{error}</p> : null}

      <div className="voice-command-card__footer">
        <span className="support-copy">
          {isCoolingDown
            ? `Next voice request available in ${remainingCooldownSeconds}s.`
            : "Voice answers play back automatically on this card."}
        </span>
        <Link href="/ai" className="text-link">
          Open full AI chat
        </Link>
      </div>
    </section>
  );
}
