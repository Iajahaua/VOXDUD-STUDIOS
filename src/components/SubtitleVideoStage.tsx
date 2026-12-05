import React, { useEffect, useRef, useState } from "react";
import {
  Film,
  Loader2,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Play,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LoadedVideoMedia, SubtitleStyleConfig } from "../types";
import { formatTimecode } from "../lib/subtitleUtils";
import { BottomSubtitleBar } from "./BottomSubtitleBar";

interface SubtitleVideoStageProps {
  media: LoadedVideoMedia | null;
  mediaRef: React.RefObject<HTMLVideoElement | null>;
  capturedStream: MediaStream | null;
  isPlaying: boolean;
  isMuted: boolean;
  currentTime: number;
  duration: number;
  isLiveActive: boolean;
  liveInputLevel: number;
  activeSubtitle: {
    hinglishText: string;
    originalText: string;
    speaker?: string;
    isInterim?: boolean;
  };
  styleConfig: SubtitleStyleConfig;
  isLoadingDemo: boolean;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSeek: (sec: number) => void;
  onTriggerFilePicker: () => void;
  onCaptureTabAudio: () => void;
  onLoadDemoClip: () => void;
}

export const SubtitleVideoStage: React.FC<SubtitleVideoStageProps> = ({
  media,
  mediaRef,
  capturedStream,
  isPlaying,
  isMuted,
  currentTime,
  duration,
  isLiveActive,
  liveInputLevel,
  activeSubtitle,
  styleConfig,
  isLoadingDemo,
  onTogglePlay,
  onToggleMute,
  onSeek,
  onTriggerFilePicker,
  onCaptureTabAudio,
  onLoadDemoClip,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (screenVideoRef.current && capturedStream) {
      screenVideoRef.current.srcObject = capturedStream;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [capturedStream]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await el.requestFullscreen().catch(() => {});
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121826] overflow-hidden">
      {/* Stage Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm font-medium text-white truncate max-w-[340px]">
            {capturedStream
              ? "Live Tab / Screen Capture"
              : media
              ? media.name
              : "Movie & Live Audio Stage"}
          </span>
          {media && !capturedStream && (
            <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>
          )}
          {isLiveActive && (
            <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Hinglish Sync
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTriggerFilePicker}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.09] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Load Video
          </button>
          {(media || capturedStream) && (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen with subtitles"}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.09] transition-colors whitespace-nowrap"
            >
              {isFullscreen ? (
                <Minimize className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            </button>
          )}
        </div>
      </div>

      {/* 16:9 Cinema Container (also becomes Fullscreen container with Hinglish subtitles locked at bottom!) */}
      <div
        ref={stageContainerRef}
        className="relative aspect-video w-full bg-[#06090F] flex items-center justify-center overflow-hidden"
      >
        {capturedStream ? (
          <video
            ref={screenVideoRef}
            muted
            playsInline
            className="h-full w-full object-contain bg-black"
          />
        ) : media ? (
          <>
            <video
              ref={mediaRef}
              src={media.url}
              playsInline
              crossOrigin="anonymous"
              onClick={onTogglePlay}
              className={
                media.type === "video"
                  ? "h-full w-full object-contain bg-black cursor-pointer"
                  : "sr-only"
              }
            />
            {media.type === "audio" && (
              <div className="flex h-full w-full flex-col items-center justify-center px-8 pb-20 text-center bg-[radial-gradient(ellipse_at_center,_rgba(59,130,246,0.14)_0%,_rgba(6,9,15,0.98)_72%)]">
                <p className="text-xs font-medium text-slate-400 mb-1.5">
                  {media.sceneLabel || "Movie Dialogue Audio"}
                </p>
                <h2 className="font-display text-2xl font-semibold text-white">
                  {media.name}
                </h2>
                <div className="mt-6 flex items-end justify-center gap-1.5 h-20 w-full max-w-md">
                  {Array.from({ length: 36 }).map((_, i) => {
                    const shape = 0.3 + 0.7 * Math.sin((i / 35) * Math.PI);
                    const energy = isLiveActive
                      ? Math.max(0.14, liveInputLevel * 1.15)
                      : isPlaying
                      ? 0.25 + ((Math.sin(currentTime * 6 + i * 0.6) + 1) / 2) * 0.6
                      : 0.14;
                    return (
                      <div
                        key={i}
                        className="flex-1 rounded-sm bg-[#3B82F6] transition-all duration-100"
                        style={{ height: `${Math.min(100, energy * shape * 100)}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : isLiveActive ? (
          <div className="flex h-full w-full flex-col items-center justify-center px-8 pb-20 text-center bg-[radial-gradient(ellipse_at_center,_rgba(16,185,129,0.12)_0%,_rgba(6,9,15,0.98)_70%)]">
            <p className="text-xs font-medium text-emerald-400 mb-1.5">
              Live Device Audio Listening
            </p>
            <h2 className="font-display text-2xl font-semibold text-white max-w-lg">
              Real-Time Hinglish Subtitles Active
            </h2>
            <p className="mt-2 text-xs text-slate-400 max-w-md leading-relaxed">
              Movie ya video play karein — synced Hinglish subtitles screen ke bottom me live chalenge. Kisi doosre app ya YouTube/Netflix par dekhne ke liye upar &ldquo;Float on Screen&rdquo; dabayein.
            </p>
            <div className="mt-7 flex items-end justify-center gap-1.5 h-20 w-full max-w-md">
              {Array.from({ length: 36 }).map((_, i) => {
                const shape = 0.35 + 0.65 * Math.sin((i / 35) * Math.PI);
                const h = Math.max(10, Math.min(100, (0.14 + liveInputLevel * 1.35) * shape * 100));
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-sm bg-emerald-400 transition-all duration-75"
                    style={{ height: `${h}%` }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 md:p-10 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-slate-300">
              <Film className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl md:text-2xl font-semibold text-white max-w-md">
              Real-Time Hinglish Subtitles for Any Movie or Video
            </h2>
            <p className="mt-2 max-w-lg text-sm text-slate-400 leading-relaxed">
              Right side se <strong className="text-slate-200 font-medium">Start Live Subtitles</strong> dabayein (device mic se koi bhi chalne wali movie sunega), ya apni local video file load karein, ya browser tab capture karein.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onTriggerFilePicker}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Open Local Movie / Video
              </button>
              <button
                type="button"
                onClick={onCaptureTabAudio}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.09] transition-colors whitespace-nowrap"
              >
                <Monitor className="h-4 w-4" aria-hidden="true" />
                Capture Browser Tab
              </button>
              <button
                type="button"
                disabled={isLoadingDemo}
                onClick={onLoadDemoClip}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.09] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isLoadingDemo ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                Test English Movie Clip
              </button>
            </div>
          </div>
        )}

        {/* Inline bottom subtitle overlay strictly when in Fullscreen so subtitles remain pinned inside Fullscreen video! */}
        {isFullscreen && (
          <BottomSubtitleBar
            inline
            hinglishText={activeSubtitle.hinglishText}
            originalText={activeSubtitle.originalText}
            speaker={activeSubtitle.speaker}
            isLive={isLiveActive}
            isInterim={activeSubtitle.isInterim}
            styleConfig={styleConfig}
          />
        )}
      </div>

      {/* Simple Scrubber Bar when local video/audio is loaded */}
      {media && !capturedStream && (
        <div className="flex items-center gap-4 border-t border-white/[0.08] bg-[#0F1522] px-5 py-3">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause video" : "Play video"}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3B82F6] text-white hover:bg-[#2563EB] shrink-0"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute video" : "Mute video"}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] shrink-0"
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <div
            role="slider"
            tabIndex={0}
            aria-label="Video playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              if (duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              onSeek(ratio * duration);
            }}
            className="relative flex-1 h-2.5 cursor-pointer rounded-full bg-white/[0.1] overflow-hidden"
          >
            <div
              className="h-full bg-[#3B82F6]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <span className="font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap shrink-0">
            {formatTimecode(currentTime)} / {formatTimecode(duration)}
          </span>
        </div>
      )}
    </section>
  );
};
