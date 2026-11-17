import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { getLatestPatch } from "@/services/meta";

const READ_KEY = "rovlab:patch-notes:last-read";
const CHANGE_EVENT = "rovlab:patch-notes:read";

/** Shared, cache-backed patch badge. Visiting Patch Notes marks the current patch as read. */
export function usePatchUnread(): boolean {
  const latest = useAsync(() => getLatestPatch(), []);
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(false);
  const latestCode = latest.status === "success" ? latest.data?.code : undefined;

  useEffect(() => {
    if (!latestCode) return;
    const code = latestCode;
    const markRead = () => {
      try {
        window.localStorage.setItem(READ_KEY, code);
        window.dispatchEvent(new Event(CHANGE_EVENT));
      } catch {
        // Storage can be unavailable in private browsing; do not break navigation.
      }
    };
    const sync = () => {
      try {
        setUnread(window.localStorage.getItem(READ_KEY) !== code);
      } catch {
        setUnread(false);
      }
    };
    if (pathname === "/patch-notes" || pathname.startsWith("/patch-notes/")) markRead();
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, [latestCode, pathname]);

  return unread;
}
