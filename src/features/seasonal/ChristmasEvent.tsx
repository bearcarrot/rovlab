import { useEffect, useState } from "react";
import "./christmas.css";

type SantaFlight = {
  id: number;
  direction: "right-to-left" | "left-to-right";
  tilt: number;
};

const SANTA_IMAGE = "https://assets.rovlab.app/event/Christmas/Santa.webp";

export function ChristmasEvent({ active }: { active: boolean }) {
  const [flight, setFlight] = useState<SantaFlight | null>(null);

  useEffect(() => {
    if (!active) {
      setFlight(null);
      return;
    }

    let timeout = 0;
    let sequence = 0;
    let mounted = true;
    const scheduleFlight = () => {
      timeout = window.setTimeout(() => {
        if (!mounted) return;
        setFlight({
          id: ++sequence,
          direction: Math.random() < 0.5 ? "right-to-left" : "left-to-right",
          tilt: Math.round((Math.random() * 2 - 1) * 14),
        });
      }, 9_000 + Math.floor(Math.random() * 11_000));
    };

    const initial = window.setTimeout(() => {
      if (mounted) {
        setFlight({
          id: ++sequence,
          direction: Math.random() < 0.5 ? "right-to-left" : "left-to-right",
          tilt: Math.round((Math.random() * 2 - 1) * 14),
        });
      }
    }, 2_000 + Math.floor(Math.random() * 5_000));

    scheduleFlight();
    return () => {
      mounted = false;
      window.clearTimeout(initial);
      window.clearTimeout(timeout);
    };
  }, [active]);

  useEffect(() => {
    if (!flight) return;
    const duration = 13_000;
    const timer = window.setTimeout(() => {
      setFlight(null);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [flight]);

  return (
    <div className="xmas-event" aria-hidden="true">
      <div className="xmas-snow" />
      {flight && (
        <div
          key={flight.id}
          className={`xmas-santa-flight xmas-santa-${flight.direction}`}
          style={{ "--santa-tilt": `${flight.tilt}deg`, "--santa-flip": flight.direction === "left-to-right" ? "-1" : "1" } as React.CSSProperties}
        >
          <img src={SANTA_IMAGE} alt="" />
        </div>
      )}
    </div>
  );
}
