import { useState } from "react";
import { Link } from "react-router-dom";
import { Users } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { getHeroItemUsage } from "@/services/itemStats";
import { SMALL_SAMPLE, type HeroItemUsageSet } from "@/features/build/itemUsage";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { cn } from "@/lib/utils";
import type { HeroSummary } from "@/types/hero";
import type { ItemSummary } from "@/types/item";
import { HeroIcon } from "@/components/HeroIcon";
import { t } from "@/i18n";

const SHOWN = 12;

type Scope = keyof HeroItemUsageSet;
const SCOPES: { id: Scope; label: string; unit: string; note: string }[] = [
  {
    id: "itemLevel",
    label: "ทุกไอเทมที่ยืนยัน",
    unit: "แมตช์ที่ยืนยันไอเทมอย่างน้อย 1 ช่อง",
    note: "% = สัดส่วนผู้เล่นไม่ซ้ำที่เคยใช้ไอเทมนี้อย่างน้อยหนึ่งครั้ง ช่องที่ว่าง อ่านไม่ได้ หรือยังไม่ยืนยันไม่ถูกนับ จึงเป็นค่าขั้นต่ำ ไม่ใช่ตัวบอกว่าไอเทมทำให้ชนะ",
  },
  {
    id: "complete",
    label: "เฉพาะชุดครบ 6 ช่อง",
    unit: "แมตช์ที่ยืนยันไอเทมครบ 6 ช่อง",
    note: "% = สัดส่วนผู้เล่นไม่ซ้ำที่เคยใช้ไอเทมนี้ จากผู้เล่นที่มีแมตช์ยืนยันครบทั้ง 6 ช่อง ไม่ใช่ตัวบอกว่าไอเทมทำให้ชนะ",
  },
];

// Items real players ended their matches with, from users who chose to share. Shown next to (never mixed into) the curated build.
export function ItemUsage({ hero, items }: { hero: HeroSummary; items: ItemSummary[] }) {
  const { user, loading } = useAuth();
  const q = useAsync(() => (user ? getHeroItemUsage(hero.id) : Promise.resolve(null)), [hero.id, user?.id]);
  const [scope, setScope] = useState<Scope>("itemLevel");
  const bySlug = new Map(items.map((i) => [i.slug, i]));

  const head = (
    <div className="flex flex-wrap items-center gap-2">
      <Users className="h-4 w-4 text-accent" />
      <h3 className="font-display text-sm font-semibold">{t("ไอเทมที่ผู้เล่นใช้จริง: {nameTh}", { nameTh: hero.nameTh })}</h3>
    </div>
  );
  const box = "space-y-2 rounded-lg border border-border bg-bg-surface p-3";

  if (loading || q.status === "loading") return <div className={box}>{head}<Skeleton className="h-24" /></div>;
  if (!user) {
    return (
      <div className={box}>
        {head}
        <p className="text-xs text-text-muted">
          <Link to="/login" className="text-accent">{t("เข้าสู่ระบบ")}</Link> {" "}{t("เพื่อดูสถิติไอเทมจากแมตช์ที่ผู้เล่นแชร์")}</p>
      </div>
    );
  }
  if (q.status === "error") return <ErrorState message={q.message} onRetry={q.refetch} />;
  if (q.status !== "success" || !q.data) return null;

  const meta = SCOPES.find((s) => s.id === scope)!;
  const u = q.data[scope];
  const toggle = (
    <div role="group" aria-label={t("ชนิดสถิติ")} className="flex flex-wrap gap-1.5">
      {SCOPES.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={s.id === scope}
          onClick={() => setScope(s.id)}
          className={cn(
            "min-h-8 rounded-md border px-2.5 py-1 text-xs",
            s.id === scope ? "border-accent bg-accent/10 text-accent" : "border-border text-text-muted hover:border-accent/40"
          )}
        >
          {t(s.label)}
        </button>
      ))}
    </div>
  );

  if (u.suppressed || u.items.length === 0) {
    return (
      <div className={box}>
        {head}
        {toggle}
        <p className="text-xs text-text-muted">
          {t("ข้อมูลยังไม่พอ (ต้องมีผู้แชร์อย่างน้อย 5 คน) · ช่วยเพิ่มได้โดยติ๊กแชร์ไอเทมตอนบันทึกแมตช์ในหน้าวิเคราะห์เกม")}</p>
      </div>
    );
  }

  return (
    <div className={box}>
      {head}
      {toggle}
      <p className="text-xs text-text-muted">
        {t("จากผู้เล่นไม่ซ้ำ")}{" "}{u.users} {" "}{t("คน ·")}{" "}{u.eligible} {t(meta.unit)}
        {u.users < SMALL_SAMPLE && <span className="text-accent"> {" "}{t("· ตัวอย่างยังน้อย ใช้ดูแนวโน้มเท่านั้น")}</span>}
      </p>
      <ul className="space-y-1.5">
        {u.items.slice(0, SHOWN).map((row) => {
          const it = bySlug.get(row.slug);
          return (
            <li key={row.itemId} className="flex items-center gap-2">
              {it?.icon ? (
                <HeroIcon icon={it.icon} name={it.name} decorative className="h-8 w-8 rounded border border-border" />
              ) : (
                <span className="h-8 w-8 shrink-0 rounded border border-border bg-bg-raised" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span translate="no" className="truncate text-text">{it?.name ?? row.slug}</span>
                  <span className="shrink-0 tabular-nums text-text-muted">
                    <span className="font-semibold text-accent">{row.pickRate}%</span> · {row.players} {" "}{t("จาก")}{" "}{u.users} {" "}{t("คน")}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg-raised">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(row.pickRate, 100)}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] leading-snug text-text-faint">
        {t(meta.note)} {" "}{t("ข้อมูลมาจากผู้เล่นที่เลือกแชร์เท่านั้น")}</p>
    </div>
  );
}
