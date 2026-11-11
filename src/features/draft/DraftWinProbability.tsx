type DraftWinProbabilityProps = { mine: number; enemy: number };

export function DraftWinProbability({ mine, enemy }: DraftWinProbabilityProps) {
  return (
    <div className="rounded-lg border border-border bg-bg-raised/60 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-text">โอกาสชนะโดยประมาณ</p>
        <span className="text-[10px] text-text-faint">Draft Estimate</span>
      </div>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-text-muted">ทีมคุณ</p>
          <p className="text-2xl font-bold tabular-nums text-win">{mine}%</p>
        </div>
        <p className="pb-1 text-xs font-medium text-text-faint">VS</p>
        <div className="text-right">
          <p className="text-[11px] text-text-muted">ทีมศัตรู</p>
          <p className="text-2xl font-bold tabular-nums text-loss">{enemy}%</p>
        </div>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-bg" role="img" aria-label={`ทีมคุณมีโอกาสชนะโดยประมาณ ${mine} เปอร์เซ็นต์ ทีมศัตรู ${enemy} เปอร์เซ็นต์`}>
        <div className="h-full bg-win transition-[width]" style={{ width: `${mine}%` }} />
        <div className="h-full bg-loss transition-[width]" style={{ width: `${enemy}%` }} />
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-text-faint">
        ประเมินจากสถิติฮีโร่ ความสัมพันธ์ Counter และ Combo ในระบบ ไม่ใช่อัตราชนะจริงที่ยืนยันจากผลการแข่งขัน
      </p>
    </div>
  );
}
