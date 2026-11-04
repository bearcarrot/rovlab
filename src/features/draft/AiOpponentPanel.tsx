import { useRef } from "react";
import { Bot } from "lucide-react";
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
}

/**
 * Toggle + status for the AI-controlled enemy team. Everything it uses is already loaded by the page (heroes with the
 * selected rank bucket's stats, draft relations, kits): no extra requests. The decision runs once per AI turn.
 */
export function AiOpponentPanel(props: Props) {
  const { compOn, first, turn, ds, forfeited, epoch } = props;
  const [aiOn, setAiOn] = usePersistedState<boolean>("rovlab:draft:ai-opponent", false);
  const rank = useRank();
  const toast = useToast();
  // the hook calls act() from a timer: always read the newest props / rank, never a render-time closure
  const latest = useRef(props);
  latest.current = props;
  const rankRef = useRef(rank);
  rankRef.current = rank;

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
      toast.error("AI เลือกไม่ได้ ลองเลือกแทนทีมศัตรูเอง");
      return;
    }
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

  return (
    <div className="space-y-2 rounded-card border border-border bg-bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Switch checked={aiOn} onChange={setAiOn} label="AI คุมทีมศัตรู" />
        {aiOn && compOn && thinking && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-text-muted">
            <Bot className="h-4 w-4 animate-pulse text-accent" />
            AI กำลังคิด…
          </p>
        )}
        {aiOn && compOn && waiting && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="text-text-muted">AI หยุดรอหลังย้อนกลับ</p>
            <button type="button" onClick={resume} className="rounded-lg border border-border px-3 py-1.5 text-text-muted hover:text-text">
              ให้ AI เล่นตานี้
            </button>
          </div>
        )}
      </div>
      {aiOn && !compOn && (
        <p className="text-xs text-text-faint">เปิด “จับเวลาการแข่งขัน” ก่อน AI จึงจะเล่นตามลำดับ Ban/Pick จริง</p>
      )}
      {aiOn && compOn && (
        <p className="text-xs text-text-faint">ประเมินเบื้องต้นจากสถิติและข้อมูลในระบบ ไม่ใช่ข้อมูลจากเกมโดยตรง</p>
      )}
    </div>
  );
}
