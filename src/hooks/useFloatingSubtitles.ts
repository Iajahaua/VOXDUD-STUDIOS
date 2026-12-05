import { useCallback, useEffect, useRef, useState } from "react";
import { SubtitleStyleConfig } from "../types";

interface DocumentPiPWindow extends Window {
  document: Document;
}

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<DocumentPiPWindow>;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export interface FloatingSubtitleContent {
  hinglishText: string;
  originalText: string;
  speaker?: string;
  isLive: boolean;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;
  return lines.slice(lines.length - maxLines);
}

/**
 * Provides an Always-On-Top Floating Subtitle Bar that stays visible on screen
 * even when the user watches movies/videos in YouTube, Netflix, VLC, or another browser tab.
 * Uses Document Picture-in-Picture (Chrome/Edge desktop) with a background-safe 250ms
 * Canvas Video PiP heartbeat fallback so subtitles never freeze in background tabs.
 */
export function useFloatingSubtitles(
  content: FloatingSubtitleContent,
  style: SubtitleStyleConfig
) {
  const [isFloating, setIsFloating] = useState(false);
  const [floatingMode, setFloatingMode] = useState<"doc-pip" | "video-pip" | null>(null);
  const [floatError, setFloatError] = useState<string | null>(null);

  const pipWindowRef = useRef<DocumentPiPWindow | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const latestContentRef = useRef<FloatingSubtitleContent>(content);
  const latestStyleRef = useRef<SubtitleStyleConfig>(style);

  latestContentRef.current = content;
  latestStyleRef.current = style;

  // Render crisp Hinglish subtitles onto the hidden 1280x220 Canvas for Video PiP
  const drawSubtitleCanvas = useCallback(
    (data: FloatingSubtitleContent, cfg: SubtitleStyleConfig) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;

      // Cinema bar background
      ctx.fillStyle = cfg.theme === "translucent" ? "#0B0F17" : "#05070B";
      ctx.fillRect(0, 0, W, H);

      // Subtle top hairline
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(0, 0, W, 2);

      const primaryColor = cfg.theme === "yellow" ? "#FDE047" : "#FFFFFF";
      const fontSizeMap = { sm: 34, md: 42, lg: 50, xl: 58 };
      const mainSize = fontSizeMap[cfg.size] || 44;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const displayHinglish =
        data.hinglishText.trim() ||
        (data.isLive
          ? "Sun raha hoon... live Hinglish subtitles yahan aayenge"
          : "Live subtitles paused — Start Live Subtitles to begin");

      ctx.font = `700 ${mainSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
      const lines = wrapTextLines(ctx, displayHinglish, W - 96, 2);

      const showOrig = cfg.showOriginal && Boolean(data.originalText.trim());
      const centerY = showOrig ? H * 0.42 : H * 0.52;
      const lineGap = mainSize * 1.24;

      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillStyle = primaryColor;

      lines.forEach((line, idx) => {
        const y =
          lines.length === 1
            ? centerY
            : centerY + (idx - 0.5) * lineGap;
        ctx.strokeText(line, W / 2, y);
        ctx.fillText(line, W / 2, y);
      });

      if (showOrig) {
        ctx.font = `500 24px "DM Sans", -apple-system, sans-serif`;
        ctx.fillStyle = "rgba(203, 213, 225, 0.85)";
        const origLine = wrapTextLines(ctx, data.originalText, W - 120, 1)[0] || "";
        ctx.fillText(origLine, W / 2, H - 30);
      }
    },
    []
  );

  const syncDocPipDom = useCallback(
    (data: FloatingSubtitleContent, cfg: SubtitleStyleConfig) => {
      const pipWin = pipWindowRef.current;
      if (!pipWin || pipWin.closed) return;
      const doc = pipWin.document;
      const mainEl = doc.getElementById("vox-pip-main");
      const origEl = doc.getElementById("vox-pip-orig");
      const rootEl = doc.getElementById("vox-pip-root");

      const sizePx = { sm: "18px", md: "22px", lg: "26px", xl: "30px" }[cfg.size];
      const textColor = cfg.theme === "yellow" ? "#FDE047" : "#FFFFFF";

      if (rootEl) {
        rootEl.style.background =
          cfg.theme === "translucent" ? "rgba(11, 15, 23, 0.94)" : "#05070B";
      }
      if (mainEl) {
        mainEl.style.fontSize = sizePx;
        mainEl.style.color = textColor;
        mainEl.textContent =
          data.hinglishText.trim() ||
          (data.isLive
            ? "Sun raha hoon... live Hinglish subtitles yahan aayenge"
            : "Start Live Subtitles to see real-time Hinglish");
      }
      if (origEl) {
        origEl.style.display =
          cfg.showOriginal && data.originalText.trim() ? "block" : "none";
        origEl.textContent = data.originalText.trim();
      }
    },
    []
  );

  // Sync content updates immediately to Document PiP or Video PiP Canvas
  useEffect(() => {
    if (floatingMode === "doc-pip") {
      syncDocPipDom(content, style);
    } else if (floatingMode === "video-pip") {
      drawSubtitleCanvas(content, style);
    }
  }, [content, drawSubtitleCanvas, floatingMode, style, syncDocPipDom]);

  // Background-safe 250ms heartbeat repaint so Video PiP NEVER freezes when user switches to another movie tab
  useEffect(() => {
    if (floatingMode !== "video-pip") return;
    const timer = setInterval(() => {
      drawSubtitleCanvas(latestContentRef.current, latestStyleRef.current);
    }, 250);
    return () => clearInterval(timer);
  }, [drawSubtitleCanvas, floatingMode]);

  const closeFloating = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
    }
    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // Ignore
      }
    }
    if (pipVideoRef.current) {
      pipVideoRef.current.pause();
      pipVideoRef.current.srcObject = null;
      pipVideoRef.current.remove();
      pipVideoRef.current = null;
    }
    setIsFloating(false);
    setFloatingMode(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
    };
  }, []);

  const openFloating = useCallback(async () => {
    setFloatError(null);

    if (isFloating) {
      await closeFloating();
      return;
    }

    // 1. Prefer Document Picture-in-Picture (cleanest always-on-top subtitle bar!)
    if (
      window.documentPictureInPicture &&
      typeof window.documentPictureInPicture.requestWindow === "function"
    ) {
      try {
        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: 780,
          height: 118,
        });
        pipWindowRef.current = pipWin;

        const doc = pipWin.document;
        doc.title = "Hinglish Live Subtitles";
        doc.body.style.margin = "0";
        doc.body.style.padding = "0";
        doc.body.style.background = "#05070B";
        doc.body.style.overflow = "hidden";
        doc.body.style.fontFamily =
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

        const container = doc.createElement("div");
        container.id = "vox-pip-root";
        container.style.cssText =
          "display:flex;flex-direction:column;align-items:center;justify-content:center;width:100vw;height:100vh;padding:10px 20px;box-sizing:border-box;text-align:center;background:#05070B;";

        const main = doc.createElement("div");
        main.id = "vox-pip-main";
        main.style.cssText =
          "font-size:22px;font-weight:700;line-height:1.3;color:#FFFFFF;text-shadow:0 2px 6px rgba(0,0,0,0.9);";

        const orig = doc.createElement("div");
        orig.id = "vox-pip-orig";
        orig.style.cssText =
          "margin-top:4px;font-size:13px;font-weight:500;color:rgba(203,213,225,0.85);display:none;";

        container.appendChild(main);
        container.appendChild(orig);
        doc.body.appendChild(container);

        syncDocPipDom(latestContentRef.current, latestStyleRef.current);

        pipWin.addEventListener("pagehide", () => {
          pipWindowRef.current = null;
          setIsFloating(false);
          setFloatingMode(null);
        });

        setIsFloating(true);
        setFloatingMode("doc-pip");
        return;
      } catch {
        // Fall through to Universal Video Picture-in-Picture Canvas
      }
    }

    // 2. Universal Canvas -> Video Picture-in-Picture (works across Chrome, Safari, Edge)
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 220;
      canvasRef.current = canvas;
      drawSubtitleCanvas(latestContentRef.current, latestStyleRef.current);

      const stream = canvas.captureStream(15);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      video.style.position = "fixed";
      video.style.width = "1px";
      video.style.height = "1px";
      video.style.opacity = "0";
      video.style.pointerEvents = "none";
      document.body.appendChild(video);
      pipVideoRef.current = video;

      await video.play();

      if (typeof video.requestPictureInPicture !== "function") {
        throw new Error(
          "Floating Picture-in-Picture is not supported in this browser window. Open the app in Chrome/Edge full tab to float subtitles over other tabs."
        );
      }

      await video.requestPictureInPicture();

      video.addEventListener("leavepictureinpicture", () => {
        video.pause();
        video.srcObject = null;
        video.remove();
        pipVideoRef.current = null;
        setIsFloating(false);
        setFloatingMode(null);
      });

      setIsFloating(true);
      setFloatingMode("video-pip");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFloatError(
        msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("allowed")
          ? "Floating Picture-in-Picture is blocked inside embedded preview iframes. Open this app in its own browser tab to float subtitles over YouTube, Netflix, or VLC — meanwhile, the pinned bottom subtitle bar works right here!"
          : msg
      );
      await closeFloating();
    }
  }, [closeFloating, drawSubtitleCanvas, isFloating, syncDocPipDom]);

  return {
    isFloating,
    floatingMode,
    floatError,
    openFloating,
    closeFloating,
    clearFloatError: () => setFloatError(null),
  };
}
