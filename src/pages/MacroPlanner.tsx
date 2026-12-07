import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, FileDown, FileUp, Minus, Pause, Play, Plus, Redo2, Trash2, Undo2, X } from "lucide-react";
import { getMacroHeroes, type MacroHero } from "@/services/heroes";
import { t } from "@/i18n";
import { MAP_URL, MAP_ASPECT_FALLBACK, DEFAULT_VIEW, mapRect, mapToScreen, screenToMap, zoomAt, panBy, type Point, type View } from "@/features/macro/coords";
import { arrowBarbs, finishStroke, pathLength } from "@/features/macro/path";
import { addMark, addPath, addStep, canPlaceHero, commit, createHistory, createScenario, deleteStep, duplicateStep, interpolateHeroes, moveHero, placeHero, removeHero, removeMark, removePath, reorderStep, renameScenario, renameStep, undo, redo, playbackFrame, touch, canUndo, canRedo, type History, type Scenario, type Team } from "@/features/macro/scenario";
import { exportScenarioJson, parseScenarioJson } from "@/features/macro/scenarioJson";
import { openScenarioStore, type ScenarioStore, type ScenarioSummary } from "@/features/macro/store";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import type { HeroLane, HeroRole } from "@/types/hero";

const uid = () => crypto.randomUUID().replace(/-/g, "");
const TEAM_COLOR: Record<Team, string> = { blue: "#4C8DFF", red: "#F06464" };

