import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { UrduLayout } from "@/components/ur/UrduLayout";
import { UrduFooter } from "@/components/ur/UrduFooter";
import { useCanonical } from "@/hooks/useCanonical";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";

const SECTIONS = [
  {
    number: "01",
    title: "ہم کون سا ڈیٹا جمع کرتے ہیں",
    body: "جب آپ سبق استعمال کرتے ہیں تو ہم بنیادی تکنیکی معلومات (جیسے براؤزر کی قسم، زبان کی ترجیح اور وزٹ کیے گئے صفحات) اور اکاؤنٹ بنانے کی صورت میں آپ کا نام اور ای میل محفوظ کرتے ہیں تاکہ سروس کو بہتر بنایا جا سکے۔",
  },
  {
    number: "02",
    title: "ڈیٹا کا استعمال",
    body: "آپ کا ڈیٹا صرف سروس فراہم کرنے، قاری کے تجربے کو بہتر بنانے، سکیورٹی یقینی بنانے اور آپ کی رضامندی سے اطلاعات بھیجنے کے لیے استعمال کیا جاتا ہے۔ ہم آپ کی ذاتی معلومات فروخت نہیں کرتے۔",
  },
  {
    number: "03",
    title: "کوکیز اور مقامی اسٹوریج",
    body: "ہم سیشن برقرار رکھنے، تھیم (روشن/تاریک) اور زبان کے انتخاب کو یاد رکھنے کے لیے ضروری کوکیز استعمال کرتے ہیں۔ آپ اپنے براؤزر کی ترتیبات سے کوکیز کو کنٹرول کر سکتے ہیں۔",
  },
  {
    number: "04",
    title: "ڈیٹا کا تحفظ اور آپ کے حقوق",
    body: "ہم سعودی عرب کے ذاتی ڈیٹا کے تحفظ کے قانون کے مطابق مناسب تکنیکی اور تنظیمی اقدامات کرتے ہیں۔ آپ اپنے اکاؤنٹ کی ترتیبات سے اپنا ڈیٹا اپڈیٹ یا حذف کرنے کی درخواست کر سکتے ہیں۔",
  },
] as const;

export default function UrduPrivacyPage() {
  useCanonical("https://sabq.org/ur/privacy");
  useAnalyticsPageMetadata("رازداری کی پالیسی | سبق");

  return (
    <UrduLayout>
      <div className="bg-background">
        <section className="border-b bg-gradient-to-b from-primary/10 via-background to-background">
          <div className="mx-auto max-w-3xl px-4 py-12 md:py-16 space-y-4">
            <p className="text-sm font-bold text-primary">سبق</p>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">رازداری کی پالیسی</h1>
            <p className="text-muted-foreground text-base leading-relaxed">
              سبق میں آپ کی رازداری ہماری اولین ترجیح ہے۔ یہ پالیسی واضح کرتی ہے کہ ہم آپ کی معلومات کیسے جمع،
              استعمال اور محفوظ کرتے ہیں۔
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/ur/terms">استعمال کی شرائط</Link>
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
