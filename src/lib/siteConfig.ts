// Site-wide constants used by the footer and legal pages.
// Brand name lives here so it can be changed in one place.
export const SITE = {
  name: "RoV LAB",
  // Same voice as the Home eyebrow ("BETTER TOOLS, BETTER WINS") and h1.
  taglineTh: "เครื่องมือดี มีชัยไปกว่าครึ่ง",
  taglineEn: "Better Tools, Better Wins",
  // First year of the project; the footer shows a range once the year passes.
  startYear: 2026,
  // Public contact address for privacy / takedown requests. The legal pages and
  // /contact hide their email line while it's empty.
  contactEmail: "contact.rovlab@gmail.com" as string,
} as const;

// Brand images hosted on Cloudflare R2; paths mirror the retained public/v1/ files for rollback.
export const ASSETS_BASE = "https://assets.rovlab.app";
export const LOGO_64_URL = `${ASSETS_BASE}/v1/logo-64.webp`;
// Supporter badge artwork shown in the badge popover (small version is inlined in SupporterBadge).
export const SUPPORTER_BADGE_URL = `${ASSETS_BASE}/v1/supporter-badge-192.webp`;

// Official Ko-fi page for voluntary donations (Home support block). Set to "" to hide the Ko-fi block.
export const KOFI_URL = "https://ko-fi.com/rovlab" as string;
// Easy Donate page (PromptPay / TrueMoney for Thai supporters), shown next to Ko-fi. Set to "" to hide the button.
export const EASYDONATE_URL = "https://easydonate.app/rovlab" as string;
// Provider logos for the donation buttons, hotlinked from their own CDNs (no copy on R2, nothing served by us).
// If one stops loading, the button shows the provider name instead (SupportSection > DonateLogoLink).
export const KOFI_LOGO_URL = "https://storage.ko-fi.com/cdn/logomarkLogo.png";
export const EASYDONATE_LOGO_URL = "https://nozomi.easydonate.app/ezdn-asset/images/landing/lockup.svg";

// Sponsor logos and the "สนใจลงโฆษณา" block. Off while the site runs on Vercel Hobby (non-commercial use only):
// turning this on shows ads, which needs a commercial plan. Admin sponsor data is kept either way.
export const SPONSORS_ENABLED = false as boolean;

// Date the legal pages were last revised (update when the text changes).
export const LEGAL_UPDATED = "2026-12-17";

export interface FooterLink {
  to: string;
  label: string;
}

// Policy / legal routes (see src/pages/Legal.tsx) plus the contact page.
export const LEGAL_LINKS: FooterLink[] = [
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/terms", label: "Terms of Use" },
  { to: "/disclaimer", label: "Disclaimer" },
  { to: "/data-sources", label: "Data Sources" },
  { to: "/community-guidelines", label: "Community Guidelines" },
  { to: "/contact", label: "Contact" },
];

export type SocialId = "facebook" | "instagram" | "tiktok";

export interface SocialLink {
  id: SocialId; // matches the brand glyph ids in features/profile/ContactAppIcon
  label: string;
  href: string;
}

// Official RoV LAB channels. The only place these URLs live — Footer and Data Sources both read this list.
export const SOCIAL_LINKS: SocialLink[] = [
  { id: "facebook", label: "Facebook", href: "https://fb.com/rovlab" },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/rovlab.app/" },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@rovlab.app" },
];

export function copyrightYears(now: Date = new Date()): string {
  const y = now.getFullYear();
  return y > SITE.startYear ? `${SITE.startYear}–${y}` : String(SITE.startYear);
}
