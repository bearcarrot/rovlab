import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { applyDocumentMeta } from "@/hooks/useDocumentMeta";
import { t } from "@/i18n";

interface PageMeta {
  title: string;
  description: string;
}

const DEFAULT: PageMeta = {
  title: "RoV LAB — วิเคราะห์เกม RoV เพื่อเก่งขึ้นจริง",
  description: "RoV LAB: วิเคราะห์ Hero, Counter, Draft และ Build ของ RoV ด้วยข้อมูลจริง",
};

// หน้า static: ตั้ง title/description แยกรายหน้า (หน้า /heroes/:slug และ /learn/:slug ให้หน้านั้นตั้งเอง)
const PAGES: Record<string, PageMeta> = {
  "/": DEFAULT,
  "/heroes": {
    title: "ฮีโร่ RoV ทั้งหมด — สถิติ Win Rate Pick Rate Ban Rate | RoV LAB",
    description: "รวมฮีโร่ RoV ทุกตัว พร้อมสถิติ Win Rate, Pick Rate, Ban Rate ตำแหน่ง เลน และระดับความยาก",
  },
  "/tier-list": {
    title: "RoV Tier List — ฮีโร่ที่เก่งที่สุดตอนนี้ | RoV LAB",
    description: "จัดอันดับฮีโร่ RoV ตาม Tier จากข้อมูลจริง ดูว่าตัวไหนเก่งที่สุดในแพตช์ปัจจุบัน",
  },
  "/counter-pick": {
    title: "RoV Counter Pick — เลือกฮีโร่ชนะทางคู่ต่อสู้ | RoV LAB",
    description: "เลือกฮีโร่ที่ชนะทางศัตรูใน RoV ดูว่าตัวไหนแพ้ทางใคร พร้อมเหตุผล",
  },
  "/combo": {
    title: "RoV Combo — ฮีโร่ที่เล่นคู่กันแล้วแรง | RoV LAB",
    description: "รวม Combo ฮีโร่ RoV 2–5 ตัวที่เล่นด้วยกันแล้วเสริมกัน พร้อมวิธีต่อสกิล สร้าง Combo ของตัวเองและแบ่งปันให้ Community",
  },
  "/matchup": {
    title: "RoV Matchup — เปรียบเทียบฮีโร่ทีละคู่ | RoV LAB",
    description: "เปรียบเทียบฮีโร่ RoV สองตัว ดูว่าใครได้เปรียบในแมตช์อัปนั้น",
  },
  "/draft": {
    title: "RoV Draft Assistant — ช่วยวางแผนแบนและเลือกฮีโร่ | RoV LAB",
    description: "เครื่องมือช่วยวางแผน Draft ใน RoV แนะนำการแบนและการเลือกฮีโร่",
  },
  "/stats": {
    title: "สถิติ RoV — Win Rate Pick Rate Ban Rate | RoV LAB",
    description: "ดูสถิติฮีโร่ RoV ทั้งหมด จัดเรียงตาม Win Rate, Pick Rate และ Ban Rate",
  },
  "/learn": {
    title: "คู่มือ RoV — บทความสอนเล่น | RoV LAB",
    description: "บทความและคู่มือสอนเล่น RoV ตั้งแต่พื้นฐานไปจนถึงเทคนิคเพิ่มแรงค์",
  },
  "/build": {
    title: "Item Build RoV — บิลด์แนะนำและ Community Build | RoV LAB",
    description: "บิลด์แนะนำรายฮีโร่ใน RoV พร้อมสร้างบิลด์ของตัวเองและแบ่งปัน Community Build",
  },
  "/game-data": {
    title: "คลังข้อมูลเกม RoV — ไอเทม รูน สกิลชาเลนเจอร์ พลังแฝง | RoV LAB",
    description: "รวมไอเทม รูน สกิลชาเลนเจอร์ และพลังแฝงของ RoV ที่ตรวจสอบกับเกมแล้ว",
  },
  "/patch-notes": {
    title: "Patch Notes — ประวัติการอัปเดต RoV | RoV LAB",
    description: "รวมประวัติการปรับสมดุลฮีโร่ของ RoV แยกตามแพตช์ พร้อมรายละเอียด Buff, Nerf, Adjust และ Rework",
  },
  "/contact": {
    title: "ติดต่อ RoV LAB — ส่งคำถามและข้อเสนอแนะ",
    description: "ติดต่อทีมงาน RoV LAB เพื่อสอบถาม แจ้งปัญหา ส่งข้อเสนอแนะ หรือพูดคุยเรื่องความร่วมมือ",
  },
  "/privacy": {
    title: "Privacy Policy — นโยบายความเป็นส่วนตัว | RoV LAB",
    description: "อ่านนโยบายความเป็นส่วนตัวของ RoV LAB วิธีเก็บ ใช้ เปิดเผย และปกป้องข้อมูลของผู้ใช้งาน",
  },
  "/terms": {
    title: "Terms of Use — ข้อกำหนดการใช้งาน | RoV LAB",
    description: "ข้อกำหนดและเงื่อนไขการใช้งานเว็บไซต์ RoV LAB และเครื่องมือสำหรับผู้เล่น RoV",
  },
  "/disclaimer": {
    title: "Disclaimer — ข้อจำกัดความรับผิดชอบ | RoV LAB",
    description: "ข้อจำกัดความรับผิดชอบเกี่ยวกับข้อมูล สถิติ คำแนะนำ และเครื่องมือต่าง ๆ บน RoV LAB",
  },
  "/data-sources": {
    title: "Data Sources — แหล่งที่มาของข้อมูล | RoV LAB",
    description: "ตรวจสอบแหล่งที่มาของข้อมูลเกม RoV สถิติ การปรับสมดุล และข้อมูลที่ใช้บน RoV LAB",
  },
  "/community-guidelines": {
    title: "Community Guidelines — แนวทางชุมชน | RoV LAB",
    description: "แนวทางการใช้งานพื้นที่ชุมชน RoV LAB สำหรับการโพสต์ แบ่งปัน และโต้ตอบกับผู้เล่นคนอื่น",
  },
  "/matches": {
    title: "วิเคราะห์เกม RoV — แมตช์ของฉัน | RoV LAB",
    description: "ดูประวัติและวิเคราะห์ผลการแข่งขัน RoV ที่บันทึกไว้ในบัญชีของคุณ",
  },
  "/settings": {
    title: "ตั้งค่า RoV LAB — การแสดงผลและบัญชีผู้ใช้",
    description: "จัดการธีม การเคลื่อนไหว และการตั้งค่าการใช้งาน RoV LAB",
  },
  "/favorites": {
    title: "รายการโปรด — ฮีโร่และข้อมูลที่บันทึกไว้ | RoV LAB",
    description: "รวมฮีโร่และเนื้อหาที่คุณบันทึกไว้เพื่อกลับมาดูได้สะดวก",
  },
  "/notifications": {
    title: "การแจ้งเตือน — RoV LAB",
    description: "ติดตามการแจ้งเตือนและกิจกรรมที่เกี่ยวข้องกับบัญชี RoV LAB ของคุณ",
  },
  "/feed": {
    title: "ฟีดผู้เล่นที่ติดตาม — RoV LAB",
    description: "ดูผลงานและกิจกรรมล่าสุดจากผู้เล่นที่คุณติดตามบน RoV LAB",
  },
  "/profile": {
    title: "แก้ไขโปรไฟล์ — RoV LAB",
    description: "จัดการชื่อ รูปโปรไฟล์ ข้อมูลเกม และช่องทางติดต่อของคุณ",
  },
  "/admin": {
    title: "ศูนย์จัดการ — RoV LAB",
    description: "เครื่องมือจัดการข้อมูล เนื้อหา และการตรวจสอบภายใน RoV LAB",
  },
  "/login": {
    title: "เข้าสู่ระบบ — RoV LAB",
    description: "เข้าสู่ระบบ RoV LAB เพื่อจัดการโปรไฟล์ บันทึกผลงาน และใช้เครื่องมือชุมชน",
  },
  "/register": {
    title: "สมัครสมาชิก — RoV LAB",
    description: "สร้างบัญชี RoV LAB เพื่อบันทึกแมตช์ จัดการโปรไฟล์ และแบ่งปันผลงาน",
  },
  "/forgot-password": {
    title: "ลืมรหัสผ่าน — RoV LAB",
    description: "ขอลิงก์สำหรับตั้งรหัสผ่านบัญชี RoV LAB ใหม่",
  },
  "/reset-password": {
    title: "ตั้งรหัสผ่านใหม่ — RoV LAB",
    description: "กำหนดรหัสผ่านใหม่สำหรับบัญชี RoV LAB ของคุณ",
  },
  "/discord/link": {
    title: "เชื่อมบัญชี Discord — RoV LAB",
    description: "เชื่อมบัญชี RoV LAB กับ Discord เพื่อใช้งานระบบชุมชน",
  },
  "/learn/create": {
    title: "เขียนคู่มือ RoV — RoV LAB",
    description: "สร้างและเผยแพร่คู่มือการเล่น RoV ให้กับชุมชน",
  },
  "/learn/my": {
    title: "คู่มือของฉัน — RoV LAB",
    description: "จัดการคู่มือ RoV ที่คุณเขียนและเผยแพร่",
  },
};

