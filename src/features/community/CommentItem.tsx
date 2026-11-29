import { ContactAppIcon } from "@/features/profile/ContactAppIcon";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  Flag,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Pin,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserX,
  UserCog,
  ShieldCheck,
  Crown,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Skeleton } from "@/components/layout/Skeleton";
import { CreatorIdentity } from "@/components/CreatorIdentity";
import { useToast } from "@/components/ui/toast";
import { CommentComposer } from "./CommentComposer";
import { MentionText } from "./MentionText";
import { confirmDialog } from "./confirm";
import {
  adminSetFlags,
  blockUser,
  communityError,
  deleteComment,
  editComment,
  listComments,
  postComment,
  reportComment,
  setEmoji,
  setReaction,
} from "@/services/community";
import { EMOJIS, REPORT_REASONS, type CommentRow, type EmojiKey, type ReportReason } from "@/types/community";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";
import { profilePathForHandle } from "@/lib/profileUrl";
import { handleMenuKeyDown } from "@/features/community/menuKeyboard";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

type Panel = "reply" | "edit" | "report" | "share" | null;

interface Props {
  comment: CommentRow;
  heroSlug: string;
  isAdmin: boolean;
  // moderator or above: may pin/hide comments (the database enforces this; delete stays admin-only)
  isModerator?: boolean;
  canPost: boolean; // logged in AND email verified
  isReply?: boolean;
  highlightId?: string | null;
  defaultOpenReplies?: boolean;
  // replies (one level) post through the root comment so the thread reloads in one place
  onSubmitReply?: (targetId: string, body: string) => Promise<void>;
  onGone?: (id: string) => void;
}

