// Example screenshot for high-rank verification, served from R2 (long browser cache).
// To replace it, upload a new file under a NEW name and change this URL; never overwrite the old one.
const EXAMPLE_SRC = "https://assets.rovlab.app/rank/1794143010421-IMG_7400.png";

/**
 * Collapsible example of the in-game screenshot needed for high-rank verification.
 * The image sits inside a closed <details>, so it is lazy and normally not requested
 * until the user opens it.
 */
export function RankProofExample() {
  return (
    <details className="rounded-lg border border-border bg-bg-raised">
      <summary className="flex min-h-10 cursor-pointer list-none items-center px-3 py-2 text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">
        ดูตัวอย่างภาพที่ต้องอัปโหลด
      </summary>
      <div className="space-y-2 px-3 pb-3">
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
      </div>
    </details>
  );
}
