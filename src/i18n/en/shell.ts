import type { Pack } from "../t.ts";

const plural = (n: number | string, one: string, many: string) => (Number(n) === 1 ? one : many.replace("{n}", String(n)));

const pack: Pack = {
  // lib/timeAgo
  "เมื่อสักครู่": "just now",
  "{n} นาทีที่แล้ว": ({ n }) => plural(n, "1 minute ago", "{n} minutes ago"),
  "{n} ชั่วโมงที่แล้ว": ({ n }) => plural(n, "1 hour ago", "{n} hours ago"),
  "{n} วันที่แล้ว": ({ n }) => plural(n, "1 day ago", "{n} days ago"),
};

export default pack;
