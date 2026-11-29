import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { HeroIcon } from "@/components/HeroIcon";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { ReactionButtons } from "@/features/community/ReactionButtons";
import { CommunityContentMenu } from "@/features/community/CommunityContentMenu";
import { Switch } from "@/features/community/Switch";
import { cn } from "@/lib/utils";
import type { Combo } from "@/services/combos";
import type { HeroSummary } from "@/types/hero";
import { useComboReaction } from "./useComboReaction";
import { locale, t } from "@/i18n";

const dateTh = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" }) : "");

export interface MineActions {
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onPublic: (next: boolean) => void;
}

const ICON_BTN = "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-text-muted hover:text-text disabled:opacity-60";

// การ์ด Combo: แถวไอคอนฮีโร่ (2–5 ตัว คั่นด้วย +) เรียงเต็มความกว้างการ์ด จึงพอดีจอมือถือ 360px — ทุกไอคอนกดไปหน้าฮีโร่ได้
// ใช้ร่วมกันทั้ง 3 แท็บ: แนะนำ (featured) / ของฉัน (mine = สวิตช์เผยแพร่ + แก้ไข + ลบ) / Community (ปุ่มถูกใจ-ไม่ถูกใจ)
export function ComboCard({
  combo,
  heroes,
  featured,
  mine,
}: {
  combo: Combo;
  heroes: Map<string, HeroSummary>;
  featured?: boolean;
  mine?: MineActions;
}) {
  const [open, setOpen] = useState(false);
  const r = useComboReaction(combo);
  const live = combo.isPublic && !combo.hidden;
  const long = combo.note.length > 140;
  const metaDate = dateTh(live ? combo.publishedAt : combo.updatedAt);

  return (
    <article className="group flex flex-col overflow-hidden rounded-card border border-border bg-bg-surface transition-colors hover:border-accent/30">
      <div className="bg-gradient-to-br from-accent/[0.07] via-transparent to-transparent px-3 pb-3 pt-3.5 sm:px-4">
        <div className="mb-2 flex items-center justify-between gap-2"><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-faint">{t("ทีมคอมโบ")}</p>{live && !featured && <CommunityContentMenu kind="combo" contentId={combo.id} />}</div>
        <div className="flex items-start gap-1 sm:gap-1.5">
          {combo.heroIds.map((id, i) => {
            const h = heroes.get(id);
            return (
              <Fragment key={id}>
                {i > 0 && <Plus aria-hidden className="mt-5 h-3 w-3 shrink-0 text-accent sm:mt-6 sm:h-4 sm:w-4" />}
                {h ? (
                  <Link to={`/heroes/${h.slug}`} className="group flex min-w-0 flex-1 basis-0 flex-col items-center gap-1">
                    <HeroIcon
                      icon={h.icon}
                      name={h.nameTh}
                      fallback={h.name.slice(0, 2).toUpperCase()}
                      className="aspect-square h-auto w-full max-w-16 rounded-xl border border-border shadow-sm transition group-hover:border-accent"
                    />
                    <span className="w-full truncate text-center text-[11px] leading-tight text-text-muted group-hover:text-text sm:text-xs">{h.nameTh}</span>
                  </Link>
                ) : (
                  <div className="flex min-w-0 flex-1 basis-0 flex-col items-center gap-1">
                    <HeroIcon name="?" className="aspect-square h-auto w-full max-w-16 rounded-xl border border-border" />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 px-3 pb-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {featured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] text-accent">
              <Sparkles className="h-3 w-3" />
              {t("แนะนำ")}</span>
          )}
          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-muted">{t("{length} ฮีโร่", { length: combo.heroIds.length })}</span>
          {mine && (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px]",
                combo.hidden ? "border-loss/40 text-loss" : combo.isPublic ? "border-win/40 text-win" : "border-border text-text-faint"
              )}
            >
              {combo.hidden ? t("ถูกซ่อน") : combo.isPublic ? t("เผยแพร่แล้ว") : t("ส่วนตัว")}
            </span>
          )}
        </div>

        <h3 className="break-words font-display text-base font-semibold leading-snug">{combo.name}</h3>

        {combo.note && (
          <div>
            <p className={cn("whitespace-pre-line break-words text-sm leading-relaxed text-text-muted", long && !open && "line-clamp-3")}>{combo.note}</p>
            {long && (
              <button type="button" onClick={() => setOpen((v) => !v)} className="mt-0.5 text-xs text-accent">
                {open ? t("ย่อ") : t("ดูเพิ่ม")}
              </button>
            )}
          </div>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            {combo.authorId || combo.authorHandle || combo.author ? (
              <CreatorIdentity
                userId={combo.authorId}
                handle={combo.authorHandle}
                name={combo.author}
                avatarUrl={combo.authorAvatarUrl}
                verifiedCategory={combo.authorVerifiedCategory}
                isSupporter={combo.authorIsSupporter}
                verifiedRank={combo.authorVerifiedRank}
                rankCode={combo.authorRankCode}
                compact
              />
            ) : <span />}
            {metaDate && <span className="text-xs text-text-faint">{metaDate}</span>}
          </div>
          {live && !featured && <div className="flex items-center gap-1"><ReactionButtons likes={r.likes} dislikes={r.dislikes} value={r.value} disabled={r.pending} onChange={(n) => void r.react(n)} /></div>}
        </div>
      </div>

      {mine && (
        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 sm:px-4">
          <Switch checked={combo.isPublic} disabled={mine.busy || combo.hidden} onChange={mine.onPublic} label={t("เผยแพร่")} />
          <div className="flex gap-1.5">
            <button type="button" aria-label={t("แก้ไข Combo")} disabled={mine.busy} onClick={mine.onEdit} className={ICON_BTN}>
              <Pencil className="h-4 w-4" />
            </button>
            <button type="button" aria-label={t("ลบ Combo")} disabled={mine.busy} onClick={mine.onDelete} className={cn(ICON_BTN, "hover:text-loss")}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
