import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Heart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useFavorites } from "@/hooks/useFavorites";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

const DOUBLE_CLICK_MS = 260;

export function FavoriteButton({ heroSlug, className }: { heroSlug: string; className?: string }) {
  const { isFavorite, toggle, canToggle } = useFavorites();
  const navigate = useNavigate();
  const active = isFavorite(heroSlug);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [burstKey, setBurstKey] = useState<number | null>(null);

  useEffect(() => () => {
    if (clickTimer.current) clearTimeout(clickTimer.current);
  }, []);

  function playBurst() {
    const reduced = document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) setBurstKey((key) => (key ?? 0) + 1);
  }

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!canToggle) {
      if (clickTimer.current) clearTimeout(clickTimer.current);
      clickTimer.current = null;
      navigate("/login");
      return;
    }

    // Delay the single-click toggle just long enough to distinguish a double tap/click.
    // Double click always means "favorite": at most one Supabase mutation is sent.
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      if (!active) void toggle(heroSlug);
      playBurst();
      return;
    }

    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      void toggle(heroSlug);
    }, DOUBLE_CLICK_MS);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={active ? t("เอาออกจากรายการโปรด") : t("เพิ่มในรายการโปรด")}
      aria-pressed={active}
      className={cn(
        "relative flex h-7 w-7 touch-manipulation items-center justify-center overflow-visible rounded-full bg-bg/80 backdrop-blur transition-colors",
        active ? "text-loss" : "text-text-faint hover:text-text",
        className
      )}
    >
      <Heart className="h-4 w-4" fill={active ? "currentColor" : "none"} strokeWidth={2} />
      {burstKey !== null && (
        <span
          key={burstKey}
          aria-hidden="true"
          onAnimationEnd={() => setBurstKey(null)}
          className="favorite-heart-burst pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <Heart className="h-8 w-8 fill-loss text-loss drop-shadow-lg" strokeWidth={1.5} />
        </span>
      )}
    </button>
  );
}
