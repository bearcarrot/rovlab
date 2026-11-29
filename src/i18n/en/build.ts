import type { Pack } from "../t.ts";

const pack: Pack = {  // enchantment rules (lib/enchantmentRules)
  "สายหลักเลือกได้ไม่เกิน {PRIMARY_SLOTS} ช่อง": "The main tree allows at most {PRIMARY_SLOTS} slots",
  "สายรองเลือกได้ไม่เกิน {SECONDARY_SLOTS} ช่อง": "The secondary tree allows at most {SECONDARY_SLOTS} slots",
  "มีสองรายการอยู่ในช่องเดียวกัน": "Two entries are in the same slot",
  "หมายเลขช่องไม่ถูกต้อง": "Invalid slot number",
  "มีพลังแฝงที่ไม่พบในฐานข้อมูล": "An enchantment isn't in the database",
  "เลือกพลังแฝงตัวเดียวกันซ้ำไม่ได้": "You can't pick the same enchantment twice",
  "ช่องสายหลัก Tier {sort_order} ต้องเป็นพลังแฝง Tier {sort_order2}": "Main-tree slot Tier {sort_order} must be a Tier {sort_order2} enchantment",
  "พลังแฝงสายหลักต้องมาจากสีเดียวกันทั้งหมด": "Main-tree enchantments must all be the same colour",
  "สายรองต้องไม่ใช่สีเดียวกับสายหลัก": "The secondary tree must be a different colour from the main tree",
  "ช่อง 1 ของสายรองต้องเป็น Tier 1": "Secondary slot 1 must be Tier 1",
  "ต้องเลือกช่อง 1 ของสายรองก่อนช่อง 2": "Pick secondary slot 1 before slot 2",
  "ช่อง 2 สีเดียวกับช่อง 1 ต้องเป็น Tier 2": "Slot 2 in the same colour as slot 1 must be Tier 2",
  "ช่อง 2 คนละสีกับช่อง 1 ต้องเป็น Tier 1 (Tier 2 ต้องสีเดียวกับช่อง 1)": "Slot 2 in a different colour from slot 1 must be Tier 1 (Tier 2 must match slot 1's colour)",
  "ไม่มีช่องนี้": "No such slot",
  "เลือกช่อง 1 ของสายรองก่อน": "Pick secondary slot 1 first",
  "พลังแฝงนี้ยังไม่เปิดใช้ในเกมจริง (inactive / Test Server)": "This enchantment isn't in the live game yet (inactive / Test Server)",
  "ลบช่อง 2 ของสายรองก่อน แล้วค่อยลบช่อง 1": "Remove secondary slot 2 before slot 1",
  "สีนี้ถูกใช้เป็นสายรองอยู่ ลบสายรองสีนั้นก่อน": "This colour is your secondary tree. Remove that secondary first.",
  "เป็นสีของสายหลักอยู่แล้ว": "This is already the main tree's colour",
  "ลบช่อง 2 ของสายรองก่อน จึงจะเปลี่ยนสีช่อง 1 ได้": "Remove secondary slot 2 before changing slot 1's colour",
  "โหลดสถิติไอเทมไม่สำเร็จ": "Couldn't load item stats",
};

export default pack;
