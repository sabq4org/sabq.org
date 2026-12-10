import { z } from "zod";
import { staffOpinionBoardQuerySchema, type StaffOpinionItem } from "./staffApp";

/**
 * فلاتر GET /api/internal/bot-desk/opinion/drafts للبوتات التي تفحص القائمة دورياً:
 *  - status: حالة المكتب (new_draft = أُرسلت للمراجعة وتنتظر المكتب).
 *  - since: ISO-8601؛ يبقي ما أُرسل أو عُدّل بعده (article.submittedAt = updatedAt،
 *    فالتعديل اللاحق يعيد ظهور المقال؛ البوت يمنع التكرار بمعرّف المقال).
 */
export const BOT_DESK_OPINION_STATUSES = ["new_draft", "in_prep", "scheduled", "published"] as const;

export const botDeskOpinionListQuerySchema = staffOpinionBoardQuerySchema.extend({
  status: z
    .enum(BOT_DESK_OPINION_STATUSES, { error: `status واحد من: ${BOT_DESK_OPINION_STATUSES.join(", ")}` })
    .optional(),
  since: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), "since يجب أن يكون تاريخاً بصيغة ISO-8601")
    .optional(),
});

export type BotDeskOpinionListQuery = z.infer<typeof botDeskOpinionListQuerySchema>;

export function filterBotDeskOpinionItems<T extends Pick<StaffOpinionItem, "article">>(
  items: readonly T[],
  query: Pick<BotDeskOpinionListQuery, "status" | "since">,
): T[] {
  const sinceMs = query.since ? Date.parse(query.since) : null;
  return items.filter((item) => {
    const article = item.article;
    if (!article) return false;
    if (query.status && article.status !== query.status) return false;
    if (sinceMs !== null) {
      const at = article.submittedAt ? Date.parse(article.submittedAt) : Number.NaN;
      if (Number.isNaN(at) || at <= sinceMs) return false;
    }
    return true;
  });
}
