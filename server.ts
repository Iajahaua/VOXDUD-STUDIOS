import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";
import { devanagariToHinglish } from "./server-hinglish.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Standard Gemini client (v1) for ultra-fast Hinglish translation & video subtitle extraction
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for Gemini 3.5 Transcribe Live (WebSocket) & demo clip synthesis
const v1betaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("overloaded") ||
    raw.includes("high demand") ||
    raw.includes("ECONNRESET") ||
    raw.includes("ETIMEDOUT")
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key is missing or invalid. Please check Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "API rate limit reached briefly. Wait a moment and retry.",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return {
      status: 503,
      message: "Cloud subtitle model is momentarily busy. Retrying automatically...",
    };
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return { status: 500, message: parsed.error.message };
    }
  } catch {
    // Plain error string
  }
  return {
    status: 500,
    message: raw || "Unexpected subtitle processing error.",
  };
}

function getStyleDirective(mode: string): string {
  if (mode === "hindi") {
    return "natural conversational Hindi in Devanagari script";
  }
  if (mode === "english") {
    return "clear natural conversational English";
  }
  return "natural conversational Hinglish (everyday spoken Hindi written strictly in Latin/English alphabet — e.g. 'Ruko, signal gir raha hai, humein abhi nikalna hoga!' — NEVER use Devanagari script, keep modern common English words like 'signal', 'plan', 'time', 'mission' naturally mixed as spoken in India)";
}

/**
 * Ultra-fast Hinglish subtitle translator using gemini-3.1-flash-lite with ThinkingLevel.MINIMAL
 * (~150-300ms latency for 100% live sync).
 */
