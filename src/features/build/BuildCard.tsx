import { Link } from "react-router-dom";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { CompactBuild } from "@/features/build/buildView";
import { BuildReactions } from "@/features/build/BuildReactions";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import type { UserBuild } from "@/services/userBuilds";
import { locale, t } from "@/i18n";

const dateTh = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" }) : "");

// Community และ Build ของฉันใช้การ์ดเดียวกันแบบหน้าจอบิลด์ในเกม: หัวการ์ด (รูป+ชื่อผู้สร้าง กดไปหน้ารายละเอียดเพื่อแก้ไข-จัดการ) + แถวไอเทม/พลังแฝง/รูน
// ใช้ร่วมกันระหว่างหน้า Item Build และการ์ดบิลด์ในหน้ารายละเอียดฮีโร่; บิลด์ที่เผยแพร่แล้ว (และไม่ถูกซ่อน) มีปุ่ม ถูกใจ/ไม่ถูกใจ
export function BuildCard({ b, showHero }: { b: UserBuild; showHero: boolean }) {
  return (
    <article className="overflow-hidden rounded-card border border-border bg-bg-surface">
      <div className="flex items-center justify-between gap-2 p-3">
        <div className="min-w-0 flex-1">
          <Link to={`/build/view/${b.id}`} className="block truncate font-display text-base font-semibold leading-tight hover:text-accent">{b.name}</Link>
          {b.author ? (
            <CreatorIdentity
              userId={b.author.id}
              handle={b.author.handle}
              name={b.author.displayName}
              avatarUrl={b.author.avatarUrl}
              verifiedCategory={b.author.verifiedCategory}
              isSupporter={b.author.isSupporter}
              verifiedRank={b.author.verifiedRank}
              rankCode={b.author.rankCode}
              compact
              className="mt-1"
            />
          ) : <p className="mt-1 text-xs text-text-faint">{t("ผู้เล่นนิรนาม")}</p>}
          <p className="mt-1 truncate text-xs text-text-faint">{showHero ? `${b.hero.name} · ` : ""}{dateTh(b.isPublic ? b.publishedAt : b.updatedAt)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {showHero && (
            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${b.hidden ? "border-loss/40 text-loss" : b.isPublic ? "border-win/40 text-win" : "border-border text-text-faint"}`}>
              {b.hidden ? t("ถูกซ่อน") : b.isPublic ? t("เผยแพร่แล้ว") : t("ส่วนตัว")}
            </span>
          )}
          {b.isPublic && !b.hidden && <CommunityContentMenu kind="build" contentId={b.id} />}
        </div>
      </div>
      <div className="space-y-3 border-t border-border p-3">
        <CompactBuild build={b.view} />
        {b.isPublic && !b.hidden && <BuildReactions b={b} />}
      </div>
    </article>
  );
}
