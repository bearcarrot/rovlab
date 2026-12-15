/** Escape LIKE/ILIKE wildcards so user search text is matched literally (PostgreSQL default escape is a backslash). */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}
