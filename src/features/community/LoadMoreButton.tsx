import { t } from "@/i18n";

/** Shared "load more" button for paged Community lists. */
export function LoadMoreButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={loading}
      onClick={onClick}
      className="w-full rounded-lg border border-border py-2 text-sm text-text-muted hover:text-text disabled:opacity-60"
    >
      {loading ? t("กำลังโหลด…") : t("โหลดเพิ่ม")}
    </button>
  );
}
