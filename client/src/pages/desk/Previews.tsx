// معاينة المادة المختارة وأفعالها في مكتب الويب: تغريدة، مقال رأي، خبر مراسل، طلب تعديل.
// كل فعل يمر بالمسار نفسه في تطبيق الديسك (‎/api/desk/*‎) وصلاحياته وسجله.

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import DOMPurify from "isomorphic-dompurify";
import type { StaffCapabilities } from "@shared/staffApp";
import { EDIT_REQUEST_FIELD_LABELS, type EditRequestField } from "@shared/articleEditRequests";
import {
  deskGet,
  deskSend,
  errorText,
  type DeskEditRequestDetail,
  type DeskOpinionContent,
  type DeskOpinionDetail,
  type DeskSocialDetail,
  type StaffNewsPreview,
  type StaffOpinionPrepJob,
} from "./deskApi";
import { clock, fromLocalInput, toLocalInput, when } from "./deskFormat";

export type PreviewKind = "social" | "opinion" | "news" | "edit";

/** بعد أي قرار تتحدث كل استعلامات المكتب (القوائم والعدادات والغرفة) معًا. */
function useAfterAction() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["desk"] });
}

function Html({ html }: { html: string }) {
  const safe = DOMPurify.sanitize(html || "", { USE_PROFILES: { html: true } });
  return <div className="dsk-prose" dangerouslySetInnerHTML={{ __html: safe }} />;
}

function Status({ error, ok }: { error: string | null; ok: string | null }) {
  if (error) return <div className="dsk-err" role="alert">{error}</div>;
  if (ok) return <div className="dsk-ok" role="status">{ok}</div>;
  return null;
}

function Loading() {
  return <div className="dsk-empty">جارٍ التحميل…</div>;
}

/** صندوق نص بزر تأكيد (سبب الرفض، ملاحظة الإرجاع). */
function NoteBox({
  label,
  placeholder,
  confirm,
  danger,
  busy,
  minLength = 0,
  onCancel,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  confirm: string;
  danger?: boolean;
  busy: boolean;
  minLength?: number;
  onCancel: () => void;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ fontSize: 13, color: "var(--ink2)" }}>
        {label}
        <textarea className="dsk-textarea" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} autoFocus />
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          className={`dsk-btn sm ${danger ? "danger" : "pri"}`}
          disabled={busy || text.trim().length < minLength}
          onClick={() => onSubmit(text.trim())}
        >
          {confirm}
        </button>
        <button type="button" className="dsk-btn sm ghost" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  );
}

function PublishConfirm({
  prompt,
  warning,
  confirm = "تأكيد النشر",
  busy,
  onCancel,
  onConfirm,
}: {
  prompt: string;
  warning?: string | null;
  confirm?: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="dsk-confirm" role="region" aria-label={prompt}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 200px" }}>
        <strong style={{ fontSize: 14 }}>{prompt}</strong>
        {warning && <span style={{ fontSize: 13, color: "var(--amber)" }}>{warning}</span>}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="dsk-btn sm pri" disabled={busy} onClick={onConfirm} autoFocus>
          {confirm} <span className="dsk-kbd">P</span>
        </button>
        <button type="button" className="dsk-btn sm ghost" disabled={busy} onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  );
}

const SCHEDULE_PRESETS: Array<[string, number]> = [
  ["+15 د", 15],
  ["+30 د", 30],
  ["+1 س", 60],
  ["+2 س", 120],
];

function nextFreeSlotIso(scheduledTimes: string[]): string {
  const taken = scheduledTimes.map((t) => Date.parse(t)).filter(Number.isFinite);
  const now = Date.now();
  const base = Math.ceil((now + 10 * 60_000) / (15 * 60_000)) * (15 * 60_000);
  for (let i = 0; i < 96; i++) {
    const candidate = base + i * 15 * 60_000;
    const clash = taken.some((t) => Math.abs(t - candidate) < 10 * 60_000);
    if (!clash) return new Date(candidate).toISOString();
  }
  return new Date(base).toISOString();
}

