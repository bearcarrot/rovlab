import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import { t as tr } from "@/i18n";
import {
  createDailyFortuneState,
  DAILY_FORTUNE_STORAGE_KEY,
  FORTUNE_DECK,
  getBangkokDateKey,
  type DailyFortuneState,
} from "./dailyFortune";

const TAROT_BACK_URL = "https://assets.rovlab.app/v1/logo-64.webp";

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
  const [isOpen, setIsOpen] = useState(() => !state.selectedCardId);

  useEffect(() => {
    saveDailyFortune(state);
  }, [state]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = createDailyFortuneState(getBangkokDateKey());
      setState(next);
      setIsOpen(true);
    }, millisecondsUntilBangkokMidnight());
    return () => window.clearTimeout(timer);
  }, [state.date]);

  useEffect(() => {
    const checkDate = () => {
      const today = getBangkokDateKey();
      setState((current) => {
        if (current.date === today) return current;
        setIsOpen(true);
        return createDailyFortuneState(today);
      });
    };
    window.addEventListener("focus", checkDate);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      window.removeEventListener("focus", checkDate);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  // Keep the daily lock in sync across tabs on the same browser profile.
  useEffect(() => {
    const syncStorage = (event: StorageEvent) => {
      if (event.key === DAILY_FORTUNE_STORAGE_KEY || event.key === null) {
        const latest = readDailyFortune();
        setState(latest);
        if (latest.selectedCardId) setIsOpen(false);
      }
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

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/80 px-3 py-5 backdrop-blur-sm sm:px-6" role="presentation">
      <section
        aria-labelledby="daily-fortune-heading"
        aria-modal="true"
        className="relative my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-accent/35 bg-bg-surface p-4 shadow-2xl shadow-black/50 sm:p-6"
        role="dialog"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent" />
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label={tr("ปิด")}
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-text-muted transition hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-5 w-5" />
        </button>

        <header className="mb-5 px-8 text-center sm:mb-6">
          <p className="mb-1 flex items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-accent sm:text-xs">
            <Sparkles className="h-3.5 w-3.5" /> RoV LAB · DAILY TAROT
          </p>
          <h2 id="daily-fortune-heading" className="font-display text-xl font-semibold text-text sm:text-2xl">
            {tr("ดวง RoV วันนี้")}
          </h2>
          <p className="mt-1 text-xs text-text-muted sm:text-sm">
            {selected ? tr("ไพ่ที่เลือกวันนี้") : tr("เลือกไพ่หนึ่งใบเพื่อดูดวง RoV วันนี้")}
          </p>
        </header>

        <div className="mx-auto grid max-w-lg grid-cols-3 items-start gap-2.5 sm:gap-6">
          {state.choices.map((cardId, index) => {
            const card = FORTUNE_DECK.find((item) => item.id === cardId);
            if (!card) return null;
            const isSelected = selected?.id === card.id;
            const isUnavailable = Boolean(selected) && !isSelected;
            return (
              <button
                key={card.id}
                type="button"
                disabled={Boolean(selected)}
                aria-label={tr("เลือกไพ่ใบที่ {number}", { number: index + 1 })}
                aria-pressed={isSelected}
                onClick={() => chooseCard(card.id)}
                className="group mx-auto w-full max-w-[156px] rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-bg disabled:cursor-default"
              >
                <span
                  className={`relative block aspect-[3/5] w-full [transform-style:preserve-3d] transition-transform duration-700 motion-reduce:transition-none ${isSelected ? "[transform:rotateY(180deg)]" : "[transform:rotateY(0deg)]"} ${isUnavailable ? "scale-[0.94] opacity-25" : "group-hover:-translate-y-1"}`}
                >
                  <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-lg border-2 border-accent/70 bg-bg-raised p-1 shadow-lg shadow-black/30 [backface-visibility:hidden]">
                    <span className="absolute inset-1.5 rounded-md border border-accent/40" />
                    <img src={TAROT_BACK_URL} alt="" aria-hidden="true" className="h-full w-full object-contain p-[22%]" />
                    <span className="absolute inset-x-0 bottom-3 text-center font-display text-[9px] font-semibold tracking-[0.2em] text-accent drop-shadow sm:text-[11px]">
                      RoV LAB
                    </span>
                  </span>
                  <span className="absolute inset-0 overflow-hidden rounded-lg border-2 border-accent/70 bg-bg-raised p-1 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                    <img
                      src={card.imageUrl}
                      alt={isSelected ? `${card.name} — Rider–Waite–Smith tarot card` : ""}
                      aria-hidden={!isSelected}
                      className="h-full w-full rounded-sm object-cover"
                    />
                  </span>
                </span>
                <span className="mt-2 block text-center text-[11px] font-medium text-text-muted sm:text-xs">
                  {tr("เลือกใบที่ {number}", { number: index + 1 })}
                </span>
              </button>
            );
          })}
        </div>

        {selected ? (
          <div className="mx-auto mt-5 max-w-md text-center" role="status" aria-live="polite">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{selected.number} · {selected.name}</p>
            <p className="mt-2 text-sm leading-relaxed text-text sm:text-base">{tr(selected.fortune)}</p>
            <p className="mt-3 text-[11px] text-text-faint">{tr("กลับมาเปิดไพ่ใหม่ได้พรุ่งนี้ เวลา 00:00 น.")}</p>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="mt-5 rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-bg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              {tr("ปิด")}
            </button>
          </div>
        ) : (
          <p className="mt-5 text-center text-[11px] text-text-faint sm:text-xs">
            {tr("เลือกได้วันละ 1 ใบ · ไพ่จะเปลี่ยนใหม่เวลา 00:00 น.")}
          </p>
        )}

        <p className="mt-5 text-center text-[9px] text-text-faint">
          Tarot artwork: Pamela Colman Smith ·{" "}
          <a
            href="https://commons.wikimedia.org/wiki/Category:Major_Arcana"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-text-muted"
          >
            Wikimedia Commons
          </a>
        </p>
      </section>
    </div>,
    document.body
  );
}
