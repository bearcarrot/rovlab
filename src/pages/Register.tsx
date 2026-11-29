import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail, UserPlus, UserRound } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/layout/Skeleton";
import { GOOGLE_CLIENT_ID, GoogleIdTokenButton } from "@/components/GoogleIdTokenButton";
import { useToast } from "@/components/ui/toast";
import { safeNext, withNext } from "@/features/auth/nav";
import { authErrorMessage } from "@/features/auth/errors";
import { validateEmail } from "@/features/auth/email";
import { checkUsernameAvailable, validateUsername } from "@/features/auth/username";
import { useCooldown } from "@/features/auth/useCooldown";
import { inputCls, linkBtnCls, outlineBtnCls, primaryBtnCls } from "@/features/auth/styles";
import { t } from "@/i18n";

export function Register() {
  const { user, loading: authLoading, signUpWithEmail, resendVerification, isConfigured } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const submitted = useRef(false);
  const cooldown = useCooldown("resend-verification", 60);

  // Reuse Login's single post-auth profile resolver for restored sessions and Google ID-token sign-in.
  useEffect(() => {
    if (user && !submitted.current) navigate(withNext("/login", next), { replace: true });
  }, [user?.id, next, navigate]);

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-sm space-y-4">
        <h1 className="font-display text-xl font-semibold">{t("สมัครสมาชิก")}</h1>
        <EmptyState
          icon={UserRound}
          title={t("ยังไม่ได้เชื่อม Supabase")}
          description={t("ใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ใน .env เพื่อเปิดใช้งานระบบสมัครสมาชิก")}
        />
      </div>
    );
  }

  if (authLoading || (user && !done)) {
    return (
      <div className="mx-auto w-full max-w-md space-y-3" aria-busy="true">
        <Skeleton className="h-40" />
        <p className="text-center text-sm text-text-muted">{t("กำลังตรวจสอบสถานะบัญชี...")}</p>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const uErr = validateUsername(username);
    if (uErr) return setError(uErr);
    const eErr = validateEmail(email);
    if (eErr) return setError(eErr);
    if (password.length < 6) return setError(t("รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร"));
    if (password !== confirm) return setError(t("รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน"));

    const cleanEmail = email.trim();
    setBusy(true);
    submitted.current = true;
    if (!(await checkUsernameAvailable(username))) {
      submitted.current = false;
      setBusy(false);
      return setError(t("ชื่อผู้ใช้นี้ถูกใช้แล้วหรือไม่สามารถใช้ได้ กรุณาเลือกชื่ออื่น"));
    }
    const res = await signUpWithEmail(cleanEmail, password, username, next);
    setBusy(false);
    if (res.error) {
      submitted.current = false;
      return setError(authErrorMessage(res.code, t("สมัครสมาชิกไม่สำเร็จ ลองเปลี่ยน Username หรือลองใหม่อีกครั้ง")));
    }
    setEmail(cleanEmail);
    if (res.needsVerification) {
      cooldown.start();
      setDone(true);
    } else {
      // The Login route handles profile readiness consistently for all authentication methods.
      submitted.current = false;
      navigate(withNext("/login", next), { replace: true });
    }
  }

  async function handleResend() {
    if (busy || cooldown.remaining > 0) return;
    setError(null);
    setBusy(true);
    const { error: err, code } = await resendVerification(email, next);
    setBusy(false);
    if (err) setError(authErrorMessage(code));
    else {
      cooldown.start();
      toast.success(t("ส่งอีเมลยืนยันอีกครั้งแล้ว"));
    }
  }

  if (done) {
    return (
      <div className="mx-auto w-full max-w-md"><section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:p-6">
        <div className="flex items-start gap-3 rounded-xl border border-win/20 bg-win/5 p-4">
          <Mail className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <div className="space-y-1">
            <h1 className="font-display text-base font-semibold">{t("สมัครสมาชิกสำเร็จ")}</h1>
            <p className="text-sm text-text-muted">
              {t("กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชี (ส่งไปที่")}{" "}<span className="break-all text-text">{email}</span>)
            </p>
          </div>
        </div>
        {error && <p className="text-sm text-loss">{error}</p>}
        <button type="button" onClick={handleResend} disabled={busy || cooldown.remaining > 0} className={outlineBtnCls}>
          {cooldown.remaining > 0 ? t("ส่งอีกครั้งได้ใน {remaining} วินาที", { remaining: cooldown.remaining }) : t("ส่งอีเมลยืนยันอีกครั้ง")}
        </button>
        <button
          type="button"
          onClick={() => {
            submitted.current = false;
            setDone(false);
          }}
          className={outlineBtnCls}
        >
          {t("เปลี่ยนอีเมล")}</button>
        <Link to={withNext("/login", next)} className={`block ${linkBtnCls}`}>
          {t("กลับไปเข้าสู่ระบบ")}</Link>
      </section></div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md"><section className="space-y-5 rounded-2xl border border-border bg-bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:p-6">
      <header className="space-y-1.5"><h1 className="font-display text-2xl font-semibold tracking-tight text-text">{t("สมัครสมาชิก")}</h1><p className="text-sm leading-6 text-text-muted">{t("สร้างบัญชีเพื่อบันทึกข้อมูลและแบ่งปันผลงาน RoV ของคุณ")}</p></header>

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <div className="space-y-1">
          <Input
            type="text"
            maxLength={20}
            autoComplete="username"
            autoCapitalize="none"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputCls}
          />
          <p className="text-[11px] text-text-faint">{t("3–20 ตัวอักษร ใช้ a-z, 0-9 และ _ ได้")}</p>
        </div>
        <Input
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="email"
          placeholder={t("อีเมล (เช่น name@example.com)")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputCls}
        />
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={t("รหัสผ่าน")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputCls}
        />
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={t("ยืนยันรหัสผ่าน")}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputCls}
        />
        {error && <p className="text-sm text-loss">{error}</p>}
        <button type="submit" disabled={busy} className={primaryBtnCls}>
          <UserPlus className="h-4 w-4" />
          {t("สมัครสมาชิก")}</button>
      </form>

      {GOOGLE_CLIENT_ID && (
        <GoogleIdTokenButton
          text="signup_with"
          onBusyChange={setBusy}
          onError={(code) => setError(authErrorMessage(code))}
        />
      )}

      <Link to={withNext("/login", next)} className={`block ${linkBtnCls}`}>
        {t("มีบัญชีอยู่แล้ว? เข้าสู่ระบบ")}</Link>
    </section></div>
  );
}
