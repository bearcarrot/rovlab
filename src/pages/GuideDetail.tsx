import { useParams, Link } from "react-router-dom";
import { Clock, BookOpen } from "lucide-react";
import { getGuideBySlug } from "@/services/guides";
import { getPublicAuthors } from "@/services/publicAuthors";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { useAsync } from "@/hooks/useAsync";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { GuideContent } from "@/components/guides/GuideContent";

const DIFFICULTY_LABEL: Record<string, string> = { easy: "ง่าย", medium: "ปานกลาง", hard: "ยาก" };

export function GuideDetail() {
  const { slug = "" } = useParams();
  const guide = useAsync(() => getGuideBySlug(slug), [slug]);

  // SEO: title/description/canonical/breadcrumb รายบทความ (ต้องเรียกก่อน early return ทั้งหมด)
  const loaded = guide.status === "success" ? guide.data : null;
  const authorQ = useAsync(
    () => loaded?.authorId ? getPublicAuthors([loaded.authorId]) : Promise.resolve([]),
    [loaded?.authorId],
  );
  useDocumentMeta(
    loaded
      ? {
          title: `${loaded.title} | RoV LAB`,
          description: `${loaded.title} — คู่มือ RoV สำหรับผู้เล่น อ่านประมาณ ${loaded.readingMinutes} นาที`,
          path: `/learn/${slug}`,
          breadcrumbs: [
            { name: "หน้าแรก", path: "/" },
            { name: "คู่มือ", path: "/learn" },
            { name: loaded.title, path: `/learn/${slug}` },
          ],
        }
      : null,
  );

  if (guide.status === "loading") {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (guide.status === "error") return <ErrorState message={guide.message} onRetry={guide.refetch} />;
  if (guide.status === "success" && !guide.data) {
    return <EmptyState icon={BookOpen} title="ไม่พบคู่มือนี้" description="ตรวจสอบลิงก์อีกครั้ง หรือกลับไปหน้ารายการคู่มือ" />;
  }
  if (guide.status !== "success" || !guide.data) return null;

  const g = guide.data;

  return (
    <div className="space-y-5 pb-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {g.difficulty && <Badge difficulty={g.difficulty}>{DIFFICULTY_LABEL[g.difficulty]}</Badge>}
          <span className="flex items-center gap-1 text-xs text-text-faint">
            <Clock className="h-3 w-3" /> อ่าน {g.readingMinutes} นาที
          </span>
          {g.source === "community" && <span className="text-xs text-accent">Community</span>}
          {g.patchCode && <span className="text-xs text-text-faint">Patch {g.patchCode}</span>}
        </div>
        <h1 className="font-display text-xl font-semibold leading-snug">{g.title}</h1>
        {g.source === "community" && g.authorId && authorQ.status === "success" && authorQ.data[0] && (
          <CreatorIdentity
            userId={authorQ.data[0].id}
            handle={authorQ.data[0].handle}
            name={authorQ.data[0].displayName}
            avatarUrl={authorQ.data[0].avatarUrl}
            verifiedCategory={authorQ.data[0].verifiedCategory}
            verifiedRank={authorQ.data[0].verifiedRank}
            rankCode={authorQ.data[0].rankCode}
            compact
          />
        )}
      </div>

      {g.coverUrl && <img src={g.coverUrl} alt="" loading="lazy" className="max-h-64 w-full rounded-card object-cover" />}
      <GuideContent blocks={g.content} />

      {g.heroRefs.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-text-faint">ฮีโร่ที่เกี่ยวข้อง</p>
          <div className="flex flex-wrap gap-2">
            {g.heroRefs.map((slug) => {
              const name = g.heroNames?.[slug];
              if (!name) return null;
              return (
                <Link key={slug} to={`/heroes/${slug}`} className="rounded-full border border-border bg-bg-surface px-3 py-1.5 text-xs hover:border-accent/40">
                  {name}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {g.itemNames && g.itemNames.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-text-faint">ไอเทมที่เกี่ยวข้อง</p>
          <div className="flex flex-wrap gap-2">
            {g.itemNames.map((name) => <span key={name} className="rounded-full border border-border bg-bg-surface px-3 py-1.5 text-xs">{name}</span>)}
          </div>
        </div>
      )}

      {g.isMock && <p className="text-[11px] text-text-faint">* เนื้อหาตัวอย่าง ทีมงานกำลังทยอยเพิ่มคู่มือฉบับเต็ม</p>}
    </div>
  );
}
