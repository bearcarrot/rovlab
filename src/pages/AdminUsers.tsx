import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Crown, Download, Eye, RefreshCw, ShieldCheck, UserCog, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SearchField } from "@/components/ui/search-field";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { FilterChip } from "@/components/ui/filter-chip";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { RankBadge } from "@/components/RankBadge";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Modal } from "@/features/community/Modal";
import { ContactLinksView } from "@/features/profile/ContactLinksView";
import { adminProfilePath, recentCommentPath, recentContentPath, splitContactLinks } from "@/features/admin/userDetailLinks";
import { useToast } from "@/components/ui/toast";
import { CREATOR_CATEGORIES, ROLE_LABEL, SYSTEM_ROLES, creatorLabel, type SystemRole } from "@/lib/creator";
import {
  amISuperAdmin,
  getAudit,
  getUserDetail,
  getUserStats,
  listUsers,
  moderateUser,
  setAccountStatus,
  setSupporter,
  setUserRole,
  setVerification,
  type AccountStatus,
  type AdminUserDetail,
  type AdminUserRow,
  type ContentKind,
  type ModerateAction,
  type UserFilter,
  type UserSort,
  type VerifiedFilter,
} from "@/services/adminUsers";

const PAGE = 20;
const FILTERS: [UserFilter, string][] = [
  ["all", "ทั้งหมด"],
  ["new7", "ใหม่ 7 วัน"],
  ["reported", "ถูกรายงาน"],
  ["supporter", "ผู้สนับสนุน"],
];

const SORTS: [UserSort, string][] = [
  ["newest", "เรียง: สมัครล่าสุด"],
  ["oldest", "เรียง: สมัครเก่าสุด"],
  ["sign_in", "เรียง: เข้าสู่ระบบล่าสุด"],
  ["reported", "เรียง: ถูกรายงานมากสุด"],
];

const AUDIT_LABEL: Record<string, string> = {
  grant_admin: "ให้สิทธิ์แอดมิน",
  revoke_admin: "ถอดสิทธิ์แอดมิน",
  set_role: "เปลี่ยนบทบาท",
  grant_verification: "ให้ป้าย Verified",
  update_verification: "แก้ข้อมูล Verified",
  revoke_verification: "ถอดป้าย Verified",
  grant_supporter: "ให้ป้ายผู้สนับสนุน",
  revoke_supporter: "ถอดป้ายผู้สนับสนุน",
  suspend_account: "ระงับบัญชี",
  reinstate_account: "คืนสถานะบัญชี",
  remove_avatar: "ลบรูปโปรไฟล์",
  clear_bio: "ล้างแนะนำตัว",
  clear_game_name: "ล้างชื่อในเกม",
  clear_contacts: "ล้างช่องทางติดต่อ",
  hide_comments: "ซ่อนความคิดเห็นทั้งหมด",
  unhide_comments: "เลิกซ่อนความคิดเห็น",
};

const EVENT_LABEL: Record<string, string> = {
  ai_coach_used: "Coach AI",
  draft_created: "สร้าง Draft",
  draft_loaded: "เปิด Draft",
  draft_shared: "เผยแพร่ Draft",
  tier_list_created: "สร้าง Tier List",
  tier_list_shared: "เผยแพร่ Tier List",
  hero_viewed: "ดูฮีโร่",
  stats_viewed: "ดูสถิติ",
  matchup_viewed: "Matchup",
  counter_pick_used: "Counter Pick",
  match_analysis_attempted: "ส่งรูปวิเคราะห์แมตช์",
  match_saved: "บันทึกแมตช์",
};

const CONTENT_LABEL: Record<ContentKind, string> = {
  combo: "Combo",
  build: "Item Build",
  draft: "Community Draft",
  tier_list: "Community Tier List",
};

const fmt = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("th-TH", {
        day: "numeric",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Bangkok",
      })
    : "—";

const BTN =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";
const BTN_SECONDARY = `${BTN} border border-border bg-bg-raised text-text hover:border-text-faint`;
const BTN_DANGER = `${BTN} border border-loss/40 bg-loss/10 text-loss hover:bg-loss/20`;
const BTN_DANGER_SOLID = `${BTN} bg-loss text-white hover:brightness-110`;
const BTN_PRIMARY = `${BTN} bg-accent text-accent-fg hover:brightness-110`;
const LINK_BTN =
  "mt-3 inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-bg-raised px-4 text-sm font-medium text-text transition " +
  "hover:border-text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";
const CTL =
  "block w-full rounded-lg border border-border bg-bg-raised px-3 text-base text-text outline-none transition " +
  "placeholder:text-text-faint focus:border-accent focus:ring-1 focus:ring-accent sm:text-sm";
const INPUT = `${CTL} h-11`;
const TEXTAREA = `${CTL} min-h-[88px] resize-y py-2.5`;

