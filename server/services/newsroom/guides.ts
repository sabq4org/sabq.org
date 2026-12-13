import { loadGuideEntries } from "../serviceGuideStore";
import type { GuideEntry } from "@shared/servicePages/guideEntries";

const PUBLIC_SITE = "https://sabq.org";
const MARKDOWN_ENDPOINT = "https://api.sabq.org/api/newsroom/v1/guide.md?slug=";
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export type GuideSummary = {
  slug: string;
  title: string;
  summary: string;
  url: string;
};

export type GuideDetail = GuideSummary & {
  body: string;
  sources: { title: string; url: string }[];
  updatedAt: string | null;
  markdownUrl: string;
};

function summaryOf(entry: GuideEntry): GuideSummary {
  return {
    slug: entry.slug,
    title: entry.title,
    summary: capWords(entry.summary, 40),
    url: `${PUBLIC_SITE}/services/${entry.slug}`,
  };
}

function normalizeQuery(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("ar");
}

function searchableText(entry: GuideEntry): string {
  return [
    entry.slug,
    entry.title,
    entry.summary,
    ...entry.steps,
    entry.followUp?.question,
    entry.followUp?.answer,
  ].filter((value): value is string => Boolean(value)).join(" ");
}

function capWords(value: string, max: number): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length <= max ? value.trim() : words.slice(0, max).join(" ");
}

function markdownBody(entry: GuideEntry): string {
  const lines = ["## الخطوات", ""];
  entry.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  if (entry.followUp) {
    lines.push("", "## سؤال وجواب", "", `### ${entry.followUp.question}`, "", entry.followUp.answer);
  }
  // `summary` is already exposed as a first-class field; do not duplicate it
  // in the licensed body. Keep this projection short for external consumers.
  return capWords(lines.join("\n").trim(), 100) + "\n";
}

export async function listGuides(input: { q?: string; limit: number }): Promise<GuideSummary[]> {
  const entries = await loadGuideEntries();
  const requested = Number.isFinite(input.limit) ? Math.trunc(input.limit) : DEFAULT_LIMIT;
  const limit = Math.min(Math.max(requested, 0), MAX_LIMIT);
  const query = typeof input.q === "string" ? normalizeQuery(input.q) : "";
  const matches = query
    ? entries.filter((entry) => normalizeQuery(searchableText(entry)).includes(query))
    : entries;
  return matches.slice(0, limit).map(summaryOf);
}

export async function getGuide(input: { slug: string }): Promise<GuideDetail | null> {
  const entries = await loadGuideEntries();
  const entry = entries.find((candidate) => candidate.slug === input.slug);
  if (!entry) return null;

  const summary = summaryOf(entry);
  return {
    ...summary,
    body: markdownBody(entry),
    sources: entry.sources.map((source) => ({ title: source.label, url: source.href })),
    updatedAt: entry.reviewedAt || null,
    markdownUrl: MARKDOWN_ENDPOINT + encodeURIComponent(entry.slug),
  };
}
