/**
 * «اسأل مُعين» في فهرس دليل الخدمات: الحالة (يفكّر / أجاب / لم يجد / بيانات شخصية / حدّ / تعذّر)
 * وبطاقة الإجابة. التصميم المعتمد في 2026-12-13 (https://claude.ai/artifact/9qb7YiCe3bbBgE6tAi8X7f).
 * الخادم: server/routes/serviceGuideAsk.ts. الخدمة مغلقة للجمهور حتى يفتحها المدير من «أسئلة الزوار».
 */
import { useCallback, useRef, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { apiUrl } from "@/lib/queryClient";
import { ASK_MIN_CHARS, type AskResult } from "@shared/servicePages/guideAsk";

export const MUEEN_IMG = "/desk-assets/mascots/jojo.webp";
/** بعدها تبقى النتائج العادية ويقول مُعين «هذه أقرب الخدمات». الخادم نفسه يتوقف بعد 12 ثانية. */
const CLIENT_TIMEOUT_MS = 13_000;

export type AskPhase =
  | { phase: "idle" }
  | { phase: "thinking"; question: string }
  | { phase: "done"; question: string; result: AskResult }
  | { phase: "limit"; question: string; message: string }
  | { phase: "failed"; question: string; message: string };

export function useAskEnabled(): boolean {
  const { data } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/service-guide/ask/status"],
    queryFn: async () => {
      const res = await fetch(apiUrl("/api/service-guide/ask/status"), { credentials: "include" });
      if (!res.ok) return { enabled: false };
      return (await res.json()) as { enabled: boolean };
    },
    staleTime: 5 * 60_000,
  });
  return data?.enabled === true;
}

export function useGuideAsk() {
  const [state, setState] = useState<AskPhase>({ phase: "idle" });
  const seq = useRef(0);

  const ask = useCallback(async (raw: string) => {
    const question = raw.replace(/\s+/g, " ").trim();
    if (question.length < ASK_MIN_CHARS) return false;
    const id = ++seq.current;
    setState({ phase: "thinking", question });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    let next: AskPhase;
    try {
      const res = await fetch(apiUrl("/api/service-guide/ask"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => ({}))) as Partial<AskResult> & { code?: string; message?: string };
      if (res.ok && (body.status === "answered" || body.status === "miss" || body.status === "personal")) {
        next = { phase: "done", question, result: body as AskResult };
      } else if (res.status === 429) {
        next = { phase: "limit", question, message: body.message || "سألت كثيرًا الآن، جرّب بعد قليل أو تصفح المواضيع تحت." };
      } else {
        next = { phase: "failed", question, message: body.message || "تعذر على مُعين الإجابة الآن، وهذه أقرب الخدمات لسؤالك." };
      }
    } catch {
      next = { phase: "failed", question, message: "تأخر مُعين في الإجابة، وهذه أقرب الخدمات لسؤالك." };
    } finally {
      window.clearTimeout(timer);
    }
    if (id === seq.current) setState(next);
    return true;
  }, []);

  const reset = useCallback(() => {
    seq.current += 1;
    setState({ phase: "idle" });
  }, []);

  return { state, ask, reset };
}

export type MueenMood = "idle" | "look" | "think" | "yay" | "tilt";

/** سطر فقاعة مُعين ومزاجه لكل حالة سؤال. */
export function askMood(state: AskPhase): { line: string; mood: MueenMood } | null {
  switch (state.phase) {
    case "idle": return null;
    case "thinking": return { line: "أبحث في الدليل", mood: "think" };
    case "limit": return { line: "سألت كثيرًا، جرّب بعد قليل", mood: "tilt" };
    case "failed": return { line: "هذه أقرب الخدمات لسؤالك ↓", mood: "tilt" };
    case "done":
      if (state.result.status === "answered") return { line: "لقيتها لك 👇", mood: "yay" };
      if (state.result.status === "personal") return { line: "لا تكتب بياناتك هنا 🙏", mood: "tilt" };
      return { line: "ما عندي هذي بعد 🙏", mood: "tilt" };
  }
}

function Feedback({ question }: { question: string }) {
  const [sent, setSent] = useState(false);
  const send = (helpful: boolean) => {
    setSent(true);
    void fetch(apiUrl("/api/service-guide/ask/feedback"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, helpful }),
    }).catch(() => undefined);
  };
  if (sent) return <span className="sga-thanks">شكرًا، وصل رأيك</span>;
  return <div className="sga-fb">
    <button type="button" onClick={() => send(true)} aria-label="أفادتني">👍 <span>أفادتني</span></button>
    <button type="button" onClick={() => send(false)} aria-label="لم تفدني">👎 <span>لا</span></button>
  </div>;
}

function Who({ note }: { note: string }) {
  return <div className="sga-who"><img src={MUEEN_IMG} alt="" width={34} height={34} /><div><b>مُعين</b><small>{note}</small></div></div>;
}

export function AskCard({ state, reviewed }: { state: AskPhase; reviewed: string }) {
  if (state.phase === "idle") return null;
  if (state.phase === "thinking") {
    return <div className="sga-skel" aria-hidden="true"><i /><i /><i /></div>;
  }
  if (state.phase === "limit" || state.phase === "failed") {
    return <div className="sga-limit" role="note"><span aria-hidden="true">⏳</span>{state.message}</div>;
  }
  const { result, question } = state;
  if (result.status === "answered") {
    return <article className="sga-answer" aria-labelledby="sga-a">
      <Who note="إجابة من دليل سبق للخدمات" />
      <p className="sga-q">سؤالك: {question}</p>
      <p className="sga-a" id="sga-a">{result.answer}
        {result.certainty && <span className={`sga-tag ${result.certainty === "confirmed" ? "is-ok" : "is-ex"}`}>{result.certainty === "confirmed" ? "مؤكد" : "متوقع"}</span>}
      </p>
      <Link href={result.source.href} className="sga-src">
        <span>{result.source.label}<small><span className="sga-urlrow"><bdi dir="ltr">sabq.org{result.source.href}</bdi> · </span>آخر مراجعة {reviewed}</small></span>
        <ChevronLeft aria-hidden="true" />
      </Link>
      <div className="sga-meta"><span>المعلومة من الجهة الرسمية عبر الدليل، وتأكد دائمًا من تطبيق الجهة.</span><Feedback question={question} /></div>
    </article>;
  }
  if (result.status === "personal") {
    return <div className="sga-miss">
      <Who note="من دليل سبق للخدمات" />
      <p>لا تكتب رقم هويتك أو جوالك أو بريدك هنا. اسأل عن الخدمة نفسها، مثل: متى ينزل حساب المواطن؟</p>
    </div>;
  }
  return <div className="sga-miss">
    <Who note="من دليل سبق للخدمات" />
    <p>لم أجد إجابة لهذا السؤال في دليل سبق بعد، ولا أريد أن أعطيك معلومة غير مؤكدة.</p>
    <span className="sga-ok">✓ وصل سؤالك لفريق الدليل</span>
  </div>;
}
