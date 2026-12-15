import type { GuideEntry } from "./guideEntries";

export type GuideWording = { original: string; text: string };
export type GuideReview = {
  passed: boolean; reason: string; units: string[]; digest?: string;
  checkedAt: string;
};
export type GuideRecord = {
  id: string; slug: string; title: string; groupKey: GuideEntry["group"]; label: string;
  url: string; kind: "news" | "guide"; enabled: boolean; expiresAt: string | null;
  revision: string; check: GuideReview | null; wordings: GuideWording[];
};
export type GuideOverview = {
  paused: boolean; controlId: string | null; sources: GuideRecord[];
  today: { checks: number; failures: number; drafts: number; news: number; answers: number; revisions: number };
  publications: { kind: "news" | "answer" | "revision"; title: string; path: string; version: number | null;
    publishedAt: string; actorId: string; sourceUrl: string }[];
  history: { action: "create" | "edit" | "check" | "approve" | "disable" | "pause" | "resume";
    sourceId: string | null; actorId: string; createdAt: string; reason?: string }[];
  categories: { id: string; name: string }[];
};
export type GuideCommand =
  | { action: "create"; id: string; slug: string; groupKey: GuideEntry["group"]; title: string; label: string; url: string;
      kind: "guide" | "news"; categoryId?: string; eventKey?: string; expiresAt?: string }
  | { action: "edit"; sourceId: string; revision: string; label: string; url: string }
  | { action: "check" | "disable"; sourceId: string; revision: string }
  | { action: "approve"; sourceId: string; revision: string; wordings?: GuideWording[] }
  | { action: "pause" | "resume"; controlId: string | null };

export type EditionRequest = {
  id: string; version: number; postIds: string[]; summary: string; steps: string[];
} & ({ action: "previewEdition" } | { action: "approveEdition"; digest: string });
export type EditionPreview = {
  digest: string; originals: { text: string; url: string }[]; title: string;
  summary: string; steps: string[]; path: string;
};
