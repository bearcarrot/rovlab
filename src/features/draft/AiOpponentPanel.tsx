import { useRef, useState } from "react";
import { Bot, ShieldBan } from "lucide-react";
import { HeroIcon } from "@/components/HeroIcon";
import { Switch } from "@/features/community/Switch";
import { useToast } from "@/components/ui/toast";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useRank } from "@/lib/rank";
import { heroLanes } from "@/lib/heroPositions";
import type { HeroSummary } from "@/types/hero";
import { indexRelations, recommendPicks } from "./analyzeTeam";
import { decide } from "./ai";
import { aiMinMatches, countFutureRestricted } from "./aiPlan";
import { useAiOpponent } from "./useAiOpponent";
import type { CurrentTurn } from "./competitive";
import { getAvailableHeroes, isGlobalRuleActive, type TeamKey } from "./series";
import type { DraftSessionApi } from "./useDraftSession";

type RecCtx = NonNullable<Parameters<typeof recommendPicks>[2]>;

interface Props {
  /** The competitive (turn order) mode switch: the AI only plays when it is on, so it follows the real 1-2-2-1 sequence. */
  compOn: boolean;
  first: TeamKey;
  turn: CurrentTurn | null;
  ds: DraftSessionApi;
  heroes: HeroSummary[];
  bySlug: Map<string, HeroSummary>;
  relations: RecCtx["relations"];
  kits: RecCtx["kits"];
  forfeited: { mine: number; enemy: number } | undefined;
  /** Page `epoch`: changes when a draft is started/loaded. */
  epoch: number;
  suggestBanTurn: { phase: 1 | 3 } | null;
}

/** การเคลื่อนไหวล่าสุดของ AI + เหตุผล (ข้อความจาก decide().reason) — ผูกกับ epoch เพื่อไม่ให้ค้างข้ามดราฟต์ */
interface LastMove {
  epoch: number;
  kind: "ban" | "pick";
  hero: string;
  reason: string;
}

/**
 * Toggle + status for the AI-controlled enemy team. Everything it uses is already loaded by the page (heroes with the
 * selected rank bucket's stats, draft relations, kits): no extra requests. The decision runs once per AI turn.
 */
