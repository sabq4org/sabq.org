/**
 * حارس قفزة النتيجة الحيّة من API-Football.
 *
 * حادثة 2026-12-21 (الرياض × الهلال، 1603051): في استراحة الشوطين أرسل المزوّد
 * النتيجة 0-6 بينما أحداثه في الرد نفسه تحمل ثلاثة أهداف فقط (النتيجة الحقيقية
 * 0-3). عرضنا 6 في مركز المباراة والقوائم، وجوب التنبيهات رآها «هدفًا» جديدًا.
 *
 * القاعدة: أثناء اللعب، وحين يحمل رد المزوّد أحداثًا (تغطية أحداث قائمة)، لا تتجاوز
 * نتيجة أي فريق عدد أهدافه في الأحداث + 1. الهامش 1 لأن النتيجة تسبق حادثة الهدف
 * عادةً بثوانٍ؛ أمّا قفزة هدفين فأكثر بلا أحداث تسندها فخلل مزوّد. الهدف الحقيقي
 * الثاني المتلاحق يتأخّر عرضه حتى تصل حادثته (دورة تحديث واحدة).
 *
 * لا نلمس شيئًا حين: المباراة منتهية أو لم تبدأ، أو الرد بلا أحداث إطلاقًا (بطولة
 * بلا تغطية أحداث — تقييدها هناك يأكل أهدافًا حقيقية)، أو النتيجة فارغة.
 */

export type ApiFootballRawEvent = {
  type?: string | null;
  detail?: string | null;
  team?: { id?: number | null } | null;
};

export type GoalPair = { home: number | null; away: number | null };

/** هل حادثة المزوّد الخام هدف محتسب (عادي/جزاء/عكسي)؟ الجزاء المهدر ليس هدفًا. */
function isRawGoal(e: ApiFootballRawEvent): boolean {
  if (String(e?.type ?? "").toLowerCase() !== "goal") return false;
  const detail = String(e?.detail ?? "").toLowerCase();
  return !detail.includes("missed");
}

function isRawOwnGoal(e: ApiFootballRawEvent): boolean {
  return String(e?.detail ?? "").toLowerCase().includes("own goal");
}

/**
 * يعيد النتيجة بعد الحارس. الهدف العكسي يُحسب في سقف الفريقين معًا (اتجاه
 * `team` في حادثته غير ثابت عند المزوّد) — تساهل متعمّد يمنع أكل هدف حقيقي.
 */
export function guardLiveScoreJump(input: {
  goals: GoalPair;
  homeId: number;
  awayId: number;
  live: boolean;
  finished: boolean;
  events: unknown;
}): GoalPair {
  const { goals, homeId, awayId, live, finished, events } = input;
  if (!live || finished) return goals;
  if (!Array.isArray(events) || events.length === 0) return goals;

  let home = 0;
  let away = 0;
  let own = 0;
  for (const raw of events as ApiFootballRawEvent[]) {
    if (!raw || !isRawGoal(raw)) continue;
    if (isRawOwnGoal(raw)) {
      own += 1;
      continue;
    }
    const teamId = raw.team?.id;
    if (teamId === homeId) home += 1;
    else if (teamId === awayId) away += 1;
  }

  const cap = (value: number | null, credited: number): number | null =>
    value == null ? value : Math.min(value, credited + own + 1);

  return { home: cap(goals.home, home), away: cap(goals.away, away) };
}
