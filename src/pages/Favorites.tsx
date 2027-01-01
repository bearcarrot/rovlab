import { Heart, LogIn } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useFavorites } from "@/hooks/useFavorites";
import { useAsync } from "@/hooks/useAsync";
import { usePersistedState } from "@/hooks/usePersistedState";
import { getHeroes } from "@/services/heroes";
import { HeroCard } from "@/features/heroes/HeroCard";
import { RoleFilterRow, LaneFilterRow } from "@/features/heroes/HeroFilters";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import type { HeroLane, HeroRole } from "@/types/hero";
import { usePreferredLaneFilter } from "@/features/heroes/HeroFilterBar";
import { t } from "@/i18n";

export function Favorites() {
  const { user, isConfigured } = useAuth();
  const { favoriteSlugs, loading, error: favoritesError, retry: retryFavorites } = useFavorites();
  const heroesQ = useAsync(() => getHeroes(), []);
  const [role, setRole] = usePersistedState<HeroRole | null>("rovlab:filter:favorites:role", null);
  const [lane, setLane] = usePersistedState<HeroLane | null>("rovlab:filter:favorites:lane", null);
  const preferred = usePreferredLaneFilter();

  if (!isConfigured) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("รายการโปรด")}</h1>
        <EmptyState icon={Heart} title={t("ยังไม่ได้เชื่อม Supabase")} description={t("เปิดใช้งานได้หลังตั้งค่า .env และเข้าสู่ระบบ")} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("รายการโปรด")}</h1>
        <EmptyState icon={LogIn} title={t("ต้องเข้าสู่ระบบก่อน")} description={t("เข้าสู่ระบบเพื่อบันทึกฮีโร่ที่ชอบไว้ดูภายหลัง")} />
        <Link to="/login" className="block text-center text-sm text-accent">{t("ไปหน้าเข้าสู่ระบบ →")}</Link>
      </div>
    );
  }

  const favorites = heroesQ.status === "success" ? heroesQ.data.filter((h) => favoriteSlugs.has(h.slug)) : [];
  const heroes = favorites.filter(
    (h) => (role === null || heroRoles(h).includes(role)) && (lane === null || heroLanes(h).includes(lane)) && (!preferred.preferredLaneOnly || preferred.preferredLanes.length === 0 || heroLanes(h).some((value) => preferred.preferredLanes.includes(value)))
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("รายการโปรด")}</h1>
      {favorites.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-border bg-bg-surface p-3 sm:p-4">
          <RoleFilterRow value={role} onChange={setRole} />
          <LaneFilterRow value={lane} onChange={setLane} preferredLanes={preferred.preferredLanes} preferredLaneOnly={preferred.preferredLaneOnly} onPreferredLaneOnly={preferred.setPreferredLaneOnly} />
        </div>
      )}
      {favoritesError && <ErrorState message={t("โหลดรายการโปรดไม่สำเร็จ")} onRetry={retryFavorites} />}
      {heroesQ.status === "error" && <ErrorState message={heroesQ.message} onRetry={heroesQ.refetch} />}
      {!favoritesError && (loading || heroesQ.status === "loading") && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3 md:grid-cols-6 xl:grid-cols-8">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}
        </div>
      )}
      {!favoritesError && !loading && heroesQ.status === "success" && favorites.length === 0 && (
        <EmptyState icon={Heart} title={t("ยังไม่มีฮีโร่โปรด")} description={t("กดรูปหัวใจที่การ์ดฮีโร่เพื่อบันทึกไว้ที่นี่")} />
      )}
      {!favoritesError && !loading && heroesQ.status === "success" && favorites.length > 0 && heroes.length === 0 && (
        <EmptyState icon={Heart} title={t("ไม่พบฮีโร่โปรดในหมวดนี้")} description={t("ลองเปลี่ยนตัวกรอง Role หรือ Lane")} />
      )}
      {!favoritesError && !loading && heroesQ.status === "success" && heroes.length > 0 && (
        <div className="space-y-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("ฮีโร่ที่บันทึกไว้")}</h2>
          <span className="text-xs text-text-faint">{t("{length} / {length2} ฮีโร่", { length: heroes.length, length2: favorites.length })}</span>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3 md:grid-cols-6 xl:grid-cols-8">
          {heroes.map((h) => <HeroCard key={h.id} hero={h} compact />)}
        </div>
        </div>
      )}
    </div>
  );
}
