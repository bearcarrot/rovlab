import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { communityError, getFollowerCount, getFollowState, setFollow } from "@/services/community";
import { t } from "@/i18n";

// Follow / unfollow for the public profile page (/players/:id).
// The follower count is reported through onFollowersChange so the profile card can show it.
export function FollowButton({
  targetId,
  onFollowersChange,
}: {
  targetId: string;
  onFollowersChange?: (count: number) => void;
}) {
  const { user, isConfigured } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [busy, setBusy] = useState(false);

  function updateFollowers(n: number) {
    setFollowers(n);
    onFollowersChange?.(n);
  }

  useEffect(() => {
    if (!isConfigured) return;
    let cancelled = false;
    getFollowerCount(targetId).then((n) => {
      if (!cancelled) {
        setFollowers(n);
        onFollowersChange?.(n);
      }
    });
    if (user) {
      getFollowState(user.id, targetId).then((v) => {
        if (!cancelled) setFollowing(v);
      });
    } else {
      setFollowing(false);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, user?.id, isConfigured]);

  if (!isConfigured) return null;

  async function toggle() {
    if (!user) {
      navigate("/login");
      return;
    }
    if (busy) return;
    setBusy(true);
    const next = !following;
    const before = followers;
    setFollowing(next);
    updateFollowers(Math.max(0, before + (next ? 1 : -1)));
    try {
      await setFollow(user.id, targetId, next);
    } catch (e) {
      setFollowing(!next);
      updateFollowers(before);
      toast.error(communityError(e, next ? t("ติดตามไม่สำเร็จ") : t("เลิกติดตามไม่สำเร็จ")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className={
        following
          ? "min-h-10 rounded-full border border-border px-5 py-2 text-sm font-medium text-text-muted disabled:opacity-60"
          : "min-h-10 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60"
      }
    >
      {following ? t("กำลังติดตาม") : t("ติดตาม")}
    </button>
  );
}
