import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { Skeleton } from "@/components/layout/Skeleton";
import { authErrorMessage } from "@/features/auth/errors";
import { inputCls, linkBtnCls, primaryBtnCls } from "@/features/auth/styles";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";

// ลิงก์ในอีเมล reset จะ sign-in ชั่วคราวให้ แล้วหน้านี้ใช้ session นั้นเปลี่ยนรหัสผ่าน
export function ResetPassword() {
  const { user, loading, updatePassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Skeleton className="h-40" />;

  if (!user) {
    return (
      <div className="mx-auto max-w-sm space-y-4">
        <h1 className="font-display text-xl font-semibold">{t("ตั้งรหัสผ่านใหม่")}</h1>
        <p className="text-sm text-text-muted">{t("ลิงก์นี้ไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่")}</p>
        <Link to="/forgot-password" className={primaryBtnCls}>
          {t("ขอลิงก์ตั้งรหัสผ่านใหม่")}</Link>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError(t("รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร"));
    if (password !== confirm) return setError(t("รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน"));
    setBusy(true);
    const { error: err, code } = await updatePassword(password);
    setBusy(false);
    if (err) setError(authErrorMessage(code));
    else {
      toast.success(t("เปลี่ยนรหัสผ่านแล้ว"));
      navigate("/profile", { replace: true });
    }
  }

  return (
    <div className="mx-auto w-full max-w-md"><section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:p-6">
      <header className="space-y-1.5"><h1 className="font-display text-2xl font-semibold tracking-tight text-text">{t("ตั้งรหัสผ่านใหม่")}</h1><p className="text-sm leading-6 text-text-muted">{t("ตั้งรหัสผ่านใหม่เพื่อกลับเข้าใช้งานบัญชี RoV LAB")}</p></header>
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          placeholder={t("รหัสผ่านใหม่")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputCls}
        />
        <Input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          placeholder={t("ยืนยันรหัสผ่านใหม่")}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputCls}
        />
        {error && <p className="text-sm text-loss">{error}</p>}
        <button type="submit" disabled={busy} className={primaryBtnCls}>
          {t("บันทึกรหัสผ่านใหม่")}</button>
      </form>
      <Link to="/login" className={`block ${linkBtnCls}`}>
        {t("กลับไปเข้าสู่ระบบ")}</Link>
    </section></div>
  );
}
