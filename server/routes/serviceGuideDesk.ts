import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { getEffectiveUserPermissions, requireAuth, requirePermission, requireRole } from "../rbac";
import { isMcpBridgeRequest } from "../services/mcp/bridge";
import { submitSignal, reportRun } from "../services/serviceGuideDeskIntake";
import { actOnItem, deskOverview } from "../services/serviceGuideDesk";
import { GuideError } from "../services/serviceGuideError";

const router = Router();
const adminPath = "/api/admin/service-guides/desk";
const gate = (admin: boolean): RequestHandler => (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  const userId = (req.user as { id?: string } | undefined)?.id;
  const bridge = (req as Request & { sabqMcpBridge?: { userId?: string } }).sabqMcpBridge;
  if (admin && isMcpBridgeRequest(req)) return res.status(403).json({ error: "admin_only" });
  if (!admin && (!bridge?.userId || bridge.userId !== userId)) return res.status(403).json({ error: "connector_only" });
  next();
};
const handle = (fn: (actor: string, req: Request) => Promise<unknown>): RequestHandler => async (req, res, next) => {
  try {
    const actor = (req.user as {id?: string} | undefined)?.id;
    if (!actor) return res.status(403).json({ error: "actor_required" });
    res.json(await fn(actor, req));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid_request", fields: err.issues.map(i => i.path) });
    if (err instanceof GuideError) return res.status(err.status).json({ error: err.message });
    next(err);
  }
};
const scout = [gate(false), requireRole("service_guide_scout")];
const editor = [gate(false), requireRole("service_guides_bot")];
router.post("/api/service-desk/signals", ...scout, requirePermission("service_desk.submit"), handle((actor, req) => submitSignal(actor, req.body)));
router.post("/api/service-desk/runs", ...scout, requirePermission("service_desk.report"), handle((actor, req) => reportRun(actor, req.body)));
router.get("/api/service-desk/queue", ...editor, requirePermission("service_guides.read"), handle((actor, req) => deskOverview(actor, req.query)));
router.post("/api/service-desk/work", ...editor, requirePermission("service_guides.prepare"), handle((actor, req) => actOnItem(actor, req.body, false)));
router.use(adminPath, gate(true), requireAuth, requireRole("admin", "service_desk_supervisor"), requirePermission("service_desk.review"));
router.get(adminPath, handle((_actor, req) => deskOverview(undefined, req.query)));
router.post(adminPath, handle(async (actor, req) => actOnItem(actor, req.body, true, (await getEffectiveUserPermissions(actor)).includes("*"))));
export default router;
