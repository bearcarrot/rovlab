import { useCallback, useEffect, useRef, useState } from "react";
import { PictureInPicture2 } from "lucide-react";
import type { HeroSummary } from "@/types/hero";
import type { LaneColumn } from "./LaneGrid";
import type { LaneGrid as LaneGridData } from "./laneGrid";

const WIDTH = 1280;
const HEIGHT = 720;
const TIER_COLORS: Record<string, string> = {
  "S+": "#DC2626",
  S: "#F97316",
  A: "#EAB308",
  B: "#22C55E",
  C: "#3B82F6",
};
const DIFFICULTY: Record<string, { color: string; label: string }> = {
  easy: { color: "#16A34A", label: "ง่าย" },
  medium: { color: "#EAB308", label: "ปานกลาง" },
  hard: { color: "#EF4444", label: "ยาก" },
};

// iOS WebKit refuses Picture-in-Picture for a <video> backed by a MediaStream
// (canvas.captureStream() included), so on WebKit we record a short in-memory clip
// of the canvas and play that as a normal looping blob video instead.
const RECORD_MS = 1500;
const RECORD_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

type WebKitVideoElement = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: "picture-in-picture" | "inline") => boolean;
  webkitSetPresentationMode?: (mode: "picture-in-picture" | "inline") => void;
  webkitPresentationMode?: "picture-in-picture" | "inline" | "fullscreen";
};

