import type { QuickChat } from "@/features/coach/CoachChatContext";
import { resolveCoachContext } from "./contextRegistry";

// Import resolver modules once at application module load. They register adapters only;
// no data request runs until a matching question is asked.
import "./resolvers/combo";
import "./resolvers/draft";
import "./resolvers/hero";
import "./resolvers/build";
import "./resolvers/private";
import "./resolvers/gameData";

export async function ensureCoachContext(question: string, activeChats: QuickChat[], userId?: string): Promise<QuickChat[] | null> {
  return resolveCoachContext(question, activeChats, userId);
}
