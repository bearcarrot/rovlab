import { useEffect, useState, type CSSProperties } from "react";
import "./christmas.css";

type SantaFlight = {
  id: number;
  direction: "right-to-left" | "left-to-right";
  tilt: number;
};

const SANTA_IMAGE = "https://assets.rovlab.app/event/Christmas/Santa.gif";

export function ChristmasEvent({ active }: { active: boolean }) {
  const [flight, setFlight] = useState<SantaFlight | null>(null);

  useEffect(() => {
    if (!active) {
      setFlight(null);
      return;
    }

    let scheduleTimer = 0;
    let finishTimer = 0;
    let sequence = 0;
    let mounted = true;

    const scheduleNext = (initial = false) => {
      const delay = initial
        ? 2_000 + Math.floor(Math.random() * 5_000)
        : 9_000 + Math.floor(Math.random() * 11_000);
      scheduleTimer = window.setTimeout(() => {
        if (!mounted) return;
        setFlight({
          id: ++sequence,
          direction: Math.random() < 0.5 ? "right-to-left" : "left-to-right",
          tilt: Math.round((Math.random() * 2 - 1) * 14),
        });
        finishTimer = window.setTimeout(() => {
          if (!mounted) return;
          setFlight(null);
          scheduleNext();
        }, 13_000);
      }, delay);
    };

    scheduleNext(true);
    return () => {
      mounted = false;
      window.clearTimeout(scheduleTimer);
      window.clearTimeout(finishTimer);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className="xmas-event" aria-hidden="true">
      <div className="xmas-snow" />
      {flight && (
        <div
          key={flight.id}
          className={`xmas-santa-flight xmas-santa-${flight.direction}`}
          style={{
            "--santa-tilt": `${flight.tilt}deg`,
            "--santa-flip": flight.direction === "left-to-right" ? "-1" : "1",
          } as CSSProperties}
        >
          <img src={SANTA_IMAGE} alt="" />
        </div>
      )}
    </div>
  );
}
