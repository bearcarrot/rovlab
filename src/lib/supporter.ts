// Supporter badge flag from the author RPCs (is_supporter / author_is_supporter / actor_is_supporter).
// Strict on purpose: only a real boolean true shows the badge, so a missing column (older database) means "no badge".
export function readSupporterFlag(value: unknown): boolean {
  return value === true;
}
