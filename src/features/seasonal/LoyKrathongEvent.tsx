import { useEffect, useRef, useState } from "react";
import "./loy-krathong.css";
import { t } from "@/i18n";

type KrathongKind = "banana-leaf" | "lotus";
type FloatingKrathong = {
  id: string;
  kind: KrathongKind;
  prayer: string;
  lane: number;
  createdAt: string;
};

type CommunityKrathong = Pick<FloatingKrathong, "id" | "kind" | "prayer" | "createdAt">;

const API_BASE = "https://rovlab-seasonal-events.rovlab.workers.dev";
const KRATHONG_OPTIONS: { id: KrathongKind; label: string; image: string; detail: string }[] = [
  {
    id: "banana-leaf",
    label: "ใบตอง",
    image: "https://assets.rovlab.app/event/Loy_krathong/Krathong_banana_leaf.webp",
    detail: "กระทงใบตอง",
  },
  {
    id: "lotus",
    label: "ดอกบัว",
    image: "https://assets.rovlab.app/event/Loy_krathong/Krathong_Lotus.webp",
    detail: "กระทงดอกบัว",
  },
];

function randomLane() {
  return 4 + Math.floor(Math.random() * 27);
}

export function LoyKrathongEvent({ active }: { active: boolean }) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<KrathongKind>("banana-leaf");
  const [prayer, setPrayer] = useState("");
  const [floating, setFloating] = useState<FloatingKrathong[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const seenIds = useRef(new Set<string>());
  const lastAmbientAt = useRef(0);

  useEffect(() => {
    if (!active) return;

    let mounted = true;
    let timer: number | undefined;
    let requestInFlight = false;

    const clearPoll = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const syncCommunityKrathongs = async () => {
      if (!mounted || document.visibilityState !== "visible" || requestInFlight) return;
      requestInFlight = true;

      try {
        const response = await fetch(`${API_BASE}/v1/krathongs`, {
          method: "GET",
          cache: "no-store",
          credentials: "omit",
        });
        if (!response.ok) return;
        const payload = await response.json() as { items?: CommunityKrathong[]; ambient?: boolean };
        if (!mounted || !Array.isArray(payload.items)) return;

        const now = Date.now();
        if (payload.ambient && payload.items.length > 0) {
          // Reuse an existing prayer at most once every 30 seconds.
          if (now - lastAmbientAt.current < 30_000) return;
          const item = payload.items[0];
          lastAmbientAt.current = now;
          setFloating((current) => [...current, {
            ...item,
            id: `ambient-${item.id}-${now}`,
            createdAt: new Date(now).toISOString(),
            lane: randomLane(),
          }].slice(-8));
          return;
        }

        const unseen = payload.items
          .slice()
          .reverse()
          .filter((item) => {
            if (!item?.id || seenIds.current.has(item.id)) return false;
            const age = now - Date.parse(item.createdAt);
            return Number.isFinite(age) && age >= -60_000 && age < 30_000;
          });

        if (unseen.length === 0) return;
        unseen.forEach((item) => {
          seenIds.current.add(item.id);
          while (seenIds.current.size > 100) {
            const oldest = seenIds.current.values().next().value;
            if (oldest) seenIds.current.delete(oldest);
            else break;
          }
        });

        setFloating((current) => [
          ...current,
          ...unseen.map((item) => ({
            ...item,
            lane: randomLane(),
          })),
        ].slice(-8));
      } catch {
        // A temporary feed failure should not interrupt the rest of the app.
      } finally {
        requestInFlight = false;
        if (mounted && document.visibilityState === "visible") {
          timer = window.setTimeout(() => void syncCommunityKrathongs(), 60_000);
        }
      }
    };

    const handleVisibilityChange = () => {
      clearPoll();
      if (document.visibilityState === "visible") {
        // Refresh immediately when the visitor returns, then resume the slow poll.
        void syncCommunityKrathongs();
      }
    };

    void syncCommunityKrathongs();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      mounted = false;
      clearPoll();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [active]);

  if (!active) return null;

  async function launchKrathong() {
    const cleanPrayer = prayer.normalize("NFC").trim();
    if (!cleanPrayer || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError("");
    try {
      const response = await fetch(`${API_BASE}/v1/krathongs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        body: JSON.stringify({ kind, prayer: cleanPrayer }),
      });
      const payload = await response.json() as {
        item?: CommunityKrathong;
        error?: string;
      };

      if (!response.ok || !payload.item) {
        if (response.status === 429) {
          throw new Error(t("กรุณารอสักครู่ก่อนลอยกระทงอีกครั้ง"));
        }
        throw new Error(t("ส่งคำอธิษฐานไม่สำเร็จ กรุณาลองใหม่"));
      }

      const entry: FloatingKrathong = {
        ...payload.item,
        lane: randomLane(),
      };
      seenIds.current.add(entry.id);
      setFloating((current) => [...current.slice(-7), entry]);
      setPrayer("");
      setComposerOpen(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t("เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="lk-event" aria-label={t("กิจกรรมลอยกระทง")}>
      <div className="lk-river" aria-hidden="true">
        <div className="lk-river-shimmer" />
        <div className="lk-river-bank" />
      </div>
      <div className="lk-floating-layer" aria-label={t("คำอธิษฐานที่กำลังลอย")}>
        {floating.map((entry) => {
          const option = KRATHONG_OPTIONS.find((item) => item.id === entry.kind);
          const age = Math.max(0, Date.now() - Date.parse(entry.createdAt));
          return (
            <div
              className="lk-floating"
              key={entry.id}
              style={{
                bottom: `${entry.lane}px`,
                animationDelay: `-${Math.min(29.9, age / 1000)}s`,
              }}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) {
                  setFloating((current) => current.filter((item) => item.id !== entry.id));
                }
              }}
            >
              <span className="lk-prayer">{entry.prayer}</span>
              <span className={`lk-boat lk-boat-${entry.kind}`} aria-label={option ? t(option.detail) : t("กระทง")}>
                <img src={option?.image ?? KRATHONG_OPTIONS[0].image} alt="" />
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
        <span>{t("ลอยกระทง")}</span>
      </button>

      {composerOpen && (
        <section className="lk-composer" id="lk-composer" aria-label={t("สร้างกระทงและเขียนคำอธิษฐาน")}>
          <div className="lk-composer-heading">
            <div>
              <strong>{t("ลอยกระทงออนไลน์")}</strong>
              <p>{t("เลือกกระทง แล้วฝากคำอธิษฐานของคุณ")}</p>
            </div>
            <button type="button" className="lk-close" onClick={() => setComposerOpen(false)} aria-label={t("ปิด")}>×</button>
          </div>
          <div className="lk-options" role="group" aria-label={t("เลือกรูปแบบกระทง")}>
            {KRATHONG_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.id}
                className={`lk-option ${kind === option.id ? "is-selected" : ""}`}
                onClick={() => setKind(option.id)}
                aria-pressed={kind === option.id}
              >
                <img src={option.image} alt="" />
                <small>{t(option.label)}</small>
              </button>
            ))}
          </div>
          <label className="lk-prayer-label" htmlFor="lk-prayer">{t("คำอธิษฐาน")}</label>
          <textarea
            id="lk-prayer"
            value={prayer}
            onChange={(event) => {
              setPrayer(event.target.value.slice(0, 120));
              if (submitError) setSubmitError("");
            }}
            maxLength={120}
            rows={2}
            placeholder={t("ขอให้สิ่งดี ๆ เกิดขึ้น...")}
          />
          <div className="lk-composer-footer">
            <small>{prayer.length}/120</small>
            <button type="button" className="lk-launch" onClick={launchKrathong} disabled={!prayer.trim() || isSubmitting}>
              {isSubmitting ? t("กำลังส่ง...") : t("ลอยกระทง")}
            </button>
          </div>
          {submitError && <p className="lk-error" role="status">{submitError}</p>}
        </section>
      )}
    </div>
  );
}
