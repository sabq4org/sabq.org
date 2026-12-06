import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useEditorUiFlags } from "@/hooks/useEditorUiFlags";

/** مفتاح «المحرر الجديد مع حِبر»: الإطفاء يعيد المحرر السابق لكل المحررين خلال ثوانٍ. */
export function EditorV2FlagCard() {
  const { toast } = useToast();
  const { editorV2, setEditorV2, saving } = useEditorUiFlags();
  return (
    <Card data-testid="card-editor-v2-flag">
      <CardHeader>
        <CardTitle>محرر الأخبار الجديد</CardTitle>
        <CardDescription>
          الشكل الجديد مع البوت «حِبر». الإطفاء يعيد المحرر السابق لكل المحررين خلال نصف دقيقة تقريبًا، حتى الصفحات المفتوحة، بلا إعادة نشر.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-medium">تشغيل المحرر الجديد</p>
            <p className="text-xs text-muted-foreground">article_editor_v2 في إعدادات النظام. غياب الصف يعني مفعّل.</p>
          </div>
          <Switch
            checked={editorV2}
            disabled={saving}
            onCheckedChange={async (next) => {
              try {
                await setEditorV2(next);
                toast({ title: next ? "تم تشغيل المحرر الجديد" : "رجع المحرر السابق لكل المحررين" });
              } catch (error: any) {
                toast({ title: "تعذر الحفظ", description: error?.message, variant: "destructive" });
              }
            }}
            data-testid="switch-editor-v2"
          />
        </div>
      </CardContent>
    </Card>
  );
}
