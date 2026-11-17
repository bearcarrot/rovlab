import { createContext, useContext, useEffect, useMemo, useRef, useState, useId, type ReactNode } from "react";

// คำถามแนะนำและบริบทของแต่ละหน้าสำหรับ Universal Coach (คำถามอิสระใช้บริบทชุดเดียวกัน)
export type QuickChat = {
  id: string;
  /** ข้อความบนปุ่ม และเป็นข้อความฝั่งผู้ใช้ในแชท */
  label: string;
  /** prompt ที่ส่งให้ ai-coach */
  prompt: string;
  /** ข้อมูลของหน้านั้นที่ส่งให้ AI อ้างอิง */
  context?: unknown;
  /** เรียกเมื่อได้คำตอบจาก Coach AI (เช่น หน้า Draft เอาไปใส่ในรูปแชร์) ไม่นับรวมใน signature จึงไม่ทำให้ลงทะเบียนซ้ำ */
  onAnswer?: (text: string) => void;
};

type EnsureContext = (question: string) => Promise<QuickChat[] | null>;
type Registration = { chats: QuickChat[]; resetKey: string; ensureContext?: EnsureContext };
type StoredRegistration = { id: string; value: Registration };

const EMPTY: Registration = { chats: [], resetKey: "" };

// แต่ละ section ลงทะเบียนแยกกัน เพื่อไม่ให้ useEffect cleanup ของ parent ล้าง context
// ของแท็บลูกที่เพิ่ง mount (เช่น Draft ของฉัน / Community / Counter ของฉัน)
const StateCtx = createContext<Registration>(EMPTY);
const ActionsCtx = createContext<{
  register: (id: string, r: Registration) => void;
  clear: (id: string) => void;
}>({
  register: () => {},
  clear: () => {},
});

export function CoachChatProvider({ children }: { children: ReactNode }) {
  const [registrations, setRegistrations] = useState<StoredRegistration[]>([]);
  const actions = useMemo(
    () => ({
      register: (id: string, value: Registration) =>
        setRegistrations((current) => [...current.filter((entry) => entry.id !== id), { id, value }]),
      clear: (id: string) => setRegistrations((current) => current.filter((entry) => entry.id !== id)),
    }),
    []
  );
  const state = useMemo<Registration>(() => {
    const active = registrations.map((entry) => entry.value);
    const chats = active.flatMap((entry) => entry.chats);
    const resetKey = active.map((entry) => entry.resetKey).join("|");
    const loaders = active.map((entry) => entry.ensureContext).filter((fn): fn is EnsureContext => !!fn).reverse();
    const ensureContext: EnsureContext | undefined = loaders.length
      ? async (question) => {
          for (const load of loaders) {
            const result = await load(question);
            if (result !== null) return result;
          }
          return null;
        }
      : undefined;
    return { chats, resetKey, ensureContext };
  }, [registrations]);

  return (
    <ActionsCtx.Provider value={actions}>
      <StateCtx.Provider value={state}>{children}</StateCtx.Provider>
    </ActionsCtx.Provider>
  );
}

export function useCoachChatState() {
  return useContext(StateCtx);
}

/**
 * หน้าไหนเรียก hook นี้ FAB Coach AI จะโผล่ในหน้านั้น พร้อมคำถามด่วนที่ส่งมา
 * - resetKey: เปลี่ยนค่านี้ (เช่น slug ฮีโร่) เพื่อล้างบทสนทนาเก่า
 * - ส่ง chats เป็น [] ระหว่างข้อมูลยังโหลดไม่เสร็จได้ FAB ยังรับคำถามอิสระได้เมื่อมี ensureContext
 * - ออกจาก component (unmount) แล้วล้างเฉพาะ registration ของ component นั้น
 * - ถ้า chats ถูก memo ไว้ (reference คงที่) จะไม่ต้อง stringify ใหม่ทุก render
 */
export function useCoachQuickChats(chats: QuickChat[], resetKey: string, ensureContext?: EnsureContext) {
  const { register, clear } = useContext(ActionsCtx);
  const registrationId = useId();
  const chatsRef = useRef(chats);
  const ensureRef = useRef(ensureContext);
  const ensureAvailableRef = useRef(!!ensureContext);
  chatsRef.current = chats;
  ensureRef.current = ensureContext;
  ensureAvailableRef.current = !!ensureContext;
  const ensureProxy = useMemo<EnsureContext>(
    () => async (question) => ensureRef.current?.(question) ?? null,
    [],
  );
  // เทียบด้วยเนื้อหา ไม่ใช่ reference: array ใหม่ทุก render จะไม่ทำให้ลงทะเบียนซ้ำ
  const signature = useMemo(() => JSON.stringify(chats), [chats]);
  const hasEnsureContext = !!ensureContext;

  useEffect(() => {
    // ลงทะเบียนแม้ยังไม่มี Quick Chat เพื่อให้ on-demand loader ทำงานได้
    register(registrationId, {
      chats: chatsRef.current,
      resetKey,
      ensureContext: ensureAvailableRef.current ? ensureProxy : undefined,
    });
    return () => clear(registrationId);
  }, [signature, resetKey, hasEnsureContext, ensureProxy, registrationId, register, clear]);
}
