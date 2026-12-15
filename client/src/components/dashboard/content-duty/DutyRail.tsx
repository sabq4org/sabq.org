// شريط المناوبة أعلى «إدارة الأخبار والمقالات»: للمناوب الآن وحده (docs/systems/editorial/SYSTEM.md).
// مدير المحتوى يعمل في هذه الصفحة، فيرى مناوبته ورسائل المدير دون أن يخرج إلى الرئيسية.
// «تنبيه» لم يُؤكَّد يقلب الشريط برتقاليًا مع زر «استلمت» في مكانه.
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { attachmentLabel, pickRailConversation, type DutyChatMessage } from "@shared/dutyChat";
import { useContentDutyCard } from "@/hooks/useContentDuty";
import { useAuth } from "@/hooks/useAuth";
import { DUTY_CHAT_INBOX_URL, askDutyChatNotificationPermission, dutyChatEvents, markDutyRailMounted, takePendingDutyChat, useDutyChatInbox } from "@/hooks/useDutyChat";
import { formatRemaining } from "@/lib/contentDuty";
import { apiRequest } from "@/lib/queryClient";
import DutyChatPanel from "../duty-chat/DutyChatPanel";
import { CheckIcon, chatTime } from "../duty-chat/dutyChatUi";

const ROOM = "/dashboard/content-duty";

function MiniRing({ pct, remaining }: { pct: number; remaining: number }) {
  const r = 19;
  const c = 2 * Math.PI * r;
  return (
    <svg width={46} height={46} viewBox="0 0 46 46" className="shrink-0" role="img" aria-label={`باقٍ ${formatRemaining(remaining)} من الوردية`}>
      <circle cx="23" cy="23" r={r} fill="#fff" stroke="#DDEBF7" strokeWidth={5} />
      <circle
        cx="23" cy="23" r={r} fill="none" stroke="#1E9BE6" strokeWidth={5} strokeLinecap="round"
        strokeDasharray={`${(Math.min(100, Math.max(0, pct)) / 100) * c} ${c}`} transform="rotate(-90 23 23)"
      />
      <text x="23" y="27" textAnchor="middle" fontSize="11" fontWeight="700" fill="#1B2B3A">{formatRemaining(remaining)}</text>
    </svg>
  );
}

