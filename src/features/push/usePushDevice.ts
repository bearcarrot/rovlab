import { useCallback, useEffect, useState } from "react";
import {
  currentPushSupport,
  currentSubscription,
  disablePush,
  enablePush,
  getPushSettings,
  setAdminPushAlerts,
  setPushPreferences,
  type PushSettings,
} from "./push";
import type { PushSupport } from "./support";

// State for the Settings "notifications" section. Preferences are read only once push is on for this device,
// so opening Settings costs no request for members who do not use push.
export function usePushDevice(userId: string | undefined) {
  const [support, setSupport] = useState<PushSupport>(() => currentPushSupport());
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<PushSettings | null>(null);

  useEffect(() => {
    setEnabled(false);
    setPrefs(null);
    if (!userId) return;
    let alive = true;
    void currentSubscription(userId).then(async (sub) => {
      if (!alive || !sub) return;
      setEnabled(true);
      const loaded = await getPushSettings().catch(() => null);
      if (alive && loaded) setPrefs(loaded);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const toggle = useCallback(
    async (on: boolean) => {
      if (!userId) return;
      setBusy(true);
      try {
        if (on) {
          await enablePush(userId);
          setEnabled(true);
          setPrefs(await getPushSettings().catch(() => ({ replies: true, announcements: true, devices: 1 })));
        } else {
          await disablePush();
          setEnabled(false);
        }
      } finally {
        setBusy(false);
        setSupport(currentPushSupport()); // the permission prompt may have been answered with "block"
      }
    },
    [userId],
  );

  const savePrefs = useCallback(
    async (next: Pick<PushSettings, "replies" | "announcements">) => {
      if (!prefs) return;
      const previous = prefs;
      setPrefs({ ...prefs, ...next });
      try {
        await setPushPreferences(next.replies, next.announcements);
      } catch (error) {
        setPrefs(previous);
        throw error;
      }
    },
    [prefs],
  );

  // Admin Alerts (#542): only for an admin (prefs.adminAlerts is undefined for everyone else; the RPC refuses them anyway).
  const saveAdminAlerts = useCallback(
    async (next: boolean) => {
      if (!prefs || prefs.adminAlerts === undefined) return;
      const previous = prefs;
      setPrefs({ ...prefs, adminAlerts: next });
      try {
        await setAdminPushAlerts(next);
      } catch (error) {
        setPrefs(previous);
        throw error;
      }
    },
    [prefs],
  );

  return { support, enabled, busy, prefs, toggle, savePrefs, saveAdminAlerts };
}
