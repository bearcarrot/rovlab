import { Plus, X } from "lucide-react";
import { HeroIcon } from "@/components/HeroIcon";
import type { HeroSummary } from "@/types/hero";
import { cn } from "@/lib/utils";
import { MiniHero } from "./MiniHero";
import { t } from "@/i18n";

export function BanRow({
  label,
  bans,
  active,
  max,
  onStart,
  onRemove,
  suggestions,
  onSuggestionPick,
}: {
  label: string;
  bans: { slug: string; hero?: HeroSummary }[];
  active: boolean;
  max: number;
  onStart: () => void;
  onRemove: (slug: string) => void;
  /** ฮีโร่ที่แนะนำให้แบน (แสดงเป็นไอคอนใต้ปุ่ม + แบน) */
  suggestions?: HeroSummary[];
  onSuggestionPick?: (slug: string) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-text-faint">{label}</span>
      {bans.map((b) => (
        <span key={b.slug} className="inline-flex items-center gap-0.5 rounded-md bg-bg-raised pr-0.5">
          {/* ไอคอนล้วน สีเทา (ชื่อดูได้จาก tooltip) */}
          <MiniHero hero={b.hero} fallback={b.slug} showName={false} grayscale size="md" className="bg-transparent pr-1" />
          <button
            type="button"
            aria-label={t("เอาแบน {v} ออก", { v: b.hero?.nameTh ?? b.slug })}
            onClick={() => onRemove(b.slug)}
            className="flex h-6 w-6 items-center justify-center rounded text-text-faint hover:text-loss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      <button
        type="button"
        disabled={bans.length >= max}
        onClick={onStart}
        aria-pressed={active}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs disabled:opacity-40",
          active ? "border-accent bg-accent/10 text-text" : "border-dashed border-border text-text-muted hover:text-text"
        )}
      >
        <Plus className="h-3.5 w-3.5" />
        {t("แบน")}</button>
      {suggestions && suggestions.length > 0 && (
        <div className="basis-full space-y-1.5 pt-1">
          <p className="text-xs text-text-muted">{t("แนะนำตัวน่าแบน (แตะเพื่อแบน)")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {suggestions.map((h) => (
              <button
                key={h.slug}
                type="button"
                title={h.nameTh}
                aria-label={t("แบน {nameTh}", { nameTh: h.nameTh })}
                onClick={() => onSuggestionPick?.(h.slug)}
                className="overflow-hidden rounded-lg border border-border hover:border-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <HeroIcon icon={h.icon} name={h.nameTh} className="h-11 w-11" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
