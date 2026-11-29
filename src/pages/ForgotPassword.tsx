import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { EmptyState } from "@/components/layout/EmptyState";
import { authErrorMessage } from "@/features/auth/errors";
import { validateEmail } from "@/features/auth/email";
import { useCooldown } from "@/features/auth/useCooldown";
import { inputCls, linkBtnCls, primaryBtnCls } from "@/features/auth/styles";
import { t } from "@/i18n";

export function ForgotPassword() {
  const { sendPasswordReset, isConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cooldown = useCooldown("forgot-password", 60);

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-sm space-y-4">
        <h1 className="font-display text-xl font-semibold">{t("ลืมรหัสผ่าน")}</h1>
        <EmptyState icon={UserRound} title={t("ยังไม่ได้เชื่อม Supabase")} description={t("ต้องตั้งค่า Supabase ก่อนจึงจะใช้งานได้")} />
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || cooldown.remaining > 0) return;
    setError(null);
    setSent(false);
    // ตรวจรูปแบบอีเมลก่อนส่ง (รูปแบบผิด = แจ้งผู้ใช้ได้ ไม่เกี่ยวกับการเปิดเผยว่ามีบัญชีหรือไม่)
    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);
    setBusy(true);
    const { code } = await sendPasswordReset(email.trim());
    setBusy(false);
    // ข้อความเหมือนกันไม่ว่าอีเมลนี้จะมีบัญชีหรือไม่ — แจ้งเฉพาะกรณีโดน rate limit
    if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit") {
      setError(authErrorMessage(code));
      return;
    }
    cooldown.start();
    setSent(true);
  }

  return (
    <div className="mx-auto w-full max-w-md"><section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:p-6">
      <header className="space-y-1.5"><h1 className="font-display text-2xl font-semibold tracking-tight text-text">{t("ลืมรหัสผ่าน")}</h1><p className="text-sm leading-6 text-text-muted">{t("กรอกอีเมลที่ใช้สมัคร เราจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้")}</p></header>

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <Input
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="email"
          placeholder={t("อีเมล")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputCls}
        />
        {error && <p className="text-sm text-loss">{error}</p>}
        {sent && (
          <p className="text-sm text-text-muted">
            {t("หากอีเมลนี้มีบัญชีอยู่ในระบบ เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปให้แล้ว กรุณาตรวจสอบกล่องจดหมาย")}</p>
        )}
        <button type="submit" disabled={busy || cooldown.remaining > 0} className={primaryBtnCls}>
          {cooldown.remaining > 0 ? t("ส่งอีกครั้งได้ใน {remaining} วินาที", { remaining: cooldown.remaining }) : t("ส่งลิงก์ตั้งรหัสผ่านใหม่")}
        </button>
      </form>

      <Link to="/login" className={`block ${linkBtnCls}`}>
        {t("กลับไปเข้าสู่ระบบ")}</Link>
    </section></div>
  );
}
