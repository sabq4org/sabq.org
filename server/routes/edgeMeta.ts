import { editionBundle, editionRelated, editionRequest } from "../services/editionSeo";
/**
 * Edge metadata endpoints for the Cloudflare Worker that fronts the
 * Vercel-hosted frontend. The worker calls these to:
 *   1. Decide if a path needs a 301 redirect (Arabic slugs, /news/ paths).
 *   2. Fetch the SEO meta (title/description/og:image/canonical) to inject
 *      into the static HTML shell that Vercel serves.
 *
 * These are deliberately small endpoints — the full seoInjector
 * (server/seoInjector.ts) is Express-middleware-shaped and mutates `res`
 * directly. Re-extracting all 1300 lines as a JSON API is out of scope for
 * the experimental split. This module covers the high-traffic surfaces
 * (articles, categories) which is what crawlers actually fetch.
 *
 * All responses are cacheable at the edge for 60 seconds.
 */

import { Router } from "express";
import { db } from "../db";
import {
  articles,
  categories,
  users,
  enArticles,
  urArticles,
  enCategories,
  urCategories,
  deepAnalyses,
  worldDays,
  gulfEvents,
  tags,
  articleTags,
  angles,
  topics,
  staff,
  articleMediaAssets,
  articleSmartCategories,
} from "@shared/schema";
import { eq, or, and, desc, ne, isNull, aliasedTable, sql, inArray, like, ilike, notIlike } from "drizzle-orm";
import { buildHeroImagePreload, buildArticleHeroPreload, buildCardImagePreload, pickCategoryLandingLead, getArticleDisplayImageUrl } from "@shared/articleHeroPreload";
import { editionHeroStories } from "@shared/editionHero";
import { normalizeBylineName } from "@shared/publicByline";
import { PUBLISHER_TITLE, PUBLISHER_DESCRIPTION, PUBLISHER_PLANS } from "@shared/publisherLanding";
import { AD_TITLE, AD_DESCRIPTION } from "@shared/advertisingOffers";
import { getOpinionFront } from "../services/opinionFrontService";
import { buildNewsArticleSchemaExtras, getArticleSchemaType, htmlToPlainText } from "../utils/newsArticleSchema";
import { sanitizeArticleHtml } from "../utils/sanitizeHtml";
import {
  buildArticleAuthorPerson,
  buildPersonJsonLd,
  buildProfilePageJsonLd,
  reporterProfileUrl,
  muqtarabAngleUrl,
  muqtarabWriterUrl,
  SABQ_ORG_AR,
  SABQ_ORG_EN,
} from "../utils/creatorSchema";
import { TOPIC_HUBS } from "@shared/seo/topicHubs";
import { MemoryCache, CACHE_TTL } from "../memoryCache";
import { resolveMuqtarabOgImage } from "../utils/muqtarabShareImage";
import {
  getTeamSeoMeta,
  getMatchSeoMeta,
  getCompetition,
  getStandings,
  getTopScorers,
  getCompetitionHistory,
} from "../services/saudiLeagueService";
import { clubLinkRules, clubPath, isKnownClubId, leaguePageBySlug, leaguePath, resolveClubId, SPORTS_CLUB_SLUGS } from "@shared/sportsPages";
import { getSportsNews } from "../services/sportsPagesService";
import { getMeetingByInviteToken } from "../services/meetingsService";
import { getAcMatchDetail, getAcPlayerCard, getAcTeamProfile } from "../services/asianCupService";
import { paginationOrReject } from "../utils/pagination";
import {
  LEGACY_ARTICLE_PREFIXES,
  isKnownArchiveCanonicalPath,
  resolveKnownArchiveCanonical,
  resolveLegacyArticlePath,
  resolveArchiveCanonical,
} from "../services/archiveSeo";

import { getAuthorPageByName } from "../services/authorProfileService";
import { buildServicePageEdgeMeta } from "../services/servicePageEdgeMeta";
import { isKnownSpaTopLevelPath } from "../utils/spaTopLevelRoutes";
import { AI_POLICY_ALLOWED, AI_POLICY_FORBIDDEN, AI_POLICY_INTRO } from "@shared/aiPolicyContent";
import { articleGuides } from "@shared/servicePages/articleGuides";
import { serviceLinkForArticle, withServiceLinkHtml } from "@shared/servicePages/articleLink";
import { linkLeaderMentions } from "@shared/leaderLinks";
import { ENTITY_KIND_LABELS, entityPath } from "@shared/entityPages";
import { getEntityIndex, getEntityLinkRules, getEntityPage } from "../services/entityPagesService";
import { getTagLinkRules } from "../services/tagLinksService";
import { getArticlesByKeyword } from "../services/keywordService";
import { getPublicSeries, listPublicSeries } from "../services/threadSeriesService";
import { partsText, videosText } from "@shared/threadSeries";
import { SERVICE_PAGES } from "@shared/servicePages/catalog";
import { getEnHeroImageText } from "@shared/enArticleImageText";
import { archivePage, archiveHref, normalizeSeoPath, SEO_ARCHIVE_PAGE_SIZE } from "../utils/seoArchive";

import { getPublicEditorialModifiedAt } from "../utils/editorialDates";
import { getSeoCacheGeneration } from "../services/seoCacheInvalidation";

import { seoProjectionCacheMiddleware } from "../middleware/seoProjectionCache";
import { MOMENT_BY_MOMENT_TITLE, momentByMomentDescription, NEWS_LIST_TITLE, newsListDescription } from "@shared/momentByMomentSeo";

const router = Router();

// Dedicated cache for the slug-redirect decisions, isolated from the shared
// `memoryCache`. The CF worker hits /api/edge/slug-redirect on (nearly) every
// HTML pageview, keyed by the FULL path — an inherently high-cardinality key:
// every article/category/legacy URL plus every crawler/bot 404 probe mints a
// distinct entry (positive AND negative {redirect:null} are cached for 15 min).
// On the shared 5000-entry cache that flood evicted genuinely hot entries
// (rbac:*, article:*, homepage SWR) under crawler traffic — the recurring
// "[Cache] memoryCache hit the 5000-entry cap" warning in Railway logs.
// Keeping it in its own bounded bucket lets the per-path churn self-evict here
// without starving the shared cache. These keys are never pattern-invalidated
// (they only expire by TTL), so isolation changes no invalidation behavior.
//
// Cap = 50k (was 5k): once isRedirectCandidate() filters out the random crawler
// 404 probes, the residual cardinality is LEGITIMATE traffic — one negative
// {redirect:null} entry per distinct published /article/<slug> viewed inside the
// 5-min negative TTL window. On a high-traffic news site that routinely exceeds
// 5k distinct article URLs per window, which pinned the old bucket at its cap and
// produced the recurring "[Cache] edgeSlugRedirectCache hit the cap" warning
// (and evicted still-hot redirect decisions, forcing needless DB re-probes).
// Each entry is a tiny {redirect, gone} object (<100 B), so 50k is a few MB —
// cheap insurance against that churn. Tune via EDGE_REDIRECT_CACHE_MAX if needed.
const EDGE_REDIRECT_CACHE_MAX = Number(process.env.EDGE_REDIRECT_CACHE_MAX) || 50_000;
const edgeRedirectCache = new MemoryCache(EDGE_REDIRECT_CACHE_MAX, "edgeSlugRedirectCache");

// كاش /api/edge/seo-meta — نفس منطق edgeRedirectCache أعلاه، وكان غائبًا عنه.
// عامل Cloudflare ينادي هذه النقطة في كل مشاهدة صفحة HTML تمامًا كأخته
// slug-redirect، لكن كل نداء كان يمرّ إلى ROUTE_HANDLERS ومنها إلى قاعدة
// البيانات بلا أي كاش داخلي — ترويسة Cache-Control وحدها لا تحمي الأصل حين
// تتنوّع المسارات. قياس 2026-07-25 (05:06–05:08 UTC): 178 نداءً بطيئًا في 2.5
// دقيقة، بمتوسط 2.4 ث وأقصى 5.4 ث — ربع كل الطلبات البطيئة في تلك النافذة.
//
// المفتاح هو المسار المُطبَّع، والقيمة كائن meta صغير. التخزين مقسوم زمنيًا:
// المسارات المطابقة لمعالج (مقال/قسم/كاتب) تعيش MATCH_TTL، والافتراضي/غير
// المطابق (وهو ما تولّده فحوصات الزواحف بعدد غير محدود) يعيش MISS_TTL قصيرًا
// حتى لا يزاحم المحتوى الحقيقي داخل السقف.
const EDGE_META_CACHE_MAX = Number(process.env.EDGE_META_CACHE_MAX) || 20_000;
const EDGE_META_MATCH_TTL = 60_000; // 5 دقائق — كان 120ث؛ يقلّل ضرب الأصل بعد إقلاع بارد
const EDGE_META_MISS_TTL = 30_000;
const edgeMetaCache = new MemoryCache(EDGE_META_CACHE_MAX, "edgeSeoMetaCache");
/** single-flight لنفس المسار — يمنع عاصفة DB عند فوات الكاش المتزامن (CF + زواحف). */
const edgeMetaInflight = new Map<string, Promise<Record<string, unknown>>>();
// `users` joined twice (staff author + chosen reporter) — mirror seoInjector.ts.
const reporterUsers = aliasedTable(users, "reporter_user");
const reporterStaff = aliasedTable(staff, "reporter_staff");
const authorStaff = aliasedTable(staff, "author_staff");
const angleManagerStaff = aliasedTable(staff, "angle_manager_staff");
const ARABIC_RE = /[؀-ۿ]/;
const containsArabic = (s: string) => ARABIC_RE.test(s);

// Pre-migration article URL prefixes (the old /<category>/<legacySlug> scheme,
// e.g. /saudia/k27fxz). These map 1:1 to a current /article/<englishSlug> via
// articles.legacySlug. Mirrors the legacy /<cat>/:id routes in client App.tsx.
// DELIBERATELY EXCLUDES current features that share the shape: `gulf` (gulf
// events), `omq` (deep analyses), `category`, `article`, `news`, `opinion`,
// `en`, `ur`, `world-day(s)`.
// Bare legacy roots that still collect search impressions (GSC 2026-09-25)
// but render only the SPA NotFound page today.
const LEGACY_ROOT_REDIRECTS: Record<string, string> = {
  "/saudia": "/category/saudi",
  "/collection/latest-news": "/",
  "/ar/privacy": "/privacy",
  "/ar/terms": "/terms",
  "/ar/accessibility-statement": "/accessibility-statement",
};

