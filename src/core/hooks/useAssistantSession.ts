"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { usePathname } from "next/navigation";

import { useWalletData } from "@/core/hooks/WalletDataContext";
import type { AssistantResponse } from "@/core/types/assistant";
import { isVoiceEnabled } from "@/core/utils/env";

export interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  spokenText?: string;
  action?: AssistantResponse["uiAction"];
  suggestions?: string[];
}

interface UseAssistantSessionOptions {
  initialMessage?: ChatMessage;
  cooldownMs?: number;
  voiceRepliesByDefault?: boolean;
  storageKey?: string;
}

const DEFAULT_INITIAL_MESSAGE: ChatMessage = {
  id: "intro",
  role: "assistant",
  text: "Ask about portfolio value, all wallet tokens, token prices, stablecoin exposure, recent activity, receive flows, or network status.",
  spokenText:
    "Ask about portfolio value, all wallet tokens, token prices, stablecoin exposure, recent activity, receive flows, or network status.",
  suggestions: [
    "What is my total portfolio value?",
    "List all tokens in my wallet",
    "What is my wallet address?",
    "Summarize my recent activity",
  ],
};

const DEFAULT_COOLDOWN_MS = 20_000;

function stopStreamTracks(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function getCurrentTimestamp(): number {
  return Date.now();
}

function getStoredCooldownTimestamp(storageKey: string): number {
  if (typeof window === "undefined") {
    return 0;
  }

  const storedValue = window.sessionStorage.getItem(storageKey);

  if (!storedValue) {
    return 0;
  }

  const parsedTimestamp = Number(storedValue);

  if (Number.isNaN(parsedTimestamp) || parsedTimestamp <= getCurrentTimestamp()) {
    return 0;
  }

  return parsedTimestamp;
}

async function fetchSpeechAudio(text: string): Promise<string> {
  const response = await fetch("/api/voice/speak", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: string }
      | null;

    throw new Error(payload?.error || "Voice output is currently unavailable.");
  }

  const audioBlob = await response.blob();

  return URL.createObjectURL(audioBlob);
}

async function playSpeechWithFallback(
  text: string,
  activeAudioRef: MutableRefObject<HTMLAudioElement | null>,
) {
  try {
    activeAudioRef.current?.pause();
    const audioUrl = await fetchSpeechAudio(text);
    const audio = new Audio(audioUrl);
    activeAudioRef.current = audio;
    await audio.play();
    audio.onended = () => URL.revokeObjectURL(audioUrl);
  } catch {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  }
}

