"use client";

import { AssistantPanel } from "@/presentation/components/AssistantPanel";
import { isVoiceEnabled } from "@/core/utils/env";

export function AiView() {
  return (
    <div className="ai-page ai-page--chat-first">
      <section className="ai-page__intro ai-page__intro--compact">
        <div>
          <p className="eyebrow">AI workspace</p>
          <h2 className="ai-page__title">This is where Voillet becomes the product.</h2>
          <p className="hero-panel__copy">
            Talk to the wallet, read the live transcript, and let the assistant fetch
            balances, holdings, activity, prices, and receive details in one place.
          </p>
        </div>

        <div className="ai-page__intro-meta">
          <span className="assistant-panel__source">Transcript-first chat</span>
          <span className="assistant-panel__source">Voice + spoken replies</span>
          <span className="assistant-panel__source">Wallet-aware read actions</span>
          <span className="assistant-panel__source">
            {isVoiceEnabled() ? "Voice enabled" : "Voice disabled"}
          </span>
        </div>
      </section>

      <AssistantPanel variant="page" />
    </div>
  );
}
