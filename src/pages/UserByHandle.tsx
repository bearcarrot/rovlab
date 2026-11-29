import { Navigate, useParams } from "react-router-dom";
import { UserRound } from "lucide-react";
import { useAsync } from "@/hooks/useAsync";
import { resolveHandle } from "@/services/community";
import { normalizeProfileHandle, profilePathForHandle } from "@/lib/profileUrl";
import { PlayerProfile } from "@/pages/PlayerProfile";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/layout/Skeleton";
import { t } from "@/i18n";

// /@:handle renders the existing profile page without changing the canonical URL.
export function UserByHandle({ legacy = false }: { legacy?: boolean }) {
  const { handle = "" } = useParams();
  const isCanonical = handle.startsWith("@");
  const normalized = isCanonical ? normalizeProfileHandle(handle) : null;
  const q = useAsync(
    () => (!legacy && normalized ? resolveHandle(normalized) : Promise.resolve(null)),
    [legacy, normalized]
  );

  if (legacy) {
    const destination = profilePathForHandle(handle);
    return destination
      ? <Navigate to={destination} replace />
      : <EmptyState icon={UserRound} title={t("ไม่พบผู้ใช้นี้")} description={t("ชื่อผู้ใช้อาจไม่ถูกต้อง หรือผู้ใช้เปลี่ยนชื่อไปแล้ว")} />;
  }
  if (!isCanonical) {
    return <EmptyState icon={UserRound} title={t("ไม่พบหน้านี้")} description={t("ไม่พบหน้าที่คุณกำลังค้นหา")} />;
  }
  if (!normalized) {
    return <EmptyState icon={UserRound} title={t("ไม่พบผู้ใช้นี้")} description={t("ชื่อผู้ใช้อาจไม่ถูกต้อง หรือผู้ใช้เปลี่ยนชื่อไปแล้ว")} />;
  }
  if (q.status === "loading") return <Skeleton className="h-24" />;
  if (q.status === "error") return <ErrorState message={q.message} onRetry={q.refetch} />;
  if (q.status === "success" && q.data) return <PlayerProfile userId={q.data} />;
  return <EmptyState icon={UserRound} title={t("ไม่พบผู้ใช้นี้")} description={t("ชื่อผู้ใช้อาจไม่ถูกต้อง หรือผู้ใช้เปลี่ยนชื่อไปแล้ว")} />;
}
