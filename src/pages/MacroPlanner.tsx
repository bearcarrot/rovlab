import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Download, Eraser, Eye, FileDown, FilePlus2, FileUp, HelpCircle, Minus, Pause, Play, Plus, Redo2, Search, Trash2, Undo2, X, Copy, RotateCcw, PencilLine, MapPin, CircleDashed, Move, MoveDiagonal } from "lucide-react";
import { getMacroHeroes, type MacroHero } from "@/services/heroes";
import { t } from "@/i18n";
import { HeroIcon } from "@/components/HeroIcon";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { RoleFilterRow, LaneFilterRow } from "@/features/heroes/HeroFilters";
import { DraftOnboarding, useDraftOnboarding, type Step as OnboardingStep } from "@/features/draft/DraftOnboarding";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { confirmDialog } from "@/features/community/confirm";
import { Modal } from "@/features/community/Modal";
import { MAP_URL, MAP_ASPECT_FALLBACK, DEFAULT_VIEW, mapRect, mapToScreen, screenToMap, zoomAt, panBy, type Point, type View } from "@/features/macro/coords";
import { pinchFactor, touchCenter, touchDistance } from "@/features/macro/pinch";
import { shortcutFor } from "@/features/macro/shortcuts";
import { arrowBarbs, finishStroke, pathLength } from "@/features/macro/path";
import { addMark, addPath, addStep, canPlaceHero, commit, createHistory, createScenario, deleteStep, duplicateStep, interpolateHeroes, moveHero, moveMark, placeHero, removeHero, removeMark, removePath, replaceHero, resizeMark, reorderStep, renameScenario, renameStep, undo, redo, playbackFrame, touch, canUndo, canRedo, NAME_MAX, PATH_COLORS, type History, type PathColor, type Scenario, type Team } from "@/features/macro/scenario";
import { exportScenarioJson, parseScenarioJson } from "@/features/macro/scenarioJson";
import { openScenarioStore, type ScenarioStore, type ScenarioSummary } from "@/features/macro/store";
import { makeFilename, renderImage, shareImage } from "@/lib/share-image";
import { macroTemplate } from "@/lib/share-image/templates/macro";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { MacroShareButton } from "@/features/macro/MacroShareButton";
import type { HeroLane, HeroRole } from "@/types/hero";

const uid = () => crypto.randomUUID().replace(/-/g, "");
const TEAM_COLOR: Record<Team, string> = { blue: "rgb(var(--rift))", red: "rgb(var(--loss))" };
// Colors the line/arrow picker offers (keys live in scenario.ts). The PNG template keeps the same palette as hex.
const PATH_COLOR_CSS: Record<PathColor, string> = { rift: "rgb(var(--rift))", loss: "rgb(var(--loss))", accent: "rgb(var(--accent))", win: "rgb(var(--win))", text: "rgb(var(--text))" };
// Tooltip text for a tool button: its name plus the keyboard shortcut (see features/macro/shortcuts.ts).
const withKey = (label: string, key: string) => `${label} (${key})`;

