import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { Download, Share } from "lucide-react";
import { detectInstallEnv } from "./platform";

// ปุ่ม "ติดตั้ง RoV LAB" ใน Sidebar และ MobileDrawer + กล่องคำแนะนำ
// ไม่มีคำขอเครือข่าย/service worker/localStorage — ใช้เฉพาะ API ของเบราว์เซอร์
// หมายเหตุ: ตั้งใจไม่ใช้ navigator.share() บน iOS — เมนูแชร์ที่เว็บเปิดเองจะไม่มีรายการ "เพิ่มไปยังหน้าจอโฮม"
// (ทดสอบบน iPhone แล้ว: มีแต่เมนูแชร์ลิงก์ทั่วไป) ผู้ใช้ต้องกดปุ่มแชร์ของ Safari เอง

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

export function InstallAppButton({ onClose = () => {} }: { onClose?: () => void } = {}) {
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
    <div className="border-t border-border px-3 pb-5 pt-3">
      <button
        type="button"
        onClick={handleClick}
        className="group flex w-full items-center gap-3 rounded-xl border border-accent/25 bg-gradient-to-br from-accent/10 via-bg-raised to-bg-raised px-3 py-3 text-left shadow-sm transition-all hover:border-accent/45 hover:from-accent/15 hover:to-bg-raised active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent ring-1 ring-inset ring-accent/20 transition-colors group-hover:bg-accent/20">
          <Download className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-5 text-text">ติดตั้ง RoV LAB</span>
          <span className="mt-0.5 block text-xs leading-4 text-text-muted">เพิ่มไว้บนหน้าจอ เข้าใช้งานได้เร็วขึ้น</span>
        </span>
        <span className="shrink-0 rounded-md border border-accent/25 bg-accent/10 px-1.5 py-1 text-[10px] font-semibold tracking-wide text-accent">
          APP
        </span>
      </button>
      <InstallGuide open={open} onOpenChange={setOpen} />
    </div>
  );
}

// ไอคอนหน้าข้อความ จัดกึ่งกลางแนวตั้งกับตัวอักษรด้วย flex (ไม่ตกบรรทัด)
const STEP_ICON = "h-4 w-4 shrink-0 text-accent";

// ไอคอน "เพิ่มไปยังหน้าจอโฮม" ของ iOS: กรอบสี่เหลี่ยมมนมาก (rx=6 จาก 24) มากกว่า SquarePlus ของ Lucide (rx=2)
function AddToHomeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="6" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function InstallGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // อ่าน UA เฉพาะตอนกล่องเปิด
  const env = open ? detectInstallEnv(navigator.userAgent, navigator.maxTouchPoints) : null;
  const steps: ReactNode[] = env?.ios
    ? [
        <>
          <Share className={STEP_ICON} aria-hidden="true" />
          แตะปุ่มแชร์
        </>,
        <>
          <AddToHomeIcon className={STEP_ICON} />
          เลือก &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo;
        </>,
        <>แตะ &ldquo;เพิ่ม&rdquo;</>,
      ]
    : [
        <>แตะเมนูของเบราว์เซอร์ (⋮ หรือ ⋯)</>,
        <>เลือก &ldquo;ติดตั้งแอป&rdquo; หรือ &ldquo;เพิ่มลงในหน้าจอหลัก&rdquo;</>,
        <>ยืนยันการติดตั้ง</>,
      ];
  const inAppName = env?.inApp === "line" ? "LINE" : env?.inApp === "facebook" ? "Facebook" : null;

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
                <span className="flex min-h-6 items-center gap-1.5">{s}</span>
              </li>
            ))}
          </ol>

          <p className="text-xs leading-relaxed text-text-faint">
            ติดตั้งแล้ว? เปิด RoV LAB จากไอคอนบนหน้าจอหลักได้เลย
          </p>

          <Dialog.Close className="min-h-11 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            เข้าใจแล้ว
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
