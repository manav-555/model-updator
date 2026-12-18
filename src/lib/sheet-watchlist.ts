export interface WatchlistEntry {
  slug: string;
  name: string;
  category: string;
  puchoTier: string | null;
  provider: string;
  openrouterId: string | null;
}

function makeSlug(category: string, name: string): string {
  const cat = category.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const mod = name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${cat}::${mod}`;
}

const RAW_WATCHLIST: Array<{
  name: string;
  category: string;
  puchoTier?: string;
  provider: string;
  openrouterId?: string;
}> = [
  // Chat
  { name: "google/gemini-2.5-flash-lite (Pucho Lite)", category: "Chat", puchoTier: "Pucho Lite", provider: "google", openrouterId: "google/gemini-2.5-flash-lite" },
  { name: "deepseek/deepseek-v4-flash (Pucho Pro)", category: "Chat", puchoTier: "Pucho Pro", provider: "deepseek", openrouterId: "deepseek/deepseek-v4-flash" },
  { name: "gpt-5.6-luna (Pucho Max)", category: "Chat", puchoTier: "Pucho Max", provider: "openai", openrouterId: "openai/gpt-5.6-luna" },
  { name: "claude opus 4.1", category: "Chat", provider: "anthropic", openrouterId: "anthropic/claude-opus-4.1" },
  { name: "claude-haiku-4.5", category: "Chat", provider: "anthropic", openrouterId: "anthropic/claude-haiku-4.5" },
  { name: "claude-sonnet-4.5", category: "Chat", provider: "anthropic", openrouterId: "anthropic/claude-sonnet-4.5" },
  { name: "deepseek-r1-0528", category: "Chat", provider: "deepseek", openrouterId: "deepseek/deepseek-r1-0528" },
  { name: "gemini-2.5-flash-lite", category: "Chat", provider: "google", openrouterId: "google/gemini-2.5-flash-lite" },
  { name: "gemini-2.5-pro", category: "Chat", provider: "google", openrouterId: "google/gemini-2.5-pro-preview" },
  { name: "gemini 3 flash preview", category: "Chat", provider: "google", openrouterId: "google/gemini-3-flash-preview" },
  { name: "gemini 3.1 pro preview", category: "Chat", provider: "google", openrouterId: "google/gemini-3.1-pro-preview" },
  { name: "glm 4.5", category: "Chat", provider: "z-ai", openrouterId: "z-ai/glm-4.5" },
  { name: "glm-4.5-air", category: "Chat", provider: "z-ai", openrouterId: "z-ai/glm-4.5-air" },
  { name: "glm-5-turbo", category: "Chat", provider: "z-ai", openrouterId: "z-ai/glm-5-turbo" },
  { name: "gpt-5.5", category: "Chat", provider: "openai", openrouterId: "openai/gpt-5.5" },
  { name: "Meta llama-4-maverick", category: "Chat", provider: "meta-llama", openrouterId: "meta-llama/llama-4-maverick" },
  { name: "minimax-m1", category: "Chat", provider: "minimax", openrouterId: "minimax/minimax-m1" },
  { name: "minimax-m2.5", category: "Chat", provider: "minimax", openrouterId: "minimax/minimax-m2.5" },
  { name: "minimax-m2.7", category: "Chat", provider: "minimax", openrouterId: "minimax/minimax-m2.7" },
  { name: "mistral-nemo", category: "Chat", provider: "mistralai", openrouterId: "mistralai/mistral-nemo" },
  { name: "mistral-small 4", category: "Chat", provider: "mistralai", openrouterId: "mistralai/mistral-small-2603" },
  { name: "open ai gpt 4o", category: "Chat", provider: "openai", openrouterId: "openai/gpt-4o" },
  { name: "open ai gpt 4o mini", category: "Chat", provider: "openai", openrouterId: "openai/gpt-4o-mini" },
  { name: "open ai gpt 5 mini", category: "Chat", provider: "openai", openrouterId: "openai/gpt-5-mini" },
  { name: "open ai gpt 5 nano", category: "Chat", provider: "openai", openrouterId: "openai/gpt-5-nano" },
  { name: "qwen/qwen 3.6 Plus", category: "Chat", provider: "qwen", openrouterId: "qwen/qwen3.6-plus" },
  { name: "qwen/qwen3.7-max", category: "Chat", provider: "qwen", openrouterId: "qwen/qwen3.7-max" },
  { name: "x-ai/grok-4.20", category: "Chat", provider: "x-ai", openrouterId: "x-ai/grok-4.20" },
  { name: "x-ai/grok-4.3", category: "Chat", provider: "x-ai", openrouterId: "x-ai/grok-4.3" },
  { name: "GPT 5.6 Luna", category: "Chat", provider: "openai", openrouterId: "openai/gpt-5.6-luna" },
  { name: "GPT 6 Astra", category: "Chat", provider: "openai", openrouterId: "openai/gpt-6-astra" },

  // Tool Calling
  { name: "openai_gpt_5_mini(Pucho Lite)", category: "Tool Calling", puchoTier: "Pucho Lite", provider: "openai", openrouterId: "openai/gpt-5-mini" },
  { name: "openai_gpt_5.1(Pucho Pro)", category: "Tool Calling", puchoTier: "Pucho Pro", provider: "openai", openrouterId: "openai/gpt-5.1" },
  { name: "openai_gpt_5.2(Pucho Max)", category: "Tool Calling", puchoTier: "Pucho Max", provider: "openai", openrouterId: "openai/gpt-5.2" },
  { name: "Deepseek V4 Pro", category: "Tool Calling", provider: "deepseek", openrouterId: "deepseek/deepseek-v4-pro" },
  { name: "Deepseek V4 Flash", category: "Tool Calling", provider: "deepseek", openrouterId: "deepseek/deepseek-v4-flash" },
  { name: "Qwen 3.7 Max", category: "Tool Calling", provider: "qwen", openrouterId: "qwen/qwen3.7-max" },

  // Image
  { name: "models/gemini-2.5-flash-image [Pucho Lite]", category: "Image", puchoTier: "Pucho Lite", provider: "google", openrouterId: "google/gemini-2.5-flash-image" },
  { name: "models/gemini-3-pro-image-preview [Pucho Pro]", category: "Image", puchoTier: "Pucho Pro", provider: "google", openrouterId: "google/gemini-3-pro-image-preview" },
  { name: "gpt-image-2 [Pucho Max]", category: "Image", puchoTier: "Pucho Max", provider: "openai" },
  { name: "Open AI GPT Image 1", category: "Image", provider: "openai" },
  { name: "Open AI GPT Image 1 mini", category: "Image", provider: "openai" },
  { name: "Gemini 2.5 Flash Image [Nano Banana]", category: "Image", provider: "google", openrouterId: "google/gemini-2.5-flash-image" },
  { name: "Gemini 3 Pro Image Preview", category: "Image", provider: "google", openrouterId: "google/gemini-3-pro-image-preview" },
  { name: "Open AI GPT Image 2", category: "Image", provider: "openai" },
  { name: "Gemini 3.1 flash Image", category: "Image", provider: "google", openrouterId: "google/gemini-3.1-flash-image-preview" },
  { name: "Gemini 3 pro Image", category: "Image", provider: "google", openrouterId: "google/gemini-3-pro-image-preview" },
  { name: "ByteDance Seed: Seedream 5.0 Pro", category: "Image", provider: "bytedance", openrouterId: "bytedance-seed/seedream-5-0-pro" },

  // Vision/OCR
  { name: "gemini/gemini-3.1-flash-lite (Pucho Lite)", category: "Vision/OCR", puchoTier: "Pucho Lite", provider: "google", openrouterId: "google/gemini-3.1-flash-lite-preview" },
  { name: "gpt-5.6-luna (Pucho Pro)", category: "Vision/OCR", puchoTier: "Pucho Pro", provider: "openai", openrouterId: "openai/gpt-5.6-luna" },
  { name: "gemini/gemini-3.8-flash (Pucho Max)", category: "Vision/OCR", puchoTier: "Pucho Max", provider: "google", openrouterId: "google/gemini-3.8-flash" },
  { name: "OpenAI GPT-4o mini", category: "Vision/OCR", provider: "openai", openrouterId: "openai/gpt-4o-mini" },
  { name: "OpenAI GPT-4.1", category: "Vision/OCR", provider: "openai", openrouterId: "openai/gpt-4.1" },
  { name: "Claude Sonnet 4.5", category: "Vision/OCR", provider: "anthropic", openrouterId: "anthropic/claude-sonnet-4.5" },
  { name: "Gemini 2.5 Pro", category: "Vision/OCR", provider: "google", openrouterId: "google/gemini-2.5-pro-preview" },
  { name: "Gemini 3.1 Flash Lite", category: "Vision/OCR", provider: "google", openrouterId: "google/gemini-3.1-flash-lite-preview" },
  { name: "Gemini 3.5 Flash", category: "Vision/OCR", provider: "google", openrouterId: "google/gemini-3.5-flash" },
  { name: "gemini-3.8-flash", category: "Vision/OCR", provider: "google", openrouterId: "google/gemini-3.8-flash" },

  // TTS
  { name: "gpt-4o-mini-tts (Pucho Lite)", category: "TTS", puchoTier: "Pucho Lite", provider: "openai" },
  { name: "tts-1 (Pucho Pro)", category: "TTS", puchoTier: "Pucho Pro", provider: "openai" },
  { name: "tts-1-hd (Pucho Max)", category: "TTS", puchoTier: "Pucho Max", provider: "openai" },
  { name: "Open ai GPT 4o Mini TTS", category: "TTS", provider: "openai" },
  { name: "Open ai TTS 1", category: "TTS", provider: "openai" },
  { name: "Open ai TTS 1 HD", category: "TTS", provider: "openai" },
  { name: "gemini-3.1-flash-tts-preview", category: "TTS", provider: "google" },
  { name: "x-ai/grok-voice-tts-1.0", category: "TTS", provider: "x-ai", openrouterId: "x-ai/grok-voice-tts-1.0" },

  // STT
  { name: "whisper-1 (Pucho Lite)", category: "STT", puchoTier: "Pucho Lite", provider: "openai" },
  { name: "gpt-4o-mini-transcribe-2025-12-15 (Pucho Pro)", category: "STT", puchoTier: "Pucho Pro", provider: "openai" },
  { name: "gpt-4o-transcribe (Pucho Max)", category: "STT", puchoTier: "Pucho Max", provider: "openai" },
  { name: "Open ai 4o-transcribe", category: "STT", provider: "openai" },
  { name: "Open ai 4o-mini transcribe", category: "STT", provider: "openai" },
  { name: "Open ai whisper 1", category: "STT", provider: "openai" },
  { name: "gpt-transcribe", category: "STT", provider: "openai" },
  { name: "fish-audio/transcribe-1", category: "STT", provider: "fish-audio" },
  { name: "openai/whisper-large-v3-turbo", category: "STT", provider: "openai" },

  // Video
  { name: "x-ai/grok-imagine-video-1.5-lite (Pucho Lite)", category: "Video", puchoTier: "Pucho Lite", provider: "x-ai", openrouterId: "x-ai/grok-imagine-video-1.5-lite" },
  { name: "x-ai/grok-imagine-video-1.5-lite (Pucho Pro)", category: "Video", puchoTier: "Pucho Pro", provider: "x-ai", openrouterId: "x-ai/grok-imagine-video-1.5-lite" },
  { name: "x-ai/grok-imagine-video-1.5-lite (Pucho Max)", category: "Video", puchoTier: "Pucho Max", provider: "x-ai", openrouterId: "x-ai/grok-imagine-video-1.5-lite" },
  { name: "Gemini Veo 3.1 preview", category: "Video", provider: "google" },
  { name: "Gemini Veo 3.1 fast preview", category: "Video", provider: "google" },
  { name: "Veo 3.1 Lite", category: "Video", provider: "google" },
  { name: "H3", category: "Video", provider: "other" },

  // Code
  { name: "deepseek/deepseek-v4-flash (Pucho Lite)", category: "Code", puchoTier: "Pucho Lite", provider: "deepseek", openrouterId: "deepseek/deepseek-v4-flash" },
  { name: "deepseek/deepseek-v4-pro (Pucho Pro)", category: "Code", puchoTier: "Pucho Pro", provider: "deepseek", openrouterId: "deepseek/deepseek-v4-pro" },
  { name: "z-ai/glm-5 (Pucho Max)", category: "Code", puchoTier: "Pucho Max", provider: "z-ai", openrouterId: "z-ai/glm-5" },
  { name: "Qwen 3 - Coder 480 B", category: "Code", provider: "qwen", openrouterId: "qwen/qwen3-coder" },
  { name: "Kimi K2.5", category: "Code", provider: "moonshotai", openrouterId: "moonshotai/kimi-k2.5" },
  { name: "GLM-5", category: "Code", provider: "z-ai", openrouterId: "z-ai/glm-5" },
  { name: "GLM 4.6", category: "Code", provider: "z-ai", openrouterId: "z-ai/glm-4.6" },
  { name: "Gemini 2.5 Flash", category: "Code", provider: "google", openrouterId: "google/gemini-2.5-flash" },
  { name: "Claude Haiku 4.5", category: "Code", provider: "anthropic", openrouterId: "anthropic/claude-haiku-4.5" },
  { name: "kimi K3", category: "Code", provider: "moonshotai", openrouterId: "moonshotai/kimi-k3" },
  { name: "Grok 4.6", category: "Code", provider: "x-ai", openrouterId: "x-ai/grok-4.6" },
  { name: "Glm 5.3 flash", category: "Code", provider: "z-ai", openrouterId: "z-ai/glm-5.3-flash" },

  // Office / Office Tool
  { name: "Minimax M3", category: "Office", provider: "minimax", openrouterId: "minimax/minimax-m3" },
  { name: "GLM 5.2", category: "Office", provider: "z-ai", openrouterId: "z-ai/glm-5.2" },
  { name: "GLM 4.6 V", category: "Office", provider: "z-ai", openrouterId: "z-ai/glm-4.6v" },
  { name: "z-ai/glm-5.3 (Pucho Office)", category: "Office", puchoTier: "Pucho Office", provider: "z-ai", openrouterId: "z-ai/glm-5.3" },
  { name: "Claude opus 4.8", category: "Office", provider: "anthropic", openrouterId: "anthropic/claude-opus-4.8" },
  { name: "GLM 5.1 (Office Tool Calling)", category: "Office", provider: "z-ai", openrouterId: "z-ai/glm-5.1" },
];

export const SHEET_WATCHLIST: WatchlistEntry[] = RAW_WATCHLIST.map((item) => ({
  slug: makeSlug(item.category, item.name),
  name: item.name,
  category: item.category,
  puchoTier: item.puchoTier ?? null,
  provider: item.provider,
  openrouterId: item.openrouterId ?? null,
}));
