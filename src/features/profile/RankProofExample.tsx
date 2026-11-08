/**
 * Collapsible example of the in-game screenshot needed for high-rank verification.
 * Inline SVG on purpose: no image request, no real player data (UID is a placeholder).
 */
export function RankProofExample() {
  return (
    <details className="rounded-lg border border-border bg-bg-raised">
      <summary className="flex min-h-10 cursor-pointer list-none items-center px-3 py-2 text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">
        ดูตัวอย่างภาพที่ต้องอัปโหลด
      </summary>
      <div className="space-y-2 px-3 pb-3">
        <svg
          viewBox="0 0 320 150"
          role="img"
          aria-label="ภาพจำลองหน้าแรงค์ในเกม มีกรอบหมายเลข 1 ที่ชื่อแรงค์ และหมายเลข 2 ที่ UID ขอบล่าง"
          className="h-auto w-full rounded-lg"
        >
          <rect width="320" height="150" rx="8" fill="#15133a" />
          <rect x="16" y="10" width="40" height="10" rx="2" fill="#3a3d7a" />
          <rect x="16" y="34" width="90" height="16" rx="3" fill="#2a2d6b" opacity=".7" />
          <rect x="16" y="56" width="90" height="16" rx="3" fill="#2a2d6b" opacity=".7" />
          <rect x="16" y="78" width="90" height="16" rx="3" fill="#2a2d6b" opacity=".7" />
          <rect x="16" y="100" width="90" height="16" rx="3" fill="#2a2d6b" opacity=".7" />
          <rect x="218" y="8" width="88" height="108" rx="4" fill="#1f2060" stroke="#b8923a" />
          <circle cx="262" cy="46" r="22" fill="#c9a24a" />
          <circle cx="262" cy="46" r="10" fill="#6fd3e6" opacity=".8" />
          <rect x="230" y="72" width="64" height="4" rx="2" fill="#0e0d2a" />
          <rect x="230" y="72" width="28" height="4" rx="2" fill="#d9b25a" />
          <text x="262" y="92" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="700">Conqueror IV</text>
          <text x="262" y="106" textAnchor="middle" fill="#d9b25a" fontSize="8">x 14</text>
          <rect x="222" y="120" width="80" height="16" rx="3" fill="#c9a24a" />
          <text x="160" y="144" textAnchor="middle" fill="#8d8fc0" fontSize="7">UID: 1234567890123456</text>

          <rect x="226" y="82" width="72" height="14" rx="3" fill="none" stroke="#E8A33D" strokeWidth="1.5" strokeDasharray="3 2" />
          <circle cx="226" cy="82" r="6" fill="#E8A33D" />
          <text x="226" y="85" textAnchor="middle" fill="#111" fontSize="8" fontWeight="700">1</text>

          <rect x="108" y="136" width="104" height="12" rx="3" fill="none" stroke="#E8A33D" strokeWidth="1.5" strokeDasharray="3 2" />
          <circle cx="108" cy="136" r="6" fill="#E8A33D" />
          <text x="108" y="139" textAnchor="middle" fill="#111" fontSize="8" fontWeight="700">2</text>
        </svg>
        <ol className="space-y-1 text-[11px] leading-relaxed text-text-muted">
          <li>1. ชื่อแรงค์และดาว บนป้ายแรงค์ด้านขวา</li>
          <li>2. UID ที่ขอบล่างของหน้าจอ (ตัวอักษรจาง อย่า crop ออก)</li>
        </ol>
        <p className="text-[11px] leading-relaxed text-text-faint">
          แคปทั้งหน้าจอจากหน้าแรงค์ที่มีปุ่ม "เกมจัดอันดับ" ภาพนี้เป็นภาพจำลอง ไม่ใช่ภาพของผู้เล่นคนใด
        </p>
      </div>
    </details>
  );
}
