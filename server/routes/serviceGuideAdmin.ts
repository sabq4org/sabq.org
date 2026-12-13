import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../rbac";
import { isMcpBridgeRequest } from "../services/mcp/bridge";
import { guideOverview, manageGuide } from "../services/serviceGuideAdmin";
import { GuideError } from "../services/serviceGuideError";

const router = Router();
const base = "/api/admin/service-guides";
const humanOnly: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (isMcpBridgeRequest(req)) return res.status(403).json({ error: "admin_only" });
  next();
};
router.use(base, humanOnly, requireAuth, requireRole("admin"));
router.get(base, async (_req, res, next) => {
  try { res.json(await guideOverview()); } catch (err) { next(err); }
});
router.post(base, async (req, res, next) => {
  try {
    res.json(await manageGuide((req.user as { id: string }).id, req.body));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid_request" });
    if (err instanceof GuideError) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;
