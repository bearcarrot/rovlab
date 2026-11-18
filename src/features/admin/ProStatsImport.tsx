/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Check, Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getLatestPatch } from "@/services/meta";
import { useToast } from "@/components/ui/toast";

// client แบบ untyped เพราะเรียก RPC / Edge Function ที่ไม่มี generated types
const db: any = supabase;

const DEFAULT_URL = "https://liquipedia.net/honorofkings/RoV_Pro_League/2026/Winter/Statistics";
const SOURCE_URL_KEY = "rovlab:pro-stats:source-url";

function getInitialUrl(): string {
  try {
    return localStorage.getItem(SOURCE_URL_KEY)?.trim() || DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}

function rememberValidatedUrl(value: string) {
  try {
    localStorage.setItem(SOURCE_URL_KEY, value);
  } catch {
    // Storage may be unavailable (private browsing / quota); importing still works.
  }
}

type ProRow = { name: string; picks: number; win_rate: number; pick_rate: number; ban_rate: number; sigma: number; tier: string };
type Result = { stats: number; unmatched: string[] };

const ctl =
  "block h-11 w-full rounded-lg border border-border bg-bg-raised px-3 text-base text-text outline-none transition " +
  "focus:border-accent focus:ring-1 focus:ring-accent sm:text-sm";
const btn =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium " +
  "transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
const card = "space-y-3 rounded-card border border-border bg-bg-surface p-4 shadow-card";

// supabase-js ซ่อนข้อความจริงของ Edge Function ไว้ใน error.context (Response)
async function fnError(error: any): Promise<string> {
  try {
    return (await error.context.json()).error ?? error.message;
  } catch {
    return error.message;
  }
}

export function ProStatsImport() {
  const toast = useToast();
  const [url, setUrl] = useState(getInitialUrl);
  const [rows, setRows] = useState<ProRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function fetchRows() {
    const submittedUrl = url.trim();
    if (!submittedUrl) return;
    setBusy(true);
    setRows(null);
    try {
      const { data, error } = await db.functions.invoke("pro-stats", { body: { url: submittedUrl } });
      if (error) {
        toast.error(`ดึงข้อมูลไม่สำเร็จ: ${await fnError(error)}`);
        return;
      }
      const importedRows = Array.isArray(data?.rows) ? (data.rows as ProRow[]) : [];
      if (importedRows.length === 0) {
        toast.error("ไม่พบข้อมูลฮีโร่จากลิงก์นี้");
        return;
      }
      // จำเฉพาะ URL ที่ Edge Function ตรวจสอบและอ่านสถิติสำเร็จแล้ว
      rememberValidatedUrl(submittedUrl);
      setUrl(submittedUrl);
      setRows(importedRows);
    } catch (error) {
      toast.error(error instanceof Error ? `ดึงข้อมูลไม่สำเร็จ: ${error.message}` : "ดึงข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!rows) return;
    setBusy(true);
    // ฝั่งเว็บอ่านสถิติจากแพตช์ล่าสุดเท่านั้น จึงบันทึกลงแพตช์ล่าสุดเสมอ
    const patch = await getLatestPatch();
    if (!patch) {
      setBusy(false);
      toast.error("ไม่พบแพตช์ล่าสุด");
      return;
    }
    const { data, error } = await db.rpc("admin_import_pro_stats", { p_patch: patch.id, p_rows: rows });
    setBusy(false);
    if (error) {
      toast.error(`บันทึกไม่สำเร็จ: ${error.message}`);
      return;
    }
    // ผลทั้งหมดแจ้งด้วย toast (ไม่มีกล่องผลลัพธ์ inline ซ้ำ)
    const r = data as Result;
    toast.success(`บันทึกสถิติ Pro แล้ว ${r.stats} ฮีโร่ (แพตช์ ${patch.code} · แรงก์ pro)`);
    if (r.unmatched.length > 0) toast.error(`ข้าม ${r.unmatched.length} ชื่อที่ไม่ตรงกับฮีโร่ในฐานข้อมูล: ${r.unmatched.join(", ")}`);
  }

  return (
    <section className={card}>
      <h2 className="font-display text-base font-semibold">นำเข้าสถิติ Pro จาก Liquipedia</h2>
      <p className="text-xs text-text-muted">
        วาง URL หน้า Hero Statistics ของรายการ RoV บน Liquipedia ได้ เช่น RPL, AIC, AIC Wildcard หรือ TPL
        · Tier ตัดจาก ∑ (Picks + Bans) เทียบฮีโร่ที่ ∑ สูงสุด: ≥80% = S+ · ≥60% = S · ≥40% = A · ≥20% = B · ต่ำกว่า = C
        · ข้อมูลจาก Liquipedia (CC-BY-SA 3.0) · Liquipedia จำกัดการดึง 1 ครั้งต่อ 30 วินาที
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={ctl} value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" aria-label="URL หน้า Statistics" />
        <button type="button" disabled={busy || !url.trim()} onClick={() => void fetchRows()} className={`${btn} border border-border bg-bg-raised hover:border-text-faint`}>
          <Download className="h-4 w-4" /> {busy && !rows ? "กำลังดึง..." : "ดึงข้อมูล"}
        </button>
      </div>

      {rows && (
        <>
          <p className="flex items-start gap-1.5 text-sm text-win">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              อ่านได้ {rows.length} ฮีโร่ · ∑ สูงสุด {rows[0]?.sigma} ({rows[0]?.name})
            </span>
          </p>
          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-bg-raised text-text-muted">
                <tr>
                  <th className="px-2 py-1.5">ฮีโร่</th>
                  <th className="px-2 py-1.5 text-right">∑</th>
                  <th className="px-2 py-1.5 text-right">Pick</th>
                  <th className="px-2 py-1.5 text-right">Win%</th>
                  <th className="px-2 py-1.5 text-right">Tier</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className="border-t border-border">
                    <td className="px-2 py-1.5">{r.name}</td>
                    <td className="px-2 py-1.5 text-right">{r.sigma}</td>
                    <td className="px-2 py-1.5 text-right">{r.picks}</td>
                    <td className="px-2 py-1.5 text-right">{r.win_rate}</td>
                    <td className="px-2 py-1.5 text-right font-medium">{r.tier}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" disabled={busy} onClick={() => void save()} className={`${btn} w-full bg-accent text-accent-fg hover:brightness-110 sm:w-auto`}>
            {busy ? "กำลังบันทึก..." : "บันทึกลงแพตช์ล่าสุด (แรงก์ pro)"}
          </button>
        </>
      )}
    </section>
  );
}
