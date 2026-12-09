/**
 * House kashida (مدّات) for infographic headlines, shared by the server renderer and the editor's
 * text-editing preview so both stretch a line the same way.
 */
const AR_LETTER = /[\u0621-\u064A]/;
const AR_MARK = /[\u064B-\u065F\u0670]/;
/** Letters that never join the letter after them: a kashida after them would float. */
const NON_JOINING = new Set(Array.from("اأإآٱدذرزوؤةءى"));
const ALEF = new Set(Array.from("اأإآٱ"));
const KASHIDA = "ـــ";
const MAX_STRETCHED_PER_LINE = 2;
const MIN_STRETCH_LETTERS = 4;

/**
 * House kashida (guide v2): one stretch per word, in the middle of the word, not before its last
 * letter when an earlier join exists («بيـــوتهم» not «بيوتهـــم»). Never after the article «ال»,
 * never inside lam-alef, and diacritics stay with their letter.
 */
export function stretchWord(word: string): string {
  const chars = Array.from(word);
  const letters: number[] = [];
  chars.forEach((c, i) => {
    if (AR_LETTER.test(c)) letters.push(i);
  });
  if (letters.length < MIN_STRETCH_LETTERS || word.includes("ـ")) return word;
  const lead = chars[letters[0]] === "ا" && chars[letters[1]] === "ل" ? 2 : 0;
  const stemLen = letters.length - lead;
  if (stemLen < 3) return word;
  const candidates: number[] = [];
  for (let k = Math.max(lead, 1); k <= letters.length - 2; k++) {
    const cur = chars[letters[k]];
    const next = chars[letters[k + 1]];
    if (NON_JOINING.has(cur) || (cur === "ل" && ALEF.has(next))) continue;
    if (!chars.slice(letters[k] + 1, letters[k + 1]).every((c) => AR_MARK.test(c))) continue;
    candidates.push(k);
  }
  if (!candidates.length) return word;
  // Stretch after the letter that ends the first half of the stem.
  const target = lead + Math.ceil(stemLen / 2) - 1;
  const k = candidates.reduce((best, c) => (Math.abs(c - target) < Math.abs(best - target) ? c : best));
  let at = letters[k] + 1;
  while (at < chars.length && AR_MARK.test(chars[at])) at++;
  return chars.slice(0, at).join("") + KASHIDA + chars.slice(at).join("");
}

/** The longest stretchable words of a title line (up to two), so the stretch reads as rhythm, not noise. */
export function wordsToStretch(line: string): Set<string> {
  const words = Array.from(new Set(line.split(/\s+/).filter((w) => stretchWord(w) !== w)));
  const count = (w: string) => Array.from(w).filter((c) => AR_LETTER.test(c)).length;
  return new Set(words.sort((a, b) => count(b) - count(a)).slice(0, MAX_STRETCHED_PER_LINE));
}

/** A whole headline line with house kashida on its longest words. */
export function stretchTitleLine(line: string): string {
  const chosen = wordsToStretch(line);
  return line
    .split(/(\s+)/)
    .map((w) => (chosen.has(w) ? stretchWord(w) : w))
    .join("");
}
