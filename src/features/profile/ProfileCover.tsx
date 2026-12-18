import { RankBadge } from "@/components/RankBadge";

export function ProfileCover({ imageUrl, rankCode, label = "ROV LAB / PLAYER", compact = false }: {
  imageUrl?: string | null;
  rankCode?: string | null;
  label?: string;
  compact?: boolean;
}) {
  return (
    <div className={`relative overflow-hidden rounded-t-3xl bg-[radial-gradient(ellipse_at_85%_15%,rgba(232,163,61,0.24),transparent_48%),linear-gradient(120deg,#17191f,#22252d_55%,#17191f)] ${compact ? "aspect-[3/1] h-auto min-h-[112px] max-h-[140px]" : "h-28 sm:h-36"}`}>
      {imageUrl && <img src={imageUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/15 to-black/35" />
      <div className="pointer-events-none absolute -right-8 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full border border-accent/15" />
      <div className="absolute -right-2 top-1/2 flex h-36 w-36 -translate-y-1/2 items-center justify-center rounded-full border border-accent/10">
        {!imageUrl && rankCode && <RankBadge rank={rankCode} className="h-24 w-24 drop-shadow-[0_6px_16px_rgba(0,0,0,0.5)]" />}
      </div>
      <div className="absolute left-4 top-4 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-white/75 sm:left-6 sm:top-5">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        {label}
      </div>
    </div>
  );
}
