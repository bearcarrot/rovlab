import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ShieldCheck, Upload } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { RankBadge } from "@/components/RankBadge";
import { RankProofExample } from "@/features/profile/RankProofExample";
import { fileToRankProfileBase64 } from "@/lib/image";
import { getMyRankRequest, submitRankRequest, type MyRankRequest, type VerifiedRank } from "@/services/verifiedRank";
import { getMyRankCode, listRankAssets, requiresRankVerification, setMyRankCode, type RankAsset } from "@/services/rankAssets";

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "รอตรวจสอบ", className: "border-accent/40 bg-accent/10 text-accent" },
  approved: { label: "ยืนยันแล้ว", className: "border-win/40 bg-win/10 text-win" },
  rejected: { label: "ไม่ผ่านการตรวจสอบ", className: "border-loss/40 bg-loss/10 text-loss" },
  revoked: { label: "ถูกถอดการยืนยัน", className: "border-border bg-bg-raised text-text-muted" },
};

export function VerifiedRankRequestCard({ onRankChange }: { onRankChange?: (rankCode: string) => void }) {
  const toast = useToast();
  const [request, setRequest] = useState<MyRankRequest | null>(null);
  const [ranks, setRanks] = useState<RankAsset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [rank, setRank] = useState<VerifiedRank>("");
  const [openid, setOpenid] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingRank, setSavingRank] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedRank = useMemo(() => ranks.find((item) => item.rankCode === rank) ?? null, [ranks, rank]);
  const needsVerification = selectedRank ? requiresRankVerification(selectedRank) : false;
  const activeRanks = ranks.filter((item) => item.isActive);

  async function refresh() {
    try {
      const [nextRequest, assets, currentRank] = await Promise.all([
        getMyRankRequest(),
        listRankAssets({ refresh: true }),
        getMyRankCode(),
      ]);
      setRequest(nextRequest);
      const available = assets.filter((asset) => asset.isActive);
      setRanks(available);
      const initial = currentRank ?? nextRequest?.requestedRank ?? available.find((item) => !requiresRankVerification(item))?.rankCode ?? "";
      setRank((current) => current && available.some((item) => item.rankCode === current) ? current : initial);
    } catch {
      toast.error("โหลดข้อมูลแรงค์ไม่สำเร็จ");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function chooseRank(next: RankAsset) {
    setRank(next.rankCode);
    setFile(null);
    setDropdownOpen(false);
    if (requiresRankVerification(next)) return;

    setSavingRank(true);
    try {
      await setMyRankCode(next.rankCode);
      onRankChange?.(next.rankCode);
      toast.success("ตั้งแรงค์แล้ว แสดงในโปรไฟล์และ Community ทันที");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ตั้งแรงค์ไม่สำเร็จ");
      await refresh();
    } finally {
      setSavingRank(false);
    }
  }

  async function submit() {
    if (!openid.trim() || openid.trim().length > 128 || !rank || !file || !needsVerification || busy || request?.status === "pending") return;
    setBusy(true);
    try {
      const image = await fileToRankProfileBase64(file);
      const result = await submitRankRequest({ openid, rank, image });
      setFile(null);
      setOpenid("");
      toast.success("ส่งคำขอแล้ว รอแอดมินตรวจสอบ");
      await refresh();
      if (result.analysis.recommendation === "mismatch") {
        toast.info("ระบบอ่านข้อมูลพบจุดที่ไม่ตรงกัน แอดมินจะตรวจหลักฐานอีกครั้ง");
      } else if (result.analysis.recommendation === "manual_review") {
        toast.info("ระบบอ่านข้อมูลได้ไม่ครบ คำขอจะเข้าสู่การตรวจสอบด้วยตนเอง");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ส่งคำขอไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const pending = request?.status === "pending";
  const status = request ? STATUS[request.status] : null;
  const requestedRankName = ranks.find((item) => item.rankCode === request?.requestedRank)?.name ?? request?.requestedRank;

  return (
    <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
      <div>
        <h2 className="font-display text-base font-semibold">RoV LAB Rank</h2>
        <p className="mt-1 text-xs text-text-muted">
          เลือกแรงค์เพื่อแสดงข้างชื่อในโปรไฟล์และ Community แรงค์ระดับสูงต้องส่งภาพให้แอดมินตรวจสอบ
        </p>
      </div>

      {loaded && request && status && (
        <div className="space-y-1 rounded-lg border border-border bg-bg-raised p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-xs ${status.className}`}>{status.label}</span>
            <span className="text-xs text-text-muted">{requestedRankName}</span>
            <span className="ml-auto text-[11px] text-text-faint">{new Date(request.createdAt).toLocaleDateString("th-TH")}</span>
          </div>
          {request.decisionReason && <p className="text-xs text-text-muted">{request.decisionReason}</p>}
          {pending && <p className="text-xs text-text-muted">คำขอแรงค์สูงกำลังรอตรวจสอบ คุณยังเลือกแรงค์ระดับทั่วไปได้</p>}
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-xs font-medium text-text-muted" id="rank-select-label">แรงค์ของคุณ</label>
        <div className="relative">
          <button
            type="button"
            aria-labelledby="rank-select-label"
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
            disabled={!loaded || savingRank || busy}
            onClick={() => setDropdownOpen((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 text-left text-sm disabled:opacity-60"
          >
            <span className="flex min-w-0 items-center gap-2">
              {selectedRank && <RankBadge rank={selectedRank.rankCode} className="h-6 w-6" />}
              <span className="truncate">{selectedRank?.name ?? (loaded ? "เลือกแรงค์" : "กำลังโหลดแรงค์...")}</span>
              {selectedRank && <span className="text-[10px] text-text-faint">{needsVerification ? "ต้องยืนยัน" : "เลือกได้ทันที"}</span>}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" />
          </button>
          {dropdownOpen && (
            <div role="listbox" aria-labelledby="rank-select-label" className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-bg-surface p-1 shadow-card">
              {activeRanks.map((item) => {
                const high = requiresRankVerification(item);
                const selected = item.rankCode === rank;
                return (
                  <button
                    key={item.rankCode}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => void chooseRank(item)}
                    className={`flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm hover:bg-bg-raised ${selected ? "bg-bg-raised" : ""}`}
                  >
                    <RankBadge rank={item.rankCode} className="h-5 w-5" />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <span className="text-[10px] text-text-faint">{high ? "แนบหลักฐาน" : "เลือกได้เลย"}</span>
                    {selected && <Check className="h-4 w-4 text-accent" />}
                  </button>
                );
              })}
              {activeRanks.length === 0 && <p className="px-3 py-3 text-xs text-text-faint">ยังไม่มีแรงค์ที่เปิดใช้งาน</p>}
            </div>
          )}
        </div>
        {needsVerification ? (
          <>
            <div className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs text-text-muted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
              แรงค์นี้ต้องยืนยันด้วยภาพหน้าโปรไฟล์ในเกม และรอแอดมินอนุมัติก่อนแสดงเป็นแรงค์ที่ยืนยันแล้ว
            </div>
            <label className="block text-xs font-medium text-text-muted" htmlFor="verified-rank-openid">UID (OpenID) ในเกม</label>
            <input
              id="verified-rank-openid"
              value={openid}
              onChange={(e) => setOpenid(e.target.value)}
              maxLength={128}
              autoComplete="off"
              disabled={pending || busy}
              placeholder="กรอก UID ตามที่แสดงที่ขอบล่างของหน้าแรงค์"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-base outline-none focus:border-accent/60 disabled:opacity-60 sm:text-sm"
            />
            <label className="block text-xs font-medium text-text-muted" htmlFor="verified-rank-image">ภาพหน้าโปรไฟล์ในเกม</label>
            <label htmlFor="verified-rank-image" className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-bg px-3 py-3 text-sm text-text-muted hover:border-accent/50">
              <Upload className="h-4 w-4" />
              <span className="min-w-0 flex-1 truncate">{file ? file.name : "เลือกภาพหลักฐาน"}</span>
              {file && <span className="text-[10px] text-text-faint">{(file.size / 1024).toFixed(0)} KB</span>}
            </label>
            <input
              id="verified-rank-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={pending || busy}
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }}
              className="sr-only"
            />
            <p className="text-[11px] leading-relaxed text-text-faint">
              ใช้ภาพเต็มหน้าที่เห็นชื่อแรงค์และ UID บริเวณด้านล่างชัดเจน อย่าตัดขอบล่างหรือปิดทับข้อมูล ระบบจะอ่านข้อมูลเพื่อช่วยจัดคิวเท่านั้น แอดมินเป็นผู้ตัดสินทุกคำขอ
            </p>
            <RankProofExample />
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || pending || savingRank || !openid.trim() || openid.trim().length > 128 || !file}
              className="min-h-10 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
            >
              {busy ? "กำลังส่งและตรวจภาพ..." : "ส่งภาพยืนยันแรงค์"}
            </button>
            <p className="text-[11px] text-text-faint">หลักฐานจะถูกเก็บเป็นไฟล์ส่วนตัว เฉพาะผู้ดูแลที่มีสิทธิ์เท่านั้นที่เปิดดูได้</p>
          </>
        ) : selectedRank ? (
          <p className="text-xs text-text-faint">แรงค์ระดับนี้ไม่ต้องส่งภาพยืนยัน ระบบจะบันทึกทันทีเมื่อเลือก</p>
        ) : null}
      </div>
    </section>
  );
}
