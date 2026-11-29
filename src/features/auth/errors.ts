import { t } from "@/i18n";
export function authErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case "invalid_credentials":
      return t("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    case "email_not_confirmed":
      return t("อีเมลนี้ยังไม่ได้ยืนยัน กรุณาตรวจสอบกล่องจดหมายหรือกดส่งอีเมลยืนยันอีกครั้ง");
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
    case "over_sms_send_rate_limit":
      return t("ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่");
    case "weak_password":
      return t("รหัสผ่านไม่ปลอดภัยพอ กรุณาใช้ให้ยาวและเดายากขึ้น");
    case "same_password":
      return t("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม");
    case "validation_failed":
      return t("ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง");
    default:
      return fallback ?? t("เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
  }
}
