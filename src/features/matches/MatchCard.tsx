import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { HeroIcon } from "@/components/HeroIcon";
import { formatDuration } from "@/features/matches/scan";
import { STAT_GRID, StatHeader } from "@/features/matches/ScoreIcons";
import type { ItemSummary } from "@/types/item";
import type { MatchRecord, StoredPlayer, TeamSide } from "@/types/match";
import type { HeroSummary } from "@/types/hero";
import type { DraftRelations } from "@/services/draft";
import { TeamAnalysisPanel } from "@/features/draft/TeamAnalysisPanel";
import { analyzeTeam } from "@/features/draft/analyzeTeam";
import { findTeamGaps } from "@/features/draft/teamGaps";
import { buildMatchTeams } from "./teamComposition";
import { buildMatchHeroRelations } from "./heroRelations";
import { summarizeMatchTeams } from "./stats";
import { locale, t } from "@/i18n";

const NO_ITEMS = new Map<string, ItemSummary>();

function when(iso: string): string {
  const d = new Date(iso); // wall-clock time from the scoreboard, parsed as local time
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
}

// ไอคอนฮีโร่ใช้ HeroIcon ตัวเดียวกับทุกหน้า (URL เดียวกัน แคชร่วมกัน, lazy, มีตัวอักษรย่อเมื่อไม่มีรูป)
function HeroThumb({ src, name, size }: { src?: string; name: string; size: string }) {
  return <HeroIcon icon={src} name={name} decorative className={cn(size, "rounded text-[10px]")} />;
}

