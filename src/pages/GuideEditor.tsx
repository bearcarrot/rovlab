import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/features/auth/AuthContext";
import { supabase } from "@/lib/supabase";
import { getCommunityGuideEditorOptions, getCommunityGuideForEdit, saveCommunityGuide } from "@/services/communityGuides";
import type { CommunityGuideEditRow, GuideEditorOptions } from "@/services/communityGuides";
import { useToast } from "@/components/ui/toast";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { Skeleton } from "@/components/layout/Skeleton";
import { t } from "@/i18n";

type BlockType = "heading" | "paragraph" | "list" | "quote";
type EditorBlock = { id: string; type: BlockType; text: string };
const INPUT = "w-full rounded-lg border border-border bg-bg-raised px-3 py-2.5 text-base text-text outline-none focus:border-accent sm:text-sm";
const BUTTON = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-text-muted disabled:opacity-40";

function newBlock(type: BlockType = "paragraph"): EditorBlock {
  return { id: crypto.randomUUID(), type, text: "" };
}

function parseContent(content: string): EditorBlock[] {
  const chunks = content.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const blocks = chunks.map((chunk) => {
    if (/^#{1,3}\s/.test(chunk)) return { ...newBlock("heading"), text: chunk.replace(/^#{1,3}\s+/, "") };
    const lines = chunk.split("\n");
    if (lines.every((line) => /^[-*•]\s+/.test(line))) {
      return { ...newBlock("list"), text: lines.map((line) => line.replace(/^[-*•]\s+/, "")).join("\n") };
    }
    if (lines.every((line) => /^>\s?/.test(line))) {
      return { ...newBlock("quote"), text: lines.map((line) => line.replace(/^>\s?/, "")).join("\n") };
    }
    return { ...newBlock("paragraph"), text: chunk };
  });
  return blocks.length ? blocks : [newBlock()];
}

function serializeContent(blocks: EditorBlock[]): string {
  return blocks
    .map((block) => {
      const text = block.text.trim();
      if (!text) return "";
      if (block.type === "heading") return `# ${text}`;
      if (block.type === "list") return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => `- ${line}`).join("\n");
      if (block.type === "quote") return text.split("\n").map((line) => `> ${line.trim()}`).join("\n");
      return text;
    })
    .filter(Boolean)
    .join("\n\n");
}

function guideEditorSnapshot(value: {
  title: string; excerpt: string; categoryId: string; difficulty: string; patchId: string;
  coverUrl: string; heroRefs: string[]; itemRefs: string[]; blocks: EditorBlock[]; hidden: boolean;
}): string {
  return JSON.stringify(value);
}

function applyRow(row: CommunityGuideEditRow) {
  return {
    title: row.title,
    excerpt: row.excerpt ?? "",
    categoryId: row.category_id ?? "",
    difficulty: row.difficulty ?? "",
    patchId: row.patch_id ?? "",
    coverUrl: row.cover_url ?? "",
    heroRefs: row.hero_refs ?? [],
    itemRefs: row.item_refs ?? [],
    blocks: parseContent(row.content),
  };
}

