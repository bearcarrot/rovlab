import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Clock } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { getGuides, getGuideCategories } from "@/services/guides";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

const DIFFICULTY_LABEL: Record<string, string> = { easy: "ง่าย", medium: "ปานกลาง", hard: "ยาก" };
// ลำดับคู่มือ: sort_id ที่แอดมินตั้ง (เล็ก = ก่อน) → ระดับความยากจากง่ายไปยาก (ไม่ระบุไปท้าย) → ใหม่สุดก่อน
// ค่าเริ่มต้นของ sort_id เป็น 0 ทุกเล่ม จึงเรียงตามระดับความยากจนกว่าแอดมินจะตั้งลำดับเอง
const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };
const difficultyRank = (d: string | null) => (d ? (DIFFICULTY_ORDER[d] ?? 3) : 3);

export function Learn() {
  const { user } = useAuth();
  const guidesQ = useAsync(() => getGuides(), []);
  const categoriesQ = useAsync(() => getGuideCategories(), []);
  const [category, setCategory] = useState<string | null>(null);
  const [source, setSource] = useState<"official" | "community">("official");

  const categories = categoriesQ.status === "success" ? categoriesQ.data : [];
  const filtered = useMemo(() => {
    if (guidesQ.status !== "success") return [];
    return guidesQ.data
      .filter((g) => category === null || g.categorySlug === category)
      .filter((g) => (g.source ?? "official") === source)
      .sort(
        (a, b) =>
          (a.sortId ?? 0) - (b.sortId ?? 0) || difficultyRank(a.difficulty) - difficultyRank(b.difficulty)
      );
  }, [guidesQ, category, source]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <div>
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("คู่มือ")}</h1>
        <p className="mt-1 text-sm text-text-muted">{t("เรียนรู้ Macro, Micro, การเล่นแต่ละเลน, Objective และการดราฟต์")}</p>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSource("official")}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
            source === "official" ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
          )}
        >
          {t("คู่มือแนะนำ")}</button>
        {user && (
          <Link
            to="/learn/my"
            className="inline-flex shrink-0 items-center rounded-full border border-border bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-muted transition hover:border-accent/50 hover:text-text"
          >
            {t("คู่มือของฉัน")}</Link>
        )}
        <button
          type="button"
          onClick={() => setSource("community")}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
            source === "community" ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
          )}
        >
          Community
        </button>
      </div>

      {categoriesQ.status === "success" && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            onClick={() => setCategory(null)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
              category === null ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
            )}
          >
            {t("ทั้งหมด")}</button>
          {categories.map((c) => (
            <button
              key={c.slug}
              onClick={() => setCategory(category === c.slug ? null : c.slug)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
                category === c.slug ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
              )}
            >
              {c.nameTh}
            </button>
          ))}
        </div>
      )}

      {guidesQ.status === "loading" && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}
      {guidesQ.status === "error" && <ErrorState message={guidesQ.message} onRetry={guidesQ.refetch} />}
      {guidesQ.status === "success" && filtered.length === 0 && (
        <EmptyState icon={BookOpen} title={t("ยังไม่มีคู่มือในหมวดนี้")} description={t("ลองเลือกหมวดอื่น")} />
      )}
      {guidesQ.status === "success" && filtered.length > 0 && (
        <div className="space-y-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{source === "official" ? t("คู่มือแนะนำ") : t("คู่มือจากชุมชน")}</h2>
          <span className="text-xs text-text-faint">{t("{length} รายการ", { length: filtered.length })}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((g) => (
            <article key={g.id} className="group rounded-2xl border border-border bg-bg-surface p-4 transition-colors hover:border-accent/40 hover:bg-bg-raised/40">
              <div className="mb-2 flex items-center gap-2 text-[11px] text-text-faint">
                <span className={g.source === "community" ? "text-accent" : ""}>{g.source === "community" ? "Community" : "Official"}</span>
                {g.patchCode && <><span>·</span><span>Patch {g.patchCode}</span></>}
              </div>
              <div className="flex items-start justify-between gap-2">
                <Link to={`/learn/${g.slug}`} className="font-display text-sm font-semibold leading-snug transition-colors group-hover:text-accent">{g.title}</Link>
                {g.difficulty && (
                  <Badge difficulty={g.difficulty} className="shrink-0">
                    {t(DIFFICULTY_LABEL[g.difficulty])}
                  </Badge>
                )}
              </div>
              <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-text-muted">{g.excerpt}</p>
              <p className="mt-2 flex items-center gap-1 text-xs text-text-faint">
                <Clock className="h-3 w-3" /> {" "}{t("อ่าน {readingMinutes} นาที", { readingMinutes: g.readingMinutes })}</p>
              {g.source === "community" && g.author && (
                <CreatorIdentity userId={g.author.id} handle={g.author.handle} name={g.author.displayName} avatarUrl={g.author.avatarUrl} verifiedCategory={g.author.verifiedCategory} isSupporter={g.author.isSupporter} verifiedRank={g.author.verifiedRank} rankCode={g.author.rankCode} compact className="mt-3" />
              )}
            </article>
          ))}
        </div>
        </div>
      )}
    </div>
  );
}
