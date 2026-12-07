// Web Push on this device (docs/WEB_PUSH.md). The browser keeps the subscription; the server keeps a copy per member
// (save_push_subscription) and the `push` Edge Function sends replies/mentions and admin announcements to it.
// Loaded lazily (Settings page, sign-in sync, sign-out), so it adds nothing to the first page load.
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { lang, t } from "@/i18n";
import { PUSH_DEVICE_KEY as DEVICE_KEY, base64UrlToBytes, pushSupport, sameKey, type PushSupport } from "./support";

// adminAlerts exists only for admins (get_push_settings adds it only when is_admin()); undefined = not an admin, so no toggle.
export type PushSettings = { replies: boolean; announcements: boolean; devices: number; adminAlerts?: boolean };

function readDevice(): string | null {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
}
function writeDevice(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(DEVICE_KEY);
    else localStorage.setItem(DEVICE_KEY, value);
  } catch {
    // private mode: the next sync just sends again
  }
}
const marker = (userId: string, endpoint: string) => `${userId}|${lang}|${endpoint}`;

export function currentPushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const nav = navigator as Navigator & { standalone?: boolean };
  return pushSupport({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: typeof Notification !== "undefined",
    permission: typeof Notification !== "undefined" ? Notification.permission : null,
    ua: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true,
  });
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  // registerServiceWorker() waits for page load; a tap on "turn on" can come first
  if (!import.meta.env.PROD || import.meta.env.VITE_DISABLE_SW === "1" || location.protocol !== "https:") return null;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** This browser's subscription, if push is on here for the signed-in member. */
export async function currentSubscription(userId: string): Promise<PushSubscription | null> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/");
    const sub = (await reg?.pushManager.getSubscription()) ?? null;
    return sub && readDevice()?.startsWith(`${userId}|`) ? sub : null;
  } catch {
    return null;
  }
}

async function serverKey(): Promise<Uint8Array> {
  const { data, error } = await supabase.functions.invoke("push", { method: "GET" });
  const key = (data as { publicKey?: unknown } | null)?.publicKey;
  if (error || typeof key !== "string") throw new Error(t("เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง"));
  return base64UrlToBytes(key);
}

async function save(userId: string, sub: PushSubscription): Promise<void> {
  const keys = sub.toJSON().keys ?? {};
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: keys.p256dh ?? "",
    p_auth: keys.auth ?? "",
    p_lang: lang,
  });
  if (error) throw new Error(t("เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง"));
  writeDevice(marker(userId, sub.endpoint));
}

/** Must run from a tap (browsers only show the permission prompt for a user gesture). */
export async function enablePush(userId: string): Promise<void> {
  if (!isSupabaseConfigured) throw new Error(t("ระบบยังไม่พร้อมใช้งาน"));
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(t("เบราว์เซอร์ยังไม่อนุญาตการแจ้งเตือน"));
  const reg = await registration();
  if (!reg) throw new Error(t("อุปกรณ์นี้ยังไม่รองรับการแจ้งเตือน"));
  const key = await serverKey();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource });
  await save(userId, sub);
}

/** Turns push off on this device (server copy first; a leftover is removed by the push service's 410 later). */
export async function disablePush(): Promise<void> {
  writeDevice(null);
  const reg = await navigator.serviceWorker?.getRegistration("/").catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await supabase.rpc("delete_push_subscription", { p_endpoint: sub.endpoint }).then(() => {}, () => {});
  await sub.unsubscribe().catch(() => false);
}

/**
 * After sign-in: keep the server copy in step when the browser rotated the subscription or the language changed.
 * Only for the member who turned push on here, so signing in on a shared browser never moves someone else's device.
 */
export async function syncPushSubscription(userId: string): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const saved = readDevice();
  if (!saved?.startsWith(`${userId}|`)) return;
  const sub = await currentSubscription(userId);
  if (!sub) {
    writeDevice(null);
    return;
  }
  if (saved !== marker(userId, sub.endpoint)) await save(userId, sub).catch(() => {});
}

export async function getPushSettings(): Promise<PushSettings> {
  const { data, error } = await supabase.rpc("get_push_settings");
  if (error || !data) throw new Error(t("โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ"));
  const d = data as Partial<PushSettings>;
  return {
    replies: d.replies !== false,
    announcements: d.announcements !== false,
    devices: Number(d.devices) || 0,
    ...(typeof d.adminAlerts === "boolean" ? { adminAlerts: d.adminAlerts } : {}),
  };
}

export async function setPushPreferences(replies: boolean, announcements: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_push_preferences", { p_replies: replies, p_announcements: announcements });
  if (error) throw new Error(t("บันทึกการตั้งค่าไม่สำเร็จ"));
}

/** Admin Alerts (#542). The RPC rejects non-admins; the Settings row is only shown when getPushSettings() returned adminAlerts. */
export async function setAdminPushAlerts(enabled: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_admin_push_alerts", { p_enabled: enabled });
  if (error) throw new Error(t("บันทึกการตั้งค่าไม่สำเร็จ"));
}
