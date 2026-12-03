export const MODEL_CATEGORIES = [
  "Chat",
  "Tool Calling",
  "Image",
  "Vision/OCR",
  "TTS",
  "STT",
  "Video",
  "Code",
  "Office",
] as const;

export type ModelCategory = (typeof MODEL_CATEGORIES)[number];

export const PUCHO_TIERS = [
  "Pucho Lite",
  "Pucho Pro",
  "Pucho Max",
  "Pucho Office",
] as const;

export type PuchoTier = (typeof PUCHO_TIERS)[number];

interface CategorizeInput {
  id: string;
  name: string;
  description?: string | null;
  modality?: string | null;
  inputModalities?: string[] | null;
  outputModalities?: string[] | null;
  supportedParameters?: string[] | null;
}

/**
 * Classifies a live model into one of the 9 product categories
 * using provider metadata, modalities, and supported parameters.
 */
export function categorizeModel(input: CategorizeInput): ModelCategory {
  const idLower = input.id.toLowerCase();
  const nameLower = input.name.toLowerCase();
  const combined = `${idLower} ${nameLower}`;
  const outMods = input.outputModalities?.map((m) => m.toLowerCase()) ?? [];
  const inMods = input.inputModalities?.map((m) => m.toLowerCase()) ?? [];
  const params = input.supportedParameters?.map((p) => p.toLowerCase()) ?? [];
  const modality = (input.modality ?? "").toLowerCase();

  if (
    outMods.includes("video") ||
    combined.includes("sora") ||
    combined.includes("veo") ||
    combined.includes("video")
  ) {
    return "Video";
  }

  if (
    combined.includes("whisper") ||
    combined.includes("transcribe") ||
    combined.includes("stt")
  ) {
    return "STT";
  }

  if (
    combined.includes("tts") ||
    combined.includes("speech") ||
    combined.includes("audio") ||
    (outMods.includes("audio") && !inMods.includes("text"))
  ) {
    return "TTS";
  }

  if (
    outMods.includes("image") ||
    modality.includes("->image") ||
    combined.includes("image") ||
    combined.includes("seedream") ||
    combined.includes("flux") ||
    combined.includes("dall-e") ||
    combined.includes("imagen")
  ) {
    return "Image";
  }

  if (
    combined.includes("coder") ||
    combined.includes("codex") ||
    combined.includes("devstral") ||
    combined.includes("codestral") ||
    combined.includes("-code")
  ) {
    return "Code";
  }

  if (
    inMods.includes("image") ||
    modality.includes("image->") ||
    modality.includes("+image") ||
    combined.includes("vision") ||
    combined.includes("ocr") ||
    combined.includes("-vl")
  ) {
    return "Vision/OCR";
  }

  if (params.includes("tools") || combined.includes("tool")) {
    return "Tool Calling";
  }

  if (combined.includes("office")) {
    return "Office";
  }

  return "Chat";
}

export function extractProvider(slug: string): string {
  const parts = slug.split("/");
  if (parts.length > 1 && parts[0]) {
    return parts[0];
  }
  const lower = slug.toLowerCase();
  if (lower.startsWith("gpt") || lower.startsWith("o1") || lower.startsWith("o3") || lower.startsWith("o4") || lower.includes("sora") || lower.includes("whisper") || lower.includes("tts")) {
    return "openai";
  }
  if (lower.includes("gemini") || lower.includes("veo") || lower.includes("imagen")) {
    return "google";
  }
  if (lower.includes("claude")) {
    return "anthropic";
  }
  return "other";
}
