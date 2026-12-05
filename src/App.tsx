import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Search, Trash2 } from "lucide-react";
import {
  AppTab,
  AudioSourceMode,
  LoadedVideoMedia,
  SubtitleCue,
  SubtitleLanguageMode,
  SubtitleStyleConfig,
} from "./types";
import {
  base64ToBlob,
  buildSrtFromCues,
  buildSrtFromLiveEntries,
  extractAudioFromMediaBlob,
} from "./lib/subtitleUtils";
import { useLiveSubtitles } from "./hooks/useLiveSubtitles";
import { useFloatingSubtitles } from "./hooks/useFloatingSubtitles";
import { TopBar } from "./components/TopBar";
import { BottomSubtitleBar } from "./components/BottomSubtitleBar";
import { SubtitleVideoStage } from "./components/SubtitleVideoStage";
import { LiveSubtitleControls } from "./components/LiveSubtitleControls";
import { VideoSubtitleEditor } from "./components/VideoSubtitleEditor";

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("live");

  // Subtitle engine & appearance settings (Default: Tab / Screen + Hinglish!)
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("screen");
  const [languageMode, setLanguageMode] = useState<SubtitleLanguageMode>("hinglish");
  const [glossary, setGlossary] = useState("");
  const [micGain, setMicGain] = useState(1.6);
  const [styleConfig, setStyleConfig] = useState<SubtitleStyleConfig>({
    size: "lg",
    theme: "cinema",
    showOriginal: false,
    bottomOffsetPx: 20,
  });

  // Loaded local video/movie state
  const [media, setMedia] = useState<LoadedVideoMedia | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Frame-synced Video Subtitle Cues state
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [syncOffsetSec, setSyncOffsetSec] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractStep, setExtractStep] = useState("");
  const [extractError, setExtractError] = useState<string | null>(null);

  // Subtitle Log search
  const [logSearch, setLogSearch] = useState("");

  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const live = useLiveSubtitles({
    languageMode,
    glossary,
    micGain,
  });

  // 60fps requestAnimationFrame loop for 100% frame-accurate video subtitle sync
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const syncTick = () => {
      if (el && !el.paused) {
        setCurrentTime(el.currentTime);
        rafId = requestAnimationFrame(syncTick);
      }
    };

    const onLoadedMeta = () => {
      setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    };
    const onPlay = () => {
      setIsPlaying(true);
      rafId = requestAnimationFrame(syncTick);
    };
    const onPause = () => {
      setIsPlaying(false);
      if (rafId !== null) cancelAnimationFrame(rafId);
      setCurrentTime(el.currentTime);
    };
    const onEnded = () => {
      setIsPlaying(false);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
    const onSeeked = () => {
      setCurrentTime(el.currentTime);
    };
    const onTimeUpdate = () => {
      setCurrentTime(el.currentTime);
    };

    el.addEventListener("loadedmetadata", onLoadedMeta);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("seeked", onSeeked);
    el.addEventListener("timeupdate", onTimeUpdate);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener("loadedmetadata", onLoadedMeta);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("seeked", onSeeked);
      el.removeEventListener("timeupdate", onTimeUpdate);
    };
  }, [media]);

  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Compute the single active Hinglish subtitle shown at bottom of screen AND in Floating PiP Bar
  const activeSubtitle = useMemo(() => {
    // 1. Live Streaming Subtitles take priority when live engine is active
    if (live.status === "live") {
      return {
        hinglishText: live.activeHinglish,
        originalText: live.activeOriginal,
        speaker: undefined,
        isInterim: live.isInterim,
      };
    }

    // 2. Frame-synced Video Subtitle Cues when playing a loaded movie/video
    if (cues.length > 0) {
      const t = currentTime + syncOffsetSec;
      const match = cues.find((c) => t >= c.startSec && t <= c.endSec + 0.15);
      if (match) {
        return {
          hinglishText: match.hinglishText,
          originalText: match.originalText,
          speaker: match.speaker,
          isInterim: false,
        };
      }
    }

    // 3. Keep last live subtitle briefly visible if user just stopped
    if (live.activeHinglish) {
      return {
        hinglishText: live.activeHinglish,
        originalText: live.activeOriginal,
        speaker: undefined,
        isInterim: false,
      };
    }

    return { hinglishText: "", originalText: "", speaker: undefined, isInterim: false };
  }, [
    cues,
    currentTime,
    live.activeHinglish,
    live.activeOriginal,
    live.isInterim,
    live.status,
    syncOffsetSec,
  ]);

  // Always-On-Top Floating Picture-in-Picture Subtitle Bar
  const floating = useFloatingSubtitles(
    {
      hinglishText: activeSubtitle.hinglishText,
      originalText: activeSubtitle.originalText,
      speaker: activeSubtitle.speaker,
      isLive: live.status === "live" || isPlaying,
    },
    styleConfig
  );

  const loadLocalFile = useCallback(
    (file: File) => {
      live.stop();
      setNotice(null);
      setExtractError(null);
      setCues([]);
      setDetectedLanguage(null);
      setSyncOffsetSec(0);

      const url = URL.createObjectURL(file);
      const isAudio = file.type.startsWith("audio/");

      setMedia((prev) => {
        if (prev?.url.startsWith("blob:")) URL.revokeObjectURL(prev.url);
        return {
          url,
          name: file.name,
          type: isAudio ? "audio" : "video",
          mimeType: file.type || (isAudio ? "audio/mpeg" : "video/mp4"),
          durationSec: 0,
          blob: file,
        };
      });
      setCurrentTime(0);
      setIsPlaying(false);
      setSourceMode("video");
    },
    [live]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadLocalFile(file);
    e.target.value = "";
  };

  const handleLoadDemoClip = async () => {
    live.stop();
    setIsLoadingDemo(true);
    setNotice(null);
    setExtractError(null);

    try {
      const res = await fetch("/api/subtitles/demo-clip", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load sample clip.");

      const blob = base64ToBlob(data.audioBase64, data.mimeType || "audio/wav");
      const url = URL.createObjectURL(blob);

      setCues([]);
      setDetectedLanguage(null);
      setMedia((prev) => {
        if (prev?.url.startsWith("blob:")) URL.revokeObjectURL(prev.url);
        return {
          url,
          name: data.title,
          type: "audio",
          mimeType: "audio/wav",
          durationSec: 0,
          blob,
          sceneLabel: "Sci-Fi Movie Dialogue · English Audio",
        };
      });
      setCurrentTime(0);
      setIsPlaying(false);
      setSourceMode("video");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not load demo clip.");
    } finally {
      setIsLoadingDemo(false);
    }
  };

  const handleExtractSubtitles = async () => {
    if (!media?.blob) {
      setExtractError("Load a local video or demo movie clip first.");
      return;
    }

    live.stop();
    setIsExtracting(true);
    setExtractError(null);
    setExtractStep("Extracting video audio...");

    try {
      const extracted = await extractAudioFromMediaBlob(media.blob, 240);
      if (extracted.durationSec > 0) setDuration(extracted.durationSec);

      setExtractStep("Generating 100% synced Hinglish subtitles...");
      const res = await fetch("/api/subtitles/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: extracted.wavBase64,
          mimeType: "audio/wav",
          mode: languageMode,
          glossary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Subtitle extraction failed.");

      setDetectedLanguage(data.detectedLanguage || "Auto");
      setCues(data.cues || []);
      if (extracted.trimmed) {
        setNotice("First 4 minutes synced for fast processing.");
      }
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : "Could not extract subtitles from this video."
      );
    } finally {
      setIsExtracting(false);
      setExtractStep("");
    }
  };

  const handleTogglePlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeek = (sec: number) => {
    const el = mediaRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(duration || 0, sec));
    setCurrentTime(el.currentTime);
  };

  const downloadTextFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleExportVideoSrt = () => {
    if (cues.length === 0) return;
    const base = (media?.name || "movie").replace(/\.[^/.]+$/, "");
    downloadTextFile(buildSrtFromCues(cues), `${base}_hinglish.srt`);
  };

  const handleExportLiveSrt = () => {
    if (live.entries.length === 0) return;
    downloadTextFile(buildSrtFromLiveEntries(live.entries), "live_hinglish_subtitles.srt");
  };

  const filteredLog = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return live.entries;
    return live.entries.filter(
      (e) =>
        e.hinglishText.toLowerCase().includes(q) ||
        e.originalText.toLowerCase().includes(q)
    );
  }, [live.entries, logSearch]);

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file && (file.type.startsWith("video/") || file.type.startsWith("audio/"))) {
          loadLocalFile(file);
        }
      }}
      className="min-h-screen bg-[#0B0F17] text-[#E6ECF5] flex flex-col pb-32"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isFloating={floating.isFloating}
        onToggleFloating={floating.openFloating}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-6">
        {notice && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-amber-300 hover:text-white font-medium whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: LIVE REAL-TIME HINGLISH SUBTITLES */}
        {activeTab === "live" && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 space-y-5">
              <SubtitleVideoStage
                media={media}
                mediaRef={mediaRef}
                capturedStream={live.capturedStream}
                isPlaying={isPlaying}
                isMuted={isMuted}
                currentTime={currentTime}
                duration={duration}
                isLiveActive={live.status === "live"}
                liveInputLevel={live.inputLevel}
                activeSubtitle={activeSubtitle}
                styleConfig={styleConfig}
                isLoadingDemo={isLoadingDemo}
                onTogglePlay={handleTogglePlay}
                onToggleMute={() => setIsMuted((m) => !m)}
                onSeek={handleSeek}
                onTriggerFilePicker={() => fileInputRef.current?.click()}
                onCaptureTabAudio={() => {
                  setSourceMode("screen");
                  live.start("screen", mediaRef.current);
                }}
                onLoadDemoClip={handleLoadDemoClip}
              />

              {/* Compact Recent Live Captions Strip */}
              <section className="rounded-xl border border-white/[0.08] bg-[#121826] overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
                  <h2 className="font-display text-sm font-semibold text-white">
                    Recent Live Hinglish Subtitles ({live.entries.length})
                  </h2>
                  {live.entries.length > 0 && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleExportLiveSrt}
                        className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        .SRT
                      </button>
                      <button
                        type="button"
                        onClick={live.clearEntries}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-300 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {live.entries.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-slate-500 text-center">
                    Live Hinglish captions will appear here and stay pinned at the bottom of your screen once listening starts.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] max-h-60 overflow-y-auto">
                    {live.entries.slice(0, 12).map((item) => (
                      <div key={item.id} className="px-5 py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white leading-snug">
                            {item.hinglishText}
                          </p>
                          {item.originalText && (
                            <p className="mt-0.5 text-xs text-slate-400">
                              {item.originalText}
                            </p>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {item.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="xl:col-span-4">
              <LiveSubtitleControls
                sourceMode={sourceMode}
                onChangeSourceMode={setSourceMode}
                languageMode={languageMode}
                onChangeLanguageMode={setLanguageMode}
                glossary={glossary}
                onChangeGlossary={setGlossary}
                micGain={micGain}
                onChangeMicGain={setMicGain}
                styleConfig={styleConfig}
                onChangeStyleConfig={(patch) =>
                  setStyleConfig((prev) => ({ ...prev, ...patch }))
                }
                status={live.status}
                error={live.error}
                inputLevel={live.inputLevel}
                noAudioWarning={live.noAudioWarning}
                hasMediaLoaded={Boolean(media)}
                isFloating={floating.isFloating}
                floatError={floating.floatError}
                onStartLive={() => live.start(sourceMode, mediaRef.current)}
                onStopLive={live.stop}
                onToggleFloating={floating.openFloating}
                onDismissFloatError={floating.clearFloatError}
              />
            </div>
          </div>
        )}

        {/* TAB 2: 100% FRAME-SYNCED LOCAL VIDEO SUBTITLES */}
        {activeTab === "video" && (
          <div className="space-y-6">
            <SubtitleVideoStage
              media={media}
              mediaRef={mediaRef}
              capturedStream={null}
              isPlaying={isPlaying}
              isMuted={isMuted}
              currentTime={currentTime}
              duration={duration}
              isLiveActive={false}
              liveInputLevel={0}
              activeSubtitle={activeSubtitle}
              styleConfig={styleConfig}
              isLoadingDemo={isLoadingDemo}
              onTogglePlay={handleTogglePlay}
              onToggleMute={() => setIsMuted((m) => !m)}
              onSeek={handleSeek}
              onTriggerFilePicker={() => fileInputRef.current?.click()}
              onCaptureTabAudio={() => {
                setActiveTab("live");
                setSourceMode("screen");
                live.start("screen", mediaRef.current);
              }}
              onLoadDemoClip={handleLoadDemoClip}
            />

            <VideoSubtitleEditor
              hasMediaLoaded={Boolean(media)}
              languageMode={languageMode}
              onChangeLanguageMode={setLanguageMode}
              isExtracting={isExtracting}
              extractStep={extractStep}
              extractError={extractError}
              detectedLanguage={detectedLanguage}
              cues={cues}
              currentTime={currentTime}
              syncOffsetSec={syncOffsetSec}
              onChangeSyncOffset={setSyncOffsetSec}
              onExtractSubtitles={handleExtractSubtitles}
              onUpdateCue={(id, hinglishText) =>
                setCues((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, hinglishText } : c))
                )
              }
              onSeekTo={handleSeek}
              onExportSrt={handleExportVideoSrt}
            />
          </div>
        )}

        {/* TAB 3: FULL SUBTITLE LOG & EXPORT */}
        {activeTab === "log" && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-xl font-semibold text-white">
                  Live Hinglish Subtitle History
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Search, copy, or export all Hinglish subtitles captured during your viewing session.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search subtitles..."
                    className="rounded-lg border border-white/[0.1] bg-[#121826] pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>

                {live.entries.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = [...live.entries]
                          .reverse()
                          .map((e) => `[${e.timestamp}] ${e.hinglishText}`)
                          .join("\n");
                        navigator.clipboard.writeText(txt).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.09] whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy All
                    </button>
                    <button
                      type="button"
                      onClick={handleExportLiveSrt}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download .SRT
                    </button>
                    <button
                      type="button"
                      onClick={live.clearEntries}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            <section className="rounded-xl border border-white/[0.08] bg-[#121826] overflow-hidden">
              {filteredLog.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-400">
                  No captured subtitles yet. Start Live Hinglish Subtitles on the Live tab to begin recording captions.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredLog.map((item) => (
                    <div key={item.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-white">{item.hinglishText}</p>
                        {item.originalText && (
                          <p className="mt-0.5 text-xs text-slate-400">{item.originalText}</p>
                        )}
                      </div>
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                        {item.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Pinned Always-Visible Bottom-of-Screen Hinglish Subtitle Bar */}
      <BottomSubtitleBar
        hinglishText={activeSubtitle.hinglishText}
        originalText={activeSubtitle.originalText}
        speaker={activeSubtitle.speaker}
        isLive={live.status === "live"}
        isInterim={activeSubtitle.isInterim}
        styleConfig={styleConfig}
      />
    </div>
  );
}
