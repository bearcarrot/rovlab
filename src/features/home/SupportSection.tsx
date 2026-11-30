import { useEffect, useState } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import { Link } from "react-router-dom";
import { EASYDONATE_LOGO_URL, EASYDONATE_URL, KOFI_LOGO_URL, KOFI_URL, SPONSORS_ENABLED } from "@/lib/siteConfig";
import { isAndroidApp } from "@/features/pwa/androidApp";
import { cn } from "@/lib/utils";
import { getPublicSponsors, type PublicSponsor } from "@/services/publicSponsors";
import { t } from "@/i18n";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

const card = "flex flex-col justify-between gap-4 rounded-card border border-border bg-bg-surface p-4";
const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors";

// Donation button: the gold theme button with the provider's own logo (hotlinked, see siteConfig). The logos are
// transparent but drawn for light backgrounds, so their dark parts (Ko-fi cup outline, the word "donate") would vanish
// here; `recolor` lightens them with a CSS filter. Short content so two buttons fit side by side on a 375px phone; the
// accessible name stays the full Thai label. `logoHasName`: the logo already spells the name (Easy Donate lockup),
// otherwise the name is written next to it (Ko-fi cup). If the logo can't load, only the name shows.
// Dark theme only (src/index.css): in the light theme the logos show as drawn.
const RECOLOR = {
  invert: "donate-logo-invert", // dark -> light, hues kept (Ko-fi's heart stays orange)
  white: "donate-logo-white", // whole logo white
} as const;

function DonateLogoLink({
  href,
  logo,
  name,
  recolor,
  logoHasName = false,
}: {
  href: string;
  logo: string;
  name: string;
  recolor: keyof typeof RECOLOR;
  logoHasName?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("สนับสนุนผ่าน {name} (เปิดในแท็บใหม่)", { name })}
      className={cn(btnBase, "min-w-0 border-accent/40 bg-accent/10 px-3 text-accent hover:bg-accent/15", FOCUS)}
    >
      {!failed && (
        <img
          src={logo}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cn("block h-6 w-auto min-w-0 max-w-full shrink object-contain", RECOLOR[recolor])}
        />
      )}
      {(failed || !logoHasName) && <span>{name}</span>}
    </a>
  );
}

// Small, visually secondary blocks at the very bottom of Home (before the shared Footer):
// voluntary donation (Ko-fi / Easy Donate; donors get the permanent "ผู้สนับสนุน" badge, no perks) and, only when
// SPONSORS_ENABLED, active sponsors (managed in /admin) plus commercial sponsor inquiries (/contact?topic=advertising).
// Sponsors are off while the site runs on Vercel Hobby (non-commercial); with the flag off nothing is fetched for them.
// No payment logic, no tracking scripts, no fake sponsors.
// The donation block is hidden in the Google Play app (Play payments policy).
export function SupportSection() {
  const showKofi = Boolean(KOFI_URL) && !isAndroidApp();
  const showEasyDonate = Boolean(EASYDONATE_URL) && !isAndroidApp();
  const [sponsors, setSponsors] = useState<PublicSponsor[]>([]);

  useEffect(() => {
    if (!SPONSORS_ENABLED) return;
    let alive = true;
    void getPublicSponsors().then((s) => {
      if (alive) setSponsors(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section aria-label={t("สนับสนุนและผู้สนับสนุน")} className="grid gap-3 md:grid-cols-2">
      {sponsors.length > 0 && (
        <div className="space-y-2 md:col-span-2">
          <p className="text-xs font-medium tracking-wide text-text-faint">{t("ผู้สนับสนุน")}</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sponsors.map((s) => (
              <li key={s.id}>
                <a
                  href={s.link_url}
                  target="_blank"
                  rel="sponsored noopener noreferrer"
                  className={cn(
                    "flex min-h-14 items-center gap-3 rounded-card border border-border bg-bg-surface p-3 transition-colors hover:border-accent/50",
                    FOCUS
                  )}
                >
                  {s.logo_url && (
                    <img
                      src={s.logo_url}
                      alt=""
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 shrink-0 rounded-lg bg-bg-raised object-contain"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-semibold">{s.name}</span>
                    {s.tagline && <span className="line-clamp-2 block text-xs text-text-muted">{s.tagline}</span>}
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0 text-text-faint" aria-hidden="true" />
                  <span className="sr-only">{t("(เปิดในแท็บใหม่)")}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(showKofi || showEasyDonate) && (
        <div className={cn(card, !SPONSORS_ENABLED && "md:col-span-2")}>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-semibold">{t("ช่วยให้ RoV LAB พัฒนาต่อไป ❤️")}</h2>
            <p className="text-sm leading-relaxed text-text-muted">
              {t("RoV LAB ตั้งใจพัฒนาเครื่องมือสำหรับชุมชน RoV ให้ทุกคนใช้งานได้ฟรี หากคุณชอบเว็บไซต์นี้ สามารถร่วมสนับสนุนค่าเซิร์ฟเวอร์และการพัฒนาฟีเจอร์ใหม่ ๆ ได้ตามความสมัครใจ")}</p>
            <p className="text-xs text-text-faint">
              {t("การสนับสนุนเป็นไปตามความสมัครใจ ไม่มีสิทธิพิเศษหรือฟีเจอร์เพิ่มเติม")}</p>
            <p className="text-xs text-text-faint">{t("ใส่ชื่อผู้ใช้ RoV LAB ในข้อความ เพื่อรับป้ายผู้สนับสนุน")}</p>
          </div>
          <div className={cn("mx-auto grid w-full gap-2 sm:max-w-md", showKofi && showEasyDonate ? "grid-cols-2" : "grid-cols-1")}>
            {showKofi && <DonateLogoLink href={KOFI_URL} logo={KOFI_LOGO_URL} name="Ko-fi" recolor="invert" />}
            {showEasyDonate && <DonateLogoLink href={EASYDONATE_URL} logo={EASYDONATE_LOGO_URL} name="Easy Donate" recolor="white" logoHasName />}
          </div>
        </div>
      )}

      {SPONSORS_ENABLED && (
        <div className={card}>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-semibold">{t("พื้นที่สำหรับผู้สนับสนุน")}</h2>
            <p className="text-sm leading-relaxed text-text-muted">{t("สนใจประชาสัมพันธ์แบรนด์กับชุมชน RoV ติดต่อเราได้")}</p>
            <p className="text-xs text-text-faint">{t("ส่วนนี้สำหรับการโฆษณาเชิงพาณิชย์ แยกจากการบริจาคผ่าน Ko-fi")}</p>
          </div>
          <Link
            to="/contact?topic=advertising"
            className={cn(btnBase, "border-border bg-bg-raised text-text hover:border-accent/50", FOCUS)}
          >
            <Megaphone className="h-4 w-4" aria-hidden="true" /> {" "}{t("สนใจลงโฆษณา")}</Link>
        </div>
      )}
    </section>
  );
}