export function MacroPlanner() {
  const toast = useToast();
  const [heroes, setHeroes] = useState<MacroHero[]>([]);
  const [heroError, setHeroError] = useState("");
  const [heroLoading, setHeroLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState<Team>("blue");
  const [history, setHistory] = useState<History<Scenario> | null>(null);
  const [stepId, setStepId] = useState("");
  const [store, setStore] = useState<ScenarioStore | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<ScenarioSummary[]>([]);
  const [persistent, setPersistent] = useState(true);
  const [pendingPng, setPendingPng] = useState<Blob | null>(null);
  const [pngFilename, setPngFilename] = useState("");
  const [exporting, setExporting] = useState(false);
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const mapAspect = MAP_ASPECT_FALLBACK;
  const [selectedHero, setSelectedHero] = useState<string | null>(null);
  const [lane, setLane] = useState<HeroLane | null>(null);
  const [role, setRole] = useState<HeroRole | null>(null);
  const [tool, setTool] = useState<"none" | "path" | "line" | "move" | "pan" | "pin" | "zone" | "erase" | "eye">("none");
  const [editingHeroMarkerId, setEditingHeroMarkerId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playElapsed, setPlayElapsed] = useState(0);
  const [notice, setNotice] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [zoneResizeMode, setZoneResizeMode] = useState(false);
  // Color for the next line or arrow; blue is the default, independent of the selected team.
  const [pathColor, setPathColor] = useState<PathColor>("rift");
  // What the Step name field shows while it is being edited. A Step always has a name, so an empty field cannot be stored:
  // the field keeps the raw text (it may be empty or end with a space) and the Step falls back to its position when the field is left empty.
  const [stepNameDraft, setStepNameDraft] = useState<{ id: string; text: string } | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const pngRenderIdRef = useRef(0);
  const panRef = useRef<{ pointerId: number; last: Point } | null>(null);
  const touchPointsRef = useRef<Map<number, Point>>(new Map());
  const touchPanRef = useRef<Point | null>(null);

  const dragRef = useRef<{ id: string; pointer: number; origin: Scenario } | null>(null);
  const resizeRef = useRef<{ id: string; centerX: number; origin: Scenario } | null>(null);
  const markMoveRef = useRef<{ id: string; origin: Scenario } | null>(null);
  const heroMovedRef = useRef(false);
  const [draftPoint, setDraftPoint] = useState<Point[] | null>(null);
  const onboarding = useDraftOnboarding(!heroLoading && !heroError && heroes.length > 0, "rovlab:macro:onboarding:v1");
  const onboardingSteps: OnboardingStep[] = [
    { title: "Macro Planner คืออะไร?", body: () => <p>{t("วางแผนการเดินเกมบนแผนที่ วางตำแหน่งฮีโร่ วาดเส้นทาง และแยกแผนเป็น Step เพื่ออธิบายจังหวะการเล่น")}</p> },
    { target: "macro-team", title: "เลือกทีม", body: () => <p>{t("เลือกทีมฟ้าหรือทีมแดงก่อนเพิ่มฮีโร่หรือวาดเส้น สีของเครื่องมือจะอิงตามทีมที่เลือก")}</p> },
    { target: "macro-heroes", title: "เลือกฮีโร่", body: () => <p>{t("ค้นหาหรือกรองตาม Role และ Lane แล้วแตะฮีโร่ที่ต้องการ รายการฮีโร่เลื่อนดูได้ภายในกรอบนี้")}</p> },
    { target: "macro-map", fallback: "macro-heroes", title: "วางและเลื่อนแผนที่", body: () => <p>{t("แตะเพื่อวางฮีโร่ แล้วลากฮีโร่เพื่อย้ายตำแหน่ง ใช้นิ้วเดียวเลื่อนหน้าเว็บได้ตามปกติ บนคอมพิวเตอร์เลือกเครื่องมือ Hand แล้วลาก หรือกดเมาส์กลางค้างไว้เพื่อลากเลื่อนแผนที่")}</p> },
    { target: "macro-tools", fallback: "macro-map", title: "วาดแผนการเล่น", body: () => <p>{t("ลากฮีโร่บนแผนที่เพื่อย้ายตำแหน่งได้ทันที ส่วนหมุดและโซนใช้เครื่องมือ Move")}</p> },
    { target: "macro-steps", fallback: "macro-map", title: "แบ่งแผนเป็น Step", body: () => <p>{t("เพิ่ม Step เพื่อแสดงลำดับเหตุการณ์ เช่น เริ่มเกม แย่ง Objective และเข้าทีมไฟต์ จากนั้นกดเล่นเพื่อจำลองการเคลื่อนที่")}</p> },
    { title: "บันทึกและแชร์", body: () => <p>{t("ระบบบันทึก Scenario ในเครื่องอัตโนมัติ ใช้ Export PNG เพื่อแชร์ภาพ หรือ Export/Import JSON เพื่อสำรองและย้าย Scenario")}</p> },
    { target: "macro-export-json", fallback: "macro-map", title: "Export JSON", body: () => <p>{t("ดาวน์โหลดไฟล์ JSON เพื่อสำรอง Scenario ทั้งหมดใน Step และนำกลับมาใช้ภายหลังได้")}</p> },
    { target: "macro-import-json", fallback: "macro-map", title: "Import JSON", body: () => <p>{t("นำไฟล์ JSON ที่เคย Export ไว้กลับมาใช้ เพื่อกู้คืนหรือย้าย Scenario เข้ามาในเครื่องนี้")}</p> },
    { target: "macro-export-png", fallback: "macro-map", title: "ดาวน์โหลดภาพ", body: () => <p>{t("สร้างภาพ PNG ของ Step ปัจจุบัน เพื่อบันทึกหรือแชร์แผนการเล่น")}</p> },
  ];

  const scenario = history?.present ?? null;
  const step = scenario?.steps.find((s) => s.id === stepId) ?? scenario?.steps[0] ?? null;
  const stepIndex = scenario?.steps.findIndex((s) => s.id === step?.id) ?? 0;
  const mapViewport = { width: 1000, height: 1000 / mapAspect };
  // Freehand path and straight arrow both draw on the map, so heroes and zones underneath must not take their pointer events.
  const drawingTool = tool === "path" || tool === "line";
  // What the line being drawn looks like: the picked color, or the selected team's color.
  const drawColor = PATH_COLOR_CSS[pathColor];
  // iOS Safari may take over vertical movement when touch-action is pan-y.
  // Use a non-passive native TouchEvent listener so two-finger gestures always
  // act on the map (pinch = zoom at the midpoint, midpoint move = pan), while
  // one-finger gestures remain available for page scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let lastDistance = 0;
    const gestureOf = (touches: TouchList) => {
      const a = { x: touches[0].clientX, y: touches[0].clientY };
      const b = { x: touches[1].clientX, y: touches[1].clientY };
      return { center: touchCenter(a, b), distance: touchDistance(a, b) };
    };
    const syncGesture = (touches: TouchList) => {
      if (touches.length >= 2) {
        const gesture = gestureOf(touches);
        touchPanRef.current = gesture.center;
        lastDistance = gesture.distance;
      } else {
        touchPanRef.current = null;
        lastDistance = 0;
      }
    };
    const onTouchStart = (event: TouchEvent) => syncGesture(event.touches);
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length < 2) return;
      event.preventDefault();
      event.stopPropagation();
      const { center, distance } = gestureOf(event.touches);
      const previous = touchPanRef.current;
      const factor = pinchFactor(lastDistance, distance);
      lastDistance = distance;
      if (previous) {
        const rect = svg.getBoundingClientRect();
        const sx = mapViewport.width / Math.max(1, rect.width);
        const sy = mapViewport.height / Math.max(1, rect.height);
        const dx = (center.x - previous.x) * sx;
        const dy = (center.y - previous.y) * sy;
        const anchor = { x: (previous.x - rect.left) * sx, y: (previous.y - rect.top) * sy };
        if (factor !== 1 || dx || dy) setView((current) => panBy(zoomAt(current, factor, anchor, mapViewport, mapAspect), dx, dy, mapViewport, mapAspect));
      }
      touchPanRef.current = center;
    };
    const onTouchEnd = (event: TouchEvent) => syncGesture(event.touches);
    const onTouchCancel = () => { touchPanRef.current = null; lastDistance = 0; };
    // Safari fires its own page-zoom gesture events for a two-finger pinch; stop them so only the map zooms.
    const onGesture = (event: Event) => event.preventDefault();
    svg.addEventListener("touchstart", onTouchStart, { passive: true });
    svg.addEventListener("touchmove", onTouchMove, { passive: false });
    svg.addEventListener("touchend", onTouchEnd, { passive: true });
    svg.addEventListener("touchcancel", onTouchCancel, { passive: true });
    svg.addEventListener("gesturestart", onGesture);
    svg.addEventListener("gesturechange", onGesture);
    return () => {
      svg.removeEventListener("touchstart", onTouchStart);
      svg.removeEventListener("touchmove", onTouchMove);
      svg.removeEventListener("touchend", onTouchEnd);
      svg.removeEventListener("touchcancel", onTouchCancel);
      svg.removeEventListener("gesturestart", onGesture);
      svg.removeEventListener("gesturechange", onGesture);
    };
  }, [stepId, mapViewport.width, mapViewport.height, mapAspect]);
  const frame = scenario ? playbackFrame(scenario.steps.length, playElapsed, 700, 300) : null;
  const displayStep = playing && scenario && frame ? scenario.steps[frame.from] ?? step : step;
  const displayHeroes = playing && scenario && frame ? interpolateHeroes(scenario.steps[frame.from] ?? step!, scenario.steps[frame.to] ?? step!, frame.t) : (step?.heroes ?? []);

  const loadHeroes = useCallback(async () => {
    setHeroLoading(true);
    setHeroError("");
    try {
      setHeroes(await getMacroHeroes());
    } catch {
      setHeroError(t("โหลดรายชื่อฮีโร่ไม่สำเร็จ"));
    } finally {
      setHeroLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadHeroes();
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
  }, [loadHeroes]);

  // Prepare the current PNG in the background so the Share API is called directly from the user's tap.
  // Web Share requires transient user activation; rendering first and sharing afterwards causes a second-tap flow on iOS.
  useEffect(() => {
    let active = true;
    const renderId = ++pngRenderIdRef.current;
    if (!scenario || !step || heroLoading) {
      setPendingPng(null);
      setExporting(false);
      return;
    }

    setPendingPng(null);
    setExporting(true);
    const timer = window.setTimeout(() => {
      const data = {
        scenarioName: scenario.name,
        step,
        heroes: step.heroes.map((marker) => {
          const hero = heroes.find((item) => item.id === marker.heroId);
          return { marker, hero: { id: marker.heroId, name: hero?.name ?? marker.heroSlug, icon: hero?.icon ?? "" } };
        }),
      };
      void renderImage(macroTemplate, data, { scale: 1.25 })
        .then((result) => {
          if (!active || renderId !== pngRenderIdRef.current) return;
          setPendingPng(result.blob);
          setPngFilename(makeFilename(`macro-${scenario.id.slice(0, 8)}-step-${scenario.steps.findIndex((item) => item.id === step.id) + 1}`));
        })
        .catch(() => {
          if (active && renderId === pngRenderIdRef.current) toast.error(t("สร้าง PNG ไม่สำเร็จ"));
        })
        .finally(() => {
          if (active && renderId === pngRenderIdRef.current) setExporting(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [scenario, step, heroes, heroLoading, toast]);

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
    if (!store || !scenario || dragRef.current) return;
    let active = true;
    const id = window.setTimeout(() => {
      void store.put(scenario).then(async () => { if (active) { setSavedScenarios(await store.list()); } }).catch(() => { if (active) setNotice(t("บันทึกในเครื่องไม่สำเร็จ")); });
    }, 350);
    return () => { active = false; window.clearTimeout(id); };
  }, [store, scenario]);

  const edit = useCallback((next: Scenario) => setHistory((h) => !h || next === h.present ? h : commit(h, touch(next, Date.now()))), []);
  const filteredHeroes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return heroes.filter((h) => (!q || h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q)) && (lane === null || heroLanes(h).includes(lane)) && (role === null || heroRoles(h).includes(role)) && !step?.heroes.some((m) => m.heroId === h.id));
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

  const onMapWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    if (playing || !scenario || !step || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const anchor = {
      x: (event.clientX - rect.left) * mapViewport.width / Math.max(1, rect.width),
      y: (event.clientY - rect.top) * mapViewport.height / Math.max(1, rect.height),
    };
    const factor = Math.exp(-event.deltaY * 0.0015);
    setView((current) => zoomAt(current, factor, anchor, mapViewport, mapAspect));
  };

  const onMapPointerDownCapture = (event: React.PointerEvent<SVGSVGElement>) => {
    if (playing || !scenario || !step) return;
    if (event.pointerType === "touch") {
      const point = { x: event.clientX, y: event.clientY };
      touchPointsRef.current.set(event.pointerId, point);
      if (touchPointsRef.current.size >= 2) {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        const points = [...touchPointsRef.current.values()];
        touchPanRef.current = { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length };
      }
      return;
    }
    const isDesktopPan = event.pointerType === "mouse" && (tool === "pan" || event.button === 1);
    if (!isDesktopPan) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    panRef.current = { pointerId: event.pointerId, last: point };
  };

  const onMapPointerMoveCapture = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "touch") return;
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const point = { x: event.clientX, y: event.clientY };
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (point.x - pan.last.x) * mapViewport.width / Math.max(1, rect.width);
    const dy = (point.y - pan.last.y) * mapViewport.height / Math.max(1, rect.height);
    if (dx || dy) setView((current) => panBy(current, dx, dy, mapViewport, mapAspect));
    pan.last = point;
  };

  const onMapPointerUpCapture = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "touch") {
      touchPointsRef.current.delete(event.pointerId);
      return;
    }
    if (panRef.current?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    panRef.current = null;
  };

  const onMapPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (playing || !scenario || !step) return;
    if (selectedHero) {
      const p = svgPoint(event);
      if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) placeSelected(p);
      return;
    }
    if (tool === "pin" || tool === "zone" || tool === "eye") {
      const p = svgPoint(event);
      if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) edit(addMark(scenario, step.id, { id: uid(), kind: tool === "zone" ? "zone" : "pin", side: "neutral", x: p.x, y: p.y, radius: tool === "zone" ? 0.09 : tool === "eye" ? 0.025 : 0.018, label: tool === "zone" ? "Zone" : tool === "eye" ? "Eye" : "Objective" }));
      return;
    }
    if (!drawingTool) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraftPoint([svgPoint(event)]);
  };
  const onMapPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const markMove = markMoveRef.current;
    if (markMove && scenario && step) {
      const point = svgPoint(event);
      const activeStepId = step.id;
      setHistory((h) => h ? { ...h, present: moveMark(h.present, activeStepId, markMove.id, point) } : h);
      return;
    }
    const resize = resizeRef.current;
    if (resize && scenario && step) {
      const p = svgPoint(event);
      const activeStepId = step.id;
      const radius = Math.abs(p.x - resize.centerX);
      setHistory((h) => h ? { ...h, present: resizeMark(h.present, activeStepId, resize.id, radius) } : h);
      return;
    }
    if (!draftPoint) return;
    const p = svgPoint(event);
    const next = { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) };
    // Straight arrow keeps only its start and the current end, so the preview is always one straight segment.
    setDraftPoint((old) => old ? (tool === "line" ? [old[0], next] : [...old, next]) : old);
  };
  const onMapPointerUp = () => {
    if (markMoveRef.current) {
      const move = markMoveRef.current;
      markMoveRef.current = null;
      setHistory((h) => !h || h.present === move.origin ? h : commit({ ...h, present: move.origin }, touch(h.present, Date.now())));
      return;
    }
    if (!draftPoint || !scenario || !step) return;
    const points = tool === "line" ? (draftPoint.length > 1 ? [draftPoint[0], draftPoint[draftPoint.length - 1]] : draftPoint) : finishStroke(draftPoint);
    if (pathLength(points) > 0.025) edit(addPath(scenario, step.id, { id: uid(), side: team, arrow: true, points, color: pathColor }));
    setDraftPoint(null);
  };

  const onHeroPointerDown = (event: React.PointerEvent<SVGGElement>, id: string) => {
    // Let the map own the gesture while drawing so a hero underneath cannot capture it.
    if (drawingTool) return;
    event.stopPropagation();
    heroMovedRef.current = false;
    if (playing) return;
    if (tool === "erase") { event.stopPropagation(); edit(removeHero(scenario!, step!.id, id)); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (history) dragRef.current = { id, pointer: event.pointerId, origin: history.present };
  };
  const onHeroPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || !scenario || !step) return;
    heroMovedRef.current = true;
    const p = svgPoint(event);
    const activeStepId = step.id;
    setHistory((h) => h ? { ...h, present: moveHero(h.present, activeStepId, drag.id, p) } : h);
  };
  const onZoneResizePointerUp = () => {
    const resize = resizeRef.current;
    if (!resize) return;
    resizeRef.current = null;
    setHistory((h) => !h || h.present === resize.origin ? h : commit({ ...h, present: resize.origin }, touch(h.present, Date.now())));
  };

  const onHeroPointerUp = () => {
    if (!dragRef.current) return;
    const origin = dragRef.current.origin;
    dragRef.current = null;
    setHistory((h) => h ? commit({ ...h, present: origin }, touch(h.present, Date.now())) : h);
  };

  const persistCurrent = async () => {
    if (!store || !scenario) return;
    await store.put(scenario);
    setSavedScenarios(await store.list());
  };
  const createNewScenario = async () => {
    await persistCurrent();
    const next = createScenario(uid(), "Macro Scenario", uid(), Date.now());
    setHistory(createHistory(next)); setStepId(next.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false);
  };
  const duplicateScenario = async () => {
    if (!scenario) return;
    await persistCurrent();
    const parsed = parseScenarioJson(exportScenarioJson(scenario), uid, Date.now());
    if (parsed.ok) { setHistory(createHistory(parsed.scenario)); setStepId(parsed.scenario.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false); }
  };
  const loadScenario = async (id: string) => {
    if (!store) return;
    await persistCurrent();
    const next = await store.get(id);
    if (next) { setHistory(createHistory(next)); setStepId(next.steps[0]?.id ?? ""); setPlayElapsed(0); setPlaying(false); }
  };
  const deleteScenario = async () => {
    if (!store || !scenario) return;
    const confirmed = await confirmDialog({ title: t("ลบ Scenario นี้?"), danger: true });
    if (!confirmed) return;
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
  const undoEdit = () => setHistory((h) => { if (!h) return h; const next = undo(h); return next === h ? h : { ...next, present: touch(next.present, Date.now()) }; });
  const redoEdit = () => setHistory((h) => { if (!h) return h; const next = redo(h); return next === h ? h : { ...next, present: touch(next.present, Date.now()) }; });

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportJson = () => { if (scenario) download(new Blob([exportScenarioJson(scenario)], { type: "application/json" }), `${scenario.name || "macro"}.json`); };
  const importJson = async (file?: File) => {
    if (!file) return;
    const parsed = parseScenarioJson(await file.text(), uid, Date.now());
    if (!parsed.ok) { setNotice(t("ไฟล์ Scenario ไม่ถูกต้อง")); return; }
    edit(parsed.scenario); setStepId(parsed.scenario.steps[0]?.id ?? "");
  };
  const exportPng = async () => {
    if (!pendingPng || !scenario || !step || exporting) return;
    const outcome = await shareImage(pendingPng, pngFilename, {
      title: `${scenario.name || "Macro Planner"} · ${step.name}`,
      text: "RoV LAB Macro Planner",
      // If the browser still rejects the share sheet, download immediately instead of asking for another tap.
      downloadOnBlocked: true,
    });
    if (outcome === "shared") toast.success(t("แชร์รูปแล้ว"));
    else if (outcome === "downloaded") toast.success(t("ดาวน์โหลดรูปแล้ว"));
  };

  // Desktop keyboard shortcuts (features/macro/shortcuts.ts decides which key is a shortcut). The handler is re-assigned on every
  // render, so it always sees the current state; the window listener below is added once.
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (event) => {
    if (!scenario || !step || editingHeroMarkerId || onboarding.open) return;
    const el = event.target instanceof HTMLElement ? event.target : null;
    const action = shortcutFor(event, { tag: el?.tagName ?? "", editable: !!el?.isContentEditable, inDialog: !!el?.closest('[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]') });
    if (!action) return;
    // While Play runs the map is read-only, same as the buttons and the pointer handlers.
    if (playing && (action.type === "undo" || action.type === "redo" || action.type === "step" || action.type === "deleteSelected")) return;
    if (action.type === "deleteSelected" && !selectedZoneId) return;
    event.preventDefault();
    switch (action.type) {
      case "tool": setTool((current) => (current === action.tool ? "none" : action.tool)); break;
      case "undo": undoEdit(); break;
      case "redo": redoEdit(); break;
      case "step": { const next = scenario.steps[stepIndex + action.delta]; if (next) setStepId(next.id); break; }
      case "play": if (frame?.done) setPlayElapsed(0); setPlaying((v) => !v || !!frame?.done); break;
      case "zoom": setView((v) => action.to === "reset" ? DEFAULT_VIEW : zoomAt(v, action.to === "in" ? 1.25 : 1 / 1.25, { x: 500, y: mapViewport.height / 2 }, mapViewport, mapAspect)); break;
      case "cancel": setSelectedHero(null); setTool("none"); setSelectedZoneId(null); setZoneResizeMode(false); setDraftPoint(null); break;
      case "deleteSelected": if (selectedZoneId) { edit(removeMark(scenario, step.id, selectedZoneId)); setSelectedZoneId(null); setZoneResizeMode(false); } break;
    }
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keyHandlerRef.current(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!scenario || !step) return <div className="mx-auto w-full max-w-5xl space-y-5 pb-4"><Skeleton className="h-48" /></div>;

  const rect = mapRect(view, mapViewport, mapAspect);
  const toSvg = (p: Point) => mapToScreen(p, view, mapViewport, mapAspect);
  const pointString = (points: Point[]) => points.map((p) => { const q = toSvg(p); return `${q.x},${q.y}`; }).join(" ");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1"><h1 className="font-display text-xl font-semibold sm:text-2xl">{t("Macro Planner")}</h1><p className="max-w-2xl text-sm leading-relaxed text-text-muted">{t("วางแผนการเล่นบนแผนที่")}</p></div>
          <div className="flex shrink-0 items-center gap-2"><Link to="/macro/community" className="inline-flex min-h-10 items-center rounded-lg border border-border bg-bg-surface px-3 py-2 text-sm text-text-muted hover:text-text">{t("Community")}</Link><MacroShareButton scenario={scenario} />{!onboarding.open && <Button size="sm" variant="outline" onClick={onboarding.show} className="min-h-10 shrink-0 gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text"><HelpCircle size={16}/>{t("วิธีใช้งาน")}</Button>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-bg-surface p-3 sm:p-4">
          <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
            <Select value={scenario.id} onChange={(e) => void loadScenario(e.target.value)} className="min-w-0 flex-1 text-sm" aria-label={t("เลือก Scenario")}>
              {savedScenarios.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              {!savedScenarios.some((item) => item.id === scenario.id) && <option value={scenario.id}>{scenario.name}</option>}
            </Select>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="icon" variant="outline" onClick={createNewScenario} className="rounded-lg border border-border" title={t("ใหม่")} aria-label={t("ใหม่")}><FilePlus2 size={16}/></Button>
              <Button size="icon" variant="outline" onClick={duplicateScenario} className="rounded-lg border border-border" title={t("ทำสำเนา")} aria-label={t("ทำสำเนา")}><Copy size={16}/></Button>
              <Button size="icon" variant="outline" onClick={() => void deleteScenario()} className="rounded-lg border border-loss/40 text-loss" title={t("ลบ")} aria-label={t("ลบ")}><Trash2 size={16}/></Button>
            </div>
          </div>
          <span className="hidden h-8 w-px bg-border sm:block" aria-hidden="true"/>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" onClick={undoEdit} disabled={!canUndo(history!)} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("ย้อนกลับ")}><Undo2 size={16}/></Button>
            <Button size="icon" variant="outline" onClick={redoEdit} disabled={!canRedo(history!)} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("ทำซ้ำ")}><Redo2 size={16}/></Button>
          </div>
          <span className="h-8 w-px bg-border" aria-hidden="true"/>
          <div className="flex items-center gap-2">
            <Button data-tour="macro-export-json" size="icon" variant="outline" onClick={exportJson} className="rounded-lg border border-border p-2" title={t("Export JSON")} aria-label={t("Export JSON")}><FileDown size={16}/></Button>
            <label data-tour="macro-import-json" className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border p-2" title={t("Import JSON")} aria-label={t("Import JSON")}><FileUp size={16}/><Input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void importJson(e.target.files?.[0]); e.currentTarget.value = ""; }}/></label>
            <Button data-tour="macro-export-png" size="icon" variant="outline" onClick={() => void exportPng()} disabled={exporting || !pendingPng} className="rounded-lg border border-border p-2 disabled:opacity-50" title={t("Export PNG")} aria-label={t("Export PNG")}>{exporting ? <span className="text-xs">{t("กำลังสร้างรูป...")}</span> : <Download size={16}/>}</Button>
          </div>
          {!persistent && <p className="basis-full text-xs text-warn">{t("โหมดชั่วคราว: รีเฟรชแล้วข้อมูลหาย")}</p>}
        </div>
      </header>
      {notice && <div role="status" className="flex items-center justify-between rounded-lg border border-border bg-bg-surface px-3 py-2 text-xs">{notice}<Button size="icon" variant="outline" onClick={() => setNotice("")} aria-label={t("ปิด")}><X size={14}/></Button></div>}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
        <aside data-tour="macro-heroes" className="order-2 min-w-0 space-y-3 rounded-2xl border border-border bg-bg-surface p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-xl md:order-2">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{t("เลือกฮีโร่")}</h2><span className="text-xs text-text-faint">{filteredHeroes.length}</span></div>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ค้นหาฮีโร่")} className="w-full"/>
          <div className="space-y-1.5"><div className="-mx-1"><RoleFilterRow value={role} onChange={setRole} /></div><div className="-mx-1"><LaneFilterRow value={lane} onChange={setLane} /></div></div>
          <div data-tour="macro-team" className="space-y-1"><p className="text-[11px] text-text-muted">{t("เลือกทีมสำหรับวางฮีโร่และวาดเส้น")}</p><div className="flex gap-2">
            {(["blue","red"] as Team[]).map((v) => <Button size="md" variant="outline" key={v} onClick={() => setTeam(v)} aria-pressed={team === v} className="min-h-12 flex-1 rounded-full border px-3 py-2 text-xs font-medium transition-colors" style={{ borderColor: team === v ? TEAM_COLOR[v] : undefined, background: team === v ? TEAM_COLOR[v] : undefined, color: team === v ? "white" : undefined }} >{team === v && <Check size={15} strokeWidth={3} />}{v === "blue" ? t("ทีมฟ้า") : t("ทีมแดง")}</Button>)}
          </div></div>
          <div className="max-h-[min(30vh,16rem)] overflow-y-auto overscroll-contain rounded-b-xl border-b border-border pb-2 pr-1 md:max-h-[min(72vh,42rem)]">
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-5 xl:grid-cols-6">
              {heroLoading ? <Skeleton className="col-span-full h-24" /> : heroError ? <div className="col-span-full"><ErrorState message={heroError} onRetry={() => void loadHeroes()} /></div> : filteredHeroes.length === 0 ? <div className="col-span-full"><EmptyState icon={Search} title={t("ไม่พบฮีโร่")} description={t("ลองเปลี่ยนคำค้นหาหรือตัวกรอง")} /></div> : filteredHeroes.map((hero) => (
                <button type="button" key={hero.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/rovlab-hero", hero.id); e.dataTransfer.effectAllowed = "copy"; setSelectedHero(hero.id); }} onClick={() => setSelectedHero((old) => old === hero.id ? null : hero.id)} aria-pressed={selectedHero === hero.id} className={`flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-lg border p-0 pb-1 text-center transition-colors ${selectedHero === hero.id ? "border-accent bg-accent/10" : "border-border bg-bg-surface hover:border-accent/40"}`}>
                  <div className="flex aspect-square w-full min-w-0 items-center justify-center overflow-hidden bg-bg-raised text-xs font-display text-text-faint">
                    <HeroIcon icon={hero.icon} name={hero.name} decorative className="h-full w-full object-cover text-sm sm:text-base"/>
                  </div>
                  <span className="w-full truncate px-1 text-[11px] leading-tight sm:text-xs">{hero.name}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-text-faint">{selectedHero ? t("แตะตำแหน่งบนแผนที่เพื่อวางฮีโร่") : t("เลือกฮีโร่ แล้วแตะบนแผนที่เพื่อวาง")}</p>
        </aside>

        <section className="order-1 min-w-0 space-y-2 md:order-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Input value={scenario.name} onChange={(e) => edit(renameScenario(scenario, e.target.value))} aria-label={t("ชื่อ Scenario")} className="min-w-0 flex-1 rounded-lg border border-border bg-bg-surface px-3 py-2 text-base font-medium sm:text-sm"/>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="outline" onClick={() => setView((v) => zoomAt(v, 1 / 1.25, { x: 500, y: mapViewport.height / 2 }, mapViewport, mapAspect))} className="rounded-lg border border-border" aria-label={t("ซูมออก")}><Minus size={16}/></Button>
              <span className="min-w-12 text-center text-xs tabular-nums">{Math.round(view.zoom * 100)}%</span>
              <Button size="icon" variant="outline" onClick={() => setView((v) => zoomAt(v, 1.25, { x: 500, y: mapViewport.height / 2 }, mapViewport, mapAspect))} className="rounded-lg border border-border" aria-label={t("ซูมเข้า")}><Plus size={16}/></Button>
              <Button size="icon" variant="outline" onClick={() => setView(DEFAULT_VIEW)} className="rounded-lg border border-border" title={t("รีเซ็ต")} aria-label={t("รีเซ็ต")}><RotateCcw size={16}/></Button>
            </div>
          </div>
          <div className="w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-bg">
            <svg data-tour="macro-map" ref={svgRef} viewBox={`0 0 1000 ${mapViewport.height}`} className="block h-auto w-full max-w-full select-none" style={{ width: "100%", maxWidth: "100%", aspectRatio: `${mapAspect}`, touchAction: (tool === "none" && !selectedHero) || tool === "pan" ? "pan-y" : "none" }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!scenario || !step) return; const id = e.dataTransfer.getData("text/rovlab-hero"); const hero = heroes.find((h) => h.id === id); if (!hero) return; const rect = e.currentTarget.getBoundingClientRect(); const pixel = { x: (e.clientX - rect.left) * mapViewport.width / rect.width, y: (e.clientY - rect.top) * mapViewport.height / rect.height }; const p = screenToMap(pixel, view, mapViewport, mapAspect); const check = canPlaceHero(step, hero.id, team); if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && check === "ok") edit(placeHero(scenario, step.id, { id: uid(), heroId: hero.id, heroSlug: hero.slug, team, x: p.x, y: p.y })); else setNotice(check === "team_full" ? t("ทีมนี้มีฮีโร่ครบ 5 ตัวแล้ว") : t("ไม่สามารถวางฮีโร่ตำแหน่งนี้ได้")); }} onWheel={onMapWheel} onPointerDownCapture={onMapPointerDownCapture} onPointerMoveCapture={onMapPointerMoveCapture} onPointerUpCapture={onMapPointerUpCapture} onPointerCancelCapture={onMapPointerUpCapture} onPointerDown={onMapPointerDown} onPointerMove={(e) => { onMapPointerMove(e); onHeroPointerMove(e); }} onPointerUp={() => { onMapPointerUp(); onHeroPointerUp(); onZoneResizePointerUp(); }} onPointerCancel={() => { setDraftPoint(null); onMapPointerUp(); onHeroPointerUp(); onZoneResizePointerUp(); }}>
              <image href={MAP_URL} x={rect.x} y={rect.y} width={rect.width} height={rect.height} preserveAspectRatio="none"/>
              {(displayStep?.paths ?? []).map((path) => {
                const barbs = path.arrow ? arrowBarbs(path.points) : null;
                const a = barbs ? toSvg(barbs[0]) : null; const b = barbs ? toSvg(barbs[1]) : null;
                const end = path.points[path.points.length - 1]; const tip = end ? toSvg(end) : null;
                // A path with its own color uses it; older paths (no color) keep following their team.
                const stroke = PATH_COLOR_CSS[path.color ?? "rift"];
                return <g key={path.id}>
                  <polyline points={pointString(path.points)} fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
                  <polyline points={pointString(path.points)} fill="none" stroke="transparent" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" pointerEvents={tool === "erase" ? "stroke" : "none"} onPointerDown={(event) => { if (tool === "erase" && !playing) { event.stopPropagation(); edit(removePath(scenario, step.id, path.id)); } }} className={tool === "erase" ? "cursor-crosshair" : undefined}/>
                  {a && b && tip && <path d={`M ${a.x} ${a.y} L ${tip.x} ${tip.y} L ${b.x} ${b.y}`} fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
                </g>;
              })}
              {(displayStep?.marks ?? []).map((mark) => { const p = toSvg(mark); const radius = mark.radius * 1000 * view.zoom; const isZone = mark.kind === "zone"; const isEye = mark.label === "Eye"; return <g key={mark.id} transform={`translate(${p.x} ${p.y})`} onPointerDown={(e) => { if (tool === "erase" && !playing) { e.stopPropagation(); edit(removeMark(scenario, step.id, mark.id)); if (isZone) { setSelectedZoneId(null); setZoneResizeMode(false); } return; } if (tool === "move" && !playing && history) { e.preventDefault(); svgRef.current?.setPointerCapture(e.pointerId); markMoveRef.current = { id: mark.id, origin: history.present }; } }}><circle r={radius} fill={isZone ? "rgb(var(--accent) / 0.08)" : "rgb(var(--accent))"} stroke="rgb(var(--accent))" strokeWidth="3" strokeDasharray={isZone ? "9 7" : undefined} vectorEffect="non-scaling-stroke" className={isZone ? "cursor-pointer" : undefined} onPointerDown={isZone ? (e) => { if (tool !== "move" && tool !== "erase" && !drawingTool) e.stopPropagation(); } : undefined} onClick={isZone ? (e) => { e.stopPropagation(); if (!playing && tool !== "move" && tool !== "erase" && !drawingTool) { setSelectedZoneId(mark.id); setZoneResizeMode(false); } } : undefined} aria-label={isZone ? t("เลือกโซนเพื่อปรับขนาด") : undefined}/>{!isZone && <foreignObject x="-16" y="-20" width="32" height="36" pointerEvents="none"><div className="flex h-9 w-8 items-center justify-center text-text">{isEye ? <Eye size={24}/> : <MapPin size={28} fill="currentColor"/>}</div></foreignObject>}{isZone && <g role="button" tabIndex={0} aria-label={t("ปรับขนาดโซน")} className="cursor-pointer" onPointerDown={(e) => { if (drawingTool) return; e.stopPropagation(); if (playing) return; if (tool === "erase") { edit(removeMark(scenario, step.id, mark.id)); setSelectedZoneId(null); setZoneResizeMode(false); return; } if (!history || tool === "move") return; e.preventDefault(); svgRef.current?.setPointerCapture(e.pointerId); setSelectedZoneId(mark.id); setZoneResizeMode(true); resizeRef.current = { id: mark.id, centerX: mark.x, origin: history.present }; }} onClick={(e) => { e.stopPropagation(); if (!playing && tool !== "erase" && !drawingTool) { setSelectedZoneId(mark.id); setZoneResizeMode(true); } }} onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !playing) { e.preventDefault(); setSelectedZoneId(mark.id); setZoneResizeMode(true); } }}><circle cx={radius} cy="0" r="18" fill="rgb(var(--bg-raised))" stroke="rgb(var(--text))" strokeWidth="2" vectorEffect="non-scaling-stroke"/><foreignObject x={radius - 10} y="-10" width="20" height="20" pointerEvents="none"><div className="flex h-5 w-5 items-center justify-center text-text"><MoveDiagonal size={18} strokeWidth={2}/></div></foreignObject></g>}{!isEye && <text y={radius + 18} textAnchor="middle" fill="rgb(var(--text))" stroke="rgb(var(--bg))" strokeWidth="3" paintOrder="stroke" fontSize="16">{mark.label}</text>}</g>; })}
              {draftPoint && <polyline points={pointString(tool === "line" ? draftPoint : finishStroke(draftPoint))} fill="none" stroke={drawColor} strokeWidth="4" strokeDasharray="6 5" vectorEffect="non-scaling-stroke"/>}
              {draftPoint && tool === "line" && (() => {
                const barbs = arrowBarbs(draftPoint);
                if (!barbs) return null;
                const a = toSvg(barbs[0]); const b = toSvg(barbs[1]); const tip = toSvg(draftPoint[draftPoint.length - 1]);
                return <path d={`M ${a.x} ${a.y} L ${tip.x} ${tip.y} L ${b.x} ${b.y}`} fill="none" stroke={drawColor} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>;
              })()}
              {displayHeroes.map((marker) => {
                const p = toSvg(marker);
                const hero = heroes.find((h) => h.id === marker.heroId);
                return <g key={marker.id} opacity={"opacity" in marker && typeof marker.opacity === "number" ? marker.opacity : 1} transform={`translate(${p.x} ${p.y})`} onPointerDown={(e) => onHeroPointerDown(e, marker.id)} onClick={() => { if (!playing && !drawingTool && !heroMovedRef.current) setEditingHeroMarkerId(marker.id); }} className="cursor-grab active:cursor-grabbing" style={{ touchAction: "none" }}>
                  <circle r="30" fill={TEAM_COLOR[marker.team]} stroke="rgb(var(--text))" strokeWidth="3"/>
                  {hero?.icon && <><defs><clipPath id={`macro-hero-clip-${marker.id}`}><circle r="25"/></clipPath></defs><image href={hero.icon} x="-25" y="-25" width="50" height="50" preserveAspectRatio="xMidYMid slice" clipPath={`url(#macro-hero-clip-${marker.id})`}/></>}
                  <text y="48" textAnchor="middle" fill="rgb(var(--text))" stroke="rgb(var(--bg))" strokeWidth="3" paintOrder="stroke" fontSize="17" fontWeight="700">{hero?.name ?? marker.heroSlug}</text>
                  
                </g>;
              })}
            </svg>
          </div>
          {step.marks.some((mark) => mark.id === selectedZoneId && mark.kind === "zone") && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg-surface p-2">
            {step.marks.some((mark) => mark.id === selectedZoneId && mark.kind === "zone") ? (() => { const zone = step.marks.find((mark) => mark.id === selectedZoneId && mark.kind === "zone")!; return <><span className="mr-auto text-xs text-text-muted">{t("ขนาดโซน")}</span>{zoneResizeMode && <input type="range" min="0.01" max="0.25" step="0.005" value={zone.radius} disabled={playing} aria-label={t("ขนาดโซน")} className="min-w-0 flex-1 accent-accent" onChange={(event) => edit(resizeMark(scenario, step.id, zone.id, Number(event.target.value)))}/>}<span className="w-12 text-right text-xs tabular-nums">{Math.round(zone.radius * 100)}%</span><Button size="icon" variant="outline" onClick={() => { setSelectedZoneId(null); setZoneResizeMode(false); }} aria-label={t("เสร็จสิ้น")} title={t("เสร็จสิ้น")}><Check size={16}/></Button></>; })() : null}
          </div>}
          <div data-tour="macro-tools" className="flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] text-text-faint">{selectedHero ? t("แตะตำแหน่งบนแผนที่เพื่อวางฮีโร่") : tool === "pan" ? t("ลากเพื่อเลื่อนแผนที่ · แตะเครื่องมือซ้ำเพื่อยกเลิก") : t("แตะเครื่องมือซ้ำเพื่อยกเลิก")}</p><div className="flex gap-1"><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "path" ? "none" : "path")} className={`rounded-lg border ${tool === "path" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("วาดเส้น"), "P")} aria-label={t("วาดเส้น")} aria-keyshortcuts="P" aria-pressed={tool === "path"}><PencilLine size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "line" ? "none" : "line")} className={`rounded-lg border ${tool === "line" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("ลูกศรเส้นตรง"), "A")} aria-label={t("ลูกศรเส้นตรง")} aria-keyshortcuts="A" aria-pressed={tool === "line"}><ArrowUpRight size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "erase" ? "none" : "erase")} className={`rounded-lg border ${tool === "erase" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("ยางลบ"), "E")} aria-label={t("ยางลบ")} aria-keyshortcuts="E" aria-pressed={tool === "erase"}><Eraser size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "pin" ? "none" : "pin")} className={`rounded-lg border ${tool === "pin" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("Map Pin"), "M")} aria-label={t("Map Pin")} aria-keyshortcuts="M" aria-pressed={tool === "pin"}><MapPin size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "eye" ? "none" : "eye")} className={`rounded-lg border ${tool === "eye" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("จุดสังเกต"), "O")} aria-label={t("จุดสังเกต")} aria-keyshortcuts="O" aria-pressed={tool === "eye"}><Eye size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "zone" ? "none" : "zone")} className={`rounded-lg border ${tool === "zone" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey(t("โซน"), "Z")} aria-label={t("โซน")} aria-keyshortcuts="Z" aria-pressed={tool === "zone"}><CircleDashed size={17}/></Button><Button size="icon" variant="outline" onClick={() => setTool((current) => current === "move" ? "none" : "move")} className={`rounded-lg border ${tool === "move" ? "border-accent bg-accent/10 text-accent" : "border-border"}`} title={withKey("Move", "V")} aria-label="Move" aria-keyshortcuts="V" aria-pressed={tool === "move"}><Move size={17}/></Button></div></div>
          <p className="hidden text-[11px] leading-relaxed text-text-faint lg:block">{t("ปุ่มลัด: V Move · P วาดเส้น · A ลูกศร · E ยางลบ · M Pin · O จุดสังเกต · Z โซน · Space เล่นแผน · ← → เปลี่ยน Step · + - ซูม · Ctrl+Z ย้อนกลับ")}</p>
          {drawingTool && <div role="group" aria-label={t("สีเส้น")} className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[11px] text-text-faint">{t("สีเส้น")}</span>
            {PATH_COLORS.map((c) => {
              const label = c === "rift" ? t("สีฟ้า") : c === "loss" ? t("สีแดง") : c === "accent" ? t("สีทอง") : c === "win" ? t("สีเขียว") : t("สีขาว");
              const on = pathColor === c;
              return <Button key={c} size="icon" variant="ghost" onClick={() => setPathColor(c)} aria-pressed={on} aria-label={label} title={label} className="h-9 w-9 rounded-lg border-0 p-1 shadow-none"><span className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: PATH_COLOR_CSS[c] }}>{on && <Check size={14} strokeWidth={3} className="text-accent-fg" aria-hidden="true"/>}</span></Button>;
            })}
          </div>}
          <div className="flex items-center justify-between gap-2"><span className="text-xs text-text-faint">{t("จำลองการเคลื่อนที่ตาม Step")}</span><Button size="md" variant="outline" onClick={() => { if (frame?.done) setPlayElapsed(0); setPlaying((v) => !v || !!frame?.done); }} className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 px-3 py-2 text-xs text-accent">{playing ? <Pause size={14}/> : <Play size={14} />}{playing ? t("หยุดชั่วคราว") : t("เล่นแผน")}</Button></div>
          <div data-tour="macro-steps" className="flex items-center gap-2 overflow-x-auto pb-1">
            {scenario.steps.map((s, i) => <Button size="md" variant="outline" key={s.id} onClick={() => setStepId(s.id)} className={`shrink-0 rounded-lg border px-3 py-2 text-xs ${s.id === step.id ? "border-accent bg-accent/10 text-accent" : "border-border"}`}>{i + 1}. {s.name}</Button>)}
            <Button size="icon" variant="outline" onClick={addNewStep} disabled={scenario.steps.length >= 30} className="shrink-0 rounded-lg border border-dashed border-border px-3 py-2 text-xs disabled:opacity-40"><Plus size={14}/></Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={stepNameDraft?.id === step.id ? stepNameDraft.text : step.name} maxLength={NAME_MAX} onChange={(e) => { setStepNameDraft({ id: step.id, text: e.target.value }); edit(renameStep(scenario, step.id, e.target.value)); }} onBlur={() => { if (stepNameDraft?.id === step.id && stepNameDraft.text.trim() === "") edit(renameStep(scenario, step.id, String(stepIndex + 1))); setStepNameDraft(null); }} aria-label={t("ชื่อ Step")} className="min-w-0 flex-1 text-base sm:text-sm"/>
            <Button size="icon" variant="outline" onClick={() => { const id = uid(); edit(duplicateStep(scenario, step.id, id)); setStepId(id); }} disabled={scenario.steps.length >= 30} className="rounded-lg border border-border" title={t("ทำสำเนา Step")} aria-label={t("ทำสำเนา Step")}><Copy size={16}/></Button>
            <Button size="icon" variant="outline" onClick={() => { if (stepIndex > 0) { edit(reorderStep(scenario, stepIndex, stepIndex - 1)); } }} disabled={stepIndex <= 0} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("เลื่อน Step ซ้าย")}><ArrowLeft size={14}/></Button>
            <Button size="icon" variant="outline" onClick={() => { if (stepIndex < scenario.steps.length - 1) edit(reorderStep(scenario, stepIndex, stepIndex + 1)); }} disabled={stepIndex >= scenario.steps.length - 1} className="rounded-lg border border-border p-2 disabled:opacity-40" aria-label={t("เลื่อน Step ขวา")}><ArrowRight size={14}/></Button>
            <Button size="icon" variant="outline" onClick={() => { if (scenario.steps.length > 1) { const next = scenario.steps[stepIndex === 0 ? 1 : stepIndex - 1]; edit(deleteStep(scenario, step.id)); if (next) setStepId(next.id); } }} disabled={scenario.steps.length <= 1} className="rounded-lg border border-loss/40 p-2 text-loss disabled:opacity-40" aria-label={t("ลบ Step")}><Trash2 size={14}/></Button>
          </div>
        </section>
      </div>
      {editingHeroMarkerId && (() => {
        const marker = step.heroes.find((item) => item.id === editingHeroMarkerId);
        if (!marker) return null;
        const choices = heroes.filter((hero) => hero.id === marker.heroId || !step.heroes.some((item) => item.id !== marker.id && item.heroId === hero.id));
        return <Modal title={t("เปลี่ยนฮีโร่")} onClose={() => setEditingHeroMarkerId(null)} wide>
          <div className="space-y-3">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ค้นหาฮีโร่")} className="w-full"/>
            <div className="space-y-1.5"><div className="-mx-1"><RoleFilterRow value={role} onChange={setRole}/></div><div className="-mx-1"><LaneFilterRow value={lane} onChange={setLane}/></div></div>
            <div className="grid max-h-[55vh] grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6 md:grid-cols-8">
              {choices.filter((hero) => (!query.trim() || hero.name.toLowerCase().includes(query.trim().toLowerCase()) || hero.slug.toLowerCase().includes(query.trim().toLowerCase())) && (lane === null || heroLanes(hero).includes(lane)) && (role === null || heroRoles(hero).includes(role))).map((hero) => <button type="button" key={hero.id} onClick={() => { const next = replaceHero(scenario, step.id, marker.id, hero.id, hero.slug); if (next === scenario) setNotice(t("ฮีโร่นี้อยู่ในแผนแล้ว")); else edit(next); setEditingHeroMarkerId(null); setQuery(""); }} className="flex min-w-0 flex-col items-center gap-1 rounded-lg border border-border p-2 text-center hover:border-accent/50">
                <HeroIcon icon={hero.icon} name={hero.name} decorative className="h-12 w-12"/>
                <span className="w-full truncate text-xs">{hero.name}</span>
              </button>)}
            </div>
          </div>
        </Modal>;
      })()}
      {onboarding.open && <DraftOnboarding onClose={onboarding.close} steps={onboardingSteps} />}
    </div>
  );
}
