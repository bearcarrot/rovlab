import { useState } from "react";
import "./loy-krathong.css";

type KrathongKind = "banana-leaf" | "lotus";
type FloatingKrathong = { id: string; kind: KrathongKind; prayer: string; lane: number };

const ASSET_BASE = "https://assets.rovlab.app/event/Loy_krathong";
const KRATHONG_OPTIONS: { id: KrathongKind; label: string; image: string; detail: string }[] = [
  {
    id: "banana-leaf",
    label: "ใบตอง",
    image: `${ASSET_BASE}/Krathong_banana_leaf.webp`,
    detail: "กระทงใบตอง",
  },
  {
    id: "lotus",
    label: "ดอกบัว",
    image: `${ASSET_BASE}/Krathong_Lotus.webp`,
    detail: "กระทงดอกบัว",
  },
];

export function LoyKrathongEvent({ active }: { active: boolean }) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<KrathongKind>("banana-leaf");
  const [prayer, setPrayer] = useState("");
  const [floating, setFloating] = useState<FloatingKrathong[]>([]);
  if (!active) return null;

  function launchKrathong() {
    const cleanPrayer = prayer.trim().slice(0, 120);
    if (!cleanPrayer) return;
    const entry: FloatingKrathong = {
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
      kind,
      prayer: cleanPrayer,
      // A small randomized offset keeps each krathong within the river band.
      lane: 4 + Math.floor(Math.random() * 27),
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
      </div>
      <div className="lk-floating-layer" aria-label="คำอธิษฐานที่กำลังลอย">
        {floating.map((entry) => {
          const option = KRATHONG_OPTIONS.find((item) => item.id === entry.kind)!;
          return (
            <div
              className="lk-floating"
              key={entry.id}
              style={{ bottom: `${entry.lane}px` }}
              onAnimationEnd={(event) => { if (event.target === event.currentTarget) setFloating((current) => current.filter((item) => item.id !== entry.id)); }}
            >
              <span className="lk-prayer">{entry.prayer}</span>
              <span className={`lk-boat lk-boat-${entry.kind}`} aria-label={option.detail}>
                <img src={option.image} alt="" />
                <i>🕯️</i>
              </span>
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
                <img src={option.image} alt="" />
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
              ลอยกระทง
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
