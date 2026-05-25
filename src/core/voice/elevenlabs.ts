import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";

import {
  getElevenLabsSttModel,
  getElevenLabsTtsModel,
  getElevenLabsVoiceId,
} from "@/core/utils/env";

let elevenLabsClient: ElevenLabsClient | null = null;

export function isElevenLabsConfigured(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY);
}

function getElevenLabsClient(): ElevenLabsClient {
  if (!process.env.ELEVENLABS_API_KEY) {
    throw new Error("ELEVENLABS_API_KEY is not configured.");
  }

  if (!elevenLabsClient) {
    elevenLabsClient = new ElevenLabsClient({
      apiKey: process.env.ELEVENLABS_API_KEY,
    });
  }

  return elevenLabsClient;
}

function normalizeElevenLabsError(
  error: unknown,
  capability: "speech_to_text" | "text_to_speech",
): Error {
  if (!(error instanceof Error)) {
    return new Error("ElevenLabs request failed.");
  }

  if (
    error.message.includes("missing_permissions") &&
    error.message.includes(capability)
  ) {
    return new Error(
      `The ElevenLabs API key is missing the permission ${capability}. Update the key permissions in ElevenLabs and try again.`,
    );
  }

  return error;
}

export async function transcribeAudioFile(
  file: File,
  languageCode?: string,
): Promise<string> {
  try {
    const response = await getElevenLabsClient().speechToText.convert({
      file,
      languageCode,
      modelId: getElevenLabsSttModel() as never,
    });

    return response.text.trim();
  } catch (error) {
    throw normalizeElevenLabsError(error, "speech_to_text");
  }
}

export async function synthesizeSpeech(text: string): Promise<ReadableStream<Uint8Array>> {
  try {
    return await getElevenLabsClient().textToSpeech.convert(getElevenLabsVoiceId(), {
      text,
      modelId: getElevenLabsTtsModel() as never,
    });
  } catch (error) {
    throw normalizeElevenLabsError(error, "text_to_speech");
  }
}
