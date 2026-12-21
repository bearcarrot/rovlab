import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import type { ChangeEvent, ReactNode } from "react";
import { Eye, Gamepad2, ImagePlus, LogIn, MessageCircle, MoreHorizontal, Share2, Trash2, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { getHeroes } from "@/services/heroes";
import { getMySupporterStatus, getProfile, getProfileFriendPreferences, removeAvatar, removeCover, saveProfileFriendPreferences, updateProfile, uploadAvatar, uploadCover, type ProfileFriendPreferences } from "@/services/profile";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { useToast } from "@/components/ui/toast";
import { HandleCard } from "@/features/community/HandleCard";
import { VerifiedRankRequestCard } from "@/features/profile/VerifiedRankRequestCard";
import { FavoriteHeroesPicker } from "@/features/profile/FavoriteHeroesPicker";
import { ContactLinksEditor } from "@/features/profile/ContactLinksEditor";
import { LaneMultiSelect } from "@/features/profile/LaneChips";
import { ProfileHeroHeader } from "@/features/profile/ProfileHeroHeader";
import { fileToAvatarBase64, fileToCoverBase64 } from "@/lib/image";
import { cn } from "@/lib/utils";
import { profilePathForHandle } from "@/lib/profileUrl";
import { PROFILE_LIMITS } from "@/types/profile";
import type { ContactLink, Profile as ProfileData } from "@/types/profile";
import type { HeroSummary } from "@/types/hero";
import { t } from "@/i18n";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";

const PLAY_STYLES = [["casual", "เล่นสบาย ๆ"], ["competitive", "เล่นจริงจัง / ไต่แรงก์"], ["learning", "เล่นเพื่อฝึกฝน / เรียนรู้"]] as const;
const PLAY_TIMES = [["morning", "ช่วงเช้า"], ["afternoon", "ช่วงบ่าย"], ["evening", "ช่วงเย็น"], ["late_night", "ช่วงดึก"]] as const;

const INPUT_CLASS =
  "w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-base outline-none placeholder:text-text-faint focus:border-accent/60 sm:py-2 sm:text-sm";

function Field({ id, label, hint, counter, children }: { id?: string; label: string; hint?: string; counter?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {counter && <span className="text-[11px] text-text-faint">{counter}</span>}
      </div>
      {children}
      {hint && <p className="text-[11px] text-text-faint">{hint}</p>}
    </div>
  );
}

function ProfileForm({ profile, heroes, email }: { profile: ProfileData; heroes: HeroSummary[]; email: string }) {
  // Badge only: profiles rows cannot see the private supporters table (one small RPC, this page only).
  const supporterQ = useAsync(() => getMySupporterStatus(), [profile.id]);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const avatarMenuRef = useRef<HTMLDetailsElement>(null);
  const toast = useToast();

  useEffect(() => {
    function closeAvatarMenu(event: PointerEvent) {
      const menu = avatarMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    }

    function closeAvatarMenuOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && avatarMenuRef.current?.open) {
        avatarMenuRef.current.open = false;
      }
    }

    document.addEventListener("pointerdown", closeAvatarMenu);
    document.addEventListener("keydown", closeAvatarMenuOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeAvatarMenu);
      document.removeEventListener("keydown", closeAvatarMenuOnEscape);
    };
  }, []);

  const [activeSection, setActiveSection] = useState("profile-basic");
  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [savedName, setSavedName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [savedBio, setSavedBio] = useState(profile.bio ?? "");
  const [gameName, setGameName] = useState(profile.gameName ?? "");
  const [savedGameName, setSavedGameName] = useState(profile.gameName ?? "");
  const [contactLinks, setContactLinks] = useState<ContactLink[]>(profile.contactLinks);
  const [savedContactLinks, setSavedContactLinks] = useState<ContactLink[]>(profile.contactLinks);
  const [lanes, setLanes] = useState<string[]>(profile.preferredLanes);
  const [savedLanes, setSavedLanes] = useState<string[]>(profile.preferredLanes);
  const initialHeroIds = profile.preferredHeroes.filter((id) => heroes.some((h) => h.id === id));
  const [heroIds, setHeroIds] = useState<string[]>(initialHeroIds);
  const [savedHeroIds, setSavedHeroIds] = useState<string[]>(initialHeroIds);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [coverUrl, setCoverUrl] = useState<string | null>(profile.coverUrl ?? null);
  const [rankCode, setRankCode] = useState<string | null>(profile.rankCode ?? null);
  // Reuse the same friend-preference record as Find Your Friend; do not duplicate profile fields in profiles.
  // Load once on entry and preserve discovery/rank/lane/voice preferences when saving play style and time.
  const [friendPrefs, setFriendPrefs] = useState<ProfileFriendPreferences | null>(null);
  const [friendPrefsReady, setFriendPrefsReady] = useState(false);
  const [playStyles, setPlayStyles] = useState<string[]>([]);
  const [savedPlayStyles, setSavedPlayStyles] = useState<string[]>([]);
  const [playTimes, setPlayTimes] = useState<string[]>([]);
  const [savedPlayTimes, setSavedPlayTimes] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    getProfileFriendPreferences().then((data) => {
      if (!active) return;
      setFriendPrefs(data ? {
        is_discoverable: data.is_discoverable,
        preferred_ranks: data.preferred_ranks ?? [],
        preferred_lanes: data.preferred_lanes ?? [],
        play_styles: data.play_styles ?? [],
        play_times: data.play_times ?? [],
        voice_preference: data.voice_preference ?? "any",
      } : {
        is_discoverable: false,
        preferred_ranks: [],
        preferred_lanes: [],
        play_styles: [],
        play_times: [],
        voice_preference: "any",
      });
      setPlayStyles(data?.play_styles ?? []);
      setSavedPlayStyles(data?.play_styles ?? []);
      setPlayTimes(data?.play_times ?? []);
      setSavedPlayTimes(data?.play_times ?? []);
      setFriendPrefsReady(true);
    }).catch(() => {
      if (active) toast.error(t("โหลดข้อมูลการหาเพื่อนไม่สำเร็จ"));
    });
    return () => { active = false; };
  }, [profile.id, toast]);

  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState<"upload" | "remove" | null>(null);
  const [coverBusy, setCoverBusy] = useState<"upload" | "remove" | null>(null);

  const profileDirty =
    displayName.trim() !== savedName ||
    bio !== savedBio ||
    gameName !== savedGameName ||
    JSON.stringify(contactLinks) !== JSON.stringify(savedContactLinks) ||
    JSON.stringify(lanes) !== JSON.stringify(savedLanes) ||
    JSON.stringify(heroIds) !== JSON.stringify(savedHeroIds) ||
    JSON.stringify(playStyles) !== JSON.stringify(savedPlayStyles) ||
    JSON.stringify(playTimes) !== JSON.stringify(savedPlayTimes);

  useUnsavedChanges("profile", (profileDirty || !!avatarBusy || !!coverBusy) && !saving);

  useEffect(() => {
    if ((!profileDirty && !avatarBusy && !coverBusy) || saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [profileDirty, saving, avatarBusy, coverBusy]);

  const emailPrefix = (email.split("@")[0] ?? "").toLowerCase();
  const nameFromEmail = emailPrefix !== "" && savedName.trim().toLowerCase() === emailPrefix;
  const shownName = savedName.trim() || t("ผู้เล่น");

  async function copyHandle() {
    if (!profile.handle) return;
    try {
      await navigator.clipboard.writeText(`@${profile.handle}`);
      toast.success(t("คัดลอกชื่อผู้ใช้แล้ว"));
    } catch {
      toast.error(t("คัดลอก handle ไม่สำเร็จ"));
    }
  }

  async function shareProfile() {
    const path = profilePathForHandle(profile.handle) ?? `/players/${profile.id}`;
    const url = new URL(path, window.location.origin).toString();
    const shareData = { title: `${shownName} | RoV LAB`, text: t("ดูโปรไฟล์ของ {shownName} บน RoV LAB", { shownName }), url };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("คัดลอกลิงก์โปรไฟล์แล้ว"));
    } catch {
      toast.error(t("ไม่สามารถแชร์หรือคัดลอกลิงก์ได้"));
    }
  }

  function toggleLane(lane: string) {
    setLanes((current) => current.includes(lane) ? current.filter((item) => item !== lane) : [...current, lane]);
  }

  async function save() {
    setSaving(true);
    try {
      await updateProfile(profile.id, {
        displayName,
        bio,
        gameName,
        contactLinks,
        preferredLanes: lanes,
        preferredHeroes: heroIds,
      });
      setSavedName(displayName.trim());
      setSavedBio(bio);
      setSavedGameName(gameName);
      setSavedContactLinks(contactLinks);
      setSavedLanes([...lanes]);
      setSavedHeroIds([...heroIds]);
      if (friendPrefsReady && friendPrefs) {
        try {
          await saveProfileFriendPreferences({ ...friendPrefs, play_styles: playStyles, play_times: playTimes });
          setSavedPlayStyles([...playStyles]);
          setSavedPlayTimes([...playTimes]);
          toast.success(t("บันทึกโปรไฟล์แล้ว"));
        } catch {
          toast.error(t("บันทึกโปรไฟล์แล้ว แต่บันทึกการตั้งค่าหาเพื่อนไม่สำเร็จ"));
        }
      } else {
        toast.error(t("บันทึกโปรไฟล์แล้ว แต่บันทึกการตั้งค่าหาเพื่อนไม่สำเร็จ"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("บันทึกโปรไฟล์ไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  }

  async function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setAvatarBusy("upload");
    try {
      const b64 = await fileToAvatarBase64(file);
      const url = await uploadAvatar(b64);
      setAvatarUrl(url);
      toast.success(t("อัปโหลดรูปแล้ว"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("อัปโหลดรูปไม่สำเร็จ"));
    } finally {
      setAvatarBusy(null);
    }
  }

  async function onPickCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCoverBusy("upload");
    try {
      const url = await uploadCover(await fileToCoverBase64(file));
      if (!url) throw new Error(t("อัปโหลดภาพปกไม่สำเร็จ"));
      setCoverUrl(url);
      const message = t("อัปโหลดภาพปกแล้ว");
      toast.success(message);
    } catch (err) {
      const message = err instanceof Error && err.message.trim() ? err.message : t("อัปโหลดภาพปกไม่สำเร็จ");
      toast.error(message);
    } finally {
      setCoverBusy(null);
    }
  }

  async function onRemoveCover() {
    setCoverBusy("remove");
    try {
      await removeCover();
      setCoverUrl(null);
      const message = t("ลบภาพปกแล้ว");
      toast.success(message);
    } catch (err) {
      const message = err instanceof Error && err.message.trim() ? err.message : t("ลบภาพปกไม่สำเร็จ");
      toast.error(message);
    } finally {
      setCoverBusy(null);
    }
  }

  async function onRemoveAvatar() {
    setAvatarBusy("remove");
    try {
      await removeAvatar();
      setAvatarUrl(null);
      toast.success(t("ลบรูปแล้ว"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ลบรูปไม่สำเร็จ"));
    } finally {
      setAvatarBusy(null);
    }
  }

  const generatedDefaultName = displayName.trim() === "ผู้เล่น" || /^ผู้เล่น[0-9a-f]{4}$/i.test(displayName.trim()); // i18n-ignore: DB placeholder name
  const nameIncomplete = displayName.trim().length < PROFILE_LIMITS.displayNameMin || generatedDefaultName;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-6">
      <ProfileHeroHeader
        name={shownName}
        avatarUrl={avatarUrl}
        coverUrl={coverUrl}
        coverProcessing={coverBusy === "upload"}
        verifiedCategory={profile.verifiedCategory}
        verifiedRank={profile.verifiedRank}
        isSupporter={supporterQ.status === "success" && supporterQ.data}
        rankCode={rankCode}
        label="ROV LAB / MY PROFILE"
        subtitle={profile.handle ? (
          <button type="button" onClick={copyHandle} className="rounded-sm text-left text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            @{profile.handle}
          </button>
        ) : undefined}
        bio={savedBio}
        avatarAction={() => fileRef.current?.click()}
        coverAction={() => coverFileRef.current?.click()}
        actions={
          <>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
            <input ref={coverFileRef} type="file" accept="image/*" className="hidden" onChange={onPickCover} />
            <details ref={avatarMenuRef} className="relative">
              <summary
                aria-label={t("ตัวเลือกโปรไฟล์")}
                title={t("ตัวเลือกโปรไฟล์")}
                className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-accent/50 hover:bg-bg-raised hover:text-accent [&::-webkit-details-marker]:hidden"
              >
                <MoreHorizontal className="h-5 w-5" />
              </summary>
              <div className="absolute right-0 z-30 mt-2 min-w-44 overflow-hidden rounded-xl border border-border bg-bg-surface p-1.5 shadow-xl">
                <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); void shareProfile(); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised">
                  <Share2 className="h-4 w-4 text-text-muted" /> {" "}{t("แชร์โปรไฟล์")}</button>
                <Link
                  to={profilePathForHandle(profile.handle) ?? `/players/${profile.id}`}
                  onClick={() => avatarMenuRef.current?.removeAttribute("open")}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised"
                >
                  <Eye className="h-4 w-4 text-text-muted" /> {" "}{t("ดูโปรไฟล์สาธารณะ")}</Link>
                <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); fileRef.current?.click(); }} disabled={avatarBusy !== null} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised disabled:opacity-50">
                  <ImagePlus className="h-4 w-4 text-text-muted" /> {avatarBusy === "upload" ? t("กำลังอัปโหลด...") : t("เปลี่ยนรูป")}
                </button>
                {coverUrl && (
                  <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); void onRemoveCover(); }} disabled={coverBusy !== null} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-loss transition-colors hover:bg-bg-raised disabled:opacity-50">
                    <Trash2 className="h-4 w-4" /> {t("ลบภาพปก")}
                  </button>
                )}
                {avatarUrl && (
                  <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); void onRemoveAvatar(); }} disabled={avatarBusy !== null} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-loss transition-colors hover:bg-bg-raised disabled:opacity-50">
                    <Trash2 className="h-4 w-4" /> {" "}{t("ลบรูป")}</button>
                )}
              </div>
            </details>
          </>
        }
      />
      <div className="space-y-1 text-[11px] text-text-faint">
        <p>{t("รูปจะถูกตรวจสอบอัตโนมัติก่อนแสดง ไม่รับรูปโป๊ รุนแรง หรือไม่เหมาะสม (ระบบตรวจด้วย AI อาจผิดพลาดได้)")}</p>
        <p>{t("ภาพปกจะครอปตรงกลางเป็นสัดส่วน 3:1 ขนาดไม่เกิน 1 MB และอัปโหลดได้สูงสุด 10 ครั้งต่อวัน")}</p>
      </div>

      {profileDirty && <p className="text-xs text-warning" role="status">{t("มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก")}</p>}
      <div className="sticky top-16 z-20 grid grid-cols-3 gap-1 rounded-xl border border-border bg-bg-surface p-1" role="tablist" aria-label={t("เมนูหัวข้อโปรไฟล์")}>
        {([
          ["profile-basic", t("ข้อมูลพื้นฐาน"), UserRound],
          ["profile-game", t("ข้อมูลเกม"), Gamepad2],
          ["profile-contact", t("ช่องทางติดต่อ"), MessageCircle],
        ] as const).map(([id, label, Icon], index, tabs) => (
          <button
            key={id}
            id={`profile-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeSection === id}
            aria-controls={id}
            tabIndex={activeSection === id ? 0 : -1}
            onClick={() => setActiveSection(id)}
            onKeyDown={(event) => {
              const nextIndex = event.key === "ArrowRight" ? (index + 1) % tabs.length
                : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length
                : event.key === "Home" ? 0
                : event.key === "End" ? tabs.length - 1 : -1;
              if (nextIndex < 0) return;
              event.preventDefault();
              const nextId = tabs[nextIndex][0];
              setActiveSection(nextId);
              document.getElementById(`profile-tab-${nextId}`)?.focus();
            }}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors sm:text-sm ${activeSection === id ? "bg-accent/10 text-accent" : "text-text-muted hover:bg-bg-raised"}`}
          >
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {activeSection === "profile-basic" && (
        <section id="profile-basic" role="tabpanel" aria-labelledby="profile-tab-profile-basic" tabIndex={0} className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
          <header className="space-y-1"><h2 className="font-display text-base font-semibold">{t("ข้อมูลพื้นฐาน")}</h2><p className="text-xs text-text-faint">{t("ชื่อที่แสดงและคำแนะนำตัวบนโปรไฟล์สาธารณะ")}</p></header>
          {nameFromEmail && (
            <p className="rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-accent">
              {t("ชื่อที่แสดงตอนนี้มาจากอีเมลของคุณ และจะปรากฏในความคิดเห็นและโปรไฟล์สาธารณะ แนะนำให้เปลี่ยนเป็นชื่อเล่นหรือชื่อในเกม")}</p>
          )}
          <Field
            id="profile-display-name"
            label={t("ชื่อที่แสดง")}
            counter={`${displayName.trim().length}/${PROFILE_LIMITS.displayNameMax}`}
            hint={t("แสดงในความคิดเห็นและโปรไฟล์สาธารณะ")}
          >
            <Input
              id="profile-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={PROFILE_LIMITS.displayNameMax}
              placeholder={t("เช่น ชื่อเล่น หรือชื่อในเกม")}
              className={INPUT_CLASS}
            />
          </Field>
          <HandleCard userId={profile.id} />
          <Field id="profile-bio" label={t("แนะนำตัว")} counter={`${bio.length}/${PROFILE_LIMITS.bio}`}>
            <textarea
              id="profile-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={PROFILE_LIMITS.bio}
              rows={3}
              placeholder={t("เช่น เล่นช่วงกลางคืน ชอบเล่นสายซัพพอร์ต หาเพื่อนเล่นแรงค์")}
              className={cn(INPUT_CLASS, "resize-none")}
            />
          </Field>
          <div className="space-y-2 border-t border-border pt-4">
            <button type="button" onClick={save} disabled={saving || nameIncomplete} className="w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-accent-fg disabled:opacity-50">
              {saving ? t("กำลังบันทึก...") : t("บันทึกโปรไฟล์")}
            </button>
            {nameIncomplete && <p className="text-xs text-text-faint">{generatedDefaultName ? t("กรุณาเปลี่ยนชื่อเริ่มต้นที่ระบบสร้างให้อัตโนมัติเป็นชื่อที่คุณต้องการใช้") : t("ชื่อที่แสดงต้องยาวอย่างน้อย {displayNameMin} ตัวอักษร", { displayNameMin: PROFILE_LIMITS.displayNameMin })}</p>}
          </div>
          </section>
      )}

        {activeSection === "profile-game" && (
        <section id="profile-game" role="tabpanel" aria-labelledby="profile-tab-profile-game" tabIndex={0} className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
            <header className="space-y-1"><h2 className="font-display text-base font-semibold">{t("ข้อมูลเกม")}</h2><p className="text-xs text-text-faint">{t("ข้อมูลในเกม ตำแหน่ง และฮีโร่ที่คุณถนัด")}</p></header>
            <Field id="profile-game-name" label={t("ชื่อในเกม (RoV)")} hint={t("ชื่อในเกมและช่องทางติดต่อจะเปิดเผยหลัง Match กันเท่านั้น")} counter={`${gameName.length}/${PROFILE_LIMITS.gameName}`}>
              <Input id="profile-game-name" value={gameName} onChange={(e) => setGameName(e.target.value)} maxLength={PROFILE_LIMITS.gameName} className={INPUT_CLASS} />
            </Field>
            <VerifiedRankRequestCard onRankChange={setRankCode} />
            <div>
              <p className="mb-2 text-sm font-medium">{t("Lane ที่ถนัด")}</p>
              <LaneMultiSelect value={lanes} onToggle={toggleLane} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t("สไตล์การเล่นที่ชอบ")}</p>
              <div className="flex flex-wrap gap-2">
                {PLAY_STYLES.map(([value, label]) => (
                  <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                    <input type="checkbox" checked={playStyles.includes(value)} onChange={() => setPlayStyles((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])} className="accent-accent" />
                    {t(label)}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t("ช่วงเวลาที่สะดวกเล่น")}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PLAY_TIMES.map(([value, label]) => (
                  <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                    <input type="checkbox" checked={playTimes.includes(value)} onChange={() => setPlayTimes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])} className="accent-accent" />
                    {t(label)}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">
                {t("ฮีโร่ที่ถนัด")}{" "}<span className="text-xs font-normal text-text-faint">({heroIds.length}/{PROFILE_LIMITS.favoriteHeroes})</span>
              </p>
              <FavoriteHeroesPicker value={heroIds} onChange={setHeroIds} heroes={heroes} max={PROFILE_LIMITS.favoriteHeroes} />
            </div>
          <div className="space-y-2 border-t border-border pt-4">
            <button type="button" onClick={save} disabled={saving || nameIncomplete || !friendPrefsReady} className="w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-accent-fg disabled:opacity-50">
              {saving ? t("กำลังบันทึก...") : !friendPrefsReady ? t("กำลังโหลดข้อมูลการหาเพื่อน...") : t("บันทึกโปรไฟล์")}
            </button>
            {nameIncomplete && <p className="text-xs text-text-faint">{generatedDefaultName ? t("กรุณาเปลี่ยนชื่อเริ่มต้นที่ระบบสร้างให้อัตโนมัติเป็นชื่อที่คุณต้องการใช้") : t("ชื่อที่แสดงต้องยาวอย่างน้อย {displayNameMin} ตัวอักษร", { displayNameMin: PROFILE_LIMITS.displayNameMin })}</p>}
          </div>
          </section>
      )}

        {activeSection === "profile-contact" && (
        <section id="profile-contact" role="tabpanel" aria-labelledby="profile-tab-profile-contact" tabIndex={0} className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
            <header className="space-y-1"><h2 className="font-display text-base font-semibold">{t("ช่องทางติดต่อ")}</h2><p className="text-xs text-text-faint">{t("เลือกช่องทางที่ต้องการให้ผู้อื่นใช้ติดต่อคุณ")}</p></header>
            <Field
              label={t("ช่องทางติดต่อ")}
              hint={t("แสดงเฉพาะผู้เล่นที่ Match กับคุณและยัง active เท่านั้น รับเฉพาะลิงก์ทางการของแอปที่เลือก และคนที่กดจะเห็นคำเตือนก่อนเปิดลิงก์")}
            >
              <ContactLinksEditor ariaLabel={t("ช่องทางติดต่อที่ต้องการแสดงหลัง Match")} value={contactLinks} onChange={setContactLinks} />
            </Field>
          <div className="space-y-2 border-t border-border pt-4">
            <button type="button" onClick={save} disabled={saving || nameIncomplete || !friendPrefsReady} className="w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-accent-fg disabled:opacity-50">
              {saving ? t("กำลังบันทึก...") : !friendPrefsReady ? t("กำลังโหลดข้อมูลการหาเพื่อน...") : t("บันทึกโปรไฟล์")}
            </button>
            {nameIncomplete && <p className="text-xs text-text-faint">{generatedDefaultName ? t("กรุณาเปลี่ยนชื่อเริ่มต้นที่ระบบสร้างให้อัตโนมัติเป็นชื่อที่คุณต้องการใช้") : t("ชื่อที่แสดงต้องยาวอย่างน้อย {displayNameMin} ตัวอักษร", { displayNameMin: PROFILE_LIMITS.displayNameMin })}</p>}
          </div>
          </section>
      )}

    </div>
  );
}

export function Profile() {
  const { user, isConfigured } = useAuth();
  const profileQ = useAsync(() => (user ? getProfile(user.id) : Promise.resolve(null)), [user?.id]);
  const heroesQ = useAsync(() => getHeroes(), []);

  if (!isConfigured) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("โปรไฟล์")}</h1>
        <EmptyState icon={UserRound} title={t("ยังไม่ได้เชื่อม Supabase")} description={t("ตั้งค่า .env เพื่อเปิดใช้งานระบบสมาชิก")} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("โปรไฟล์")}</h1>
        <EmptyState icon={LogIn} title={t("ยังไม่ได้เข้าสู่ระบบ")} description={t("เข้าสู่ระบบเพื่อดูและแก้ไขโปรไฟล์ของคุณ")} />
        <Link to="/login" className="block text-center text-sm text-accent">{t("ไปหน้าเข้าสู่ระบบ →")}</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-6">
      {(profileQ.status === "loading" || heroesQ.status === "loading") && <Skeleton className="h-48" />}
      {profileQ.status === "error" && <ErrorState message={profileQ.message} onRetry={profileQ.refetch} />}
      {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}
      {profileQ.status === "success" && heroesQ.status === "success" && profileQ.data && (
        <ProfileForm key={profileQ.data.id} profile={profileQ.data} heroes={heroesQ.data} email={user.email ?? ""} />
      )}

    </div>
  );
}
