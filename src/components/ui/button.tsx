import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg" | "icon";
};

const variants = {
  primary: "border border-accent bg-accent text-accent-fg hover:brightness-110",
  secondary: "border border-border bg-bg-raised text-text hover:border-accent/40",
  outline: "border border-border bg-transparent text-text-muted hover:border-accent/50 hover:text-text",
  ghost: "border border-transparent bg-transparent text-text-muted hover:bg-bg-raised hover:text-text",
  destructive: "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/15",
};

const sizes = {
  sm: "min-h-9 px-3 text-xs",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-5 text-base",
  icon: "h-11 w-11 p-0",
};

/** Shared action button. Use one primary action per local action group. */
export function Button({ variant = "secondary", size = "md", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}