export function CommentItem({
  comment,
  heroSlug,
  isAdmin,
  isModerator = false,
  canPost,
  isReply = false,
  highlightId,
  defaultOpenReplies = false,
  onSubmitReply,
  onGone,
}: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [c, setC] = useState(comment);
  const [panel, setPanel] = useState<Panel>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [replies, setReplies] = useState<CommentRow[]>([]);
  const [showReplies, setShowReplies] = useState(defaultOpenReplies);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [gone, setGone] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState<ReportReason>("abuse");
  const [detail, setDetail] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const shareTriggerRef = useRef<HTMLButtonElement>(null);
  const mine = user?.id === c.userId;
  const name = c.authorName?.trim() || t("ผู้เล่นนิรนาม");
  const canModerate = isAdmin || isModerator;
  const [roleTooltipOpen, setRoleTooltipOpen] = useState(false);
  const roleTooltipRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!menuOpen && panel !== "share") return;
    const menu = ref.current?.querySelector<HTMLElement>(`[role="menu"][data-comment-menu-surface="${c.id}"]`);
    menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest(`[data-comment-menu-surface="${c.id}"]`)) {
        setMenuOpen(false);
        setPanel((current) => current === "share" ? null : current);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const trigger = panel === "share" ? shareTriggerRef.current : menuTriggerRef.current;
        setMenuOpen(false);
        setPanel((current) => current === "share" ? null : current);
        trigger?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, panel, c.id]);

  useEffect(() => {
    if (!roleTooltipOpen) return;

    function handleOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !roleTooltipRef.current?.contains(event.target)) {
        setRoleTooltipOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setRoleTooltipOpen(false);
    }

    document.addEventListener("pointerdown", handleOutsidePointer);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [roleTooltipOpen]);

  useEffect(() => {
    setC(comment);
  }, [comment]);

  useEffect(() => {
    if (highlightId === c.id) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightId, c.id]);

  async function loadReplies() {
    setLoadingReplies(true);
    try {
      setReplies(await listComments({ heroSlug, parentId: c.id, sort: "new", limit: 100 }));
    } catch {
      toast.error(t("โหลดการตอบกลับไม่สำเร็จ"));
    } finally {
      setLoadingReplies(false);
    }
  }

  useEffect(() => {
    if (!isReply && showReplies && c.replyCount > 0) void loadReplies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showReplies, user?.id]);

  async function submitReply(targetId: string, body: string) {
    if (!user) throw new Error("login");
    await postComment({ userId: user.id, heroSlug, body, parentId: targetId });
    setC((p) => ({ ...p, replyCount: p.replyCount + 1 }));
    setShowReplies(true);
    await loadReplies();
  }
  const sendReply = isReply ? onSubmitReply : submitReply;

  function requireLogin(): boolean {
    if (user) return true;
    navigate("/login");
    return false;
  }

  async function react(v: 1 | -1) {
    if (!requireLogin() || !user) return;
    const prev = c;
    const next = c.myValue === v ? null : v;
    setC({
      ...c,
      myValue: next,
      likeCount: c.likeCount - (c.myValue === 1 ? 1 : 0) + (next === 1 ? 1 : 0),
      dislikeCount: c.dislikeCount - (c.myValue === -1 ? 1 : 0) + (next === -1 ? 1 : 0),
    });
    try {
      await setReaction(c.id, user.id, next);
    } catch (e) {
      setC(prev);
      toast.error(communityError(e, t("ทำรายการไม่สำเร็จ")));
    }
  }

  async function toggleEmoji(key: EmojiKey) {
    if (!requireLogin() || !user) return;
    const prev = c;
    const on = !c.myEmojis.includes(key);
    setC({
      ...c,
      myEmojis: on ? [...c.myEmojis, key] : c.myEmojis.filter((k) => k !== key),
      emojiCounts: { ...c.emojiCounts, [key]: Math.max(0, (c.emojiCounts[key] ?? 0) + (on ? 1 : -1)) },
    });
    try {
      await setEmoji(c.id, user.id, key, on);
    } catch (e) {
      setC(prev);
      toast.error(communityError(e, t("ทำรายการไม่สำเร็จ")));
    }
  }

  async function saveEdit(body: string) {
    await editComment(c.id, body);
    setC({ ...c, body, editedAt: new Date().toISOString() });
    setPanel(null);
    toast.success(t("บันทึกการแก้ไขแล้ว"));
  }

  // ลบความคิดเห็น: ต้องผ่าน Confirm Modal กลางของระบบก่อนเสมอ (ยกเลิก/Esc/คลิกพื้นหลัง = ไม่ลบ)
  // ระหว่างลบ: กันกดซ้ำและแสดงสถานะกำลังลบ · ลบไม่สำเร็จ: แจ้ง error และคืนสถานะให้กดใหม่ได้
  async function remove() {
    if (removing) return;
    const hasReplies = !isReply && c.replyCount > 0;
    const ok = await confirmDialog({
      title: t("ลบความคิดเห็นนี้?"),
      message: hasReplies ? t("การตอบกลับทั้งหมดจะถูกลบไปด้วย และกู้คืนไม่ได้") : t("เมื่อลบแล้วจะกู้คืนไม่ได้"),
      confirmLabel: t("ลบ"),
      cancelLabel: t("ยกเลิก"),
      danger: true,
    });
    if (!ok) return;
    setRemoving(true);
    try {
      await deleteComment(c.id);
      setGone(true);
      onGone?.(c.id);
      toast.success(t("ลบความคิดเห็นแล้ว"));
    } catch (e) {
      setRemoving(false);
      toast.error(communityError(e, t("ลบไม่สำเร็จ")));
    }
  }

  async function block() {
    if (!user) return;
    const ok = await confirmDialog({
      title: t("บล็อก {name}?", { name }),
      message: t("คุณจะไม่เห็นความคิดเห็นของผู้ใช้นี้อีก"),
      confirmLabel: t("บล็อก"),
      cancelLabel: t("ยกเลิก"),
      danger: true,
    });
    if (!ok) return;
    try {
      await blockUser(user.id, c.userId);
      setGone(true);
      onGone?.(c.id);
      toast.success(t("บล็อกผู้ใช้แล้ว"));
    } catch (e) {
      toast.error(communityError(e, t("บล็อกไม่สำเร็จ")));
    }
  }

  async function submitReport() {
    if (!user) return;
    try {
      await reportComment(c.id, user.id, reason, detail);
      setPanel(null);
      setMenuOpen(false);
      setDetail("");
      toast.success(t("ขอบคุณที่รายงาน ทีมงานจะตรวจสอบ"));
    } catch (e) {
      toast.error(communityError(e, t("รายงานไม่สำเร็จ")));
    }
  }

  async function adminToggle(flags: { pinned?: boolean; hidden?: boolean }) {
    try {
      await adminSetFlags(c.id, flags);
      setC({ ...c, ...flags });
    } catch (e) {
      toast.error(communityError(e, t("ทำรายการไม่สำเร็จ")));
    }
  }

  const shareUrl = `${window.location.origin}/heroes/${heroSlug}?c=${c.id}`;
  const shareText = t("ความคิดเห็นของ {name} บน RoV LAB", { name });
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t("คัดลอกลิงก์แล้ว"));
      setPanel(null);
      shareTriggerRef.current?.focus();
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
    }
  }

  async function shareNative() {
    try {
      await navigator.share({ title: shareText, url: shareUrl });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) toast.error(t("แชร์ไม่สำเร็จ"));
    } finally {
      setPanel(null);
      shareTriggerRef.current?.focus();
    }
  }

  if (gone) return null;

  const actionBtn = "flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-text-muted hover:text-text";

  return (
    <div
      ref={ref}
      id={`comment-${c.id}`}
      aria-busy={removing || undefined}
      className={cn("flex gap-2.5", highlightId === c.id && "-m-2 rounded-lg bg-accent/10 p-2", removing && "pointer-events-none opacity-50")}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <CreatorIdentity
            userId={c.userId}
            handle={c.handle}
            name={name}
            avatarUrl={c.avatarUrl}
            verifiedCategory={c.verifiedCategory}
            isSupporter={c.isSupporter}
            rankCode={c.rankCode}
            compact={isReply}
          />
          {mine && <span className="text-[11px] text-accent">{t("(คุณ)")}</span>}
          {c.authorRole !== "member" && (() => {
            const RoleIcon = c.authorRole === "moderator" ? UserCog : c.authorRole === "super_admin" ? Crown : ShieldCheck;
            const roleLabel = c.authorRole === "moderator" ? "Moderator" : c.authorRole === "super_admin" ? "Super Admin" : "Admin";
            return (
              <span ref={roleTooltipRef} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => setRoleTooltipOpen((open) => !open)}
                  aria-label={roleLabel}
                  aria-expanded={roleTooltipOpen}
                  className="inline-flex items-center text-accent"
                >
                  <RoleIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {roleTooltipOpen && (
                  <span role="tooltip" className="absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-bg-raised px-2 py-1 text-[11px] font-medium text-text shadow-lg">
                    {roleLabel}
                  </span>
                )}
              </span>
            );
          })()}
          {c.pinned && (
            <span className="flex items-center gap-0.5 text-accent">
              <Pin className="h-3 w-3" /> {" "}{t("ปักหมุด")}</span>
          )}
          {c.hidden && <span className="text-loss">{t("ซ่อนอยู่ (ถูกรายงาน)")}</span>}
          <span className="text-text-faint">{timeAgo(c.createdAt)}</span>
          {c.editedAt && <span className="text-text-faint">{t("(แก้ไขแล้ว)")}</span>}
        </div>

        {panel === "edit" ? (
          <CommentComposer initialValue={c.body} submitLabel={t("บันทึก")} autoFocus onSubmit={saveEdit} onCancel={() => setPanel(null)} />
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm text-text-muted">
            {isReply && c.replyToHandle && !c.body.includes(`@${c.replyToHandle}`) && (
              <Link to={profilePathForHandle(c.replyToHandle) ?? "/"} className="mr-1 text-text-faint hover:text-accent">
                ↪ @{c.replyToHandle}
              </Link>
            )}
            <MentionText text={c.body} />
          </p>
        )}

        {panel !== "edit" && (
          <div className="relative -ml-1.5 flex flex-wrap items-center gap-0.5">
            <button type="button" onClick={() => react(1)} aria-pressed={c.myValue === 1} aria-label={t("ถูกใจ")} className={cn(actionBtn, c.myValue === 1 && "text-win")}>
              <ThumbsUp className="h-3.5 w-3.5" fill={c.myValue === 1 ? "currentColor" : "none"} /> {c.likeCount}
            </button>
            <button type="button" onClick={() => react(-1)} aria-pressed={c.myValue === -1} aria-label={t("ไม่ถูกใจ")} className={cn(actionBtn, c.myValue === -1 && "text-loss")}>
              <ThumbsDown className="h-3.5 w-3.5" fill={c.myValue === -1 ? "currentColor" : "none"} /> {c.dislikeCount}
            </button>
            {EMOJIS.map((e) => {
              const on = c.myEmojis.includes(e.key);
              const n = c.emojiCounts[e.key] ?? 0;
              return (
                <button
                  key={e.key}
                  type="button"
                  onClick={() => toggleEmoji(e.key)}
                  aria-label={t(e.label)}
                  aria-pressed={on}
                  className={cn("flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs", on ? "border-accent bg-accent/10" : "border-transparent hover:border-border")}
                >
                  <span>{e.icon}</span>
                  {n > 0 && <span className="text-text-muted">{n}</span>}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                if (!requireLogin()) return;
                if (!canPost) {
                  toast.info(t("ยืนยันอีเมลก่อนจึงจะตอบกลับได้"));
                  return;
                }
                setPanel(panel === "reply" ? null : "reply");
                setMenuOpen(false);
              }}
              className={actionBtn}
            >
              <MessageCircle className="h-3.5 w-3.5" /> {" "}{t("ตอบกลับ")}</button>
            <button ref={shareTriggerRef} type="button" onClick={() => { setMenuOpen(false); setPanel(panel === "share" ? null : "share"); }} className={actionBtn} aria-label={t("แชร์ความคิดเห็น")} aria-haspopup="menu" aria-controls={`comment-share-${c.id}`} aria-expanded={panel === "share"} data-comment-menu-surface={c.id}>
              <Share2 className="h-3.5 w-3.5" />
            </button>
            {user && (
              <button ref={menuTriggerRef} type="button" onClick={() => { setPanel(null); setMenuOpen((open) => !open); }} className={actionBtn} aria-label={t("เมนูเพิ่มเติม")} aria-haspopup="menu" aria-controls={`comment-actions-${c.id}`} aria-expanded={menuOpen} data-comment-menu-surface={c.id}>
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            )}

            {menuOpen && (
              <div id={`comment-actions-${c.id}`} role="menu" onKeyDown={(event) => handleMenuKeyDown(event.nativeEvent, event.currentTarget)} data-comment-menu-surface={c.id} className="absolute bottom-full right-0 z-40 mb-2 flex min-w-44 flex-col rounded-xl border border-border bg-bg-surface p-1.5 text-xs shadow-xl">
                {mine ? (
                  <>
                    <button type="button" role="menuitem" onClick={() => { setPanel("edit"); setMenuOpen(false); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-text-muted hover:bg-bg-raised hover:text-text">
                      <Pencil className="h-3.5 w-3.5" /> {" "}{t("แก้ไข")}</button>
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void remove(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-loss hover:bg-loss/10">
                      <Trash2 className="h-3.5 w-3.5" /> {" "}{t("ลบ")}</button>
                  </>
                ) : (
                  <>
                    <button type="button" role="menuitem" onClick={() => { setPanel("report"); setMenuOpen(false); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-text-muted hover:bg-bg-raised hover:text-text">
                      <Flag className="h-3.5 w-3.5" /> {" "}{t("รายงานความคิดเห็น")}</button>
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void block(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-text-muted hover:bg-bg-raised hover:text-text">
                      <UserX className="h-3.5 w-3.5" /> {" "}{t("บล็อกผู้ใช้")}</button>
                  </>
                )}
                {canModerate && (
                  <>
                    {!isReply && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void adminToggle({ pinned: !c.pinned }); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-accent hover:bg-bg-raised"><Pin className="h-3.5 w-3.5" />{c.pinned ? t("เลิกปักหมุด") : t("ปักหมุด")}</button>}
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void adminToggle({ hidden: !c.hidden }); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-accent hover:bg-bg-raised"><EyeOff className="h-3.5 w-3.5" />{c.hidden ? t("เลิกซ่อน") : t("ซ่อน")}</button>
                  </>
                )}
                {isAdmin && !mine && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void remove(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-loss hover:bg-loss/10"><Trash2 className="h-3.5 w-3.5" />{t("ลบ (แอดมิน)")}</button>}
              </div>
            )}

            {panel === "share" && (
              <div id={`comment-share-${c.id}`} role="menu" onKeyDown={(event) => handleMenuKeyDown(event.nativeEvent, event.currentTarget)} data-comment-menu-surface={c.id} className="absolute bottom-full right-0 z-40 mb-2 flex min-w-48 flex-col rounded-xl border border-border bg-bg-surface p-1.5 text-xs shadow-xl">
                <button type="button" role="menuitem" onClick={() => void copyLink()} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-text-muted hover:bg-bg-raised hover:text-text"><Link2 className="h-3.5 w-3.5" />{t("คัดลอกลิงก์")}</button>
                <a role="menuitem" href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" onClick={() => { setPanel(null); shareTriggerRef.current?.focus(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-text-muted hover:bg-bg-raised hover:text-text"><ContactAppIcon app="line" className="h-5 w-5 rounded-md" />LINE</a>
                <a role="menuitem" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" onClick={() => { setPanel(null); shareTriggerRef.current?.focus(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-text-muted hover:bg-bg-raised hover:text-text"><ContactAppIcon app="facebook" className="h-5 w-5 rounded-md" />Facebook</a>
                <a role="menuitem" href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" onClick={() => { setPanel(null); shareTriggerRef.current?.focus(); }} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-text-muted hover:bg-bg-raised hover:text-text"><ContactAppIcon app="x" className="h-5 w-5 rounded-md" />X</a>
                {canNativeShare && <button type="button" role="menuitem" onClick={() => void shareNative()} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-text-muted hover:bg-bg-raised hover:text-text"><Share2 className="h-3.5 w-3.5" />{t("แชร์ผ่านแอปอื่น…")}</button>}
              </div>
            )}
          </div>
        )}

        {panel === "report" && (
          <div className="space-y-2 rounded-lg border border-border bg-bg-surface p-2.5 text-sm">
            <Select autoFocus aria-label={t("เหตุผลที่รายงาน")} value={reason} onChange={(e) => setReason(e.target.value as ReportReason)} className="bg-bg">
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>{t(r.label)}</option>
              ))}
            </Select>
            <Input value={detail} maxLength={500} onChange={(e) => setDetail(e.target.value)} placeholder={t("รายละเอียดเพิ่มเติม (ไม่บังคับ)")} aria-label={t("รายละเอียดเพิ่มเติม")} className="bg-bg" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setPanel(null)}>{t("ยกเลิก")}</Button>
              <Button variant="destructive" size="sm" onClick={submitReport}>{t("ส่งรายงาน")}</Button>
            </div>
          </div>
        )}

        {panel === "reply" && sendReply && (
          <CommentComposer
            autoFocus
            placeholder={t("ตอบกลับ {name}", { name })}
            initialValue={isReply ? `@${c.handle} ` : ""}
            submitLabel={t("ตอบกลับ")}
            onSubmit={async (body) => {
              await sendReply(c.id, body);
              setPanel(null);
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {!isReply && c.replyCount > 0 && (
          <button onClick={() => setShowReplies((s) => !s)} className="flex items-center gap-1 text-xs font-medium text-accent">
            {showReplies ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showReplies ? t("ซ่อนการตอบกลับ") : t("ดูการตอบกลับ {replyCount} รายการ", { replyCount: c.replyCount })}
          </button>
        )}
        {!isReply && showReplies && (
          <div className="space-y-3 border-l border-border pl-3">
            {loadingReplies && replies.length === 0 && <Skeleton className="h-10" />}
            {replies.map((r) => (
              <CommentItem
                key={r.id}
                comment={r}
                heroSlug={heroSlug}
                isAdmin={isAdmin}
                isModerator={isModerator}
                canPost={canPost}
                isReply
                highlightId={highlightId}
                onSubmitReply={submitReply}
                onGone={(id) => setReplies((rs) => rs.filter((x) => x.id !== id))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
