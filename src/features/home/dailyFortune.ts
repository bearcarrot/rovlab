export type FortuneCard = {
  id: string;
  number: string;
  name: string;
  imageUrl: string;
  fortune: string;
};

// Higher-fidelity, colour-restored 1910 Rider–Waite–Smith scans by Pamela Colman Smith.
// Wikimedia Commons identifies this historical deck as public domain.
const commonsCard = (filename: string) =>
  `https://assets.rovlab.app/tarot/${filename.replace(/^RWS Tarot /, "RWS_Tarot_").replace(/ /g, "_")}`;

export const FORTUNE_DECK: FortuneCard[] = [
  { id: "fool", number: "0", name: "The Fool", imageUrl: commonsCard("RWS Tarot 00 Fool.jpg"), fortune: "เกมวันนี้อาจมีอะไรใหม่ ๆ รออยู่ อย่ากลัวที่จะลองฮีโร่หรือวิธีเล่นที่ไม่คุ้นเคย บางทีโอกาสดี ๆ ก็เริ่มจากการกล้าลองนี่แหละ" },
  { id: "magician", number: "I", name: "The Magician", imageUrl: commonsCard("RWS Tarot 01 Magician.jpg"), fortune: "วันนี้คุณมีของอยู่ในมือครบแล้ว ทั้งฝีมือ จังหวะ และความรู้ อยู่ที่ว่าจะใช้มันได้ดีแค่ไหน ถึงเวลาปล่อยของให้ทีมเห็นแล้ว" },
  { id: "high-priestess", number: "II", name: "The High Priestess", imageUrl: commonsCard("RWS Tarot 02 High Priestess.jpg"), fortune: "บางอย่างในเกมอาจไม่ได้เป็นอย่างที่เห็น เชื่อสัญชาตญาณตัวเองไว้บ้าง สังเกตแมพให้ดี เพราะข้อมูลที่ยังไม่เห็นอาจสำคัญที่สุด" },
  { id: "empress", number: "III", name: "The Empress", imageUrl: commonsCard("RWS Tarot 03 Empress.jpg"), fortune: "วันนี้มีโอกาสเติบโตและได้รับการสนับสนุน อย่าลืมแบ่งความได้เปรียบให้เพื่อนด้วย เพราะทีมที่แข็งแกร่งไม่ได้เกิดจากคนเก่งแค่คนเดียว" },
  { id: "emperor", number: "IV", name: "The Emperor", imageUrl: commonsCard("RWS Tarot 04 Emperor.jpg"), fortune: "ถึงเวลาคุมเกมให้อยู่มือ อย่าปล่อยให้สถานการณ์พาไปเรื่อย ๆ ถ้าคุณเห็นทิศทางที่ดีแล้ว ก็กล้าตัดสินใจและพาทีมเดินไปด้วยกัน" },
  { id: "hierophant", number: "V", name: "The Hierophant", imageUrl: commonsCard("RWS Tarot 05 Hierophant.jpg"), fortune: "บางครั้งการเล่นตามพื้นฐานก็พาไปถึงชัยชนะได้ดี อย่ามองข้ามหน้าที่ของตำแหน่ง และถ้ามีอะไรที่ยังไม่รู้ ลองเรียนรู้จากคนที่มีประสบการณ์" },
  { id: "lovers", number: "VI", name: "The Lovers", imageUrl: commonsCard("RWS Tarot 06 Lovers.jpg"), fortune: "เกมวันนี้อาจไม่ได้วัดกันที่ฝีมืออย่างเดียว แต่เป็นเรื่องของการเลือกและความเข้าใจกันด้วย เล่นให้เข้าขากับเพื่อน แล้วอย่าตัดสินใจเพียงเพราะอยากเด่นคนเดียว" },
  { id: "chariot", number: "VII", name: "The Chariot", imageUrl: commonsCard("RWS Tarot 07 Chariot.jpg"), fortune: "ถ้ารู้ว่าควรไปทางไหน ก็อย่าปล่อยให้ความลังเลหยุดคุณไว้ เดินเกมอย่างมั่นใจ แต่จำไว้ว่าการพุ่งไปข้างหน้าต้องรู้จักควบคุมทิศทางด้วย" },
  { id: "strength", number: "VIII", name: "Strength", imageUrl: commonsCard("RWS Tarot 08 Strength.jpg"), fortune: "ไม่จำเป็นต้องชนะทุกจังหวะด้วยความดุดัน บางครั้งคนที่ใจเย็นและรู้จักควบคุมตัวเองต่างหากที่จะเป็นฝ่ายได้เปรียบ" },
  { id: "hermit", number: "IX", name: "The Hermit", imageUrl: commonsCard("RWS Tarot 09 Hermit.jpg"), fortune: "วันนี้อาจต้องใช้เวลากับตัวเองสักหน่อย ลองทบทวนสิ่งที่ทำพลาดและเรียนรู้จากเกมที่ผ่านมา ไม่จำเป็นต้องรีบร้อนตามจังหวะของคนอื่นเสมอไป" },
  { id: "wheel-of-fortune", number: "X", name: "Wheel of Fortune", imageUrl: commonsCard("RWS Tarot 10 Wheel of Fortune.jpg"), fortune: "สถานการณ์ในเกมเปลี่ยนได้ตลอด จากที่เสียเปรียบก็อาจกลับมาชนะได้ หรือจากที่นำอยู่ก็อาจพลาดได้เหมือนกัน เตรียมตัวให้พร้อมรับทุกจังหวะ" },
  { id: "justice", number: "XI", name: "Justice", imageUrl: commonsCard("RWS Tarot 11 Justice.jpg"), fortune: "ทุกการตัดสินใจมีผลตามมา วันนี้ลองมองสถานการณ์ตามความเป็นจริง อย่าเข้าข้างตัวเองมากเกินไป เพราะการเลือกที่ถูกต้องอาจสำคัญกว่าการเอาชนะตรงหน้า" },
  { id: "hanged-man", number: "XII", name: "The Hanged Man", imageUrl: commonsCard("RWS Tarot 12 Hanged Man.jpg"), fortune: "บางครั้งการหยุดรอไม่ได้แปลว่าคุณกำลังเสียเวลา ลองเปลี่ยนมุมมองหรือยอมถอยออกมาสักก้าว แล้วคุณอาจเห็นทางออกที่ก่อนหน้านี้มองไม่เจอ" },
  { id: "death", number: "XIII", name: "Death", imageUrl: commonsCard("RWS Tarot 13 Death.jpg"), fortune: "ถึงเวลาปล่อยบางอย่างที่ไม่เวิร์กไปแล้ว อย่ายึดติดกับแผนเดิมหรือวิธีเล่นเดิมมากเกินไป การเปลี่ยนแปลงครั้งนี้อาจเป็นจุดเริ่มต้นของเกมที่ดีกว่า" },
  { id: "temperance", number: "XIV", name: "Temperance", imageUrl: commonsCard("RWS Tarot 14 Temperance.jpg"), fortune: "อย่ารีบร้อนจนเกินไป และอย่าช้าเสียจนพลาดโอกาส ทุกอย่างต้องมีจังหวะของมัน ทั้งการฟาร์ม การช่วยทีม และการเดินเกม หาจุดสมดุลให้เจอ" },
  { id: "devil", number: "XV", name: "The Devil", imageUrl: commonsCard("RWS Tarot 15 Devil.jpg"), fortune: "ระวังสิ่งที่กำลังล่อตาล่อใจคุณอยู่ ไม่ว่าจะเป็นการไล่คิล การเอาคืน หรือการอยากโชว์ฝีมือ อย่าปล่อยให้อารมณ์พาไปจนลืมเป้าหมายที่แท้จริง" },
  { id: "tower", number: "XVI", name: "The Tower", imageUrl: commonsCard("RWS Tarot 16 Tower.jpg"), fortune: "อะไรที่คิดว่าแน่นอนอาจพังลงได้ในพริบตา อย่าประมาทกับความได้เปรียบที่มีอยู่ และถ้าเกมไม่เป็นอย่างที่คิด ก็ต้องพร้อมตั้งหลักใหม่" },
  { id: "star", number: "XVII", name: "The Star", imageUrl: commonsCard("RWS Tarot 17 Star.jpg"), fortune: "หลังจากเกมที่หนักหนามา วันนี้ยังมีโอกาสให้เริ่มต้นใหม่ อย่าเพิ่งหมดกำลังใจ เชื่อมั่นในตัวเองและเพื่อนร่วมทีม แล้วค่อย ๆ กลับมาเล่นในแบบที่ดีที่สุด" },
  { id: "moon", number: "XVIII", name: "The Moon", imageUrl: commonsCard("RWS Tarot 18 Moon.jpg"), fortune: "อย่าเพิ่งเชื่อทุกอย่างที่เห็น สถานการณ์บางอย่างอาจซ่อนสิ่งที่คุณยังไม่รู้ ระวังการตัดสินใจจากข้อมูลที่ไม่ครบ โดยเฉพาะเวลาที่มองไม่เห็นตำแหน่งศัตรู" },
  { id: "sun", number: "XIX", name: "The Sun", imageUrl: commonsCard("RWS Tarot 19 Sun.jpg"), fortune: "วันนี้มีแววได้เจอเกมที่สดใส สิ่งที่พยายามมาอาจเริ่มออกผลแล้ว สนุกกับช่วงเวลาที่ดี แต่อย่าลืมรักษาความได้เปรียบจนถึงตอนจบ" },
  { id: "judgement", number: "XX", name: "Judgement", imageUrl: commonsCard("RWS Tarot 20 Judgement.jpg"), fortune: "ถึงเวลามองย้อนกลับไปแล้วถามตัวเองว่าได้เรียนรู้อะไรจากเกมที่ผ่านมา ความผิดพลาดไม่ใช่เรื่องเสียเปล่า ถ้าคุณนำมันมาใช้เพื่อเล่นให้ดีขึ้น" },
  { id: "world", number: "XXI", name: "The World", imageUrl: commonsCard("RWS Tarot 21 World.jpg"), fortune: "คุณเดินทางมาไกลกว่าที่คิดแล้ว สิ่งที่ลงแรงไปกำลังจะเห็นผล อย่าเพิ่งหยุดจนกว่าจะถึงเป้าหมาย ปิดเกมนี้ให้สมกับความพยายามที่ผ่านมา" },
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

export function parseDailyFortune(raw: string | null, today: string): DailyFortuneState {
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<DailyFortuneState>;
      const validChoices =
        Array.isArray(saved.choices) &&
        saved.choices.length === 3 &&
        new Set(saved.choices).size === 3 &&
        saved.choices.every((id) => typeof id === "string" && FORTUNE_DECK.some((card) => card.id === id));
      const validSelection =
        saved.selectedCardId === null ||
        (typeof saved.selectedCardId === "string" && validChoices && saved.choices?.includes(saved.selectedCardId));
      if (saved.date === today && validChoices && validSelection) {
        return {
          date: today,
          choices: saved.choices as string[],
          selectedCardId: saved.selectedCardId as string | null,
        };
      }
    } catch {
      // Invalid JSON falls back to a fresh daily draw.
    }
  }
  return createDailyFortuneState(today);
}

export function createDailyFortuneState(date = getBangkokDateKey(), random: () => number = Math.random): DailyFortuneState {
  return { date, choices: drawDailyChoices(random), selectedCardId: null };
}
