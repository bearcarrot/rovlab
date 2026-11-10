import { useCallback, useEffect, useRef, useState } from "react";
import { PictureInPicture2 } from "lucide-react";
import type { HeroSummary } from "@/types/hero";
import type { LaneColumn } from "./LaneGrid";
import type { LaneGrid as LaneGridData } from "./laneGrid";

const WIDTH = 960;
const HEIGHT = 540;
const TIER_COLORS: Record<string, string> = {
  "S+": "#E8A33D",
  S: "#4C8DFF",
  A: "#8B9AAF",
  B: "#718096",
  C: "#64748B",
};

type WebKitVideoElement = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: "picture-in-picture" | "inline") => boolean;
  webkitSetPresentationMode?: (mode: "picture-in-picture" | "inline") => void;
  webkitPresentationMode?: "picture-in-picture" | "inline";
};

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
  const streamRef = useRef<MediaStream | null>(null);
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("");

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    ctx.fillStyle = "#0A0B0E";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#14161B";
    ctx.fillRect(18, 18, WIDTH - 36, HEIGHT - 36);

    ctx.fillStyle = "#E8A33D";
    ctx.font = "700 23px system-ui, sans-serif";
    ctx.fillText("RoV LAB", 42, 55);
    ctx.fillStyle = "#F4F5F7";
    ctx.font = "700 29px system-ui, sans-serif";
    ctx.fillText("OFFICIAL TIER LIST", 42, 91);
    ctx.fillStyle = "#9AA3B2";
    ctx.font = "16px system-ui, sans-serif";
    ctx.fillText(`PATCH ${patch}  ·  ${rankLabel}`, 42, 119);

    const laneCount = Math.max(columns.length, 1);
    const labelWidth = 62;
    const left = 34;
    const top = 148;
    const contentWidth = WIDTH - left * 2;
    const columnWidth = (contentWidth - labelWidth) / laneCount;
    const headerHeight = 40;
    const footerHeight = 24;
    const rowsHeight = HEIGHT - top - headerHeight - footerHeight - 35;
    const rowHeight = rowsHeight / Math.max(grid.rows.length, 1);

    ctx.fillStyle = "#20242C";
    ctx.fillRect(left, top, contentWidth, headerHeight);
    ctx.fillStyle = "#8D96A5";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText("TIER", left + 12, top + 25);
    columns.forEach((column, index) => {
      const x = left + labelWidth + index * columnWidth;
      ctx.fillStyle = "#E5E7EB";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(column.label.toUpperCase(), x + columnWidth / 2, top + 25, columnWidth - 8);
    });
    ctx.textAlign = "left";

    grid.rows.forEach((row, rowIndex) => {
      const y = top + headerHeight + rowIndex * rowHeight;
      ctx.fillStyle = rowIndex % 2 === 0 ? "#1C1F26" : "#181B21";
      ctx.fillRect(left, y, contentWidth, rowHeight - 3);
      ctx.fillStyle = TIER_COLORS[row.label] ?? row.color ?? "#64748B";
      ctx.fillRect(left, y, labelWidth - 5, rowHeight - 3);
      ctx.fillStyle = "#0A0B0E";
      ctx.font = "800 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(row.label, left + (labelWidth - 5) / 2, y + rowHeight / 2 + 7);
      columns.forEach((column, columnIndex) => {
        const heroes = row.cells[column.code] ?? [];
        const cellX = left + labelWidth + columnIndex * columnWidth;
        const iconSize = Math.min(38, Math.max(25, rowHeight - 14));
        const gap = 5;
        const maxIcons = Math.max(1, Math.floor((columnWidth - 12) / (iconSize + gap)));
        const visible = heroes.slice(0, maxIcons);
        const totalWidth = visible.length * iconSize + Math.max(0, visible.length - 1) * gap;
        let x = cellX + Math.max(5, (columnWidth - totalWidth) / 2);
        visible.forEach((hero) => {
          let img = imageCache.current.get(hero.icon);
          if (!img) {
            img = new Image();
            img.crossOrigin = "anonymous";
            imageCache.current.set(hero.icon, img);
            img.onload = () => draw();
            img.onerror = () => draw();
            img.src = hero.icon;
          }
          if (img.complete && img.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(x, y + (rowHeight - iconSize - 3) / 2, iconSize, iconSize, 7);
            ctx.clip();
            ctx.drawImage(img, x, y + (rowHeight - iconSize - 3) / 2, iconSize, iconSize);
            ctx.restore();
          } else {
            ctx.fillStyle = "#303744";
            ctx.beginPath();
            ctx.roundRect(x, y + (rowHeight - iconSize - 3) / 2, iconSize, iconSize, 7);
            ctx.fill();
            ctx.fillStyle = "#E8EAF0";
            ctx.font = "700 12px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(hero.name.slice(0, 2).toUpperCase(), x + iconSize / 2, y + rowHeight / 2 + 4);
          }
          x += iconSize + gap;
        });
        if (heroes.length > visible.length) {
          ctx.fillStyle = "#AAB2C0";
          ctx.font = "12px system-ui, sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(`+${heroes.length - visible.length}`, x + 1, y + rowHeight / 2 + 4);
        }
      });
    });

    ctx.textAlign = "left";
    ctx.fillStyle = "#747D8C";
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText("Better Tools, Better Wins", 42, HEIGHT - 31);
  }, [grid, columns, patch, rankLabel]);

  const stopStream = useCallback(() => {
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
    setActive(false);
  }, []);

  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    const supportsNativePiP =
      typeof document !== "undefined" &&
      document.pictureInPictureEnabled === true &&
      typeof HTMLVideoElement !== "undefined" &&
      typeof HTMLVideoElement.prototype.requestPictureInPicture === "function";
    const supportsWebKitPiP =
      typeof video?.webkitSupportsPresentationMode === "function" &&
      video.webkitSupportsPresentationMode("picture-in-picture");
    setSupported(
      typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function" &&
      (supportsNativePiP || supportsWebKitPiP)
    );
  }, []);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const openPiP = async () => {
    const canvas = canvasRef.current;
    const video = videoRef.current as WebKitVideoElement | null;
    if (!canvas || !video || !supported) return;
    try {
      stopStream();
      draw();
      const stream = canvas.captureStream(1);
      streamRef.current = stream;
      video.srcObject = stream;
      video.muted = true;

      // Prefer WebKit's API on Safari and invoke it in the original tap handler.
      // Waiting for play() first can consume Safari's transient user activation.
      const playPromise = video.play();
      const supportsWebKitPiP =
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture");
      if (supportsWebKitPiP && typeof video.webkitSetPresentationMode === "function") {
        video.webkitSetPresentationMode("picture-in-picture");
        await playPromise;
      } else if (typeof video.requestPictureInPicture === "function") {
        await playPromise;
        await video.requestPictureInPicture();
      } else {
        await playPromise;
        throw new Error("PiP API is unavailable");
      }

      setActive(true);
      setStatus("เปิดหน้าต่าง PiP แล้ว");
    } catch (error) {
      const errorName = error instanceof DOMException ? error.name : "PiPError";
      const errorMessage = error instanceof Error ? error.message : String(error);
      stopStream();
      setStatus(`เปิด PiP ไม่สำเร็จ (${errorName}): ${errorMessage}`);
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
          <p className="text-xs text-text-faint">
            {status || (supported ? "เปิด Tier List เป็นหน้าต่างลอยระหว่างเล่นเกม" : "Browser นี้อาจไม่รองรับ Video PiP")}
          </p>
        </div>
      </div>
      {active ? (
        <button type="button" onClick={closePiP} className="min-h-9 shrink-0 rounded-lg border border-border px-3 text-sm font-medium text-text hover:bg-bg-raised">
          ปิด PiP
        </button>
      ) : (
        <button type="button" onClick={openPiP} disabled={!supported || grid.rows.length === 0} className="min-h-9 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
          เปิด PiP
        </button>
      )}
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" aria-hidden="true" />
      <video
        ref={videoRef}
        muted
        playsInline
        onLeavePictureInPicture={() => {
          stopStream();
          setStatus("ปิด PiP แล้ว");
        }}
        className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
        aria-hidden="true"
      />
    </div>
  );
}
