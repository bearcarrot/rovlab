import { Button } from "@/components/ui/button";
import { queueEdgePurge } from "@/services/edgeCache";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, FileUp, Link2 } from "lucide-react";
import { Select } from "@/components/ui/select";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/toast";
import { ProStatsImport } from "@/features/admin/ProStatsImport";
import { GameFetchCard } from "@/features/admin/GameFetchCard";

// client แบบ untyped เพราะเรียก RPC / ตารางที่ไม่มี generated types
const db: any = supabase;

type ImportRow = {
  id: number; // hero.id ในไฟล์ = heroes.hero_id
  name: string;
  win_rate: number; // %
  pick_rate: number; // %
  ban_rate: number; // %
  matches: number; // heroPickCnt
  tid: number | null; // Tier ID จาก API: 1=S+ 2=S 3=A 4=B 5=C (ไม่มี = null)
  w1: number | null; // id ของฮีโร่ที่ชนะทางอันดับ 1-3 (winrate1Hero..3Hero)
  w2: number | null;
  w3: number | null;
};
type DbHero = { id: string; name: string; name_th: string | null; hero_id: number | null };
type Patch = { id: string; code: string };
type Result = {
  stats: number;
  counters: number;
  unmatched: { id: number; name: string }[];
  // ฟิลด์ด้านล่างมาจาก RPC เวอร์ชันที่รู้จัก tid เท่านั้น (ยังไม่ apply migration = ไม่มี)
  tiers?: number;
  tierList?: number;
  tierMode?: "tid" | "keep";
};

// ไฟล์ที่เซฟจากตัวดักมักมีหัว "POST https://... 200 / Request Headers ..." นำหน้า JSON ผลลัพธ์
// รองรับทั้ง JSON ล้วน ๆ และไฟล์แบบมีหัว — อ่านบนเบราว์เซอร์เท่านั้น ส่งขึ้น DB เฉพาะตัวเลขสถิติ
function extractJson(text: string): any {
  const t = text.replace(/^\uFEFF/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    /* ไฟล์มีหัวนำหน้า ลองหาก้อน JSON */
  }
  const lines = t.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i].trim();
    if (l.startsWith("{") && l.includes("heroList")) {
      try {
        return JSON.parse(l);
      } catch {
        /* ลองบรรทัดก่อนหน้า */
      }
    }
  }
  const start = t.indexOf('{"code"');
  if (start >= 0) {
    try {
      return JSON.parse(t.slice(start));
    } catch {
      /* ไม่ใช่ JSON ที่อ่านได้ */
    }
  }
  throw new Error("ไม่พบข้อมูล JSON ในไฟล์");
}

const pct = (x: unknown) => Math.round(Number(x) * 10000) / 100; // 0.5222 -> 52.22
const optId = (h: any) => (h?.id != null && h.id !== "" ? Number(h.id) : null);
const optTid = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

function parseRankList(text: string): { rows: ImportRow[]; updated: Date | null } {
  const json = extractJson(text);
  const list = json?.data?.heroList;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("ไม่พบ heroList ในไฟล์ (ต้องเป็นผลลัพธ์ของ getranklist)");
  }
  const rows: ImportRow[] = list.map((e: any) => ({
    id: Number(e?.hero?.id),
    name: String(e?.hero?.name ?? ""),
    win_rate: pct(e?.heroWinRate),
    pick_rate: pct(e?.heroPickRate),
    ban_rate: pct(e?.heroBanRate),
    matches: Number(e?.heroPickCnt) || 0,
    tid: optTid(e?.tid ?? e?.tidu),
    w1: optId(e?.winrate1Hero),
    w2: optId(e?.winrate2Hero),
    w3: optId(e?.winrate3Hero),
  }));
  const bad = rows.find(
    (r) =>
      !Number.isInteger(r.id) ||
      ![r.win_rate, r.pick_rate, r.ban_rate].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
  );
  if (bad) throw new Error(`ข้อมูลของฮีโร่ไม่สมบูรณ์หรือผิดรูปแบบ: ${bad.name || bad.id}`);
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error("พบ hero.id ซ้ำกันในไฟล์");
  const ts = Number(json?.data?.lastUpdateDate);
  return { rows, updated: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : null };
}

const ctl =
  "block h-11 w-full rounded-lg border border-border bg-bg-raised px-3 text-base text-text outline-none transition " +
  "focus:border-accent focus:ring-1 focus:ring-accent sm:text-sm";