function ScheduleBox({
  initial,
  busy,
  confirm = "جدول",
  scheduledTimes = [],
  onCancel,
  onSubmit,
}: {
  initial: string | null;
  busy: boolean;
  confirm?: string;
  scheduledTimes?: string[];
  onCancel: () => void;
  onSubmit: (iso: string) => void;
}) {
  const [value, setValue] = useState(toLocalInput(initial));
  const iso = fromLocalInput(value);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const conflictIso = iso
    ? scheduledTimes.find((t) => {
        const diff = Math.abs(Date.parse(t) - Date.parse(iso));
        return Number.isFinite(diff) && diff < 10 * 60_000;
      }) ?? null
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {SCHEDULE_PRESETS.map(([label, mins]) => (
          <button
            key={label}
            type="button"
            className="dsk-chip"
            style={{ minHeight: 30, fontSize: 13 }}
            onClick={() => setValue(toLocalInput(new Date(Date.now() + mins * 60_000).toISOString()))}
          >
            {label}
          </button>
        ))}
        {scheduledTimes.length > 0 && (
          <button
            type="button"
            className="dsk-chip"
            style={{ minHeight: 30, fontSize: 13 }}
            onClick={() => setValue(toLocalInput(nextFreeSlotIso(scheduledTimes)))}
          >
            أقرب خانة فاضية
          </button>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <input
          type="datetime-local"
          className="dsk-input mono"
          style={{ maxWidth: 240 }}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="موعد الجدولة"
        />
        <button type="button" className="dsk-btn sm pri" disabled={busy || !iso} onClick={() => iso && onSubmit(iso)}>
          {confirm}
        </button>
        <button type="button" className="dsk-btn sm ghost" onClick={onCancel}>إلغاء</button>
      </div>
      {conflictIso && (
        <span className="dsk-pill amber" style={{ alignSelf: "flex-start" }}>
          قريب من تغريدة مجدولة الساعة {clock(conflictIso)}
        </span>
      )}
    </div>
  );
}

function useAction(onDone: (message: string) => void) {
  const after = useAfterAction();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: async (fn: () => Promise<string>) => fn(),
    onMutate: () => {
      setError(null);
      setOk(null);
    },
    onSuccess: (message) => {
      setOk(message);
      after();
      onDone(message);
    },
    onError: (e) => setError(errorText(e)),
  });
  return { run: (fn: () => Promise<string>) => m.mutate(fn), busy: m.isPending, error, ok, setError };
}

// ── التغريدة ────────────────────────────────────────────────────────

