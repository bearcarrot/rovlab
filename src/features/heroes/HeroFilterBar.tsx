import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { getProfile } from "@/services/profile";
import { useLocation } from "react-router-dom";
import type { HeroLane, HeroPhase, HeroRole, HeroSummary } from "@/types/hero";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { usePersistedState } from "@/hooks/usePersistedState";
import { LaneFilterRow, PhaseFilterRow, RoleFilterRow } from "./HeroFilters";

/**
 * state + predicate สำหรับกรองรายชื่อฮีโร่ตามตำแหน่ง (role), เลน และช่วงเกมที่แข็งที่สุด — ฮีโร่ที่ไปได้หลายตำแหน่ง/เลนจะขึ้นในทุกตัวกรองที่ตรง
 * ค่าที่เลือกถูกจำไว้ต่อหน้า (ตาม path) เพื่อให้รอดตอนสลับแรงก์ (หน้า remount) และตอนรีเฟรช
 * หน้าที่มีตัวกรองหลายชุด (เช่น Matchup ฝั่งเรา/ศัตรู) ส่ง scope ต่างกันเพื่อให้จำแยกกัน
 */
export function usePreferredLaneFilter() {
  const [preferredLaneOnly, setPreferredLaneOnly] = usePersistedState<boolean>("rovlab:filter:hero:preferred-lanes", false);
  const { user } = useAuth();
  const [preferredLanes, setPreferredLanes] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    setPreferredLanes([]);
    if (!user) {
      setPreferredLaneOnly(false);
      return;
    }
    void getProfile(user.id).then((profile) => {
      if (cancelled) return;
      const lanes = profile?.preferredLanes ?? [];
      setPreferredLanes(lanes);
      if (lanes.length === 0) setPreferredLaneOnly(false);
    }).catch(() => {
      if (!cancelled) {
        setPreferredLanes([]);
        setPreferredLaneOnly(false);
      }
    });
    return () => { cancelled = true; };
  }, [user?.id, setPreferredLaneOnly]);

  return { preferredLanes, preferredLaneOnly, setPreferredLaneOnly };
}

export function useHeroFilters(scope = "main") {
  const { pathname } = useLocation();
  const base = `rovlab:filter:hero:${pathname}:${scope}`;
  const [role, setRole] = usePersistedState<HeroRole | null>(`${base}:role`, null);
  const [lane, setLane] = usePersistedState<HeroLane | null>(`${base}:lane`, null);
  const [phase, setPhase] = usePersistedState<HeroPhase | null>(`${base}:phase`, null);
  const { preferredLanes, preferredLaneOnly, setPreferredLaneOnly } = usePreferredLaneFilter();
  const match = useCallback(
    (h: HeroSummary) =>
      (role === null || heroRoles(h).includes(role)) &&
      (lane === null || heroLanes(h).includes(lane)) &&
      (phase === null || h.phase === phase) &&
      (!preferredLaneOnly || preferredLanes.length === 0 || heroLanes(h).some((value) => preferredLanes.includes(value))),
    [role, lane, phase, preferredLaneOnly, preferredLanes]
  );
  return { role, lane, phase, setRole, setLane, setPhase, preferredLanes, preferredLaneOnly, setPreferredLaneOnly, match };
}

export function HeroFilterBar({
  role,
  lane,
  phase,
  onRole,
  onLane,
  onPhase,
  preferredLanes,
  preferredLaneOnly,
  onPreferredLaneOnly,
}: {
  role: HeroRole | null;
  lane: HeroLane | null;
  phase: HeroPhase | null;
  onRole: (v: HeroRole | null) => void;
  onLane: (v: HeroLane | null) => void;
  onPhase: (v: HeroPhase | null) => void;
  preferredLanes?: string[];
  preferredLaneOnly?: boolean;
  onPreferredLaneOnly?: (v: boolean) => void;
}) {
  return (
    <div className="space-y-1.5">
      <RoleFilterRow value={role} onChange={onRole} />
      <LaneFilterRow value={lane} onChange={onLane} preferredLanes={preferredLanes} preferredLaneOnly={preferredLaneOnly} onPreferredLaneOnly={onPreferredLaneOnly} />
      <PhaseFilterRow value={phase} onChange={onPhase} />
    </div>
  );
}
