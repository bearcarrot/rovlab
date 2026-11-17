import { lazy, Suspense } from "react";

// CoachFab เป็นผู้ช่วยกลางทุกหน้า แต่แยกเป็น lazy chunk เพื่อไม่เพิ่ม JavaScript ใน bundle หลัก
const CoachFab = lazy(() => import("@/features/coach/CoachFab").then((m) => ({ default: m.CoachFab })));

export function CoachFabLoader() {
  return (
    <Suspense fallback={null}>
      <CoachFab />
    </Suspense>
  );
}
