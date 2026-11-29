import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { lang, setLang, t, type Lang } from "@/i18n";

// Language dropdown in the header (spec §6.3): the button shows the current language's flag, the menu lists both
// languages with flags, each named in its own language. Picking the other one saves it and reloads the page.
// Same height and look as the rank select next to it (h-9). Never translated by the browser.

const OPTIONS: { value: Lang; label: string; short: string }[] = [
  { value: "th", label: "ไทย", short: "TH" }, // i18n-ignore: each language is named in itself
  { value: "en", label: "English", short: "EN" },
];

// Inline SVG, not emoji: Windows doesn't draw flag emoji.
function Flag({ lang: l, className = "" }: { lang: Lang; className?: string }) {
  return (
    <svg viewBox="0 0 30 20" aria-hidden="true" className={`h-3.5 w-5 shrink-0 overflow-hidden rounded-[3px] ring-1 ring-border/60 ${className}`}>
      {l === "th" ? (
        <>
          <rect width="30" height="20" fill="#A51931" />
          <rect y="3.33" width="30" height="13.34" fill="#F4F5F8" />
          <rect y="6.67" width="30" height="6.66" fill="#2D2A4A" />
        </>
      ) : (
        <>
          <clipPath id="flag-uk-clip">
            <path d="M15 10h15v10zv10H0zH0V0zV0h15z" />
          </clipPath>
          <rect width="30" height="20" fill="#012169" />
          <path d="M0 0l30 20M30 0L0 20" stroke="#FFF" strokeWidth="4" />
          <path d="M0 0l30 20M30 0L0 20" stroke="#C8102E" strokeWidth="2.4" clipPath="url(#flag-uk-clip)" />
          <path d="M15 0v20M0 10h30" stroke="#FFF" strokeWidth="6.5" />
          <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="4" />
        </>
      )}
    </svg>
  );
}

export function LanguageToggle() {
  const current = OPTIONS.find((o) => o.value === lang) ?? OPTIONS[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          translate="no"
          aria-label={t("ภาษา: {label}", { label: current.label })}
          className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-bg-surface px-2.5 text-xs text-text outline-none transition-colors hover:border-accent/40 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
        >
          <Flag lang={lang} />
          <span className="hidden sm:inline">{current.short}</span>
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-text-faint" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} translate="no" className="min-w-40">
        {OPTIONS.map((o) => (
          <DropdownMenuItem
            key={o.value}
            role="menuitemradio"
            aria-checked={o.value === lang}
            lang={o.value}
            onSelect={() => {
              if (o.value !== lang) setLang(o.value);
            }}
            className="min-h-11 gap-2.5"
          >
            <Flag lang={o.value} />
            <span className="flex-1">{o.label}</span>
            {o.value === lang && <Check aria-hidden="true" className="h-4 w-4 text-accent" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