// The items bought in this match (the user's own six slots, empty slots skipped). 24 px icons with a 4 px gap: all six take
// 164 px, which fits beside the hero icon on a phone. Matches saved before items were read show nothing.
function ItemRow({ slugs, itemBySlug }: { slugs: (string | null)[] | undefined; itemBySlug: Map<string, ItemSummary> }) {
  const owned = (slugs ?? []).filter((s): s is string => !!s);
  if (owned.length === 0) return null;
  return (
    <ul aria-label={t("ไอเทมที่ซื้อ")} className="mt-1 flex gap-1">
      {owned.map((slug, i) => {
        const it = itemBySlug.get(slug);
        const name = it?.name ?? slug;
        return (
          <li key={i} title={name}>
            {it?.icon ? (
              <HeroIcon icon={it.icon} name={name} className="h-6 w-6 rounded text-[10px]" />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded bg-bg-raised text-[10px] text-text-faint">
                {name.slice(0, 2).toUpperCase()}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The MVP badge sits on the hero icon and "me" is the highlighted row, so the name keeps the whole name column
// (long names such as "Flowborn (Carry)" wrap to two lines instead of being cut with an ellipsis).
function PlayerRow({ p, icon }: { p: StoredPlayer; icon?: string }) {
  return (
    <li className={cn(STAT_GRID, "px-2 py-1 text-xs tabular-nums", p.isMe && "bg-accent/15 ring-1 ring-inset ring-accent/40")}>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="relative shrink-0">
          <HeroThumb src={icon} name={p.hero} size="h-7 w-7" />
          {p.mvp && (
            <span className="absolute -bottom-1 -right-1 rounded bg-accent px-0.5 text-[10px] font-bold leading-tight text-accent-fg">
              MVP
            </span>
          )}
        </span>
        <span
          title={p.hero}
          className={cn("min-w-0 break-words text-[13px] leading-tight", p.isMe ? "font-medium text-accent" : "text-text")}
        >
          {p.hero}
          {p.isMe && <span className="sr-only"> {" "}{t("(ฉัน)")}</span>}
        </span>
      </span>
      <span className="text-center">{p.kills}</span>
      <span className="text-center">{p.deaths}</span>
      <span className="text-center">{p.assists}</span>
      <span className="text-center">{p.gold.toLocaleString()}</span>
      <span className="text-center">{p.rating.toFixed(1)}</span>
    </li>
  );
}

function TeamBlock({ team, match, iconById }: { team: TeamSide; match: MatchRecord; iconById: Map<string, string> }) {
  const rows = match.players.filter((p) => p.team === team);
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <StatHeader
        team={team}
        label={team === "blue" ? t("ทีมฟ้า") : t("ทีมแดง")}
        score={team === "blue" ? match.scoreBlue : match.scoreRed}
      />
      <ul className="divide-y divide-border">
        {rows.map((p, i) => (
          <PlayerRow key={i} p={p} icon={p.heroId ? iconById.get(p.heroId) : undefined} />
        ))}
      </ul>
    </div>
  );
}

function TeamComposition({ match, heroById }: { match: MatchRecord; heroById: Map<string, HeroSummary> }) {
  const teams = buildMatchTeams(match, heroById);
  if (!teams) return null;
  const analysis = analyzeTeam(teams.mine);
  const enemyAnalysis = analyzeTeam(teams.enemy);
  const gaps = findTeamGaps(analysis, teams.mine);
  return (
    <section aria-label={t("วิเคราะห์องค์ประกอบทีม")} className="rounded-xl border border-border bg-bg-surface p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text">{t("องค์ประกอบทีม")}</h3>
        <span className="text-[10px] text-text-faint">{t("วิเคราะห์จากฮีโร่ที่จับคู่ Game Data ได้")}</span>
      </div>
      <TeamAnalysisPanel analysis={analysis} enemy={enemyAnalysis} gaps={gaps} />
    </section>
  );
}

function HeroRelations({ match, heroById, relations }: { match: MatchRecord; heroById: Map<string, HeroSummary>; relations?: DraftRelations }) {
  if (!relations) return null;
  const { counters, synergies } = buildMatchHeroRelations(match, heroById, relations);
  if (counters.length === 0 && synergies.length === 0) return null;
  const strengthLabel = { best: t("เด่น"), good: t("ได้เปรียบ"), situational: t("บางจังหวะ") } as const;
  return (
    <section aria-label={t("ข้อมูล Counter และ Synergy ของฮีโร่ในแมตช์")} className="rounded-xl border border-border bg-bg-surface p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text">Counter / Synergy</h3>
        <span className="text-[10px] text-text-faint">{t("ข้อมูลที่ทีมงานดูแล · ไม่ใช่สถิติจากแมตช์นี้")}</span>
      </div>
      {counters.length > 0 && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-medium text-text-muted">{t("Matchup ข้ามทีม")}</h4>
          {counters.slice(0, 8).map((row, index) => (
            <div key={`${row.ally}-${row.enemy}-${row.direction}-${index}`} className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
              <span className={row.direction === "advantage" ? "text-win" : "text-loss"}>{row.direction === "advantage" ? t("ได้เปรียบ") : t("เสียเปรียบ")}</span>
              <span className="font-medium text-text">{row.ally}</span>
              <span className="text-text-faint">{t("เทียบกับ")}</span>
              <span className="font-medium text-text">{row.enemy}</span>
              <span className="text-text-faint">· {strengthLabel[row.strength]}</span>
              {row.reason && <span className="w-full pl-1 text-[11px] text-text-faint">{row.reason}</span>}
            </div>
          ))}
          {counters.length > 8 && <p className="text-[10px] text-text-faint">{t("แสดง 8 จาก {length} คู่", { length: counters.length })}</p>}
        </div>
      )}
      {synergies.length > 0 && (
        <div className={cn("space-y-1.5", counters.length > 0 && "mt-3 border-t border-border pt-3")}>
          <h4 className="text-xs font-medium text-text-muted">{t("Synergy ในทีมคุณ")}</h4>
          {synergies.slice(0, 8).map((row, index) => (
            <div key={`${row.first}-${row.second}-${index}`} className="text-xs">
              <span className="font-medium text-text">{row.first} + {row.second}</span>
              {row.reason && <span className="ml-1 text-text-faint">· {row.reason}</span>}
            </div>
          ))}
          {synergies.length > 8 && <p className="text-[10px] text-text-faint">{t("แสดง 8 จาก {length} คู่", { length: synergies.length })}</p>}
        </div>
      )}
      <p className="mt-2 text-[10px] text-text-faint">{t("เป็นความสัมพันธ์ที่ทีมงานจัดทำ ไม่ได้ระบุเลนจริงของผู้เล่น และไม่ใช่หลักฐานว่าเป็นสาเหตุของผลแพ้ชนะ")}</p>
    </section>
  );
}

function TeamAnalytics({ match }: { match: MatchRecord }) {
  const teams = summarizeMatchTeams(match);
  const [blue, red] = teams;
  const complete = blue.players === 5 && red.players === 5;
  const rows = [
    { label: t("คะแนนทีม"), blue: String(match.scoreBlue), red: String(match.scoreRed) },
    { label: "K / D / A", blue: `${blue.kills} / ${blue.deaths} / ${blue.assists}`, red: `${red.kills} / ${red.deaths} / ${red.assists}` },
    { label: t("KDA ทีม"), blue: blue.kda.toFixed(2), red: red.kda.toFixed(2) },
    { label: t("ทองรวม"), blue: blue.gold.toLocaleString(), red: red.gold.toLocaleString() },
    { label: t("คะแนนเฉลี่ย"), blue: blue.averageRating.toFixed(1), red: red.averageRating.toFixed(1) },
  ];
  return (
    <section aria-label={t("วิเคราะห์ภาพรวมสองทีม")} className="rounded-xl border border-border bg-bg-surface p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text">{t("ภาพรวมสองทีม")}</h3>
        <span className="text-[10px] text-text-faint">{t("จากข้อมูล Scoreboard")}</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs tabular-nums">
        <span className="font-medium text-rift">{t("ทีมฟ้า ·")}{" "}{blue.players}/5</span>
        <span />
        <span className="text-right font-medium text-loss">{t("ทีมแดง ·")}{" "}{red.players}/5</span>
        {rows.map((row) => (
          <div key={row.label} className="col-span-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 border-t border-border/60 pt-2">
            <span>{row.blue}</span>
            <span className="text-center text-text-faint">{row.label}</span>
            <span className="text-right">{row.red}</span>
          </div>
        ))}
      </div>
      {!complete && <p className="mt-2 text-[11px] text-text-faint">{t("ข้อมูลผู้เล่นไม่ครบ 5 คนในทุกทีม ตัวเลขเป็นผลรวมจากแถวที่มีอยู่เท่านั้น")}</p>}
    </section>
  );
}

export function MatchCard({
  match,
  iconById,
  heroById,
  draftRelations,
  itemBySlug = NO_ITEMS,
  onDelete,
  deleting,
  defaultOpen = false,
}: {
  match: MatchRecord;
  iconById: Map<string, string>;
  heroById: Map<string, HeroSummary>;
  draftRelations?: DraftRelations;
  /** Catalogue lookup for the item icons; without it the items show as two-letter placeholders. */
  itemBySlug?: Map<string, ItemSummary>;
  onDelete: (id: string) => void;
  deleting: boolean;
  defaultOpen?: boolean;
}) {
  const win = match.result === "victory";
  const myIcon = match.myHeroId ? iconById.get(match.myHeroId) : undefined;
  // รายชื่อผู้เล่นทั้ง 10 คน (พร้อมรูป) ถูก render เมื่อกางเท่านั้น: <details> ที่ปิดอยู่ยังคง mount ลูกไว้ใน DOM
  // ทำให้เบราว์เซอร์บางตัวโหลดรูป 10 รูปต่อแมตช์ทั้งที่ผู้ใช้ไม่เคยเปิดดู
  const [open, setOpen] = useState(defaultOpen);
  // Matches passes defaultOpen={idx === 0}, which changes when the list reorders (new match saved, first one deleted);
  // the old `open={defaultOpen}` followed it, so keep following it.
  useEffect(() => setOpen(defaultOpen), [defaultOpen]);
  return (
    <li className="rounded-card border border-border bg-bg-surface p-3">
      <div className="flex items-center gap-3">
        <div className={cn("h-12 w-1 shrink-0 rounded-full", win ? "bg-win" : "bg-loss")} aria-hidden="true" />
        <HeroThumb src={myIcon} name={match.myHeroName} size="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 font-display text-sm font-medium">
            <span className={win ? "text-win" : "text-loss"}>{win ? t("ชนะ") : t("แพ้")}</span>
            <span className="truncate">{match.myHeroName}</span>
            {match.mvp && <span className="shrink-0 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">MVP</span>}
          </p>
          <p className="flex flex-wrap gap-x-3 text-xs tabular-nums text-text-muted">
            <span>{match.kills}/{match.deaths}/{match.assists}</span>
            <span>{t("{gold} ทอง", { gold: match.gold.toLocaleString() })}</span>
            <span>{t("คะแนน {rating}", { rating: match.rating.toFixed(1) })}</span>
          </p>
          <p className="flex flex-wrap gap-x-3 text-[11px] text-text-faint tabular-nums">
            <span>{when(match.playedAt)}</span>
            <span>{t("{formatDuration} นาที", { formatDuration: formatDuration(match.durationSec) })}</span>
            <span>{match.scoreBlue}:{match.scoreRed}</span>
          </p>
          <ItemRow slugs={match.myItems} itemBySlug={itemBySlug} />
        </div>
        <button
          type="button"
          onClick={() => onDelete(match.id)}
          disabled={deleting}
          aria-label={t("ลบแมตช์นี้")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-faint hover:bg-bg-raised hover:text-loss disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <details className="mt-2" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-xs text-text-muted">{t("ผู้เล่นทั้ง 10 คน")}</summary>
        {open && (
          <div className="mt-2 space-y-3">
            <TeamAnalytics match={match} />
            <TeamComposition match={match} heroById={heroById} />
            <HeroRelations match={match} heroById={heroById} relations={draftRelations} />
            <div className="grid gap-3 lg:grid-cols-2">
            <TeamBlock team="blue" match={match} iconById={iconById} />
            <TeamBlock team="red" match={match} iconById={iconById} />
            </div>
          </div>
        )}
      </details>
    </li>
  );
}
