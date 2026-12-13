import { createHash } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import { articles, categories, users } from "@shared/schema";
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "@shared/sabqNewspaper";
import type { db } from "../db";
import { getUserPermissionData } from "../rbac";
import { GuideError } from "./serviceGuideError";
import { decidePublish } from "./publishGateRules";
import { getPublishingGate } from "./publisherPortalService";
import { assertMediaLicenseAllowsSubmission } from "./mediaLicenseService";
import { denyBannedWords } from "./publishBannedWordsService";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type NewsRelease = () => void;
type News = {
  actorId: string; title: string; summary: string; paragraphs: string[];
  label: string; url: string; categoryId: string; eventKey: string; guideSlug: string | null;
};

const escapeHtml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// Called only after the workflow verifies the official text and serializes the event.
export async function publishServiceNews(tx: Tx, input: News) {
  const { actorId, title, summary, categoryId } = input;
  const [gate, permissions] = await Promise.all([getPublishingGate(actorId), getUserPermissionData(actorId)]);
  const denial = decidePublish({ nextStatus: "published", gate, ...permissions, serviceGuideNews: true });
  if (denial) throw new GuideError(denial.httpStatus, denial.code ?? "publication_denied");
  const [category] = await tx.select({ id: categories.id }).from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.status, "active"), eq(categories.isIfoxCategory, false))).limit(1);
  if (!category) throw new GuideError(409, "category_unavailable");
  const [duplicate] = await tx.select({ id: articles.id }).from(articles).where(and(
    inArray(articles.status, ["published", "scheduled", "ready_to_publish"]),
    or(eq(articles.title, title), eq(articles.sourceUrl, input.url)),
  )).limit(1);
  if (duplicate) throw new GuideError(409, "news_already_exists");

  const content = [summary, ...input.paragraphs].map(p => "<p>" + escapeHtml(p) + "</p>").join("")
    + '<p><a href="' + escapeHtml(input.url) + '">' + escapeHtml(input.label) + '</a></p>'
    + (input.guideSlug ? '<p><a href="/services/' + escapeHtml(input.guideSlug) + '">دليل الخدمة</a></p>' : "");
  const blocked = await denyBannedWords({
    userId: actorId, nextStatus: "published", content: { title, excerpt: summary, content }, surface: "bot",
  });
  if (blocked) throw new GuideError(403, "editorial_review_required");
  const [byline] = await tx.select({ id: users.id }).from(users)
    .where(and(eq(users.id, SABQ_NEWSPAPER_ACCOUNT_ID), eq(users.status, "active"))).limit(1);
  if (!byline) throw new GuideError(409, "institutional_byline_unavailable");
  const license = await assertMediaLicenseAllowsSubmission(byline.id);
  if (!license.ok) throw new GuideError(403, "license_required");

  const slug = "service-news-" + createHash("sha256").update(input.eventKey).digest("hex").slice(0, 24);
  const [article] = await tx.insert(articles).values({
    title, excerpt: summary, content, slug, englishSlug: slug, categoryId, authorId: byline.id, submitterId: actorId,
    articleType: "news", newsType: "regular", publishType: "instant", status: "published", publishedAt: new Date(),
    displayOrder: Math.floor(Date.now() / 1000),
    source: "service-guide", sourceUrl: input.url,
    sourceMetadata: { type: "bot", bot: "مُعين", clientReference: input.eventKey },
  }).returning();
  const release: NewsRelease = () => {
    void import("./botDraftPublishEffects").then(({ queueBotDraftPublishEffects }) =>
      queueBotDraftPublishEffects(article, "مُعين", { chargePublisherCredit: false, reason: "service-guide" })
    ).catch(() => console.error("[service-guides] publish effects failed", article.id));
  };
  return { articleId: article.id, publicPath: "/article/" + slug, release };
}
