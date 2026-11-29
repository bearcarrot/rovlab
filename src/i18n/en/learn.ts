import type { Pack } from "../t.ts";

const pack: Pack = {  // guide validation (services)
  "ชื่อคู่มือต้องยาว 4–100 ตัวอักษร": "Guide title must be 4–100 characters",
  "คำโปรยต้องไม่เกิน 240 ตัวอักษร": "The summary can be at most 240 characters",
  "กรุณาเพิ่มเนื้อหาคู่มือ": "Add some guide content",
  "เนื้อหายาวเกิน 20,000 ตัวอักษร": "Content is longer than 20,000 characters",
  "URL รูปปกไม่ถูกต้อง": "Invalid cover image URL",
  "รูปปกต้องเป็น HTTPS จาก assets.rovlab.app เท่านั้น": "The cover image must be HTTPS from assets.rovlab.app",
  "บันทึกไม่สำเร็จ อาจถูกซ่อนโดยทีมงานหรือไม่มีสิทธิ์แก้ไข": "Couldn't save. It may be hidden by the team, or you can't edit it.",
  "ลบไม่สำเร็จ ไม่พบคู่มือหรือไม่มีสิทธิ์": "Couldn't delete. The guide wasn't found, or you can't delete it.",
  "เนื้อหาฉบับเต็มของคู่มือนี้กำลังอยู่ระหว่างจัดทำ": "The full version of this guide is being written",
  "เนื้อหาของคู่มือนี้ยังว่างอยู่": "This guide has no content yet",
};

export default pack;
