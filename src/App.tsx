import { lazy, useEffect, type ComponentType, type ReactNode } from "react";
import { useBlocker } from "react-router-dom";
import { confirmDialog } from "@/features/community/confirm";
import { useHasUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { syncReducedMotionPreference, syncThemePreference } from "@/features/settings/preferences";
import { Routes, Route } from "react-router-dom";
import { AppShell } from "@/layouts/AppShell";
import { PageNav, type Crumb } from "@/components/layout/PageNav";
import { RouteMeta } from "@/components/RouteMeta";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { MaintenanceGate } from "@/features/maintenance/MaintenanceGate";
import { loadPacks, t, type PackName } from "@/i18n";
// Home เป็นหน้าแรก/LCP จึง import แบบปกติ (ไม่ lazy) เพื่อไม่ให้เกิด request ซ้อนกัน
import { Home } from "@/pages/Home";

// หน้าอื่นทั้งหมดโหลดตามเส้นทาง (route-level code splitting) เพื่อลด JS ที่ไม่ได้ใช้ในหน้าแรก
// หน้าเหล่านี้ export แบบ named export จึงแปลงเป็น default ให้ React.lazy
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// pack: the route's English pack, loaded in parallel with the page chunk (English mode only; Thai resolves at once).
function lazyNamed<M extends Record<string, any>, K extends keyof M>(load: () => Promise<M>, name: K, pack?: PackName) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(() => Promise.all([load(), loadPacks(pack ? [pack, "common"] : [])]).then(([m]) => ({ default: m[name] as ComponentType<any> })));
}

const Heroes = lazyNamed(() => import("@/pages/Heroes"), "Heroes", "heroes");
const HeroDetail = lazyNamed(() => import("@/pages/HeroDetail"), "HeroDetail", "heroes");
const TierList = lazyNamed(() => import("@/pages/TierList"), "TierList", "tierlist");
const CounterPick = lazyNamed(() => import("@/pages/CounterPick"), "CounterPick", "counter");
const Combos = lazyNamed(() => import("@/pages/Combos"), "Combos", "combo");
const DraftAssistant = lazyNamed(() => import("@/pages/DraftAssistant"), "DraftAssistant", "draft");
const Matchup = lazyNamed(() => import("@/pages/Matchup"), "Matchup", "matchup");
const ItemBuild = lazyNamed(() => import("@/pages/ItemBuild"), "ItemBuild", "build");
const BuildDetail = lazyNamed(() => import("@/pages/BuildDetail"), "BuildDetail", "build");
const BuildEditor = lazyNamed(() => import("@/pages/BuildEditor"), "BuildEditor", "build");
const GameData = lazyNamed(() => import("@/pages/GameData"), "GameData", "gamedata");
const PatchNotes = lazyNamed(() => import("@/pages/PatchNotes"), "PatchNotes", "gamedata");
const GameDataDetail = lazyNamed(() => import("@/pages/GameDataDetail"), "GameDataDetail", "gamedata");
const Favorites = lazyNamed(() => import("@/pages/Favorites"), "Favorites", "profile");
const Matches = lazyNamed(() => import("@/pages/Matches"), "Matches", "matches");
const FindFriend = lazyNamed(() => import("@/pages/FindFriend"), "FindFriend", "friends");
const Profile = lazyNamed(() => import("@/pages/Profile"), "Profile", "profile");
const PlayerProfile = lazyNamed(() => import("@/pages/PlayerProfile"), "PlayerProfile", "profile");
const Login = lazyNamed(() => import("@/pages/Login"), "Login", "auth");
const Register = lazyNamed(() => import("@/pages/Register"), "Register", "auth");
const ForgotPassword = lazyNamed(() => import("@/pages/ForgotPassword"), "ForgotPassword", "auth");
const ResetPassword = lazyNamed(() => import("@/pages/ResetPassword"), "ResetPassword", "auth");
const Stats = lazyNamed(() => import("@/pages/Stats"), "Stats", "stats");
const MacroPlanner = lazyNamed(() => import("@/pages/MacroPlanner"), "MacroPlanner", "macro");
const MacroSharedView = lazyNamed(() => import("@/pages/MacroSharedView"), "MacroSharedView", "macro");
const MacroCommunity = lazyNamed(() => import("@/pages/MacroCommunity"), "MacroCommunity", "macro");
const Learn = lazyNamed(() => import("@/pages/Learn"), "Learn", "learn");
const GuideDetail = lazyNamed(() => import("@/pages/GuideDetail"), "GuideDetail", "learn");
const GuideEditor = lazyNamed(() => import("@/pages/GuideEditor"), "GuideEditor", "learn");
const MyGuides = lazyNamed(() => import("@/pages/MyGuides"), "MyGuides", "learn");
const AdminHub = lazyNamed(() => import("@/pages/AdminHub"), "AdminHub");
const Notifications = lazyNamed(() => import("@/pages/Notifications"), "Notifications", "feed");
const Feed = lazyNamed(() => import("@/pages/Feed"), "Feed", "feed");
const UserByHandle = lazyNamed(() => import("@/pages/UserByHandle"), "UserByHandle", "profile");
const NotFound = lazyNamed(() => import("@/pages/NotFound"), "NotFound", "misc");
const PrivacyPolicy = lazyNamed(() => import("@/pages/Legal"), "PrivacyPolicy", "legal");
const TermsOfUse = lazyNamed(() => import("@/pages/Legal"), "TermsOfUse", "legal");
const Disclaimer = lazyNamed(() => import("@/pages/Legal"), "Disclaimer", "legal");
const DataSources = lazyNamed(() => import("@/pages/Legal"), "DataSources", "legal");
const CommunityGuidelines = lazyNamed(() => import("@/pages/Legal"), "CommunityGuidelines", "legal");
const Contact = lazyNamed(() => import("@/pages/Contact"), "Contact", "misc");
const DiscordLink = lazyNamed(() => import("@/pages/DiscordLink"), "DiscordLink", "misc");
const Settings = lazyNamed(() => import("@/pages/Settings"), "Settings", "misc");

