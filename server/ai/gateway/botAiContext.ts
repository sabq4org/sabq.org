// طلبات البوتات (Grok و«نشر سبق» و«مكتب سبق») تفضّل Claude في النصوص — 2026-12-02.
// بعد نقل المهام المساندة إلى OpenAI (#2329) صار موجز البوت أبطأ مرتين إلى ثلاث
// (Claude Sonnet 1.7–2.5ث، GPT-6.1 Terra 4.7–8.1ث في سجلات Render). قرار المالك:
// كل ما يطلبه البوت يرجع إلى Claude، وتبقى اللوحة والمهام الخلفية على إعداداتها.
//
// الآلية: وسيط على /api/internal/bot-* يشغّل الطلب داخل سياق AsyncLocalStorage، فتعرف
// البوابة أن النداء جاء من بوت حتى في الأعمال التي تبدأ من الطلب (setImmediate مثل
// تجهيز مقال الرأي). عندها تُقدَّم أول نسخة Claude في سلسلة الميزة على OpenAI، ويبقى
// OpenAI بديلًا بعدها. لا تتغير ميزة ليس في سلسلتها Claude، ولا اختيار نموذج صريح.

import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import type { ModelRef } from "./types";

const botAiStore = new AsyncLocalStorage<{ bot: true }>();

export const BOT_AI_PATH_PREFIX = "/api/internal/bot-";

export function runAsBotAiRequest<T>(fn: () => T): T {
  return botAiStore.run({ bot: true }, fn);
}

export function isBotAiRequest(): boolean {
  return botAiStore.getStore()?.bot === true;
}

/** وسيط Express: مسارات البوتات تعمل داخل سياق «طلب بوت». */
export function botAiContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.path.startsWith(BOT_AI_PATH_PREFIX)) {
    runAsBotAiRequest(next);
    return;
  }
  next();
}

/**
 * يقدّم أول نموذج Claude إذا كان الأول من OpenAI، ويحافظ على ترتيب الباقي.
 * دالة صرفة: بلا سياق، تُختبر وحدها.
 */
export function preferClaudeFirst(candidates: ModelRef[]): ModelRef[] {
  if (candidates.length < 2 || candidates[0].provider !== "openai") return candidates;
  const idx = candidates.findIndex((m) => m.provider === "anthropic");
  if (idx <= 0) return candidates;
  return [candidates[idx], ...candidates.slice(0, idx), ...candidates.slice(idx + 1)];
}
