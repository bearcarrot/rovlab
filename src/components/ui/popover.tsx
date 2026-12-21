import { cloneElement, isValidElement, useEffect, useLayoutEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";

type PopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  ariaLabel?: string;
};

type Position = { top: number; left: number };

export function Popover({ open, onOpenChange, trigger, children, align = "start", ariaLabel }: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const contentId = useId();

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const updatePosition = () => {
      const triggerRect = triggerRef.current?.getBoundingClientRect();
      const contentRect = contentRef.current?.getBoundingClientRect();
      if (!triggerRect) return;
      const width = contentRect?.width ?? 304;
      const viewportPadding = 12;
      let left = align === "end"
        ? triggerRect.right - width
        : align === "center"
          ? triggerRect.left + (triggerRect.width - width) / 2
          : triggerRect.left;
      left = Math.max(viewportPadding, Math.min(left, window.innerWidth - width - viewportPadding));

      const estimatedHeight = contentRect?.height ?? 360;
      const spaceBelow = window.innerHeight - triggerRect.bottom;
      const top = spaceBelow >= estimatedHeight + 12 || spaceBelow >= triggerRect.top
        ? triggerRect.bottom + 8
        : Math.max(viewportPadding, triggerRect.top - estimatedHeight - 8);
      setPosition({ top, left });
    };

    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const firstFocusable = contentRef.current?.querySelector<HTMLElement>(
      'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    );
    firstFocusable?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target) || contentRef.current?.contains(target)) return;
      onOpenChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
        (triggerRef.current?.querySelector<HTMLElement>("button,[href],[tabindex]:not([tabindex='-1'])"))?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      if (contentRef.current?.contains(document.activeElement) || triggerRef.current?.contains(document.activeElement)) {
        previousFocus?.focus();
      }
    };
  }, [open, onOpenChange]);

  const triggerElement = isValidElement(trigger)
    ? cloneElement(trigger as ReactElement<{ onClick?: () => void; "aria-expanded"?: boolean; "aria-haspopup"?: string; "aria-controls"?: string }>, {
        onClick: () => {
          (trigger as ReactElement<{ onClick?: () => void }>).props.onClick?.();
          onOpenChange(!open);
        },
        "aria-expanded": open,
        "aria-haspopup": "dialog",
        "aria-controls": contentId,
      })
    : trigger;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <div ref={triggerRef}>{triggerElement}</div>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={contentRef}
          id={contentId}
          className="fixed z-[9999] max-h-[min(24rem,calc(100dvh-1.5rem))] overflow-y-auto rounded-xl border border-border bg-bg-surface shadow-2xl"
          style={{ top: position?.top ?? -10000, left: position?.left ?? -10000, visibility: position ? "visible" : "hidden" }}
          role="dialog"
          aria-label={ariaLabel}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  );
}
