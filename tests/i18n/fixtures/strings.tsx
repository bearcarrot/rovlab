// Scanner fixture (not app code).
import { t } from "./t";
const L = t("ก");
export function A({ x }: { x: string }) {
  const n = "ข้อมูล";
  return (
    <div aria-label="เปิดเมนู" title={t("ทั้งหมด", undefined, "total")}>
      <p>สวัสดี</p>
      {`เอา ${x} ออก`}
      {"ข้ามไป"} {/* i18n-ignore */}
      {t("ปิด")}
      {tr("ปุ่ม")}
      {n}
    </div>
  );
}
export { L };
