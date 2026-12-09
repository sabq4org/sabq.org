// «غرفة الوكلاء» — GET {/api/desk,/api/v1/staff}/agents (2026-11-30).
// HTTP فقط؛ الاستعلامات في services/deskAgentsService.ts (ADR-001).
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § غرفة الوكلاء.

import type { Request, RequestHandler, Response, Router } from "express";
import type { StaffAppErrorBody } from "@shared/staffApp";
import { canSeeDeskAgentDetail, canSeeDeskAgents, isDeskAgentId } from "@shared/deskAgents";
import type { StaffAuthContext } from "../services/staffAppService";
import { getDeskAgents } from "../services/deskAgentsService";
import { DeskAgentDetailForbiddenError, getDeskAgentDetail } from "../services/deskAgentDetailsService";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };

export interface DeskAgentsRouteDeps {
  requireStaffAuth: RequestHandler;
  sendError: (res: Response, status: number, body: StaffAppErrorBody) => unknown;
}

export function registerDeskAgentsRoutes(router: Router, deps: DeskAgentsRouteDeps): void {
  router.get("/agents", deps.requireStaffAuth, async (req: Request, res: Response) => {
    const ctx = (req as StaffRequest).staffAuth;
    if (!ctx) {
      return deps.sendError(res, 401, { code: "unauthorized", message: "يجب تسجيل الدخول" });
    }
    if (!canSeeDeskAgents(ctx.capabilities)) {
      return deps.sendError(res, 403, { code: "forbidden", message: "غرفة الوكلاء للمشرفين فقط" });
    }
    try {
      const body = await getDeskAgents();
      res.set("Cache-Control", "private, no-store");
      return res.json(body);
    } catch (error) {
      console.error("[DeskAgents] GET /agents failed:", error instanceof Error ? error.message : error);
      return deps.sendError(res, 500, { code: "server_error", message: "تعذر تحميل غرفة الوكلاء" });
    }
  });

  // ما فعله وكيل واحد اليوم صفًّا صفًّا (2026-12-01). كل وكيل بصلاحية قسمه.
  router.get("/agents/:id/today", deps.requireStaffAuth, async (req: Request, res: Response) => {
    const ctx = (req as StaffRequest).staffAuth;
    if (!ctx) {
      return deps.sendError(res, 401, { code: "unauthorized", message: "يجب تسجيل الدخول" });
    }
    const id = req.params.id;
    if (!isDeskAgentId(id)) {
      return deps.sendError(res, 404, { code: "not_found", message: "الوكيل غير موجود" });
    }
    if (!canSeeDeskAgentDetail(id, ctx.capabilities)) {
      return deps.sendError(res, 403, { code: "forbidden", message: "تفاصيل هذا الوكيل لقسمه فقط" });
    }
    try {
      const body = await getDeskAgentDetail(id, { userId: ctx.user.id, capabilities: ctx.capabilities });
      res.set("Cache-Control", "private, no-store");
      return res.json(body);
    } catch (error) {
      if (error instanceof DeskAgentDetailForbiddenError) {
        return deps.sendError(res, 403, { code: "forbidden", message: "تفاصيل هذا الوكيل لقسمه فقط" });
      }
      console.error(`[DeskAgents] GET /agents/${id}/today failed:`, error instanceof Error ? error.message : error);
      return deps.sendError(res, 500, { code: "server_error", message: "تعذر تحميل تفاصيل الوكيل" });
    }
  });
}
