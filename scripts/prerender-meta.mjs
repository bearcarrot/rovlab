// Post-build: สร้าง dist/heroes/<slug>/index.html, dist/heroes/index.html และ dist/learn/<slug>/index.html
// โดยคัดลอก dist/index.html แล้วใส่ title/description/canonical/og ของแต่ละหน้า
// + เนื้อหา HTML จริง (h1, สกิล, ลิงก์ <a href>) ต่อท้าย #boot เพื่อให้ Google เห็นเนื้อหาและลิงก์โดยไม่ต้องรัน JavaScript
// (React createRoot แทนที่ #root ทั้งหมดตอนแอปเริ่มทำงาน จึงไม่มี hydration mismatch)
// และสร้าง dist/sitemap.xml ใหม่: คงหน้าใน public/sitemap.xml ไว้ แต่แทนรายการ /heroes/<slug> และ /learn/<slug> ด้วยข้อมูลจาก DB (ฮีโร่/บทความใหม่เข้า sitemap เองทุก build)
// สคริปต์นี้ไม่ทำให้ build ล้ม: ถ้าดึงข้อมูลไม่ได้จะข้ามไป (เว็บยังใช้ meta จาก JavaScript เหมือนเดิม)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const SITE = "https://rovlab.app";
const DIST = "dist";
const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY;

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function inject(html, { title, description, pathname, body }) {
  const url = SITE + pathname;
  const setContent = (re, value) => (h) => h.replace(re, (_m, a, b) => a + esc(value) + b);
  return [
    (h) => h.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`),
    setContent(/(<meta name="description" content=")[^"]*(")/, description),
    (h) => h.replace(/(<link rel="canonical" href=")[^"]*(")/, (_m, a, b) => a + url + b),
    setContent(/(<meta property="og:title" content=")[^"]*(")/, title),
    setContent(/(<meta property="og:description" content=")[^"]*(")/, description),
    (h) => h.replace(/(<meta property="og:url" content=")[^"]*(")/, (_m, a, b) => a + url + b),
    setContent(/(<meta name="twitter:title" content=")[^"]*(")/, title),
    setContent(/(<meta name="twitter:description" content=")[^"]*(")/, description),
    // เก็บ #boot ไว้ (สคริปต์กู้จอค้างใน index.html อ้างถึง) แล้วต่อเนื้อหา SEO ไว้ถัดไป
    (h) => (body ? h.replace(/(<div id="boot"[^>]*>[\s\S]*?<\/div>)/, (_m, a) => `${a}<main id="seo-static">${body}</main>`) : h),
  ].reduce((h, fn) => fn(h), html);
}

async function fetchRows(table, query) {
  const headers = { apikey: SUPABASE_KEY };
  // คีย์แบบใหม่ (sb_...) ไม่ใช่ JWT จึงห้ามส่งเป็น Bearer (ตรงกับ api/_share/supabase.ts)
  if (!SUPABASE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, { headers });
  if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
  return res.json();
}

async function writePage(template, pathname, meta) {
  const dir = path.join(DIST, pathname);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "index.html"), inject(template, { ...meta, pathname }));
}

// ลิงก์ไปเครื่องมืออื่นของ RoV LAB (ชื่อหน้าตรงกับ RouteMeta)
const TOOL_LINKS = [
  ["/heroes", "ฮีโร่ทั้งหมด"],
  ["/tier-list", "RoV Tier List"],
  ["/counter-pick", "Counter Pick"],
  ["/matchup", "Matchup"],
  ["/draft", "Draft Assistant"],
  ["/stats", "สถิติ RoV"],
];
const toolNav = () =>
  `<nav aria-label="RoV LAB"><ul>${TOOL_LINKS.map(([href, label]) => `<li><a href="${href}">${label}</a></li>`).join("")}</ul></nav>`;

const list = (items) => (items?.length ? `<ul>${items.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : "");

// เฉพาะข้อมูลที่มีใน DB (heroes / hero_abilities) ไม่แต่งสถิติหรือข้อมูลเกมเพิ่ม
function heroBody(h, abilities, prev, next) {
  const abil = abilities.length
    ? `<h2>สกิลของ ${esc(h.name)}</h2><ul>${abilities
        .map((a) => `<li><strong>${esc(a.slot)} ${esc(a.name)}</strong>${a.description ? ` — ${esc(a.description)}` : ""}</li>`)
        .join("")}</ul>`
    : "";
  const pros = h.strengths?.length ? `<h2>จุดแข็ง</h2>${list(h.strengths)}` : "";
  const cons = h.weaknesses?.length ? `<h2>จุดอ่อน</h2>${list(h.weaknesses)}` : "";
  const pager = [
    prev ? `<a href="/heroes/${esc(prev.slug)}" rel="prev">${esc(prev.name)}</a>` : "",
    next ? `<a href="/heroes/${esc(next.slug)}" rel="next">${esc(next.name)}</a>` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return `<h1>${esc(h.name)}</h1>${h.description?.trim() ? `<p>${esc(h.description)}</p>` : ""}${abil}${pros}${cons}${pager ? `<p>${pager}</p>` : ""}${toolNav()}`;
}

function heroesIndexBody(heroes) {
  return `<h1>ฮีโร่ทั้งหมด</h1><ul>${heroes.map((h) => `<li><a href="/heroes/${esc(h.slug)}">${esc(h.name)}</a></li>`).join("")}</ul>${toolNav()}`;
}

// รายการ sitemap ของหน้าสาธารณะที่ยังไม่มีใน public/sitemap.xml (เติมให้เฉพาะที่ขาด)
const EXTRA_PAGES = [
  ["/combo", "weekly", "0.8"],
  ["/patch-notes", "weekly", "0.7"],
  ["/build", "weekly", "0.6"],
  ["/game-data", "weekly", "0.6"],
  ["/contact", "yearly", "0.2"],
];

// Keep these titles/descriptions aligned with src/components/RouteMeta.tsx.
// Static HTML lets social crawlers read the correct metadata without running JavaScript.
const STATIC_PUBLIC_PAGES = [
  ["/combo", "RoV Combo — ฮีโร่ที่เล่นคู่กันแล้วแรง | RoV LAB", "รวม Combo ฮีโร่ RoV 2–5 ตัวที่เล่นด้วยกันแล้วเสริมกัน พร้อมวิธีต่อสกิล สร้าง Combo ของตัวเองและแบ่งปันให้ Community"],
  ["/patch-notes", "Patch Notes — ประวัติการอัปเดต RoV | RoV LAB", "รวมประวัติการปรับสมดุลฮีโร่ของ RoV แยกตามแพตช์ พร้อมรายละเอียด Buff, Nerf, Adjust และ Rework"],
  ["/build", "Item Build RoV — บิลด์แนะนำและ Community Build | RoV LAB", "บิลด์แนะนำรายฮีโร่ใน RoV พร้อมสร้างบิลด์ของตัวเองและแบ่งปัน Community Build"],
  ["/game-data", "คลังข้อมูลเกม RoV — ไอเทม รูน สกิลชาเลนเจอร์ พลังแฝง | RoV LAB", "รวมไอเทม รูน สกิลชาเลนเจอร์ และพลังแฝงของ RoV ที่ตรวจสอบกับเกมแล้ว"],
  ["/contact", "ติดต่อ RoV LAB — ส่งคำถามและข้อเสนอแนะ", "ติดต่อทีมงาน RoV LAB เพื่อสอบถาม แจ้งปัญหา ส่งข้อเสนอแนะ หรือพูดคุยเรื่องความร่วมมือ"],
  ["/privacy", "Privacy Policy — นโยบายความเป็นส่วนตัว | RoV LAB", "อ่านนโยบายความเป็นส่วนตัวของ RoV LAB วิธีเก็บ ใช้ เปิดเผย และปกป้องข้อมูลของผู้ใช้งาน"],
  ["/terms", "Terms of Use — ข้อกำหนดการใช้งาน | RoV LAB", "ข้อกำหนดและเงื่อนไขการใช้งานเว็บไซต์ RoV LAB และเครื่องมือสำหรับผู้เล่น RoV"],
  ["/disclaimer", "Disclaimer — ข้อจำกัดความรับผิดชอบ | RoV LAB", "ข้อจำกัดความรับผิดชอบเกี่ยวกับข้อมูล สถิติ คำแนะนำ และเครื่องมือต่าง ๆ บน RoV LAB"],
  ["/data-sources", "Data Sources — แหล่งที่มาของข้อมูล | RoV LAB", "ตรวจสอบแหล่งที่มาของข้อมูลเกม RoV สถิติ การปรับสมดุล และข้อมูลที่ใช้บน RoV LAB"],
  ["/community-guidelines", "Community Guidelines — แนวทางชุมชน | RoV LAB", "แนวทางการใช้งานพื้นที่ชุมชน RoV LAB สำหรับการโพสต์ แบ่งปัน และโต้ตอบกับผู้เล่นคนอื่น"],
  ["/tier-list", "RoV Tier List — ฮีโร่ที่แข็งที่สุดตอนนี้ | RoV LAB", "จัดอันดับฮีโร่ RoV ตาม Tier จากข้อมูลจริง ดูว่าตัวไหนแข็งที่สุดในแพตช์ปัจจุบัน"],
  ["/counter-pick", "RoV Counter Pick — เลือกฮีโร่ชนะทางคู่ต่อสู้ | RoV LAB", "เลือกฮีโร่ที่ชนะทางศัตรูใน RoV ดูว่าตัวไหนแพ้ทางใคร พร้อมเหตุผล"],
  ["/matchup", "RoV Matchup — เปรียบเทียบฮีโร่ทีละคู่ | RoV LAB", "เปรียบเทียบฮีโร่ RoV สองตัว ดูว่าใครได้เปรียบในแมตช์อัปนั้น"],
  ["/draft", "RoV Draft Assistant — ช่วยวางแผนแบนและเลือกฮีโร่ | RoV LAB", "เครื่องมือช่วยวางแผน Draft ใน RoV แนะนำการแบนและการเลือกฮีโร่"],
  ["/stats", "สถิติ RoV — Win Rate Pick Rate Ban Rate | RoV LAB", "ดูสถิติฮีโร่ RoV ทั้งหมด จัดเรียงตาม Win Rate, Pick Rate และ Ban Rate"],
  ["/learn", "คู่มือ RoV — บทความสอนเล่น | RoV LAB", "บทความและคู่มือสอนเล่น RoV ตั้งแต่พื้นฐานไปจนถึงเทคนิคเพิ่มแรงค์"],
];

async function writeStaticPublicPages(template) {
  for (const [pathname, title, description] of STATIC_PUBLIC_PAGES) {
    await writePage(template, pathname, { title, description });
  }
}

// Render published guide text into safe, crawlable HTML. Markdown is rendered as text
// (not raw HTML); headings, lists and quotes retain semantic structure without a new dependency.
function guideBody(guide) {
  const paragraphs = String(guide.content ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const blocks = paragraphs.map((paragraph) => {
    const lines = paragraph.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length === 1) {
      const heading = /^(#{1,3})\s+(.+)$/.exec(lines[0]);
      if (heading) {
        const level = Math.min(4, heading[1].length + 1);
        return "<h" + level + ">" + esc(heading[2]) + "</h" + level + ">";
      }
    }
    if (lines.length && lines.every((line) => /^[-*•]\s+/.test(line))) {
      return "<ul>" + lines.map((line) => "<li>" + esc(line.replace(/^[-*•]\s+/, "")) + "</li>").join("") + "</ul>";
    }
    if (lines.length && lines.every((line) => /^\d+[.)]\s+/.test(line))) {
      return "<ol>" + lines.map((line) => "<li>" + esc(line.replace(/^\d+[.)]\s+/, "")) + "</li>").join("") + "</ol>";
    }
    if (lines.length && lines.every((line) => /^>\s?/.test(line))) {
      return "<blockquote>" + lines.map((line) => esc(line.replace(/^>\s?/, ""))).join(" ") + "</blockquote>";
    }
    return "<p>" + esc(lines.join(" ")) + "</p>";
  }).join("");
  return "<article><h1>" + esc(guide.title) + "</h1>" + blocks + toolNav() + "</article>";
}


// heroes/guides = null หมายถึงดึงจาก DB ไม่สำเร็จ -> คงรายการเดิมของกลุ่มนั้นไว้ ไม่ลบทิ้ง
async function writeSitemap(heroes, guides) {
  let xml;
  try {
    xml = await readFile(path.join(DIST, "sitemap.xml"), "utf8");
  } catch {
    return false;
  }
  const entries = xml.match(/<url>[\s\S]*?<\/url>/g) ?? [];
  const isGroup = (e, group) => new RegExp(`<loc>[^<]*/${group}/[^<]+</loc>`).test(e);
  const keep = entries.filter((e) => !(heroes && isGroup(e, "heroes")) && !(guides && isGroup(e, "learn")));
  const has = (p) => keep.some((e) => e.includes(`<loc>${SITE}${p}</loc>`));
  const url = (p, rest) => `  <url><loc>${SITE}${esc(p)}</loc>${rest}</url>`;
  const out = [
    ...keep.map((e) => `  ${e}`),
    ...EXTRA_PAGES.filter(([p]) => !has(p)).map(([p, f, pr]) => url(p, `<changefreq>${f}</changefreq><priority>${pr}</priority>`)),
    ...(heroes ?? []).map((h) => url(`/heroes/${encodeURIComponent(h.slug)}`, "<priority>0.6</priority>")),
    ...(guides ?? []).map((g) => url(`/learn/${encodeURIComponent(g.slug)}`, "<priority>0.5</priority>")),
  ];
  await writeFile(
    path.join(DIST, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${out.join("\n")}\n</urlset>\n`,
  );
  return true;
}

async function main() {
  const template = await readFile(path.join(DIST, "index.html"), "utf8");
  await writeStaticPublicPages(template);
  console.log(`[prerender-meta] wrote ${STATIC_PUBLIC_PAGES.length} public metadata pages`);
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.log("[prerender-meta] skipped dynamic pages: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not set");
    return;
  }
  let heroCount = 0;
  let guideCount = 0;
  let heroList = null;
  let guideList = null;

  try {
    const heroes = (await fetchRows("heroes", "select=id,slug,name,description,strengths,weaknesses&order=name.asc")).filter((h) => h.slug && h.name);
    heroList = heroes;
    // สกิลเป็นส่วนเสริม: ดึงไม่สำเร็จก็ยังสร้างหน้าได้ (shortcut: ~5 สกิล/ฮีโร่ ต่ำกว่าเพดาน 1000 แถวของ PostgREST, ถ้าเกินให้แบ่งหน้า)
    const abilitiesByHero = new Map();
    try {
      for (const a of await fetchRows("hero_abilities", "select=hero_id,slot,name,description&order=sort_order.asc&limit=1000")) {
        if (!abilitiesByHero.has(a.hero_id)) abilitiesByHero.set(a.hero_id, []);
        abilitiesByHero.get(a.hero_id).push(a);
      }
    } catch (e) {
      console.warn("[prerender-meta] abilities skipped:", e.message);
    }

    for (const [i, h] of heroes.entries()) {
      // HeroDetail.tsx แสดงชื่ออังกฤษ (name) ทั่วทั้งเว็บ จึงใช้ name อย่างเดียวให้ title/description ตรงกับที่ JS ตั้งภายหลัง
      await writePage(template, `/heroes/${h.slug}`, {
        title: `${h.name} \u2014 \u0e23\u0e32\u0e22\u0e25\u0e30\u0e40\u0e2d\u0e35\u0e22\u0e14\u0e2e\u0e35\u0e42\u0e23\u0e48 RoV \u0e2a\u0e16\u0e34\u0e15\u0e34 \u0e2a\u0e01\u0e34\u0e25 \u0e04\u0e39\u0e48\u0e41\u0e1e\u0e49\u0e17\u0e32\u0e07 | RoV LAB`,
        description: `\u0e23\u0e32\u0e22\u0e25\u0e30\u0e40\u0e2d\u0e35\u0e22\u0e14\u0e2e\u0e35\u0e42\u0e23\u0e48 ${h.name} \u0e43\u0e19 RoV: \u0e2a\u0e16\u0e34\u0e15\u0e34 Win/Pick/Ban Rate, \u0e2a\u0e01\u0e34\u0e25, \u0e08\u0e38\u0e14\u0e41\u0e02\u0e47\u0e07-\u0e08\u0e38\u0e14\u0e2d\u0e48\u0e2d\u0e19 \u0e41\u0e25\u0e30\u0e2e\u0e35\u0e42\u0e23\u0e48\u0e17\u0e35\u0e48\u0e0a\u0e19\u0e30\u0e17\u0e32\u0e07/\u0e41\u0e1e\u0e49\u0e17\u0e32\u0e07`,
        body: heroBody(h, abilitiesByHero.get(h.id) ?? [], heroes[i - 1], heroes[i + 1]),
      });
      heroCount++;
    }

    // หน้ารายชื่อ: ลิงก์ <a href> ถึงทุกฮีโร่ใน HTML ดิบ (ไม่ต้องรอ JS / ไม่ขึ้นกับตัวกรองใน localStorage)
    if (heroes.length > 0) {
      await writePage(template, "/heroes", {
        title: "ฮีโร่ RoV ทั้งหมด — สถิติ Win Rate Pick Rate Ban Rate | RoV LAB", // ตรงกับ RouteMeta
        description: "รวมฮีโร่ RoV ทุกตัว พร้อมสถิติ Win Rate, Pick Rate, Ban Rate ตำแหน่ง เลน และระดับความยาก",
        body: heroesIndexBody(heroes),
      });
    }
  } catch (e) {
    console.warn("[prerender-meta] heroes skipped:", e.message);
  }

  try {
    // Match the app's published-only query; never emit draft/hidden guides into static HTML or sitemap.
    const guides = (await fetchRows("guides", "select=slug,title,content,reading_minutes,excerpt,status&status=eq.published")).filter((g) => g.slug && g.title && g.status === "published");
    guideList = guides;
    for (const g of guides) {
      const readingMinutes = g.reading_minutes ?? Math.max(1, Math.ceil(String(g.content ?? "").length / 800));
      await writePage(template, \`/learn/\${g.slug}\`, {
        title: \`\${g.title} | RoV LAB\`,
        description: \`\${g.title} — คู่มือ RoV สำหรับผู้เล่น อ่านประมาณ \${readingMinutes} นาที\`,
        body: guideBody(g),
      });
      guideCount++;
    }
  } catch (e) {
    console.warn("[prerender-meta] guides skipped:", e.message);
  }

  // heroes ว่างเปล่า = น่าจะผิดปกติ (เช่น RLS/ตารางว่าง) จึงไม่แตะรายการฮีโร่เดิมใน sitemap
  const sitemapOk = await writeSitemap(heroList?.length ? heroList : null, guideList);
  console.log(`[prerender-meta] sitemap ${sitemapOk ? "updated" : "not found, left as is"}`);
  console.log(`[prerender-meta] wrote ${heroCount} hero pages, ${guideCount} guide pages`);
}

main().catch((e) => {
  console.warn("[prerender-meta] failed, continuing without prerendered meta:", e?.message ?? e);
});
