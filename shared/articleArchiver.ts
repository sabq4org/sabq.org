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

/**
 * لكل مادة: أحدث سجل أرشفة يُعرف منفّذه. سجل بلا منفّذ ولا اسم بوت يُتجاهل حتى لا
 * يحجب سجلًا مسمّى في اللحظة نفسها (الأرشفة تكتب حدثًا ونسخة معًا).
 */
export function pickLatestArchiver(
  records: ArchiveRecord[],
  userNames: Map<string, string>,
): Record<string, ArchiverSummary> {
  const best = new Map<string, { time: number; summary: ArchiverSummary }>();
  for (const record of records) {
    let summary: ArchiverSummary | null = null;
    if (record.actorId) {
      const name = userNames.get(record.actorId)?.trim();
      summary = { name: name || UNNAMED_STAFF_LABEL, kind: "user", at: new Date(toTime(record.at)).toISOString() };
    } else {
      const bot = botLabel(record.botName);
      if (bot) summary = { name: bot, kind: "bot", at: new Date(toTime(record.at)).toISOString() };
    }
    if (!summary) continue;
    const time = toTime(record.at);
    const current = best.get(record.articleId);
    if (!current || time > current.time) best.set(record.articleId, { time, summary });
  }
  const result: Record<string, ArchiverSummary> = {};
  for (const [articleId, entry] of best) result[articleId] = entry.summary;
  return result;
}
