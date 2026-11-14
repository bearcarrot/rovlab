import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { applyDocumentMeta } from "@/hooks/useDocumentMeta";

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
    title: "RoV Tier List — ฮีโร่ที่แข็งที่สุดตอนนี้ | RoV LAB",
    description: "จัดอันดับฮีโร่ RoV ตาม Tier จากข้อมูลจริง ดูว่าตัวไหนแข็งที่สุดในแพตช์ปัจจุบัน",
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
};

export function RouteMeta() {
  const { pathname } = useLocation();
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isDynamicDetail = /^\/(heroes|learn)\/[^/]+$/.test(path);
  const isShareDetail = /^\/(draft|tier-list)\/[^/]+$/.test(path);

  useEffect(() => {
    if (isDynamicDetail) return; // HeroDetail / GuideDetail ตั้ง meta เองหลังโหลดข้อมูล
    // /draft/<id>: api/share-meta ใส่ meta ของรายการที่แชร์ลง HTML แล้ว (และใส่ marker ไว้) จึงไม่ทับด้วยค่า default
    if (isShareDetail && document.head.querySelector('meta[name="share-meta"]')?.getAttribute("content") === path) return;
    applyDocumentMeta({ ...(PAGES[path] ?? DEFAULT), path });
  }, [path, isDynamicDetail, isShareDetail]);

  return null;
}
