import { useEffect, useMemo, useState } from "react";
import { isSeasonalEventActive, SEASONAL_EVENTS } from "@/features/seasonal/events";
import "./loy-krathong.css";

type KrathongKind = "banana" | "lotus" | "flower" | "bread";
type FloatingKrathong = { id: string; kind: KrathongKind; prayer: string };

const KRATHONG_OPTIONS: { id: KrathongKind; label: string; symbol: string; detail: string }[] = [
  { id: "banana", label: "ใบตอง", symbol: "🍃", detail: "กระทงใบตอง" },
  { id: "lotus", label: "ดอกบัว", symbol: "🪷", detail: "กระทงดอกบัว" },
  { id: "flower", label: "ดอกไม้", symbol: "🌼", detail: "กระทงดอกไม้" },
  { id: "bread", label: "ขนมปัง", symbol: "🍞", detail: "กระทงขนมปัง" },
];

function canPreviewEvent(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  const previewHost = host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app");
  return previewHost && new URLSearchParams(window.location.search).get("seasonalPreview") === "loy-krathong";
}

export function LoyKrathongEvent() {
  const [active, setActive] = useState(() => isSeasonalEventActive("loy-krathong") || canPreviewEvent());
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<KrathongKind>("banana");
  const [prayer, setPrayer] = useState("");
  const [floating, setFloating] = useState<FloatingKrathong[]>([]);
  useEffect(() => {
    if (canPreviewEvent()) return;
    const now = Date.now();
    const boundary = active
      ? SEASONAL_EVENTS.find((event) => event.id === "loy-krathong")?.endAt
      : SEASONAL_EVENTS.find((event) => event.id === "loy-krathong" && event.startAt > now)?.startAt;
    if (boundary === undefined) return;
    const timer = window.setTimeout(() => setActive(isSeasonalEventActive("loy-krathong")), Math.max(0, boundary - now + 25));
    return () => window.clearTimeout(timer);
  }, [active]);

  if (!active) return null;

  function launchKrathong() {
    const cleanPrayer = prayer.trim().slice(0, 120);
    if (!cleanPrayer) return;
    const entry: FloatingKrathong = {
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
      kind,
      prayer: cleanPrayer,
    };
    // The visitor's own krathong launches immediately; no community queue wait.
    setFloating((current) => [...current.slice(-4), entry]);
    setPrayer("");
    setComposerOpen(false);
  }

  return (
    <div className="lk-event" aria-label="กิจกรรมลอยกระทง">
      <div className="lk-river" aria-hidden="true">
        <div className="lk-river-shimmer" />
        <div className="lk-river-bank" />
        {floating.map((entry) => {
          const option = KRATHONG_OPTIONS.find((item) => item.id === entry.kind)!;
          return (
            <div className="lk-floating" key={entry.id} onAnimationEnd={(event) => { if (event.target === event.currentTarget) setFloating((current) => current.filter((item) => item.id !== entry.id)); }}>
              <span className="lk-prayer">{entry.prayer}</span>
              <span className={`lk-boat lk-boat-${entry.kind}`} aria-label={option.detail}>{option.symbol}<i>🕯️</i></span>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="lk-open-button"
        onClick={() => setComposerOpen((open) => !open)}
        aria-expanded={composerOpen}
        aria-controls="lk-composer"
      >
        <span aria-hidden="true">🪷</span>
        <span>ลอยกระทง</span>
      </button>

      {composerOpen && (
        <section className="lk-composer" id="lk-composer" aria-label="สร้างกระทงและเขียนคำอธิษฐาน">
          <div className="lk-composer-heading">
            <div>
              <strong>ลอยกระทงออนไลน์</strong>
              <p>เลือกกระทง แล้วฝากคำอธิษฐานของคุณ</p>
            </div>
            <button type="button" className="lk-close" onClick={() => setComposerOpen(false)} aria-label="ปิด">×</button>
          </div>
          <div className="lk-options" role="group" aria-label="เลือกรูปแบบกระทง">
            {KRATHONG_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.id}
                className={`lk-option ${kind === option.id ? "is-selected" : ""}`}
                onClick={() => setKind(option.id)}
                aria-pressed={kind === option.id}
              >
                <span>{option.symbol}</span>
                <small>{option.label}</small>
              </button>
            ))}
          </div>
          <label className="lk-prayer-label" htmlFor="lk-prayer">คำอธิษฐาน</label>
          <textarea
            id="lk-prayer"
            value={prayer}
            onChange={(event) => setPrayer(event.target.value.slice(0, 120))}
            maxLength={120}
            rows={2}
            placeholder="ขอให้สิ่งดี ๆ เกิดขึ้น..."
          />
          <div className="lk-composer-footer">
            <small>{prayer.length}/120</small>
            <button type="button" className="lk-launch" onClick={launchKrathong} disabled={!prayer.trim()}>
              ลอยกระทงของฉัน
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
