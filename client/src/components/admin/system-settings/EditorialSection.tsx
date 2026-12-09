import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useEditorUiFlags } from "@/hooks/useEditorUiFlags";
import type { PublishFirstFlags } from "@shared/publishFirst";
import { ICONS, Icon, Pill, Section, Switch, useMatches, useSettingsPage, useUndoToast } from "./primitives";

const FLAGS_QUERY = ["/api/admin/publish-first/flags"];
const KW_ED = "محرر الاخبار الجديد حبر article_editor_v2";
const KW_VAL = "النشر اولا تحقق وقت الرفع العنوان الفرعي التصنيفات publish_first_validation";
const KW_REV = "النشر اولا سجل مراجعات ما بعد النشر publish_first_revision_history";
const KW_TECH = "تفاصيل تقنية";

function EditorRow() {
  const { editorV2, setEditorV2, saving } = useEditorUiFlags();
  const { confirm } = useSettingsPage();
  const undoToast = useUndoToast();
  const { toast } = useToast();
  if (!useMatches(KW_ED)) return null;
  const set = async (next: boolean) => {
    try {
      await setEditorV2(next);
      undoToast(next ? "شُغّل المحرر الجديد" : "رجع المحرر السابق لكل المحررين", () => {
        void setEditorV2(!next);
      });
    } catch (e) {
      toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };
  return (
    <div className="ss-row" id="ss-editor">
      <Icon bg="#E6F4FD" fg="#1E9BE6">{ICONS.editor}</Icon>
      <div className="ss-t">
        <b>محرر الأخبار الجديد مع «حِبر»</b>
        <small>الإطفاء يعيد المحرر السابق لكل المحررين خلال نصف دقيقة تقريبًا، حتى الصفحات المفتوحة</small>
      </div>
      <Switch
        checked={editorV2}
        busy={saving}
        label="تشغيل المحرر الجديد"
        testId="switch-editor-v2"
        onChange={(next) =>
          next
            ? set(true)
            : confirm({
                title: "إطفاء المحرر الجديد؟",
                body: "يعود المحرر السابق لكل المحررين خلال نصف دقيقة، حتى من يكتب الآن.",
                action: "إطفاء المحرر",
                onConfirm: () => set(false),
              })
        }
      />
    </div>
  );
}

const FLAG_ROWS: Array<{ key: "validation" | "revisionHistory"; kw: string; title: string; hint: string; icon: JSX.Element }> = [
  {
    key: "validation",
    kw: KW_VAL,
    title: "تحقق وقت الرفع",
    hint: "العنوان الفرعي 120 حرفًا، وقائمة التصنيفات الصالحة عند الخطأ",
    icon: ICONS.check,
  },
  {
    key: "revisionHistory",
    kw: KW_REV,
    title: "سجل مراجعات ما بعد النشر",
    hint: "يحفظ من عدّل وماذا تغيّر. الاسترجاع يبقى للمسؤول",
    icon: ICONS.history,
  },
];

function PublishFirstRows() {
  const undoToast = useUndoToast();
  const { toast } = useToast();
  const query = useQuery<{ flags: PublishFirstFlags }>({
    queryKey: FLAGS_QUERY,
    queryFn: () => apiRequest("/api/admin/publish-first/flags"),
  });
  const save = useMutation({
    mutationFn: (patch: Partial<PublishFirstFlags>) =>
      apiRequest("/api/admin/publish-first/flags", {
        method: "PUT",
        body: JSON.stringify(patch),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FLAGS_QUERY }),
  });
  const matchVal = useMatches(KW_VAL);
  const matchRev = useMatches(KW_REV);
  const flags = query.data?.flags;
  const visible = { validation: matchVal, revisionHistory: matchRev };

  return (
    <>
      {FLAG_ROWS.filter((r) => visible[r.key]).map((r) => {
        const on = flags ? flags[r.key] : true;
        return (
          <div className="ss-row" key={r.key} id={`ss-${r.key}`}>
            <Icon bg="#E8F6EF" fg="#13734E">{r.icon}</Icon>
            <div className="ss-t">
              <b>{r.title}</b>
              <small>{r.hint}</small>
            </div>
            <Switch
              checked={on}
              disabled={!flags}
              busy={save.isPending && save.variables?.[r.key] !== undefined}
              label={r.title}
              testId={`switch-publish-first-${r.key}`}
              onChange={async (next) => {
                try {
                  await save.mutateAsync({ [r.key]: next });
                  undoToast(`${r.title}: ${next ? "شُغّل" : "أُطفئ"}`, () => save.mutate({ [r.key]: !next }));
                } catch (e) {
                  toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
                }
              }}
            />
          </div>
        );
      })}
    </>
  );
}

function TechDetails() {
  if (!useMatches(KW_TECH)) return null;
  return (
    <details className="ss-row ss-tech" style={{ display: "block", padding: "12px 18px" }}>
      <summary>تفاصيل تقنية للمطوّرين</summary>
      <p className="ss-num">
        article_editor_v2 · publish_first_validation · publish_first_revision_history — a missing row means ON; changes
        apply within seconds, no redeploy.
      </p>
    </details>
  );
}

export function EditorialSection() {
  return (
    <Section
      id="editorial"
      kicker="غرفة الأخبار"
      title="التحرير والنشر"
      keywords={[KW_ED, KW_VAL, KW_REV, KW_TECH]}
      aside={<Pill tone="is-info">يُطبّق على كل المحررين خلال ثوانٍ</Pill>}
    >
      <EditorRow />
      <PublishFirstRows />
      <TechDetails />
    </Section>
  );
}
