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
  SESSION_GAP_MIN,
  byEndPhase,
  formReport,
  opponentHighlights,
  winLossSplit,
  type FollowUp,
  type GamePhase,
  type OpponentLine,
  type SideProfile,
} from "./stats";

// "มุมมองโค้ช": what a coach would summarise from the saved scoreboards. Everything is computed in the browser from the
// matches already loaded on this page (stats.ts); this component makes no request and loads no extra data.

const pct = (x: number) => `${Math.round(x * 100)}%`;
const mmss = (sec: number) => {
  const s = Math.round(Math.abs(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

type Better = "up" | "down" | null;
interface SplitRow {
  label: string;
  get: (p: SideProfile) => number | null;
  fmt: (v: number) => string;
  /** losses − wins, rounded the way it is shown (value 0 = "ไม่ต่าง"). */
  diff: (d: number) => { text: string; value: number };
  better: Better; // null: no good/bad direction (gold share depends on the role, game length on the game)
}

const signed = (v: number, text: string) => (v === 0 ? "ไม่ต่าง" : `${v > 0 ? "+" : "−"}${text}`);
const num = (digits: number) => (d: number) => {
  const v = Number(d.toFixed(digits));
  return { value: v, text: signed(v, Math.abs(v).toFixed(digits)) };
};
const points = (d: number) => {
  const v = Math.round(d * 100);
  return { value: v, text: signed(v, `${Math.abs(v)}%`) };
};

const SPLIT_ROWS: SplitRow[] = [
  { label: "KDA", get: (p) => p.kda, fmt: (v) => v.toFixed(2), diff: num(2), better: "up" },
  { label: "ตาย/เกม", get: (p) => p.avgDeaths, fmt: (v) => v.toFixed(1), diff: num(1), better: "down" },
  { label: "อัตราตาย (ครั้ง/10 นาที)", get: (p) => p.deathRate, fmt: (v) => v.toFixed(1), diff: num(1), better: "down" },
  { label: "ทีมไฟต์", get: (p) => p.kp, fmt: pct, diff: points, better: "up" },
  { label: "ส่วนแบ่งการตายในทีม", get: (p) => p.deathShare, fmt: pct, diff: points, better: "down" },
  { label: "ส่วนแบ่งทองในทีม", get: (p) => p.goldShare, fmt: pct, diff: points, better: null },
  { label: "คะแนนเฉลี่ย", get: (p) => p.avgRating, fmt: (v) => v.toFixed(1), diff: num(1), better: "up" },
  {
    label: "ความยาวเกมเฉลี่ย",
    get: (p) => p.avgDurationSec,
    fmt: mmss,
    diff: (d) => {
      const v = Math.round(d);
      return { value: v, text: signed(v, mmss(v)) };
    },
    better: null,
  },
];

const PHASES: Record<GamePhase, { label: string; range: string }> = {
  early: { label: "ต้นเกม", range: "จบก่อน 10 นาที" },
  mid: { label: "กลางเกม", range: "จบใน 10–20 นาที" },
  late: { label: "เลทเกม", range: "20 นาทีขึ้นไป" },
};

function Block({ title, caption, note, children }: { title: string; caption?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-card border border-border bg-bg-surface p-3">
      <div>
        <h3 className="font-display text-sm font-semibold">{title}</h3>
        {caption && <p className="text-[11px] text-text-faint">{caption}</p>}
      </div>
      {children}
      {note && <p className="text-[11px] leading-relaxed text-text-faint">{note}</p>}
    </div>
  );
}

function WinLossBlock({ filtered }: { filtered: MatchRecord[] }) {
  const split = winLossSplit(filtered);
  const wins = filtered.filter((m) => m.result === "victory").length;
  const note = "ค่าที่วัดได้จากสกอร์บอร์ด ช่วยดูว่าเกมที่แพ้ต่างจากเกมที่ชนะตรงไหน ไม่ได้บอกว่าอะไรเป็นสาเหตุ · ส่วนแบ่งในทีม = ของคุณ ÷ รวมทั้งทีม ใช้เฉพาะแมตช์ที่มีข้อมูลทีมครบ 5 คน (ถ้าเท่ากันทุกคน = 20%)";
  return (
    <Block title="ชนะกับแพ้ ต่างกันตรงไหน" caption="ค่าเฉลี่ยของเกมที่ชนะ เทียบกับเกมที่แพ้" note={split ? note : undefined}>
      {!split ? (
        <p className="text-sm text-text-muted">
          ต้องมีเกมชนะและเกมแพ้อย่างละอย่างน้อย {MIN_GAMES_FOR_INSIGHTS} เกม (ตอนนี้ชนะ {wins} แพ้ {filtered.length - wins})
        </p>
      ) : (
        <div className="text-xs tabular-nums">
          <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-2 pb-1 text-[11px] text-text-faint">
            <span />
            <span className="text-win">ชนะ ({split.wins.games})</span>
            <span className="text-loss">แพ้ ({split.losses.games})</span>
            <span>แพ้ เทียบชนะ</span>
          </div>
          {SPLIT_ROWS.map((row) => {
            const w = row.get(split.wins);
            const l = row.get(split.losses);
            const d = w !== null && l !== null ? row.diff(l - w) : null;
            const good = !d || d.value === 0 || row.better === null ? null : (d.value > 0) === (row.better === "up");
            return (
              <div key={row.label} className="grid grid-cols-[1.5fr_1fr_1fr_1fr] items-center gap-2 border-t border-border py-1.5">
                <span className="text-text-muted">{row.label}</span>
                <span>{w === null ? "—" : row.fmt(w)}</span>
                <span>{l === null ? "—" : row.fmt(l)}</span>
                <span className={cn("whitespace-nowrap", good === null ? "text-text-faint" : good ? "text-win" : "text-loss")}>{d ? d.text : "—"}</span>
              </div>
            );
          })}
        </div>
      )}
    </Block>
  );
}

function PhaseBlock({ filtered }: { filtered: MatchRecord[] }) {
  const { lines, unknown } = byEndPhase(filtered);
  return (
    <Block
      title="ผลตามช่วงที่เกมจบ"
      caption="ต้นเกม 0–10 · กลางเกม 10–20 · เลทเกม 20 นาทีขึ้นไป"
      note={
        <>
          จัดกลุ่มตามความยาวเกมที่บันทึกบนสกอร์บอร์ดเท่านั้น ไม่ใช่เหตุการณ์ที่เกิดในแต่ละช่วง (สกอร์บอร์ดไม่มีข้อมูลรายนาที)
          {` · อัตราชนะแสดงเมื่อมีอย่างน้อย ${MIN_GAMES_FOR_INSIGHTS} เกม`}
          {unknown > 0 ? ` · ไม่ทราบความยาวเกม ${unknown} เกม (ไม่นับ)` : ""}
        </>
      }
    >
      <div className="text-xs tabular-nums">
        <div className="grid grid-cols-[1.6fr_0.7fr_1fr_1fr_0.8fr] gap-2 pb-1 text-[11px] text-text-faint">
          <span />
          <span>เกม</span>
          <span>ชนะ–แพ้</span>
          <span>อัตราชนะ</span>
          <span>KDA</span>
        </div>
        {lines.map((l) => (
          <div key={l.phase} className="grid grid-cols-[1.6fr_0.7fr_1fr_1fr_0.8fr] items-center gap-2 border-t border-border py-1.5">
            <span className="min-w-0">
              <span className="block font-medium text-text">{PHASES[l.phase].label}</span>
              <span className="block text-[10px] text-text-faint">{PHASES[l.phase].range}</span>
            </span>
            <span>{l.games}</span>
            <span>
              {l.games > 0 ? (
                <>
                  <span className="text-win">{l.wins}</span>–<span className="text-loss">{l.games - l.wins}</span>
                </>
              ) : (
                "—"
              )}
            </span>
            <span className="space-y-1">
              <span className="block font-medium">{l.winRate === null ? "—" : pct(l.winRate)}</span>
              {l.winRate !== null && (
                <span className="block h-1 overflow-hidden rounded-full bg-bg-raised" aria-hidden="true">
                  <span className="block h-full rounded-full bg-accent" style={{ width: pct(l.winRate) }} />
                </span>
              )}
            </span>
            <span>{l.kda === null ? "—" : l.kda.toFixed(1)}</span>
          </div>
        ))}
      </div>
    </Block>
  );
}

function FollowUpLine({ label, f }: { label: string; f: FollowUp }) {
  return (
    <p className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
      <span className="text-text-muted">{label}</span>
      {f.games >= MIN_COMPARE_GAMES ? (
        <span>
          <span className="font-medium">{pct(f.wins / f.games)}</span>
          <span className="text-text-faint"> · ชนะ {f.wins}/{f.games}</span>
        </span>
      ) : (
        <span className="text-text-faint">มี {f.games} เกม (ต้องมี {MIN_COMPARE_GAMES})</span>
      )}
    </p>
  );
}

function FormBlock({ sequence, heroFiltered }: { sequence: MatchRecord[]; heroFiltered: boolean }) {
  const form = formReport(sequence);
  if (!form) return null;
  const label = (r: MatchRecord["result"]) => (r === "victory" ? "ชนะ" : "แพ้");
  return (
    <Block
      title="ฟอร์มและเกมที่เล่นต่อกัน"
      caption={`${form.games} เกมในช่วงเวลาที่เลือก${heroFiltered ? " · ทุกฮีโร่" : ""}`}
      note={`เกมที่เล่นต่อกัน = เริ่มภายใน ${SESSION_GAP_MIN} นาทีหลังเกมก่อนหน้า (ตามเวลาบนสกอร์บอร์ด)${heroFiltered ? " · ส่วนนี้ไม่ใช้ตัวกรองฮีโร่ เพราะต้องดูลำดับเกมที่เล่นจริง" : ""}`}
    >
      <div>
        <p className="text-[11px] text-text-faint">ผล {form.recent.length} เกมล่าสุด (เก่า → ใหม่)</p>
        <ol aria-label={`ผล ${form.recent.length} เกมล่าสุด จากเก่าไปใหม่: ${form.recent.map(label).join(" ")}`} className="mt-1 flex flex-wrap gap-1">
          {form.recent.map((r, i) => (
            <li
              key={i}
              aria-hidden="true"
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded text-[10px] font-semibold",
                r === "victory" ? "bg-win/15 text-win" : "bg-loss/15 text-loss"
              )}
            >
              {r === "victory" ? "W" : "L"}
            </li>
          ))}
        </ol>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
        <div className="rounded-lg bg-bg-raised/60 p-2">
          <p className="text-[11px] text-text-faint">ตอนนี้</p>
          <p className={cn("font-medium", form.current.result === "victory" ? "text-win" : "text-loss")}>
            {label(form.current.result)}ติด {form.current.length}
          </p>
        </div>
        <div className="rounded-lg bg-bg-raised/60 p-2">
          <p className="text-[11px] text-text-faint">ชนะติดสูงสุด</p>
          <p className="font-medium">{form.longestWin}</p>
        </div>
        <div className="rounded-lg bg-bg-raised/60 p-2">
          <p className="text-[11px] text-text-faint">แพ้ติดสูงสุด</p>
          <p className="font-medium">{form.longestLoss}</p>
        </div>
      </div>
      <div className="space-y-1 border-t border-border pt-2">
        <p className="text-[11px] text-text-faint">อัตราชนะของเกมที่เล่นต่อทันที</p>
        <FollowUpLine label="หลังเกมที่ชนะ" f={form.afterWin} />
        <FollowUpLine label="หลังเกมที่แพ้" f={form.afterLoss} />
      </div>
    </Block>
  );
}

function OpponentRow({ o, hero, icon, counter }: { o: OpponentLine; hero?: HeroSummary; icon?: string; counter?: boolean }) {
  const name = hero?.nameTh ?? o.heroName;
  const face = <HeroIcon icon={icon ?? hero?.icon} name={name} decorative className="h-8 w-8 rounded text-[10px]" />;
  return (
    <li className="flex items-center gap-2 text-xs tabular-nums">
      {hero ? (
        <Link to={`/heroes/${hero.slug}`} aria-label={`ดูฮีโร่ ${name}`} className="shrink-0 rounded focus-visible:ring-2 focus-visible:ring-accent">
          {face}
        </Link>
      ) : (
        face
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-text">{name}</span>
        <span className="block text-[11px] text-text-faint">
          ชนะ {o.wins}/{o.games} · {pct(o.winRate)}
        </span>
      </span>
      {counter && hero && (
        <Link
          to={`/counter-pick?hero=${encodeURIComponent(hero.slug)}`}
          className="flex min-h-9 shrink-0 items-center rounded-lg border border-border px-2.5 text-[11px] text-text-muted hover:border-accent/50 hover:text-text"
        >
          ดู Counter
        </Link>
      )}
    </li>
  );
}

function OpponentBlock({ filtered, heroById, iconById }: { filtered: MatchRecord[]; heroById?: Map<string, HeroSummary>; iconById: Map<string, string> }) {
  const h = opponentHighlights(filtered);
  const none = h.tough.length === 0 && h.easy.length === 0;
  const mostName = h.mostFaced ? (heroById?.get(h.mostFaced.heroId)?.nameTh ?? h.mostFaced.heroName) : null;
  const list = (rows: OpponentLine[], counter: boolean) => (
    <ul className="space-y-2">
      {rows.map((o) => (
        <OpponentRow key={o.heroId} o={o} hero={heroById?.get(o.heroId)} icon={iconById.get(o.heroId)} counter={counter} />
      ))}
    </ul>
  );
  return (
    <Block
      title="ฮีโร่ฝั่งตรงข้าม"
      caption={`เทียบกับอัตราชนะรวม ${pct(h.overall)} (${filtered.length} เกม)`}
      note={`นับเมื่อฮีโร่นั้นอยู่ฝั่งตรงข้ามในแมตช์ ไม่ได้ระบุว่าเจอกันในเลนเดียวกัน ใช้เฉพาะฮีโร่ที่จับคู่ Game Data ได้และเจออย่างน้อย ${MIN_HERO_GAMES} เกม ไม่ใช่หลักฐานเชิงเหตุและผล`}
    >
      {none ? (
        <p className="text-sm text-text-muted">
          ยังไม่มีฮีโร่ฝั่งตรงข้ามที่เจอครบ {MIN_HERO_GAMES} เกม
          {h.mostFaced && mostName ? ` · เจอบ่อยสุด ${mostName} ${h.mostFaced.games} เกม` : ""}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-loss">เจอแล้วแพ้บ่อย</p>
            {h.tough.length ? list(h.tough, true) : <p className="text-xs text-text-faint">ไม่มีฮีโร่ที่อัตราชนะต่ำกว่าค่ารวม</p>}
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-win">เจอแล้วชนะบ่อย</p>
            {h.easy.length ? list(h.easy, false) : <p className="text-xs text-text-faint">ไม่มีฮีโร่ที่อัตราชนะสูงกว่าค่ารวม</p>}
          </div>
        </div>
      )}
    </Block>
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
  heroFiltered,
}: {
  filtered: MatchRecord[];
  sequence: MatchRecord[];
  heroById?: Map<string, HeroSummary>;
  iconById: Map<string, string>;
  heroFiltered: boolean;
}) {
  return (
    <section aria-labelledby="coach-heading" className="space-y-3">
      <div>
        <h2 id="coach-heading" className="font-display text-base font-semibold">มุมมองโค้ช</h2>
        <p className="text-xs text-text-muted">สรุปจากสกอร์บอร์ดที่บันทึก: เกมชนะกับเกมแพ้ต่างกันตรงไหน เกมสั้นหรือยาว ฟอร์มต่อเนื่อง และฮีโร่ฝั่งตรงข้าม</p>
      </div>
      {filtered.length < MIN_GAMES_FOR_INSIGHTS ? (
        <p className="text-sm text-text-muted">
          ต้องมีอย่างน้อย {MIN_GAMES_FOR_INSIGHTS} แมตช์ในเงื่อนไขที่เลือก (ตอนนี้ {filtered.length}) ยิ่งบันทึกมาก ภาพรวมยิ่งชัด
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <WinLossBlock filtered={filtered} />
          <PhaseBlock filtered={filtered} />
          <FormBlock sequence={sequence} heroFiltered={heroFiltered} />
          <OpponentBlock filtered={filtered} heroById={heroById} iconById={iconById} />
        </div>
      )}
      <p className="text-[11px] text-text-faint">
        * คำนวณในเครื่องจากแมตช์ที่โหลดไว้แล้ว ไม่ใช้ AI ไม่โหลดข้อมูลเพิ่ม และไม่ใช่ข้อมูลทางการของเกม
      </p>
    </section>
  );
}
