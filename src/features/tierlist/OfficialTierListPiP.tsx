import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, PictureInPicture2 } from "lucide-react";
import type { HeroSummary } from "@/types/hero";
import { loadImage, loadImages } from "@/lib/share-image/assets";
import { COLORS, TIER_COLORS } from "@/lib/share-image/theme";
import type { ImageSource } from "@/lib/share-image/types";
import type { LaneColumn } from "./LaneGrid";
import { useRecentBalance } from "@/features/balance/useRecentBalance";
import type { BalanceKind } from "@/services/balance";
import { THEME_CHANGE_EVENT } from "@/features/settings/preferences";
import type { LaneGrid as LaneGridData } from "./laneGrid";
import { t } from "@/i18n";

const WIDTH = 1280;
const HEIGHT = 720;
const DIFFICULTY: Record<string, { color: string; label: string }> = {
  easy: { color: "#16A34A", label: "ง่าย" },
  medium: { color: "#EAB308", label: "ปานกลาง" },
  hard: { color: "#EF4444", label: "ยาก" },
};

function drawBalanceMark(ctx: CanvasRenderingContext2D, kind: BalanceKind, x: number, y: number, size: number, surface: string, colors: { buff: string; nerf: string; adjust: string; other: string }) {
  ctx.save();
  ctx.fillStyle = surface;
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2 + 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kind === "buff" ? colors.buff : kind === "nerf" ? colors.nerf : kind === "adjust" ? colors.adjust : colors.other;
  if (kind === "buff" || kind === "nerf") {
    ctx.beginPath();
    const up = kind === "buff";
    ctx.moveTo(x + size / 2, y + (up ? 1 : size - 1));
    ctx.lineTo(x + size - 1, y + (up ? size - 1 : 1));
    ctx.lineTo(x + 1, y + (up ? size - 1 : 1));
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(x + size * 0.43, y + size * 0.18, size * 0.14, size * 0.64);
    ctx.fillRect(x + size * 0.18, y + size * 0.43, size * 0.64, size * 0.14);
  }
  ctx.restore();
}

// iOS WebKit refuses Picture-in-Picture for a <video> backed by a MediaStream
// (canvas.captureStream() included), so on WebKit we record a short in-memory clip
// of the canvas and play that as a normal looping blob video instead.
// (Playing the clip needs `blob:` in the CSP `media-src` in vercel.json.)
//
// Formats are recorded and *verified by actually loading them* before being accepted;
// the first one that plays wins.
const RECORD_MS = 1000;
const FRAME_TIMEOUT_MS = 4000;
type RecordAttempt = { mime: string; scale: number };
const RECORD_ATTEMPTS: RecordAttempt[] = [
  { mime: "video/mp4", scale: 1 },
  { mime: "video/mp4;codecs=avc1.640028", scale: 1 },
  { mime: "video/mp4", scale: 0.5 },
  { mime: "video/webm;codecs=vp9", scale: 1 },
  { mime: "video/webm;codecs=vp8", scale: 1 },
  { mime: "video/webm", scale: 1 },
];

type WebKitVideoElement = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: "picture-in-picture" | "inline") => boolean;
  webkitSetPresentationMode?: (mode: "picture-in-picture" | "inline") => void;
  webkitPresentationMode?: "picture-in-picture" | "inline" | "fullscreen";
};

function isIOSStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const isIOS =
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true;
  return isIOS && isStandalone;
}

function sourceWidth(img: ImageSource): number {
  return "naturalWidth" in img ? img.naturalWidth : img.width;
}

function waitForFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("timed out waiting for a decoded frame"));
    }, FRAME_TIMEOUT_MS);
    const cleanup = () => {
      window.clearTimeout(timer);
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
  title = "Tier List",
}: {
  grid: LaneGridData<HeroSummary>;
  columns: LaneColumn[];
  patch: string;
  rankLabel: string;
  title?: string;
}) {
  const recentBalance = useRecentBalance();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Icons go through the same loader as the share-image feature (CORS <img>, then CORS fetch,
  // then a cache-bypassing retry) so a browser-cached copy without CORS headers is recovered
  // and canvas frames are never tainted.
  const imagesRef = useRef(new Map<string, ImageSource | null>());
  const requestedRef = useRef(new Set<string>());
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
    const store = imagesRef.current;
    if (store.has(url)) return store.get(url) ?? null;
    if (!requestedRef.current.has(url)) {
      requestedRef.current.add(url);
      void loadImage(url).then((img) => {
        store.set(url, img);
        drawRef.current();
      });
    }
    return null;
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    // Dark only (docs/Design.md §3.2). Surfaces, accent and balance colors come from the shared share-image palette;
    // border/text/muted/faint stay a little brighter than the page tokens so the floating window reads at small sizes.
    const palette = {
      background: COLORS.bg, surface: COLORS.surface, raised: COLORS.raised, border: "#303641",
      text: "#F4F5F7", muted: "#9AA3B2", faint: "#747D8C", accent: COLORS.accent,
      balance: { buff: COLORS.win, nerf: COLORS.loss, adjust: COLORS.rift, other: TIER_COLORS.S.bg },
    };
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = palette.surface;
    ctx.beginPath();
    ctx.roundRect(18, 18, WIDTH - 36, HEIGHT - 36, 18);
    ctx.fill();

    // Page heading and metadata follow the real Official Tier List page.
    ctx.fillStyle = palette.accent;
    ctx.font = '700 20px "Kanit", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("RoV LAB", 42, 57);
    ctx.fillStyle = palette.text;
    ctx.font = '600 30px "Kanit", sans-serif';
    ctx.fillText(title.length > 22 ? `${title.slice(0, 21)}…` : title, 42, 94);
    ctx.fillStyle = palette.muted;
    ctx.font = '14px "IBM Sans Thai", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(`Patch ${patch}  ·  ${rankLabel}`, WIDTH - 44, 88);
    ctx.textAlign = "left";

    // Same difficulty legend shown above LaneGrid on the page.
    let legendX = 42;
    ctx.fillStyle = palette.faint;
    ctx.font = '12px "IBM Sans Thai", sans-serif';
    ctx.fillText(t("กรอบสี:"), legendX, 128);
    legendX += 52;
    (["easy", "medium", "hard"] as const).forEach((key) => {
      const item = DIFFICULTY[key];
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(legendX, 117, 11, 11, 2);
      ctx.fill();
      ctx.fillStyle = palette.muted;
      ctx.fillText(t(item.label), legendX + 17, 128);
      legendX += key === "medium" ? 91 : 65;
    });

    const left = 34;
    const top = 148;
    const labelWidth = 56;
    const contentWidth = WIDTH - left * 2;
    const laneCount = Math.max(columns.length + (grid.hasUnassigned ? 1 : 0), 1);
    const columnWidth = (contentWidth - labelWidth - (laneCount - 1) * 6) / laneCount;
    // Fit up to six hero icons per lane row; slightly smaller icons reclaim horizontal space.
    const iconSize = 32;
    const iconGap = 4;
    const cellPadding = 6;
    const maxPerLine = Math.min(
      6,
      Math.max(1, Math.floor((columnWidth - cellPadding * 2 + iconGap) / (iconSize + iconGap)))
    );

    const laneEntries = [
      ...columns.map((column) => ({ code: column.code, label: column.label, icon: column.icon })),
      ...(grid.hasUnassigned ? [{ code: "other", label: t("อื่นๆ"), icon: undefined }] : []),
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
    ctx.fillStyle = palette.raised;
    ctx.beginPath();
    ctx.roundRect(gridLeft, y, scaledLabelWidth, scaledHeaderHeight, 8);
    ctx.fill();
    ctx.fillStyle = palette.muted;
    ctx.font = `600 ${Math.max(10, 12 * scale)}px "IBM Sans Thai", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("TIER", gridLeft + scaledLabelWidth / 2, y + scaledHeaderHeight / 2 + 4 * scale);

    laneEntries.forEach((lane, index) => {
      const x = gridLeft + scaledLabelWidth + 6 * scale + index * (scaledColumnWidth + 6 * scale);
      ctx.fillStyle = palette.raised;
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, scaledColumnWidth, scaledHeaderHeight, 8);
      ctx.fill();
      ctx.stroke();
      const laneIcon = getImage(lane.icon);
      const hasLaneIcon = !!laneIcon && sourceWidth(laneIcon) > 0;
      const text = lane.label;
      const iconDrawSize = 18 * scale;
      const textWidth = ctx.measureText(text).width;
      const groupWidth = (hasLaneIcon ? iconDrawSize + 6 * scale : 0) + textWidth;
      let itemX = x + (scaledColumnWidth - groupWidth) / 2;
      if (laneIcon && hasLaneIcon) {
        ctx.drawImage(laneIcon, itemX, y + (scaledHeaderHeight - iconDrawSize) / 2, iconDrawSize, iconDrawSize);
        itemX += iconDrawSize + 6 * scale;
      }
      ctx.fillStyle = palette.text;
      ctx.font = `600 ${Math.max(10, 12 * scale)}px "IBM Sans Thai", sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(text, itemX, y + scaledHeaderHeight / 2 + 4 * scale, scaledColumnWidth - 10 * scale);
    });
    y += scaledHeaderHeight + scaledRowGap;

    grid.rows.forEach((row, rowIndex) => {
      const rowHeight = rowHeights[rowIndex] * scale;
      const tierColor = row.color ?? TIER_COLORS[row.label]?.bg ?? "#64748B";
      ctx.fillStyle = palette.raised;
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
        ctx.fillStyle = palette.raised;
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
          ctx.fillStyle = palette.raised;
          ctx.beginPath();
          ctx.roundRect(iconX, iconY, scaledIcon, scaledIcon, 7 * scale);
          ctx.fill();
          if (img && sourceWidth(img) > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(iconX, iconY, scaledIcon, scaledIcon, 7 * scale);
            ctx.clip();
            ctx.drawImage(img, iconX, iconY, scaledIcon, scaledIcon);
            ctx.restore();
          } else {
            ctx.fillStyle = palette.text;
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
          const balanceKind = recentBalance?.get(hero.id);
          if (balanceKind) drawBalanceMark(ctx, balanceKind, iconX + scaledIcon - 10 * scale, iconY + scaledIcon - 10 * scale, 9 * scale, palette.surface, palette.balance);
        });
      });
      y += rowHeight + scaledRowGap;
    });
    ctx.textAlign = "left";
    ctx.fillStyle = palette.faint;
    ctx.font = '12px "IBM Sans Thai", sans-serif';
    ctx.fillText("RoV LAB", 42, HEIGHT - 31);
  }, [grid, columns, patch, rankLabel, title, getImage, recentBalance]);
  drawRef.current = draw;

  useEffect(() => {
    const onThemeChange = () => drawRef.current();
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  // Load every icon the grid needs *before* recording, retrying icons that failed earlier.
  // Returns how many icons are still missing (those are drawn as initials).
  const ensureImages = useCallback(async (): Promise<number> => {
    const urls = new Set<string>();
    columns.forEach((column) => {
      if (column.icon) urls.add(column.icon);
    });
    grid.rows.forEach((row) => {
      Object.values(row.cells).forEach((heroes) => heroes?.forEach((hero) => hero.icon && urls.add(hero.icon)));
      row.unassigned.forEach((hero) => hero.icon && urls.add(hero.icon));
    });
    const store = imagesRef.current;
    const list = [...urls];
    list.forEach((url) => {
      if (store.get(url) === null) {
        store.delete(url);
        requestedRef.current.delete(url);
      }
    });
    const missing = list.filter((url) => !store.get(url));
    if (missing.length > 0) {
      const loaded = await loadImages(missing);
      loaded.forEach((img, url) => {
        store.set(url, img);
        requestedRef.current.add(url);
      });
    }
    draw();
    return list.filter((url) => !store.get(url)).length;
  }, [columns, grid, draw]);

  // Record a short in-memory clip of the current canvas (never uploaded or persisted).
  // The 1px corner toggle between two near-identical colours forces the canvas to emit
  // frames even though the picture itself is static. When scale < 1 the frame is copied
  // onto a smaller offscreen canvas first.
  const recordSnapshot = useCallback(async (attempt: RecordAttempt): Promise<Blob> => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is unavailable");
    }
    let target = canvas;
    if (attempt.scale < 1) {
      target = document.createElement("canvas");
      target.width = Math.round(WIDTH * attempt.scale);
      target.height = Math.round(HEIGHT * attempt.scale);
    }
    const tctx = target.getContext("2d");
    if (!tctx) throw new Error("2d context unavailable");
    const stream = target.captureStream(0);
    const videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    const canRequestFrame = typeof videoTrack?.requestFrame === "function";
    // Request fresh encoded frames without changing any visible pixel.
    // The previous 1px corner toggle caused a distracting flicker in iOS PiP.
    if (!canRequestFrame) stream.getTracks().forEach((track) => track.stop());
    const recordingStream = canRequestFrame ? stream : target.captureStream(10);
    try {
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(recordingStream, { mimeType: attempt.mime, videoBitsPerSecond: 1_500_000 });
      } catch {
        recorder = new MediaRecorder(recordingStream, { mimeType: attempt.mime });
      }
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const done = new Promise<void>((resolve, reject) => {
        recorder.onerror = () => reject(new Error("MediaRecorder error event"));
        recorder.onstop = () => resolve();
      });

      draw();
      videoTrack?.requestFrame?.();
      recorder.start(250);
      const timer = canRequestFrame
        ? window.setInterval(() => videoTrack?.requestFrame?.(), 100)
        : null;
      try {
        await new Promise<void>((resolve) => window.setTimeout(resolve, RECORD_MS));
      } finally {
        if (timer !== null) window.clearInterval(timer);
        if (recorder.state !== "inactive") recorder.stop();
      }
      await done;
      const blob = new Blob(chunks, { type: recorder.mimeType || attempt.mime });
      if (blob.size === 0) throw new Error("recorder produced no frames");
      return blob;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      if (recordingStream !== stream) recordingStream.getTracks().forEach((track) => track.stop());
    }
  }, [draw]);

  const releaseBlob = useCallback(() => {
    const video = videoRef.current;
    if (video && blobUrlRef.current) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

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
    }
    releaseBlob();
    setActive(false);
    setPrepared(false);
  }, [releaseBlob]);

  useEffect(() => {
    if (isIOSStandalone()) {
      setSupported(false);
      setStatus(t("แอปในหน้าจอหลักไม่รองรับฟีเจอร์นี้ แนะนำให้เปิดผ่าน Safari เพื่อใช้งาน"));
      return;
    }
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
        setStatus(t("เปิดหน้าต่าง PiP แล้ว"));
      } else if (enteredRef.current) {
        stopStream();
        setStatus(t("ปิด PiP แล้ว"));
      }
    };
    const onLeave = () => {
      stopStream();
      setStatus(t("ปิด PiP แล้ว"));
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
    if (isIOSStandalone()) {
      setStatus(t("แอปในหน้าจอหลักไม่รองรับฟีเจอร์นี้ แนะนำให้เปิดผ่าน Safari เพื่อใช้งาน"));
      return;
    }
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
          setStatus(t("กำลังเปิดหน้าต่าง PiP…"));
          // Safari reports no error when it refuses, so check the resulting mode ourselves.
          window.setTimeout(() => {
            if (video.webkitPresentationMode === "picture-in-picture") {
              enteredRef.current = true;
              setActive(true);
            } else if (!enteredRef.current) {
              setStatus(t("Safari ไม่เปิด PiP ให้วิดีโอนี้ (ไม่มี error ส่งกลับมา)"));
            }
          }, 800);
        } else if (typeof video.requestPictureInPicture === "function") {
          void video.requestPictureInPicture().then(() => {
            enteredRef.current = true;
            setActive(true);
            setStatus(t("เปิดหน้าต่าง PiP แล้ว"));
          }).catch((error: unknown) => {
            const name = error instanceof DOMException ? error.name : "PiPError";
            const message = error instanceof Error ? error.message : String(error);
            setStatus(t("เปิด PiP ไม่สำเร็จ ({name}): {message}", { name, message }));
          });
        } else {
          throw new Error("PiP API is unavailable");
        }
      } catch (error) {
        const errorName = error instanceof DOMException ? error.name : "PiPError";
        const errorMessage = error instanceof Error ? error.message : String(error);
        setStatus(t("เปิด PiP ไม่สำเร็จ ({errorName}): {errorMessage}", { errorName, errorMessage }));
      }
      return;
    }

    // Stage 1: load icons, then prepare a playing video with a decoded frame. PiP cannot
    // start while the video is still HAVE_NOTHING.
    setBusy(true);
    try {
      stopStream();
      setStatus(t("กำลังโหลดไอคอน…"));
      await ensureImages();
      setStatus(t("กำลังเตรียมวิดีโอ…"));
      video.muted = true;

      let mode = "stream";
      if (typeof video.webkitSetPresentationMode === "function" && typeof MediaRecorder !== "undefined") {
        // WebKit (iOS/iPadOS/macOS Safari): play a recorded blob, not a MediaStream.
        // Try each supported format/size and keep the first one the <video> can really decode.
        const attempts = RECORD_ATTEMPTS.filter((a) => MediaRecorder.isTypeSupported(a.mime));
        const log: string[] = [`supported=${attempts.length}/${RECORD_ATTEMPTS.length}`];
        let loaded = false;
        for (const attempt of attempts) {
          const label = `${attempt.mime}@${attempt.scale}`;
          setStatus(t("กำลังเตรียมวิดีโอ… ({label})", { label }));
          let recordedType = "";
          try {
            const recorded = await recordSnapshot(attempt);
            recordedType = recorded.type;
            // Re-wrap with the bare container type (Safari reports e.g. "video/mp4; codecs=avc1.42000a").
            const baseType = (recorded.type.split(";")[0] || attempt.mime.split(";")[0]).trim();
            const blob = new Blob([recorded], { type: baseType });
            const url = URL.createObjectURL(blob);
            blobUrlRef.current = url;
            video.srcObject = null;
            video.loop = true;
            video.src = url;
            await Promise.all([video.play(), waitForFrame(video)]);
            mode = `${baseType.split("/")[1]} ${video.videoWidth}x${video.videoHeight}`;
            loaded = true;
            break;
          } catch (error) {
            const name = error instanceof DOMException ? error.name : "Error";
            const message = error instanceof Error ? error.message : String(error);
            const mediaCode = video.error ? ` mediaError=${video.error.code}` : "";
            log.push(`${label}${recordedType ? ` [${recordedType}]` : ""} ${name}: ${message}${mediaCode}`);
            releaseBlob();
          }
        }
        if (!loaded) throw new Error(`no recorded format could be played → ${log.join(" | ")}`);
      } else {
        // Chromium and other browsers: the canvas stream works directly.
        const stream = canvas.captureStream(1);
        streamRef.current = stream;
        video.loop = false;
        video.srcObject = stream;
        await Promise.all([video.play(), waitForFrame(video)]);
      }

      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
        throw new DOMException("Safari has not decoded a canvas frame", "InvalidStateError");
      }
      setPrepared(true);
      // Try to enter PiP immediately after preparation. Browsers that require a
      // fresh user activation may reject this async attempt; in that case keep
      // the prepared video ready so one fallback tap can open it.
      const supportsWebKitPiP =
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture");
      if (supportsWebKitPiP && typeof video.webkitSetPresentationMode === "function") {
        try {
          video.webkitSetPresentationMode("picture-in-picture");
          setStatus(t("กำลังเปิดหน้าต่างลอย…"));
          window.setTimeout(() => {
            if (video.webkitPresentationMode === "picture-in-picture") {
              enteredRef.current = true;
              setActive(true);
              setStatus(t("เปิดหน้าต่าง PiP แล้ว"));
            } else if (!enteredRef.current) {
              setStatus(t("พร้อมแล้ว ({mode}) แตะอีกครั้งเพื่อเปิดหน้าต่างลอย", { mode }));
            }
          }, 800);
        } catch {
          setStatus(t("พร้อมแล้ว ({mode}) แตะอีกครั้งเพื่อเปิดหน้าต่างลอย", { mode }));
        }
      } else if (typeof video.requestPictureInPicture === "function") {
        try {
          await video.requestPictureInPicture();
          enteredRef.current = true;
          setActive(true);
          setStatus(t("เปิดหน้าต่าง PiP แล้ว"));
        } catch {
          setStatus(t("พร้อมแล้ว ({mode}) แตะอีกครั้งเพื่อเปิดหน้าต่างลอย", { mode }));
        }
      } else {
        setStatus(t("พร้อมแล้ว ({mode}) แตะอีกครั้งเพื่อเปิดหน้าต่างลอย", { mode }));
      }
    } catch (error) {
      const errorName = error instanceof DOMException ? error.name : "PiPError";
      const errorMessage = error instanceof Error ? error.message : String(error);
      stopStream();
      setStatus(t("เตรียมวิดีโอไม่สำเร็จ ({errorName}): {errorMessage}", { errorName, errorMessage }));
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
    setStatus(t("ปิด PiP แล้ว"));
  };

  return (
    <div className="my-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-gradient-to-br from-bg-surface to-bg-raised/70 px-3 py-2 shadow-sm">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
          <PictureInPicture2 className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-text">{t("เปิดหน้าต่างลอย")}</p>
            {active ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-win/30 bg-win/10 px-2 py-0.5 text-[10px] font-semibold text-win">
                <span className="h-1.5 w-1.5 rounded-full bg-win" /> {" "}{t("กำลังแสดง")}</span>
            ) : prepared ? (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">{t("พร้อมเปิด")}</span>
            ) : null}
          </div>
          <p className="break-words text-xs leading-snug text-text-faint">
            {status || (supported ? t("ดู Tier List แบบลอยทับระหว่างเล่นเกมได้") : t("Browser นี้อาจไม่รองรับ Video PiP"))}
          </p>
        </div>
      </div>
      {active ? (
        <button type="button" onClick={closePiP} aria-label={t("ปิดหน้าต่างลอย")} title={t("ปิดหน้าต่างลอย")} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-surface text-text transition-colors hover:border-loss/40 hover:bg-loss/10 hover:text-loss-fg">
          <PictureInPicture2 className="h-4 w-4" />
        </button>
      ) : (
        <button type="button" onClick={openPiP} disabled={!supported || busy || grid.rows.length === 0} aria-label={t("เปิดหน้าต่างลอย")} title={busy ? t("กำลังเตรียมหน้าต่างลอย…") : t("เปิดหน้าต่างลอย")} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-[#0A0B0E] shadow-[0_4px_14px_rgba(232,163,61,0.2)] transition-all hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[0_6px_18px_rgba(232,163,61,0.28)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none">
          {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> : <ExternalLink className="h-4 w-4" />}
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
