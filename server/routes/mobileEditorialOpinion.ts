/**
 * مقالات الرأي في لوحة المحرر بتطبيق «سبق» (المرحلة ٥ب من لوحات الأدوار، 12-07).
 * نفس خدمات تبويب «الرأي» في «مكتب سبق» (staffOpinionDeskService)، وبنفس
 * قدرات canOpinion؛ التطبيق يعرض ما ينتظر التحرير فقط (new_draft و in_prep).
 *
 *   GET  /opinion/pending
 *   GET  /opinion/:id/content
 *   POST /opinion/:id/publish
 *   POST /opinion/:id/schedule          { mode: "fixed_slot" } | { scheduledAt }
 *   POST /opinion/:id/return-to-writer  { note }
 */
import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import {
  staffOpinionReturnSchema,
  staffOpinionScheduleSchema,
  withDefaultOpinionScheduleMode,
  type StaffAppErrorBody,
  type StaffCapabilities,
  type StaffOpinionItem,
} from "@shared/staffApp";

type OpinionRequest = Request & { staffAuth?: { user: { id: string }; capabilities: StaffCapabilities } };

export interface MobileOpinionRouteDeps {
  auth: RequestHandler;
  writeLimiter: RequestHandler;
  sendError: (res: Response, status: number, body: StaffAppErrorBody) => void;
  // صيغة الدالة كـ«method» عمدًا: تقبل audit التي تأخذ طلبًا أضيق (EditorialRequest).
  audit(
    req: Request,
    entry: {
      action: string;
      entityType: string;
      entityId: string;
      oldValue?: Record<string, unknown>;
      newValue?: Record<string, unknown>;
      extraMetadata?: Record<string, unknown>;
    },
  ): Promise<void>;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const opinionDesk = () => import("../services/staffOpinionDeskService");

/** ما ينتظر التحرير: مسودة جديدة أو معتمد لم يُجدول. الأقدم أولًا. */
export function pendingOpinionItems(items: StaffOpinionItem[]): StaffOpinionItem[] {
  const seen = new Set<string>();
  return items
    .filter((item) => item.article && (item.article.status === "new_draft" || item.article.status === "in_prep"))
    .filter((item) => {
      const id = item.article!.id;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => (a.article!.submittedAt ?? "").localeCompare(b.article!.submittedAt ?? ""));
}

export function registerMobileOpinionRoutes(router: Router, deps: MobileOpinionRouteDeps): void {
  const { auth, writeLimiter, sendError, audit } = deps;

  const requireOpinion = (key: keyof StaffCapabilities["canOpinion"]) =>
    ((req: OpinionRequest, res: Response, next: NextFunction) => {
      const caps = req.staffAuth?.capabilities.canOpinion;
      if (!caps?.view || !caps[key]) {
        return sendError(res, 403, { code: "forbidden", message: "لا تملك صلاحية هذا الإجراء على مقالات الرأي" });
      }
      if (req.params.id !== undefined && !ID_PATTERN.test(String(req.params.id))) {
        return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
      }
      return next();
    }) as unknown as RequestHandler;

  const fail = async (res: Response, error: unknown, fallback: string) => {
    const { StaffOpinionDeskError } = await opinionDesk();
    if (error instanceof StaffOpinionDeskError) {
      return sendError(res, error.status, { code: error.code, message: error.message });
    }
    console.error("[MobileEditorial opinion]", error);
    return sendError(res, 500, { code: "server_error", message: fallback });
  };

  router.get("/opinion/pending", auth, requireOpinion("view"), async (_req: OpinionRequest, res: Response) => {
    try {
      const board = await (await opinionDesk()).getStaffOpinionBoard({});
      res.json({ items: pendingOpinionItems([...board.slots, ...board.unslotted]) });
    } catch (error) {
      await fail(res, error, "تعذر جلب مقالات الرأي");
    }
  });

  router.get("/opinion/:id/content", auth, requireOpinion("view"), async (req: OpinionRequest, res: Response) => {
    try {
      res.json(await (await opinionDesk()).getStaffOpinionPreview(String(req.params.id)));
    } catch (error) {
      await fail(res, error, "تعذر جلب نص المقال");
    }
  });

  router.post("/opinion/:id/publish", auth, requireOpinion("publish"), writeLimiter, async (req: OpinionRequest, res: Response) => {
    try {
      const result = await (await opinionDesk()).publishOpinionFromDesk({
        articleId: String(req.params.id),
        actorId: req.staffAuth!.user.id,
      });
      await audit(req, {
        action: "mobile_editorial.opinion.publish",
        entityType: "article",
        entityId: result.article.id,
        oldValue: result.previous,
        newValue: { status: result.article.status, publishedAt: result.article.publishedAt },
      });
      res.json({ article: result.article });
    } catch (error) {
      await fail(res, error, "تعذر نشر المقال");
    }
  });

  router.post("/opinion/:id/schedule", auth, requireOpinion("schedule"), writeLimiter, async (req: OpinionRequest, res: Response) => {
    const parsed = staffOpinionScheduleSchema.safeParse(withDefaultOpinionScheduleMode(req.body));
    if (!parsed.success) {
      return sendError(res, 400, { code: "validation_error", message: "أرسل mode=fixed_slot أو scheduledAt (ISO مع المنطقة الزمنية)" });
    }
    try {
      const result = await (await opinionDesk()).scheduleOpinionFromDesk({
        articleId: String(req.params.id),
        actorId: req.staffAuth!.user.id,
        request: parsed.data,
      });
      await audit(req, {
        action: "mobile_editorial.opinion.schedule",
        entityType: "article",
        entityId: result.article.id,
        oldValue: result.previous,
        newValue: { status: result.article.status, scheduledAt: result.scheduledAt },
        extraMetadata: { mode: "mode" in parsed.data ? parsed.data.mode : "custom", overrodeWeeklyGap: result.overrodeWeeklyGap },
      });
      res.json({ article: result.article, scheduledAt: result.scheduledAt, warnings: result.warnings });
    } catch (error) {
      await fail(res, error, "تعذرت جدولة المقال");
    }
  });

  router.post(
    "/opinion/:id/return-to-writer",
    auth,
    requireOpinion("returnToWriter"),
    writeLimiter,
    async (req: OpinionRequest, res: Response) => {
      const parsed = staffOpinionReturnSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 400, { code: "validation_error", message: parsed.error.issues[0]?.message ?? "اكتب ملاحظتك للكاتب" });
      }
      try {
        const result = await (await opinionDesk()).returnOpinionToWriterFromDesk({
          articleId: String(req.params.id),
          actorId: req.staffAuth!.user.id,
          note: parsed.data.note,
        });
        await audit(req, {
          action: "mobile_editorial.opinion.return_to_writer",
          entityType: "article",
          entityId: result.article.id,
          oldValue: result.previous,
          newValue: { status: result.article.status, reviewStatus: result.article.reviewStatus },
          extraMetadata: { noteLength: parsed.data.note.length },
        });
        res.json({ article: result.article });
      } catch (error) {
        await fail(res, error, "تعذرت إعادة المقال إلى الكاتب");
      }
    },
  );
}