const nameOf = (u: { displayName: string | null; handle: string | null }) => u.displayName || u.handle || "ผู้ใช้";

// ---------- ส่งออก CSV: เฉพาะแถวที่โหลดอยู่ในหน้านี้ (ไม่ยิง DB เพิ่ม ไม่ดึงผู้ใช้ทั้งระบบ) ----------
// ข้อความที่ขึ้นต้นด้วย = + - @ ถูกนำหน้าด้วย ' กัน formula injection เมื่อเปิดใน Excel / Sheets
function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function exportUsersCsv(rows: AdminUserRow[]) {
  const head = [
    "id", "display_name", "handle", "email", "role", "verified", "status", "created_at", "last_sign_in_at",
    "drafts", "tier_lists", "combos", "builds", "comments", "reports",
  ];
  const lines = [head.join(",")].concat(
    rows.map((u) =>
      [
        u.id, u.displayName, u.handle, u.email, u.role, u.verifiedCategory ?? "", u.accountStatus, u.createdAt,
        u.lastSignInAt ?? "", u.draftCount, u.tierListCount, u.comboCount, u.buildCount, u.commentCount, u.reportCount,
      ]
        .map(csvCell)
        .join(",")
    )
  );
  // BOM ให้ Excel อ่านภาษาไทยถูกต้อง
  const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rovlab-users-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function RoleBadge({ role }: { role: SystemRole }) {
  if (role === "member") return null;
  const RoleIcon = role === "moderator" ? UserCog : role === "super_admin" ? Crown : ShieldCheck;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] leading-none text-accent">
      <RoleIcon className="h-3 w-3" aria-hidden /> {ROLE_LABEL[role]}
    </span>
  );
}

function SuspendedBadge() {
  return (
    <span className="rounded-full border border-loss/40 bg-loss/10 px-2 py-0.5 text-[11px] leading-none text-loss">ระงับบัญชี</span>
  );
}

// ---------- สรุปตัวเลข (ข้อมูลจริงจาก DB) ----------
function StatsStrip() {
  const q = useAsync(() => getUserStats(), []);
  const cells: [string, number | null][] =
    q.status === "success"
      ? [
          ["ผู้ใช้ทั้งหมด", q.data.total],
          ["Verified Creator", q.data.verified],
          ["Moderator", q.data.moderators],
          ["ผู้ดูแล (Admin+)", q.data.admins],
          ["ถูกระงับ", q.data.suspended],
          ["ผู้สนับสนุน", q.data.supporters],
        ]
      : [
          ["ผู้ใช้ทั้งหมด", null],
          ["Verified Creator", null],
          ["Moderator", null],
          ["ผู้ดูแล (Admin+)", null],
          ["ถูกระงับ", null],
          ["ผู้สนับสนุน", null],
        ];
  return (
    <section aria-label="สรุปผู้ใช้" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {cells.map(([label, n]) => (
        <div key={label} className="rounded-2xl border border-border bg-bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
          <p className="text-xs text-text-faint">{label}</p>
          <p className="mt-1 font-display text-xl font-semibold">{n == null ? (q.status === "error" ? "—" : "…") : n.toLocaleString()}</p>
        </div>
      ))}
    </section>
  );
}

