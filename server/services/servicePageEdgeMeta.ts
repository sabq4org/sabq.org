/**
 * ميتا صفحة الخدمة لقشرة SPA، بنفس عقد مقالات الحافة:
 * العنوان والوصف والصورة والمخطط، ومتن مخفي يُستبدل عند إقلاع الواجهة.
 */
import { presentGuide } from "@shared/servicePages/guides";
import { getPublicPage } from "./mawaeedService";
import { SERVICE_PAGE_ROBOTS, servicePageById } from "@shared/servicePages/catalog";
import { presentServicePage } from "@shared/servicePages/present";
import { renderServiceSemanticHtml, renderGuideSemanticHtml } from "@shared/servicePages/semanticHtml";

const HIDDEN =
  "position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;";

export async function buildServicePageEdgeMeta(id: string): Promise<Record<string, unknown> | null> {
  const spec = servicePageById(id);
  const guide = presentGuide(id);
  if (!spec && !guide) return null;
  const view = spec ? await getPublicPage(spec.source.seriesSlug, null) : null;
  const model = guide ?? (view ? presentServicePage(id, view) : null);
  if (!model) {
    return {
      title: "الصفحة غير موجودة | سبق",
      description: "",
      canonical: "",
      robots: "noindex, nofollow",
      status: 404,
    };
  }
  return {
    title: model.title,
    description: model.description,
    image: model.ogImage,
    imageWidth: 1200,
    imageHeight: 630,
    canonical: model.canonical,
    robots: SERVICE_PAGE_ROBOTS,
    type: "website",
    locale: "ar_SA",
    siteName: "سبق",
    modifiedTime: model.dateModified,
    jsonLd: model.jsonLd,
    semanticHtml: `<section style="${HIDDEN}" aria-hidden="true">${"guide" in model ? renderGuideSemanticHtml(model) : renderServiceSemanticHtml(model)}</section>`,
  };
}