export function SocialPreview({
  id,
  caps,
  scheduledTimes = [],
  onDone,
}: {
  id: string;
  caps: StaffCapabilities;
  scheduledTimes?: string[];
  onDone: (message: string) => void;
}) {
  const q = useQuery({ queryKey: ["desk", "social", id], queryFn: () => deskGet<DeskSocialDetail>(`/social/${id}`) });
  const [mode, setMode] = useState<"none" | "confirm-publish" | "schedule" | "reject">("none");
  const act = useAction(onDone);
  useEffect(() => setMode("none"), [id]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <div className="dsk-err">{errorText(q.error, "تعذر جلب المقترح")}</div>;
  const { post, preview, author, agency, article } = q.data;
  const pending = post.status === "draft";
  const who = agency?.name ?? author?.name ?? "—";

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span className="dsk-pill blue">مقترح تغريدة</span>
        <span className="dsk-tag">{who} · {when(post.createdAt)}</span>
        <span className="dsk-tag mono ltr" style={{ color: preview.valid ? "var(--ink3)" : "var(--red)" }}>
          {preview.weightedLength}/{preview.maxLength}
        </span>
      </div>
      <div style={{ fontSize: 18, lineHeight: 1.9, whiteSpace: "pre-wrap" }}>{preview.composedText}</div>
      {preview.imageUrl && (
        <img src={preview.imageUrl} alt="" style={{ maxWidth: "100%", borderRadius: 16, maxHeight: 320, objectFit: "cover" }} />
      )}
      {article && (
        <span style={{ fontSize: 13, color: "var(--ink2)" }}>
          الخبر: {article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title ?? "فتح"}</a> : article.title}
        </span>
      )}
      {post.status === "scheduled" && <span className="dsk-pill green">مجدولة {clock(post.scheduledAt)}</span>}
      {post.status === "published" && post.externalPostUrl && (
        <a href={post.externalPostUrl} target="_blank" rel="noreferrer">فتح التغريدة المنشورة</a>
      )}
      <Status error={act.error} ok={act.ok} />
      {pending && mode === "none" && (
        <div className="dsk-actions">
          {caps.canSocial.publish && (
            <button
              type="button"
              className="dsk-btn pri"
              disabled={act.busy || !preview.valid}
              onClick={() => setMode("confirm-publish")}
            >
              انشر الآن <span className="dsk-kbd">P</span>
            </button>
          )}
          {caps.canSocial.schedule && (
            <button type="button" className="dsk-btn" disabled={act.busy} onClick={() => setMode("schedule")}>
              جدول <span className="dsk-kbd">S</span>
            </button>
          )}
          {caps.canSocial.reject && (
            <button type="button" className="dsk-btn danger" disabled={act.busy} onClick={() => setMode("reject")}>
              ارفض <span className="dsk-kbd">R</span>
            </button>
          )}
        </div>
      )}
      {mode === "confirm-publish" && (
        <PublishConfirm
          prompt="تأكيد نشر التغريدة الآن؟"
          busy={act.busy}
          onCancel={() => setMode("none")}
          onConfirm={() => act.run(async () => (await deskSend("POST", `/social/${id}/publish`, {}), "أُرسلت للنشر"))}
        />
      )}
      {mode === "schedule" && (
        <ScheduleBox
          initial={null}
          busy={act.busy}
          scheduledTimes={scheduledTimes}
          onCancel={() => setMode("none")}
          onSubmit={(iso) => act.run(async () => (await deskSend("POST", `/social/${id}/schedule`, { scheduledAt: iso }), `جُدولت ${clock(iso)}`))}
        />
      )}
      {mode === "reject" && (
        <NoteBox
          label="سبب الرفض (يصل لصاحب المقترح، اختياري)"
          placeholder="مثال: الخبر نُشر في تغريدة سابقة"
          confirm="ارفض المقترح"
          danger
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(reason) => act.run(async () => (await deskSend("POST", `/social/${id}/reject`, { reason: reason || null }), "رُفض المقترح"))}
        />
      )}
      {(post.status === "scheduled" || post.status === "canceled") && caps.canSocial.schedule && (
        <div className="dsk-actions">
          <button
            type="button"
            className="dsk-btn ghost"
            disabled={act.busy}
            onClick={() => act.run(async () => (await deskSend("POST", `/social/${id}/return-to-draft`, {}), "أُعيدت إلى الانتظار"))}
          >
            أعدها إلى الانتظار
          </button>
        </div>
      )}
    </>
  );
}

// ── مقال الرأي ──────────────────────────────────────────────────────

const OPINION_STATUS_LABEL: Record<string, string> = {
  new_draft: "مسودة جديدة",
  in_prep: "قيد التجهيز",
  scheduled: "مجدول",
  published: "منشور",
};

function PrepProgress({ id, onFinish }: { id: string; onFinish: () => void }) {
  const q = useQuery({
    queryKey: ["desk", "opinion-prep", id],
    queryFn: () => deskGet<{ job: StaffOpinionPrepJob }>(`/opinion/${id}/prepare`),
    refetchInterval: (query) => (query.state.data?.job.status === "running" ? 2500 : false),
    retry: false,
  });
  const job = q.data?.job;
  useEffect(() => {
    if (job && job.status !== "running") onFinish();
  }, [job?.status]);
  if (!job) return null;
  if (job.status === "running") {
    return <div className="dsk-ok" role="status">يجهّز «مجهّز الرأي» المقال الآن: {job.stepLabel ?? "…"}</div>;
  }
  if (job.status === "failed") return <div className="dsk-err">تعذّر التجهيز: {job.message ?? job.stepLabel ?? ""}</div>;
  return (
    <div className="dsk-ok" role="status">
      جُهّز وجُدول {clock(job.scheduledAt)}
      {job.titleChanged ? " · عُدّل العنوان" : ""}
      {job.contentFixes ? ` · ${job.contentFixes} تصحيح` : ""}
      {job.image === "generated" ? " · صورة جديدة" : ""}
    </div>
  );
}