export function useAssistantSession({
  initialMessage = DEFAULT_INITIAL_MESSAGE,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  voiceRepliesByDefault = false,
  storageKey = "voillet:assistant:cooldown-until",
}: UseAssistantSessionOptions = {}) {
  const pathname = usePathname();
  const { summary } = useWalletData();
  const [messages, setMessages] = useState<ChatMessage[]>([initialMessage]);
  const [input, setInput] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceRepliesEnabled, setVoiceRepliesEnabled] = useState(voiceRepliesByDefault);
  const [error, setError] = useState<string | null>(null);
  const [nextAllowedRequestAt, setNextAllowedRequestAt] = useState(() =>
    getStoredCooldownTimestamp(storageKey),
  );
  const [nowMs, setNowMs] = useState(() => getCurrentTimestamp());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (nextAllowedRequestAt <= getCurrentTimestamp()) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setNowMs(getCurrentTimestamp());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [nextAllowedRequestAt]);

  useEffect(
    () => () => {
      activeAudioRef.current?.pause();
      stopStreamTracks(streamRef.current);
    },
    [],
  );

  function pushMessage(message: ChatMessage) {
    setMessages((currentMessages) => [...currentMessages, message]);
  }

  function activateRequestCooldown() {
    const nextAllowedAt = getCurrentTimestamp() + cooldownMs;

    setNextAllowedRequestAt(nextAllowedAt);
    setNowMs(getCurrentTimestamp());

    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(storageKey, String(nextAllowedAt));
    }
  }

  const remainingCooldownSeconds = Math.max(
    0,
    Math.ceil((nextAllowedRequestAt - nowMs) / 1000),
  );
  const isCoolingDown = remainingCooldownSeconds > 0;

  async function sendPrompt(transcript: string, mode: "text" | "voice") {
    if (!transcript.trim()) {
      return;
    }

    if (isCoolingDown) {
      setError(
        `Please wait ${remainingCooldownSeconds}s before sending another AI request.`,
      );
      return;
    }

    const trimmedTranscript = transcript.trim();
    const conversationMessages = [
      ...messages
        .filter((message) => message.id !== initialMessage.id)
        .map((message) => ({
          role: message.role,
          text: message.text,
        })),
      {
        role: "user" as const,
        text: trimmedTranscript,
      },
    ];

    pushMessage({
      id: crypto.randomUUID(),
      role: "user",
      text: trimmedTranscript,
    });
    activateRequestCooldown();
    setIsBusy(true);
    setError(null);
    setInput("");

    try {
      const response = await fetch("/api/assistant/respond", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mode,
          transcript: trimmedTranscript,
          walletAddress: summary?.address,
          routeContext: pathname,
          messages: conversationMessages,
        }),
      });

      if (!response.ok) {
        throw new Error("The assistant could not answer right now.");
      }

      const payload = (await response.json()) as AssistantResponse;
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: payload.message,
        spokenText: payload.spokenText,
        action: payload.uiAction,
        suggestions: payload.suggestions,
      };

      pushMessage(assistantMessage);

      if (mode === "voice" || voiceRepliesEnabled) {
        await playSpeechWithFallback(payload.spokenText, activeAudioRef);
      }
    } catch (sendError) {
      const message =
        sendError instanceof Error
          ? sendError.message
          : "The assistant could not answer right now.";

      setError(message);
      pushMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        text: `${message} You can keep using text mode while voice services recover.`,
        spokenText: `${message} You can keep using text mode while voice services recover.`,
      });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleTranscription(
    streamRefObject: MutableRefObject<MediaStream | null>,
  ) {
    try {
      const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
      const audioFile = new File([audioBlob], "voice-input.webm", {
        type: "audio/webm",
      });
      const formData = new FormData();
      formData.append("audio", audioFile);

      const response = await fetch("/api/voice/transcribe", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;

        throw new Error(
          errorPayload?.error || "Voice transcription is unavailable. Try typing instead.",
        );
      }

      const payload = (await response.json()) as { transcript: string };
      await sendPrompt(payload.transcript, "voice");
    } catch (transcribeError) {
      const message =
        transcribeError instanceof Error
          ? transcribeError.message
          : "Voice transcription is unavailable.";

      setError(message);
      pushMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        text: `${message} The chat is still live in text mode.`,
        spokenText: `${message} The chat is still live in text mode.`,
      });
    } finally {
      chunksRef.current = [];
      stopStreamTracks(streamRefObject.current);
      streamRefObject.current = null;
    }
  }

  async function toggleRecording() {
    if (!isRecording && isCoolingDown) {
      setError(
        `Please wait ${remainingCooldownSeconds}s before recording another voice request.`,
      );
      return;
    }

    if (!isVoiceEnabled()) {
      setError("Voice mode is disabled in the current environment.");
      return;
    }

    if (!("MediaRecorder" in window) || !navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support microphone capture for Voillet.");
      return;
    }

    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      setError(null);
      chunksRef.current = [];
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        void handleTranscription(streamRef);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch {
      setError("Microphone permission was denied or unavailable.");
      stopStreamTracks(streamRef.current);
      streamRef.current = null;
    }
  }

  async function replayMessage(message?: ChatMessage) {
    if (!message?.spokenText && !message?.text) {
      return;
    }

    await playSpeechWithFallback(message.spokenText ?? message.text, activeAudioRef);
  }

  function clearError() {
    setError(null);
  }

  const latestSuggestions =
    messages
      .slice()
      .reverse()
      .find((message) => message.role === "assistant" && message.suggestions)
      ?.suggestions ?? initialMessage.suggestions;
  const latestAssistantMessage = messages
    .slice()
    .reverse()
    .find((message) => message.role === "assistant");

  return {
    clearError,
    error,
    input,
    isBusy,
    isCoolingDown,
    isRecording,
    latestAssistantMessage,
    latestSuggestions,
    messages,
    nextAllowedRequestAt,
    remainingCooldownSeconds,
    replayMessage,
    sendPrompt,
    setInput,
    setVoiceRepliesEnabled,
    toggleRecording,
    voiceRepliesEnabled,
  };
}