export function AiOpponentPanel(props: Props) {
  const { compOn, first, turn, ds, bySlug, forfeited, epoch, suggestBanTurn } = props;
  const [aiOn, setAiOn] = usePersistedState<boolean>("rovlab:draft:ai-opponent", false);
  const rank = useRank();
  const toast = useToast();
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const [banSuggestions, setBanSuggestions] = useState<{ epoch: number; phase: 1 | 3; key: string; rows: NonNullable<NonNullable<ReturnType<typeof decide>>["alternatives"]> } | null>(null);
  // true = AI หา hero ไม่ได้ในตาล่าสุด → แสดงปุ่มลองใหม่ (ล้างเมื่อ AI ตัดสินใจสำเร็จ)
  const [failed, setFailed] = useState(false);
  // the hook calls act() from a timer: always read the newest props / rank, never a render-time closure
  const latest = useRef(props);
  latest.current = props;
  const rankRef = useRef(rank);
  rankRef.current = rank;
  const currentDraftKey = [ds.game.mine.bans.join(","), ds.game.enemy.bans.join(","), ds.game.mine.picks.join(","), ds.game.enemy.picks.join(",")].join("|");

  const suggestBans = () => {
    const p = latest.current;
    const target = p.suggestBanTurn;
    if (!target) return;
    const s = p.ds;
    const game = s.game;
    const slots = (team: TeamKey) => game[team].picks.map((slug) => (slug ? p.bySlug.get(slug) ?? null : null));
    const pool = { heroes: p.heroes, series: s.series, gameNumber: s.gameNumber };
    const rel = indexRelations(p.relations);
    const d = decide(
      {
        kind: "ban", phase: target.phase,
        me: slots("enemy"), foe: slots("mine"),
        pool: getAvailableHeroes({ ...pool, team: "enemy" }),
        foePool: getAvailableHeroes({ ...pool, team: "mine" }),
        foeBans: game.mine.bans.map((slug) => p.bySlug.get(slug)).filter((h): h is HeroSummary => !!h),
        minMatches: aiMinMatches(rankRef.current), banAlternatives: 3,
      },
      {
        recommend: (team, candidates, ctx) => recommendPicks(team, candidates, {
          enemyTeam: ctx.enemyTeam, relations: p.relations, kits: p.kits, limit: ctx.limit, opponentPool: ctx.opponentPool,
        }),
        lanesOf: heroLanes,
        counterLevel: (victim, counter) => rel.counterOf.get(`${victim.id}>${counter.id}`)?.strength ?? null,
        hasSynergy: (a, b) => rel.synergy.has(`${a.id}|${b.id}`),
      }
    );
    if (!d?.alternatives?.length) {
      setBanSuggestions(null);
      toast.error("ยังไม่มีฮีโร่ที่แนะนำให้แบน");
      return;
    }
    setBanSuggestions({ epoch: p.epoch, phase: target.phase, key: [game.mine.bans.join(","), game.enemy.bans.join(","), game.mine.picks.join(","), game.enemy.picks.join(",")].join("|"), rows: d.alternatives });
  };

  const applyBanSuggestion = (slug: string) => {
    const p = latest.current;
    if (!p.suggestBanTurn) return;
    const legal = getAvailableHeroes({ heroes: p.heroes, series: p.ds.series, gameNumber: p.ds.gameNumber, team: "mine" });
    if (!legal.some((h) => h.slug === slug)) return;
    p.ds.addBan("mine", slug);
    setBanSuggestions(null);
  };

  const act = () => {
    const p = latest.current;
    const t = p.turn;
    if (!t || t.team !== "enemy") return; // legal opponent turns only
    const s = p.ds;
    const game = s.game;
    const slots = (team: TeamKey) => game[team].picks.map((slug) => (slug ? p.bySlug.get(slug) ?? null : null));
    const pool = { heroes: p.heroes, series: s.series, gameNumber: s.gameNumber };
    // cached per relations object: the same index recommendPicks uses, so counter direction (victim > counter) is identical
    const rel = indexRelations(p.relations);
    const foeBans = game.mine.bans.map((slug) => p.bySlug.get(slug)).filter((h): h is HeroSummary => !!h);
    const d = decide(
      {
        kind: t.kind,
        phase: t.phase,
        me: slots("enemy"),
        foe: slots("mine"),
        pool: getAvailableHeroes({ ...pool, team: "enemy" }),
        foePool: getAvailableHeroes({ ...pool, team: "mine" }),
        foeBans,
        // Game 7: normal = no restriction, global = restricted like the other games, ultimate = no behaviour implemented (same as normal)
        futureRestricted: countFutureRestricted((g) => isGlobalRuleActive(s.series, g), s.gameNumber, s.series.games.length),
        minMatches: aiMinMatches(rankRef.current),
        // more picks left in this step (e.g. 2 of 2): the user cannot pick before our next pick, so denying a contested hero gains nothing.
        // Otherwise the default (the user picks next) applies. Same field for Rank and Competitive turns (left = picks this team still makes in the step).
        ...(t.kind === "pick" && t.left > 1 ? { foePicksBeforeMe: 0 } : {}),
      },
      {
        recommend: (team, candidates, ctx) =>
          recommendPicks(team, candidates, {
            enemyTeam: ctx.enemyTeam,
            relations: p.relations,
            kits: p.kits,
            limit: ctx.limit,
            opponentPool: ctx.opponentPool,
          }),
        lanesOf: heroLanes,
        counterLevel: (victim, counter) => rel.counterOf.get(`${victim.id}>${counter.id}`)?.strength ?? null,
        hasSynergy: (a, b) => rel.synergy.has(`${a.id}|${b.id}`),
      }
    );
    if (!d) {
      setFailed(true);
      toast.error("AI เลือกไม่ได้ ลองเลือกแทนทีมศัตรูเอง");
      return;
    }
    setFailed(false);
    // แสดงเหตุผลของ AI (มีอยู่แล้วใน decision ไม่มีการเรียกเพิ่ม)
    setLastMove({ epoch: p.epoch, kind: d.kind, hero: p.bySlug.get(d.slug)?.nameTh ?? d.slug, reason: d.reason });
    if (t.kind === "ban") {
      if (!game.enemy.bans.includes(d.slug)) s.addBan("enemy", d.slug);
      return;
    }
    const idx = game.enemy.picks.findIndex((x) => x === null);
    if (idx >= 0) s.setPick("enemy", idx, d.slug);
  };

  const { thinking, waiting, resume } = useAiOpponent({
    on: aiOn && compOn,
    gameNumber: ds.gameNumber,
    game: ds.game,
    first,
    forfeited,
    turn,
    resetKey: epoch,
    act,
  });

  const move = lastMove && lastMove.epoch === epoch ? lastMove : null;
  const btn = "min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-text-muted hover:text-text";

  return (
    <div className="space-y-2 rounded-card border border-border bg-bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Switch checked={aiOn} onChange={setAiOn} label="AI คุมทีมศัตรู" />
        {suggestBanTurn && (
          <button type="button" onClick={suggestBans} className={btn}>
            <ShieldBan className="mr-1.5 inline h-4 w-4" /> แนะนำ Ban
          </button>
        )}
        {aiOn && compOn && thinking && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-text-muted">
            <Bot className="h-4 w-4 animate-pulse text-accent" />
            AI กำลังคิด…
          </p>
        )}
        {aiOn && compOn && waiting && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="text-text-muted">AI หยุดรอหลังย้อนกลับ</p>
            <button type="button" onClick={resume} className={btn}>
              ให้ AI เล่นตานี้
            </button>
          </div>
        )}
        {aiOn && compOn && failed && !thinking && (
          <button type="button" onClick={act} className={btn}>
            ให้ AI ลองใหม่
          </button>
        )}
      </div>
      {banSuggestions?.epoch === epoch && banSuggestions.key === currentDraftKey && suggestBanTurn && (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">ฮีโร่ที่แนะนำให้แบน</p>
            <span className="text-xs text-text-faint">คำนวณจากข้อมูลที่โหลดอยู่</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {banSuggestions.rows.map((row, index) => {
              const hero = bySlug.get(row.slug);
              if (!hero) return null;
              return (
                <button key={row.slug} type="button" onClick={() => applyBanSuggestion(row.slug)}
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-bg p-2 text-left hover:border-accent/50">
                  <HeroIcon icon={hero.icon} name={hero.nameTh} className="h-10 w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{index + 1}. {hero.nameTh}</span>
                    <span className="mt-0.5 block text-xs text-text-muted">{row.reason}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {aiOn && compOn && move && (
        <p role="status" className="text-sm text-text-muted">
          <span className="font-medium text-text">
            AI {move.kind === "ban" ? "แบน" : "เลือก"} {move.hero}
          </span>
          {move.reason ? `: ${move.reason}` : ""}
        </p>
      )}
      {aiOn && !compOn && (
        <p className="text-sm text-text-muted">เปิด “จับเวลาการแข่งขัน” ก่อน AI จึงจะเล่นตามลำดับ Ban/Pick จริง</p>
      )}
      {aiOn && compOn && (
        <p className="text-xs text-text-faint">ประเมินเบื้องต้นจากสถิติและข้อมูลในระบบ ไม่ใช่ข้อมูลจากเกมโดยตรง</p>
      )}
    </div>
  );
}
