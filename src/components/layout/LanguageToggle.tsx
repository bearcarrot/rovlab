import { lang, setLang } from "@/i18n";

// TH/EN switch in the header. Shows the language it switches TO, labelled in that language, and reloads the page
// (spec §6.3). Never translated by the browser.
export function LanguageToggle() {
  const next = lang === "th" ? "en" : "th";
  return (
    <button
      type="button"
      translate="no"
      onClick={() => setLang(next)}
      aria-label={next === "en" ? "Switch to English" : "เปลี่ยนเป็นภาษาไทย"} // i18n-ignore: labelled in the target language
      className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-bg-surface/70 px-2 text-sm font-semibold text-text-muted transition hover:border-accent/40 hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {next === "en" ? "EN" : "TH"}
    </button>
  );
}
