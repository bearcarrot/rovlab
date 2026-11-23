import { lazy, Suspense, useEffect, useRef, useState } from "react";

// ปุ่มเล็กอยู่ในทุกหน้า แต่โหลด Dialog / AI client เฉพาะเมื่อผู้ใช้เปิด Coach จริง
const CoachFab = lazy(() => import("@/features/coach/CoachFab").then((m) => ({ default: m.CoachFab })));
const FAB_POSITION_KEY = "rovlab-coach-fab-position";

type FabPosition = { x: number; y: number };
type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startLeft: number;
  startTop: number;
  width: number;
  height: number;
  moved: boolean;
  position?: FabPosition;
};

export function CoachFabLoader({ blocked = false }: { blocked?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<FabPosition | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (blocked) setOpen(false);
  }, [blocked]);

  // จำตำแหน่งล่าสุดไว้ในเครื่องเท่านั้น ไม่เพิ่ม request หรือภาระให้ Supabase
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FAB_POSITION_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as FabPosition;
      if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) setPosition(parsed);
    } catch {
      // ใช้ตำแหน่งเริ่มต้นหากไม่มีข้อมูลหรืออ่านค่าที่บันทึกไว้ไม่ได้
    }
  }, []);

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return;

    drag.moved = true;
    suppressClickRef.current = true;
    const x = Math.max(8, Math.min(window.innerWidth - drag.width - 8, drag.startLeft + deltaX));
    const y = Math.max(8, Math.min(window.innerHeight - drag.height - 8, drag.startTop + deltaY));
    drag.position = { x, y };
    setPosition(drag.position);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;

    if (drag.moved && drag.position) {
      setPosition(drag.position);
      try {
        localStorage.setItem(FAB_POSITION_KEY, JSON.stringify(drag.position));
      } catch {
        // การลากยังใช้งานได้ แม้ browser ปิดการบันทึก local storage
      }
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={blocked}
        aria-hidden={blocked || undefined}
        tabIndex={blocked ? -1 : 0}
        aria-label="เปิดแชท Coach AI — กดค้างแล้วลากเพื่อย้ายตำแหน่ง"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          setLoaded(true);
          setOpen(true);
        }}
        style={position ? { left: position.x, top: position.y } : undefined}
        className={`group fixed z-40 flex h-16 w-16 touch-none select-none items-center justify-center rounded-full border-2 border-cyan-400 bg-bg-surface shadow-[0_0_8px_1px_rgba(34,211,238,0.45)] transition-[transform,box-shadow,border-color] duration-200 ease-out hover:scale-110 hover:border-cyan-300 hover:shadow-[0_0_12px_2px_rgba(34,211,238,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 ${blocked ? "pointer-events-none invisible" : ""} ${position ? "cursor-grab active:cursor-grabbing" : "bottom-[calc(5rem_+_env(safe-area-inset-bottom,0px))] right-4 cursor-grab active:cursor-grabbing lg:bottom-6 lg:right-6"}`}
      >
        <img
          src="/CoachAi.webp"
          alt=""
          aria-hidden
          width={64}
          height={64}
          draggable={false}
          decoding="async"
          className="pointer-events-none h-14 w-14 shrink-0 object-contain transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:rotate-0 motion-reduce:group-hover:scale-100"
        />
      </button>
      {loaded && (
        <Suspense fallback={null}>
          <CoachFab open={open && !blocked} onOpenChange={setOpen} hideTrigger />
        </Suspense>
      )}
    </>
  );
}
