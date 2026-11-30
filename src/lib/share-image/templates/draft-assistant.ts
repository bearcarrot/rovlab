import { drawBackground, drawEmptySlot, drawHeroIcon, drawStars, fillRound, font, text, wrapLines } from "../draw";
import { drawLogo } from "../logo";
import { COLORS, CREDIT_TH, DISCLAIMER_TH, SITE_LABEL, SITE_URL } from "../theme";
import type { ImageTemplate, ShareHero } from "../types";
import { DRAFT_SHARE_HEIGHT, DRAFT_SHARE_WIDTH, draftShareHeight } from "./draftLayout";
import { t as tr } from "@/i18n";

export interface DraftImageData {
  mine: (ShareHero | null)[];
  enemy: (ShareHero | null)[];
  recs: { hero: ShareHero; stars: number; tags: string[] }[];
  meters: { label: string; value: number; enemyValue: number }[];
  damage: { physical: number; magic: number; enemyPhysical: number; enemyMagic: number };
  winProbability: number | null;
  gaps: { label: string; detail: string }[];
  combos: { heroes: [string, string]; reason: string }[];
  matchups: { winner: string; loser: string; level: string; reason: string; laneTip: string }[];
  bans: { mine: ShareHero[]; enemy: ShareHero[] };
  modeLabel: string;
  contextLabel: string;
  aiCoach?: string | null;
  generatedDate: string;
}

const W = DRAFT_SHARE_WIDTH;
const H = DRAFT_SHARE_HEIGHT;
const PAD = 48;
const GAP = 16;
const LEFT_W = 730;
const RIGHT_X = PAD + LEFT_W + 20;
const RIGHT_W = W - PAD - RIGHT_X;
const TEAM_CARD_W = (LEFT_W - GAP) / 2;
const HEURISTIC_NOTE = "ค่าประเมินจาก Role และข้อมูลในระบบ ไม่ใช่สถิติผลการแข่งขันจริง";
const TAG_TH: Record<string, string> = { firstPick: "First Pick", counter: "ชนะทาง", synergy: "คอมโบ" };

