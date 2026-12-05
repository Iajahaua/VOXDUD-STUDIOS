import React from "react";
import {
  AlertTriangle,
  Film,
  Loader2,
  Mic,
  Monitor,
  PictureInPicture2,
  Radio,
  Square,
  X,
} from "lucide-react";
import {
  AudioSourceMode,
  SubtitleLanguageMode,
  SubtitleSize,
  SubtitleStyleConfig,
  SubtitleTheme,
} from "../types";

interface LiveSubtitleControlsProps {
  sourceMode: AudioSourceMode;
  onChangeSourceMode: (mode: AudioSourceMode) => void;
  languageMode: SubtitleLanguageMode;
  onChangeLanguageMode: (mode: SubtitleLanguageMode) => void;
  glossary: string;
  onChangeGlossary: (val: string) => void;
  micGain: number;
  onChangeMicGain: (val: number) => void;
  styleConfig: SubtitleStyleConfig;
  onChangeStyleConfig: (patch: Partial<SubtitleStyleConfig>) => void;
  status: "idle" | "connecting" | "live" | "error";
  error: string | null;
  inputLevel: number;
  noAudioWarning: boolean;
  hasMediaLoaded: boolean;
  isFloating: boolean;
  floatError: string | null;
  onStartLive: () => void;
  onStopLive: () => void;
  onToggleFloating: () => void;
  onDismissFloatError: () => void;
}

