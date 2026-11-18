import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./new-year.css";

type Burst = {
  id: number;
  x: number;
  y: number;
  hue: number;
  size: number;
  rings: number;
  particles: number;
  shape: "peony" | "willow" | "chrysanthemum";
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

type AudioState = {
  context: AudioContext;
  noise: AudioBuffer;
};

function createFireworkAudio(): AudioState | null {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return null;
  const context = new AudioContextClass();
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return { context, noise: buffer };
}

function playFireworkSound(audio: AudioState | null) {
  if (!audio || audio.context.state !== "running") return;
  const { context, noise } = audio;
  const now = context.currentTime;

  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1500 + Math.random() * 1800, now);
  filter.frequency.exponentialRampToValueAtTime(180, now + 0.75);
  const crackle = context.createGain();
  crackle.gain.setValueAtTime(0.0001, now);
  crackle.gain.exponentialRampToValueAtTime(0.16 + Math.random() * 0.08, now + 0.025);
  crackle.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
  source.connect(filter).connect(crackle).connect(context.destination);
  source.start(now);
  source.stop(now + 0.82);

  const boom = context.createOscillator();
  const boomGain = context.createGain();
  boom.type = "sine";
  boom.frequency.setValueAtTime(105 + Math.random() * 45, now);
  boom.frequency.exponentialRampToValueAtTime(38, now + 0.42);
  boomGain.gain.setValueAtTime(0.0001, now);
  boomGain.gain.exponentialRampToValueAtTime(0.2, now + 0.025);
  boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
  boom.connect(boomGain).connect(context.destination);
  boom.start(now);
  boom.stop(now + 0.5);
}

export function NewYearEvent({ active, preview = false }: { active: boolean; preview?: boolean }) {
  const [countdown, setCountdown] = useState<number | null>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [showFireworks, setShowFireworks] = useState(false);
  const [showGreeting, setShowGreeting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioRef = useRef<AudioState | null>(null);
  const soundEnabledRef = useRef(false);
  const burstId = useRef(0);

  const toggleSound = () => {
    if (soundEnabledRef.current) {
      soundEnabledRef.current = false;
      setSoundEnabled(false);
      return;
    }
    if (!audioRef.current) audioRef.current = createFireworkAudio();
    const audio = audioRef.current;
    if (!audio) return;
    void audio.context.resume().then(() => {
      soundEnabledRef.current = true;
      setSoundEnabled(true);
      playFireworkSound(audio);
    }).catch(() => {
      soundEnabledRef.current = false;
      setSoundEnabled(false);
    });
  };

  useEffect(() => {
    if (!active) {
      setCountdown(null);
      setBursts([]);
      setShowFireworks(false);
      setShowGreeting(false);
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
    let greetingTimer = 0;
    const burstCleanupTimers: number[] = [];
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
      setShowGreeting(true);
      greetingTimer = window.setTimeout(() => {
        if (mounted) setShowGreeting(false);
      }, 12_000);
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
          x: 7 + Math.random() * 86,
          y: 10 + Math.random() * 60,
          hue: Math.floor(Math.random() * 360),
          size: 42 + Math.floor(Math.random() * 82),
          rings: 2 + Math.floor(Math.random() * 2),
          particles: [16, 20, 24, 28][Math.floor(Math.random() * 4)],
          shape: (["peony", "willow", "chrysanthemum"] as const)[Math.floor(Math.random() * 3)],
        };
        setBursts((current) => [...current.slice(-5), burst]);
        if (soundEnabledRef.current) playFireworkSound(audioRef.current);
        const cleanup = window.setTimeout(() => {
          if (mounted) setBursts((current) => current.filter((item) => item.id !== id));
        }, 2_600);
        burstCleanupTimers.push(cleanup);
        burstTimer = window.setTimeout(launchBurst, 450 + Math.floor(Math.random() * 850));
      };
      launchBurst();
    };

    updateCountdown();
    return () => {
      mounted = false;
      window.clearTimeout(countdownTimer);
      window.clearTimeout(burstTimer);
      window.clearTimeout(endTimer);
      window.clearTimeout(greetingTimer);
      burstCleanupTimers.forEach(window.clearTimeout);
    };
  }, [active, preview]);

  useEffect(() => () => {
    audioRef.current?.context.close();
    audioRef.current = null;
  }, []);

  if (!active) return null;

  return (
    <div className="new-year-event" aria-live="off">
      <button
        className="new-year-sound-toggle"
        type="button"
        onClick={toggleSound}
        aria-pressed={soundEnabled}
      >
        {soundEnabled ? "ปิดเสียงพลุ" : "เปิดเสียงพลุ"}
      </button>
      {countdown !== null && countdown > 0 && (
        <div className="new-year-countdown" key={countdown} aria-hidden="true">
          <span>HAPPY NEW YEAR</span>
          <strong>{countdown}</strong>
        </div>
      )}
      {showGreeting && (
        <div className="new-year-greeting" aria-hidden="true">
          <span>HAPPY</span>
          <strong>NEW YEAR</strong>
          <i>✦</i>
        </div>
      )}
      {showFireworks && (
        <div className="new-year-fireworks" aria-hidden="true">
          {bursts.map((burst) => (
            <div
              className={`new-year-burst new-year-burst--${burst.shape}`}
              key={burst.id}
              style={{
                "--burst-x": `${burst.x}%`,
                "--burst-y": `${burst.y}%`,
                "--burst-hue": burst.hue,
                "--burst-size": `${burst.size}px`,
              } as CSSProperties}
            >
              {Array.from({ length: burst.rings }, (_, ring) => (
                <div
                  className="new-year-burst__ring"
                  key={ring}
                  style={{
                    "--ring-radius": `${burst.size * (0.55 + ring * 0.48)}px`,
                    "--ring-delay": `${ring * 100}ms`,
                    "--ring-scale": 1 + ring * 0.22,
                  } as CSSProperties}
                >
                  {Array.from({ length: burst.particles }, (_, index) => (
                    <i
                      key={index}
                      style={{ "--particle-angle": `${(index / burst.particles) * 360}deg` } as CSSProperties}
                    />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
