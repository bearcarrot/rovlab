import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Handshake, LogIn, Plus } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { getHeroes } from "@/services/heroes";
import { comboError, deleteCombo, listCommunityCombos, listFeaturedCombos, listMyCombos, setComboPublic, type Combo } from "@/services/combos";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Chip } from "@/features/heroes/HeroFilters";
import { ComboCard } from "@/features/combo/ComboCard";
import { ComboEditor } from "@/features/combo/ComboEditor";
import { confirmDialog } from "@/features/community/confirm";
import { heroMatchesQuery } from "@/lib/heroSearch";
import { useCoachQuickChats } from "@/features/coach/CoachChatContext";
import { t as tr } from "@/i18n";

type Tab = "recommended" | "mine" | "community";
type CommunitySort = "latest" | "popular" | "liked";
const TABS: [Tab, string][] = [
  ["recommended", "Combo แนะนำ"],
  ["mine", "Combo ของฉัน"],
  ["community", "Community"],
];
const COMMUNITY_SORTS: [CommunitySort, string][] = [
  ["latest", "ล่าสุด"],
  ["popular", "ยอดนิยม"],
  ["liked", "ถูกใจมากที่สุด"],
];

const CTA = "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:brightness-110";

export function Combos() {
  const heroesQ = useAsync(() => getHeroes(), []);
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.some(([t]) => t === params.get("tab")) ? (params.get("tab") as Tab) : "recommended";
  const [query, setQuery] = useState("");
  const [communitySort, setCommunitySort] = useState<CommunitySort>("latest");
  const [editor, setEditor] = useState<{ combo: Combo | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const q = useAsync(
    () =>
      tab === "recommended"
        ? listFeaturedCombos()
        : tab === "community"
          ? listCommunityCombos()
          : user
            ? listMyCombos(user.id)
            : Promise.resolve([] as Combo[]),
    [tab, user?.id]
  );

  const heroes = heroesQ.status === "success" ? heroesQ.data : [];
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  // ค้นหาฮีโร่และเรียง Community จากข้อมูลที่โหลดมาแล้ว ไม่เพิ่ม Supabase query
  const shown = useMemo(() => {
    if (q.status !== "success") return [];
    let result = query.trim() === ""
      ? [...q.data]
      : q.data.filter((c) => c.heroIds.some((id) => {
          const h = heroById.get(id);
          return !!h && heroMatchesQuery(h, query);
        }));

    if (tab === "community") {
      const dateOf = (c: Combo) => new Date(c.publishedAt ?? c.updatedAt).getTime() || 0;
      result.sort((a, b) => {
        if (communitySort === "popular") {
          const engagement = (b.likes + b.dislikes) - (a.likes + a.dislikes);
          return engagement || dateOf(b) - dateOf(a);
        }
        if (communitySort === "liked") {
          const likes = b.likes - a.likes;
          return likes || dateOf(b) - dateOf(a);
        }
        return dateOf(b) - dateOf(a);
      });
    }
    return result;
  }, [q, query, heroById, tab, communitySort]);

  const setTab = (t: Tab) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set("tab", t);
        return n;
      },
      { replace: true }
    );

  async function togglePublic(c: Combo, next: boolean) {
    setBusyId(c.id);
    try {
      await setComboPublic(c.id, next);
      toast.success(next ? tr("เผยแพร่แล้ว") : tr("ตั้งเป็นส่วนตัวแล้ว"));
      q.refetch();
    } catch (e) {
      toast.error(comboError(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(c: Combo) {
    const ok = await confirmDialog({ title: tr("ลบ Combo นี้?"), message: tr("“{name}” จะถูกลบถาวร", { name: c.name }), confirmLabel: tr("ลบ"), danger: true });
    if (!ok) return;
    setBusyId(c.id);
    try {
      await deleteCombo(c.id);
      toast.success(tr("ลบแล้ว"));
      q.refetch();
    } catch (e) {
      toast.error(comboError(e, tr("ลบไม่สำเร็จ ลองใหม่อีกครั้ง")));
    } finally {
      setBusyId(null);
    }
  }

  const guestOnMine = tab === "mine" && !authLoading && !user;

  // ใช้รายการ Combo ที่โหลดและกรองอยู่แล้ว ไม่เพิ่ม Supabase query เพื่อสร้าง context ให้ Coach
  useCoachQuickChats(
    q.status === "success" && heroesQ.status === "success"
      ? [{
          id: "combo-analysis",
          label: tr("วิเคราะห์ Combo"),
          prompt: tr("ช่วยวิเคราะห์ Combo ที่แสดงอยู่ ว่าฮีโร่แต่ละตัวเสริมกันอย่างไร จุดแข็ง จุดเสี่ยง และควรประสานจังหวะกันแบบไหน ใช้เฉพาะข้อมูลที่ให้มา ห้ามแต่งชื่อสกิลหรือกลไกที่ไม่มีข้อมูล"),
          context: {
            category: "combo",
            totalMatches: shown.length,
            snapshotLimit: 30,
            activeFilters: { tab, query: query.trim() || null, communitySort: tab === "community" ? communitySort : null },
            combos: shown.slice(0, 30).map((c) => ({
              name: c.name,
              note: c.note,
              heroes: c.heroIds.map((id) => {
                const h = heroById.get(id);
                return h ? { name: h.nameTh, role: h.role, lane: h.lane ?? null, lanes: h.lanes ?? [] } : null;
              }).filter(Boolean),
            })),
          },
        }]
      : [],
    `combo:${tab}:${query}`
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Combo</h1>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-text-muted">{tr("ฮีโร่ 2–5 ตัวที่สกิลเสริมกัน พร้อมวิธีเล่น สร้างและแชร์ Combo ของคุณได้")}</p>
        </div>
        <span className="hidden shrink-0 rounded-full border border-border bg-bg-surface px-3 py-1.5 text-xs text-text-faint sm:inline-flex">{tr("2–5 ฮีโร่ · Team Synergy")}</span>
      </header>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0" role="tablist" aria-label={tr("หมวด Combo")}>
        {TABS.map(([t, label]) => (
          <Chip key={t} active={tab === t} onClick={() => setTab(t)} label={tr(label)} />
        ))}
      </div>

      <section aria-label={tr("ค้นหาและสร้าง Combo")} className="flex w-full flex-col gap-2 rounded-xl border border-border bg-bg-surface p-3 sm:flex-row sm:items-center sm:p-3.5">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tr("ค้นหาฮีโร่ใน Combo...")}
          ariaLabel={tr("ค้นหาฮีโร่ใน Combo")}
          className="w-full sm:min-w-0 sm:flex-1"
        />
        {user ? (
          <Button type="button" variant="primary" disabled={heroesQ.status !== "success"} onClick={() => setEditor({ combo: null })}>
            <Plus className="h-4 w-4" />
            {tr("สร้าง")}</Button>
        ) : (
          <Link to="/login" className={CTA}>
            <LogIn className="h-4 w-4" />
            {tr("เข้าสู่ระบบ")}</Link>
        )}
      </section>

      {tab === "community" && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 no-scrollbar" role="group" aria-label={tr("เรียงลำดับ Combo")}>
          {COMMUNITY_SORTS.map(([value, label]) => (
            <Chip key={value} active={communitySort === value} onClick={() => setCommunitySort(value)} label={tr(label)} />
          ))}
        </div>
      )}

      {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}

      {guestOnMine && (
        <div className="space-y-3">
          <EmptyState icon={LogIn} title={tr("ต้องเข้าสู่ระบบก่อน")} description={tr("เข้าสู่ระบบเพื่อสร้างและเก็บ Combo ของคุณ")} />
          <Link to="/login" className="block text-center text-sm text-accent">{tr("ไปหน้าเข้าสู่ระบบ →")}</Link>
        </div>
      )}

      {!guestOnMine && (q.status === "loading" || heroesQ.status === "loading" || (tab === "mine" && authLoading)) && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-52" />)}
        </div>
      )}
      {!guestOnMine && q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}

      {!guestOnMine && q.status === "success" && heroesQ.status === "success" && (
        <>
          {q.data.length === 0 && (
            <EmptyState
              icon={Handshake}
              title={tab === "mine" ? tr("ยังไม่มี Combo ของคุณ") : tab === "community" ? tr("ยังไม่มี Combo จาก Community") : tr("ยังไม่มี Combo แนะนำ")}
              description={tab === "recommended" ? tr("ทีมงานกำลังเพิ่ม Combo แนะนำ") : tr("กด “สร้าง” เพื่อเลือกฮีโร่แล้วเขียนวิธีต่อ Combo")}
            />
          )}
          {q.data.length > 0 && shown.length === 0 && <p className="text-sm text-text-faint">{tr("ไม่พบ Combo ของฮีโร่ที่ค้นหา")}</p>}
          {shown.length > 0 && (
            <>
              <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-text-muted">{tab === "community" ? tr("Combo จากผู้เล่น") : tab === "mine" ? tr("Combo ที่คุณสร้าง") : tr("Combo ที่คัดสรรโดยทีมงาน")}</p>
              <span className="text-[11px] tabular-nums text-text-faint">{tr("{length} รายการ", { length: shown.length })}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {shown.map((c) => (
                <ComboCard
                  key={c.id}
                  combo={c}
                  heroes={heroById}
                  featured={tab === "recommended"}
                  mine={
                    tab === "mine"
                      ? { busy: busyId === c.id, onEdit: () => setEditor({ combo: c }), onDelete: () => void remove(c), onPublic: (v) => void togglePublic(c, v) }
                      : undefined
                  }
                />
              ))}
              </div>
            </>
          )}
        </>
      )}

      {editor && user && heroesQ.status === "success" && (
        <ComboEditor
          initial={editor.combo}
          heroes={heroes}
          userId={user.id}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            q.refetch();
          }}
        />
      )}
    </div>
  );
}