export function OpinionPreview({ id, caps, onDone }: { id: string; caps: StaffCapabilities; onDone: (message: string) => void }) {
  const detail = useQuery({ queryKey: ["desk", "opinion", id], queryFn: () => deskGet<DeskOpinionDetail>(`/opinion/${id}`) });
  const content = useQuery({
    queryKey: ["desk", "opinion-content", id],
    queryFn: () => deskGet<DeskOpinionContent>(`/opinion/${id}/content`),
  });
  const [mode, setMode] = useState<"none" | "confirm-publish" | "schedule" | "return" | "title" | "prep">("none");
  const [title, setTitle] = useState("");
  const act = useAction(onDone);
  const after = useAfterAction();
  useEffect(() => setMode("none"), [id]);

  if (detail.isLoading) return <Loading />;
  if (detail.isError || !detail.data) return <div className="dsk-err">{errorText(detail.error, "تعذر جلب المقال")}</div>;
  const { item, nextSlot } = detail.data;
  const art = item.article;
  if (!art) return <div className="dsk-empty">لا مقال في هذه الخانة بعد.</div>;
  const op = caps.canOpinion;
  const open = art.status === "new_draft" || art.status === "in_prep";

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span className="dsk-pill amber">{OPINION_STATUS_LABEL[art.status] ?? art.status}</span>
        <span className="dsk-tag">{item.writer.name} · {when(art.submittedAt)}</span>
        {art.titleEdited && <span className="dsk-pill">عُدّل العنوان</span>}
        {nextSlot && open && <span className="dsk-tag">خانته القادمة {when(nextSlot)}</span>}
      </div>
      {mode === "title" ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input className="dsk-input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="عنوان المقال" />
          <button
            type="button"
            className="dsk-btn sm pri"
            disabled={act.busy || title.trim().length < 3}
            onClick={() => act.run(async () => (await deskSend("PATCH", `/opinion/${id}/title`, { title }), "حُفظ العنوان"))}
          >
            احفظ
          </button>
          <button type="button" className="dsk-btn sm ghost" onClick={() => setMode("none")}>إلغاء</button>
        </div>
      ) : (
        <h2 style={{ margin: 0, fontSize: 24, lineHeight: 1.6 }}>
          {art.title}
          {op.schedule && open && (
            <button
              type="button"
              className="dsk-btn sm ghost"
              style={{ marginInlineStart: 10, verticalAlign: "middle" }}
              onClick={() => {
                setTitle(art.title);
                setMode("title");
              }}
            >
              عدّل العنوان
            </button>
          )}
        </h2>
      )}
      {content.data?.reviewNotes && <div className="dsk-pill amber" style={{ whiteSpace: "normal" }}>ملاحظة سابقة: {content.data.reviewNotes}</div>}
      {content.data?.imageUrl && (
        <img src={content.data.imageUrl} alt="" style={{ maxWidth: "100%", borderRadius: 16, maxHeight: 300, objectFit: "cover" }} />
      )}
      {content.isLoading ? <Loading /> : content.data ? <Html html={content.data.content} /> : null}
      {mode === "prep" && <PrepProgress id={id} onFinish={after} />}
      <Status error={act.error} ok={act.ok} />
      {open && mode === "none" && (
        <div className="dsk-actions">
          {op.schedule && (
            <button
              type="button"
              className="dsk-btn pri"
              disabled={act.busy}
              title="تدقيق، موجز وسيو، صورة، ثم جدولة في خانة الكاتب"
              onClick={() =>
                act.run(async () => {
                  await deskSend("POST", `/opinion/${id}/prepare`, {});
                  setMode("prep");
                  return "بدأ التجهيز";
                })
              }
            >
              جهّز وجدول
            </button>
          )}
          {op.schedule && (
            <button type="button" className="dsk-btn" disabled={act.busy} onClick={() => setMode("schedule")}>
              جدول <span className="dsk-kbd">S</span>
            </button>
          )}
          {op.publish && (
            <button
              type="button"
              className="dsk-btn"
              disabled={act.busy}
              onClick={() => setMode("confirm-publish")}
            >
              انشر الآن <span className="dsk-kbd">P</span>
            </button>
          )}
          {op.returnToWriter && (
            <button type="button" className="dsk-btn danger" disabled={act.busy} onClick={() => setMode("return")}>
              أعده للكاتب <span className="dsk-kbd">R</span>
            </button>
          )}
        </div>
      )}
      {mode === "confirm-publish" && (
        <PublishConfirm
          prompt="تأكيد نشر مقال الرأي الآن؟"
          busy={act.busy}
          onCancel={() => setMode("none")}
          onConfirm={() => act.run(async () => (await deskSend("POST", `/opinion/${id}/publish`, {}), "نُشر المقال"))}
        />
      )}
      {mode === "schedule" && (
        <ScheduleBox
          initial={nextSlot}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(iso) => act.run(async () => (await deskSend("POST", `/opinion/${id}/schedule`, { scheduledAt: iso }), `جُدول ${clock(iso)}`))}
        />
      )}
      {mode === "return" && (
        <NoteBox
          label="ملاحظتك للكاتب"
          placeholder="ما الذي يحتاج تعديلًا قبل النشر؟"
          confirm="أعده للكاتب"
          danger
          minLength={3}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(note) => act.run(async () => (await deskSend("POST", `/opinion/${id}/return-to-writer`, { note }), "أُعيد إلى الكاتب"))}
        />
      )}
      {content.data?.publicUrl && <a href={content.data.publicUrl} target="_blank" rel="noreferrer">فتح المقال المنشور</a>}
    </>
  );
}