// Cross-origin images must be requested with CORS or they taint the canvas, which
// makes captured/recorded frames blank. Without CORS headers the image simply fails
// to load and the initials fallback is drawn instead.
function needsCors(url: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

function waitForFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      resolve();
      return;
    }
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("error", onError);
    };
    const onLoadedData = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(video.error ?? new Error("Canvas video failed to load"));
    };
    video.addEventListener("loadeddata", onLoadedData, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

export function OfficialTierListPiP({
  grid,
  columns,
  patch,
  rankLabel,
}: {
  grid: LaneGridData<HeroSummary>;
  columns: LaneColumn[];
  patch: string;
  rankLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageCache = useRef(new Map<string, HTMLImageElement>());
  const drawRef = useRef<() => void>(() => {});
  const streamRef = useRef<MediaStream | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const enteredRef = useRef(false);
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const getImage = useCallback((url?: string) => {
    if (!url) return null;
    const cached = imageCache.current.get(url);
    if (cached) return cached;
    const img = new Image();
    if (needsCors(url)) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => drawRef.current();
    img.onerror = () => drawRef.current();
    imageCache.current.set(url, img);
    img.src = url;
    return img;
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#0A0B0E";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#14161B";
    ctx.beginPath();
    ctx.roundRect(18, 18, WIDTH - 36, HEIGHT - 36, 18);
    ctx.fill();

    // Page heading and metadata follow the real Official Tier List page.
    ctx.fillStyle = "#E8A33D";
    ctx.font = '700 20px "Kanit", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("RoV LAB", 42, 57);
    ctx.fillStyle = "#F4F5F7";
    ctx.font = '600 30px "Kanit", sans-serif';
    ctx.fillText("Tier List", 42, 94);
    ctx.fillStyle = "#9AA3B2";
    ctx.font = '14px "IBM Sans Thai", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(`Patch ${patch}  ·  ${rankLabel}`, WIDTH - 44, 88);
    ctx.textAlign = "left";

    // Same difficulty legend shown above LaneGrid on the page.
    let legendX = 42;
    ctx.fillStyle = "#747D8C";
    ctx.font = '12px "IBM Sans Thai", sans-serif';
    ctx.fillText("กรอบสี:", legendX, 128);
    legendX += 52;
    (["easy", "medium", "hard"] as const).forEach((key) => {
      const item = DIFFICULTY[key];
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(legendX, 117, 11, 11, 2);
      ctx.fill();
      ctx.fillStyle = "#9AA3B2";
      ctx.fillText(item.label, legendX + 17, 128);
      legendX += key === "medium" ? 91 : 65;
    });

    const left = 34;
    const top = 148;
    const labelWidth = 56;
    const contentWidth = WIDTH - left * 2;
    const laneCount = Math.max(columns.length + (grid.hasUnassigned ? 1 : 0), 1);
    const columnWidth = (contentWidth - labelWidth - (laneCount - 1) * 6) / laneCount;
    const iconSize = 40;
    const iconGap = 4;
    const cellPadding = 6;
    const maxPerLine = Math.max(1, Math.floor((columnWidth - cellPadding * 2 + iconGap) / (iconSize + iconGap)));

    const laneEntries = [
      ...columns.map((column) => ({ code: column.code, label: column.label, icon: column.icon })),
      ...(grid.hasUnassigned ? [{ code: "other", label: "อื่นๆ", icon: undefined }] : []),
    ];
    const rowHeights = grid.rows.map((row) => {
      let lines = 1;
      laneEntries.forEach((lane) => {
        const heroes = lane.code === "other" ? row.unassigned : row.cells[lane.code] ?? [];
        lines = Math.max(lines, Math.ceil(heroes.length / maxPerLine));
      });
      return Math.max(56, lines * (iconSize + iconGap) + cellPadding * 2);
    });
    const headerHeight = 42;
    const rowGap = 6;
    const availableHeight = HEIGHT - top - 42;
    const naturalHeight = headerHeight + rowHeights.reduce((sum, h) => sum + h, 0) + rowGap * grid.rows.length;
    const scale = Math.min(1, availableHeight / Math.max(naturalHeight, 1));
    const scaledLabelWidth = labelWidth * scale;
    const scaledColumnWidth = columnWidth * scale;
    const scaledHeaderHeight = headerHeight * scale;
    const scaledIcon = iconSize * scale;
    const scaledGap = iconGap * scale;
    const scaledPadding = cellPadding * scale;
    const scaledRowGap = rowGap * scale;
    const gridLeft = left;
    let y = top;

    // Lane headers use the same compact bordered surface and icon + label treatment as LaneGrid.
    ctx.fillStyle = "#20242C";
    ctx.beginPath();
    ctx.roundRect(gridLeft, y, scaledLabelWidth, scaledHeaderHeight, 8);
    ctx.fill();
    ctx.fillStyle = "#8D96A5";
    ctx.font = `600 ${Math.max(10, 12 * scale)}px "IBM Sans Thai", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("TIER", gridLeft + scaledLabelWidth / 2, y + scaledHeaderHeight / 2 + 4 * scale);

    laneEntries.forEach((lane, index) => {
      const x = gridLeft + scaledLabelWidth + 6 * scale + index * (scaledColumnWidth + 6 * scale);
      ctx.fillStyle = "#1C1F26";
      ctx.strokeStyle = "#303641";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, scaledColumnWidth, scaledHeaderHeight, 8);
      ctx.fill();
      ctx.stroke();
      const laneIcon = getImage(lane.icon);
      const text = lane.label;
      const iconDrawSize = 18 * scale;
      const textWidth = ctx.measureText(text).width;
      const groupWidth = (laneIcon?.complete && laneIcon.naturalWidth > 0 ? iconDrawSize + 6 * scale : 0) + textWidth;
      let itemX = x + (scaledColumnWidth - groupWidth) / 2;
      if (laneIcon?.complete && laneIcon.naturalWidth > 0) {
        ctx.drawImage(laneIcon, itemX, y + (scaledHeaderHeight - iconDrawSize) / 2, iconDrawSize, iconDrawSize);
        itemX += iconDrawSize + 6 * scale;
      }
      ctx.fillStyle = "#E5E7EB";
      ctx.font = `600 ${Math.max(10, 12 * scale)}px "IBM Sans Thai", sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(text, itemX, y + scaledHeaderHeight / 2 + 4 * scale, scaledColumnWidth - 10 * scale);
    });
    y += scaledHeaderHeight + scaledRowGap;

    grid.rows.forEach((row, rowIndex) => {
      const rowHeight = rowHeights[rowIndex] * scale;
      const tierColor = row.color ?? TIER_COLORS[row.label] ?? "#64748B";
      ctx.fillStyle = "#1C1F26";
      ctx.beginPath();
      ctx.roundRect(gridLeft, y, scaledLabelWidth, rowHeight, 7);
      ctx.fill();
      ctx.fillStyle = tierColor;
      ctx.beginPath();
      ctx.roundRect(gridLeft, y, scaledLabelWidth, rowHeight, 7);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${Math.max(12, 18 * scale)}px "IBM Sans Thai", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(row.label, gridLeft + scaledLabelWidth / 2, y + rowHeight / 2 + 6 * scale, scaledLabelWidth - 6 * scale);

      laneEntries.forEach((lane, laneIndex) => {
        const x = gridLeft + scaledLabelWidth + 6 * scale + laneIndex * (scaledColumnWidth + 6 * scale);
        const cellWidth = scaledColumnWidth;
        ctx.fillStyle = "#1C1F26";
        ctx.beginPath();
        ctx.roundRect(x, y, cellWidth, rowHeight, 7);
        ctx.fill();
        const heroes = lane.code === "other" ? row.unassigned : row.cells[lane.code] ?? [];
        heroes.forEach((hero, heroIndex) => {
          const perLine = maxPerLine;
          const line = Math.floor(heroIndex / perLine);
          const col = heroIndex % perLine;
          const totalInLine = Math.min(perLine, heroes.length - line * perLine);
          const lineWidth = totalInLine * scaledIcon + Math.max(0, totalInLine - 1) * scaledGap;
          const startX = x + Math.max(scaledPadding, (cellWidth - lineWidth) / 2);
          const iconX = startX + col * (scaledIcon + scaledGap);
          const iconY = y + scaledPadding + line * (scaledIcon + scaledGap);
          const img = getImage(hero.icon);
          ctx.fillStyle = "#303744";
          ctx.beginPath();
          ctx.roundRect(iconX, iconY, scaledIcon, scaledIcon, 7 * scale);
          ctx.fill();
          if (img?.complete && img.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(iconX, iconY, scaledIcon, scaledIcon, 7 * scale);
            ctx.clip();
            ctx.drawImage(img, iconX, iconY, scaledIcon, scaledIcon);
            ctx.restore();
          } else {
            ctx.fillStyle = "#E8EAF0";
            ctx.font = `700 ${Math.max(9, 12 * scale)}px "IBM Sans Thai", sans-serif`;
            ctx.textAlign = "center";
            ctx.fillText(hero.name.slice(0, 2).toUpperCase(), iconX + scaledIcon / 2, iconY + scaledIcon / 2 + 4 * scale);
          }
          const difficulty = DIFFICULTY[hero.difficulty];
          if (difficulty) {
            ctx.strokeStyle = difficulty.color;
            ctx.lineWidth = Math.max(1, 1.5 * scale);
            ctx.beginPath();
            ctx.roundRect(iconX + 0.5, iconY + 0.5, scaledIcon - 1, scaledIcon - 1, 7 * scale);
            ctx.stroke();
          }
        });
      });
      y += rowHeight + scaledRowGap;
    });
    ctx.textAlign = "left";
    ctx.fillStyle = "#747D8C";
    ctx.font = '12px "IBM Sans Thai", sans-serif';
    ctx.fillText("RoV LAB — Better Tools, Better Wins", 42, HEIGHT - 31);
  }, [grid, columns, patch, rankLabel, getImage]);
  drawRef.current = draw;

  // Record a short in-memory clip of the current canvas (never uploaded or persisted).
  // The 1px corner toggle between two near-identical colours forces the canvas to emit
  // frames even though the picture itself is static.
  // Each step is tagged (via `step`) so a failure on a physical device says where it happened.
  const recordSnapshot = useCallback(async (step: { current: string }): Promise<Blob> => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    step.current = "recorder-check";
    if (!canvas || !ctx || typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is unavailable");
    }
    const mimeType = RECORD_MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
    step.current = `captureStream(mime=${mimeType ?? "default"})`;
    const stream = canvas.captureStream(10);
    try {
      step.current = `new MediaRecorder(mime=${mimeType ?? "default"})`;
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          videoBitsPerSecond: 1_500_000,
        });
      } catch {
        // Some Safari versions reject the options bag; retry with the browser default.
        recorder = new MediaRecorder(stream);
      }
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const done = new Promise<void>((resolve, reject) => {
        recorder.onerror = () => reject(new Error("MediaRecorder error event"));
        recorder.onstop = () => resolve();
      });

      step.current = "recorder.start";
      draw();
      recorder.start(250);
      let flip = false;
      const timer = window.setInterval(() => {
        flip = !flip;
        ctx.fillStyle = flip ? "#0A0B0E" : "#0A0B0F";
        ctx.fillRect(0, 0, 1, 1);
      }, 100);
      step.current = "recording";
      try {
        await new Promise<void>((resolve) => window.setTimeout(resolve, RECORD_MS));
      } finally {
        window.clearInterval(timer);
        if (recorder.state !== "inactive") recorder.stop();
      }
      step.current = "recorder.stop";
      await done;
      const type = recorder.mimeType || mimeType || "video/mp4";
      const blob = new Blob(chunks, { type });
      step.current = `blob(size=${blob.size}, type=${type}, chunks=${chunks.length})`;
      if (blob.size === 0) throw new Error("recorder produced no frames");
      return blob;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
    }
  }, [draw]);

  const stopStream = useCallback(() => {
    enteredRef.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const video = videoRef.current as WebKitVideoElement | null;
    if (video) {
      if (video.webkitPresentationMode === "picture-in-picture") {
        video.webkitSetPresentationMode?.("inline");
      }
      video.pause();
      video.srcObject = null;
      if (blobUrlRef.current) {
        video.removeAttribute("src");
        video.load();
      }
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setActive(false);
    setPrepared(false);
  }, []);

  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    const supportsNativePiP =
      typeof document !== "undefined" &&
      document.pictureInPictureEnabled === true &&
      typeof HTMLVideoElement !== "undefined" &&
      typeof HTMLVideoElement.prototype.requestPictureInPicture === "function";
    // Safari can report false before a video has loaded metadata. Detect API presence here;
    // verify the actual presentation mode only after the canvas video is playing.
    const supportsWebKitPiP =
      typeof video?.webkitSupportsPresentationMode === "function" &&
      typeof video?.webkitSetPresentationMode === "function";
    setSupported(
      typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function" &&
      (supportsNativePiP || supportsWebKitPiP)
    );
  }, []);

  // WebKit never fires `leavepictureinpicture`; it only fires `webkitpresentationmodechanged`.
  // Without this the button stays on "close" after the user dismisses the iOS PiP window.
  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return;
    const onWebKitMode = () => {
      if (video.webkitPresentationMode === "picture-in-picture") {
        enteredRef.current = true;
        setActive(true);
        setStatus("เปิดหน้าต่าง PiP แล้ว");
      } else if (enteredRef.current) {
        stopStream();
        setStatus("ปิด PiP แล้ว");
      }
    };
    const onLeave = () => {
      stopStream();
      setStatus("ปิด PiP แล้ว");
    };
    // Looping is requested via the `loop` property, but restart manually if a browser ends the clip.
    const onEnded = () => {
      if (blobUrlRef.current) {
        video.currentTime = 0;
        void video.play().catch(() => {});
      }
    };
    video.addEventListener("webkitpresentationmodechanged", onWebKitMode);
    video.addEventListener("leavepictureinpicture", onLeave);
    video.addEventListener("ended", onEnded);
    return () => {
      video.removeEventListener("webkitpresentationmodechanged", onWebKitMode);
      video.removeEventListener("leavepictureinpicture", onLeave);
      video.removeEventListener("ended", onEnded);
    };
  }, [stopStream]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
  }, []);

  const openPiP = async () => {
    const canvas = canvasRef.current;
    const video = videoRef.current as WebKitVideoElement | null;
    if (!canvas || !video || !supported || busy) return;

    // Stage 2: the video is already playing and has a decoded frame. Keep the
    // actual PiP API call synchronous with this second tap on iOS Safari.
    if (prepared) {
      try {
        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
          throw new DOMException("The canvas video has no decoded frame yet", "InvalidStateError");
        }
        const supportsWebKitPiP =
          typeof video.webkitSupportsPresentationMode === "function" &&
          video.webkitSupportsPresentationMode("picture-in-picture");
        if (supportsWebKitPiP && typeof video.webkitSetPresentationMode === "function") {
          video.webkitSetPresentationMode("picture-in-picture");
          setStatus("กำลังเปิดหน้าต่าง PiP…");
          // Safari reports no error when it refuses, so check the resulting mode ourselves.
          window.setTimeout(() => {
            if (video.webkitPresentationMode === "picture-in-picture") {
              enteredRef.current = true;
              setActive(true);
            } else if (!enteredRef.current) {
              setStatus("Safari ไม่เปิด PiP ให้วิดีโอนี้ (ไม่มี error ส่งกลับมา)");
            }
          }, 800);
        } else if (typeof video.requestPictureInPicture === "function") {
          void video.requestPictureInPicture().then(() => {
            enteredRef.current = true;
            setActive(true);
            setStatus("เปิดหน้าต่าง PiP แล้ว");
          }).catch((error: unknown) => {
            const name = error instanceof DOMException ? error.name : "PiPError";
            const message = error instanceof Error ? error.message : String(error);
            setStatus(`เปิด PiP ไม่สำเร็จ (${name}): ${message}`);
          });
        } else {
          throw new Error("PiP API is unavailable");
        }
      } catch (error) {
        const errorName = error instanceof DOMException ? error.name : "PiPError";
        const errorMessage = error instanceof Error ? error.message : String(error);
        setStatus(`เปิด PiP ไม่สำเร็จ (${errorName}): ${errorMessage}`);
      }
      return;
    }

    // Stage 1: prepare a playing video with a decoded frame. PiP cannot start while
    // the video is still HAVE_NOTHING.
    setBusy(true);
    const step = { current: "start" };
    let probe = "";
    try {
      stopStream();
      setStatus("กำลังเตรียมวิดีโอ…");
      draw();
      video.muted = true;

      let mode = "stream";
      if (typeof video.webkitSetPresentationMode === "function" && typeof MediaRecorder !== "undefined") {
        // WebKit (iOS/iPadOS/macOS Safari): play a recorded blob, not a MediaStream.
        const recorded = await recordSnapshot(step);
        // Safari's recorder reports a type with a codecs parameter (e.g. "video/mp4; codecs=avc1.42000a").
        // Re-wrap with the bare container type so <video> does not reject the blob on the codecs string.
        const baseType = (recorded.type.split(";")[0] || "video/mp4").trim();
        const blob = new Blob([recorded], { type: baseType });
        probe = ` canPlay(${baseType})=${video.canPlayType(baseType) || "no"}`;
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        mode = baseType.includes("mp4") ? "mp4" : "webm";
        step.current = `video.src(${recorded.type} -> ${baseType}, ${blob.size}B)`;
        video.srcObject = null;
        video.loop = true;
        video.src = url;
      } else {
        // Chromium and other browsers: the canvas stream works directly.
        step.current = "captureStream";
        const stream = canvas.captureStream(1);
        streamRef.current = stream;
        video.loop = false;
        video.srcObject = stream;
      }

      step.current += " > play/loadeddata";
      await Promise.all([video.play(), waitForFrame(video)]);
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
        throw new DOMException("Safari has not decoded a canvas frame", "InvalidStateError");
      }
      setPrepared(true);
      setStatus(`พร้อมแล้ว (${mode}) แตะ “เปิด PiP” อีกครั้งเพื่อเปิดหน้าต่างลอย`);
    } catch (error) {
      const errorName = error instanceof DOMException ? error.name : "PiPError";
      const errorMessage = error instanceof Error ? error.message : String(error);
      // The <video> element's own MediaError tells a bad source (code 4) apart from a play() rejection.
      const mediaErr = video.error ? ` mediaError=${video.error.code}${video.error.message ? ` "${video.error.message}"` : ""}` : "";
      const ready = ` readyState=${video.readyState} networkState=${video.networkState}`;
      stopStream();
      setStatus(`เตรียมวิดีโอไม่สำเร็จ [${step.current}] (${errorName}): ${errorMessage}${mediaErr}${ready}${probe}`);
    } finally {
      setBusy(false);
    }
  };

  const closePiP = async () => {
    try {
      const video = videoRef.current as WebKitVideoElement | null;
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video?.webkitPresentationMode === "picture-in-picture") {
        video.webkitSetPresentationMode?.("inline");
      }
    } catch {
      // The OS/browser may already have closed the PiP window.
    }
    stopStream();
    setStatus("ปิด PiP แล้ว");
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-bg-surface px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <PictureInPicture2 className="h-4 w-4 shrink-0 text-accent" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-text">Tier List PiP</p>
          <p className="break-words text-xs text-text-faint">
            {status || (supported ? "เปิด Tier List เป็นหน้าต่างลอยระหว่างเล่นเกม" : "Browser นี้อาจไม่รองรับ Video PiP")}
          </p>
        </div>
      </div>
      {active ? (
        <button type="button" onClick={closePiP} className="min-h-9 shrink-0 rounded-lg border border-border px-3 text-sm font-medium text-text hover:bg-bg-raised">
          ปิด PiP
        </button>
      ) : (
        <button type="button" onClick={openPiP} disabled={!supported || busy || grid.rows.length === 0} className="min-h-9 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "กำลังเตรียม…" : prepared ? "เปิด PiP" : "เตรียม PiP"}
        </button>
      )}
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" aria-hidden="true" />
      <video
        ref={videoRef}
        muted
        playsInline
        className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
        aria-hidden="true"
      />
    </div>
  );
}
