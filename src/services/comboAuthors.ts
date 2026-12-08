import type { Combo } from "@/services/combos";
import type { PublicAuthor } from "@/services/publicAuthors";

// Creator metadata for the Admin Combo list (#541).
// Kept free of runtime imports so tests can load it with plain node (type imports are erased).

// get_public_authors returns at most 100 rows per call and getPublicAuthors slices to 100 ids,
// so a list of up to 200 combos is fetched in at most 2 batched calls, never one request per combo.
export const AUTHOR_BATCH_SIZE = 100;

/** Distinct, non-null owner ids split into batches the RPC accepts. Team-curated combos (owner_id null) add nothing. */
export function chunkOwnerIds(ownerIds: ReadonlyArray<string | null>, size: number = AUTHOR_BATCH_SIZE): string[][] {
  const unique = [...new Set(ownerIds.filter((id): id is string => typeof id === "string" && id !== ""))];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size));
  return batches;
}

/**
 * Fill the same creator fields the user-facing list gets from get_user_combo_meta, using the batched author rows.
 * A combo is only matched by its own owner id: owner_id null (team-curated) and owners with no author row stay unattributed,
 * so nothing is ever linked to the wrong user.
 */
export function applyPublicAuthors(combos: Combo[], authors: readonly PublicAuthor[]): Combo[] {
  if (authors.length === 0) return combos;
  const byId = new Map(authors.map((a) => [a.id, a]));
  return combos.map((c) => {
    const a = c.ownerId ? byId.get(c.ownerId) : undefined;
    if (!a) return c;
    return {
      ...c,
      author: a.displayName,
      authorId: a.id,
      authorHandle: a.handle,
      authorAvatarUrl: a.avatarUrl,
      authorVerifiedCategory: a.verifiedCategory,
      authorVerifiedRank: a.verifiedRank,
      authorRankCode: a.rankCode,
      authorIsSupporter: a.isSupporter === true,
    };
  });
}
