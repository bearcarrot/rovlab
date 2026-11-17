import { lazy, Suspense, useState } from "react";

// ปุ่มเล็กอยู่ในทุกหน้า แต่โหลด Dialog / AI client เฉพาะเมื่อผู้ใช้เปิด Coach จริง
const CoachFab = lazy(() => import("@/features/coach/CoachFab").then((m) => ({ default: m.CoachFab })));

export function CoachFabLoader() {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label="เปิดแชท Coach AI"
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
        className="group fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom,0px))] right-4 z-40 flex h-16 w-16 items-center justify-center rounded-full border-2 border-cyan-400 bg-bg-surface shadow-[0_0_8px_1px_rgba(34,211,238,0.45)] transition-all duration-200 ease-out hover:scale-110 hover:border-cyan-300 hover:shadow-[0_0_12px_2px_rgba(34,211,238,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 lg:bottom-6 lg:right-6"
      >
        <img
          src="/CoachAi.webp"
          alt=""
          aria-hidden
          width={64}
          height={64}
          decoding="async"
          className="h-14 w-14 shrink-0 object-contain transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:rotate-0 motion-reduce:group-hover:scale-100"
        />
      </button>
      {loaded && (
        <Suspense fallback={null}>
          <CoachFab open={open} onOpenChange={setOpen} hideTrigger />
        </Suspense>
      )}
    </>
  );
}
