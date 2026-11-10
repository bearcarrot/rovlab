import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

const ACTION_W = 88;
const LOCK_PX = 8;

/**
 * Swipe left to reveal delete on touch, with an always-available overflow menu
 * for mouse, keyboard, and touch users who prefer tapping.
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
  const [menuOpen, setMenuOpen] = useState(false);
  const dragRef = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number; base: number; id: number } | null>(null);
  const mode = useRef<"idle" | "h" | "v">("idle");
  const moved = useRef(false);

  const base = open ? -ACTION_W : 0;
  const offset = drag ?? base;

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") return;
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
    const next = Math.min(0, Math.max(-ACTION_W, s.base + dx));
    dragRef.current = next;
    setDrag(next);
  }

  function onPointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || e.pointerId !== s.id) return;
    start.current = null;
    if (mode.current === "h") {
      const finalOffset = dragRef.current ?? base;
      onOpenChange(finalOffset < -ACTION_W / 2);
    }
    dragRef.current = null;
    setDrag(null);
    mode.current = "idle";
  }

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

  function handleDelete() {
    setMenuOpen(false);
    onDelete();
  }

  return (
    <div className="relative overflow-hidden rounded-xl">
      {/* Swipe action: completely hidden until the row is actually opened. */}
      <button
        type="button"
        onClick={handleDelete}
        disabled={!open}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        className={cn(
          "absolute inset-y-0 right-0 z-0 flex flex-col items-center justify-center gap-1 bg-loss text-xs font-medium text-white transition-opacity",
          open ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        style={{ width: ACTION_W }}
      >
        <Trash2 className="h-5 w-5" />
        {label}
      </button>

      <div
        className={cn(
          "group relative z-10",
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

        {/* Overflow menu is available on desktop and touch devices. */}
        <button
          type="button"
          aria-label="ตัวเลือกการแจ้งเตือน"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenuOpen((value) => !value);
            if (open) onOpenChange(false);
          }}
          className="absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-bg-surface/90 text-text-muted shadow-sm transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-2 top-[calc(50%+1.5rem)] z-30 min-w-28 rounded-lg border border-border bg-bg-surface p-1 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleDelete}
              className="flex min-h-9 w-full items-center gap-2 rounded-md px-3 text-sm font-medium text-loss-fg transition-colors hover:bg-loss/10"
            >
              <Trash2 className="h-4 w-4" />
              {label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
