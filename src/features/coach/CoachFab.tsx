import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Copy, Pencil, RefreshCw, Send, X } from "lucide-react";
import { askCoach, type CoachQuota } from "@/services/ai";
import { buildFreeformCoachContext } from "@/features/coach/freeformContext";
import { ensureCoachContext } from "@/features/coach/core";
import { useAuth } from "@/features/auth/AuthContext";
import { withNext } from "@/features/auth/nav";
import { useCoachChatState, type QuickChat } from "@/features/coach/CoachChatContext";
import { CoachFeedback } from "@/components/CoachFeedback";
import { useToast } from "@/components/ui/toast";
import { CoachText } from "@/components/CoachText";
import { normalizeCoachText } from "@/features/coach/normalizeCoachText";
import { EllipsisJump } from "@/components/EllipsisJump";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

// q = Quick Chat ที่ทำให้เกิดคำตอบนี้ (มีเฉพาะคำตอบจริงของ Coach AI) ใช้ส่งรีวิว Like/Dislike พร้อมคำถามและข้อมูลที่ส่งให้ AI
type CoachRequest = { prompt: string; context: unknown; actionId: string; onAnswer?: (text: string) => void };
type Msg = { id: number; role: "user" | "coach" | "error"; text: string; q?: QuickChat; request?: CoachRequest };

function Mascot({ className }: { className?: string }) {
  return (
    <img
      src="/CoachAi.webp"
      alt=""
      aria-hidden
      width={64}
      height={64}
      decoding="async"
      className={cn("shrink-0 object-contain", className)}
    />
  );
}

