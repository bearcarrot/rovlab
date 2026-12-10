import { test } from "node:test";
import assert from "node:assert/strict";
import { shortcutFor, type KeyInfo, type KeyTarget } from "../../src/features/macro/shortcuts.ts";

// Run: node --experimental-strip-types --test tests/macro/shortcuts.test.ts
// Desktop keyboard shortcuts of the Macro Planner: which key presses count, and where they are ignored.

const key = (code: string, over: Partial<KeyInfo> = {}): KeyInfo => ({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...over });
const page: KeyTarget = { tag: "BODY", editable: false, inDialog: false };
const on = (tag: string, over: Partial<KeyTarget> = {}): KeyTarget => ({ ...page, tag, ...over });

test("tool keys pick a tool; they read the physical key, so a Thai layout works too", () => {
  const expected = { KeyV: "move", KeyP: "path", KeyA: "line", KeyE: "erase", KeyM: "pin", KeyO: "eye", KeyZ: "zone" } as const;
  for (const [code, tool] of Object.entries(expected)) assert.deepEqual(shortcutFor(key(code), page), { type: "tool", tool }, code);
  assert.equal(shortcutFor(key("KeyQ"), page), null, "unused letter");
  assert.equal(shortcutFor(key("KeyP", { shiftKey: true }), page), null, "Shift+letter is not a tool key");
  assert.equal(shortcutFor(key("KeyP", { altKey: true }), page), null);
});

test("undo and redo: Ctrl or Cmd + Z, Shift to redo, Ctrl+Y; other Ctrl keys stay with the browser", () => {
  assert.deepEqual(shortcutFor(key("KeyZ", { ctrlKey: true }), page), { type: "undo" });
  assert.deepEqual(shortcutFor(key("KeyZ", { metaKey: true }), page), { type: "undo" });
  assert.deepEqual(shortcutFor(key("KeyZ", { ctrlKey: true, shiftKey: true }), page), { type: "redo" });
  assert.deepEqual(shortcutFor(key("KeyY", { ctrlKey: true }), page), { type: "redo" });
  assert.deepEqual(shortcutFor(key("KeyZ", { ctrlKey: true, repeat: true }), page), { type: "undo" }, "holding the keys keeps undoing");
  assert.equal(shortcutFor(key("KeyP", { ctrlKey: true }), page), null, "Ctrl+P is print");
  assert.equal(shortcutFor(key("KeyS", { metaKey: true }), page), null);
  assert.equal(shortcutFor(key("KeyZ", { ctrlKey: true, altKey: true }), page), null);
});

test("no shortcut fires while typing, in a dialog or menu, or while an input method is composing", () => {
  for (const tag of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
    assert.equal(shortcutFor(key("KeyP"), on(tag)), null, tag);
    assert.equal(shortcutFor(key("KeyZ", { ctrlKey: true }), on(tag)), null, `${tag}: Ctrl+Z undoes the text, not the map`);
    assert.equal(shortcutFor(key("ArrowLeft"), on(tag)), null, `${tag}: arrows move the cursor or the slider`);
  }
  assert.equal(shortcutFor(key("KeyP"), on("DIV", { editable: true })), null);
  assert.equal(shortcutFor(key("KeyP"), on("BUTTON", { inDialog: true })), null);
  assert.equal(shortcutFor(key("Escape"), on("DIV", { inDialog: true })), null, "Esc closes the dialog, not the tool");
  assert.equal(shortcutFor(key("KeyP", { isComposing: true }), page), null);
});

test("a focused toolbar button does not block the shortcuts, but Space stays with the button", () => {
  assert.deepEqual(shortcutFor(key("KeyE"), on("BUTTON")), { type: "tool", tool: "erase" });
  assert.deepEqual(shortcutFor(key("Space"), page), { type: "play" });
  assert.deepEqual(shortcutFor(key("Space"), on("svg")), { type: "play" });
  assert.equal(shortcutFor(key("Space"), on("BUTTON")), null);
  assert.equal(shortcutFor(key("Space"), on("A")), null);
});

test("steps, zoom, cancel and delete", () => {
  assert.deepEqual(shortcutFor(key("ArrowLeft"), page), { type: "step", delta: -1 });
  assert.deepEqual(shortcutFor(key("ArrowRight"), page), { type: "step", delta: 1 });
  assert.deepEqual(shortcutFor(key("Equal"), page), { type: "zoom", to: "in" });
  assert.deepEqual(shortcutFor(key("Equal", { shiftKey: true }), page), { type: "zoom", to: "in" }, "+ needs Shift on many layouts");
  assert.deepEqual(shortcutFor(key("NumpadAdd"), page), { type: "zoom", to: "in" });
  assert.deepEqual(shortcutFor(key("Minus"), page), { type: "zoom", to: "out" });
  assert.deepEqual(shortcutFor(key("NumpadSubtract"), page), { type: "zoom", to: "out" });
  assert.deepEqual(shortcutFor(key("Equal", { repeat: true }), page), { type: "zoom", to: "in" }, "zoom repeats while held");
  assert.deepEqual(shortcutFor(key("Digit0"), page), { type: "zoom", to: "reset" });
  assert.deepEqual(shortcutFor(key("Numpad0"), page), { type: "zoom", to: "reset" });
  assert.deepEqual(shortcutFor(key("Escape"), page), { type: "cancel" });
  assert.deepEqual(shortcutFor(key("Delete"), page), { type: "deleteSelected" });
  assert.deepEqual(shortcutFor(key("Backspace"), page), { type: "deleteSelected" });
});

test("a held key does not repeat tools, steps or Play", () => {
  for (const code of ["KeyP", "ArrowRight", "Space", "Escape", "Delete"]) assert.equal(shortcutFor(key(code, { repeat: true }), page), null, code);
});