export function RouteMeta() {
  const { pathname } = useLocation();
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isDynamicDetail =
    /^\/heroes\/[^/]+$/.test(path) ||
    /^\/learn\/(?!create$|my$)[^/]+$/.test(path) ||
    /^\/build\/view\/[^/]+$/.test(path) ||
    /^\/game-data\/[^/]+\/[^/]+$/.test(path) ||
    /^\/players\/[^/]+$/.test(path) ||
    /^\/@[^/]+$/.test(path);
  const isShareDetail = /^\/(draft|tier-list)\/[^/]+$/.test(path);
  const isEditorDetail = /^\/(build|learn)\/edit\/[^/]+$/.test(path);

  useEffect(() => {
    if (isDynamicDetail) return; // detail pages set their own title after loading content
    if (isEditorDetail) {
      applyDocumentMeta({
        title: path.startsWith("/build/") ? t("แก้ไข Item Build — RoV LAB") : t("แก้ไขคู่มือ RoV — RoV LAB"),
        description: t("แก้ไขเนื้อหาที่คุณสร้างไว้บน RoV LAB"),
        path,
      });
      return;
    }
    // /draft/<id>: api/share-meta ใส่ meta ของรายการที่แชร์ลง HTML แล้ว (และใส่ marker ไว้) จึงไม่ทับด้วยค่า default
    if (isShareDetail && document.head.querySelector('meta[name="share-meta"]')?.getAttribute("content") === path) return;
    const meta = PAGES[path] ?? DEFAULT;
    applyDocumentMeta({ ...meta, title: t(meta.title), description: t(meta.description), path });
  }, [path, isDynamicDetail, isShareDetail, isEditorDetail]);

  return null;
}
