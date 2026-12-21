import { withCors } from "../_shared/cors.ts";
import { readJsonBounded } from "../_shared/request.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseProTable } from "./parse.ts";

// ดึง Hero Statistics จาก Liquipedia: รองรับทุกทัวร์นาเมนต์/ฤดูกาล/Stage ใต้ honorofkings
// ไม่ผูกกับชื่อรายการ เพื่อรองรับ RPL, AIC, AIC Wildcard, TPL และรายการใหม่ในอนาคต
// ไม่เขียน DB เอง — หน้า Admin เรียก RPC admin_import_pro_stats_v2 ต่อ
// เฉพาะแอดมิน · จำกัด host + path เพื่อป้องกัน SSRF/ยิงหน้าอื่น
// Liquipedia กำหนด User-Agent และ action=parse ไม่เกิน 1 ครั้ง/30 วินาที
// ข้อมูลเป็น CC-BY-SA 3.0 ต้องให้เครดิต Liquipedia ในหน้าที่แสดงผล

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ยอมรับ path แบบ /honorofkings/<Tournament>/<Season>/<Stage>/Statistics
// ไม่ whitelist ชื่อรายการ เพื่อให้เพิ่ม tournament ใหม่ได้โดยไม่ต้องแก้โค้ด
const PAGE = /^\/honorofkings\/([A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/Statistics)\/?$/;
const UA = "RoVLab/1.0 (https://rovlab.app; admin stats import)";

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: isAdmin } = await sb.rpc("is_admin");
  if (isAdmin !== true) return json({ error: "ต้องเป็นแอดมินเท่านั้น" }, 403);

  let page: string;
  try {
    const parsed = await readJsonBounded(req, 4_096);
    if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "คำขอใหญ่เกินไป" : "คำขอไม่ถูกต้อง" }, parsed.reason === "too_large" ? 413 : 400);
    if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)) throw new Error();
    const { url, version } = parsed.value as { url?: unknown; version?: unknown };
    const u = new URL(String(url));
    const m = u.protocol === "https:" && u.hostname === "liquipedia.net" && !u.username && !u.password
      ? PAGE.exec(u.pathname)
      : null;
    if (!m) throw new Error();
    page = m[1];
    // Old clients do not send version=2 and can only safely import the legacy RPL bucket.
    if (version !== 2 && page !== "RoV_Pro_League/2026/Winter/Statistics") {
      return json({ error: "กรุณาอัปเดต RoV LAB ก่อนนำเข้ารายการแข่งขันอื่น เพื่อป้องกันข้อมูลทับกัน" }, 409);
    }
  } catch {
    return json({ error: "กรุณาใส่ URL หน้า Statistics บน https://liquipedia.net/honorofkings/ ของรายการ RoV" }, 400);
  }

  const api = `https://liquipedia.net/honorofkings/api.php?action=parse&format=json&prop=text&disablelimitreport=1&page=${encodeURIComponent(page)}`;
  let res: Response;
  try {
    res = await fetch(api, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip" } });
  } catch {
    return json({ error: "เชื่อมต่อ Liquipedia ไม่ได้" }, 502);
  }
  if (res.status === 429) return json({ error: "Liquipedia จำกัดความถี่ — รอ 30 วินาทีแล้วลองใหม่" }, 429);
  if (!res.ok) return json({ error: `Liquipedia ตอบ ${res.status}` }, 502);

  const html = (await res.json().catch(() => null))?.parse?.text?.["*"];
  if (typeof html !== "string") return json({ error: "Liquipedia ไม่คืนเนื้อหาหน้านี้ (ชื่อหน้าผิดหรือยังไม่มี)" }, 502);

  try {
    return json({ page, rows: parseProTable(html) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "อ่านตารางไม่สำเร็จ" }, 422);
  }
}, ["POST"]));
