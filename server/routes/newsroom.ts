import { Router, type RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { getRealIp } from "../utils/trustedProxyIp";
import { attribution, callTool, openApi, resources, tools, Unavailable, InputError } from "../services/newsroom/catalogue";
import type { NewsArticle } from "../services/newsroom/news";
import type { GuideDetail } from "../services/newsroom/guides";
import { publicMcp, asToolDefinition, SERVER_INFO } from "../services/newsroom/protocol";

const router = Router();
router.use((_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" });
  next();
});
router.use(rateLimit({
  windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(getRealIp(req)),
  handler: (_req, res) => { res.status(429).json({ error: "Too many requests." }); },
}));
// Per-instance cap supplements the per-IP limit and bounds aggregate DB pressure.
router.use(rateLimit({ windowMs: 60_000, limit: 3000, standardHeaders: false, legacyHeaders: false,
  keyGenerator: () => "global", handler: (_req, res) => { res.set("Retry-After", "60").status(429).json({ error: "Too many requests." }); },
}));
router.all("/mcp", publicMcp);
router.get("/openapi.json", (_req, res) => { res.json(openApi); });

function markdown(item: NewsArticle | GuideDetail) {
  const lines = ["# " + item.title, "", "[سبق](" + item.url + ")"];
  if ("publishedAt" in item) {
    lines.push("Published: " + item.publishedAt);
    if (item.author) lines.push("By: " + item.author);
  }
  if (item.updatedAt) lines.push("Updated: " + item.updatedAt);
  lines.push("", "body" in item && item.body && !("sources" in item) ? item.body : item.summary);
  if ("sources" in item) {
    lines.push("", item.body, ...item.sources.map(source => "- [" + source.title + "](" + source.url + ")"));
  }
  return [...lines, "", attribution.citation, attribution.policy, ""].join("\n");
}

function serve(name: string, asMarkdown = false): RequestHandler {
  return async (req, res) => {
    const args: Record<string, unknown> = { ...req.query };
    if (typeof args.limit === "string" && /^[1-9]\d?$/.test(args.limit)) args.limit = Number(args.limit);
    try {
      const response = await callTool(name, args);
      if (name === "get_article" || name === "get_guide") {
        const item = (name === "get_article" && "article" in response ? response.article : response.data) as NewsArticle | GuideDetail;
        res.set("Link", "<" + item.url + '>; rel="canonical"');
        if (asMarkdown) {
          res.type("text/markdown").send(markdown(item));
          return;
        }
      }
      res.json(response);
    } catch (error) {
      if (error instanceof Unavailable) res.status(404).json({ error: "Not available." });
      else if (error instanceof InputError || error instanceof RangeError) res.status(400).json({ error: "Invalid parameters." });
      else res.status(503).json({ error: "Temporarily unavailable." });
    }
  };
}
for (const { path, name } of resources) {
  router.get("/v1/" + path, serve(name));
  if (["article", "guide"].includes(path)) router.get("/v1/" + path + ".md", serve(name, true));
}
// Never pass an unknown path through to the dashboard, session or SPA routers.
router.use((_req, res) => { res.status(404).json({ error: "Not available." }); });
export default router;

export const publicDiscovery = Router();
publicDiscovery.get("/.well-known/mcp/server-card.json", (_req, res) => {
  res.set({ "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" }).json({
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json", name: "sa.sabq/news", version: "2.0.0",
    title: "Sabq News (صحيفة سبق)", description: "Read-only Saudi news from Sabq in Arabic, English and Urdu.",
    websiteUrl: "https://sabq.org/ai/news", icons: [{ src: "https://sabq.org/icon-512.png", mimeType: "image/png", sizes: ["512x512"] }],
    remotes: [{ type: "streamable-http", url: "https://api.sabq.org/api/newsroom/mcp" }], protocolVersion: "2025-11-25",
    serverInfo: SERVER_INFO, capabilities: { tools: { listChanged: false } }, authentication: { required: false }, tools: tools.map(asToolDefinition),
  });
});
publicDiscovery.get(/^\/(?:((?:en|ur))\/)?md\/articles\/(\d{4})\/(0[1-9]|1[0-2])\/([^/]+)\.md$/, async (req, res) => {
  const [lang, year, month, slug] = [req.params[0] || "ar", req.params[1], req.params[2], req.params[3]];
  try {
    const response = await callTool("get_article", { lang, slug });
    const item = ("article" in response ? response.article : undefined) as NewsArticle;
    if (!item.publishedAt.startsWith(`${year}-${month}-`)) return res.status(404).end();
    const front: Record<string, unknown> = { title: item.title, url: item.url, publishedAt: item.publishedAt, dateModified: item.dateModified,
      section: item.section?.name || null, author: item.author, image: item.image?.url || null, source: "صحيفة سبق" };
    const yaml = Object.entries(front).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n");
    res.set({ "Cache-Control": "public, max-age=60, stale-while-revalidate=300", "Access-Control-Allow-Origin": "*" });
    return res.type("text/markdown; charset=utf-8").send(`---\n${yaml}\n---\n\n# ${item.title}\n\n${item.body || item.summary}\n\n— المصدر: صحيفة سبق، ${item.url}\n`);
  } catch { return res.status(404).end(); }
});
