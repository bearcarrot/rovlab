import { useEffect, useState } from "react";
import { ImagePlus, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { uploadCatalogImage } from "@/lib/r2Upload";
import { deleteRankAsset, listRankAssets, saveRankAsset, type RankAsset } from "@/services/rankAssets";

const empty = { rankCode: "", name: "", aliases: "", imageUrl: "", sortOrder: 0, isActive: true };

export function AdminRankAssets() {
  const toast = useToast();
  const [rows, setRows] = useState<RankAsset[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setRows(await listRankAssets({ includeInactive: true, refresh: true }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "โหลดแรงค์ไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function startEdit(row?: RankAsset) {
    if (!row) {
      setEditing(null);
      setForm({ ...empty, sortOrder: rows.length ? Math.max(...rows.map((r) => r.sortOrder)) + 10 : 10 });
      return;
    }
    setEditing(row.rankCode);
    setForm({
      rankCode: row.rankCode,
      name: row.name,
      aliases: row.aliases.join(", "),
      imageUrl: row.imageUrl ?? "",
      sortOrder: row.sortOrder,
      isActive: row.isActive,
    });
  }

  async function upload(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("กรุณาเลือกไฟล์รูปภาพ");
      return;
    }
    setBusy(true);
    try {
      const url = await uploadCatalogImage(file, "rank");
      setForm((current) => ({ ...current, imageUrl: url }));
      toast.success("อัปโหลดรูปแรงค์เข้า R2 แล้ว");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      await saveRankAsset({
        rankCode: form.rankCode,
        name: form.name,
        aliases: form.aliases.split(","),
        imageUrl: form.imageUrl || null,
        sortOrder: Number(form.sortOrder) || 0,
        isActive: form.isActive,
      }, editing ?? undefined);
      toast.success(editing ? "บันทึกการแก้ไขแรงค์แล้ว" : "เพิ่มแรงค์แล้ว");
      setEditing(null);
      setForm(empty);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "บันทึกแรงค์ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: RankAsset) {
    if (!window.confirm(`ลบแรงค์ "${row.name}" ถาวรหรือไม่? หากมีสมาชิกหรือคำขอใช้งานอยู่ ระบบจะป้องกันการลบ`)) return;
    try {
      await deleteRankAsset(row.rankCode);
      toast.success("ลบแรงค์แล้ว");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ลบแรงค์ไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="h-5 w-5 text-accent" /> จัดการแรงค์</h1>
          <p className="mt-1 text-xs text-text-faint">เพิ่ม / แก้ไข / ปิดใช้งานแรงค์และรูปที่ใช้ใน Verified Rank · รูปอัปโหลดเข้า R2 หรือวาง HTTPS URL ได้</p>
        </div>
        <button type="button" onClick={() => void refresh()} className="flex h-10 w-10 items-center justify-center rounded-lg border border-border" aria-label="รีเฟรช"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {loading && <p className="text-sm text-text-muted">กำลังโหลด...</p>}
        {!loading && rows.map((row) => (
          <div key={row.rankCode} className="flex min-w-0 items-center gap-3 rounded-card border border-border bg-bg-surface p-3">
            {row.imageUrl ? <img src={row.imageUrl} alt={row.name} className="h-14 w-14 shrink-0 rounded-lg border border-border bg-bg-raised object-contain" /> : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-[10px] text-text-faint">ไม่มีรูป</div>}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{row.name}</p>
              <p className="truncate text-[11px] text-text-faint">{row.rankCode} · ลำดับ {row.sortOrder}</p>
              <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] ${row.isActive ? "border-win/40 text-win" : "border-border text-text-faint"}`}>{row.isActive ? "เปิดใช้งาน" : "ปิดใช้งาน"}</span>
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              <button type="button" onClick={() => startEdit(row)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border" aria-label={`แก้ไข ${row.name}`}><Pencil className="h-4 w-4" /></button>
              <button type="button" onClick={() => void remove(row)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-loss/30 text-loss" aria-label={`ลบ ${row.name}`}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
        {!loading && rows.length === 0 && <p className="text-sm text-text-muted">ยังไม่มีข้อมูลแรงค์</p>}
      </div>

      <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-semibold">{editing ? "แก้ไขแรงค์" : "เพิ่มแรงค์ใหม่"}</h2>
          {editing && <button type="button" onClick={() => startEdit()} className="text-xs text-accent">ยกเลิกการแก้ไข</button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-text-muted">รหัสแรงค์ (rank_code)
            <input value={form.rankCode} disabled={!!editing} onChange={(e) => setForm((v) => ({ ...v, rankCode: e.target.value }))} placeholder="เช่น challenger" maxLength={64} className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm" />
          </label>
          <label className="block text-xs text-text-muted">ชื่อที่แสดง
            <input value={form.name} onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))} placeholder="เช่น Challenger" maxLength={80} className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm" />
          </label>
          <label className="block text-xs text-text-muted sm:col-span-2">ชื่ออื่น / คำที่ OCR ใช้เทียบ (คั่นด้วย ,)
            <input value={form.aliases} onChange={(e) => setForm((v) => ({ ...v, aliases: e.target.value }))} placeholder="เช่น Challenger, ชาเลนเจอร์" className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm" />
          </label>
          <label className="block text-xs text-text-muted sm:col-span-2">URL รูปภาพ (HTTPS)
            <input value={form.imageUrl} onChange={(e) => setForm((v) => ({ ...v, imageUrl: e.target.value }))} placeholder="https://assets.rovlab.app/rank/..." className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm" />
          </label>
          <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-bg-raised sm:col-span-2">
            <ImagePlus className="h-4 w-4" /> {busy ? "กำลังอัปโหลด..." : "อัปโหลดรูปเข้า R2 /rank"}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={busy} className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          </label>
          {form.imageUrl && <div className="flex items-center gap-3 sm:col-span-2"><img src={form.imageUrl} alt="ตัวอย่างรูปแรงค์" className="h-16 w-16 rounded-lg border border-border bg-bg-raised object-contain" /><span className="min-w-0 break-all text-[11px] text-text-faint">{form.imageUrl}</span></div>}
          <label className="block text-xs text-text-muted">ลำดับแสดง
            <input type="number" min="0" value={form.sortOrder} onChange={(e) => setForm((v) => ({ ...v, sortOrder: Number(e.target.value) }))} className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm((v) => ({ ...v, isActive: e.target.checked }))} /> เปิดใช้งานแรงค์</label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy || !form.rankCode.trim() || !form.name.trim()} onClick={() => void save()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg disabled:opacity-50"><Plus className="h-4 w-4" /> {busy ? "กำลังบันทึก..." : editing ? "บันทึกการแก้ไข" : "เพิ่มแรงค์"}</button>
        </div>
      </section>
    </div>
  );
}
