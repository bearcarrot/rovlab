import { useState } from "react";
import smallBadge from "@/assets/supporter-badge-48.webp?inline";
import { Popover } from "@/components/ui/popover";
import { SUPPORTER_BADGE_URL } from "@/lib/siteConfig";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

// Donor badge "ผู้สนับสนุน": any amount, no perks, permanent (spec 2026-11-28-supporter-badge-design.md).
// The small image is inlined into the bundle (no request); the larger artwork loads from R2 only when the popover opens.
// Use interactive={false} inside rows that are links (Feed, Notifications): a button may not sit inside an <a>.
const SIZES = {
  sm: { cls: "h-4 w-auto", w: 26, h: 16 }, // same height as VerifiedBadge
  lg: { cls: "h-5 w-auto", w: 33, h: 20 }, // profile header
} as const;

export function SupporterBadge({
  size = "sm",
  interactive = true,
  className = "",
}: {
  size?: "sm" | "lg";
  interactive?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const s = SIZES[size];
  const image = <img src={smallBadge} alt="" width={s.w} height={s.h} decoding="async" className={cn(s.cls, "shrink-0")} />;

  if (!interactive) {
    return (
      <span role="img" aria-label={t("ผู้สนับสนุน")} title={t("ผู้สนับสนุน")} className={cn("inline-flex shrink-0 align-middle", className)}>
        {image}
      </span>
    );
  }

  // Wrapper keeps the badge from shrinking inside a crowded flex row (long names on 375px screens).
  return (
    <div className={cn("flex shrink-0", className)}>
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      trigger={
        <button
          type="button"
          aria-label={t("ผู้สนับสนุน")}
          className={cn(
            // 16px tall visual, 44x44 touch target through the pseudo-element (no layout shift). It reaches only 4px to the
            // left (the row gap) so it never covers the end of the name link before it.
            "relative inline-flex shrink-0 items-center rounded-sm align-middle before:absolute before:-inset-y-[14px] before:-left-1 before:-right-[14px] before:content-['']",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          )}
        >
          {image}
        </button>
      }
    >
      <div className="flex flex-col items-center gap-2 p-3">
        <img src={SUPPORTER_BADGE_URL} alt="" width={156} height={96} decoding="async" className="h-24 w-auto" />
        <p className="text-sm font-medium text-text">{t("ผู้สนับสนุน")}</p>
      </div>
    </Popover>
    </div>
  );
}
