import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { fileToRankProfileBase64 } from "@/lib/image";
import { getMyRankRequest, submitRankRequest, type MyRankRequest, type VerifiedRank } from "@/services/verifiedRank";
import { listRankAssets, type RankAsset } from "@/services/rankAssets";

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "รอตรวจสอบ", className: "border-accent/40 bg-accent/10 text-accent" },
  approved: { label: "ยืนยันแล้ว", className: "border-win/40 bg-win/10 text-win" },
  rejected: { label: "ไม่ผ่านการตรวจสอบ", className: "border-loss/40 bg-loss/10 text-loss" },
  revoked: { label: "ถูกถอดการยืนยัน", className: "border-border bg-bg-raised text-text-muted" },
};

export function VerifiedRankRequestCard() {
  const toast = useToast();
  const [request, setRequest] = useState<MyRankRequest | null>(null);
  const [ranks, setRanks] = useState<RankAsset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [openid, setOpenid] = useState("");
  const [rank, setRank] = useState<VerifiedRank>("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const [nextRequest, assets] = await Promise.all([
        getMyRankRequest(),
        listRankAssets({ refresh: true }),
      ]);
      setRequest(nextRequest);
      const activeRanks = assets.filter((asset) => asset.isActive);
      const verificationRanks = activeRanks.filter((asset) => asset.sortOrder >= 10);
      setRanks(activeRanks);
      setRank((current) => current && verificationRanks.some((asset) => asset.rankCode === current)
        ? current
        : verificationRanks[0]?.rankCode ?? "");
    } catch {
      toast.error("โหลดสถานะ Verified Rank ไม่สำเร็จ");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function submit() {
    if (!openid.trim() || openid.trim().length > 128 || !rank || !file || busy || request?.status === "pending") return;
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
  const verificationRanks = ranks.filter((item) => item.sortOrder >= 10);
  const status = request ? STATUS[request.status] : null;
  const requestedRankName = ranks.find((item) => item.rankCode === request?.requestedRank)?.name ?? request?.requestedRank;

  return (
    <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
      <div>
        <h2 className="font-display text-base font-semibold">RoV LAB Verified Rank</h2>
        <p className="mt-1 text-xs text-text-muted">
          ยืนยันแรงค์ในเกมเพื่อแสดงตราข้างชื่อใน Community และโปรไฟล์ แยกจาก Verified Creator
        </p>
      </div>

      {loaded && request && status && (
        <div className="space-y-1 rounded-lg border border-border bg-bg-raised p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-xs ${status.className}`}>{status.label}</span>
            <span className="text-xs text-text-muted">{requestedRankName}</span>
            <span className="ml-auto text-[11px] text-text-faint">
              {new Date(request.createdAt).toLocaleDateString("th-TH")}
            </span>
          </div>
          {request.decisionReason && <p className="text-xs text-text-muted">{request.decisionReason}</p>}
          {pending && <p className="text-xs text-text-muted">คุณมีคำขอที่กำลังรอการตรวจสอบอยู่ ส่งคำขอใหม่ได้เมื่อรายการนี้ได้รับการพิจารณาแล้ว</p>}
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-xs font-medium text-text-muted" htmlFor="verified-rank-openid">OpenID ในเกม</label>
        <input
          id="verified-rank-openid"
          value={openid}
          onChange={(e) => setOpenid(e.target.value)}
          maxLength={128}
          autoComplete="off"
          disabled={pending || busy}
          placeholder="กรอก OpenID ตามที่แสดงในเกม"
          className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-base outline-none focus:border-accent/60 disabled:opacity-60 sm:text-sm"
        />
        <label className="block text-xs font-medium text-text-muted" htmlFor="verified-rank-select">แรงค์สูงสุดที่ต้องการยืนยัน</label>
        <select
          id="verified-rank-select"
          value={rank}
          onChange={(e) => setRank(e.target.value)}
          disabled={pending || busy || verificationRanks.length === 0}
          className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm disabled:opacity-60"
        >
          {verificationRanks.map((item) => <option key={item.rankCode} value={item.rankCode}>{item.name}</option>)}
        </select>
        {verificationRanks.length === 0 && <p className="text-xs text-text-faint">เปิดยืนยันเฉพาะแรงค์ที่มีลำดับ 10 ขึ้นไป ขณะนี้ยังไม่มีแรงค์ระดับสูงที่เปิดรับการยืนยัน</p>}
        <label className="block text-xs font-medium text-text-muted" htmlFor="verified-rank-image">ภาพหน้าโปรไฟล์ในเกม</label>
        <input
          id="verified-rank-image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={pending || busy}
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }}
          className="block w-full text-sm text-text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-bg-raised file:px-3 file:py-2 file:text-xs file:text-text"
        />
        {file && <p className="break-all text-[11px] text-text-faint">{file.name} · {(file.size / 1024).toFixed(0)} KB</p>}
        <p className="text-[11px] leading-relaxed text-text-faint">
          ใช้ภาพเต็มหน้าที่เห็นชื่อแรงค์และ UID บริเวณด้านล่างชัดเจน อย่าตัดขอบล่างหรือปิดทับข้อมูล ระบบจะอ่าน UID/แรงค์เพื่อช่วยจัดคิวเท่านั้น แอดมินเป็นผู้ตัดสินทุกคำขอ
        </p>
      </div>

      <button
        type="button"
        onClick={() => void submit()}
        disabled={busy || pending || !openid.trim() || openid.trim().length > 128 || !rank || verificationRanks.length === 0 || !file}
        className="min-h-10 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
      >
        {busy ? "กำลังส่งและตรวจภาพ..." : "ส่งคำขอยืนยันแรงค์"}
      </button>
      <p className="text-[11px] text-text-faint">
        หลักฐานจะถูกเก็บเป็นไฟล์ส่วนตัว แสดงให้เฉพาะผู้ดูแลที่มีสิทธิ์ตรวจสอบเท่านั้น
      </p>
    </section>
  );
}
