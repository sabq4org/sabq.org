export type DeskState = "new" | "assigned" | "draft" | "review" | "covered" | "linked";
export type DeskAction = "dispatch" | "claim" | "draft" | "review" | "accept" | "escalate" | "return" | "covered" | "link" | "retain";
export type DeskCommand = {
  id: string; version: number; action: DeskAction; proposal?: string;
  targetPath?: string; reason?: string; draftId?: string;
};
export type DeskItem = {
  id: string; version: number; question: string; topic: string; intent: string; cycle: string;
  state: DeskState; escalated?: boolean; owned: boolean; proposal: string | null; reason: string | null;
  targetPath: string | null; draftId: string | null; path: string | null;
  createdAt: string; updatedAt: string; publishedAt: string | null;
  publishedCopy?: { summary: string; steps: string[] } | null;
  signals: { handle: string; postId: string; summary: string; postedAt: string }[];
  events: { action: string; by: "scout" | "monitor" | "admin" | "muse"; version: number | null; note: string | null; createdAt: string }[];
};
export type DeskReport = {
  handle: string; runKey: string; status: "ok" | "empty" | "failed";
  count: number; note: string | null; createdAt: string;
};
export type DeskOutput = {
  id: string; title: string; topic: string; kind: "answer" | "news" | "revision";
  url: string; summary: string; steps: string[]; createdAt: string; publishedAt: string | null; path: string | null;
};
export type DeskOverview = { items: DeskItem[]; outputs: DeskOutput[]; runs: DeskReport[]; next: number | null };
