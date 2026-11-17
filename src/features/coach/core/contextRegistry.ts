import type { QuickChat } from "@/features/coach/CoachChatContext";

export type CoachContextResolver = (
  question: string,
  activeChats: QuickChat[],
  userId?: string,
) => Promise<QuickChat[] | null>;

// Resolver กลางของ Coach: ลงทะเบียนเฉพาะ adapter ที่ไม่ผูกกับการ mount ของหน้า
// แต่ละ resolver ต้องโหลดแบบ on-demand และใช้ service/cache กลางของระบบ
const resolvers = new Map<string, CoachContextResolver>();

export function registerCoachContextResolver(id: string, resolver: CoachContextResolver): () => void {
  resolvers.set(id, resolver);
  return () => {
    if (resolvers.get(id) === resolver) resolvers.delete(id);
  };
}

export async function resolveCoachContext(question: string, activeChats: QuickChat[], userId?: string): Promise<QuickChat[] | null> {
  for (const resolver of resolvers.values()) {
    const result = await resolver(question, activeChats, userId);
    if (result !== null) return result;
  }
  return null;
}
