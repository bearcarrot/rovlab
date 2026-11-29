import type { Step } from "@/features/draft/DraftOnboarding";
import { t } from "@/i18n";

// แฟลกเดียวใน localStorage แยกจากทัวร์ของ Draft Assistant
export const TIER_TOUR_KEY = "rovlab:tierlist:mine:onboarding:v1";

// ทุกขั้นชี้ element จริงของโหมด “Tier List ของฉัน” (data-tour ใน MyTierListWorkspace / CustomTierBoard)
export const TIER_TOUR_STEPS: Step[] = [
  {
    title: "Tier List ของฉัน คืออะไร?",
    body: () => (
      <p>
        {t("จัดอันดับฮีโร่เองเป็นแถว Tier แล้วแชร์เป็นรูปหรือลิงก์ได้ ร่างบันทึกในเครื่องนี้อัตโนมัติ")}</p>
    ),
  },
  {
    target: "custom-lane-toggle",
    title: "มุมมองจัด Tier ตามเลน",
    body: () => (
      <p>
        {t("เปิด “ตามเลน” เพื่อจัดแยกตามเลน ข้อมูลชุดเดิมยังอยู่ ปิดเพื่อกลับไปบอร์ดปกติ")}</p>
    ),
  },
  {
    target: "custom-pool",
    title: "ฮีโร่ที่ยังไม่ได้จัด",
    body: () => (
      <p>
        {t("ค้นหาหรือกรองฮีโร่ แล้วแตะเพื่อเลือก ตัวที่จัดแล้วจะหายจากรายการนี้")}</p>
    ),
  },
  {
    target: "custom-rows",
    title: "แถว Tier",
    body: () => (
      <div className="space-y-2">
        <p>
          {t("เลือกฮีโร่แล้วแตะชื่อแถวที่ขึ้นด้านล่างจอเพื่อย้ายเข้าแถวนั้น บนคอมลากวางได้เลย")}</p>
        <p className="text-text-muted">
          {t("แตะฮีโร่ที่อยู่ในแถวแล้วเพื่อย้ายแถว เลื่อนซ้าย/ขวา หรือกด “เอาออก”")}</p>
      </div>
    ),
  },
  {
    target: "custom-edit",
    fallback: "custom-rows",
    title: "แก้ไขแถว",
    body: () => (
      <p>
        {t("เปลี่ยนชื่อ สี ลำดับ เพิ่มหรือลบแถว ฮีโร่ในแถวที่ลบจะกลับไปที่รายการที่ยังไม่ได้จัด")}</p>
    ),
  },
  {
    target: "custom-name",
    fallback: "custom-rows",
    title: "ชื่อ Tier List",
    body: () => <p>{t("ตั้งชื่อ Tier List ของคุณ ชื่อนี้จะแสดงบนรูปที่แชร์")}</p>,
  },
  {
    target: "custom-share",
    fallback: "custom-rows",
    title: "แชร์",
    body: () => (
      <p>
        {t("แชร์เป็นรูปได้เมื่อจัดฮีโร่อย่างน้อย 1 ตัว ส่วนการแชร์ลิงก์ต้องเข้าสู่ระบบ")}</p>
    ),
  },
  {
    target: "custom-save",
    title: "บันทึกบนบัญชี",
    body: () => (
      <p>
        {t("เก็บไว้ในบัญชีแบบส่วนตัวหรือเผยแพร่ใน Community (ต้องเข้าสู่ระบบ) · เปิดคู่มือนี้อีกครั้งได้ที่ปุ่ม “วิธีใช้งาน”")}</p>
    ),
  },
];