const btn =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium " +
  "transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
const card = "space-y-3 rounded-card border border-border bg-bg-surface p-4 shadow-card";

export function AdminImport() {
  const toast = useToast();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<{ rows: ImportRow[]; updated: Date | null } | null>(null);
  const [patches, setPatches] = useState<Patch[]>([]);
  const [patchId, setPatchId] = useState("");
  const [rank, setRank] = useState<"high" | "all">("high");
  const [counters, setCounters] = useState(false);
  const [heroes, setHeroes] = useState<DbHero[]>([]);
  const [linkSel, setLinkSel] = useState<Record<number, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadHeroes = useCallback(async () => {
    const { data, error } = await db.from("heroes").select("id,name,name_th,hero_id").order("name");
    if (error) toast.error(`โหลดรายชื่อฮีโร่ไม่สำเร็จ: ${error.message}`);
    setHeroes((data ?? []) as DbHero[]);
  }, [toast]);

  useEffect(() => {
    void loadHeroes();
    db.from("patches")
      .select("id,code")
      .order("released_at", { ascending: false })
      .then(({ data, error }: { data: Patch[] | null; error: { message: string } | null }) => {
        if (error) toast.error(`โหลดรายการแพตช์ไม่สำเร็จ: ${error.message}`);
        setPatches(data ?? []);
        setPatchId(data?.[0]?.id ?? "");
      });
  }, [loadHeroes, toast]);

  async function onFile(f: File | undefined) {
    setConfirming(false);
    setParsed(null);
    if (!f) return;
    setFileName(f.name);
    try {
      setParsed(parseRankList(await f.text()));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // ผลที่ดึงตรงจากเกม (game-fetch) เข้าทางเดียวกับไฟล์: parse ชุดเดิม → พรีวิว → ยืนยันนำเข้า
  function onFetched(text: string, key?: "high" | "all") {
    setConfirming(false);
    setParsed(null);
    setFileName("");
    if (key) setRank(key);
    try {
      setParsed(parseRankList(text));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const known = new Set(heroes.map((h) => h.hero_id).filter((x): x is number => x != null));
  const unmatched = parsed ? parsed.rows.filter((r) => !known.has(r.id)) : [];
  const freeHeroes = heroes.filter((h) => h.hero_id == null);
  const patchCode = patches.find((p) => p.id === patchId)?.code ?? "?";
  const withTid = parsed ? parsed.rows.filter((r) => r.tid != null).length : 0;

  async function link(r: ImportRow) {
    const uuid = linkSel[r.id];
    if (!uuid) return;
    const { error: e } = await db.from("heroes").update({ hero_id: r.id }).eq("id", uuid);
    if (e) toast.error(`ผูกฮีโร่ไม่สำเร็จ: ${e.message}`);
    else {
      queueEdgePurge(["heroes"]);
      toast.success(`ผูก ${r.name} แล้ว`);
      await loadHeroes();
    }
  }

  async function runImport() {
    if (!parsed || !patchId) return;
    setBusy(true);
    // Keep the source game's calendar date (not the local import time).
    const gameUpdatedAt = parsed.updated
      ? `${parsed.updated.getFullYear()}-${String(parsed.updated.getMonth() + 1).padStart(2, "0")}-${String(parsed.updated.getDate()).padStart(2, "0")}`
      : null;
    const { data, error: e } = await db.rpc("admin_import_rank_list_with_game_date", {
      p_patch: patchId,
      p_rank: rank,
      p_rows: parsed.rows,
      p_counters: counters,
      p_game_updated_at: gameUpdatedAt,
    });
    setBusy(false);
    setConfirming(false);
    if (e) {
      toast.error(`นำเข้าไม่สำเร็จ: ${e.message}`);
      return;
    }
    // ล้าง cache หน้าเว็บเฉพาะตารางที่ RPC นำเข้าแก้ (admin_import_rank_list[_with_game_date]): สถิติ, Tier List ทางการ,
    // เคาน์เตอร์ (เมื่อติ๊ก) และวันที่อัปเดตของแพตช์ — สกิล/คอมโบ/ปรับสมดุล/ประกาศ ไม่ต้องเติม cache ใหม่ทุกวัน
    queueEdgePurge(["hero_stats", "tier_lists", "tier_list_entries", "patches", ...(counters ? ["hero_counters"] : [])]);
    // ผลทั้งหมดแจ้งด้วย toast (ไม่มีการ์ดผลลัพธ์ inline ซ้ำ)
    const r = data as Result;
    const parts = [`แพตช์ ${patchCode} · แรงก์ ${rank}`];
    if (r.tierMode === "keep") parts.push("tier เดิมไม่ถูกแตะ");
    if (r.tierMode === "tid") parts.push(`เปลี่ยน tier ${r.tiers ?? 0} ตัว · Tier List ทางการ ${r.tierList ?? 0} แถว`);
    if (counters) parts.push(`เคาน์เตอร์ ${r.counters} แถว`);
    toast.success(`นำเข้าสถิติแล้ว ${r.stats} ฮีโร่ (${parts.join(" · ")})`);
    if (r.tierMode === undefined && rank === "all") {
      toast.error("ฐานข้อมูลยังเป็นเวอร์ชันเก่า (ยังไม่รู้จัก tid) เลยไม่ได้อัปเดตเทียร์ — รัน migration 20261007_import_rank_list_tid_tier ก่อน");
    }
    if (r.unmatched.length > 0) {
      toast.error(`ข้าม ${r.unmatched.length} ตัวที่ไม่มีในฐานข้อมูล: ${r.unmatched.map((u) => u.name).join(", ")}`);
    }
  }

  return (
    <div className="space-y-4 pb-24">
      <GameFetchCard kind="rank" onFetched={onFetched} />

      <section className={card}>
        <h2 className="font-display text-base font-semibold">1. เลือกไฟล์ getranklist.json</h2>
        <p className="text-xs text-text-muted">
          อ่านไฟล์บนเครื่องคุณเท่านั้น ส่งขึ้นฐานข้อมูลเฉพาะตัวเลขสถิติและเทียร์ (หัวไฟล์/header ที่ติดมาจะถูกข้าม)
        </p>
        <label className={`${btn} w-full cursor-pointer border border-border bg-bg-raised text-text hover:border-text-faint sm:w-auto`}>
          <FileUp className="h-4 w-4" /> {fileName || "เลือกไฟล์"}
          <input type="file" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        {parsed && (
          <p className="flex items-start gap-1.5 text-sm text-win">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              อ่านได้ {parsed.rows.length} ฮีโร่ · มีเทียร์จากเกม (tid) {withTid} ตัว
              {parsed.updated && ` · เกมอัปเดตล่าสุด ${parsed.updated.toLocaleDateString("th-TH", { dateStyle: "medium" })}`}
            </span>
          </p>
        )}
      </section>

      {parsed && unmatched.length > 0 && (
        <section className={`${card} border-loss/40`}>
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-loss">
            <AlertCircle className="h-4 w-4" /> ยังจับคู่ไม่ได้ {unmatched.length} ตัว
          </h2>
          <p className="text-xs text-text-muted">
            ไม่มีฮีโร่ที่ใช้ hero_id นี้ในฐานข้อมูล ถ้าเป็นฮีโร่ที่มีอยู่แล้วให้ผูกด้านล่าง ถ้าเป็นฮีโร่ใหม่ ไปเพิ่มในแท็บฮีโร่ก่อน แล้วกลับมาผูก (ถ้าไม่ผูก ตัวนี้จะถูกข้ามตอนนำเข้า)
          </p>
          <ul className="space-y-3">
            {unmatched.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg border border-border bg-bg-raised p-3">
                <p className="text-sm font-medium">
                  {r.name} <span className="text-text-muted">· hero_id {r.id}</span>
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select
                    className={ctl}
                    value={linkSel[r.id] ?? ""}
                    onChange={(e) => setLinkSel((s) => ({ ...s, [r.id]: e.target.value }))}
                  >
                    <option value="">— เลือกฮีโร่ในฐานข้อมูล —</option>
                    {freeHeroes.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name || h.name_th}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    disabled={!linkSel[r.id]}
                    onClick={() => void link(r)}
                    className={`${btn} border border-border bg-bg-surface hover:border-text-faint`}
                  >
                    <Link2 className="h-4 w-4" /> ผูก
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {parsed && (
        <section className={card}>
          <h2 className="font-display text-base font-semibold">2. ตั้งค่าการนำเข้า</h2>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-text-muted">แพตช์ที่จะบันทึกสถิติลง</span>
            <Select className={ctl} value={patchId} onChange={(e) => setPatchId(e.target.value)}>
              {patches.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-text-muted">ไฟล์นี้เป็นสถิติของแรงก์ไหน</span>
            <div className="grid grid-cols-2 gap-2">
              {([
                ["high", "แรงก์สูง (high)"],
                ["all", "ทุกแรงก์ (all)"],
              ] as const).map(([k, label]) => (
                <Button
                  key={k}
                  type="button"
                  aria-pressed={rank === k}
                  onClick={() => setRank(k)}
                  className={`h-11 rounded-lg border px-3 text-sm transition ${
                    rank === k
                      ? "border-accent bg-accent/15 font-medium text-accent"
                      : "border-border bg-bg-raised text-text-muted hover:border-text-faint"
                  }`}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-border bg-bg-raised p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
              checked={counters}
              onChange={(e) => setCounters(e.target.checked)}
            />
            <span className="text-sm">
              อัปเดตเคาน์เตอร์จากอันดับชนะทาง 1-3 ในไฟล์ด้วย
              <span className="mt-0.5 block text-xs text-text-muted">
                อัปเดตเฉพาะแถวที่ระบบสร้างจากสถิติ ("ชนะทางอันดับ N ตามสถิติแรงก์จริง") และคง lane_tip เดิมไว้ แถวที่คุณเขียนเองจะไม่ถูกแตะ
              </span>
            </span>
          </label>

          <p className="rounded-lg border border-border bg-bg-raised p-3 text-xs text-text-muted">
            {rank === "all" ? (
              <>
                <b className="text-text">ทุกแรงก์ (all): เทียร์ตามที่เกมจัด (tid)</b> — ทับ tier ใน hero_stats และอัปเดต Tier List
                ทางการของแรงก์ all (ลิสต์รวม ไม่แตะเหตุผลและลิสต์รายเลน) · ฮีโร่ที่ไฟล์ไม่มี tid จะคง tier เดิมไว้
              </>
            ) : (
              <>
                <b className="text-text">แรงก์สูง (high): แอดมินจัดเทียร์เอง</b> — ไม่ทับ tier ที่จัดไว้ และไม่แตะ Tier List
                อัปเดตเฉพาะ Win/Pick/Ban Rate และจำนวนแมตช์
              </>
            )}
            <span className="mt-1.5 block">
              ฮีโร่ที่ยังไม่มีสถิติในแพตช์/แรงก์นี้จะได้ tier เริ่มต้นจาก tid ของเกม (ถ้าไม่มี tid ใช้ Win Rate: S+ ≥ 52 · S ≥ 50.5 · A ≥ 49 ·
              B ≥ 47.5 · น้อยกว่านั้น = C) แก้ภายหลังได้ในแท็บสถิติ
            </span>
          </p>

          {rank === "all" && withTid < parsed.rows.length && (
            <p className="flex items-start gap-1.5 text-xs text-loss">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {withTid === 0
                ? "ไฟล์นี้ไม่มี tid เลย จะอัปเดตเฉพาะสถิติ และไม่เปลี่ยนเทียร์"
                : `มี ${parsed.rows.length - withTid} ตัวที่ไม่มี tid จะคง tier เดิมของตัวเหล่านั้น`}
            </p>
          )}

          {!confirming ? (
            <Button
              type="button"
              disabled={!patchId || busy}
              onClick={() => setConfirming(true)}
              className={`${btn} w-full bg-accent text-accent-fg hover:brightness-110 sm:w-auto`}
            >
              นำเข้าข้อมูล
            </Button>
          ) : (
            <div className="space-y-2 rounded-lg border border-accent/40 bg-bg-raised p-3">
              <p className="text-sm">
                จะอัปเดตสถิติของ {parsed.rows.length - unmatched.length} ฮีโร่ ในแพตช์ <b>{patchCode}</b> · แรงก์ <b>{rank}</b>{" "}
                {rank === "all" ? "(เทียร์ตาม tid ของเกม + อัปเดต Tier List ทางการ)" : "(tier เดิมไม่ถูกแตะ)"}
                {counters && " และอัปเดตเคาน์เตอร์จากสถิติ"}
                {unmatched.length > 0 && ` (ข้าม ${unmatched.length} ตัวที่ยังจับคู่ไม่ได้)`} ยืนยันหรือไม่?
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className={`${btn} border border-border bg-bg-surface hover:border-text-faint`}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void runImport()}
                  className={`${btn} bg-accent text-accent-fg hover:brightness-110`}
                >
                  {busy ? "กำลังนำเข้า..." : "ยืนยันนำเข้า"}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      <ProStatsImport />
    </div>
  );
}
