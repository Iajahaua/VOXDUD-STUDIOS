import React from "react";
import { SubtitleStyleConfig } from "../types";

interface BottomSubtitleBarProps {
  hinglishText: string;
  originalText: string;
  speaker?: string;
  isLive: boolean;
  isInterim?: boolean;
  styleConfig: SubtitleStyleConfig;
  inline?: boolean; // When true, positioned at bottom of fullscreen video container instead of viewport fixed
}

export const BottomSubtitleBar: React.FC<BottomSubtitleBarProps> = ({
  hinglishText,
  originalText,
  speaker,
  isLive,
  isInterim,
  styleConfig,
  inline = false,
}) => {
  const hasContent = Boolean(hinglishText.trim() || originalText.trim());
  if (!hasContent && !isLive) return null;

  const sizeClass = {
    sm: "text-base md:text-lg",
    md: "text-lg md:text-2xl",
    lg: "text-xl md:text-3xl",
    xl: "text-2xl md:text-4xl",
  }[styleConfig.size];

  const boxThemeClass = {
    cinema: "bg-black/92 border-white/[0.12] text-white",
    translucent: "bg-[#0B0F17]/80 backdrop-blur-md border-white/[0.14] text-white",
    yellow: "bg-black/92 border-yellow-400/30 text-yellow-300",
  }[styleConfig.theme];

  const wrapperClass = inline
    ? "pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4"
    : "pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4";

  return (
    <div
      className={wrapperClass}
      style={{ bottom: `${styleConfig.bottomOffsetPx}px` }}
      aria-live="polite"
    >
      <div
        className={`max-w-4xl w-fit rounded-xl border px-6 py-3 text-center shadow-[0_12px_40px_rgba(0,0,0,0.65)] transition-opacity duration-150 ${boxThemeClass}`}
      >
        {speaker && (
          <div className="mb-0.5 text-xs font-semibold tracking-wide text-[#60A5FA]">
            {speaker}
          </div>
        )}

        <p
          className={`font-display font-semibold leading-snug tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${sizeClass} ${
            isInterim ? "opacity-90" : "opacity-100"
          }`}
        >
          {hinglishText.trim() ||
            (originalText.trim()
              ? originalText.trim()
              : "Sun raha hoon... Hinglish subtitles yahan live aayenge")}
        </p>

        {styleConfig.showOriginal && originalText.trim() && hinglishText.trim() && (
          <p className="mt-1 text-xs md:text-sm font-normal text-slate-300/90 leading-snug">
            {originalText.trim()}
          </p>
        )}
      </div>
    </div>
  );
};
