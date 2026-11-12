import { AdminImport } from "@/pages/AdminImport";
import { AdminImportBalance } from "@/pages/AdminImportBalance";
import { AdminImportSkills } from "@/pages/AdminImportSkills";
import { usePersistedState } from "@/hooks/usePersistedState";
import { FilterChip } from "@/components/ui/filter-chip";

type Kind = "rank" | "balance" | "skills";
const KINDS: [Kind, string][] = [
  ["rank", "สถิติแรงก์"],
  ["balance", "ปรับสมดุล"],
  ["skills", "สกิล"],
];

// แท็บ "นำเข้าข้อมูล": เลือกชนิดข้อมูลแล้วทำงานในหน้าเดียว (ดึงจากเกมโดยตรงหรือเลือกไฟล์ → ตรวจทาน → ยืนยัน)
// ชนิดที่เลือกจำไว้ (sessionStorage) เหมือนโหมดแอดมิน
export function AdminImportData() {
  const [saved, setKind] = usePersistedState<Kind>("admin:import-kind", "rank");
  const kind = KINDS.some(([k]) => k === saved) ? saved : "rank";
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0" role="group" aria-label="ชนิดข้อมูลที่จะนำเข้า">
        {KINDS.map(([k, label]) => (
          <FilterChip key={k} active={kind === k} onClick={() => setKind(k)} label={label} />
        ))}
      </div>
      {kind === "rank" ? <AdminImport /> : kind === "balance" ? <AdminImportBalance /> : <AdminImportSkills />}
    </div>
  );
}