async function translateSubtitleFast(
  sourceText: string,
  mode: string,
  glossary = ""
): Promise<string> {
  const clean = sourceText.trim();
  if (!clean) return "";

  const directive = getStyleDirective(mode);
  const glossaryHint = glossary.trim() ? ` Keep names unchanged: ${glossary.trim()}.` : "";

  const prompt = `Translate this live movie/video dialogue into ${directive} for on-screen subtitles.${glossaryHint} Output ONLY the translated subtitle text with no quotes, no labels, and no explanations:\n${clean}`;

  try {
    const res = await withTransientRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      })
    );
    return (res.text ?? "").trim().replace(/^["']|["']$/g, "");
  } catch {
    const fallback = await withTransientRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );
    return (fallback.text ?? "").trim().replace(/^["']|["']$/g, "");
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, mode: "hinglish-subtitles", apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. Fast Text-to-Hinglish endpoint (also used for instant browser SpeechRecognition fallback)
  app.post("/api/subtitles/translate-text", async (req, res) => {
    try {
      const { text = "", mode = "hinglish", glossary = "" } = req.body as {
        text?: string;
        mode?: string;
        glossary?: string;
      };
      if (!text.trim()) {
        return res.json({ hinglishText: "" });
      }
      const hinglishText = await translateSubtitleFast(text, mode, glossary);
      return res.json({ hinglishText });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 2. Extract 100%-synced timestamped Hinglish subtitles from any loaded video/movie audio
  app.post("/api/subtitles/extract", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = "audio/wav",
        mode = "hinglish",
        glossary = "",
      } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        mode?: string;
        glossary?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "No extracted video audio provided." });
      }

      const directive = getStyleDirective(mode);
      const glossaryHint = glossary.trim()
        ? `Keep these character names consistent: ${glossary.trim()}.`
        : "";

      const prompt = [
        "Listen carefully to this movie or video audio track and generate 100% frame-accurate timed subtitles.",
        "Requirements:",
        "1. Break dialogue into crisp, readable 1-to-2 line cinema subtitle cues with exact startSec and endSec timestamps (decimal seconds) matching when the words are actually spoken.",
        "2. Transcribe originalText accurately.",
        `3. Translate each cue into ${directive} in hinglishText. Make sure Hinglish reads effortlessly like natural spoken Bollywood/OTT subtitles in English letters (zero Devanagari unless mode is Hindi).`,
        "4. Optionally identify a short speaker label (e.g. 'Maya', 'Marcus', or 'Speaker 1') if multiple voices speak.",
        glossaryHint,
      ]
        .filter(Boolean)
        .join("\n");

      const reqConfig = {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguage: { type: Type.STRING },
              cues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startSec: { type: Type.NUMBER },
                    endSec: { type: Type.NUMBER },
                    speaker: { type: Type.STRING },
                    originalText: { type: Type.STRING },
                    hinglishText: { type: Type.STRING },
                  },
                  required: ["startSec", "endSec", "originalText", "hinglishText"],
                },
              },
            },
            required: ["detectedLanguage", "cues"],
          },
        },
      };

      const response = await withTransientRetry(() =>
        ai.models.generateContent({ model: "gemini-4-hydrogen", ...reqConfig })
      ).catch((err) => {
        if (!isTransientError(err)) throw err;
        return withTransientRetry(() =>
          ai.models.generateContent({ model: "gemini-3.1-flash-lite", ...reqConfig })
        );
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        detectedLanguage?: string;
        cues?: Array<{
          startSec: number;
          endSec: number;
          speaker?: string;
          originalText: string;
          hinglishText: string;
        }>;
      };

      const cues = (parsed.cues ?? [])
        .map((c, idx) => ({
          id: `cue_${idx + 1}_${Date.now()}`,
          startSec: Math.max(0, Number(c.startSec) || 0),
          endSec: Math.max((Number(c.startSec) || 0) + 0.4, Number(c.endSec) || (Number(c.startSec) || 0) + 2.2),
          speaker: c.speaker?.trim() || undefined,
          originalText: c.originalText?.trim() || "",
          hinglishText: c.hinglishText?.trim() || "",
        }))
        .filter((c) => c.hinglishText.length > 0 || c.originalText.length > 0)
        .sort((a, b) => a.startSec - b.startSec);

      return res.json({
        detectedLanguage: parsed.detectedLanguage || "Auto-detected",
        cues,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 3. Optional 1-click English Movie Dialogue Sample Clip (cached in memory so retries use zero quota)
  let cachedDemoClip: { title: string; audioBase64: string; mimeType: string } | null = null;

  app.post("/api/subtitles/demo-clip", async (_req, res) => {
    try {
      if (cachedDemoClip) {
        return res.json(cachedDemoClip);
      }

      const buildTtsRequest = (model: string) => ({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: "Maya: Marcus, telemetry just dropped on the starboard array! We have less than sixty seconds before we lose the signal.",
                speechMetadata: {
                  speaker: "Maya",
                  style: "Urgent, clear female astronaut speaking in a sci-fi movie",
                },
              },
              {
                text: "Marcus: Stay calm, Maya. I am rerouting backup power through the main core right now.",
                speechMetadata: {
                  speaker: "Marcus",
                  style: "Deep, steady male engineer staying calm under pressure",
                },
              },
              {
                text: "Maya: Wait, the thermal shield is overheating! If that relay fails, we will have to land the shuttle manually.",
                speechMetadata: {
                  speaker: "Maya",
                  style: "Tense, dramatic female movie lead",
                },
              },
              {
                text: "Marcus: Not on my watch. Lock channel four and brace for manual ignition on my mark!",
                speechMetadata: {
                  speaker: "Marcus",
                  style: "Confident, heroic male cinema dialogue",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: "Maya",
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
                },
                {
                  speaker: "Marcus",
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: "Charon" } },
                },
              ],
            },
          },
        },
      });

      const response = await withTransientRetry(() =>
        v1betaAi.models.generateContent(buildTtsRequest("gemini-3.8-flash-tts"))
      ).catch(() =>
        withTransientRetry(() =>
          v1betaAi.models.generateContent(buildTtsRequest("gemini-3.8-flash-lite-tts"))
        )
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: "Could not generate sample clip." });
      }

      cachedDemoClip = {
        title: "Orbital Station Alert (English Movie Scene)",
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      };

      return res.json(cachedDemoClip);
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Mount Vite middleware in dev or serve built assets in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = http.createServer(app);

  // Helper: Lightly polish a finalized Hindi translation into cinema-grade natural Hinglish
  const polishHinglishFromHindi = async (
    hindiText: string,
    originalText: string,
    glossary: string
  ): Promise<string> => {
    const cleanHi = hindiText.trim();
    if (!cleanHi) return "";
    const glossaryHint = glossary ? ` Keep these names exact: ${glossary}.` : "";
    const origHint = originalText.trim()
      ? `\nOriginal dialogue: ${originalText.trim()}`
      : "";
    const prompt = `Convert this Hindi movie subtitle into super-natural, conversational Hinglish (everyday spoken Hindi written ONLY in Latin/English letters, zero Devanagari script, keeping common modern English words like signal, plan, time, sorry, please naturally mixed).${glossaryHint} Output ONLY the single subtitle line with no quotes or labels.${origHint}\nHindi: ${cleanHi}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);
    try {
      const res = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          abortSignal: controller.signal,
        },
      });
      const out = (res.text ?? "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, " ");
      // Never accept Devanagari output in Hinglish mode
      if (!out || /[\u0900-\u097F]/.test(out)) {
        return "";
      }
      return out;
    } catch {
      return "";
    } finally {
      clearTimeout(timeout);
    }
  };

  // WebSocket Server: Real-Time 100%-Synced Hinglish Subtitles powered by gemini-4-live-translate
  // (Streams pure text subtitles — all model audio bytes are dropped server-side!)
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (url.pathname === "/ws/live-subtitles") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", async (clientWs: WebSocket, request) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    let mode = url.searchParams.get("mode") || "hinglish";
    let glossary = (url.searchParams.get("glossary") || "").trim();

    let session: Awaited<ReturnType<typeof v1betaAi.live.connect>> | null = null;
    let activeTargetLang = mode === "english" ? "en" : "hi";
    let isClosed = false;
    let isReconnecting = false;

    let pendingInput = "";
    let pendingOutput = "";
    let pauseFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let entrySeq = 0;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const formatForMode = (rawOutput: string): string => {
      const cleaned = rawOutput.replace(/\s+/g, " ").trim();
      if (!cleaned) return "";
      if (mode === "hinglish") {
        return devanagariToHinglish(cleaned);
      }
      return cleaned;
    };

    const flushCurrentTurn = () => {
      if (pauseFlushTimer) {
        clearTimeout(pauseFlushTimer);
        pauseFlushTimer = null;
      }

      const rawOut = pendingOutput.replace(/\s+/g, " ").trim();
      const rawIn = pendingInput.replace(/\s+/g, " ").trim();
      pendingOutput = "";
      pendingInput = "";

      if (!rawOut) return;

      const instantSubtitle = formatForMode(rawOut);
      if (!instantSubtitle) return;

      const id = `sub_${Date.now()}_${++entrySeq}`;
      sendSafe({
        type: "final",
        id,
        originalText: rawIn,
        hinglishText: instantSubtitle,
      });

      // Non-blocking cinema polish in Hinglish mode for complete phrases
      if (mode === "hinglish" && rawOut.length >= 10) {
        const snapshotGlossary = glossary;
        polishHinglishFromHindi(rawOut, rawIn, snapshotGlossary)
          .then((polished) => {
            if (
              !isClosed &&
              polished &&
              polished.toLowerCase() !== instantSubtitle.toLowerCase()
            ) {
              sendSafe({
                type: "polish",
                id,
                hinglishText: polished,
              });
            }
          })
          .catch(() => {
            // Instant transliterated Hinglish is already shown on screen
          });
      }
    };

    const connectTranslateSession = async (targetLang: string) => {
      isReconnecting = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        session = null;
      }

      activeTargetLang = targetLang;

      const liveConfig: Record<string, unknown> = {
        // gemini-4-live-translate requires AUDIO modality; we drop all audio bytes on the server
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: targetLang,
          echoTargetLanguage: false,
        },
      };

      if (glossary) {
        liveConfig.systemInstruction = `Keep these character and proper names unchanged: ${glossary}.`;
      }

      try {
        const newSession = await v1betaAi.live.connect({
          model: "gemini-4-live-translate",
          config: liveConfig as Parameters<typeof v1betaAi.live.connect>[0]["config"],
          callbacks: {
            onopen: () => {
              isReconnecting = false;
              sendSafe({ type: "ready", mode });
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosed) return;
              const content = message.serverContent;
              if (!content) return;

              // Note: Intentionally ignore content.modelTurn audio parts — pure subtitle app!

              // 1. Live source speech transcript (e.g. English movie dialogue)
              const inChunk = content.inputTranscription?.text;
              if (inChunk) {
                pendingInput = `${pendingInput}${inChunk}`.replace(/\s+/g, " ");
                const cleanIn = pendingInput.trim();
                if (cleanIn) {
                  sendSafe({
                    type: "interimRaw",
                    originalText: cleanIn,
                  });
                }
              }

              // 2. Real-time simultaneous translation transcript (e.g. Hindi -> instant Hinglish!)
              const outChunk = content.outputTranscription?.text;
              if (outChunk) {
                pendingOutput = `${pendingOutput}${outChunk}`.replace(/\s+/g, " ");
                const instantText = formatForMode(pendingOutput);
                if (instantText) {
                  sendSafe({
                    type: "interim",
                    originalText: pendingInput.trim(),
                    hinglishText: instantText,
                  });
                }

                const trimmedOut = pendingOutput.trim();
                const words = trimmedOut.split(/\s+/).filter(Boolean).length;
                const endsSentence = /[.!?।]$/.test(trimmedOut);

                if ((endsSentence && words >= 4) || words >= 18) {
                  flushCurrentTurn();
                } else {
                  if (pauseFlushTimer) clearTimeout(pauseFlushTimer);
                  pauseFlushTimer = setTimeout(() => {
                    flushCurrentTurn();
                  }, 1200);
                }
              }

              // 3. Turn boundary -> finalize immediately
              if (content.turnComplete && pendingOutput.trim()) {
                flushCurrentTurn();
              }
            },
            onerror: (err: unknown) => {
              const { message } = formatApiError(err);
              sendSafe({ type: "error", message });
            },
            onclose: () => {
              if (pendingOutput.trim()) {
                flushCurrentTurn();
              }
              if (!isReconnecting && !isClosed) {
                sendSafe({ type: "closed" });
              }
            },
          },
        });

        if (isClosed) {
          newSession.close();
          return;
        }
        session = newSession;
      } catch (err) {
        isReconnecting = false;
        const { message } = formatApiError(err);
        sendSafe({ type: "error", message });
        clientWs.close();
      }
    };

    await connectTranslateSession(activeTargetLang);

    clientWs.on("message", (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          mode?: string;
          glossary?: string;
        };
        if (msg.type === "audio" && msg.audio) {
          if (session && !isReconnecting) {
            session.sendRealtimeInput({
              audio: {
                data: msg.audio,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          }
        } else if (msg.type === "config") {
          const prevTargetLang = activeTargetLang;
          if (msg.mode) mode = msg.mode;
          if (typeof msg.glossary === "string") glossary = msg.glossary.trim();
          const nextTargetLang = mode === "english" ? "en" : "hi";
          if (nextTargetLang !== prevTargetLang) {
            flushCurrentTurn();
            connectTranslateSession(nextTargetLang).catch(() => {});
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    const cleanup = () => {
      isClosed = true;
      if (pauseFlushTimer) clearTimeout(pauseFlushTimer);
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        session = null;
      }
    };

    clientWs.on("close", cleanup);
    clientWs.on("error", cleanup);
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`VoxDub Studio (Hinglish Live Subtitles) running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
