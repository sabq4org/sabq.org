import { Router, type RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { getRealIp } from "../utils/trustedProxyIp";
import { attribution, callTool, openApi, resources, Unavailable } from "../services/newsroom/catalogue";
import type { NewsArticle } from "../services/newsroom/news";
import type { GuideDetail } from "../services/newsroom/guides";
import { publicMcp } from "../services/newsroom/protocol";

const router = Router();
router.use((_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" });
  next();
});
router.use(rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(getRealIp(req)),
  handler: (_req, res) => { res.status(429).json({ error: "Too many requests." }); },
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
  lines.push("", item.summary);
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
        const item = response.data as NewsArticle | GuideDetail;
        res.set("Link", "<" + item.url + '>; rel="canonical"');
        if (asMarkdown) {
          res.type("text/markdown").send(markdown(item));
          return;
        }
      }
      res.json(response);
    } catch (error) {
      if (error instanceof Unavailable) res.status(404).json({ error: "Not available." });
      else if (error instanceof RangeError) res.status(400).json({ error: "Invalid parameters." });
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
