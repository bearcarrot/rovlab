import { t } from "../i18n/t.ts";
const AVATAR_SIZE = 512;
const SCOREBOARD_MAX_SIDE = 1600;
// UID ของผู้เล่นอยู่ขอบล่างสุดของหน้าสรุปผล จึงตัด 4% ล่างทิ้งก่อนส่งรูปไปอ่าน
const SCOREBOARD_CROP_BOTTOM = 0.04;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error(t("อ่านรูปไม่สำเร็จ")));
    reader.readAsDataURL(blob);
  });
}

/**
 * Center-crops the picked image to a square, resizes it to 512x512 and re-encodes it as JPEG.
 * Re-encoding through a canvas also strips EXIF metadata (e.g. GPS location) from the photo.
 * Returns the JPEG as a base64 string (without the data: prefix).
 */
export async function fileToAvatarBase64(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(t("ไฟล์ต้องเป็นรูปภาพ"));
  if (file.size > 15 * 1024 * 1024) throw new Error(t("ไฟล์ใหญ่เกินไป (สูงสุด 15 MB)"));

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t("อ่านไฟล์รูปไม่ได้ ลองใช้ไฟล์ JPEG หรือ PNG"));
  }

  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error(t("เบราว์เซอร์ไม่รองรับการประมวลผลรูป"));
  }
  ctx.fillStyle = "#ffffff"; // transparent PNGs become white instead of black
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error(t("แปลงรูปไม่สำเร็จ"));

  return blobToBase64(blob);
}

/**
 * Prepares a match-summary screenshot for OCR: landscape check, drops the bottom strip (where the UID is printed),
 * downsizes to at most 1600 px on the long side and re-encodes as JPEG (also strips EXIF).
 * Returns the JPEG as a base64 string (without the data: prefix).
 */
export async function fileToScoreboardBase64(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(t("ไฟล์ต้องเป็นรูปภาพ"));
  if (file.size > 15 * 1024 * 1024) throw new Error(t("ไฟล์ใหญ่เกินไป (สูงสุด 15 MB)"));

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t("อ่านไฟล์รูปไม่ได้ ลองใช้ไฟล์ JPEG หรือ PNG"));
  }
  if (bitmap.width < bitmap.height * 1.2) {
    bitmap.close();
    throw new Error(t("รูปนี้ไม่ใช่แนวนอน กรุณาใช้ภาพหน้าจอสรุปผลการเล่นที่เห็นผู้เล่นครบ 10 คน"));
  }

  const srcH = Math.round(bitmap.height * (1 - SCOREBOARD_CROP_BOTTOM));
  const scale = Math.min(1, SCOREBOARD_MAX_SIDE / Math.max(bitmap.width, srcH));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(srcH * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error(t("เบราว์เซอร์ไม่รองรับการประมวลผลรูป"));
  }
  ctx.drawImage(bitmap, 0, 0, bitmap.width, srcH, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error(t("แปลงรูปไม่สำเร็จ"));

  return blobToBase64(blob);
}

/**
 * Prepares an in-game profile screenshot for Verified Rank OCR.
 * Keeps the full frame (especially the UID printed at the bottom), caps the long side at 1600px,
 * and re-encodes to JPEG to strip EXIF metadata such as GPS coordinates.
 */
export async function fileToRankProfileBase64(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(t("ไฟล์ต้องเป็นรูปภาพ"));
  if (file.size > 15 * 1024 * 1024) throw new Error(t("ไฟล์ใหญ่เกินไป (สูงสุด 15 MB)"));

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t("อ่านไฟล์รูปไม่ได้ ลองใช้ไฟล์ JPEG หรือ PNG"));
  }

  // Keep the entire screenshot (including the UID at the bottom), but progressively
  // reduce dimensions and JPEG quality until it fits the Edge Function's 1.5 MB limit.
  // The 1.4 MB target leaves room for base64 + JSON request overhead under the 2.1 MB body cap.
  const maxBytes = 1_400_000;
  const maxSides = [1600, 1400, 1200, 1000, 900, 800, 700];
  const qualities = [0.86, 0.78, 0.7];
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error(t("เบราว์เซอร์ไม่รองรับการประมวลผลรูป"));
  }

  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    for (const maxSide of maxSides) {
      const scale = Math.min(1, maxSide / longestSide);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const quality of qualities) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (!blob) throw new Error(t("แปลงรูปไม่สำเร็จ"));
        if (blob.size <= maxBytes) return await blobToBase64(blob);
      }
    }
  } finally {
    bitmap.close();
  }

  throw new Error(t("ย่อรูปให้อยู่ในขนาดที่ระบบรับไม่ได้ กรุณาเลือกภาพที่มีรายละเอียดน้อยลง"));
}

/** Center-crop a profile cover to 3:1, downscale, and re-encode to JPEG to strip EXIF metadata. */
export async function fileToCoverBase64(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(t("ไฟล์ต้องเป็นรูปภาพ"));
  if (file.size > 15 * 1024 * 1024) throw new Error(t("ไฟล์ใหญ่เกินไป (สูงสุด 15 MB)"));
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error(t("อ่านไฟล์รูปไม่ได้ ลองใช้ไฟล์ JPEG หรือ PNG")); }
  const ratio = 3;
  const sourceRatio = bitmap.width / bitmap.height;
  let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
  if (sourceRatio > ratio) { sw = bitmap.height * ratio; sx = (bitmap.width - sw) / 2; }
  else { sh = bitmap.width / ratio; sy = (bitmap.height - sh) / 2; }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) { bitmap.close(); throw new Error(t("เบราว์เซอร์ไม่รองรับการประมวลผลรูป")); }
  try {
    for (const [width, quality] of [[1500, 0.84], [1200, 0.78], [1000, 0.7], [800, 0.62]] as const) {
      canvas.width = width; canvas.height = Math.round(width / ratio);
      ctx.fillStyle = "#17191f"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new Error(t("แปลงรูปไม่สำเร็จ"));
      if (blob.size <= 900_000) return await blobToBase64(blob);
    }
  } finally { bitmap.close(); }
  throw new Error(t("ย่อรูปให้อยู่ในขนาดที่ระบบรับไม่ได้ กรุณาเลือกภาพที่มีรายละเอียดน้อยลง"));
}
