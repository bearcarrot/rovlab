import type { Pack } from "../t.ts";

const pack: Pack = {  // catalog labels and validation (lib/catalogAdmin)
  "ใช้งานอยู่ (Active)": "Active",
  "ตามซีซัน (Seasonal)": "Seasonal",
  "ไม่ใช้งาน (Inactive)": "Inactive",
  "ยืนยันกับเกมจริงแล้ว": "Checked against the live game",
  "Test Server (ยังไม่ใช่เกมจริง)": "Test Server (not in the live game yet)",
  "ไม่ใช้งาน / Legacy": "Inactive / Legacy",
  "ต้องกรอกชื่ออังกฤษ": "English name is required",
  "ยาวเกิน 100 ตัวอักษร": "Longer than 100 characters",
  "ต้องกรอกชื่อไทย": "Thai name is required",
  "ต้องกรอก slug": "Slug is required",
  "ใช้ได้เฉพาะ a-z, 0-9 และขีดกลาง เช่น seed-of-darkness": "Use only a-z, 0-9 and hyphens, e.g. seed-of-darkness",
  "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://": "Must be a URL starting with http:// or https://",
  "ยาวเกิน 2000 ตัวอักษร": "Longer than 2000 characters",
  "ราคาต้องเป็นจำนวนเต็ม ≥ 0": "Price must be a whole number ≥ 0",
  "Tier ต้องเป็น 1–3": "Tier must be 1–3",
  "สีไม่ถูกต้อง": "Invalid colour",
  "เลือกสถานะ": "Choose a status",
  "ต้องเป็นจำนวนเต็ม": "Must be a whole number",
  "คูลดาวน์ต้องเป็นจำนวนเต็ม ≥ 0 (วินาที)": "Cooldown must be a whole number ≥ 0 (seconds)",
  "เลือกสาย (Tree)": "Choose a tree",
  "เลือกประเภท": "Choose a type",
  "slug นี้ถูกใช้แล้ว เลือก slug อื่น": "This slug is taken. Choose another.",
  "ไม่มีสิทธิ์ทำรายการนี้ (ต้องเป็นแอดมิน)": "You can't do this (admins only)",
  "ยังมีข้อมูลอื่นอ้างอิงรายการนี้อยู่": "Other data still refers to this entry",
  "ค่าที่กรอกไม่ผ่านเงื่อนไขของฐานข้อมูล": "The value doesn't pass the database's rules",
};

export default pack;