// ── خبر المراسل ─────────────────────────────────────────────────────

export function NewsPreview({ id, onDone }: { id: string; onDone: (message: string) => void }) {
  const q = useQuery({
    queryKey: ["desk", "news-item", id],
    queryFn: () => deskGet<{ article: StaffNewsPreview }>(`/news/${id}`),
  });
  const [mode, setMode] = useState<"none" | "confirm-publish" | "schedule" | "return">("none");
  const act = useAction(onDone);
  useEffect(() => setMode("none"), [id]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <div className="dsk-err">{errorText(q.error, "تعذر جلب الخبر")}</div>;
  const a = q.data.article;
  const expectedUpdatedAt = a.updatedAt ?? undefined;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span className="dsk-pill amber">خبر بانتظار القرار</span>
        {a.isBreaking && <span className="dsk-pill red">عاجل</span>}
        <span className="dsk-tag">{a.reporterName ?? "—"} · {when(a.submittedAt)}</span>
        {a.category && <span className="dsk-tag">{a.category.name}</span>}
        {a.summaryReady && a.seoReady && <span className="dsk-pill green">الموجز والسيو جاهزان</span>}
      </div>
      {a.lockedBy && <div className="dsk-pill amber" style={{ whiteSpace: "normal" }}>يحرره الآن: {a.lockedBy}</div>}
      <h2 style={{ margin: 0, fontSize: 24, lineHeight: 1.6 }}>{a.title}</h2>
      {a.subtitle && <p style={{ margin: 0, color: "var(--ink2)", fontSize: 16 }}>{a.subtitle}</p>}
      {a.imageUrl && <img src={a.imageUrl} alt="" style={{ maxWidth: "100%", borderRadius: 16, maxHeight: 320, objectFit: "cover" }} />}
      <Html html={a.content} />
      <Status error={act.error} ok={act.ok} />
      {mode === "none" && (
        <div className="dsk-actions">
          <button
            type="button"
            className="dsk-btn pri"
            disabled={act.busy}
            onClick={() => setMode("confirm-publish")}
          >
            انشر <span className="dsk-kbd">P</span>
          </button>
          <button type="button" className="dsk-btn" disabled={act.busy} onClick={() => setMode("schedule")}>
            جدول <span className="dsk-kbd">S</span>
          </button>
          <button type="button" className="dsk-btn danger" disabled={act.busy} onClick={() => setMode("return")}>
            أعده للمراسل <span className="dsk-kbd">R</span>
          </button>
          <a className="dsk-btn ghost" href={a.webEditUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
            حرّر في المحرر
          </a>
        </div>
      )}
      {mode === "confirm-publish" && (
        <PublishConfirm
          prompt="تأكيد نشر الخبر الآن؟"
          warning={a.lockedBy ? `تنبيه: يحرره الآن ${a.lockedBy}. تأكد قبل النشر.` : null}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onConfirm={() => act.run(async () => (await deskSend("POST", `/news/${id}/publish`, { expectedUpdatedAt }), "نُشر الخبر"))}
        />
      )}
      {mode === "schedule" && (
        <ScheduleBox
          initial={null}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(iso) =>
            act.run(async () => (await deskSend("POST", `/news/${id}/schedule`, { scheduledAt: iso, expectedUpdatedAt }), `جُدول ${clock(iso)}`))
          }
        />
      )}
      {mode === "return" && (
        <NoteBox
          label="ملاحظتك للمراسل"
          placeholder="ما الذي ينقص الخبر؟"
          confirm="أعده للمراسل"
          danger
          minLength={3}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(note) => act.run(async () => (await deskSend("POST", `/news/${id}/return`, { note }), "أُعيد إلى المراسل"))}
        />
      )}
    </>
  );
}

