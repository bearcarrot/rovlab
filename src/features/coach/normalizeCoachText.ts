/**
 * Normalize line endings and literal escaped newline sequences returned by the model.
 * JSON decoding handles real newlines, but some model responses contain the two-character
 * sequence "\\n", which would otherwise be rendered visibly in the chat.
 */
export function normalizeCoachText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\r/g, "\n");
}
