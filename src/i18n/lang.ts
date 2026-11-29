// Which language RoV LAB shows, resolved once per page load (spec: docs/superpowers/specs/2026-11-29-bilingual-ui-design.md §6.1).
// Order: search / link-preview bots → Thai, then ?lang=, then the saved choice, then Thai browser or Asia/Bangkok, else English.
// Imported by node tests: relative .ts imports only, no Vite-only APIs.

export type Lang = "th" | "en";

export const LANG_KEY = "rovlab:settings:lang";

// LINE's in-app browser ("… Line/14.x") is a real person. LINE previews come from "facebookexternalhit…line-poker".
const BOT_RE = /bot|crawler|spider|crawl|slurp|facebookexternalhit|Google-InspectionTool|AdsBot|Applebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp/i;

export function isBot(ua: string): boolean {
  return BOT_RE.test(ua);
}

const asLang = (v: string | null | undefined): Lang | null => (v === "th" || v === "en" ? v : null);

export function resolveLang(env: {
  ua: string;
  param: string | null;
  saved: string | null;
  languages: readonly string[];
  timeZone: string | undefined;
}): Lang {
  if (isBot(env.ua)) return "th";
  const chosen = asLang(env.param) ?? asLang(env.saved);
  if (chosen) return chosen;
  if (env.languages.some((l) => l.toLowerCase().startsWith("th"))) return "th";
  return env.timeZone === "Asia/Bangkok" ? "th" : "en";
}

// Reads the browser once. ?lang= is removed from the address bar (rest of the URL kept) and saved when storage allows,
// so a choice made while storage was blocked lasts for the visit and never leaks into shared links.
function fromBrowser(): Lang {
  if (typeof window === "undefined") return "th";
  try {
    let param: string | null = null;
    try {
      const url = new URL(window.location.href);
      param = url.searchParams.get("lang");
      if (param !== null) {
        url.searchParams.delete("lang");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        if (asLang(param)) {
          try {
            window.localStorage.setItem(LANG_KEY, param);
          } catch {
            // storage blocked: the choice still holds for this visit
          }
        }
      }
    } catch {
      param = null;
    }
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LANG_KEY);
    } catch {
      saved = null;
    }
    let timeZone: string | undefined;
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      timeZone = undefined;
    }
    const nav = window.navigator;
    const languages = nav.languages?.length ? nav.languages : nav.language ? [nav.language] : [];
    return resolveLang({ ua: nav.userAgent ?? "", param, saved, languages, timeZone });
  } catch {
    return "th";
  }
}

export const lang: Lang = fromBrowser();

export const localeOf = (l: Lang): "th-TH" | "en-GB" => (l === "en" ? "en-GB" : "th-TH");

export const locale: "th-TH" | "en-GB" = localeOf(lang);

/** Switch language: save it and reload. If storage is blocked, reload with ?lang= instead. */
export function setLang(
  next: Lang,
  deps: { storage?: Pick<Storage, "setItem">; location?: Pick<Location, "reload" | "replace" | "href"> } = {},
): void {
  const location = deps.location ?? window.location;
  try {
    (deps.storage ?? window.localStorage).setItem(LANG_KEY, next);
    location.reload();
  } catch {
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    location.replace(url.toString());
  }
}