// ปุ่มลอยมุมขวาล่างเปิด Universal Coach: พิมพ์คำถามอิสระได้ พร้อม Quick Chat ตามบริบทของหน้า
// แสดงเฉพาะหน้าที่เรียก useCoachQuickChats (ดู CoachChatContext)
export function CoachFab({ open: controlledOpen, onOpenChange, hideTrigger = false }: { open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean }) {
  const { chats, resetKey, ensureContext } = useCoachChatState();
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const toast = useToast();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const updateOpen = onOpenChange ?? setInternalOpen;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [quota, setQuota] = useState<CoachQuota | null>(null);
  const [question, setQuestion] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [visualViewportHeight, setVisualViewportHeight] = useState(() => window.visualViewport?.height ?? window.innerHeight);
  const reqId = useRef(0);
  const msgId = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Coach เป็น global assistant: แสดงทุก route แม้หน้าปัจจุบันไม่มี Quick Chat

  // เปลี่ยนหน้า/ฮีโร่ (resetKey เปลี่ยน) → ล้างบทสนทนา และทิ้งคำตอบที่ยังค้างอยู่
  useEffect(() => {
    reqId.current++;
    setMessages([]);
    setQuestion("");
    setEditingId(null);
    setEditValue("");
    setBusy(false);
  }, [resetKey]);

  // ปรับความสูงตามข้อความ โดยยึดขอบล่างไว้ให้ช่องขยายขึ้นด้านบน
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    const nextHeight = Math.min(textarea.scrollHeight, 120);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 120 ? "auto" : "hidden";
  }, [question]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateHeight = () => setVisualViewportHeight(viewport.height);
    updateHeight();
    viewport.addEventListener("resize", updateHeight);
    viewport.addEventListener("scroll", updateHeight);
    return () => {
      viewport.removeEventListener("resize", updateHeight);
      viewport.removeEventListener("scroll", updateHeight);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, busy, open]);

  function push(role: Msg["role"], text: string, q?: QuickChat, request?: CoachRequest) {
    const id = ++msgId.current;
    setMessages((m) => [...m, { id, role, text, q, request }]);
    return id;
  }

  async function retryRequest(request: CoachRequest) {
    if (busy) return;
    const id = ++reqId.current;
    setBusy(true);
    try {
      const result = await askCoach(request.prompt, request.context, request.actionId);
      if (id === reqId.current) {
        setQuota(result.quota);
        const answer = result.text;
        const feedback: QuickChat = { id: request.actionId, label: request.prompt, prompt: request.prompt, context: request.context };
        push("coach", answer || t("ยังไม่ได้คำตอบ ลองใหม่อีกครั้ง"), answer ? feedback : undefined, request);
        if (answer) request.onAnswer?.(answer);
      }
    } catch (error) {
      if (id === reqId.current) push("error", error instanceof Error ? error.message : t("ถาม Coach AI ไม่สำเร็จ"), undefined, request);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  }

  async function copyAnswer(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("คัดลอกคำตอบแล้ว"));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
    }
  }

  function saveEditedQuestion(message: Msg) {
    const prompt = editValue.trim();
    if (!prompt || !message.request) return;
    const request = { ...message.request, prompt };
    setMessages((current) => current.map((item) => item.id === message.id ? { ...item, text: prompt, request } : item));
    setEditingId(null);
    setEditValue("");
    void retryRequest(request);
  }

  async function askFreeform() {
    const value = question.trim();
    if (busy || !value) return;
    const id = ++reqId.current;
    // รวมข้อมูลจากทุก Quick Chat ของหน้านี้ เลือกข้อมูลหัวข้อที่ตรงคำถามก่อน
    // และจำกัด context/history ก่อนส่ง เพื่อไม่ตัด JSON กลางทางที่ Edge Function
    const history = messages
      .filter((message) => message.role === "user" || message.role === "coach")
      .map((message) => ({ role: message.role as "user" | "coach", text: message.text }));
    setQuestion("");
    const userMessageId = push("user", value);
    setBusy(true);
    let activeChats = chats;
    try {
      const pageContext = await ensureContext?.(value);
      if (id !== reqId.current) return;
      const globalContext = pageContext ? null : await ensureCoachContext(value, chats, user?.id);
      if (id !== reqId.current) return;
      if (pageContext) activeChats = pageContext;
      else if (globalContext) activeChats = globalContext;
    } catch (e) {
      const request = { prompt: value, context: "", actionId: "coach-chat" };
      if (id === reqId.current) {
        setMessages((current) => current.map((message) => message.id === userMessageId ? { ...message, request } : message));
        push("error", e instanceof Error ? e.message : t("โหลดข้อมูลประกอบคำถามไม่สำเร็จ ลองใหม่อีกครั้ง"), undefined, request);
      }
      if (id === reqId.current) setBusy(false);
      return;
    }
    const context = buildFreeformCoachContext(activeChats, value, history);
    const request = { prompt: value, context, actionId: "coach-chat" };
    const feedback: QuickChat = { id: "coach-chat", label: value, prompt: value, context };
    setMessages((current) => current.map((message) => message.id === userMessageId ? { ...message, request } : message));
    try {
      const result = await askCoach(value, context, "coach-chat");
      if (id === reqId.current) {
        setQuota(result.quota);
        push("coach", result.text || t("ยังไม่ได้คำตอบ ลองถามใหม่อีกครั้ง"), result.text ? feedback : undefined, request);
      }
    } catch (e) {
      if (id === reqId.current) push("error", e instanceof Error ? e.message : t("ถาม Coach AI ไม่สำเร็จ"), undefined, request);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  }

  async function ask(q: QuickChat) {
    if (busy) return;
    const id = ++reqId.current;
    const request = { prompt: q.prompt, context: q.context, actionId: q.id, onAnswer: q.onAnswer };
    push("user", q.label, undefined, request);
    setBusy(true);
    try {
      // q.id = action id ให้ server เลือกโมเดล (supabase/functions/ai-coach/router.ts)
      const result = await askCoach(q.prompt, q.context, q.id);
      if (id === reqId.current) {
        setQuota(result.quota);
        push("coach", result.text || t("ยังไม่ได้คำตอบ ลองกดถามใหม่อีกครั้ง"), result.text ? q : undefined, request);
        // ให้หน้าที่ลงทะเบียนรับคำตอบไปใช้ต่อ (เช่น ใส่ในรูปแชร์ของ Draft)
        if (result.text) q.onAnswer?.(result.text);
      }
    } catch (e) {
      if (id === reqId.current) push("error", e instanceof Error ? e.message : t("ถาม Coach AI ไม่สำเร็จ"), undefined, request);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={updateOpen}>
      {!hideTrigger && <Dialog.Trigger asChild>
        {/* เด่น: ขอบ cyan 2px + glow cyan บางๆ ชั้นเดียว, ไอคอน 56px ใน 64px (87%), hover = ขยาย + glow เข้มขึ้นเล็กน้อย + ไอคอนเอียงเล็กน้อย */}
        <button
          type="button"
          aria-label={t("เปิดแชท Coach AI")}
          className="group fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom,0px))] right-4 z-40 flex h-16 w-16 items-center justify-center rounded-full border-2 border-cyan-400 bg-bg-surface shadow-[0_0_8px_1px_rgba(34,211,238,0.45)] transition-all duration-200 ease-out hover:scale-110 hover:border-cyan-300 hover:shadow-[0_0_12px_2px_rgba(34,211,238,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 lg:bottom-6 lg:right-6"
        >
          <Mascot className="h-14 w-14 transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:rotate-0 motion-reduce:group-hover:scale-100" />
        </button>
      </Dialog.Trigger>}

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 flex h-[var(--coach-panel-height)] max-h-[100dvh] flex-col rounded-t-2xl border border-b-0 border-border bg-bg-surface shadow-card outline-none data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-bottom-8 data-[state=open]:slide-in-from-bottom-8 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[560px] sm:max-h-[80dvh] sm:w-[380px] sm:rounded-2xl sm:border-b"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)", "--coach-panel-height": `${Math.max(240, Math.round(visualViewportHeight * 0.7))}px` } as React.CSSProperties}
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
            <Mascot className="h-9 w-9" />
            <div className="min-w-0 flex-1">
              <Dialog.Title className="font-display text-base font-semibold">Coach AI</Dialog.Title>
              <Dialog.Description className="text-xs text-text-faint">{t("พิมพ์ถามเองหรือเลือกคำถามแนะนำ")}</Dialog.Description>
              {quota && (
                <p className="mt-1 text-[11px] text-text-faint">
                  {quota.unlimited
                    ? t("โควต้า AI Coach ไม่จำกัด")
                    : t("เหลือ {remaining}/{limit} ครั้งวันนี้", { remaining: quota.remaining ?? 0, limit: quota.limit })}
                  {quota.resetsAt && <> · {t("รีเซ็ต {time}", { time: new Date(quota.resetsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}</>}
                </p>
              )}
            </div>
            <Dialog.Close
              aria-label={t("ปิด")}
              className="rounded-lg p-2 text-text-muted hover:bg-bg-raised hover:text-text"
            >
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
            {messages.length === 0 && !busy && (
              <p className="py-6 text-center text-sm text-text-faint">{t("พิมพ์คำถามเพื่อเริ่มสนทนา หรือเลือกคำถามแนะนำ")}</p>
            )}
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex flex-col items-end gap-1">
                  {editingId === m.id ? (
                    <div className="w-full max-w-[90%] space-y-1.5">
                      <Textarea value={editValue} onChange={(event) => setEditValue(event.target.value)} maxLength={2000} rows={2} aria-label={t("แก้ไขข้อความที่ส่ง")} className="min-h-0 resize-y rounded-xl bg-bg py-2" />
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => { setEditingId(null); setEditValue(""); }} className="rounded-md px-2 py-1 text-xs text-text-muted">{t("ยกเลิก")}</button>
                        <button type="button" disabled={!editValue.trim() || busy || !m.request} onClick={() => saveEditedQuestion(m)} className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg disabled:opacity-40">{t("ส่งใหม่")}</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm font-medium text-accent-fg">{normalizeCoachText(m.text)}</p>
                      {m.request && <button type="button" disabled={busy} onClick={() => { setEditingId(m.id); setEditValue(m.text); }} aria-label={t("แก้ไขข้อความ")} title={t("แก้ไขข้อความ")} className="rounded-md p-1.5 text-text-faint hover:bg-bg-raised hover:text-text disabled:opacity-40"><Pencil className="h-3.5 w-3.5" /></button>}
                    </>
                  )}
                </div>
              ) : (
                <div key={m.id} className="flex items-start gap-2">
                  <Mascot className="h-7 w-7" />
                  <div className="flex min-w-0 max-w-[85%] flex-col items-start">
                    <div
                      className={cn(
                        "rounded-2xl rounded-tl-md px-3 py-2",
                        m.role === "error" ? "border border-loss/40 bg-loss/10 text-sm text-loss" : "bg-bg-raised"
                      )}
                    >
                      {m.role === "error" ? m.text : <CoachText text={m.text} className="text-text" />}
                    </div>
                    {/* รีวิว + คัดลอก + สร้างใหม่ อยู่แถวเดียวกันใต้กล่องข้อความ (นอกกล่อง) */}
                    {(() => {
                      const actions = m.role === "coach" ? (
                        <>
                          <button type="button" onClick={() => void copyAnswer(m.text)} aria-label={t("คัดลอกคำตอบ")} title={t("คัดลอกคำตอบ")} className="rounded-md p-1.5 text-text-faint hover:bg-bg-raised hover:text-text"><Copy className="h-3.5 w-3.5" /></button>
                          {m.request && <button type="button" disabled={busy} onClick={() => void retryRequest(m.request!)} aria-label={t("สร้างคำตอบใหม่")} title={t("สร้างคำตอบใหม่")} className="rounded-md p-1.5 text-text-faint hover:bg-bg-raised hover:text-text disabled:opacity-40"><RefreshCw className="h-3.5 w-3.5" /></button>}
                        </>
                      ) : null;
                      if (m.q) {
                        return (
                          <CoachFeedback question={m.q.label} answer={m.text} context={m.q.context} className="mt-0.5 -ml-1">
                            {actions}
                          </CoachFeedback>
                        );
                      }
                      return actions ? <div className="mt-1 flex items-center gap-1">{actions}</div> : null;
                    })()}
                    {m.role === "error" && m.request && <button type="button" disabled={busy} onClick={() => void retryRequest(m.request!)} aria-label={t("ลองส่งคำถามอีกครั้ง")} title={t("ลองอีกครั้ง")} className="mt-1 rounded-md p-1.5 text-text-faint hover:bg-bg-raised hover:text-text disabled:opacity-40"><RefreshCw className="h-3.5 w-3.5" /></button>}
                  </div>
                </div>
              )
            )}
            {busy && (
              <div className="flex items-start gap-2">
                <Mascot className="h-7 w-7" />
                <div className="rounded-2xl rounded-tl-md bg-bg-raised px-3 py-3 text-text-muted">
                  <EllipsisJump />
                </div>
              </div>
            )}
              <div ref={endRef} />
            </div>
            {loading ? null : user ? (
              <div className="px-4 py-2">
                <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={t("คำถามแนะนำ")}>
                  {chats.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void ask(q)}
                      className="shrink-0 whitespace-nowrap rounded-full border border-border bg-bg-raised px-3 py-1.5 text-sm text-text hover:border-accent/50 disabled:cursor-wait disabled:opacity-50"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="border-t border-border px-4 py-3 space-y-2">
            {loading ? null : user ? (
              <>
                <form onSubmit={(event) => { event.preventDefault(); void askFreeform(); }} className="relative">
                  <textarea
                    ref={textareaRef}
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    maxLength={2000}
                    rows={1}
                    aria-label={t("พิมพ์คำถามถึง Coach AI")}
                    placeholder={t("พิมพ์คำถามเกี่ยวกับ RoV...")}
                    className="block min-h-11 max-h-[120px] min-w-0 w-full resize-none rounded-2xl border border-border bg-bg-raised py-3 pl-3 pr-14 text-base leading-5 text-text placeholder:text-text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                    disabled={busy}
                    style={{ height: "44px", overflowY: "hidden" }}
                  />
                  <button
                    type="submit"
                    aria-label={t("ส่งข้อความ")}
                    title={t("ส่ง")}
                    disabled={busy || !question.trim()}
                    className="absolute bottom-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
                <p className="mt-2 text-[11px] text-text-faint">{t("* คำแนะนำจาก AI สร้างจากข้อมูลบนหน้านี้ อาจคลาดเคลื่อน")}</p>
              </>
            ) : (
              <div className="shrink-0 border-t border-border bg-bg px-4 py-4">
                <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-accent/30 bg-bg-surface p-3 shadow-card">
                  <Mascot className="h-14 w-14 rounded-xl bg-bg-raised p-1" />
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-semibold text-text">{t("อยากปรึกษา Coach AI?")}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-text-muted">{t("เข้าสู่ระบบเพื่อถามคำถามและรับคำแนะนำจากข้อมูล RoV")}</p>
                    <Link
                      to={withNext("/login", pathname + search)}
                      onClick={() => updateOpen(false)}
                      className="mt-2 inline-flex min-h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition hover:brightness-105"
                    >
                      {t("เข้าสู่ระบบ")}
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
