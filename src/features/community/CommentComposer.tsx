import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useToast } from "@/components/ui/toast";
import { COMMENT_MAX_LENGTH } from "@/services/comments";
import { communityError, searchHandles } from "@/services/community";
import type { HandleSuggestion } from "@/types/community";
import { t as tr } from "@/i18n";

interface Props {
  placeholder?: string;
  initialValue?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
}

// Finds an in-progress "@query" right before the caret.
function detectToken(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([A-Za-z0-9_]{0,20})$/.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: caret - m[2].length - 1, query: m[2] };
}

export function CommentComposer({ placeholder, initialValue = "", submitLabel = tr("ส่ง"), autoFocus, onSubmit, onCancel }: Props) {
  const toast = useToast();
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<{ start: number; query: string } | null>(null);
  const [suggestions, setSuggestions] = useState<HandleSuggestion[]>([]);
  const [suggestionError, setSuggestionError] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  const query = token?.query ?? "";
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    el.style.overflowY = el.scrollHeight > 160 ? "auto" : "hidden";
  }, [value]);

  useEffect(() => {
    if (!query) {
      setSuggestions([]);
      setSuggestionError(false);
      return;
    }
    let cancelled = false;
    setSuggestionError(false);
    const t = setTimeout(async () => {
      try {
        const res = await searchHandles(query);
        if (!cancelled) setSuggestions(res);
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setSuggestionError(true);
        }
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  function pick(handle: string) {
    if (!token) return;
    const before = value.slice(0, token.start);
    const after = value.slice(token.start + 1 + token.query.length);
    const inserted = `${before}@${handle} `;
    setValue(inserted + after);
    setToken(null);
    setSuggestions([]);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(inserted.length, inserted.length);
    });
  }

  async function submit() {
    const body = value.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      await onSubmit(body);
      setValue("");
    } catch (e) {
      toast.error(communityError(e, tr("ส่งความคิดเห็นไม่สำเร็จ")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <textarea
          ref={ref}
          autoFocus={autoFocus}
          value={value}
          maxLength={COMMENT_MAX_LENGTH}
          rows={1}
          aria-label={placeholder ?? tr("เขียนความคิดเห็น")}
          placeholder={placeholder ?? tr("แชร์เคล็ดลับหรือประสบการณ์... พิมพ์ @ เพื่อแท็กผู้ใช้")}
          onChange={(e) => {
            setValue(e.target.value);
            setToken(detectToken(e.target.value, e.target.selectionStart));
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
          className="block max-h-40 min-h-11 w-full resize-none rounded-xl border border-border bg-bg py-2.5 pl-3 pr-12 text-base outline-none placeholder:text-text-faint focus:border-accent/60 sm:text-sm"
          style={{ overflowY: "hidden" }}
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || value.trim() === ""}
          aria-label={busy ? tr("กำลังส่ง...") : submitLabel}
          title={submitLabel}
          className="absolute right-1.5 top-0 bottom-0 my-auto flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg transition-opacity hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
        {suggestionError && <p role="status" className="px-3 py-2 text-xs text-text-faint">{tr("ค้นหาชื่อผู้ใช้ไม่สำเร็จ")}</p>}
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-border bg-bg-surface shadow-card">
            {suggestions.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(p.handle);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg-raised"
                >
                  <UserAvatar name={p.displayName?.trim() || p.handle} url={p.avatarUrl} className="h-7 w-7 text-xs" />
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">{p.displayName?.trim() || p.handle}</span>
                    <VerifiedBadge category={p.verifiedCategory} />
                    <span className="shrink-0 text-text-faint">@{p.handle}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-text-faint">{value.length}/{COMMENT_MAX_LENGTH}</span>
        <div className="flex gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-lg border border-border px-3 py-1.5 text-sm text-text-muted hover:text-text">
              {tr("ยกเลิก")}</button>
          )}
        </div>
      </div>
    </div>
  );
}
