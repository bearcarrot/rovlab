import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, Clock } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { getOfficialGuides, getGuideCategories, getCommunityGuidesPage } from "@/services/guides";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import { LoadMoreButton } from "@/features/community/LoadMoreButton";
import { useCommunityList } from "@/features/community/useCommunityList";
import { useDebounced } from "@/features/community/useDebounced";
import { SearchField } from "@/components/ui/search-field";
import { Chip } from "@/features/heroes/HeroFilters";
import { cn } from "@/lib/utils";
import { MyGuides } from "@/pages/MyGuides";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import type { GuideSummary } from "@/types/guide";

const DIFFICULTY_LABEL: Record<string, string> = { easy: "ง่าย", medium: "ปานกลาง", hard: "ยาก" };
// ลำดับคู่มือ: sort_id ที่แอดมินตั้ง (เล็ก = ก่อน) → ระดับความยากจากง่ายไปยาก (ไม่ระบุไปท้าย) → ใหม่สุดก่อน
// ค่าเริ่มต้นของ sort_id เป็น 0 ทุกเล่ม จึงเรียงตามระดับความยากจนกว่าแอดมินจะตั้งลำดับเอง
const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };
const difficultyRank = (d: string | null) => (d ? (DIFFICULTY_ORDER[d] ?? 3) : 3);

export function Learn() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  // Official tab only: Community guides are paged separately below, so they are not fetched here.
  const guidesQ = useAsync(() => getOfficialGuides(), []);
  const categoriesQ = useAsync(() => getGuideCategories(), []);
  const [category, setCategory] = useState<string | null>(null);
  const [tab, setTab] = useState<"official" | "community" | "mine">(() => searchParams.get("tab") === "community" ? "community" : "official");
  const [showMine, setShowMine] = useState(false);
  const [communityQuery, setCommunityQuery] = useState("");
  const debouncedQuery = useDebounced(communityQuery, 300);
  const community = useCommunityList(
    (offset, limit) => tab === "community"
      ? getCommunityGuidesPage({ q: debouncedQuery, categorySlug: category, offset, limit })
      : Promise.resolve([]),
    [tab, debouncedQuery, category],
  );

  const categories = categoriesQ.status === "success" ? categoriesQ.data : [];
  const officialGuides = useMemo(() => {
    if (guidesQ.status !== "success") return [];
    return guidesQ.data
      .filter((g) => (g.source ?? "official") === "official")
      .filter((g) => category === null || g.categorySlug === category)
      .sort((a, b) => (a.sortId ?? 0) - (b.sortId ?? 0) || difficultyRank(a.difficulty) - difficultyRank(b.difficulty));
  }, [guidesQ, category]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <div>
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("คู่มือ")}</h1>
        <p className="mt-1 text-sm text-text-muted">{t("เรียนรู้ Macro, Micro, การเล่นแต่ละเลน, Objective และการดราฟต์")}</p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("คู่มือ")}>
        <Chip active={tab === "official"} onClick={() => setTab("official")} label={t("คู่มือแนะนำ")} />
        {user && <Chip active={tab === "mine"} onClick={() => { setShowMine(true); setTab("mine"); }} label={t("คู่มือของฉัน")} />}
        <Chip active={tab === "community"} onClick={() => setTab("community")} label="Community" />
      </div>

      {tab !== "mine" && categoriesQ.status === "success" && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button onClick={() => setCategory(null)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium", category === null ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted")}>{t("ทั้งหมด")}</button>
          {categories.map((c) => (
            <button key={c.slug} onClick={() => setCategory(category === c.slug ? null : c.slug)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium", category === c.slug ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted")}>{c.nameTh}</button>
          ))}
        </div>
      )}

      {tab === "official" && guidesQ.status === "loading" && <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>}
      {tab === "official" && guidesQ.status === "error" && <ErrorState message={guidesQ.message} onRetry={guidesQ.refetch} />}
      {tab === "official" && guidesQ.status === "success" && officialGuides.length === 0 && <EmptyState icon={BookOpen} title={t("ยังไม่มีคู่มือในหมวดนี้")} description={t("ลองเลือกหมวดอื่น")} />}
      {tab === "official" && guidesQ.status === "success" && officialGuides.length > 0 && (
        <GuideGrid guides={officialGuides} />
      )}

      {tab === "community" && (
        <div className="space-y-3">
          <SearchField value={communityQuery} onChange={setCommunityQuery} placeholder={t("ค้นหาคู่มือจากชุมชน")} ariaLabel={t("ค้นหาคู่มือจากชุมชน")} />
          {community.status === "loading" && <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>}
          {community.status === "error" && <ErrorState message={community.error} onRetry={community.retry} />}
          {community.status === "ready" && community.items.length === 0 && <EmptyState icon={BookOpen} title={t("ยังไม่มีคู่มือในหมวดนี้")} description={t("ลองค้นหาด้วยคำอื่นหรือเลือกหมวดอื่น")} />}
          {community.status === "ready" && community.items.length > 0 && (
            <>
              <p className="text-xs text-text-faint">{t("{length} รายการ", { length: community.items.length })}</p>
              <GuideGrid guides={community.items} onModerated={(id) => community.setItems((current) => current.filter((guide) => guide.id !== id))} />
              {community.hasMore && (
                <LoadMoreButton loading={community.loadingMore} onClick={() => community.loadMore().catch(() => toast.error(t("โหลดเพิ่มไม่สำเร็จ")))} />
              )}
            </>
          )}
        </div>
      )}
      {showMine && <div className={tab === "mine" ? "" : "hidden"}><MyGuides embedded /></div>}
    </div>
  );
}

function GuideGrid({ guides, onModerated }: { guides: GuideSummary[]; onModerated?: (id: string) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {guides.map((g) => (
        <article key={g.id} className="group rounded-2xl border border-border bg-bg-surface p-4 transition-colors hover:border-accent/40 hover:bg-bg-raised/40">
          <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-text-faint">
            <div className="flex min-w-0 items-center gap-2">
              <span className={g.source === "community" ? "text-accent" : ""}>{g.source === "community" ? "Community" : "Official"}</span>
              {g.patchCode && <><span>·</span><span>Patch {g.patchCode}</span></>}
            </div>
            {g.source === "community" && <CommunityContentMenu kind="guide" contentId={g.id} onModerated={onModerated ? () => onModerated(g.id) : undefined} />}
          </div>
          <div className="flex items-start justify-between gap-2">
            <Link to={`/learn/${g.slug}`} className="font-display text-sm font-semibold leading-snug transition-colors group-hover:text-accent">{g.title}</Link>
            {g.difficulty && <Badge difficulty={g.difficulty} className="shrink-0">{t(DIFFICULTY_LABEL[g.difficulty])}</Badge>}
          </div>
          <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-text-muted">{g.excerpt}</p>
          <p className="mt-2 flex items-center gap-1 text-xs text-text-faint"><Clock className="h-3 w-3" /> {t("อ่าน {readingMinutes} นาที", { readingMinutes: g.readingMinutes })}</p>
          {g.source === "community" && g.author && (
            <CreatorIdentity userId={g.author.id} handle={g.author.handle} name={g.author.displayName} avatarUrl={g.author.avatarUrl} verifiedCategory={g.author.verifiedCategory} isSupporter={g.author.isSupporter} verifiedRank={g.author.verifiedRank} rankCode={g.author.rankCode} compact className="mt-3" />
          )}
        </article>
      ))}
    </div>
  );
}
