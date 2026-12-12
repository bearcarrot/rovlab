import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { trackActivity } from "@/services/activity";
import { lang } from "@/i18n";

export interface CoachQuota {
  remaining: number | null;
  limit: number;
  unlimited: boolean;
  resetsAt: string | null;
}

export interface CoachAnswer {
  text: string;
  quota: CoachQuota | null;
}

// action = QuickChat.id: the server maps it to a model (supabase/functions/ai-coach/router.ts).
// Never pass a model name from the client; it is ignored. lang picks the answer language (th unless "en").
export async function askCoach(prompt: string, context?: unknown, action?: string): Promise<CoachAnswer> {
  if (!isSupabaseConfigured) throw new Error("Supabase not configured");
  const { data, error } = await supabase.functions.invoke("ai-coach", {
    body: { prompt, context, action, lang },
  });
  if (error) {
    // functions.invoke hides the function's real message in error.context (Response).
    const res = (error as { context?: unknown }).context;
    if (res instanceof Response) {
      const body = await res.json().catch(() => null);
      if (body?.error) throw new Error(String(body.error));
    }
    throw error;
  }
  void trackActivity("ai_coach_used"); // only successful answers count; fire-and-forget
  const raw = data?.quota;
  const quota: CoachQuota | null = raw && typeof raw === "object"
    ? {
        remaining: typeof raw.remaining === "number" ? raw.remaining : null,
        limit: typeof raw.limit === "number" ? raw.limit : 20,
        unlimited: raw.unlimited === true,
        resetsAt: typeof raw.resetsAt === "string" ? raw.resetsAt : null,
      }
    : null;
  return { text: (data?.text as string) ?? "", quota };
}
