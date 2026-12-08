// Can this browser receive Web Push, and if not, what should the member be told? Pure (no window), tested with node:test.
// iPhone/iPad: only a web app added to the Home Screen (iOS/iPadOS 16.4+) has PushManager.
// LINE / Facebook in-app browsers never get push: open the site in Safari or Chrome first.
import { detectInstallEnv } from "../pwa/platform.ts";

// localStorage: "<user id>|<lang>|<endpoint>" last sent to the server from this browser (src/features/push/push.ts).
// Checked synchronously before the push module is loaded, so members without push never download it.
export const PUSH_DEVICE_KEY = "rovlab:push:device";

export function hasPushDevice(): boolean {
  try {
    return localStorage.getItem(PUSH_DEVICE_KEY) !== null;
  } catch {
    return false;
  }
}

// "denied"     permission is blocked in a normal browser (desktop / Android / Safari on Mac): site settings of that browser.
// "denied-ios" permission is blocked in the iOS Home Screen web app (standalone): there are no browser site settings there,
//              the switch lives in iOS Settings > Notifications > RoV LAB (#542).
// "ios-install" iPhone/iPad opened in a browser tab: no push until the site is added to the Home Screen.
// "unsupported" this browser has no push at all.
export type PushSupport = "ready" | "denied" | "denied-ios" | "ios-install" | "in-app" | "unsupported";

export interface PushEnv {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: string | null; // Notification.permission
  ua: string;
  maxTouchPoints: number;
  standalone: boolean; // display-mode: standalone, or navigator.standalone on iOS
}

export function pushSupport(env: PushEnv): PushSupport {
  const { ios, inApp } = detectInstallEnv(env.ua, env.maxTouchPoints);
  if (inApp) return "in-app";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) {
    return ios && !env.standalone ? "ios-install" : "unsupported";
  }
  if (env.permission === "denied") return ios && env.standalone ? "denied-ios" : "denied";
  return "ready"; // "default" (not asked yet) and "granted"
}

/** The VAPID key a subscription was made with equals the server's current key. */
export function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

export function base64UrlToBytes(value: string): Uint8Array {
  const b = value.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "===".slice((b.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
