import { RankBadge } from "@/components/RankBadge";
import { t } from "@/i18n";

export function ProfileCover({ imageUrl, rankCode, label = "ROV LAB / PLAYER", compact = false, processing = false, priority = false }: {
  imageUrl?: string | null;
  rankCode?: string | null;
  label?: string;
  compact?: boolean;
  processing?: boolean;
  priority?: boolean;
}) {
  return (
    <div className={`relative overflow-hidden rounded-t-3xl bg-[radial-gradient(ellipse_at_85%_15%,rgba(232,163,61,0.24),transparent_48%),linear-gradient(120deg,#17191f,#22252d_55%,#17191f)] ${compact ? "aspect-[3/1] h-auto min-h-[112px] max-h-[140px]" : "h-28 sm:h-36"}`}>
      {imageUrl && <img src={imageUrl} alt="" loading={priority ? "eager" : "lazy"} decoding={priority ? "sync" : "async"} className="absolute inset-0 h-full w-full object-cover" />}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/15 to-black/35" />
      <div className="pointer-events-none absolute -right-8 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full border border-accent/15" />
      <div className="absolute -right-2 top-1/2 flex h-36 w-36 -translate-y-1/2 items-center justify-center rounded-full border border-accent/10">
        {!imageUrl && rankCode && <RankBadge rank={rankCode} priority={priority} className="h-24 w-24 drop-shadow-[0_6px_16px_rgba(0,0,0,0.5)]" />}
      </div>
      <div className="absolute left-4 top-4 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-white/75 sm:left-6 sm:top-5">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        {label}
      </div>
      {processing && (
        <div role="status" aria-live="polite" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/60 px-4 text-center backdrop-blur-[2px]">
          <div aria-hidden="true" className="w-32 space-y-2">
            <div className="h-2 animate-pulse rounded-full bg-white/45" />
            <div className="mx-auto h-2 w-20 animate-pulse rounded-full bg-white/25" />
          </div>
          <span className="text-xs font-medium text-white">{t("กำลังตรวจสอบภาพปก...")}</span>
        </div>
      )}
    </div>
  );
}