export function MacroPlanner() {
  const [heroes, setHeroes] = useState<MacroHero[]>([]);
  const [heroError, setHeroError] = useState("");
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState<Team>("blue");
  const [history, setHistory] = useState<History<Scenario> | null>(null);
  const [stepId, setStepId] = useState("");
  const [store, setStore] = useState<ScenarioStore | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<ScenarioSummary[]>([]);
  const [persistent, setPersistent] = useState(true);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [mapAspect, setMapAspect] = useState(MAP_ASPECT_FALLBACK);
  const [selectedHero, setSelectedHero] = useState<string | null>(null);
  const [lane, setLane] = useState<HeroLane | "">("");
  const [role, setRole] = useState<HeroRole | "">("");
  const [tool, setTool] = useState<"path" | "pan" | "pin" | "zone">("path");
  const [playing, setPlaying] = useState(false);
  const [playElapsed, setPlayElapsed] = useState(0);
  const [notice, setNotice] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ id: string; pointer: number; origin: Scenario } | null>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const [draftPoint, setDraftPoint] = useState<Point[] | null>(null);

  const scenario = history?.present ?? null;
  const step = scenario?.steps.find((s) => s.id === stepId) ?? scenario?.steps[0] ?? null;
  const stepIndex = scenario?.steps.findIndex((s) => s.id === step?.id) ?? 0;
  const mapViewport = { width: 1000, height: 1000 / mapAspect };
  const frame = scenario ? playbackFrame(scenario.steps.length, playElapsed, 700, 300) : null;
  const displayStep = playing && scenario && frame ? scenario.steps[frame.from] ?? step : step;
  const displayHeroes = playing && scenario && frame ? interpolateHeroes(scenario.steps[frame.from] ?? step!, scenario.steps[frame.to] ?? step!, frame.t) : (step?.heroes ?? []);

  useEffect(() => {
    let active = true;
    void getMacroHeroes().then((rows) => { if (active) setHeroes(rows); }).catch((e) => { if (active) setHeroError(e instanceof Error ? e.message : "Could not load heroes"); });
    void openScenarioStore().then(({ store: s, persistent: p }) => {
      if (!active) return;
      setStore(s); setPersistent(p);
      void s.list().then(async (list) => {
        if (!active) return;
        setSavedScenarios(list);
        const first = list[0] ? await s.get(list[0].id) : null;
        const initial = first ?? createScenario(uid(), "Macro Scenario", uid(), Date.now());
        setHistory(createHistory(initial)); setStepId(initial.steps[0]?.id ?? "");
      });
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (playing && scenario && playbackFrame(scenario.steps.length, playElapsed, 700, 300).done) {
      const last = scenario.steps[scenario.steps.length - 1];
      if (last) setStepId(last.id);
      setPlaying(false);
    }
  }, [playing, playElapsed, scenario?.steps.length]);

  useEffect(() => {
    if (!playing || !scenario) return;
    const timer = window.setInterval(() => {
      setPlayElapsed((elapsed) => elapsed + 50);
    }, 50);
    return () => window.clearInterval(timer);
  }, [playing, scenario?.steps.length]);

  useEffect(() => {
    if (!store || !scenario) return;
    let active = true;
    setSaved(false);
    const id = window.setTimeout(() => {
      void store.put(scenario).then(async () => { if (active) { setSaved(true); setSavedScenarios(await store.list()); } }).catch(() => { if (active) setNotice(t("บันทึกในเครื่องไม่สำเร็จ")); });
    }, 350);
    return () => { active = false; window.clearTimeout(id); };
  }, [store, scenario]);

  const edit = useCallback((next: Scenario) => setHistory((h) => !h || next === h.present ? h : commit(h, touch(next, Date.now()))), []);
  const filteredHeroes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return heroes.filter((h) => (!q || h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q)) && (!lane || heroLanes(h).includes(lane)) && (!role || heroRoles(h).includes(role)) && !step?.heroes.some((m) => m.heroId === h.id));
  }, [heroes, query, lane, role, step]);

  const svgPoint = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const pixel = { x: (event.clientX - rect.left) * 1000 / rect.width, y: (event.clientY - rect.top) * mapViewport.height / rect.height };
    return screenToMap(pixel, view, mapViewport, mapAspect);
  };

  const placeSelected = (p: Point) => {
    if (!scenario || !step || !selectedHero) return;
    const hero = heroes.find((h) => h.id === selectedHero);
    if (!hero) return;
    const check = canPlaceHero(step, hero.id, team);
    if (check !== "ok") { setNotice(check === "team_full" ? t("ทีมนี้มีฮีโร่ครบ 5 ตัวแล้ว") : t("ฮีโร่นี้อยู่ในแผนแล้ว")); return; }
    edit(placeHero(scenario, step.id, { id: uid(), heroId: hero.id, heroSlug: hero.slug, team, x: p.x, y: p.y }));
    setSelectedHero(null);
  };

  const onMapPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (playing || !scenario || !step) return;
    if (selectedHero) {
      const p = svgPoint(event);
      if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) placeSelected(p);
      return;
    }
    if (tool === "pin" || tool === "zone") {
      const p = svgPoint(event);
      if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) edit(addMark(scenario, step.id, { id: uid(), kind: tool === "pin" ? "pin" : "zone", side: "neutral", x: p.x, y: p.y, radius: tool === "pin" ? 0.018 : 0.09, label: tool === "pin" ? "Objective" : "Zone" }));
      return;
    }
    if (tool === "pan") {
      event.currentTarget.setPointerCapture(event.pointerId);
      panRef.current = { x: event.clientX, y: event.clientY };
      return;
    }
    if (event.target === event.currentTarget || (event.target as Element).tagName.toLowerCase() === "image") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraftPoint([svgPoint(event)]);
    }
  };
  const onMapPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const rect = event.currentTarget.getBoundingClientRect();
      const dx = (event.clientX - panRef.current.x) * 1000 / Math.max(1, rect.width);
      const dy = (event.clientY - panRef.current.y) * mapViewport.height / Math.max(1, rect.height);
      panRef.current = { x: event.clientX, y: event.clientY };
      setView((v) => panBy(v, dx, dy, mapViewport, mapAspect));
      return;
    }
    if (!draftPoint) return;
    const p = svgPoint(event);
    setDraftPoint((old) => old ? [...old, { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }] : old);
  };
  const onMapPointerUp = () => {
    if (panRef.current) { panRef.current = null; return; }
    if (!draftPoint || !scenario || !step) return;
    const points = finishStroke(draftPoint);
    if (pathLength(points) > 0.025) edit(addPath(scenario, step.id, { id: uid(), side: team, arrow: true, points }));
    setDraftPoint(null);
  };

  const onHeroPointerDown = (event: React.PointerEvent<SVGGElement>, id: string) => {
    event.stopPropagation();
    if (playing) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (history) dragRef.current = { id, pointer: event.pointerId, origin: history.present };
  };
  const onHeroPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current || !scenario || !step) return;
    const p = svgPoint(event);
    setHistory((h) => h ? { ...h, present: moveHero(h.present, step.id, dragRef.current!.id, p) } : h);
  };
  const onHeroPointerUp = () => {
    if (!dragRef.current) return;
    const origin = dragRef.current.origin;
    dragRef.current = null;
    setHistory((h) => h ? commit({ ...h, present: origin }, touch(h.present, Date.now())) : h);
  };

  const changeView = (factor: number) => setView((v) => zoomAt(v, factor, { x: 500, y: mapViewport.height / 2 }, mapViewport, mapAspect));
  const createNewScenario = () => {
    const next = createScenario(uid(), "Macro Scenario", uid(), Date.now());
    setHistory(createHistory(next)); setStepId(next.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false);
  };
  const duplicateScenario = () => {
    if (!scenario) return;
    const parsed = parseScenarioJson(exportScenarioJson(scenario), uid, Date.now());
    if (parsed.ok) { setHistory(createHistory(parsed.scenario)); setStepId(parsed.scenario.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false); }
  };
  const loadScenario = async (id: string) => {
    if (!store) return;
    const next = await store.get(id);
    if (next) { setHistory(createHistory(next)); setStepId(next.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false); }
  };
  const deleteScenario = async () => {
    if (!store || !scenario || !window.confirm(t("ลบ Scenario นี้?"))) return;
    await store.remove(scenario.id);
    const list = await store.list(); setSavedScenarios(list);
    const next = list[0] ? await store.get(list[0].id) : null;
    const initial = next ?? createScenario(uid(), "Macro Scenario", uid(), Date.now());
    setHistory(createHistory(initial)); setStepId(initial.steps[0]?.id ?? "");
  };

  const addNewStep = () => {
    if (!scenario) return;
    const id = uid(); edit(addStep(scenario, id)); setStepId(id);
  };
  const undoEdit = () => setHistory((h) => h ? undo(h) : h);
  const redoEdit = () => setHistory((h) => h ? redo(h) : h);

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
  };
  const exportJson = () => { if (scenario) download(new Blob([exportScenarioJson(scenario)], { type: "application/json" }), `${scenario.name || "macro"}.json`); };
  const importJson = async (file?: File) => {
    if (!file) return;
    const parsed = parseScenarioJson(await file.text(), uid, Date.now());
    if (!parsed.ok) { setNotice(t("ไฟล์ Scenario ไม่ถูกต้อง")); return; }
    edit(parsed.scenario); setStepId(parsed.scenario.steps[0]?.id ?? "");
  };
  const exportPng = async () => {
    if (!scenario || !step) return;
    try {
      const img = new Image(); img.crossOrigin = "anonymous"; img.src = MAP_URL;
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error("map_load_failed")); });
      const canvas = document.createElement("canvas"); canvas.width = 1600; canvas.height = Math.round(1600 / mapAspect);
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("canvas_unavailable");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const marker of step.heroes) {
        const hero = heroes.find((h) => h.id === marker.heroId);
        const x = marker.x * canvas.width, y = marker.y * canvas.height;
        ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fillStyle = TEAM_COLOR[marker.team]; ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = "#fff"; ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.font = "bold 20px sans-serif"; ctx.textAlign = "center"; ctx.fillText(hero?.name ?? marker.heroSlug, x, y + 48);
      }
      for (const path of step.paths) {
        ctx.beginPath(); path.points.forEach((p, i) => i ? ctx.lineTo(p.x * canvas.width, p.y * canvas.height) : ctx.moveTo(p.x * canvas.width, p.y * canvas.height));
        ctx.strokeStyle = TEAM_COLOR[path.side === "red" ? "red" : "blue"]; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.stroke();
        const barbs = path.arrow ? arrowBarbs(path.points) : null;
        const end = path.points[path.points.length - 1];
        if (barbs && end) {
          ctx.beginPath(); ctx.moveTo(barbs[0].x * canvas.width, barbs[0].y * canvas.height);
          ctx.lineTo(end.x * canvas.width, end.y * canvas.height);
          ctx.lineTo(barbs[1].x * canvas.width, barbs[1].y * canvas.height); ctx.stroke();
        }
      }
      for (const mark of step.marks) {
        const x = mark.x * canvas.width, y = mark.y * canvas.height, radius = mark.radius * canvas.width;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = mark.kind === "zone" ? "rgba(232,163,61,.16)" : "#E8A33D"; ctx.fill();
        ctx.strokeStyle = "#E8A33D"; ctx.lineWidth = 5; ctx.stroke();
        if (mark.label) { ctx.fillStyle = "#fff"; ctx.font = "bold 24px sans-serif"; ctx.textAlign = "center"; ctx.fillText(mark.label, x, y + radius + 30); }
      }
      canvas.toBlob((blob) => { if (blob) download(blob, `${scenario.name}-${step.name}.png`); else setNotice(t("สร้าง PNG ไม่สำเร็จ")); }, "image/png");
    } catch { setNotice(t("โหลดแผนที่เพื่อ Export ไม่สำเร็จ ตรวจสอบ CORS ของ R2")); }
  };

  if (!scenario || !step) return <div className="rounded-2xl border border-border bg-bg-surface p-6 text-sm text-text-muted">{t("กำลังเตรียม Macro Planner...")}</div>;

  const rect = mapRect(view, mapViewport, mapAspect);
  const toSvg = (p: Point) => mapToScreen(p, view, mapViewport, mapAspect);
  const pointString = (points: Point[]) => points.map((p) => { const q = toSvg(p); return `${q.x},${q.y}`; }).join(" ");

  return (
    <div className="space-y-4 pb-6">
      <img src={MAP_URL} alt="" aria-hidden="true" className="hidden" onLoad={(e) => { const img = e.currentTarget; if (img.naturalWidth > 0 && img.naturalHeight > 0) setMapAspect(img.naturalWidth / img.naturalHeight); }} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-display text-xl font-semibold sm:text-2xl">{t("Macro Planner")}</h1><p className="text-xs text-text-faint">{t("วางแผนการเคลื่อนที่ของทั้งสองทีมบนแผนที่")}</p></div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={scenario.id} onChange={(e) => void loadScenario(e.target.value)} className="max-w-44 rounded-lg border border-border bg-bg-surface px-2 py-2 text-xs" aria-label={t("เลือก Scenario")}>
            {savedScenarios.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            {!savedScenarios.some((item) => item.id === scenario.id) && <option value={scenario.id}>{scenario.name}</option>}
          </select>
          <button onClick={createNewScenario} className="rounded-lg border border-border px-2 py-2 text-xs">{t("ใหม่")}</button>
          <button onClick={duplicateScenario} className="rounded-lg border border-border px-2 py-2 text-xs">{t("ทำสำเนา")}</button>
          <button onClick={() => void deleteScenario()} className="rounded-lg border border-loss/40 px-2 py-2 text-xs text-loss">{t("ลบ")}</button>
          <span className={persistent ? "text-text-faint" : "text-loss"}>{persistent ? (saved ? t("บันทึกในเครื่องแล้ว") : t("กำลังบันทึก...")) : t("โหมดชั่วคราว: รีเฟรชแล้วข้อมูลหาย")}</span>
          <button onClick={undoEdit} disabled={!canUndo(history!)} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("ย้อนกลับ")}><Undo2 size={16}/></button>
          <button onClick={redoEdit} disabled={!canRedo(history!)} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("ทำซ้ำ")}><Redo2 size={16}/></button>
          <button onClick={exportJson} className="rounded-lg border border-border p-2" title={t("Export JSON")}><FileDown size={16}/></button>
          <label className="cursor-pointer rounded-lg border border-border p-2" title={t("Import JSON")}><FileUp size={16}/><input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void importJson(e.target.files?.[0]); e.currentTarget.value = ""; }}/></label>
          <button onClick={() => void exportPng()} className="rounded-lg border border-border p-2" title={t("Export PNG")}><Download size={16}/></button>
        </div>
      </header>

      {notice && <div role="status" className="flex items-center justify-between rounded-lg border border-border bg-bg-surface px-3 py-2 text-xs">{notice}<button onClick={() => setNotice("")} aria-label={t("ปิด")}><X size={14}/></button></div>}
      {heroError && <p role="alert" className="text-xs text-loss">{heroError}</p>}

      <div className="grid gap-3 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="order-2 space-y-3 rounded-2xl border border-border bg-bg-surface p-3 lg:order-1">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{t("เลือกฮีโร่")}</h2><span className="text-xs text-text-faint">{filteredHeroes.length}</span></div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ค้นหาฮีโร่")} className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"/>
          <div className="grid grid-cols-2 gap-2"><select value={lane} onChange={(e) => setLane(e.target.value as HeroLane | "")} className="min-w-0 rounded-lg border border-border bg-bg px-2 py-2 text-xs"><option value="">{t("ทุกเลน")}</option><option value="slayer">Slayer</option><option value="jungle">Jungle</option><option value="mid">Mid</option><option value="abyssal">Abyssal</option><option value="roaming">Roaming</option></select><select value={role} onChange={(e) => setRole(e.target.value as HeroRole | "")} className="min-w-0 rounded-lg border border-border bg-bg px-2 py-2 text-xs"><option value="">{t("ทุก Role")}</option><option value="assassin">Assassin</option><option value="fighter">Fighter</option><option value="mage">Mage</option><option value="carry">Carry</option><option value="support">Support</option><option value="tank">Tank</option></select></div>
          <div className="flex gap-2">
            {(["blue","red"] as Team[]).map((v) => <button key={v} onClick={() => setTeam(v)} className="flex-1 rounded-lg border px-2 py-2 text-xs font-medium" style={{ borderColor: TEAM_COLOR[v], background: team === v ? TEAM_COLOR[v] + "22" : "transparent", color: TEAM_COLOR[v] }}>{v === "blue" ? t("ทีมฟ้า") : t("ทีมแดง")}</button>)}
          </div>
          <div className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5 lg:grid-cols-3">
            {filteredHeroes.map((hero) => <button key={hero.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/rovlab-hero", hero.id); e.dataTransfer.effectAllowed = "copy"; setSelectedHero(hero.id); }} onClick={() => setSelectedHero((old) => old === hero.id ? null : hero.id)} className={`rounded-lg border p-1 text-center ${selectedHero === hero.id ? "border-accent bg-accent/10" : "border-border"}`}><img src={hero.icon} alt="" loading="lazy" className="mx-auto h-10 w-10 object-contain"/><span className="block truncate text-[10px]">{hero.name}</span></button>)}
          </div>
          <p className="text-[11px] text-text-faint">{selectedHero ? t("แตะตำแหน่งบนแผนที่เพื่อวางฮีโร่") : t("เลือกฮีโร่ แล้วแตะบนแผนที่เพื่อวาง")}</p>
        </aside>

        <section className="order-1 min-w-0 space-y-2 lg:order-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input value={scenario.name} onChange={(e) => edit(renameScenario(scenario, e.target.value))} aria-label={t("ชื่อ Scenario")} className="min-w-0 flex-1 rounded-lg border border-border bg-bg-surface px-3 py-2 text-sm font-medium"/>
            <div className="flex items-center gap-1">
              <button onClick={() => changeView(1 / 1.25)} className="rounded-lg border border-border p-2" aria-label={t("ซูมออก")}><Minus size={16}/></button>
              <span className="min-w-12 text-center text-xs tabular-nums">{Math.round(view.zoom * 100)}%</span>
              <button onClick={() => changeView(1.25)} className="rounded-lg border border-border p-2" aria-label={t("ซูมเข้า")}><Plus size={16}/></button>
              <button onClick={() => setView(DEFAULT_VIEW)} className="rounded-lg border border-border px-2 py-2 text-xs">{t("รีเซ็ต")}</button>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-[#10141b]">
            <svg ref={svgRef} viewBox={`0 0 1000 ${mapViewport.height}`} className="block h-auto w-full touch-none select-none" style={{ aspectRatio: `${mapAspect}` }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!scenario || !step) return; const id = e.dataTransfer.getData("text/rovlab-hero"); const hero = heroes.find((h) => h.id === id); if (!hero) return; const rect = e.currentTarget.getBoundingClientRect(); const pixel = { x: (e.clientX - rect.left) * mapViewport.width / rect.width, y: (e.clientY - rect.top) * mapViewport.height / rect.height }; const p = screenToMap(pixel, view, mapViewport, mapAspect); const check = canPlaceHero(step, hero.id, team); if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && check === "ok") edit(placeHero(scenario, step.id, { id: uid(), heroId: hero.id, heroSlug: hero.slug, team, x: p.x, y: p.y })); else setNotice(check === "team_full" ? t("ทีมนี้มีฮีโร่ครบ 5 ตัวแล้ว") : t("ไม่สามารถวางฮีโร่ตำแหน่งนี้ได้")); }} onPointerDown={onMapPointerDown} onPointerMove={(e) => { onMapPointerMove(e); onHeroPointerMove(e); }} onPointerUp={() => { onMapPointerUp(); onHeroPointerUp(); }} onPointerCancel={() => { setDraftPoint(null); onHeroPointerUp(); }}>
              <image href={MAP_URL} x={rect.x} y={rect.y} width={rect.width} height={rect.height} preserveAspectRatio="none"/>
              {(displayStep?.paths ?? []).map((path) => {
                const barbs = path.arrow ? arrowBarbs(path.points) : null;
                const a = barbs ? toSvg(barbs[0]) : null; const b = barbs ? toSvg(barbs[1]) : null;
                const end = path.points[path.points.length - 1]; const tip = end ? toSvg(end) : null;
                return <g key={path.id}>
                  <polyline points={pointString(path.points)} fill="none" stroke={TEAM_COLOR[path.side === "red" ? "red" : "blue"]} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
                  {a && b && tip && <path d={`M ${a.x} ${a.y} L ${tip.x} ${tip.y} L ${b.x} ${b.y}`} fill="none" stroke={TEAM_COLOR[path.side === "red" ? "red" : "blue"]} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
                </g>;
              })}
              {(displayStep?.marks ?? []).map((mark) => { const p = toSvg(mark); const radius = mark.radius * 1000 * view.zoom; return <g key={mark.id} transform={`translate(${p.x} ${p.y})`}><circle r={radius} fill={mark.kind === "zone" ? "#E8A33D22" : "#E8A33D"} stroke="#E8A33D" strokeWidth="3" vectorEffect="non-scaling-stroke"/><text y={radius + 18} textAnchor="middle" fill="#fff" stroke="#111" strokeWidth="3" paintOrder="stroke" fontSize="16">{mark.label}</text><g onPointerDown={(e) => e.stopPropagation()} onClick={() => !playing && edit(removeMark(scenario, displayStep?.id ?? step.id, mark.id))}><circle cx={radius - 4} cy={-radius + 4} r="9" fill="#17191e" stroke="#fff"/><text x={radius - 4} y={-radius} textAnchor="middle" fill="#fff" fontSize="12">×</text></g></g>; })}
              {draftPoint && <polyline points={pointString(finishStroke(draftPoint))} fill="none" stroke={TEAM_COLOR[team]} strokeWidth="4" strokeDasharray="6 5" vectorEffect="non-scaling-stroke"/>}
              {displayHeroes.map((marker) => {
                const p = toSvg(marker);
                const hero = heroes.find((h) => h.id === marker.heroId);
                return <g key={marker.id} opacity={"opacity" in marker ? marker.opacity : 1} transform={`translate(${p.x} ${p.y})`} onPointerDown={(e) => onHeroPointerDown(e, marker.id)} className="cursor-grab active:cursor-grabbing">
                  <circle r="22" fill={TEAM_COLOR[marker.team]} stroke="#fff" strokeWidth="3"/>
                  {hero?.icon && <image href={hero.icon} x="-17" y="-17" width="34" height="34" preserveAspectRatio="xMidYMid meet"/>}
                  <text y="37" textAnchor="middle" fill="#fff" stroke="#111" strokeWidth="3" paintOrder="stroke" fontSize="17" fontWeight="700">{hero?.name ?? marker.heroSlug}</text>
                  <g onPointerDown={(e) => e.stopPropagation()} onClick={() => !playing && edit(removeHero(scenario, step?.id ?? "", marker.id))}><circle cx="20" cy="-20" r="9" fill="#17191e" stroke="#fff"/><text x="20" y="-16" textAnchor="middle" fill="#fff" fontSize="12">×</text></g>
                </g>;
              })}
            </svg>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] text-text-faint">{tool === "pan" ? t("ลากแผนที่เพื่อเลื่อนมุมมอง") : t("ลากฮีโร่เพื่อย้ายตำแหน่ง · เลือกเครื่องมือเพื่อวาดเส้น ปักหมุด หรือเลื่อนแผนที่")}</p><div className="flex gap-1"><button onClick={() => setTool("path")} className={`rounded-lg border px-3 py-1.5 text-xs ${tool === "path" ? "border-accent text-accent" : "border-border"}`}>{t("วาดเส้น")}</button><button onClick={() => setTool("pin")} className={`rounded-lg border px-3 py-1.5 text-xs ${tool === "pin" ? "border-accent text-accent" : "border-border"}`}>{t("ปักหมุด")}</button><button onClick={() => setTool("zone")} className={`rounded-lg border px-3 py-1.5 text-xs ${tool === "zone" ? "border-accent text-accent" : "border-border"}`}>{t("โซน")}</button><button onClick={() => setTool("pan")} className={`rounded-lg border px-3 py-1.5 text-xs ${tool === "pan" ? "border-accent text-accent" : "border-border"}`}>{t("เลื่อนแผนที่")}</button></div></div>
          {step.paths.length > 0 && <div className="flex flex-wrap items-center gap-2">{step.paths.map((path, i) => <span key={path.id} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-text-muted">{t("เส้นทาง")} {i + 1}<button onClick={() => edit(removePath(scenario, step.id, path.id))} aria-label={t("ลบเส้นทาง")} className="text-loss">×</button></span>)}</div>}
          <div className="flex items-center justify-between gap-2"><span className="text-xs text-text-faint">{t("จำลองการเคลื่อนที่ตาม Step")}</span><button onClick={() => { if (frame?.done) setPlayElapsed(0); setPlaying((v) => !v || !!frame?.done); }} className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 px-3 py-2 text-xs text-accent">{playing ? <Pause size={14}/> : <Play size={14} />}{playing ? t("หยุดชั่วคราว") : t("เล่นแผน")}</button></div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {scenario.steps.map((s, i) => <button key={s.id} onClick={() => setStepId(s.id)} className={`shrink-0 rounded-lg border px-3 py-2 text-xs ${s.id === step.id ? "border-accent bg-accent/10 text-accent" : "border-border"}`}>{i + 1}. {s.name}</button>)}
            <button onClick={addNewStep} disabled={scenario.steps.length >= 30} className="shrink-0 rounded-lg border border-dashed border-border px-3 py-2 text-xs disabled:opacity-40"><Plus size={14}/></button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={step.name} onChange={(e) => edit(renameStep(scenario, step.id, e.target.value))} aria-label={t("ชื่อ Step")} className="min-w-0 flex-1 rounded-lg border border-border bg-bg-surface px-3 py-2 text-xs"/>
            <button onClick={() => { const id = uid(); edit(duplicateStep(scenario, step.id, id)); setStepId(id); }} disabled={scenario.steps.length >= 30} className="rounded-lg border border-border px-3 py-2 text-xs">{t("ทำสำเนา Step")}</button>
            <button onClick={() => { if (stepIndex > 0) { edit(reorderStep(scenario, stepIndex, stepIndex - 1)); } }} disabled={stepIndex <= 0} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("เลื่อน Step ซ้าย")}><ArrowLeft size={14}/></button>
            <button onClick={() => { if (stepIndex < scenario.steps.length - 1) edit(reorderStep(scenario, stepIndex, stepIndex + 1)); }} disabled={stepIndex >= scenario.steps.length - 1} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("เลื่อน Step ขวา")}><ArrowRight size={14}/></button>
            <button onClick={() => { if (scenario.steps.length > 1) { const next = scenario.steps[stepIndex === 0 ? 1 : stepIndex - 1]; edit(deleteStep(scenario, step.id)); if (next) setStepId(next.id); } }} disabled={scenario.steps.length <= 1} className="rounded-lg border border-loss/40 p-2 text-loss disabled:opacity-40" aria-label={t("ลบ Step")}><Trash2 size={14}/></button>
          </div>
        </section>
      </div>
    </div>
  );
}
