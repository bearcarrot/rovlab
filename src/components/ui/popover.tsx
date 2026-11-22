import { cloneElement, isValidElement, useEffect, useRef, type ReactElement, type ReactNode } from "react";

type PopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
};

export function Popover({ open, onOpenChange, trigger, children, align = "start" }: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) onOpenChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onOpenChange]);

  const triggerElement = isValidElement(trigger)
    ? cloneElement(trigger as ReactElement<{ onClick?: () => void; "aria-expanded"?: boolean }>, {
        onClick: () => {
          (trigger as ReactElement<{ onClick?: () => void }>).props.onClick?.();
          onOpenChange(!open);
        },
        "aria-expanded": open,
      })
    : trigger;

  return (
    <div ref={rootRef} className="relative min-w-0">
      {triggerElement}
      {open && (
        <div className={`absolute top-full z-[120] mt-2 rounded-xl border border-border bg-bg-surface shadow-2xl ${align === "end" ? "right-0" : align === "center" ? "left-1/2 -translate-x-1/2" : "left-0"}`} role="dialog">
          {children}
        </div>
      )}
    </div>
  );
}
