/**
 * صفحة «الموصلات» — /api/admin/connectors (صلاحية connectors.manage؛ المسؤولون ضمنيًا).
 * المسؤول يضيف موصل MCP لأي خدمة (رابط + تسجيل دخول أو مفتاح مشفر)، ويختار لكل أداة
 * ممنوع/قراءة/تنفيذ بموافقتك، والبوتات المسموح لها، والحد اليومي، والإيقاف الفوري.
 * هذه المسارات خارج كتالوج /api/mcp، فلا يدير بوتٌ الموصلات. docs/systems/connectors/SYSTEM.md
 */
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { CONNECTORS_MANAGE_PERMISSION, connectorCreateSchema, connectorUpdateSchema } from "@shared/connectors";
import { PERMISSION_CODES } from "@shared/rbac-constants";
import { logActivity, requireAuth, requirePermission } from "../rbac";
import {
  ConnectorError,
  createConnector,
  deleteConnector,
  finishOAuth,
  getConnectorView,
  listCalls,
  loadOverview,
  startOAuth,
  stopConnector,
  syncTools,
  updateConnector,
} from "../services/connectors/connectorsService";

const router = Router();
const base = "/api/admin/connectors";
const idParam = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);

const PERMISSION = PERMISSION_CODES.CONNECTORS_MANAGE;
if (PERMISSION !== CONNECTORS_MANAGE_PERMISSION) throw new Error("connectors.manage mismatch");

router.use(base, (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
}, requireAuth, requirePermission(PERMISSION));

function actorId(req: Request): string {
  return (req.user as { id: string }).id;
}

function fail(res: Response, error: unknown): void {
  if (error instanceof ConnectorError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ code: "INVALID", message: "بيانات غير صالحة", issues: error.issues.slice(0, 5) });
    return;
  }
  const pgCode = (error as { code?: string } | null)?.code;
  if (pgCode === "42P01") {
    res.status(503).json({ code: "NOT_READY", message: "الموصلات غير مهيأة بعد (ملف SQL لم يُنفّذ)" });
    return;
  }
  // لا نطبع تفاصيل الخطأ: قد تحمل رموزًا أو مفاتيح.
  console.error("[ConnectorsAdmin] request failed");
  res.status(500).json({ message: "تعذر تنفيذ العملية" });
}

async function audit(req: Request, action: string, entityId: string, newValue?: Record<string, unknown>): Promise<void> {
  try {
    await logActivity({ userId: actorId(req), action, entityType: "connector", entityId, ...(newValue ? { newValue } : {}), metadata: { ip: req.ip, userAgent: req.get("user-agent") ?? undefined } });
  } catch {
    console.error("[ConnectorsAdmin] audit write failed");
  }
}

// العودة من صفحة الدخول في الخدمة (قبل /:id حتى لا يُقرأ «oauth» كمعرّف).
router.get(`${base}/oauth/callback`, async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const denied = typeof req.query.error === "string";
  if (denied || !code || !state) {
    res.redirect(302, "/dashboard/connectors?oauth=denied");
    return;
  }
  try {
    const id = await finishOAuth(state, code, actorId(req));
    await audit(req, "connector.oauth_connected", id);
    res.redirect(302, `/dashboard/connectors?c=${encodeURIComponent(id)}&oauth=ok`);
  } catch (error) {
    const reason = error instanceof ConnectorError ? error.code : "FAILED";
    res.redirect(302, `/dashboard/connectors?oauth=failed&reason=${encodeURIComponent(reason)}`);
  }
});

router.get(base, async (_req, res) => {
  try {
    res.json(await loadOverview());
  } catch (error) {
    fail(res, error);
  }
});

router.post(base, async (req, res) => {
  try {
    const input = connectorCreateSchema.parse(req.body);
    const view = await createConnector(input, actorId(req));
    await audit(req, "connector.created", view.id, { name: view.name, url: view.url, authType: view.authType });
    res.status(201).json(view);
  } catch (error) {
    fail(res, error);
  }
});

router.get(`${base}/:id`, async (req, res) => {
  try {
    res.json(await getConnectorView(idParam.parse(req.params.id)));
  } catch (error) {
    fail(res, error);
  }
});

router.patch(`${base}/:id`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const patch = connectorUpdateSchema.parse(req.body);
    const view = await updateConnector(id, patch);
    const { secret, ...rest } = patch;
    await audit(req, "connector.updated", id, { ...rest, ...(secret !== undefined ? { secret: "[replaced]" } : {}) });
    res.json(view);
  } catch (error) {
    fail(res, error);
  }
});

router.post(`${base}/:id/stop`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const view = await stopConnector(id);
    await audit(req, "connector.stopped", id);
    res.json(view);
  } catch (error) {
    fail(res, error);
  }
});

router.post(`${base}/:id/sync`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    res.json(await syncTools(id, actorId(req)));
  } catch (error) {
    fail(res, error);
  }
});

router.post(`${base}/:id/oauth/start`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const out = await startOAuth(id, actorId(req));
    await audit(req, "connector.oauth_started", id);
    res.json(out);
  } catch (error) {
    fail(res, error);
  }
});

router.get(`${base}/:id/calls`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const limit = Number(req.query.limit) || 30;
    res.json(await listCalls(id, limit));
  } catch (error) {
    fail(res, error);
  }
});

router.delete(`${base}/:id`, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    await deleteConnector(id);
    await audit(req, "connector.deleted", id);
    res.json({ ok: true });
  } catch (error) {
    fail(res, error);
  }
});

export default router;
