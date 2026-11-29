import { Sparkles } from "lucide-react";
import { openWhatsNew } from "./openRequest";
import { RELEASES } from "./releases";
import { t } from "@/i18n";

// Menu entry right after "ตั้งค่า" (Sidebar + MobileDrawer): reopens "มีอะไรใหม่" with every release.
// Text sizes are pinned like InstallAppButton: <button> menu text shrank when a modal / Coach AI locked page scroll.
export function WhatsNewButton({ onClose = () => {} }: { onClose?: () => void } = {}) {
  const version = RELEASES[0]?.version;
  return (
    <button
      type="button"
      onClick={() => {
        onClose(); // close the drawer first, then open the dialog
        openWhatsNew();
      }}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-text-muted [font-size:14px!important] [line-height:20px!important] [text-size-adjust:none] [-webkit-text-size-adjust:none] transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Sparkles className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
      <span className="min-w-0 flex-1 whitespace-nowrap">{t("มีอะไรใหม่")}</span>
      {version && <span className="text-xs tabular-nums text-text-faint [font-size:12px!important] [line-height:16px!important]">v{version}</span>}
    </button>
  );
}