export const LiveSubtitleControls: React.FC<LiveSubtitleControlsProps> = ({
  sourceMode,
  onChangeSourceMode,
  languageMode,
  onChangeLanguageMode,
  glossary,
  onChangeGlossary,
  micGain,
  onChangeMicGain,
  styleConfig,
  onChangeStyleConfig,
  status,
  error,
  inputLevel,
  noAudioWarning,
  hasMediaLoaded,
  isFloating,
  floatError,
  onStartLive,
  onStopLive,
  onToggleFloating,
  onDismissFloatError,
}) => {
  const isLive = status === "live";
  const isConnecting = status === "connecting";

  return (
    <aside className="rounded-xl border border-white/[0.08] bg-[#121826] overflow-hidden">
      <div className="border-b border-white/[0.08] px-5 py-4">
        <h2 className="font-display text-base font-semibold text-white">
          Live Hinglish Subtitle Engine
        </h2>
        <p className="mt-1 text-xs text-slate-400 leading-relaxed">
          Pure real-time Hinglish subtitles synced directly to spoken English, Hindi, or foreign dialogue.
        </p>
      </div>

      <div className="flex flex-col gap-5 p-5">
        {/* Audio Source Selector */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-2">
            Listen To
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0F17] p-1 border border-white/[0.06]">
            {[
              { id: "screen" as const, label: "Tab / Screen", icon: Monitor },
              { id: "microphone" as const, label: "Device Mic", icon: Mic },
              { id: "video" as const, label: "Loaded Video", icon: Film },
            ].map((item) => {
              const Icon = item.icon;
              const active = sourceMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isLive || isConnecting}
                  onClick={() => onChangeSourceMode(item.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                    active
                      ? "bg-[#1E293B] text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400 leading-relaxed">
            {sourceMode === "screen"
              ? "Best for another browser tab (YouTube, Netflix, Prime): select that tab and turn ON 'Share tab audio'."
              : sourceMode === "microphone"
              ? "Listens to speakers or TV out loud (works without headphones; keep speaker volume audible)."
              : hasMediaLoaded
              ? "Generates instant Hinglish subtitles directly from your loaded movie file."
              : "Load a video file or click 'Test English Movie Clip' on the left first."}
          </p>
        </div>

        {/* Mic Volume Boost Slider when using Device Mic */}
        {sourceMode === "microphone" && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-300 font-medium">Mic Pickup Boost</span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {micGain.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              step={0.2}
              value={micGain}
              onChange={(e) => onChangeMicGain(Number(e.target.value))}
              aria-label="Microphone pickup volume boost"
              className="studio-slider w-full"
            />
          </div>
        )}

        {/* Subtitle Language / Script */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-2">
            Subtitle Script
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0F17] p-1 border border-white/[0.06]">
            {(
              [
                { id: "hinglish", label: "Hinglish" },
                { id: "hindi", label: "Hindi" },
                { id: "english", label: "English" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeLanguageMode(opt.id)}
                className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  languageMode === opt.id
                    ? "bg-[#3B82F6] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Start / Stop Button */}
        {!isLive ? (
          <button
            type="button"
            disabled={isConnecting || (sourceMode === "video" && !hasMediaLoaded)}
            onClick={onStartLive}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-3 text-sm font-semibold text-white hover:bg-[#2563EB] transition-colors disabled:opacity-45 whitespace-nowrap"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Connecting Live Stream...
              </>
            ) : (
              <>
                <Radio className="h-4 w-4" aria-hidden="true" />
                Start Live Hinglish Subtitles
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopLive}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap"
          >
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            Stop Live Subtitles
          </button>
        )}

        {/* Live Input Audio Meter (strictly while streaming) */}
        {isLive && (
          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Live Audio Signal</span>
                <span className="font-mono tabular-nums">{Math.round(inputLevel * 100)}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${
                    noAudioWarning ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                  style={{ transform: `scaleX(${Math.max(0.03, inputLevel)})` }}
                />
              </div>
            </div>

            {noAudioWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {sourceMode === "screen"
                    ? "No audio signal arriving from that tab — make sure the video is unmuted, playing, and 'Share tab audio' was checked."
                    : sourceMode === "microphone"
                    ? "No speech detected on your mic — raise speaker volume, increase Mic Pickup Boost, or unplug headphones."
                    : "Video is paused or muted — press Play to generate live Hinglish subtitles."}
                </span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
            {error}
          </div>
        )}

        {/* Always-On-Top Floating Bar Section (Essential for watching in another browser tab) */}
        <div className="border-t border-white/[0.08] pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Watching in Another Tab?
            </span>
            <span className="text-[11px] text-slate-400">Always on top</span>
          </div>
          <ol className="text-[11px] text-slate-400 leading-relaxed space-y-1 list-decimal list-inside">
            <li>
              Pick <span className="text-slate-200 font-medium">Tab / Screen</span> (turn ON{" "}
              <span className="text-slate-200 font-medium">Share tab audio</span>) or{" "}
              <span className="text-slate-200 font-medium">Device Mic</span> and click Start.
            </li>
            <li>
              Click <span className="text-slate-200 font-medium">Pop Out Floating Subtitle Bar</span> below, drag it to the bottom of your screen, then switch to your movie tab.
            </li>
          </ol>
          <button
            type="button"
            onClick={onToggleFloating}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              isFloating
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                : "border-white/[0.12] bg-white/[0.05] text-white hover:bg-white/[0.1]"
            }`}
          >
            {isFloating ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close Floating Subtitle Bar
              </>
            ) : (
              <>
                <PictureInPicture2 className="h-3.5 w-3.5" aria-hidden="true" />
                Pop Out Floating Subtitle Bar
              </>
            )}
          </button>

          {floatError && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
              <span>{floatError}</span>
              <button
                type="button"
                onClick={onDismissFloatError}
                className="text-amber-300 hover:text-white shrink-0 font-medium"
              >
                OK
              </button>
            </div>
          )}
        </div>

        {/* Bottom Subtitle Appearance Controls */}
        <div className="border-t border-white/[0.08] pt-4 space-y-3.5">
          <h3 className="text-xs font-semibold text-white">
            Bottom Subtitle Appearance
          </h3>

          {/* Text Size */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">Size</span>
            <div className="inline-flex rounded-lg bg-[#0B0F17] p-0.5 border border-white/[0.08]">
              {(["sm", "md", "lg", "xl"] as SubtitleSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangeStyleConfig({ size: sz })}
                  className={`px-2.5 py-1 rounded text-xs font-medium uppercase transition-colors ${
                    styleConfig.size === sz
                      ? "bg-[#1E293B] text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">Style</span>
            <div className="inline-flex rounded-lg bg-[#0B0F17] p-0.5 border border-white/[0.08]">
              {(
                [
                  { id: "cinema", label: "Cinema" },
                  { id: "translucent", label: "Glass" },
                  { id: "yellow", label: "Yellow" },
                ] as Array<{ id: SubtitleTheme; label: string }>
              ).map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => onChangeStyleConfig({ theme: th.id })}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    styleConfig.theme === th.id
                      ? "bg-[#1E293B] text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {th.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bottom Margin */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400">Bottom Position</span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {styleConfig.bottomOffsetPx}px
              </span>
            </div>
            <input
              type="range"
              min={12}
              max={96}
              step={4}
              value={styleConfig.bottomOffsetPx}
              onChange={(e) =>
                onChangeStyleConfig({ bottomOffsetPx: Number(e.target.value) })
              }
              aria-label="Subtitle height from bottom of screen"
              className="studio-slider w-full"
            />
          </div>

          {/* Show Original Toggle */}
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-xs text-slate-300">Show original line below Hinglish</span>
            <input
              type="checkbox"
              checked={styleConfig.showOriginal}
              onChange={(e) => onChangeStyleConfig({ showOriginal: e.target.checked })}
              className="h-4 w-4 rounded border-white/20 bg-[#0B0F17] accent-[#3B82F6]"
            />
          </label>

          {/* Character Name Hints */}
          <div>
            <label htmlFor="sub-glossary" className="block text-xs text-slate-400 mb-1">
              Movie / Character Names (Optional)
            </label>
            <input
              id="sub-glossary"
              type="text"
              value={glossary}
              onChange={(e) => onChangeGlossary(e.target.value)}
              placeholder="e.g. Maya, Marcus, Gotham"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0F17] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
      </div>
    </aside>
  );
};