const HOME: Crumb = { label: "หน้าแรก", to: "/" };
const BUILD: Crumb = { label: "Item Build", to: "/build" };
const GAME_DATA: Crumb = { label: "คลังข้อมูลเกม", to: "/game-data" };

// ใส่ปุ่มย้อนกลับ + breadcrumb ให้หน้าลูก/หน้านอกเมนูหลัก ที่ระดับ route
// ครอบทุกสถานะของหน้า (loading/error/ไม่พบ) โดยไม่ต้องแก้ไฟล์หน้าเดิม
function WithNav({ crumbs, fallback = "/", children }: { crumbs: Crumb[]; fallback?: string; children: ReactNode }) {
  return (
    <>
      <PageNav crumbs={crumbs} fallback={fallback} />
      {children}
    </>
  );
}

export default function App() {
  const hasUnsavedChanges = useHasUnsavedChanges();
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    hasUnsavedChanges && (
      currentLocation.pathname !== nextLocation.pathname ||
      currentLocation.search !== nextLocation.search ||
      currentLocation.hash !== nextLocation.hash
    )
  );

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirmDialog({ title: t("ออกจากหน้านี้และทิ้งการเปลี่ยนแปลงที่ยังไม่ได้บันทึก?") }).then((confirmed) => {
      if (confirmed) blocker.proceed();
      else blocker.reset();
    });
  }, [blocker.state]);

  useEffect(() => {
    syncReducedMotionPreference();
    syncThemePreference();
  }, []);

  return (
    <>
    <RouteMeta />
    {/* Maintenance check: one edge-cached read per visit (services/maintenance fetchPublicMaintenance), fail-open */}
    <MaintenanceGate>
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="heroes" element={<Heroes />} />
        <Route
          path="heroes/:slug"
          element={
            <WithNav crumbs={[HOME, { label: "ฮีโร่ทั้งหมด", to: "/heroes" }, { label: "รายละเอียดฮีโร่" }]} fallback="/heroes">
              <HeroDetail />
            </WithNav>
          }
        />
        <Route path="tier-list" element={<TierList />} />
        {/* ลิงก์แชร์ Community Tier List: /tier-list/<id> (หน้าเดียวกัน เปิดหน้าต่างดูรายการนั้นทันที) */}
        <Route path="tier-list/:shareId" element={<TierList />} />
        <Route path="counter-pick" element={<CounterPick />} />
        <Route path="combo" element={<Combos />} />
        <Route path="matchup" element={<Matchup />} />
        <Route path="macro/community" element={<MacroCommunity />} />
        <Route path="macro/:shareId" element={<MacroSharedView />} />
        <Route path="macro" element={<MacroPlanner />} />
        {/* ลิงก์แชร์ Community Draft: /draft/<id> */}
        <Route path="draft/:shareId" element={<DraftAssistant />} />
        <Route path="draft" element={<DraftAssistant />} />
        <Route path="build" element={<ItemBuild />} />
        <Route
          path="build/view/:id"
          element={<WithNav crumbs={[HOME, BUILD, { label: "บิลด์" }]} fallback="/build"><BuildDetail /></WithNav>}
        />
        <Route
          path="build/edit/:id"
          element={
            <RequireAuth>
              <WithNav crumbs={[HOME, BUILD, { label: "สร้าง/แก้ไขบิลด์" }]} fallback="/build?tab=mine"><BuildEditor /></WithNav>
            </RequireAuth>
          }
        />
        <Route path="game-data" element={<GameData />} />
        <Route path="patch-notes" element={<PatchNotes />} />
        <Route
          path="game-data/:kind/:key"
          element={<WithNav crumbs={[HOME, GAME_DATA, { label: "รายละเอียด" }]} fallback="/game-data"><GameDataDetail /></WithNav>}
        />
        <Route path="stats" element={<Stats />} />
        <Route path="settings" element={<Settings />} />
        <Route path="learn" element={<Learn />} />
        <Route
          path="learn/create"
          element={<RequireAuth><WithNav crumbs={[HOME, { label: "คู่มือ", to: "/learn" }, { label: "เขียนคู่มือ" }]} fallback="/learn"><GuideEditor /></WithNav></RequireAuth>}
        />
        <Route
          path="learn/edit/:id"
          element={<RequireAuth><WithNav crumbs={[HOME, { label: "คู่มือ", to: "/learn" }, { label: "แก้ไขคู่มือ" }]} fallback="/learn"><GuideEditor /></WithNav></RequireAuth>}
        />
        <Route
          path="learn/my"
          element={<RequireAuth><WithNav crumbs={[HOME, { label: "คู่มือ", to: "/learn" }, { label: "คู่มือของฉัน" }]} fallback="/learn"><MyGuides /></WithNav></RequireAuth>}
        />
        <Route
          path="learn/:slug"
          element={
            <WithNav crumbs={[HOME, { label: "คู่มือ", to: "/learn" }, { label: "บทความ" }]} fallback="/learn">
              <GuideDetail />
            </WithNav>
          }
        />
        <Route path="favorites" element={<RequireAuth><Favorites /></RequireAuth>} />
        {/* วิเคราะห์เกม: อัปโหลดสกรีนชอตหน้าสรุปผล → OCR → ตรวจ/แก้ → บันทึก (ข้อมูลส่วนตัว ต้องล็อกอิน) */}
        <Route path="matches" element={<RequireAuth><Matches /></RequireAuth>} />
        <Route path="find-friend" element={<RequireAuth><FindFriend /></RequireAuth>} />
        <Route
          path="notifications"
          element={
            <RequireAuth>
              <WithNav crumbs={[HOME, { label: "การแจ้งเตือน" }]}><Notifications /></WithNav>
            </RequireAuth>
          }
        />
        <Route
          path="feed"
          element={
            <RequireAuth>
              <WithNav crumbs={[HOME, { label: "ฟีดคนที่ติดตาม" }]} fallback="/notifications"><Feed /></WithNav>
            </RequireAuth>
          }
        />
        <Route path="discord/link" element={<WithNav crumbs={[HOME, { label: "เชื่อมบัญชี Discord" }]}><DiscordLink /></WithNav>} />
        <Route
          path="profile"
          element={
            <RequireAuth>
              <WithNav crumbs={[HOME, { label: "โปรไฟล์" }]}><Profile /></WithNav>
            </RequireAuth>
          }
        />
        <Route path="players/:id" element={<WithNav crumbs={[HOME, { label: "โปรไฟล์ผู้เล่น" }]}><PlayerProfile /></WithNav>} />
        <Route path=":handle" element={<WithNav crumbs={[HOME, { label: "โปรไฟล์ผู้เล่น" }]}><UserByHandle /></WithNav>} />
        <Route path="u/:handle" element={<UserByHandle legacy />} />
        <Route path="login" element={<WithNav crumbs={[HOME, { label: "เข้าสู่ระบบ" }]}><Login /></WithNav>} />
        <Route path="register" element={<WithNav crumbs={[HOME, { label: "สมัครสมาชิก" }]} fallback="/login"><Register /></WithNav>} />
        <Route
          path="forgot-password"
          element={<WithNav crumbs={[HOME, { label: "ลืมรหัสผ่าน" }]} fallback="/login"><ForgotPassword /></WithNav>}
        />
        <Route
          path="reset-password"
          element={<WithNav crumbs={[HOME, { label: "ตั้งรหัสผ่านใหม่" }]} fallback="/login"><ResetPassword /></WithNav>}
        />
        {/* แอดมิน: ต้องล็อกอินก่อน (สิทธิ์แอดมินยังตรวจใน AdminHub และต้องถูกบังคับที่ RLS) */}
        <Route
          path="admin"
          element={
            <RequireAuth>
              <WithNav crumbs={[HOME, { label: "แอดมิน" }]}><AdminHub /></WithNav>
            </RequireAuth>
          }
        />
        <Route path="privacy" element={<WithNav crumbs={[HOME, { label: "Privacy Policy" }]}><PrivacyPolicy /></WithNav>} />
        <Route path="terms" element={<WithNav crumbs={[HOME, { label: "Terms of Use" }]}><TermsOfUse /></WithNav>} />
        <Route path="disclaimer" element={<WithNav crumbs={[HOME, { label: "Disclaimer" }]}><Disclaimer /></WithNav>} />
        <Route path="data-sources" element={<WithNav crumbs={[HOME, { label: "Data Sources" }]}><DataSources /></WithNav>} />
        <Route
          path="community-guidelines"
          element={<WithNav crumbs={[HOME, { label: "Community Guidelines" }]}><CommunityGuidelines /></WithNav>}
        />
        <Route path="contact" element={<WithNav crumbs={[HOME, { label: "ติดต่อเรา" }]}><Contact /></WithNav>} />
        {/* ทุก URL ที่ไม่ตรงกับ route ข้างบน */}
        <Route path="*" element={<WithNav crumbs={[HOME, { label: "ไม่พบหน้า" }]}><NotFound /></WithNav>} />
      </Route>
    </Routes>
    </MaintenanceGate>
    </>
  );
}
