import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/filter-chip";
import { useEffect, useState } from "react";
import { RefreshCw, ShieldCheck, ZoomIn } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import {
  getRankEvidenceObjectUrl,
  listAdminRankRequests,
  reviewRankRequest,
  revokeVerifiedRank,
  setVerifiedRankExpiry,
  type AdminRankRequest,
  type RankRequestStatus,
} from "@/services/verifiedRank";
import { listRankAssets } from "@/services/rankAssets";
import { ADMIN_COUNTS_CHANGED } from "@/features/auth/adminMenuCounts";
import { ProfileImageLightbox } from "@/features/profile/ProfileImageLightbox";
import {
  SHADOW_CRITERIA_VERSION,
  SHADOW_REASON_LABEL,
  evaluateShadow,
  shadowOpenIdConflicts,
  summarizeShadow,
  type ShadowSummary,
  type ShadowVerdict,
} from "@/features/admin/rankShadow";

const PAGE = 20;
const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "รอตรวจสอบ", className: "border-accent/40 bg-accent/10 text-accent" },
  approved: { label: "ยืนยันแล้ว", className: "border-win/40 bg-win/10 text-win" },
  rejected: { label: "ไม่ผ่าน", className: "border-loss/40 bg-loss/10 text-loss" },
  revoked: { label: "ถอดป้ายแล้ว", className: "border-border bg-bg-raised text-text-muted" },
};
const fmt = (value?: string | null) => value
  ? new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" })
  : "—";
const dateValue = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }) : "";

// Auto-Approve is evaluated in Shadow Mode only: shown to the admin, never acted on (see features/admin/rankShadow.ts).
function ShadowBox({ verdict }: { verdict: ShadowVerdict }) {
  return (
    <div className="rounded-lg border border-dashed border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">Auto-Approve · Shadow Mode</p>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] ${verdict.eligible ? "border-win/40 text-win" : "border-border text-text-muted"}`}>
          {verdict.eligible ? "เข้าเกณฑ์ (ยังไม่อนุมัติอัตโนมัติ)" : "ไม่เข้าเกณฑ์"}
        </span>
      </div>
      {!verdict.eligible && <p className="mt-1 text-xs text-text-muted">{verdict.reasons.map((r) => SHADOW_REASON_LABEL[r]).join(" · ")}</p>}
    </div>
  );
}

function ShadowSummaryPanel({ s, filter }: { s: ShadowSummary; filter: RankRequestStatus | "all" }) {
  const cell = (label: string, value: number, tone = "") => (
    <div className="rounded-lg bg-bg-raised p-2">
      <p className="text-[10px] text-text-faint">{label}</p>
      <p className={`font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
  const pending = s.pending.eligible + s.pending.notEligible;
  const decided = s.total - pending;
  return (
    <section aria-label="สรุป Auto-Approve Shadow Mode" className="space-y-2 rounded-card border border-dashed border-border bg-bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Auto-Approve · Shadow Mode (ยังไม่เปิดใช้งาน)</h2>
        <span className="text-[10px] text-text-faint">เกณฑ์ {SHADOW_CRITERIA_VERSION}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
        {pending > 0 && cell(`รอตรวจที่เข้าเกณฑ์ (จาก ${pending})`, s.pending.eligible)}
        {decided > 0 && (
          <>
            {cell("ตรงกับแอดมิน · อนุมัติ", s.agreeApprove, "text-win")}
            {cell("ตรงกับแอดมิน · ปฏิเสธ", s.agreeReject)}
            {cell("False Positive (เข้าเกณฑ์ แต่แอดมินปฏิเสธ)", s.falsePositive, s.falsePositive > 0 ? "text-loss" : "")}
            {cell("False Negative (ไม่เข้าเกณฑ์ แต่แอดมินอนุมัติ)", s.falseNegative)}
            {s.revoked > 0 && cell(`เข้าเกณฑ์แต่ถูกถอดป้ายภายหลัง (จาก ${s.revoked})`, s.eligibleRevoked, s.eligibleRevoked > 0 ? "text-loss" : "")}
          </>
        )}
      </div>
      {decided === 0 && <p className="text-xs text-text-muted">ยังไม่มีคำขอที่ตัดสินแล้วในรายการนี้ เลือก “ทั้งหมด” เพื่อเทียบกับผลตัดสินของแอดมิน</p>}
      <p className="text-[10px] leading-relaxed text-text-faint">
        เข้าเกณฑ์ = UID และแรงค์อ่านได้และตรงกับที่แจ้ง ภาพชัด คำแนะนำเป็น likely_match และ OpenID ไม่ซ้ำกับคำขอของบัญชีอื่นในรายการนี้ (ต้องครบทุกข้อ ไม่ใช้คะแนนอย่างเดียว)
        · ประเมินจากผลที่บันทึกไว้แล้วตอนส่งคำขอ ไม่เรียก AI ไม่บันทึกข้อมูลเพิ่ม และไม่เปลี่ยนสถานะคำขอ
        · สรุปจาก {s.total} รายการที่โหลดในหน้านี้{filter !== "all" && decided > 0 ? " เลือก “ทั้งหมด” เพื่อเทียบกับผลตัดสินทั้งหมด" : ""}
        · คะแนน 100/100 ไม่ได้ยืนยันว่าภาพไม่ถูกตัดต่อ
      </p>
    </section>
  );
}

