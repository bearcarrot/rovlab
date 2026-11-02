import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { detectInstallEnv } from "./platform";

// ปุ่ม "ติดตั้ง RoV LAB" ใน MobileDrawer + กล่องคำแนะนำ
// ไม่มีคำขอเครือข่าย/service worker/localStorage — ใช้เฉพาะ API ของเบราว์เซอร์

// ไม่มีใน lib.dom — ประกาศเฉพาะส่วนที่ใช้
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// event นี้ยิงครั้งเดียวและอาจมาก่อนที่ drawer จะ mount จึงดักไว้ที่ระดับ module ตั้งแต่ import
// (MobileDrawer อยู่ใน AppShell ซึ่งโหลดพร้อมแอป) event ใช้ซ้ำไม่ได้: เรียก prompt() แล้วต้องทิ้ง
let captured: BeforeInstallPromptEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    captured = e as BeforeInstallPromptEvent;
  });
}

// ติดตั้งแล้ว = เปิดจากไอคอน (standalone) — iOS ใช้ navigator.standalone
// ข้อจำกัด: ถ้าติดตั้งแล้วแต่เปิดในแท็บเบราว์เซอร์ปกติ ตรวจไม่ได้ จึงยังเห็นปุ่ม (ข้อความในกล่องบอกให้เปิดจากไอคอน)
function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallAppButton({ onClose }: { onClose: () => void }) {
  const [installed, setInstalled] = useState(isStandalone);
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(captured);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      captured = e as BeforeInstallPromptEvent;
      setPrompt(captured);
    };
    const onInstalled = () => {
      captured = null;
      setPrompt(null);
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleClick = () => {
    onClose(); // ปิด drawer ก่อน แล้วค่อยเปิดกล่อง/พรอมต์
    if (prompt) {
      // ต้องเรียก prompt() ใน handler ของการกดโดยตรง (user gesture)
      const p = prompt;
      captured = null;
      setPrompt(null);
      p.prompt()
        .then(() => p.userChoice)
        .then((c) => {
          if (c.outcome === "accepted") setInstalled(true);
        })
        .catch(() => {});
    } else {
      setOpen(true);
    }
  };

  return (
    <div className="border-t border-border px-3 pb-6 pt-3">
      <button
        type="button"
        onClick={handleClick}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm text-text-muted hover:bg-bg-raised hover:text-text"
      >
        <Download className="h-4 w-4 text-accent" strokeWidth={2} />
        ติดตั้ง RoV LAB
      </button>
      <InstallGuide open={open} onOpenChange={setOpen} />
    </div>
  );
}

// ไอคอนเดียวกับรายการ "เพิ่มไปยังหน้าจอโฮม" ในเมนูแชร์ของ iOS (สี่เหลี่ยมมีเครื่องหมาย +)
function AddToHomeIcon() {
  return <SquarePlus className="mx-0.5 inline h-4 w-4 align-text-bottom text-accent" aria-hidden="true" />;
}

function InstallGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // อ่าน UA เฉพาะตอนกล่องเปิด
  const env = open ? detectInstallEnv(navigator.userAgent, navigator.maxTouchPoints) : null;
  // iOS Safari: ปุ่มยืนยันเปิดเมนูแชร์ให้เลย (navigator.share ต้องเรียกจากการกดโดยตรง) — ในแอป LINE/Facebook ใช้ไม่ได้ผล จึงไม่เปิด
  const canShare = !!env?.ios && !env.inApp && typeof navigator.share === "function";
  const steps: ReactNode[] = env?.ios
    ? [
        <>
          แตะปุ่มแชร์ <Share className="inline h-4 w-4 align-text-bottom text-accent" aria-hidden="true" />
        </>,
        <>
          เลือก &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; <AddToHomeIcon />
        </>,
        <>แตะ &ldquo;เพิ่ม&rdquo;</>,
      ]
    : [
        <>แตะเมนูของเบราว์เซอร์ (⋮ หรือ ⋯)</>,
        <>เลือก &ldquo;ติดตั้งแอป&rdquo; หรือ &ldquo;เพิ่มลงในหน้าจอหลัก&rdquo;</>,
        <>ยืนยันการติดตั้ง</>,
      ];
  const inAppName = env?.inApp === "line" ? "LINE" : env?.inApp === "facebook" ? "Facebook" : null;

  const handleConfirm = () => {
    if (canShare) navigator.share({ title: "RoV LAB", url: window.location.href }).catch(() => {});
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-card border border-border bg-bg-surface p-4 shadow-card focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <div className="space-y-1.5">
            <Dialog.Title className="font-display text-base font-semibold">ติดตั้ง RoV LAB</Dialog.Title>
            <Dialog.Description className="text-sm leading-relaxed text-text-muted">
              เปิดจากหน้าจอหลักได้เหมือนแอป ไม่ต้องดาวน์โหลดจากสโตร์
            </Dialog.Description>
          </div>

          {inAppName && (
            <p className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm leading-relaxed">
              ตอนนี้เปิดอยู่ใน {inAppName} ซึ่งติดตั้งไม่ได้ — แตะเมนู (⋯ หรือปุ่มแชร์) แล้วเลือกเปิดใน{" "}
              {env?.ios ? "Safari" : "เบราว์เซอร์"} ก่อน จากนั้นทำตามขั้นตอนด้านล่าง
            </p>
          )}

          <ol className="space-y-2.5 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent ring-1 ring-accent/40">
                  {i + 1}
                </span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>

          <p className="text-xs leading-relaxed text-text-faint">
            ติดตั้งแล้ว? เปิด RoV LAB จากไอคอนบนหน้าจอหลักได้เลย
          </p>

          <Dialog.Close
            onClick={handleConfirm}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {canShare ? (
              <>
                <Share className="h-4 w-4" aria-hidden="true" />
                เปิดเมนูแชร์
              </>
            ) : (
              "เข้าใจแล้ว"
            )}
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
