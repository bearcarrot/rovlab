/**
 * Format database update timestamps for the Home meta snapshot.
 * Supports both date-only values (YYYY-MM-DD) and ISO timestamps.
 * Invalid or empty values are omitted instead of rendering "Invalid Date".
 */
export function formatUpdatedAt(value: string | null | undefined, locale = "th-TH"): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;

  const normalized = value.trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
    ? new Date(`${normalized}T00:00:00`)
    : new Date(normalized);

  if (!Number.isFinite(date.getTime())) return null;

  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
