import { Sparkles } from "lucide-react";
import { openWhatsNew } from "./openRequest";
import { RELEASES } from "./releases";

// Menu entry under the main nav (Sidebar + MobileDrawer): reopens "มีอะไรใหม่" with every release.
export function WhatsNewButton({ onClose = () => {} }: { onClose?: () => void } = {}) {
  const version = RELEASES[0]?.version;
  return (
    <div className="px-3 pb-2">
      <button
        type="button"
        onClick={() => {
          onClose(); // close the drawer first, then open the dialog
          openWhatsNew();
        }}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Sparkles className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <span className="min-w-0 flex-1">มีอะไรใหม่</span>
        {version && <span className="text-xs tabular-nums text-text-faint">v{version}</span>}
      </button>
    </div>
  );
}
