// ตรวจแพลตฟอร์มสำหรับคำแนะนำติดตั้งแอป (ฟังก์ชันล้วน ไม่แตะ window จึงทดสอบด้วย node:test ได้)
// ข้อจำกัด: ใช้ User-Agent ซึ่งไม่ตายตัว — ถ้าตรวจพลาด ผู้ใช้ยังเห็นขั้นตอนทั่วไปตามแพลตฟอร์ม

export type InAppBrowser = "line" | "facebook" | null;

export interface InstallEnv {
  ios: boolean;
  inApp: InAppBrowser;
}

export function detectInstallEnv(ua: string, maxTouchPoints = 0): InstallEnv {
  // iPadOS 13+ ส่ง UA แบบ Macintosh จึงใช้จำนวนจุดสัมผัสแยกจาก Mac จริง
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const inApp: InAppBrowser = /\bLine\//.test(ua) ? "line" : /FBAN|FBAV|FB_IAB/.test(ua) ? "facebook" : null;
  return { ios, inApp };
}
