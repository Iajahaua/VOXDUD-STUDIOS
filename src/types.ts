export type AppTab = "live" | "video" | "log";

export type AudioSourceMode = "microphone" | "screen" | "video";

export type SubtitleLanguageMode = "hinglish" | "hindi" | "english";

export type SubtitleSize = "sm" | "md" | "lg" | "xl";

export type SubtitleTheme = "cinema" | "translucent" | "yellow";

export interface SubtitleStyleConfig {
  size: SubtitleSize;
  theme: SubtitleTheme;
  showOriginal: boolean;
  bottomOffsetPx: number;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  originalText: string;
  hinglishText: string;
  speaker?: string;
}

export interface LiveSubtitleEntry {
  id: string;
  timestamp: string;
  originalText: string;
  hinglishText: string;
}

export interface LoadedVideoMedia {
  url: string;
  name: string;
  type: "video" | "audio";
  mimeType: string;
  durationSec: number;
  blob: Blob;
  sceneLabel?: string;
}
