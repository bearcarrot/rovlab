import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

const ACTION_W = 88; // px ของปุ่มลบที่เลื่อนออกมา
const LOCK_PX = 8; // ขยับเกินนี้ถึงตัดสินว่าเป็นปัดแนวนอนหรือเลื่อนแนวตั้ง

/**
 * ปัดซ้ายเพื่อเผยปุ่ม "ลบ" (มือถือ/ทัช) + ปุ่มถังขยะตอน hover (เดสก์ท็อป / คีย์บอร์ด)
 * - แนวตั้งยังเลื่อนหน้าได้ปกติ (touch-action: pan-y)
 * - แตะที่แถวตอนเปิดอยู่ = ปิด ไม่เข้าลิงก์
 * - open/onOpenChange ควบคุมจากข้างนอก เพื่อให้เปิดได้ทีละแถว
 */
export function SwipeToDeleteRow({
  children,
  open,
  onOpenChange,
  onDelete,
  label = "ลบ",
}: {
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => void;
  label?: string;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number; base: number; id: number } | null>(null);
  const mode = useRef<"idle" | "h" | "v">("idle");
  const moved = useRef(false);

  const base = open ? -ACTION_W : 0;
  const offset = drag ?? base;

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") return; // เมาส์ใช้ปุ่มถังขยะแทน
    start.current = { x: e.clientX, y: e.clientY, base, id: e.pointerId };
    mode.current = "idle";
    moved.current = false;
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (mode.current === "idle") {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      mode.current = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (mode.current === "h") e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (mode.current !== "h") return;
    moved.current = true;
    setDrag(Math.min(0, Math.max(-ACTION_W, s.base + dx)));
  }

  function onPointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || e.pointerId !== s.id) return;
    start.current = null;
    if (mode.current === "h" && drag !== null) onOpenChange(drag < -ACTION_W / 2);
    setDrag(null);
    mode.current = "idle";
  }

  // กันการเข้าลิงก์หลังปัด และใช้แตะเพื่อปิดตอนเปิดอยู่
  function onClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (moved.current) {
      moved.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (open) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    }
  }

  return (
    <div className="relative overflow-hidden">
      <button
        type="button"
        onClick={onDelete}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-1 bg-loss text-xs font-medium text-white"
        style={{ width: ACTION_W }}
      >
        <Trash2 className="h-5 w-5" />
        {label}
      </button>

      <div
        className={cn(
          "group relative bg-bg-surface",
          drag === null && "transition-transform duration-200 ease-out motion-reduce:transition-none"
        )}
        style={{ transform: `translateX(${offset}px)`, touchAction: "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}
      >
        {children}
        {/* เดสก์ท็อป: ปุ่มถังขยะโผล่ตอน hover/focus (ซ่อนบนอุปกรณ์ทัช) */}
        <button
          type="button"
          onClick={onDelete}
          aria-label={`${label}การแจ้งเตือน`}
          className="absolute right-9 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted opacity-0 transition-opacity hover:bg-loss/15 hover:text-loss-fg focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 group-hover:opacity-100 [@media(hover:none)]:hidden"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