function RequestCard({ row, onChanged, rankLabels, shadow }: { row: AdminRankRequest; onChanged: () => void; rankLabels: Record<string, string>; shadow: ShadowVerdict }) {
  const toast = useToast();
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [evidenceLightboxOpen, setEvidenceLightboxOpen] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState("");
  const [expiryReason, setExpiryReason] = useState("");
  const [newExpiry, setNewExpiry] = useState(dateValue(row.expiresAt));
  const ai = row.aiResult;
  const recommendation = ai?.recommendation ?? "manual_review";

  useEffect(() => () => {
    if (evidenceUrl) URL.revokeObjectURL(evidenceUrl);
  }, [evidenceUrl]);

  async function showEvidence(forceReload = false) {
    if (evidenceUrl && !forceReload && !evidenceError) {
      setEvidenceLightboxOpen(true);
      return;
    }
    if (evidenceUrl) URL.revokeObjectURL(evidenceUrl);
    setEvidenceError(null);
    setEvidenceBusy(true);
    try {
      const url = await getRankEvidenceObjectUrl(row.id);
      setEvidenceUrl(url);
      setEvidenceLightboxOpen(true);
    } catch (e) {
      const message = e instanceof Error && e.message.trim() ? e.message : "เปิดหลักฐานไม่สำเร็จ";
      setEvidenceError(message);
      toast.error(message);
    } finally {
      setEvidenceBusy(false);
    }
  }

  async function decide(decision: "approve" | "reject") {
    if (decision === "reject" && !reason.trim()) {
      toast.error("กรุณาระบุเหตุผลที่ไม่อนุมัติ");
      return;
    }
    if (decision === "approve" && !expiry) {
      toast.error("กรุณากำหนดวันหมดอายุ");
      return;
    }
    setBusy(true);
    try {
      const expiresAt = decision === "approve" ? new Date(`${expiry}T23:59:59+07:00`).toISOString() : undefined;
      await reviewRankRequest({ id: row.id, decision, reason, expiresAt });
      toast.success(decision === "approve" ? "อนุมัติ Verified Rank แล้ว" : "ปฏิเสธคำขอแล้ว");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกผลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!reason.trim()) {
      toast.error("กรุณาระบุเหตุผลก่อนถอดป้าย");
      return;
    }
    setBusy(true);
    try {
      await revokeVerifiedRank(row.userId, reason);
      toast.success("ถอด Verified Rank แล้ว");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ถอดป้ายไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function updateExpiry() {
    if (!newExpiry || !expiryReason.trim()) {
      toast.error("กรุณาระบุวันหมดอายุและเหตุผล");
      return;
    }
    setBusy(true);
    try {
      await setVerifiedRankExpiry(row.userId, new Date(`${newExpiry}T23:59:59+07:00`).toISOString(), expiryReason);
      toast.success("ปรับวันหมดอายุแล้ว");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ปรับวันหมดอายุไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 rounded-card border border-border bg-bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATUS[row.status]?.className ?? STATUS.pending.className}`}>
          {STATUS[row.status]?.label ?? row.status}
        </span>
        <span className="text-sm font-semibold">{rankLabels[row.requestedRank] ?? row.requestedRank}</span>
        <span className="ml-auto text-[11px] text-text-faint">{fmt(row.createdAt)}</span>
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div><span className="text-xs text-text-faint">ผู้สมัคร</span><p className="break-words">{row.displayName || "ผู้ใช้"} {row.handle ? `@${row.handle}` : ""}</p></div>
        <div><span className="text-xs text-text-faint">OpenID ที่แจ้ง</span><p className="break-all font-mono">{row.openid}</p></div>
      </div>

      <div className="rounded-lg border border-border bg-bg-raised p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold">Gemini Shadow Analysis</p>
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-text-muted">
            {recommendation === "likely_match" ? "อ่านข้อมูลตรงกัน · รอตรวจสอบด้วยตนเอง" : recommendation === "mismatch" ? "พบข้อมูลไม่ตรงกัน · รอตรวจสอบด้วยตนเอง" : "ต้องตรวจด้วยตนเอง"}
          </span>
        </div>
        {ai ? (
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-text-faint">UID อ่านได้</span><p>{ai.uid_readable ? "ได้" : "ไม่ชัด"}</p></div>
            <div><span className="text-text-faint">UID ตรงกัน</span><p>{ai.uid_match ? "ตรง" : ai.uid_readable ? "ไม่ตรง" : "ยืนยันไม่ได้"}</p></div>
            <div><span className="text-text-faint">UID จากภาพ</span><p className="break-all font-mono">{ai.detected_uid || "อ่านไม่ได้"}</p></div>
            <div><span className="text-text-faint">แรงค์จากภาพ</span><p>{rankLabels[ai.detected_rank ?? ""] ?? ai.detected_rank ?? "อ่านไม่ได้"}</p></div>
            <div><span className="text-text-faint">แรงค์ตรงกัน</span><p>{ai.rank_match ? "ตรง" : ai.rank_readable ? "ไม่ตรง" : "ยืนยันไม่ได้"}</p></div>
            <div><span className="text-text-faint">คุณภาพภาพ</span><p>{ai.image_quality ?? "ไม่ทราบ"}</p></div>
            <div><span className="text-text-faint">คะแนนความสอดคล้อง</span><p className="font-semibold tabular-nums">{Number.isFinite(ai.confidence_score) ? `${ai.confidence_score}/100` : "ไม่มีคะแนน"}</p></div>
          </div>
        ) : <p className="mt-2 text-xs text-text-muted">AI วิเคราะห์ไม่สำเร็จหรือไม่ได้ใช้งาน — โปรดตรวจสอบหลักฐานด้วยตนเอง</p>}
        <p className="mt-2 text-[10px] text-text-faint">คะแนนนี้เป็นคะแนนความสอดคล้องจาก UID 50 + แรงค์ 35 + คุณภาพภาพ 15 ไม่ใช่ความน่าจะเป็นที่ภาพเป็นของจริง และไม่สามารถตรวจจับภาพตัดต่อได้ ใช้จัดลำดับการตรวจเท่านั้น — ทุกคำขอยังต้องให้แอดมินอนุมัติ</p>
      </div>

      <ShadowBox verdict={shadow} />

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={evidenceBusy} onClick={() => void showEvidence()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-xs hover:bg-bg-raised disabled:opacity-50">
          <ZoomIn className="h-3.5 w-3.5" /> {evidenceBusy ? "กำลังโหลด..." : evidenceUrl ? "ขยายหลักฐาน" : "ดูหลักฐานส่วนตัว"}
        </Button>
        {row.expiresAt && <span className="text-[11px] text-text-faint">หมดอายุ {fmt(row.expiresAt)}</span>}
      </div>
      {evidenceError && (
        <div role="alert" aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-loss/40 bg-loss/5 px-3 py-2 text-xs text-loss">
          <span className="min-w-0 flex-1 break-words">{evidenceError}</span>
          <Button type="button" size="sm" variant="outline" disabled={evidenceBusy} onClick={() => void showEvidence(true)}>
            {evidenceBusy ? "กำลังโหลด..." : "ลองโหลดใหม่"}
          </Button>
        </div>
      )}
      {evidenceUrl && !evidenceError && (
        <button type="button" onClick={() => setEvidenceLightboxOpen(true)} aria-label="ขยายภาพหลักฐาน" className="group block w-full rounded-lg border border-border bg-bg-raised p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <img
            src={evidenceUrl}
            alt="หลักฐานภาพโปรไฟล์ RoV — กดเพื่อขยาย"
            onError={() => setEvidenceError("แสดงภาพหลักฐานไม่สำเร็จ กรุณาลองโหลดใหม่")}
            className="mx-auto max-h-[320px] max-w-full object-contain transition-opacity group-hover:opacity-90"
          />
          <span className="mt-2 flex items-center justify-center gap-1.5 text-xs text-text-muted"><ZoomIn className="h-3.5 w-3.5" />กดเพื่อดูภาพขนาดใหญ่</span>
        </button>
      )}
      <ProfileImageLightbox
        open={evidenceLightboxOpen}
        src={evidenceUrl}
        alt="หลักฐานภาพยืนยันแรงค์ RoV"
        fallback="แสดงภาพหลักฐานไม่สำเร็จ ปิดหน้าต่างแล้วกดโหลดใหม่"
        shape="image"
        dialogLabel="หลักฐานภาพยืนยันแรงค์ขนาดใหญ่"
        closeLabel="ปิดภาพหลักฐาน"
        onImageError={() => setEvidenceError("แสดงภาพหลักฐานไม่สำเร็จ กรุณาลองโหลดใหม่")}
        onClose={() => setEvidenceLightboxOpen(false)}
      />

      {row.status === "pending" && (
        <div className="space-y-2 border-t border-border pt-3">
          <label className="block text-xs text-text-muted" htmlFor={`rank-reason-${row.id}`}>เหตุผล (จำเป็นเมื่อปฏิเสธ)</label>
          <Textarea id={`rank-reason-${row.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm" />
          <label className="block text-xs text-text-muted" htmlFor={`rank-expiry-${row.id}`}>วันหมดอายุ (จำเป็นเมื่ออนุมัติ)</label>
          <DatePicker label="วันหมดอายุ" value={expiry} onChange={setExpiry} min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" })} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !expiry} onClick={() => void decide("approve")} className="min-h-10 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-fg disabled:opacity-50">อนุมัติ</Button>
            <Button type="button" disabled={busy || !reason.trim()} onClick={() => void decide("reject")} className="min-h-10 rounded-lg border border-loss/40 px-3 text-xs text-loss disabled:opacity-50">ปฏิเสธ</Button>
          </div>
        </div>
      )}

      {row.status === "approved" && (
        <div className="space-y-2 border-t border-border pt-3">
          <label className="block text-xs text-text-muted" htmlFor={`rank-new-expiry-${row.id}`}>ปรับวันหมดอายุ</label>
          <DatePicker label="ปรับวันหมดอายุ" value={newExpiry} onChange={setNewExpiry} min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" })} />
          <Input value={expiryReason} onChange={(e) => setExpiryReason(e.target.value)} maxLength={500} placeholder="เหตุผลที่ปรับวันหมดอายุ" className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm" />
          <label className="block text-xs text-text-muted" htmlFor={`rank-revoke-reason-${row.id}`}>เหตุผลถอดป้าย</label>
          <Textarea id={`rank-revoke-reason-${row.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !newExpiry || !expiryReason.trim()} onClick={() => void updateExpiry()} className="min-h-10 rounded-lg border border-border px-3 text-xs disabled:opacity-50">บันทึกวันหมดอายุ</Button>
            <Button type="button" disabled={busy || !reason.trim()} onClick={() => void revoke()} className="min-h-10 rounded-lg border border-loss/40 px-3 text-xs text-loss disabled:opacity-50">ถอดป้าย</Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function AdminVerifiedRank() {
  const [status, setStatus] = useState<RankRequestStatus | "all">("pending");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<AdminRankRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rankLabels, setRankLabels] = useState<Record<string, string>>({});

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const result = await listAdminRankRequests(status, page * PAGE, PAGE);
      setRows(result.rows);
      setTotal(result.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดรายการไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [status, page]);
  useEffect(() => {
    void listRankAssets({ includeInactive: true }).then((assets) => {
      setRankLabels(Object.fromEntries(assets.map((asset) => [asset.rankCode, asset.name])));
    }).catch(() => undefined);
  }, []);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  // Shadow Mode: computed from the rows already loaded (no extra request, nothing written).
  const sharedOpenIds = shadowOpenIdConflicts(rows);
  const shadowSummary = summarizeShadow(rows);
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight"><ShieldCheck className="h-5 w-5" /> Verified Rank</h1>
          <p className="mt-1 text-xs text-text-faint">ตรวจสอบหลักฐานและกำหนดวันหมดอายุด้วยตนเอง · Gemini เป็นเพียงตัวช่วยอ่านข้อความจากภาพ (OCR)</p>
        </div>
        <Button size="icon" type="button" onClick={() => void refresh()} aria-label="รีเฟรชรายการ" className="h-9 w-9 p-0 rounded-lg border border-border text-text-muted hover:text-text"><RefreshCw className="h-4 w-4" /></Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {([["pending", "รอตรวจ"], ["approved", "อนุมัติแล้ว"], ["rejected", "ปฏิเสธ"], ["revoked", "ถอดป้าย"], ["all", "ทั้งหมด"]] as const).map(([value, label]) => (
          <FilterChip key={value} active={status === value} onClick={() => { setStatus(value); setPage(0); }} label={label} />
        ))}
      </div>

      {loading && <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-48" />)}</div>}
      {!loading && error && <ErrorState message={error} onRetry={() => void refresh()} />}
      {!loading && !error && rows.length === 0 && <EmptyState icon={ShieldCheck} title="ไม่มีคำขอ" description="เมื่อมีผู้ใช้ส่งคำขอยืนยันแรงค์ รายการจะแสดงที่นี่" />}
      {!loading && !error && rows.length > 0 && (
        <>
          <ShadowSummaryPanel s={shadowSummary} filter={status} />
          <p className="text-xs text-text-muted">{total.toLocaleString()} รายการ · หน้า {page + 1}/{pages}</p>
          <ul className="space-y-4">{rows.map((row) => <RequestCard key={row.id} row={row} rankLabels={rankLabels} shadow={evaluateShadow(row.aiResult, { openidShared: sharedOpenIds.has(row.id) })} onChanged={() => {
            window.dispatchEvent(new Event(ADMIN_COUNTS_CHANGED));
            void refresh();
          }} />)}</ul>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="min-h-10 rounded-lg border border-border px-3 text-xs disabled:opacity-50">ก่อนหน้า</Button>
            <Button type="button" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)} className="min-h-10 rounded-lg border border-border px-3 text-xs disabled:opacity-50">ถัดไป</Button>
          </div>
        </>
      )}
    </div>
  );
}
