/**
 * مفتاح «المحرر الجديد» (system_settings.article_editor_v2).
 * جلب بعد الـcommit عمدًا (لا useQuery) مثل AutoImageGenerator: اشتراكات query أثناء
 * طور الـmount في صفحة المحرر تُبكّر effect المحرر قبل اكتمال تهيئة TipTap.
 * آخر قيمة تُحفظ محليًا حتى لا تقفز الواجهة بين الشكلين عند الفتح.
 */
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { EDITOR_V2_DEFAULT, type EditorUiFlags } from "@shared/editorUiFlags";

const LOCAL_NAME = "sabq-editor-v2-last";
const POLL_MS = 20_000;

function readLocal(): boolean {
  try {
    const v = window.localStorage.getItem(LOCAL_NAME);
    if (v === "1") return true;
    if (v === "0") return false;
  } catch {
    /* التخزين المحلي غير متاح */
  }
  return EDITOR_V2_DEFAULT;
}

function writeLocal(on: boolean) {
  try {
    window.localStorage.setItem(LOCAL_NAME, on ? "1" : "0");
  } catch {
    /* تجاهل */
  }
}

export function useEditorUiFlags() {
  const [editorV2, setEditorV2State] = useState<boolean>(() => readLocal());
  const [saving, setSaving] = useState(false);

  // يُقرأ عند الفتح ثم كل 20 ثانية والصفحة ظاهرة، وعند العودة إليها؛ فيصل الرجوع للصفحات المفتوحة أيضًا.
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      apiRequest<EditorUiFlags>("/api/editor-ui/flags")
        .then((data) => {
          if (cancelled || typeof data?.editorV2 !== "boolean") return;
          setEditorV2State(data.editorV2);
          writeLocal(data.editorV2);
        })
        .catch(() => {
          /* عند تعذر القراءة تبقى آخر قيمة معروفة */
        });
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const setEditorV2 = useCallback(async (on: boolean) => {
    setSaving(true);
    try {
      const data = await apiRequest<EditorUiFlags>("/api/admin/editor-ui/flags", {
        method: "PUT",
        body: JSON.stringify({ editorV2: on }),
        headers: { "Content-Type": "application/json" },
      });
      const next = typeof data?.editorV2 === "boolean" ? data.editorV2 : on;
      setEditorV2State(next);
      writeLocal(next);
      return next;
    } finally {
      setSaving(false);
    }
  }, []);

  return { editorV2, setEditorV2, saving };
}
