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
const PATH_COLOR: Record<PathColor, string> = { rift: COLORS.rift, loss: COLORS.loss, accent: COLORS.accent, win: COLORS.win, text: COLORS.text };
const MAP_SCALE = MAP_W / 1000;

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.beginPath();
  ctx.moveTo(2, 12);
  ctx.bezierCurveTo(4.8, 7.5, 8, 5, 12, 5);
  ctx.bezierCurveTo(16, 5, 19.2, 7.5, 22, 12);
  ctx.bezierCurveTo(19.2, 16.5, 16, 19, 12, 19);
  ctx.bezierCurveTo(8, 19, 4.8, 16.5, 2, 12);
  ctx.strokeStyle = COLORS.text;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12, 12, 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMapPin(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 28, size / 28);
  ctx.beginPath();
  ctx.moveTo(14, 26);
  ctx.bezierCurveTo(12, 23, 4, 15, 4, 11);
  ctx.arc(14, 11, 10, Math.PI, 0, false);
  ctx.bezierCurveTo(24, 15, 16, 23, 14, 26);
  ctx.closePath();
  ctx.fillStyle = COLORS.text;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(14, 11, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.bg;
  ctx.fill();
  ctx.restore();
}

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
    if (map) ctx.drawImage(map, PAD, HEADER_H, MAP_W, MAP_H);
    else {
      ctx.fillStyle = COLORS.surface;
      ctx.fillRect(PAD, HEADER_H, MAP_W, MAP_H);
      text(ctx, "Map image unavailable", W / 2, HEADER_H + MAP_H / 2, { font: font(600, 28), color: COLORS.faint, align: "center", baseline: "middle" });
    }

    const xy = (point: { x: number; y: number }) => ({ x: PAD + point.x * MAP_W, y: HEADER_H + point.y * MAP_H });

    // Movement paths use the same palette and 5-unit SVG stroke as the live planner.
    for (const path of data.step.paths) {
      if (path.points.length < 2) continue;
      const color = PATH_COLOR[path.color ?? "rift"];
      ctx.beginPath();
      path.points.forEach((point, index) => {
        const p = xy(point);
        if (index === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 5 * MAP_SCALE;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      const barbs = path.arrow ? arrowBarbs(path.points) : null;
      const end = path.points[path.points.length - 1];
      if (barbs && end) {
        const a = xy(barbs[0]), tip = xy(end), b = xy(barbs[1]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // Match the live SVG: dashed translucent zones, solid objective pins and distinct Eye / Map Pin glyphs.
    for (const mark of data.step.marks) {
      const p = xy(mark);
      const radius = mark.radius * MAP_W;
      const isZone = mark.kind === "zone";
      const isEye = mark.label === "Eye";
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isZone ? "rgba(232,163,61,0.08)" : COLORS.accent;
      ctx.fill();
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 3 * MAP_SCALE;
      ctx.setLineDash(isZone ? [9 * MAP_SCALE, 7 * MAP_SCALE] : []);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!isZone) {
        if (isEye) drawEye(ctx, p.x - 12 * MAP_SCALE, p.y - 18 * MAP_SCALE, 24 * MAP_SCALE);
        else drawMapPin(ctx, p.x - 14 * MAP_SCALE, p.y - 20 * MAP_SCALE, 28 * MAP_SCALE);
      }
      if (!isEye) text(ctx, mark.label, p.x, p.y + radius + 18 * MAP_SCALE, {
        font: font(400, 16 * MAP_SCALE),
        color: COLORS.text,
        align: "center",
      });
    }

    for (const { marker, hero } of data.heroes) {
      const p = xy(marker);
      const radius = 30 * MAP_SCALE;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = TEAM_COLOR[marker.team];
      ctx.fill();
      ctx.lineWidth = 3 * MAP_SCALE;
      ctx.strokeStyle = COLORS.text;
      ctx.stroke();
      drawHeroIcon(ctx, images, hero, p.x - 25 * MAP_SCALE, p.y - 25 * MAP_SCALE, 50 * MAP_SCALE, 25 * MAP_SCALE);
      ctx.lineWidth = 3 * MAP_SCALE;
      ctx.strokeStyle = COLORS.bg;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = font(700, 17 * MAP_SCALE, "display");
      ctx.strokeText(hero.name, p.x, p.y + 48 * MAP_SCALE, 180 * MAP_SCALE);
      ctx.fillStyle = COLORS.text;
      ctx.fillText(hero.name, p.x, p.y + 48 * MAP_SCALE, 180 * MAP_SCALE);
    }

    ctx.fillStyle = COLORS.border;
    ctx.fillRect(PAD, HEIGHT - FOOTER_H + 1, MAP_W, 1.5);
    text(ctx, `${SITE_LABEL} · ${SITE_URL}`, PAD, HEIGHT - 24, { font: font(600, 18, "display"), color: COLORS.text });
    text(ctx, "Community tactical plan · Not official game content", W - PAD, HEIGHT - 24, { font: font(400, 15), color: COLORS.faint, align: "right" });
  },
};
