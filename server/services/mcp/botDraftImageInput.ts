import type { Request, Response, NextFunction } from "express";
import { BOT_DRAFTS_IMAGE_MAX_BYTES, BOT_DRAFTS_IMAGE_MIME_TYPES } from "@shared/botDrafts";
import { assertSafeImageUrl } from "../../utils/safeImageUrl";

/** Adapts JSON image inputs to the existing multipart image handler. */
export async function botDraftImageInput(req: Request, res: Response, next: NextFunction) {
  try {
    const inline = req.path.endsWith("/inline");
    const allowedKeys = inline ? new Set(["dataBase64", "mimeType", "filename"]) : new Set(["url"]);
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).some((key) => !allowedKeys.has(key))) {
      return res.status(400).json({ code: "validation_error", message: "حقول الصورة غير صالحة" });
    }
    let buffer: Buffer;
    let mimeType: string;
    let filename: string;
    if (inline) {
      const { dataBase64, mimeType: mime, filename: name } = req.body ?? {};
      if (typeof dataBase64 !== "string" || !dataBase64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(dataBase64)) {
        return res.status(400).json({ code: "validation_error", message: "بيانات base64 غير صالحة" });
      }
      if (dataBase64.length > Math.ceil(BOT_DRAFTS_IMAGE_MAX_BYTES / 3) * 4) return res.status(400).json({ code: "file_too_large", message: "الصورة أكبر من الحد المسموح" });
      if (typeof mime !== "string" || (name !== undefined && (typeof name !== "string" || name.length > 255))) return res.status(400).json({ code: "validation_error", message: "بيانات الصورة غير صالحة" });
      buffer = Buffer.from(dataBase64, "base64");
      if (buffer.toString("base64") !== dataBase64) return res.status(400).json({ code: "validation_error", message: "بيانات base64 غير صالحة" });
      mimeType = mime.toLowerCase();
      filename = name || "image";
    } else {
      if (typeof req.body?.url !== "string") return res.status(400).json({ code: "validation_error", message: "رابط الصورة مطلوب" });
      const safeUrl = assertSafeImageUrl(req.body.url);
      const response = await fetch(safeUrl, { redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (!response.ok || !response.body) throw new Error("تعذر جلب الصورة");
      mimeType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      filename = "image";
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > BOT_DRAFTS_IMAGE_MAX_BYTES) {
          await reader.cancel();
          return res.status(400).json({ code: "file_too_large", message: "الصورة أكبر من الحد المسموح" });
        }
        chunks.push(value);
      }
      buffer = Buffer.concat(chunks);
    }
    if (buffer.length > BOT_DRAFTS_IMAGE_MAX_BYTES) return res.status(400).json({ code: "file_too_large", message: "الصورة أكبر من الحد المسموح" });
    if (!(BOT_DRAFTS_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) return res.status(400).json({ code: "invalid_image", message: "نوع الصورة غير مسموح" });
    req.file = { buffer, mimetype: mimeType, originalname: filename, size: buffer.length } as Express.Multer.File;
    return next();
  } catch {
    return res.status(400).json({ code: "invalid_image", message: "تعذر جلب صورة صالحة من الرابط" });
  }
}
