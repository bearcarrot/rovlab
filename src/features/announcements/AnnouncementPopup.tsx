import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { AnnouncementCard } from "./AnnouncementCard";
import { useAnnouncements } from "./useAnnouncements";
import { setAnnouncementPopupBusy } from "./popupGate";
import { t } from "@/i18n";

// Fail closed and silent: a popup problem must never replace the page with an error card (the shared ErrorBoundary would).
class SilentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("[AnnouncementPopup]", error);
    setAnnouncementPopupBusy(false); // never hold back the popups waiting behind this one
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Popup() {
  const { shown, more, ready, dismiss } = useAnnouncements();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const decided = useRef(false);

  // Decide ONCE, when the first load finishes: open only if something is visible at that moment (i.e. on site open).
  // An announcement that activates later in the same visit never pops up by itself.
  useEffect(() => {
    if (!ready || decided.current) return;
    decided.current = true;
    if (shown.length > 0) setOpen(true);
    else setAnnouncementPopupBusy(false); // nothing to show: let "มีอะไรใหม่" go (popupGate.ts)
  }, [ready, shown.length]);

  // Everything was hidden: reset so a later arrival cannot reopen a popup that was already used up.
  useEffect(() => {
    if (shown.length > 0) return;
    setOpen(false);
    if (decided.current) setAnnouncementPopupBusy(false);
  }, [shown.length]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setAnnouncementPopupBusy(false);
  };

  // Loading, error and zero visible items all render nothing.
  if (shown.length === 0) return null;

  const cards = expanded ? [...shown, ...more] : shown;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        {/* Width grows with the screen (36rem -> 42rem -> 48rem) so a large monitor does not get a postage-stamp popup. */}
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-border bg-bg-surface shadow-card focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 lg:max-w-2xl 2xl:max-w-3xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border py-1 pl-4 pr-1 lg:pl-6 lg:pr-2">
            <Dialog.Title className="font-display text-base font-semibold text-text lg:text-lg">{t("ประกาศ")}</Dialog.Title>
            <Dialog.Close
              aria-label={t("ปิด")}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="h-5 w-5 lg:h-6 lg:w-6" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="space-y-3 overflow-y-auto p-4 lg:space-y-4 lg:p-6">
            {cards.map((a) => (
              <AnnouncementCard key={a.id} announcement={a} mode="live" hideCloseButton large onDismiss={(id) => void dismiss(id)} />
            ))}
            {more.length > 0 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-bg-raised px-3 text-sm text-text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                {expanded ? t("ซ่อนประกาศอื่น") : t("ดูประกาศอื่นอีก {length} รายการ", { length: more.length })}
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function AnnouncementPopup() {
  return (
    <SilentBoundary>
      <Popup />
    </SilentBoundary>
  );
}
