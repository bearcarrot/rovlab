import type { LucideIcon } from "lucide-react";
import {
  BookOpen, CircleDot, Compass, Crown, Droplets, Eye, Footprints, Globe, Heart,
  Hourglass, Link, Moon, RefreshCw, Scale, Shield, Sprout, Star, Sun,
  Swords, Wand2, Zap, Bell,
} from "lucide-react";

export type FortuneCard = {
  id: string;
  number: string;
  name: string;
  icon: LucideIcon;
  imageUrl: string;
  fortune: string;
};

// Original Rider–Waite–Smith Major Arcana scans by Pamela Colman Smith.
// Wikimedia Commons lists these historical card images as public domain.
const commonsCard = (filename: string) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(filename)}?width=420`;

export const FORTUNE_DECK: FortuneCard[] = [
  { id: "fool", number: "0", name: "The Fool", imageUrl: commonsCard("00 Fool.png"), icon: Footprints, fortune: "วันนี้เหมาะกับการลองฮีโร่หรือแผนใหม่ แต่ควรเล่นอย่างมีสติ" },
  { id: "magician", number: "I", name: "The Magician", imageUrl: commonsCard("01 Magician.png"), icon: Wand2, fortune: "จังหวะใช้สกิลและคอมโบกำลังเข้าที่ เลือกเปิดไฟต์ให้แม่น" },
  { id: "high-priestess", number: "II", name: "The High Priestess", imageUrl: commonsCard("02 High Priestess.png"), icon: Eye, fortune: "สังเกตตำแหน่งศัตรูให้ดี ข้อมูลบนแผนที่สำคัญกว่าการเดา" },
  { id: "empress", number: "III", name: "The Empress", imageUrl: commonsCard("03 Empress.png"), icon: Sprout, fortune: "ช่วยเพื่อนคุมเลนและเก็บ Objective แล้วเกมจะง่ายขึ้น" },
  { id: "emperor", number: "IV", name: "The Emperor", imageUrl: commonsCard("04 Emperor.png"), icon: Crown, fortune: "วันนี้เหมาะกับการคุมจังหวะทีม อย่าลังเลเมื่อถึงเวลาเปิดไฟต์" },
  { id: "hierophant", number: "V", name: "The Hierophant", imageUrl: commonsCard("05 Hierophant.png"), icon: BookOpen, fortune: "เล่นตามหน้าที่ของตำแหน่ง และสื่อสารแผนให้ทีมเข้าใจ" },
  { id: "lovers", number: "VI", name: "The Lovers", imageUrl: commonsCard("06 Lovers.png"), icon: Heart, fortune: "วันนี้การเล่นเข้าขากันสำคัญกว่าการโชว์เดี่ยว" },
  { id: "chariot", number: "VII", name: "The Chariot", imageUrl: commonsCard("07 Chariot.png"), icon: Swords, fortune: "มีจังหวะบุกที่ดี รอให้เพื่อนพร้อมก่อนเข้าปะทะ" },
  { id: "strength", number: "VIII", name: "Strength", imageUrl: commonsCard("08 Strength.png"), icon: Shield, fortune: "ยืนตำแหน่งให้ดี อย่าใช้สกิลสำคัญพร่ำเพรื่อ" },
  { id: "hermit", number: "IX", name: "The Hermit", imageUrl: commonsCard("09 Hermit.png"), icon: Compass, fortune: "ฟาร์มอย่างมีจังหวะ มองแผนที่ก่อนตัดสินใจเดินเกม" },
  { id: "wheel-of-fortune", number: "X", name: "Wheel of Fortune", imageUrl: commonsCard("10 Wheel of Fortune.png"), icon: CircleDot, fortune: "จังหวะเกมเปลี่ยนได้เสมอ อย่าประมาทเมื่อกำลังได้เปรียบ" },
  { id: "justice", number: "XI", name: "Justice", imageUrl: commonsCard("11 Justice.png"), icon: Scale, fortune: "เลือกไฟต์จากความได้เปรียบ อย่าฝืนสู้ในจังหวะเสียเปรียบ" },
  { id: "hanged-man", number: "XII", name: "The Hanged Man", imageUrl: commonsCard("12 Hanged Man.png"), icon: Hourglass, fortune: "ถอยหนึ่งก้าวเพื่อรักษาชีวิต แล้วกลับมาเล่นจังหวะถัดไป" },
  { id: "death", number: "XIII", name: "Death", imageUrl: commonsCard("13 Death.png"), icon: RefreshCw, fortune: "ถึงเวลาเปลี่ยนแผนหรือไอเทมให้เหมาะกับสถานการณ์" },
  { id: "temperance", number: "XIV", name: "Temperance", imageUrl: commonsCard("14 Temperance.png"), icon: Droplets, fortune: "จัดสมดุลการฟาร์ม การช่วยทีม และการเก็บ Objective" },
  { id: "devil", number: "XV", name: "The Devil", imageUrl: commonsCard("15 Devil.png"), icon: Link, fortune: "อย่าไล่เก็บคิลจนหลุดตำแหน่งและเสีย Objective" },
  { id: "tower", number: "XVI", name: "The Tower", imageUrl: commonsCard("16 The Tower.png"), icon: Zap, fortune: "ระวังเกมพลิก อย่าประมาทแม้กำลังนำอยู่" },
  { id: "star", number: "XVII", name: "The Star", imageUrl: commonsCard("17 Star.png"), icon: Star, fortune: "วันนี้มีโอกาสเจอจังหวะทีมเวิร์กที่ดี จงเปิดใจเล่นร่วมกัน" },
  { id: "moon", number: "XVIII", name: "The Moon", imageUrl: commonsCard("18 Moon.png"), icon: Moon, fortune: "ข้อมูลยังไม่ครบ อย่าเดินเข้าพื้นที่มืดเพียงลำพัง" },
  { id: "sun", number: "XIX", name: "The Sun", imageUrl: commonsCard("19 Sun.png"), icon: Sun, fortune: "จังหวะทีมกำลังสดใส ใช้ความได้เปรียบปิดเกมอย่างรอบคอบ" },
  { id: "judgement", number: "XX", name: "Judgement", imageUrl: commonsCard("20 Judgement.png"), icon: Bell, fortune: "ทบทวนจังหวะพลาดจากเกมก่อน แล้วนำมาแก้ไขในเกมนี้" },
  { id: "world", number: "XXI", name: "The World", imageUrl: commonsCard("21 World.png"), icon: Globe, fortune: "เล่นตามแผนจนจบ อย่าหยุดโฟกัสก่อนป้อมสุดท้ายแตก" },
];

export type DailyFortuneState = {
  date: string;
  choices: string[];
  selectedCardId: string | null;
};

export const DAILY_FORTUNE_STORAGE_KEY = "rovlab:daily-fortune:v1";

export function getBangkokDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function drawDailyChoices(random: () => number = Math.random): string[] {
  const pool = FORTUNE_DECK.map((card) => card.id);
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
  }
  return pool.slice(0, 3);
}

export function createDailyFortuneState(date = getBangkokDateKey(), random: () => number = Math.random): DailyFortuneState {
  return { date, choices: drawDailyChoices(random), selectedCardId: null };
}
