"use client";

import { type FormEvent } from "react";
import clsx from "clsx";
import { useRouter } from "next/navigation";

import type { AssistantResponse } from "@/core/types/assistant";
import { useAssistantSession } from "@/core/hooks/useAssistantSession";

interface AssistantPanelProps {
  onRequestNavigate?: () => void;
  variant?: "sidebar" | "page";
}

export function AssistantPanel({
  onRequestNavigate,
  variant = "sidebar",
}: AssistantPanelProps) {
  const router = useRouter();
  const {
    clearError,
    error,
    input,
    isBusy,
    isCoolingDown,
    isRecording,
    latestSuggestions,
    messages,
    remainingCooldownSeconds,
    replayMessage,
    sendPrompt,
    setInput,
    setVoiceRepliesEnabled,
    toggleRecording,
    voiceRepliesEnabled,
  } = useAssistantSession({
    storageKey: variant === "page"
      ? "voillet:assistant:cooldown-until:page"
      : "voillet:assistant:cooldown-until:sidebar",
    voiceRepliesByDefault: variant === "page",
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendPrompt(input, "text");
  }

  function handleActionClick(action: AssistantResponse["uiAction"]) {
    if (!action) {
      return;
    }

    router.push(action.href);
    onRequestNavigate?.();
  }

  return (
    <section
      className={clsx("assistant-panel", {
        "assistant-panel--page": variant === "page",
      })}
    >
      <div className="assistant-panel__header">
        <div>
          <p className="eyebrow">AI assistant</p>
          <h2 className="panel-title">
            {variant === "page" ? "Voillet AI workspace" : "Voillet guide"}
          </h2>
        </div>

        <div className="assistant-panel__header-actions">
          {variant === "page" ? (
            <button
              type="button"
              className={clsx("pill pill--button", {
                "pill--voice": voiceRepliesEnabled,
              })}
              onClick={() => setVoiceRepliesEnabled((currentState) => !currentState)}
            >
              {voiceRepliesEnabled ? "Voice replies on" : "Voice replies off"}
            </button>
          ) : null}

          <span className={`pill ${isRecording ? "pill--voice" : "pill--network"}`}>
            {isRecording ? "listening" : "read-only"}
          </span>
        </div>
      </div>

      {variant === "page" ? (
        <div className="assistant-panel__toolbar">
          <span className="assistant-panel__source">Wallet-aware read tools</span>
          <span className="assistant-panel__source">OpenAI tool routing</span>
          <span className="assistant-panel__source">Helius holdings & activity</span>
          <span className="assistant-panel__source">Jupiter pricing</span>
        </div>
      ) : null}

      <div className="assistant-panel__messages">
        {messages.map((message) => (
          <article
            key={message.id}
            className={`chat-bubble chat-bubble--${message.role}`}
          >
            <p>{message.text}</p>

            <div className="chat-bubble__actions">
              {message.role === "assistant" && message.spokenText ? (
                <button
                  type="button"
                  className="text-link text-link--button"
                  onClick={() => void replayMessage(message)}
                >
                  Play voice
                </button>
              ) : null}

              {message.action ? (
                <button
                  type="button"
                  className="text-link text-link--button"
                  onClick={() => handleActionClick(message.action)}
                >
                  {message.action.label}
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {latestSuggestions?.length ? (
        <div className="assistant-panel__suggestions">
          {latestSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="assistant-chip"
              onClick={() => {
                setInput(suggestion);
                clearError();
              }}
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="inline-error">{error}</p> : null}
      {isCoolingDown ? (
        <p className="support-copy">
          Next AI request available in {remainingCooldownSeconds}s.
        </p>
      ) : null}

      <form className="assistant-panel__composer" onSubmit={handleSubmit}>
        <textarea
          className="input-shell input-shell--textarea"
          rows={variant === "page" ? 4 : 3}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about all wallet tokens, prices, portfolio value, activity, receive address, or network..."
        />

        <div className="assistant-panel__actions">
          <button
            type="button"
            className={`button-secondary ${isRecording ? "button-secondary--active" : ""}`}
            onClick={() => void toggleRecording()}
            disabled={isBusy || (!isRecording && isCoolingDown)}
          >
            {isRecording ? "Stop mic" : "Use mic"}
          </button>

          <button
            type="submit"
            className="button-primary"
            disabled={isBusy || isCoolingDown || !input.trim()}
          >
            {isBusy
              ? "Thinking..."
              : isCoolingDown
                ? `Wait ${remainingCooldownSeconds}s`
                : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
}
