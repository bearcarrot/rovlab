import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import {
  Children,
  forwardRef,
  isValidElement,
  type ChangeEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

type Option = { value: string; label: ReactNode; disabled?: boolean };
type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & {
  placeholder?: string;
};

const EMPTY_VALUE = "__ROVLAB_SELECT_EMPTY__";

function getOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child) || child.type !== "option") return [];
    const props = child.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    return [{
      value: String(props.value ?? (typeof props.children === "string" ? props.children : "")),
      label: props.children,
      disabled: props.disabled,
    }];
  });
}

function encode(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value === "" ? EMPTY_VALUE : value;
}

function decode(value: string): string {
  return value === EMPTY_VALUE ? "" : value;
}

/**
 * shadcn-style Select backed by Radix. It intentionally keeps the native
 * select/option API so existing forms retain their value and onChange logic.
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(
  ({ className, children, value, defaultValue, onChange, disabled, name, required, placeholder, ...triggerProps }, ref) => {
    const options = getOptions(children);
    const emptyOption = options.find((option) => option.value === "");
    const displayPlaceholder = placeholder ?? (emptyOption ? String(emptyOption.label ?? "") : "เลือก...");
    const controlledValue = encode(typeof value === "string" ? value : undefined);
    const initialValue = encode(typeof defaultValue === "string" ? defaultValue : undefined);

    function handleValueChange(nextValue: string) {
      if (!onChange) return;
      const next = decode(nextValue);
      const target = { value: next, name: name ?? "" };
      const event = { target, currentTarget: target } as unknown as ChangeEvent<HTMLSelectElement>;
      onChange(event);
    }

    return (
      <SelectPrimitive.Root
        value={controlledValue}
        defaultValue={initialValue}
        onValueChange={handleValueChange}
        disabled={disabled}
        name={name}
        required={required}
      >
        <SelectPrimitive.Trigger
          ref={ref}
          type="button"
          className={cn(
            "flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg-surface px-3 py-2 text-left text-sm text-text outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:min-w-0 [&>span]:truncate",
            className
          )}
          {...triggerProps}
        >
          <SelectPrimitive.Value placeholder={displayPlaceholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-text-faint" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            align="start"
            className="z-[100] max-h-[min(20rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-border bg-bg-surface p-1.5 text-text shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          >
            <SelectPrimitive.ScrollUpButton className="flex cursor-default items-center justify-center py-1 text-text-muted">
              <ChevronUp className="h-4 w-4" />
            </SelectPrimitive.ScrollUpButton>
            <SelectPrimitive.Viewport>
              {options.filter((option) => option.value !== "").map((option, index) => (
                <SelectPrimitive.Item
                  key={`${option.value}-${index}`}
                  value={option.value}
                  disabled={option.disabled}
                  className="relative flex min-h-10 cursor-default select-none items-center rounded-lg py-2 pl-3 pr-9 text-sm outline-none transition-colors focus:bg-bg-raised data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-3 inline-flex items-center">
                    <Check className="h-4 w-4 text-accent" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
              {emptyOption && (
                <SelectPrimitive.Item
                  value={EMPTY_VALUE}
                  disabled={emptyOption.disabled}
                  className="relative flex min-h-10 cursor-default select-none items-center rounded-lg py-2 pl-3 pr-9 text-sm outline-none transition-colors focus:bg-bg-raised data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
                >
                  <SelectPrimitive.ItemText>{emptyOption.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-3 inline-flex items-center">
                    <Check className="h-4 w-4 text-accent" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              )}
            </SelectPrimitive.Viewport>
            <SelectPrimitive.ScrollDownButton className="flex cursor-default items-center justify-center py-1 text-text-muted">
              <ChevronDown className="h-4 w-4" />
            </SelectPrimitive.ScrollDownButton>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    );
  }
);
Select.displayName = "Select";
