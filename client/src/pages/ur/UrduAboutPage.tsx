import { Shield, Cpu, Target, Zap, Newspaper, ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { UrduLayout } from "@/components/ur/UrduLayout";
import { UrduFooter } from "@/components/ur/UrduFooter";
import { useCanonical } from "@/hooks/useCanonical";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";

const CORE_VALUES = [
  {
    title: "اولین ترجیح: ساکھ اور مصداقیت",
    description: "ہم ہر خبر اور رپورٹ میں سچائی، درستگی اور پیشہ ورانہ صحافتی معیار کے پابند ہیں۔",
    icon: Shield,
  },
  {
    title: "جدید ٹیکنالوجی اور جدت",
    description: "ہم مصنوعی ذہانت اور جدید ڈیجیٹل ذرائع کو قاری کے بہترین تجربے کے لیے بروئے کار لاتے ہیں۔",
    icon: Cpu,
  },
  {
    title: "قاری مرکز نقطہ نظر",
    description: "سادہ، تیز اور واضح اندازِ پیشکش تاکہ آپ کو اہم خبریں فوری اور آسانی سے میسر ہوں۔",
    icon: Target,
  },
  {
    title: "رفتار اور گہرائی",
    description: "بریکنگ نیوز کی تیز ترین کوریج کے ساتھ متوازن اور جامع تجزیہ۔",
    icon: Zap,
  },
] as const;

export default function UrduAboutPage() {
  useCanonical("https://sabq.org/ur/about");
  useAnalyticsPageMetadata("ہمارے بارے میں | سبق");

  return (
    <UrduLayout>
      <div className="bg-background">
        <section className="border-b bg-gradient-to-b from-primary/10 via-background to-background">
          <div className="container max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 text-center space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-xs font-medium text-primary">
              <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
              <span>سبق سمارٹ — اردو ایڈیشن</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              سبق — ذہین خبروں کا پلیٹ فارم
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              2007 سے سعودی ڈیجیٹل صحافت کا معتبر نام۔ سبق اردو ایڈیشن سعودی عرب، خلیج اور دنیا بھر کی
              اہم ترین خبریں، تجزیے اور لمحہ بہ لمحہ اپڈیٹس اردو قارئین تک مصداقیت اور رفتار کے ساتھ پہنچاتا ہے۔
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button asChild size="lg" className="gap-2">
                <Link href="/ur/news">
                  تازہ ترین خبریں پڑھیں
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/ur/moment-by-moment">لمحہ بہ لمحہ</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="container max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold">ہمارے بنیادی اصول</h2>
            <p className="text-muted-foreground text-sm sm:text-base">
              پیشہ ورانہ صحافت اور جدید ٹیکنالوجی کا امتزاج
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {CORE_VALUES.map((item) => (
              <Card key={item.title} className="border bg-card">
                <CardContent className="p-6 space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <item.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-bold">{item.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
      <UrduFooter />
    </UrduLayout>
  );
}
