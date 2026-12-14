/**
 * Splits article text into short pieces for the browser's speech engine:
 * long utterances get cut off in some browsers, and short pieces let the
 * reader change speed or stop at once.
 */
const MAX = 220;

export function speechChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?؟؛\n]+[.!?؟؛]*/g) ?? [clean];
  const out: string[] = [];
  for (const raw of sentences) {
    let s = raw.trim();
    while (s.length > MAX) {
      const cut = s.lastIndexOf(" ", MAX);
      const at = cut > 40 ? cut : MAX;
      out.push(s.slice(0, at).trim());
      s = s.slice(at).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

/** Rough listening time in whole minutes (Arabic news ≈ 140 words a minute). */
export function listenMinutes(text: string, rate: number): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return Math.max(1, Math.round(words / (140 * rate)));
}