function cleanMarkdown(s: string) {
  return s.replace(/[*#`>_]/g, "").replace(/^\s*[-•]\s*/gm, "• ").trim();
}
function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, value: number, color: string) {
  fillRound(ctx, x, y, w, h, h / 2, COLORS.raised);
  const v = Math.max(0, Math.min(1, value));
  if (v > 0) fillRound(ctx, x, y, Math.max(h, w * v), h, h / 2, color);
}
function drawTeam(ctx: CanvasRenderingContext2D, images: Parameters<typeof drawHeroIcon>[1], label: string, color: string, team: (ShareHero | null)[], x: number, y: number) {
  fillRound(ctx, x, y, TEAM_CARD_W, 194, 16, COLORS.surface, COLORS.border);
  text(ctx, label, x + 18, y + 30, { font: font(700, 22, "display"), color });
  text(ctx, `${team.filter(Boolean).length}/5`, x + TEAM_CARD_W - 18, y + 30, { font: font(500, 16), color: COLORS.muted, align: "right" });
  const slotW = (TEAM_CARD_W - 32) / 5;
  const size = Math.min(54, slotW - 8);
  team.slice(0, 5).forEach((hero, i) => {
    const sx = x + 16 + i * slotW + (slotW - size) / 2;
    const sy = y + 52;
    if (hero) {
      drawHeroIcon(ctx, images, hero, sx, sy, size);
      text(ctx, hero.name, sx + size / 2, sy + size + 22, { font: font(500, 15), color: COLORS.text, align: "center", maxWidth: slotW - 2 });
    } else {
      drawEmptySlot(ctx, sx, sy, size);
      text(ctx, tr("ช่อง {v}", { v: i + 1 }), sx + size / 2, sy + size + 22, { font: font(400, 14), color: COLORS.faint, align: "center" });
    }
  });
}

export const draftAssistantTemplate: ImageTemplate<DraftImageData> = {
  id: "draft-assistant",
  width: W,
  height: H,
  heightFor: (d) => draftShareHeight(d.aiCoach),
  collectImageUrls: (d) => [...d.mine, ...d.enemy, ...d.recs.map((r) => r.hero), ...d.bans.mine, ...d.bans.enemy]
    .filter((h): h is ShareHero => !!h).map((h) => h.icon),
  draw({ ctx, images, height }, d) {
    drawBackground(ctx, W, height);
    drawLogo(ctx, images, PAD, 20, 56);
    text(ctx, "DRAFT ASSISTANT", 176, 58, { font: font(600, 25, "display"), color: COLORS.text });
    text(ctx, d.modeLabel, 176, 88, { font: font(500, 17), color: COLORS.muted });
    text(ctx, d.contextLabel, W - PAD, 58, { font: font(600, 20, "display"), color: COLORS.accent, align: "right" });

    const top = 126;
    drawTeam(ctx, images, tr("ทีมของคุณ"), COLORS.win, d.mine, PAD, top);
    drawTeam(ctx, images, tr("ทีมศัตรู"), COLORS.loss, d.enemy, PAD + TEAM_CARD_W + GAP, top);

    const ax = RIGHT_X, ay = top;
    fillRound(ctx, ax, ay, RIGHT_W, 424, 16, COLORS.surface, COLORS.border);
    text(ctx, "TEAM ANALYSIS", ax + 20, ay + 30, { font: font(700, 22, "display"), color: COLORS.accent });
    text(ctx, d.winProbability !== null ? tr("ประเมินความได้เปรียบทีมคุณ {winProbability}%", { winProbability: d.winProbability }) : tr("เลือกฮีโร่ให้ครบทั้งสองทีมเพื่อประเมินความได้เปรียบ"), ax + RIGHT_W - 20, ay + 30, {
      font: font(d.winProbability !== null ? 600 : 400, 16), color: d.winProbability !== null ? COLORS.text : COLORS.muted, align: "right",
    });

    const damageY = ay + 66;
    text(ctx, tr("สัดส่วนดาเมจ"), ax + 20, damageY, { font: font(600, 16), color: COLORS.text });
    const damageW = RIGHT_W - 150;
    const drawDamage = (label: string, physical: number, magic: number, y: number) => {
      text(ctx, label, ax + 20, y + 10, { font: font(400, 14), color: COLORS.muted });
      const total = physical + magic, pw = total > 0 ? (physical / total) * damageW : damageW / 2;
      fillRound(ctx, ax + 112, y, damageW, 9, 5, COLORS.raised);
      ctx.save(); ctx.beginPath(); ctx.roundRect(ax + 112, y, damageW, 9, 5); ctx.clip();
      // physical red, magic blue (same as TeamMeters)
      ctx.fillStyle = COLORS.loss; ctx.fillRect(ax + 112, y, pw, 9);
      ctx.fillStyle = COLORS.rift; ctx.fillRect(ax + 112 + pw, y, damageW - pw, 9); ctx.restore();
    };
    drawDamage(tr("ทีมคุณ"), d.damage.physical, d.damage.magic, damageY + 10);
    drawDamage(tr("ศัตรู"), d.damage.enemyPhysical, d.damage.enemyMagic, damageY + 31);

    const meterTop = ay + 124, meterStep = 31;
    d.meters.slice(0, 7).forEach((m, i) => {
      const y = meterTop + i * meterStep;
      text(ctx, m.label, ax + 20, y + 10, { font: font(400, 15), color: COLORS.muted });
      const x = ax + 245, w = RIGHT_W - 265;
      bar(ctx, x, y + 1, w, 6, m.value, COLORS.accent);
      bar(ctx, x, y + 11, w, 6, m.enemyValue, COLORS.faint);
    });
    text(ctx, tr("ทีมคุณ"), ax + 20, ay + 354, { font: font(400, 13), color: COLORS.accent });
    text(ctx, tr("ศัตรู"), ax + 90, ay + 354, { font: font(400, 13), color: COLORS.faint });
    text(ctx, tr(HEURISTIC_NOTE), ax + 20, ay + 382, { font: font(400, 13), color: COLORS.faint, maxWidth: RIGHT_W - 40 });
    if (d.gaps.length > 0) {
      text(ctx, tr("ทีมคุณยังขาด: {join}", { join: d.gaps.map((g) => tr(g.label)).join(" · ") }), ax + 20, ay + 410, { font: font(500, 13), color: COLORS.accent, maxWidth: RIGHT_W - 40 });
    } else if (d.mine.some(Boolean)) {
      text(ctx, tr("องค์ประกอบหลักของทีมคุณครบตามเกณฑ์"), ax + 20, ay + 410, { font: font(500, 13), color: COLORS.win, maxWidth: RIGHT_W - 40 });
    }

    const recY = 340;
    fillRound(ctx, PAD, recY, LEFT_W, 196, 16, COLORS.surface, COLORS.border);
    text(ctx, "NEXT PICK RECOMMENDATIONS", PAD + 18, recY + 30, { font: font(700, 20, "display"), color: COLORS.accent });
    if (d.recs.length === 0) text(ctx, tr("ทีมคุณเลือกครบแล้ว หรือยังไม่มีคำแนะนำในตอนนี้"), PAD + 20, recY + 82, { font: font(400, 17), color: COLORS.faint });
    const recW = (LEFT_W - 36) / 5;
    d.recs.slice(0, 5).forEach((r, i) => {
      const x = PAD + 18 + i * recW, size = 52;
      drawHeroIcon(ctx, images, r.hero, x + (recW - size) / 2, recY + 44, size);
      text(ctx, r.hero.name, x + recW / 2, recY + 116, { font: font(600, 15), color: COLORS.text, align: "center", maxWidth: recW - 8 });
      drawStars(ctx, x + recW / 2 - 32, recY + 136, r.stars, 5, 5);
      const tag = r.tags.map((t) => tr(TAG_TH[t] ?? t))[0];
      if (tag) text(ctx, tag, x + recW / 2, recY + 166, { font: font(400, 13), color: COLORS.muted, align: "center", maxWidth: recW - 8 });
    });

    const banY = 550;
    fillRound(ctx, PAD, banY, LEFT_W, 176, 16, COLORS.surface, COLORS.border);
    text(ctx, "CURRENT GAME BANS", PAD + 18, banY + 30, { font: font(700, 20, "display"), color: COLORS.accent });
    const drawBans = (label: string, list: ShareHero[], y: number, color: string) => {
      text(ctx, label, PAD + 20, y + 12, { font: font(500, 15), color });
      if (list.length === 0) { text(ctx, "—", PAD + 150, y + 12, { font: font(400, 16), color: COLORS.faint }); return; }
      list.slice(0, 5).forEach((h, i) => {
        const x = PAD + 150 + i * 104;
        ctx.save();
        ctx.filter = "grayscale(1)";
        drawHeroIcon(ctx, images, h, x, y - 4, 34);
        ctx.restore();
        text(ctx, h.name, x + 42, y + 17, { font: font(400, 14), color: COLORS.muted, maxWidth: 58 });
      });
    };
    drawBans(tr("ทีมคุณ"), d.bans.mine, banY + 68, COLORS.win);
    drawBans(tr("ศัตรู"), d.bans.enemy, banY + 124, COLORS.loss);

    const relY = 570;
    fillRound(ctx, RIGHT_X, relY, RIGHT_W, 176, 16, COLORS.surface, COLORS.border);
    const half = (RIGHT_W - 56) / 2;
    const comboX = RIGHT_X + 18, counterX = RIGHT_X + 38 + half;
    text(ctx, "TEAM COMBOS", comboX, relY + 28, { font: font(700, 17, "display"), color: COLORS.accent });
    text(ctx, "COUNTER MATCHUPS", counterX, relY + 28, { font: font(700, 17, "display"), color: COLORS.accent });
    const drawRelation = (value: string, reason: string, x: number, y: number, width: number) => {
      text(ctx, value, x, y, { font: font(500, 14), color: COLORS.text, maxWidth: width });
      if (reason) wrapLines(ctx, reason, width, 2).forEach((line, i) =>
        text(ctx, line, x, y + 17 + i * 15, { font: font(400, 12), color: COLORS.muted, maxWidth: width })
      );
    };
    d.combos.slice(0, 2).forEach((c, i) => drawRelation(c.heroes.join(" + "), c.reason, comboX, relY + 54 + i * 55, half));
    d.matchups.slice(0, 2).forEach((m, i) => drawRelation(`${m.winner} > ${m.loser} · ${m.level}`, m.reason || m.laneTip, counterX, relY + 54 + i * 55, half));
    if (!d.combos.length) text(ctx, tr("ยังไม่มีคอมโบที่เกิดขึ้น"), comboX, relY + 58, { font: font(400, 13), color: COLORS.faint });
    if (!d.matchups.length) text(ctx, tr("ยังไม่มีข้อมูลชนะทาง"), counterX, relY + 58, { font: font(400, 13), color: COLORS.faint });

    if (d.aiCoach) {
      const y = 756;
      fillRound(ctx, RIGHT_X, y, RIGHT_W, 150, 16, "rgba(232,163,61,0.06)", "rgba(232,163,61,0.35)");
      text(ctx, "COACH AI", RIGHT_X + 18, y + 28, { font: font(700, 18, "display"), color: COLORS.accent });
      wrapLines(ctx, cleanMarkdown(d.aiCoach), RIGHT_W - 36, 4).forEach((line, i) =>
        text(ctx, line, RIGHT_X + 18, y + 56 + i * 21, { font: font(400, 15), color: COLORS.text, maxWidth: RIGHT_W - 36 })
      );
    }

    const footerY = height - 28;
    ctx.fillStyle = COLORS.border; ctx.fillRect(PAD, footerY - 30, W - PAD * 2, 1.5);
    text(ctx, `${SITE_LABEL} · ${SITE_URL}`, PAD, footerY - 8, { font: font(600, 16, "display"), color: COLORS.text });
    text(ctx, `${tr(DISCLAIMER_TH)} · ${tr(CREDIT_TH)} · ${d.generatedDate}`, W - PAD, footerY - 8, {
      font: font(400, 13), color: COLORS.faint, align: "right", maxWidth: W - PAD * 2,
    });
  },
};
