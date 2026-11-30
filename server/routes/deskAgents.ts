// «غرفة الوكلاء» — GET {/api/desk,/api/v1/staff}/agents (2026-11-30).
// HTTP فقط؛ الاستعلامات في services/deskAgentsService.ts (ADR-001).
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § غرفة الوكلاء.

import type { Request, RequestHandler, Response, Router } from "express";
import type { StaffAppErrorBody } from "@shared/staffApp";
import { canSeeDeskAgents } from "@shared/deskAgents";
import type { StaffAuthContext } from "../services/staffAppService";
import { getDeskAgents } from "../services/deskAgentsService";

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
}
