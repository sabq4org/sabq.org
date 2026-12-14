import express, { type Request, type Response, type Router } from "express";
import { randomUUID } from "crypto";
import { parseAccessibilityEvent } from "@shared/accessibilityTelemetry";
import { recordAccessibilityEvent } from "../services/accessibilityTelemetryService";

const router: Router = express.Router();

// POST /api/accessibility/track — «إعدادات الوصول» usage beacon (anonymous,
// CSRF-exempt and rate-limit-exempt as telemetry; see server/csrf.ts and
// isTelemetryWrite in server/index.ts). Unknown event types are dropped.
router.post("/api/accessibility/track", async (req: Request, res: Response) => {
  const event = parseAccessibilityEvent(req.body);
  if (!event) return res.status(204).end();

  let sessionId: string | undefined = req.cookies?.["accessibility_session"];
  if (typeof sessionId !== "string" || !/^[\w-]{8,64}$/.test(sessionId)) {
    sessionId = randomUUID();
    res.cookie("accessibility_session", sessionId, {
      maxAge: 365 * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: "lax",
    });
  }
  const userId = (req.user as { id?: string } | undefined)?.id ?? null;
  try {
    await recordAccessibilityEvent(event, sessionId, userId);
    res.status(204).end();
  } catch (error) {
    console.error("[accessibility] track failed:", error);
    res.status(204).end();
  }
});

export default router;
