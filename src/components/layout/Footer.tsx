import { Link } from "react-router-dom";
import { SITE, LEGAL_LINKS, LOGO_64_URL, copyrightYears } from "@/lib/siteConfig";
import { SocialLinks } from "@/components/layout/SocialLinks";
import { t } from "@/i18n";

const linkCls =
  "inline-flex min-h-9 items-center rounded-lg px-2 text-sm text-text-muted underline-offset-4 transition-colors hover:bg-bg-raised hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

// Persistent footer rendered by AppShell on every page. Sits in normal document
// flow (no position: fixed). Long-form policy text lives on the legal pages, so
// the footer only carries: brand + one-line blurb, legal/contact links, and a
// single copyright / non-affiliation line.
export function Footer() {
  return (
    <footer className="border-t border-border/80 bg-bg-surface px-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-10 sm:px-5 lg:px-6 lg:pb-8">
      <div className="mx-auto w-full max-w-6xl">
        <div className="grid gap-8 md:grid-cols-12 md:gap-10">
          <section aria-labelledby="footer-about" className="space-y-3 md:col-span-6">
            <div className="flex items-center gap-3">
              <img src={LOGO_64_URL} alt="" width={36} height={36} loading="lazy" decoding="async" className="h-9 w-9 shrink-0" />
              <div>
                <h2 id="footer-about" translate="no" className="font-display text-lg font-semibold leading-tight">
                  {SITE.name}
                </h2>
                <p className="text-xs font-medium text-accent">{t(SITE.taglineTh)}</p>
              </div>
            </div>
            <p className="max-w-xl text-sm leading-7 text-text-muted">
              {t("เว็บไซต์ชุมชนและเครื่องมือช่วยวิเคราะห์ข้อมูลสำหรับเกม RoV (Arena of Valor) ใช้ประกอบการตัดสินใจเท่านั้น ข้อมูลอาจเปลี่ยนแปลงตามการอัปเดตของเกม")}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 pt-4">
              <h3 id="footer-follow" className="text-xs font-semibold tracking-wide text-text">
                Follow {SITE.name}
              </h3>
              <SocialLinks />
            </div>
          </section>

          <nav aria-label={t("ข้อมูลและนโยบาย")} className="space-y-3 md:col-span-6">
            <h3 className="px-2 text-xs font-semibold tracking-wide text-text">{t("ข้อมูลและนโยบาย")}</h3>
            <ul className="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3 md:grid-cols-2">
              {LEGAL_LINKS.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className={linkCls}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <p className="mt-8 border-t border-border/70 pt-5 text-xs leading-relaxed text-text-muted">
          © {copyrightYears()} {t("{name}. Independent community project — not affiliated with or endorsed by Garena or the respective copyright and trademark owners. ข้อมูลเป็นการวิเคราะห์ ไม่รับประกันความถูกต้องหรือผลการแข่งขัน", { name: SITE.name })}</p>
      </div>
    </footer>
  );
}
