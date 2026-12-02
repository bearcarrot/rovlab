/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { Check, Download, Pencil, Save, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { queueEdgePurge } from "@/services/edgeCache";
import { getLatestPatch } from "@/services/meta";
import { getProSources, refreshProSources, type ProSource } from "@/services/proSources";
import { DEFAULT_PRO_SOURCE_KEY } from "@/features/proStats/sourceKey";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { Select } from "@/components/ui/select";
import { confirmDialog } from "@/features/community/confirm";
import { cn } from "@/lib/utils";

const db: any = supabase;
const URL_PREFIX = "https://liquipedia.net/honorofkings/";

type ProRow = { name: string; picks: number; win_rate: number; pick_rate: number; ban_rate: number; sigma: number; tier: string };
type Result = { stats: number; unmatched: string[]; source_label?: string };

const ctl = "block h-11 w-full rounded-lg border border-border bg-bg-raised px-3 text-base text-text outline-none transition focus:border-accent focus:ring-1 focus:ring-accent sm:text-sm";
const btn = "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
const card = "space-y-3 rounded-card border border-border bg-bg-surface p-4 shadow-card";
// Edit / delete side by side: equal halves of the row; a long label wraps inside the button instead of overflowing on a phone.
const pairBtn = "h-auto min-h-11 w-full whitespace-normal px-3 text-center leading-tight";

async function fnError(error: any): Promise<string> {
  try { return (await error.context.json()).error ?? error.message; } catch { return error.message; }
}

export function ProStatsImport() {
  const toast = useToast();
  const sourcesQ = useAsync(getProSources, []);
  const sources = sourcesQ.status === "success" ? sourcesQ.data : [];
  const [selectedKey, setSelectedKey] = useState(DEFAULT_PRO_SOURCE_KEY);
  const [newSource, setNewSource] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [url, setUrl] = useState(`${URL_PREFIX}${DEFAULT_PRO_SOURCE_KEY}`);
  const [previewSource, setPreviewSource] = useState<ProSource | null>(null);
  const [rows, setRows] = useState<ProRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [editLabel, setEditLabel] = useState("");
  const [editPage, setEditPage] = useState("");

  const selectedSource = sources.find((source) => source.sourceKey === selectedKey) ?? null;

  useEffect(() => {
    if (newSource || sources.length === 0) return;
    const source = sources.find((item) => item.sourceKey === selectedKey) ?? sources.find((item) => item.sourceKey === DEFAULT_PRO_SOURCE_KEY) ?? sources[0];
    if (source && source.sourceKey !== selectedKey) setSelectedKey(source.sourceKey);
    if (source) setUrl(`${URL_PREFIX}${source.liquipediaPage}`);
  }, [sources, selectedKey, newSource]);

  async function fetchRows() {
    const submittedUrl = url.trim();
    const label = newSource ? newLabel.trim() : selectedSource?.displayName ?? "";
    if (!submittedUrl || !label) return;
    setBusy(true);
    setRows(null);
    setPreviewSource(null);
    try {
      const { data, error } = await db.functions.invoke("pro-stats", { body: { url: submittedUrl, version: 2 } });
      if (error) {
        toast.error(`ดึงข้อมูลไม่สำเร็จ: ${await fnError(error)}`);
        return;
      }
      const page = typeof data?.page === "string" ? data.page : "";
      const importedRows = Array.isArray(data?.rows) ? data.rows as ProRow[] : [];
      if (!page || importedRows.length === 0) {
        toast.error("ไม่พบข้อมูลฮีโร่จากลิงก์นี้");
        return;
      }
      if (!newSource && selectedSource && page !== selectedSource.liquipediaPage) {
        toast.error("URL ไม่ตรงกับรายการแข่งขันที่เลือก กรุณาเลือกแหล่งข้อมูลให้ตรงกัน");
        return;
      }
      setPreviewSource({ sourceKey: page, displayName: label, liquipediaPage: page });
      setRows(importedRows);
    } catch (error) {
      toast.error(error instanceof Error ? `ดึงข้อมูลไม่สำเร็จ: ${error.message}` : "ดึงข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!rows || !previewSource) return;
    setBusy(true);
    try {
      const patch = await getLatestPatch();
      if (!patch) {
        toast.error("ไม่พบแพตช์ล่าสุด");
        return;
      }
      const { data, error } = await db.rpc("admin_import_pro_stats_v2", {
        p_patch: patch.id,
        p_source_key: previewSource.sourceKey,
        p_source_label: previewSource.displayName,
        p_liquipedia_page: previewSource.liquipediaPage,
        p_rows: rows,
      });
      if (error) {
        toast.error(`บันทึกไม่สำเร็จ: ${error.message}`);
        return;
      }
      queueEdgePurge(["hero_stats", "pro_sources"]); // the import also creates/renames the tournament row
      const result = data as Result;
      toast.success(`บันทึกสถิติ ${previewSource.displayName} แล้ว ${result.stats} ฮีโร่ (แพตช์ ${patch.code})`);
      if (result.unmatched.length > 0) toast.error(`ข้าม ${result.unmatched.length} ชื่อที่ไม่ตรงกับฮีโร่ในฐานข้อมูล: ${result.unmatched.join(", ")}`);
      setSelectedKey(previewSource.sourceKey);
      setNewSource(false);
      setNewLabel("");
      setUrl(`${URL_PREFIX}${previewSource.liquipediaPage}`);
      await refreshProSources();
      sourcesQ.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function updateSource() {
    if (!selectedSource || busy) return;
    const label = editLabel.trim();
    const page = editPage.trim().replace(/^\/+|\/+$/g, "");
    if (!label || label.length > 80) {
      toast.error("ชื่อรายการแข่งขันต้องมี 1–80 ตัวอักษร");
      return;
    }
    if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/Statistics$/.test(page)) {
      toast.error("URL ต้องเป็นเส้นทาง Liquipedia ที่ลงท้ายด้วย /Statistics");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await db.rpc("admin_manage_pro_source_v1", {
        p_action: "update",
        p_source_key: selectedSource.sourceKey,
        p_display_name: label,
        p_liquipedia_page: page,
      });
      if (error) {
        toast.error(`แก้ไขรายการไม่สำเร็จ: ${error.message}`);
        return;
      }
      // A new URL also moves this tournament's hero_stats rows to the new key (updated_stats > 0).
      queueEdgePurge(Number(data?.updated_stats) > 0 ? ["pro_sources", "hero_stats"] : ["pro_sources"]);
      await refreshProSources();
      setSelectedKey(page);
      setUrl(`${URL_PREFIX}${page}`);
      setEditingSource(false);
      toast.success("แก้ไขรายการแข่งขันแล้ว");
      sourcesQ.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "แก้ไขรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSource() {
    if (!selectedSource || busy) return;
    const confirmed = await confirmDialog({
      title: `ลบรายการ “${selectedSource.displayName}”?`,
      message: "สถิติฮีโร่ทั้งหมดของรายการนี้ทุกแพตช์จะถูกลบด้วย การลบนี้ย้อนกลับไม่ได้",
      confirmLabel: "ลบ",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("admin_manage_pro_source_v1", {
        p_action: "delete",
        p_source_key: selectedSource.sourceKey,
        p_display_name: null,
        p_liquipedia_page: null,
      });
      if (error) {
        toast.error(`ลบรายการไม่สำเร็จ: ${error.message}`);
        return;
      }
      queueEdgePurge(["pro_sources", "hero_stats"]); // the RPC deletes the tournament's hero_stats rows too
      const remaining = await refreshProSources();
      const fallback = remaining[0] ?? null;
      setSelectedKey(fallback?.sourceKey ?? "");
      setUrl(fallback ? `${URL_PREFIX}${fallback.liquipediaPage}` : "");
      setRows(null);
      setPreviewSource(null);
      setEditingSource(false);
      toast.success(`ลบรายการแล้ว · ลบสถิติ ${Number(data?.deleted_stats) || 0} แถว`);
      sourcesQ.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ลบรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function chooseSource(value: string) {
    if (value === "__new__") {
      setNewSource(true);
      setEditingSource(false);
      setNewLabel("");
      setUrl("");
      setRows(null);
      setPreviewSource(null);
      return;
    }
    const source = sources.find((item) => item.sourceKey === value);
    if (!source) return;
    setNewSource(false);
    setEditingSource(false);
    setSelectedKey(source.sourceKey);
    setUrl(`${URL_PREFIX}${source.liquipediaPage}`);
    setRows(null);
    setPreviewSource(null);
  }

  return (
    <section className={card}>
      <h2 className="font-display text-base font-semibold">นำเข้าสถิติ Pro จาก Liquipedia</h2>
      <p className="text-xs text-text-muted">
        เลือกรายการแข่งขันที่ต้องการนำเข้า หรือเพิ่มแหล่งข้อมูลใหม่ได้ แต่ละรายการจะเก็บสถิติแยกจากกัน ไม่เขียนทับ RPL/AIC รายการอื่น
        · Tier ตัดจาก ∑ (Picks + Bans) เทียบฮีโร่ที่ ∑ สูงสุด: ≥80% = S+ · ≥60% = S · ≥40% = A · ≥20% = B · ต่ำกว่า = C
        · ข้อมูลจาก Liquipedia (CC-BY-SA 3.0) · Liquipedia จำกัดการดึง 1 ครั้งต่อ 30 วินาที
      </p>
      <div className="space-y-2">
        <Select aria-label="เลือกรายการแข่งขัน" value={newSource ? "__new__" : selectedKey} onChange={(event) => chooseSource(event.target.value)} disabled={busy || editingSource || sourcesQ.status !== "success"} className={ctl}>
          {sources.map((source) => <option key={source.sourceKey} value={source.sourceKey}>{source.displayName}</option>)}
          <option value="__new__">+ เพิ่มรายการแข่งขันใหม่</option>
        </Select>
        {selectedSource && !newSource && !editingSource && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => { setEditLabel(selectedSource.displayName); setEditPage(selectedSource.liquipediaPage); setEditingSource(true); setRows(null); setPreviewSource(null); }} className={cn(btn, pairBtn, "border border-border bg-bg-raised hover:border-text-faint")}>
              <Pencil className="h-4 w-4 shrink-0" /> แก้ไขรายการ
            </button>
            <button type="button" disabled={busy} onClick={() => void deleteSource()} className={cn(btn, pairBtn, "border border-loss/30 text-loss hover:bg-loss/10")}>
              <Trash2 className="h-4 w-4 shrink-0" /> ลบรายการและสถิติ
            </button>
          </div>
        )}
        {editingSource && selectedSource && (
          <div className="space-y-2 rounded-lg border border-border bg-bg-raised/60 p-3">
            <label className="block space-y-1 text-xs text-text-muted">
              <span>ชื่อรายการแข่งขัน</span>
              <input value={editLabel} onChange={(event) => setEditLabel(event.target.value)} maxLength={80} className={ctl} />
            </label>
            <label className="block space-y-1 text-xs text-text-muted">
              <span>Liquipedia path (ไม่ต้องใส่โดเมน)</span>
              <input value={editPage} onChange={(event) => setEditPage(event.target.value)} maxLength={300} className={ctl} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !editLabel.trim() || !editPage.trim()} onClick={() => void updateSource()} className={`${btn} bg-accent text-accent-fg`}>
                <Save className="h-4 w-4" /> {busy ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
              </button>
              <button type="button" disabled={busy} onClick={() => setEditingSource(false)} className={`${btn} border border-border bg-bg-surface`}>
                <X className="h-4 w-4" /> ยกเลิก
              </button>
            </div>
          </div>
        )}
        {newSource && <input value={newLabel} onChange={(event) => setNewLabel(event.target.value)} maxLength={80} placeholder="ชื่อรายการ เช่น AIC 2026" aria-label="ชื่อรายการแข่งขันใหม่" className={ctl} />}
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className={ctl} value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url" aria-label="URL หน้า Statistics" readOnly={!newSource} placeholder={`${URL_PREFIX}.../Statistics`} />
          <button type="button" disabled={busy || !url.trim() || (newSource && !newLabel.trim()) || (!newSource && !selectedSource)} onClick={() => void fetchRows()} className={`${btn} border border-border bg-bg-raised hover:border-text-faint`}>
            <Download className="h-4 w-4" /> {busy && !rows ? "กำลังดึง..." : "ดึงข้อมูล"}
          </button>
        </div>
      </div>

      {rows && previewSource && (
        <>
          <p className="flex items-start gap-1.5 text-sm text-win">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>อ่านได้ {rows.length} ฮีโร่ · {previewSource.displayName} · ∑ สูงสุด {rows[0]?.sigma} ({rows[0]?.name})</span>
          </p>
          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-bg-raised text-text-muted"><tr><th className="px-2 py-1.5">ฮีโร่</th><th className="px-2 py-1.5 text-right">∑</th><th className="px-2 py-1.5 text-right">Pick</th><th className="px-2 py-1.5 text-right">Win%</th><th className="px-2 py-1.5 text-right">Tier</th></tr></thead>
              <tbody>{rows.map((row) => <tr key={row.name} className="border-t border-border"><td className="px-2 py-1.5">{row.name}</td><td className="px-2 py-1.5 text-right">{row.sigma}</td><td className="px-2 py-1.5 text-right">{row.picks}</td><td className="px-2 py-1.5 text-right">{row.win_rate}</td><td className="px-2 py-1.5 text-right">{row.tier}</td></tr>)}</tbody>
            </table>
          </div>
          <button type="button" disabled={busy} onClick={() => void save()} className={`${btn} w-full bg-accent text-accent-fg hover:opacity-90`}>
            {busy ? "กำลังบันทึก..." : `บันทึก ${previewSource.displayName}`}
          </button>
        </>
      )}
    </section>
  );
}
