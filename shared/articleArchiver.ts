// من أرشف المادة: اختيار أحدث سجل أرشفة وصياغة الاسم (منطق نقي، يُختبر بلا قاعدة).

export type ArchiverSummary = {
  /** الاسم المعروض: اسم المحرر، أو اسم البوت، أو «حساب بلا اسم مسجّل» إن غاب الاسم. */
  name: string;
  kind: "user" | "bot";
  at: string;
};

export type ArchiveRecord = {
  articleId: string;
  actorId: string | null;
  /** metadata.actorName في أحداث البوت (actorId = null). */
  botName: string | null;
  at: Date | string;
};

const BOT_LABELS: Record<string, string> = {
  "nashr-sabq": "نشر سبق",
};

export const UNNAMED_STAFF_LABEL = "حساب بلا اسم مسجّل";

function botLabel(raw: string | null): string | null {
  const name = raw?.trim();
  if (!name) return null;
  return BOT_LABELS[name] ?? name;
}

function toTime(value: Date | string): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

/** سجلات الأرشفة نفسها (حدث + نسخة + سجل نشاط) تُكتب في ثوانٍ؛ أبعد من ذلك = أرشفة أخرى. */
export const SAME_ARCHIVE_WINDOW_MS = 60_000;

/**
 * لكل مادة: أحدث عملية أرشفة أولًا (بأي سجل، مسمّى أو لا)، ثم منفّذها من سجلات تلك
 * العملية فقط. إن لم يُعرف منفّذ العملية الأحدث لا يُعرض اسم، حتى لا تُنسب إلى من
 * أرشفها في مرة سابقة.
 */
export function pickLatestArchiver(
  records: ArchiveRecord[],
  userNames: Map<string, string>,
): Record<string, ArchiverSummary> {
  const byArticle = new Map<string, ArchiveRecord[]>();
  for (const record of records) {
    const list = byArticle.get(record.articleId) ?? [];
    list.push(record);
    byArticle.set(record.articleId, list);
  }
  const result: Record<string, ArchiverSummary> = {};
  for (const [articleId, list] of byArticle) {
    const latest = Math.max(...list.map((r) => toTime(r.at)));
    const sameOperation = list
      .filter((r) => latest - toTime(r.at) <= SAME_ARCHIVE_WINDOW_MS)
      .sort((a, b) => toTime(b.at) - toTime(a.at));
    const human = sameOperation.find((r) => r.actorId);
    if (human?.actorId) {
      const name = userNames.get(human.actorId)?.trim();
      result[articleId] = { name: name || UNNAMED_STAFF_LABEL, kind: "user", at: new Date(toTime(human.at)).toISOString() };
      continue;
    }
    const bot = sameOperation.map((r) => ({ r, label: botLabel(r.botName) })).find((x) => x.label);
    if (bot?.label) result[articleId] = { name: bot.label, kind: "bot", at: new Date(toTime(bot.r.at)).toISOString() };
  }
  return result;
}
