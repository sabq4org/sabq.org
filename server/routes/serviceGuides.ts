import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { requirePermission, requireRole } from "../rbac";
import { prepareGuideDraft, publishGuideDraft, guideBrief, GuideError } from "../services/serviceGuideWorkflow";

const router = Router();
const base = "/api/service-guides";
const gate: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  const bridge = (req as typeof req & { sabqMcpBridge?: { userId: string } }).sabqMcpBridge;
  if (!bridge?.userId || bridge.userId !== (req.user as { id?: string } | undefined)?.id) return res.status(403).json({ error: "connector_only" });
  res.locals.guideActor = bridge.userId;
  next();
};

function operation(permission: string, handle: (actor: string, req: Parameters<RequestHandler>[0]) => Promise<unknown>) {
  const run: RequestHandler = async (req, res, next) => {
    try {
      const result = await handle(res.locals.guideActor, req);
      return res.json(result);
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid_request", fields: err.issues.map(i => i.path) });
      if (err instanceof GuideError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  };
  return [gate, requireRole("service_guides_bot"), requirePermission("service_guides." + permission), run];
}

const request = z.strictObject({ desk: z.strictObject({ id: z.string().uuid(), version: z.number().int().positive() }).optional() });
const draftId = z.string().uuid();
router.get(base + "/brief", ...operation("read", (actor, req) => guideBrief(actor, req.query)));
router.post(base + "/drafts", ...operation("prepare", (actor, req) => prepareGuideDraft(actor, req.body)));
router.post(base + "/news/:id/publish", ...operation("publish_news", (actor, req) => {
  const { desk } = request.parse(req.body ?? {});
  return publishGuideDraft(actor, draftId.parse(req.params.id), "news", undefined, desk);
}));
router.post(base + "/answers/:id/publish", ...operation("publish_answer", (actor, req) => {
  const { desk } = request.parse(req.body ?? {});
  return publishGuideDraft(actor, draftId.parse(req.params.id), "answer", undefined, desk);
}));
router.post(base + "/answers/:id/revisions/:revisionId/publish", ...operation("update_answer", (actor, req) => {
  const { desk } = request.parse(req.body ?? {});
  return publishGuideDraft(actor, draftId.parse(req.params.revisionId), "revision", req.params.id, desk);
}));
export default router;