export function GuideEditor() {
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(false);
  const [slug, setSlug] = useState<string | undefined>();
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [options, setOptions] = useState<GuideEditorOptions | null>(null);
  const categories = options?.categories ?? [];
  const patches = options?.patches ?? [];
  const heroes = options?.heroes ?? [];
  const items = options?.items ?? [];

  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [patchId, setPatchId] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [heroRefs, setHeroRefs] = useState<string[]>([]);
  const [itemRefs, setItemRefs] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<EditorBlock[]>([newBlock()]);
  const [baseline, setBaseline] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !userId) return;
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([
      getCommunityGuideEditorOptions(),
      id ? getCommunityGuideForEdit(id, userId) : Promise.resolve(null),
    ]).then(([editorOptions, row]) => {
      if (!active) return;
      setOptions(editorOptions);
      if (id && !row) {
        setError(t("ไม่พบคู่มือนี้ หรือคุณไม่มีสิทธิ์แก้ไข"));
        return;
      }
      if (row) {
        setSlug(row.slug);
        setPublishedAt(row.published_at);
        setHidden(row.status === "hidden");
        const v = applyRow(row);
        setTitle(v.title);
        setExcerpt(v.excerpt);
        setCategoryId(v.categoryId);
        setDifficulty(v.difficulty);
        setPatchId(v.patchId);
        setCoverUrl(v.coverUrl);
        setHeroRefs(v.heroRefs);
        setItemRefs(v.itemRefs);
        setBlocks(v.blocks);
        setBaseline(guideEditorSnapshot({ ...v, hidden: row.status === "hidden" }));
      } else {
        const defaultPatch = editorOptions.patches[0]?.id ?? "";
        setPatchId(defaultPatch);
        setBaseline(guideEditorSnapshot({
          title: "", excerpt: "", categoryId: "", difficulty: "", patchId: defaultPatch,
          coverUrl: "", heroRefs: [], itemRefs: [], blocks, hidden: false,
        }));
      }
    }).catch((e) => {
      if (active) setError(e instanceof Error ? e.message : t("โหลดคู่มือไม่สำเร็จ"));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, userId, authLoading]);

  const dirty = !loading && baseline !== null && baseline !== guideEditorSnapshot({
    title, excerpt, categoryId, difficulty, patchId, coverUrl, heroRefs, itemRefs, blocks, hidden,
  });
  useUnsavedChanges("guide-editor", (dirty || uploadingCover) && !saving);
  useEffect(() => {
    if ((!dirty && !uploadingCover) || saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving, uploadingCover]);

  function toggleRef(value: string, current: string[], setter: (next: string[]) => void, max: number) {
    if (current.includes(value)) {
      setter(current.filter((x) => x !== value));
      return;
    }
    if (current.length >= max) {
      toast.info(t("เลือกได้ไม่เกิน {max} รายการ", { max }));
      return;
    }
    setter([...current, value]);
  }

  function updateBlock(index: number, patch: Partial<EditorBlock>) {
    setBlocks((current) => current.map((block, i) => i === index ? { ...block, ...patch } : block));
  }

  function moveBlock(index: number, delta: number) {
    setBlocks((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function uploadCover(file: File) {
    if (!user || hidden) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error(t("รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP"));
      return;
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      toast.error(t("รูปภาพต้องมีขนาดไม่เกิน 2 MB"));
      return;
    }
    setUploadingCover(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) throw new Error(t("กรุณาเข้าสู่ระบบใหม่"));
      const response = await fetch("/api/guide-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type },
        body: file,
      });
      const result = await response.json().catch(() => ({})) as { url?: string; message?: string };
      if (!response.ok || !result.url) throw new Error(result.message || t("อัปโหลดรูปไม่สำเร็จ"));
      setCoverUrl(result.url);
      toast.success(t("อัปโหลดรูปปกไปยัง R2 แล้ว"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("อัปโหลดรูปไม่สำเร็จ"));
    } finally {
      setUploadingCover(false);
    }
  }

  async function save(status: "draft" | "published") {
    if (!user) return;
    if (hidden) {
      toast.error(t("คู่มือนี้ถูกซ่อนโดยทีมงาน จึงยังแก้ไขหรือเผยแพร่ไม่ได้"));
      return;
    }
    const content = serializeContent(blocks);
    setSaving(true);
    try {
      const result = await saveCommunityGuide({
        id,
        slug,
        title,
        excerpt,
        content,
        categoryId: categoryId || null,
        difficulty: difficulty ? difficulty as "easy" | "medium" | "hard" : null,
        patchId: patchId || null,
        coverUrl: coverUrl.trim() || null,
        heroRefs,
        itemRefs,
        status,
        publishedAt,
      }, user.id);
      toast.success(status === "published" ? t("เผยแพร่คู่มือแล้ว") : t("บันทึกฉบับร่างแล้ว"));
      navigate(status === "published" ? `/learn/${result.slug}` : "/learn/my");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("บันทึกคู่มือไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading) return <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-48" /></div>;
  if (!user) return <p>{t("กรุณาเข้าสู่ระบบก่อนเขียนคู่มือ")}</p>;
  if (loading) return <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-48" /></div>;
  if (error) return <div className="space-y-3"><p className="text-sm text-loss">{error}</p><Link to="/learn/my" className="text-sm text-accent underline">{t("กลับไปคู่มือของฉัน")}</Link></div>;

  return (
    <div className="space-y-5 pb-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl font-semibold">{id ? t("แก้ไขคู่มือ") : t("เขียนคู่มือ")}</h1>
        <p className="text-xs text-text-muted">{t("เผยแพร่ได้ทันที ทีมงานจะตรวจสอบและอาจซ่อนเนื้อหาที่ผิดกติกาภายหลัง")}</p>
      </div>

      {hidden && <p className="rounded-lg border border-loss/30 bg-loss/5 p-3 text-sm text-loss">{t("คู่มือนี้ถูกซ่อนโดยทีมงาน คุณไม่สามารถแก้ไขหรือเผยแพร่ซ้ำได้")}</p>}

      <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
        <h2 className="font-medium">{t("ข้อมูลคู่มือ")}</h2>
        <label className="block space-y-1.5"><span className="text-xs text-text-muted">{t("ชื่อคู่มือ")}</span><Input className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={t("เช่น วิธีอ่านแผนที่และคุม Objective")} /></label>
        <label className="block space-y-1.5"><span className="text-xs text-text-muted">{t("คำโปรย (ไม่เกิน 240 ตัวอักษร)")}</span><textarea className={INPUT} rows={2} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} maxLength={240} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5"><span className="block text-xs text-text-muted">{t("หมวดหมู่")}</span><Select className={INPUT} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">{t("ไม่ระบุ")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name_th}</option>)}</Select></label>
          <label className="space-y-1.5"><span className="block text-xs text-text-muted">{t("ความยาก")}</span><Select className={INPUT} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="">{t("ไม่ระบุ")}</option><option value="easy">{t("ง่าย")}</option><option value="medium">{t("ปานกลาง")}</option><option value="hard">{t("ยาก")}</option></Select></label>
          <label className="space-y-1.5"><span className="block text-xs text-text-muted">{t("แพตช์ (เลือกได้เฉพาะแพตช์ล่าสุด)")}</span><Select className={INPUT} value={patchId} onChange={(e) => setPatchId(e.target.value)}><option value="">{t("ไม่ระบุ")}</option>{patches.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}{patchId && !patches.some((p) => p.id === patchId) && <option value={patchId} disabled>{t("แพตช์เดิม (ไม่สามารถเลือกใหม่)")}</option>}</Select></label>
          <div className="space-y-1.5">
            <span className="block text-xs text-text-muted">{t("รูปปกคู่มือ")}</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${BUTTON} cursor-pointer ${uploadingCover || hidden ? "pointer-events-none opacity-50" : ""}`}>
                <ImagePlus className="h-4 w-4" />{uploadingCover ? t("กำลังอัปโหลด...") : t("อัปโหลดรูป")}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploadingCover || hidden} onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void uploadCover(file); }} />
              </label>
              <span className="text-[11px] text-text-faint">{t("JPEG / PNG / WebP · ไม่เกิน 2 MB")}</span>
            </div>
            <Input className={INPUT} value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://assets.rovlab.app/..." />
            {coverUrl && <img src={coverUrl} alt={t("ตัวอย่างรูปปกคู่มือ")} className="max-h-36 max-w-full rounded-lg border border-border object-contain" />}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
        <h2 className="font-medium">{t("ฮีโร่ที่เกี่ยวข้อง")}{" "}<span className="text-xs text-text-faint">{t("สูงสุด 10")}</span></h2>
        <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {heroes.map((hero) => <label key={hero.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={heroRefs.includes(hero.id)} onChange={() => toggleRef(hero.id, heroRefs, setHeroRefs, 10)} />{hero.name}</label>)}
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
        <h2 className="font-medium">{t("ไอเทมที่เกี่ยวข้อง")}{" "}<span className="text-xs text-text-faint">{t("สูงสุด 15")}</span></h2>
        <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {items.map((item) => <label key={item.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={itemRefs.includes(item.id)} onChange={() => toggleRef(item.id, itemRefs, setItemRefs, 15)} />{item.name}</label>)}
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-bg-surface p-4">
        <div className="flex items-center justify-between gap-2"><h2 className="font-medium">{t("เนื้อหา")}</h2><span className="text-[11px] text-text-faint">{serializeContent(blocks).length.toLocaleString()} / 20,000</span></div>
        {blocks.map((block, index) => (
          <div key={block.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center gap-2">
              <Select className={INPUT} value={block.type} onChange={(e) => updateBlock(index, { type: e.target.value as BlockType })}>
                <option value="heading">{t("หัวข้อ")}</option><option value="paragraph">{t("ย่อหน้า")}</option><option value="list">{t("รายการ")}</option><option value="quote">{t("ข้อความเน้น")}</option>
              </Select>
              <button type="button" aria-label={t("เลื่อนขึ้น")} className={BUTTON} disabled={index === 0} onClick={() => moveBlock(index, -1)}><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label={t("เลื่อนลง")} className={BUTTON} disabled={index === blocks.length - 1} onClick={() => moveBlock(index, 1)}><ArrowDown className="h-4 w-4" /></button>
              <button type="button" aria-label={t("ลบบล็อก")} className={BUTTON} disabled={blocks.length === 1} onClick={() => setBlocks((current) => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></button>
            </div>
            <textarea className={INPUT} rows={block.type === "paragraph" ? 4 : 3} value={block.text} onChange={(e) => updateBlock(index, { text: e.target.value })} placeholder={block.type === "heading" ? t("หัวข้อส่วนนี้") : block.type === "list" ? t("หนึ่งรายการต่อหนึ่งบรรทัด") : t("เขียนเนื้อหาที่นี่")} />
          </div>
        ))}
        <button type="button" className={BUTTON} onClick={() => setBlocks((current) => [...current, newBlock()])}><Plus className="h-4 w-4" /> {" "}{t("เพิ่มส่วนเนื้อหา")}</button>
      </section>

      <div className="sticky bottom-2 z-10 flex flex-wrap gap-2 rounded-xl border border-border bg-bg-surface/95 p-2 shadow-lg backdrop-blur">
        {dirty && <p className="text-xs text-warning" role="status">{t("มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก")}</p>}
        <button type="button" disabled={saving || hidden} onClick={() => void save("draft")} className={BUTTON}>{saving ? t("กำลังบันทึก...") : t("บันทึกฉบับร่าง")}</button>
        <button type="button" disabled={saving || hidden} onClick={() => void save("published")} className="min-h-10 flex-1 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg disabled:opacity-50">{saving ? t("กำลังบันทึก...") : t("เผยแพร่ทันที")}</button>
      </div>
    </div>
  );
}
