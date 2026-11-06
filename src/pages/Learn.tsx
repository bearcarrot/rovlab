import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Clock, PenLine, UserRound } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { getGuides, getGuideCategories } from "@/services/guides";
import { useAsync } from "@/hooks/useAsync";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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
  const [source, setSource] = useState<"all" | "official" | "community">("all");

  const categories = categoriesQ.status === "success" ? categoriesQ.data : [];
  const filtered = useMemo(() => {
    if (guidesQ.status !== "success") return [];
    return guidesQ.data
      .filter((g) => category === null || g.categorySlug === category)
      .filter((g) => source === "all" || (g.source ?? "official") === source)
      .sort(
        (a, b) =>
          (a.sortId ?? 0) - (b.sortId ?? 0) || difficultyRank(a.difficulty) - difficultyRank(b.difficulty)
      );
  }, [guidesQ, category, source]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-semibold">คู่มือ</h1>
        <p className="mt-1 text-sm text-text-muted">บทเรียน Macro, Micro, การเล่นเลน, Objective และการดราฟต์</p>
        {user && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/learn/create" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-fg">
              <PenLine className="h-4 w-4" /> เขียนคู่มือ
            </Link>
            <Link to="/learn/my" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-text-muted">
              <UserRound className="h-4 w-4" /> คู่มือของฉัน
            </Link>
          </div>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {([
          ["all", "ทั้งหมด"],
          ["official", "Official"],
          ["community", "Community"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setSource(value)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
              source === value ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted"
            )}
          >
            {label}
          </button>
        ))}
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
            ทั้งหมด
          </button>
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
        <EmptyState icon={BookOpen} title="ยังไม่มีคู่มือในหมวดนี้" description="ลองเลือกหมวดอื่น" />
      )}
      {guidesQ.status === "success" && filtered.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((g) => (
            <Link
              key={g.id}
              to={`/learn/${g.slug}`}
              className="block rounded-card border border-border bg-bg-surface p-4 hover:border-accent/40"
            >
              <div className="mb-2 flex items-center gap-2 text-[11px] text-text-faint">
                <span className={g.source === "community" ? "text-accent" : ""}>{g.source === "community" ? "Community" : "Official"}</span>
                {g.patchCode && <><span>·</span><span>Patch {g.patchCode}</span></>}
              </div>
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-sm font-medium leading-snug">{g.title}</p>
                {g.difficulty && (
                  <Badge difficulty={g.difficulty} className="shrink-0">
                    {DIFFICULTY_LABEL[g.difficulty]}
                  </Badge>
                )}
              </div>
              <p className="mt-1.5 text-sm text-text-muted">{g.excerpt}</p>
              <p className="mt-2 flex items-center gap-1 text-xs text-text-faint">
                <Clock className="h-3 w-3" /> อ่าน {g.readingMinutes} นาที
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
