// Short relative time used everywhere in the app (comments, notifications, Community Draft / Tier List, videos):
// "เมื่อสักครู่", "5 นาทีที่แล้ว", "3 ชั่วโมงที่แล้ว", "2 วันที่แล้ว", then a short date after 30 days.
// English comes from the shell pack ("just now", "5 minutes ago" …). `now` and `lng` are injectable for tests.
// features/community/format.ts re-exports this function, and node tests import it: relative .ts imports only.
import { lang, localeOf, type Lang } from "../i18n/lang.ts";
import { translate } from "../i18n/t.ts";

export function timeAgo(iso: string, now: number = Date.now(), lng: Lang = lang): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return translate(lng, "เมื่อสักครู่");
  const m = Math.floor(s / 60);
  if (m < 60) return translate(lng, "{n} นาทีที่แล้ว", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return translate(lng, "{n} ชั่วโมงที่แล้ว", { n: h });
  const d = Math.floor(h / 24);
  if (d < 30) return translate(lng, "{n} วันที่แล้ว", { n: d });
  return new Date(t).toLocaleDateString(localeOf(lng), { day: "numeric", month: "short", year: "numeric" });
}
