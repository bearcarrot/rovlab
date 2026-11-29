import type { HeroBuild } from "@/types/item";
import { t } from "@/i18n";

export const buildSourceLabel = (b: Pick<HeroBuild, "source">) => (b.source === "curated" ? t("บิลด์ทีมงาน RoV LAB") : t("แนวทางทั่วไป (Heuristic)"));

// บิลด์ในระบบเป็นของ RoV LAB เอง ไม่ใช่ข้อมูล Top Server — เกมมีบิลด์ Top 10 Server ของฮีโร่แต่ละตัวที่อัปเดตเรียลไทม์กว่า
export const IN_GAME_TOP_SERVER_NOTE = "บิลด์ Top 10 Server ในเกมอัปเดตไวกว่า ควรดูประกอบด้วย";
