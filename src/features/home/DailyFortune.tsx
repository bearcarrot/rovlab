import { useEffect, useState } from "react";
import { Sparkles, type LucideIcon } from "lucide-react";
import { t as tr } from "@/i18n";
import {
  createDailyFortuneState,
  DAILY_FORTUNE_STORAGE_KEY,
  FORTUNE_DECK,
  getBangkokDateKey,
  type DailyFortuneState,
} from "./dailyFortune";

function readDailyFortune(): DailyFortuneState {
  const today = getBangkokDateKey();
  try {
    const raw = window.localStorage.getItem(DAILY_FORTUNE_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<DailyFortuneState>;
      const validChoices =
        Array.isArray(saved.choices) &&
        saved.choices.length === 3 &&
        new Set(saved.choices).size === 3 &&
        saved.choices.every((id) => FORTUNE_DECK.some((card) => card.id === id));
      const validSelection = saved.selectedCardId == null || saved.choices?.includes(saved.selectedCardId);
      if (saved.date === today && validChoices && validSelection) return saved as DailyFortuneState;
    }
  } catch {
    // Storage can be unavailable in private browsing; the draw still works for this visit.
  }
  return createDailyFortuneState(today);
}

function saveDailyFortune(state: DailyFortuneState) {
  try {
    window.localStorage.setItem(DAILY_FORTUNE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Keep the selected card in memory when storage is unavailable.
  }
}

function millisecondsUntilBangkokMidnight(): number {
  const [year, month, day] = getBangkokDateKey().split("-").map(Number);
  const nextMidnightUtc = Date.UTC(year, month - 1, day + 1) - 7 * 60 * 60 * 1000;
  return Math.max(1_000, nextMidnightUtc - Date.now());
}

export function DailyFortune() {
  const [state, setState] = useState<DailyFortuneState>(readDailyFortune);

  useEffect(() => {
    saveDailyFortune(state);
  }, [state]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setState(createDailyFortuneState(getBangkokDateKey()));
    }, millisecondsUntilBangkokMidnight());
    return () => window.clearTimeout(timer);
  }, [state.date]);

  useEffect(() => {
    const checkDate = () => {
      const today = getBangkokDateKey();
      setState((current) => current.date === today ? current : createDailyFortuneState(today));
    };
    window.addEventListener("focus", checkDate);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      window.removeEventListener("focus", checkDate);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  // Keep the daily lock in sync across tabs on the same browser profile.
  useEffect(() => {
    const syncStorage = (event: StorageEvent) => {
      if (event.key === DAILY_FORTUNE_STORAGE_KEY || event.key === null) setState(readDailyFortune());
    };
    window.addEventListener("storage", syncStorage);
    return () => window.removeEventListener("storage", syncStorage);
  }, []);

  const selected = state.selectedCardId
    ? FORTUNE_DECK.find((card) => card.id === state.selectedCardId) ?? null
    : null;

  const chooseCard = (cardId: string) => {
    if (state.selectedCardId || !state.choices.includes(cardId)) return;
    const nextState = { ...state, selectedCardId: cardId };
    saveDailyFortune(nextState);
    setState(nextState);
  };

  return (
    <section aria-labelledby="daily-fortune-heading" className="relative overflow-hidden rounded-2xl border border-border bg-bg-surface px-4 py-5 sm:px-6 sm:py-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent" />
      <header className="relative mb-5 text-center">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-accent">{tr("RoV LAB · ไพ่ประจำวัน")}</p>
        <h2 id="daily-fortune-heading" className="font-display text-lg font-semibold sm:text-xl">{tr("ดวง RoV วันนี้")}</h2>
        <p className="mt-1 text-xs text-text-muted sm:text-sm">
          {selected ? tr("ไพ่ที่เลือกวันนี้") : tr("เลือกไพ่หนึ่งใบเพื่อดูดวง RoV วันนี้")}
        </p>
      </header>

      <div className="mx-auto grid max-w-xl grid-cols-3 items-start gap-2.5 sm:gap-5">
        {state.choices.map((cardId, index) => {
          const card = FORTUNE_DECK.find((item) => item.id === cardId);
          if (!card) return null;
          const Icon: LucideIcon = card.icon;
          const isSelected = state.selectedCardId === card.id;
          const isUnavailable = Boolean(state.selectedCardId) && !isSelected;
          return (
            <button
              key={card.id}
              type="button"
              disabled={Boolean(state.selectedCardId)}
              aria-label={tr("เลือกไพ่ใบที่ {number}", { number: index + 1 })}
              aria-pressed={isSelected}
              onClick={() => chooseCard(card.id)}
              className="group mx-auto w-full max-w-[148px] rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-bg disabled:cursor-default"
            >
              <span
                className={`relative block aspect-[3/5] w-full [transform-style:preserve-3d] transition-transform duration-700 motion-reduce:transition-none ${isSelected ? "[transform:rotateY(180deg)]" : "[transform:rotateY(0deg)]"} ${isUnavailable ? "scale-[0.94] opacity-25" : "group-hover:-translate-y-1"}`}
              >
                <span className="absolute inset-0 flex flex-col items-center justify-between overflow-hidden rounded-md border-2 border-accent/70 bg-bg-raised p-2 [backface-visibility:hidden] sm:p-3">
                  <span className="absolute inset-1.5 rounded-sm border border-accent/35" />
                  <span className="relative mt-1 text-[10px] font-semibold tracking-[0.18em] text-accent sm:text-xs">ROV LAB</span>
                  <span className="relative flex flex-1 flex-col items-center justify-center gap-2 text-accent">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/60 p-1 sm:h-14 sm:w-14">
                      <img src="/logo-64.webp" alt="" aria-hidden="true" className="h-full w-full object-contain" />
                    </span>
                    <span className="font-display text-[10px] font-semibold tracking-[0.2em] sm:text-xs">RoV LAB</span>
                  </span>
                  <span className="relative mb-1 flex items-center gap-1 text-[10px] tracking-[0.08em] text-text-faint sm:text-[11px]">
                    <Sparkles className="h-3.5 w-3.5" /> {tr("ดวงประจำวัน")}
                  </span>
                </span>

                <span className="absolute inset-0 flex flex-col items-center overflow-hidden rounded-md border-2 border-accent/70 bg-bg-raised p-2 text-center [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-3">
                  <span className="absolute inset-1.5 rounded-sm border border-accent/35" />
                  <span className="relative mt-1 text-[10px] tracking-[0.2em] text-accent">{card.number}</span>
                  <span className="relative my-auto flex h-12 w-12 items-center justify-center rounded-full border border-accent/60 text-accent sm:h-16 sm:w-16">
                    <Icon className="h-6 w-6 sm:h-8 sm:w-8" strokeWidth={1.35} />
                  </span>
                  <span className="relative mb-1 line-clamp-2 font-display text-[11px] font-semibold leading-tight text-text sm:text-sm">{card.name}</span>
                  <span className="relative mb-1 text-[10px] tracking-[0.1em] text-text-faint sm:text-[11px]">{tr("ไพ่ RoV LAB")}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mx-auto mt-5 max-w-xl rounded-xl border border-accent/35 bg-bg-raised/70 p-4 text-center" role="status" aria-live="polite">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">{selected.name}</p>
          <p className="mt-1 text-sm leading-relaxed text-text">{tr(selected.fortune)}</p>
          <p className="mt-3 text-[10px] text-text-faint">{tr("กลับมาเปิดไพ่ใหม่ได้พรุ่งนี้ เวลา 00:00 น.")}</p>
        </div>
      )}
    </section>
  );
}
