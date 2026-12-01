import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { purgeEdgeCache } from "@/services/edgeCache";
import type { EdgePurgeOutcome } from "@/lib/edgePurge";

// ปุ่มล้าง cache ของ Cloudflare (Workers Cache หน้า /api/sb) ทั้งหมด ในแท็บ "บำรุงรักษา"
// ปกติระบบล้างให้เองหลังบันทึกในหน้าแอดมิน (services/edgeCache.ts) ปุ่มนี้ไว้ใช้ตอนแก้ข้อมูลนอกหน้าแอดมิน หรือล้างอัตโนมัติไม่ผ่าน
// สิทธิ์จริงเช็คที่ Worker (rpc is_admin ด้วย token ของผู้กด)

const BTN =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 border border-border bg-bg-raised text-text hover:border-text-faint";

const PROBLEM: Record<Exclude<EdgePurgeOutcome, "ok">, string> = {
  unavailable: "เว็บนี้ยังไม่มี cache ให้ล้าง (โหมด dev หรือยังไม่ได้ deploy Worker)",
  disabled: "Worker ยังไม่เปิด Workers Cache จึงไม่มีอะไรให้ล้าง",
  denied: "ไม่มีสิทธิ์ล้าง cache ลองล็อกอินใหม่ด้วยบัญชีแอดมิน",
  rate_limited: "ล้างถี่เกินไป รอประมาณ 1 นาทีแล้วลองใหม่",
  failed: "ล้าง cache ไม่สำเร็จ ลองใหม่อีกครั้ง",
};

export function EdgeCacheCard() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const outcome = await purgeEdgeCache("all");
      if (outcome === "ok") toast.success("ล้าง cache แล้ว ผู้เข้าชมจะได้ข้อมูลใหม่ในการโหลดครั้งถัดไป");
      else toast.error(PROBLEM[outcome]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="edge-cache-title" className="space-y-2 rounded-card border border-border bg-bg-surface p-3">
      <h2 id="edge-cache-title" className="text-sm font-semibold">Cache หน้าเว็บ</h2>
      <p className="text-xs text-text-muted">
        ข้อมูลเกม Tier List และประกาศถูกเก็บไว้ที่ Cloudflare นานสุด 7 วัน ระบบล้างให้เองหลังบันทึกในหน้าแอดมิน
        กดปุ่มนี้เมื่อแก้ข้อมูลจากที่อื่น เช่น SQL ใน Supabase
      </p>
      <Button type="button" className={BTN} onClick={() => void run()} disabled={busy}>
        <RefreshCw className={busy ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden="true" />
        {busy ? "กำลังล้าง…" : "ล้าง cache ทั้งหมด"}
      </Button>
    </section>
  );
}
