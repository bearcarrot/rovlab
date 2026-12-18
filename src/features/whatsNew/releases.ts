// "มีอะไรใหม่" release notes, newest first. Shown once per major/minor release and from the menu.
// Only versions ending in .0 are announced; patch releases do not get separate entries.
//
// Add a dated entry when a new MAJOR.MINOR.0 release ships, in the same PR as CHANGELOG.md.
// (tests/whatsNew/releases.test.ts verifies that every entry ends in .0 and the newest matches package.json's MAJOR.MINOR.)
// - Write for players, in Thai, one short sentence per item (docs/Design.md §8). Only what they can see or use.
// - Nothing to announce (internal-only release): add the entry with `items: []`; no popup appears.
// - Anything about donating needs `hideInAndroidApp: true` (Google Play payments policy; the donation buttons are hidden there too).
//   Use it as well for things that don't exist in the app (e.g. the install button).

export type ReleaseItem = { text: string; hideInAndroidApp?: true };
export type Release = { version: string; date: string; path: string; items: ReleaseItem[] };

export const RELEASES: Release[] = [
  {
    version: "1.8.0",
    date: "2026-12-17",
    path: "/find-friend",
    items: [
      { text: "เพิ่ม Find Your Friend ค้นหาเพื่อนจากแรงก์ เลน และเวลาที่เล่น พร้อมปัดหรือกด Like/Pass" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
      { text: "เปิดเผยชื่อในเกมและช่องทางติดต่อเฉพาะเมื่อ Match กัน และบล็อกหรือยกเลิก Match เพื่อปิดการเข้าถึงได้" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
      { text: "เพิ่มระบบรายงานโปรไฟล์ผู้เล่นให้ทีมงานตรวจสอบ" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
    ], // i18n-ignore: player-facing release notes are intentionally Thai-only
  },
  {
    version: "1.7.0",
    date: "2026-12-12",
    path: "/draft",
    items: [
      { text: "Coach AI ตอบเรื่องฮีโร่ ไอเทม และแพตช์แม่นยำขึ้น พร้อมใช้คำแก้ไขที่ทีมงานตรวจแล้ว" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
      { text: "Draft Assistant ใช้ฮีโร่โปรดช่วยจัดอันดับคำแนะนำ และแก้ไขฮีโร่หลังดราฟต์เสร็จได้" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
      { text: "แยกการตั้งค่า First Pick ออกจากช่วงแบน และตรวจ Combo ไม่ให้ซ้ำเลน" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
      { text: "วิเคราะห์เกมเลือกรูปได้ครั้งละไม่เกิน 3 รูป พร้อมแสดงโควต้าคงเหลือ" }, // i18n-ignore: player-facing release notes are intentionally Thai-only
    ], // i18n-ignore: player-facing release notes are intentionally Thai-only
  },
  {
    version: "1.6.0",
    date: "2026-12-08",
    path: "/macro",
    items: [{ text: "เพิ่ม Macro Planner วางตำแหน่งฮีโร่ทั้งสองทีม วาดเส้นทาง และจำลองแผนเป็น Step พร้อมบันทึกในเครื่อง" }], // i18n-ignore: player-facing release notes are intentionally Thai-only
  },
  {
    version: "1.5.0",
    date: "2026-11-30",
    path: "/settings",
    items: [{ text: "เพิ่มธีมสว่าง ตั้งต้นตามระบบของเครื่อง เปลี่ยนเป็นมืดหรือสว่างได้ในหน้าตั้งค่า" }],
  },
  {
    version: "1.4.0",
    date: "2026-11-29",
    path: "/settings",
    items: [{ text: "เลือกภาษาอังกฤษได้แล้วในหน้าตั้งค่า" }],
  },
  {
    version: "1.3.0",
    date: "2026-11-28",
    path: "/combo",
    items: [
      {
        text: "ป้าย “ผู้สนับสนุน” ข้างชื่อ สำหรับคนที่บริจาคให้ RoV LAB บริจาคเท่าไรก็ได้ ได้ถาวร · ใส่ชื่อผู้ใช้ RoV LAB ในข้อความตอนบริจาค",
        hideInAndroidApp: true,
      },
      { text: "บริจาคผ่าน Easy Donate ได้แล้วที่หน้าแรก คู่กับ Ko-fi", hideInAndroidApp: true },
      { text: "การ์ด Combo แสดงรูปโปรไฟล์และป้ายยืนยันตัวตนของผู้สร้าง" },
      { text: "หน้าแจ้งเตือนตอนไม่มีเน็ตดูง่ายขึ้น บอกสิ่งที่ลองตรวจสอบได้ และกดลองอีกครั้งเพื่อเปิดหน้าเดิม" },
      { text: "หน้าต่าง “มีอะไรใหม่” แบบนี้ จะขึ้นครั้งเดียวเมื่อมีเวอร์ชันใหม่ · เปิดดูย้อนหลังได้จากเมนู" },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-27",
    path: "/tier-list",
    items: [
      { text: "เปิดหน้าตอนไม่มีเน็ต จะเห็นหน้าแจ้งเตือนภาษาไทยแทนหน้า error ของเบราว์เซอร์" },
      {
        text: "ติดตั้ง RoV LAB เป็นแอปบนมือถือได้ พร้อมทางลัดไป Tier List, Draft Assistant, Counter Pick และฮีโร่ทั้งหมด",
        hideInAndroidApp: true,
      },
      { text: "แก้ปัญหาบันทึกโปรไฟล์ไม่ได้ (ชื่อที่แสดง, แนะนำตัว, ฮีโร่และเลนที่ชอบ)" },
      { text: "ข้อความใน Draft Assistant, วิเคราะห์เกม, Tier List และ Item Build สั้นลง อ่านง่ายขึ้นบนมือถือ" },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-21",
    path: "/stats",
    items: [
      { text: "ดูสถิติฮีโร่ระดับ Pro จากรายการแข่งขันล่าสุด เช่น RPL, AIC และ TPL" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
      { text: "ตั้งค่าเลนที่ถนัดในโปรไฟล์ได้ตรงกับตำแหน่งในเกม" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
      { text: "ปรับเมนู Sidebar และ Mobile Drawer พร้อมการตั้งค่าให้เข้าถึงง่ายขึ้น" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
      { text: "ปรับปรุง Community, Coach AI, Favorites และ Build ให้ใช้งานต่อเนื่องขึ้น" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
      { text: "ปรับปรุง Match Analytics การจัดทีม และตัวกรองประวัติการเล่น" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
      { text: "แชร์ภาพ Tier List และใช้งาน Picture-in-Picture ได้" }, // i18n-ignore: historical player-facing release notes are intentionally Thai-only
    ], // i18n-ignore: historical player-facing release notes are intentionally Thai-only
  },
];
