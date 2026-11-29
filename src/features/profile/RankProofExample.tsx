import { t } from "@/i18n";
// Example screenshot for high-rank verification, served from R2 (long browser cache).
// To replace it, upload a new file under a NEW name and change this URL; never overwrite the old one.
// The UID digits in this image are censored on purpose.
const EXAMPLE_SRC = "https://assets.rovlab.app/rank/rank-proof-example-v2.webp";

/**
 * Always-visible example of the in-game screenshot needed for high-rank verification.
 * Rendered only inside the high-rank verification block; the image is lazy-loaded.
 */
export function RankProofExample() {
  return (
    <figure className="space-y-2 rounded-lg border border-border bg-bg-raised p-3">
      <figcaption className="text-xs font-medium text-accent">{t("ตัวอย่างภาพที่ต้องอัปโหลด")}</figcaption>
      <img
        src={EXAMPLE_SRC}
        alt={t("ตัวอย่างภาพหน้าแรงค์ในเกมที่เห็นชื่อแรงค์และ UID ที่ขอบล่าง (ปิดตัวเลข UID ไว้)")}
        width={960}
        height={444}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded-lg border border-border"
      />
    </figure>
  );
}
