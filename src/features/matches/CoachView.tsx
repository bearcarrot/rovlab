import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { HeroIcon } from "@/components/HeroIcon";
import { cn } from "@/lib/utils";
import type { HeroSummary } from "@/types/hero";
import type { MatchRecord } from "@/types/match";
import {
  MIN_COMPARE_GAMES,
  MIN_GAMES_FOR_INSIGHTS,
  MIN_HERO_GAMES,
  byEndPhase,
  formReport,
  opponentHighlights,
  winLossSplit,
  type FollowUp,
  type GamePhase,
  type OpponentLine,
  type SideProfile,
} from "./stats";
import { t } from "@/i18n";

// "มุมมองโค้ช": one idea per card, a few numbers each, the rest behind "ดูเพิ่ม". How each number is computed is
// explained once, in the page's "วิธีคำนวณ" box (MatchAnalytics). Everything comes from matches already loaded.

const pct = (x: number) => `${Math.round(x * 100)}%`;
const mmss = (sec: number) => {
  const s = Math.round(Math.abs(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Horizontal bar for a 0-1 value. Decorative: the number is always printed next to it. */
export function Bar({ value, tone = "accent" }: { value: number; tone?: "accent" | "win" | "loss" }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-bg-raised" aria-hidden="true">
      <span
        className={cn("block h-full rounded-full", tone === "win" ? "bg-win" : tone === "loss" ? "bg-loss" : "bg-accent")}
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
      />
    </span>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-card border border-border bg-bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-sm font-semibold">{title}</h3>
        {hint && <span className="text-[11px] text-text-faint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-xs text-text-muted">{children}</p>;

// ---- ชนะ vs แพ้ ---------------------------------------------------------------------------------------------------

interface SplitRow {
  label: string;
  get: (p: SideProfile) => number | null;
  fmt: (v: number) => string;
  /** Which way is better; null = neither (shown neutral). */
  better: "up" | "down" | null;
}

// The four rows a coach looks at first; the rest open on request.
const KEY_ROWS: SplitRow[] = [
  { label: "ตาย/เกม", get: (p) => p.avgDeaths, fmt: (v) => v.toFixed(1), better: "down" },
  { label: "ส่วนแบ่งการตายในทีม", get: (p) => p.deathShare, fmt: pct, better: "down" },
  { label: "ทีมไฟต์", get: (p) => p.kp, fmt: pct, better: "up" },
  { label: "KDA", get: (p) => p.kda, fmt: (v) => v.toFixed(1), better: "up" },
];
const MORE_ROWS: SplitRow[] = [
  { label: "อัตราตาย (ครั้ง/10 นาที)", get: (p) => p.deathRate, fmt: (v) => v.toFixed(1), better: "down" },
  { label: "ส่วนแบ่งทองในทีม", get: (p) => p.goldShare, fmt: pct, better: null },
  { label: "คะแนนเฉลี่ย", get: (p) => p.avgRating, fmt: (v) => v.toFixed(1), better: "up" },
  { label: "ความยาวเกม", get: (p) => p.avgDurationSec, fmt: mmss, better: null },
];

function SplitLine({ row, wins, losses }: { row: SplitRow; wins: SideProfile; losses: SideProfile }) {
  const w = row.get(wins);
  const l = row.get(losses);
  // The losing-side value turns red only when it is worse as displayed (equal after rounding = neutral).
  const worse = w !== null && l !== null && row.better !== null && row.fmt(w) !== row.fmt(l) && (row.better === "up" ? l < w : l > w);
  return (
    <div className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2 border-t border-border py-1.5 text-xs tabular-nums">
      <span className="text-text-muted">{t(row.label)}</span>
      <span className="text-right">{w === null ? "—" : row.fmt(w)}</span>
      <span className={cn("text-right", worse && "font-semibold text-loss")}>{l === null ? "—" : row.fmt(l)}</span>
    </div>
  );
}

function WinLossCard({ filtered }: { filtered: MatchRecord[] }) {
  const split = winLossSplit(filtered);
  const wins = filtered.filter((m) => m.result === "victory").length;
  return (
    <Card title={t("ชนะ vs แพ้ ต่างกันตรงไหน")}>
      {!split ? (
        <Empty>{t("ต้องมีเกมชนะและแพ้อย่างละ")}{" "}{MIN_GAMES_FOR_INSIGHTS} {" "}{t("เกมขึ้นไป (ตอนนี้ชนะ {wins} แพ้ {v})", { wins, v: filtered.length - wins })}</Empty>
      ) : (
        <div>
          <div className="grid grid-cols-[1fr_4rem_4rem] gap-2 pb-1 text-[11px]">
            <span />
            <span className="text-right text-win">{t("ชนะ {games}", { games: split.wins.games })}</span>
            <span className="text-right text-loss">{t("แพ้ {games}", { games: split.losses.games })}</span>
          </div>
          {KEY_ROWS.map((r) => <SplitLine key={r.label} row={r} wins={split.wins} losses={split.losses} />)}
          <details>
            <summary className="flex min-h-9 cursor-pointer items-center border-t border-border text-[11px] text-text-faint">{t("ดูเพิ่ม")}</summary>
            {MORE_ROWS.map((r) => <SplitLine key={r.label} row={r} wins={split.wins} losses={split.losses} />)}
          </details>
          <p className="text-[11px] text-text-faint">{t("ตัวเลขสีแดง = ตอนแพ้แย่กว่าตอนชนะ")}</p>
        </div>
      )}
    </Card>
  );
}

// ---- เกมสั้น / เกมยาว --------------------------------------------------------------------------------------------

const PHASES: Record<GamePhase, { label: string; range: string }> = {
  early: { label: "ต้นเกม", range: "จบก่อน 10 นาที" },
  mid: { label: "กลางเกม", range: "10–20 นาที" },
  late: { label: "เลทเกม", range: "20 นาทีขึ้นไป" },
};

function PhaseCard({ filtered }: { filtered: MatchRecord[] }) {
  const { lines } = byEndPhase(filtered);
  return (
    <Card title={t("อัตราชนะตามความยาวเกม")} hint={t("ดูจากเวลาที่เกมจบ")}>
      <ul className="space-y-2.5">
        {lines.map((l) => (
          <li key={l.phase} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
              <span>
                <span className="font-medium">{t(PHASES[l.phase].label)}</span>
                <span className="text-text-faint"> · {t(PHASES[l.phase].range)}</span>
              </span>
              <span>
                <span className="font-semibold">{l.winRate === null ? "—" : pct(l.winRate)}</span>
                <span className="text-text-faint"> {" "}{t("· {games} เกม", { games: l.games })}</span>
              </span>
            </div>
            <Bar value={l.winRate ?? 0} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---- ฟอร์ม ---------------------------------------------------------------------------------------------------------

function FollowUpRow({ label, f, tone }: { label: string; f: FollowUp; tone: "win" | "loss" }) {
  const ok = f.games >= MIN_COMPARE_GAMES;
  return (
    <li className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
        <span className="text-text-muted">{t(label)}</span>
        <span>
          <span className="font-semibold">{ok ? pct(f.wins / f.games) : "—"}</span>
          <span className="text-text-faint"> {" "}{t("· {games} เกม", { games: f.games })}</span>
        </span>
      </div>
      <Bar value={ok ? f.wins / f.games : 0} tone={tone} />
    </li>
  );
}

function FormCard({ sequence }: { sequence: MatchRecord[] }) {
  const form = formReport(sequence);
  if (!form) return null;
  const word = (r: MatchRecord["result"]) => (r === "victory" ? t("ชนะ") : t("แพ้"));
  return (
    <Card title={t("ฟอร์มล่าสุด")} hint={t("ทุกฮีโร่")}>
      <ol aria-label={t("ผล {length} เกมล่าสุด จากเก่าไปใหม่: {join}", { length: form.recent.length, join: form.recent.map(word).join(" ") })} className="flex flex-wrap gap-1">
        {form.recent.map((r, i) => (
          <li
            key={i}
            aria-hidden="true"
            className={cn("flex h-7 w-7 items-center justify-center rounded text-[11px] font-semibold", r === "victory" ? "bg-win/15 text-win" : "bg-loss/15 text-loss")}
          >
            {r === "victory" ? "W" : "L"}
          </li>
        ))}
      </ol>
      <p className="text-xs">
        {t("ตอนนี้")}{" "}
        <span className={cn("font-semibold", form.current.result === "victory" ? "text-win" : "text-loss")}>
          {form.current.result === "victory" ? t("ชนะติด {length}", { length: form.current.length }) : t("แพ้ติด {length}", { length: form.current.length })}
        </span>
        <span className="text-text-faint"> {" "}{t("· ชนะติดสูงสุด")}{" "}{form.longestWin} {" "}{t("· แพ้ติดสูงสุด")}{" "}{form.longestLoss}</span>
      </p>
      <div className="space-y-2 border-t border-border pt-2">
        <p className="text-[11px] text-text-faint">{t("อัตราชนะเมื่อกดเล่นเกมต่อทันที")}</p>
        <ul className="space-y-2.5">
          <FollowUpRow label={t("หลังเกมที่ชนะ")} f={form.afterWin} tone="win" />
          <FollowUpRow label={t("หลังเกมที่แพ้")} f={form.afterLoss} tone="loss" />
        </ul>
      </div>
    </Card>
  );
}

// ---- ฮีโร่ฝั่งตรงข้าม ------------------------------------------------------------------------------------------------

function OpponentRow({ o, hero, icon, counter }: { o: OpponentLine; hero?: HeroSummary; icon?: string; counter?: boolean }) {
  const name = hero?.nameTh ?? o.heroName;
  const face = <HeroIcon icon={icon ?? hero?.icon} name={name} decorative className="h-9 w-9 rounded text-[10px]" />;
  return (
    <li className="flex items-center gap-2 text-xs tabular-nums">
      {hero ? (
        <Link to={`/heroes/${hero.slug}`} aria-label={t("ดูฮีโร่ {name}", { name })} className="shrink-0 rounded focus-visible:ring-2 focus-visible:ring-accent">
          {face}
        </Link>
      ) : (
        face
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="text-text-faint">{t("ชนะ {wins}/{games}", { wins: o.wins, games: o.games })}</span>
      </span>
      <span className={cn("font-semibold", counter ? "text-loss" : "text-win")}>{pct(o.winRate)}</span>
      {counter && hero && (
        <Link
          to={`/counter-pick?hero=${encodeURIComponent(hero.slug)}`}
          className="flex min-h-9 shrink-0 items-center rounded-lg border border-border px-2.5 text-[11px] text-text-muted hover:border-accent/50 hover:text-text"
        >
          Counter
        </Link>
      )}
    </li>
  );
}

function OpponentCard({ filtered, heroById, iconById }: { filtered: MatchRecord[]; heroById?: Map<string, HeroSummary>; iconById: Map<string, string> }) {
  const h = opponentHighlights(filtered);
  const list = (rows: OpponentLine[], counter: boolean) => (
    <ul className="space-y-2">
      {rows.map((o) => <OpponentRow key={o.heroId} o={o} hero={heroById?.get(o.heroId)} icon={iconById.get(o.heroId)} counter={counter} />)}
    </ul>
  );
  return (
    <Card title={t("ฮีโร่ฝั่งตรงข้าม")} hint={t("ปกติชนะ {pct}", { pct: pct(h.overall) })}>
      {h.tough.length === 0 && h.easy.length === 0 ? (
        <Empty>{t("ยังไม่มีฮีโร่ที่เจอครบ")}{" "}{MIN_HERO_GAMES} {" "}{t("เกม")}</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {h.tough.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-loss">{t("เจอแล้วแพ้บ่อย")}</p>
              {list(h.tough, true)}
            </div>
          )}
          {h.easy.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-win">{t("เจอแล้วชนะบ่อย")}</p>
              {list(h.easy, false)}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * `filtered` carries every active filter (time range + hero). `sequence` is filtered by time only: streaks and
 * back-to-back games need the real play order.
 */
export function CoachView({
  filtered,
  sequence,
  heroById,
  iconById,
}: {
  filtered: MatchRecord[];
  sequence: MatchRecord[];
  heroById?: Map<string, HeroSummary>;
  iconById: Map<string, string>;
}) {
  if (filtered.length < MIN_GAMES_FOR_INSIGHTS) {
    return <Empty>{t("ต้องมีอย่างน้อย")}{" "}{MIN_GAMES_FOR_INSIGHTS} {" "}{t("แมตช์ในเงื่อนไขที่เลือก (ตอนนี้ {length})", { length: filtered.length })}</Empty>;
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <WinLossCard filtered={filtered} />
      <FormCard sequence={sequence} />
      <PhaseCard filtered={filtered} />
      <OpponentCard filtered={filtered} heroById={heroById} iconById={iconById} />
    </div>
  );
}
