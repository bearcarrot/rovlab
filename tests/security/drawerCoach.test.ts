import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("Coach AI trigger is non-interactive and hidden while the mobile Drawer is open", async () => {
  const shell = await read("../../src/layouts/AppShell.tsx");
  const fab = await read("../../src/features/coach/CoachFabLoader.tsx");
  const drawer = await read("../../src/components/layout/MobileDrawer.tsx");
  const sidebar = await read("../../src/components/layout/Sidebar.tsx");
  assert.match(shell, /<CoachFabLoader blocked=\{drawerOpen \|\| pathname === "\/find-friend" \|\| pathname === "\/profile"\}/);
  assert.match(fab, /disabled=\{blocked\}/);
  assert.match(fab, /if \(blocked\) setOpen\(false\)/);
  assert.match(fab, /open=\{open && !blocked\}/);
  assert.match(fab, /aria-hidden=\{blocked \|\| undefined\}/);
  assert.match(fab, /pointer-events-none invisible/);
  assert.match(drawer, /z-50 isolate/);
  assert.match(sidebar, /w-\[17rem\] shrink-0/);
  assert.match(sidebar, /lg:flex-\[0_0_17rem\] lg:min-w-\[17rem\]/);
  assert.match(sidebar, /h-\[18px\] w-\[18px\] flex-none/);
  assert.match(sidebar, /whitespace-nowrap/);
  assert.match(sidebar, /shrink-0 whitespace-nowrap px-3 pb-2 text-xs leading-4/);
  assert.match(sidebar, /font-size:12px!important/);
  assert.match(sidebar, /text-size-adjust:none/);
  const install = await read("../../src/features/pwa/InstallApp.tsx");
  assert.match(install, /font-size:14px!important/);
  assert.match(install, /text-size-adjust:none/);
  assert.match(install, /min-h-8 shrink-0 items-center/);
});
