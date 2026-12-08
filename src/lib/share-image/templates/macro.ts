import { arrowBarbs } from "../../../features/macro/path.ts";
import { MAP_ASPECT_FALLBACK, MAP_URL } from "../../../features/macro/coords.ts";
import type { PathColor, Step } from "../../../features/macro/scenario.ts";
import { drawBackground, drawHeroIcon, font, text } from "../draw.ts";
import { drawLogo } from "../logo.ts";
import { COLORS, SITE_LABEL, SITE_URL } from "../theme.ts";
import type { ImageTemplate, ShareHero } from "../types.ts";

export interface MacroImageData {
  scenarioName: string;
  step: Step;
  heroes: { marker: Step["heroes"][number]; hero: ShareHero }[];
}

const W = 1600;
const PAD = 40;
const HEADER_H = 116;
const MAP_W = W - PAD * 2;
const MAP_H = MAP_W / MAP_ASPECT_FALLBACK;
const FOOTER_H = 74;
const HEIGHT = HEADER_H + MAP_H + FOOTER_H;
const TEAM_COLOR = { blue: "#4C8DFF", red: "#E5484D" } as const;
// Canvas cannot read the page's CSS tokens, so the picker palette repeats them from theme.ts (same as the team colors above).
const PATH_COLOR: Record<PathColor, string> = { rift: COLORS.rift, loss: COLORS.loss, accent: COLORS.accent, win: COLORS.win, text: COLORS.text };

export const macroTemplate: ImageTemplate<MacroImageData> = {
  id: "macro-planner",
  width: W,
  height: HEIGHT,
  heightFor: () => HEIGHT,
  collectImageUrls: (data) => [MAP_URL, ...data.heroes.map(({ hero }) => hero.icon).filter(Boolean)],
  draw({ ctx, images }, data) {
    drawBackground(ctx, W, HEIGHT, true);
    drawLogo(ctx, images, PAD, 18, 54);
    text(ctx, "MACRO PLANNER", 170, 47, { font: font(700, 25, "display"), color: COLORS.text });
    text(ctx, data.scenarioName, 170, 82, { font: font(500, 20), color: COLORS.muted, maxWidth: W - PAD * 2 - 180 });
    text(ctx, `STEP ${data.step.name}`, W - PAD, 82, { font: font(700, 20, "display"), color: COLORS.accent, align: "right" });

    const map = images.get(MAP_URL);
    if (map) {
      ctx.drawImage(map, PAD, HEADER_H, MAP_W, MAP_H);
    } else {
      ctx.fillStyle = COLORS.surface;
      ctx.fillRect(PAD, HEADER_H, MAP_W, MAP_H);
      text(ctx, "Map image unavailable", W / 2, HEADER_H + MAP_H / 2, { font: font(600, 28), color: COLORS.faint, align: "center", baseline: "middle" });
    }

    const xy = (p: { x: number; y: number }) => ({ x: PAD + p.x * MAP_W, y: HEADER_H + p.y * MAP_H });
    for (const path of data.step.paths) {
      if (path.points.length < 2) continue;
      const color = path.color ? PATH_COLOR[path.color] : path.side === "red" ? TEAM_COLOR.red : path.side === "blue" ? TEAM_COLOR.blue : COLORS.accent;
      ctx.beginPath();
      path.points.forEach((point, i) => {
        const p = xy(point);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = color; ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
      const barbs = path.arrow ? arrowBarbs(path.points) : null;
      const end = path.points[path.points.length - 1];
      if (barbs && end) {
        const a = xy(barbs[0]), tip = xy(end), b = xy(barbs[1]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }

    for (const mark of data.step.marks) {
      const p = xy(mark);
      const radius = mark.radius * MAP_W;
      ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = mark.kind === "zone" ? "rgba(232,163,61,0.18)" : "#E8A33D";
      ctx.fill(); ctx.strokeStyle = "#E8A33D"; ctx.lineWidth = 5; ctx.stroke();
      if (mark.label) text(ctx, mark.label, p.x, p.y + radius + 28, { font: font(600, 22), color: "#FFFFFF", align: "center", maxWidth: 240 });
    }

    for (const { marker, hero } of data.heroes) {
      const p = xy(marker);
      const color = TEAM_COLOR[marker.team];
      ctx.beginPath(); ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = "#FFFFFF"; ctx.stroke();
      drawHeroIcon(ctx, images, hero, p.x - 27, p.y - 27, 54, 14);
      text(ctx, hero.name, p.x, p.y + 54, { font: font(700, 20, "display"), color: "#FFFFFF", align: "center", maxWidth: 180 });
    }

    ctx.fillStyle = COLORS.border; ctx.fillRect(PAD, HEIGHT - FOOTER_H + 1, MAP_W, 1.5);
    text(ctx, `${SITE_LABEL} · ${SITE_URL}`, PAD, HEIGHT - 24, { font: font(600, 18, "display"), color: COLORS.text });
    text(ctx, "Community tactical plan · Not official game content", W - PAD, HEIGHT - 24, { font: font(400, 15), color: COLORS.faint, align: "right" });
  },
};
