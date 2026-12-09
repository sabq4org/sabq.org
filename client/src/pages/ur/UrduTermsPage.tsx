import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { UrduLayout } from "@/components/ur/UrduLayout";
import { UrduFooter } from "@/components/ur/UrduFooter";
import { useCanonical } from "@/hooks/useCanonical";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";

const SECTIONS = [
  {
    number: "01",
    title: "شرائط کی قبولیت",
    body: "سبق ویب سائٹ اور اس کے اردو ایڈیشن کے استعمال سے آپ ان شرائط و ضوابط سے اتفاق کرتے ہیں۔ اگر آپ ان سے متفق نہیں ہیں تو براہ کرم پلیٹ فارم استعمال نہ کریں۔",
  },
  {
    number: "02",
    title: "املاکِ دانش (کاپی رائٹ)",
    body: "سبق پر شائع ہونے والا تمام مواد — بشمول خبریں، تصاویر، ڈیزائن اور لوگو — سبق کی ملکیت ہے یا لائسنس کے تحت شائع کیا جاتا ہے۔ پیشگی تحریری اجازت کے بغیر تجارتی نقل یا دوبارہ اشاعت ممنوع ہے۔",
  },
  {
    number: "03",
    title: "صارف کا طرزِ عمل اور تبصرے",
    body: "قارئین سے توقع کی جاتی ہے کہ وہ مہذب اور ذمہ دارانہ گفتگو کریں۔ توہین آمیز، غیر قانونی یا گمراہ کن مواد کو بغیر پیشگی اطلاع کے حذف کیا جا سکتا ہے۔",
  },
  {
    number: "04",
    title: "قابلِ اطلاق قانون",
    body: "یہ شرائط مملکتِ سعودی عرب کے قوانین کے تابع ہیں اور کسی بھی تنازع کی صورت میں سعودی عرب کی مجاز عدالتوں کو اختیارِ سماعت حاصل ہوگا۔",
  },
] as const;

export default function UrduTermsPage() {
  useCanonical("https://sabq.org/ur/terms");
  useAnalyticsPageMetadata("استعمال کی شرائط | سبق");

  return (
    <UrduLayout>
      <div className="bg-background">
        <section className="border-b bg-gradient-to-b from-primary/10 via-background to-background">
          <div className="mx-auto max-w-3xl px-4 py-12 md:py-16 space-y-4">
            <p className="text-sm font-bold text-primary">سبق</p>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">استعمال کی شرائط</h1>
            <p className="text-muted-foreground text-base leading-relaxed">
              سبق استعمال کرتے وقت براہ کرم ان شرائط کو غور سے پڑھیں۔ پلیٹ فارم کا مسلسل استعمال ان شرائط کی
              منظوری تصور کیا جائے گا۔
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/ur/privacy">رازداری کی پالیسی</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/contact">ہم سے رابطہ کریں</Link>
              </Button>
            </div>
          </div>
        </section>

        <article className="mx-auto max-w-3xl px-4 py-12 space-y-10">
          {SECTIONS.map((sec) => (
            <section key={sec.number} className="space-y-3">
              <div className="border-b border-border pb-3">
                <p className="text-xs font-medium tabular-nums text-muted-foreground mb-1">{sec.number}</p>
                <h2 className="text-xl md:text-2xl font-bold">{sec.title}</h2>
              </div>
              <p className="text-muted-foreground leading-relaxed">{sec.body}</p>
            </section>
          ))}
        </article>
      </div>
      <UrduFooter />
    </UrduLayout>
  );
}
