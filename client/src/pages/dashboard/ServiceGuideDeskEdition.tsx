import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { EditionPreview, EditionRequest } from "@shared/servicePages/guideAdmin";
import type { DeskItem } from "@shared/servicePages/guideDesk";

const messages: Record<string, string> = {
  evidence_unconfirmed: "تعذّرت قراءة أحد الردود الأصلية. راجع الروابط وأعد الفحص لاحقًا.",
  stale_review: "تغيّر الرد أو الاعتماد منذ المعاينة. افحص الردود مجددًا.",
  stale_version: "تغيّر البند منذ فتحه. أغلق المقارنة وحدّث المكتب قبل المراجعة.",
  review_required: "راجع حالة البند ووجهة الدليل. يلزم سؤال دائم في انتظار قرار.",
  evidence_changed: "تغيّرت الردود المرتبطة. حدّث المكتب وأعد الاختيار.",
  draft_mismatch: "الإصدار السابق أو موضوع المصدر لا يطابق هذا البند.",
  unchanged: "الصياغة مطابقة للمنشور. يمكنك الإبقاء عليه مع توضيح السبب.",
  repeated_text: "احذف التكرار بين الخلاصة والخطوات ثم أعد الفحص.",
  invalid_request: "تحقّق من طول النصوص وخلوّها من الروابط والمعلومات الشخصية.",
};

type Props = {
  item: DeskItem; onClose: () => void; onApproved: () => void;
  onRetain: () => void; onReturn: () => void;
};

export function ServiceGuideDeskEdition({ item, onClose, onApproved, onRetain, onReturn }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [first, ...rest] = (item.proposal ?? "").split("\n");
  const [summary, setSummary] = useState(first);
  const [instructions, setInstructions] = useState(rest.join("\n"));
  const [selected, setSelected] = useState(() => item.signals.slice(0, 4).map(s => s.postId));
  const [preview, setPreview] = useState<EditionPreview | null>(null);
  const [error, setError] = useState("");
  const steps = instructions.split("\n").map(s => s.trim()).filter(Boolean);
  const valid = selected.length && summary.trim().length >= 20 && steps.length && steps.length <= 10 &&
    steps.every(s => s.length >= 8 && s.length <= 1200);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const request = useMutation({
    mutationFn: (body: EditionRequest) => apiRequest<EditionPreview | { ok: true }>("/api/admin/service-guides", {
      method: "POST", body: JSON.stringify(body),
    }),
    onSuccess: data => {
      if ("originals" in data) {
        setPreview(data);
        dialog.current?.scrollTo(0, 0);
      } else if (data.ok) onApproved();
    },
    onError: err => {
      setPreview(null);
      const key = Object.keys(messages).find(code => err.message?.includes(code));
      setError(key ? messages[key] : "تعذّر تأكيد العملية. حدّث المكتب للتحقق من الحالة قبل المحاولة مجددًا.");
    },
  });
  const pending = request.isPending;
  const submit = () => {
    if (!valid || pending) return;
    setError("");
    const fields = { id: item.id, version: item.version, postIds: selected, summary, steps };
    request.mutate(preview ? { ...fields, action: "approveEdition", digest: preview.digest }
      : { ...fields, action: "previewEdition" });
  };
  const existing = item.publishedCopy;
  return (
    <dialog ref={dialog} className="edition" aria-labelledby="edition-title"
      onCancel={e => { e.preventDefault(); if (!pending) onClose(); }}>
      <div className="bar">
        <span className="status s3">{preview ? "مراجعة قبل الاعتماد" : existing ? "تصحيح إجابة" : "إجابة جديدة"}</span>
        <button type="button" disabled={pending} aria-label="إغلاق المقارنة" onClick={onClose}><X /></button>
      </div>
      <h2 id="edition-title">{preview?.title ?? item.question}</h2>
      <div className="edition-columns">
        <section>
          {existing && <>
            <h3>الإجابة المنشورة</h3>
            <p>{existing.summary}</p>
            <ol>{existing.steps.map((s,i) => <li key={i}>{s}</li>)}</ol>
            {item.path?.match(/^\/services\/[a-z0-9-]+$/) &&
              <a href={item.path} target="_blank" rel="noopener noreferrer">فتح الإجابة الحالية ↗</a>}
            <small>يظل الرابط نفسه متاحًا للقراء أثناء المراجعة.</small>
          </>}
          <h3>{preview ? "النصوص الأصلية من إكس" : "الردود التي تستند إليها الإجابة"}</h3>
          {preview ? preview.originals.map(p => (
            <div className="edition-post" key={p.url}><p>{p.text}</p>
              <a href={p.url} target="_blank" rel="noopener noreferrer">فتح الرد الأصلي ↗</a>
            </div>
          )) : <>
            <small>اختر من رد واحد إلى أربعة. هذه ملخصات الراصد.</small>
            {item.signals.map(s => {
              const active = selected.includes(s.postId);
              return <label key={s.postId} className="edition-post">
                <input type="checkbox" checked={active} disabled={pending || (!active && selected.length >= 4)}
                  onChange={() => setSelected(active ? selected.filter(id => id !== s.postId) : [...selected, s.postId])} />
                <bdi dir="ltr">@{s.handle}</bdi>
                <small>{new Date(s.postedAt).toLocaleDateString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh" })}</small>
                <span>{s.summary}</span>
              </label>;
            })}
          </>}
        </section>
        <section>
          <h3>{preview ? "النسخة المطلوب اعتمادها" : "الصياغة المقترحة"}</h3>
          {preview ? <>
            <p>{preview.summary}</p>
            <ol>{preview.steps.map((s,i) => <li key={i}>{s}</li>)}</ol>
            <bdi dir="ltr">{preview.path}</bdi>
            <p>تأكد أن الردود تثبت كل خطوة وتنطبق على الحالة نفسها. الاعتماد يفعّل المصدر ويسلّم النسخة لمُعين ليتحقق منها قبل النشر.</p>
          </> : <>
            <label>الخلاصة <small>٢٠ حرفًا على الأقل</small>
              <textarea value={summary} rows={4} maxLength={1200} disabled={pending} onChange={e => setSummary(e.target.value)} />
            </label>
            <label>الخطوات <small>كل خطوة في سطر، من ١ إلى ١٠ خطوات. من ٨ إلى ١٢٠٠ حرف لكل خطوة.</small>
              <textarea value={instructions} rows={6} disabled={pending} onChange={e => setInstructions(e.target.value)} />
            </label>
            <small>يعرض الفحص نصوص الجهة الأصلية للمقارنة قبل الاعتماد.</small>
          </>}
        </section>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={pending || !valid} onClick={submit}>
          {pending ? "جارٍ التحقق…" : preview ? "اعتماد النسخة لمُعين" : "فحص الردود ومعاينة النسخة"}
        </button>
        {preview && <button type="button" className="btn" disabled={pending} onClick={() => setPreview(null)}>تعديل الصياغة</button>}
        {existing && <button type="button" className="btn" disabled={pending} onClick={onRetain}>الإبقاء على المنشور</button>}
        <button type="button" className="btn" disabled={pending} onClick={onReturn}>إعادة لمُعين</button>
      </div>
    </dialog>
  );
}
