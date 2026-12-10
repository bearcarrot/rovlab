import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  BookOpen,
  Check,
  Copy,
  FolderOpen,
  Hammer,
  Link2,
  LogIn,
  Handshake,
  ListOrdered,
  MessageCircle,
  NotebookPen,
  Sparkles,
  Swords,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { profilePathForHandle } from "@/lib/profileUrl";
import { useAsync } from "@/hooks/useAsync";
import { getHeroChipsByIds } from "@/services/heroes";
import { getPublicProfile } from "@/services/profile";
import { getFollowerCount } from "@/services/community";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { HeroIcon } from "@/components/HeroIcon";
import { useToast } from "@/components/ui/toast";
import { FollowButton } from "@/features/community/FollowButton";
import { ContactLinksView } from "@/features/profile/ContactLinksView";
import { ProfileHeroHeader } from "@/features/profile/ProfileHeroHeader";
import { uuidToShortId } from "@/features/share/shareId";
import { LaneBadges } from "@/features/profile/LaneChips";
import {
  listPublicProfileBuilds,
  listPublicProfileCombos,
  listPublicProfileDrafts,
  listPublicProfileGuides,
  listPublicProfileTierLists,
} from "@/services/publicProfileWorks";
import { locale, t } from "@/i18n";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProfileTab = "works" | "style" | "contact";

const EMPTY_WORKS = { tierLists: [], combos: [], guides: [], drafts: [], builds: [] };

function formatPublishedDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" });
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast.success(t("คัดลอก{label}แล้ว", { label }));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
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
        aria-label={t("คัดลอก{label}", { label })}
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

