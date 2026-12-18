import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { t } from "@/i18n";

export function ProfileImageLightbox({ open, src, alt, fallback, onClose, onImageError, shape = "circle", dialogLabel, closeLabel }: {
  open: boolean;
  src?: string | null;
  alt: string;
  fallback: ReactNode;
  onClose: () => void;
  onImageError?: () => void;
  shape?: "circle" | "image";
  dialogLabel?: string;
  closeLabel?: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const [imageFailed, setImageFailed] = useState(false);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  useEffect(() => {
    setImageFailed(false);
  }, [src, open]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={dialogLabel ?? t("รูปโปรไฟล์ขนาดใหญ่")} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 sm:p-6" onClick={onClose}>
      <button ref={closeRef} type="button" aria-label={closeLabel ?? t("ปิดรูปโปรไฟล์")} onClick={onClose} className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg-raised text-text">
        <X className="h-5 w-5" />
      </button>
      {src && !imageFailed ? (
        <img
          src={src}
          alt={alt}
          onClick={(event) => event.stopPropagation()}
          onError={() => {
            setImageFailed(true);
            onImageError?.();
          }}
          className={shape === "image" ? "max-h-[88dvh] max-w-[94vw] rounded-xl object-contain shadow-2xl" : "h-[min(88vw,78dvh)] w-[min(88vw,78dvh)] max-h-[78dvh] max-w-[88vw] rounded-full object-contain shadow-2xl"}
        />
      ) : (
        <div onClick={(event) => event.stopPropagation()} className={shape === "image" ? "rounded-xl bg-bg-raised p-8 text-text" : "flex h-[min(88vw,78dvh)] w-[min(88vw,78dvh)] items-center justify-center rounded-full bg-bg-raised text-[min(28vw,10rem)] font-semibold text-text"}>{fallback}</div>
      )}
    </div>
  );
}
