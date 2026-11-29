import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import type { ChangeEvent, ReactNode } from "react";
import { Eye, ImagePlus, LogIn, LogOut, MoreHorizontal, Share2, Trash2, UserRound } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useAsync } from "@/hooks/useAsync";
import { getHeroes } from "@/services/heroes";
import { getMySupporterStatus, getProfile, removeAvatar, updateProfile, uploadAvatar } from "@/services/profile";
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
import { fileToAvatarBase64 } from "@/lib/image";
import { cn } from "@/lib/utils";
import { profilePathForHandle } from "@/lib/profileUrl";
import { PROFILE_LIMITS } from "@/types/profile";
import type { ContactLink, Profile as ProfileData } from "@/types/profile";
import type { HeroSummary } from "@/types/hero";

const INPUT_CLASS =
  "w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-base outline-none placeholder:text-text-faint focus:border-accent/60 sm:py-2 sm:text-sm";

function Field({ label, hint, counter, children }: { label: string; hint?: string; counter?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium">{label}</label>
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

  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [savedName, setSavedName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [savedBio, setSavedBio] = useState(profile.bio ?? "");
  const [gameName, setGameName] = useState(profile.gameName ?? "");
  const [contactLinks, setContactLinks] = useState<ContactLink[]>(profile.contactLinks);
  const [lanes, setLanes] = useState<string[]>(profile.preferredLanes);
  const [heroIds, setHeroIds] = useState<string[]>(
    profile.preferredHeroes.filter((id) => heroes.some((h) => h.id === id))
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [rankCode, setRankCode] = useState<string | null>(profile.rankCode ?? null);

  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState<"upload" | "remove" | null>(null);

  const emailPrefix = (email.split("@")[0] ?? "").toLowerCase();
  const nameFromEmail = emailPrefix !== "" && savedName.trim().toLowerCase() === emailPrefix;
  const shownName = savedName.trim() || "ผู้เล่น";

  async function copyHandle() {
    if (!profile.handle) return;
    try {
      await navigator.clipboard.writeText(`@${profile.handle}`);
      toast.success("คัดลอก @handle แล้ว");
    } catch {
      toast.error("คัดลอก handle ไม่สำเร็จ");
    }
  }

  async function shareProfile() {
    const path = profilePathForHandle(profile.handle) ?? `/players/${profile.id}`;
    const url = new URL(path, window.location.origin).toString();
    const shareData = { title: `${shownName} | RoV LAB`, text: `ดูโปรไฟล์ของ ${shownName} บน RoV LAB`, url };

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
      toast.success("คัดลอกลิงก์โปรไฟล์แล้ว");
    } catch {
      toast.error("ไม่สามารถแชร์หรือคัดลอกลิงก์ได้");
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
      toast.success("บันทึกโปรไฟล์แล้ว");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกโปรไฟล์ไม่สำเร็จ");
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
      toast.success("อัปโหลดรูปแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setAvatarBusy(null);
    }
  }

  async function onRemoveAvatar() {
    setAvatarBusy("remove");
    try {
      await removeAvatar();
      setAvatarUrl(null);
      toast.success("ลบรูปแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบรูปไม่สำเร็จ");
    } finally {
      setAvatarBusy(null);
    }
  }

  const generatedDefaultName = displayName.trim() === "ผู้เล่น" || /^ผู้เล่น[0-9a-f]{4}$/i.test(displayName.trim());
  const nameIncomplete = displayName.trim().length < PROFILE_LIMITS.displayNameMin || generatedDefaultName;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-6">
      <ProfileHeroHeader
        name={shownName}
        avatarUrl={avatarUrl}
        verifiedCategory={profile.verifiedCategory}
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
        actions={
          <>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
            <details ref={avatarMenuRef} className="relative">
              <summary
                aria-label="ตัวเลือกโปรไฟล์"
                title="ตัวเลือกโปรไฟล์"
                className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-accent/50 hover:bg-bg-raised hover:text-accent [&::-webkit-details-marker]:hidden"
              >
                <MoreHorizontal className="h-5 w-5" />
              </summary>
              <div className="absolute right-0 z-30 mt-2 min-w-44 overflow-hidden rounded-xl border border-border bg-bg-surface p-1.5 shadow-xl">
                <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); void shareProfile(); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised">
                  <Share2 className="h-4 w-4 text-text-muted" /> แชร์โปรไฟล์
                </button>
                <Link
                  to={profilePathForHandle(profile.handle) ?? `/players/${profile.id}`}
                  onClick={() => avatarMenuRef.current?.removeAttribute("open")}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised"
                >
                  <Eye className="h-4 w-4 text-text-muted" /> ดูโปรไฟล์สาธารณะ
                </Link>
                <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); fileRef.current?.click(); }} disabled={avatarBusy !== null} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-bg-raised disabled:opacity-50">
                  <ImagePlus className="h-4 w-4 text-text-muted" /> {avatarBusy === "upload" ? "กำลังอัปโหลด..." : "เปลี่ยนรูป"}
                </button>
                {avatarUrl && (
                  <button type="button" onClick={() => { avatarMenuRef.current?.removeAttribute("open"); void onRemoveAvatar(); }} disabled={avatarBusy !== null} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-loss transition-colors hover:bg-bg-raised disabled:opacity-50">
                    <Trash2 className="h-4 w-4" /> ลบรูป
                  </button>
                )}
              </div>
            </details>
          </>
        }
      />
      <p className="text-[11px] text-text-faint">
        รูปจะถูกตรวจสอบอัตโนมัติก่อนแสดง ไม่รับรูปโป๊ รุนแรง หรือไม่เหมาะสม (ระบบตรวจด้วย AI อาจผิดพลาดได้)
      </p>

      <section className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
        <header className="space-y-1"><h2 className="font-display text-base font-semibold">ข้อมูลพื้นฐาน</h2><p className="text-xs text-text-faint">ชื่อที่แสดงและคำแนะนำตัวบนโปรไฟล์สาธารณะ</p></header>
        {nameFromEmail && (
          <p className="rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-accent">
            ชื่อที่แสดงตอนนี้มาจากอีเมลของคุณ และจะปรากฏในความคิดเห็นและโปรไฟล์สาธารณะ แนะนำให้เปลี่ยนเป็นชื่อเล่นหรือชื่อในเกม
          </p>
        )}
        <Field
          label="ชื่อที่แสดง"
          counter={`${displayName.trim().length}/${PROFILE_LIMITS.displayNameMax}`}
          hint="แสดงในความคิดเห็นและโปรไฟล์สาธารณะ"
        >
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={PROFILE_LIMITS.displayNameMax}
            placeholder="เช่น ชื่อเล่น หรือชื่อในเกม"
            className={INPUT_CLASS}
          />
        </Field>
        <HandleCard userId={profile.id} />
        <Field label="แนะนำตัว" counter={`${bio.length}/${PROFILE_LIMITS.bio}`}>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={PROFILE_LIMITS.bio}
            rows={3}
            placeholder="เช่น เล่นช่วงกลางคืน ชอบเล่นสายซัพพอร์ต หาเพื่อนเล่นแรงค์"
            className={cn(INPUT_CLASS, "resize-none")}
          />
        </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
          <header className="space-y-1"><h2 className="font-display text-base font-semibold">ข้อมูลเกม</h2><p className="text-xs text-text-faint">ข้อมูลในเกม ตำแหน่ง และฮีโร่ที่คุณถนัด</p></header>
          <Field label="ชื่อในเกม (RoV)" counter={`${gameName.length}/${PROFILE_LIMITS.gameName}`}>
            <Input value={gameName} onChange={(e) => setGameName(e.target.value)} maxLength={PROFILE_LIMITS.gameName} className={INPUT_CLASS} />
          </Field>
          <VerifiedRankRequestCard onRankChange={setRankCode} />
          <div>
            <p className="mb-2 text-sm font-medium">Lane ที่ถนัด</p>
            <LaneMultiSelect value={lanes} onToggle={toggleLane} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">
              ฮีโร่ที่ถนัด <span className="text-xs font-normal text-text-faint">({heroIds.length}/{PROFILE_LIMITS.favoriteHeroes})</span>
            </p>
            <FavoriteHeroesPicker value={heroIds} onChange={setHeroIds} heroes={heroes} max={PROFILE_LIMITS.favoriteHeroes} />
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
          <header className="space-y-1"><h2 className="font-display text-base font-semibold">ช่องทางติดต่อ</h2><p className="text-xs text-text-faint">เลือกช่องทางที่ต้องการให้ผู้อื่นใช้ติดต่อคุณ</p></header>
          <Field
            label="ช่องทางติดต่อ"
            hint="แสดงเฉพาะผู้ที่เข้าสู่ระบบเท่านั้น รับเฉพาะลิงก์ทางการของแอปที่เลือก และคนที่กดจะเห็นคำเตือนก่อนเปิดลิงก์"
          >
            <ContactLinksEditor value={contactLinks} onChange={setContactLinks} />
          </Field>
        </section>

        <section className="rounded-2xl border border-border bg-bg-surface p-4 sm:p-5">
        <div className="space-y-2">
          <button
            type="button"
            onClick={save}
            disabled={saving || nameIncomplete}
            className="w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-accent-fg disabled:opacity-50"
          >
            {saving ? "กำลังบันทึก..." : "บันทึกโปรไฟล์"}
          </button>
          {nameIncomplete && (
            <p className="text-xs text-text-faint">
              {generatedDefaultName
                ? "กรุณาเปลี่ยนชื่อเริ่มต้นที่ระบบสร้างให้อัตโนมัติเป็นชื่อที่คุณต้องการใช้"
                : `ชื่อที่แสดงต้องยาวอย่างน้อย ${PROFILE_LIMITS.displayNameMin} ตัวอักษร`}
            </p>
          )}
        </div>
        </section>
    </div>
  );
}

export function Profile() {
  const { user, isConfigured, signOut } = useAuth();
  const navigate = useNavigate();
  const profileQ = useAsync(() => (user ? getProfile(user.id) : Promise.resolve(null)), [user?.id]);
  const heroesQ = useAsync(() => getHeroes(), []);

  if (!isConfigured) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">โปรไฟล์</h1>
        <EmptyState icon={UserRound} title="ยังไม่ได้เชื่อม Supabase" description="ตั้งค่า .env เพื่อเปิดใช้งานระบบสมาชิก" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">โปรไฟล์</h1>
        <EmptyState icon={LogIn} title="ยังไม่ได้เข้าสู่ระบบ" description="เข้าสู่ระบบเพื่อดูและแก้ไขโปรไฟล์ของคุณ" />
        <Link to="/login" className="block text-center text-sm text-accent">ไปหน้าเข้าสู่ระบบ →</Link>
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

      <button
        onClick={async () => {
          await signOut();
          navigate("/");
        }}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-border py-2.5 text-sm text-loss"
      >
        <LogOut className="h-4 w-4" />
        ออกจากระบบ
      </button>
    </div>
  );
}
