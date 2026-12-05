import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioSourceMode,
  LiveSubtitleEntry,
  SubtitleLanguageMode,
} from "../types";
import { float32ToPcm16Base64 } from "../lib/subtitleUtils";

interface MediaElementCaptureGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
}

const mediaGraphs = new WeakMap<HTMLMediaElement, MediaElementCaptureGraph>();
const workletLoadedContexts = new WeakSet<AudioContext>();

const WORKLET_PROCESSOR_NAME = "voxdub-pcm-capture";

// Runs on the dedicated Web Audio rendering thread — stays active even when user switches to another movie tab!
const WORKLET_SOURCE = `
class VoxdubPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._bufferSize = 2048;
    this._buffer = new Float32Array(this._bufferSize);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    if (!ch0) return true;
    const ch1 = input.length > 1 ? input[1] : null;

    for (let i = 0; i < ch0.length; i++) {
      const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      this._buffer[this._offset++] = sample;
      if (this._offset >= this._bufferSize) {
        const chunk = this._buffer;
        this.port.postMessage(chunk, [chunk.buffer]);
        this._buffer = new Float32Array(this._bufferSize);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("${WORKLET_PROCESSOR_NAME}", VoxdubPcmCaptureProcessor);
`;

async function ensureWorkletLoaded(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") {
    return false;
  }
  if (workletLoadedContexts.has(ctx)) {
    return true;
  }
  const blob = new Blob([WORKLET_SOURCE], { type: "application/javascript" });
  const url = URL.createObjectURL(blob);
  try {
    await ctx.audioWorklet.addModule(url);
    workletLoadedContexts.add(ctx);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface UseLiveSubtitlesOptions {
  languageMode: SubtitleLanguageMode;
  glossary: string;
  micGain: number;
}

export function useLiveSubtitles(options: UseLiveSubtitlesOptions) {
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<AudioSourceMode | null>(null);
  const [capturedStream, setCapturedStream] = useState<MediaStream | null>(null);
  const [inputLevel, setInputLevel] = useState(0);
  const [noAudioWarning, setNoAudioWarning] = useState(false);

  // Active on-screen subtitle state (zero-lag synced!)
  const [activeHinglish, setActiveHinglish] = useState("");
  const [activeOriginal, setActiveOriginal] = useState("");
  const [isInterim, setIsInterim] = useState(false);
  const [entries, setEntries] = useState<LiveSubtitleEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const fallbackProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const silentSinkRef = useRef<GainNode | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const isLiveRef = useRef(false);
  const isInterimRef = useRef(false);
  const lastFinalIdRef = useRef<string | null>(null);
  const micGainRef = useRef(options.micGain);
  const lastAudibleAtRef = useRef<number>(Date.now());
  const silenceWatchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearCaptionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    micGainRef.current = options.micGain;
  }, [options.micGain]);

  // Sync language mode / glossary changes live over WebSocket
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "config",
          mode: options.languageMode,
          glossary: options.glossary,
        })
      );
    }
  }, [options.glossary, options.languageMode]);

  const scheduleCaptionFade = useCallback(() => {
    if (clearCaptionTimerRef.current) {
      clearTimeout(clearCaptionTimerRef.current);
    }
    clearCaptionTimerRef.current = setTimeout(() => {
      setActiveHinglish("");
      setActiveOriginal("");
      setIsInterim(false);
      isInterimRef.current = false;
    }, 6500);
  }, []);

  const stop = useCallback(() => {
    isLiveRef.current = false;
    isInterimRef.current = false;
    lastFinalIdRef.current = null;

    if (clearCaptionTimerRef.current) {
      clearTimeout(clearCaptionTimerRef.current);
      clearCaptionTimerRef.current = null;
    }

    if (silenceWatchdogRef.current) {
      clearInterval(silenceWatchdogRef.current);
      silenceWatchdogRef.current = null;
    }

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }

    if (fallbackProcessorRef.current) {
      try {
        fallbackProcessorRef.current.onaudioprocess = null;
        fallbackProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      fallbackProcessorRef.current = null;
    }

    if (silentSinkRef.current) {
      try {
        silentSinkRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentSinkRef.current = null;
    }

    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => t.stop());
      activeStreamRef.current = null;
    }
    setCapturedStream(null);

    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    setInputLevel(0);
    setNoAudioWarning(false);
    setActiveSource(null);
    setIsInterim(false);
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  const start = useCallback(
    async (sourceMode: AudioSourceMode, mediaElement?: HTMLMediaElement | null) => {
      stop();
      setError(null);
      setNoAudioWarning(false);
      setStatus("connecting");
      setActiveSource(sourceMode);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      try {
        let captureCtx: AudioContext;
        let captureNode: AudioNode;

        if (sourceMode === "video") {
          if (!mediaElement) {
            throw new Error(
              "Load a local video or sample clip first, or switch input to Tab / Screen or Device Mic."
            );
          }

          let graph = mediaGraphs.get(mediaElement);
          if (!graph) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaElementSource(mediaElement);
            // Keep original movie audio playing normally at 100% volume
            source.connect(ctx.destination);
            graph = { ctx, source };
            mediaGraphs.set(mediaElement, graph);
          }
          if (graph.ctx.state === "suspended") {
            await graph.ctx.resume();
          }

          captureCtx = graph.ctx;
          captureNode = graph.source;
        } else if (sourceMode === "screen") {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
            throw new Error(
              "Browser Tab / Screen audio capture is not supported here. Switch to 'Device Mic' to listen to any movie playing on your speakers."
            );
          }
          let stream: MediaStream;
          try {
            const displayOptions = {
              video: true,
              audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                suppressLocalAudioPlayback: false,
              },
              systemAudio: "include",
              selfBrowserSurface: "exclude",
            } as DisplayMediaStreamOptions;
            stream = await navigator.mediaDevices.getDisplayMedia(displayOptions);
          } catch (dispErr) {
            const msg = dispErr instanceof Error ? dispErr.message : String(dispErr);
            if (msg.toLowerCase().includes("disallowed") || msg.toLowerCase().includes("policy")) {
              throw new Error(
                "Tab/Screen capture is blocked inside embedded preview iframes. Open the app in a full browser tab (or switch to 'Device Mic' with speakers on)."
              );
            }
            throw dispErr;
          }

          const audioTracks = stream.getAudioTracks();
          if (audioTracks.length === 0) {
            stream.getTracks().forEach((t) => t.stop());
            throw new Error(
              "No tab audio was shared! When picking the movie tab, make sure the 'Share tab audio' toggle at the bottom is turned ON."
            );
          }

          activeStreamRef.current = stream;
          setCapturedStream(stream);
          audioTracks[0].onended = () => stop();

          const ctx = new AudioCtx();
          if (ctx.state === "suspended") await ctx.resume();
          captureCtxRef.current = ctx;

          captureCtx = ctx;
          captureNode = ctx.createMediaStreamSource(stream);
        } else {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error(
              "Microphone access is unavailable in this browser. Try Tab / Screen capture or load a local video file."
            );
          }

          // Disable aggressive noiseSuppression so movie voices from laptop/TV speakers aren't filtered out!
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: true,
            },
          });

          activeStreamRef.current = stream;
          const ctx = new AudioCtx();
          if (ctx.state === "suspended") await ctx.resume();
          captureCtxRef.current = ctx;

          captureCtx = ctx;
          captureNode = ctx.createMediaStreamSource(stream);
        }

        // Connect WebSocket to /ws/live-subtitles (gemini-4-live-translate pure text stream)
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const params = new URLSearchParams({
          mode: options.languageMode,
          glossary: options.glossary.trim(),
        });
        const ws = new WebSocket(
          `${protocol}//${window.location.host}/ws/live-subtitles?${params.toString()}`
        );
        wsRef.current = ws;

        const silentSink = captureCtx.createGain();
        silentSink.gain.value = 0;
        silentSinkRef.current = silentSink;

        let meterTick = 0;
        lastAudibleAtRef.current = Date.now();

        const handleAudioChunk = (rawSamples: Float32Array) => {
          if (!isLiveRef.current || ws.readyState !== WebSocket.OPEN) return;

          // Apply live mic boost when capturing from device speakers via microphone
          const gain = sourceMode === "microphone" ? micGainRef.current : 1.0;
          let samples = rawSamples;
          if (gain > 1.01) {
            samples = new Float32Array(rawSamples.length);
            for (let i = 0; i < rawSamples.length; i++) {
              const v = rawSamples[i] * gain;
              samples[i] = v > 1 ? 1 : v < -1 ? -1 : v;
            }
          }

          let sumSq = 0;
          for (let i = 0; i < samples.length; i++) {
            sumSq += samples[i] * samples[i];
          }
          const rms = Math.sqrt(sumSq / samples.length);

          if (rms >= 0.006) {
            lastAudibleAtRef.current = Date.now();
            setNoAudioWarning((prev) => (prev ? false : prev));
          }

          meterTick++;
          if (meterTick % 2 === 0) {
            setInputLevel(Math.min(1, rms * 8));
          }

          const pcmBase64 = float32ToPcm16Base64(samples, captureCtx.sampleRate, 16000);
          ws.send(JSON.stringify({ type: "audio", audio: pcmBase64 }));
        };

        // Prefer AudioWorkletNode (stays running smoothly when user switches to another movie tab!)
        const workletReady = await ensureWorkletLoaded(captureCtx);
        if (workletReady) {
          const workletNode = new AudioWorkletNode(captureCtx, WORKLET_PROCESSOR_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          workletNode.port.onmessage = (evt: MessageEvent<Float32Array>) => {
            if (evt.data instanceof Float32Array) {
              handleAudioChunk(evt.data);
            }
          };
          captureNode.connect(workletNode);
          workletNode.connect(silentSink);
          silentSink.connect(captureCtx.destination);
          workletNodeRef.current = workletNode;
        } else {
          const processor = captureCtx.createScriptProcessor(2048, 2, 1);
          processor.onaudioprocess = (event) => {
            const ch0 = event.inputBuffer.getChannelData(0);
            const ch1 =
              event.inputBuffer.numberOfChannels > 1
                ? event.inputBuffer.getChannelData(1)
                : null;
            if (ch1) {
              const mono = new Float32Array(ch0.length);
              for (let i = 0; i < ch0.length; i++) {
                mono[i] = (ch0[i] + ch1[i]) * 0.5;
              }
              handleAudioChunk(mono);
            } else {
              handleAudioChunk(ch0);
            }
          };
          captureNode.connect(processor);
          processor.connect(silentSink);
          silentSink.connect(captureCtx.destination);
          fallbackProcessorRef.current = processor;
        }

        // Watchdog to alert the user clearly if zero audio is reaching the subtitle engine
        silenceWatchdogRef.current = setInterval(() => {
          if (!isLiveRef.current) return;
          if (Date.now() - lastAudibleAtRef.current > 4500) {
            setNoAudioWarning(true);
          }
        }, 1000);

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              type: string;
              id?: string;
              originalText?: string;
              hinglishText?: string;
              message?: string;
            };

            if (msg.type === "ready") {
              isLiveRef.current = true;
              lastAudibleAtRef.current = Date.now();
              setStatus("live");
              if (sourceMode === "video" && mediaElement && mediaElement.paused) {
                mediaElement.play().catch(() => {});
              }
            } else if (msg.type === "interimRaw" && msg.originalText) {
              setActiveOriginal(msg.originalText);
              scheduleCaptionFade();
            } else if (msg.type === "interim" && msg.hinglishText) {
              setActiveHinglish(msg.hinglishText);
              if (msg.originalText) setActiveOriginal(msg.originalText);
              setIsInterim(true);
              isInterimRef.current = true;
              scheduleCaptionFade();
            } else if (msg.type === "final" && msg.hinglishText) {
              const entryId =
                msg.id || `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              lastFinalIdRef.current = entryId;
              setActiveHinglish(msg.hinglishText);
              if (msg.originalText) setActiveOriginal(msg.originalText);
              setIsInterim(false);
              isInterimRef.current = false;
              scheduleCaptionFade();

              const timestamp = new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              });
              setEntries((prev) => [
                {
                  id: entryId,
                  timestamp,
                  originalText: msg.originalText || "",
                  hinglishText: msg.hinglishText || "",
                },
                ...prev.slice(0, 199),
              ]);
            } else if (msg.type === "polish" && msg.id && msg.hinglishText) {
              // Smoothly upgrade finalized Hinglish phrasing without flicker
              setEntries((prev) =>
                prev.map((item) =>
                  item.id === msg.id ? { ...item, hinglishText: msg.hinglishText! } : item
                )
              );
              if (lastFinalIdRef.current === msg.id && !isInterimRef.current) {
                setActiveHinglish(msg.hinglishText);
              }
            } else if (msg.type === "error") {
              setError(msg.message || "Live subtitle stream encountered an error.");
            } else if (msg.type === "closed") {
              if (isLiveRef.current) stop();
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onerror = () => {
          setError("Lost connection to live subtitle stream. Please start again.");
          setStatus("error");
          isLiveRef.current = false;
        };

        ws.onclose = () => {
          if (isLiveRef.current) stop();
        };
      } catch (err) {
        stop();
        setError(
          err instanceof Error ? err.message : "Could not start live subtitle capture."
        );
        setStatus("error");
      }
    },
    [options.glossary, options.languageMode, scheduleCaptionFade, stop]
  );

  const clearEntries = useCallback(() => {
    setEntries([]);
    setActiveHinglish("");
    setActiveOriginal("");
  }, []);

  return {
    status,
    error,
    activeSource,
    capturedStream,
    inputLevel,
    noAudioWarning,
    activeHinglish,
    activeOriginal,
    isInterim,
    entries,
    start,
    stop,
    clearEntries,
  };
}
