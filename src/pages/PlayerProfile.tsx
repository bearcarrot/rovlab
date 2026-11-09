import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  Copy,
  LogIn,
  MessageCircle,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { getHeroChipsByIds } from "@/services/heroes";
import { getPublicProfile } from "@/services/profile";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { HeroIcon } from "@/components/HeroIcon";
import { useToast } from "@/components/ui/toast";
import { FollowButton } from "@/features/community/FollowButton";
import { ContactLinksView } from "@/features/profile/ContactLinksView";
import { RoleBadges } from "@/features/profile/RoleChips";
import { ProfileHeroHeader } from "@/features/profile/ProfileHeroHeader";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function CopyRow({ label, value }: { label: string; value: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast.success(`คัดลอก${label}แล้ว`);
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-bg-raised/70 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-text-faint">{label}</p>
        <p className="break-words text-sm font-medium">{value}</p>
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={`คัดลอก${label}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-faint transition-colors hover:bg-bg-surface hover:text-accent"
      >
        {copied ? <Check className="h-4 w-4 text-win" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  count,
  icon: Icon,
}: {
  eyebrow: string;
  title: string;
  count?: number;
  icon: typeof Sparkles;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent/80">{eyebrow}</p>
          <h2 className="font-display text-base font-semibold text-text sm:text-lg">{title}</h2>
        </div>
      </div>
      {count !== undefined && (
        <span className="shrink-0 rounded-full border border-border bg-bg-raised px-2.5 py-1 text-xs tabular-nums text-text-muted">
          {count}
        </span>
      )}
    </div>
  );
}

export function PlayerProfile() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const valid = UUID_RE.test(id);
  const profileQ = useAsync(() => (valid ? getPublicProfile(id) : Promise.resolve(null)), [id]);
  // Fetch only the selected favourite heroes; never load the full hero catalogue for a public profile.
  const heroIds = profileQ.status === "success" && profileQ.data ? profileQ.data.preferredHeroes : [];
  const heroIdsKey = heroIds.join(",");
  const heroesQ = useAsync(() => getHeroChipsByIds(heroIds), [heroIdsKey]);

  if (profileQ.status === "loading") {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-40" />
        <Skeleton className="h-52" />
      </div>
    );
  }
  if (profileQ.status === "error") return <ErrorState message={profileQ.message} onRetry={profileQ.refetch} />;
  if (profileQ.status !== "success" || !profileQ.data) {
    return <EmptyState icon={UserRound} title="ไม่พบผู้เล่นนี้" description="ลิงก์อาจไม่ถูกต้อง หรือผู้ใช้นี้ไม่มีอยู่แล้ว" />;
  }

  const p = profileQ.data;
  const name = p.displayName?.trim() || "ผู้เล่นนิรนาม";
  const mine = user?.id === p.id;
  const favHeroes = heroesQ.status === "success" ? heroesQ.data : [];
  const since = p.createdAt ? new Date(p.createdAt) : null;
  const sinceText =
    since && !Number.isNaN(since.getTime())
      ? since.toLocaleDateString("th-TH", { year: "numeric", month: "short" })
      : "";
  const hasPlayStyle = p.preferredRoles.length > 0 || favHeroes.length > 0;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-6 sm:space-y-6">
      <ProfileHeroHeader
        name={name}
        avatarUrl={p.avatarUrl}
        verifiedCategory={p.verifiedCategory}
        rankCode={p.rankCode}
        eager
        subtitle={sinceText ? <>สมาชิกตั้งแต่ {sinceText}</> : undefined}
        actions={
          mine ? (
            <Link
              to="/profile"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-accent/40 bg-accent/10 px-4 text-sm font-semibold text-accent transition-colors hover:bg-accent/15"
            >
              แก้ไขโปรไฟล์
            </Link>
          ) : (
            <FollowButton targetId={p.id} />
          )
        }
      />
      <section className="rounded-2xl border border-border bg-bg-surface px-4 py-4 sm:px-6">
        {p.bio ? (
          <p className="whitespace-pre-wrap break-words text-sm leading-6 text-text-muted">{p.bio}</p>
        ) : (
          <p className="text-sm text-text-faint">ยังไม่ได้เพิ่มคำแนะนำตัว</p>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
        <SectionHeading eyebrow="PLAYER STYLE" title="สไตล์การเล่น" icon={Sparkles} />
        {!hasPlayStyle && heroesQ.status !== "loading" ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-text-faint">
            ผู้เล่นยังไม่ได้ระบุ Role หรือฮีโร่ที่ถนัด
          </p>
        ) : (
          <div className="space-y-5">
            {p.preferredRoles.length > 0 && (
              <div>
                <p className="mb-2.5 text-xs font-medium text-text-faint">ROLE ที่ถนัด</p>
                <RoleBadges roles={p.preferredRoles} />
              </div>
            )}
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-faint">ฮีโร่ประจำตัว</p>
                {favHeroes.length > 0 && <span className="text-[11px] text-text-faint">{favHeroes.length} ฮีโร่</span>}
              </div>
              {heroesQ.status === "loading" && heroIds.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                  {heroIds.slice(0, 4).map((heroId) => <Skeleton key={heroId} className="aspect-[4/5] rounded-xl" />)}
                </div>
              )}
              {heroesQ.status === "error" && (
                <p className="text-sm text-text-faint">โหลดข้อมูลฮีโร่ไม่สำเร็จ</p>
              )}
              {favHeroes.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                  {favHeroes.map((h, index) => (
                    <Link
                      key={h.id}
                      to={`/heroes/${h.slug}`}
                      className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-raised transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
                    >
                      <div className="relative flex aspect-[4/4.4] items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,rgba(232,163,61,0.13),transparent_65%)] p-2">
                        <span className="absolute left-2 top-2 z-[1] text-[10px] font-semibold tabular-nums text-text-faint">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <HeroIcon icon={h.icon} name={h.name} className="h-full w-full transition-transform duration-200 group-hover:scale-105" />
                      </div>
                      <div className="border-t border-border/70 px-2 py-2 text-center">
                        <span className="block truncate text-xs font-medium text-text transition-colors group-hover:text-accent sm:text-sm">
                          {h.name}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {heroIds.length === 0 && <p className="text-sm text-text-faint">ยังไม่ได้ระบุฮีโร่ที่ถนัด</p>}
              {heroesQ.status === "success" && heroIds.length > 0 && favHeroes.length === 0 && (
                <p className="text-sm text-text-faint">ไม่พบข้อมูลฮีโร่ที่เลือกไว้</p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
        <SectionHeading eyebrow="CONTACT" title="ช่องทางติดต่อ" icon={MessageCircle} />
        {!user ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-bg-raised/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-sm leading-5 text-text-muted">
              <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              เข้าสู่ระบบเพื่อดูชื่อในเกมและช่องทางติดต่อ
            </p>
            <Link to="/login" className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">
              เข้าสู่ระบบ
            </Link>
          </div>
        ) : !p.gameName && p.contactLinks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-text-faint">
            ผู้เล่นยังไม่ได้ระบุชื่อในเกมหรือช่องทางติดต่อ
          </p>
        ) : (
          <div className="space-y-3">
            {p.gameName && <CopyRow label="ชื่อในเกม RoV" value={p.gameName} />}
            <ContactLinksView links={p.contactLinks} />
          </div>
        )}
      </section>
    </div>
  );
}
