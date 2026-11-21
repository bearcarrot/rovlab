/** Arrow/Home/End navigation for compact ARIA menu popovers. Tab keeps native browser behavior. */
export function handleMenuKeyDown(event: KeyboardEvent, menu: HTMLElement): void {
  const items = Array.from(menu.querySelectorAll<HTMLElement>(
    '[role="menuitem"]:not([aria-disabled="true"]):not(:disabled)',
  ));
  if (items.length === 0) return;

  const current = items.indexOf(document.activeElement as HTMLElement);
  let next = -1;
  if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === "ArrowUp") next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  if (next < 0) return;

  event.preventDefault();
  items[next]?.focus();
}