// ── طلب التعديل ─────────────────────────────────────────────────────

/** فرق كلمات بسيط بين النص القديم والمقترح (حذف/إضافة) للعرض فقط. */
function wordDiff(before: string, after: string): Array<{ t: string; k: "same" | "del" | "ins" }> {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const n = a.length;
  const m = b.length;
  if (n * m > 250_000) return [{ t: before, k: "del" }, { t: " ", k: "same" }, { t: after, k: "ins" }];
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ t: string; k: "same" | "del" | "ins" }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ t: a[i], k: "same" });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: a[i++], k: "del" });
    else out.push({ t: b[j++], k: "ins" });
  }
  while (i < n) out.push({ t: a[i++], k: "del" });
  while (j < m) out.push({ t: b[j++], k: "ins" });
  return out;
}

function Diff({ before, after }: { before: string; after: string }) {
  return (
    <p style={{ margin: 0, fontSize: 15, lineHeight: 2 }}>
      {wordDiff(before, after).map((p, i) =>
        p.k === "del" ? <del key={i}>{p.t}</del> : p.k === "ins" ? <ins key={i}>{p.t}</ins> : <span key={i}>{p.t}</span>,
      )}
    </p>
  );
}

export function EditRequestPreview({ id, onDone }: { id: string; onDone: (message: string) => void }) {
  const q = useQuery({
    queryKey: ["desk", "edit-request", id],
    queryFn: () => deskGet<DeskEditRequestDetail>(`/news/edit-requests/${id}`),
  });
  const [picked, setPicked] = useState<EditRequestField[] | null>(null);
  const [updateLine, setUpdateLine] = useState("");
  const [mode, setMode] = useState<"none" | "reject">("none");
  const act = useAction(onDone);
  useEffect(() => {
    setMode("none");
    setPicked(null);
    setUpdateLine("");
  }, [id]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <div className="dsk-err">{errorText(q.error, "تعذر جلب طلب التعديل")}</div>;
  const { request, article, fields, contentEdits } = q.data;
  const chosen = picked ?? fields;
  const p = request.proposed;
  const pending = request.status === "pending";
  const toggle = (f: EditRequestField) =>
    setPicked((cur) => {
      const base = cur ?? fields;
      return base.includes(f) ? base.filter((x) => x !== f) : [...base, f];
    });

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span className="dsk-pill blue">طلب تعديل</span>
        {request.urgent && <span className="dsk-pill red">مستعجل</span>}
        <span className="dsk-tag">{request.requesterName} · {when(request.createdAt)}</span>
      </div>
      <h2 style={{ margin: 0, fontSize: 22, lineHeight: 1.6 }}>{article.title}</h2>
      {request.note && <div style={{ fontSize: 14, color: "var(--ink2)" }}>ملاحظة المراسل: {request.note}</div>}

      {fields.includes("title") && p.title !== undefined && (
        <section>
          <h3 style={{ fontSize: 13, color: "var(--ink3)", margin: "0 0 6px" }}>العنوان</h3>
          <Diff before={article.title} after={p.title} />
        </section>
      )}
      {fields.includes("subtitle") && p.subtitle !== undefined && (
        <section>
          <h3 style={{ fontSize: 13, color: "var(--ink3)", margin: "0 0 6px" }}>العنوان الفرعي</h3>
          <Diff before={article.subtitle ?? ""} after={p.subtitle} />
        </section>
      )}
      {fields.includes("content") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ fontSize: 13, color: "var(--ink3)", margin: 0 }}>النص</h3>
          {contentEdits.map((e, i) => (
            <div key={i} style={{ borderInlineStart: "3px solid var(--line2)", paddingInlineStart: 12 }}>
              <Diff before={e.before} after={e.after} />
              {!e.found && <span className="dsk-pill amber">تغيّرت الفقرة في الخبر بعد الطلب</span>}
            </div>
          ))}
          {p.appendParagraph && (
            <p style={{ margin: 0 }}>
              <ins>{p.appendParagraph}</ins>
            </p>
          )}
        </section>
      )}
      {fields.includes("imageUrl") && p.imageUrl && (
        <section>
          <h3 style={{ fontSize: 13, color: "var(--ink3)", margin: "0 0 6px" }}>الصورة الجديدة</h3>
          <img src={p.imageUrl} alt={p.imageAlt ?? ""} style={{ maxWidth: "100%", borderRadius: 14, maxHeight: 260 }} />
        </section>
      )}
      {fields.includes("albumImages") && (p.albumAdd?.length ?? 0) > 0 && (
        <section style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {p.albumAdd!.map((u) => (
            <img key={u} src={u} alt="" style={{ width: 110, height: 80, objectFit: "cover", borderRadius: 10 }} />
          ))}
        </section>
      )}

      <Status error={act.error} ok={act.ok} />
      {pending && mode === "none" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          {fields.length > 1 && (
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", gap: 14, flexWrap: "wrap" }}>
              <legend style={{ fontSize: 13, color: "var(--ink3)", marginBottom: 6 }}>اعتمد من الطلب</legend>
              {fields.map((f) => (
                <label key={f} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14 }}>
                  <input type="checkbox" checked={chosen.includes(f)} onChange={() => toggle(f)} />
                  {EDIT_REQUEST_FIELD_LABELS[f]}
                </label>
              ))}
            </fieldset>
          )}
          {article.status === "published" && (
            <label style={{ fontSize: 13, color: "var(--ink2)" }}>
              سطر «تحديث» على الخبر (اختياري)
              <input className="dsk-input" value={updateLine} onChange={(e) => setUpdateLine(e.target.value)} />
            </label>
          )}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="dsk-btn pri"
              disabled={act.busy || chosen.length === 0}
              onClick={() =>
                act.run(async () => {
                  await deskSend("POST", `/news/edit-requests/${id}/approve`, {
                    fields: chosen,
                    ...(updateLine.trim() ? { updateLine: updateLine.trim() } : {}),
                  });
                  return "اعتُمد التعديل";
                })
              }
            >
              اعتمد التعديل
            </button>
            <button type="button" className="dsk-btn danger" disabled={act.busy} onClick={() => setMode("reject")}>
              ارفض <span className="dsk-kbd">R</span>
            </button>
          </div>
        </div>
      )}
      {mode === "reject" && (
        <NoteBox
          label="سبب الرفض (يصل للمراسل)"
          placeholder="لماذا لا يُعتمد التعديل؟"
          confirm="ارفض الطلب"
          danger
          minLength={3}
          busy={act.busy}
          onCancel={() => setMode("none")}
          onSubmit={(reason) => act.run(async () => (await deskSend("POST", `/news/edit-requests/${id}/reject`, { reason }), "رُفض الطلب"))}
        />
      )}
    </>
  );
}

export function PreviewPane({
  kind,
  id,
  caps,
  scheduledTimes,
  onDone,
}: {
  kind: PreviewKind | null;
  id: string | null;
  caps: StaffCapabilities;
  scheduledTimes?: string[];
  onDone: (message: string) => void;
}) {
  if (!kind || !id) return <div className="dsk-empty">اختر مادة من القائمة لتراها هنا.</div>;
  if (kind === "social") return <SocialPreview key={id} id={id} caps={caps} scheduledTimes={scheduledTimes} onDone={onDone} />;
  if (kind === "opinion") return <OpinionPreview key={id} id={id} caps={caps} onDone={onDone} />;
  if (kind === "news") return <NewsPreview key={id} id={id} onDone={onDone} />;
  return <EditRequestPreview key={id} id={id} onDone={onDone} />;
}
