import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { buildEntityLinkRules, buildTagLinkRules, type EntityLinkRuleInput, type TagLinkRuleInput } from "@shared/entityPages";
import { listenForArticleClicks } from "./useEntityPageView";

// تمييز زيارات صفحات الكيانات القادمة من روابط المتن (لوحة «صفحات الكيانات»).
listenForArticleClicks();

/**
 * قواعد ربط أسماء الشخصيات والمدن والجهات في متن الخبر (صفحات /entity)، والوسوم المرتبة (صفحات /keyword).
 * حتى تصل القواعد يُعرض الخبر بروابط القيادة فقط، ثم تُضاف بقية الروابط.
 */
export function useEntityLinkRules() {
  const { data } = useQuery<{ rules: EntityLinkRuleInput[]; tagRules?: TagLinkRuleInput[] } | null>({
    queryKey: ["/api/entity-pages/link-rules"],
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
  });
  return useMemo(() => {
    const inputs = Array.isArray(data?.rules) ? data.rules : [];
    const tagInputs = Array.isArray(data?.tagRules) ? data.tagRules : [];
    return { rules: buildEntityLinkRules(inputs), inputs, tagRules: buildTagLinkRules(tagInputs) };
  }, [data]);
}