export function PlayerProfile({ userId }: { userId?: string } = {}) {
  const { id: routeId = "" } = useParams();
  const id = userId ?? routeId;
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<ProfileTab>("works");
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [followers, setFollowers] = useState<number | undefined>(undefined);
  const valid = UUID_RE.test(id);
  const profileQ = useAsync(() => (valid ? getPublicProfile(id) : Promise.resolve(null)), [id]);
  const profileReady = profileQ.status === "success" && !!profileQ.data;
  const publicProfile = profileQ.status === "success" ? profileQ.data : null;
  const publicName = publicProfile?.displayName?.trim() || t("ผู้เล่นนิรนาม");
  useDocumentMeta(publicProfile ? {
    title: t("{publicName} — โปรไฟล์ผู้เล่น RoV | RoV LAB", { publicName }),
    description: t("ดูโปรไฟล์ {publicName} บน RoV LAB ผลงาน คู่มือ และสไตล์การเล่นที่ผู้เล่นเลือกเผยแพร่", { publicName }),
    path: profilePathForHandle(publicProfile.handle) ?? `/players/${publicProfile.id}`,
  } : null);
  // Other people's counts are reported by FollowButton; on my own profile there is no button, so fetch it here.
  useEffect(() => {
    setFollowers(undefined);
    if (!valid || !user || user.id !== id) return;
    let cancelled = false;
    getFollowerCount(id).then((n) => {
      if (!cancelled) setFollowers(n);
    });
    return () => {
      cancelled = true;
    };
  }, [id, valid, user?.id]);
  // Load tab-specific data only while its tab is active.
  const heroIds = profileQ.status === "success" && profileQ.data ? profileQ.data.preferredHeroes : [];
  const heroIdsKey = heroIds.join(",");
  const heroesQ = useAsync(
    () => (profileReady && activeTab === "style" ? getHeroChipsByIds(heroIds) : Promise.resolve([])),
    [profileReady, activeTab, heroIdsKey]
  );
  const worksQ = useAsync(
    () => activeTab === "works" && profileReady
      ? Promise.all([
          listPublicProfileTierLists(id),
          listPublicProfileCombos(id),
          listPublicProfileGuides(id),
          listPublicProfileDrafts(id),
          listPublicProfileBuilds(id),
        ]).then(([tierLists, combos, guides, drafts, builds]) => ({ tierLists, combos, guides, drafts, builds }))
      : Promise.resolve(EMPTY_WORKS),
    [id, profileReady, activeTab]
  );

  if (profileQ.status === "loading") {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-40" />
        <Skeleton className="h-52" />
      </div>
    );
  }
  if (profileQ.status === "error") return <ErrorState message={profileQ.message} onRetry={profileQ.refetch} />;
  if (profileQ.status !== "success" || !profileQ.data) {
    return <EmptyState icon={UserRound} title={t("ไม่พบผู้เล่นนี้")} description={t("ลิงก์อาจไม่ถูกต้อง หรือผู้ใช้นี้ไม่มีอยู่แล้ว")} />;
  }

  const p = profileQ.data;
  const name = p.displayName?.trim() || t("ผู้เล่นนิรนาม");
  const mine = user?.id === p.id;
  const favHeroes = heroesQ.status === "success" ? heroesQ.data : [];
  const works = worksQ.status === "success" ? worksQ.data : EMPTY_WORKS;
  const hasWorks = works.tierLists.length + works.combos.length + works.guides.length + works.drafts.length + works.builds.length > 0;
  const since = p.createdAt ? new Date(p.createdAt) : null;
  const sinceText =
    since && !Number.isNaN(since.getTime())
      ? since.toLocaleDateString(locale, { year: "numeric", month: "short" })
      : "";
  const hasPlayStyle = p.preferredLanes.length > 0 || favHeroes.length > 0;

  async function copyHandle() {
    if (!p.handle) return;
    try {
      await navigator.clipboard.writeText(`@${p.handle}`);
      toast.success(t("คัดลอกชื่อผู้ใช้แล้ว"));
    } catch {
      toast.error(t("คัดลอก handle ไม่สำเร็จ"));
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-6 sm:space-y-6">
      <ProfileHeroHeader
        name={name}
        avatarUrl={p.avatarUrl}
        verifiedCategory={p.verifiedCategory}
        isSupporter={p.isSupporter}
        rankCode={p.rankCode}
        subtitle={p.handle ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" onClick={copyHandle} className="rounded-sm text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
              @{p.handle}
            </button>
            {sinceText && <span>{t("· สมาชิกตั้งแต่ {sinceText}", { sinceText })}</span>}
          </span>
        ) : sinceText ? t("สมาชิกตั้งแต่ {sinceText}", { sinceText }) : undefined}
        bio={p.bio}
        followers={followers}
        eager
        avatarAction={() => setAvatarOpen(true)}
        avatarActionLabel={t("ขยายรูปโปรไฟล์")}
        actions={
          mine ? (
            <Link
              to="/profile"
              className="inline-flex min-h-10 items-center justify-center rounded-full border border-accent/40 bg-accent/10 px-5 text-sm font-semibold text-accent transition-colors hover:bg-accent/15"
            >
              {t("แก้ไขโปรไฟล์")}</Link>
          ) : (
            <FollowButton targetId={p.id} onFollowersChange={setFollowers} />
          )
        }
      />

      {avatarOpen && (
        <div role="dialog" aria-modal="true" aria-label={t("รูปโปรไฟล์ขนาดใหญ่")} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 sm:p-6" onClick={() => setAvatarOpen(false)}>
          <button type="button" aria-label={t("ปิดรูปโปรไฟล์")} onClick={() => setAvatarOpen(false)} className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg-raised text-2xl text-text">×</button>
          {p.avatarUrl ? <img src={p.avatarUrl} alt={t("รูปโปรไฟล์ของ {name}", { name })} onClick={(event) => event.stopPropagation()} className="h-[min(88vw,78dvh)] w-[min(88vw,78dvh)] max-h-[78dvh] max-w-[88vw] rounded-full object-contain shadow-2xl" /> : <div onClick={(event) => event.stopPropagation()} className="flex h-[min(88vw,78dvh)] w-[min(88vw,78dvh)] items-center justify-center rounded-full bg-bg-raised text-[min(28vw,10rem)] font-semibold text-text">{name.slice(0, 1)}</div>}
        </div>
      )}

      <section className="rounded-2xl border border-border bg-bg-surface p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.10)] sm:p-2">
        <div className="grid grid-cols-3 gap-1" role="tablist" aria-label={t("ข้อมูลโปรไฟล์")}>
          {([
            ["works", t("ผลงาน"), FolderOpen],
            ["style", t("สไตล์การเล่น"), Swords],
            ["contact", t("ช่องทางติดต่อ"), MessageCircle],
          ] as const).map(([tab, label, Icon]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors sm:gap-2 sm:text-sm ${
                activeTab === tab
                  ? "bg-accent/10 text-accent"
                  : "text-text-muted hover:bg-bg-raised hover:text-text"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {activeTab === "works" && (
        <section className="rounded-2xl border border-border bg-bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.10)] sm:p-5" role="tabpanel">
          <SectionHeading eyebrow="CREATOR WORKS" title={t("ผลงาน")} icon={FolderOpen} />
          <p className="-mt-2 mb-4 text-xs text-text-faint">{t("แสดงเฉพาะผลงานที่เผยแพร่แล้ว · ล่าสุดประเภทละ 3 รายการ")}</p>
          {worksQ.status === "loading" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
            </div>
          )}
          {worksQ.status === "error" && <ErrorState message={worksQ.message} onRetry={worksQ.refetch} />}
          {worksQ.status === "success" && !hasWorks && (
            <p className="rounded-xl border border-dashed border-border px-4 py-7 text-center text-sm text-text-faint">
              {t("ยังไม่มีผลงานที่เผยแพร่")}</p>
          )}
          {worksQ.status === "success" && hasWorks && (
            <div className="space-y-5">
              {works.tierLists.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><ListOrdered className="h-4 w-4 text-accent" /> Tier List</h3>
                    <span className="text-xs text-text-faint">{t("{length} รายการล่าสุด", { length: works.tierLists.length })}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {works.tierLists.map((item) => (
                      <Link key={item.id} to={`/tier-list/${item.id}`} className="group rounded-xl border border-border bg-bg-raised/60 p-3 transition-colors hover:border-accent/40">
                        <p className="break-words text-sm font-medium group-hover:text-accent">{item.title}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description || "Community Tier List"}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-text-faint">
                          {item.patch && <span>Patch {item.patch}</span>}
                          <span>v{item.version}</span>
                          {formatPublishedDate(item.publishedAt) && <span>{formatPublishedDate(item.publishedAt)}</span>}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {works.combos.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><Handshake className="h-4 w-4 text-accent" /> Combo</h3>
                    <span className="text-xs text-text-faint">{t("{length} รายการล่าสุด", { length: works.combos.length })}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {works.combos.map((item) => (
                      <article key={item.id} className="rounded-xl border border-border bg-bg-raised/60 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="break-words text-sm font-medium">{item.name}</p>
                          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] text-text-faint">{t("{heroCount} ฮีโร่", { heroCount: item.heroCount })}</span>
                        </div>
                        {item.note && <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-text-muted">{item.note}</p>}
                        {formatPublishedDate(item.publishedAt) && <p className="mt-2 text-[11px] text-text-faint">{formatPublishedDate(item.publishedAt)}</p>}
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {works.guides.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><BookOpen className="h-4 w-4 text-accent" /> Guide</h3>
                    <span className="text-xs text-text-faint">{t("{length} รายการล่าสุด", { length: works.guides.length })}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {works.guides.map((item) => (
                      <Link key={item.id} to={`/learn/${item.slug}`} className="group flex min-w-0 gap-3 rounded-xl border border-border bg-bg-raised/60 p-3 transition-colors hover:border-accent/40">
                        {item.coverUrl ? (
                          <img src={item.coverUrl} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-lg bg-bg-surface text-accent"><BookOpen className="h-5 w-5" /></div>
                        )}
                        <div className="min-w-0">
                          <p className="line-clamp-2 break-words text-sm font-medium group-hover:text-accent">{item.title}</p>
                          {item.excerpt && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.excerpt}</p>}
                          {formatPublishedDate(item.publishedAt) && <p className="mt-1 text-[11px] text-text-faint">{formatPublishedDate(item.publishedAt)}</p>}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              
              {works.drafts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><NotebookPen className="h-4 w-4 text-accent" /> Draft Assistant</h3>
                    <span className="text-xs text-text-faint">{t("{length} รายการล่าสุด", { length: works.drafts.length })}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {works.drafts.map((item) => (
                      <Link key={item.id} to={"/draft/" + uuidToShortId(item.id)} className="group rounded-xl border border-border bg-bg-raised/60 p-3 transition-colors hover:border-accent/40">
                        <p className="break-words text-sm font-medium group-hover:text-accent">{item.title}</p>
                        {item.description && <p className="mt-1 line-clamp-2 text-xs text-text-muted">{item.description}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-text-faint">
                          <span>{item.format.toUpperCase()}</span>
                          <span>v{item.version}</span>
                          {formatPublishedDate(item.publishedAt) && <span>{formatPublishedDate(item.publishedAt)}</span>}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {works.builds.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><Hammer className="h-4 w-4 text-accent" /> Item Build</h3>
                    <span className="text-xs text-text-faint">{t("{length} รายการล่าสุด", { length: works.builds.length })}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                    {works.builds.map((item) => (
                      <Link
                        key={item.id}
                        to={"/build/view/" + item.id}
                        className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-raised transition-colors hover:border-accent/50"
                      >
                        <div className="flex aspect-square items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,rgba(232,163,61,0.13),transparent_65%)] p-2">
                          <HeroIcon
                            icon={item.heroIcon}
                            name={item.heroName || item.name}
                            className="h-full w-full rounded-lg object-cover transition-transform duration-200 group-hover:scale-105"
                            decorative
                          />
                        </div>
                        <div className="min-w-0 border-t border-border/70 px-2 py-2 text-center">
                          <p className="truncate text-xs font-medium text-text transition-colors group-hover:text-accent sm:text-sm">{item.name}</p>
                          <p className="mt-0.5 truncate text-[11px] text-text-muted">{item.heroName || "Hero Build"}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === "style" && (
        <section className="rounded-2xl border border-border bg-bg-surface p-4 sm:p-5" role="tabpanel">
          <SectionHeading eyebrow="PLAYER STYLE" title={t("สไตล์การเล่น")} icon={Swords} />
          {!hasPlayStyle && heroesQ.status !== "loading" ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-text-faint">
              {t("ผู้เล่นยังไม่ได้ระบุ Lane หรือฮีโร่ที่ถนัด")}</p>
          ) : (
            <div className="space-y-5">
              {p.preferredLanes.length > 0 && (
                <div>
                  <p className="mb-2.5 text-xs font-medium text-text-faint">{t("LANE ที่ถนัด")}</p>
                  <LaneBadges lanes={p.preferredLanes} />
                </div>
              )}
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-text-faint">{t("ฮีโร่ประจำตัว")}</p>
                  {favHeroes.length > 0 && <span className="text-[11px] text-text-faint">{t("{length} ฮีโร่", { length: favHeroes.length })}</span>}
                </div>
                {heroesQ.status === "loading" && heroIds.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                    {heroIds.slice(0, 4).map((heroId) => <Skeleton key={heroId} className="aspect-[4/5] rounded-xl" />)}
                  </div>
                )}
                {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}
                {favHeroes.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                    {favHeroes.map((h, index) => (
                      <Link
                        key={h.id}
                        to={`/heroes/${h.slug}`}
                        className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-raised transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
                      >
                        <div className="relative flex aspect-[4/4.4] items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,rgba(232,163,61,0.13),transparent_65%)] p-2">
                          <span className="absolute left-2 top-2 z-[1] text-[10px] font-semibold tabular-nums text-text-faint">{String(index + 1).padStart(2, "0")}</span>
                          <HeroIcon icon={h.icon} name={h.name} className="h-full w-full transition-transform duration-200 group-hover:scale-105" />
                        </div>
                        <div className="border-t border-border/70 px-2 py-2 text-center">
                          <span className="block truncate text-xs font-medium text-text transition-colors group-hover:text-accent sm:text-sm">{h.name}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
                {heroIds.length === 0 && <p className="text-sm text-text-faint">{t("ยังไม่ได้ระบุฮีโร่ที่ถนัด")}</p>}
                {heroesQ.status === "success" && heroIds.length > 0 && favHeroes.length === 0 && (
                  <p className="text-sm text-text-faint">{t("ไม่พบข้อมูลฮีโร่ที่เลือกไว้")}</p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === "contact" && (
        <section className="rounded-2xl border border-border bg-bg-surface p-4 sm:p-5" role="tabpanel">
          <SectionHeading eyebrow="CONTACT" title={t("ช่องทางติดต่อ")} icon={MessageCircle} />
          {!user ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-bg-raised/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-sm leading-5 text-text-muted">
                <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                {t("เข้าสู่ระบบเพื่อดูชื่อในเกมและช่องทางติดต่อ")}</p>
              <Link to="/login" className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg">
                {t("เข้าสู่ระบบ")}</Link>
            </div>
          ) : !p.gameName && p.contactLinks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-text-faint">
              {t("ผู้เล่นยังไม่ได้ระบุชื่อในเกมหรือช่องทางติดต่อ")}</p>
          ) : (
            <div className="space-y-3">
              {p.gameName && <CopyRow label={t("ชื่อในเกม RoV")} value={p.gameName} />}
              <ContactLinksView links={p.contactLinks} />
            </div>
          )}
        </section>
      )}

    </div>
  );
}