export default function DutyRail() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data } = useContentDutyCard();
  const inbox = useDutyChatInbox();
  const [open, setOpenState] = useState<{ id: string; name: string } | null>(null);
  const [acking, setAcking] = useState(false);
  const [ackError, setAckError] = useState(false);
  const [justAcked, setJustAcked] = useState<DutyChatMessage | null>(null);

  const conversations = inbox.data?.conversations;
  const me = data?.onDuty.find((e) => e.userId && e.userId === user?.id);
  const visible = Boolean(me);
  useEffect(() => (visible ? markDutyRailMounted() : undefined), [visible]);
  // الضغط على إشعار المتصفح وأنا في هذه الصفحة يفتح المحادثة هنا. والشريط مخفي (غير المناوب)
  // لا يستهلك الطلب، فينقله DutyChatNotifier إلى الرئيسية وتفتحه بطاقتها.
  useEffect(() => {
    if (!visible) return;
    const openPeer = (peerId: string | null) => {
      if (!peerId) return;
      const c = conversations?.find((x) => x.peer.id === peerId);
      setOpenState({ id: peerId, name: c?.peer.name ?? "" });
    };
    const onOpen = (e: Event) => openPeer(takePendingDutyChat() ?? (e as CustomEvent<string>).detail);
    dutyChatEvents.addEventListener("open", onOpen);
    return () => dutyChatEvents.removeEventListener("open", onOpen);
  }, [conversations, visible]);

  // لغير المناوب الآن لا شيء: الصفحة كما هي.
  if (!me) return null;

  const chatOn = inbox.isSuccess && Boolean(inbox.data);
  const conv = chatOn && conversations ? pickRailConversation(conversations) : null;
  const rawLast = conv?.last ?? null;
  const last = rawLast && justAcked && justAcked.id === rawLast.id ? justAcked : rawLast;
  // «استلمت» في الشريط نفسه متى كانت آخر رسالة هي التنبيه نفسه؛ وإلا تفتح المحادثة وفيها الزر.
  const inlineAck = Boolean(last && !last.mine && last.kind === "alert" && !last.ackedAt);
  // بعد «استلمت» مباشرة ينقص العدّاد محليًا حتى يصل الصندوق المحدَّث.
  const ackedLocally = Boolean(rawLast && justAcked && justAcked.id === rawLast.id && !rawLast.ackedAt);
  const alertState = Boolean(conv && (conv.pendingAcks - (ackedLocally ? 1 : 0) > 0 || inlineAck));
  const ackedPill = Boolean(last && !last.mine && last.kind === "alert" && last.ackedAt);
  // تنبيه أقدم لم يُؤكَّد وآخر رسالة غيره: الشريط يبقى برتقاليًا ويقول ذلك، والزر يفتح المحادثة.
  const olderAlert = alertState && !inlineAck;

  const openChat = () => {
    if (!conv) return;
    askDutyChatNotificationPermission();
    setOpenState({ id: conv.peer.id, name: conv.peer.name });
  };

  async function ack() {
    if (!last || acking) return;
    setAcking(true);
    setAckError(false);
    try {
      const res = await apiRequest<{ message: DutyChatMessage }>(`/api/duty-chat/messages/${last.id}/ack`, {
        method: "POST",
        body: "{}",
        silent: true,
      });
      setJustAcked(res.message);
      queryClient.invalidateQueries({ queryKey: [DUTY_CHAT_INBOX_URL, user?.id] });
    } catch {
      setAckError(true);
    } finally {
      setAcking(false);
    }
  }

  const fileLabel = last ? attachmentLabel(last.attachment) : "";
  const preview = last ? (last.body || fileLabel || "مرفق") : "";
  const previewLine = olderAlert ? (
    <>
      <b>تنبيه لم تؤكد استلامه بعد.</b> افتح المحادثة واضغط «استلمت».
    </>
  ) : (
    <>
      <b>{last?.mine ? "أنت" : conv?.peer.name.split(" ").slice(0, 2).join(" ")}:</b> {preview}
    </>
  );

  return (
    <section
      aria-label="مناوبتك الآن"
      dir="rtl"
      data-testid="duty-rail"
      data-state={alertState ? "alert" : "calm"}
      className={`sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[20px] border px-3 py-2.5 text-[#1B2B3A] transition-[background,box-shadow] sm:px-3.5 ${
        alertState
          ? "border-[#FFD58A] bg-[#FFF4E0] shadow-[0_0_0_3px_rgba(242,154,0,.18)]"
          : "border-white bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] shadow-[0_2px_10px_rgba(27,43,58,.05)]"
      }`}
    >
      <MiniRing pct={me.elapsedPct} remaining={me.remainingMin} />
      <div className="flex min-w-0 flex-[1_1_120px] flex-col leading-tight">
        <span className="text-xs text-[#55667A]">مناوبتك الآن</span>
        <strong className="truncate text-[15px]">
          <span className="hidden sm:inline">{me.name.split(" ")[0]} · </span>
          <bdi dir="ltr" className="tabular-nums">{me.start} – {me.end}</bdi>
        </strong>
      </div>
      <div className="flex gap-4 text-[13px] text-[#55667A]">
        <span>
          <b dir="ltr" className="block text-[17px] tabular-nums text-[#1B2B3A]">{me.published ?? "—"}</b>نُشر
        </span>
        {data?.waiting ? (
          <span>
            <b dir="ltr" className={`block text-[17px] tabular-nums ${data.waiting.overdue > 0 ? "text-[#BF3038]" : "text-[#1B2B3A]"}`}>{data.waiting.count}</b>ينتظر
          </span>
        ) : null}
      </div>
      <Link href={ROOM} className="hidden whitespace-nowrap text-[13px] font-semibold text-[#0B6FA8] hover:underline sm:inline">
        غرفة المناوبة ‹
      </Link>

      {conv && last ? (
        <div
          className={`flex min-w-0 basis-full items-center gap-2.5 rounded-[14px] bg-white px-3 py-2 text-sm ${alertState ? "border-[1.5px] border-[#F29A00]" : ""}`}
        >
          <button
            type="button"
            onClick={openChat}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
            aria-label={`افتح المحادثة مع ${conv.peer.name}`}
          >
            {alertState ? (
              <>
                <span className="h-2.5 w-2.5 shrink-0 animate-[dutyPulse_1.4s_infinite] rounded-full bg-[#F29A00] motion-reduce:animate-none" aria-hidden="true" />
                <span className="shrink-0 rounded-full bg-[#F29A00] px-2.5 py-0.5 text-xs font-bold text-white">تنبيه</span>
              </>
            ) : (
              <span aria-hidden="true" className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#E6F4FD] text-[13px] font-bold text-[#0B6FA8]">
                {conv.peer.initial}
              </span>
            )}
            <span className="line-clamp-2 min-w-0 flex-1 sm:truncate">{previewLine}</span>
          </button>
          {conv.unread > 0 && !alertState ? (
            <span dir="ltr" className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#1E9BE6] px-1.5 text-xs font-bold text-white">{conv.unread}</span>
          ) : null}
          {inlineAck ? (
            <button
              type="button"
              onClick={ack}
              disabled={acking}
              data-testid="duty-rail-ack"
              className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-[#F29A00] px-4 text-sm font-bold text-white disabled:opacity-70"
            >
              {ackError ? "أعد المحاولة" : "استلمت"}
            </button>
          ) : ackedPill && !olderAlert && last.ackedAt ? (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#E3F6EC] px-3 py-1 text-[13px] font-semibold text-[#13734E]">
              استلمت <bdi dir="ltr">{chatTime(last.ackedAt)}</bdi> <CheckIcon />
            </span>
          ) : (
            <button
              type="button"
              onClick={openChat}
              className="shrink-0 whitespace-nowrap rounded-full bg-[#E6F4FD] px-3 py-1.5 text-[13px] font-semibold text-[#0B6FA8]"
            >
              {olderAlert ? "افتح" : alertState || conv.unread > 0 ? "ردّ" : "افتح"}
            </button>
          )}
        </div>
      ) : null}

      {open ? <DutyChatPanel peerId={open.id} peerName={open.name} subtitle={null} onClose={() => setOpenState(null)} /> : null}
      <style>{"@keyframes dutyPulse{0%{box-shadow:0 0 0 0 rgba(242,154,0,.6)}100%{box-shadow:0 0 0 10px rgba(242,154,0,0)}}"}</style>
    </section>
  );
}
