import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAndroidApp } from "@/features/pwa/androidApp";
import { isAnnouncementPopupBusy, subscribeAnnouncementPopupBusy } from "@/features/announcements/popupGate";
import { readSeen, releasesToShow, seenAfter, visibleReleases, writeSeen } from "./decide";
import { PRIOR_VISIT, whatsNewStorage } from "./firstVisit";
import { getWhatsNewRequests, subscribeWhatsNewRequests } from "./openRequest";
import { RELEASES, type Release } from "./releases";
import { locale, t } from "@/i18n";

// "มีอะไรใหม่" (docs/superpowers/specs/2026-11-28-whats-new-design.md): opens by itself once per version, after the
// announcement popup has decided and closed, and from the menu (WhatsNewButton). No network requests.

const dateFormat = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return dateFormat.format(new Date(y, m - 1, d)); // local date: "2026-11-28" must not shift a day in UTC−x
}

// Fail closed and silent, like AnnouncementPopup: a problem here must never replace the page with an error card.
class SilentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("[WhatsNewPopup]", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Popup() {
  const navigate = useNavigate();
  const busy = useSyncExternalStore(subscribeAnnouncementPopupBusy, isAnnouncementPopupBusy);
  const requests = useSyncExternalStore(subscribeWhatsNewRequests, getWhatsNewRequests);
  const [open, setOpen] = useState(false);
  const [releases, setReleases] = useState<Release[]>([]);
  const decided = useRef(false);
  const handledRequests = useRef(requests);

  // Automatic: decide ONCE per page load, only after the announcement popup is out of the way (never stacked).
  useEffect(() => {
    if (busy || decided.current) return;
    decided.current = true;
    const current = RELEASES[0];
    if (!current) return;
    const seen = readSeen(whatsNewStorage);
    const next = seenAfter(seen, current.version);
    if (next !== null) writeSeen(whatsNewStorage, next);
    if (getWhatsNewRequests() > 0) return; // already opened from the menu during this visit
    const toShow = releasesToShow({ releases: RELEASES, seen, priorVisit: PRIOR_VISIT, androidApp: isAndroidApp() });
    if (toShow.length > 0) {
      setReleases(toShow);
      setOpen(true);
    }
  }, [busy]);

  // From the menu: every release.
  useEffect(() => {
    if (requests === handledRequests.current) return;
    handledRequests.current = requests;
    setReleases(visibleReleases(RELEASES, isAndroidApp()));
    setOpen(true);
  }, [requests]);

  if (releases.length === 0) return null;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-border bg-bg-surface shadow-card focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border py-1 pl-4 pr-1">
            <Dialog.Title className="flex items-center gap-2 font-display text-base font-semibold text-text">
              <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
              {t("มีอะไรใหม่")}</Dialog.Title>
            <Dialog.Close
              aria-label={t("ปิด")}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="space-y-5 overflow-y-auto p-4">
            {releases.map((r) => (
              <section key={r.version} aria-labelledby={`whats-new-${r.version}`} className="space-y-2.5">
                <h3 id={`whats-new-${r.version}`} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-display text-sm font-semibold text-accent">{t("เวอร์ชัน {version}", { version: r.version })}</span>
                  <span className="text-xs text-text-faint">{formatDate(r.date)}</span>
                </h3>
                <ul className="space-y-2">
                  {r.items.map((item) => (
                    <li key={item.text} className="flex gap-2.5 text-sm leading-relaxed text-text-muted">
                      <span aria-hidden="true" className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      <span className="min-w-0">{t(item.text)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="border-t border-border p-4">
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                const destination = releases[0]?.path;
                setOpen(false);
                if (destination) navigate(destination);
              }}
            >
              {t("พาฉันไป")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function WhatsNewPopup() {
  return (
    <SilentBoundary>
      <Popup />
    </SilentBoundary>
  );
}
