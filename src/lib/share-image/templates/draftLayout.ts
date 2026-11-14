// Pure geometry for Draft Assistant share images; kept dependency-free for Node tests.
export const DRAFT_SHARE_WIDTH = 1600;
export const DRAFT_SHARE_HEIGHT = 900;
export const DRAFT_SHARE_AI_HEIGHT = 980;

export function draftShareHeight(aiCoach?: string | null): number {
  return aiCoach ? DRAFT_SHARE_AI_HEIGHT : DRAFT_SHARE_HEIGHT;
}
