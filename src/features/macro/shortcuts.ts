// Macro Planner keyboard shortcuts (desktop). Pure: maps a key press to an action name, so it runs under node:test
// (tests/macro/shortcuts.test.ts). Letters are read from `code` (the physical key), so they also work with a Thai keyboard layout.
// The page decides what each action does; this file only decides whether a key press is a shortcut at all.

export type MacroTool = "path" | "line" | "move" | "pin" | "zone" | "erase" | "eye";

export type ShortcutAction =
  | { type: "tool"; tool: MacroTool }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "step"; delta: -1 | 1 }
  | { type: "play" }
  | { type: "zoom"; to: "in" | "out" | "reset" }
  | { type: "cancel" }
  | { type: "deleteSelected" };

export interface KeyInfo {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  isComposing?: boolean;
}

/** Where the key was pressed. `inDialog` is true inside a dialog, menu or list box: they handle their own keys. */
export interface KeyTarget {
  tag: string;
  editable: boolean;
  inDialog: boolean;
}

const TOOL_KEYS: Record<string, MacroTool> = { KeyV: "move", KeyP: "path", KeyA: "line", KeyE: "erase", KeyM: "pin", KeyO: "eye", KeyZ: "zone" };
// Typing fields keep every key, including Ctrl+Z (the browser undoes the text there).
const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
// Space already presses these, so Space must not also start Play.
const PRESS_TAGS = new Set(["BUTTON", "A", "SUMMARY"]);

export function shortcutFor(key: KeyInfo, target: KeyTarget): ShortcutAction | null {
  const tag = target.tag.toUpperCase();
  if (key.isComposing || target.editable || target.inDialog || TEXT_TAGS.has(tag)) return null;

  if (key.ctrlKey || key.metaKey) {
    if (key.altKey) return null;
    if (key.code === "KeyZ") return key.shiftKey ? { type: "redo" } : { type: "undo" };
    if (key.code === "KeyY" && !key.shiftKey) return { type: "redo" };
    return null; // Ctrl+P, Ctrl+S and the rest stay with the browser
  }
  if (key.altKey) return null;

  // Zoom may repeat while the key is held; "+" needs Shift on many layouts.
  if (key.code === "Equal" || key.code === "NumpadAdd") return { type: "zoom", to: "in" };
  if (key.code === "Minus" || key.code === "NumpadSubtract") return { type: "zoom", to: "out" };

  if (key.shiftKey || key.repeat) return null;
  const tool = TOOL_KEYS[key.code];
  if (tool) return { type: "tool", tool };
  switch (key.code) {
    case "ArrowLeft": return { type: "step", delta: -1 };
    case "ArrowRight": return { type: "step", delta: 1 };
    case "Digit0":
    case "Numpad0": return { type: "zoom", to: "reset" };
    case "Space": return PRESS_TAGS.has(tag) ? null : { type: "play" };
    case "Escape": return { type: "cancel" };
    case "Delete":
    case "Backspace": return { type: "deleteSelected" };
    default: return null;
  }
}
