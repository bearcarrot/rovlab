import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Link2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { Skeleton } from "@/components/layout/Skeleton";
import { t } from "@/i18n";

const LINK_ENDPOINT = "/api/discord/link/complete";
const CODE_PATTERN = /^[a-f0-9]{64}$/i;

export function DiscordLink() {
  const { user, session, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && !user) {
      navigate(withNext("/login", location.pathname + location.search + location.hash), { replace: true });
    }
  }, [loading, user, location.pathname, location.search, location.hash, navigate]);
  const code = new URLSearchParams(window.location.hash.slice(1)).get("code")?.trim() ?? "";
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmLink() {
    if (!session?.access_token || !CODE_PATTERN.test(code) || busy || linked) return;
    setBusy(true);
    setError(null);
    try {
      const body = new URLSearchParams({
        code,
        access_token: session.access_token,
      });
      const response = await fetch(LINK_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        },
        body,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : t("เชื่อมบัญชีไม่สำเร็จ"));
      window.history.replaceState(null, "", window.location.pathname);
      setLinked(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("เชื่อมบัญชีไม่สำเร็จ กรุณาลองใหม่"));
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user) return <Skeleton className="min-h-[60vh]" />;

  return (
    <div className="mx-auto w-full max-w-lg">
      <section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
            {linked ? <CheckCircle2 className="h-5 w-5" /> : <Link2 className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("เชื่อมบัญชี Discord")}</h1>
            <p className="text-sm text-text-muted">RoV LAB Community</p>
          </div>
        </div>

        {linked ? (
          <div className="space-y-3" role="status" aria-live="polite">
            <p className="font-medium text-text">{t("เชื่อมบัญชี RoV LAB สำเร็จ")}</p>
            <p className="text-sm leading-6 text-text-muted">{t("กลับไปที่ Discord แล้วใช้คำสั่ง /profile เพื่อดูข้อมูลบัญชีของคุณ")}</p>
            <Link to="/profile" className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
              {t("ไปที่โปรไฟล์ RoV LAB")}</Link>
          </div>
        ) : (
          <>
            <div className="flex gap-3 rounded-xl border border-border bg-bg-elevated p-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" />
              <p className="text-sm leading-6 text-text-muted">
                {t("ระบบจะเชื่อม Discord กับบัญชี RoV LAB ที่คุณเข้าสู่ระบบอยู่เท่านั้น ไม่ต้องกรอกรหัสผ่าน Discord และจะไม่เปลี่ยนสิทธิ์แรงค์ที่ยืนยันแล้ว")}</p>
            </div>

            {!CODE_PATTERN.test(code) ? (
              <p className="text-sm text-loss">{t("ลิงก์ไม่ถูกต้องหรือไม่มีรหัสเชื่อมบัญชี กรุณากลับไป Discord แล้วใช้ /link เพื่อสร้างลิงก์ใหม่")}</p>
            ) : (
              <>
                <p className="text-sm leading-6 text-text-muted">{t("กดปุ่มด้านล่างเพื่อยืนยันว่าต้องการเชื่อมบัญชี Discord ที่เริ่มคำสั่ง /link กับบัญชี RoV LAB ที่กำลังเข้าสู่ระบบ")}</p>
                {error && <p className="text-sm text-loss" role="alert">{error}</p>}
                <button
                  type="button"
                  onClick={confirmLink}
                  disabled={busy || !session?.access_token}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy ? t("กำลังเชื่อมบัญชี...") : t("ยืนยันเชื่อมบัญชี")}
                </button>
                <p className="text-xs leading-5 text-text-muted">{t("รหัสนี้ใช้ได้ครั้งเดียวและหมดอายุภายใน 10 นาที หากไม่ใช่คำสั่งที่คุณเริ่มเอง ให้ปิดหน้านี้")}</p>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
