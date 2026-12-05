import React from "react";
import { Download, Loader2, Minus, Plus, Subtitles, Wand2 } from "lucide-react";
import { SubtitleCue, SubtitleLanguageMode } from "../types";
import { formatTimecode } from "../lib/subtitleUtils";

interface VideoSubtitleEditorProps {
  hasMediaLoaded: boolean;
  languageMode: SubtitleLanguageMode;
  onChangeLanguageMode: (mode: SubtitleLanguageMode) => void;
  isExtracting: boolean;
  extractStep: string;
  extractError: string | null;
  detectedLanguage: string | null;
  cues: SubtitleCue[];
  currentTime: number;
  syncOffsetSec: number;
  onChangeSyncOffset: (next: number) => void;
  onExtractSubtitles: () => void;
  onUpdateCue: (id: string, hinglishText: string) => void;
  onSeekTo: (sec: number) => void;
  onExportSrt: () => void;
}

export const VideoSubtitleEditor: React.FC<VideoSubtitleEditorProps> = ({
  hasMediaLoaded,
  languageMode,
  onChangeLanguageMode,
  isExtracting,
  extractStep,
  extractError,
  detectedLanguage,
  cues,
  currentTime,
  syncOffsetSec,
  onChangeSyncOffset,
  onExtractSubtitles,
  onUpdateCue,
  onSeekTo,
  onExportSrt,
}) => {
  const effectiveTime = currentTime + syncOffsetSec;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121826] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              100% Frame-Synced Movie Subtitles
            </h2>
            <p className="mt-1 text-xs text-slate-400 max-w-2xl leading-relaxed">
              Extracts the audio track from your loaded video locally and generates millisecond-synced Hinglish subtitle cues locked directly to playback time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Subtitle script mode"
              value={languageMode}
              onChange={(e) => onChangeLanguageMode(e.target.value as SubtitleLanguageMode)}
              className="rounded-lg border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="hinglish">Hinglish (Romanized Hindi)</option>
              <option value="hindi">Hindi (Devanagari)</option>
              <option value="english">English</option>
            </select>

            <button
              type="button"
              disabled={!hasMediaLoaded || isExtracting}
              onClick={onExtractSubtitles}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] disabled:opacity-45 whitespace-nowrap"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {extractStep || "Syncing Subtitles..."}
                </>
              ) : (
                <>
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Synced Hinglish Subtitles
                </>
              )}
            </button>

            {cues.length > 0 && (
              <button
                type="button"
                onClick={onExportSrt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.09] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export .SRT
              </button>
            )}
          </div>
        </div>

        {extractError && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {extractError}
          </div>
        )}

        {/* Live Timing Sync Fine-Tuning Bar */}
        {cues.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-3.5">
            <div className="text-xs text-slate-400">
              <span className="text-slate-200 font-medium">
                Detected: {detectedLanguage || "Auto"}
              </span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{cues.length} synced lines</span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-xs text-slate-400">Sync Offset:</span>
              <button
                type="button"
                onClick={() => onChangeSyncOffset(Number((syncOffsetSec - 0.1).toFixed(1)))}
                aria-label="Shift subtitles earlier by 0.1 seconds"
                className="flex h-7 w-7 items-center justify-center rounded border border-white/[0.1] bg-[#0B0F17] text-slate-300 hover:text-white"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="w-14 text-center font-mono text-xs text-white tabular-nums">
                {syncOffsetSec >= 0 ? `+${syncOffsetSec.toFixed(1)}s` : `${syncOffsetSec.toFixed(1)}s`}
              </span>
              <button
                type="button"
                onClick={() => onChangeSyncOffset(Number((syncOffsetSec + 0.1).toFixed(1)))}
                aria-label="Shift subtitles later by 0.1 seconds"
                className="flex h-7 w-7 items-center justify-center rounded border border-white/[0.1] bg-[#0B0F17] text-slate-300 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {syncOffsetSec !== 0 && (
                <button
                  type="button"
                  onClick={() => onChangeSyncOffset(0)}
                  className="text-xs text-slate-400 hover:text-white ml-1"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Cue List */}
      {cues.length === 0 && !isExtracting ? (
        <section className="rounded-xl border border-white/[0.08] bg-[#121826] px-6 py-12 text-center">
          <Subtitles className="mx-auto h-7 w-7 text-slate-500 mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-medium text-white">
            No video subtitles extracted yet
          </h3>
          <p className="mt-1.5 mx-auto max-w-md text-xs text-slate-400 leading-relaxed">
            {hasMediaLoaded
              ? "Click 'Generate Synced Hinglish Subtitles' above to align Hinglish captions directly to every spoken line in your video."
              : "Load a local video file or click 'Test English Movie Clip' in the monitor above to generate synced Hinglish subtitles."}
          </p>
        </section>
      ) : (
        <section className="rounded-xl border border-white/[0.08] bg-[#121826] overflow-hidden">
          <div className="divide-y divide-white/[0.06]">
            {cues.map((cue) => {
              const active = effectiveTime >= cue.startSec && effectiveTime <= cue.endSec;
              return (
                <div
                  key={cue.id}
                  className={`grid grid-cols-1 md:grid-cols-12 items-start gap-3 px-5 py-3.5 transition-colors ${
                    active ? "bg-[#3B82F6]/[0.12]" : "hover:bg-white/[0.02]"
                  }`}
                >
                  <div className="md:col-span-3 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => onSeekTo(cue.startSec)}
                      className="font-mono text-xs text-slate-300 hover:text-[#60A5FA] tabular-nums text-left w-fit"
                    >
                      {formatTimecode(cue.startSec)} — {formatTimecode(cue.endSec)}
                    </button>
                    {cue.speaker && (
                      <span className="text-xs font-medium text-slate-400">
                        {cue.speaker}
                      </span>
                    )}
                  </div>

                  <div className="md:col-span-9 space-y-1.5">
                    <input
                      type="text"
                      value={cue.hinglishText}
                      onChange={(e) => onUpdateCue(cue.id, e.target.value)}
                      aria-label="Hinglish subtitle line"
                      className="w-full rounded-md border border-white/[0.08] bg-[#0B0F17] px-3 py-1.5 text-sm font-medium text-white focus:border-[#3B82F6] focus:outline-none"
                    />
                    <p className="text-xs text-slate-400 px-1">{cue.originalText}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
