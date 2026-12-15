import { Router } from "express";
import { z } from "zod";
import { requireAuth, requirePermission } from "../rbac";
import { PERMISSION_CODES } from "@shared/rbac-constants";
import { infographicStudioRequestSchema, infographicTextEditsRequestSchema } from "@shared/infographicStudio";
import {
  createInfographicStudioJob,
  getInfographicDesignSvg,
  getInfographicStudioJob,
  InfographicStudioError,
  isInfographicStudioConfigured,
  runInfographicStudioJob,
  saveInfographicTextEdits,
} from "../services/infographicStudio/service";

// «إنفو للموقع»: the editor sends the story, the server answers 202 at once and the client polls.
const router = Router();
router.use(
  "/api/infographic-studio",
  (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
  },
  requireAuth,
  requirePermission(PERMISSION_CODES.ARTICLES_INFOGRAPHICS),
);

router.get("/api/infographic-studio/capabilities", (_req, res) => {
  res.json({ configured: isInfographicStudioConfigured() });
});

router.post("/api/infographic-studio/jobs", async (req, res) => {
  const parsed = infographicStudioRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "راجع عنوان الخبر ونصه." });
  const userId = (req.user as { id: string }).id;
  try {
    const { job, created } = await createInfographicStudioJob(userId, parsed.data);
    res.status(job.status === "processing" ? 202 : 200).json(job);
    if (created) {
      void runInfographicStudioJob(userId, parsed.data).catch(() => {
        console.warn("[infographic-studio] could not persist job outcome", { generationId: job.id });
      });
    }
  } catch (error) {
    if (error instanceof InfographicStudioError) return res.status(error.status).json({ message: error.message, code: error.code });
    console.error("[infographic-studio] create failed", (error as Error)?.message);
    res.status(503).json({ message: "تعذر بدء الإنفوجرافيك. حاول مجددًا." });
  }
});

router.get("/api/infographic-studio/jobs/:id", async (req, res) => {
  if (!z.string().guid().safeParse(req.params.id).success) return res.status(400).json({ message: "معرّف العملية غير صالح." });
  try {
    const job = await getInfographicStudioJob((req.user as { id: string }).id, req.params.id);
    if (!job) return res.status(404).json({ message: "العملية غير موجودة." });
    res.json(job);
  } catch {
    res.status(503).json({ message: "تعذر جلب حالة الإنفوجرافيك. حاول التحديث مجددًا." });
  }
});

const failed = (res: import("express").Response, error: unknown, message: string) => {
  if (error instanceof InfographicStudioError) return res.status(error.status).json({ message: error.message, code: error.code });
  console.error("[infographic-studio] text edit failed", (error as Error)?.message);
  return res.status(503).json({ message });
};

// The original design of one canvas (live SVG text), for the editor's text-editing preview.
router.get("/api/infographic-studio/jobs/:id/design/:canvas", async (req, res) => {
  const canvas = req.params.canvas;
  if (!z.string().guid().safeParse(req.params.id).success || (canvas !== "vertical" && canvas !== "wide")) {
    return res.status(400).json({ message: "طلب غير صالح." });
  }
  try {
    const svg = await getInfographicDesignSvg((req.user as { id: string }).id, req.params.id, canvas);
    // Model-made markup (already sanitized): forbid scripts and network even if opened directly.
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type("image/svg+xml").send(svg);
  } catch (error) {
    failed(res, error, "تعذر فتح التصميم. حاول مجددًا.");
  }
});

// Saves text edits: both images are rendered again from the original design, no new generation.
router.post("/api/infographic-studio/jobs/:id/texts", async (req, res) => {
  if (!z.string().guid().safeParse(req.params.id).success) return res.status(400).json({ message: "معرّف العملية غير صالح." });
  const parsed = infographicTextEditsRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "راجع النصوص المعدلة." });
  try {
    res.json(await saveInfographicTextEdits((req.user as { id: string }).id, req.params.id, parsed.data));
  } catch (error) {
    failed(res, error, "تعذر حفظ التعديلات. حاول مجددًا.");
  }
});

export default router;
