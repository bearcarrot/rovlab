import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./new-year.css";

type Burst = {
  id: number;
  x: number;
  y: number;
  hue: number;
  size: number;
};

const COUNTDOWN_SECONDS = 10;
const MIN_SHOW_MS = 3 * 60 * 1000;
const MAX_SHOW_MS = 5 * 60 * 1000;

function countdownTarget(now: number): number {
  const bangkok = new Date(now + 7 * 60 * 60 * 1000);
  const isBangkokNewYearEve = bangkok.getUTCHours() === 23;
  return Date.UTC(
    bangkok.getUTCFullYear(),
    bangkok.getUTCMonth(),
    bangkok.getUTCDate() + (isBangkokNewYearEve ? 1 : 0),
  ) - 7 * 60 * 60 * 1000;
}

function prefersReducedMotion(): boolean {
  return document.documentElement.dataset.reduceMotion === "true"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function NewYearEvent({ active, preview = false }: { active: boolean; preview?: boolean }) {
  const [countdown, setCountdown] = useState<number | null>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [showFireworks, setShowFireworks] = useState(false);
  const burstId = useRef(0);

  useEffect(() => {
    if (!active) {
      setCountdown(null);
      setBursts([]);
      setShowFireworks(false);
      return;
    }

    const startAt = Date.now();
    const countdownEndsAt = preview
      ? startAt + COUNTDOWN_SECONDS * 1000
      : countdownTarget(startAt);
    const reducedMotion = prefersReducedMotion();
    let countdownTimer = 0;
    let burstTimer = 0;
    let endTimer = 0;
    let mounted = true;

    const updateCountdown = () => {
      if (!mounted) return;
      const remaining = Math.max(0, Math.ceil((countdownEndsAt - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining > 0) {
        countdownTimer = window.setTimeout(updateCountdown, 200);
        return;
      }

      setCountdown(null);
      if (reducedMotion) return;
      setShowFireworks(true);
      const showDuration = MIN_SHOW_MS + Math.floor(Math.random() * (MAX_SHOW_MS - MIN_SHOW_MS + 1));
      endTimer = window.setTimeout(() => {
        if (!mounted) return;
        setShowFireworks(false);
        setBursts([]);
      }, showDuration);

      const launchBurst = () => {
        if (!mounted || Date.now() >= countdownEndsAt + showDuration) return;
        const id = ++burstId.current;
        const burst: Burst = {
          id,
          x: 8 + Math.random() * 84,
          y: 12 + Math.random() * 58,
          hue: Math.floor(Math.random() * 360),
          size: 34 + Math.floor(Math.random() * 34),
        };
        setBursts((current) => [...current.slice(-7), burst]);
        window.setTimeout(() => {
          if (mounted) setBursts((current) => current.filter((item) => item.id !== id));
        }, 2_400);
        burstTimer = window.setTimeout(launchBurst, 550 + Math.floor(Math.random() * 850));
      };
      launchBurst();
    };

    updateCountdown();
    return () => {
      mounted = false;
      window.clearTimeout(countdownTimer);
      window.clearTimeout(burstTimer);
      window.clearTimeout(endTimer);
    };
  }, [active, preview]);

  if (!active) return null;

  return (
    <div className="new-year-event" aria-hidden="true">
      {countdown !== null && countdown > 0 && (
        <div className="new-year-countdown" key={countdown}>
          <span>HAPPY NEW YEAR</span>
          <strong>{countdown}</strong>
        </div>
      )}
      {showFireworks && (
        <div className="new-year-fireworks">
          {bursts.map((burst) => (
            <div
              className="new-year-burst"
              key={burst.id}
              style={{
                "--burst-x": `${burst.x}%`,
                "--burst-y": `${burst.y}%`,
                "--burst-hue": burst.hue,
                "--burst-size": `${burst.size}px`,
              } as CSSProperties}
            >
              {Array.from({ length: 16 }, (_, index) => (
                <i key={index} style={{ "--particle-angle": `${index * 22.5}deg` } as React.CSSProperties} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