function UserList({ onOpen }: { onOpen: (id: string) => void }) {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [role, setRole] = useState<SystemRole | "">("");
  const [verified, setVerified] = useState<VerifiedFilter>("");
  const [status, setStatus] = useState<AccountStatus | "">("");
  const [sort, setSort] = useState<UserSort>("newest");
  const [page, setPage] = useState(0);

  // ค้นหาหลังหยุดพิมพ์ 350 ms เพื่อไม่ยิง DB ทุกตัวอักษร
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(input.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [input]);

  const listQ = useAsync(
    () => listUsers({ q, filter, role, verified, status, sort, offset: page * PAGE, limit: PAGE }),
    [q, filter, role, verified, status, sort, page]
  );
  const total = listQ.status === "success" ? listQ.data.total : 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const reset = () => setPage(0);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">ผู้ใช้</h1>
          <p className="mt-1 text-xs text-text-faint">แอดมินเห็นอีเมลเต็ม · ทุกการจัดการถูกบันทึกประวัติ</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="icon"
            type="button"
            onClick={() => listQ.status === "success" && exportUsersCsv(listQ.data.rows)}
            disabled={listQ.status !== "success" || listQ.data.rows.length === 0}
            aria-label="ส่งออกรายชื่อในหน้านี้เป็น CSV"
            title="ส่งออกเฉพาะรายชื่อในหน้านี้ (CSV)"
            className="h-9 w-9 p-0 rounded-lg border border-border text-text-muted hover:text-text disabled:pointer-events-none disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
          </Button>
          <Button size="icon" type="button" onClick={listQ.refetch} aria-label="รีเฟรช" className="h-9 w-9 p-0 shrink-0 rounded-lg border border-border text-text-muted hover:text-text">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <StatsStrip />

      <SearchField
        value={input}
        onChange={setInput}
        placeholder="ค้นหาชื่อ / ชื่อผู้ใช้ / อีเมล..."
        ariaLabel="ค้นหาผู้ใช้"
        inputType="search"
        autoComplete="off"
      />

      <div role="group" aria-label="ตัวกรองผู้ใช้" className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {FILTERS.map(([k, label]) => (
          <FilterChip
            key={k}
            active={filter === k}
            onClick={() => {
              setFilter(k);
              reset();
            }}
            label={label}
          />
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          aria-label="กรองตามบทบาท"
          className={INPUT}
          value={role}
          onChange={(e) => {
            setRole(e.target.value as SystemRole | "");
            reset();
          }}
        >
          <option value="">บทบาท: ทั้งหมด</option>
          {SYSTEM_ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
        <Select
          aria-label="กรองตามสถานะ Verified"
          className={INPUT}
          value={verified}
          onChange={(e) => {
            setVerified(e.target.value as VerifiedFilter);
            reset();
          }}
        >
          <option value="">Verified: ทั้งหมด</option>
          <option value="yes">มีป้าย Verified</option>
          <option value="no">ไม่มีป้าย Verified</option>
        </Select>
        <Select
          aria-label="กรองตามสถานะบัญชี"
          className={INPUT}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as AccountStatus | "");
            reset();
          }}
        >
          <option value="">บัญชี: ทั้งหมด</option>
          <option value="active">ใช้งานปกติ</option>
          <option value="suspended">ถูกระงับ</option>
        </Select>
        <Select
          aria-label="เรียงลำดับ"
          className={INPUT}
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as UserSort);
            reset();
          }}
        >
          {SORTS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
      </div>

      {listQ.status === "loading" && (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      )}
      {listQ.status === "error" && <ErrorState message={listQ.message} onRetry={listQ.refetch} />}
      {listQ.status === "success" && listQ.data.rows.length === 0 && (
        <EmptyState icon={Users} title="ไม่พบผู้ใช้" description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง" />
      )}
      {listQ.status === "success" && listQ.data.rows.length > 0 && (
        <>
          <p className="text-xs text-text-muted">{total.toLocaleString()} คน · หน้า {page + 1}/{pages}</p>
          <ul className="space-y-2">
            {listQ.data.rows.map((u) => (
              <li key={u.id}>
                <Button
                  type="button"
                  onClick={() => onOpen(u.id)}
                  className="flex w-full items-start gap-3 rounded-2xl border border-border bg-bg-surface p-3.5 text-left transition hover:border-accent/40 hover:bg-bg-raised/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <UserAvatar name={nameOf(u)} url={u.avatarUrl} className="h-11 w-11 shrink-0 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="truncate text-sm font-medium">{nameOf(u)}</span>
                        <VerifiedBadge category={u.verifiedCategory} />
                      </span>
                      {u.handle && <span className="truncate text-xs text-text-faint">@{u.handle}</span>}
                      {u.verifiedRank ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-accent">
                          <RankBadge rank={u.verifiedRank} className="h-4 w-4" /> ยืนยันแล้ว
                        </span>
                      ) : u.rankCode ? (
                        <RankBadge rank={u.rankCode} className="h-4 w-4" />
                      ) : null}
                      <RoleBadge role={u.role} />
                      {u.accountStatus === "suspended" && <SuspendedBadge />}
                      {u.reportCount > 0 && (
                        <span className="rounded-full border border-loss/40 bg-loss/10 px-2 py-0.5 text-[11px] leading-none text-loss">
                          ถูกรายงาน {u.reportCount}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-text-muted">{u.email ?? "—"}</span>
                    <span className="mt-1 block text-[11px] text-text-faint">
                      สมัคร {fmt(u.createdAt)} · ใช้งานล่าสุด {fmt(u.lastActiveAt)}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-text-faint">
                      Draft {u.draftCount} · Tier List {u.tierListCount} · Combo {u.comboCount} · Build {u.buildCount} · ความคิดเห็น {u.commentCount}
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" className={BTN_SECONDARY} disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              <ChevronLeft className="h-4 w-4" /> ก่อนหน้า
            </Button>
            <Button type="button" className={BTN_SECONDARY} disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              ถัดไป <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// run รับเหตุผล (ถ้า reason = true ต้องกรอกก่อนยืนยัน)
type Pending = { title: string; run: (reason: string) => Promise<unknown>; danger?: boolean; reason?: boolean };
type Ask = (p: Pending) => void;
type Act = { key: ModerateAction; label: string; ask: string };

function moderationActions(d: AdminUserDetail): Act[] {
  const list: (Act | false)[] = [
    !!d.avatarUrl && { key: "remove_avatar", label: "ลบรูปโปรไฟล์", ask: "ลบรูปโปรไฟล์ของผู้ใช้นี้?" },
    !!d.bio && { key: "clear_bio", label: "ล้างแนะนำตัว", ask: "ล้างแนะนำตัวของผู้ใช้นี้?" },
    !!d.gameName && { key: "clear_game_name", label: "ล้างชื่อในเกม", ask: "ล้างชื่อในเกมของผู้ใช้นี้?" },
    d.contactLinks.length > 0 && { key: "clear_contacts", label: "ล้างช่องทางติดต่อ", ask: "ล้างช่องทางติดต่อทั้งหมดของผู้ใช้นี้?" },
    d.counts.comments - d.counts.hiddenComments > 0 && {
      key: "hide_comments",
      label: "ซ่อนความคิดเห็นทั้งหมด",
      ask: "ซ่อนความคิดเห็นทั้งหมดของผู้ใช้นี้? (เลิกซ่อนได้ภายหลัง)",
    },
    d.counts.hiddenComments > 0 && {
      key: "unhide_comments",
      label: "เลิกซ่อนความคิดเห็น",
      ask: "เลิกซ่อนความคิดเห็นที่ถูกซ่อนของผู้ใช้นี้?",
    },
  ];
  return list.filter((a): a is Act => !!a);
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-sm">
      <dt className="w-28 shrink-0 text-text-faint">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

const Panel = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
    <h2 className="font-display text-base font-semibold">{title}</h2>
    {children}
  </section>
);

// ---------- บทบาทระบบ: เปลี่ยนได้เฉพาะ Super Admin (ฝั่ง DB บังคับซ้ำ) ----------
function RolePanel({ d, self, canEdit, busy, ask }: { d: AdminUserDetail; self: boolean; canEdit: boolean; busy: boolean; ask: Ask }) {
  const [next, setNext] = useState<SystemRole>(d.role);
  return (
    <Panel title="บทบาทในระบบ">
      <p className="text-sm text-text-muted">
        ปัจจุบัน: <span className="font-medium text-text">{ROLE_LABEL[d.role]}</span> · ป้าย Verified ไม่เกี่ยวกับบทบาท
      </p>
      {canEdit ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select aria-label="บทบาท" className={`${INPUT} sm:max-w-xs`} value={next} disabled={self || busy} onChange={(e) => setNext(e.target.value as SystemRole)}>
            {SYSTEM_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            className={BTN_DANGER}
            disabled={self || busy || next === d.role}
            title={self ? "เปลี่ยนบทบาทของตัวเองไม่ได้" : undefined}
            onClick={() =>
              ask({
                title: `เปลี่ยนบทบาทของ ${nameOf(d)} จาก ${ROLE_LABEL[d.role]} เป็น ${ROLE_LABEL[next]}?`,
                danger: true,
                run: () => setUserRole(d.id, next),
              })
            }
          >
            <ShieldCheck className="h-4 w-4" /> เปลี่ยนบทบาท
          </Button>
        </div>
      ) : (
        <p className="text-xs text-text-faint">การเปลี่ยนบทบาทต้องเป็น Super Admin</p>
      )}
    </Panel>
  );
}

// ---------- Verified Creator: ผู้ดูแลตั้งเอง ไม่มีขั้นตอนสมัคร ----------
function VerificationPanel({ d, busy, ask }: { d: AdminUserDetail; busy: boolean; ask: Ask }) {
  const toast = useToast();
  const v = d.verification && !d.verification.revokedAt ? d.verification : null;
  const [cat, setCat] = useState<string>(d.verifiedCategory ?? "");
  const [links, setLinks] = useState((v?.publicLinks ?? []).join("\n"));
  const [evidence, setEvidence] = useState(v?.evidenceRef ?? "");

  function parseLinks(): string[] | null {
    const list = links.split("\n").map((s) => s.trim()).filter(Boolean);
    if (list.length > 10 || list.some((u) => u.length > 300 || !/^https?:\/\/\S+$/i.test(u))) {
      toast.error("ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https:// (สูงสุด 10 รายการ)");
      return null;
    }
    return list;
  }

  return (
    <Panel title="Verified Creator">
      {d.verifiedCategory ? (
        <p className="flex items-center gap-1.5 text-sm">
          <VerifiedBadge category={d.verifiedCategory} />
          <span>{creatorLabel(d.verifiedCategory)}</span>
        </p>
      ) : (
        <p className="text-sm text-text-muted">ยังไม่ได้รับป้าย Verified</p>
      )}

      {d.verification && (
        <dl className="space-y-2 rounded-lg border border-border bg-bg-raised p-3">
          <InfoRow label="อนุมัติโดย">{d.verification.approvedByName ?? "—"}</InfoRow>
          <InfoRow label="เมื่อ">{fmt(d.verification.verifiedAt)}</InfoRow>
          <InfoRow label="เหตุผล">{d.verification.reason}</InfoRow>
          <InfoRow label="หลักฐาน (ภายใน)">{d.verification.evidenceRef ?? "—"}</InfoRow>
          {d.verification.revokedAt && (
            <InfoRow label="ถอดป้ายเมื่อ">
              {fmt(d.verification.revokedAt)}
              {d.verification.revokeReason ? ` · ${d.verification.revokeReason}` : ""}
            </InfoRow>
          )}
        </dl>
      )}

      <div className="space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-text-muted">หมวดครีเอเตอร์</span>
          <Select className={INPUT} value={cat} disabled={busy} onChange={(e) => setCat(e.target.value)}>
            <option value="">— เลือกหมวด —</option>
            {CREATOR_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-text-muted">ลิงก์สาธารณะ (บรรทัดละ 1 ลิงก์)</span>
          <Textarea className={TEXTAREA} rows={3} value={links} disabled={busy} placeholder="https://..." onChange={(e) => setLinks(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-text-muted">อ้างอิงหลักฐาน (เห็นเฉพาะแอดมิน)</span>
          <Input className={INPUT} value={evidence} maxLength={300} disabled={busy} onChange={(e) => setEvidence(e.target.value)} />
        </label>
        <p className="text-[11px] text-text-faint">การใส่ลิงก์โซเชียลไม่ได้ทำให้ผู้ใช้ Verified เอง ต้องกดอนุมัติที่นี่เท่านั้น</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy || !cat}
            onClick={() => {
              const list = parseLinks();
              if (!list) return;
              ask({
                title: `${d.verifiedCategory ? "แก้ข้อมูล Verified" : "ให้ป้าย Verified"} แก่ ${nameOf(d)} (${creatorLabel(cat)})? ระบุเหตุผล`,
                reason: true,
                run: (r) => setVerification(d.id, cat, r, list, evidence.trim() || null),
              });
            }}
          >
            {d.verifiedCategory ? "บันทึกการแก้ไข" : "ให้ป้าย Verified"}
          </Button>
          {d.verifiedCategory && (
            <Button
              type="button"
              className={BTN_DANGER}
              disabled={busy}
              onClick={() =>
                ask({
                  title: `ถอดป้าย Verified ของ ${nameOf(d)}? ระบุเหตุผล`,
                  danger: true,
                  reason: true,
                  run: (r) => setVerification(d.id, null, r),
                })
              }
            >
              ถอดป้าย Verified
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}

// ---------- ผู้สนับสนุน: บริจาคเท่าไรก็ได้ ได้ป้ายถาวร ไม่มีสิทธิพิเศษ ----------
function SupporterPanel({ d, busy, ask }: { d: AdminUserDetail; busy: boolean; ask: Ask }) {
  const on = d.isSupporter === true;
  return (
    <Panel title="ผู้สนับสนุน">
      <p className="flex items-center gap-1.5 text-sm">
        {on && <SupporterBadge interactive={false} />}
        <span className={on ? "text-text" : "text-text-muted"}>{on ? "เป็นผู้สนับสนุน" : "ยังไม่เป็นผู้สนับสนุน"}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {on ? (
          <Button
            type="button"
            className={BTN_DANGER}
            disabled={busy}
            onClick={() =>
              ask({
                title: `ถอดป้ายผู้สนับสนุนของ ${nameOf(d)}? ระบุโน้ต เช่น Ko-fi 28 พ.ย.`,
                danger: true,
                reason: true,
                run: (r) => setSupporter(d.id, false, r),
              })
            }
          >
            ถอดป้ายผู้สนับสนุน
          </Button>
        ) : (
          <Button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() =>
              ask({
                title: `ให้ป้ายผู้สนับสนุนแก่ ${nameOf(d)}? ระบุโน้ต เช่น Ko-fi 28 พ.ย.`,
                reason: true,
                run: (r) => setSupporter(d.id, true, r),
              })
            }
          >
            ให้ป้ายผู้สนับสนุน
          </Button>
        )}
      </div>
    </Panel>
  );
}

function StatusPanel({ d, self, busy, ask }: { d: AdminUserDetail; self: boolean; busy: boolean; ask: Ask }) {
  const suspended = d.accountStatus === "suspended";
  return (
    <Panel title="สถานะบัญชี">
      <p className="text-sm text-text-muted">
        ปัจจุบัน: <span className={suspended ? "font-medium text-loss" : "font-medium text-text"}>{suspended ? "ถูกระงับ" : "ใช้งานปกติ"}</span>
      </p>
      <Button
        type="button"
        className={suspended ? BTN_SECONDARY : BTN_DANGER}
        disabled={self || busy}
        title={self ? "เปลี่ยนสถานะบัญชีตัวเองไม่ได้" : undefined}
        onClick={() =>
          ask({
            title: suspended ? `คืนสถานะบัญชีของ ${nameOf(d)}? ระบุเหตุผล` : `ระงับบัญชีของ ${nameOf(d)}? ระบุเหตุผล`,
            danger: !suspended,
            reason: true,
            run: (r) => setAccountStatus(d.id, suspended ? "active" : "suspended", r),
          })
        }
      >
        {suspended ? "คืนสถานะบัญชี" : "ระงับบัญชี"}
      </Button>
      <p className="text-[11px] text-text-faint">
        บัญชีที่ถูกระงับจะความคิดเห็น/แก้ความคิดเห็น เผยแพร่ Draft และ Tier List และสร้างหรือแก้ Combo / Item Build ไม่ได้ (ฐานข้อมูลบังคับ) · ไม่ได้ปิดกั้นการเข้าสู่ระบบ
      </p>
    </Panel>
  );
}

function UserDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [id]);

  const detailQ = useAsync(() => getUserDetail(id), [id]);
  const auditQ = useAsync(() => getAudit(id), [id]);
  const superQ = useAsync(() => amISuperAdmin(), []);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const canEditRole = superQ.status === "success" && superQ.data === true;

  const ask: Ask = (p) => {
    setReason("");
    setPending(p);
  };

  async function confirm() {
    if (!pending) return;
    const r = reason.trim();
    if (pending.reason && !r) {
      toast.error("ต้องระบุเหตุผล");
      return;
    }
    setBusy(true);
    try {
      await pending.run(r);
      toast.success("ทำรายการแล้ว");
      detailQ.refetch();
      auditQ.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  return (
    <div className="space-y-4 pb-24">
      <Button type="button" variant="ghost" size="sm" onClick={onBack} className="flex items-center gap-1.5 text-text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> กลับไปรายชื่อ
      </Button>

      {detailQ.status === "loading" && <Skeleton className="h-48" />}
      {detailQ.status === "error" && <ErrorState message={detailQ.message} onRetry={detailQ.refetch} />}
      {detailQ.status === "success" && (() => {
        const d = detailQ.data;
        const self = user?.id === d.id;
        const acts = moderationActions(d);
        const activity = Object.entries(d.activity).sort((a, b) => b[1] - a[1]);
        const hiddenContent = d.counts.hiddenDrafts + d.counts.hiddenTierLists + d.counts.hiddenCombos + d.counts.hiddenBuilds;
        const contacts = splitContactLinks(d.contactLinks);
        return (
          <>
            <section className="flex items-start gap-3 rounded-card border border-border bg-bg-surface p-4">
              <UserAvatar name={nameOf(d)} url={d.avatarUrl} className="h-16 w-16 shrink-0 text-xl" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-display text-lg font-semibold">{nameOf(d)}</span>
                    <VerifiedBadge category={d.verifiedCategory} />
                  </span>
                  <RoleBadge role={d.role} />
                  {d.accountStatus === "suspended" && <SuspendedBadge />}
                </p>
                {d.handle && <p className="text-xs text-text-faint">@{d.handle}</p>}
                <p className="mt-1 break-all text-sm text-text-muted">{d.email ?? "—"}</p>
                <Link to={adminProfilePath(d)} className={LINK_BTN}>
                  <Eye className="h-4 w-4" aria-hidden /> ดูโปรไฟล์
                </Link>
              </div>
            </section>

            {pending && (
              <Modal title="ยืนยันการทำรายการ" onClose={() => { if (!busy) setPending(null); }}>
                <div className="space-y-4">
                  <p className="text-sm">{pending.title}</p>
                  {pending.reason && (
                    <Textarea
                      className={TEXTAREA}
                      rows={3}
                      maxLength={500}
                      autoFocus
                      placeholder="เหตุผล (บันทึกในประวัติ)"
                      value={reason}
                      disabled={busy}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  )}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setPending(null)}>
                      ยกเลิก
                    </Button>
                    <Button type="button" className={pending.danger ? BTN_DANGER_SOLID : BTN_PRIMARY} disabled={busy} onClick={() => void confirm()}>
                      {busy ? "กำลังทำรายการ..." : "ยืนยัน"}
                    </Button>
                  </div>
                </div>
              </Modal>
            )}

            <section className="space-y-2 rounded-card border border-border bg-bg-surface p-4">
              <dl className="space-y-2">
                <InfoRow label="สมัครเมื่อ">{fmt(d.createdAt)}</InfoRow>
                <InfoRow label="ช่องทางเข้าสู่ระบบ">{d.authProvider ?? "—"}</InfoRow>
                <InfoRow label="ยืนยันอีเมล">{d.emailConfirmedAt ? fmt(d.emailConfirmedAt) : "ยังไม่ได้ยืนยัน"}</InfoRow>
                <InfoRow label="เข้าสู่ระบบล่าสุด">{fmt(d.lastSignInAt)}</InfoRow>
                <InfoRow label="ใช้งานล่าสุด">{fmt(d.lastActiveAt)}</InfoRow>
                <InfoRow label="ชื่อในเกม">{d.gameName || "—"}</InfoRow>
                <InfoRow label="แนะนำตัว">{d.bio ? <span className="whitespace-pre-wrap">{d.bio}</span> : "—"}</InfoRow>
                <InfoRow label="ช่องทางติดต่อ">
                  {d.contactLinks.length === 0 ? (
                    "—"
                  ) : (
                    <div className="space-y-2">
                      {contacts.openable.length > 0 && <ContactLinksView links={contacts.openable} />}
                      {contacts.unverified.length > 0 && (
                        <div className="space-y-0.5 text-xs text-text-faint">
                          <p>ไม่ผ่านการตรวจลิงก์ (แสดงเป็นข้อความ กดเปิดไม่ได้)</p>
                          {contacts.unverified.map((l) => (
                            <p key={`${l.app}-${l.url}`} className="break-all">
                              <span>{l.app}: </span>
                              {l.url}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </InfoRow>
              </dl>
            </section>

            <RolePanel key={`role-${d.role}`} d={d} self={self} canEdit={canEditRole} busy={busy} ask={ask} />
            <VerificationPanel key={`ver-${d.verifiedCategory ?? "none"}-${d.verification?.verifiedAt ?? ""}`} d={d} busy={busy} ask={ask} />
            <SupporterPanel key={`sup-${d.isSupporter ? 1 : 0}`} d={d} busy={busy} ask={ask} />
            <StatusPanel d={d} self={self} busy={busy} ask={ask} />

            <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["Draft", `${d.counts.drafts} (เผยแพร่ ${d.counts.publicDrafts})`],
                  ["Tier List", `${d.counts.tierLists} (เผยแพร่ ${d.counts.publicTierLists})`],
                  ["Combo", `${d.counts.combos} (เผยแพร่ ${d.counts.publicCombos})`],
                  ["Item Build", `${d.counts.builds} (เผยแพร่ ${d.counts.publicBuilds})`],
                  ["ความคิดเห็น", `${d.counts.comments} (ซ่อน ${d.counts.hiddenComments})`],
                  ["แมตช์ที่บันทึก", String(d.counts.matches)],
                  ["ถูกรายงาน", String(d.counts.reportsReceived)],
                  ["เนื้อหาที่ถูกซ่อน", String(hiddenContent)],
                ] as [string, string][]
              ).map(([label, v]) => (
                <div key={label} className="rounded-card border border-border bg-bg-surface p-3">
                  <p className="text-xs text-text-faint">{label}</p>
                  <p className="mt-1 text-sm font-semibold">{v}</p>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold">กิจกรรม 30 วัน</h2>
              {activity.length === 0 ? (
                <p className="text-sm text-text-faint">ยังไม่มีกิจกรรม</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activity.map(([k, n]) => (
                    <span key={k} className="rounded-full border border-border bg-bg-surface px-3 py-1 text-xs">
                      {EVENT_LABEL[k] ?? k} · {n}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <Panel title="จัดการเนื้อหา">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {acts.map((a) => (
                  <Button
                    key={a.key}
                    type="button"
                    className={a.key === "unhide_comments" ? BTN_SECONDARY : BTN_DANGER}
                    disabled={busy}
                    onClick={() => ask({ title: a.ask, danger: a.key !== "unhide_comments", run: () => moderateUser(d.id, a.key) })}
                  >
                    {a.label}
                  </Button>
                ))}
              </div>
              {acts.length === 0 && <p className="text-xs text-text-faint">ไม่มีเนื้อหาให้จัดการ (รูป แนะนำตัว ชื่อในเกม ช่องทางติดต่อ ความคิดเห็น)</p>}
              <p className="text-[11px] text-text-faint">
                ลบรูปโปรไฟล์จะล้างลิงก์รูปในโปรไฟล์เท่านั้น ไฟล์รูปใน Storage ยังอยู่ · ทุกการกระทำถูกบันทึกในประวัติ · ซ่อน/ลบ Draft, Tier List, Combo และ Item Build ทำที่แท็บ Community / Combo
              </p>
            </Panel>

            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold">เนื้อหาล่าสุด</h2>
              {d.recentContent.length === 0 ? (
                <p className="text-sm text-text-faint">ยังไม่มี Combo, Item Build, Draft หรือ Tier List</p>
              ) : (
                <ul className="divide-y divide-border rounded-card border border-border bg-bg-surface">
                  {d.recentContent.map((c) => {
                    const path = recentContentPath(c);
                    const title = c.title || "(ไม่มีชื่อ)";
                    return (
                      <li key={`${c.kind}-${c.id}`} className="flex items-start gap-3 px-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm">
                            {path ? <Link to={path} className="text-accent hover:underline">{title}</Link> : title}
                          </p>
                          <p className="text-[11px] text-text-faint">
                            {CONTENT_LABEL[c.kind]} · {fmt(c.createdAt)}
                          </p>
                        </div>
                        {c.hidden ? (
                          <span className="shrink-0 rounded-full border border-loss/40 px-1.5 py-0.5 text-[11px] text-loss">ถูกซ่อน</span>
                        ) : !c.isPublic ? (
                          <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[11px] text-text-faint">ส่วนตัว</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-[11px] text-text-faint">
                แสดงสูงสุด 5 รายการต่อชนิด · Draft / Tier List แสดงเฉพาะที่เผยแพร่ใน Community · กดเปิดได้เฉพาะรายการที่เผยแพร่และไม่ถูกซ่อน (Combo ยังไม่มีหน้ารายละเอียด)
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold">ความคิดเห็นล่าสุด</h2>
              {d.recentComments.length === 0 ? (
                <p className="text-sm text-text-faint">ยังไม่มีความคิดเห็น</p>
              ) : (
                <ul className="divide-y divide-border rounded-card border border-border bg-bg-surface">
                  {d.recentComments.map((c) => {
                    const path = recentCommentPath(c);
                    return (
                      <li key={c.id} className="space-y-1 px-3 py-2.5">
                        <p className="whitespace-pre-wrap break-words text-sm">
                          {path ? <Link to={path} className="hover:text-accent hover:underline">{c.body}</Link> : c.body}
                        </p>
                        <p className="text-[11px] text-text-faint">
                          {fmt(c.createdAt)}
                          {c.heroSlug ? ` · ${c.heroSlug}` : ""}
                          {c.hidden && <span className="ml-2 rounded-full border border-loss/40 px-1.5 py-0.5 text-loss">ถูกซ่อน</span>}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-[11px] text-text-faint">กดความคิดเห็นเพื่อไปที่ฮีโร่และเลื่อนไปยังความคิดเห็นนั้น · ความคิดเห็นที่ถูกซ่อนหรือไม่มีฮีโร่แสดงเป็นข้อความ</p>
            </section>

            {d.reports.length > 0 && (
              <section className="space-y-2">
                <h2 className="font-display text-base font-semibold">รายงานที่ได้รับ</h2>
                <ul className="divide-y divide-border rounded-card border border-border bg-bg-surface">
                  {d.reports.map((r, i) => (
                    <li key={`${r.commentId}-${i}`} className="px-3 py-2.5 text-sm">
                      <p>{r.reason}</p>
                      {r.detail && <p className="mt-0.5 text-xs text-text-muted">{r.detail}</p>}
                      <p className="mt-0.5 text-[11px] text-text-faint">{fmt(r.createdAt)}</p>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-text-faint">รายงานมีเฉพาะความคิดเห็น (Draft / Tier List / Combo / Build ยังไม่มีระบบรายงาน)</p>
              </section>
            )}
          </>
        );
      })()}

      <section className="space-y-2">
        <h2 className="font-display text-base font-semibold">ประวัติการจัดการ</h2>
        {auditQ.status === "loading" && <Skeleton className="h-12" />}
        {auditQ.status === "error" && <ErrorState message={auditQ.message} onRetry={auditQ.refetch} />}
        {auditQ.status === "success" && auditQ.data.length === 0 && <p className="text-sm text-text-faint">ยังไม่มีประวัติ</p>}
        {auditQ.status === "success" && auditQ.data.length > 0 && (
          <ul className="divide-y divide-border rounded-card border border-border bg-bg-surface">
            {auditQ.data.map((a) => (
              <li key={a.id} className="flex gap-3 px-3 py-2.5 text-sm">
                <span className="w-28 shrink-0 text-xs text-text-faint">{fmt(a.createdAt)}</span>
                <span className="min-w-0 flex-1">
                  {AUDIT_LABEL[a.action] ?? a.action}
                  {a.action === "set_role" && a.to ? ` (${ROLE_LABEL[a.from ?? "member"] ?? a.from} → ${ROLE_LABEL[a.to] ?? a.to})` : ""}
                  {(a.action.endsWith("_verification") && a.to) ? ` (${creatorLabel(a.to)})` : ""}
                  {a.affected != null && a.affected > 0 ? ` (${a.affected})` : ""}
                  <span className="text-text-faint"> · โดย {a.adminName ?? "แอดมิน"}</span>
                  {a.reason && <span className="block break-words text-xs text-text-muted">เหตุผล: {a.reason}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function AdminUsers({ initialSelectedId = null }: { initialSelectedId?: string | null }) {
  const [selected, setSelected] = useState<string | null>(initialSelectedId);
  return selected ? <UserDetail key={selected} id={selected} onBack={() => setSelected(null)} /> : <UserList onOpen={setSelected} />;
}
