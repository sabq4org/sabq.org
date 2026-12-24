/** مكان القارئ في كل سلسلة وما حفظه، على جهازه فقط. */
import { useSyncExternalStore } from "react";

const STORE_NAME = "sabq-threads-v1";
const MAX_ENTRIES = 60;

export interface ThreadProgress {
  title: string;
  /** عدد الأجزاء التي أكملها القارئ */
  done: number;
  total: number;
  at: number;
}

export interface ThreadStore {
  progress: Record<string, ThreadProgress>;
  saved: string[];
}

const EMPTY: ThreadStore = { progress: {}, saved: [] };
const listeners = new Set<() => void>();
let cache: ThreadStore | null = null;

function read(): ThreadStore {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_NAME) || "null");
    cache = raw && typeof raw.progress === "object" && raw.progress && Array.isArray(raw.saved) ? raw : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache as ThreadStore;
}

function write(next: ThreadStore) {
  cache = next;
  try {
    localStorage.setItem(STORE_NAME, JSON.stringify(next));
  } catch {
    // تصفح خاص أو مساحة ممتلئة: يبقى المكان محفوظًا لهذه الزيارة فقط.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORE_NAME) return;
    cache = null;
    notify();
  };
  listeners.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

export function useThreadStore(): ThreadStore {
  return useSyncExternalStore(subscribe, read);
}

/** لا يتراجع: الرجوع إلى جزء سابق لا يمحو ما وصل إليه القارئ. */
export function recordThreadProgress(slug: string, title: string, done: number, total: number) {
  const store = read();
  const known = store.progress[slug];
  const best = Math.min(total, Math.max(done, known?.done ?? 0));
  if (best === 0 || (known && known.done === best && known.total === total && known.title === title)) return;
  const entries = Object.entries({ ...store.progress, [slug]: { title, done: best, total, at: Date.now() } })
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_ENTRIES);
  write({ ...store, progress: Object.fromEntries(entries) });
}

export function toggleThreadSaved(slug: string): boolean {
  const store = read();
  const saved = store.saved.includes(slug);
  write({ ...store, saved: saved ? store.saved.filter((s) => s !== slug) : [slug, ...store.saved].slice(0, MAX_ENTRIES) });
  return !saved;
}

export function doneParts(store: ThreadStore, slug: string, total: number): number {
  return Math.min(store.progress[slug]?.done ?? 0, total);
}
