// Example screenshot for high-rank verification, served from R2 (long browser cache).
// To replace it, upload a new file under a NEW name and change this URL; never overwrite the old one.
const EXAMPLE_SRC = "https://assets.rovlab.app/rank/1794143010421-IMG_7400.png";

/**
 * Always-visible example of the in-game screenshot needed for high-rank verification.
 * Rendered only inside the high-rank verification block; the image is lazy-loaded.
 */
export function RankProofExample() {
  return (
    <figure className="space-y-2 rounded-lg border border-border bg-bg-raised p-3">
      <figcaption className="text-xs font-medium text-accent">ตัวอย่างภาพที่ต้องอัปโหลด</figcaption>
      <img
        src={EXAMPLE_SRC}
        alt="ตัวอย่างภาพหน้าแรงค์ในเกมที่เห็นชื่อแรงค์และ UID ที่ขอบล่าง"
        width={2778}
        height={1284}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded-lg border border-border"
      />
      <ul className="space-y-1 text-[11px] leading-relaxed text-text-muted">
        <li>ต้องเห็นชื่อแรงค์และดาว บนป้ายแรงค์ด้านขวา</li>
        <li>ต้องเห็น UID ที่ขอบล่างของหน้าจอ (ตัวอักษรจาง อย่า crop ออก)</li>
        <li>แคปทั้งหน้าจอจากหน้าแรงค์ที่มีปุ่ม "เกมจัดอันดับ"</li>
      </ul>
    </figure>
  );
}
