import { AlertTriangle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { matchHero, matchHeroInTeam, type Issue, type ScanDraft } from "@/features/matches/scan";
import { ColIcon } from "@/features/matches/ScoreIcons";
import { HeroCombobox } from "@/features/matches/HeroCombobox";
import type { HeroSummary } from "@/types/hero";
import type { MatchOutcome, MeSource, ScanPlayer, TeamSide } from "@/types/match";
import { t } from "@/i18n";

// Review screen: shows what OCR read, lets the user fix any cell, then save. Nothing is saved before the user confirms.
// Field-level problems stay inline here (validation); the outcome of actions (scan/save/delete) is reported with toasts.

// text-base on phones: iOS zooms in on a focused field smaller than 16px (same rule as the shared Input)
const FIELD =
  "w-full rounded-md border border-border bg-bg px-2 py-1.5 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-sm";

function Num({
  value,
  onChange,
  label,
  step = 1,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  step?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={t(label)}
      value={Number.isFinite(value) ? value : ""}
      min={0}
      step={step}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
      className={cn(FIELD, "text-right tabular-nums", className)}
    />
  );
}

const ME_HINT: Record<"name" | "highlight" | "none", string> = {
  name: "หาแถวของคุณจากชื่อในเกม — ตรวจอีกครั้ง",
  highlight: "หาแถวของคุณจากแถบที่สว่างกว่า — ตรวจอีกครั้ง",
  none: "หาแถวของคุณไม่เจอ เลือกเองได้เลย",
};

function TeamTable({
  team,
  draft,
  heroes,
  onPlayer,
  onPickMe,
}: {
  team: TeamSide;
  draft: ScanDraft;
  heroes: HeroSummary[];
  onPlayer: (index: number, patch: Partial<ScanPlayer>) => void;
  onPickMe: (index: number) => void;
}) {
  const rows = draft.players.map((p, i) => ({ p, i })).filter(({ p }) => p.team === team);
  const blue = team === "blue";
  return (
    <div className="space-y-1.5">
      <h3 className={cn("font-display text-sm font-medium", blue ? "text-rift" : "text-loss")}>
        {blue ? t("ทีมฟ้า (ทีมของคุณ)") : t("ทีมแดง")}
      </h3>
      {/* relative: the header icons' sr-only labels are position:absolute; without a positioned box here they escape this
          scroll box and widen the whole page on phones (empty strip on the right in iOS Safari) */}
      <div className="relative overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className={cn("text-left text-[11px]", blue ? "bg-rift/25" : "bg-loss/25")}>
              <th className="px-2 py-1.5 font-medium text-text-muted">{t("ฉัน")}</th>
              <th className="px-2 py-1.5 font-medium text-text-muted">{t("ฮีโร่")}</th>
              <th className="px-1 py-1.5"><ColIcon kind="kills" /></th>
              <th className="px-1 py-1.5"><ColIcon kind="deaths" /></th>
              <th className="px-1 py-1.5"><ColIcon kind="assists" /></th>
              <th className="px-1 py-1.5"><ColIcon kind="gold" /></th>
              <th className="px-1 py-1.5"><ColIcon kind="rating" /></th>
              <th className="px-2 py-1.5 text-center font-medium text-text-muted">MVP</th>
              <th className="px-2 py-1.5 font-medium text-text-muted">{t("ชื่อในรูป")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, i }) => {
              const match = matchHeroInTeam(i, draft.players, heroes);
              const unknown = heroes.length > 0 && p.hero.trim() !== "" && match.kind === "none";
              // Same name for a Mage and a Carry, settled by the teammates' roles (see matchHeroInTeam).
              const autoPicked = match.kind === "found" && matchHero(p.hero, heroes).kind === "ambiguous";
              return (
                <tr key={i} className={cn("border-t border-border", p.isMe && "bg-accent/10")}>
                  <td className="px-2 py-1.5">
                    <input
                      type="radio"
                      name="scan-me"
                      checked={p.isMe}
                      onChange={() => onPickMe(i)}
                      aria-label={t("แถวนี้คือฉัน ({v})", { v: p.hero || t("ผู้เล่น {n}", { n: i + 1 }) })}
                      className="h-4 w-4 accent-accent"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <HeroCombobox
                      ariaLabel={t("ชื่อฮีโร่")}
                      value={p.hero}
                      heroes={heroes}
                      onChange={(hero) => onPlayer(i, { hero })}
                      className={cn(
                        FIELD,
                        "min-w-[9rem]",
                        unknown && "border-loss/60",
                        match.kind === "ambiguous" && "border-accent/60"
                      )}
                    />
                    {unknown && (
                      <p className="mt-0.5 text-[10px] text-loss">
                        {p.isMe ? t("ไม่พบฮีโร่ เลือกจากรายการก่อนบันทึก") : t("ไม่พบฮีโร่นี้ (ยังบันทึกได้)")}
                      </p>
                    )}
                    {match.kind === "ambiguous" && (
                      <p className="mt-0.5 text-[10px] text-accent">{t("ชื่อซ้ำ เลือกจากรายการ ({join})", { join: match.heroes.map((h) => h.name).join(" / ") })}</p>
                    )}
                    {autoPicked && match.kind === "found" && (
                      <p className="mt-0.5 text-[10px] text-text-faint">{t("เลือกให้อัตโนมัติ: {name} (กดช่องเพื่อเปลี่ยน)", { name: match.hero.name })}</p>
                    )}
                  </td>
                  <td className="px-1 py-1.5"><Num label="Kill" value={p.kills} onChange={(v) => onPlayer(i, { kills: v })} className="w-14" /></td>
                  <td className="px-1 py-1.5"><Num label="Death" value={p.deaths} onChange={(v) => onPlayer(i, { deaths: v })} className="w-14" /></td>
                  <td className="px-1 py-1.5"><Num label="Assist" value={p.assists} onChange={(v) => onPlayer(i, { assists: v })} className="w-14" /></td>
                  <td className="px-1 py-1.5"><Num label="Gold" value={p.gold} onChange={(v) => onPlayer(i, { gold: v })} className="w-20" /></td>
                  <td className="px-1 py-1.5"><Num label={t("คะแนน")} step={0.1} value={p.rating} onChange={(v) => onPlayer(i, { rating: v })} className="w-16" /></td>
                  <td className="px-2 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={p.mvp}
                      onChange={(e) => onPlayer(i, { mvp: e.target.checked })}
                      aria-label={t("ได้ MVP")}
                      className="h-4 w-4 accent-accent"
                    />
                  </td>
                  <td className="max-w-[8rem] truncate px-2 py-1.5 text-xs text-text-faint" title={p.playerName}>
                    {p.playerName || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ScanReview({
  draft,
  onChange,
  heroes,
  issues,
  meSource,
  saving,
  onSave,
  onCancel,
}: {
  draft: ScanDraft;
  onChange: (d: ScanDraft) => void;
  heroes: HeroSummary[];
  issues: Issue[];
  meSource: MeSource;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const blocking = issues.filter((i) => i.blocking);
  const warnings = issues.filter((i) => !i.blocking);

  const patchPlayer = (index: number, patch: Partial<ScanPlayer>) =>
    onChange({ ...draft, players: draft.players.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const pickMe = (index: number) =>
    onChange({ ...draft, players: draft.players.map((p, i) => ({ ...p, isMe: i === index })) });

  return (
    <div className="space-y-4">
      <p className="text-xs text-text-muted">
        {t("ตรวจเทียบกับรูป แก้ช่องที่อ่านผิด แล้วกดบันทึก (ยังไม่บันทึกจนกว่าจะกด)")}</p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-xs text-text-muted">
          {t("ผล")}<select
            value={draft.result}
            onChange={(e) => onChange({ ...draft, result: e.target.value as MatchOutcome | "" })}
            className={FIELD}
          >
            <option value="">{t("เลือก…")}</option>
            <option value="victory">{t("ชนะ (Victory)")}</option>
            <option value="defeat">{t("แพ้ (Defeat)")}</option>
          </select>
        </label>
        <div className="space-y-1 text-xs text-text-muted">
          {t("สกอร์ ฟ้า : แดง")}<div className="flex items-center gap-1.5">
            <Num label={t("สกอร์ทีมฟ้า")} value={draft.scoreBlue} onChange={(v) => onChange({ ...draft, scoreBlue: v })} />
            <span>:</span>
            <Num label={t("สกอร์ทีมแดง")} value={draft.scoreRed} onChange={(v) => onChange({ ...draft, scoreRed: v })} />
          </div>
        </div>
        <label className="space-y-1 text-xs text-text-muted">
          {t("เวลาเกม (นาที:วินาที)")}<input
            value={draft.duration}
            placeholder="13:49"
            onChange={(e) => onChange({ ...draft, duration: e.target.value })}
            className={FIELD}
          />
        </label>
        <label className="space-y-1 text-xs text-text-muted sm:col-span-2">
          {t("วันที่/เวลาของแมตช์")}<input
            type="datetime-local"
            value={draft.playedAt}
            onChange={(e) => onChange({ ...draft, playedAt: e.target.value })}
            className={FIELD}
          />
        </label>
      </div>

      <p className={cn("text-xs", meSource ? "text-text-muted" : "text-accent")}>{t(ME_HINT[meSource ?? "none"])}</p>

      <TeamTable team="blue" draft={draft} heroes={heroes} onPlayer={patchPlayer} onPickMe={pickMe} />
      <TeamTable team="red" draft={draft} heroes={heroes} onPlayer={patchPlayer} onPickMe={pickMe} />

      {issues.length > 0 && (
        <ul className="space-y-1.5 rounded-lg border border-border bg-bg-raised p-3 text-sm">
          {blocking.map((i) => (
            <li key={i.code} className="flex gap-2 text-loss">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{i.message}</span>
            </li>
          ))}
          {warnings.map((i) => (
            <li key={i.code} className="flex gap-2 text-accent">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{i.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onSave}
          disabled={blocking.length > 0 || saving}
          className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("บันทึกแมตช์")}</button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-11 rounded-lg border border-border bg-bg-surface px-5 py-2.5 text-sm font-medium text-text hover:border-accent/40 disabled:opacity-50"
        >
          {t("ยกเลิก")}</button>
      </div>
    </div>
  );
}
