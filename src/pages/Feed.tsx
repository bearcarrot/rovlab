import { Link } from "react-router-dom";
import { MessageCircle, Rss } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { getFollowingFeed } from "@/services/community";
import { getHeroes } from "@/services/heroes";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { RankBadge } from "@/components/RankBadge";
import { timeAgo } from "@/lib/timeAgo";
import { t } from "@/i18n";

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export function Feed() {
  const { user, isConfigured } = useAuth();
  const q = useAsync(async () => {
    if (!user || !isConfigured) return null;
    const [items, heroes] = await Promise.all([getFollowingFeed(), getHeroes().catch(() => [])]);
    return { items, heroNames: new Map(heroes.map((h) => [h.slug, h.nameTh])) };
  }, [user?.id, isConfigured]);

  const sections = q.status === "success" && q.data
    ? [
        { title: t("วันนี้"), items: q.data.items.filter((item) => isToday(item.createdAt)) },
        { title: t("ก่อนหน้านี้"), items: q.data.items.filter((item) => !isToday(item.createdAt)) },
      ]
    : [];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3">
      <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("ฟีดจากผู้เล่นที่ติดตาม")}</h1>

      {q.status === "loading" && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex min-h-[72px] items-center gap-3 rounded-xl border border-border/50 bg-bg-surface/40 px-3 py-3">
              <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      )}

      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {q.status === "success" && (!q.data || q.data.items.length === 0) && (
        <EmptyState icon={Rss} title={t("ฟีดยังว่าง")} description={t("ติดตามผู้เล่นจากหน้าโปรไฟล์ แล้วความคิดเห็นล่าสุดของพวกเขาจะแสดงที่นี่")} />
      )}

      {q.status === "success" && q.data && q.data.items.length > 0 && (
        <div className="space-y-4">
          {sections.map((section) => section.items.length > 0 && (
            <section key={section.title}>
              <h2 className="pb-1 font-display text-sm font-semibold text-text">{section.title}</h2>
              <ul className="space-y-2">
                {section.items.map((item) => {
                  const name = item.authorName?.trim() || item.handle;
                  const heroName = q.data!.heroNames.get(item.heroSlug) ?? item.heroSlug;
                  return (
                    <li key={item.id} className="overflow-hidden rounded-xl border border-border/50 bg-bg-surface/40">
                      <Link
                        to={`/heroes/${item.heroSlug}?c=${item.id}`}
                        className="flex min-h-[72px] items-start gap-3 px-3 py-3 transition-colors hover:bg-bg-raised/60 active:bg-bg-raised focus-visible:bg-bg-raised/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 sm:px-4"
                      >
                        <span className="relative mt-0.5 shrink-0">
                          <UserAvatar name={name} url={item.avatarUrl} className="h-12 w-12 text-base ring-1 ring-border" />
                          <span className="absolute -bottom-0.5 -right-0.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-bg-surface bg-win text-white">
                            <MessageCircle className="h-3 w-3" strokeWidth={2.4} />
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-5">
                            <span className="inline-flex max-w-full items-center gap-1 align-middle">
                              <span className="truncate font-semibold text-text">{name}</span>
                              <VerifiedBadge category={item.verifiedCategory} />
                              {item.isSupporter && <SupporterBadge interactive={false} />}
                              <RankBadge rank={item.rankCode} className="h-4 w-4" />
                            </span>{" "}
                            <span className="text-text-muted">
                              {item.parentId ? t("ตอบกลับใน") : t("แสดงความคิดเห็นใน")} <span className="font-medium text-text/90">{heroName}</span>
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-text-faint">{timeAgo(item.createdAt)}</span>
                          <span className="mt-2 block line-clamp-3 whitespace-pre-wrap break-words text-sm leading-5 text-text-muted">{item.body}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