// Fast structural test: can this path EVER produce a redirect or gone=true?
// computeSlugRedirect only matches /article|news/…, /category/…, and the legacy
// /<prefix>/…/slug shapes; computeArticleGone only matches (en|ur)?/article/….
// For anything else BOTH are a pure-regex non-match (no DB query), so the result
// is deterministically {redirect:null, gone:false}. We skip the cache write for
// such paths — this is the root cause of the unbounded edgeSlugRedirectCache key
// growth: bot/crawler 404 probes on random /foo/bar/baz paths each minted a
// distinct (never-reused) negative entry, pinning the cache at its cap. Being
// permissive here is safe — a false positive only means we cache as before.
function isRedirectCandidate(path: string): boolean {
  if (/^\/home\/?$/i.test(path)) return true;
  if (/^\/amp\//i.test(path)) return true;
  if (/^\/topic\/[^/]+$/.test(path)) return true;
  if (LEGACY_ROOT_REDIRECTS[path.replace(/\/$/, "").toLowerCase()]) return true;
  if (/^\/(?:en\/|ur\/)?article\//.test(path)) return true;
  if (/^\/news\//.test(path)) return true;
  if (/^\/category\//.test(path)) return true;
  const seg = path.match(/^\/([a-z]+)(?:\/|$)/i);
  return !!seg && LEGACY_ARTICLE_PREFIXES.has(seg[1].toLowerCase());
}

const SITE_URL = process.env.PUBLIC_SITE_URL || "https://sabq.org";
const BRAND_OG_IMAGE = `${SITE_URL}/branding/sabq-og-image.png`;
const DEFAULT_OG_IMAGE = `${SITE_URL}/icon.png`;

// Crawlers and corrupted/double-encoded URLs occasionally hit these edge
// endpoints with invalid percent-encoding (a lone `%`, bad `%XX`, or a
// truncated UTF-8 byte sequence). Raw decodeURIComponent() throws
// `URIError: URI malformed` on such input — return the raw string instead so
// the handler degrades gracefully (no redirect / default meta) rather than 500.
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function abs(url: string | null | undefined): string {
  if (!url) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

// Resolve the 301 target (or null) for a path. Pure DB logic — wrapped by the
// route below with an in-process cache. Returns the canonical redirect path.
async function computeSlugRedirect(path: string, host = ""): Promise<string | null> {
  const knownArchiveCanonical = await resolveKnownArchiveCanonical(path, host);
  if (knownArchiveCanonical) return knownArchiveCanonical;
  if (/^\/home\/?$/i.test(path)) return "/";
  // A retired topic may point only to the exact, populated, indexable keyword.
  // Use the same generation-aware lookup as the target, including its minimum story count.
  const topic = path.match(/^\/topic\/([^/]+)$/);
  if (topic) {
    const slug = safeDecode(topic[1]);
    if (!slug || slug.length > 200 || /[/?#\\%]/.test(slug) || slug === "." || slug === "..") return null;
    const target = `/keyword/${encodeURIComponent(slug)}`;
    const meta = await resolveEdgeSeoMeta(target);
    return meta?.canonical === SITE_URL + target && meta.semanticHtml &&
      !String(meta.robots).includes("noindex") ? target : null;
  }
  const legacyRoot = LEGACY_ROOT_REDIRECTS[path.replace(/\/$/, "").toLowerCase()];
  if (legacyRoot) {
    // Land on the category's canonical URL (englishSlug), not the readable
    // alias, so the redirect does not create another duplicate hop.
    const cat = legacyRoot.match(/^\/category\/([^/]+)$/);
    if (!cat) return legacyRoot;
    const [row] = await db
      .select({ englishSlug: categories.englishSlug })
      .from(categories)
      .where(eq(categories.slug, cat[1]))
      .limit(1);
    return row?.englishSlug ? `/category/${row.englishSlug}` : legacyRoot;
  }
  // Old AMP URLs (/amp/story/<legacy path> or /amp/<path>): resolve the inner
  // path exactly like a non-AMP URL. GSC listed them as duplicates whose
  // canonical Google picked itself, because nothing redirected them.
  const amp = path.match(/^\/amp(?:\/story)?(\/.+)$/i);
  if (amp) {
    const inner = amp[1];
    if (/^\/amp\//i.test(inner)) return null;
    return (await computeSlugRedirect(inner)) || (/^\/article\/[^/]+$/.test(inner) ? inner : null);
  }
  // /en|ur/article/<slug> where <slug> is an ARABIC article, not a translation.
  // Until 2026-07-30 every Arabic article emitted hreflang="en" to
  // /en/article/<its englishSlug> whether or not a translation existed, and
  // Google still recrawls ~300k of those as 404 (GSC 2026-09-26). Send them to
  // the published translation when one exists, else to the Arabic article.
  const localized = path.match(/^\/(en|ur)\/article\/([^/?#]+)\/?$/);
  if (localized) {
    const [, lang, rawSlug] = localized;
    const slug = safeDecode(rawSlug);
    const table = lang === "en" ? enArticles : urArticles;
    const [own] = await db
      .select({ id: table.id, englishSlug: table.englishSlug, status: table.status })
      .from(table)
      .where(or(eq(table.englishSlug, slug), eq(table.slug, slug))!)
      .limit(1);
    if (own) {
      if (own.status === "published" && own.englishSlug && own.englishSlug !== slug) {
        return `/${lang}/article/${encodeURIComponent(own.englishSlug)}`;
      }
      return null;
    }
    const [ar] = await db
      .select({ id: articles.id, englishSlug: articles.englishSlug, slug: articles.slug })
      .from(articles)
      .where(and(eq(articles.status, "published"), or(eq(articles.englishSlug, slug), eq(articles.slug, slug)))!)
      .limit(1);
    if (!ar) return null;
    const sibling = lang === "en" ? await resolveEnSiblingSlug(ar.id) : await resolveUrSiblingSlug(ar.id);
    if (sibling) return `/${lang}/article/${encodeURIComponent(sibling)}`;
    return `/article/${encodeURIComponent(ar.englishSlug || ar.slug)}`;
  }
  const legacyTarget = await resolveLegacyArticlePath(safeDecode(path));
  if (legacyTarget) {
    return await resolveArchiveCanonical(safeDecode(legacyTarget.slice("/article/".length))) || legacyTarget;
  }
  const articleMatch = path.match(/^\/(article|news)\/([^/?#]+)/);
  if (articleMatch) {
    const [, routeType, rawSlug] = articleMatch;
    const decodedSlug = safeDecode(rawSlug);
    const archiveCanonical = await resolveArchiveCanonical(decodedSlug);
    if (archiveCanonical) return archiveCanonical;
    const isArabic = containsArabic(decodedSlug);
    const where = isArabic
      ? eq(articles.slug, decodedSlug)
      : or(eq(articles.englishSlug, decodedSlug), eq(articles.slug, decodedSlug));
    const [row] = await db
      .select({ englishSlug: articles.englishSlug, status: articles.status })
      .from(articles)
      .where(where!)
      .limit(1);
    if (
      row?.englishSlug &&
      row.englishSlug !== decodedSlug &&
      (isArabic || routeType === "news" || row.status === "published")
    ) {
      return `/article/${encodeURIComponent(row.englishSlug)}`;
    }
    if (routeType === "news") {
      return `/article/${rawSlug}`;
    }
  }

  const categoryMatch = path.match(/^\/category\/([^/?#]+)/);
  if (categoryMatch) {
    const [, rawSlug] = categoryMatch;
    const decodedSlug = safeDecode(rawSlug);
    const where = containsArabic(decodedSlug)
      ? eq(categories.slug, decodedSlug)
      : or(eq(categories.englishSlug, decodedSlug), eq(categories.slug, decodedSlug));
    const [row] = await db
      .select({ englishSlug: categories.englishSlug })
      .from(categories)
      .where(where!)
      .limit(1);
    if (row?.englishSlug && row.englishSlug !== decodedSlug) {
      return `/category/${encodeURIComponent(row.englishSlug)}`;
    }
  }

  // Legacy pre-migration article URLs: /saudia/<legacySlug>,
  // /world/<legacySlug>, /saudia/community/<legacySlug>, etc. These still
  // return 200 today (a self-canonical DUPLICATE of /article/<englishSlug>)
  // because the DB-backed legacyRedirects middleware runs on Express, which
  // edge-served HTML never reaches. That duplicate URL structure (every
  // migrated article reachable at TWO self-canonical URLs) is a major
  // crawl-budget + duplicate-content drag. Resolve the trailing segment via
  // the indexed `articles.legacySlug` and 301 to the canonical /article/ URL.
  // Excludes CURRENT features that share a /<x>/<id> shape (gulf, omq).
  const legacyMatch = path.match(/^\/([a-z]+)(?:\/[a-z0-9-]+)*\/([^/?#]+)\/?$/i);
  if (legacyMatch && LEGACY_ARTICLE_PREFIXES.has(legacyMatch[1].toLowerCase())) {
    const legacySlug = safeDecode(legacyMatch[2]);
    const [row] = await db
      .select({ englishSlug: articles.englishSlug, slug: articles.slug })
      .from(articles)
      .where(eq(articles.legacySlug, legacySlug))
      .limit(1);
    const canonical = row?.englishSlug || row?.slug;
    if (canonical) {
      return await resolveArchiveCanonical(canonical) || `/article/${encodeURIComponent(canonical)}`;
    }
  }

  return null;
}

// "Gone" detection for the edge. An article URL whose row EXISTS but is no
// longer published (archived = soft-deleted by editors, or draft/scheduled)
// should return HTTP 410 to crawlers — NOT a 200 + `noindex` shell that Google
// re-crawls forever and parks in the "Excluded by noindex tag" report. A
// MISSING row stays a 404 (web-next renders notFound()); only an
// existing-but-unpublished row is "gone". Mirrors the slug match in
// fetchArArticle / fetchEnArticle / fetchUrArticle.
async function computeArticleGone(path: string): Promise<boolean> {
  const m = path.match(/^\/(?:(en|ur)\/)?article\/([^/?#]+)/);
  if (!m) return false;
  const lang = m[1]; // undefined → ar
  const slug = safeDecode(m[2]);
  let row: { status: string | null } | undefined;
  if (lang === "en") {
    [row] = await db
      .select({ status: enArticles.status })
      .from(enArticles)
      .where(or(eq(enArticles.englishSlug, slug), eq(enArticles.slug, slug))!)
      .limit(1);
  } else if (lang === "ur") {
    [row] = await db
      .select({ status: urArticles.status })
      .from(urArticles)
      .where(or(eq(urArticles.englishSlug, slug), eq(urArticles.slug, slug))!)
      .limit(1);
  } else {
    [row] = await db
      .select({ status: articles.status })
      .from(articles)
      .where(or(eq(articles.englishSlug, slug), eq(articles.slug, slug))!)
      .limit(1);
  }
  return !!row && row.status !== "published";
}

router.get("/api/edge/slug-redirect", async (req, res) => {
  // Redirect decisions for a path are semantically stable (a published
  // article's canonical slug doesn't change), so let the edge absorb repeats:
  // 5 min fresh + 10 min stale-while-revalidate keeps the CF worker from
  // hitting origin on most repeat pageviews (was s-maxage=60 → ~1s DB scans on
  // every miss, [APM] Slow request warnings 2026-06-05).
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  try {
    const raw = String(req.query.path || "");
    if (!raw.startsWith("/")) return res.json({ redirect: null });

    // Normalize to the pathname only — drop ?query/#hash. The redirect rules
    // already ignore them, but an un-normalized key splits the cache per
    // tracking param (?utm_*), AND the legacy-prefix regex in
    // computeSlugRedirect fails outright on a trailing query string. One
    // canonical key per path → far higher hit rate + correct legacy redirects.
    const path = raw.replace(/[?#].*$/, "");

    // Skip the cache (and the DB) for paths that can NEVER redirect: the result
    // is a deterministic regex non-match. This stops bot/crawler 404 probes from
    // minting unbounded negative cache keys (the recurring edgeSlugRedirectCache
    // cap warning). The edge HTTP Cache-Control above still absorbs repeats.
    const host = String(req.query.host || "").toLowerCase();
    const bypassRedirectCache = isKnownArchiveCanonicalPath(safeDecode(path)) || /^\/(?:amp\/(?:story\/)?)?topic\//.test(path);
    if (bypassRedirectCache) {
      // Editorial status is part of the redirect decision for these exact
      // archive exceptions. Do not let an origin/CDN cache preserve a 301
      // after the target is withdrawn.
      res.set("Cache-Control", "no-store");
      res.set("CDN-Cache-Control", "no-store");
    }
    if (!isRedirectCandidate(path) && !bypassRedirectCache) {
      return res.json({ redirect: null, gone: false });
    }

    // In-process cache: this endpoint is hit on (nearly) every HTML pageview by
    // the CF worker, but the redirect decision for a given path is stable. Cache
    // both positive AND negative ({redirect:null}) results to avoid a DB
    // round-trip on the hot path.
    // The exact archive map is intentionally host-scoped: a duplicate/foreign
    // host must not inherit a canonical-host redirect from a shared cache key.
    // Keep the established path-only key for every other route so this host
    // guard does not multiply the high-cardinality negative cache.
    const cacheKey = `edge:slug-redirect:${path}${bypassRedirectCache ? `:${host}` : ""}`;
    // Bypass both cache reads and writes for these editorially withdrawable
    // exceptions; a prior positive answer must never survive a new request.
    const cached = bypassRedirectCache
      ? null
      : edgeRedirectCache.get<{ redirect: string | null; gone?: boolean }>(cacheKey);
    if (cached !== null) return res.json(cached);

    const redirect = await computeSlugRedirect(path, host);
    // Only probe "gone" when there's NO redirect: a redirect 301s first at the
    // edge so the gone flag would never be consulted, and this saves the extra
    // DB lookup on the (Arabic-slug) redirect path.
    const gone = redirect ? false : await computeArticleGone(path);
    const payload = bypassRedirectCache
      ? { redirect, gone, noStore: true }
      : { redirect, gone };
    // Positive results (a real 301 target, or an existing-but-unpublished "gone"
    // article) are stable AND bounded by article/category count → cache LONG.
    // Negative results are dominated by non-existent-slug probes (high
    // cardinality, low value): give them MEDIUM TTL (matches the 5-min edge
    // s-maxage) so the periodic sweep reclaims them ~3x faster and they don't
    // pin the bucket at its cap.
    const ttl = redirect || gone ? CACHE_TTL.LONG : CACHE_TTL.MEDIUM;
    if (!bypassRedirectCache) edgeRedirectCache.set(cacheKey, payload, ttl);
    return res.json(payload);
  } catch (err) {
    console.error("[edge/slug-redirect] error:", err);
    return res.json({ redirect: null });
  }
});

function trunc(s: string | null | undefined, n: number): string {
  if (!s) return "";
  return s.length <= n ? s : s.slice(0, n).trimEnd() + "…";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Mirrors server/seoInjector.ts — sanitize editor HTML before edge injection.
// Delegates to the shared DOMPurify sanitizer (audit #5: the old regex left
// unquoted `onerror`/`<img>` handlers intact → stored XSS).
function stripUnsafeHtml(html: string): string {
  return sanitizeArticleHtml(html);
}

// مقالات المونديال تربط لهب /world-cup — الفحص مشترك بين معالج seo-meta
// (semanticHtml لقشرة SPA الاحتياطية) و seo-bundle (متن SSR في web-next،
// المسار الذي يخدم الزواحف فعليًا عبر dynamic rendering).
function isWorldCupTitle(title: string): boolean {
  return /مونديال|كأس العالم/.test(title) && !title.includes("للأندية");
}

const WORLD_CUP_HUB_FOOTER_HTML =
  '<p>تابع <a href="/world-cup">تغطية كأس العالم 2026 لحظة بلحظة — النتائج وجدول المباريات وترتيب المجموعات</a> على سبق.</p>';

// مواد محرك المونديال الجديدة تحمل الرابط داخل المتن أصلًا — لا تكرار.
function withWorldCupHubLink(html: string, title: string | null | undefined): string {
  if (!isWorldCupTitle(title || "")) return html;
  if (html.includes('href="/world-cup"')) return html;
  return `${html}\n${WORLD_CUP_HUB_FOOTER_HTML}`;
}

/** Crawler-visible article body (hidden from users; React replaces #root on hydrate). */
function buildSemanticHtml(opts: {
  title: string;
  excerpt: string;
  content: string;
  publishedAt?: Date | string | null;
  modifiedAt?: string | null;
  author?: string; authorHref?: string; articleType?: string;
  imageAlt?: string | null; imageCaption?: string | null; imageSource?: string | null;
  isAiGeneratedImage?: boolean;
}): string | undefined {
  const safeBody = stripUnsafeHtml(opts.content || "");
  if (!safeBody) return undefined;
  const safeTitle = escapeHtml(opts.title);
  const safeExcerpt = escapeHtml(trunc(opts.excerpt, 300));
  const publishedIso = opts.publishedAt
    ? new Date(opts.publishedAt).toISOString()
    : undefined;
  const label = opts.articleType === "opinion" || opts.articleType === "column" ? "مقال رأي" : opts.articleType === "analysis" ? "تحليل" : "";
  const byline = opts.author ? `<p>${opts.authorHref ? `<a href="${escapeHtml(opts.authorHref)}">${escapeHtml(opts.author)}</a>` : escapeHtml(opts.author)}</p>` : "";
  const caption = [opts.imageCaption, opts.imageSource, opts.isAiGeneratedImage ? "صورة مولدة بالذكاء الاصطناعي" : ""].filter(Boolean).join(" — ");
  const excerpt = htmlToPlainText(opts.excerpt) === htmlToPlainText(opts.content) ? "" : `<p>${safeExcerpt}</p>`;
  return `<article style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>${safeTitle}</h1>${label ? `<p>${label}</p>` : ""}${byline}${publishedIso ? `<time datetime="${publishedIso}">${publishedIso}</time>` : ""}${opts.modifiedAt ? `<p>آخر تحديث: <time datetime="${escapeHtml(opts.modifiedAt)}">${escapeHtml(opts.modifiedAt)}</time></p>` : ""}${caption ? `<p>${escapeHtml(caption)}</p>` : ""}${excerpt}<div>${safeBody}</div></article>`;
}

/**
 * Crawler-visible hub of internal links, hidden from users (React replaces
 * #root on hydrate). This is the fix for "Google can't discover new articles":
 * the SPA shell exposes ZERO <a> links to crawlers, so Googlebot crawling "/"
 * or a section page finds nothing to follow (GSC: "no referring pages").
 * Injecting a real <a href="/article/…"> list gives it a link graph to crawl.
 */
function buildLinkListHtml(
  heading: string,
  links: { href: string; title: string }[],
): string | undefined {
  const items = links
    .filter((l) => l.href && l.title)
    .map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.title)}</a></li>`)
    .join("");
  if (!items) return undefined;
  return `<nav style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h2>${escapeHtml(heading)}</h2><ul>${items}</ul></nav>`;
}

// Per-language publisher identity, OG locale, and <title> brand suffix.
const ARTICLE_BRAND = {
  ar: { name: "صحيفة سبق الإلكترونية", locale: "ar_SA", suffix: "سبق" },
  en: { name: "Sabq News", locale: "en_US", suffix: "Sabq" },
  ur: { name: "سبق نیوز", locale: "ur_PK", suffix: "سبق" },
} as const;

/**
 * For an old article whose `updatedAt` drifts far past `publishedAt` (e.g. a
 * bulk re-save months later), don't advertise a misleading "fresh" dateModified
 * to Google News. Mirrors the 30-day / 7-day clamp in seoInjector.ts.
 */
function clampModified(
  publishedAt?: Date | string | null,
  updatedAt?: Date | string | null,
  publishedIso?: string,
  modifiedIso?: string,
): string | undefined {
  if (publishedIso && modifiedIso && publishedAt && updatedAt) {
    const pubMs = new Date(publishedAt).getTime();
    const updMs = new Date(updatedAt).getTime();
    const ageMs = Date.now() - pubMs;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (ageMs > thirtyDaysMs && updMs - pubMs > sevenDaysMs) {
      return publishedIso;
    }
  }
  return modifiedIso;
}

/**
 * Age-based robots directives (mirrors seoInjector.ts). Google News should only
 * surface fresh articles, so > 30 days old we tell `googlebot-news` to noindex
 * (the article stays in web Search). > 1 year we also relax snippet limits and
 * set `noarchive`. Keeps the edge path consistent with the Express path.
 */
function computeArticleRobots(
  publishedAt?: Date | string | null,
  status?: string | null,
): { robots: string; googlebotNews?: string } {
  const base = "index, follow, max-image-preview:large";
  if (status !== "published") return { robots: "noindex, follow" };
  if (!publishedAt) return { robots: base };
  const ageMs = Date.now() - new Date(publishedAt).getTime();
  const day = 24 * 60 * 60 * 1000;
  if (ageMs >= 365 * day) {
    return {
      robots:
        "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1, noarchive",
      googlebotNews: "noindex",
    };
  }
  if (ageMs >= 30 * day) {
    return { robots: base, googlebotNews: "noindex" };
  }
  return { robots: base };
}

/**
 * Builds the full crawler payload for an article surface: NewsArticle JSON-LD,
 * hreflang chain, article:* / og:locale / og:site_name fields, plus the base
 * meta. The Cloudflare worker (frontend-edge-worker.js) turns these fields into
 * <head> tags. This is the parity port of seoInjector.ts's article handler —
 * the rich path that the edge-served production HTML was missing entirely.
 */
function articleMetaPayload(opts: {
  lang: "ar" | "en" | "ur";
  title: string;
  description: string;
  image: string;
  canonical: string;
  englishSlug?: string | null;
  /** Verified Arabic canonical slug (englishSlug of AR row) for en/ur hreflang. */
  siblingArSlug?: string | null;
  /** Verified EN article slug for ar→en hreflang (from en_articles via sourceArticleId). */
  siblingEnSlug?: string | null;
  /** Verified UR article slug (from ur_articles via sourceArticleId). */
  siblingUrSlug?: string | null;
  slug: string;
  publishedAt?: Date | string | null;
  updatedAt?: Date | string | null;
  status?: string | null;
  author: string;
  authorPerson?: Record<string, unknown>;
  section?: string | null;
  keywords?: string[];
  semanticHtml?: string;
  /** Raw article HTML — used for articleBody / wordCount in JSON-LD. */
  contentHtml?: string | null;
  articleType?: string | null;
  editorialMetadata?: unknown;
}) {
  const b = ARTICLE_BRAND[opts.lang];
  const publishedTime = opts.publishedAt
    ? new Date(opts.publishedAt).toISOString()
    : undefined;
  const updatedIso = opts.updatedAt
    ? new Date(opts.updatedAt).toISOString()
    : publishedTime;
  const modifiedTime = opts.lang === "ar"
    ? getPublicEditorialModifiedAt(opts.publishedAt, opts.editorialMetadata) || publishedTime
    : clampModified(opts.publishedAt, opts.updatedAt, publishedTime, updatedIso);
  const keywords = (opts.keywords || []).filter(Boolean);

  // hreflang chain — only emit sibling locales when the target URL exists.
  // EN translations often get a DIFFERENT slug than the Arabic englishSlug
  // (translate-to-english generates a new slug). Pointing ar↔en at the same
  // short code produces 404 alternates (e.g. EN nnhfqhq → /article/nnhfqhq
  // 404 while Arabic lives at /article/7fmewmq) and Google News/Search drops
  // or delays the cluster. Prefer verified siblingArSlug / siblingEnSlug.
  const hreflang: { lang: string; href: string }[] = [];
  if (opts.lang === "ar") {
    hreflang.push(
      { lang: "ar", href: opts.canonical },
      { lang: "x-default", href: opts.canonical },
    );
    if (opts.siblingEnSlug) {
      hreflang.push({ lang: "en", href: `${SITE_URL}/en/article/${opts.siblingEnSlug}` });
    }
    if (opts.siblingUrSlug) {
      hreflang.push({ lang: "ur", href: `${SITE_URL}/ur/article/${opts.siblingUrSlug}` });
    }
  } else if (opts.lang === "en") {
    hreflang.push({ lang: "en", href: opts.canonical });
    if (opts.siblingArSlug) {
      hreflang.push(
        { lang: "ar", href: `${SITE_URL}/article/${opts.siblingArSlug}` },
        { lang: "x-default", href: `${SITE_URL}/article/${opts.siblingArSlug}` },
      );
    }
    if (opts.siblingUrSlug) {
      hreflang.push({ lang: "ur", href: `${SITE_URL}/ur/article/${opts.siblingUrSlug}` });
    }
  } else {
    hreflang.push({ lang: "ur", href: opts.canonical });
    if (opts.siblingEnSlug) {
      hreflang.push({ lang: "en", href: `${SITE_URL}/en/article/${opts.siblingEnSlug}` });
    }
    if (opts.siblingArSlug) {
      hreflang.push(
        { lang: "ar", href: `${SITE_URL}/article/${opts.siblingArSlug}` },
        { lang: "x-default", href: `${SITE_URL}/article/${opts.siblingArSlug}` },
      );
    }
  }

  // SECURITY: only published articles may expose their body.
  //
  // `computeArticleRobots` below already knows an unpublished row must be
  // `noindex` — but noindex is a request to search engines, not access
  // control. The payload still carried the full text through
  // `jsonLd.articleBody` and `semanticHtml`, so any anonymous caller could
  // read drafts, embargoed/scheduled pieces and archived articles by slug.
  const isPublished = opts.status === "published";
  const schemaExtras = isPublished
    ? buildNewsArticleSchemaExtras(opts.contentHtml, opts.image, SITE_URL)
    : buildNewsArticleSchemaExtras(null, opts.image, SITE_URL);

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": getArticleSchemaType(opts.articleType),
    mainEntityOfPage: { "@type": "WebPage", "@id": opts.canonical },
    headline: opts.title,
    description: opts.description,
    image: schemaExtras.image,
    datePublished: publishedTime,
    dateModified: modifiedTime,
    inLanguage: opts.lang,
    author: opts.authorPerson || { "@type": "Person", name: opts.author },
    publisher: {
      "@type": "NewsMediaOrganization",
      name: b.name,
      logo: { "@type": "ImageObject", url: BRAND_OG_IMAGE, width: 1200, height: 630 },
    },
    speakable: schemaExtras.speakable,
  };
  if (schemaExtras.articleBody) jsonLd.articleBody = schemaExtras.articleBody;
  if (schemaExtras.wordCount) jsonLd.wordCount = schemaExtras.wordCount;
  if (opts.section) jsonLd.articleSection = opts.section;
  if (keywords.length) jsonLd.keywords = keywords;

  const { robots, googlebotNews } = computeArticleRobots(
    opts.publishedAt,
    opts.status,
  );

  return {
    title: `${opts.title} | ${b.suffix}`,
    description: opts.description,
    image: opts.image,
    canonical: opts.canonical,
    robots,
    googlebotNews,
    type: "article",
    locale: b.locale,
    siteName: b.name,
    // الأبعاد معروفة لصورة العلامة فقط؛ صورة الخبر الفعلية (مثل w1280) ليست
    // 1200×630، وإعلان أبعاد خاطئة أسوأ من عدم إعلانها.
    ...(opts.image === BRAND_OG_IMAGE ? { imageWidth: 1200, imageHeight: 630 } : {}),
    publishedTime,
    modifiedTime,
    section: opts.section || undefined,
    tags: keywords.length ? keywords : undefined,
    author: opts.author,
    twitterSite: "@sabq",
    hreflang,
    jsonLd,
    // Same rule as articleBody above — the SPA fallback shell must not carry
    // the text of an article that isn't published.
    semanticHtml: isPublished ? opts.semanticHtml : undefined,
  };
}

/** Arabic-table article lookup with byline + section joins (ar + opinion). */
async function fetchArArticle(slug: string) {
  const where = or(eq(articles.englishSlug, slug), eq(articles.slug, slug));
  const [row] = await db
    .select({
      title: articles.title,
      categoryId: articles.categoryId,
      id: articles.id,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      excerpt: articles.excerpt,
      aiSummary: articles.aiSummary,
      content: articles.content,
      imageUrl: articles.imageUrl,
      articleType: articles.articleType,
      seoMetadata: articles.seoMetadata,
      isAiGeneratedImage: articles.isAiGeneratedImage,
      isAiGeneratedThumbnail: articles.isAiGeneratedThumbnail,
      isVideoTemplate: articles.isVideoTemplate,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      status: articles.status,
      seo: articles.seo,
      categoryName: categories.nameAr,
      categorySlug: categories.slug,
      categoryEnglishSlug: categories.englishSlug,
      authorId: articles.authorId,
      reporterId: articles.reporterId,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
      reporterFirstName: reporterUsers.firstName,
      reporterLastName: reporterUsers.lastName,
      reporterStaffSlug: reporterStaff.slug,
      authorStaffSlug: authorStaff.slug,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(users, eq(articles.authorId, users.id))
    .leftJoin(reporterUsers, eq(articles.reporterId, reporterUsers.id))
    .leftJoin(reporterStaff, and(eq(articles.reporterId, reporterStaff.userId), eq(reporterStaff.isActive, true), inArray(reporterStaff.staffType, ["reporter", "writer", "opinion_author", "content_creator"])))
    .leftJoin(authorStaff, and(eq(articles.authorId, authorStaff.userId), eq(authorStaff.isActive, true), inArray(authorStaff.staffType, ["reporter", "writer", "opinion_author", "content_creator"])))
    .where(where!)
    .limit(1);
  if (!row) return null;
  const [hero] = row.status === "published" ? await db.select({
    alt: articleMediaAssets.altText, caption: articleMediaAssets.captionPlain,
    captionHtml: articleMediaAssets.captionHtml, source: articleMediaAssets.sourceName,
  }).from(articleMediaAssets).where(and(eq(articleMediaAssets.articleId, row.id),
    eq(articleMediaAssets.locale, "ar"), eq(articleMediaAssets.displayOrder, 0),
    eq(articleMediaAssets.moderationStatus, "approved"))).orderBy(articleMediaAssets.id).limit(1) : [];
  return { ...row, imageAlt: hero?.alt || row.seo?.imageAltText || row.title,
    imageCaption: hero?.caption || htmlToPlainText(hero?.captionHtml || "") || null,
    imageSource: hero?.source || null };

}

async function buildArArticlePayload(
  row: NonNullable<Awaited<ReturnType<typeof fetchArArticle>>>,
  slug: string,
  canonical: string,
) {
  canonical = `${SITE_URL}${await resolveArchiveCanonical(row.englishSlug || row.slug || slug) || new URL(canonical).pathname}`;
  const seoData = (row.seo as any) || {};
  const title = row.title || seoData.metaTitle || "";
  // Description priority mirrors seoInjector.ts: editorial metaDescription, then
  // the AI summary (so the smart summary appears in shares), then the excerpt.
  const description = trunc(
    seoData.metaDescription || row.aiSummary || row.excerpt || title,
    220,
  );
  // Byline prefers the chosen reporter over the staff author, then the brand.
  const reporterName = (normalizeBylineName(row.reporterFirstName, row.reporterLastName) || "");
  const editorName = (normalizeBylineName(row.authorFirstName, row.authorLastName) || "");
  const author = reporterName || editorName || ARTICLE_BRAND.ar.name;
  const authorPerson = buildArticleAuthorPerson(SITE_URL, {
    reporterName,
    editorName,
    reporterId: row.reporterId,
    reporterStaffSlug: row.reporterStaffSlug,
    authorId: row.authorId,
    authorStaffSlug: row.authorStaffSlug,
    fallbackName: ARTICLE_BRAND.ar.name,
  });
  // مقالات المونديال تربط للهب برابط يراه الزاحف — يبني الرسم الداخلي الذي
  // يدفع /world-cup كرابط فرعي (sitelink) ويغذي ترتيبه للكلمة المفتاحية.
  const worldCupHubLink = isWorldCupTitle(title)
    ? buildLinkListHtml("تغطية كأس العالم 2026", [
        {
          href: "/world-cup",
          title: "كأس العالم 2026 — نتائج مباشرة وجدول المباريات وترتيب المجموعات",
        },
      ])
    : undefined;
  // موعد الخدمة (/services/*) للزاحف حين تُخدم قشرة SPA بدل web-next؛ متن seo-bundle يحمله فقرةً.
  const serviceLink = serviceLinkForArticle({ title: row.title, categorySlug: row.categorySlug, articleType: row.articleType });
  const serviceLinks = serviceLink
    ? [
        { href: serviceLink.path, title: serviceLink.label },
        ...(serviceLink.topicHub && serviceLink.topicHub.href !== serviceLink.path ? [serviceLink.topicHub] : []),
        ...articleGuides(serviceLink.id),
      ]
    : [];
  const serviceDateLink = serviceLink
    ? buildLinkListHtml(serviceLink.guideOnly ? "دليل سبق" : "مواعيدك", serviceLinks)
    : undefined;

  const [siblingEnSlug, siblingUrSlug] = row.id
    ? await Promise.all([resolveEnSiblingSlug(row.id), resolveUrSiblingSlug(row.id)])
    : [null, null];

  const meta = articleMetaPayload({
    lang: "ar",
    title,
    description,
    image: abs(row.imageUrl),
    canonical,
    englishSlug: row.englishSlug,
    siblingEnSlug,
    siblingUrSlug,
    slug,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    editorialMetadata: row.seoMetadata,
    articleType: row.articleType,
    status: row.status,
    author,
    authorPerson,
    section: row.categoryName,
    keywords: Array.isArray(seoData.keywords) ? seoData.keywords : [],
    contentHtml: row.content,
    semanticHtml:
      [
        buildSemanticHtml({
          title,
          excerpt: row.excerpt || row.aiSummary || "",
          content: row.content || "",
          publishedAt: row.publishedAt,
          modifiedAt: getPublicEditorialModifiedAt(row.publishedAt, row.seoMetadata),
          author, authorHref: authorPerson["@type"] === "Person" && typeof authorPerson.url === "string" ? authorPerson.url : undefined,
          articleType: row.articleType, imageAlt: row.imageAlt, imageCaption: row.imageCaption,
          imageSource: row.imageSource, isAiGeneratedImage: row.isAiGeneratedImage,
        }),
        worldCupHubLink,
        serviceDateLink,
      ]
        .filter(Boolean)
        .join("") || undefined,
  });
  return { ...meta, heroPreload: buildArticleHeroPreload(row) };
}

/** English-table article lookup with byline join. */
async function fetchEnArticle(slug: string) {
  const where = or(eq(enArticles.englishSlug, slug), eq(enArticles.slug, slug));
  const [row] = await db
    .select({
      title: enArticles.title,
      slug: enArticles.slug,
      englishSlug: enArticles.englishSlug,
      excerpt: enArticles.excerpt,
      aiSummary: enArticles.aiSummary,
      content: enArticles.content,
      imageUrl: enArticles.imageUrl,
      publishedAt: enArticles.publishedAt,
      updatedAt: enArticles.updatedAt,
      status: enArticles.status,
      seo: enArticles.seo,
      seoMetadata: enArticles.seoMetadata,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
      id: enArticles.id,
      categoryId: enArticles.categoryId,
      categoryName: enCategories.name,
      categorySlug: enCategories.slug,
      categoryColor: enCategories.color,
    })
    .from(enArticles)
    .leftJoin(users, eq(enArticles.authorId, users.id))
    .leftJoin(enCategories, and(eq(enArticles.categoryId, enCategories.id), eq(enCategories.status, "active")))
    .where(where!)
    .limit(1);
  return row || null;
}

/** EN translation slug linked via seoMetadata.sourceArticleId. */
async function resolveEnSiblingSlug(arabicArticleId: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: enArticles.slug, englishSlug: enArticles.englishSlug })
    .from(enArticles)
    .where(
      and(
        eq(enArticles.status, "published"),
        sql`${enArticles.seoMetadata}->>'sourceArticleId' = ${arabicArticleId}`,
      ),
    )
    .limit(1);
  return row ? (row.englishSlug || row.slug) : null;
}

/** UR translation slug linked via seoMetadata.sourceArticleId. */
async function resolveUrSiblingSlug(arabicArticleId: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: urArticles.slug, englishSlug: urArticles.englishSlug })
    .from(urArticles)
    .where(
      and(
        eq(urArticles.status, "published"),
        sql`${urArticles.seoMetadata}->>'sourceArticleId' = ${arabicArticleId}`,
      ),
    )
    .limit(1);
  return row ? (row.englishSlug || row.slug) : null;
}

function sourceArticleIdOf(seoMetadata: unknown): string | null {
  const id = seoMetadata && typeof seoMetadata === "object"
    ? (seoMetadata as { sourceArticleId?: unknown }).sourceArticleId
    : undefined;
  return typeof id === "string" && id ? id : null;
}

/** Arabic canonical slug for an EN/UR row (via sourceArticleId, else same-slug if live). */
async function resolveArSiblingSlug(
  seoMetadata: unknown,
  fallbackSlug: string,
): Promise<string | null> {
  const sourceId =
    seoMetadata && typeof seoMetadata === "object"
      ? (seoMetadata as { sourceArticleId?: string }).sourceArticleId
      : undefined;
  if (sourceId) {
    const [row] = await db
      .select({ englishSlug: articles.englishSlug, slug: articles.slug })
      .from(articles)
      .where(and(eq(articles.id, sourceId), eq(articles.status, "published")))
      .limit(1);
    if (row) return row.englishSlug || row.slug;
  }
  const [row] = await db
    .select({ englishSlug: articles.englishSlug, slug: articles.slug })
    .from(articles)
    .where(
      and(
        or(eq(articles.englishSlug, fallbackSlug), eq(articles.slug, fallbackSlug)),
        eq(articles.status, "published"),
      ),
    )
    .limit(1);
  return row ? (row.englishSlug || row.slug) : null;
}

async function buildEnArticlePayload(
  row: NonNullable<Awaited<ReturnType<typeof fetchEnArticle>>>,
  slug: string,
) {
  const seoData = (row.seo as any) || {};
  const title = row.title || seoData.metaTitle || "";
  const description = trunc(
    seoData.metaDescription || row.aiSummary || row.excerpt || title,
    220,
  );
  // حساب «صحيفة سبق» وأي اسم بلا حروف لاتينية يظهر في الصفحة الإنجليزية
  // باسم النشرة "Sabq News" كجهة ناشرة، لا كاسم عربي داخل بيانات إنجليزية.
  const authorName = (normalizeBylineName(row.authorFirstName, row.authorLastName) || "");
  const authorIsLatin = /[A-Za-z]/.test(authorName);
  const author = authorIsLatin ? authorName : ARTICLE_BRAND.en.name;
  const enCanonicalSlug = row.englishSlug || slug;
  const enSourceId = sourceArticleIdOf(row.seoMetadata);
  const [siblingArSlug, siblingUrSlug] = await Promise.all([
    resolveArSiblingSlug(row.seoMetadata, enCanonicalSlug),
    enSourceId ? resolveUrSiblingSlug(enSourceId) : Promise.resolve(null),
  ]);
  return articleMetaPayload({
    lang: "en",
    title,
    description,
    image: abs(row.imageUrl),
    canonical: `${SITE_URL}/en/article/${enCanonicalSlug}`,
    englishSlug: row.englishSlug,
    siblingArSlug,
    siblingUrSlug,
    slug,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    status: row.status,
    author,
    authorPerson: authorIsLatin ? undefined : { "@type": "Organization", name: ARTICLE_BRAND.en.name, url: `${SITE_URL}/en` },
    section: row.categoryName,
    keywords: Array.isArray(seoData.keywords) ? seoData.keywords : [],
    contentHtml: row.content,
    semanticHtml: buildSemanticHtml({
      title,
      excerpt: row.excerpt || row.aiSummary || "",
      content: row.content || "",
      publishedAt: row.publishedAt,
      imageCaption: getEnHeroImageText(row.seo, title).caption,
    }),
  });
}

/** Urdu-table article lookup with byline join. */
async function fetchUrArticle(slug: string) {
  const where = or(eq(urArticles.englishSlug, slug), eq(urArticles.slug, slug));
  const [row] = await db
    .select({
      id: urArticles.id,
      categoryId: urCategories.id,
      categoryName: urCategories.name,
      categorySlug: urCategories.slug,
      title: urArticles.title,
      slug: urArticles.slug,
      englishSlug: urArticles.englishSlug,
      excerpt: urArticles.excerpt,
      aiSummary: urArticles.aiSummary,
      content: urArticles.content,
      imageUrl: urArticles.imageUrl,
      publishedAt: urArticles.publishedAt,
      updatedAt: urArticles.updatedAt,
      status: urArticles.status,
      seo: urArticles.seo,
      seoMetadata: urArticles.seoMetadata,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
    })
    .from(urArticles)
    .leftJoin(users, eq(urArticles.authorId, users.id))
    .leftJoin(urCategories, and(eq(urArticles.categoryId, urCategories.id), eq(urCategories.status, "active")))
    .where(where!)
    .limit(1);
  return row || null;
}

async function buildUrArticlePayload(
  row: NonNullable<Awaited<ReturnType<typeof fetchUrArticle>>>,
  slug: string,
) {
  const seoData = (row.seo as any) || {};
  const title = row.title || seoData.metaTitle || "";
  const description = trunc(
    seoData.metaDescription || row.aiSummary || row.excerpt || title,
    220,
  );
  const author =
    (normalizeBylineName(row.authorFirstName, row.authorLastName) || "") ||
    ARTICLE_BRAND.ur.name;
  const urCanonicalSlug = row.englishSlug || slug;
  const urSourceId = sourceArticleIdOf(row.seoMetadata);
  // ترجمات الأوردو (seoMetadata.sourceArticleId) فقط تُربط بالعربي والإنجليزي؛
  // الصفوف اليدوية القديمة تبقى بلا روابط بديلة كما كانت.
  const [siblingArSlug, siblingEnSlug] = urSourceId
    ? await Promise.all([
        resolveArSiblingSlug(row.seoMetadata, urCanonicalSlug),
        resolveEnSiblingSlug(urSourceId),
      ])
    : [null, null];
  return articleMetaPayload({
    lang: "ur",
    title,
    description,
    image: abs(row.imageUrl),
    canonical: `${SITE_URL}/ur/article/${urCanonicalSlug}`,
    englishSlug: row.englishSlug,
    siblingArSlug,
    siblingEnSlug,
    slug,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    status: row.status,
    author,
    section: row.categoryName,
    keywords: Array.isArray(seoData.keywords) ? seoData.keywords : [],
    contentHtml: row.content,
    semanticHtml: buildSemanticHtml({
      title,
      excerpt: row.excerpt || row.aiSummary || "",
      content: row.content || "",
      publishedAt: row.publishedAt,
    }),
  });
}

// Locale of a path by its prefix: /en* → English, /ur* → Urdu, else Arabic.
// Drives the locale-correct default meta so unhandled English/Urdu surfaces
// (homepage, news, static pages…) never fall back to an Arabic <title>.
function localeOfPath(path: string): "ar" | "en" | "ur" {
  if (path === "/en" || path.startsWith("/en/")) return "en";
  if (path === "/ur" || path.startsWith("/ur/")) return "ur";
  return "ar";
}

// Per-language site-level defaults (title/description/locale/site name) used as
// the catch-all when no specific route handler matches.
const DEFAULT_SITE_META = {
  ar: {
    title: "سبق الذكية",
    description: "منصة إخبارية ذكية مدعومة بالذكاء الاصطناعي",
    locale: "ar_SA",
    siteName: ARTICLE_BRAND.ar.name,
  },
  en: {
    title: "Sabq News — Smart AI-Powered News",
    description: "Sabq News — a smart, AI-powered news platform delivering the latest from Saudi Arabia and the world.",
    locale: "en_US",
    siteName: ARTICLE_BRAND.en.name,
  },
  ur: {
    title: "سبق نیوز — اے آئی سے چلنے والا اسمارٹ نیوز پلیٹ فارم",
    description: "سبق نیوز — ایک اسمارٹ، اے آئی سے چلنے والا نیوز پلیٹ فارم جو سعودی عرب اور دنیا بھر کی تازہ ترین خبریں فراہم کرتا ہے۔",
    locale: "ur_PK",
    siteName: ARTICLE_BRAND.ur.name,
  },
} as const;

function defaultMeta(path: string) {
  const d = DEFAULT_SITE_META[localeOfPath(path)];
  return {
    title: d.title,
    description: d.description,
    // صورة المشاركة الأفقية 1200×630 بدل icon.png المربعة (1024×1024) التي
    // كانت تظهر معاينة ضعيفة في واتساب وX مع summary_large_image.
    image: BRAND_OG_IMAGE,
    imageWidth: 1200,
    imageHeight: 630,
    canonical: `${SITE_URL}${path === "/" ? "" : path}`,
    robots: "index,follow",
    type: "website",
    locale: d.locale,
    siteName: d.siteName,
  };
}

// مسار لا تعرفه SPA (مقطعه الأول خارج App.tsx) → 404 حقيقي بدل 200 مع
// index,follow (Soft 404). وسيط Pages يقرأ `status` ويعيد القشرة بالحالة 404،
// فيرى المتصفح صفحة NotFound نفسها. لا canonical لصفحة غير موجودة.
function notFoundMeta(path: string) {
  const locale = localeOfPath(path);
  return {
    ...defaultMeta(path),
    title: locale === "en" ? "Page not found — Sabq" : locale === "ur" ? "صفحہ نہیں ملا — سبق" : "الصفحة غير موجودة | سبق",
    canonical: "",
    robots: "noindex, follow",
    status: 404,
  };
}

// Localized landing pages (English + Urdu) that have a dedicated SPA route but
// no dynamic DB-backed handler. Mirrors the English/Urdu entries in
// seoInjector.ts STATIC_INDEXABLE_PAGES so the edge injector (production) emits
// the correct-language <title>/description instead of the Arabic default.
const LOCALIZED_STATIC_PAGES: Record<
  string,
  { title: string; desc: string; locale: string; siteName: string; image?: string; robots?: string }
> = {
  // English
  // "/en" intentionally NOT here: it has a dynamic ROUTE_HANDLERS entry that
  // injects the EN discovery-hub links (staticPageMeta wins over handlers, so
  // listing it here would strip those links again).
  "/en/news": { title: "Latest News — Sabq", desc: "Browse the latest breaking news and updates on Sabq News.", locale: "en_US", siteName: "Sabq News" },
  "/en/categories": { title: "Categories — Sabq", desc: "Browse all news categories on Sabq.", locale: "en_US", siteName: "Sabq News" },
  "/en/about": { title: "About — Sabq", desc: "Learn about Sabq News.", locale: "en_US", siteName: "Sabq News" },
  "/en/privacy": { title: "Privacy Policy — Sabq", desc: "Privacy policy of Sabq News.", locale: "en_US", siteName: "Sabq News" },
  "/en/terms": { title: "Terms of Use — Sabq", desc: "Terms of use for Sabq News.", locale: "en_US", siteName: "Sabq News" },
  "/en/accessibility-statement": { title: "Accessibility Statement — Sabq", desc: "Accessibility statement of Sabq News.", locale: "en_US", siteName: "Sabq News" },
  "/en/daily-brief": { title: "Daily Brief — Sabq", desc: "A daily roundup of the most important news from Sabq.", locale: "en_US", siteName: "Sabq News" },
  "/en/moment-by-moment": { title: "Moment by Moment — Sabq", desc: "Live coverage of breaking events from Sabq News.", locale: "en_US", siteName: "Sabq News" },
  // Arabic — parity with seoInjector.ts STATIC_INDEXABLE_PAGES, limited to
  // routes App.tsx actually renders. Before this, every Arabic institutional
  // page reached crawlers with the generic «سبق الذكية» title. Pages that also
  // need crawlable body text (/about, /ai-policy, /opinion, /moment-by-moment,
  // /daily-brief) are ROUTE_HANDLERS below, NOT here (a static entry wins).
  "/categories": { title: "التصنيفات — سبق", desc: "استكشف تصنيفات الأخبار في صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/privacy": { title: "سياسة الخصوصية — سبق", desc: "سياسة خصوصية صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/terms": { title: "شروط الاستخدام — سبق", desc: "شروط استخدام صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/contact": { title: "اتصل بنا — سبق", desc: "تواصل مع فريق صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/accessibility-statement": { title: "بيان إمكانية الوصول — سبق", desc: "بيان إمكانية الوصول في صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/shorts": { title: "أخبار قصيرة — سبق", desc: "أخبار سريعة ومختصرة من صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/rss": { title: "خلاصات RSS — سبق", desc: "خلاصات RSS لأخبار صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/developers": { title: "المطورون — سبق", desc: "موارد المطورين على صحيفة سبق الإلكترونية", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  // "/news" is a ROUTE_HANDLERS entry (live description + crawlable links).
  "/newsletter": { title: "النشرة الإخبارية — سبق", desc: "اشترك في نشرة سبق الإخبارية لتصلك أهم الأخبار والمستجدات يوميًا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  "/infath": { title: "مزادات إنفاذ العقارية هذا الأسبوع — سبق", desc: "جدول المزادات العقارية التي يشرف عليها مركز الإسناد والتصفية «إنفاذ» هذا الأسبوع: المواعيد والمدن والأصول وحصاد المبيعات، محدثًا أسبوعيًا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  // صفحتا القيادة (client/src/pages/leaders/leaderProfiles.ts — العنوان والوصف نفسهما هناك).
  // صورة المشاركة: الصورة الرسمية المعروضة في الصفحة مع الاسم واللقب، 1200×630 في client/public/og/.
  "/leaders/king-salman": { title: "خادم الحرمين الشريفين الملك سلمان بن عبدالعزيز آل سعود | سبق", desc: "سيرة خادم الحرمين الشريفين الملك سلمان بن عبدالعزيز آل سعود، سابع ملوك المملكة العربية السعودية: المسيرة من إمارة الرياض إلى الحكم، والقرارات التاريخية، والعمل الإنساني. المصدر: سعوديبيديا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name, image: `${SITE_URL}/og/leader-king-salman.jpg` },
  "/leaders/crown-prince": { title: "صاحب السمو الملكي الأمير محمد بن سلمان بن عبدالعزيز آل سعود ولي العهد رئيس مجلس الوزراء | سبق", desc: "سيرة صاحب السمو الملكي الأمير محمد بن سلمان بن عبدالعزيز آل سعود ولي العهد رئيس مجلس الوزراء: المسيرة، والمناصب، ورؤية السعودية 2030، والمشاريع الكبرى. المصدر: سعوديبيديا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name, image: `${SITE_URL}/og/leader-crown-prince.jpg` },
  // صفحتا الانضمام: صورة مشاركة خاصة بكل صفحة (شعار سبق + شخصية الصفحة + عنوانها)
  // في client/public/og/ تقدمها Pages مباشرة، مقاس 1200×630.
  "/correspondent/register": { title: "انضم مراسلًا — كن عين سبق في مدينتك | سبق", desc: "انضم إلى مراسلي سبق في مناطق المملكة، وانشر أخبارك باسمك بعد مراجعة فريق التحرير. قدّم طلبك في 5 دقائق تقريبًا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name, image: `${SITE_URL}/og/correspondent-register.jpg` },
  "/opinion-author/register": { title: "انضم كاتب رأي — اكتب رأيك على منبر سبق | سبق", desc: "انضم إلى كتّاب الرأي في سبق، وتُنشر مقالاتك باسمك وصورتك بعد مراجعة فريق التحرير. قدّم طلبك في 4 دقائق تقريبًا.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name, image: `${SITE_URL}/og/opinion-author-register.jpg` },
  "/publisher/register": { title: "سجّل ناشرًا في سبق — للجهات والأفراد | سبق", desc: "انشر أخبارك على منصة سبق باسم جهتك أو باسمك. يراجع فريق سبق طلبك، وتصلك بيانات الدخول على بريدك. التسجيل في دقائق.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name, image: `${SITE_URL}/og/publisher-register.jpg`, robots: "noindex, follow" },
  "/ai": { title: "iFox — مساعد سبق الذكي", desc: "iFox هو مساعد سبق الذكي للأخبار والمعلومات والإجابات الفورية.", locale: "ar_SA", siteName: ARTICLE_BRAND.ar.name },
  // Urdu
  // "/ur" intentionally NOT here: it has a dynamic ROUTE_HANDLERS entry that
  // injects the UR discovery-hub links (staticPageMeta wins over handlers).
  "/ur/categories": { title: "زمرے — سبق نیوز", desc: "سبق نیوز کے تمام خبری زمرے دیکھیں۔", locale: "ur_PK", siteName: "سبق نیوز" },
  "/ur/moment-by-moment": { title: "لمحہ بہ لمحہ — سبق نیوز", desc: "اہم واقعات کی تازہ ترین خبریں لمحہ بہ لمحہ۔", locale: "ur_PK", siteName: "سبق نیوز" },
  "/ur/about": { title: "ہمارے بارے میں — سبق نیوز", desc: "سبق نیوز اور اس کے ادارتی مشن کے بارے میں جانیں۔", locale: "ur_PK", siteName: "سبق نیوز" },
  "/ur/terms": { title: "استعمال کی شرائط — سبق نیوز", desc: "سبق نیوز کے استعمال کی شرائط پڑھیں۔", locale: "ur_PK", siteName: "سبق نیوز" },
  "/ur/privacy": { title: "رازداری کی پالیسی — سبق نیوز", desc: "سبق نیوز کی رازداری کی پالیسی پڑھیں۔", locale: "ur_PK", siteName: "سبق نیوز" },
  "/ur/news": { title: "تازہ خبریں — سبق نیوز", desc: "سبق نیوز پر تازہ ترین خبریں اور بریکنگ نیوز پڑھیں۔", locale: "ur_PK", siteName: "سبق نیوز" },
};

function staticPageMeta(path: string) {
  const entry = LOCALIZED_STATIC_PAGES[path];
  if (!entry) return null;
  return {
    title: entry.title,
    description: entry.desc,
    image: entry.image ?? BRAND_OG_IMAGE,
    imageWidth: 1200,
    imageHeight: 630,
    canonical: `${SITE_URL}${path}`,
    robots: entry.robots ?? "index,follow",
    type: "website",
    locale: entry.locale,
    siteName: entry.siteName,
    ...(path === "/contact" ? { semanticHtml: buildLinkListHtml("خدمات الجهات", COMMERCIAL_LINKS) } : {}),
  };
}

interface RouteHandler {
  pattern: RegExp;
  handle: (match: RegExpMatchArray) => Promise<any | null>;
}

/**
 * Keyword/tag landing meta. Parity port of seoInjector.ts handleKeywordPage:
 * resolves the tag by slug, and — crucially — returns `noindex, follow` when no
 * PUBLISHED article carries the tag. Without this the edge fallback marked every
 * /keyword/* (even nonexistent ones) `index,follow`, minting thin/soft-404
 * indexable pages. Title prefers the real tag name when content exists.
 */
async function buildKeywordMeta(slug: string, isEn: boolean) {
  const [tag] = await db
    .select({ id: tags.id, nameAr: tags.nameAr, nameEn: tags.nameEn })
    .from(tags)
    .where(and(eq(tags.slug, slug), eq(tags.status, "active")))
    .limit(1);
  // الأخبار تصل الوسم من طريقين: article_tags، أو اسمه في كلمات الخبر (seo.keywords)
  // كما في صفحة الوسم نفسها (keywordService). للعربية يُحسب الطريقان، والإنجليزية كما كانت.
  const keywordValues = tag && !isEn ? [...new Set([tag.nameAr, slug].filter((v): v is string => Boolean(v)))] : [];
  const countRows = tag
    ? await db.execute(sql`
        SELECT count(*)::int AS n FROM (
          SELECT a.id FROM article_tags at JOIN articles a ON a.id = at.article_id
          WHERE at.tag_id = ${tag.id} AND a.status = 'published'
          ${sql.join(keywordValues.map((v) => sql`UNION SELECT a.id FROM articles a WHERE a.status = 'published' AND (a.seo -> 'keywords') @> to_jsonb(${v}::text)`), sql` `)}
          LIMIT 50
        ) x
      `)
    : null;
  const publishedCount = Number(((countRows as any)?.rows ?? countRows ?? [])[0]?.n || 0);
  const row = tag ? { ...tag, publishedCount } : undefined;
  const minPublishedArticles =
    TOPIC_HUBS.find((hub) => hub.slug === slug)?.minPublishedArticles ?? 3;
  const hasContent = publishedCount >= minPublishedArticles;
  const display =
    (isEn ? row?.nameEn : row?.nameAr) ||
    slug.replace(/[-_]+/g, " ");
  let semanticHtml: string | undefined;
  if (hasContent && row?.id) {
    const latestRows = isEn
      ? await db
          .select({ slug: articles.slug, englishSlug: articles.englishSlug, title: articles.title })
          .from(articleTags)
          .innerJoin(tags, eq(tags.id, articleTags.tagId))
          .innerJoin(articles, eq(articles.id, articleTags.articleId))
          .where(and(eq(tags.id, row.id), eq(tags.status, "active"), eq(articles.status, "published")))
          .orderBy(desc(articles.publishedAt))
          .limit(20)
      : (await getArticlesByKeyword(slug)).articles;
    semanticHtml = buildLinkListHtml(
      isEn ? `Latest ${display} articles` : `أحدث أخبار ${display}`,
      latestRows.map((article: { slug: string; englishSlug: string | null; title: string | null }) => ({
        href: `/article/${article.englishSlug || article.slug}`,
        title: article.title || "",
      })),
    );
  }
  return {
    title: isEn ? `${display} — Sabq` : `${display} — سبق`,
    description: isEn
      ? `Latest news and articles tagged with ${display} on Sabq News.`
      : `أحدث الأخبار والمقالات المتعلقة بـ ${display} على صحيفة سبق الإلكترونية.`,
    image: BRAND_OG_IMAGE,
    canonical: `${SITE_URL}${isEn ? "/en" : ""}/keyword/${encodeURIComponent(slug)}`,
    robots: hasContent ? "index,follow" : "noindex, follow",
    type: "website",
    locale: isEn ? "en_US" : "ar_SA",
    semanticHtml,
  };
}

/**
 * Reporter/author profile meta. Parity port of seoInjector.ts
 * handleReporterPage: looked up by users.id. Returns `noindex, follow` when the
 * id doesn't resolve (was `index,follow` on the generic edge fallback).
 */
async function buildReporterMeta(idOrSlug: string, isEn: boolean) {
  const [row] = await db
    .select({
      slug: staff.slug,
      userId: staff.userId,
      name: staff.name,
      nameAr: staff.nameAr,
      title: staff.title,
      titleAr: staff.titleAr,
      bio: staff.bio,
      bioAr: staff.bioAr,
      profileImage: staff.profileImage,
      userProfileImage: users.profileImageUrl,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(staff)
    .leftJoin(users, eq(staff.userId, users.id))
    .where(and(
      or(eq(staff.slug, idOrSlug), eq(staff.userId, idOrSlug)),
      eq(staff.isActive, true),
      inArray(staff.staffType, ["reporter", "writer", "opinion_author", "content_creator"]),
    ))
    .limit(1);

  const profileSlug = row?.slug || row?.userId || idOrSlug;
  const canonical = reporterProfileUrl(SITE_URL, profileSlug, isEn ? "en" : "ar");

  if (!row) {
    return {
      title: isEn ? "Reporter — Sabq" : "كاتب — سبق",
      description: isEn
        ? "Reporter profile on Sabq News."
        : "صفحة كاتب على صحيفة سبق الإلكترونية.",
      image: BRAND_OG_IMAGE,
      canonical,
      robots: "noindex, follow",
      type: "profile",
      locale: isEn ? "en_US" : "ar_SA",
    };
  }

  const fullName = normalizeBylineName(isEn ? row.name : row.nameAr)
    || normalizeBylineName(row.firstName, row.lastName)
    || profileSlug;
  const bioText = (isEn ? row.bio : row.bioAr) || "";
  const description = isEn
    ? (bioText.slice(0, 220) || `Articles by ${fullName} on Sabq News.`)
    : (bioText.slice(0, 220) || `مقالات وأخبار الكاتب ${fullName} على صحيفة سبق الإلكترونية.`);
  const rawImage = row.profileImage || row.userProfileImage || "";
  const image = rawImage ? abs(rawImage) : BRAND_OG_IMAGE;
  const jobTitle = (isEn ? row.title : row.titleAr) || (isEn ? "Sabq Contributor" : "كاتب — سبق");
  const person = buildPersonJsonLd({
    name: fullName,
    url: canonical,
    image,
    description,
    jobTitle,
    worksFor: isEn ? SABQ_ORG_EN : SABQ_ORG_AR,
  });

  // Crawlable body: the profile HTML reached crawlers with an empty #root
  // (title + ProfilePage only). Same owner rule as storage.getReporterProfile.
  let semanticHtml: string | undefined;
  if (!isEn && row.userId) {
    const recent = await db
      .select({ slug: articles.slug, englishSlug: articles.englishSlug, title: articles.title })
      .from(articles)
      .where(and(
        eq(articles.status, "published"),
        or(eq(articles.reporterId, row.userId), eq(articles.authorId, row.userId)),
      ))
      .orderBy(desc(articles.publishedAt))
      .limit(20);
    semanticHtml = hiddenIntroHtml(fullName, [jobTitle, bioText])
      + (buildLinkListHtml(`أحدث أخبار ${fullName}`, recent.map((r) => ({
        href: `/article/${r.englishSlug || r.slug}`,
        title: r.title || "",
      }))) || "");
  }

  return {
    title: isEn ? `${fullName} — Sabq` : `${fullName} — سبق`,
    description,
    image,
    canonical,
    robots: "index, follow, max-image-preview:large",
    semanticHtml,
    type: "profile",
    locale: isEn ? "en_US" : "ar_SA",
    jsonLd: buildProfilePageJsonLd({
      name: fullName,
      url: canonical,
      description,
      image,
      person,
    }),
  };
}

/** Existing public author service; never expose a member without published work. */
async function buildAuthorMeta(name: string, page: number) {
  const result = await getAuthorPageByName(name, { page, limit: 18 });
  if (!result || !result.stats.articleCount || (page > 1 && !result.recentArticles.length)) return null;
  const { author } = result;
  const path = `/author/${encodeURIComponent(normalizeBylineName(author.name) || name.trim())}`;
  const canonical = `${SITE_URL}${archiveHref(path, page)}`;
  const description = trunc(author.bio || `أخبار ومقالات ${author.name} على صحيفة سبق.`, 220);
  const person = buildPersonJsonLd({ name: author.name, url: `${SITE_URL}${path}`,
    description, ...(author.avatarUrl ? { image: abs(author.avatarUrl) } : {}) });
  const links = result.recentArticles.map(a => ({ href: `/article/${a.englishSlug || a.slug}`, title: a.title }));
  if (page > 1) links.push({ href: archiveHref(path, page - 1), title: "الصفحة السابقة" });
  if (result.pagination.hasMore) links.push({ href: archiveHref(path, page + 1), title: "الصفحة التالية" });
  return {
    title: `${author.name}${page > 1 ? ` — الصفحة ${page}` : ""} | سبق`, description,
    canonical, image: author.avatarUrl ? abs(author.avatarUrl) : BRAND_OG_IMAGE,
    robots: "index,follow", type: "profile", locale: "ar_SA",
    jsonLd: buildProfilePageJsonLd({ name: author.name, url: canonical, description, person }),
    semanticHtml: `<section style="position:absolute;left:-9999px" aria-hidden="true"><h1>${escapeHtml(author.name)}</h1><p>${escapeHtml(author.bio || "")}</p></section>` + (buildLinkListHtml("مقالات الكاتب", links) || ""),
  };
}

// Crawler-visible body for Arabic hub/institutional pages that previously
// reached every crawler with an empty #root (1 visible character). Same hidden
// block pattern as the other hubs: React replaces #root on hydrate.
function hiddenIntroHtml(heading: string, paragraphs: string[]): string {
  const body = paragraphs.filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join("");
  return `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>${escapeHtml(heading)}</h1>${body}</section>`;
}

const COMMERCIAL_LINKS = [
  { href: "/advertise", title: AD_TITLE },
  { href: "/publishers", title: PUBLISHER_TITLE },
];
const INSTITUTIONAL_LINKS = [
  ...COMMERCIAL_LINKS,
  { href: "/about", title: "من نحن" },
  { href: "/ai-policy", title: "سياسة استخدام الذكاء الاصطناعي" },
  { href: "/sabq-ai", title: "عقل سبق — الذكاء الاصطناعي في خدمة الصحافة" },
  { href: "/contact", title: "اتصل بنا" },
  { href: "/privacy", title: "سياسة الخصوصية" },
  { href: "/terms", title: "شروط الاستخدام" },
];

async function latestArticleLinks(limit: number, articleType?: string) {
  const rows = await db
    .select({ slug: articles.slug, englishSlug: articles.englishSlug, title: articles.title })
    .from(articles)
    .where(articleType
      ? and(eq(articles.status, "published"), eq(articles.articleType, articleType))
      : eq(articles.status, "published"))
    .orderBy(desc(articles.publishedAt))
    .limit(limit);
  return rows.map((r) => ({ href: `/article/${r.englishSlug || r.slug}`, title: r.title || "" }));
}

function arabicHubMeta(path: string, title: string, description: string, semanticHtml: string | undefined) {
  return {
    title,
    description,
    image: BRAND_OG_IMAGE,
    imageWidth: 1200,
    imageHeight: 630,
    canonical: `${SITE_URL}${path}`,
    robots: "index,follow",
    type: "website",
    locale: "ar_SA",
    siteName: ARTICLE_BRAND.ar.name,
    semanticHtml,
  };
}

// Category landing LCP preload. CategoryLandingPage renders
// GET /api/categories/:slug/articles (default limit 50) through its default
// view (last 30 days, newest first) and gives index 0 `priority`. We re-run the
// API's own query shape (same WHERE/ORDER/LIMIT, narrow columns) and pick with
// the shared pickCategoryLandingLead, then build the URL with the same shared
// helper <ArticleMedia>/<OptimizedImage> use — a different URL would download
// the image twice. Any failure just omits the preload.
const CATEGORY_ARTICLES_API_LIMIT = 50;
const AI_CATEGORY_SLUGS = ["ai-news", "ai-insights", "ai-opinions", "ai-tools", "ai-voice"];
const categoryLeadColumns = {
  publishedAt: articles.publishedAt,
  updatedAt: articles.updatedAt,
  articleType: articles.articleType,
  imageUrl: articles.imageUrl,
  videoThumbnailUrl: articles.videoThumbnailUrl,
  thumbnailUrl: articles.thumbnailUrl,
  infographicBannerUrl: articles.infographicBannerUrl,
  videoUrl: articles.videoUrl,
};
async function buildCategoryLandingPreload(category: { id: string; slug: string; type: string; isIfoxCategory: boolean }) {
  try {
    const isSmart = category.type === "dynamic" || category.type === "smart";
    // storage.getArticles drops iFox categories unless the slug is an AI one;
    // with categoryId pinned that empties the whole list.
    if (!isSmart && category.isIfoxCategory && !AI_CATEGORY_SLUGS.includes(category.slug)) return undefined;
    const rows = isSmart
      ? await db
          .select(categoryLeadColumns)
          .from(articleSmartCategories)
          .innerJoin(articles, eq(articles.id, articleSmartCategories.articleId))
          .where(and(eq(articleSmartCategories.categoryId, category.id), eq(articles.status, "published")))
          .orderBy(desc(articleSmartCategories.score), desc(sql`COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})`))
          .limit(CATEGORY_ARTICLES_API_LIMIT)
      : await db
          .select(categoryLeadColumns)
          .from(articles)
          .where(and(
            eq(articles.categoryId, category.id),
            eq(articles.status, "published"),
            or(isNull(articles.articleType), ne(articles.articleType, "opinion")),
          ))
          .orderBy(desc(articles.displayOrder), desc(sql`COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})`), desc(articles.createdAt))
          .limit(CATEGORY_ARTICLES_API_LIMIT);
    const lead = pickCategoryLandingLead(rows);
    // Infographics render the standard card too (front image via getArticleCardImageSrc).
    if (!lead) return undefined;
    return buildCardImagePreload(lead);
  } catch (err) {
    console.warn("[edge-meta] category preload skipped:", (err as Error)?.message);
    return undefined;
  }
}

// seo-meta is public and unauthenticated. A row the public API would not serve
// (draft, scheduled, archived…) answers like a missing one — default meta with
// noindex — so its title, summary, image and byline stay as private as its
// body. seo-bundle already 404s these rows (security audit 2026-10-22).
function publishedRow<T extends { status: string | null }>(row: T | null | undefined): T | null {
  return row?.status === "published" ? row : null;
}

const HOME_LANGUAGES = [
  { lang: "ar", href: SITE_URL }, { lang: "en", href: SITE_URL + "/en" },
  { lang: "ur", href: SITE_URL + "/ur" }, { lang: "x-default", href: SITE_URL },
];

async function localizedMeta(lang: "en" | "ur", category?: string, page?: string) {
  const request = editionRequest({ lang, category, page });
  const b = request && await editionBundle(request);
  if (!b) return null;
  const en = lang === "en";
  const extra = b.pagination ? [
    { href: b.pagination.previousHref || "", title: en ? "Previous page" : "پچھلا صفحہ" },
    { href: b.pagination.nextHref || "", title: en ? "Next page" : "اگلا صفحہ" },
  ] : [
    { href: "/", title: "سبق العربية" },
    en ? { href: "/ur", title: "سبق اردو" } : { href: "/en", title: "Sabq English" },
  ];
  return {
    title: b.title, description: b.description, canonical: b.canonical,
    image: "heroImageUrl" in b && b.heroImageUrl ? abs(b.heroImageUrl) : BRAND_OG_IMAGE,
    robots: b.articles.length ? "index, follow, max-image-preview:large" : "noindex, follow",
    type: "website", locale: ARTICLE_BRAND[lang].locale, siteName: ARTICLE_BRAND[lang].name,
    hreflang: category ? undefined : HOME_LANGUAGES,
    heroPreload: category ? undefined : buildHeroImagePreload(editionHeroStories(b.articles, lang)[0]?.imageUrl),
    semanticHtml: buildLinkListHtml(b.name, [...b.sections, ...b.articles, ...extra]),
  };
}

const ROUTE_HANDLERS: RouteHandler[] = [
  // صفحة النادي العامة: /sports/club/:slug (أو المعرّف). العقد في
  // docs/systems/sports-tournaments/SYSTEM.md § صفحات البطولات والأندية.
  {
    pattern: /^\/sports\/club\/([^/?#]+)\/?$/,
    handle: async (m) => {
      const id = resolveClubId(safeDecode(m[1]));
      if (!id) return null;
      const t = await getTeamSeoMeta(id).catch(() => null);
      if (!t) return null;
      const path = clubPath(id);
      const parts: string[] = [];
      if (t.rank && t.points != null && t.competitionName) {
        parts.push(`يحتل ${t.name} المركز ${t.rank} برصيد ${t.points} نقطة في ${t.competitionName}.`);
      }
      if (t.founded) parts.push(`تأسّس عام ${t.founded}.`);
      if (t.venueName) parts.push(`ملعبه ${t.venueName}${t.venueCity ? ` في ${t.venueCity}` : ""}.`);
      parts.push(`نتائج ${t.name} ومبارياته القادمة وترتيبه وقائمة لاعبيه وأخباره على سبق.`);
      const description = trunc(parts.join(" "), 220);
      const news = await getSportsNews(t.name, 8, id).catch(() => []);
      return {
        title: `نادي ${t.name} — النتائج والترتيب والملعب | سبق`,
        description,
        image: `${SITE_URL}/api/sports/og/team/${id}`,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: SITE_URL + path,
        robots: isKnownClubId(id) ? "index,follow" : "noindex, follow",
        type: "website",
        locale: "ar_SA",
        siteName: ARTICLE_BRAND.ar.name,
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SportsTeam",
          name: t.name,
          sport: "Association football",
          url: SITE_URL + path,
          ...(t.logo ? { logo: abs(t.logo) } : {}),
          ...(t.founded ? { foundingDate: String(t.founded) } : {}),
          ...(t.venueName
            ? { location: { "@type": "StadiumOrArena", name: t.venueName, ...(t.venueCity ? { address: { "@type": "PostalAddress", addressLocality: t.venueCity } } : {}) } }
            : {}),
          ...(t.competitionName ? { memberOf: { "@type": "SportsOrganization", name: t.competitionName } } : {}),
        },
        semanticHtml: hiddenIntroHtml(`نادي ${t.name}`, [description])
          + (buildLinkListHtml(`أخبار ${t.name} على سبق`, news.map((a) => ({ href: a.href, title: a.title }))) || "")
          + (buildLinkListHtml("أندية دوري روشن", SPORTS_CLUB_SLUGS.filter((c) => c.id !== id).map((c) => ({ href: clubPath(c.id), title: `نادي ${c.name}` }))) || ""),
      };
    },
  },
  // صفحة البطولة العامة: /sports/league/:slug
  {
    pattern: /^\/sports\/league\/([^/?#]+)\/?$/,
    handle: async (m) => {
      const page = leaguePageBySlug(safeDecode(m[1]));
      if (!page) return null;
      const comp = getCompetition(page.comp);
      if (!comp) return null;
      const [table, scorers, history] = await Promise.all([
        getStandings(comp).catch(() => []),
        getTopScorers(comp).catch(() => []),
        getCompetitionHistory(comp).catch(() => null),
      ]);
      const parts: string[] = [page.intro];
      if (table[0]) parts.push(`المتصدر الآن ${table[0].team.name} برصيد ${table[0].points} نقطة.`);
      if (history?.champion?.name) parts.push(`حامل اللقب ${history.champion.name}.`);
      const description = trunc(parts.join(" "), 220);
      const path = leaguePath(page.slug);
      return {
        title: `${page.name} — الترتيب والهدافون وحامل اللقب | سبق`,
        description,
        image: BRAND_OG_IMAGE,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: SITE_URL + path,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        siteName: ARTICLE_BRAND.ar.name,
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SportsOrganization",
          name: page.name,
          sport: "Association football",
          description: page.intro,
          url: SITE_URL + path,
        },
        semanticHtml: hiddenIntroHtml(page.name, [page.intro, parts.slice(1).join(" ")])
          + (buildLinkListHtml(`ترتيب ${page.name}`, table.map((r) => ({ href: clubPath(r.team.id), title: `${r.rank}. ${r.team.name} — ${r.points} نقطة` }))) || "")
          + (buildLinkListHtml("الهدافون", scorers.slice(0, 10).map((s) => ({ href: clubPath(s.team.id), title: `${s.name} (${s.team.name}) — ${s.goals} أهداف` }))) || ""),
      };
    },
  },
  // صفحات الشخصيات والمدن والجهات (server/services/entityPagesService.ts).
  // كيان بلا أخبار في سبق: noindex (لا صفحة رقيقة في فهرس قوقل).
  {
    pattern: /^\/entity\/([^/?#]+)\/?$/,
    handle: async (m) => {
      const view = await getEntityPage(safeDecode(m[1])).catch(() => null);
      if (!view) return null;
      const { entity, articles: list, related, articleCount } = view;
      const p = entity.page;
      const path = entityPath(entity.slug);
      const heading = p.fullTitle || entity.name;
      const description = trunc(
        [p.role, p.lead].filter(Boolean).join(". ") || `آخر أخبار ${entity.name} على صحيفة سبق الإلكترونية.`,
        220,
      );
      const sameAs = p.sourceUrl ? [p.sourceUrl] : undefined;
      const jsonLd = p.kind === "person"
        ? { "@context": "https://schema.org", "@type": "Person", name: entity.name, alternateName: p.fullTitle, jobTitle: p.role, description, url: SITE_URL + path, sameAs }
        : p.kind === "body"
          ? { "@context": "https://schema.org", "@type": "Organization", name: entity.name, description, url: SITE_URL + path, sameAs }
          : { "@context": "https://schema.org", "@type": p.kind === "region" ? "AdministrativeArea" : "City", name: entity.name, description, url: SITE_URL + path, sameAs };
      return {
        title: `${entity.name}${p.role ? " — " + p.role : ""} | سبق`,
        description,
        image: entity.imageUrl ? abs(entity.imageUrl) : BRAND_OG_IMAGE,
        canonical: SITE_URL + path,
        robots: articleCount > 0 ? "index,follow" : "noindex, follow",
        type: p.kind === "person" ? "profile" : "website",
        locale: "ar_SA",
        siteName: ARTICLE_BRAND.ar.name,
        jsonLd,
        semanticHtml: hiddenIntroHtml(heading, [p.role || "", p.lead || ""])
          + (buildLinkListHtml(`آخر أخبار ${entity.name} على سبق`, list.map((a) => ({ href: a.href, title: a.title }))) || "")
          + (buildLinkListHtml("صفحات مرتبطة", [...related.map((r) => ({ href: r.href, title: r.name })), { href: "/entities", title: "دليل الشخصيات والجهات" }]) || ""),
      };
    },
  },
  {
    pattern: /^\/entities\/?$/,
    handle: async () => {
      const { items } = await getEntityIndex().catch(() => ({ items: [] as Awaited<ReturnType<typeof getEntityIndex>>["items"] }));
      const title = "دليل سبق للشخصيات والمدن والجهات";
      const description = "صفحات الأمراء والوزراء والمناطق والمدن والجهات السعودية، تجمع كل صفحة أخبار سبق عن صاحبها وتتحدث تلقائيًا.";
      return arabicHubMeta("/entities", `${title} | سبق`, description,
        hiddenIntroHtml(title, [description])
        + (buildLinkListHtml(title, items.map((i) => ({ href: entityPath(i.slug), title: `${i.name} — ${i.role || ENTITY_KIND_LABELS[i.kind as keyof typeof ENTITY_KIND_LABELS] || ""}` }))) || ""));
    },
  },
  {
    pattern: /^\/publishers$/,
    handle: async () => ({
      jsonLd: {
        "@context": "https://schema.org", "@type": "Service", name: PUBLISHER_TITLE,
        url: SITE_URL + "/publishers", description: PUBLISHER_DESCRIPTION,
        provider: { "@type": "NewsMediaOrganization", name: "صحيفة سبق الإلكترونية", url: SITE_URL },
      },
      ...arabicHubMeta("/publishers", PUBLISHER_TITLE, PUBLISHER_DESCRIPTION,
      hiddenIntroHtml(PUBLISHER_TITLE, [
        PUBLISHER_DESCRIPTION,
        ...PUBLISHER_PLANS.map(plan => plan.title + " — " + plan.description),
        "يُحدَّد السعر حسب الاتفاق مع فريق سبق. يخضع النشر لسياسة المراجعة والإفصاح. تقديم الطلب لا يضمن نشر المادة.",
      ]) + (buildLinkListHtml("خدمات الجهات", [
        { href: "/publisher/register", title: "سجّل جهتك" },
        { href: "/contact?service=publishers", title: "اطلب عرض سعر" },
        { href: "/advertise", title: AD_TITLE },
      ]) || "")),
    }),
  },
  {
    pattern: /^\/advertise$/,
    // لا أسعار للعلن ولا للزواحف (قراره 2026-12-15): الباقات تظهر للمعلن بعد التسجيل.
    handle: async () => arabicHubMeta("/advertise", AD_TITLE, AD_DESCRIPTION,
      hiddenIntroHtml(AD_TITLE, [AD_DESCRIPTION])
      + (buildLinkListHtml("الخدمات", [
        { href: "/advertise/register", title: "سجّل كمعلن" },
        { href: "/publishers", title: PUBLISHER_TITLE },
      ]) || "")),
  },
  {
    pattern: /^\/services\/([a-z0-9-]+)$/,
    handle: async (match) => buildServicePageEdgeMeta(match[1]),
  },
  {
    pattern: /^\/about$/,
    handle: async () => arabicHubMeta(
      "/about",
      "من نحن — سبق",
      "تعرف على صحيفة سبق الإلكترونية ورسالتها: صحيفة سعودية تأسست عام 2007، تغطي أخبار المملكة والخليج والعالم على مدار الساعة.",
      hiddenIntroHtml("من نحن — صحيفة سبق الإلكترونية", [
        "صحيفة سبق الإلكترونية صحيفة سعودية تأسست عام 2007، تغطي أخبار المملكة العربية السعودية والخليج والعالم على مدار الساعة باللغات العربية والإنجليزية والأردية.",
      ]) + (buildLinkListHtml("عن سبق", INSTITUTIONAL_LINKS) || ""),
    ),
  },
  {
    pattern: /^\/ai-policy$/,
    handle: async () => arabicHubMeta(
      "/ai-policy",
      "سياسة استخدام الذكاء الاصطناعي | سبق",
      AI_POLICY_INTRO,
      hiddenIntroHtml("سياسة استخدام الذكاء الاصطناعي", [
        AI_POLICY_INTRO,
        "المسموح:",
        ...AI_POLICY_ALLOWED.map((i) => `${i.title}: ${i.body}`),
        "الممنوع:",
        ...AI_POLICY_FORBIDDEN.map((i) => `${i.title}: ${i.body}`),
      ]) + (buildLinkListHtml("عن سبق", INSTITUTIONAL_LINKS) || ""),
    ),
  },
  {
    pattern: /^\/opinion$/,
    handle: async () => {
      const [links, front] = await Promise.all([
        latestArticleLinks(40, "opinion"), getOpinionFront().catch(() => null),
      ]);
      // Today rotates by hour. Previous days are displayed newest first.
      const lead = front && (front.articlesByDay[front.today]?.[0] ??
        front.days.flatMap(day => front.articlesByDay[day.key] || [])
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0]);
      return {
        ...arabicHubMeta("/opinion", "الرأي — سبق", "مقالات الرأي والتحليل في صحيفة سبق الإلكترونية",
          buildLinkListHtml("أحدث مقالات الرأي على سبق", links)),
        heroPreload: buildHeroImagePreload(lead?.imageUrl || lead?.thumbnailUrl, 85, 480,
          "(max-width: 639px) calc(100vw - 2rem), 240px"),
      };
    },
  },
  {
    pattern: /^\/moment-by-moment$/,
    handle: async () => {
      const links = await latestArticleLinks(40);
      return arabicHubMeta(
        "/moment-by-moment",
        MOMENT_BY_MOMENT_TITLE,
        momentByMomentDescription(links[0]?.title),
        buildLinkListHtml("آخر الأخبار لحظة بلحظة", links),
      );
    },
  },
  {
    pattern: /^\/news$/,
    handle: async () => {
      const links = await latestArticleLinks(40);
      return arabicHubMeta(
        "/news",
        NEWS_LIST_TITLE,
        newsListDescription(links[0]?.title),
        buildLinkListHtml("آخر الأخبار على سبق", links),
      );
    },
  },
  {
    pattern: /^\/daily-brief$/,
    handle: async () => arabicHubMeta(
      "/daily-brief",
      "الموجز اليومي — سبق",
      "ملخص يومي لأهم الأحداث والأخبار من صحيفة سبق الإلكترونية",
      buildLinkListHtml("أهم أخبار اليوم على سبق", await latestArticleLinks(40)),
    ),
  },
  { pattern: /^\/author\/([^/?#]+)\/?(?:\?page=(\d+))?$/, handle: async (m) => buildAuthorMeta(safeDecode(m[1]), Number(m[2] || 1)) },
  // Homepage — inject a crawlable list of the most recent article links so
  // Googlebot can DISCOVER new articles by crawling "/" (the SPA shell shows
  // crawlers no links at all). Title/canonical stay the site defaults.
  {
    pattern: /^\/$/,
    handle: async () => {
      // Two crawlable hubs: the section index (was MISSING — homepage exposed
      // zero /category/ links, so Googlebot had no path to the section pages
      // where Google News discovers new articles) + the latest-articles list.
      const [rows, cats, heroRows] = await Promise.all([
        db
          .select({
            slug: articles.slug,
            englishSlug: articles.englishSlug,
            title: articles.title,
          })
          .from(articles)
          .where(eq(articles.status, "published"))
          .orderBy(desc(articles.publishedAt))
          .limit(60),
        db
          .select({
            nameAr: categories.nameAr,
            slug: categories.slug,
            englishSlug: categories.englishSlug,
          })
          .from(categories)
          // Shown sections use status='visible' (the schema default 'active'
          // is the "category status trap" — dashboard edits reset it and HIDE
          // the section). Mirror /sitemap-categories.xml so homepage links ==
          // the indexable category set.
          .where(and(eq(categories.status, "visible"), eq(categories.isIfoxCategory, false)))
          .orderBy(categories.displayOrder)
          .limit(25),
        // Hero carousel candidates — MUST mirror /api/homepage-lite's hero
        // query (filters + GREATEST ordering) so the preloaded image is the
        // one HeroCarousel actually renders as LCP. A divergence means the
        // browser preloads one image and then downloads another.
        db
          .select({
            ...categoryLeadColumns,
            newsType: articles.newsType,
          })
          .from(articles)
          .where(
            and(
              eq(articles.status, "published"),
              eq(articles.hideFromHomepage, false),
              or(eq(articles.newsType, "breaking"), eq(articles.isFeatured, true)),
              or(
                isNull(articles.aiGenerated),
                eq(articles.aiGenerated, false),
                eq(articles.isFeatured, true),
              ),
            ),
          )
          .orderBy(
            desc(sql`GREATEST(COALESCE(${articles.displayOrder}, 0), EXTRACT(EPOCH FROM COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})))`),
            desc(sql`COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})`),
          )
          .limit(5),
      ]);
      const sections = buildLinkListHtml(
        "أقسام سبق",
        cats.map((c) => ({
          href: `/category/${c.englishSlug || c.slug}`,
          title: c.nameAr || "",
        })),
      );
      const services = buildLinkListHtml(
        "مواعيدك والخدمات",
        [
          { href: "/services/guide", title: "دليل سبق للخدمات" },
          { href: "/mawaeed", title: "مواعيدك: الرواتب والإجازات" },
          ...SERVICE_PAGES.map((service) => ({
            href: service.path,
            title: service.navLabel,
          })),
          { href: "/sports", title: "مباريات اليوم والرياضة" },
          { href: "/roshn", title: "دوري روشن السعودي: جدول المباريات والترتيب" },
        ],
      );
      const latest = buildLinkListHtml(
        "أحدث الأخبار على سبق",
        rows.map((r) => ({
          href: `/article/${r.englishSlug || r.slug}`,
          title: r.title || "",
        })),
      );
      const editions = buildLinkListHtml("إصدارات سبق", [
        { href: "/en", title: "Sabq English" }, { href: "/ur", title: "سبق اردو" },
      ]);
      const semanticHtml = [sections, services, latest, editions].filter(Boolean).join("") || undefined;
      const lead = heroRows.find(r => r.newsType === "breaking") || heroRows[0];
      const heroPreload = buildHeroImagePreload(getArticleDisplayImageUrl(lead));
      return {
        ...defaultMeta("/"),
        hreflang: HOME_LANGUAGES,
        // نفس عنوان ووصف نسخة الزواحف (web-next/app/page.tsx) بدل «سبق الذكية» العامة.
        title: "سبق الذكية - صحيفة سبق الإلكترونية",
        description: "سبق الذكية - منصة الأخبار السعودية الأولى المدعومة بالذكاء الاصطناعي. أخبار عاجلة ومحلية ورياضية وعالمية على مدار الساعة.",
        robots: "index, follow, max-image-preview:large",
        semanticHtml,
        heroPreload,
      };
    },
  },
  {
    pattern: /^\/(en|ur)$/,
    handle: (m) => localizedMeta(m[1] as "en" | "ur"),
  },
  // Muqtarab topic: /muqtarab/:angleSlug/topic/:topicSlug — share meta + OG image.
  // MUST precede the angle handler below (its pattern would also match this URL).
  {
    pattern: /^\/muqtarab\/([^/?#]+)\/topic\/([^/?#]+)/,
    handle: async (m) => {
      const angleSlug = safeDecode(m[1]);
      const topicSlug = safeDecode(m[2]);
      const row = publishedRow((await db
        .select({
          title: topics.title,
          excerpt: topics.excerpt,
          content: topics.content,
          heroImageUrl: topics.heroImageUrl,
          status: topics.status,
          seoMeta: topics.seoMeta,
          topicSlug: topics.slug,
          angleNameAr: angles.nameAr,
          angleSlug: angles.slug,
          angleCover: angles.coverImageUrl,
        })
        .from(topics)
        .innerJoin(angles, eq(topics.angleId, angles.id))
        .where(and(eq(angles.slug, angleSlug), eq(topics.slug, topicSlug)))
        .limit(1))[0]);
      if (!row) return null;
      const seoMeta = (row.seoMeta as any) || {};
      const plain = (row.content as any)?.plainText as string | undefined;
      const title = seoMeta.metaTitle || row.title || "";
      const description = (
        seoMeta.metaDescription ||
        row.excerpt ||
        plain ||
        `${row.title} — زاوية ${row.angleNameAr} على مُقترب من صحيفة سبق الإلكترونية.`
      ).slice(0, 220);
      const { absolute: shareImage } = await resolveMuqtarabOgImage(
        SITE_URL,
        seoMeta.ogImage as string | undefined,
        row.heroImageUrl,
        row.angleCover,
      );
      return {
        title: `${title} — مُقترب — سبق`,
        description,
        image: shareImage,
        canonical: `${SITE_URL}/muqtarab/${encodeURIComponent(row.angleSlug)}/topic/${encodeURIComponent(row.topicSlug)}`,
        robots: "index,follow",
        type: "article",
        locale: "ar_SA",
      };
    },
  },
  // Muqtarab writer profile: /muqtarab/writer/:id
  // لا بد أن يسبق معالج الزاوية أدناه — نمط الزاوية /muqtarab/([^/]+) يلتقط
  // "writer" كـ slug، والإرسال يتوقف عند أول نمط مطابق.
  {
    pattern: /^\/muqtarab\/writer\/([^/?#]+)/,
    handle: async (m) => {
      const id = safeDecode(m[1]);
      const [w] = await db
        .select({
          firstName: users.firstName,
          lastName: users.lastName,
          bio: users.bio,
          image: users.profileImageUrl,
          staffNameAr: staff.nameAr,
          staffBioAr: staff.bioAr,
          staffImage: staff.profileImage,
        })
        .from(users)
        .leftJoin(staff, eq(staff.userId, users.id))
        .where(eq(users.id, id))
        .limit(1);
      if (!w) return null;
      // كاتب عام فقط إن كان يدير زاوية فعّالة
      const [activeAngle] = await db
        .select({ nameAr: angles.nameAr })
        .from(angles)
        .where(and(eq(angles.managerUserId, id), eq(angles.isActive, true)))
        .limit(1);
      if (!activeAngle) return null;
      const name =
        w.staffNameAr ||
        [w.firstName, w.lastName].filter(Boolean).join(" ") ||
        "كاتب مُقترب";
      const description = (
        w.staffBioAr ||
        w.bio ||
        `${name} — كاتب في منصة مُقترب من صحيفة سبق الإلكترونية.`
      ).slice(0, 220);
      const canonical = muqtarabWriterUrl(SITE_URL, id);
      const { absolute: image } = await resolveMuqtarabOgImage(SITE_URL, w.staffImage, w.image);
      const person = buildPersonJsonLd({
        name,
        url: canonical,
        image,
        description,
        jobTitle: "كاتب في مُقترب",
        worksFor: SABQ_ORG_AR,
      });
      return {
        title: `${name} — كاتب في مُقترب — سبق`,
        description,
        image,
        canonical,
        robots: "index, follow, max-image-preview:large",
        type: "profile",
        locale: "ar_SA",
        jsonLd: buildProfilePageJsonLd({
          name,
          url: canonical,
          description,
          image,
          person,
        }),
      };
    },
  },
  // Muqtarab angle: /muqtarab/:angleSlug
  {
    pattern: /^\/muqtarab\/([^/?#]+)/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const [ang] = await db
        .select({
          nameAr: angles.nameAr,
          slug: angles.slug,
          shortDesc: angles.shortDesc,
          coverImageUrl: angles.coverImageUrl,
          isActive: angles.isActive,
          managerFirstName: users.firstName,
          managerLastName: users.lastName,
          managerBio: users.bio,
          managerImage: users.profileImageUrl,
          managerStaffSlug: angleManagerStaff.slug,
          managerStaffNameAr: angleManagerStaff.nameAr,
          managerStaffBioAr: angleManagerStaff.bioAr,
          managerStaffImage: angleManagerStaff.profileImage,
        })
        .from(angles)
        .leftJoin(users, eq(angles.managerUserId, users.id))
        .leftJoin(angleManagerStaff, eq(angles.managerUserId, angleManagerStaff.userId))
        .where(eq(angles.slug, slug))
        .limit(1);
      if (!ang || !ang.isActive) return null;
      const canonical = muqtarabAngleUrl(SITE_URL, ang.slug);
      const description = (
        ang.shortDesc || `زاوية ${ang.nameAr} على منصة مُقترب من صحيفة سبق الإلكترونية.`
      ).slice(0, 220);
      const { absolute: image } = await resolveMuqtarabOgImage(SITE_URL, ang.coverImageUrl);
      const writerName = ang.managerStaffNameAr
        || [ang.managerFirstName, ang.managerLastName].filter(Boolean).join(" ")
        || ang.nameAr;
      const writerBio = (ang.managerStaffBioAr || ang.managerBio || description).slice(0, 220);
      const writerImage = abs(ang.managerStaffImage || ang.managerImage || ang.coverImageUrl);
      const writerProfileUrl = ang.managerStaffSlug
        ? reporterProfileUrl(SITE_URL, ang.managerStaffSlug, "ar")
        : canonical;
      const person = buildPersonJsonLd({
        name: writerName,
        url: writerProfileUrl,
        image: writerImage,
        description: writerBio,
        jobTitle: `كاتب زاوية ${ang.nameAr} — مُقترب`,
        worksFor: SABQ_ORG_AR,
      });
      return {
        title: `${ang.nameAr} — مُقترب — سبق`,
        description,
        image,
        canonical,
        robots: "index, follow, max-image-preview:large",
        type: "profile",
        locale: "ar_SA",
        jsonLd: buildProfilePageJsonLd({
          name: `${ang.nameAr} — مُقترب`,
          url: canonical,
          description,
          image,
          person,
        }),
      };
    },
  },
  // Arabic article: /article/:slug
  {
    pattern: /^\/article\/([^/?#]+)/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const row = publishedRow(await fetchArArticle(slug));
      if (!row) return null;
      return buildArArticlePayload(row, slug, `${SITE_URL}/article/${row.englishSlug || slug}`);
    },
  },
  // Opinion article: /opinion/:slug
  // Lives in the same `articles` table with articleType='opinion' — same
  // schema as the article handler. Opinion articles are reachable at BOTH
  // /opinion/<slug> (frontend links) AND /article/<slug> (what the XML sitemap
  // emits — the sitemap query is not articleType-filtered). Two 200s with
  // self-canonicals = Google's "Duplicate, chose different canonical" (~44k in
  // GSC). Consolidate on /article/<slug> — the sitemap URL — so /opinion/
  // folds into it. (Do NOT 404 either side: /article/ versions are advertised
  // in the sitemap; 404ing them would create tens of thousands of 404s.)
  {
    pattern: /^\/opinion\/([^/?#]+)/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const row = publishedRow(await fetchArArticle(slug));
      if (!row) return null;
      return buildArArticlePayload(row, slug, `${SITE_URL}/article/${row.englishSlug || slug}`);
    },
  },
  // English article: /en/article/:slug
  {
    pattern: /^\/en\/article\/([^/?#]+)/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const row = publishedRow(await fetchEnArticle(slug));
      if (!row) return null;
      return buildEnArticlePayload(row, slug);
    },
  },
  // Urdu article: /ur/article/:slug
  {
    pattern: /^\/ur\/article\/([^/?#]+)/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const row = publishedRow(await fetchUrArticle(slug));
      if (!row) return null;
      return buildUrArticlePayload(row, slug);
    },
  },
  // Arabic category: /category/:slug
  {
    pattern: /^\/category\/([^/?#]+)\/?(?:\?page=(\d+))?$/,
    handle: async (m) => {
      const slug = safeDecode(m[1]);
      const page = Number(m[2] || 1);
      const where = or(eq(categories.englishSlug, slug), eq(categories.slug, slug));
      const [row] = await db
        .select({
          id: categories.id,
          nameAr: categories.nameAr,
          nameEn: categories.nameEn,
          description: categories.description,
          heroImageUrl: categories.heroImageUrl,
          englishSlug: categories.englishSlug,
          slug: categories.slug,
          type: categories.type,
          isIfoxCategory: categories.isIfoxCategory,
        })
        .from(categories)
        .where(where!)
        .limit(1);
      if (!row) return null;
      const displayName = row.nameAr || row.nameEn;
      // LCP: the landing (not the ?page= archive) preloads its priority card image.
      const heroPreload = m[2] === undefined ? await buildCategoryLandingPreload(row) : undefined;
      // Crawlable list of this section's recent articles → a discovery hub so
      // Googlebot reaches the section's new articles by following links.
      const sectionArticles = await db
        .select({
          slug: articles.slug,
          englishSlug: articles.englishSlug,
          title: articles.title,
        })
        .from(articles)
        .where(and(eq(articles.categoryId, row.id), eq(articles.status, "published")))
        .orderBy(desc(articles.publishedAt), desc(articles.id))
        .offset((page - 1) * SEO_ARCHIVE_PAGE_SIZE)
        .limit(SEO_ARCHIVE_PAGE_SIZE + 1);
      if (page > 1 && !sectionArticles.length) return null;
      const categoryPath = `/category/${row.englishSlug || slug}`;
      const links = sectionArticles.slice(0, SEO_ARCHIVE_PAGE_SIZE).map(r => ({ href: `/article/${r.englishSlug || r.slug}`, title: r.title || "" }));
      if (page > 1) links.push({ href: archiveHref(categoryPath, page - 1), title: "الصفحة السابقة" });
      if (sectionArticles.length > SEO_ARCHIVE_PAGE_SIZE) links.push({ href: archiveHref(categoryPath, page + 1), title: "الصفحة التالية" });
      return {
        title: `${displayName}${page > 1 ? ` — الصفحة ${page}` : ""} | سبق`,
        description: trunc(row.description || `أحدث الأخبار في ${displayName}`, 220),
        image: row.heroImageUrl ? abs(row.heroImageUrl) : BRAND_OG_IMAGE,
        canonical: `${SITE_URL}${archiveHref(categoryPath, page)}`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        semanticHtml: buildLinkListHtml(
          `أحدث الأخبار في ${displayName}`,
          links,
        ),
        heroPreload,
      };
    },
  },
  {
    pattern: /^\/(en|ur)\/category\/([^/?#]+)\/?(?:\?page=(\d+))?$/,
    handle: (m) => localizedMeta(m[1] as "en" | "ur", safeDecode(m[2]), m[3]),
  },
  // Deep analysis: /omq/:id (also legacy /deep-analysis/:id resolves through omq)
  {
    pattern: /^\/omq\/([^/?#]+)/,
    handle: async (m) => {
      const id = safeDecode(m[1]);
      // /omq/stats and /omq (without id) are SPA listings — skip DB lookup.
      if (id === "stats") return defaultMeta("/omq/stats");
      // /api/omq/:id serves a published analysis only; a completed-but-
      // unpublished one gets the same generic block as a missing id.
      const row = publishedRow((await db
        .select({
          id: deepAnalyses.id,
          title: deepAnalyses.title,
          description: deepAnalyses.description,
          executiveSummary: deepAnalyses.executiveSummary,
          status: deepAnalyses.status,
        })
        .from(deepAnalyses)
        .where(eq(deepAnalyses.id, id))
        .limit(1))[0]);
      if (!row) {
        return {
          title: "تحليل عميق — سبق",
          description: "تحليل عميق على صحيفة سبق الإلكترونية.",
          image: BRAND_OG_IMAGE,
          canonical: `${SITE_URL}/omq/${encodeURIComponent(id)}`,
          robots: "noindex, follow",
          type: "article",
          locale: "ar_SA",
        };
      }
      return {
        title: `${row.title} — سبق`,
        description: trunc(row.description || row.executiveSummary || "تحليل عميق على صحيفة سبق الإلكترونية.", 220),
        image: BRAND_OG_IMAGE,
        canonical: `${SITE_URL}/omq/${encodeURIComponent(id)}`,
        robots: "index,follow",
        type: "article",
        locale: "ar_SA",
      };
    },
  },
  // دعوات اجتماعات سبق: /meet/:token — معاينة لائقة عند مشاركة الرابط
  // (عنوان الاجتماع + اسم الصحيفة) في واتساب وأمثاله، مع noindex دائماً
  // لأن الرابط سري لحامليه ولا يُفهرس.
  {
    pattern: /^\/meet\/([^/?#]+)/,
    handle: async (m) => {
      const token = safeDecode(m[1]);
      const meeting = await getMeetingByInviteToken(token);
      // رابط غير صالح أو ملغى → يسقط للميتا الافتراضية بـ noindex
      if (!meeting || meeting.status === "cancelled") return null;
      const stateLabel =
        meeting.status === "live"
          ? "اجتماع مباشر الآن"
          : meeting.status === "ended"
            ? "اجتماع منتهٍ"
            : "دعوة اجتماع";
      return {
        title: `${meeting.title} — اجتماعات صحيفة سبق`,
        description: meeting.description
          ? trunc(meeting.description, 220)
          : `${stateLabel} عبر منصة سبق — افتح الرابط للانضمام بالصوت ومشاركة الشاشة.`,
        image: BRAND_OG_IMAGE,
        canonical: `${SITE_URL}/meet/${encodeURIComponent(token)}`,
        robots: "noindex, follow",
        type: "website",
        locale: "ar_SA",
        siteName: "صحيفة سبق الإلكترونية",
      };
    },
  },
  // «سلاسل سبق»: الأرشيف يحمل روابط السلاسل للزواحف، والسلسلة تحمل نص أجزائها وفيديوهاتها.
  {
    pattern: /^\/threads\/?$/,
    handle: async () => {
      const { lead, items } = await listPublicSeries();
      return {
        title: "سلاسل سبق — قصص بالفيديو من حساب سبق في إكس",
        description: "أرشيف سلاسل سبق: قصص مصورة وبالفيديو نُشرت على حساب سبق في إكس، محفوظة لتعود إليها في أي وقت.",
        image: lead?.coverUrl || BRAND_OG_IMAGE,
        canonical: `${SITE_URL}/threads`,
        robots: items.length ? "index,follow,max-image-preview:large" : "noindex, follow",
        type: "website",
        locale: "ar_SA",
        siteName: ARTICLE_BRAND.ar.name,
        semanticHtml: buildLinkListHtml("سلاسل سبق", items.map((s) => ({ href: `/threads/${s.slug}`, title: s.title }))),
      };
    },
  },
  {
    pattern: /^\/threads\/([^/?#]+)\/?$/,
    handle: async (m) => {
      const series = await getPublicSeries(safeDecode(m[1]));
      if (!series) return null;
      const canonical = `${SITE_URL}/threads/${series.slug}`;
      const counts = [partsText(series.parts), series.videos ? videosText(series.videos) : ""].filter(Boolean).join("، ");
      const description = trunc(series.intro || `${counts}. ${series.partsList[0].text}`, 220);
      const videos = series.partsList.filter((p) => p.videoUrl && p.thumbUrl);
      return {
        title: `${series.title} | سلاسل سبق`,
        description,
        image: series.coverUrl || BRAND_OG_IMAGE,
        canonical,
        robots: "index,follow,max-image-preview:large",
        type: "article",
        locale: "ar_SA",
        siteName: ARTICLE_BRAND.ar.name,
        publishedTime: series.publishedAt,
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "Article",
          mainEntityOfPage: canonical,
          headline: series.title,
          description,
          ...(series.coverUrl ? { image: series.coverUrl } : {}),
          datePublished: series.publishedAt,
          inLanguage: "ar",
          publisher: {
            "@type": "NewsMediaOrganization",
            name: ARTICLE_BRAND.ar.name,
            logo: { "@type": "ImageObject", url: BRAND_OG_IMAGE, width: 1200, height: 630 },
          },
          video: videos.map((p) => ({
            "@type": "VideoObject",
            name: `${series.title}: ${p.label}`,
            description: trunc(p.text || series.title, 220),
            thumbnailUrl: p.imageUrl,
            contentUrl: p.videoUrl,
            uploadDate: series.publishedAt,
            ...(p.durationSec ? { duration: `PT${p.durationSec}S` } : {}),
          })),
        },
        semanticHtml: hiddenIntroHtml(series.title, series.partsList.map((p) => p.text).filter(Boolean)),
      };
    },
  },
  // World days: /world-day/:id
  {
    pattern: /^\/world-day\/([^/?#]+)/,
    handle: async (m) => {
      const id = safeDecode(m[1]);
      const [row] = await db
        .select({
          id: worldDays.id,
          nameAr: worldDays.nameAr,
          nameEn: worldDays.nameEn,
          description: worldDays.description,
        })
        .from(worldDays)
        .where(eq(worldDays.id, id))
        .limit(1);
      if (!row) return null;
      const displayName = row.nameAr || row.nameEn || "اليوم العالمي";
      return {
        title: `${displayName} — سبق`,
        description: trunc(row.description || `تغطية ${displayName} على صحيفة سبق الإلكترونية.`, 220),
        image: BRAND_OG_IMAGE,
        canonical: `${SITE_URL}/world-day/${encodeURIComponent(id)}`,
        robots: "index,follow",
        type: "article",
        locale: "ar_SA",
      };
    },
  },
  // Gulf events: /gulf/:id (event detail) — SPA archive page consumes the id
  {
    pattern: /^\/gulf\/([^/?#]+)/,
    handle: async (m) => {
      const id = safeDecode(m[1]);
      const row = publishedRow((await db
        .select({
          id: gulfEvents.id,
          country: gulfEvents.country,
          eventType: gulfEvents.eventType,
          content: gulfEvents.content,
          status: gulfEvents.status,
        })
        .from(gulfEvents)
        .where(eq(gulfEvents.id, id))
        .limit(1))[0]);
      if (!row) return null;
      const title = `${row.country} — ${row.eventType} | سبق`;
      return {
        title,
        description: trunc(row.content, 220),
        image: BRAND_OG_IMAGE,
        canonical: `${SITE_URL}/gulf/${encodeURIComponent(id)}`,
        robots: "index,follow",
        type: "article",
        locale: "ar_SA",
      };
    },
  },
  // Keyword/tag landing: /keyword/:slug + /en/keyword/:slug
  {
    pattern: /^\/keyword\/([^/?#]+)/,
    handle: async (m) => buildKeywordMeta(safeDecode(m[1]), false),
  },
  {
    pattern: /^\/en\/keyword\/([^/?#]+)/,
    handle: async (m) => buildKeywordMeta(safeDecode(m[1]), true),
  },
  // Reporter/author profile: /reporter/:idOrSlug + /en/reporter/:idOrSlug
  {
    pattern: /^\/reporter\/([^/?#]+)/,
    handle: async (m) => buildReporterMeta(safeDecode(m[1]), false),
  },
  {
    pattern: /^\/en\/reporter\/([^/?#]+)/,
    handle: async (m) => buildReporterMeta(safeDecode(m[1]), true),
  },
  // Gulf live coverage landing
  {
    pattern: /^\/gulf-live\/?$/,
    handle: async () => ({
      title: "الخليج الآن — تغطية لحظة بلحظة | سبق",
      description: "آخر تطورات أحداث منطقة الخليج لحظة بلحظة على صحيفة سبق الإلكترونية.",
      image: BRAND_OG_IMAGE,
      canonical: `${SITE_URL}/gulf-live`,
      robots: "index,follow",
      type: "website",
      locale: "ar_SA",
    }),
  },
  // عقل سبق — صفحة التعريف بمنظومة الذكاء الاصطناعي
  {
    pattern: /^\/sabq-ai\/?$/,
    handle: async () => ({
      title: "عقل سبق — الذكاء الاصطناعي في خدمة الصحافة | سبق",
      description: "أول صحيفة سعودية وعربية تدمج الذكاء الاصطناعي في كامل دورة العمل التحريري — من رصد الخبر إلى نشره بثلاث لغات، بقرار بشري في كل مادة ووفق ميثاق معلن.",
      image: BRAND_OG_IMAGE,
      canonical: `${SITE_URL}/sabq-ai`,
      robots: "index,follow",
      type: "website",
      locale: "ar_SA",
    }),
  },
  // اقتصاد سبق الحي — /economy (بيانات البنك المركزي). بدونها كانت مشاركة
  // الرابط في واتساب تُظهر «سبق الذكية» + الأيقونة بدل هوية اقتصادية بصورة OG.
  {
    pattern: /^\/economy\/?$/,
    handle: async () => {
      const description =
        "الاقتصاد السعودي بالأرقام: إنفاق الأسبوع، السعوديون في شهر، أسعار الصرف، الفائدة والتضخم — أرقام رسمية تتحدث تلقائيًا لحظة صدورها من البنك المركزي السعودي.";
      const image = `${SITE_URL}/branding/economy-og-image.jpg`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>اقتصاد سبق — الاقتصاد السعودي بالأرقام</h1><p>${escapeHtml(description)}</p></section>`;
      return {
        title: "الاقتصاد بالأرقام — بيانات البنك المركزي السعودي حيًا | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/economy`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: intro,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "اقتصاد سبق",
              description,
              url: `${SITE_URL}/economy`,
              inLanguage: "ar",
              isPartOf: { "@type": "WebSite", name: "صحيفة سبق الإلكترونية", url: SITE_URL },
              primaryImageOfPage: { "@type": "ImageObject", url: image, width: 1200, height: 630 },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: "الاقتصاد", item: `${SITE_URL}/economy` },
              ],
            },
          ],
        },
      };
    },
  },
  // World days landing
  {
    pattern: /^\/world-days\/?$/,
    handle: async () => ({
      title: "الأيام العالمية — سبق",
      description: "تغطية الأيام العالمية والمناسبات على صحيفة سبق الإلكترونية.",
      image: BRAND_OG_IMAGE,
      canonical: `${SITE_URL}/world-days`,
      robots: "index,follow",
      type: "website",
      locale: "ar_SA",
    }),
  },
  // البوابة الرياضية — الصفحة الرئيسية: /sports (ويُقبل المسار القديم /sports2).
  // بدونها كانت مشاركة الرابط في واتساب/تويتر تُظهر الميتا العامة للموقع
  // («سبق الذكية» + الأيقونة) بدل هوية رياضية بصورة OG مخصّصة.
  {
    pattern: /^\/sports2?\/?$/,
    handle: async () => {
      const description =
        "تابع مباريات اليوم بتوقيت الرياض ونتائج الدوري السعودي (دوري روشن) لحظة بلحظة، وجدول الترتيب، والهدّافين، ومركز الانتقالات على صحيفة سبق.";
      const image = `${SITE_URL}/branding/sports-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>مباريات اليوم والرياضة — تغطية الملاعب لحظة بلحظة</h1><p>${escapeHtml(description)}</p></section>`;
      const hubLinks = buildLinkListHtml("محاور رياضة سبق", [
        { href: "/roshn", title: "دوري روشن السعودي: جدول المباريات والترتيب" },
        { href: "/sports/matches", title: "جدول مباريات اليوم المباشرة" },
        { href: "/sports/transfers", title: "مركز الانتقالات وأخبار الصفقات" },
        { href: "/kings-cup", title: "كأس خادم الحرمين الشريفين" },
        { href: "/world-cup", title: "كأس العالم 2026" },
        { href: "/predictions", title: "توقعات المباريات" },
      ]);
      return {
        title: "مباريات اليوم والرياضة: جدول دوري روشن والنتائج المباشرة | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/sports`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: `${intro}${hubLinks}`,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "رياضة سبق",
              description,
              url: `${SITE_URL}/sports`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "الرياضة",
                  item: `${SITE_URL}/sports`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // جدول المباريات الموحّد متعدد البطولات: /sports/matches
  {
    pattern: /^\/sports\/matches\/?$/,
    handle: async () => ({
      title: "جدول المباريات — نتائج مباشرة بتوقيت الرياض | سبق",
      description:
        "مباريات اليوم وغدًا لحظة بلحظة: النتائج المباشرة ومواعيد المباريات بتوقيت الرياض عبر دوري روشن وكبرى البطولات العربية والعالمية على بوابة سبق الرياضية.",
      image: `${SITE_URL}/branding/sports-og-image.png`,
      imageWidth: 1200,
      imageHeight: 630,
      canonical: `${SITE_URL}/sports/matches`,
      robots: "index,follow",
      type: "website",
      locale: "ar_SA",
      twitterSite: "@sabq",
    }),
  },
  // مركز الانتقالات: /sports/transfers
  {
    pattern: /^\/sports\/transfers\/?$/,
    handle: async () => ({
      title: "مركز الانتقالات — صفقات وإشاعات الميركاتو | سبق",
      description:
        "سوق الانتقالات لحظة بلحظة: الصفقات المؤكدة والإشاعات الموثّقة في دوري روشن والدوريات الأوروبية، مع نبض السوق وأبرز الصفقات على بوابة سبق الرياضية.",
      image: `${SITE_URL}/branding/sports-og-image.png`,
      imageWidth: 1200,
      imageHeight: 630,
      canonical: `${SITE_URL}/sports/transfers`,
      robots: "index,follow",
      type: "website",
      locale: "ar_SA",
      twitterSite: "@sabq",
    }),
  },
  // البوابة الرياضية — صفحة النادي: /sports/team/:id (ويُقبل المسار القديم /sports2/team)
  // ميتا غنية باسم النادي وترتيبه وملعبه، وصورة OG = صورة الملعب (بديل لوقو
  // سبق) مع تدرّج احتياطي إلى شعار النادي ثم علامة سبق.
  {
    pattern: /^\/sports2?\/team\/(\d+)/,
    handle: async (m) => {
      const id = Number(m[1]);
      if (!Number.isFinite(id) || id <= 0) return null;
      const t = await getTeamSeoMeta(id).catch(() => null);
      if (!t) return null;
      // نادٍ له صفحة عامة جديدة: الرابط القديم يشير إليها (canonical).
      const canonical = isKnownClubId(id) ? SITE_URL + clubPath(id) : `${SITE_URL}/sports/team/${id}`;
      const parts: string[] = [];
      if (t.rank && t.points != null && t.competitionName) {
        parts.push(`يحتل ${t.name} المركز ${t.rank} برصيد ${t.points} نقطة في ${t.competitionName}.`);
      } else if (t.competitionName) {
        parts.push(`${t.name} يشارك في ${t.competitionName}.`);
      }
      if (t.founded) parts.push(`تأسّس عام ${t.founded}.`);
      if (t.venueName) parts.push(`ملعبه ${t.venueName}${t.venueCity ? ` بـ${t.venueCity}` : ""}.`);
      parts.push(`تابع نتائج ${t.name} ومبارياته القادمة وترتيبه وتشكيلته وهدّافيه على سبق.`);
      // بطاقة OG مولّدة 1200×630 (معتمة، تظهر في واتساب/تويتر) بدل صور
      // المزوّد 150×150 الشفّافة التي يرفضها واتساب.
      const image = `${SITE_URL}/api/sports/og/team/${id}`;
      return {
        title: `${t.name} — المباريات والترتيب والتشكيلة | سبق`,
        description: trunc(parts.join(" "), 220),
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical,
        // القسم تجريبي → مخفيّ عن قوقل، لكن معاينة المشاركة (واتساب/تويتر)
        // تبقى غنية بصورة الملعب والعنوان والوصف.
        robots: "noindex, follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SportsTeam",
          name: t.name,
          sport: "Association football",
          url: canonical,
          ...(t.logo ? { logo: abs(t.logo) } : {}),
          ...(t.founded ? { foundingDate: String(t.founded) } : {}),
          ...(t.venueName
            ? {
                location: {
                  "@type": "StadiumOrArena",
                  name: t.venueName,
                  ...(t.venueCity
                    ? { address: { "@type": "PostalAddress", addressLocality: t.venueCity } }
                    : {}),
                },
              }
            : {}),
          ...(t.competitionName
            ? { memberOf: { "@type": "SportsOrganization", name: t.competitionName } }
            : {}),
        },
      };
    },
  },
  // البوابة الرياضية — صفحة المباراة: /sports/match/:id
  // معاينة مشاركة غنيّة (واتساب/تويتر): "الفريق ضد الفريق" + النتيجة/الموعد +
  // الجولة + الملعب. القسم تجريبي ⇒ noindex, follow.
  {
    pattern: /^\/sports\/match\/(\d+)/,
    handle: async (m) => {
      const id = Number(m[1]);
      if (!Number.isFinite(id) || id <= 0) return null;
      const fx = await getMatchSeoMeta(id).catch(() => null);
      if (!fx) return null;
      const canonical = `${SITE_URL}/sports/match/${id}`;
      const score =
        fx.status.finished || fx.status.live
          ? `${fx.home.name} ${fx.goals.home ?? 0} - ${fx.goals.away ?? 0} ${fx.away.name}`
          : `${fx.home.name} ضد ${fx.away.name}`;
      const parts: string[] = [];
      if (fx.status.finished) parts.push(`انتهت المباراة: ${score}.`);
      else if (fx.status.live) parts.push(`مباشر الآن: ${score}.`);
      else parts.push(`${score}.`);
      if (fx.competitionName) parts.push(fx.round ? `${fx.competitionName} · ${fx.round}.` : `${fx.competitionName}.`);
      if (fx.venueName) parts.push(`ملعب ${fx.venueName}.`);
      parts.push("تابع المجريات والتشكيلات والإحصاءات والتقييمات لحظة بلحظة على سبق.");
      const image = fx.home.logo || fx.away.logo || undefined;
      return {
        title: `${fx.home.name} ضد ${fx.away.name}${fx.competitionName ? ` — ${fx.competitionName}` : ""} | سبق`,
        description: trunc(parts.join(" "), 220),
        ...(image ? { image: abs(image) } : {}),
        canonical,
        robots: "noindex, follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SportsEvent",
          name: `${fx.home.name} ضد ${fx.away.name}`,
          url: canonical,
          ...(fx.kickoffIso ? { startDate: fx.kickoffIso } : {}),
          ...(fx.venueName ? { location: { "@type": "StadiumOrArena", name: fx.venueName } } : {}),
          competitor: [
            { "@type": "SportsTeam", name: fx.home.name, ...(fx.home.logo ? { logo: abs(fx.home.logo) } : {}) },
            { "@type": "SportsTeam", name: fx.away.name, ...(fx.away.logo ? { logo: abs(fx.away.logo) } : {}) },
          ],
          ...(fx.competitionName ? { superEvent: { "@type": "SportsOrganization", name: fx.competitionName } } : {}),
        },
      };
    },
  },
  // World Cup 2026 predictions competition landing — لا بد أن يسبق معالج الهب
  // (نمط الهب مثبّت بـ $ فلا يلتقطها، لكن نُبقيها أولًا للوضوح).
  {
    pattern: /^\/world-cup\/predictions\/?$/,
    handle: async () => {
      const description =
        "توقّع النتيجة الدقيقة بالأهداف لمباريات كأس العالم 2026 قبل صافرة البداية، واربح من جائزة 500 نقطة ولاء لكل مباراة على صحيفة سبق.";
      return {
        title: "توقّعات المونديال — توقّع النتيجة واربح نقاط الولاء | سبق",
        description,
        image: `${SITE_URL}/branding/world-cup-og-image.png`,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/world-cup/predictions`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              name: "توقّعات كأس العالم 2026",
              description,
              url: `${SITE_URL}/world-cup/predictions`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: `${SITE_URL}/branding/world-cup-og-image.png`,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: "كأس العالم 2026", item: `${SITE_URL}/world-cup` },
                {
                  "@type": "ListItem",
                  position: 3,
                  name: "توقّعات المونديال",
                  item: `${SITE_URL}/world-cup/predictions`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // صفحات كأس آسيا الغنية — ميتا ديناميكية من المصدر نفسه الذي يرسم الواجهة.
  {
    pattern: /^\/asian-cup\/match\/(\d+)\/?$/,
    handle: async (m) => {
      const id = Number(m[1]);
      const detail = await getAcMatchDetail(id).catch(() => null);
      if (!detail) return { title: "المباراة غير متاحة | سبق", description: "تعذّر العثور على المباراة المطلوبة.", image: `${SITE_URL}/branding/asian-cup-og-image.png`, canonical: `${SITE_URL}/asian-cup/match/${id}`, robots: "noindex,follow", type: "website", locale: "ar_SA" };
      const fx = detail.fixture;
      const canonical = `${SITE_URL}/asian-cup/match/${id}`;
      const description = `${fx.home.name} ضد ${fx.away.name} في ${fx.round} من كأس آسيا 2027 — النتيجة والأحداث والإحصاءات والتشكيلات.`;
      return {
        title: `${fx.home.name} ضد ${fx.away.name} — مركز المباراة | سبق`, description,
        image: `${SITE_URL}/branding/asian-cup-og-image.png`, canonical, robots: "index,follow", type: "website", locale: "ar_SA",
        jsonLd: { "@context": "https://schema.org", "@type": "SportsEvent", name: `${fx.home.name} ضد ${fx.away.name}`, url: canonical, startDate: fx.date, location: { "@type": "StadiumOrArena", name: fx.venue.name, address: fx.venue.city }, competitor: [{ "@type": "SportsTeam", name: fx.home.name, logo: abs(fx.home.logo) }, { "@type": "SportsTeam", name: fx.away.name, logo: abs(fx.away.logo) }] },
      };
    },
  },
  {
    pattern: /^\/asian-cup\/team\/(\d+)\/?$/,
    handle: async (m) => {
      const id = Number(m[1]); const data = await getAcTeamProfile(id).catch(() => null);
      if (!data) return null;
      const canonical = `${SITE_URL}/asian-cup/team/${id}`;
      const description = `ملف منتخب ${data.team.name} في كأس آسيا 2027: القائمة والمدرب والمباريات والترتيب وطريق التأهل.`;
      return { title: `${data.team.name} — كأس آسيا 2027 | سبق`, description, image: abs(data.team.logo), canonical, robots: "index,follow", type: "website", locale: "ar_SA", jsonLd: { "@context": "https://schema.org", "@type": "SportsTeam", name: data.team.name, url: canonical, logo: abs(data.team.logo), coach: data.coach ? { "@type": "Person", name: data.coach } : undefined } };
    },
  },
  {
    pattern: /^\/asian-cup\/player\/(\d+)\/?$/,
    handle: async (m) => {
      const id = Number(m[1]); const data = await getAcPlayerCard(id).catch(() => null);
      if (!data) return null;
      const canonical = `${SITE_URL}/asian-cup/player/${id}`;
      const description = `ملف ${data.name}: الإحصاءات والمسيرة والألقاب والانتقالات في تغطية كأس آسيا 2027.`;
      return { title: `${data.name} — كأس آسيا | سبق`, description, image: data.photo ? abs(data.photo) : `${SITE_URL}/branding/asian-cup-og-image.png`, canonical, robots: "index,follow", type: "profile", locale: "ar_SA", jsonLd: { "@context": "https://schema.org", "@type": "Person", name: data.name, image: data.photo ? abs(data.photo) : undefined, url: canonical, nationality: data.nationality ?? undefined } };
    },
  },
  ...[
    ["scorers", "هدافو كأس آسيا 2027", "ترتيب هدافي كأس آسيا 2027 وصانعي الأهداف على صحيفة سبق."],
    ["bracket", "شجرة كأس آسيا 2027", "شجرة الأدوار الإقصائية من دور الـ16 حتى نهائي كأس آسيا 2027."],
    ["venues", "ملاعب كأس آسيا 2027", "ملاعب ومدن استضافة كأس آسيا 2027 في المملكة العربية السعودية."],
  ].map(([slug, title, description]) => ({
    pattern: new RegExp(`^/asian-cup/${slug}/?$`),
    handle: async () => ({ title: `${title} | سبق`, description, image: `${SITE_URL}/branding/asian-cup-og-image.png`, canonical: `${SITE_URL}/asian-cup/${slug}`, robots: "index,follow", type: "website", locale: "ar_SA" }),
  })),
  // Asian Cup 2027 (Saudi Arabia) hub landing
  {
    pattern: /^\/asian-cup\/?$/,
    handle: async () => {
      const description =
        "كأس آسيا 2027 في السعودية — جدول المباريات بتوقيت الرياض، المجموعات، المنتخبات المتأهّلة، وملاعب الاستضافة على صحيفة سبق.";
      const image = `${SITE_URL}/branding/asian-cup-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>كأس آسيا 2027 — التغطية الكاملة من السعودية</h1><p>${escapeHtml(description)}</p></section>`;
      return {
        title: "كأس آسيا 2027 — التغطية الكاملة من السعودية | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/asian-cup`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: intro,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "كأس آسيا 2027 — التغطية الكاملة",
              description,
              url: `${SITE_URL}/asian-cup`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "كأس آسيا 2027",
                  item: `${SITE_URL}/asian-cup`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // Gulf Cup 27 "Khaleeji 27" (Saudi Arabia 2026) hub landing
  {
    pattern: /^\/gulf-cup\/?$/,
    handle: async () => {
      const description =
        "خليجي 27 — كأس الخليج العربي في جدة (23 سبتمبر – 6 أكتوبر 2026): جدول المباريات بتوقيت الرياض، المجموعتان، المنتخبات الثمانية، وملاعب الاستضافة على صحيفة سبق.";
      const image = `${SITE_URL}/branding/gulf-cup-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>خليجي 27 — كأس الخليج العربي في السعودية</h1><p>${escapeHtml(description)}</p></section>`;
      return {
        title: "خليجي 27 — كأس الخليج العربي في السعودية | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/gulf-cup`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: intro,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "خليجي 27 — كأس الخليج العربي في السعودية",
              description,
              url: `${SITE_URL}/gulf-cup`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "خليجي 27",
                  item: `${SITE_URL}/gulf-cup`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // World Cup 2026 hub landing
  {
    pattern: /^\/world-cup\/?$/,
    handle: async () => {
      const description =
        "نتائج مباشرة، جدول المباريات بتوقيت الرياض، ترتيب المجموعات، الهدافون، ومشوار الأخضر في كأس العالم 2026 على صحيفة سبق.";

      // أحدث أخبار المونديال (مواد محرك wc26 + مواد غرفة الأخبار) — نفس معايير
      // getWorldCupNews في worldCupNewsGenerator.ts، مع englishSlug للرابط
      // القانوني مباشرة بدل المرور بتحويلة slug-redirect.
      let newsLinks: { href: string; title: string }[] = [];
      try {
        const rows = await db
          .select({
            slug: articles.slug,
            englishSlug: articles.englishSlug,
            title: articles.title,
          })
          .from(articles)
          .where(
            and(
              eq(articles.status, "published"),
              or(
                like(articles.slug, "wc26-%"),
                and(
                  or(
                    ilike(articles.title, "%مونديال%"),
                    ilike(articles.title, "%كأس العالم%"),
                  ),
                  notIlike(articles.title, "%للأندية%"),
                ),
              ),
            ),
          )
          .orderBy(desc(articles.publishedAt))
          .limit(20);
        newsLinks = rows.map((r) => ({
          href: `/article/${r.englishSlug || r.slug}`,
          title: r.title || "",
        }));
      } catch {
        // الهب يبقى قابلًا للفهرسة بوسومه حتى لو تعذر جلب قائمة الأخبار
      }

      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>كأس العالم 2026 — تغطية حية من سبق</h1><p>${escapeHtml(description)}</p></section>`;
      const semanticHtml =
        [intro, buildLinkListHtml("أحدث أخبار كأس العالم 2026", newsLinks)]
          .filter(Boolean)
          .join("") || undefined;

      return {
        title: "مونديال 2026 — تغطية حية لكأس العالم | سبق",
        description,
        image: `${SITE_URL}/branding/world-cup-og-image.png`,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/world-cup`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "كأس العالم 2026 — تغطية حية",
              description,
              url: `${SITE_URL}/world-cup`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: `${SITE_URL}/branding/world-cup-og-image.png`,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "كأس العالم 2026",
                  item: `${SITE_URL}/world-cup`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // King's Cup — predictions (أعلى من الهب حتى تُطابق أولًا)
  {
    pattern: /^\/kings-cup\/predictions\/?$/,
    handle: async () => {
      const description =
        "توقّع نتائج مباريات كأس خادم الحرمين الشريفين والبطل والهدّاف، اجمع النقاط ونافس على لوحة المتصدّرين في صحيفة سبق.";
      const image = `${SITE_URL}/branding/kings-cup-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>توقّعات كأس خادم الحرمين الشريفين</h1><p>${escapeHtml(description)}</p></section>`;
      return {
        title: "توقّعات كأس خادم الحرمين الشريفين | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/kings-cup/predictions`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: intro,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "توقّعات كأس خادم الحرمين الشريفين",
              description,
              url: `${SITE_URL}/kings-cup/predictions`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: "كأس خادم الحرمين الشريفين", item: `${SITE_URL}/kings-cup` },
                {
                  "@type": "ListItem",
                  position: 3,
                  name: "التوقّعات",
                  item: `${SITE_URL}/kings-cup/predictions`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // King's Cup — hub landing
  {
    pattern: /^\/kings-cup\/?$/,
    handle: async () => {
      const description =
        "كأس خادم الحرمين الشريفين — البطولة الإقصائية للأندية السعودية: نتائج مباشرة، جدول المباريات بتوقيت الرياض، الأدوار الإقصائية، الهدافون، والأندية المشاركة على صحيفة سبق.";
      const image = `${SITE_URL}/branding/kings-cup-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>كأس خادم الحرمين الشريفين — تغطية حية من سبق</h1><p>${escapeHtml(description)}</p></section>`;
      return {
        title: "كأس خادم الحرمين الشريفين — تغطية حية | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/kings-cup`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: intro,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "كأس خادم الحرمين الشريفين — تغطية حية",
              description,
              url: `${SITE_URL}/kings-cup`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "كأس خادم الحرمين الشريفين",
                  item: `${SITE_URL}/kings-cup`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // Roshn Saudi League — hub landing (/roshn)
  // الصورة العامة الرياضية مؤقتًا — استبدلها بـ roshn-og-image.png فور توفرها.
  {
    pattern: /^\/roshn\/?$/,
    handle: async () => {
      const description =
        "جدول مباريات الدوري السعودي (دوري روشن) اليوم بتوقيت الرياض، والترتيب المحدّث، وقائمة الهدّافين وصنّاع الأهداف، ونتائج الأندية لحظة بلحظة على سبق.";
      const image = `${SITE_URL}/branding/sports-og-image.png`;
      const intro = `<section style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;" aria-hidden="true"><h1>دوري روشن السعودي — جدول المباريات وترتيب الدوري اليوم</h1><p>${escapeHtml(description)}</p></section>`;
      const hubLinks = buildLinkListHtml("تغطية دوري روشن والرياضة", [
        { href: "/sports", title: "مباريات اليوم والرياضة" },
        { href: "/sports/matches", title: "جدول مباريات اليوم المباشرة" },
        { href: "/sports/transfers", title: "مركز الانتقالات" },
        { href: "/kings-cup", title: "كأس خادم الحرمين الشريفين" },
        { href: "/world-cup", title: "كأس العالم 2026" },
      ]);
      return {
        title: "دوري روشن السعودي: جدول المباريات وترتيب الدوري اليوم | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/roshn`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        semanticHtml: `${intro}${hubLinks}`,
        jsonLd: {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: "دوري روشن السعودي — تغطية حية",
              description,
              url: `${SITE_URL}/roshn`,
              inLanguage: "ar",
              isPartOf: {
                "@type": "WebSite",
                name: "صحيفة سبق الإلكترونية",
                url: SITE_URL,
              },
              primaryImageOfPage: {
                "@type": "ImageObject",
                url: image,
                width: 1200,
                height: 630,
              },
            },
            {
              "@type": "SportsOrganization",
              name: "دوري روشن السعودي",
              alternateName: "Roshn Saudi League",
              sport: "Football",
              url: `${SITE_URL}/roshn`,
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "دوري روشن السعودي",
                  item: `${SITE_URL}/roshn`,
                },
              ],
            },
          ],
        },
      };
    },
  },
  // مركز التوقعات الموحّد (/predictions) — سطح زائر منذ توحيد المنصة المركزية.
  {
    pattern: /^\/predictions\/?$/,
    handle: async () => {
      const description =
        "مركز توقعات سبق — توقّع نتائج مباريات دوري روشن وبطولات الخليج، نافس على جوائز النقاط المتراكمة، وتابع ترتيبك بين المتصدرين.";
      const image = `${SITE_URL}/branding/sports-og-image.png`;
      return {
        title: "مركز التوقعات — توقّع ونافس على النقاط | سبق",
        description,
        image,
        imageWidth: 1200,
        imageHeight: 630,
        canonical: `${SITE_URL}/predictions`,
        robots: "index,follow",
        type: "website",
        locale: "ar_SA",
        twitterSite: "@sabq",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "مركز توقعات سبق",
          description,
          url: `${SITE_URL}/predictions`,
          inLanguage: "ar",
        },
      };
    },
  },
];

router.get("/api/edge/edition-bundle", seoProjectionCacheMiddleware, async (req, res) => {
  const request = editionRequest(req.query);
  if (!request) return res.status(400).set("Cache-Control", "no-store").json({ error: "invalid_edition_request" });
  try {
    const bundle = await editionBundle(request);
    if (!bundle) return res.status(404).set("Cache-Control", "no-store").json({ error: "not_found" });
    return res.json(bundle);
  } catch (err) {
    console.error("[edition-bundle] error:", err);
    return res.status(503).set("Cache-Control", "no-store").json({ error: "unavailable" });
  }
});

/**
 * Aggregated SSR bundle for the Next.js public frontend (web-next/).
 *
 * One request returns everything the Next `/article/[slug]` page needs to
 * render the full article server-side: the rich meta payload (title, OG,
 * hreflang, robots), the NewsArticle JSON-LD, AND the sanitized renderable
 * body — so the LCP image + full text appear in the first byte of HTML without
 * waiting for the SPA bundle. Reuses the exact same DB lookup and meta builder
 * as the edge seo-meta endpoint, so structured data stays identical across
 * surfaces. Arabic articles only for Phase 1; en/ur added in Phase 2.
 */
router.get("/api/articles/:slug/seo-bundle", seoProjectionCacheMiddleware, async (req, res) => {
  res.set(
    "Cache-Control",
    "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
  );
  try {
    const slug = safeDecode(String(req.params.slug || ""));
    if (!slug) return res.status(400).json({ error: "missing slug" });
    const langParam = String(req.query.lang || "ar").toLowerCase();
    const lang: "ar" | "en" | "ur" =
      langParam === "en" ? "en" : langParam === "ur" ? "ur" : "ar";

    // Per-language lookup + meta build, reusing the exact functions that back
    // the edge seo-meta handlers so structured data stays identical.
    let row:
      | NonNullable<Awaited<ReturnType<typeof fetchArArticle>>>
      | NonNullable<Awaited<ReturnType<typeof fetchEnArticle>>>
      | NonNullable<Awaited<ReturnType<typeof fetchUrArticle>>>
      | null = null;
    let meta: ReturnType<typeof articleMetaPayload> | null = null;
    let category: string | null = null;
    let categoryHref: string | null = null;
    let categoryLatest: Array<{
      href: string;
      title: string;
      excerpt: string;
      imageUrl: string | null;
      publishedAt: Date | string | null;
      newsType?: string | null;
      category?: string | null;
      categoryColor?: string | null;
    }> = [];
    let articleTagLinks: Array<{
      id: string;
      slug: string;
      nameAr: string;
      nameEn: string | null;
      href: string;
    }> = [];
    let reporterHref: string | null = null;

    if (lang === "en") {
      const r = await fetchEnArticle(slug);
      if (r) {
        row = r;
        meta = await buildEnArticlePayload(r, slug);
        category = r.categoryName || null;
        categoryHref = r.categorySlug ? `/en/category/${encodeURIComponent(r.categorySlug)}` : null;
        if (r.status === "published") {
          const latest = await editionRelated("en", r.id, r.categorySlug ? r.categoryId : null);
          categoryLatest = latest.map(item => ({
            ...item, imageUrl: item.imageUrl ? abs(item.imageUrl) : null,
            category, categoryColor: r.categoryColor || null,
          }));
        }
      }
    } else if (lang === "ur") {
      const r = await fetchUrArticle(slug);
      if (r) {
        row = r;
        meta = await buildUrArticlePayload(r, slug);
        category = r.categoryName || null;
        categoryHref = r.categorySlug ? `/ur/category/${encodeURIComponent(r.categorySlug)}` : null;
        if (r.status === "published") {
          const latest = await editionRelated("ur", r.id, r.categoryId);
          categoryLatest = latest.map(item => ({ ...item, imageUrl: item.imageUrl ? abs(item.imageUrl) : null }));
        }
      }
    } else {
      const r = await fetchArArticle(slug);
      if (r) {
        row = r;
        category = r.categoryName || null;
        const catSlug = r.categoryEnglishSlug || r.categorySlug;
        categoryHref = catSlug ? `/category/${catSlug}` : null;
        meta = await buildArArticlePayload(
          r,
          slug,
          `${SITE_URL}/article/${r.englishSlug || r.slug}`,
        );
        reporterHref = typeof meta.jsonLd.author === "object" && meta.jsonLd.author && "@type" in meta.jsonLd.author && meta.jsonLd.author["@type"] === "Person" && "url" in meta.jsonLd.author
          ? String(meta.jsonLd.author.url) : null;
        if (r.status === "published") {
          const tagRows = await db
            .select({
              id: tags.id,
              slug: tags.slug,
              nameAr: tags.nameAr,
              nameEn: tags.nameEn,
            })
            .from(articleTags)
            .innerJoin(tags, eq(tags.id, articleTags.tagId))
            .where(and(
              eq(articleTags.articleId, r.id),
              eq(tags.status, "active"),
            ))
            .orderBy(desc(tags.usageCount), tags.nameAr)
            .limit(12);
          articleTagLinks = tagRows
            .filter((tag) => tag.slug && tag.nameAr)
            .map((tag) => ({
              id: tag.id,
              slug: tag.slug,
              nameAr: tag.nameAr,
              nameEn: tag.nameEn || null,
              href: `/keyword/${encodeURIComponent(tag.slug)}`,
            }));
        }
        if (r.categoryId) {
          const latestRows = await db
            .select({
              slug: articles.slug,
              englishSlug: articles.englishSlug,
              title: articles.title,
              excerpt: articles.excerpt,
              imageUrl: articles.imageUrl,
              publishedAt: articles.publishedAt,
              newsType: articles.newsType,
              categoryColor: categories.color,
            })
            .from(articles)
            .leftJoin(categories, eq(articles.categoryId, categories.id))
            .where(and(
              eq(articles.categoryId, r.categoryId),
              eq(articles.status, "published"),
              ne(articles.id, r.id),
            ))
            .orderBy(desc(articles.publishedAt))
            .limit(8);
          categoryLatest = latestRows
            .filter((item) => item.title && (item.englishSlug || item.slug))
            .map((item) => ({
              href: `/article/${item.englishSlug || item.slug}`,
              title: item.title || "",
              excerpt: trunc(item.excerpt || "", 160),
              imageUrl: item.imageUrl ? abs(item.imageUrl) : null,
              publishedAt: item.publishedAt,
              newsType: item.newsType || null,
              category,
              categoryColor: item.categoryColor || null,
            }));
        }
      }
    }

    if (!row || !meta) return res.status(404).set("Cache-Control", "no-store").json({ error: "not_found" });

    // Unpublished articles have no public representation. This endpoint feeds
    // the SSR renderer, and the edge already serves 410 for these slugs, so
    // returning the row here only created an anonymous read path into drafts,
    // scheduled/embargoed pieces and archived articles.
    if (row.status !== "published") {
      return res.status(404).set("Cache-Control", "no-store").json({ error: "not_found" });
    }

    const seoData = (row.seo as any) || {};
    const [entityRules, tagRules] = lang === "ar"
      ? await Promise.all([getEntityLinkRules().catch(() => []), getTagLinkRules().catch(() => [])])
      : [[], []];

    return res.json({
      lang,
      slug: row.slug,
      englishSlug: row.englishSlug,
      title: row.title,
      excerpt: row.excerpt || row.aiSummary || "",
      contentHtml:
        lang === "ar"
          ? linkLeaderMentions(withServiceLinkHtml(withWorldCupHubLink(stripUnsafeHtml(row.content || ""), row.title), {
              title: row.title,
              categorySlug: "categorySlug" in row ? row.categorySlug : null,
              articleType: "articleType" in row ? row.articleType : null,
            }), [...clubLinkRules(row.content || "", "categorySlug" in row ? row.categorySlug : null), ...entityRules], tagRules)
          : stripUnsafeHtml(row.content || ""),
      imageUrl: abs(row.imageUrl),
      ...("articleType" in row ? { articleType: row.articleType, imageAlt: row.imageAlt,
        imageCaption: row.imageCaption, imageSource: row.imageSource,
        isAiGeneratedImage: row.isAiGeneratedImage, isAiGeneratedThumbnail: row.isAiGeneratedThumbnail } : {}),
      // English hero caption/alt live in en_articles.seo (shared/enArticleImageText.ts).
      ...(lang === "en" ? (({ alt, caption }) => ({ imageAlt: alt, imageCaption: caption, isAiGeneratedImage: "seoMetadata" in row && row.seoMetadata != null && "isAiGeneratedImage" in row.seoMetadata && row.seoMetadata.isAiGeneratedImage === true }))(getEnHeroImageText(row.seo, row.title)) : {}),
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      author: meta.author,
      reporterHref,
      category,
      categoryHref,
      categoryLatest,
      articleTags: articleTagLinks,
      keywords: Array.isArray(seoData.keywords) ? seoData.keywords : [],
      meta: {
        title: meta.title,
        description: meta.description,
        canonical: meta.canonical,
        image: meta.image,
        robots: meta.robots,
        googlebotNews: meta.googlebotNews,
        locale: meta.locale,
        siteName: meta.siteName,
        hreflang: meta.hreflang,
        publishedTime: meta.publishedTime,
        modifiedTime: meta.modifiedTime,
        section: meta.section,
        tags: meta.tags,
      },
      jsonLd: meta.jsonLd,
    });
  } catch (err) {
    console.error("[articles/seo-bundle] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

/**
 * Aggregated SSR bundle for the Next.js category page. Resolves the category by
 * englishSlug or Arabic slug (matching the canonical URL the edge emits), then
 * returns category meta + a renderable list of recent published articles
 * (title, slug, image, excerpt) so the list paints server-side.
 */
router.get("/api/categories/:slug/seo-bundle", seoProjectionCacheMiddleware, async (req, res) => {
  res.set(
    "Cache-Control",
    "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
  );
  try {
    const slug = safeDecode(String(req.params.slug || ""));
    if (!slug) return res.status(400).json({ error: "missing slug" });
    const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 30, maxLimit: 60 });
    if (!pg) return;
    const limit = pg.limit;
    const page = archivePage(req.query.page);
    if (page === null) return res.status(400).set("Cache-Control", "no-store").json({ error: "invalid_page" });

    const where = or(eq(categories.englishSlug, slug), eq(categories.slug, slug));
    const [cat] = await db
      .select({
        id: categories.id,
        nameAr: categories.nameAr,
        nameEn: categories.nameEn,
        description: categories.description,
        slug: categories.slug,
        englishSlug: categories.englishSlug,
        color: categories.color,
      })
      .from(categories)
      .where(where!)
      .limit(1);
    if (!cat) return res.status(404).set("Cache-Control", "no-store").json({ error: "not_found" });

    const displayName = cat.nameAr || cat.nameEn || "";
    const canonicalSlug = cat.englishSlug || cat.slug;
    const rows = await db
      .select({
        id: articles.id,
        slug: articles.slug,
        englishSlug: articles.englishSlug,
        title: articles.title,
        excerpt: articles.excerpt,
        imageUrl: articles.imageUrl,
        publishedAt: articles.publishedAt,
        newsType: articles.newsType,
      })
      .from(articles)
      .where(and(eq(articles.categoryId, cat.id), eq(articles.status, "published")))
      .orderBy(desc(articles.publishedAt), desc(articles.id))
      .offset((page - 1) * limit)
      .limit(limit + 1);
    if (page > 1 && rows.length === 0) return res.status(404).set("Cache-Control", "no-store").json({ error: "not_found" });
    const categoryPath = `/category/${canonicalSlug}`;

    return res.json({
      slug: cat.slug,
      englishSlug: cat.englishSlug,
      name: displayName,
      description: trunc(cat.description || `أحدث الأخبار في ${displayName}`, 220),
      canonical: `${SITE_URL}${archiveHref(categoryPath, page)}`,
      pagination: { page, limit, hasMore: rows.length > limit, previousHref: page > 1 ? archiveHref(categoryPath, page - 1) : null, nextHref: rows.length > limit ? archiveHref(categoryPath, page + 1) : null },
      color: cat.color || null,
      articles: rows.slice(0, limit).map((r) => ({
        id: r.id,
        href: `/article/${r.englishSlug || r.slug}`,
        title: r.title || "",
        excerpt: trunc(r.excerpt || "", 160),
        imageUrl: r.imageUrl ? abs(r.imageUrl) : null,
        publishedAt: r.publishedAt,
        newsType: r.newsType || null,
        category: displayName,
        categoryColor: cat.color || null,
      })),
    });
  } catch (err) {
    console.error("[categories/seo-bundle] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

/**
 * Aggregated SSR bundle for the Next.js homepage: latest published articles
 * (renderable cards) + the section list. Mirrors the homepage edge handler's
 * queries but returns full card fields instead of a hidden link list.
 */
router.get("/api/edge/home-bundle", seoProjectionCacheMiddleware, async (_req, res) => {
  res.set(
    "Cache-Control",
    "public, max-age=60, s-maxage=180, stale-while-revalidate=600",
  );
  try {
    const [rows, cats] = await Promise.all([
      db
        .select({
          slug: articles.slug,
          englishSlug: articles.englishSlug,
          title: articles.title,
          excerpt: articles.excerpt,
          imageUrl: articles.imageUrl,
          publishedAt: articles.publishedAt,
          newsType: articles.newsType,
          categoryName: categories.nameAr,
          categoryColor: categories.color,
        })
        .from(articles)
        .leftJoin(categories, eq(articles.categoryId, categories.id))
        .where(eq(articles.status, "published"))
        // «إنعاش»: صدارة الموجز بوقت الإنعاش دون تغيير تاريخ النشر الظاهر
        .orderBy(desc(sql`COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})`))
        .limit(30),
      db
        .select({
          nameAr: categories.nameAr,
          slug: categories.slug,
          englishSlug: categories.englishSlug,
          color: categories.color,
        })
        .from(categories)
        .limit(40),
    ]);

    return res.json({
      canonical: SITE_URL,
      articles: rows.map((r) => ({
        href: `/article/${r.englishSlug || r.slug}`,
        title: r.title || "",
        excerpt: trunc(r.excerpt || "", 160),
        imageUrl: r.imageUrl ? abs(r.imageUrl) : null,
        publishedAt: r.publishedAt,
        newsType: r.newsType || null,
        category: r.categoryName || null,
        categoryColor: r.categoryColor || null,
      })),
      sections: cats
        .filter((c) => c.nameAr)
        .map((c) => ({
          href: `/category/${c.englishSlug || c.slug}`,
          title: c.nameAr || "",
          color: c.color || null,
        })),
    });
  } catch (err) {
    console.error("[edge/home-bundle] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

/**
 * No-secret diagnostics for the Google Indexing API (the driver of instant
 * archiving). Reports whether credentials are configured + valid, a masked
 * client email, the private-key shape, and the last submission result + counts
 * since boot. Use to confirm "is instant indexing actually working right now?"
 */
router.get("/api/edge/indexing-status", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const { getIndexingDiagnostics } = await import(
      "../services/googleIndexingService"
    );
    return res.json(getIndexingDiagnostics());
  } catch (err) {
    console.error("[edge/indexing-status] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

// عدد مرات إعادة الحساب حين يتغيّر جيل كاش SEO أثناء الحساب (نشر/تعديل خبر في
// اللحظة نفسها). فحص 2026-12-11: كل ردود 503 على هذه النقطة (~3/ساعة) جاءت خلال
// أقل من 100ms بعد "[SeoCacheInvalidation] generation=…": الحساب يبدأ تحت جيل
// قديم، ينشر محرر خبرًا، فيُرمى الناتج ويرجع 503 إلى عامل Cloudflare الذي لا
// يعيد المحاولة — فتخرج تلك المشاهدة بقالب عام بلا وسوم المقال. الصحيح أن نعيد
// الحساب تحت الجيل الجديد بدل التخلي عن الطلب.
const EDGE_META_GENERATION_ATTEMPTS = 3;

/**
 * يحسب meta المسار تحت الجيل الحالي، ويعيد الحساب إن تغيّر الجيل قبل اكتماله.
 * يعيد null فقط إن تغيّر الجيل في كل المحاولات (سيل نشر متواصل).
 */
async function resolveEdgeSeoMeta(path: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < EDGE_META_GENERATION_ATTEMPTS; attempt++) {
    const generation = getSeoCacheGeneration();
    const cacheKey = `edge:seo-meta:${generation}:${path}`;
    const cached = edgeMetaCache.get<Record<string, unknown>>(cacheKey);
    if (cached !== null) return cached;

    let flight = edgeMetaInflight.get(cacheKey);
    if (!flight) {
      const compute = async (): Promise<Record<string, unknown>> => {
        const staticMeta = staticPageMeta(path);
        if (staticMeta) {
          edgeMetaCache.set(cacheKey, staticMeta, EDGE_META_MATCH_TTL);
          return staticMeta;
        }

        for (const handler of ROUTE_HANDLERS) {
          const match = path.match(handler.pattern);
          if (!match) continue;
          const meta = await handler.handle(match);
          if (meta) {
            const payload = meta as Record<string, unknown>;
            edgeMetaCache.set(cacheKey, payload, EDGE_META_MATCH_TTL);
            return payload;
          }
          const missing = notFoundMeta(path);
          edgeMetaCache.set(cacheKey, missing, EDGE_META_MISS_TTL);
          return missing;
        }

        const fallback = isKnownSpaTopLevelPath(path) ? defaultMeta(path) : notFoundMeta(path);
        edgeMetaCache.set(cacheKey, fallback, EDGE_META_MISS_TTL);
        return fallback;
      };
      const started: Promise<Record<string, unknown>> = compute().finally(() => {
        if (edgeMetaInflight.get(cacheKey) === started) edgeMetaInflight.delete(cacheKey);
      });
      edgeMetaInflight.set(cacheKey, started);
      flight = started;
    }

    const payload = await flight;
    // ناتج حُسب تحت جيل قديم قد يحمل نسخة الخبر قبل التعديل: لا نرسله، نعيد الحساب.
    if (generation === getSeoCacheGeneration()) return payload;
  }
  return null;
}

router.get("/api/edge/seo-meta", async (req, res) => {
  // مثل slug-redirect: CF يمتص التكرار؛ s-maxage=60 كان يعيد ضرب الأصل كل دقيقة.
  res.set("Cache-Control", "public, max-age=0, s-maxage=60");
  try {
    const raw = String(req.query.path || "");
    if (!raw.startsWith("/")) return res.json(defaultMeta(raw));

    // طبّع المسار (بدون ?utm_*/#) حتى لا يتفتت الكاش — نفس منطق slug-redirect.
    const path = normalizeSeoPath(raw);
    if (path === null) return res.status(400).set("Cache-Control", "no-store").json({ error: "invalid_page" });

    const payload = await resolveEdgeSeoMeta(path);
    if (payload === null) {
      // Retry-After يجعلها في Sentry تحذيرًا («أعد المحاولة») لا خطأً عالي الأولوية.
      return res
        .status(503)
        .set("Cache-Control", "no-store")
        .set("Retry-After", "1")
        .json({ error: "content_changed_retry" });
    }
    return res.json(payload);
  } catch (err) {
    console.error("[edge/seo-meta] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

router.get("/api/reporters/:slug/seo-bundle", seoProjectionCacheMiddleware, async (req, res) => {
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  try {
    const idOrSlug = safeDecode(String(req.params.slug || ""));
    if (!idOrSlug) return res.status(400).json({ error: "missing slug" });
    const [row] = await db
      .select({
        slug: staff.slug,
        userId: staff.userId,
        name: staff.name,
        nameAr: staff.nameAr,
        titleAr: staff.titleAr,
        bioAr: staff.bioAr,
        profileImage: staff.profileImage,
        userProfileImage: users.profileImageUrl,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(staff)
      .leftJoin(users, eq(staff.userId, users.id))
      .where(
        and(
          or(eq(staff.slug, idOrSlug), eq(staff.userId, idOrSlug)),
          eq(staff.isActive, true),
          inArray(staff.staffType, ["reporter", "writer", "opinion_author", "content_creator"]),
        ),
      )
      .limit(1);
    if (!row) return res.status(404).json({ error: "not_found" });

    const profileSlug = row.slug || row.userId || idOrSlug;
    const canonical = reporterProfileUrl(SITE_URL, profileSlug, "ar");
    const fullName =
      row.nameAr || [row.firstName, row.lastName].filter(Boolean).join(" ") || profileSlug;
    const bio = row.bioAr || "";
    const description =
      bio.slice(0, 220) || `مقالات وأخبار الكاتب ${fullName} على صحيفة سبق الإلكترونية.`;
    const rawImage = row.profileImage || row.userProfileImage || "";
    const imageUrl = rawImage ? abs(rawImage) : BRAND_OG_IMAGE;
    const jobTitle = row.titleAr || "كاتب — سبق";

    const recent = row.userId
      ? await db
          .select({
            slug: articles.slug,
            englishSlug: articles.englishSlug,
            title: articles.title,
            excerpt: articles.excerpt,
            imageUrl: articles.imageUrl,
            publishedAt: articles.publishedAt,
            newsType: articles.newsType,
          })
          .from(articles)
          .where(
            and(
              eq(articles.status, "published"),
              or(eq(articles.reporterId, row.userId), eq(articles.authorId, row.userId)),
            ),
          )
          .orderBy(desc(articles.publishedAt))
          .limit(20)
      : [];

    const person = buildPersonJsonLd({
      name: fullName,
      url: canonical,
      image: imageUrl,
      description,
      jobTitle,
      worksFor: SABQ_ORG_AR,
    });
    const jsonLd = buildProfilePageJsonLd({
      name: fullName,
      url: canonical,
      description,
      image: imageUrl,
      person,
    });

    return res.json({
      slug: profileSlug,
      name: fullName,
      jobTitle,
      bio: bio || description,
      imageUrl,
      canonical,
      articles: recent.map((a) => ({
        href: `/article/${a.englishSlug || a.slug}`,
        title: a.title || "",
        excerpt: a.excerpt || "",
        imageUrl: a.imageUrl ? abs(a.imageUrl) : null,
        publishedAt: a.publishedAt ? new Date(a.publishedAt).toISOString() : null,
        newsType: a.newsType || null,
      })),
      jsonLd,
    });
  } catch (err) {
    console.error("[edge/reporters/seo-bundle] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

router.get("/api/muqtarab/:angleSlug/seo-bundle", seoProjectionCacheMiddleware, async (req, res) => {
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  try {
    const slug = safeDecode(String(req.params.angleSlug || ""));
    if (!slug) return res.status(400).json({ error: "missing slug" });
    const [ang] = await db
      .select({
        id: angles.id,
        nameAr: angles.nameAr,
        slug: angles.slug,
        shortDesc: angles.shortDesc,
        coverImageUrl: angles.coverImageUrl,
        isActive: angles.isActive,
        managerFirstName: users.firstName,
        managerLastName: users.lastName,
        managerBio: users.bio,
        managerImage: users.profileImageUrl,
        managerStaffSlug: angleManagerStaff.slug,
        managerStaffNameAr: angleManagerStaff.nameAr,
        managerStaffBioAr: angleManagerStaff.bioAr,
        managerStaffImage: angleManagerStaff.profileImage,
      })
      .from(angles)
      .leftJoin(users, eq(angles.managerUserId, users.id))
      .leftJoin(angleManagerStaff, eq(angles.managerUserId, angleManagerStaff.userId))
      .where(eq(angles.slug, slug))
      .limit(1);
    if (!ang || !ang.isActive) return res.status(404).json({ error: "not_found" });

    const canonical = muqtarabAngleUrl(SITE_URL, ang.slug);
    const description = (
      ang.shortDesc || `زاوية ${ang.nameAr} على منصة مُقترب من صحيفة سبق الإلكترونية.`
    ).slice(0, 220);
    const { absolute: imageUrl } = await resolveMuqtarabOgImage(SITE_URL, ang.coverImageUrl);
    const writerName =
      ang.managerStaffNameAr ||
      [ang.managerFirstName, ang.managerLastName].filter(Boolean).join(" ") ||
      ang.nameAr;
    const writerBio = (ang.managerStaffBioAr || ang.managerBio || description).slice(0, 220);
    const writerImage = abs(ang.managerStaffImage || ang.managerImage || ang.coverImageUrl);
    const writerProfileUrl = ang.managerStaffSlug
      ? reporterProfileUrl(SITE_URL, ang.managerStaffSlug, "ar")
      : null;

    const angleTopics = await db
      .select({
        slug: topics.slug,
        title: topics.title,
        excerpt: topics.excerpt,
        heroImageUrl: topics.heroImageUrl,
        publishedAt: topics.publishedAt,
      })
      .from(topics)
      .where(and(eq(topics.angleId, ang.id), eq(topics.status, "published")))
      .orderBy(desc(topics.publishedAt))
      .limit(24);

    const person = buildPersonJsonLd({
      name: writerName,
      url: writerProfileUrl || canonical,
      image: writerImage,
      description: writerBio,
      jobTitle: `كاتب زاوية ${ang.nameAr} — مُقترب`,
      worksFor: SABQ_ORG_AR,
    });
    const jsonLd = buildProfilePageJsonLd({
      name: `${ang.nameAr} — مُقترب`,
      url: canonical,
      description,
      image: imageUrl,
      person,
    });

    return res.json({
      slug: ang.slug,
      name: ang.nameAr,
      description,
      imageUrl,
      writerName,
      writerBio,
      writerProfileUrl,
      canonical,
      topics: angleTopics.map((t) => ({
        href: `/muqtarab/${encodeURIComponent(ang.slug)}/topic/${encodeURIComponent(t.slug)}`,
        title: t.title || "",
        excerpt: t.excerpt || "",
        imageUrl: t.heroImageUrl ? abs(t.heroImageUrl) : null,
        publishedAt: t.publishedAt ? new Date(t.publishedAt).toISOString() : null,
      })),
      jsonLd,
    });
  } catch (err) {
    console.error("[edge/muqtarab/seo-bundle] error:", err);
    return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
  }
});

router.get(
  "/api/muqtarab/:angleSlug/topic/:topicSlug/seo-bundle",
  seoProjectionCacheMiddleware,
  async (req, res) => {
    res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
    try {
      const angleSlug = safeDecode(String(req.params.angleSlug || ""));
      const topicSlug = safeDecode(String(req.params.topicSlug || ""));
      if (!angleSlug || !topicSlug) return res.status(400).json({ error: "missing slug" });

      const row = publishedRow(
        (
          await db
            .select({
              title: topics.title,
              excerpt: topics.excerpt,
              content: topics.content,
              heroImageUrl: topics.heroImageUrl,
              status: topics.status,
              seoMeta: topics.seoMeta,
              topicSlug: topics.slug,
              publishedAt: topics.publishedAt,
              updatedAt: topics.updatedAt,
              angleNameAr: angles.nameAr,
              angleSlug: angles.slug,
              angleCover: angles.coverImageUrl,
            })
            .from(topics)
            .innerJoin(angles, eq(topics.angleId, angles.id))
            .where(and(eq(angles.slug, angleSlug), eq(topics.slug, topicSlug)))
            .limit(1)
        )[0],
      );
      if (!row) return res.status(404).json({ error: "not_found" });

      const seoMeta = (row.seoMeta as Record<string, unknown>) || {};
      const contentObj = (row.content as Record<string, unknown>) || {};
      const rawHtml =
        typeof contentObj.html === "string"
          ? contentObj.html
          : typeof contentObj.plainText === "string"
            ? `<p>${escapeHtml(contentObj.plainText)}</p>`
            : "";
      const contentHtml = stripUnsafeHtml(rawHtml);
      const plain = typeof contentObj.plainText === "string" ? contentObj.plainText : "";
      const title = (typeof seoMeta.metaTitle === "string" && seoMeta.metaTitle) || row.title || "";
      const excerpt = (
        (typeof seoMeta.metaDescription === "string" && seoMeta.metaDescription) ||
        row.excerpt ||
        plain ||
        `${row.title} — زاوية ${row.angleNameAr} على مُقترب من صحيفة سبق الإلكترونية.`
      ).slice(0, 220);
      const { absolute: imageUrl } = await resolveMuqtarabOgImage(
        SITE_URL,
        typeof seoMeta.ogImage === "string" ? seoMeta.ogImage : undefined,
        row.heroImageUrl,
        row.angleCover,
      );
      const canonical = `${SITE_URL}/muqtarab/${encodeURIComponent(row.angleSlug)}/topic/${encodeURIComponent(row.topicSlug)}`;
      const publishedAt = row.publishedAt ? new Date(row.publishedAt).toISOString() : null;
      const updatedAt = row.updatedAt ? new Date(row.updatedAt).toISOString() : publishedAt;

      const jsonLd = {
        "@context": "https://schema.org",
        "@type": "Article",
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        headline: title,
        description: excerpt,
        image: [imageUrl],
        inLanguage: "ar",
        articleSection: row.angleNameAr,
        ...(publishedAt ? { datePublished: publishedAt } : {}),
        ...(updatedAt ? { dateModified: updatedAt } : {}),
        publisher: {
          "@type": "NewsMediaOrganization",
          name: ARTICLE_BRAND.ar.name,
          logo: { "@type": "ImageObject", url: BRAND_OG_IMAGE, width: 1200, height: 630 },
        },
      };

      return res.json({
        angleSlug: row.angleSlug,
        angleName: row.angleNameAr,
        topicSlug: row.topicSlug,
        title,
        excerpt,
        contentHtml,
        imageUrl,
        publishedAt,
        updatedAt,
        canonical,
        jsonLd,
      });
    } catch (err) {
      console.error("[edge/muqtarab/topic/seo-bundle] error:", err);
      return res.status(500).set("Cache-Control", "no-store").json({ error: "internal" });
    }
  },
);

export default router;
